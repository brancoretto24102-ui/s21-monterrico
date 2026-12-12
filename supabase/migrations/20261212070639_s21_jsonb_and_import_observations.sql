-- Technical function update only. No reconciliation or historical backfill.
SELECT pg_advisory_xact_lock(hashtextextended('s21:mutation',0));
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
CREATE TEMP TABLE s21_jsonb_integrity ON COMMIT DROP AS
 SELECT 'publishers' AS name,md5(coalesce(string_agg(to_jsonb(t)::text,'' ORDER BY id),'')) AS signature FROM s21.publishers t
 UNION ALL SELECT 'reports',md5(coalesce(string_agg(to_jsonb(t)::text,'' ORDER BY id),'')) FROM s21.reports t
 UNION ALL SELECT 'histories',md5(coalesce(string_agg(to_jsonb(t)::text,'' ORDER BY id),'')) FROM s21.histories t
 UNION ALL SELECT 'checkpoints',md5(coalesce(string_agg(to_jsonb(t)::text,'' ORDER BY publisher_id),'')) FROM s21.status_engine_checkpoints t
 UNION ALL SELECT 'issues',md5(coalesce(string_agg(to_jsonb(t)::text,'' ORDER BY id),'')) FROM s21.issues t;

CREATE OR REPLACE FUNCTION s21.status_plan(p_publisher_id text,p_as_of date DEFAULT (now() AT TIME ZONE 'America/Lima')::date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog,s21 AS $$
DECLARE
 p s21.publishers%ROWTYPE; checkpoint s21.status_engine_checkpoints%ROWTYPE;
 raw_anchors jsonb; anchors jsonb; events jsonb:='[]'; output jsonb:='[]'; transitions jsonb:='[]'; warnings jsonb:='[]';
 baseline text; since_month text; current_status text; state_value text; month_value text;
 cutoff text:=to_char(date_trunc('month',p_as_of)-interval '1 month','YYYY-MM');
 current_month text:=to_char(p_as_of,'YYYY-MM');
 anchor jsonb; event jsonb; next_event jsonb; r record; calendar record;
 streak integer:=0; streak_start text; sequence_ids jsonb:='[]'; previous_month text; anchor_month text;
 end_value text; has_automatic boolean;
 decision record; decoded jsonb; normalized jsonb:='{}'; first_yes text; evidence_start text;
 known_active boolean:=true; expanded boolean:=false; observed_state text; expected_state text;
BEGIN
 SELECT * INTO p FROM s21.publishers WHERE id=p_publisher_id;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT * INTO checkpoint FROM s21.status_engine_checkpoints WHERE publisher_id=p.id;
 -- Older postgres.js bindings double-encoded review objects. Decode on read;
 -- malformed decisions block planning instead of becoming false/ACTIVO.
 FOR decision IN SELECT key,value FROM jsonb_each(coalesce(checkpoint.reviewed_anchors,'{}')) LOOP
  decoded:=decision.value;
  IF jsonb_typeof(decoded)='string' THEN
   BEGIN decoded:=(decoded#>>'{}')::jsonb;
   EXCEPTION WHEN invalid_text_representation THEN
    RETURN jsonb_build_object('publisher_id',p.id,'blocked',true,'proposed_status',p.status,'transitions','[]'::jsonb,'warnings',jsonb_build_array('Decisión histórica ilegible; requiere revisión.'));
   END;
  END IF;
  IF jsonb_typeof(decoded) IS DISTINCT FROM 'object' OR jsonb_typeof(decoded->'valid') IS DISTINCT FROM 'boolean' THEN
   RETURN jsonb_build_object('publisher_id',p.id,'blocked',true,'proposed_status',p.status,'transitions','[]'::jsonb,'warnings',jsonb_build_array('Decisión histórica sin respuesta booleana válida; requiere revisión.'));
  END IF;
  normalized:=jsonb_set(normalized,ARRAY[decision.key],decoded,true);
 END LOOP;
 checkpoint.reviewed_anchors:=normalized;
 SELECT EXISTS(SELECT 1 FROM s21.histories WHERE publisher_id=p.id AND kind='status' AND origin IN ('automatic','automatic_baseline','automatic_reconstruction')) INTO has_automatic;
 baseline:=CASE WHEN checkpoint.reviewed_anchors ? 'baseline' THEN CASE WHEN (checkpoint.reviewed_anchors->'baseline'->>'valid')::boolean THEN 'INACTIVO' ELSE 'ACTIVO' END ELSE coalesce(checkpoint.baseline_status,CASE WHEN has_automatic THEN 'ACTIVO' ELSE p.status END) END;
 since_month:=coalesce(checkpoint.since_month,p.historical_since);
 IF since_month IS NULL OR since_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' THEN
  RETURN jsonb_build_object('publisher_id',p.id,'blocked',true,'warnings',jsonb_build_array('Inicio histórico sin verificar.'),'transitions','[]'::jsonb,'proposed_status',p.status);
 END IF;
 SELECT coalesce(checkpoint.anchors,jsonb_agg(to_jsonb(h) ORDER BY h.start_month),'[]') INTO anchors
 FROM s21.histories h WHERE h.publisher_id=p.id AND h.kind='status' AND h.origin NOT IN ('automatic','automatic_baseline','automatic_reconstruction');
 -- V1 shortened an anchor without retaining its original end. Restore only when the
 -- next interval is automatic and there is no independently recorded manual boundary.
 IF checkpoint.publisher_id IS NULL AND has_automatic THEN
  SELECT coalesce(jsonb_agg(CASE WHEN EXISTS(SELECT 1 FROM s21.histories h WHERE h.publisher_id=p.id AND h.kind='status' AND h.origin='automatic'
   AND h.start_month=to_char(to_date(a->>'end_month','YYYY-MM')+interval '1 month','YYYY-MM'))
   THEN a||jsonb_build_object('end_month',(SELECT to_char(to_date(min(b->>'start_month'),'YYYY-MM')-interval '1 month','YYYY-MM') FROM jsonb_array_elements(anchors) b WHERE b->>'start_month'>a->>'start_month')) ELSE a END ORDER BY a->>'start_month'),'[]')
   INTO anchors FROM jsonb_array_elements(anchors) a;
 END IF;
 raw_anchors:=anchors;
 -- Import observations are not dated service transitions. Extend the evidence
 -- window only to a confirmed SI or a complete six-NO calendar sequence.
 -- Genuine manual/legacy/protected anchors keep the original policy and boundary.
 IF p.status IN ('ACTIVO','INACTIVO') AND jsonb_array_length(anchors)>0
  AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(anchors) a
   WHERE a->>'origin' NOT IN ('excel','reviewed_baseline')
    OR coalesce(a->>'notes','') NOT LIKE 'Dato vigente al importar.%'
    OR a->>'value' NOT IN ('ACTIVO','INACTIVO')) THEN
  WITH confirmed AS (
   SELECT month,participation,substring(month,1,4)::int*12+substring(month,6,2)::int AS ordinal
   FROM s21.reports WHERE publisher_id=p.id AND month<=cutoff
    AND s21.participation_confirmed(state,participation,quality)
  ), no_runs AS (
   SELECT month,ordinal-row_number() OVER(ORDER BY month) AS section
   FROM confirmed WHERE participation='NO'
  ), qualified AS (
   SELECT min(month) AS start_month FROM no_runs GROUP BY section HAVING count(*)>=6
  ) SELECT (SELECT min(month) FROM confirmed WHERE participation='SI'),
   least((SELECT min(month) FROM confirmed WHERE participation='SI'),(SELECT min(start_month) FROM qualified))
   INTO first_yes,evidence_start;
  IF evidence_start<since_month THEN
   since_month:=evidence_start;baseline:='ACTIVO';expanded:=true;
   known_active:=first_yes IS NOT NULL AND first_yes<=evidence_start;
   anchors:='[]';
  END IF;
 END IF;
 SELECT coalesce(jsonb_agg(CASE WHEN coalesce(checkpoint.reviewed_anchors,'{}') ? (a->>'id')
  THEN a||jsonb_build_object('value',CASE WHEN (checkpoint.reviewed_anchors->(a->>'id')->>'valid')::boolean THEN 'INACTIVO' ELSE 'ACTIVO' END,'origin','reviewed_baseline') ELSE a END ORDER BY a->>'start_month'),'[]')
  INTO anchors FROM jsonb_array_elements(anchors) a;
 current_status:=coalesce((SELECT a->>'value' FROM jsonb_array_elements(anchors) a WHERE a->>'start_month'<=current_month
  AND coalesce(a->>'end_month','9999-12')>=current_month ORDER BY a->>'start_month' DESC LIMIT 1),p.status);
 IF p.status NOT IN ('ACTIVO','INACTIVO') OR current_status NOT IN ('ACTIVO','INACTIVO') THEN
  RETURN jsonb_build_object('publisher_id',p.id,'blocked',true,'warnings',jsonb_build_array('Estado protegido; se conserva la decisión registrada.'),'transitions','[]'::jsonb,'proposed_status',p.status);
 END IF;
 state_value:=baseline;
 -- Preserve the original manual row, ID, author and origin; only its end can be split.
 FOR anchor IN SELECT a FROM jsonb_array_elements(anchors) a ORDER BY a->>'start_month' LOOP
  events:=events||jsonb_build_array(anchor);
 END LOOP;
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(anchors) a WHERE a->>'start_month'<=since_month) THEN
  events:=events||jsonb_build_array(jsonb_build_object('value',baseline,'start_month',since_month,'origin','automatic_baseline','unverified',1,'notes','Estado anterior conservado al aplicar la regla automática.'));
 ELSE
  SELECT a->>'value' INTO state_value FROM jsonb_array_elements(anchors) a WHERE a->>'start_month'<=since_month ORDER BY a->>'start_month' DESC LIMIT 1;
 END IF;
 FOR calendar IN
  SELECT to_char(m,'YYYY-MM') AS month,rr.id,rr.participation,rr.state,rr.quality,rr.updated_by
   FROM generate_series(to_date(since_month,'YYYY-MM'),to_date(cutoff,'YYYY-MM'),interval '1 month') m
   LEFT JOIN s21.reports rr ON rr.publisher_id=p.id AND rr.month=to_char(m,'YYYY-MM') ORDER BY m
 LOOP
  month_value:=calendar.month;
  SELECT a INTO anchor FROM jsonb_array_elements(anchors) a WHERE a->>'start_month'=month_value LIMIT 1;
  IF anchor IS NOT NULL THEN
   IF jsonb_array_length(transitions)>0 AND state_value IS DISTINCT FROM anchor->>'value' THEN warnings:=warnings||jsonb_build_array('Vigencia manual posterior conservada en '||month_value||'; requiere revisión autorizada.'); END IF;
   state_value:=anchor->>'value';streak:=0;sequence_ids:='[]';anchor_month:=month_value;
   IF state_value='ACTIVO' THEN known_active:=true; END IF;
  END IF;
  IF state_value NOT IN ('ACTIVO','INACTIVO') THEN streak:=0;CONTINUE; END IF;
  IF NOT s21.participation_confirmed(calendar.state,calendar.participation,calendar.quality) THEN
   streak:=0;sequence_ids:='[]';CONTINUE;
  END IF;
  IF calendar.participation='SI' THEN
   known_active:=true;streak:=0;sequence_ids:='[]';
   IF state_value='INACTIVO' THEN
    IF month_value=anchor_month THEN
     -- An import observation can yield to evidence. Explicit and reviewed decisions
     -- remain boundaries and surface a conflict instead of being silently removed.
     IF coalesce(anchor->>'origin','') IN ('manual','reviewed_baseline')
      OR coalesce(checkpoint.reviewed_anchors,'{}') ? coalesce(anchor->>'id','baseline') THEN
      warnings:=warnings||jsonb_build_array('Participación y decisión manual o revisada coinciden en '||month_value||'; se conserva la decisión y requiere revisión autorizada.');
      CONTINUE;
     END IF;
     SELECT coalesce(jsonb_agg(e),'[]') INTO events FROM jsonb_array_elements(events) e WHERE NOT (e->>'start_month'=month_value AND e->>'value'='INACTIVO');
    END IF;
     event:=jsonb_build_object('value','ACTIVO','start_month',month_value,'origin','automatic','unverified',0,
      'notes','Reactivación automática por participación confirmada.','report_id',calendar.id,'report_ids',jsonb_build_array(calendar.id),'initiated_by',calendar.updated_by);
     events:=events||jsonb_build_array(event);transitions:=transitions||jsonb_build_array(event);state_value:='ACTIVO';
   END IF;
  ELSE
   streak:=streak+1;sequence_ids:=sequence_ids||jsonb_build_array(calendar.id);
   IF streak=1 THEN streak_start:=month_value; END IF;
   IF state_value='ACTIVO' AND streak>=6 THEN
    event:=jsonb_build_object('value','INACTIVO','start_month',month_value,'origin','automatic','unverified',CASE WHEN known_active THEN 0 ELSE 1 END,
     'notes','Inactivación automática por seis meses consecutivos sin participación. Período: '||streak_start||' a '||month_value||'.',
     'report_id',calendar.id,'report_ids',sequence_ids,'streak_start',streak_start,'initiated_by',calendar.updated_by);
    events:=events||jsonb_build_array(event);transitions:=transitions||jsonb_build_array(event);state_value:='INACTIVO';
   END IF;
  END IF;
 END LOOP;
 -- Manual/future anchors remain chronological boundaries after the reporting cutoff.
 FOR r IN SELECT a AS item,lead(a) OVER(ORDER BY a->>'start_month') AS next_item FROM jsonb_array_elements(events) a ORDER BY a->>'start_month' LOOP
  event:=r.item;next_event:=r.next_item;
  end_value:=CASE WHEN next_event IS NULL THEN event->>'end_month' ELSE to_char(to_date(next_event->>'start_month','YYYY-MM')-interval '1 month','YYYY-MM') END;
  IF event->>'origin' NOT IN ('automatic','automatic_baseline') AND event->>'end_month' IS NOT NULL THEN end_value:=least(end_value,event->>'end_month'); END IF;
  output:=output||jsonb_build_array(event||jsonb_build_object('end_month',end_value));
 END LOOP;
 -- A reviewed import observation remains recorded, even when monthly evidence
 -- disproves it. Flag the discrepancy without fabricating a reactivation date.
 IF expanded THEN
  FOR anchor IN SELECT a FROM jsonb_array_elements(raw_anchors) a WHERE normalized ? (a->>'id') AND a->>'start_month'<=cutoff LOOP
   SELECT e->>'value' INTO observed_state FROM jsonb_array_elements(output) e
    WHERE e->>'start_month'<=anchor->>'start_month' AND coalesce(e->>'end_month','9999-12')>=anchor->>'start_month'
    ORDER BY e->>'start_month' DESC LIMIT 1;
   expected_state:=CASE WHEN (normalized->(anchor->>'id')->>'valid')::boolean THEN 'INACTIVO' ELSE 'ACTIVO' END;
   IF observed_state IS NOT NULL AND observed_state<>expected_state THEN
    warnings:=warnings||jsonb_build_array('La revisión del estado observado al importar difiere de los informes confirmados en '||(anchor->>'start_month')||'; revisar el antecedente conservado.');
   END IF;
  END LOOP;
 END IF;
 SELECT e->>'value' INTO state_value FROM jsonb_array_elements(output) e WHERE e->>'start_month'<=current_month
  AND coalesce(e->>'end_month','9999-12')>=current_month ORDER BY e->>'start_month' DESC LIMIT 1;
 RETURN jsonb_build_object('publisher_id',p.id,'current_status',p.status,'proposed_status',coalesce(state_value,p.status),
  'baseline_status',baseline,'since_month',since_month,'anchors',raw_anchors,'import_observations_reconstructed',expanded,'histories',output,'transitions',transitions,'warnings',warnings,'blocked',false,'cutoff',cutoff);
END;$$;

CREATE OR REPLACE FUNCTION s21.reconcile_status(p_publisher_id text,p_as_of date DEFAULT (now() AT TIME ZONE 'America/Lima')::date)
RETURNS integer LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path=pg_catalog,s21 AS $$
DECLARE p s21.publishers%ROWTYPE; plan jsonb; before_histories jsonb; after_histories jsonb; old_signature jsonb; new_signature jsonb;
 entry jsonb; old_flag text; action_text text; reason_text text; has_automatic boolean; changes integer:=0;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('s21:mutation',0));
 IF EXISTS(SELECT 1 FROM s21.imports WHERE summary::jsonb->>'state'='loading') THEN RETURN 0; END IF;
 SELECT * INTO p FROM s21.publishers WHERE id=p_publisher_id FOR UPDATE;
 IF NOT FOUND THEN RETURN 0; END IF;
 plan:=s21.status_plan(p.id,p_as_of);
 IF (plan->>'blocked')::boolean THEN RETURN 0; END IF;
 PERFORM s21.enqueue_publisher_reviews(p.id);
 SELECT coalesce(jsonb_agg(to_jsonb(h) ORDER BY start_month),'[]') INTO before_histories FROM s21.histories h WHERE publisher_id=p.id AND kind='status';
 SELECT EXISTS(SELECT 1 FROM jsonb_array_elements(before_histories) x WHERE x->>'origin' IN ('automatic','automatic_baseline','automatic_reconstruction')) INTO has_automatic;
 IF jsonb_array_length(plan->'warnings')>0 AND NOT EXISTS(SELECT 1 FROM s21.issues WHERE publisher_id=p.id AND kind='status_engine' AND state='pending') THEN
  INSERT INTO s21.issues(id,publisher_id,kind,message,details) VALUES(gen_random_uuid()::text,p.id,'status_engine','Revisar coincidencia entre participación y vigencia manual.',(plan->'warnings')::text);
 END IF;
 -- No transition means no fabricated baseline interval for an untouched publisher.
 IF NOT has_automatic AND jsonb_array_length(plan->'transitions')=0 AND p.status=plan->>'proposed_status'
  AND NOT EXISTS(SELECT 1 FROM s21.status_engine_checkpoints c WHERE c.publisher_id=p.id AND c.reviewed_anchors<>'{}'::jsonb) THEN
  UPDATE s21.status_engine_checkpoints SET dirty=false,evaluated_through=plan->>'cutoff' WHERE publisher_id=p.id;
  RETURN 0;
 END IF;
 SELECT jsonb_agg(jsonb_build_array(x->>'value',x->>'start_month',x->>'end_month',x->>'origin') ORDER BY x->>'start_month') INTO old_signature FROM jsonb_array_elements(before_histories) x;
 SELECT jsonb_agg(jsonb_build_array(x->>'value',x->>'start_month',x->>'end_month',x->>'origin') ORDER BY x->>'start_month') INTO new_signature FROM jsonb_array_elements(plan->'histories') x;
 IF old_signature IS NOT DISTINCT FROM new_signature AND p.status=plan->>'proposed_status' THEN
  UPDATE s21.status_engine_checkpoints SET dirty=false,evaluated_through=plan->>'cutoff' WHERE publisher_id=p.id;RETURN 0;
 END IF;
 INSERT INTO s21.status_engine_checkpoints(publisher_id,baseline_status,since_month,anchors)
  VALUES(p.id,plan->>'baseline_status',plan->>'since_month',plan->'anchors') ON CONFLICT(publisher_id) DO NOTHING;
 old_flag:=current_setting('s21.state_engine',true);PERFORM set_config('s21.state_engine','running',true);
 DELETE FROM s21.histories WHERE publisher_id=p.id AND kind='status' AND origin IN ('automatic','automatic_baseline','automatic_reconstruction');
 IF coalesce((plan->>'import_observations_reconstructed')::boolean,false) THEN
  DELETE FROM s21.histories h WHERE h.publisher_id=p.id AND h.kind='status'
   AND h.origin IN ('excel','reviewed_baseline') AND h.notes LIKE 'Dato vigente al importar.%'
   AND EXISTS(SELECT 1 FROM jsonb_array_elements(plan->'anchors') a WHERE a->>'id'=h.id);
 END IF;
 -- A legacy inactive anchor in the same month as confirmed SI is superseded by evidence.
 -- Its original record remains in the checkpoint and in before_json for reversal.
 DELETE FROM s21.histories h WHERE h.publisher_id=p.id AND h.kind='status' AND h.value='INACTIVO'
  AND h.id IN (SELECT x->>'id' FROM jsonb_array_elements(plan->'anchors') x)
  AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(plan->'histories') x WHERE x->>'id'=h.id);
 FOR entry IN SELECT item FROM jsonb_array_elements(plan->'histories') item ORDER BY item->>'start_month' LOOP
  IF entry->>'origin' IN ('automatic','automatic_baseline') THEN
   INSERT INTO s21.histories(id,publisher_id,kind,value,start_month,end_month,notes,origin,unverified,created_by)
    VALUES(gen_random_uuid()::text,p.id,'status',entry->>'value',entry->>'start_month',entry->>'end_month',entry->>'notes',entry->>'origin',coalesce((entry->>'unverified')::integer,0),'Sistema');
  ELSE
   IF EXISTS(SELECT 1 FROM s21.histories WHERE id=entry->>'id') THEN
    UPDATE s21.histories SET value=entry->>'value',origin=entry->>'origin',end_month=entry->>'end_month',version=version+1 WHERE id=entry->>'id'
     AND (value,origin,end_month) IS DISTINCT FROM (entry->>'value',entry->>'origin',entry->>'end_month');
   ELSE
    INSERT INTO s21.histories(id,publisher_id,kind,value,start_month,end_month,notes,origin,unverified,created_by)
     VALUES(entry->>'id',p.id,'status',entry->>'value',entry->>'start_month',entry->>'end_month',coalesce(entry->>'notes',''),entry->>'origin',coalesce((entry->>'unverified')::integer,0),coalesce(entry->>'created_by','Sistema'));
   END IF;
  END IF;
 END LOOP;
 UPDATE s21.publishers SET status=plan->>'proposed_status',version=version+1 WHERE id=p.id;
 UPDATE s21.status_engine_checkpoints SET dirty=false,evaluated_through=plan->>'cutoff' WHERE publisher_id=p.id;
 SELECT coalesce(jsonb_agg(to_jsonb(h) ORDER BY start_month),'[]') INTO after_histories FROM s21.histories h WHERE publisher_id=p.id AND kind='status';
 action_text:=CASE WHEN p.status='ACTIVO' AND plan->>'proposed_status'='INACTIVO' THEN 'Inactivar automáticamente'
  WHEN p.status='INACTIVO' AND plan->>'proposed_status'='ACTIVO' THEN 'Reactivar automáticamente' ELSE 'Reconstruir estados automáticos' END;
 reason_text:=coalesce((plan->'transitions'->-1)->>'notes','Corrección automática de inactividad; la evidencia original perdió validez.');
 INSERT INTO s21.audit(id,at,actor,action,entity,entity_id,before_json,after_json,reason) VALUES(gen_random_uuid()::text,
  to_char(clock_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'Sistema',action_text,'publishers',p.id,
  jsonb_build_object('publisher',to_jsonb(p),'status_history',before_histories)::text,
  jsonb_build_object('publisher',(SELECT to_jsonb(v) FROM s21.publishers v WHERE id=p.id),'status_history',after_histories,'transitions',plan->'transitions','warnings',plan->'warnings',
  'initiated_by',current_setting('s21.actor',true),'origin','automatic')::text,reason_text);
 IF jsonb_array_length(plan->'warnings')=0 THEN UPDATE s21.issues SET state='resolved',resolved_by='Sistema',resolved_at=to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"'),version=version+1 WHERE publisher_id=p.id AND kind='status_engine' AND state='pending'; END IF;
 PERFORM s21.enqueue_publisher_reviews(p.id);
 PERFORM set_config('s21.state_engine',coalesce(old_flag,''),true);
 RETURN 1;
END;$$;

REVOKE EXECUTE ON FUNCTION s21.status_plan(text,date) FROM PUBLIC;
DO $integrity$
DECLARE after_signatures jsonb;
BEGIN
 SELECT jsonb_object_agg(name,signature) INTO after_signatures FROM (
  SELECT 'publishers' AS name,md5(coalesce(string_agg(to_jsonb(t)::text,'' ORDER BY id),'')) AS signature FROM s21.publishers t
  UNION ALL SELECT 'reports',md5(coalesce(string_agg(to_jsonb(t)::text,'' ORDER BY id),'')) FROM s21.reports t
  UNION ALL SELECT 'histories',md5(coalesce(string_agg(to_jsonb(t)::text,'' ORDER BY id),'')) FROM s21.histories t
  UNION ALL SELECT 'checkpoints',md5(coalesce(string_agg(to_jsonb(t)::text,'' ORDER BY publisher_id),'')) FROM s21.status_engine_checkpoints t
  UNION ALL SELECT 'issues',md5(coalesce(string_agg(to_jsonb(t)::text,'' ORDER BY id),'')) FROM s21.issues t
 ) v;
 IF EXISTS(SELECT 1 FROM pg_temp.s21_jsonb_integrity v WHERE after_signatures->>v.name IS DISTINCT FROM v.signature) THEN
  RAISE EXCEPTION 'La migración alteró datos operativos; se revierte la transacción.';
 END IF;
END;$integrity$;

REVOKE EXECUTE ON FUNCTION s21.reconcile_status(text,date) FROM PUBLIC;

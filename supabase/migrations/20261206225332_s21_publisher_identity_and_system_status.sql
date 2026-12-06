-- Structured identity, generated codes and reviewed system activity.
SELECT pg_advisory_xact_lock(hashtextextended('s21:mutation',0));
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
CREATE TEMP TABLE s21_v22_integrity ON COMMIT DROP AS
 SELECT (SELECT md5(string_agg(md5(to_jsonb(r)::text),'' ORDER BY id)) FROM s21.reports r) AS reports,
  (SELECT md5(string_agg(md5(to_jsonb(p)::text),'' ORDER BY id)) FROM s21.publishers p) AS publishers,
  (SELECT md5(string_agg(md5(to_jsonb(h)::text),'' ORDER BY id)) FROM s21.histories h) AS histories;

ALTER TABLE s21.publishers ADD COLUMN paternal_surname text;
ALTER TABLE s21.publishers ADD COLUMN maternal_surname text;
ALTER TABLE s21.publishers ADD COLUMN surname_review_pending integer NOT NULL DEFAULT 0 CHECK(surname_review_pending IN (0,1));
ALTER TABLE s21.publishers ADD COLUMN deaf integer NOT NULL DEFAULT 0 CHECK(deaf IN (0,1));
ALTER TABLE s21.publishers ADD COLUMN legacy_code text;
ALTER TABLE s21.publishers ADD COLUMN legacy_alias text;

-- Preserve existing identifiers and old search labels. Only clear surname splits are filled.
WITH split AS (
 SELECT id,regexp_split_to_array(btrim(surnames),'\s+') AS tokens,
  upper(surnames) ~ '(^|\s)(DE|DEL|LA|LAS|LOS|SAN|SANTA|DA|DAS|DO|DOS|VAN|VON)(\s|$)' AS compound
 FROM s21.publishers
)
UPDATE s21.publishers p SET legacy_code=p.code,legacy_alias=p.alias,
 paternal_surname=CASE WHEN cardinality(s.tokens)=1 OR cardinality(s.tokens)=2 AND NOT s.compound THEN s.tokens[1] ELSE NULL END,
 maternal_surname=CASE WHEN cardinality(s.tokens)=1 THEN '' WHEN cardinality(s.tokens)=2 AND NOT s.compound THEN s.tokens[2] ELSE NULL END,
 surname_review_pending=CASE WHEN cardinality(s.tokens)=1 OR cardinality(s.tokens)=2 AND NOT s.compound THEN 0 ELSE 1 END
FROM split s WHERE p.id=s.id;
CREATE UNIQUE INDEX publishers_legacy_code_unique ON s21.publishers(legacy_code) WHERE legacy_code IS NOT NULL;

CREATE SEQUENCE s21.publisher_code_seq START WITH 10000;
SELECT setval('s21.publisher_code_seq',greatest(coalesce(max(CASE WHEN code ~ '^[0-9]{1,12}$' THEN code::bigint END),9999),9999),true) FROM s21.publishers;
CREATE OR REPLACE FUNCTION s21.next_publisher_code()
RETURNS text LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path=pg_catalog,s21 AS $$
DECLARE number_value bigint; code_value text;
BEGIN
 LOOP
  number_value:=nextval('s21.publisher_code_seq');
  code_value:=CASE WHEN number_value<100000 THEN lpad(number_value::text,5,'0') ELSE number_value::text END;
  IF NOT EXISTS(SELECT 1 FROM s21.publishers WHERE code=code_value OR legacy_code=code_value) THEN RETURN code_value; END IF;
 END LOOP;
END;$$;
ALTER TABLE s21.publishers ALTER COLUMN code SET DEFAULT s21.next_publisher_code();
CREATE OR REPLACE FUNCTION s21.protect_publisher_code()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,s21 AS $$
BEGIN
 IF NEW.code IS DISTINCT FROM OLD.code THEN RAISE EXCEPTION 'El código del publicador lo administra el sistema.' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END;$$;
CREATE TRIGGER publishers_immutable_code BEFORE UPDATE OF code ON s21.publishers FOR EACH ROW EXECUTE FUNCTION s21.protect_publisher_code();
ALTER TABLE s21.status_engine_checkpoints ADD COLUMN reviewed_anchors jsonb NOT NULL DEFAULT '{}';

CREATE OR REPLACE FUNCTION s21.status_evidence_signature(p_id text)
RETURNS text LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,s21 AS $$
 SELECT md5(coalesce(string_agg(jsonb_build_array(id,month,CASE WHEN s21.participation_confirmed(state,participation,quality) THEN participation ELSE NULL END)::text,'' ORDER BY month),'')||
  coalesce((SELECT string_agg(jsonb_build_array(id,value,start_month,end_month,origin)::text,'' ORDER BY start_month) FROM s21.histories WHERE publisher_id=p_id AND kind='status'),''))
 FROM s21.reports WHERE publisher_id=p_id;
$$;

CREATE OR REPLACE FUNCTION s21.enqueue_publisher_reviews(p_id text DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path=pg_catalog,s21 AS $$
DECLARE baseline_value text; baseline_month text; p s21.publishers%ROWTYPE; ambiguous_report s21.reports%ROWTYPE; anchor jsonb; anchors jsonb; reviewed jsonb; evidence text; details_value jsonb; old_issue s21.issues%ROWTYPE;
 changed integer:=0; proven boolean; cutoff text:=to_char(date_trunc('month',now() AT TIME ZONE 'America/Lima')-interval '1 month','YYYY-MM');
BEGIN
 FOR p IN SELECT * FROM s21.publishers WHERE p_id IS NULL OR id=p_id LOOP
  IF p.surname_review_pending=1 AND NOT EXISTS(SELECT 1 FROM s21.issues WHERE publisher_id=p.id AND kind='publisher_identity' AND state='pending') THEN
   INSERT INTO s21.issues(id,publisher_id,kind,message,details) VALUES(gen_random_uuid()::text,p.id,'publisher_identity',
    'Separar y confirmar apellido paterno y materno; no se presupone una separación de apellido compuesto.',jsonb_build_object('legacy_surnames',p.surnames,'question','Revisa y guarda ambos apellidos en la ficha del publicador.')::text);
   changed:=changed+1;
  END IF;
  -- A historical campaign label is not enough to infer continuous service.
  -- Ask once per report in the current service year; the answer is recorded in Review.
  IF p.preaching_type_id='PAC' THEN
   FOR ambiguous_report IN SELECT r.* FROM s21.reports r WHERE r.publisher_id=p.id AND r.type_id='PA'
    AND r.month>=CASE WHEN substring(cutoff,6,2)::integer>=9 THEN substring(cutoff,1,4)||'-09' ELSE (substring(cutoff,1,4)::integer-1)::text||'-09' END
    AND r.month<=cutoff AND CASE WHEN s21.participation_confirmed(r.state,r.participation,r.quality) THEN r.quality::jsonb ? 'meta_historica' ELSE false END
    AND NOT EXISTS(SELECT 1 FROM s21.issues i WHERE i.publisher_id=p.id AND i.kind='preaching_classification' AND i.details::jsonb->>'report_id'=r.id)
   LOOP
    INSERT INTO s21.issues(id,publisher_id,month,kind,message,details) VALUES(gen_random_uuid()::text,p.id,ambiguous_report.month,'preaching_classification',
     'Confirmar si el mes importado como campaña fue auxiliar de continuo.',jsonb_build_object('question','¿En '||ambiguous_report.month||' fue auxiliar de continuo (30 horas mensuales)?',
      'report_id',ambiguous_report.id,'original_type','PA','proposed_type','PAC')::text);
    changed:=changed+1;
   END LOOP;
  END IF;
  IF p.status NOT IN ('ACTIVO','INACTIVO') THEN CONTINUE; END IF;
  SELECT c.anchors,c.reviewed_anchors,c.baseline_status,c.since_month INTO anchors,reviewed,baseline_value,baseline_month FROM s21.status_engine_checkpoints c WHERE c.publisher_id=p.id;
  IF anchors IS NULL THEN SELECT coalesce(jsonb_agg(to_jsonb(h)),'[]') INTO anchors FROM s21.histories h WHERE h.publisher_id=p.id AND h.kind='status' AND h.origin NOT IN ('automatic','automatic_baseline','automatic_reconstruction'); END IF;
  IF coalesce(baseline_value,p.status)='INACTIVO' AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(anchors) a WHERE a->>'value'='INACTIVO') THEN
   anchors:=anchors||jsonb_build_array(jsonb_build_object('id','baseline','value','INACTIVO','start_month',coalesce(baseline_month,p.historical_since)));
  END IF;
  evidence:=s21.status_evidence_signature(p.id);
  FOR anchor IN SELECT a FROM jsonb_array_elements(anchors) a WHERE a->>'value'='INACTIVO' LOOP
   IF coalesce(reviewed,'{}') ? (anchor->>'id') THEN CONTINUE; END IF;
   SELECT EXISTS(SELECT 1 FROM s21.reports r WHERE r.publisher_id=p.id AND r.month=anchor->>'start_month' AND r.month<=cutoff AND r.participation='SI' AND s21.participation_confirmed(r.state,r.participation,r.quality))
    OR (SELECT count(*) FROM s21.reports r WHERE r.publisher_id=p.id AND r.month BETWEEN to_char(to_date(anchor->>'start_month','YYYY-MM')-interval '5 months','YYYY-MM') AND anchor->>'start_month' AND s21.inactivity_report_confirmed(r.state,r.participation,r.quality))=6 INTO proven;
   IF proven THEN
    UPDATE s21.issues SET state='resolved',resolved_by='Sistema',resolved_at=now()::text,version=version+1 WHERE publisher_id=p.id AND kind='status_baseline' AND state='pending' AND details::jsonb->>'anchor_id'=anchor->>'id';
    CONTINUE;
   END IF;
   details_value:=jsonb_build_object('question','¿Es correcto el antecedente de inactividad desde '||(anchor->>'start_month')||'?',
    'anchor_id',anchor->>'id','start_month',anchor->>'start_month','source_signature',evidence,'proposed_baseline','INACTIVO');
   SELECT * INTO old_issue FROM s21.issues WHERE publisher_id=p.id AND kind='status_baseline' AND state='pending' AND details::jsonb->>'anchor_id'=anchor->>'id' LIMIT 1;
   IF old_issue.id IS NULL THEN
    INSERT INTO s21.issues(id,publisher_id,month,kind,message,details) VALUES(gen_random_uuid()::text,p.id,anchor->>'start_month','status_baseline','Confirmar antecedente de inactividad sin evidencia mensual suficiente.',details_value::text);changed:=changed+1;
   ELSIF old_issue.details::jsonb IS DISTINCT FROM details_value THEN
    UPDATE s21.issues SET details=details_value::text,version=version+1 WHERE id=old_issue.id;
   END IF;
  END LOOP;
 END LOOP;
 RETURN changed;
END;$$;

-- New privileges apply only to the explicitly named existing profiles.
UPDATE s21.profiles SET permissions=(SELECT jsonb_agg(DISTINCT value)::text FROM jsonb_array_elements(permissions::jsonb||'["reports.correct.group"]')) WHERE id IN ('admin','encargado');
REVOKE ALL ON SEQUENCE s21.publisher_code_seq FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION s21.next_publisher_code(),s21.protect_publisher_code(),s21.status_evidence_signature(text),s21.enqueue_publisher_reviews(text) FROM PUBLIC;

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
BEGIN
 SELECT * INTO p FROM s21.publishers WHERE id=p_publisher_id;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT * INTO checkpoint FROM s21.status_engine_checkpoints WHERE publisher_id=p.id;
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
  END IF;
  IF state_value NOT IN ('ACTIVO','INACTIVO') THEN streak:=0;CONTINUE; END IF;
  IF NOT s21.participation_confirmed(calendar.state,calendar.participation,calendar.quality) THEN
   streak:=0;sequence_ids:='[]';CONTINUE;
  END IF;
  IF calendar.participation='SI' THEN
   streak:=0;sequence_ids:='[]';
   IF state_value='INACTIVO' THEN
    IF month_value=anchor_month THEN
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
    event:=jsonb_build_object('value','INACTIVO','start_month',month_value,'origin','automatic','unverified',0,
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
 SELECT e->>'value' INTO state_value FROM jsonb_array_elements(output) e WHERE e->>'start_month'<=current_month
  AND coalesce(e->>'end_month','9999-12')>=current_month ORDER BY e->>'start_month' DESC LIMIT 1;
 RETURN jsonb_build_object('publisher_id',p.id,'current_status',p.status,'proposed_status',coalesce(state_value,p.status),
  'baseline_status',baseline,'since_month',since_month,'anchors',raw_anchors,'histories',output,'transitions',transitions,'warnings',warnings,'blocked',false,'cutoff',cutoff);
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


-- The installation only fills the new identity columns. Operational evidence is preserved.
DO $integrity$
DECLARE before_hash record;
BEGIN
 SELECT * INTO before_hash FROM pg_temp.s21_v22_integrity;
 IF before_hash.reports IS DISTINCT FROM (SELECT md5(string_agg(md5(to_jsonb(r)::text),'' ORDER BY id)) FROM s21.reports r)
  OR before_hash.histories IS DISTINCT FROM (SELECT md5(string_agg(md5(to_jsonb(h)::text),'' ORDER BY id)) FROM s21.histories h)
  OR before_hash.publishers IS DISTINCT FROM (SELECT md5(string_agg(md5((to_jsonb(p)-ARRAY['paternal_surname','maternal_surname','surname_review_pending','deaf','legacy_code','legacy_alias'])::text),'' ORDER BY id)) FROM s21.publishers p)
 THEN RAISE EXCEPTION 'La instalación modificó evidencia operativa; se revierte la transacción.'; END IF;
END;$integrity$;

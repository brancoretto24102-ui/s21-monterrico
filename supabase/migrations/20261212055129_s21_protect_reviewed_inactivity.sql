-- Technical function update only. No reconciliation or historical backfill.
SELECT pg_advisory_xact_lock(hashtextextended('s21:mutation',0));
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
CREATE TEMP TABLE s21_v24_integrity ON COMMIT DROP AS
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
 IF EXISTS(SELECT 1 FROM pg_temp.s21_v24_integrity v WHERE after_signatures->>v.name IS DISTINCT FROM v.signature) THEN
  RAISE EXCEPTION 'La migración alteró datos operativos; se revierte la transacción.';
 END IF;
END;$integrity$;

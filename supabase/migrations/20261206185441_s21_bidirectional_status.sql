-- Incremental only: installation never reconciles existing publisher histories.
-- Checkpoints contain only the status anchors of the affected publisher.
SELECT pg_advisory_xact_lock(hashtextextended('s21:mutation',0));
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
CREATE TEMP TABLE s21_v21_integrity ON COMMIT DROP AS
 SELECT (SELECT md5(string_agg(md5(to_jsonb(r)::text),'' ORDER BY id)) FROM s21.reports r) AS reports,
  (SELECT md5(string_agg(md5(to_jsonb(p)::text),'' ORDER BY id)) FROM s21.publishers p) AS publishers,
  (SELECT md5(string_agg(md5(to_jsonb(h)::text),'' ORDER BY id)) FROM s21.histories h) AS histories;

CREATE TABLE s21.status_engine_checkpoints (
 publisher_id text PRIMARY KEY REFERENCES s21.publishers(id),
 baseline_status text NOT NULL,
 since_month text NOT NULL,
 anchors jsonb NOT NULL,
 dirty boolean NOT NULL DEFAULT true,
 evaluated_through text,
 recorded_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE s21.status_engine_checkpoints ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON s21.status_engine_checkpoints FROM PUBLIC;

CREATE OR REPLACE FUNCTION s21.participation_confirmed(p_state text,p_participation text,p_quality text)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE SECURITY INVOKER SET search_path=pg_catalog,s21 AS $$
DECLARE flags jsonb;
BEGIN
 IF p_state IS NULL OR p_state NOT IN ('submitted','corrected') OR p_participation IS NULL OR p_participation NOT IN ('SI','NO') THEN RETURN false; END IF;
 BEGIN flags:=p_quality::jsonb; EXCEPTION WHEN invalid_text_representation THEN RETURN false; END;
 RETURN coalesce(jsonb_typeof(flags)='array' AND NOT (flags ? 'duplicado_conflictivo'),false);
END;$$;
CREATE OR REPLACE FUNCTION s21.inactivity_report_confirmed(p_state text,p_participation text,p_quality text)
RETURNS boolean LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path=pg_catalog,s21 AS $$
 SELECT p_participation='NO' AND s21.participation_confirmed(p_state,p_participation,p_quality);
$$;

CREATE OR REPLACE FUNCTION s21.status_plan(p_publisher_id text,p_as_of date DEFAULT (now() AT TIME ZONE 'America/Lima')::date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog,s21 AS $$
DECLARE
 p s21.publishers%ROWTYPE; checkpoint s21.status_engine_checkpoints%ROWTYPE;
 anchors jsonb; events jsonb:='[]'; output jsonb:='[]'; transitions jsonb:='[]'; warnings jsonb:='[]';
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
 baseline:=coalesce(checkpoint.baseline_status,CASE WHEN has_automatic THEN 'ACTIVO' ELSE p.status END);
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
     warnings:=warnings||jsonb_build_array('Participación y decisión manual coinciden en '||month_value||'; requiere revisión autorizada.');
    ELSE
     event:=jsonb_build_object('value','ACTIVO','start_month',month_value,'origin','automatic','unverified',0,
      'notes','Reactivación automática por participación confirmada.','report_id',calendar.id,'report_ids',jsonb_build_array(calendar.id),'initiated_by',calendar.updated_by);
     events:=events||jsonb_build_array(event);transitions:=transitions||jsonb_build_array(event);state_value:='ACTIVO';
    END IF;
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
  'baseline_status',baseline,'since_month',since_month,'anchors',anchors,'histories',output,'transitions',transitions,'warnings',warnings,'blocked',false,'cutoff',cutoff);
END;$$;

CREATE OR REPLACE FUNCTION s21.inactivity_candidates(p_as_of date DEFAULT (now() AT TIME ZONE 'America/Lima')::date,p_publisher_id text DEFAULT NULL)
RETURNS TABLE(publisher_id text,effective_month text,streak_start text,streak_end text,consecutive_months integer)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,s21 AS $$
 SELECT p.id,t->>'start_month',t->>'streak_start',t->>'start_month',jsonb_array_length(t->'report_ids')
 FROM s21.publishers p CROSS JOIN LATERAL s21.status_plan(p.id,p_as_of) plan
 CROSS JOIN LATERAL jsonb_array_elements(plan->'transitions') t
 WHERE (p_publisher_id IS NULL OR p.id=p_publisher_id) AND NOT (plan->>'blocked')::boolean AND t->>'value'='INACTIVO';
$$;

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
 SELECT coalesce(jsonb_agg(to_jsonb(h) ORDER BY start_month),'[]') INTO before_histories FROM s21.histories h WHERE publisher_id=p.id AND kind='status';
 SELECT EXISTS(SELECT 1 FROM jsonb_array_elements(before_histories) x WHERE x->>'origin' IN ('automatic','automatic_baseline','automatic_reconstruction')) INTO has_automatic;
 IF jsonb_array_length(plan->'warnings')>0 AND NOT EXISTS(SELECT 1 FROM s21.issues WHERE publisher_id=p.id AND kind='status_engine' AND state='pending') THEN
  INSERT INTO s21.issues(id,publisher_id,kind,message,details) VALUES(gen_random_uuid()::text,p.id,'status_engine','Revisar coincidencia entre participación y vigencia manual.',(plan->'warnings')::text);
 END IF;
 -- No transition means no fabricated baseline interval for an untouched publisher.
 IF NOT has_automatic AND jsonb_array_length(plan->'transitions')=0 AND p.status=plan->>'proposed_status' THEN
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
 FOR entry IN SELECT item FROM jsonb_array_elements(plan->'histories') item ORDER BY item->>'start_month' LOOP
  IF entry->>'origin' IN ('automatic','automatic_baseline') THEN
   INSERT INTO s21.histories(id,publisher_id,kind,value,start_month,end_month,notes,origin,unverified,created_by)
    VALUES(gen_random_uuid()::text,p.id,'status',entry->>'value',entry->>'start_month',entry->>'end_month',entry->>'notes',entry->>'origin',coalesce((entry->>'unverified')::integer,0),'Sistema');
  ELSE
   UPDATE s21.histories SET end_month=entry->>'end_month',version=version+1 WHERE id=entry->>'id' AND end_month IS DISTINCT FROM entry->>'end_month';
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
 PERFORM set_config('s21.state_engine',coalesce(old_flag,''),true);
 RETURN 1;
END;$$;

CREATE OR REPLACE FUNCTION s21.apply_automatic_inactivity(p_as_of date DEFAULT (now() AT TIME ZONE 'America/Lima')::date,p_publisher_id text DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path=pg_catalog,s21 AS $$
DECLARE r record; total integer:=0;
BEGIN
 IF p_publisher_id IS NOT NULL THEN RETURN s21.reconcile_status(p_publisher_id,p_as_of); END IF;
 -- Daily consistency checks touch only publishers changed since rollout or import.
 FOR r IN SELECT publisher_id FROM s21.status_engine_checkpoints WHERE dirty OR coalesce(evaluated_through,'')<to_char(date_trunc('month',p_as_of)-interval '1 month','YYYY-MM') ORDER BY publisher_id LOOP
  total:=total+s21.reconcile_status(r.publisher_id,p_as_of);
 END LOOP;
 RETURN total;
END;$$;

CREATE OR REPLACE FUNCTION s21.queue_status_evaluation(p_id text)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path=pg_catalog,s21 AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM s21.status_engine_checkpoints WHERE publisher_id=p_id) THEN UPDATE s21.status_engine_checkpoints SET dirty=true WHERE publisher_id=p_id;RETURN;END IF;
 INSERT INTO s21.status_engine_checkpoints(publisher_id,baseline_status,since_month,anchors)
 SELECT p.id,plan->>'baseline_status',plan->>'since_month',plan->'anchors' FROM s21.publishers p CROSS JOIN LATERAL s21.status_plan(p.id) plan
  WHERE p.id=p_id AND NOT coalesce((plan->>'blocked')::boolean,true)
 ON CONFLICT(publisher_id) DO UPDATE SET dirty=true;
END;$$;

CREATE OR REPLACE FUNCTION s21.evaluate_inactivity_after_report()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,s21 AS $$
DECLARE affected text;
BEGIN
 IF TG_OP='UPDATE' AND (NEW.participation,NEW.state,NEW.quality,NEW.month,NEW.publisher_id) IS NOT DISTINCT FROM (OLD.participation,OLD.state,OLD.quality,OLD.month,OLD.publisher_id) THEN RETURN NEW; END IF;
 affected:=CASE WHEN TG_OP='DELETE' THEN OLD.publisher_id ELSE NEW.publisher_id END;
 PERFORM s21.queue_status_evaluation(affected);
 IF TG_OP='UPDATE' AND OLD.publisher_id<>NEW.publisher_id THEN PERFORM s21.queue_status_evaluation(OLD.publisher_id);PERFORM s21.reconcile_status(OLD.publisher_id); END IF;
 PERFORM s21.reconcile_status(affected);
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END;$$;
DROP TRIGGER reports_automatic_inactivity ON s21.reports;
CREATE TRIGGER reports_automatic_inactivity AFTER INSERT OR UPDATE OR DELETE ON s21.reports FOR EACH ROW EXECUTE FUNCTION s21.evaluate_inactivity_after_report();

CREATE OR REPLACE FUNCTION s21.queue_status_after_history()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,s21 AS $$
DECLARE h s21.histories%ROWTYPE;
BEGIN
 IF current_setting('s21.state_engine',true)='running' THEN RETURN NULL; END IF;
 h:=CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
 IF h.kind<>'status' OR h.origin IN ('automatic','automatic_baseline','automatic_reconstruction') THEN RETURN NULL; END IF;
 IF TG_OP='UPDATE' AND (OLD.value,OLD.start_month,OLD.end_month,OLD.publisher_id,OLD.kind) IS NOT DISTINCT FROM (NEW.value,NEW.start_month,NEW.end_month,NEW.publisher_id,NEW.kind) THEN RETURN NULL; END IF;
 -- First-use anchors are already read from the complete current history.
 IF EXISTS(SELECT 1 FROM s21.status_engine_checkpoints WHERE publisher_id=h.publisher_id) THEN
  UPDATE s21.status_engine_checkpoints SET anchors=coalesce((SELECT jsonb_agg(a) FROM jsonb_array_elements(anchors) a WHERE a->>'id'<>h.id),'[]')
   ||CASE WHEN TG_OP='DELETE' THEN '[]'::jsonb ELSE jsonb_build_array(to_jsonb(h)) END,dirty=true WHERE publisher_id=h.publisher_id;
 ELSE
  PERFORM s21.queue_status_evaluation(h.publisher_id);
 END IF;
 RETURN NULL;
END;$$;
CREATE TRIGGER histories_queue_status AFTER INSERT OR UPDATE OR DELETE ON s21.histories FOR EACH ROW EXECUTE FUNCTION s21.queue_status_after_history();

-- Preserve the existing import-finalization trigger and cron job. Both now call the
-- central evaluator; no duplicate schedule, no global historical backfill.
DO $security$
DECLARE f record;
BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN REVOKE ALL ON s21.status_engine_checkpoints FROM anon; END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN REVOKE ALL ON s21.status_engine_checkpoints FROM authenticated; END IF;
 FOR f IN SELECT p.oid::regprocedure AS signature FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname='s21' AND p.proname IN ('participation_confirmed','status_plan','reconcile_status','queue_status_evaluation','queue_status_after_history') LOOP
  EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC',f.signature);
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM anon',f.signature); END IF;
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM authenticated',f.signature); END IF;
 END LOOP;
END;$security$;
UPDATE s21.profiles SET permissions=(SELECT jsonb_agg(DISTINCT value)::text FROM jsonb_array_elements(permissions::jsonb||'["expelled.read","inactivity.read","states.reconcile"]')) WHERE id='admin';

-- Verify, within the serialized migration, that no operational rows were rewritten.
DO $integrity$
DECLARE before_hash record;
BEGIN
 SELECT * INTO before_hash FROM pg_temp.s21_v21_integrity;
 IF before_hash.reports IS DISTINCT FROM (SELECT md5(string_agg(md5(to_jsonb(r)::text),'' ORDER BY id)) FROM s21.reports r)
  OR before_hash.publishers IS DISTINCT FROM (SELECT md5(string_agg(md5(to_jsonb(p)::text),'' ORDER BY id)) FROM s21.publishers p)
  OR before_hash.histories IS DISTINCT FROM (SELECT md5(string_agg(md5(to_jsonb(h)::text),'' ORDER BY id)) FROM s21.histories h)
 THEN RAISE EXCEPTION 'La migración alteró datos operativos; se revierte la transacción.'; END IF;
END;$integrity$;

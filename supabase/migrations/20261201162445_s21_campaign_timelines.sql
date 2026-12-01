-- Only the two service-level profiles receive permission to clear recorded report values.
UPDATE s21.profiles SET permissions=(permissions::jsonb || '["reports.clear"]'::jsonb)::text,version=version+1
WHERE id IN ('admin','gestor') AND NOT permissions::jsonb ? 'reports.clear';

CREATE FUNCTION s21.history_value(p_id text,p_kind text,p_month text,p_fallback text)
RETURNS text LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,s21 AS $$
 SELECT coalesce(
  (SELECT h.value FROM s21.histories h WHERE h.publisher_id=p_id AND h.kind=p_kind
   AND h.start_month<=p_month AND coalesce(h.end_month,'9999-12')>=p_month ORDER BY h.start_month DESC LIMIT 1),
  (SELECT h.value FROM s21.histories h WHERE h.publisher_id=p_id AND h.kind=p_kind
   AND NOT EXISTS(SELECT 1 FROM s21.histories old WHERE old.publisher_id=p_id AND old.kind=p_kind AND old.start_month<=p_month)
   ORDER BY h.start_month LIMIT 1),
  CASE WHEN p_kind='preaching' AND EXISTS(SELECT 1 FROM s21.histories h WHERE h.publisher_id=p_id AND h.kind=p_kind AND h.start_month<=p_month)
   THEN 'PUB' ELSE p_fallback END
 );
$$;

-- Keep stored current fields aligned even when nobody opens the app at a month boundary.
-- Read paths also resolve historical values; recorded reports are never reclassified here.
CREATE FUNCTION s21.sync_current_assignments(
 p_as_of date DEFAULT (now() AT TIME ZONE 'America/Lima')::date,p_publisher text DEFAULT NULL
) RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,s21 AS $$
DECLARE p s21.publishers%ROWTYPE; projected jsonb; previous jsonb; changed integer:=0; month_key text;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('s21:mutation',0));
 month_key:=to_char(p_as_of,'YYYY-MM');
 FOR p IN SELECT * FROM s21.publishers WHERE p_publisher IS NULL OR id=p_publisher FOR UPDATE LOOP
  previous:=jsonb_build_object('group_id',p.group_id,'preaching_type_id',p.preaching_type_id,'status',p.status,'role',p.role,'condition',p.condition);
  projected:=jsonb_build_object(
   'group_id',s21.history_value(p.id,'group',month_key,p.group_id),
   'preaching_type_id',s21.history_value(p.id,'preaching',month_key,p.preaching_type_id),
   'status',s21.history_value(p.id,'status',month_key,p.status),
   'role',s21.history_value(p.id,'role',month_key,p.role),
   'condition',s21.history_value(p.id,'condition',month_key,p.condition));
  IF previous IS DISTINCT FROM projected THEN
   UPDATE s21.publishers SET group_id=projected->>'group_id',preaching_type_id=projected->>'preaching_type_id',
    status=projected->>'status',role=projected->>'role',condition=projected->>'condition',version=version+1 WHERE id=p.id;
   INSERT INTO s21.audit(id,at,actor,action,entity,entity_id,before_json,after_json,reason)
    VALUES(gen_random_uuid()::text,now()::text,'Sistema','Actualizar vigencia actual','publishers',p.id,previous::text,projected::text,
     'Aplicación de las vigencias del mes '||month_key||'. Los informes anteriores se conservan.');
   changed:=changed+1;
  END IF;
 END LOOP;
 RETURN changed;
END;
$$;
REVOKE EXECUTE ON FUNCTION s21.history_value(text,text,text,text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION s21.sync_current_assignments(date,text) FROM PUBLIC;

DO $schedule$
BEGIN
 IF EXISTS(SELECT 1 FROM pg_available_extensions WHERE name='pg_cron') THEN
  CREATE EXTENSION IF NOT EXISTS pg_cron;
  PERFORM cron.schedule('s21-current-assignments','5 5 * * *',
   $command$SET statement_timeout='30s'; SELECT s21.sync_current_assignments();$command$);
 END IF;
END;$schedule$;
SELECT s21.sync_current_assignments();

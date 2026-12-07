-- The user will enter every record alias manually. Keep official names and legacy references.
SELECT pg_advisory_xact_lock(hashtextextended('s21:mutation',0));
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
CREATE TEMP TABLE s21_manual_alias_before ON COMMIT DROP AS SELECT * FROM s21.publishers;
CREATE TEMP TABLE s21_manual_alias_integrity ON COMMIT DROP AS
 SELECT (SELECT md5(string_agg(md5(to_jsonb(r)::text),'' ORDER BY id)) FROM s21.reports r) AS reports,
 (SELECT md5(string_agg(md5(to_jsonb(h)::text),'' ORDER BY id)) FROM s21.histories h) AS histories;

ALTER TABLE s21.publishers ALTER COLUMN alias SET DEFAULT '';
UPDATE s21.publishers SET alias='',version=version+1 WHERE alias<>'';
INSERT INTO s21.audit(id,at,actor,action,entity,entity_id,before_json,after_json,reason)
 SELECT gen_random_uuid()::text,to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'),
 'Sistema','Preparar apodo manual del registro','publishers',p.id,
 jsonb_build_object('alias',b.alias,'version',b.version)::text,
 jsonb_build_object('alias',p.alias,'version',p.version)::text,
 'Solicitud del usuario: dejar todos los apodos vacíos para completarlos manualmente. Nombre completo y referencias anteriores conservados.'
 FROM s21.publishers p JOIN s21_manual_alias_before b USING(id) WHERE b.alias<>'';

DO $integrity$
DECLARE snapshot record;
BEGIN
 SELECT * INTO snapshot FROM pg_temp.s21_manual_alias_integrity;
 IF EXISTS(SELECT 1 FROM s21.publishers p JOIN pg_temp.s21_manual_alias_before b USING(id)
   WHERE (to_jsonb(p)-ARRAY['alias','version']) IS DISTINCT FROM (to_jsonb(b)-ARRAY['alias','version']))
  OR EXISTS(SELECT 1 FROM s21.publishers WHERE alias<>'')
  OR snapshot.reports IS DISTINCT FROM (SELECT md5(string_agg(md5(to_jsonb(r)::text),'' ORDER BY id)) FROM s21.reports r)
  OR snapshot.histories IS DISTINCT FROM (SELECT md5(string_agg(md5(to_jsonb(h)::text),'' ORDER BY id)) FROM s21.histories h)
 THEN RAISE EXCEPTION 'La preparación de apodos modificó información fuera de su alcance; se revierte.'; END IF;
END;$integrity$;

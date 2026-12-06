CREATE TABLE s21.families (
  id text PRIMARY KEY,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 160),
  notes text NOT NULL DEFAULT '',
  active boolean NOT NULL,
  effective_on date NOT NULL,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by text NOT NULL,
  updated_by text NOT NULL,
  UNIQUE (id, active)
);

CREATE TABLE s21.family_members (
  family_id text NOT NULL,
  publisher_id text NOT NULL REFERENCES s21.publishers(id),
  role text NOT NULL CHECK (role IN ('father','mother','son','daughter')),
  active boolean NOT NULL,
  PRIMARY KEY (family_id, publisher_id),
  FOREIGN KEY (family_id, active) REFERENCES s21.families(id, active) ON UPDATE CASCADE
);
CREATE UNIQUE INDEX family_members_one_active ON s21.family_members(publisher_id) WHERE active;
CREATE UNIQUE INDEX family_members_one_parent ON s21.family_members(family_id, role) WHERE role IN ('father','mother');

CREATE TABLE s21.family_revisions (
  family_id text NOT NULL REFERENCES s21.families(id),
  version integer NOT NULL,
  effective_on date NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  recorded_by text NOT NULL,
  snapshot jsonb NOT NULL CHECK (jsonb_typeof(snapshot) = 'object'),
  reason text NOT NULL DEFAULT '',
  PRIMARY KEY (family_id, version)
);
CREATE INDEX family_revisions_cutoff ON s21.family_revisions(family_id, effective_on DESC, version DESC);

CREATE TABLE s21.alias_changes (
  id text PRIMARY KEY,
  publisher_id text NOT NULL REFERENCES s21.publishers(id),
  previous_alias text NOT NULL,
  new_alias text NOT NULL,
  publisher_version integer NOT NULL,
  changed_by text NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX alias_changes_publisher ON s21.alias_changes(publisher_id, changed_at DESC);

ALTER TABLE s21.families ENABLE ROW LEVEL SECURITY;
ALTER TABLE s21.family_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE s21.family_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE s21.alias_changes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON s21.families, s21.family_members, s21.family_revisions, s21.alias_changes FROM PUBLIC;
-- Keep the pre-release administrator permissions available for recovery.
CREATE TABLE s21.release_v2_checkpoint (
  profile_id text PRIMARY KEY,
  permissions text NOT NULL,
  snapshot jsonb NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE s21.release_v2_checkpoint ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON s21.release_v2_checkpoint FROM PUBLIC;
INSERT INTO s21.release_v2_checkpoint (profile_id,permissions,snapshot)
SELECT id,permissions,jsonb_build_object(
  'publishers',(SELECT COALESCE(jsonb_agg(to_jsonb(p)),'[]') FROM s21.publishers p),
  'reports',(SELECT COALESCE(jsonb_agg(to_jsonb(r)),'[]') FROM s21.reports r),
  'histories',(SELECT COALESCE(jsonb_agg(to_jsonb(h)),'[]') FROM s21.histories h),
  'groups',(SELECT COALESCE(jsonb_agg(to_jsonb(g)),'[]') FROM s21.groups g),
  'preaching_types',(SELECT COALESCE(jsonb_agg(to_jsonb(t)),'[]') FROM s21.preaching_types t),
  'campaigns',(SELECT COALESCE(jsonb_agg(to_jsonb(c)),'[]') FROM s21.campaigns c),
  'periods',(SELECT COALESCE(jsonb_agg(to_jsonb(p)),'[]') FROM s21.periods p),
  'corrections',(SELECT COALESCE(jsonb_agg(to_jsonb(c)),'[]') FROM s21.corrections c),
  'issues',(SELECT COALESCE(jsonb_agg(to_jsonb(i)),'[]') FROM s21.issues i),
  'catalogs',(SELECT COALESCE(jsonb_agg(to_jsonb(c)),'[]') FROM s21.catalogs c),
  'profiles',(SELECT COALESCE(jsonb_agg(to_jsonb(p)),'[]') FROM s21.profiles p),
  'users',(SELECT COALESCE(jsonb_agg(to_jsonb(u)),'[]') FROM s21.users u),
  'audit',(SELECT COALESCE(jsonb_agg(to_jsonb(a)),'[]') FROM s21.audit a),
  'imports',(SELECT COALESCE(jsonb_agg(to_jsonb(i)),'[]') FROM s21.imports i),
  'settings',(SELECT COALESCE(jsonb_agg(to_jsonb(s)),'[]') FROM s21.settings s),
  'assets',(SELECT COALESCE(jsonb_agg(jsonb_build_object('id',a.id,'content',encode(a.content,'base64'))),'[]') FROM s21.assets a)
) FROM s21.profiles WHERE id='admin';

-- Fresh and existing administrator profiles receive the same permissions.
UPDATE s21.profiles
SET permissions = (
  SELECT jsonb_agg(DISTINCT value)::text
  FROM jsonb_array_elements(permissions::jsonb || '["families.read","families.write","families.history","aliases.manage"]'::jsonb)
)
WHERE id = 'admin';

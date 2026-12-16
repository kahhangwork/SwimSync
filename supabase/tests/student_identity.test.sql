
BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(10);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  ('8b000000-0000-0000-0000-000000000001','ident-a','Identity Swim A','SWIM-IDTA'),
  ('8b000000-0000-0000-0000-000000000002','ident-b','Identity Swim B','SWIM-IDTB');

SELECT hasnt_column('public','students','age',
  'students.age is dropped — age is derived from date_of_birth, never stored');
SELECT has_column('public','students','date_of_birth',
  'date_of_birth remains, as the fact age is derived from');

INSERT INTO students (id, full_name, date_of_birth, assignment_status, tenant_id)
VALUES ('5b000000-0000-0000-0000-000000000001','Ethan Tan','2018-03-10',
        'unassigned','8b000000-0000-0000-0000-000000000001');

SELECT lives_ok($$
  INSERT INTO students (full_name, date_of_birth, assignment_status, tenant_id)
  VALUES ('Ethan Tan','2019-11-02','unassigned','8b000000-0000-0000-0000-000000000001')
$$, 'two children sharing a name are allowed when their birthdays differ');

SELECT throws_ok($$
  INSERT INTO students (full_name, date_of_birth, assignment_status, tenant_id)
  VALUES ('Ethan Tan','2018-03-10','unassigned','8b000000-0000-0000-0000-000000000001')
$$, '23505', NULL,
  'the same name + DOB twice in one business is rejected');

SELECT throws_ok($$
  INSERT INTO students (full_name, date_of_birth, assignment_status, tenant_id)
  VALUES ('  Ethan Tan  ','2018-03-10','unassigned','8b000000-0000-0000-0000-000000000001')
$$, '23505', NULL,
  'surrounding whitespace does not defeat the identity rule');

SELECT throws_ok($$
  INSERT INTO students (full_name, date_of_birth, assignment_status, tenant_id)
  VALUES ('ETHAN TAN','2018-03-10','unassigned','8b000000-0000-0000-0000-000000000001')
$$, '23505', NULL,
  'capitalisation does not defeat the identity rule');

SELECT lives_ok($$
  INSERT INTO students (full_name, date_of_birth, assignment_status, tenant_id)
  VALUES ('Ethan Tan','2018-03-10','unassigned','8b000000-0000-0000-0000-000000000002')
$$, 'the same child may exist at a DIFFERENT business');

INSERT INTO students (full_name, date_of_birth, assignment_status, tenant_id)
VALUES ('Noah Lim', NULL,'unassigned','8b000000-0000-0000-0000-000000000001');

SELECT lives_ok($$
  INSERT INTO students (full_name, date_of_birth, assignment_status, tenant_id)
  VALUES ('Noah Lim', NULL,'unassigned','8b000000-0000-0000-0000-000000000001')
$$, 'two students with no DOB do not collide — legacy rows stay insertable');

SELECT lives_ok($$
  INSERT INTO students (full_name, date_of_birth, assignment_status, tenant_id)
  VALUES ('Noah Lim','2020-01-05','unassigned','8b000000-0000-0000-0000-000000000001')
$$, 'a named child with a DOB coexists with same-named rows that have none');

SELECT * FROM finish();
ROLLBACK;

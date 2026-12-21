BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(26);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  ('8ec0de00-0000-0000-0000-000000000001','smc-home','SMC Home Swim','SWIM-SMCH'),
  ('8ec0de00-0000-0000-0000-000000000002','smc-dest','SMC Dest Swim','SWIM-SMCD');

INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
SELECT '00000000-0000-0000-0000-000000000000', u.id::uuid, 'authenticated','authenticated', u.email,
       crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
       jsonb_build_object('full_name', u.name, 'role', u.role), app_now(), app_now(), '','','',''
  FROM (VALUES
    ('7ec0de00-0000-0000-0000-000000000001','smc-p1@test.local','SMC Parent One','parent'),
    ('7ec0de00-0000-0000-0000-000000000002','smc-p2@test.local','SMC Parent Two','parent'),
    ('7ec0de00-0000-0000-0000-0000000000ff','smc-plat@test.local','SMC Platform','platform_admin')
  ) u(id, email, name, role);

INSERT INTO students (id, full_name, assignment_status, tenant_id, is_active) VALUES
  ('5ec0de00-0000-0000-0000-000000000001','SMC Kid','unassigned','8ec0de00-0000-0000-0000-000000000001',TRUE),
  ('5ec0de00-0000-0000-0000-000000000002','SMC Sibling','unassigned','8ec0de00-0000-0000-0000-000000000001',TRUE);

INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, '5ec0de00-0000-0000-0000-000000000001' FROM parents p
 WHERE p.profile_id='7ec0de00-0000-0000-0000-000000000001';
INSERT INTO parent_students (parent_id, student_id)
SELECT p.id, '5ec0de00-0000-0000-0000-000000000002' FROM parents p WHERE p.profile_id='7ec0de00-0000-0000-0000-000000000001';
INSERT INTO parent_tenants (parent_id, tenant_id, is_active)
SELECT p.id, '8ec0de00-0000-0000-0000-000000000001', TRUE FROM parents p
 WHERE p.profile_id IN ('7ec0de00-0000-0000-0000-000000000001','7ec0de00-0000-0000-0000-000000000002')
ON CONFLICT DO NOTHING;
INSERT INTO parent_tenant_balances (parent_id, tenant_id, credit_balance)
SELECT p.id, '8ec0de00-0000-0000-0000-000000000001', CASE WHEN p.profile_id='7ec0de00-0000-0000-0000-000000000001' THEN 10 ELSE 5.50 END
  FROM parents p WHERE p.profile_id IN ('7ec0de00-0000-0000-0000-000000000001','7ec0de00-0000-0000-0000-000000000002')
ON CONFLICT (parent_id, tenant_id) DO UPDATE SET credit_balance = EXCLUDED.credit_balance;

INSERT INTO coaches (id, profile_id, tenant_id)
SELECT '4ec0de00-0000-0000-0000-000000000001', '7ec0de00-0000-0000-0000-0000000000ff', '8ec0de00-0000-0000-0000-000000000001';
INSERT INTO class_categories (id, tenant_id, name) VALUES
  ('6ec0de00-0000-0000-0000-000000000001','8ec0de00-0000-0000-0000-000000000001','SMC Group');
INSERT INTO locations (id, tenant_id, name) VALUES
  ('3ec0de00-0000-0000-0000-000000000001','8ec0de00-0000-0000-0000-000000000001','SMC Pool');
INSERT INTO classes (id, tenant_id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT c.id::uuid, '8ec0de00-0000-0000-0000-000000000001', '4ec0de00-0000-0000-0000-000000000001', c.title, c.dow::day_of_week, '09:00','10:00',
       '3ec0de00-0000-0000-0000-000000000001', 30, '6ec0de00-0000-0000-0000-000000000001'
  FROM (VALUES ('2ec0de00-0000-0000-0000-000000000001','SMC Sat','saturday'),('2ec0de00-0000-0000-0000-000000000002','SMC Sun','sunday')) c(id,title,dow);
INSERT INTO student_class_enrolments (id, student_id, class_id, enrolled_at) VALUES
  ('1ec0de00-0000-0000-0000-000000000001','5ec0de00-0000-0000-0000-000000000001','2ec0de00-0000-0000-0000-000000000001', app_now());

CREATE FUNCTION pg_temp.move(p_shown jsonb) RETURNS void LANGUAGE sql AS $$
  SELECT reassign_student_tenant('5ec0de00-0000-0000-0000-000000000001','8ec0de00-0000-0000-0000-000000000002', p_shown) $$;
CREATE FUNCTION pg_temp.shown(p_over jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('from_tenant_id','8ec0de00-0000-0000-0000-000000000001',
    'enrolment_ids', jsonb_build_array('1ec0de00-0000-0000-0000-000000000001'),
    'credit', 10, 'stranded_credit', 0) || p_over $$;
CREATE FUNCTION pg_temp.home() RETURNS uuid LANGUAGE sql AS $$
  SELECT tenant_id FROM students WHERE id='5ec0de00-0000-0000-0000-000000000001' $$;

GRANT EXECUTE ON FUNCTION pg_temp.move(jsonb), pg_temp.shown(jsonb), pg_temp.home() TO authenticated;

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claims" TO '{"sub":"7ec0de00-0000-0000-0000-0000000000ff","role":"authenticated"}';

SELECT throws_like($$ SELECT pg_temp.move(pg_temp.shown('{"enrolment_ids":[]}')) $$, '%classes changed%',
  'an enrolment the admin was not shown refuses the move');
SELECT throws_like($$ SELECT pg_temp.move(pg_temp.shown('{"enrolment_ids":["1ec0de00-0000-0000-0000-000000000001","1ec0de00-0000-0000-0000-000000000009"]}')) $$,
  '%classes changed%', 'an enrolment that has since closed refuses the move');
SELECT throws_like($$ SELECT pg_temp.move(pg_temp.shown('{"credit":0,"stranded_credit":0}')) $$, '%credit changed%',
  'credit the admin was not shown refuses the move');
SELECT throws_like($$ SELECT pg_temp.move(pg_temp.shown('{"stranded_credit":10}')) $$, '%credit changed%',
  'the same total with a different stranded part refuses the move');
SELECT throws_like($$ SELECT pg_temp.move(pg_temp.shown('{"from_tenant_id":"8ec0de00-0000-0000-0000-000000000002"}')) $$,
  '%no longer at the business shown%', 'a child already moved elsewhere refuses the move');
SELECT throws_like($$ SELECT reassign_student_tenant('5ec0de00-0000-0000-0000-000000000001','8ec0de00-0000-0000-0000-000000000002') $$,
  '%page is out of date%', 'a page that does not say what it showed is refused');
SELECT throws_like($$ SELECT pg_temp.move('null') $$, '%p_shown must name%', 'a JSON null is refused too');
SELECT throws_like($$ SELECT pg_temp.move('{"credit":10}') $$, '%p_shown must name%', 'a partial p_shown is refused');
SELECT throws_like($$ SELECT pg_temp.move('[]') $$, '%p_shown must name%', 'a p_shown that is not an object is refused');
SELECT is(pg_temp.home(), '8ec0de00-0000-0000-0000-000000000001'::uuid, 'after every refusal the child has not moved');
SELECT is((SELECT count(*) FROM student_class_enrolments WHERE student_id='5ec0de00-0000-0000-0000-000000000001' AND is_active),
  1::bigint, 'and their class is still open');
SELECT is((SELECT count(*) FROM audit_log WHERE action='student_tenant_reassigned' AND entity_id='5ec0de00-0000-0000-0000-000000000001'),
  0::bigint, 'and nothing was audited');

RESET ROLE;
SAVEPOINT only_child;
DELETE FROM parent_students WHERE student_id='5ec0de00-0000-0000-0000-000000000002';
SET LOCAL ROLE authenticated;
SELECT throws_like($$ SELECT pg_temp.move(pg_temp.shown()) $$, '%credit changed%',
  'a sibling unlinked after confirmation makes the zero stranded amount stale');
SELECT lives_ok($$ SELECT pg_temp.move(pg_temp.shown('{"stranded_credit":10}')) $$,
  'moving the only linked child strands all of the parent''s credit');
ROLLBACK TO SAVEPOINT only_child;

INSERT INTO student_class_enrolments (id, student_id, class_id, enrolled_at) VALUES
  ('1ec0de00-0000-0000-0000-000000000002','5ec0de00-0000-0000-0000-000000000001','2ec0de00-0000-0000-0000-000000000002', app_now());
SET LOCAL ROLE authenticated;
SELECT throws_like($$ SELECT pg_temp.move(pg_temp.shown()) $$, '%classes changed%',
  'a class opened after the confirm was read refuses the move');
SAVEPOINT unknowns;
SELECT lives_ok($$ SELECT pg_temp.move(pg_temp.shown('{"enrolment_ids":null,"credit":null,"stranded_credit":null}')) $$,
  'what the admin was told could not be checked is not compared');
SELECT is(pg_temp.home(), '8ec0de00-0000-0000-0000-000000000002'::uuid, 'and the child moves');
ROLLBACK TO SAVEPOINT unknowns;

SELECT is(pg_temp.home(), '8ec0de00-0000-0000-0000-000000000001'::uuid, 'rolled back to the old business');
SELECT lives_ok($$ SELECT pg_temp.move(pg_temp.shown('{"enrolment_ids":["1ec0de00-0000-0000-0000-000000000002","1ec0de00-0000-0000-0000-000000000001"]}')) $$,
  'exactly what was shown, ids in any order, moves');
SELECT is(pg_temp.home(), '8ec0de00-0000-0000-0000-000000000002'::uuid, 'the child is at the new business');
SELECT is((SELECT count(*) FROM student_class_enrolments WHERE student_id='5ec0de00-0000-0000-0000-000000000001' AND is_active),
  0::bigint, 'both classes closed');
SELECT is((SELECT sum(credit_balance) FROM parent_tenant_balances WHERE tenant_id='8ec0de00-0000-0000-0000-000000000001'),
  15.50::numeric, 'the credit stays at the old business');

RESET ROLE;
SELECT is((SELECT b.credit_balance FROM parent_tenant_balances b JOIN parents p ON p.id=b.parent_id
  WHERE p.profile_id='7ec0de00-0000-0000-0000-000000000002' AND b.tenant_id='8ec0de00-0000-0000-0000-000000000001'),
  5.50::numeric, 'the unrelated parent keeps their own credit');
SELECT is((SELECT pt.is_active FROM parent_tenants pt JOIN parents p ON p.id=pt.parent_id
  WHERE p.profile_id='7ec0de00-0000-0000-0000-000000000002' AND pt.tenant_id='8ec0de00-0000-0000-0000-000000000001'),
  TRUE, 'the unrelated parent stays active at the old business');
SELECT is((SELECT count(*) FROM parent_tenants pt JOIN parents p ON p.id=pt.parent_id
  WHERE p.profile_id='7ec0de00-0000-0000-0000-000000000002' AND pt.tenant_id='8ec0de00-0000-0000-0000-000000000002'),
  0::bigint, 'the unrelated parent gains no destination membership');

SELECT * FROM finish();
ROLLBACK;

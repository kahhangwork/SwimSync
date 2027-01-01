
BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(81);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

CREATE TEMP TABLE f AS
SELECT
  '2026-09-15'::date AS d0,
  '2026-09-08'::date AS d7,
  '2026-09-01'::date AS d14,
  '2026-08-25'::date AS d21,
  '2026-08-18'::date AS d28,
  '2026-08-11'::date AS d35,
  '2026-08-04'::date AS d42,
  '2026-07-28'::date AS d49,
  '2026-08-01'::date AS sws,
  'tuesday'::text    AS dow;
ALTER TABLE f ADD COLUMN x DATE;
UPDATE f SET x = sws - 1 - ((EXTRACT(DOW FROM sws - 1)::int - EXTRACT(DOW FROM d0)::int + 7) % 7);
GRANT SELECT ON f TO PUBLIC;

INSERT INTO tenants (id, slug, display_name, join_code, created_at) VALUES
  ('f6000000-0000-0000-0000-0000000000a0','w6-t','W6 T','SWIM-W6TT', app_now() - INTERVAL '200 days'),
  ('f6000000-0000-0000-0000-0000000000b0','w6-t2','W6 T2','SWIM-W6T2', app_now() - INTERVAL '200 days');

CREATE OR REPLACE FUNCTION pg_temp.mkuser(p_id UUID, p_email TEXT, p_meta JSONB) RETURNS VOID AS $$
  INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
    updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  VALUES ('00000000-0000-0000-0000-000000000000', p_id, 'authenticated', 'authenticated',
    p_email, crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}', p_meta,
    app_now(), app_now(), '', '', '', '') $$ LANGUAGE sql;

SELECT pg_temp.mkuser('f6100000-0000-0000-0000-0000000000a1','w6-owner@test.local',
  '{"full_name":"W6 Owner","role":"tenant_admin","tenant_id":"f6000000-0000-0000-0000-0000000000a0"}');
SELECT pg_temp.mkuser('f6100000-0000-0000-0000-0000000000b1','w6-owner2@test.local',
  '{"full_name":"W6 Owner2","role":"tenant_admin","tenant_id":"f6000000-0000-0000-0000-0000000000b0"}');
SELECT pg_temp.mkuser('f6100000-0000-0000-0000-0000000000c1','w6-coach1@test.local',
  '{"full_name":"W6 Coach1","role":"coach","tenant_id":"f6000000-0000-0000-0000-0000000000a0"}');
SELECT pg_temp.mkuser('f6100000-0000-0000-0000-0000000000c2','w6-coach2@test.local',
  '{"full_name":"W6 Coach2","role":"coach","tenant_id":"f6000000-0000-0000-0000-0000000000a0"}');
SELECT pg_temp.mkuser('f6100000-0000-0000-0000-0000000000e1','w6-frontdesk@test.local',
  jsonb_build_object('role','tenant_admin','tenant_id','f6000000-0000-0000-0000-0000000000a0','admin_role_id',
    (SELECT id FROM tenant_roles WHERE tenant_id='f6000000-0000-0000-0000-0000000000a0' AND standard_key='front_desk')));
SELECT pg_temp.mkuser(('f6100000-0000-0000-0000-0000000000d' || n)::uuid, 'w6-parent' || n || '@test.local',
  jsonb_build_object('full_name','W6 Parent ' || n,'role','parent'))
  FROM generate_series(1, 5) n;
UPDATE tenants SET owner_profile_id = 'f6100000-0000-0000-0000-0000000000a1' WHERE id = 'f6000000-0000-0000-0000-0000000000a0';
UPDATE tenants SET owner_profile_id = 'f6100000-0000-0000-0000-0000000000b1' WHERE id = 'f6000000-0000-0000-0000-0000000000b0';

CREATE TEMP TABLE ids (k TEXT PRIMARY KEY, v UUID);
GRANT SELECT ON ids TO PUBLIC;
INSERT INTO ids
SELECT 'P' || n, p.id FROM generate_series(1, 5) n
  JOIN profiles pr ON pr.email = 'w6-parent' || n || '@test.local'
  JOIN parents p ON p.profile_id = pr.id;
INSERT INTO ids SELECT 'coach1', id FROM coaches WHERE profile_id = 'f6100000-0000-0000-0000-0000000000c1';
INSERT INTO ids SELECT 'coach2', id FROM coaches WHERE profile_id = 'f6100000-0000-0000-0000-0000000000c2';
CREATE OR REPLACE FUNCTION pg_temp.id(p_k TEXT) RETURNS UUID AS $$ SELECT v FROM ids WHERE k = p_k $$ LANGUAGE sql STABLE;

INSERT INTO parent_tenants (parent_id, tenant_id)
SELECT pg_temp.id('P' || n), 'f6000000-0000-0000-0000-0000000000a0' FROM generate_series(1, 5) n;
INSERT INTO parent_tenants (parent_id, tenant_id) VALUES (pg_temp.id('P1'), 'f6000000-0000-0000-0000-0000000000b0');

INSERT INTO class_categories (id, tenant_id, name) VALUES
  ('f6400000-0000-0000-0000-000000000001','f6000000-0000-0000-0000-0000000000a0','W6 Group'),
  ('f6400000-0000-0000-0000-000000000002','f6000000-0000-0000-0000-0000000000a0','W6 Private'),
  ('f6400000-0000-0000-0000-000000000003','f6000000-0000-0000-0000-0000000000b0','W6 Group2');
INSERT INTO locations (id, tenant_id, name) VALUES
  ('f6800000-0000-0000-0000-000000000001','f6000000-0000-0000-0000-0000000000a0','W6 Pool');

INSERT INTO classes (id, tenant_id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT v.id, 'f6000000-0000-0000-0000-0000000000a0', pg_temp.id(v.coach), v.title, (SELECT dow FROM f)::day_of_week,
       v.st, v.et, 'f6800000-0000-0000-0000-000000000001', 30.00, v.cat
  FROM (VALUES
    ('f6500000-0000-0000-0000-000000000001'::uuid,'coach1','W6 Dolphins','09:00'::time,'10:00'::time,'f6400000-0000-0000-0000-000000000001'::uuid),
    ('f6500000-0000-0000-0000-000000000002'::uuid,'coach1','W6 Private','10:00'::time,'11:00'::time,'f6400000-0000-0000-0000-000000000002'::uuid),
    ('f6500000-0000-0000-0000-000000000003'::uuid,'coach2','W6 Sharks','13:00'::time,'14:00'::time,'f6400000-0000-0000-0000-000000000001'::uuid),
    ('f6500000-0000-0000-0000-000000000004'::uuid,'coach1','W6 Retired','11:00'::time,'12:00'::time,'f6400000-0000-0000-0000-000000000001'::uuid)
  ) v(id, coach, title, st, et, cat);
UPDATE classes SET is_active = FALSE, deactivated_at = app_now() - INTERVAL '45 days'
 WHERE id = 'f6500000-0000-0000-0000-000000000004';

INSERT INTO students (id, full_name, assignment_status, is_active, tenant_id) VALUES
  ('f6300000-0000-0000-0000-000000000001','W6 Ava','assigned',TRUE,'f6000000-0000-0000-0000-0000000000a0'),
  ('f6300000-0000-0000-0000-000000000002','W6 Ben','assigned',TRUE,'f6000000-0000-0000-0000-0000000000a0'),
  ('f6300000-0000-0000-0000-000000000003','W6 Cai','assigned',TRUE,'f6000000-0000-0000-0000-0000000000a0'),
  ('f6300000-0000-0000-0000-000000000004','W6 Dee','assigned',TRUE,'f6000000-0000-0000-0000-0000000000a0'),
  ('f6300000-0000-0000-0000-000000000005','W6 Eli','assigned',TRUE,'f6000000-0000-0000-0000-0000000000a0'),
  ('f6300000-0000-0000-0000-000000000006','W6 Fay','assigned',TRUE,'f6000000-0000-0000-0000-0000000000a0'),
  ('f6300000-0000-0000-0000-000000000007','W6 Gus','assigned',TRUE,'f6000000-0000-0000-0000-0000000000a0');
INSERT INTO parent_students (parent_id, student_id) VALUES
  (pg_temp.id('P1'),'f6300000-0000-0000-0000-000000000001'), (pg_temp.id('P1'),'f6300000-0000-0000-0000-000000000002'),
  (pg_temp.id('P2'),'f6300000-0000-0000-0000-000000000003'),
  (pg_temp.id('P3'),'f6300000-0000-0000-0000-000000000004'), (pg_temp.id('P3'),'f6300000-0000-0000-0000-000000000005'),
  (pg_temp.id('P4'),'f6300000-0000-0000-0000-000000000006'),
  (pg_temp.id('P5'),'f6300000-0000-0000-0000-000000000007');

INSERT INTO student_class_enrolments (student_id, class_id, enrolled_at, is_active)
SELECT s, c, (d::timestamp + TIME '12:00') AT TIME ZONE 'Asia/Singapore', TRUE
  FROM (VALUES
    ('f6300000-0000-0000-0000-000000000001'::uuid,'f6500000-0000-0000-0000-000000000001'::uuid,(SELECT d42 FROM f)),
    ('f6300000-0000-0000-0000-000000000002'::uuid,'f6500000-0000-0000-0000-000000000001'::uuid,(SELECT d42 FROM f)),
    ('f6300000-0000-0000-0000-000000000001'::uuid,'f6500000-0000-0000-0000-000000000002'::uuid,(SELECT d42 FROM f)),
    ('f6300000-0000-0000-0000-000000000003'::uuid,'f6500000-0000-0000-0000-000000000001'::uuid,(SELECT d0 FROM f)),
    ('f6300000-0000-0000-0000-000000000004'::uuid,'f6500000-0000-0000-0000-000000000001'::uuid,(SELECT d0 FROM f)),
    ('f6300000-0000-0000-0000-000000000005'::uuid,'f6500000-0000-0000-0000-000000000001'::uuid,(SELECT d0 FROM f)),
    ('f6300000-0000-0000-0000-000000000006'::uuid,'f6500000-0000-0000-0000-000000000001'::uuid,(SELECT d0 FROM f)),
    ('f6300000-0000-0000-0000-000000000007'::uuid,'f6500000-0000-0000-0000-000000000001'::uuid,(SELECT x FROM f))
  ) v(s, c, d);

INSERT INTO package_products (id, tenant_id, name, category_id, lesson_count, rate_per_lesson, validity_weeks) VALUES
  ('f6600000-0000-0000-0000-000000000001','f6000000-0000-0000-0000-0000000000a0','G3','f6400000-0000-0000-0000-000000000001',3,40.00,20),
  ('f6600000-0000-0000-0000-000000000002','f6000000-0000-0000-0000-0000000000a0','G2','f6400000-0000-0000-0000-000000000001',2,40.00,20),
  ('f6600000-0000-0000-0000-000000000003','f6000000-0000-0000-0000-0000000000a0','G1','f6400000-0000-0000-0000-000000000001',1,40.00,20),
  ('f6600000-0000-0000-0000-000000000004','f6000000-0000-0000-0000-0000000000a0','A5',NULL,5,30.00,20),
  ('f6600000-0000-0000-0000-000000000005','f6000000-0000-0000-0000-0000000000b0','T2A',NULL,5,30.00,20);

CREATE OR REPLACE FUNCTION pg_temp.sell(p_id UUID, p_parent TEXT, p_product UUID, p_start DATE) RETURNS VOID AS $$
  INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status, start_date)
  SELECT p_id, pr.tenant_id, pg_temp.id(p_parent), p_product, 'active', p_start
    FROM package_products pr WHERE pr.id = p_product $$ LANGUAGE sql;
SELECT pg_temp.sell('f6700000-0000-0000-0000-000000000001','P1','f6600000-0000-0000-0000-000000000001',(SELECT d42 FROM f));
SELECT pg_temp.sell('f6700000-0000-0000-0000-000000000009','P1','f6600000-0000-0000-0000-000000000005',(SELECT d49 FROM f));

CREATE OR REPLACE FUNCTION pg_temp.s(p_class UUID, p_date DATE) RETURNS UUID AS $$
DECLARE v UUID;
BEGIN
  SELECT id INTO v FROM lesson_sessions WHERE class_id = p_class AND session_date = p_date;
  IF v IS NULL THEN
    INSERT INTO lesson_sessions (class_id, session_date, start_time, end_time)
    SELECT id, p_date, start_time, end_time FROM classes WHERE id = p_class RETURNING id INTO v;
  END IF;
  RETURN v;
END $$ LANGUAGE plpgsql;
CREATE OR REPLACE FUNCTION pg_temp.mark(p_class UUID, p_date DATE, p_student UUID, p_status TEXT) RETURNS VOID AS $$
  INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
  VALUES (pg_temp.s(p_class, p_date), p_student, p_status::attendance_status, 'f6100000-0000-0000-0000-0000000000c1')
  ON CONFLICT (lesson_session_id, student_id) DO UPDATE SET status = EXCLUDED.status $$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.live(p_class UUID, p_date DATE, p_student UUID) RETURNS INTEGER AS $$
  SELECT count(*)::int FROM package_applications pa JOIN lesson_sessions ls ON ls.id = pa.lesson_session_id
   WHERE ls.class_id = p_class AND ls.session_date = p_date AND pa.student_id = p_student AND pa.reversed_at IS NULL $$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.apps(p_class UUID, p_date DATE, p_student UUID) RETURNS INTEGER AS $$
  SELECT count(*)::int FROM package_applications pa JOIN lesson_sessions ls ON ls.id = pa.lesson_session_id
   WHERE ls.class_id = p_class AND ls.session_date = p_date AND pa.student_id = p_student $$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.rem(p_pkg UUID) RETURNS NUMERIC AS $$
  SELECT value_remaining FROM parent_packages WHERE id = p_pkg $$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.as_user(p_uid TEXT) RETURNS VOID AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true) $$ LANGUAGE sql;
GRANT EXECUTE ON FUNCTION pg_temp.as_user(TEXT), pg_temp.id(TEXT) TO authenticated;

CREATE FUNCTION pg_temp.shown(p_package uuid) RETURNS text LANGUAGE sql AS $$
  SELECT package_backlog_page(p_package, NULL, NULL,
    '{"search":"","searchField":"all","filters":{},"sort":{"key":"session_date","dir":"asc"},"offset":0,"limit":50}')
    #>> '{summary,fingerprint}' $$;
CREATE FUNCTION pg_temp.draw_shown(p_package uuid) RETURNS integer LANGUAGE sql AS $$
  SELECT draw_previewed_lessons(p_package, NULL, NULL, pg_temp.shown(p_package)) $$;
GRANT EXECUTE ON FUNCTION pg_temp.shown(uuid), pg_temp.draw_shown(uuid) TO authenticated;
SAVEPOINT backlog_ties;
INSERT INTO classes (id,tenant_id,coach_id,title,day_of_week,start_time,end_time,location_id,price_per_lesson,category_id)
SELECT ('f6500000-0000-0000-0000-00000000001'||n)::uuid,'f6000000-0000-0000-0000-0000000000a0',
  pg_temp.id(coach),label,'tuesday',st,st+interval '30 minutes','f6800000-0000-0000-0000-000000000001',
  price,'f6400000-0000-0000-0000-000000000001'
FROM (VALUES (1,'coach1','Later',time '08:00',60),(3,'coach2','Tied',time '07:00',50),
             (2,'coach1','Earlier',time '07:00',30)) v(n,coach,label,st,price);
INSERT INTO lesson_sessions (id,class_id,session_date,start_time,end_time)
SELECT ('f6900000-0000-0000-0000-00000000001'||right(id::text,1))::uuid,id,app_today(),start_time,end_time
FROM classes WHERE id::text LIKE 'f6500000-0000-0000-0000-00000000001%' ORDER BY start_time DESC,id DESC;
INSERT INTO attendance (lesson_session_id,student_id,status,marked_by)
SELECT id,'f6300000-0000-0000-0000-000000000004','present','f6100000-0000-0000-0000-0000000000c1'
FROM lesson_sessions WHERE id::text LIKE 'f6900000-0000-0000-0000-00000000001%' ORDER BY start_time DESC,id DESC;
SELECT pg_temp.sell('f6700000-0000-0000-0000-000000000011','P3','f6600000-0000-0000-0000-000000000003',(SELECT d7 FROM f));

CREATE FUNCTION pg_temp.backlog(patch jsonb DEFAULT '{}',col text DEFAULT '') RETURNS jsonb LANGUAGE plpgsql AS $$
BEGIN
  RETURN package_backlog_table('f6700000-0000-0000-0000-000000000011',
    '{"search":"","searchField":"all","filters":{},"sort":{"key":"session_date","dir":"asc"},"offset":0,"limit":1}'::jsonb || patch,col);
END
$$;
GRANT EXECUTE ON FUNCTION pg_temp.backlog(jsonb,text) TO authenticated;
SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user('f6100000-0000-0000-0000-0000000000a1');
SELECT is((SELECT array_agg(class_title ORDER BY ord) FROM package_backlog_preview(
  'f6700000-0000-0000-0000-000000000011') WITH ORDINALITY t(d,s,n,class_title,p,pn,paid,ord)),
  ARRAY['Earlier','Tied','Later'],'same child and day use lesson start then session ID');
SELECT is((SELECT class_title FROM package_backlog_preview('f6700000-0000-0000-0000-000000000011') WHERE funds_this),
  'Earlier','the single credit pays the earlier S$30 class before the S$60 class');
SELECT is((SELECT array_agg(pg_temp.backlog(jsonb_build_object('offset',n))#>>'{rows,0,class_title}' ORDER BY n)
           FROM generate_series(0,2) n),ARRAY['Earlier','Tied','Later'],'one-row pages preserve draw priority');
SELECT ok(pg_temp.backlog() @> '{"total":3,"rows":[{"funds_this":true,
  "id":"f6900000-0000-0000-0000-000000000012:f6300000-0000-0000-0000-000000000004"}]}',
  'preview identity includes session and student');
SELECT ok(pg_temp.backlog('{"filters":{"class_title":["f6500000-0000-0000-0000-000000000011"]}}')
  @> '{"total":1,"scopeTotal":3,"rows":[{"class_title":"Later","funds_this":false}],
    "summary":{"total":3,"thisPackage":1,"otherPackage":0,"adhoc":2}}',
  'filtering out the funded class never redirects the credit or narrows the draw summary');
SELECT ok(pg_temp.backlog('{}','student_name') @> '{"total":1,"rows":[{"value":"f6300000-0000-0000-0000-000000000004"}]}',
  'student choices identify the child');
SELECT ok(pg_temp.backlog('{"limit":3}','class_title') @> '{"total":3,"rows":[{"value":"f6500000-0000-0000-0000-000000000013"}]}',
  'class choices include lessons beyond the first page');
SELECT throws_ok($$SELECT pg_temp.backlog('{"tenant_id":"other"}')$$,'22023','invalid_parameter_value','reject injected scope');
SELECT pg_temp.as_user('f6100000-0000-0000-0000-0000000000b1');
SELECT throws_ok('SELECT pg_temp.backlog()','42501','insufficient_privilege','another tenant cannot see lessons or totals');
SELECT pg_temp.as_user('f6100000-0000-0000-0000-0000000000d3');
SELECT throws_ok($$SELECT pg_temp.backlog('{}','student_name')$$,'42501','insufficient_privilege','a parent cannot enumerate choices');
SELECT pg_temp.as_user('f6100000-0000-0000-0000-0000000000c1');
SELECT throws_ok('SELECT pg_temp.backlog()','42501','insufficient_privilege','coach cannot read the preview');
SELECT pg_temp.as_user('f6100000-0000-0000-0000-0000000000a1');
SELECT throws_ok($$SELECT draw_package_backlog('f6700000-0000-0000-0000-000000000011')$$,'PK005',
  'This page is out of date, so nothing was drawn. Reload the page, then check marked lessons again.',
  'the old draw tells an open page to reload');
SELECT is((SELECT value_remaining FROM parent_packages WHERE id='f6700000-0000-0000-0000-000000000011'),40::numeric,
  'and leaves the credit, although a lesson is waiting');
SELECT is(pg_temp.draw_shown('f6700000-0000-0000-0000-000000000011'),1,'draw spends exactly one lesson');
RESET ROLE;
SELECT is((SELECT lesson_session_id FROM package_applications
  WHERE parent_package_id='f6700000-0000-0000-0000-000000000011' AND reversed_at IS NULL),
  'f6900000-0000-0000-0000-000000000012'::uuid,'actual debit matches the preview');
SELECT is(pg_temp.rem('f6700000-0000-0000-0000-000000000011'),0::numeric,'no credit remains');
SELECT pg_temp.mark('f6500000-0000-0000-0000-000000000012',app_today(),'f6300000-0000-0000-0000-000000000005','present');
SELECT pg_temp.mark('f6500000-0000-0000-0000-000000000011',(SELECT d7 FROM f),'f6300000-0000-0000-0000-000000000005','present');
SET LOCAL ROLE authenticated;
SELECT is((SELECT array_agg(student_name||'/'||class_title ORDER BY ord)
  FROM package_backlog_preview('f6700000-0000-0000-0000-000000000011')
    WITH ORDINALITY t(d,s,student_name,class_title,p,pn,paid,ord)),
  ARRAY['W6 Eli/Later','W6 Dee/Tied','W6 Dee/Later','W6 Eli/Earlier'],'date and student still take priority over time');
RESET ROLE;
ROLLBACK TO SAVEPOINT backlog_ties;

SELECT pg_temp.mark('f6500000-0000-0000-0000-000000000001', (SELECT d42 FROM f), 'f6300000-0000-0000-0000-000000000001', 'absent');
SELECT is(pg_temp.apps('f6500000-0000-0000-0000-000000000001', (SELECT d42 FROM f), 'f6300000-0000-0000-0000-000000000001'),
  0, '1: an absent mark writes no draw');

SELECT pg_temp.mark('f6500000-0000-0000-0000-000000000001', (SELECT d42 FROM f), 'f6300000-0000-0000-0000-000000000001', 'absent');
SELECT pg_temp.as_user('f6100000-0000-0000-0000-0000000000c1');
SET LOCAL ROLE authenticated;
SELECT lives_ok($$
  UPDATE attendance SET status = 'present'
   WHERE student_id = 'f6300000-0000-0000-0000-000000000001'
     AND lesson_session_id = (SELECT id FROM lesson_sessions WHERE class_id = 'f6500000-0000-0000-0000-000000000001'
                                AND session_date = (SELECT d42 FROM f)) $$,
  '2: the coach marks present (the coach cannot write parent_packages)');
RESET ROLE;
SELECT is(pg_temp.rem('f6700000-0000-0000-0000-000000000001'), 80.00::numeric, '2b: ...and it drew one lesson at the locked rate (120 → 80)');
SELECT is((SELECT lesson_date FROM package_applications WHERE parent_package_id = 'f6700000-0000-0000-0000-000000000001'
            AND reversed_at IS NULL), (SELECT d42 FROM f), '2c: the draw snapshots the lesson date');

SELECT pg_temp.mark('f6500000-0000-0000-0000-000000000001', (SELECT d42 FROM f), 'f6300000-0000-0000-0000-000000000001', 'present');
SELECT is(pg_temp.apps('f6500000-0000-0000-0000-000000000001', (SELECT d42 FROM f), 'f6300000-0000-0000-0000-000000000001')
          || '/' || pg_temp.rem('f6700000-0000-0000-0000-000000000001'),
  '1/80.00', '3: re-saving present unchanged writes no ledger row and moves no balance');

SELECT pg_temp.mark('f6500000-0000-0000-0000-000000000001', (SELECT d42 FROM f), 'f6300000-0000-0000-0000-000000000001', 'absent');
SELECT is(pg_temp.live('f6500000-0000-0000-0000-000000000001', (SELECT d42 FROM f), 'f6300000-0000-0000-0000-000000000001')
          || '/' || pg_temp.rem('f6700000-0000-0000-0000-000000000001'),
  '0/120.00', '4: present → absent returns the lesson to the package');
SELECT pg_temp.mark('f6500000-0000-0000-0000-000000000001', (SELECT d42 FROM f), 'f6300000-0000-0000-0000-000000000001', 'present');
SELECT is(pg_temp.apps('f6500000-0000-0000-0000-000000000001', (SELECT d42 FROM f), 'f6300000-0000-0000-0000-000000000001')
          || '/' || pg_temp.live('f6500000-0000-0000-0000-000000000001', (SELECT d42 FROM f), 'f6300000-0000-0000-0000-000000000001')
          || '/' || pg_temp.rem('f6700000-0000-0000-0000-000000000001'),
  '2/1/80.00', '5: absent → present draws AGAIN (a new row; the returned one stays as history)');

SELECT throws_ok($$
  INSERT INTO package_applications (parent_package_id, amount, lesson_session_id, student_id, lesson_date)
  VALUES ('f6700000-0000-0000-0000-000000000001', 40, pg_temp.s('f6500000-0000-0000-0000-000000000001', (SELECT d42 FROM f)),
          'f6300000-0000-0000-0000-000000000001', (SELECT d42 FROM f)) $$,
  '23505', NULL, '6: a second LIVE draw for the same lesson is refused by the unique index');
SELECT throws_ok($$
  INSERT INTO invoice_items (invoice_id, student_id, lesson_session_id, attendance_status, amount, class_title, session_date)
  VALUES (gen_random_uuid(), 'f6300000-0000-0000-0000-000000000001',
          pg_temp.s('f6500000-0000-0000-0000-000000000001', (SELECT d42 FROM f)), 'present', 30, 'W6 Dolphins', (SELECT d42 FROM f)) $$,
  'PK002', NULL, '7: an invoice line for a drawn lesson is refused (PK002 backstop)');

INSERT INTO invoices (id, parent_id, tenant_id, billing_month, gross_amount, net_amount, reference_number, public_token)
VALUES ('f6900000-0000-0000-0000-000000000001', pg_temp.id('P1'), 'f6000000-0000-0000-0000-0000000000a0',
        to_char((SELECT d42 FROM f), 'YYYY-MM'), 30, 30, 'INV-W6-0001', 'w6-token-0001');
INSERT INTO invoice_items (invoice_id, student_id, lesson_session_id, attendance_status, amount, class_title, session_date)
VALUES ('f6900000-0000-0000-0000-000000000001', 'f6300000-0000-0000-0000-000000000002',
        pg_temp.s('f6500000-0000-0000-0000-000000000001', (SELECT d42 FROM f)), 'present', 30, 'W6 Dolphins', (SELECT d42 FROM f));
SELECT pg_temp.mark('f6500000-0000-0000-0000-000000000001', (SELECT d42 FROM f), 'f6300000-0000-0000-0000-000000000002', 'present');
SELECT is(pg_temp.apps('f6500000-0000-0000-0000-000000000001', (SELECT d42 FROM f), 'f6300000-0000-0000-0000-000000000002'),
  0, '8: marking present a lesson that already has an invoice line draws nothing');
SELECT pg_temp.mark('f6500000-0000-0000-0000-000000000001', (SELECT d42 FROM f), 'f6300000-0000-0000-0000-000000000002', 'absent');
SELECT pg_temp.mark('f6500000-0000-0000-0000-000000000001', (SELECT d42 FROM f), 'f6300000-0000-0000-0000-000000000002', 'present');
SELECT pg_temp.mark('f6500000-0000-0000-0000-000000000001', (SELECT d42 FROM f), 'f6300000-0000-0000-0000-000000000002', 'absent');
SELECT is(pg_temp.apps('f6500000-0000-0000-0000-000000000001', (SELECT d42 FROM f), 'f6300000-0000-0000-0000-000000000002')
          || '/' || pg_temp.rem('f6700000-0000-0000-0000-000000000001'),
  '0/80.00', '9: an invoiced lesson flipped absent→present→absent writes no marking-time row (the credit-note path owns it)');

SELECT pg_temp.mark('f6500000-0000-0000-0000-000000000002', (SELECT d42 FROM f), 'f6300000-0000-0000-0000-000000000001', 'present');
SELECT is(pg_temp.apps('f6500000-0000-0000-0000-000000000002', (SELECT d42 FROM f), 'f6300000-0000-0000-0000-000000000001'),
  0, '10: a Private lesson does not draw a Group package (category scope)');
SELECT pg_temp.mark('f6500000-0000-0000-0000-000000000001', (SELECT d49 FROM f), 'f6300000-0000-0000-0000-000000000002', 'present');
SELECT is(pg_temp.apps('f6500000-0000-0000-0000-000000000001', (SELECT d49 FROM f), 'f6300000-0000-0000-0000-000000000002'),
  0, '11: a lesson before the package start date does not draw (window)');
SELECT pg_temp.mark('f6500000-0000-0000-0000-000000000001', (SELECT d35 FROM f), 'f6300000-0000-0000-0000-000000000001', 'trial_paid');
SELECT is(pg_temp.rem('f6700000-0000-0000-0000-000000000001'), 40.00::numeric, '12: trial_paid draws (engine parity)');
INSERT INTO makeup_bookings (tenant_id, student_id, class_id, session_date, category_id, home_class_id, booked_by)
VALUES ('f6000000-0000-0000-0000-0000000000a0', 'f6300000-0000-0000-0000-000000000002', 'f6500000-0000-0000-0000-000000000002',
        (SELECT d35 FROM f), 'f6400000-0000-0000-0000-000000000001', 'f6500000-0000-0000-0000-000000000001',
        'f6100000-0000-0000-0000-0000000000a1');
SELECT pg_temp.mark('f6500000-0000-0000-0000-000000000002', (SELECT d35 FROM f), 'f6300000-0000-0000-0000-000000000002', 'present');
SELECT is(pg_temp.live('f6500000-0000-0000-0000-000000000002', (SELECT d35 FROM f), 'f6300000-0000-0000-0000-000000000002'),
  1, '13: a make-up in a Private class draws the Group package by the booking''s category snapshot');

SELECT pg_temp.mark('f6500000-0000-0000-0000-000000000001', (SELECT d35 FROM f), 'f6300000-0000-0000-0000-000000000002', 'present');
SELECT is(pg_temp.apps('f6500000-0000-0000-0000-000000000001', (SELECT d35 FROM f), 'f6300000-0000-0000-0000-000000000002')
          || '/' || pg_temp.rem('f6700000-0000-0000-0000-000000000009'),
  '0/150.00', '14: an exhausted package draws nothing (ad-hoc), and the family''s OTHER business''s package is untouched');

SELECT pg_temp.sell('f6700000-0000-0000-0000-000000000002','P1','f6600000-0000-0000-0000-000000000002',(SELECT d42 FROM f));
SELECT throws_ok($$ SELECT pg_temp.mark('f6500000-0000-0000-0000-000000000001', (SELECT d14 FROM f),
                                        'f6300000-0000-0000-0000-000000000001', 'present') $$,
  'PK001',
  'Mark 18 Aug first — the package has 2 lessons left. (W6 Ava · W6 Dolphins) Nothing was saved.',
  '15: present on d14 with 4 earlier unmarked lessons and 2 left is refused, naming the earliest lesson');
SELECT lives_ok($$ SELECT pg_temp.mark('f6500000-0000-0000-0000-000000000001', (SELECT d14 FROM f),
                                       'f6300000-0000-0000-0000-000000000001', 'absent') $$,
  '16: absent is never blocked');
SELECT pg_temp.mark('f6500000-0000-0000-0000-000000000001', d, k, 'absent')
  FROM f, LATERAL (VALUES (f.d28), (f.d21)) dd(d),
       LATERAL (VALUES ('f6300000-0000-0000-0000-000000000001'::uuid), ('f6300000-0000-0000-0000-000000000002'::uuid)) kk(k);
SELECT lives_ok($$ SELECT pg_temp.mark('f6500000-0000-0000-0000-000000000001', (SELECT d14 FROM f),
                                       'f6300000-0000-0000-0000-000000000001', 'present') $$,
  '17: once the earlier lessons are marked, absent → present on d14 is allowed (the UPDATE path)');
SELECT is(pg_temp.rem('f6700000-0000-0000-0000-000000000002'), 40.00::numeric, '17b: ...and drew from PK2 (80 → 40)');

INSERT INTO student_class_enrolments (student_id, class_id, enrolled_at, is_active)
SELECT 'f6300000-0000-0000-0000-000000000002', 'f6500000-0000-0000-0000-000000000003',
       ((SELECT d42 FROM f)::timestamp + TIME '12:00') AT TIME ZONE 'Asia/Singapore', TRUE;
SELECT pg_temp.s('f6500000-0000-0000-0000-000000000001', (SELECT d7 FROM f));
SELECT pg_temp.as_user('f6100000-0000-0000-0000-0000000000c1');
SET LOCAL ROLE authenticated;
SELECT throws_ok($$
  INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
  VALUES ((SELECT id FROM lesson_sessions WHERE class_id = 'f6500000-0000-0000-0000-000000000001' AND session_date = (SELECT d7 FROM f)),
          'f6300000-0000-0000-0000-000000000001', 'present', 'f6100000-0000-0000-0000-0000000000c1') $$,
  'PK001',
  'Mark 4 Aug first — the package has 1 lesson left. (W6 Ben · W6 Sharks) Nothing was saved.',
  '18: as the COACH, a sibling''s unmarked lesson in ANOTHER coach''s class is counted');
RESET ROLE;

SELECT pg_temp.mark('f6500000-0000-0000-0000-000000000003', d, 'f6300000-0000-0000-0000-000000000002', 'absent')
  FROM f, LATERAL (VALUES (f.d42), (f.d35), (f.d28), (f.d21), (f.d14)) dd(d);
INSERT INTO student_class_enrolments (student_id, class_id, enrolled_at, is_active, unenrolled_at)
SELECT 'f6300000-0000-0000-0000-000000000002', 'f6500000-0000-0000-0000-000000000004',
       ((SELECT d49 FROM f)::timestamp + TIME '12:00') AT TIME ZONE 'Asia/Singapore', FALSE, app_now();
DELETE FROM attendance WHERE lesson_session_id = pg_temp.s('f6500000-0000-0000-0000-000000000003', (SELECT d14 FROM f));
UPDATE lesson_sessions SET status = 'cancelled', cancelled_at = app_now(), cancelled_by = 'f6100000-0000-0000-0000-0000000000a1', cancellation_reason = 'w6 test'
 WHERE id = pg_temp.s('f6500000-0000-0000-0000-000000000003', (SELECT d14 FROM f));
INSERT INTO makeup_bookings (tenant_id, student_id, class_id, session_date, category_id, home_class_id, booked_by)
VALUES ('f6000000-0000-0000-0000-0000000000a0', 'f6300000-0000-0000-0000-000000000002', 'f6500000-0000-0000-0000-000000000003',
        (SELECT d14 FROM f), 'f6400000-0000-0000-0000-000000000001', 'f6500000-0000-0000-0000-000000000001',
        'f6100000-0000-0000-0000-0000000000a1');
SELECT pg_temp.mark('f6500000-0000-0000-0000-000000000001', (SELECT d7 FROM f), 'f6300000-0000-0000-0000-000000000002', 'absent');
SELECT pg_temp.mark('f6500000-0000-0000-0000-000000000001', (SELECT d14 FROM f), 'f6300000-0000-0000-0000-000000000002', 'absent');
SELECT lives_ok($$ SELECT pg_temp.mark('f6500000-0000-0000-0000-000000000001', (SELECT d7 FROM f),
                                       'f6300000-0000-0000-0000-000000000001', 'present') $$,
  '19: a deactivated class''s later dates and a cancelled lesson''s make-up are not counted');
SELECT is(pg_temp.rem('f6700000-0000-0000-0000-000000000002'), 0.00::numeric, '19b: ...and PK2''s last lesson was drawn');

SELECT pg_temp.mark('f6500000-0000-0000-0000-000000000003', (SELECT d21 FROM f), 'f6300000-0000-0000-0000-000000000002', 'absent');
DELETE FROM attendance WHERE student_id = 'f6300000-0000-0000-0000-000000000002'
   AND lesson_session_id = pg_temp.s('f6500000-0000-0000-0000-000000000003', (SELECT d21 FROM f));
SELECT lives_ok($$
  INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
  SELECT lesson_session_id, student_id, status, marked_by FROM attendance
   WHERE lesson_session_id = pg_temp.s('f6500000-0000-0000-0000-000000000001', (SELECT d7 FROM f))
  ON CONFLICT (lesson_session_id, student_id) DO UPDATE SET status = EXCLUDED.status $$,
  '20: re-saving a whole class unchanged is never refused');

SELECT pg_temp.sell('f6700000-0000-0000-0000-000000000003','P3','f6600000-0000-0000-0000-000000000003',(SELECT d42 FROM f));
SELECT lives_ok($$
  INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
  VALUES (pg_temp.s('f6500000-0000-0000-0000-000000000001', (SELECT d0 FROM f)), 'f6300000-0000-0000-0000-000000000004', 'present', 'f6100000-0000-0000-0000-0000000000c1'),
         (pg_temp.s('f6500000-0000-0000-0000-000000000001', (SELECT d0 FROM f)), 'f6300000-0000-0000-0000-000000000005', 'present', 'f6100000-0000-0000-0000-0000000000c1') $$,
  '21: two siblings marked present in one statement with one lesson left both save');
SELECT is((SELECT count(*)::int FROM package_applications WHERE parent_package_id = 'f6700000-0000-0000-0000-000000000003' AND reversed_at IS NULL)
          || '/' || pg_temp.rem('f6700000-0000-0000-0000-000000000003'),
  '1/0.00', '21b: ...and exactly one of them drew');

SELECT pg_temp.sell('f6700000-0000-0000-0000-000000000004','P4','f6600000-0000-0000-0000-000000000004',(SELECT d42 FROM f));
INSERT INTO student_settlements (id, tenant_id, student_id, settled_through, kind, amount, recorded_by)
VALUES ('f6a00000-0000-0000-0000-000000000001', 'f6000000-0000-0000-0000-0000000000a0', 'f6300000-0000-0000-0000-000000000006',
        (SELECT d0 FROM f), 'paid_outside', 30, 'f6100000-0000-0000-0000-0000000000a1');
SELECT pg_temp.mark('f6500000-0000-0000-0000-000000000001', (SELECT d0 FROM f), 'f6300000-0000-0000-0000-000000000006', 'present');
SELECT is(pg_temp.apps('f6500000-0000-0000-0000-000000000001', (SELECT d0 FROM f), 'f6300000-0000-0000-0000-000000000006'),
  0, '22: a lesson covered by a live settlement is not drawn');
ALTER TABLE student_settlements DISABLE TRIGGER trg_settlement_tenant;
UPDATE student_settlements SET tenant_id = 'f6000000-0000-0000-0000-0000000000b0' WHERE id = 'f6a00000-0000-0000-0000-000000000001';
ALTER TABLE student_settlements ENABLE TRIGGER trg_settlement_tenant;
SELECT is((SELECT count(*)::int FROM package_candidates_for(ss.lesson, ss.kid)), 1, '22a: a settlement at another school hides no package here')
  FROM (SELECT ls.id AS lesson, st.student_id AS kid FROM student_settlements st JOIN lesson_sessions ls
          ON ls.class_id = 'f6500000-0000-0000-0000-000000000001' AND ls.session_date <= st.settled_through
         WHERE st.id = 'f6a00000-0000-0000-0000-000000000001' ORDER BY ls.session_date DESC LIMIT 1) ss;
UPDATE student_settlements SET tenant_id = 'f6000000-0000-0000-0000-0000000000a0' WHERE id = 'f6a00000-0000-0000-0000-000000000001';
UPDATE student_settlements SET reversed_at = app_now(), reversed_by = 'f6100000-0000-0000-0000-0000000000a1' WHERE id = 'f6a00000-0000-0000-0000-000000000001';
SELECT pg_temp.mark('f6500000-0000-0000-0000-000000000001', (SELECT d0 FROM f), 'f6300000-0000-0000-0000-000000000006', 'absent');
SELECT pg_temp.mark('f6500000-0000-0000-0000-000000000001', (SELECT d0 FROM f), 'f6300000-0000-0000-0000-000000000006', 'present');
SELECT is(pg_temp.live('f6500000-0000-0000-0000-000000000001', (SELECT d0 FROM f), 'f6300000-0000-0000-0000-000000000006'),
  1, '22b: ...reversed, the re-mark draws');

SELECT pg_temp.sell('f6700000-0000-0000-0000-000000000005','P2','f6600000-0000-0000-0000-000000000004',(SELECT d42 FROM f));
SELECT pg_temp.sell('f6700000-0000-0000-0000-000000000006','P2','f6600000-0000-0000-0000-000000000004',(SELECT d49 FROM f));
SELECT pg_temp.mark('f6500000-0000-0000-0000-000000000001', (SELECT d0 FROM f), 'f6300000-0000-0000-0000-000000000003', 'present');
SELECT is((SELECT parent_package_id FROM package_applications pa
            WHERE pa.student_id = 'f6300000-0000-0000-0000-000000000003' AND pa.reversed_at IS NULL),
  'f6700000-0000-0000-0000-000000000006'::uuid, '23: the earliest-EXPIRING package draws first');

DELETE FROM attendance WHERE student_id = 'f6300000-0000-0000-0000-000000000003'
   AND lesson_session_id = pg_temp.s('f6500000-0000-0000-0000-000000000001', (SELECT d0 FROM f));
SELECT is(pg_temp.rem('f6700000-0000-0000-0000-000000000006'), 150.00::numeric, '24: deleting a drawn mark returns it');
SELECT pg_temp.mark('f6500000-0000-0000-0000-000000000001', (SELECT d0 FROM f), 'f6300000-0000-0000-0000-000000000003', 'present');
UPDATE parent_packages SET status = 'cancelled' WHERE id = 'f6700000-0000-0000-0000-000000000006';
INSERT INTO tenant_public_holidays (tenant_id, holiday_date, name)
VALUES ('f6000000-0000-0000-0000-0000000000a0', (SELECT d0 FROM f), 'W6 Day');
SELECT pg_temp.as_user('f6100000-0000-0000-0000-0000000000a1');
SET LOCAL ROLE authenticated;
SELECT lives_ok($$ SELECT mark_day_holiday('f6000000-0000-0000-0000-0000000000a0', (SELECT d0 FROM f)) $$,
  '25: the owner voids the day');
RESET ROLE;
SELECT is(pg_temp.live('f6500000-0000-0000-0000-000000000001', (SELECT d0 FROM f), 'f6300000-0000-0000-0000-000000000003')
          || '/' || pg_temp.rem('f6700000-0000-0000-0000-000000000006'),
  '0/150.00', '25b: a holiday void returns the draw — onto the CANCELLED package it came from');
SELECT pg_temp.as_user('f6100000-0000-0000-0000-0000000000a1');
SET LOCAL ROLE authenticated;
SELECT lives_ok($$ SELECT unmark_day_holiday('f6000000-0000-0000-0000-0000000000a0', (SELECT d0 FROM f)) $$,
  '26: un-voiding brings the marks back though the package that paid was cancelled since');
RESET ROLE;

SELECT is((SELECT count(*)::int FROM attendance a JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
            WHERE ls.session_date = (SELECT d0 FROM f) AND a.status = 'present'
              AND a.student_id IN ('f6300000-0000-0000-0000-000000000004','f6300000-0000-0000-0000-000000000005')
              AND NOT EXISTS (SELECT 1 FROM package_applications pa WHERE pa.lesson_session_id = a.lesson_session_id
                                AND pa.student_id = a.student_id AND pa.reversed_at IS NULL)),
  1, '26b: (fixture) exactly one sibling''s d0 lesson is present and undrawn');

SELECT pg_temp.sell('f6700000-0000-0000-0000-000000000007','P1','f6600000-0000-0000-0000-000000000001',(SELECT d42 FROM f));
SELECT pg_temp.as_user('f6100000-0000-0000-0000-0000000000a1');
SET LOCAL ROLE authenticated;
CREATE TEMP TABLE pv AS SELECT * FROM package_backlog_preview('f6700000-0000-0000-0000-000000000007');
SELECT is((SELECT count(*)::int FROM pv WHERE funds_this), 1, '27: the preview finds the one un-invoiced, undrawn Group lesson');
SELECT is(pg_temp.draw_shown('f6700000-0000-0000-0000-000000000007'), (SELECT count(*)::int FROM pv WHERE funds_this),
  '28: the backlog draw draws exactly the lessons the preview said this package would fund');
SELECT is(pg_temp.draw_shown('f6700000-0000-0000-0000-000000000007'), 0, '29: a second backlog draw draws nothing');
RESET ROLE;

SELECT pg_temp.as_user('f6100000-0000-0000-0000-0000000000a1');
SET LOCAL ROLE authenticated;
SELECT ok((SELECT count(*) FROM package_usage('f6700000-0000-0000-0000-000000000001')) >= 3, '31: the owner reads the usage list (returns included)');
RESET ROLE;
SELECT pg_temp.as_user('f6100000-0000-0000-0000-0000000000d1');
SET LOCAL ROLE authenticated;
SELECT ok((SELECT count(*) FROM package_usage('f6700000-0000-0000-0000-000000000001')) >= 3, '32: the owning parent reads it');
RESET ROLE;
SELECT pg_temp.as_user('f6100000-0000-0000-0000-0000000000d2');
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT * FROM package_usage('f6700000-0000-0000-0000-000000000001') $$, '42501', NULL, '33: another family''s parent is refused');
RESET ROLE;
SELECT pg_temp.as_user('f6100000-0000-0000-0000-0000000000c1');
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT * FROM package_usage('f6700000-0000-0000-0000-000000000001') $$, '42501', NULL, '34: a coach is refused');
RESET ROLE;
SELECT pg_temp.as_user('f6100000-0000-0000-0000-0000000000b1');
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT * FROM package_usage('f6700000-0000-0000-0000-000000000001') $$, '42501', NULL, '35: another business''s admin is refused');
RESET ROLE;
SELECT pg_temp.as_user('f6100000-0000-0000-0000-0000000000e1');
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT * FROM package_usage('f6700000-0000-0000-0000-000000000001') $$, '42501', NULL, '36: a Front-desk co-admin (packages: none) is refused');
RESET ROLE;
SET LOCAL ROLE anon;
SELECT throws_ok($$ SELECT * FROM package_usage('f6700000-0000-0000-0000-000000000001') $$, '42501', NULL, '37: anon cannot call it');
RESET ROLE;

SELECT pg_temp.sell('f6700000-0000-0000-0000-00000000000a','P3','f6600000-0000-0000-0000-000000000003',(SELECT d42 FROM f));
SELECT is((SELECT count(*)::int FROM package_live_balances() b
            WHERE b.tenant_id = 'f6000000-0000-0000-0000-0000000000a0' AND b.live_value_remaining <> b.value_remaining),
  0, '38: every package''s live balance IS its stored balance');
SELECT pg_temp.as_user('f6100000-0000-0000-0000-0000000000a1');
SET LOCAL ROLE authenticated;
SELECT ok((SELECT drawn_lessons FROM package_month_funding('f6000000-0000-0000-0000-0000000000a0')
            WHERE billing_month = to_char((SELECT d42 FROM f), 'YYYY-MM')) >= 1,
  '39: package_month_funding counts the month''s drawn lessons');
RESET ROLE;
SELECT pg_temp.as_user('f6100000-0000-0000-0000-0000000000c1');
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT * FROM package_month_funding('f6000000-0000-0000-0000-0000000000a0') $$, '42501', NULL,
  '40: a coach cannot read month funding');
RESET ROLE;

SELECT pg_temp.sell('f6700000-0000-0000-0000-000000000008','P5','f6600000-0000-0000-0000-000000000003',(SELECT x FROM f) - 7);
INSERT INTO billing_periods (tenant_id, billing_month)
VALUES ('f6000000-0000-0000-0000-0000000000a0', to_char((SELECT x FROM f), 'YYYY-MM'));
SELECT lives_ok($$ SELECT pg_temp.mark('f6500000-0000-0000-0000-000000000001', (SELECT x FROM f) + 7,
                                       'f6300000-0000-0000-0000-000000000007', 'present') $$,
  '41: an unmarked lesson below markable_floor does not count against the last package lesson');

INSERT INTO billing_periods (tenant_id, billing_month)
VALUES ('f6000000-0000-0000-0000-0000000000a0', to_char((SELECT x FROM f) + 7, 'YYYY-MM'))
ON CONFLICT DO NOTHING;
SELECT pg_temp.as_user('f6100000-0000-0000-0000-0000000000a1');
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM unbilled_sealed_lessons('f6000000-0000-0000-0000-0000000000a0')
            WHERE student_id = 'f6300000-0000-0000-0000-000000000007'),
  0, '42: a drawn lesson in a sealed month is not an orphan');
RESET ROLE;
UPDATE package_applications SET reversed_at = app_now() WHERE student_id = 'f6300000-0000-0000-0000-000000000007';
SELECT pg_temp.as_user('f6100000-0000-0000-0000-0000000000a1');
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*)::int FROM unbilled_sealed_lessons('f6000000-0000-0000-0000-0000000000a0')
            WHERE student_id = 'f6300000-0000-0000-0000-000000000007'),
  1, '43: the same lesson, its draw reversed, IS listed');
RESET ROLE;

SELECT hasnt_column('public', 'tenants', 'package_draw_at_marking', '44: tenants.package_draw_at_marking is dropped');
SELECT is((SELECT count(*)::int FROM pg_proc
            WHERE pronamespace = 'public'::regnamespace
              AND proname IN ('package_backfill_draws', 'guard_one_child_packages_flag')), 0,
  '44b: the Wave 6 backfill and the D9 switch guard are dropped');

SELECT ok(NOT has_function_privilege('anon', 'public.package_backlog_preview(uuid)', 'EXECUTE')
      AND NOT has_function_privilege('anon', 'public.draw_package_backlog(uuid)', 'EXECUTE')
      AND NOT has_function_privilege('anon', 'public.draw_previewed_lessons(uuid,date,date,text)', 'EXECUTE')
      AND NOT has_function_privilege('anon', 'public.package_usage(uuid)', 'EXECUTE')
      AND NOT has_function_privilege('anon', 'public.package_month_funding(uuid)', 'EXECUTE'),
  '45: anon can call none of the five RPCs');
SELECT ok(has_function_privilege('authenticated', 'public.package_backlog_preview(uuid)', 'EXECUTE')
      AND has_function_privilege('authenticated', 'public.draw_package_backlog(uuid)', 'EXECUTE')
      AND has_function_privilege('authenticated', 'public.draw_previewed_lessons(uuid,date,date,text)', 'EXECUTE')
      AND has_function_privilege('authenticated', 'public.package_usage(uuid)', 'EXECUTE')
      AND has_function_privilege('authenticated', 'public.package_month_funding(uuid)', 'EXECUTE'),
  '46: authenticated can call the five RPCs (each gates itself, and the old draw only refuses)');
SELECT is((SELECT count(*)::int FROM pg_proc p
            WHERE p.pronamespace = 'public'::regnamespace
              AND p.proname IN ('package_candidates_for','package_draw_for','package_return_for',
                                'class_unmarked_lesson_pairs','package_backlog_lessons')
              AND (has_function_privilege('authenticated', p.oid, 'EXECUTE')
                   OR has_function_privilege('service_role', p.oid, 'EXECUTE'))),
  0, '47: the internal functions are callable by nobody but their definer callers (§7.78)');
SELECT ok(NOT has_function_privilege('authenticated', 'public.extend_package(uuid,integer,text)', 'EXECUTE')
      AND NOT has_function_privilege('service_role', 'public.extend_package(uuid,integer,text)', 'EXECUTE')
      AND NOT has_function_privilege('anon', 'public.extend_package(uuid,integer,text)', 'EXECUTE'),
  '47b: no app can call the unchecked extend');
SELECT is((SELECT confdeltype::text FROM pg_constraint
            WHERE conrelid = 'package_applications'::regclass AND conname = 'package_applications_student_id_fkey'),
  'a', '48: package_applications.student_id is NO ACTION — never a CASCADE onto students (§7.327)');
SELECT is((SELECT array_agg(tgfoid::regproc::text ORDER BY tgname) FROM pg_trigger
            WHERE tgrelid = 'attendance'::regclass AND tgenabled = 'O'
              AND tgfoid IN ('guard_attendance_date'::regproc, 'guard_package_draw_order'::regproc)),
  ARRAY['guard_attendance_date', 'guard_package_draw_order'],
  '49: the D6 guard sorts after the date guard (§7.167)');

UPDATE student_class_enrolments SET enrolled_at = ((SELECT d14 FROM f)::timestamp + TIME '12:00') AT TIME ZONE 'Asia/Singapore'
 WHERE student_id = 'f6300000-0000-0000-0000-000000000005' AND class_id = 'f6500000-0000-0000-0000-000000000001';
UPDATE student_class_enrolments SET enrolled_at = ((SELECT d14 FROM f)::timestamp + TIME '12:00') AT TIME ZONE 'Asia/Singapore'
 WHERE student_id = 'f6300000-0000-0000-0000-000000000004' AND class_id = 'f6500000-0000-0000-0000-000000000001';
SELECT pg_temp.mark('f6500000-0000-0000-0000-000000000001', (SELECT d14 FROM f), 'f6300000-0000-0000-0000-000000000004', 'absent');
SELECT lives_ok($$
  INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
  SELECT lesson_session_id, student_id, status, marked_by FROM attendance
   WHERE lesson_session_id = pg_temp.s('f6500000-0000-0000-0000-000000000001', (SELECT d0 FROM f))
     AND student_id IN ('f6300000-0000-0000-0000-000000000004','f6300000-0000-0000-0000-000000000005')
  ON CONFLICT (lesson_session_id, student_id) DO UPDATE SET status = EXCLUDED.status $$,
  '50a: re-saving an UNDRAWN present lesson that a package could now fund is not a new draw — never refused');
SELECT throws_ok($$ SELECT pg_temp.mark('f6500000-0000-0000-0000-000000000001', (SELECT d7 FROM f),
                                        'f6300000-0000-0000-0000-000000000004', 'present') $$,
  'PK001', NULL, '50: (control) Dee on d7 is refused while Eli''s d14 is unmarked and one lesson is left');
CREATE OR REPLACE FUNCTION private.unmarked_pairs(p_class_id UUID, p_students UUID[])
RETURNS TABLE (session_date DATE, student_id UUID) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT (CASE WHEN 1 / (SELECT 0) = 1 THEN '2026-09-15'::date END), NULL::uuid $$;
SELECT lives_ok($$ SELECT pg_temp.mark('f6500000-0000-0000-0000-000000000001', (SELECT d7 FROM f),
                                       'f6300000-0000-0000-0000-000000000004', 'present') $$,
  '51: with the guard''s derivation broken, the mark SAVES (fail open, §7.324)');
SELECT is(pg_temp.live('f6500000-0000-0000-0000-000000000001', (SELECT d7 FROM f), 'f6300000-0000-0000-0000-000000000004'),
  1, '52: ...and still draws');

SELECT * FROM finish();
ROLLBACK;

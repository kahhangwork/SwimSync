BEGIN;
SELECT set_config('swimsync.now', '2026-12-23 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(67);
SELECT is(app_today(), '2026-12-23'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  ('ab5e0000-0000-0000-0000-0000000000a0', 'tap-notice-a', 'TAP Notice A', 'SWIM-NTA1'),
  ('ab5e0000-0000-0000-0000-0000000000b0', 'tap-notice-b', 'TAP Notice B', 'SWIM-NTB1');
CREATE FUNCTION pg_temp.u(p_n INT) RETURNS UUID AS $$ SELECT ('ab5e0000-0000-0000-0000-' || lpad(p_n::text, 12, '0'))::uuid $$ LANGUAGE sql IMMUTABLE;
CREATE FUNCTION pg_temp.mkuser(p_n INT, p_meta JSONB) RETURNS VOID AS $$
  INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  VALUES ('00000000-0000-0000-0000-000000000000', pg_temp.u(p_n), 'authenticated', 'authenticated', 'tap-notice-' || p_n || '@test.local',
    crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}', p_meta, app_now(), app_now(), '', '', '', '') $$ LANGUAGE sql;
CREATE FUNCTION pg_temp.as_user(p_n INT) RETURNS VOID AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(p_n), 'role', 'authenticated')::text, true) $$ LANGUAGE sql;

SELECT pg_temp.mkuser(1, '{"full_name":"Owner","role":"tenant_admin","tenant_id":"ab5e0000-0000-0000-0000-0000000000a0"}');
SELECT pg_temp.mkuser(9, '{"full_name":"Other Owner","role":"tenant_admin","tenant_id":"ab5e0000-0000-0000-0000-0000000000b0"}');
SELECT pg_temp.mkuser(n, jsonb_build_object('full_name', 'Coach ' || n, 'role', 'coach', 'tenant_id', t))
  FROM (VALUES (11, 'ab5e0000-0000-0000-0000-0000000000a0'), (12, 'ab5e0000-0000-0000-0000-0000000000a0'), (13, 'ab5e0000-0000-0000-0000-0000000000a0'), (19, 'ab5e0000-0000-0000-0000-0000000000b0')) v(n, t);
SELECT pg_temp.mkuser(n, '{"full_name":"Parent","role":"parent"}') FROM unnest(ARRAY[21, 22]) n;
UPDATE tenants SET owner_profile_id = pg_temp.u(1) WHERE id = 'ab5e0000-0000-0000-0000-0000000000a0';
UPDATE tenants SET owner_profile_id = pg_temp.u(9) WHERE id = 'ab5e0000-0000-0000-0000-0000000000b0';
SELECT pg_temp.as_user(1);
SELECT create_role('N ' || r, jsonb_build_object('operations',r,'profile','edit','admins','none','pricing','none','billing','edit','packages','edit','wages','none','accounting','none'))
  FROM unnest(ARRAY['edit','view']) r;
SELECT pg_temp.mkuser(n, jsonb_build_object('full_name', 'Admin ' || n, 'role', 'tenant_admin', 'tenant_id', 'ab5e0000-0000-0000-0000-0000000000a0',
  'admin_role_id', (SELECT id FROM tenant_roles WHERE tenant_id = 'ab5e0000-0000-0000-0000-0000000000a0' AND name = r)))
  FROM (VALUES (2, 'N edit'), (3, 'N view')) v(n, r);

INSERT INTO class_categories (id, tenant_id, name) VALUES (pg_temp.u(201), 'ab5e0000-0000-0000-0000-0000000000a0', 'N Group'), (pg_temp.u(202), 'ab5e0000-0000-0000-0000-0000000000b0', 'N Group');
INSERT INTO locations (id, tenant_id, name) VALUES (pg_temp.u(211), 'ab5e0000-0000-0000-0000-0000000000a0', 'N Pool'), (pg_temp.u(212), 'ab5e0000-0000-0000-0000-0000000000b0', 'N Pool');
INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT pg_temp.u(n), (SELECT id FROM coaches WHERE profile_id = pg_temp.u(k)), 'Notice ' || n, d::day_of_week, '16:30', '17:15', pg_temp.u(loc), 30, pg_temp.u(cat)
  FROM (VALUES (101, 11, 'wednesday', 211, 201), (102, 11, 'thursday', 211, 201), (109, 19, 'wednesday', 212, 202)) v(n, k, d, loc, cat);
INSERT INTO students (id, tenant_id, full_name, assignment_status) VALUES
  (pg_temp.u(301), 'ab5e0000-0000-0000-0000-0000000000a0', 'Ava', 'assigned'), (pg_temp.u(302), 'ab5e0000-0000-0000-0000-0000000000a0', 'Zoe', 'assigned'),
  (pg_temp.u(303), 'ab5e0000-0000-0000-0000-0000000000a0', 'Trial Tim', 'unassigned'), (pg_temp.u(304), 'ab5e0000-0000-0000-0000-0000000000a0', 'No Class Ned', 'unassigned');
INSERT INTO parent_students (parent_id, student_id) SELECT (SELECT id FROM parents WHERE profile_id = pg_temp.u(p)), pg_temp.u(s)
  FROM (VALUES (21, 301), (21, 303), (21, 304), (22, 302)) v(p, s);
INSERT INTO parent_tenants (parent_id, tenant_id) SELECT id, 'ab5e0000-0000-0000-0000-0000000000a0' FROM parents WHERE profile_id IN (pg_temp.u(21), pg_temp.u(22));
INSERT INTO student_class_enrolments (student_id, class_id, enrolled_at) VALUES
  (pg_temp.u(301), pg_temp.u(101), '2026-12-01 09:00+08'), (pg_temp.u(302), pg_temp.u(101), '2026-12-01 09:00+08');
INSERT INTO trial_bookings (tenant_id, student_id, class_id, session_date, category_id, booked_by) VALUES
  ('ab5e0000-0000-0000-0000-0000000000a0', pg_temp.u(303), pg_temp.u(101), '2026-12-30', pg_temp.u(201), pg_temp.u(1));
INSERT INTO makeup_bookings (tenant_id, student_id, class_id, session_date, category_id, home_class_id, booked_by) VALUES
  ('ab5e0000-0000-0000-0000-0000000000a0', pg_temp.u(301), pg_temp.u(102), '2026-12-24', pg_temp.u(201), pg_temp.u(101), pg_temp.u(1));
INSERT INTO lesson_sessions (id, class_id, session_date, status, cancelled_at, cancelled_by, cancellation_reason) VALUES
  (pg_temp.u(406), pg_temp.u(101), '2027-01-06', 'cancelled', app_now(), pg_temp.u(1), 'Pool closed');

INSERT INTO class_shadow_coaches (tenant_id, class_id, coach_id, effective_from)
SELECT 'ab5e0000-0000-0000-0000-0000000000a0', pg_temp.u(102), id, '2026-12-01' FROM coaches WHERE profile_id = pg_temp.u(13);
INSERT INTO lesson_sessions (id, class_id, session_date) VALUES (pg_temp.u(420), pg_temp.u(101), '2026-12-16');
INSERT INTO session_coaches (tenant_id, lesson_session_id, coach_id)
SELECT 'ab5e0000-0000-0000-0000-0000000000a0', pg_temp.u(420), id FROM coaches WHERE profile_id = pg_temp.u(12);

CREATE FUNCTION pg_temp.rec(p_kid INT, p_on DATE, p_class INT DEFAULT 101) RETURNS UUID AS $$ SELECT record_absence_notice(pg_temp.u(p_kid), pg_temp.u(p_class), p_on) $$ LANGUAGE sql;
CREATE FUNCTION pg_temp.live(p_kid INT, p_on DATE) RETURNS UUID AS $$
  SELECT id FROM public.absence_notices WHERE student_id = pg_temp.u(p_kid) AND session_date = p_on AND withdrawn_at IS NULL $$ LANGUAGE sql STABLE SECURITY DEFINER;
CREATE FUNCTION pg_temp.line(p_kid INT, p_on DATE) RETURNS TEXT AS $$
  SELECT string_agg(source || ' ' || right(recorded_by::text, 2) || ' ' || to_char(received_at AT TIME ZONE 'Asia/Singapore', 'DD HH24:MI')
      || COALESCE(' back ' || right(withdrawn_by::text, 2) || ' ' || to_char(withdrawn_at AT TIME ZONE 'Asia/Singapore', 'DD HH24:MI'), ''), ', ' ORDER BY received_at)
    FROM public.absence_notices WHERE student_id = pg_temp.u(p_kid) AND session_date = p_on $$ LANGUAGE sql STABLE SECURITY DEFINER;
CREATE TEMP TABLE kept (k TEXT PRIMARY KEY, id UUID);
GRANT ALL ON kept TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA pg_temp TO authenticated;

SET LOCAL ROLE authenticated;

SELECT pg_temp.as_user(21);
INSERT INTO kept SELECT 'first', pg_temp.rec(301, '2026-12-30');
SELECT is(pg_temp.line(301, '2026-12-30'), 'parent 21 23 10:00', 'a parent says their child will be absent, at the database''s own time');
SELECT is((SELECT scheduled_start FROM absence_notices WHERE id = (SELECT id FROM kept WHERE k = 'first')), '2026-12-30 16:30+08'::timestamptz, 'it keeps the start time the lesson had, in Singapore time');
SELECT set_config('swimsync.now', '2026-12-24 09:00+08', true);
SELECT is(pg_temp.rec(301, '2026-12-30'), (SELECT id FROM kept WHERE k = 'first'), 'saying it again returns the same notice');
SELECT is(pg_temp.line(301, '2026-12-30'), 'parent 21 23 10:00', 'and keeps the first time received');
SELECT set_config('swimsync.now', '2026-12-23 10:00+08', true);
SELECT lives_ok($$ SELECT pg_temp.rec(303, '2026-12-30') $$, 'a trial child''s parent can say it too');
SELECT lives_ok($$ SELECT pg_temp.rec(301, '2026-12-24', 102) $$, 'and so can a make-up child''s parent');

SELECT throws_ok($$ SELECT pg_temp.rec(302, '2026-12-30') $$, '42501', 'only this child''s parent or their school can say they will be absent', 'a parent is refused for another family''s child');
SELECT throws_ok($$ SELECT pg_temp.rec(304, '2026-12-30') $$, 'P0001', 'this child is not expected at that lesson', 'a child who is not in the class is refused');
SELECT throws_ok($$ SELECT pg_temp.rec(301, '2026-11-25') $$, 'P0001', 'this child is not expected at that lesson', 'so is a lesson before the child joined');
SELECT throws_ok($$ SELECT pg_temp.rec(301, '2026-12-31', 102) $$, 'P0001', 'this child is not expected at that lesson', 'a make-up covers its own date only');
SELECT throws_ok($$ SELECT pg_temp.rec(301, '2026-12-29') $$, 'P0001', 'Notice 101 runs on a wednesday, but 29 Dec 2026 is a tuesday. If the lesson genuinely moved, your business''s admin can schedule it as an extra lesson.', 'a day the class does not run is refused');
SELECT throws_ok($$ SELECT pg_temp.rec(301, '2027-01-06') $$, 'P0001', 'this lesson is already cancelled', 'a cancelled lesson is refused');
SELECT throws_ok($$ SELECT pg_temp.rec(301, '2026-12-30', 109) $$, '42501', 'that child is not at this school', 'a class at another school is refused');
SELECT throws_ok($$ SELECT record_absence_notice(pg_temp.u(301), pg_temp.u(999), '2026-12-30') $$, '42501', 'that child is not at this school', 'a class that does not exist is refused');

SELECT pg_temp.as_user(11);
SELECT throws_ok($$ SELECT pg_temp.rec(302, '2026-12-30') $$, '42501', 'only this child''s parent or their school can say they will be absent', 'the class''s own coach cannot record one');
SELECT throws_ok($$ SELECT withdraw_absence_notice((SELECT id FROM kept WHERE k = 'first')) $$, '42501', 'only this child''s parent or their school can take this back', 'nor take one back');
SELECT pg_temp.as_user(9);
SELECT throws_ok($$ SELECT pg_temp.rec(302, '2026-12-30') $$, '42501', 'only this child''s parent or their school can say they will be absent', 'another school''s owner cannot record one');
SELECT throws_ok($$ SELECT withdraw_absence_notice((SELECT id FROM kept WHERE k = 'first')) $$, '42501', 'only this child''s parent or their school can take this back', 'nor take one back');
SELECT pg_temp.as_user(3);
SELECT throws_ok($$ SELECT pg_temp.rec(302, '2026-12-30') $$, '42501', 'only this child''s parent or their school can say they will be absent', 'an admin who can only view Operations cannot record one');
SELECT throws_ok($$ SELECT withdraw_absence_notice((SELECT id FROM kept WHERE k = 'first')) $$, '42501', 'only this child''s parent or their school can take this back', 'nor take one back');
SELECT pg_temp.as_user(22);
SELECT throws_ok($$ SELECT withdraw_absence_notice((SELECT id FROM kept WHERE k = 'first')) $$, '42501', 'only this child''s parent or their school can take this back', 'another parent cannot take it back');
SELECT throws_ok($$ SELECT withdraw_absence_notice(pg_temp.u(998)) $$, '42501', 'only this child''s parent or their school can take this back', 'an unknown notice is refused the same way');

SELECT pg_temp.as_user(2);
INSERT INTO kept SELECT 'school', pg_temp.rec(302, '2026-12-30');
SELECT is(pg_temp.line(302, '2026-12-30'), 'school 02 23 10:00', 'an admin with Operations edit records a parent''s message, marked as from the school');

SELECT is((SELECT count(*) FROM absence_notices WHERE tenant_id = 'ab5e0000-0000-0000-0000-0000000000a0'), 4::bigint, 'that admin reads every notice');
SELECT pg_temp.as_user(3);
SELECT is((SELECT count(*) FROM absence_notices WHERE tenant_id = 'ab5e0000-0000-0000-0000-0000000000a0'), 4::bigint, 'so does an admin who can only view Operations');
SELECT pg_temp.as_user(11);
SELECT is((SELECT count(*) FROM absence_notices WHERE tenant_id = 'ab5e0000-0000-0000-0000-0000000000a0'), 4::bigint, 'the class''s coach reads them');
SELECT pg_temp.as_user(12);
SELECT is((SELECT count(*) FROM absence_notices WHERE tenant_id = 'ab5e0000-0000-0000-0000-0000000000a0'), 0::bigint, 'a coach who covered a different lesson of the class reads none');
SELECT pg_temp.as_user(9);
SELECT is((SELECT count(*) FROM absence_notices WHERE tenant_id = 'ab5e0000-0000-0000-0000-0000000000a0'), 0::bigint, 'another school''s owner reads none');
SELECT pg_temp.as_user(22);
SELECT results_eq($$ SELECT student_id FROM absence_notices $$, $$ VALUES (pg_temp.u(302)) $$, 'a parent reads their own child''s only, including one the school recorded');

SELECT pg_temp.as_user(21);
SELECT throws_ok($$ INSERT INTO absence_notices (tenant_id, student_id, class_id, session_date, scheduled_start, source, received_at, recorded_by)
  VALUES ('ab5e0000-0000-0000-0000-0000000000a0', pg_temp.u(301), pg_temp.u(101), '2027-01-13', app_now(), 'parent', '2026-12-01', pg_temp.u(21)) $$, '42501', 'permission denied for table absence_notices', 'a parent cannot write a notice directly with a time of their own');
SELECT pg_temp.as_user(1);
SELECT throws_ok($$ UPDATE absence_notices SET received_at = '2026-12-01' $$, '42501', 'permission denied for table absence_notices', 'not even the owner can change one directly');
SELECT throws_ok($$ DELETE FROM absence_notices $$, '42501', 'permission denied for table absence_notices', 'or delete one');

SELECT pg_temp.as_user(21);
RESET ROLE;
INSERT INTO lesson_sessions (id, class_id, session_date) VALUES (pg_temp.u(430), pg_temp.u(101), '2026-12-30');
INSERT INTO session_coaches (tenant_id, lesson_session_id, coach_id)
SELECT 'ab5e0000-0000-0000-0000-0000000000a0', pg_temp.u(430), id FROM coaches WHERE profile_id = pg_temp.u(12);
SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(12);
SELECT is((SELECT count(*) FROM absence_notices WHERE tenant_id = 'ab5e0000-0000-0000-0000-0000000000a0'), 3::bigint, 'the coach covering that lesson reads its notices');
SELECT pg_temp.as_user(13);
SELECT results_eq($$ SELECT class_id FROM absence_notices $$, $$ VALUES (pg_temp.u(102)) $$, 'a coach shadowing the other class reads that class''s only');
SELECT pg_temp.as_user(21);
SELECT set_config('swimsync.now', '2026-12-23 11:00+08', true);
SELECT is(withdraw_absence_notice((SELECT id FROM kept WHERE k = 'first')), '2026-12-23 11:00+08'::timestamptz, 'a parent takes theirs back');
SELECT is(pg_temp.line(301, '2026-12-30'), 'parent 21 23 10:00 back 21 23 11:00', 'the notice is kept, with who took it back and when');
SELECT throws_ok($$ SELECT withdraw_absence_notice((SELECT id FROM kept WHERE k = 'first')) $$, 'P0001', 'this was already taken back', 'taking it back twice is refused');
SELECT set_config('swimsync.now', '2026-12-23 12:00+08', true);
INSERT INTO kept SELECT 'second', pg_temp.rec(301, '2026-12-30');
SELECT isnt((SELECT id FROM kept WHERE k = 'second'), (SELECT id FROM kept WHERE k = 'first'), 'saying it again after that makes a new notice');
SELECT throws_ok($$ SELECT withdraw_absence_notice((SELECT id FROM kept WHERE k = 'first')) $$, 'P0001', 'this was already taken back', 'an old screen cannot take back the newer one');
SELECT is(pg_temp.line(301, '2026-12-30'), 'parent 21 23 10:00 back 21 23 11:00, parent 21 23 12:00', 'and both are on record');
SELECT pg_temp.as_user(22);
SELECT lives_ok($$ SELECT withdraw_absence_notice((SELECT id FROM kept WHERE k = 'school')) $$, 'a parent can take back what the school recorded for their child');

SELECT pg_temp.as_user(21);
SELECT set_config('swimsync.now', '2026-12-23 16:29:59+08', true);
INSERT INTO kept SELECT 'wed', pg_temp.rec(301, '2026-12-23');
SELECT isnt((SELECT id FROM kept WHERE k = 'wed'), NULL, 'a second before the lesson starts is in time');
SELECT set_config('swimsync.now', '2026-12-23 16:30+08', true);
SELECT throws_ok($$ SELECT withdraw_absence_notice((SELECT id FROM kept WHERE k = 'wed')) $$, 'P0001', 'this lesson has already started. Contact the school instead', 'once it starts a parent cannot take it back');
SELECT pg_temp.as_user(22);
SELECT throws_ok($$ SELECT pg_temp.rec(302, '2026-12-23') $$, 'P0001', 'this lesson has already started. Contact the school instead', 'or say it');
SELECT pg_temp.as_user(2);
SELECT lives_ok($$ SELECT pg_temp.rec(302, '2026-12-23') $$, 'an admin still can, after the start');
SELECT lives_ok($$ SELECT withdraw_absence_notice((SELECT id FROM kept WHERE k = 'wed')) $$, 'and can undo the parent''s');
SELECT lives_ok($$ INSERT INTO kept SELECT 'again', pg_temp.rec(301, '2026-12-23') $$, 'and record it again');

RESET ROLE;
SELECT is((SELECT count(*) FROM attendance a JOIN lesson_sessions l ON l.id = a.lesson_session_id WHERE l.class_id IN (pg_temp.u(101), pg_temp.u(102))), 0::bigint, 'no notice wrote any attendance');
SELECT is((SELECT count(*) FROM lesson_sessions WHERE class_id IN (pg_temp.u(101), pg_temp.u(102))), 3::bigint, 'or created a lesson');
INSERT INTO lesson_sessions (id, class_id, session_date) VALUES (pg_temp.u(401), pg_temp.u(101), '2026-12-23');
INSERT INTO attendance (lesson_session_id, student_id, status, marked_by) VALUES (pg_temp.u(401), pg_temp.u(301), 'present', pg_temp.u(11));
SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(2);
SELECT throws_ok($$ SELECT withdraw_absence_notice((SELECT id FROM kept WHERE k = 'again')) $$, 'P0001', 'attendance is already saved for this lesson', 'once the child is marked an admin cannot undo it');
SELECT lives_ok($$ SELECT withdraw_absence_notice(pg_temp.live(302, '2026-12-23')) $$, 'a child in the same lesson who is not marked yet can still be changed');
RESET ROLE;
INSERT INTO attendance (lesson_session_id, student_id, status, marked_by) VALUES (pg_temp.u(401), pg_temp.u(302), 'absent', pg_temp.u(11));
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT pg_temp.rec(302, '2026-12-23') $$, 'P0001', 'attendance is already saved for this lesson', 'or record one');
SELECT pg_temp.as_user(22);
SELECT set_config('swimsync.now', '2026-12-23 10:00+08', true);
SELECT throws_ok($$ SELECT pg_temp.rec(302, '2026-12-23') $$, 'P0001', 'attendance is already saved for this lesson', 'a lesson marked early refuses the parent too');
RESET ROLE;

INSERT INTO lesson_sessions (id, class_id, session_date, start_time, end_time) VALUES (pg_temp.u(413), pg_temp.u(101), '2027-01-13', '09:00', '09:45');
SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(21);
SELECT set_config('swimsync.now', '2027-01-13 09:00+08', true);
SELECT throws_ok($$ SELECT pg_temp.rec(301, '2027-01-13') $$, 'P0001', 'this lesson has already started. Contact the school instead', 'a lesson with its own start time uses that time, not the class''s');
SELECT set_config('swimsync.now', '2027-01-13 08:59+08', true);
SELECT lives_ok($$ SELECT pg_temp.rec(301, '2027-01-13') $$, 'and is open until then');
SELECT set_config('swimsync.now', '2026-12-23 10:00+08', true);

RESET ROLE;
SELECT is((SELECT status::text FROM attendance WHERE lesson_session_id = pg_temp.u(401) AND student_id = pg_temp.u(301)), 'present', 'the mark saved for a child with a notice is what the coach chose');
UPDATE student_class_enrolments SET is_active = FALSE, unenrolled_at = '2026-12-23 09:00+08' WHERE student_id = pg_temp.u(302);
UPDATE makeup_bookings SET cancelled_at = app_now(), cancelled_by = pg_temp.u(1) WHERE class_id = pg_temp.u(102);
UPDATE classes SET is_active = FALSE, deactivated_at = app_now() WHERE id = pg_temp.u(102);
SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user(22);
SELECT throws_ok($$ SELECT pg_temp.rec(302, '2027-01-20') $$, 'P0001', 'this child is not expected at that lesson', 'a child who has left the class is refused');
SELECT pg_temp.as_user(21);
SELECT throws_ok($$ SELECT pg_temp.rec(301, '2026-12-31', 102) $$, 'P0001', 'Notice 102 is no longer running', 'so is a class that has stopped');
RESET ROLE;
UPDATE tenants SET suspended_at = app_now() WHERE id = 'ab5e0000-0000-0000-0000-0000000000a0';
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT pg_temp.rec(301, '2027-01-20') $$, '42501', 'only this child''s parent or their school can say they will be absent', 'a suspended school takes no notices from a parent');
SELECT is((SELECT count(*) FROM absence_notices WHERE tenant_id = 'ab5e0000-0000-0000-0000-0000000000a0'), 0::bigint, 'and its parents read none');
SELECT pg_temp.as_user(2);
SELECT throws_ok($$ SELECT pg_temp.rec(301, '2027-01-20') $$, '42501', 'only this child''s parent or their school can say they will be absent', 'or from its admins');
SELECT set_config('request.jwt.claims', '', true);
SELECT throws_ok($$ SELECT pg_temp.rec(301, '2027-01-20') $$, 'P0001', 'not authenticated', 'a call with no user is refused');
RESET ROLE;

SELECT ok(NOT has_table_privilege('service_role', 'public.absence_notices', 'SELECT') AND NOT has_table_privilege('anon', 'public.absence_notices', 'SELECT'),
  'the billing engine''s own login cannot read notices, so they cannot change an invoice');
SELECT ok(NOT has_function_privilege('anon', f, 'EXECUTE') AND NOT has_function_privilege('service_role', f, 'EXECUTE'), f || ' is for signed-in users only')
  FROM unnest(ARRAY['public.record_absence_notice(uuid,uuid,date)', 'public.withdraw_absence_notice(uuid)']) f;
SELECT is((SELECT string_agg(p.proname::text, ', ' ORDER BY p.proname) FROM pg_proc p WHERE p.pronamespace IN ('public'::regnamespace, 'private'::regnamespace, 'admin_tables'::regnamespace) AND p.prosrc LIKE '%absence_notices%'),
  'absence_free_reason, guard_attendance_screen_saw, merge_students, missed_lesson_costs, record_absence_message, record_absence_notice, repeated_misses, withdraw_absence_notice',
  'no invoice, package or pay function reads a notice: only absence_free_reason turns one into a decision');

SELECT * FROM finish();
ROLLBACK;

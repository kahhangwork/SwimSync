BEGIN;
SELECT set_config('swimsync.now', '2026-12-16 18:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(35);
SELECT is(app_today(), '2026-12-16'::date, 'clock pinned');

CREATE FUNCTION pg_temp.u(p_n INT) RETURNS UUID AS $$ SELECT ('ab5e07ed-0000-0000-0000-' || lpad(p_n::text, 12, '0'))::uuid $$ LANGUAGE sql IMMUTABLE;
CREATE FUNCTION pg_temp.as_user(p_n INT) RETURNS VOID AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(p_n), 'role', 'authenticated')::text, true) $$ LANGUAGE sql;
INSERT INTO tenants (id, slug, display_name, join_code) VALUES (pg_temp.u(900), 'tap-saw', 'TAP Saw', 'SWIM-SAW1');
INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
SELECT '00000000-0000-0000-0000-000000000000', pg_temp.u(n), 'authenticated', 'authenticated', 'tap-saw-' || n || '@test.local',
  crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
  jsonb_build_object('full_name', nm, 'role', r) || CASE WHEN r = 'parent' THEN '{}' ELSE jsonb_build_object('tenant_id', pg_temp.u(900)) END,
  app_now(), app_now(), '', '', '', ''
  FROM (VALUES (1, 'Olive Owner', 'tenant_admin'), (11, 'Coach Carl', 'coach'), (12, 'Coach Dee', 'coach'), (21, 'Parent', 'parent')) v(n, nm, r);
UPDATE tenants SET owner_profile_id = pg_temp.u(1) WHERE id = pg_temp.u(900);
INSERT INTO class_categories (id, tenant_id, name) VALUES (pg_temp.u(201), pg_temp.u(900), 'S Group');
INSERT INTO locations (id, tenant_id, name) VALUES (pg_temp.u(211), pg_temp.u(900), 'S Pool');
INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT pg_temp.u(101), id, 'Saw', 'wednesday', '19:00', '20:00', pg_temp.u(211), 30, pg_temp.u(201) FROM coaches WHERE profile_id = pg_temp.u(11);
INSERT INTO students (id, tenant_id, full_name, assignment_status)
SELECT pg_temp.u(n), pg_temp.u(900), nm, 'assigned' FROM (VALUES (301, 'Ava'), (302, 'Ben')) v(n, nm);
INSERT INTO tenants (id, slug, display_name, join_code) VALUES (pg_temp.u(901), 'tap-saw-other', 'TAP Saw Other', 'SWIM-SAW2');
INSERT INTO students (id, tenant_id, full_name) VALUES (pg_temp.u(399), pg_temp.u(901), 'Secret Sam');
INSERT INTO student_class_enrolments (student_id, class_id, enrolled_at)
SELECT pg_temp.u(n), pg_temp.u(101), '2026-12-01 09:00+08' FROM unnest(ARRAY[301, 302]) n;
INSERT INTO parent_tenants (parent_id, tenant_id) SELECT id, pg_temp.u(900) FROM parents WHERE profile_id = pg_temp.u(21);
INSERT INTO parent_students (parent_id, student_id) SELECT id, pg_temp.u(301) FROM parents WHERE profile_id = pg_temp.u(21);
INSERT INTO lesson_sessions (id, class_id, session_date) VALUES (pg_temp.u(401), pg_temp.u(101), '2026-12-16');

INSERT INTO tenant_public_holidays (tenant_id, holiday_date, name) VALUES (pg_temp.u(900), '2026-12-16', 'Saw Day');

CREATE FUNCTION pg_temp.told() RETURNS UUID AS $$
  SELECT id FROM public.absence_notices WHERE student_id = pg_temp.u(301) AND withdrawn_at IS NULL $$ LANGUAGE sql STABLE SECURITY DEFINER;
CREATE FUNCTION pg_temp.marks() RETURNS TEXT AS $$
  SELECT string_agg(s.full_name || ' ' || a.status, ', ' ORDER BY s.full_name)
    FROM public.attendance a JOIN public.students s ON s.id = a.student_id WHERE a.lesson_session_id = pg_temp.u(401) $$ LANGUAGE sql STABLE SECURITY DEFINER;
CREATE FUNCTION pg_temp.save(p_by INT, p_ben TEXT, p_ben_saw JSONB, p_ava TEXT, p_ava_saw JSONB) RETURNS TEXT AS $$
BEGIN
  PERFORM pg_temp.as_user(p_by);
  INSERT INTO attendance (lesson_session_id, student_id, status, marked_by, last_edited_by, screen_saw)
  SELECT pg_temp.u(401), pg_temp.u(k), st::attendance_status, pg_temp.u(p_by), pg_temp.u(p_by), saw
    FROM (VALUES (1, 302, p_ben, p_ben_saw), (2, 301, p_ava, p_ava_saw)) v(o, k, st, saw) ORDER BY o
  ON CONFLICT (lesson_session_id, student_id) DO UPDATE
    SET status = EXCLUDED.status, marked_by = EXCLUDED.marked_by, last_edited_by = EXCLUDED.last_edited_by, screen_saw = EXCLUDED.screen_saw;
  RETURN 'saved';
EXCEPTION WHEN OTHERS THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$ LANGUAGE plpgsql;
CREATE FUNCTION pg_temp.old_save(p_by INT, p_ben TEXT, p_ava TEXT) RETURNS TEXT AS $$
BEGIN
  PERFORM pg_temp.as_user(p_by);
  INSERT INTO attendance (lesson_session_id, student_id, status, marked_by, last_edited_by)
  SELECT pg_temp.u(401), pg_temp.u(k), st::attendance_status, pg_temp.u(p_by), pg_temp.u(p_by) FROM (VALUES (302, p_ben), (301, p_ava)) v(k, st)
  ON CONFLICT (lesson_session_id, student_id) DO UPDATE
    SET status = EXCLUDED.status, marked_by = EXCLUDED.marked_by, last_edited_by = EXCLUDED.last_edited_by;
  RETURN 'saved';
EXCEPTION WHEN OTHERS THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$ LANGUAGE plpgsql;
CREATE FUNCTION pg_temp.wipe() RETURNS VOID AS $$ DELETE FROM public.attendance WHERE lesson_session_id = pg_temp.u(401) $$ LANGUAGE sql SECURITY DEFINER;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA pg_temp TO authenticated;
\set none '{"status":null,"notice":null}'
\set told 'jsonb_build_object(''status'', NULL, ''notice'', pg_temp.told())'

SET LOCAL ROLE authenticated;
SELECT is(pg_temp.save(11, 'present', :'none', 'present', :'none'), 'saved', 'no message and no marks, as the screen saw: saved');
SELECT is(pg_temp.marks(), 'Ava present, Ben present', 'both marks are in');
SELECT pg_temp.wipe();

SELECT pg_temp.as_user(21);
SELECT lives_ok($$ SELECT record_absence_notice(pg_temp.u(301), pg_temp.u(101), '2026-12-16') $$, 'a parent says Ava can''t come');
SELECT is(pg_temp.old_save(11, 'present', 'present'), 'saved', 'an app from before this release still saves over the message');
SELECT pg_temp.wipe();
SELECT is(pg_temp.save(11, 'present', :'none', 'present', :'none'),
  'AN001 The school was just told that Ava can''t come. Nothing was saved. Check the marks, then save again.', 'a screen that has not seen the message is refused, and told who');
SELECT is(pg_temp.marks(), NULL, 'and Ben''s mark in the same save is not kept');
SELECT pg_temp.as_user(12);
SELECT throws_ok(format('INSERT INTO attendance (lesson_session_id, student_id, status, marked_by, screen_saw) VALUES (%L, %L, ''present'', %L, %L)',
    pg_temp.u(401), pg_temp.u(301), pg_temp.u(12), :'none'), '42501', 'new row violates row-level security policy for table "attendance"',
  'a coach who may not mark this lesson learns nothing about the message');
SELECT is(pg_temp.save(11, 'cancelled_rain', '{"status":null}', 'cancelled_rain', '{"status":null}'), 'saved', 'a whole lesson rained out does not ask about messages');
SELECT pg_temp.wipe();
SELECT is(pg_temp.save(11, 'present', :'none', 'absent', :told), 'saved', 'once the screen has seen it, the same save works');
SELECT pg_temp.wipe();
SELECT is(pg_temp.save(11, 'present', :'none', 'present', :told), 'saved', 'and so does Present, for a child who came after all');
SELECT pg_temp.wipe();

SELECT set_config('tap.first', pg_temp.told()::text, true);
SELECT pg_temp.as_user(21);
SELECT lives_ok($$ SELECT withdraw_absence_notice(pg_temp.told()) $$, 'the parent takes it back');
SELECT is(pg_temp.save(11, 'present', :'none', 'absent', jsonb_build_object('status', NULL, 'notice', current_setting('tap.first'))),
  'AN001 The message that Ava can''t come was taken back. Nothing was saved. Check the marks, then save again.', 'a screen still showing the message is refused');
SELECT pg_temp.as_user(21);
SELECT lives_ok($$ SELECT record_absence_notice(pg_temp.u(301), pg_temp.u(101), '2026-12-16') $$, 'the parent sends another');
SELECT is(left(pg_temp.save(11, 'present', :'none', 'absent', jsonb_build_object('status', NULL, 'notice', current_setting('tap.first'))), 5), 'AN001', 'having seen the first message is not having seen the second');

SELECT is(pg_temp.save(1, 'present', :'none', 'absent', :told), 'saved', 'the owner marks the lesson');
SELECT is(pg_temp.save(11, 'present', :'none', 'present', :'none'),
  'AN002 Olive Owner changed the mark for Ava while you had this lesson open. Nothing was saved. Check the marks, then save again.', 'a coach who opened it earlier is refused, and told who changed what');
SELECT is(pg_temp.marks(), 'Ava absent, Ben present', 'the owner''s marks stand');
SELECT is(pg_temp.save(11, 'absent', '{"status":"present"}', 'present', '{"status":"present"}'),
  'AN002 Olive Owner changed the mark for Ava while you had this lesson open. Nothing was saved. Check the marks, then save again.', 'so is one who saw an older mark');
SELECT is(pg_temp.marks(), 'Ava absent, Ben present', 'and the other child in the same save is not changed');
SELECT is(pg_temp.save(11, 'present', :'none', 'absent', :'none'), 'saved', 'sending the marks already saved is not refused, so a save can be repeated when its answer was lost');
SELECT is(pg_temp.save(11, 'absent', '{"status":"present"}', 'present', '{"status":"absent"}'), 'saved', 'a screen that saw the marks can change them');
SELECT is(pg_temp.marks(), 'Ava present, Ben absent', 'and they are changed');
SELECT is(pg_temp.old_save(1, 'present', 'absent'), 'saved', 'an app from before this release still saves over marks a newer one saved');
SELECT is(pg_temp.marks(), 'Ava absent, Ben present', 'and changes them');

SELECT pg_temp.as_user(1);
UPDATE attendance SET status = 'present', last_edited_by = pg_temp.u(12) WHERE student_id = pg_temp.u(301);
SELECT is(left(pg_temp.save(11, 'present', '{"status":"present"}', 'trial_free', '{"status":"absent"}'), 27), 'AN002 Coach Dee changed the', 'a mark one person made and another edited names the one who edited it');

SELECT pg_temp.wipe();
SELECT pg_temp.save(11, 'present', :'none', 'absent', :told);
SELECT pg_temp.as_user(1);
SELECT lives_ok($$ SELECT mark_day_holiday(pg_temp.u(900), '2026-12-16') $$, 'marking the day a holiday works over marks a screen saved');
SELECT is(pg_temp.marks(), 'Ava holiday, Ben holiday', 'and reaches every child');
SELECT is(pg_temp.save(11, 'present', '{"status":"present"}', 'present', '{"status":"absent"}'),
  'AN002 Olive Owner changed the mark for Ben while you had this lesson open. Nothing was saved. Check the marks, then save again.', 'and the refusal names who set the holiday, not who marked before');

SELECT pg_temp.wipe();
SELECT is(pg_temp.save(11, 'present', '{"status":"holiday"}', 'present', '{"status":"holiday"}'),
  'AN002 The saved mark for Ben was removed while you had this lesson open. Nothing was saved. Check the marks, then save again.', 'a screen that saw a mark which is gone now is refused');
SELECT is(pg_temp.marks(), NULL, 'and brings nothing back');

SELECT pg_temp.as_user(11);
CREATE FUNCTION pg_temp.probe(p_kid UUID, p_saw JSONB) RETURNS TEXT AS $$
DECLARE v_detail TEXT;
BEGIN
  INSERT INTO attendance (lesson_session_id, student_id, status, marked_by, screen_saw) VALUES (pg_temp.u(401), p_kid, 'present', pg_temp.u(11), p_saw);
  RETURN 'saved';
EXCEPTION WHEN OTHERS THEN
  GET STACKED DIAGNOSTICS v_detail = PG_EXCEPTION_DETAIL;
  RETURN SQLERRM || ' [' || v_detail || ']';
END $$ LANGUAGE plpgsql;
SELECT is(pg_temp.probe(pg_temp.u(399), '{"status":"present"}'),
  'The saved mark for one child was removed while you had this lesson open. Nothing was saved. Check the marks, then save again. [' || pg_temp.u(399) || ']', 'a child from another school is not named, whatever the screen says it saw');
SELECT is(pg_temp.probe(pg_temp.u(399), '{"status":null,"notice":"x"}'),
  'The message that one child can''t come was taken back. Nothing was saved. Check the marks, then save again. [' || pg_temp.u(399) || ']', 'nor through a message');
SELECT is(pg_temp.probe(pg_temp.u(398), '{"status":"present"}'),
  'The saved mark for one child was removed while you had this lesson open. Nothing was saved. Check the marks, then save again. [' || pg_temp.u(398) || ']', 'an id that is no child gets the same answer');
SELECT is(pg_temp.probe(pg_temp.u(301), '{"status":"present"}'),
  'The saved mark for Ava was removed while you had this lesson open. Nothing was saved. Check the marks, then save again. [' || pg_temp.u(301) || ']', 'a child of this school is named, and the refusal carries which child it is');

SELECT * FROM finish();
ROLLBACK;

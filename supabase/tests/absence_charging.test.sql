

BEGIN;
SELECT set_config('swimsync.now', '2026-09-01 08:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(784);
SELECT is(app_today(), '2026-09-01'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code, created_at) VALUES
  ('d7000000-0000-0000-0000-0000000000a0','ab-t','AB T','SWIM-ABTT', app_now() - INTERVAL '200 days'),
  ('d7000000-0000-0000-0000-0000000000b0','ab-t2','AB T2','SWIM-ABT2', app_now() - INTERVAL '200 days');
CREATE FUNCTION pg_temp.mkuser(p_id uuid, p_email text, p_meta jsonb) RETURNS void LANGUAGE sql AS $$
  INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  VALUES ('00000000-0000-0000-0000-000000000000', p_id, 'authenticated', 'authenticated', p_email, crypt('x', gen_salt('bf')), app_now(),
    '{"provider":"email"}', p_meta, app_now(), app_now(), '', '', '', '') $$;
SELECT pg_temp.mkuser('d7100000-0000-0000-0000-0000000000a1','ab-owner@test.local','{"full_name":"AB Owner","role":"tenant_admin","tenant_id":"d7000000-0000-0000-0000-0000000000a0"}');
SELECT pg_temp.mkuser('d7100000-0000-0000-0000-0000000000b1','ab-owner2@test.local','{"full_name":"AB Owner2","role":"tenant_admin","tenant_id":"d7000000-0000-0000-0000-0000000000b0"}');
SELECT pg_temp.mkuser('d7100000-0000-0000-0000-0000000000c1','ab-coach@test.local','{"full_name":"AB Coach","role":"coach","tenant_id":"d7000000-0000-0000-0000-0000000000a0"}');
SELECT pg_temp.mkuser(('d7100000-0000-0000-0000-0000000000d' || n)::uuid, 'ab-parent' || n || '@test.local',
  jsonb_build_object('full_name','AB Parent ' || n,'role','parent')) FROM generate_series(1, 3) n;
UPDATE tenants SET owner_profile_id = 'd7100000-0000-0000-0000-0000000000a1' WHERE id = 'd7000000-0000-0000-0000-0000000000a0';
UPDATE tenants SET owner_profile_id = 'd7100000-0000-0000-0000-0000000000b1' WHERE id = 'd7000000-0000-0000-0000-0000000000b0';
CREATE TEMP TABLE ids (k text PRIMARY KEY, v uuid);
GRANT SELECT ON ids TO PUBLIC;
INSERT INTO ids SELECT 'P' || n, p.id FROM generate_series(1, 3) n JOIN profiles pr ON pr.email = 'ab-parent' || n || '@test.local' JOIN parents p ON p.profile_id = pr.id;
INSERT INTO ids SELECT 'coach', id FROM coaches WHERE profile_id = 'd7100000-0000-0000-0000-0000000000c1';
INSERT INTO ids VALUES
  ('ava','d7300000-0000-0000-0000-000000000001'),('ben','d7300000-0000-0000-0000-000000000002'),('cai','d7300000-0000-0000-0000-000000000003'),
  ('dee','d7300000-0000-0000-0000-000000000004'),
  ('nine','d7500000-0000-0000-0000-000000000001'),('eleven','d7500000-0000-0000-0000-000000000002'),('private','d7500000-0000-0000-0000-000000000003'),
  ('group','d7400000-0000-0000-0000-000000000001'),('priv','d7400000-0000-0000-0000-000000000002');
CREATE FUNCTION pg_temp.id(p_k text) RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT v FROM ids WHERE k = p_k $$;
INSERT INTO parent_tenants (parent_id, tenant_id) SELECT pg_temp.id('P' || n), 'd7000000-0000-0000-0000-0000000000a0' FROM generate_series(1, 3) n;
INSERT INTO class_categories (id, tenant_id, name) VALUES
  (pg_temp.id('group'),'d7000000-0000-0000-0000-0000000000a0','AB Group'),(pg_temp.id('priv'),'d7000000-0000-0000-0000-0000000000a0','AB Private');
INSERT INTO locations (id, tenant_id, name) VALUES ('d7800000-0000-0000-0000-000000000001','d7000000-0000-0000-0000-0000000000a0','AB Pool');
INSERT INTO classes (id, tenant_id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT pg_temp.id(v.k), 'd7000000-0000-0000-0000-0000000000a0', pg_temp.id('coach'), v.k, 'tuesday', v.st, v.st + interval '45 minutes',
       'd7800000-0000-0000-0000-000000000001', 35.00, pg_temp.id(v.cat)
  FROM (VALUES ('nine', time '09:00', 'group'), ('eleven', time '11:00', 'group'), ('private', time '13:00', 'priv')) v(k, st, cat);
INSERT INTO students (id, full_name, assignment_status, is_active, tenant_id)
SELECT pg_temp.id(k), 'AB ' || k, 'assigned', true, 'd7000000-0000-0000-0000-0000000000a0' FROM unnest(ARRAY['ava','ben','cai','dee']) k;
INSERT INTO parent_students (parent_id, student_id) VALUES
  (pg_temp.id('P1'), pg_temp.id('ava')), (pg_temp.id('P1'), pg_temp.id('ben')), (pg_temp.id('P2'), pg_temp.id('cai'));
INSERT INTO student_class_enrolments (student_id, class_id, enrolled_at, is_active)
SELECT pg_temp.id(s), pg_temp.id(c), '2026-08-26 12:00+08', true FROM unnest(ARRAY['ava','ben','cai','dee']) s, unnest(ARRAY['nine','eleven','private']) c;
INSERT INTO absence_charge_terms (tenant_id, enabled, notice_hours, changed_by) VALUES ('d7000000-0000-0000-0000-0000000000a0', true, 4, 'd7100000-0000-0000-0000-0000000000a1');
INSERT INTO package_products (id, tenant_id, name, category_id, lesson_count, rate_per_lesson, validity_weeks, no_expiry) VALUES
  ('d7600000-0000-0000-0000-000000000001','d7000000-0000-0000-0000-0000000000a0','Open 1',pg_temp.id('group'),1,30.00,20,true),
  ('d7600000-0000-0000-0000-000000000002','d7000000-0000-0000-0000-0000000000a0','Open 5',pg_temp.id('group'),5,30.00,20,true),
  ('d7600000-0000-0000-0000-000000000003','d7000000-0000-0000-0000-0000000000a0','Dated 1',pg_temp.id('group'),1,30.00,20,false),
  ('d7600000-0000-0000-0000-000000000004','d7000000-0000-0000-0000-0000000000a0','Dated 5',pg_temp.id('group'),5,30.00,1,false);
DELETE FROM absence_charge_terms;

CREATE FUNCTION pg_temp.sell(p_n int, p_parent text, p_product int, p_start date) RETURNS void LANGUAGE sql AS $$
  INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status, start_date, confirmed_at)
  VALUES (('d7700000-0000-0000-0000-00000000000' || p_n)::uuid, 'd7000000-0000-0000-0000-0000000000a0', pg_temp.id(p_parent),
          ('d7600000-0000-0000-0000-00000000000' || p_product)::uuid, 'active', p_start, p_start::timestamp AT TIME ZONE 'Asia/Singapore') $$;
CREATE FUNCTION pg_temp.left(p_n int) RETURNS int LANGUAGE sql AS $$
  SELECT (value_remaining / rate_per_lesson)::int FROM parent_packages WHERE id = ('d7700000-0000-0000-0000-00000000000' || p_n)::uuid $$;
CREATE FUNCTION pg_temp.s(p_class text, p_date date) RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE v uuid;
BEGIN
  SELECT id INTO v FROM lesson_sessions WHERE class_id = pg_temp.id(p_class) AND session_date = p_date;
  IF v IS NULL THEN
    INSERT INTO lesson_sessions (class_id, session_date, start_time, end_time)
    SELECT id, p_date, start_time, end_time FROM classes WHERE id = pg_temp.id(p_class) RETURNING id INTO v;
  END IF;
  RETURN v;
END $$;
CREATE FUNCTION pg_temp.mark(p_class text, p_date date, p_who text, p_status text) RETURNS void LANGUAGE sql AS $$
  INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
  SELECT pg_temp.s(p_class, p_date), pg_temp.id(w), p_status::attendance_status, 'd7100000-0000-0000-0000-0000000000c1' FROM unnest(string_to_array(p_who, ',')) w
  ON CONFLICT (lesson_session_id, student_id) DO UPDATE SET status = EXCLUDED.status $$;
CREATE FUNCTION pg_temp.why(p_class text, p_date date, p_who text) RETURNS text LANGUAGE sql AS $$
  SELECT d.reason FROM absence_decisions d WHERE d.lesson_session_id = pg_temp.s(p_class, p_date) AND d.student_id = pg_temp.id(p_who) $$;
CREATE FUNCTION pg_temp.drew(p_class text, p_date date, p_who text) RETURNS int LANGUAGE sql AS $$
  SELECT count(*)::int FROM package_applications WHERE lesson_session_id = pg_temp.s(p_class, p_date) AND student_id = pg_temp.id(p_who) AND reversed_at IS NULL $$;
CREATE FUNCTION pg_temp.notice(p_class text, p_date date, p_who text, p_at timestamptz) RETURNS void LANGUAGE sql AS $$
  INSERT INTO absence_notices (tenant_id, student_id, class_id, session_date, scheduled_start, source, received_at, recorded_by)
  VALUES ('d7000000-0000-0000-0000-0000000000a0', pg_temp.id(p_who), pg_temp.id(p_class), p_date, private.lesson_starts_at(pg_temp.id(p_class), p_date),
          'parent', p_at, 'd7100000-0000-0000-0000-0000000000d1') $$;
CREATE FUNCTION pg_temp.terms(p_on boolean, p_hours int, p_at timestamptz) RETURNS void LANGUAGE sql AS $$
  INSERT INTO absence_charge_terms (tenant_id, enabled, notice_hours, changed_at, changed_by)
  VALUES ('d7000000-0000-0000-0000-0000000000a0', p_on, p_hours, p_at, 'd7100000-0000-0000-0000-0000000000a1') $$;
CREATE FUNCTION pg_temp.as_user(p_uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true) $$;
GRANT EXECUTE ON FUNCTION pg_temp.as_user(text), pg_temp.id(text) TO authenticated;
CREATE FUNCTION pg_temp.state() RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(concat_ws(':', ls.session_date, c.title, s.full_name, a.status, d.reason,
           (SELECT 'paid' FROM package_applications pa WHERE pa.lesson_session_id = a.lesson_session_id AND pa.student_id = a.student_id AND pa.reversed_at IS NULL)),
           ' | ' ORDER BY ls.session_date, ls.start_time, s.full_name)
         || ' left ' || (SELECT string_agg(value_remaining::text, ',' ORDER BY id) FROM parent_packages WHERE tenant_id = 'd7000000-0000-0000-0000-0000000000a0')
    FROM attendance a JOIN lesson_sessions ls ON ls.id = a.lesson_session_id JOIN classes c ON c.id = ls.class_id
    JOIN students s ON s.id = a.student_id LEFT JOIN absence_decisions d ON d.attendance_id = a.id
   WHERE c.tenant_id = 'd7000000-0000-0000-0000-0000000000a0' $$;

CREATE FUNCTION pg_temp.try(p_uid text, p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v text;
BEGIN
  PERFORM pg_temp.as_user(p_uid);
  SET LOCAL ROLE authenticated;
  BEGIN
    EXECUTE p_sql INTO v;
    v := 'ok ' || COALESCE(v, '');
  EXCEPTION WHEN OTHERS THEN
    v := SQLSTATE;
  END;
  RESET ROLE;
  RETURN v;
END $$;
SAVEPOINT clean;
SELECT set_config('swimsync.now', '2026-09-01 20:00+08', true);
SELECT pg_temp.mark('nine', '2026-09-01', 'cai', 'absent');
SELECT is((SELECT count(*)::int FROM absence_decisions), 0, 'a business that never switched this on saves no decision');
SELECT pg_temp.terms(true, 4, '2026-08-20 08:00+08');
SELECT pg_temp.mark('eleven', '2026-09-01', 'cai', 'absent');
SELECT is(pg_temp.why('eleven', '2026-09-01', 'cai'), 'charged_adhoc', 'an ad-hoc family that gave no notice is charged one lesson');
SELECT pg_temp.mark('nine', '2026-09-01', 'dee', 'absent');
SELECT is(pg_temp.why('nine', '2026-09-01', 'dee'), 'no_parent', 'a child with no parent account is never charged');
INSERT INTO parent_students (parent_id, student_id) VALUES (pg_temp.id('P3'), pg_temp.id('dee'));
SELECT pg_temp.mark('eleven', '2026-09-01', 'dee', 'absent');
SELECT is(pg_temp.why('nine', '2026-09-01', 'dee') || '/' || pg_temp.why('eleven', '2026-09-01', 'dee'), 'no_parent/charged_adhoc',
  'a parent who joins later is not charged for the earlier miss');

ROLLBACK TO clean;
SELECT pg_temp.terms(true, 4, '2026-08-20 08:00+08');
SELECT pg_temp.notice('eleven', '2026-09-01', 'ava', '2026-09-01 06:59:59+08');
SELECT pg_temp.notice('eleven', '2026-09-01', 'ben', '2026-09-01 07:00:00+08');
SELECT pg_temp.notice('eleven', '2026-09-01', 'cai', '2026-09-01 07:00:01+08');
SELECT set_config('swimsync.now', '2026-09-01 12:00+08', true);
SELECT pg_temp.mark('eleven', '2026-09-01', 'ava,ben,cai', 'absent');
SELECT is(ARRAY[pg_temp.why('eleven','2026-09-01','ava'), pg_temp.why('eleven','2026-09-01','ben'), pg_temp.why('eleven','2026-09-01','cai')],
  ARRAY['notice_in_time','notice_in_time','charged_adhoc'], 'notice just before and exactly at the deadline is free, one second later is charged');

ROLLBACK TO clean;
SELECT pg_temp.terms(true, 4, '2026-08-20 08:00+08');
SELECT set_config('swimsync.now', '2026-09-01 07:00+08', true);
SELECT pg_temp.mark('eleven', '2026-09-01', 'ava', 'absent');
SELECT set_config('swimsync.now', '2026-09-01 07:01+08', true);
SELECT pg_temp.mark('eleven', '2026-09-01', 'cai', 'absent');
SELECT is(pg_temp.why('eleven','2026-09-01','ava') || '/' || pg_temp.why('eleven','2026-09-01','cai'), 'marked_early/charged_adhoc',
  'marking a child absent by the deadline counts as notice');
SELECT set_config('swimsync.now', '2026-09-01 14:00+08', true);
SELECT pg_temp.mark('eleven', '2026-09-01', 'ava,cai', 'present');
SELECT pg_temp.mark('eleven', '2026-09-01', 'ava,cai', 'absent');
SELECT is(pg_temp.why('eleven','2026-09-01','ava') || '/' || pg_temp.why('eleven','2026-09-01','cai'), 'marked_early/charged_adhoc',
  'and still does after the mark is changed and changed back');
UPDATE lesson_sessions SET start_time = '18:00', end_time = '18:45' WHERE id = pg_temp.s('eleven', '2026-09-01');
SELECT set_config('swimsync.now', '2026-09-01 20:00+08', true);
SELECT pg_temp.mark('private', '2026-09-01', 'cai', 'absent');
SELECT is(pg_temp.why('eleven','2026-09-01','ava') || '/' || pg_temp.why('eleven','2026-09-01','cai'), 'marked_early/charged_adhoc',
  'moving the lesson later and saving another mark changes neither');

ROLLBACK TO clean;
SELECT pg_temp.terms(true, 4, '2026-09-01 07:00+08');
SELECT is((SELECT applies FROM private.absence_terms_for('d7000000-0000-0000-0000-0000000000a0', '2026-09-01 11:00+08')), true, 'switched on exactly at the deadline applies');
SELECT is((SELECT applies FROM private.absence_terms_for('d7000000-0000-0000-0000-0000000000a0', '2026-09-01 10:59+08')), false, 'switched on after the deadline does not');
SELECT pg_temp.terms(false, 4, '2026-09-01 12:59+08');
SELECT is((SELECT applies FROM private.absence_terms_for('d7000000-0000-0000-0000-0000000000a0', '2026-09-01 13:00+08')), false, 'switched off before the start does not apply');
SELECT is((SELECT applies FROM private.absence_terms_for('d7000000-0000-0000-0000-0000000000a0', '2026-09-01 12:59+08')), true, 'switched off as the lesson starts still applies');
SELECT pg_temp.terms(true, 4, '2026-09-01 13:10+08');
SELECT is((SELECT applies FROM private.absence_terms_for('d7000000-0000-0000-0000-0000000000a0', '2026-09-01 15:00+08')), false, 'an off period inside the notice time makes it free');

ROLLBACK TO clean;
SELECT pg_temp.terms(true, 12, '2026-08-20 08:00+08');
SELECT pg_temp.terms(true, 24, '2026-08-31 14:00+08');
SELECT pg_temp.terms(true, 48, '2026-08-31 15:00+08');
SELECT is((SELECT hours FROM private.absence_terms_for('d7000000-0000-0000-0000-0000000000a0', '2026-09-01 11:00+08')), 12, 'raising the notice twice never makes a family late');
SELECT is((SELECT hours FROM private.absence_terms_for('d7000000-0000-0000-0000-0000000000a0', '2026-09-15 11:00+08')), 48, 'a later lesson uses the new notice');
SELECT pg_temp.terms(true, 5, '2026-09-19 13:00+08'), pg_temp.terms(true, 72, '2026-09-20 13:00+08'), pg_temp.terms(true, 12, '2026-09-22 01:00+08');
SELECT is((SELECT hours FROM private.absence_terms_for('d7000000-0000-0000-0000-0000000000a0', '2026-09-22 11:00+08')), 5, 'raised then lowered, the notice in force before both still counts');
DELETE FROM absence_charge_terms WHERE changed_at > '2026-09-19';
SELECT pg_temp.terms(true, 6, '2026-09-08 01:00+08');
SELECT is((SELECT hours FROM private.absence_terms_for('d7000000-0000-0000-0000-0000000000a0', '2026-09-08 11:00+08')), 6, 'lowering the notice helps the family at once');

ROLLBACK TO clean;
SELECT pg_temp.terms(true, 4, '2026-08-20 08:00+08');
SELECT pg_temp.sell(1, 'P1', 2, '2026-08-20');
SELECT pg_temp.sell(2, 'P2', 4, '2026-08-27');
SELECT set_config('swimsync.now', '2026-09-01 20:00+08', true);
SELECT pg_temp.mark('nine', '2026-09-01', 'ava,cai', 'absent');
SELECT is(pg_temp.why('nine','2026-09-01','ava') || '/' || pg_temp.left(1), 'charged_package/4', 'a package with no end date loses one lesson');
SELECT is(pg_temp.why('nine','2026-09-01','cai') || '/' || pg_temp.left(2), 'dated_package/5', 'a dated package keeps its lesson');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent');
SELECT is(pg_temp.left(1), 4, 'saving the same mark again takes nothing more');
CREATE FUNCTION pg_temp.used() RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.try('d7100000-0000-0000-0000-0000000000d1', format($q$SELECT string_agg(missed || ' ' || (reversed_at IS NULL), ',' ORDER BY applied_at) FROM package_usage(%L)$q$,
    (SELECT parent_package_id FROM package_applications WHERE student_id = pg_temp.id('ava') LIMIT 1))) $$;
SELECT is(pg_temp.used(), 'ok true true', 'the parent sees that a miss used it');
SAVEPOINT initial_absence;
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'present');
SELECT is(pg_temp.left(1)::text || '/' || pg_temp.drew('nine','2026-09-01','ava') || '/' || pg_temp.why('nine','2026-09-01','ava'), '4/1/not_missed',
  'corrected to present, the same lesson pays and it is no longer a miss');
SELECT is(pg_temp.used(), 'ok false true', 'and the list of lessons used says so');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent');
SELECT is(pg_temp.left(1), 4, 'corrected back to absent, still one lesson');
ROLLBACK TO initial_absence;
SAVEPOINT voided;
INSERT INTO tenant_public_holidays (tenant_id, holiday_date, name) VALUES ('d7000000-0000-0000-0000-0000000000a0', '2026-09-01', 'Closed');
SELECT is(left(pg_temp.try('d7100000-0000-0000-0000-0000000000a1', 'SELECT mark_day_holiday(''d7000000-0000-0000-0000-0000000000a0'', ''2026-09-01'')'), 3) || pg_temp.left(1), 'ok 5', 'voiding the day returns the lesson a miss used');
SELECT is(left(pg_temp.try('d7100000-0000-0000-0000-0000000000a1', 'SELECT restore_day_holiday(''d7000000-0000-0000-0000-0000000000a0'', ''2026-09-01'')'), 3) || pg_temp.left(1) || '/' || pg_temp.why('nine','2026-09-01','ava'),
  'ok 4/charged_package', 'and Restore uses it again, once');
ROLLBACK TO voided;
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'cancelled_rain');
SELECT is(pg_temp.left(1), 5, 'rained off returns the lesson');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent');
DELETE FROM attendance WHERE student_id = pg_temp.id('ava');
SELECT is(pg_temp.left(1), 5, 'removing the mark returns the lesson');
SELECT set_config('swimsync.now', '2026-09-08 20:00+08', true);
SELECT pg_temp.mark('nine', '2026-09-08', 'cai', 'absent');
SELECT is(pg_temp.why('nine','2026-09-08','cai'), 'package_ended', 'an ended package makes a miss free');
SELECT pg_temp.mark('private', '2026-09-08', 'cai', 'present');
SELECT set_config('swimsync.now', '2026-09-15 20:00+08', true);
SELECT pg_temp.mark('nine', '2026-09-15', 'cai', 'absent');
SELECT is(pg_temp.why('nine','2026-09-15','cai'), 'package_ended', 'a Private lesson paid ad-hoc does not make a Group miss charged');
SELECT pg_temp.mark('eleven', '2026-09-15', 'cai', 'present');
SELECT set_config('swimsync.now', '2026-09-22 20:00+08', true);
SELECT pg_temp.mark('nine', '2026-09-22', 'cai', 'absent');
SELECT is(pg_temp.why('nine','2026-09-22','cai') || '/' || pg_temp.why('nine','2026-09-15','cai'), 'charged_adhoc/package_ended',
  'after attending without a new package the normal rule applies, from that lesson on');

ROLLBACK TO clean;
SELECT pg_temp.terms(true, 4, '2026-08-20 08:00+08');
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT set_config('swimsync.now', '2026-09-01 20:00+08', true);
SAVEPOINT one_credit;
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent');
SELECT pg_temp.mark('eleven', '2026-09-01', 'ben', 'present');
CREATE TEMP TABLE seen AS SELECT 'miss first' AS k, pg_temp.state() AS v;
SELECT is(pg_temp.why('nine','2026-09-01','ava') || '/' || pg_temp.drew('eleven','2026-09-01','ben'), 'charged_package/0', 'the 9 AM miss uses the last lesson and the 11 AM lesson bills ad-hoc');
ROLLBACK TO one_credit;
SELECT pg_temp.mark('eleven', '2026-09-01', 'ben', 'present');
SELECT is(pg_temp.drew('eleven','2026-09-01','ben'), 1, 'marked first, the 11 AM lesson takes the last lesson');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent');
SELECT is(pg_temp.why('nine','2026-09-01','ava') || '/' || pg_temp.drew('eleven','2026-09-01','ben') || '/' || pg_temp.left(1), 'charged_package/0/0', 'then the 9 AM miss takes it back: lesson time decides');
ROLLBACK TO one_credit;
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent');
SELECT pg_temp.mark('nine', '2026-09-01', 'ben', 'present');
SELECT is(pg_temp.why('nine','2026-09-01','ava') || '/' || pg_temp.drew('nine','2026-09-01','ben'), 'package_ended/1', 'same class: the child who attended uses it and the miss is free');
ROLLBACK TO one_credit;
SELECT pg_temp.mark('nine', '2026-09-01', 'ben', 'present');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent');
SELECT is(pg_temp.why('nine','2026-09-01','ava') || '/' || pg_temp.drew('nine','2026-09-01','ben'), 'package_ended/1', 'same class, marked the other way round: the same result');
ROLLBACK TO one_credit;
SELECT pg_temp.mark('nine', '2026-09-01', 'ava,ben', 'absent');
SELECT is(pg_temp.why('nine','2026-09-01','ava') || '/' || pg_temp.why('nine','2026-09-01','ben') || '/' || pg_temp.left(1), 'charged_package/package_ended/0', 'two misses at one time use one lesson, and the other is free');
ROLLBACK TO one_credit;
SELECT pg_temp.mark('eleven', '2026-09-01', 'ava', 'absent');
SELECT pg_temp.mark('nine', '2026-09-01', 'ben', 'present');
SELECT is(pg_temp.why('eleven','2026-09-01','ava') || '/' || pg_temp.drew('nine','2026-09-01','ben'), 'package_ended/1', 'an earlier attended lesson marked late takes the lesson from a later miss');

ROLLBACK TO clean;
SELECT pg_temp.mkuser('d7100000-0000-0000-0000-0000000000e1','ab-billing@test.local', jsonb_build_object('role','tenant_admin','tenant_id','d7000000-0000-0000-0000-0000000000a0'));
SELECT pg_temp.mkuser('d7100000-0000-0000-0000-0000000000e2','ab-packages@test.local', jsonb_build_object('role','tenant_admin','tenant_id','d7000000-0000-0000-0000-0000000000a0'));
SELECT pg_temp.mkuser('d7100000-0000-0000-0000-0000000000e3','ab-desk@test.local', jsonb_build_object('role','tenant_admin','tenant_id','d7000000-0000-0000-0000-0000000000a0'));
INSERT INTO tenant_roles (id, tenant_id, name) VALUES
  ('d7900000-0000-0000-0000-000000000001','d7000000-0000-0000-0000-0000000000a0','AB billing only'),
  ('d7900000-0000-0000-0000-000000000002','d7000000-0000-0000-0000-0000000000a0','AB packages only'),
  ('d7900000-0000-0000-0000-000000000003','d7000000-0000-0000-0000-0000000000a0','AB desk only');
INSERT INTO tenant_role_permissions (role_id, area, level) VALUES
  ('d7900000-0000-0000-0000-000000000001','billing','edit'),('d7900000-0000-0000-0000-000000000002','packages','edit'),('d7900000-0000-0000-0000-000000000003','operations','edit')
  ON CONFLICT (role_id, area) DO UPDATE SET level = EXCLUDED.level;
UPDATE profiles SET admin_role_id = ('d7900000-0000-0000-0000-00000000000' || right(id::text, 1))::uuid WHERE id::text LIKE 'd7100000-0000-0000-0000-0000000000e%';
SAVEPOINT people;
SAVEPOINT acts;

SELECT is(ARRAY[
  pg_temp.try('d7100000-0000-0000-0000-0000000000e1', $q$SELECT set_absence_charging('d7000000-0000-0000-0000-0000000000a0', true, 4, NULL)$q$),
  pg_temp.try('d7100000-0000-0000-0000-0000000000e2', $q$SELECT set_absence_charging('d7000000-0000-0000-0000-0000000000a0', true, 4, NULL)$q$),
  pg_temp.try('d7100000-0000-0000-0000-0000000000b1', $q$SELECT set_absence_charging('d7000000-0000-0000-0000-0000000000a0', true, 4, NULL)$q$),
  pg_temp.try('d7100000-0000-0000-0000-0000000000d1', $q$SELECT set_absence_charging('d7000000-0000-0000-0000-0000000000a0', true, 4, NULL)$q$)],
  ARRAY['42501','42501','42501','42501'], 'only Billing edit, only Packages edit, another school and a parent cannot change the setting');
SELECT matches(pg_temp.try('d7100000-0000-0000-0000-0000000000a1', $q$SELECT set_absence_charging('d7000000-0000-0000-0000-0000000000a0', true, 4, NULL)$q$), '^ok ', 'the owner can');
SELECT is(pg_temp.try('d7100000-0000-0000-0000-0000000000a1', $q$SELECT set_absence_charging('d7000000-0000-0000-0000-0000000000a0', false, 4, NULL)$q$), 'AB001', 'a page opened before that change is refused');
SELECT is(pg_temp.try('d7100000-0000-0000-0000-0000000000a1', $q$SELECT set_absence_charging('d7000000-0000-0000-0000-0000000000a0', false, 0, NULL)$q$), '23514', 'zero hours is refused');
SELECT is(pg_temp.try('d7100000-0000-0000-0000-0000000000a1', $q$INSERT INTO absence_charge_terms (tenant_id, enabled, notice_hours, changed_by) VALUES ('d7000000-0000-0000-0000-0000000000a0', true, 4, 'd7100000-0000-0000-0000-0000000000a1')$q$), '42501', 'nobody writes the setting directly');
SELECT is((SELECT count(*)::int FROM audit_log WHERE action = 'absence_charging_changed' AND tenant_id = 'd7000000-0000-0000-0000-0000000000a0'), 1, 'the change is in Change history');

ROLLBACK TO acts;
SELECT pg_temp.terms(true, 4, '2026-08-20 08:00+08');
SELECT set_config('swimsync.now', '2026-09-01 12:30+08', true);
SELECT pg_temp.mark('private', '2026-09-01', 'cai', 'absent');
SELECT is(pg_temp.why('private','2026-09-01','cai'), 'charged_adhoc', 'marked before the start, the miss is charged');
SELECT matches(pg_temp.try('d7100000-0000-0000-0000-0000000000a1', format($q$SELECT set_absence_charging('d7000000-0000-0000-0000-0000000000a0', false, 4, %s)$q$, (SELECT max(id) FROM absence_charge_terms))), '^ok ', 'switched off before that lesson starts');
SELECT is(pg_temp.why('private','2026-09-01','cai'), 'setting_off', 'so the charge goes');

ROLLBACK TO acts;
SELECT pg_temp.terms(true, 4, '2026-08-20 08:00+08');
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT set_config('swimsync.now', '2026-09-01 20:00+08', true);
SELECT pg_temp.mark('nine', '2026-09-01', 'ava,cai', 'absent');
CREATE TEMP TABLE missed_session AS SELECT pg_temp.s('nine', '2026-09-01') AS id;
SELECT set_config('swimsync.now', '2026-09-08 20:00+08', true);
SELECT pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
SELECT is(pg_temp.why('nine','2026-09-08','ava'), 'package_ended', 'the next miss is free, the package is used up');
SELECT is(ARRAY[
  pg_temp.try('d7100000-0000-0000-0000-0000000000e1', format('SELECT undo_absence_charge(%L, %L, ''ill'')', (SELECT id FROM missed_session), pg_temp.id('ava'))),
  pg_temp.try('d7100000-0000-0000-0000-0000000000e2', format('SELECT undo_absence_charge(%L, %L, ''ill'')', (SELECT id FROM missed_session), pg_temp.id('cai'))),
  pg_temp.try('d7100000-0000-0000-0000-0000000000e3', format('SELECT undo_absence_charge(%L, %L, ''ill'')', (SELECT id FROM missed_session), pg_temp.id('cai'))),
  pg_temp.try('d7100000-0000-0000-0000-0000000000d1', format('SELECT undo_absence_charge(%L, %L, ''ill'')', (SELECT id FROM missed_session), pg_temp.id('ava'))),
  pg_temp.try('d7100000-0000-0000-0000-0000000000a1', format('SELECT undo_absence_charge(%L, %L, '' '')', (SELECT id FROM missed_session), pg_temp.id('ava')))],
  ARRAY['42501','42501','42501','42501','23514'], 'undo needs Packages edit for a package lesson, Billing edit for an ad-hoc one, and a reason');
SELECT is(pg_temp.try('d7100000-0000-0000-0000-0000000000e2', format('SELECT undo_absence_charge(%L, %L, ''ill'')', (SELECT id FROM missed_session), pg_temp.id('ava'))), 'ok ', 'Packages edit returns a package lesson');
SELECT is(pg_temp.why('nine','2026-09-01','ava') || '/' || pg_temp.left(1) || '/' || pg_temp.why('nine','2026-09-08','ava'), 'undone/1/package_ended', 'the lesson is back, and the later free miss stays free');
SELECT is(pg_temp.try('d7100000-0000-0000-0000-0000000000e2', format('SELECT undo_absence_charge(%L, %L, ''ill'')', (SELECT id FROM missed_session), pg_temp.id('ava'))), 'AB002', 'a second undo is refused');
SELECT pg_temp.mark('eleven', '2026-09-08', 'ben', 'cancelled_rain');
SELECT is(pg_temp.why('nine','2026-09-01','ava') || '/' || pg_temp.left(1) || '/' || pg_temp.why('nine','2026-09-08','ava'), 'undone/1/package_ended', 'another mark for the family changes nothing back');

ROLLBACK TO acts;
SELECT pg_temp.terms(true, 4, '2026-08-20 08:00+08');
SELECT set_config('swimsync.now', '2026-09-01 20:00+08', true);
SELECT pg_temp.mark('nine', '2026-09-01', 'cai', 'absent');
SELECT is(pg_temp.try('d7100000-0000-0000-0000-0000000000e3', format('SELECT record_absence_message(%L, %L, ''2026-09-01'', ''2026-09-01 06:00+08'') IS NOT NULL', pg_temp.id('cai'), pg_temp.id('nine'))), 'ok true', 'front desk may record a message that came late');
SELECT is(pg_temp.why('nine','2026-09-01','cai'), 'charged_adhoc', 'and the charge stays');
SELECT is(pg_temp.try('d7100000-0000-0000-0000-0000000000e3', format('SELECT record_absence_message(%L, %L, ''2026-09-01'', ''2026-09-01 04:00+08'', ''msg'')', pg_temp.id('cai'), pg_temp.id('nine'))), '42501', 'but not one that removes the charge');
SELECT is(pg_temp.try('d7100000-0000-0000-0000-0000000000a1', format('SELECT record_absence_message(%L, %L, ''2026-09-01'', ''2026-09-01 04:00+08'')', pg_temp.id('cai'), pg_temp.id('nine'))), '23514', 'removing it needs a reason');
SELECT is(pg_temp.try('d7100000-0000-0000-0000-0000000000a1', format('SELECT record_absence_message(%L, %L, ''2026-09-01'', ''2026-09-01 04:00+08'', ''msg'') IS NOT NULL', pg_temp.id('cai'), pg_temp.id('nine'))), 'ok true', 'the owner may');
SELECT is(pg_temp.why('nine','2026-09-01','cai') || '/' || (SELECT count(*) FROM absence_notices WHERE student_id = pg_temp.id('cai')) || '/' || (SELECT count(*) FROM absence_notices WHERE student_id = pg_temp.id('cai') AND withdrawn_at IS NULL),
  'notice_in_time/2/1', 'the miss is free and the first record is kept');
SELECT is(pg_temp.try('d7100000-0000-0000-0000-0000000000a1', format('SELECT record_absence_message(%L, %L, ''2026-09-01'', ''2026-09-01 05:30+08'', ''msg'')', pg_temp.id('cai'), pg_temp.id('nine'))), 'AB003', 'a later time never replaces an earlier one');
SELECT is(pg_temp.try('d7100000-0000-0000-0000-0000000000a1', format('SELECT record_absence_message(%L, %L, ''2026-09-01'', ''2026-09-01 20:01+08'', ''msg'')', pg_temp.id('ava'), pg_temp.id('nine'))), '23514', 'a time in the future is refused');
SELECT is(pg_temp.try('d7100000-0000-0000-0000-0000000000d2', format('SELECT record_absence_message(%L, %L, ''2026-09-01'', ''2026-09-01 04:00+08'', ''msg'')', pg_temp.id('cai'), pg_temp.id('nine'))), '42501', 'a parent cannot choose the time');
SELECT is(pg_temp.try('d7100000-0000-0000-0000-0000000000b1', format('SELECT record_absence_message(%L, %L, ''2026-09-01'', ''2026-09-01 04:00+08'', ''msg'')', pg_temp.id('cai'), pg_temp.id('nine'))), '42501', 'nor another school');
SELECT matches(pg_temp.try('d7100000-0000-0000-0000-0000000000e3', format('SELECT record_absence_message(%L, %L, ''2026-09-08'', ''2026-09-01 19:00+08'')', pg_temp.id('dee'), pg_temp.id('nine'))), '^ok ', 'a message time entered before the lesson');
SELECT is((SELECT count(*)::int FROM audit_log WHERE action = 'absence_message_recorded' AND entity_id = pg_temp.id('dee')), 1, 'is in Change history too');

ROLLBACK TO acts;
SELECT pg_temp.terms(true, 4, '2026-08-20 08:00+08');
SELECT set_config('swimsync.now', '2026-09-01 20:00+08', true);
SELECT pg_temp.mark('nine', '2026-09-01', 'cai', 'present');
SELECT pg_temp.mark('eleven', '2026-09-01', 'cai', 'absent');
SELECT throws_ok($q$SELECT create_invoice_with_items(pg_temp.id('P2'), 'd7000000-0000-0000-0000-0000000000a0', '2026-09',
  jsonb_build_array(jsonb_build_object('student_id', pg_temp.id('cai'), 'lesson_session_id', pg_temp.s('private', '2026-09-01'), 'attendance_status', 'absent', 'amount', 35, 'class_title', 'x', 'session_date', '2026-09-01')))$q$,
  'MK001', 'a mark changed after this invoice was worked out', 'a free or unmarked miss can never be put on an invoice');
SELECT throws_ok($q$SELECT create_invoice_with_items(pg_temp.id('P2'), 'd7000000-0000-0000-0000-0000000000a0', '2026-09',
  jsonb_build_array(jsonb_build_object('student_id', pg_temp.id('cai'), 'lesson_session_id', pg_temp.s('eleven', '2026-09-01'), 'attendance_status', 'present', 'amount', 35, 'class_title', 'x', 'session_date', '2026-09-01')))$q$,
  'MK001', 'a mark changed after this invoice was worked out', 'nor a lesson read as present that was corrected to absent since');
SELECT isnt((SELECT create_invoice_with_items(pg_temp.id('P2'), 'd7000000-0000-0000-0000-0000000000a0', '2026-09', jsonb_agg(jsonb_build_object(
  'student_id', pg_temp.id('cai'), 'lesson_session_id', pg_temp.s(c, '2026-09-01'), 'attendance_status', st, 'amount', 35, 'class_title', c, 'session_date', '2026-09-01')))
  FROM (VALUES ('nine', 'present'), ('eleven', 'absent')) v(c, st)), NULL, 'a charged miss can');
CREATE FUNCTION pg_temp.credit() RETURNS text LANGUAGE sql AS $$
  SELECT COALESCE((SELECT string_agg(cn.status || ':' || cn.amount || ':' || cn.original_status || ':' || cn.corrected_status, ',' ORDER BY cn.issued_at, cn.reference_number)
                     FROM credit_notes cn WHERE cn.parent_id = pg_temp.id('P2')), 'none') || '/' ||
         COALESCE((SELECT credit_balance FROM parent_tenant_balances WHERE parent_id = pg_temp.id('P2') AND tenant_id = 'd7000000-0000-0000-0000-0000000000a0'), 0) $$;
SAVEPOINT billed;
INSERT INTO private.billing_release VALUES(true);
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SELECT pg_temp.mark('nine','2026-09-01','cai','cancelled_rain');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000e3');
SELECT throws_ok($q$SELECT review_lesson_change('d7000000-0000-0000-0000-0000000000a0','correct',
 jsonb_build_object('student',pg_temp.id('cai'),'session',pg_temp.s('nine','2026-09-01'),'status','holiday','reason','check'))$q$,
 '42501','Ask an admin with Billing and Packages edit access to review this change.','an unchanged invoice and credit stay private in an Operations preview');
ROLLBACK TO billed;
INSERT INTO private.billing_release VALUES(true);
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000e2');
SELECT throws_ok($q$SELECT private.change_lesson_waiver('d7000000-0000-0000-0000-0000000000a0',pg_temp.s('nine','2026-09-01'),pg_temp.id('cai'),'staff detail',NULL)$q$,
 '42501','removing this charge needs edit access to Billing','Packages alone cannot waive an invoice line');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SELECT pg_temp.mark('nine', '2026-09-01', 'cai', 'absent');
SELECT is(pg_temp.why('nine','2026-09-01','cai') || ' ' || pg_temp.credit(), 'charged_adhoc none/0', 'an invoiced lesson corrected to a chargeable miss retains its charge');
SELECT pg_temp.mark('nine','2026-09-01','cai','present');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SELECT private.change_lesson_waiver('d7000000-0000-0000-0000-0000000000a0',pg_temp.s('nine','2026-09-01'),pg_temp.id('cai'),'staff detail',NULL);
SELECT is(pg_temp.credit(),'available:35.00:present:present/35.00','an invoiced attended waiver credits the original charge once');
SELECT is((SELECT count(*)::int FROM credit_notes WHERE reason LIKE '%staff detail%'),0,'the private reason stays off the credit note');
SELECT pg_temp.mark('nine','2026-09-01','cai','absent');
SELECT pg_temp.mark('nine','2026-09-01','cai','present');
SELECT is(pg_temp.credit(),'available:35.00:present:present/35.00','attendance corrections retain the single credit note');
SELECT throws_ok($q$SELECT private.change_lesson_waiver('d7000000-0000-0000-0000-0000000000a0',pg_temp.s('nine','2026-09-01'),pg_temp.id('cai'),'reverse',
  (SELECT id FROM private.lesson_waivers WHERE student_id=pg_temp.id('cai')))$q$,'AB002','Only open lessons can have a waiver reversed.','cannot reverse a billed waiver');
ROLLBACK TO billed;
SELECT pg_temp.mark('nine', '2026-09-01', 'cai', 'absent');
SELECT is(pg_temp.why('nine','2026-09-01','cai') || ' ' || pg_temp.credit(), 'charged_adhoc none/0', 'present corrected to a charged miss after invoicing gives no credit');
SELECT pg_temp.mark('nine', '2026-09-01', 'cai', 'cancelled_rain');
SELECT is(pg_temp.credit(), 'available:35.00:absent:cancelled_rain/35.00', 'a charged miss changed to rained off gives one credit note');
SELECT pg_temp.mark('nine', '2026-09-01', 'cai', 'absent');
SELECT is(pg_temp.credit(), 'reversed:35.00:absent:cancelled_rain/0.00', 'and back to a charged miss takes it back');
SELECT pg_temp.mark('nine', '2026-09-01', 'cai', 'present');
SELECT is(pg_temp.credit(), 'reversed:35.00:absent:cancelled_rain/0.00', 'a charged miss corrected to present changes no money');
ROLLBACK TO billed;
SELECT is(pg_temp.try('d7100000-0000-0000-0000-0000000000e1', format('SELECT undo_absence_charge(%L, %L, ''ill'')', pg_temp.s('eleven', '2026-09-01'), pg_temp.id('cai'))), 'ok ', 'undo after invoicing');
SELECT is(pg_temp.credit(), 'available:35.00:absent:absent/35.00', 'gives exactly one credit note');
SELECT is(pg_temp.try('d7100000-0000-0000-0000-0000000000e1', format('SELECT undo_absence_charge(%L, %L, ''ill'')', pg_temp.s('eleven', '2026-09-01'), pg_temp.id('cai'))), 'AB002', 'and never a second');
SAVEPOINT waived_day;
INSERT INTO tenant_public_holidays (tenant_id, holiday_date, name) VALUES ('d7000000-0000-0000-0000-0000000000a0', '2026-09-01', 'Closed');
SELECT pg_temp.try('d7100000-0000-0000-0000-0000000000a1', 'SELECT mark_day_holiday(''d7000000-0000-0000-0000-0000000000a0'', ''2026-09-01'')') IS NULL;
SELECT is(left(pg_temp.try('d7100000-0000-0000-0000-0000000000a1', 'SELECT restore_day_holiday(''d7000000-0000-0000-0000-0000000000a0'', ''2026-09-01'')'), 3) || pg_temp.why('eleven','2026-09-01','cai') || ' ' ||
  (SELECT undone_reason FROM absence_decisions WHERE lesson_session_id = pg_temp.s('eleven', '2026-09-01') AND student_id = pg_temp.id('cai')), 'ok undone ill', 'voiding and restoring the day keeps a charge that was undone');
SELECT is((SELECT amount || ' ' || status FROM credit_notes WHERE lesson_session_id = pg_temp.s('eleven', '2026-09-01') AND parent_id = pg_temp.id('P2')), '35.00 available', 'and the family keeps the credit');
SELECT is((SELECT reason FROM credit_notes WHERE lesson_session_id = pg_temp.s('eleven', '2026-09-01') AND parent_id = pg_temp.id('P2')), 'The school removed the charge for this missed lesson', 'the credit note the family is emailed never carries the staff reason');
ROLLBACK TO waived_day;
SELECT pg_temp.mark('eleven', '2026-09-01', 'cai', 'present');
SELECT is(pg_temp.credit(), 'reversed:35.00:absent:absent/0.00', 'corrected to present, the credit is taken back');
ROLLBACK TO billed;
INSERT INTO tenant_public_holidays (tenant_id, holiday_date, name) VALUES ('d7000000-0000-0000-0000-0000000000a0', '2026-09-01', 'Closed');
SELECT is(left(pg_temp.try('d7100000-0000-0000-0000-0000000000a1', 'SELECT mark_day_holiday(''d7000000-0000-0000-0000-0000000000a0'', ''2026-09-01'')'), 3) || pg_temp.why('eleven','2026-09-01','cai'),
  'ok not_missed', 'a voided day charges no miss');
SELECT matches(pg_temp.credit(), 'available:35.00:absent:holiday', 'and credits the one already invoiced');
SELECT is(left(pg_temp.try('d7100000-0000-0000-0000-0000000000a1', 'SELECT restore_day_holiday(''d7000000-0000-0000-0000-0000000000a0'', ''2026-09-01'')'), 3) || pg_temp.why('eleven','2026-09-01','cai'),
  'ok charged_adhoc', 'Restore brings the charged miss back');
SELECT is((SELECT count(*)::int FROM credit_notes WHERE parent_id = pg_temp.id('P2') AND status <> 'reversed'), 0, 'and takes the credit back');
SELECT lives_ok($q$SELECT pg_temp.mark('eleven', '2026-09-01', 'cai', 'present')$q$, 'a restored charged miss can still be corrected to Present');
SELECT is((SELECT count(*)::int FROM credit_notes WHERE parent_id = pg_temp.id('P2') AND status <> 'reversed'), 0, 'which changes no money');
ROLLBACK TO billed;
SELECT throws_ok($q$SELECT refuse_marked_guest(pg_temp.id('eleven'), pg_temp.id('cai'), '2026-09-01')$q$, 'TR002',
  'AB cai missed the lesson on 1 Sept 2026 and it is charged, so this booking can''t be cancelled. Open the lesson and press Undo charge instead.', 'cancelling a booking never hides a charged miss');
SELECT throws_ok($q$SELECT pg_temp.mark('eleven', '2026-09-01', 'cai', 'trial_paid')$q$, 'TR001',
  'AB cai: this lesson is already on an invoice as a missed lesson, so it can''t be changed to a paid trial. None of your changes were saved. Undo the charge for the missed lesson, then collect the trial price separately.', 'an invoiced miss cannot become a paid trial, which has another price');
SELECT pg_temp.notice('nine', '2026-09-01', 'cai', '2026-08-31 09:00+08');
SELECT pg_temp.mark('nine', '2026-09-01', 'cai', 'absent');
SELECT is(pg_temp.credit(), 'available:35.00:present:absent/35.00', 'present corrected to a miss with notice gives the credit note it always did');

ROLLBACK TO acts;
SELECT pg_temp.terms(true, 4, '2026-08-20 08:00+08');
SELECT set_config('swimsync.now', '2026-09-01 20:00+08', true);
SELECT pg_temp.mark('nine', '2026-09-01', 'cai,ava', 'absent');
SELECT pg_temp.notice('eleven', '2026-09-01', 'cai', '2026-08-31 09:00+08');
SELECT pg_temp.mark('eleven', '2026-09-01', 'cai', 'absent');
INSERT INTO billing_periods (tenant_id, billing_month) VALUES ('d7000000-0000-0000-0000-0000000000a0', '2026-09');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SELECT is((SELECT array_agg(student_name || ' ' || lessons ORDER BY student_name) FROM unbilled_sealed_lessons('d7000000-0000-0000-0000-0000000000a0')), ARRAY['AB ava 1','AB cai 1'],
  'a charged miss in a closed month shows as unbilled, a free one does not');

ROLLBACK TO acts;
SELECT pg_temp.terms(true, 4, '2026-08-20 08:00+08');
SELECT set_config('swimsync.now', '2026-09-22 20:00+08', true);
SELECT pg_temp.mark('nine', d, 'ava,cai', 'absent') FROM (VALUES (date '2026-09-01'), ('2026-09-15'), ('2026-09-22')) v(d);
SELECT pg_temp.mark('nine', '2026-09-08', 'ava', 'cancelled_rain');
SELECT pg_temp.mark('nine', '2026-09-08', 'cai', 'absent');
CREATE FUNCTION pg_temp.alerts() RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
  SELECT COALESCE(string_agg(student_name || ' ' || class_title || ' ' || misses, ', '), 'none') FROM repeated_misses('d7000000-0000-0000-0000-0000000000a0') $$;
SELECT is(pg_temp.alerts(), 'AB ava nine 3, AB cai nine 4', 'rain neither adds to the count nor restarts it');
SAVEPOINT waived;
SELECT is(pg_temp.try('d7100000-0000-0000-0000-0000000000a1', (SELECT format('SELECT undo_absence_charge(%L, %L, ''kind'')', d.lesson_session_id, d.student_id)
  FROM absence_decisions d JOIN lesson_sessions ls ON ls.id = d.lesson_session_id
 WHERE d.charged AND d.student_id = pg_temp.id('ava') AND ls.class_id = pg_temp.id('nine') ORDER BY ls.session_date DESC LIMIT 1)), 'ok ', 'the last charge is undone as a kindness');
SELECT is(pg_temp.alerts(), 'AB ava nine 3, AB cai nine 4', 'and the child still shows as missing lessons, because nobody told the school');
ROLLBACK TO waived;
CREATE FUNCTION pg_temp.students(p jsonb) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v jsonb;
BEGIN
  PERFORM set_config('request.jwt.claims', '{"sub":"d7100000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
  SET LOCAL ROLE authenticated;
  v := student_table_page('{"search":"","searchField":"student","statusFilter":"Active","lowOnly":false,"unclaimedOnly":false,"filters":{},"sort":{"key":"full_name","dir":"asc"},"offset":0,"limit":50}'::jsonb || p);
  RESET ROLE;
  RETURN (v ->> 'missedCount') || ': ' || (SELECT string_agg(concat_ws(' ', r ->> 'full_name', r ->> 'missedInARow'), ', ') FROM jsonb_array_elements(v -> 'rows') r);
END $$;
SELECT is(pg_temp.students('{"missedOnly":true}'), '2: AB ava 3, AB cai 4', 'Students can show only the children who missed 2 in a row');
SELECT is(pg_temp.students('{}'), '2: AB ava 3, AB ben, AB cai 4, AB dee', 'and marks them in the full list, including for an app that does not know the filter yet');
SELECT throws_ok($q$ SELECT pg_temp.students('{"missedOnly":"yes"}') $q$, '22023', 'invalid_parameter_value', 'the filter must be true or false');
RESET ROLE;
SELECT pg_temp.notice('nine', '2026-09-22', 'cai', '2026-09-22 08:30+08');
SELECT is(pg_temp.alerts(), 'AB ava nine 3', 'late notice clears the count and keeps the charge');
SELECT pg_temp.mark('nine', '2026-09-22', 'ava', 'present');
SELECT is(pg_temp.alerts(), 'none', 'attending clears it');
SELECT pg_temp.mark('nine', '2026-09-22', 'ava', 'absent');
UPDATE student_class_enrolments SET is_active = false, unenrolled_at = app_now() WHERE student_id = pg_temp.id('ava') AND class_id = pg_temp.id('nine');
SELECT is(pg_temp.alerts(), 'none', 'leaving the class clears it');
SELECT is(pg_temp.try('d7100000-0000-0000-0000-0000000000b1', $q$SELECT count(*) FROM repeated_misses('d7000000-0000-0000-0000-0000000000a0')$q$), '42501', 'another school cannot read the alert');

ROLLBACK TO acts;
SELECT pg_temp.terms(true, 4, '2026-08-20 08:00+08');
SELECT set_config('swimsync.now', '2026-09-08 20:00+08', true);
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20'), pg_temp.sell(2, 'P1', 1, '2026-08-21');
SAVEPOINT order_of_saving;
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent');
SELECT pg_temp.mark('eleven', '2026-09-01', 'ava', 'present');
SELECT pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
SELECT is(pg_temp.drew('eleven','2026-09-01','ava') || '/' || pg_temp.why('nine','2026-09-08','ava'), '1/package_ended', 'saved in order: the attended lesson has the second package, the last miss is free');
ROLLBACK TO order_of_saving;
SELECT pg_temp.mark('eleven', '2026-09-01', 'ava', 'present');
SELECT pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent');
SELECT is(pg_temp.why('nine','2026-09-01','ava') || '/' || pg_temp.drew('eleven','2026-09-01','ava') || '/' || pg_temp.why('nine','2026-09-08','ava') || '/' || pg_temp.left(1) || pg_temp.left(2),
  'charged_package/1/package_ended/00', 'the last lesson goes to the earlier attended lesson, whatever order the coach saved in');

ROLLBACK TO acts;
SELECT pg_temp.terms(true, 4, '2026-08-20 08:00+08');
SELECT set_config('swimsync.now', '2026-09-01 20:00+08', true);
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent');
UPDATE parent_packages SET status = 'cancelled' WHERE id = 'd7700000-0000-0000-0000-000000000001';
SELECT pg_temp.mark('eleven', '2026-09-01', 'ben', 'cancelled_rain');
SELECT is(pg_temp.why('nine','2026-09-01','ava'), 'charged_package', 'cancelling the package later never moves its charge onto an invoice');
SELECT is(pg_temp.try('d7100000-0000-0000-0000-0000000000a1', format('SELECT record_absence_message(%L, %L, ''2026-09-01'', ''2026-09-01 04:00+08'', ''msg'') IS NOT NULL', pg_temp.id('ava'), pg_temp.id('nine'))) || ' ' || pg_temp.why('nine','2026-09-01','ava'),
  'ok true notice_in_time', 'but a message in time still removes it');

ROLLBACK TO acts;
SELECT pg_temp.terms(true, 4, '2026-08-20 08:00+08');
SELECT set_config('swimsync.now', '2026-09-08 20:00+08', true);
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent');
INSERT INTO student_settlements (tenant_id, student_id, settled_through, kind, amount, recorded_by)
VALUES ('d7000000-0000-0000-0000-0000000000a0', pg_temp.id('ava'), '2026-09-02', 'paid_outside', 50, 'd7100000-0000-0000-0000-0000000000a1');
SELECT pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
SELECT is(pg_temp.why('nine','2026-09-01','ava') || '/' || pg_temp.left(1) || '/' || pg_temp.why('nine','2026-09-08','ava'), 'charged_package/0/package_ended', 'settling other lessons outside SwimSync never gives back a package lesson already used');
SELECT pg_temp.try('d7100000-0000-0000-0000-0000000000a1', format('SELECT record_absence_message(%L, %L, ''2026-09-01'', ''2026-09-01 04:00+08'', ''msg'')', pg_temp.id('ava'), pg_temp.id('nine'))) IS NULL;
SELECT is(pg_temp.why('nine','2026-09-01','ava') || '/' || pg_temp.left(1), 'notice_in_time/1', 'but a message that came in time does');

ROLLBACK TO acts;
SELECT pg_temp.terms(true, 4, '2026-08-20 08:00+08');
SELECT set_config('swimsync.now', '2026-09-01 20:00+08', true);
SELECT pg_temp.mark('eleven', '2026-09-01', 'cai', 'absent');
UPDATE lesson_sessions SET start_time = '18:00', end_time = '18:45' WHERE id = pg_temp.s('eleven', '2026-09-01');
SELECT is(pg_temp.try('d7100000-0000-0000-0000-0000000000a1', format('SELECT record_absence_message(%L, %L, ''2026-09-01'', ''2026-09-01 08:00+08'') IS NOT NULL', pg_temp.id('cai'), pg_temp.id('eleven'))) || ' ' || pg_temp.why('eleven','2026-09-01','cai'),
  'ok true charged_adhoc', 'after the lesson is moved later, a message is still judged by the time the family knew');

ROLLBACK TO acts;
SELECT pg_temp.terms(true, 4, '2026-08-20 08:00+08');
SELECT set_config('swimsync.now', '2026-09-01 20:00+08', true);
SELECT pg_temp.mark('nine', '2026-09-01', 'cai', 'absent');
SELECT set_config('test.lesson', pg_temp.s('nine', '2026-09-01')::text, true) IS NULL;
SELECT pg_temp.try('d7100000-0000-0000-0000-0000000000a1', format('SELECT undo_absence_charge(%L, %L, ''private note'')', current_setting('test.lesson'), pg_temp.id('cai'))) IS NULL;
SELECT is(ARRAY(SELECT pg_temp.try(who, what) FROM unnest(ARRAY['d7100000-0000-0000-0000-0000000000d2', 'd7100000-0000-0000-0000-0000000000a1']) WITH ORDINALITY w(who, n),
  unnest(ARRAY['SELECT string_agg(reason, '','') FROM absence_decisions', 'SELECT undone_reason FROM absence_decisions', 'SELECT undone_by FROM absence_decisions',
               format('SELECT undone_reason FROM absence_undo_reasons(%L)', current_setting('test.lesson'))]) WITH ORDINALITY q(what, m) ORDER BY n, m),
  ARRAY['ok undone', '42501', '42501', 'ok ', 'ok undone', '42501', '42501', 'ok private note'], 'the family sees that a charge was removed, only staff see why');

ROLLBACK TO acts;
SELECT pg_temp.terms(true, 4, '2026-08-20 08:00+08');
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
CREATE FUNCTION pg_temp.costs(p_uid text, p_who text) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.try(p_uid, format($q$SELECT string_agg(cost || ' ' || COALESCE(to_char(deadline AT TIME ZONE 'Asia/Singapore', 'DD HH24:MI'), '-'), ', ' ORDER BY deadline)
    FROM missed_lesson_costs(%L, ARRAY[%L, %L]::uuid[], ARRAY['2026-09-08', '2026-09-08']::date[])$q$, pg_temp.id(p_who), pg_temp.id('nine'), pg_temp.id('private'))) $$;
SELECT is(pg_temp.costs('d7100000-0000-0000-0000-0000000000d1', 'ava'), 'ok package 08 05:00, adhoc 08 09:00', 'a parent sees what a miss costs and the deadline');
SELECT is(pg_temp.costs('d7100000-0000-0000-0000-0000000000d2', 'ava'), '42501', 'but not for another family');
SAVEPOINT told;
SELECT pg_temp.notice('nine', '2026-09-08', 'ava', '2026-09-08 05:01+08'), pg_temp.notice('private', '2026-09-08', 'ava', '2026-09-08 09:00+08');
SELECT is(pg_temp.try('d7100000-0000-0000-0000-0000000000d1', format($q$SELECT string_agg(COALESCE(told_in_time::text, 'nobody told'), ', ' ORDER BY deadline)
  FROM missed_lesson_costs(%L, ARRAY[%L, %L, %L]::uuid[], ARRAY['2026-09-08', '2026-09-08', '2026-09-15']::date[])$q$, pg_temp.id('ava'), pg_temp.id('nine'), pg_temp.id('private'), pg_temp.id('nine'))),
  'ok false, true, nobody told', 'and whether the school was told in time, too late or not at all');
ROLLBACK TO told;
SELECT set_config('swimsync.now', '2026-09-01 20:00+08', true);
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent');
DELETE FROM parent_students WHERE student_id = pg_temp.id('cai');
SELECT pg_temp.mark('nine', '2026-09-01', 'cai', 'absent');
SELECT is(pg_temp.costs('d7100000-0000-0000-0000-0000000000d1', 'ava'), 'ok free 08 05:00, adhoc 08 09:00', 'used up, the next Group miss is free');
ROLLBACK TO told;
SELECT set_config('swimsync.now', '2026-09-08 08:00+08', true);
SELECT pg_temp.mark('eleven', '2026-09-08', 'ava', 'absent');
SELECT is(pg_temp.why('eleven', '2026-09-08', 'ava') || ' ' || pg_temp.left(1) || ' ' || pg_temp.costs('d7100000-0000-0000-0000-0000000000d1', 'ava'), 'charged_package 0 ok package 08 05:00, adhoc 08 09:00',
  'a package lesson held by a later miss still counts for an earlier one');
SELECT set_config('swimsync.now', '2026-09-08 20:00+08', true);
SELECT pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
SELECT is(pg_temp.why('nine', '2026-09-08', 'ava') || '/' || pg_temp.why('eleven', '2026-09-08', 'ava'), 'charged_package/package_ended', 'which is what marking it then does');

ROLLBACK TO acts;
SELECT pg_temp.terms(true, 4, '2026-08-20 08:00+08');
SELECT set_config('swimsync.now', '2026-09-01 20:00+08', true);
SELECT pg_temp.mark('nine', '2026-09-01', 'cai', 'absent');
DELETE FROM parent_students WHERE student_id = pg_temp.id('cai');
SELECT is(pg_temp.why('nine','2026-09-01','cai'), 'no_parent', 'unlinking the parent removes a charge nobody could pay');

ROLLBACK TO acts;
SELECT pg_temp.terms(true, 4, '2026-08-20 08:00+08');
SELECT pg_temp.sell(1, 'P1', 4, '2026-08-27');
SELECT set_config('swimsync.now', '2026-09-01 10:00+08', true);
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent'), pg_temp.mark('eleven', '2026-09-01', 'ava', 'absent');
SELECT pg_temp.try('d7100000-0000-0000-0000-0000000000e2', $q$SELECT set_package_end_date_removed('d7700000-0000-0000-0000-000000000001', true)$q$) IS NULL;
SELECT is(pg_temp.why('nine','2026-09-01','ava') || '/' || pg_temp.why('eleven','2026-09-01','ava') || '/' || pg_temp.left(1), 'dated_package/charged_package/4',
  'a child already marked absent for a lesson yet to start follows the new rule straight away');
SELECT pg_temp.try('d7100000-0000-0000-0000-0000000000e2', $q$SELECT set_package_end_date_removed('d7700000-0000-0000-0000-000000000001', false)$q$) IS NULL;
SELECT is(pg_temp.why('eleven','2026-09-01','ava') || '/' || pg_temp.left(1), 'dated_package/5', 'and so does putting it back');

ROLLBACK TO acts;
SELECT pg_temp.terms(true, 4, '2026-08-20 08:00+08');
SELECT pg_temp.sell(1, 'P1', 4, '2026-08-27');
SELECT set_config('swimsync.now', '2026-09-01 20:00+08', true);
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent');
SELECT is(pg_temp.try('d7100000-0000-0000-0000-0000000000e1', $q$SELECT set_package_end_date_removed('d7700000-0000-0000-0000-000000000001', true)$q$), '42501', 'removing an end date needs Packages edit');
SELECT is(pg_temp.try('d7100000-0000-0000-0000-0000000000e2', $q$SELECT set_package_end_date_removed('d7700000-0000-0000-0000-000000000001', true)$q$), 'ok ', 'removed');
SELECT pg_temp.mark('eleven', '2026-09-01', 'ava', 'absent');
SELECT is(pg_temp.why('nine','2026-09-01','ava') || '/' || pg_temp.why('eleven','2026-09-01','ava') || '/' || pg_temp.left(1), 'dated_package/dated_package/5', 'misses before the end date was removed stay free');
SELECT set_config('swimsync.now', '2026-09-08 20:00+08', true);
SELECT pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
SELECT is(pg_temp.why('nine','2026-09-08','ava') || '/' || pg_temp.left(1), 'charged_package/4', 'a miss after that uses a lesson');
SELECT is(pg_temp.try('d7100000-0000-0000-0000-0000000000e2', $q$SELECT set_package_end_date_removed('d7700000-0000-0000-0000-000000000001', false)$q$), 'ok 2026-09-03', 'restored to exactly the old date');
SELECT pg_temp.mark('eleven', '2026-09-08', 'ben', 'cancelled_rain');
SELECT is(pg_temp.why('nine','2026-09-08','ava') || '/' || pg_temp.left(1), 'charged_package/4', 'the charge made while it had no end date stays');

ROLLBACK TO acts;
SELECT pg_temp.terms(true, 4, '2026-08-20 08:00+08');
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT set_config('swimsync.now', '2026-09-08 20:00+08', true);
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent');
SELECT pg_temp.mark('eleven', '2026-09-01', 'ava', 'present');
SELECT pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
SELECT is(pg_temp.why('nine','2026-09-01','ava') || '/' || pg_temp.why('nine','2026-09-08','ava'), 'charged_package/charged_adhoc', 'the first miss used the last package lesson, the later one is billed');
SELECT is(pg_temp.try('d7100000-0000-0000-0000-0000000000a1', format('SELECT undo_absence_charge(%L, %L, ''ill'')', pg_temp.s('nine', '2026-09-01'), pg_temp.id('ava'))), 'ok ', 'the package lesson is given back');
SELECT pg_temp.mark('nine', '2026-09-01', 'ben', 'cancelled_rain'), pg_temp.mark('eleven', '2026-09-01', 'ben', 'cancelled_rain');
SELECT is(pg_temp.why('nine','2026-09-08','ava') || '/' || pg_temp.left(1), 'charged_adhoc/1', 'and the next save never moves it to the later miss');
SELECT pg_temp.mark('nine', '2026-09-08', 'ava', 'present');
SELECT pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
SELECT is(pg_temp.why('nine','2026-09-08','ava') || '/' || pg_temp.left(1), 'charged_package/0', 'unless someone marks that lesson again');

ROLLBACK TO acts;
SELECT pg_temp.terms(true, 4, '2026-08-20 08:00+08');
SELECT set_config('swimsync.now', '2026-09-01 12:00+08', true);
SELECT pg_temp.mark('nine', '2026-09-01', 'dee', 'absent');
SELECT pg_temp.mark('eleven', '2026-09-01', 'cai', 'absent');
INSERT INTO parent_students (parent_id, student_id) VALUES (pg_temp.id('P3'), pg_temp.id('dee'));
INSERT INTO tenant_public_holidays (tenant_id, holiday_date, name) VALUES ('d7000000-0000-0000-0000-0000000000a0', '2026-09-01', 'Closed');
SELECT matches(pg_temp.try('d7100000-0000-0000-0000-0000000000a1', 'SELECT mark_day_holiday(''d7000000-0000-0000-0000-0000000000a0'', ''2026-09-01'')'), '^ok ', 'the day is voided');
UPDATE lesson_sessions SET start_time = '18:00', end_time = '18:45' WHERE id = pg_temp.s('eleven', '2026-09-01');
SELECT set_config('swimsync.now', '2026-09-01 20:00+08', true);
SELECT matches(pg_temp.try('d7100000-0000-0000-0000-0000000000a1', 'SELECT restore_day_holiday(''d7000000-0000-0000-0000-0000000000a0'', ''2026-09-01'')'), '^ok ', 'and restored');
SELECT is(pg_temp.why('nine','2026-09-01','dee'), 'no_parent', 'a parent who joined in between is still not charged');
SELECT is((SELECT to_char(deadline AT TIME ZONE 'Asia/Singapore', 'HH24:MI') FROM absence_decisions WHERE lesson_session_id = pg_temp.s('eleven', '2026-09-01')), '07:00', 'a lesson time changed after the miss leaves the deadline alone');

ROLLBACK TO acts;
SELECT pg_temp.terms(true, 4, '2026-08-20 08:00+08');
SELECT set_config('swimsync.now', '2026-09-01 08:00+08', true);
SELECT pg_temp.mark('eleven', '2026-09-01', 'cai', 'absent');
SELECT pg_temp.mark('eleven', '2026-09-01', 'cai', 'present');
UPDATE lesson_sessions SET start_time = '18:00', end_time = '18:45' WHERE id = pg_temp.s('eleven', '2026-09-01');
SELECT set_config('swimsync.now', '2026-09-01 20:00+08', true);

SELECT pg_temp.mark('eleven', '2026-09-01', 'cai', 'absent');
SELECT is((SELECT to_char(deadline AT TIME ZONE 'Asia/Singapore', 'HH24:MI') FROM absence_decisions WHERE lesson_session_id = pg_temp.s('eleven', '2026-09-01')), '14:00', 'a lesson moved before it ran uses its new time');

ROLLBACK TO acts;
CREATE FUNCTION pg_temp.offer(p_uid text, p_family text DEFAULT 'P2') RETURNS text LANGUAGE sql AS $$
  SELECT concat_ws(' ', pg_temp.try(p_uid, $q$INSERT INTO package_products (tenant_id, name, lesson_count, rate_per_lesson, validity_weeks, no_expiry) VALUES ('d7000000-0000-0000-0000-0000000000a0', 'No end', 5, 30, 5, true) RETURNING 'listed'$q$),
    pg_temp.try(p_uid, $q$UPDATE package_products SET is_active = true WHERE id = 'd7600000-0000-0000-0000-000000000001' RETURNING 'on sale'$q$),
    pg_temp.try(p_uid, format($q$INSERT INTO parent_packages (tenant_id, parent_id, product_id, status, start_date) VALUES ('d7000000-0000-0000-0000-0000000000a0', %L, 'd7600000-0000-0000-0000-000000000002', 'active', '2026-09-01') RETURNING 'sold'$q$, pg_temp.id(p_family))),
    pg_temp.try(p_uid, format($q$SELECT left(create_package_offer(%L, 'd7600000-0000-0000-0000-000000000002', NULL, NULL)::text, 0) || 'offered'$q$, pg_temp.id(p_family))),
    pg_temp.try(p_uid, $q$SELECT set_package_end_date_removed('d7700000-0000-0000-0000-000000000001', true) IS NULL$q$)) $$;
UPDATE package_products SET is_active = false WHERE id = 'd7600000-0000-0000-0000-000000000001';
SELECT pg_temp.sell(1, 'P1', 3, '2026-08-27');
SELECT is(pg_temp.offer('d7100000-0000-0000-0000-0000000000a1'), '23514 23514 23514 23514 23514', 'a school that does not charge for missed lessons cannot offer, sell or make a package without an end date');
SELECT is(pg_temp.try('d7100000-0000-0000-0000-0000000000d2', format($q$INSERT INTO parent_packages (tenant_id, parent_id, product_id) VALUES ('d7000000-0000-0000-0000-0000000000a0', %L, 'd7600000-0000-0000-0000-000000000002') RETURNING 'ordered'$q$, pg_temp.id('P2'))), '23514', 'and a parent cannot order one');
SELECT pg_temp.terms(true, 4, '2026-08-20 08:00+08');
SELECT is(pg_temp.offer('d7100000-0000-0000-0000-0000000000a1'), 'ok listed ok on sale ok sold ok offered ok true', 'a school that does can');
SELECT pg_temp.terms(false, 4, '2026-08-31 08:00+08');
SELECT is(pg_temp.offer('d7100000-0000-0000-0000-0000000000a1', 'P3'), '23514 ok on sale 23514 23514 ok true', 'once switched off, nothing new is sold');
SELECT is(pg_temp.try('d7100000-0000-0000-0000-0000000000a1', $q$SELECT set_package_end_date_removed('d7700000-0000-0000-0000-000000000001', false) IS NOT NULL$q$), 'ok true', 'and an end date can still be put back');
SELECT is(pg_temp.try('d7100000-0000-0000-0000-0000000000a1', $q$UPDATE parent_packages SET status = 'active', start_date = '2026-09-01' WHERE status = 'pending' AND product_id = 'd7600000-0000-0000-0000-000000000002' RETURNING 'confirmed'$q$), 'ok confirmed', 'and a family that already ordered one can still be confirmed');

ROLLBACK TO acts;
CREATE FUNCTION pg_temp.paid(p_class text, p_date date, p_who text) RETURNS text LANGUAGE sql AS $$
  SELECT concat_ws(' ', d.reason, right(d.parent_package_id::text, 1)) FROM absence_decisions d WHERE d.lesson_session_id = pg_temp.s(p_class, p_date) AND d.student_id = pg_temp.id(p_who) $$;
CREATE FUNCTION pg_temp.undo(p_class text, p_date date, p_who text) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.try('d7100000-0000-0000-0000-0000000000a1', format('SELECT undo_absence_charge(%L, %L, ''ill'')', pg_temp.s(p_class, p_date), pg_temp.id(p_who))) $$;
CREATE FUNCTION pg_temp.another_mark() RETURNS void LANGUAGE sql AS $$ SELECT pg_temp.mark('private', '2026-09-08', 'ben', 'cancelled_rain') $$;
CREATE FUNCTION pg_temp.told(p_class text, p_date date) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
  RETURN (SELECT m.cost FROM missed_lesson_costs(pg_temp.id('ava'), ARRAY[pg_temp.id(p_class)], ARRAY[p_date]) m);
END $$;
CREATE FUNCTION pg_temp.check_marked(p_n int) RETURNS int LANGUAGE plpgsql AS $$
DECLARE p uuid := 'd7700000-0000-0000-0000-00000000000' || p_n;
BEGIN
  PERFORM pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
  RETURN draw_previewed_lessons(p, NULL, NULL, (SELECT admin_tables.backlog_fingerprint(array_agg(admin_tables.backlog_line(b.lesson_session_id, b.student_id, b.funding_package_id)))
                                                  FROM admin_tables.backlog_source(p, NULL, NULL) b));
END $$;
CREATE FUNCTION pg_temp.day_off(p_what text, p_date date) RETURNS text LANGUAGE sql AS $$
  SELECT left(pg_temp.try('d7100000-0000-0000-0000-0000000000a1', format('SELECT %I(%L, %L)', p_what, 'd7000000-0000-0000-0000-0000000000a0', p_date)), 2) $$;
INSERT INTO tenant_public_holidays (tenant_id, holiday_date, name) VALUES
  ('d7000000-0000-0000-0000-0000000000a0', '2026-09-01', 'Closed'), ('d7000000-0000-0000-0000-0000000000a0', '2026-09-08', 'Closed');
SELECT pg_temp.terms(true, 4, '2026-08-20 08:00+08');
SELECT set_config('swimsync.now', '2026-09-29 20:00+08', true);
CREATE FUNCTION pg_temp.void_and_restore(p_date date) RETURNS text LANGUAGE sql AS $$ SELECT pg_temp.day_off('mark_day_holiday', p_date) || pg_temp.day_off('restore_day_holiday', p_date) $$;
SAVEPOINT returned;
CREATE FUNCTION pg_temp.allocation() RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(concat_ws('/', lesson_date, CASE student WHEN pg_temp.id('ava') THEN 'A' WHEN pg_temp.id('ben') THEN 'B' ELSE 'D' END,
         coalesce(reason, CASE WHEN paid IS NULL THEN 'individual' ELSE 'paid' END)), ',' ORDER BY lesson_date, student)
  FROM private.allocate_open_lessons('d7000000-0000-0000-0000-0000000000a0', ARRAY[pg_temp.id('ava'),pg_temp.id('ben')], '[]') $$;
SAVEPOINT allocation;
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
DELETE FROM student_class_enrolments WHERE class_id=pg_temp.id('nine') AND student_id NOT IN (pg_temp.id('ava'),pg_temp.id('ben'));
SELECT mark_day_holiday('d7000000-0000-0000-0000-0000000000a0','2026-09-08');
SELECT pg_temp.mark('nine','2026-09-08','ben','present');
SAVEPOINT swap;
SET LOCAL ROLE authenticated;
INSERT INTO attendance(lesson_session_id,student_id,status,marked_by)
 SELECT id,pg_temp.id(n),st::attendance_status,auth.uid() FROM lesson_sessions CROSS JOIN (VALUES ('ava','present'),('ben','holiday')) m(n,st)
 WHERE class_id=pg_temp.id('nine') AND session_date='2026-09-08' ORDER BY n ASC
 ON CONFLICT (lesson_session_id,student_id) DO UPDATE SET status=EXCLUDED.status;
RESET ROLE;
INSERT INTO private.billing_release VALUES(true);
SELECT is(private.holiday_session_closed(pg_temp.s('nine','2026-09-08')),true,
 'the same save keeps a mixed cancellation when the remaining holiday is removed first');
ROLLBACK TO swap;
SET LOCAL ROLE authenticated;
INSERT INTO attendance(lesson_session_id,student_id,status,marked_by)
 SELECT id,pg_temp.id(n),st::attendance_status,auth.uid() FROM lesson_sessions CROSS JOIN (VALUES ('ava','present'),('ben','holiday')) m(n,st)
 WHERE class_id=pg_temp.id('nine') AND session_date='2026-09-08' ORDER BY n DESC
 ON CONFLICT (lesson_session_id,student_id) DO UPDATE SET status=EXCLUDED.status;
RESET ROLE;
INSERT INTO private.billing_release VALUES(true);
SELECT is(private.holiday_session_closed(pg_temp.s('nine','2026-09-08')),true,
 'the same save keeps a mixed cancellation when the remaining holiday is replaced first');
ROLLBACK TO swap;
DELETE FROM attendance WHERE lesson_session_id=pg_temp.s('nine','2026-09-08') AND status='holiday';
SELECT is((SELECT count(*) FROM private.holiday_sessions WHERE session_id=pg_temp.s('nine','2026-09-08')),0::bigint,
 'deleting the final holiday clears the class closure before activation');
ROLLBACK TO allocation;
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
DELETE FROM student_class_enrolments WHERE class_id=pg_temp.id('eleven');
SELECT mark_day_holiday('d7000000-0000-0000-0000-0000000000a0','2026-09-08');
SELECT is(private.holiday_session_closed(pg_temp.s('eleven','2026-09-08')),true,'an empty class is initially closed by an ordinary whole day void');
INSERT INTO student_class_enrolments(student_id,class_id,enrolled_at,is_active) VALUES(pg_temp.id('ben'),pg_temp.id('eleven'),'2026-09-03 08:00+08',true);
SET LOCAL ROLE authenticated;
INSERT INTO attendance(lesson_session_id,student_id,status,marked_by)
 SELECT id,pg_temp.id('ben'),'present',auth.uid() FROM lesson_sessions WHERE class_id=pg_temp.id('eleven') AND session_date='2026-09-08';
RESET ROLE;
SELECT is((SELECT count(*) FROM private.holiday_sessions WHERE session_id=pg_temp.s('eleven','2026-09-08')),0::bigint,
 'the first ordinary attendance mark retires an empty closure before activation');
SELECT pg_temp.mark('eleven','2026-09-08','ben','holiday');
INSERT INTO private.billing_release VALUES(true);
SELECT is(private.holiday_session_closed(pg_temp.s('eleven','2026-09-08')),false,'individual mark cannot revive the empty closure at activation');
SELECT is(private.holiday_session_closed(pg_temp.s('nine','2026-09-08')),true,'a different class stays closed after activation');
ROLLBACK TO allocation;
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
DELETE FROM student_class_enrolments WHERE class_id=pg_temp.id('nine') AND student_id<>pg_temp.id('ava');
SELECT mark_day_holiday('d7000000-0000-0000-0000-0000000000a0','2026-09-08');
SELECT is(private.holiday_session_closed(pg_temp.s('nine','2026-09-08')),true,'ordinary day void initially closes the class');
SET LOCAL ROLE authenticated;
UPDATE attendance SET status='present' WHERE student_id=pg_temp.id('ava')
 AND lesson_session_id IN (SELECT id FROM lesson_sessions WHERE class_id=pg_temp.id('nine') AND session_date='2026-09-08');
RESET ROLE;
SELECT is((SELECT count(*) FROM private.holiday_sessions WHERE session_id=pg_temp.s('nine','2026-09-08')),0::bigint,
 'an ordinary admin correction retires the closure before activation');
SET LOCAL ROLE authenticated;
UPDATE attendance SET status='holiday' WHERE student_id=pg_temp.id('ava')
 AND lesson_session_id IN (SELECT id FROM lesson_sessions WHERE class_id=pg_temp.id('nine') AND session_date='2026-09-08');
RESET ROLE;
INSERT INTO private.billing_release VALUES(true);
INSERT INTO student_class_enrolments(student_id,class_id,enrolled_at,is_active) VALUES(pg_temp.id('ben'),pg_temp.id('nine'),'2026-09-03 08:00+08',true);
SELECT is(private.holiday_session_closed(pg_temp.s('nine','2026-09-08')),false,
 'an individual holiday saved under the old rules does not revive the closure at activation');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000d1');
SELECT is((SELECT count(*) FROM my_holiday_lessons(ARRAY[pg_temp.id('ben')],'2026-09-08','2026-09-08') WHERE class_id=pg_temp.id('nine')),
 0::bigint,'the new enrolment can attend after activation');
SELECT is((SELECT count(*) FROM my_holiday_lessons(ARRAY[pg_temp.id('ava')],'2026-09-08','2026-09-08') WHERE class_id=pg_temp.id('nine')),
 1::bigint,'the original individual holiday remains visible to its own family');
ROLLBACK TO allocation;
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
DELETE FROM student_class_enrolments WHERE student_id=pg_temp.id('ben') OR class_id=pg_temp.id('eleven');
SELECT mark_day_holiday('d7000000-0000-0000-0000-0000000000a0','2026-09-08');
INSERT INTO private.billing_release VALUES(true);
INSERT INTO student_class_enrolments(student_id,class_id,enrolled_at,is_active)
SELECT pg_temp.id('ben'),pg_temp.id(grp),'2026-09-03 08:00+08',true FROM unnest(ARRAY['nine','eleven']) grp;
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000d1');
SELECT is((SELECT count(*) FROM my_holiday_lessons(ARRAY[pg_temp.id('ben')],'2026-09-08','2026-09-08')),
 2::bigint,'whole day void before activation protects a child who joins later including a previously empty class');
ROLLBACK TO allocation;
DELETE FROM absence_charge_terms;
SELECT pg_temp.terms(true,4,'2026-08-20 08:00+08');
INSERT INTO student_settlements(tenant_id,student_id,settled_through,kind,amount,recorded_by)
 VALUES('d7000000-0000-0000-0000-0000000000a0',pg_temp.id('ava'),'2026-09-15','paid_outside',35,'d7100000-0000-0000-0000-0000000000a1');
SELECT pg_temp.mark('nine','2026-09-08','ava','absent');
SELECT is(pg_temp.why('nine','2026-09-08','ava'),'settled_outside','the old rules already recognised a settled absence');
INSERT INTO private.billing_release VALUES(true);
INSERT INTO billing_periods(tenant_id,billing_month) VALUES('d7000000-0000-0000-0000-0000000000a0','2026-09');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000d1');
SELECT is(my_lesson_funding(pg_temp.id('ava'),pg_temp.s('nine','2026-09-08')),'settled','a previously exempt absence stays covered after changeover');
ROLLBACK TO allocation;
DELETE FROM absence_charge_terms;
SELECT pg_temp.mark('nine','2026-09-01','dee','absent');
INSERT INTO parent_students(parent_id,student_id,created_at)
 SELECT pg_temp.id('P1'),pg_temp.id('dee'),marked_at + interval '1 day' FROM attendance WHERE student_id=pg_temp.id('dee');
INSERT INTO private.billing_release VALUES(true);
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SELECT lives_ok($q$WITH request AS (SELECT jsonb_build_object('student',pg_temp.id('dee'),'session',pg_temp.s('nine','2026-09-01'),
 'parent',pg_temp.id('P1'),'reason','checked') AS args)
 SELECT review_lesson_change('d7000000-0000-0000-0000-0000000000a0','confirm_family',args,
 review_lesson_change('d7000000-0000-0000-0000-0000000000a0','confirm_family',args)->>'proof') FROM request$q$,
 'a late family link can be confirmed even for a free absence');
ROLLBACK TO allocation;
SELECT set_config('swimsync.now', '2026-12-31 10:00+08', true);

DELETE FROM student_class_enrolments WHERE student_id IN (SELECT v FROM ids WHERE k IN ('ava','ben','cai','dee'));
SELECT pg_temp.sell(1,'P1',1,'2026-12-01');
SELECT pg_temp.mark('nine','2026-12-01','ava','present');
SELECT pg_temp.mark('nine','2026-12-08','ben','present');
INSERT INTO private.billing_release VALUES(true);
SELECT private.redistribute_open_lessons('d7000000-0000-0000-0000-0000000000a0',ARRAY[pg_temp.id('ava'),pg_temp.id('ben')]);
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"d7100000-0000-0000-0000-0000000000a1"}',true);
CREATE FUNCTION pg_temp.grant_goodwill() RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE args jsonb:=jsonb_build_object('student',pg_temp.id('ava'),'session',pg_temp.s('nine','2026-12-01'),'reason','pool closed early');
  school uuid:='d7000000-0000-0000-0000-0000000000a0';
  preview jsonb;
BEGIN
  preview:=review_lesson_change(school,'waive',args);
  RETURN (review_lesson_change(school,'waive',args,preview->>'proof')->>'confirmed')::boolean;
END;
$$;
SELECT is(pg_temp.grant_goodwill(),true,'attended waiver confirmed before a simulated December failure');
SELECT is(pg_temp.drew('nine','2026-12-08','ben'),1,'Ben receives the released credit');
SELECT is((SELECT waiting_lessons FROM package_month_funding('d7000000-0000-0000-0000-0000000000a0')
 WHERE billing_month='2026-12'),0,'an attended waiver is not awaiting payment alongside a package draw');
SELECT pg_temp.mark('nine','2026-12-15','ava','present');
CREATE FUNCTION pg_temp.post(VARIADIC days date[]) RETURNS uuid LANGUAGE sql AS $$
  SELECT invoice_id FROM create_invoice_with_items(pg_temp.id('P1'),'d7000000-0000-0000-0000-0000000000a0','2026-12',
    (SELECT jsonb_agg(jsonb_build_object('lesson_session_id',pg_temp.s('nine',day),'student_id',pg_temp.id('ava'),
    'class_title','nine','session_date',day,'amount',35,'attendance_status','present','price_class_id',pg_temp.id('nine')))
    FROM unnest(days) day))
$$;
SELECT set_config('swimsync.now', '2027-01-01 01:00+08', true);
SELECT throws_ok($q$SELECT pg_temp.post('2026-12-01','2026-12-15')$q$,'MK001','a mark changed after this invoice was worked out','the waived lesson cannot be added to the valid bill');
SELECT is((SELECT count(*)::int FROM invoices WHERE parent_id=pg_temp.id('P1')),0,'failed attempt did not post an invoice');
SELECT lives_ok($q$SELECT pg_temp.post('2026-12-15')$q$,'retry posts only the outstanding lesson');
SELECT is((SELECT gross_amount FROM invoices WHERE parent_id=pg_temp.id('P1')),35.00,'one S$35 invoice');
SELECT is(seal_billing_month('d7000000-0000-0000-0000-0000000000a0','2026-12'),true,'completed December seals once');
SELECT private.redistribute_open_lessons('d7000000-0000-0000-0000-0000000000a0',ARRAY[pg_temp.id('ava'),pg_temp.id('ben')]);
SELECT is(pg_temp.left(1),0,'no balance change after rerun');
SELECT is(pg_temp.drew('nine','2026-12-01','ava'),0,'attended waiver never redrawn');
SELECT is(pg_temp.drew('nine','2026-12-08','ben'),1,'one live Ben credit after retry');
SELECT is((SELECT count(*)::int FROM private.lesson_waivers WHERE student_id=pg_temp.id('ava') AND reversed_at IS NULL),1,'waiver retained');
SELECT is((SELECT count(*)::int FROM package_applications WHERE parent_package_id='d7700000-0000-0000-0000-000000000001'),2,'only the original and one reassigned draw');
ROLLBACK TO allocation;
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SELECT throws_ok($q$SELECT * FROM lesson_review_history('d7000000-0000-0000-0000-0000000000a0',pg_temp.id('nine'))$q$,
 '42501','insufficient_privilege','review reasons stay unavailable before activation');
ROLLBACK TO allocation;
SELECT pg_temp.mark('nine','2026-09-08','ava','trial_free');
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
INSERT INTO private.billing_release VALUES(true);
SELECT lives_ok($q$SELECT pg_temp.mark('nine','2026-09-08','ava','trial_free')$q$,'re-saving the same trial leaves other marks editable');
ROLLBACK TO allocation;
INSERT INTO private.billing_release VALUES(true);
SELECT pg_temp.mark('eleven','2026-09-01','ava','present');
SELECT lives_ok($q$SELECT pg_temp.mark('nine','2026-09-01','ava','trial_free')$q$,'a later regular class does not invalidate a morning trial');
ROLLBACK TO allocation;
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
UPDATE students SET tenant_id='d7000000-0000-0000-0000-0000000000b0' WHERE id=pg_temp.id('ava');
UPDATE parent_students SET parent_id=pg_temp.id('P3') WHERE student_id=pg_temp.id('ava');
SELECT is((SELECT disposition FROM private.lesson_charges('d7000000-0000-0000-0000-0000000000a0',NULL,NULL,NULL)
 WHERE student_id=pg_temp.id('ava')),'unresolved','a transfer cannot charge the new family during rollout');
ROLLBACK TO allocation;
SELECT pg_temp.mark('nine','2026-09-01','dee','present');
UPDATE students SET tenant_id='d7000000-0000-0000-0000-0000000000b0' WHERE id=pg_temp.id('dee');
SELECT is((SELECT disposition FROM private.lesson_charges('d7000000-0000-0000-0000-0000000000a0',NULL,NULL,NULL)
 WHERE student_id=pg_temp.id('dee')),'unclaimed','unlinked attendance stays visible to the original school after a move');
ROLLBACK TO allocation;
INSERT INTO private.billing_release VALUES(true);
DELETE FROM student_class_enrolments WHERE student_id IN (SELECT v FROM ids WHERE k IN ('ava','ben','cai','dee'));
SELECT set_config('swimsync.now', '2026-10-02 08:00+08', true);
SELECT pg_temp.s('nine','2026-09-01');
UPDATE lesson_sessions SET status='cancelled',cancellation_reason='Pool closed',cancelled_at=app_now() WHERE class_id=pg_temp.id('nine') AND session_date='2026-09-01';
SELECT is(seal_billing_month('d7000000-0000-0000-0000-0000000000a0','2026-09'),true,'a wholly advance-cancelled month can close without invoices');
ROLLBACK TO allocation;
INSERT INTO private.billing_release VALUES(true);
SELECT set_config('swimsync.now', '2026-10-02 08:00+08', true);
DELETE FROM student_class_enrolments WHERE student_id IN (SELECT v FROM ids WHERE k IN ('ava','ben','cai','dee'));
SELECT pg_temp.mark('nine','2026-09-01','ava','cancelled_rain');
INSERT INTO invoices (parent_id, tenant_id, billing_month, gross_amount, package_applied, credit_applied, net_amount, status)
VALUES (pg_temp.id('P1'),'d7000000-0000-0000-0000-0000000000a0','2026-08',35,0,0,35,'outstanding');
SELECT is(seal_billing_month('d7000000-0000-0000-0000-0000000000a0','2026-09'),false,'issued August invoices need August closed first');
ROLLBACK TO allocation;
DELETE FROM absence_charge_terms;
SELECT pg_temp.mark('nine','2026-09-01','ava','absent');
SELECT private.save_old_mark_facts(id,status) FROM attendance WHERE student_id=pg_temp.id('ava');
INSERT INTO private.billing_release VALUES(true);
SELECT is((SELECT disposition FROM private.lesson_charges('d7000000-0000-0000-0000-0000000000a0',NULL,'2026-09-01','2026-09-02')
 WHERE student_id=pg_temp.id('ava')),'free','old exempt miss with reconstructed facts remains free');
ROLLBACK TO allocation;
SELECT pg_temp.mark('nine','2026-09-01','ava','cancelled_rain');
DELETE FROM student_class_enrolments WHERE student_id IN (SELECT v FROM ids WHERE k IN ('ava','ben','cai','dee'));
SELECT set_config('swimsync.now', '2026-10-02 08:00+08', true);
SELECT is(seal_billing_month('d7000000-0000-0000-0000-0000000000a0','2026-09'),false,'inactive operation cannot seal');
ROLLBACK TO allocation;

DELETE FROM absence_charge_terms;
INSERT INTO package_products (id,tenant_id,name,category_id,lesson_count,rate_per_lesson,validity_weeks,no_expiry)
VALUES ('d7600000-0000-0000-0000-000000000005','d7000000-0000-0000-0000-0000000000a0','Private',pg_temp.id('priv'),5,30,20,false);
SELECT pg_temp.sell(1,'P1',3,'2026-08-20');
SELECT pg_temp.sell(2,'P1',5,'2026-08-20');
SELECT pg_temp.mark('nine','2026-09-01','ava','present');

SELECT pg_temp.mark('nine','2026-09-01','ava','cancelled_rain');
INSERT INTO private.billing_release VALUES(true);
UPDATE classes SET category_id=pg_temp.id('priv') WHERE id=pg_temp.id('nine');
INSERT INTO billing_periods(tenant_id,billing_month) VALUES('d7000000-0000-0000-0000-0000000000a0','2026-09');
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
SELECT is(pg_temp.left(1)||'/'||pg_temp.left(2),'0/5','original group category preserved through a correction on a legacy mark');
ROLLBACK TO allocation;

DELETE FROM absence_charge_terms;
INSERT INTO package_products (id,tenant_id,name,category_id,lesson_count,rate_per_lesson,validity_weeks,no_expiry)
VALUES ('d7600000-0000-0000-0000-000000000005','d7000000-0000-0000-0000-0000000000a0','Private',pg_temp.id('priv'),5,30,20,false);
SELECT pg_temp.sell(1,'P1',3,'2026-08-20');
SELECT pg_temp.sell(2,'P1',5,'2026-08-20');
SELECT pg_temp.mark('nine','2026-09-01','ava','present');

SELECT pg_temp.mark('nine','2026-09-01','ava','cancelled_rain');
INSERT INTO private.billing_release VALUES(true);
SELECT pg_temp.sell(3,'P3',3,'2026-08-20'); UPDATE parent_students SET parent_id=pg_temp.id('P3') WHERE student_id=pg_temp.id('ava');
INSERT INTO billing_periods(tenant_id,billing_month) VALUES('d7000000-0000-0000-0000-0000000000a0','2026-09');
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
SELECT is(pg_temp.left(3),1,'closed correction cannot transfer an older charge to a new family');
ROLLBACK TO allocation;
DELETE FROM absence_charge_terms;
INSERT INTO package_products (id,tenant_id,name,category_id,lesson_count,rate_per_lesson,validity_weeks,no_expiry)
VALUES ('d7600000-0000-0000-0000-000000000005','d7000000-0000-0000-0000-0000000000a0','Private',pg_temp.id('priv'),5,30,20,false);
SELECT pg_temp.sell(1,'P1',3,'2026-08-20');
SELECT pg_temp.sell(2,'P1',5,'2026-08-20');
SELECT pg_temp.mark('nine','2026-09-01','ava','present');

SELECT pg_temp.mark('nine','2026-09-01','ava','cancelled_rain');

INSERT INTO private.billing_release VALUES(true);
UPDATE classes SET category_id=pg_temp.id('priv') WHERE id=pg_temp.id('nine');
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
SELECT is((SELECT paid = held FROM private.allocate_open_lessons('d7000000-0000-0000-0000-0000000000a0',ARRAY[pg_temp.id('ava')],'[]')),true,'conflicting historical class after correction');
SELECT is(pg_temp.left(1)||'/'||pg_temp.left(2),'0/5','original group category preserved through a correction on a legacy mark');
ROLLBACK TO allocation;
INSERT INTO private.billing_release VALUES(true);
CREATE FUNCTION pg_temp.waive(who text, lesson_day date, undo boolean) RETURNS void LANGUAGE sql AS $$
  SELECT private.change_lesson_waiver('d7000000-0000-0000-0000-0000000000a0',pg_temp.s('nine',lesson_day),pg_temp.id(who),
   'shortened lesson', CASE WHEN undo THEN (SELECT id FROM private.lesson_waivers WHERE student_id=pg_temp.id(who)
     AND lesson_session_id=pg_temp.s('nine',lesson_day) AND reversed_at IS NULL) END)
$$;
CREATE FUNCTION pg_temp.review(op text, args jsonb, proof text DEFAULT NULL) RETURNS jsonb LANGUAGE sql AS $$
  SELECT review_lesson_change('d7000000-0000-0000-0000-0000000000a0',op,args,proof)
$$;
CREATE FUNCTION pg_temp.confirm_review(op text,args jsonb) RETURNS jsonb LANGUAGE sql AS $$
  SELECT pg_temp.review(op,args,pg_temp.review(op,args)->>'proof')
$$;
CREATE FUNCTION pg_temp.waive_request() RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('student',pg_temp.id('ava'),'session',pg_temp.s('nine','2026-09-01'),'reason','seen by coach')
$$;
CREATE FUNCTION pg_temp.review_day(op text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
  PERFORM pg_temp.confirm_review(op,'{"date":"2026-09-01"}');
  RETURN 'ok';
END;
$$;
SAVEPOINT enabled;

SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
DELETE FROM student_class_enrolments WHERE class_id=pg_temp.id('nine') AND student_id<>pg_temp.id('ava');
SELECT pg_temp.confirm_review('void',jsonb_build_object('date','2026-09-08','classes',jsonb_build_array(pg_temp.id('nine'))))->>'confirmed';
SELECT pg_temp.confirm_review('correct',jsonb_build_object('student',pg_temp.id('ava'),'session',pg_temp.s('nine','2026-09-08'),'status','present','reason','verified'))->>'confirmed';
SELECT is((SELECT count(*) FROM private.holiday_sessions h WHERE h.session_id=pg_temp.s('nine','2026-09-08')),0::bigint,
 'correcting the last holiday releases the class closure');
INSERT INTO student_class_enrolments(student_id,class_id,enrolled_at,is_active) VALUES(pg_temp.id('ben'),pg_temp.id('nine'),'2026-09-03 08:00+08',true);
SELECT pg_temp.mark('nine','2026-09-08','ben','present');
SELECT pg_temp.confirm_review('correct',jsonb_build_object('student',pg_temp.id('ben'),'session',pg_temp.s('nine','2026-09-08'),'status','holiday','reason','verified'))->>'confirmed';
INSERT INTO student_class_enrolments(student_id,class_id,enrolled_at,is_active) VALUES(pg_temp.id('cai'),pg_temp.id('nine'),'2026-09-03 08:00+08',true);
SELECT is(private.holiday_session_closed(pg_temp.s('nine','2026-09-08')),false,
 'an individual holiday does not revive a previous class closure');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000c1');
SET LOCAL ROLE authenticated;
SELECT lives_ok($q$INSERT INTO attendance(lesson_session_id,student_id,status,marked_by)
 SELECT id,pg_temp.id('cai'),'present',auth.uid() FROM lesson_sessions WHERE class_id=pg_temp.id('nine') AND session_date='2026-09-08'$q$,
 'coach can mark a new enrolment beside the individual holiday');
RESET ROLE;
SELECT is((SELECT string_agg(status::text,',' ORDER BY student_id) FROM attendance WHERE lesson_session_id=pg_temp.s('nine','2026-09-08')),
 'present,holiday,present','class stayed open and the coach saved the new attendance');
ROLLBACK TO enabled;
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
DELETE FROM student_class_enrolments WHERE class_id=pg_temp.id('nine') AND student_id=pg_temp.id('cai');
SELECT pg_temp.confirm_review('void',jsonb_build_object('date','2026-09-08','classes',jsonb_build_array(pg_temp.id('nine'))))->>'confirmed';
SELECT pg_temp.confirm_review('correct',jsonb_build_object('student',pg_temp.id('ava'),'session',pg_temp.s('nine','2026-09-08'),'status','present','reason','verified'))->>'confirmed';
INSERT INTO student_class_enrolments(student_id,class_id,enrolled_at,is_active) VALUES(pg_temp.id('cai'),pg_temp.id('nine'),'2026-09-03 08:00+08',true);
SELECT is((SELECT count(*) FROM jsonb_array_elements(pg_temp.review('void',jsonb_build_object('date','2026-09-08','classes',jsonb_build_array(pg_temp.id('nine'))))->'changes') delta
 WHERE delta#>>'{after,kind}'='lesson' AND delta#>>'{after,status}'='holiday'),1::bigint,'review adds only the new enrolment to a closed class');
SELECT pg_temp.confirm_review('void',jsonb_build_object('date','2026-09-08','classes',jsonb_build_array(pg_temp.id('nine'))))->>'confirmed';
SELECT is((SELECT string_agg(status::text,',' ORDER BY student_id) FROM attendance WHERE lesson_session_id=pg_temp.s('nine','2026-09-08')),
 'present,holiday,holiday,holiday','filling in a late holiday preserves previously corrected attendance');
SELECT is((SELECT (v->>'can_void')::boolean FROM jsonb_array_elements(holiday_class_choices('d7000000-0000-0000-0000-0000000000a0','2026-09-08')) v WHERE v->>'id'=pg_temp.id('nine')::text),
 false,'corrected marks are not offered for a repeat void when the roster is complete');
ROLLBACK TO enabled;
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SELECT pg_temp.confirm_review('void',jsonb_build_object('date','2026-09-08','classes',jsonb_build_array(pg_temp.id('nine'))))->>'confirmed';
SELECT pg_temp.confirm_review('correct',jsonb_build_object('student',pg_temp.id('ava'),'session',pg_temp.s('nine','2026-09-08'),'status','present','reason','verified')) ->> 'confirmed';
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000c1');
SET LOCAL ROLE authenticated;
SELECT lives_ok($q$INSERT INTO attendance(lesson_session_id,student_id,status,marked_by)
 SELECT id,pg_temp.id('ava'),'present',auth.uid() FROM lesson_sessions WHERE class_id=pg_temp.id('nine') AND session_date='2026-09-08'
 ON CONFLICT(lesson_session_id,student_id) DO UPDATE SET status=EXCLUDED.status$q$,'resending an individually corrected mark does not stop coach attendance');
SELECT lives_ok($q$UPDATE attendance SET status='absent' WHERE student_id=pg_temp.id('ava')
 AND lesson_session_id IN (SELECT id FROM lesson_sessions WHERE class_id=pg_temp.id('nine') AND session_date='2026-09-08')$q$,'coach can edit a corrected mark without touching holiday marks');
RESET ROLE;
SELECT is((SELECT status::text FROM attendance WHERE lesson_session_id=pg_temp.s('nine','2026-09-08') AND student_id=pg_temp.id('ava')),'absent','mixed class correction saved');
SELECT is((SELECT status::text FROM attendance WHERE lesson_session_id=pg_temp.s('nine','2026-09-08') AND student_id=pg_temp.id('ben')),'holiday','sibling stays on holiday');
ROLLBACK TO enabled;
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
DELETE FROM student_class_enrolments WHERE class_id=pg_temp.id('eleven');
SELECT pg_temp.confirm_review('void','{"date":"2026-09-08"}')->>'confirmed';
INSERT INTO student_class_enrolments(student_id,class_id,enrolled_at,is_active) VALUES(pg_temp.id('ben'),pg_temp.id('eleven'),'2026-09-03 08:00+08',true);
SELECT is(private.holiday_session_closed(pg_temp.s('eleven','2026-09-08')),true,'a reviewed whole day covers the initially empty class');
SAVEPOINT empty_class;
SELECT pg_temp.sell(1,'P1',1,'2026-08-20');
UPDATE student_class_enrolments SET enrolled_at='2026-09-03 08:00+08' WHERE class_id=pg_temp.id('nine') AND student_id IN (pg_temp.id('ava'),pg_temp.id('ben'));
SELECT set_config('swimsync.now', '2026-09-16 20:00+08', true);
SELECT throws_ok($q$SELECT pg_temp.mark('nine','2026-09-15','ava','present')$q$,'PK001',
 'Ask an admin to review eleven in Holidays for 8 Sept before saving this lesson. Nothing was saved.','a closed earlier class points to Holidays instead of a false attendance mark');
SELECT pg_temp.confirm_review('void',jsonb_build_object('date','2026-09-08','classes',jsonb_build_array(pg_temp.id('eleven'))))->>'confirmed';
SELECT pg_temp.mark('nine','2026-09-15','ava','present');
SELECT is(pg_temp.drew('nine','2026-09-15','ava'),1,'after holiday review the later class spends the credit once');
ROLLBACK TO empty_class;
INSERT INTO billing_periods(tenant_id,billing_month) VALUES('d7000000-0000-0000-0000-0000000000a0','2026-09');
SELECT is(pg_temp.confirm_review('void',jsonb_build_object('date','2026-09-08','classes',jsonb_build_array(pg_temp.id('eleven'))))->>'confirmed','true','admin can add missing holiday marks after sealing');
SELECT is(pg_temp.confirm_review('correct',jsonb_build_object('student',pg_temp.id('ben'),'session',pg_temp.s('eleven','2026-09-08'),'status','present','reason','verified'))->>'confirmed','true','admin can correct a late closed mark individually');
SELECT is((SELECT latest_session_date FROM unbilled_sealed_lessons('d7000000-0000-0000-0000-0000000000a0') WHERE student_id=pg_temp.id('ben')),
 '2026-09-08'::date,'attendance corrected after sealing appears for separate review');
ROLLBACK TO empty_class;
INSERT INTO student_class_enrolments(student_id,class_id,enrolled_at,is_active) VALUES(pg_temp.id('ava'),pg_temp.id('eleven'),'2026-09-03 08:00+08',true);
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000d1');
SELECT is((SELECT count(*) FROM my_holiday_lessons(ARRAY[pg_temp.id('ava'),pg_temp.id('ben')],'2026-09-08','2026-09-08') WHERE class_id=pg_temp.id('eleven')),
 2::bigint,'the parent sees both late joiners on the closed roster');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000c1');
SET LOCAL ROLE authenticated;
SELECT throws_ok($q$INSERT INTO attendance(lesson_session_id,student_id,status,marked_by)
 SELECT id,pg_temp.id('ava'),'present',auth.uid() FROM lesson_sessions
 WHERE class_id=pg_temp.id('eleven') AND session_date='2026-09-08'$q$,
 'PV003','Review the holiday in Holidays before changing this lesson.','coach cannot reopen a closed class by marking a late arrival');
RESET ROLE;
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SELECT pg_temp.confirm_review('restore',jsonb_build_object('date','2026-09-08','classes',jsonb_build_array(pg_temp.id('eleven'))))->>'confirmed';
INSERT INTO ids VALUES('reopened',pg_temp.s('eleven','2026-09-08'));
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000c1');
SET LOCAL ROLE authenticated;
SELECT lives_ok($q$INSERT INTO attendance(lesson_session_id,student_id,status,marked_by)
 SELECT pg_temp.id('reopened'),pg_temp.id('ava'),'present',auth.uid()$q$,'coach can save after reviewed reopening');
RESET ROLE;
SELECT is((SELECT count(*) FROM attendance WHERE lesson_session_id=pg_temp.id('reopened') AND status='present'),1::bigint,'the reopened lesson saves once');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid='private.holiday_sessions'::regclass),'private closures have row level security');
ROLLBACK TO empty_class;
SELECT is((SELECT (x->>'can_restore')::boolean FROM jsonb_array_elements(holiday_class_choices('d7000000-0000-0000-0000-0000000000a0','2026-09-08')) x
 WHERE x->>'id'=pg_temp.id('eleven')::text),true,'an initially empty closed class can be restored separately');
SELECT set_parent_tenant_active(pg_temp.id('P1'),'d7000000-0000-0000-0000-0000000000a0',false);
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000d1');
SELECT is((SELECT count(*) FROM my_holiday_lessons(ARRAY[pg_temp.id('ben')],'2026-09-08','2026-09-08')),
 3::bigint,'inactive family with an enrolled child sees their cancellations');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SELECT is(pg_temp.confirm_review('restore',jsonb_build_object('date','2026-09-08','classes',jsonb_build_array(pg_temp.id('eleven'))))#>>'{changes,0,before,kind}',
 'closure','empty class restoration previews the closure with no attendance charge');
SELECT is(private.holiday_session_closed(pg_temp.s('eleven','2026-09-08')),false,'the restored class is open');
SELECT is(private.holiday_session_closed(pg_temp.s('nine','2026-09-08')),true,'the other class stays closed');
ROLLBACK TO empty_class;
SELECT pg_temp.confirm_review('restore','{"date":"2026-09-08"}')->>'confirmed';
SELECT is(private.holiday_session_closed(pg_temp.s('eleven','2026-09-08')),false,'whole-day restore releases the former empty class');
SELECT pg_temp.confirm_review('void',jsonb_build_object('date','2026-09-08','classes',jsonb_build_array(pg_temp.id('nine'))))->>'confirmed';
SELECT is(private.holiday_session_closed(pg_temp.s('eleven','2026-09-08')),false,'a later partial closure leaves the other class open');
ROLLBACK TO enabled;
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SELECT set_config('swimsync.now', '2026-10-05 08:00+08', true);
INSERT INTO tenant_public_holidays(tenant_id,holiday_date,name) VALUES('d7000000-0000-0000-0000-0000000000a0','2026-10-06','Morning closure');
SELECT pg_temp.sell(1,'P1',1,'2026-08-20');
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
DELETE FROM student_class_enrolments WHERE class_id=pg_temp.id('nine') AND student_id=pg_temp.id('ben');
SELECT pg_temp.confirm_review('void',jsonb_build_object('date','2026-10-06','classes',jsonb_build_array(pg_temp.id('nine'))))->>'confirmed';
INSERT INTO student_class_enrolments(student_id,class_id,enrolled_at,is_active) VALUES(pg_temp.id('ben'),pg_temp.id('nine'),app_now(),true);
SELECT is((SELECT class_id FROM school_coverage_gaps('d7000000-0000-0000-0000-0000000000a0') WHERE student_id=pg_temp.id('ben')),
 pg_temp.id('eleven'),'an enrolment after a cancellation follows the next running class');
SELECT is((SELECT count(*) FROM attendance WHERE lesson_session_id=pg_temp.s('nine','2026-10-06') AND student_id=pg_temp.id('ben')),
 0::bigint,'late enrolment does not change money or attendance automatically');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000d1');
SET LOCAL ROLE authenticated;
SELECT is((SELECT count(*) FROM my_holiday_lessons(ARRAY[pg_temp.id('ava'),pg_temp.id('ben'),pg_temp.id('cai')],'2026-10-05','2026-10-06')),
 2::bigint,'only the two own children are returned including a late enrolment');
SELECT is((SELECT class_id FROM my_holiday_lessons(ARRAY[pg_temp.id('ben')],'2026-10-06','2026-10-06')),
 pg_temp.id('nine'),'closure applies on the day without hiding the continuing class');
RESET ROLE;
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SELECT pg_temp.confirm_review('restore',jsonb_build_object('date','2026-10-06','classes',jsonb_build_array(pg_temp.id('nine'))))->>'confirmed';
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000d1');
SELECT is((SELECT count(*) FROM my_holiday_lessons(ARRAY[pg_temp.id('ava'),pg_temp.id('ben')],'2026-10-05','2026-10-06')),
 0::bigint,'restoring the class lifts the closure for both children');
ROLLBACK TO enabled;
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SELECT is(jsonb_array_length(holiday_class_choices('d7000000-0000-0000-0000-0000000000a0','2026-09-01')),3,'picker lists classes meeting on the holiday');
SELECT throws_ok($q$SELECT pg_temp.review('void',jsonb_build_object('date','2026-09-01','classes',jsonb_build_array(pg_temp.id('nine'),pg_temp.id('nine'))))$q$,
 'HD005','Reload the holiday and choose available classes.','duplicate class selection refused');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000d1');
SELECT throws_ok($q$SELECT holiday_class_choices('d7000000-0000-0000-0000-0000000000a0','2026-09-01')$q$,
 '42501','Holiday unavailable.','parents cannot see the school roster');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000b1');
SELECT throws_ok($q$SELECT holiday_class_choices('d7000000-0000-0000-0000-0000000000a0','2026-09-01')$q$,
 '42501','Holiday unavailable.','school boundary applies to picker');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000e3');
SET LOCAL ROLE authenticated;
SELECT ok(NOT EXISTS(SELECT 1 FROM jsonb_array_elements(holiday_class_choices('d7000000-0000-0000-0000-0000000000a0','2026-09-01')) v
 WHERE v - ARRAY['id','title','location','coach','starts','can_void','can_restore'] <> '{}'::jsonb),'Operations receives no rates or family data');
RESET ROLE;
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
SELECT pg_temp.mark('eleven','2026-09-01','ben','present');
SELECT pg_temp.sell(1,'P1',3,'2026-08-20');
SELECT is(pg_temp.drew('nine','2026-09-01','ava'),1,'one shared credit used before partial closure');
SELECT pg_temp.confirm_review('void',jsonb_build_object('date','2026-09-01','classes',jsonb_build_array(pg_temp.id('nine'),pg_temp.id('private'))))->>'confirmed';
SELECT is(pg_temp.drew('eleven','2026-09-01','ben'),1,'a sibling attending the continuing class receives the released credit');
SELECT is((SELECT count(*) FROM attendance a JOIN lesson_sessions ls ON ls.id=a.lesson_session_id
 WHERE ls.session_date='2026-09-01' AND a.status='holiday'),8::bigint,'two chosen classes are cancelled together');
SELECT pg_temp.confirm_review('restore',jsonb_build_object('date','2026-09-01','classes',jsonb_build_array(pg_temp.id('nine'))))->>'confirmed';
SELECT is(pg_temp.drew('nine','2026-09-01','ava'),1,'restoring one class reapplies normal sibling priority');
INSERT INTO billing_periods(tenant_id,billing_month) VALUES('d7000000-0000-0000-0000-0000000000a0','2026-09');
SELECT throws_ok($q$SELECT pg_temp.review('restore',jsonb_build_object('date','2026-09-01','classes',jsonb_build_array(pg_temp.id('private'))))$q$,
 'HD004','This day includes billed or settled lessons. Review the lessons individually.','selection never overrides a sealed month');
ROLLBACK TO enabled;
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SELECT pg_temp.mark('eleven','2026-09-01','ava','present');
CREATE FUNCTION pg_temp.pick(what text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('date','2026-09-01','classes',jsonb_build_array(pg_temp.id(what)))
$$;
SELECT is(jsonb_array_length(pg_temp.review('void',pg_temp.pick('nine'))->'recorded_by'),0,'staff on the continuing class do not confirm a cancellation');
SELECT is((SELECT count(*) FROM attendance WHERE lesson_session_id=pg_temp.s('nine','2026-09-01')),0::bigint,'preview saves no holiday marks');
SELECT throws_ok($q$SELECT pg_temp.review('void','{"date":"2026-09-01","classes":[]}')$q$,'HD005','Reload the holiday and choose available classes.','empty selection never means all classes');
SELECT throws_ok($q$SELECT pg_temp.review('void','{"date":"2026-09-01","classes":null}')$q$,'HD005','Reload the holiday and choose available classes.','null selection never means all classes');
SELECT throws_ok($q$SELECT pg_temp.review('void',pg_temp.pick('ava'))$q$,'HD005','Reload the holiday and choose available classes.','an unknown class is refused');
SELECT throws_ok($q$SELECT pg_temp.review('void',pg_temp.pick('eleven'),pg_temp.review('void',pg_temp.pick('nine'))->>'proof')$q$,
 'PV002','The result has changed. Review the updated amounts.','confirmation is bound to the chosen class');
SELECT is(pg_temp.confirm_review('void',pg_temp.pick('nine'))->>'confirmed','true','the class can have no previous marks');
SELECT ok(EXISTS(SELECT 1 FROM audit_log WHERE tenant_id='d7000000-0000-0000-0000-0000000000a0'
 AND action='holiday_voided' AND new_value->'classes'=jsonb_build_array(pg_temp.id('nine'))),'audit records the chosen class');
SELECT is((SELECT count(*) FROM attendance WHERE lesson_session_id=pg_temp.s('nine','2026-09-01') AND status='holiday'),4::bigint,'the selected roster gets its first marks');
SELECT is((SELECT status::text FROM attendance WHERE lesson_session_id=pg_temp.s('eleven','2026-09-01') AND student_id=pg_temp.id('ava')),'present','the continuing class keeps its mark');
SELECT is((SELECT count(*) FROM lesson_sessions WHERE class_id=pg_temp.id('private') AND session_date='2026-09-01'),0::bigint,'an unselected class has no generated session');
SELECT throws_ok($q$SELECT pg_temp.review('restore',pg_temp.pick('eleven'))$q$,'HD005','Reload the holiday and choose available classes.','unaffected classes cannot be restored');
SELECT pg_temp.confirm_review('void',pg_temp.pick('eleven'));
SELECT pg_temp.confirm_review('restore',pg_temp.pick('eleven'));
SELECT ok(EXISTS(SELECT 1 FROM audit_log WHERE tenant_id='d7000000-0000-0000-0000-0000000000a0'
 AND action='holiday_restored' AND new_value->'classes'=jsonb_build_array(pg_temp.id('eleven'))),'restore records only the restored class');
SELECT is((SELECT status::text FROM attendance WHERE lesson_session_id=pg_temp.s('eleven','2026-09-01') AND student_id=pg_temp.id('ava')),'present','scoped restore brings back the saved mark');
SELECT is((SELECT count(*) FROM attendance WHERE lesson_session_id=pg_temp.s('nine','2026-09-01') AND status='holiday'),4::bigint,'scoped restore keeps other holiday classes intact');
SELECT pg_temp.confirm_review('restore',pg_temp.pick('nine'));
SELECT is((SELECT count(*) FROM lesson_sessions WHERE class_id=pg_temp.id('nine') AND session_date='2026-09-01'),0::bigint,'restore removes the generated holiday session');
ROLLBACK TO enabled;
INSERT INTO student_settlements(tenant_id,student_id,settled_through,kind,amount,recorded_by)
 VALUES('d7000000-0000-0000-0000-0000000000a0',pg_temp.id('ava'),'2026-09-15','paid_outside',35,'d7100000-0000-0000-0000-0000000000a1');
SELECT pg_temp.mark('nine','2026-09-08','ava','absent');
SELECT is(pg_temp.why('nine','2026-09-08','ava'),'settled_outside','the open settlement already covers this missed charge');
SAVEPOINT covered_miss;
SELECT pg_temp.mark('nine','2026-09-08','ava','present');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000d1');
SELECT is(my_lesson_funding(pg_temp.id('ava'),pg_temp.s('nine','2026-09-08')),'check_payment','a payment date alone does not tell the parent this attendance was paid');
INSERT INTO billing_periods(tenant_id,billing_month) VALUES('d7000000-0000-0000-0000-0000000000a0','2026-09');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SELECT is((SELECT latest_session_date FROM unbilled_sealed_lessons('d7000000-0000-0000-0000-0000000000a0')
 WHERE student_id=pg_temp.id('ava')),'2026-09-08'::date,'a prior exemption for a miss never settles newly reported attendance');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000d1');
SELECT is(my_lesson_funding(pg_temp.id('ava'),pg_temp.s('nine','2026-09-08')),'closed','the unlisted attendance needs school review and is not automatically billed');
ROLLBACK TO covered_miss;
INSERT INTO billing_periods(tenant_id,billing_month) VALUES('d7000000-0000-0000-0000-0000000000a0','2026-09');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000d1');
SELECT is(my_lesson_funding(pg_temp.id('ava'),pg_temp.s('nine','2026-09-08')),'settled','the parent still sees the outside settlement after closure');
ROLLBACK TO covered_miss;
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SELECT pg_temp.confirm_review('void','{"date":"2026-09-08"}')->>'confirmed';
INSERT INTO billing_periods(tenant_id,billing_month) VALUES('d7000000-0000-0000-0000-0000000000a0','2026-09');
SELECT pg_temp.confirm_review('correct',pg_temp.waive_request()||jsonb_build_object('status','absent','session',pg_temp.s('nine','2026-09-08')))->>'confirmed';
SELECT is(pg_temp.why('nine','2026-09-08','ava'),'settled_outside','correcting after closure honours the original settled miss');
SELECT is((SELECT count(*) FROM unbilled_sealed_lessons('d7000000-0000-0000-0000-0000000000a0')
 WHERE student_id=pg_temp.id('ava')),0::bigint,'the original settled miss cannot be collected again');
ROLLBACK TO enabled;
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
SELECT pg_temp.mark('nine','2026-09-08','ava','present');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SELECT pg_temp.confirm_review('void','{"date":"2026-09-01"}')->>'confirmed';
SELECT pg_temp.confirm_review('void','{"date":"2026-09-08"}')->>'confirmed';
INSERT INTO billing_periods(tenant_id,billing_month) VALUES('d7000000-0000-0000-0000-0000000000a0','2026-09');
SELECT pg_temp.confirm_review('correct',pg_temp.waive_request()||jsonb_build_object('status','present','session',pg_temp.s('nine','2026-09-08')))->>'confirmed';
SET LOCAL ROLE authenticated;
INSERT INTO student_settlements(tenant_id,student_id,settled_through,kind,amount,recorded_by,expected_lessons,expected_from)
 VALUES('d7000000-0000-0000-0000-0000000000a0',pg_temp.id('ava'),'2026-09-08','paid_outside',35,auth.uid(),1,'2026-09-08');
RESET ROLE;
SAVEPOINT later_payment;
SELECT pg_temp.confirm_review('correct',pg_temp.waive_request()||'{"status":"absent"}'::jsonb)->>'confirmed';
SELECT is(pg_temp.why('nine','2026-09-01','ava'),'charged_adhoc','a missed lesson has its own charge when a different closed lesson was settled');
SELECT is((SELECT lessons FROM unbilled_sealed_lessons('d7000000-0000-0000-0000-0000000000a0')
 WHERE student_id=pg_temp.id('ava')),1::bigint,'the separate charge for the missed lesson is visible');
ROLLBACK TO later_payment;
SELECT pg_temp.sell(1,'P1',1,'2026-08-20');
SELECT pg_temp.confirm_review('correct',pg_temp.waive_request()||'{"status":"present"}'::jsonb)->>'confirmed';
SELECT is(pg_temp.drew('nine','2026-09-01','ava'),1,'a closed correction uses an available credit despite another settlement');
ROLLBACK TO later_payment;
SELECT is((SELECT (e#>>'{after,amount}')::numeric FROM jsonb_array_elements(
 pg_temp.confirm_review('correct',pg_temp.waive_request()||'{"status":"present"}'::jsonb)->'changes') e
 WHERE e#>>'{after,kind}'='lesson'),35.00,'a later closed settlement cannot hide the earlier correction in the review');
SELECT is((SELECT latest_session_date FROM unbilled_sealed_lessons('d7000000-0000-0000-0000-0000000000a0')
 WHERE student_id=pg_temp.id('ava')),'2026-09-01'::date,'only the earlier correction needs collection');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000d1');
SELECT is(my_lesson_funding(pg_temp.id('ava'),pg_temp.s('nine','2026-09-01')),'closed','the earlier late charge is not shown as settled to the parent');
SELECT is(my_lesson_funding(pg_temp.id('ava'),pg_temp.s('nine','2026-09-08')),'settled','the later charge was settled separately');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SELECT lives_ok($q$SELECT pg_temp.confirm_review('waive',pg_temp.waive_request())$q$,'a different late charge remains eligible for a waiver');
SELECT is((SELECT count(*) FROM unbilled_sealed_lessons('d7000000-0000-0000-0000-0000000000a0')
 WHERE student_id=pg_temp.id('ava')),0::bigint,'waiving the late correction clears the collection list');
ROLLBACK TO enabled;
SELECT pg_temp.mark('nine','2026-09-08','dee','cancelled_rain');
SELECT pg_temp.mark('nine','2026-09-15','dee','present');
SELECT pg_temp.mark('nine','2026-09-22','dee','cancelled_rain');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SET LOCAL ROLE authenticated;
INSERT INTO student_settlements(tenant_id,student_id,settled_through,kind,amount,recorded_by,expected_lessons,expected_from)
 VALUES('d7000000-0000-0000-0000-0000000000a0',pg_temp.id('dee'),'2026-09-15','paid_outside',35,auth.uid(),1,'2026-09-15');
RESET ROLE;
SELECT pg_temp.mark('nine','2026-09-08','dee','present');
SELECT pg_temp.mark('nine','2026-09-22','dee','present');
SELECT is((SELECT array_agg(session_date) FROM private.lesson_charges('d7000000-0000-0000-0000-0000000000a0',NULL,NULL,NULL)
 WHERE disposition='unclaimed'),ARRAY['2026-09-22'::date],'only the corrected lesson after the settlement needs a decision');
SET LOCAL ROLE authenticated;
SELECT lives_ok($q$INSERT INTO student_settlements(tenant_id,student_id,settled_through,kind,amount,recorded_by,expected_lessons,expected_from)
 VALUES('d7000000-0000-0000-0000-0000000000a0',pg_temp.id('dee'),'2026-09-22','paid_outside',35,auth.uid(),1,'2026-09-22')$q$,
 'recording the second payment respects the earlier settled date on an open month');
RESET ROLE;
INSERT INTO billing_periods(tenant_id,billing_month) VALUES('d7000000-0000-0000-0000-0000000000a0','2026-09');
SELECT is((SELECT latest_session_date FROM unbilled_sealed_lessons('d7000000-0000-0000-0000-0000000000a0')
 WHERE student_id=pg_temp.id('dee')),'2026-09-08'::date,'after closure only a correction outside the settled lines needs individual review');
ROLLBACK TO enabled;
SELECT pg_temp.mark('nine','2026-09-01','dee','present');
SELECT pg_temp.mark('nine','2026-09-08','dee','present');
SELECT pg_temp.mark('nine','2026-09-15','dee','present');
SELECT pg_temp.mark('nine','2026-09-08','dee','cancelled_rain');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SET LOCAL ROLE authenticated;
SELECT throws_ok($q$INSERT INTO student_settlements(tenant_id,student_id,settled_through,kind,amount,recorded_by,expected_lessons,expected_from)
 VALUES('d7000000-0000-0000-0000-0000000000a0',pg_temp.id('dee'),'2026-09-15','paid_outside',105,auth.uid(),3,'2026-09-01')$q$,
 'ST001','These lessons have changed. Refresh the list before saving.','a different number of lessons blocks payment even with the same date range');
SELECT lives_ok($q$INSERT INTO student_settlements(tenant_id,student_id,settled_through,kind,amount,recorded_by,expected_lessons,expected_from)
 VALUES('d7000000-0000-0000-0000-0000000000a0',pg_temp.id('dee'),'2026-09-15','paid_outside',70,auth.uid(),2,'2026-09-01')$q$,
 'a refreshed unclaimed list can be settled');
RESET ROLE;
ROLLBACK TO enabled;
SELECT pg_temp.mark('nine','2026-09-01','dee','present');
SELECT pg_temp.mark('nine','2026-09-01','dee','cancelled_rain');
SELECT pg_temp.sell(1,'P1',1,'2026-08-20');
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
INSERT INTO billing_periods(tenant_id,billing_month) VALUES('d7000000-0000-0000-0000-0000000000a0','2026-09');
SELECT is(pg_temp.drew('nine','2026-09-01','ava'),1,'the package has funded the lesson before a stale payment');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SET LOCAL ROLE authenticated;
SELECT throws_ok($q$INSERT INTO student_settlements(tenant_id,student_id,settled_through,kind,amount,recorded_by,expected_lessons,expected_from)
 VALUES('d7000000-0000-0000-0000-0000000000a0',pg_temp.id('ava'),'2026-09-01','paid_outside',35,auth.uid(),1,'2026-09-01')$q$,
 'ST001','These lessons have changed. Refresh the list before saving.','package funding blocks a stale payment');
RESET ROLE;
DELETE FROM billing_periods WHERE tenant_id='d7000000-0000-0000-0000-0000000000a0' AND billing_month='2026-09';
SET LOCAL ROLE authenticated;
SELECT throws_ok($q$INSERT INTO student_settlements(tenant_id,student_id,settled_through,kind,amount,recorded_by,expected_lessons,expected_from)
 VALUES('d7000000-0000-0000-0000-0000000000a0',pg_temp.id('dee'),'2026-09-01','paid_outside',35,auth.uid(),1,'2026-09-01')$q$,
 'ST001','These lessons have changed. Refresh the list before saving.','cancellation blocks a stale payment for an unclaimed child');
RESET ROLE;
ROLLBACK TO enabled;
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SELECT pg_temp.waive('ava','2026-09-01',false);
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000e3');
SELECT throws_ok($q$SELECT pg_temp.review('correct',pg_temp.waive_request()||'{"status":"holiday"}'::jsonb)$q$,
 '42501','Ask an admin with Billing and Packages edit access to review this change.','Operations cannot see a waiver through an attendance preview');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
DELETE FROM parent_students WHERE student_id=pg_temp.id('ava');
INSERT INTO parent_students(parent_id,student_id,created_at)
 SELECT pg_temp.id('P1'),pg_temp.id('ava'),marked_at + interval '1 day' FROM attendance WHERE student_id=pg_temp.id('ava');
SELECT lives_ok($q$SELECT pg_temp.confirm_review('confirm_family',pg_temp.waive_request()||jsonb_build_object('parent',pg_temp.id('P1')))$q$,
 'a relinked family can be confirmed without removing the waiver');
SELECT is((SELECT review_family FROM private.open_lesson_marks('d7000000-0000-0000-0000-0000000000a0',ARRAY[pg_temp.id('ava')])
 WHERE student=pg_temp.id('ava')),false,'the waived lesson no longer needs confirmation');
ROLLBACK TO enabled;
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SELECT schedule_extra_lesson(pg_temp.id('nine'),'2026-09-09','extra swim');
SELECT pg_temp.mark('nine','2026-09-09','ava','present');
INSERT INTO tenant_public_holidays(tenant_id,holiday_date,name) VALUES('d7000000-0000-0000-0000-0000000000a0','2026-09-09','Closed');
SELECT lives_ok($q$SELECT pg_temp.confirm_review('void','{"date":"2026-09-09"}')$q$,'an extra lesson alone can be voided');
SELECT is((SELECT status::text FROM attendance WHERE lesson_session_id=pg_temp.s('nine','2026-09-09')
 AND student_id=pg_temp.id('ava')),'holiday','an extra lesson is part of the day being voided');
SELECT is((SELECT count(*)::int FROM attendance WHERE lesson_session_id=pg_temp.s('nine','2026-09-09')
 AND status='holiday'),4,'unmarked children on the extra lesson are covered too');
ROLLBACK TO enabled;
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
INSERT INTO billing_periods(tenant_id,billing_month) VALUES('d7000000-0000-0000-0000-0000000000a0','2026-09');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
CREATE FUNCTION pg_temp.settle_again() RETURNS void LANGUAGE sql AS $$
 INSERT INTO student_settlements(tenant_id,student_id,settled_through,kind,amount,recorded_by)
 VALUES('d7000000-0000-0000-0000-0000000000a0',pg_temp.id('ava'),'2026-09-01','paid_outside',35,auth.uid())
$$;
SELECT pg_temp.settle_again();
SELECT throws_ok('SELECT pg_temp.settle_again()','ST001','These lessons have changed. Refresh the list before saving.','a stale settlement cannot record the same payment again');
SELECT is((SELECT sum(amount) FROM student_settlements WHERE student_id=pg_temp.id('ava')),35.00,'one payment counted after a retry');
ROLLBACK TO enabled;
SELECT pg_temp.notice('nine','2026-10-06','ava','2026-09-29 16:00+08');
UPDATE parent_students SET parent_id=pg_temp.id('P3') WHERE student_id=pg_temp.id('ava');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000d1');
SELECT throws_ok($q$SELECT withdraw_absence_notice((SELECT id FROM absence_notices WHERE student_id=pg_temp.id('ava')))$q$,
 '42501','only this child''s parent or their school can take this back','a former parent cannot withdraw after a link change');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000d3');
SELECT lives_ok($q$SELECT withdraw_absence_notice((SELECT id FROM absence_notices WHERE student_id=pg_temp.id('ava')))$q$,
 'the current parent can withdraw a notice made by a former account at this school before class');
ROLLBACK TO enabled;
SELECT pg_temp.notice('nine','2026-10-06','ava','2026-09-29 16:00+08');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SELECT throws_ok($q$SELECT withdraw_absence_notice((SELECT id FROM absence_notices WHERE student_id=pg_temp.id('ava')))$q$,
 '42501','insufficient_privilege','staff cannot take a parent’s notice back on their behalf');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000d1');
SELECT lives_ok($q$SELECT withdraw_absence_notice((SELECT id FROM absence_notices WHERE student_id=pg_temp.id('ava')))$q$,
 'the parent can still withdraw their app notice before class');
ROLLBACK TO enabled;
INSERT INTO absence_notices (tenant_id,student_id,class_id,session_date,scheduled_start,source,received_at,recorded_by)
 VALUES ('d7000000-0000-0000-0000-0000000000a0',pg_temp.id('ava'),pg_temp.id('nine'),'2026-10-06','2026-10-06 09:00+08',
 'school','2026-09-27 14:00+08','d7100000-0000-0000-0000-0000000000a1');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SELECT lives_ok($q$SELECT withdraw_absence_notice((SELECT id FROM absence_notices WHERE student_id=pg_temp.id('ava')))$q$,
 'staff can still withdraw a mistaken historical school notice before marking');
ROLLBACK TO enabled;
SELECT pg_temp.sell(1,'P1',1,'2026-08-20');
INSERT INTO student_settlements(tenant_id,student_id,settled_through,kind,amount,recorded_by)
 VALUES ('d7000000-0000-0000-0000-0000000000a0',pg_temp.id('ava'),'2026-09-20','paid_outside',35,'d7100000-0000-0000-0000-0000000000a1');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000d1');
SELECT results_eq($q$SELECT day,credit_id,price FROM family_lesson_estimates('d7000000-0000-0000-0000-0000000000a0',
 jsonb_build_array(jsonb_build_object('student',pg_temp.id('ava'),'class',pg_temp.id('nine'),'day','2026-09-15'),
                   jsonb_build_object('student',pg_temp.id('ben'),'class',pg_temp.id('nine'),'day','2026-10-06'),
                   jsonb_build_object('student',pg_temp.id('ben'),'class',pg_temp.id('nine'),'day','2026-10-13'))) ORDER BY day$q$,
 $q$VALUES('2026-09-15'::date,NULL::uuid,NULL::numeric),('2026-10-06'::date,'d7700000-0000-0000-0000-000000000001'::uuid,35.00),
          ('2026-10-13'::date,NULL::uuid,35.00)$q$,
 'Ava’s settled date cannot use Ben’s forecast credit or hide his later S$35 lesson');
SELECT is(pg_temp.left(1),1,'estimates with a prior settlement never touch the live balance');
ROLLBACK TO enabled;
UPDATE parent_students SET created_at='2026-08-20 09:00+08' WHERE student_id=pg_temp.id('ava');
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
UPDATE students SET tenant_id='d7000000-0000-0000-0000-0000000000b0' WHERE id=pg_temp.id('ava');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000d1');
SELECT is(my_lesson_funding(pg_temp.id('ava'),pg_temp.s('nine','2026-09-01')),'invoice',
 'the original parent can read the original school’s individual charge after a transfer');
UPDATE students SET tenant_id='d7000000-0000-0000-0000-0000000000a0' WHERE id=pg_temp.id('ava');
DELETE FROM private.mark_facts WHERE attendance_id IN (SELECT id FROM attendance WHERE student_id=pg_temp.id('ava'));
UPDATE parent_students SET parent_id=pg_temp.id('P3') WHERE student_id=pg_temp.id('ava');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000d3');
SELECT throws_ok($q$SELECT my_lesson_funding(pg_temp.id('ava'),pg_temp.s('nine','2026-09-01'))$q$,
 '42501','insufficient_privilege','a new parent cannot see a previous family’s individual funding without mark facts');
ROLLBACK TO enabled;
SELECT pg_temp.sell(1,'P1',1,'2026-08-20');
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
UPDATE students SET tenant_id='d7000000-0000-0000-0000-0000000000b0' WHERE id=pg_temp.id('ava');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000d1');
SELECT lives_ok($q$SELECT my_lesson_funding(pg_temp.id('ava'),pg_temp.s('nine','2026-09-01'))$q$,
 'the original parent can read the original school’s lesson after a transfer');
UPDATE students SET tenant_id='d7000000-0000-0000-0000-0000000000a0' WHERE id=pg_temp.id('ava');
DELETE FROM private.mark_facts WHERE attendance_id IN (SELECT id FROM attendance WHERE student_id=pg_temp.id('ava'));
UPDATE parent_students SET parent_id=pg_temp.id('P3') WHERE student_id=pg_temp.id('ava');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000d3');
SELECT throws_ok($q$SELECT my_lesson_funding(pg_temp.id('ava'),pg_temp.s('nine','2026-09-01'))$q$,
 '42501','insufficient_privilege','a new parent cannot see a previous family’s historical funding without mark facts');
ROLLBACK TO enabled;

SELECT pg_temp.sell(1,'P1',1,'2026-08-20');
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000d1');
SELECT is((SELECT cost FROM missed_lesson_costs(pg_temp.id('ava'),ARRAY[pg_temp.id('nine')],ARRAY['2026-09-08'::date])),'adhoc','Ava is warned of an individual charge immediately after the last draw');
SELECT pg_temp.mark('nine','2026-09-08','ava','absent');
SELECT is(pg_temp.why('nine','2026-09-08','ava'),'charged_adhoc','the actual miss matches the forecast');
ROLLBACK TO enabled;
SELECT pg_temp.sell(1,'P1',1,'2026-08-20');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000d1');
SELECT is((SELECT string_agg(cost,',' ORDER BY session_date) FROM missed_lesson_costs(pg_temp.id('ava'),
 ARRAY[pg_temp.id('nine'),pg_temp.id('nine')],ARRAY['2026-09-08','2026-09-15']::date[])),
 'package,package','independent hypothetical misses both see the one credit');
SELECT pg_temp.notice('nine','2026-09-08','ava','2026-09-08 05:00+08');
SELECT is((SELECT told_in_time FROM missed_lesson_costs(pg_temp.id('ava'),ARRAY[pg_temp.id('nine')],ARRAY['2026-09-08'::date])),true,'the exact deadline is timely');
SELECT pg_temp.mark('nine','2026-09-08','ava','absent');
SELECT is(pg_temp.left(1),1,'timely notice leaves one credit');
ROLLBACK TO enabled;
SELECT pg_temp.sell(1,'P1',1,'2026-08-20');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000d1');
SELECT is((SELECT string_agg(coalesce(credit_id::text,price::text),',' ORDER BY day)
 FROM family_lesson_estimates('d7000000-0000-0000-0000-0000000000a0',
  jsonb_build_array(jsonb_build_object('student',pg_temp.id('ava'),'class',pg_temp.id('nine'),'day','2026-10-06'),
                    jsonb_build_object('student',pg_temp.id('ben'),'class',pg_temp.id('nine'),'day','2026-10-13')))),
 'd7700000-0000-0000-0000-000000000001,35.00','siblings attending in order cannot both spend the last credit');
SELECT is(pg_temp.left(1),1,'estimates never spend a credit');
SELECT throws_ok($q$SELECT * FROM family_lesson_estimates('d7000000-0000-0000-0000-0000000000a0',
 jsonb_build_array(jsonb_build_object('student',pg_temp.id('cai'),'class',pg_temp.id('nine'),'day','2026-10-06')))$q$,
 '42501','insufficient_privilege','no forecast for another family');
SELECT throws_ok($q$SELECT * FROM missed_lesson_costs(pg_temp.id('ava'),array_fill(pg_temp.id('nine'),ARRAY[501]),
 array_fill('2026-10-06'::date,ARRAY[501]))$q$,'22023','Choose up to 500 distinct lessons.','reject an oversized miss forecast');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SELECT is((SELECT count(*)::int FROM school_coverage_gaps('d7000000-0000-0000-0000-0000000000a0')),0,'one usable shared credit covers both siblings');
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
SELECT is((SELECT count(*)::int FROM school_coverage_gaps('d7000000-0000-0000-0000-0000000000a0')),2,'last credit prompts follow-up for both siblings once per class type');
SAVEPOINT partial_followup;
SELECT set_config('swimsync.now', '2026-10-05 08:00+08', true);
INSERT INTO tenant_public_holidays(tenant_id,holiday_date,name) VALUES('d7000000-0000-0000-0000-0000000000a0','2026-10-06','Morning closure');
SELECT pg_temp.confirm_review('void',jsonb_build_object('date','2026-10-06','classes',jsonb_build_array(pg_temp.id('nine'))))->>'confirmed';
SELECT is((SELECT next_day FROM school_coverage_gaps('d7000000-0000-0000-0000-0000000000a0') WHERE student_id=pg_temp.id('ava')),
 '2026-10-06'::date,'continuing class remains due on a partial holiday');
SELECT is((SELECT class_id FROM school_coverage_gaps('d7000000-0000-0000-0000-0000000000a0') WHERE student_id=pg_temp.id('ava')),
 pg_temp.id('eleven'),'follow-up points to the continuing class');
ROLLBACK TO partial_followup;
SELECT lives_ok($q$SELECT confirm_individual_payment('d7000000-0000-0000-0000-0000000000a0',pg_temp.id('ava'),pg_temp.id('nine'),
 'd7700000-0000-0000-0000-000000000001')$q$,'individual payment acknowledged');
SELECT is((SELECT count(*)::int FROM school_coverage_gaps('d7000000-0000-0000-0000-0000000000a0')),1,'acknowledgement affects only the chosen child and class type');
UPDATE student_class_enrolments SET is_active=false,unenrolled_at=app_now() WHERE student_id=pg_temp.id('ava');
INSERT INTO student_class_enrolments(student_id,class_id,enrolled_at,is_active)
 VALUES(pg_temp.id('ava'),pg_temp.id('eleven'),app_now()+interval '1 minute',true);
SELECT is((SELECT count(*)::int FROM school_coverage_gaps('d7000000-0000-0000-0000-0000000000a0')),1,'the same payment choice follows the child to a new class of that type');

SELECT pg_temp.sell(2,'P1',1,'2026-08-20');
SELECT is((SELECT count(*)::int FROM school_coverage_gaps('d7000000-0000-0000-0000-0000000000a0')),0,'new usable coverage clears the reminder');
ROLLBACK TO enabled;
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SELECT pg_temp.waive('ava','2026-09-01',false);
SELECT is((SELECT reason FROM lesson_review_history('d7000000-0000-0000-0000-0000000000a0',pg_temp.s('nine','2026-09-01'))),
 'shortened lesson','authorised reviewer can recover a waiver reason');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000d1');
SELECT throws_ok($q$SELECT * FROM lesson_review_history('d7000000-0000-0000-0000-0000000000a0',pg_temp.s('nine','2026-09-01'))$q$,'42501','insufficient_privilege','private reasons stay out of the parent account');
SELECT is(my_lesson_funding(pg_temp.id('ava'),pg_temp.s('nine','2026-09-01')),'waived','parent sees only the actual funding');
SELECT throws_ok($q$SELECT * FROM school_coverage_gaps('d7000000-0000-0000-0000-0000000000a0')$q$,'42501','insufficient_privilege','parents cannot see the follow-up list');
ROLLBACK TO enabled;
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SELECT set_config('swimsync.now', '2026-12-31 23:59:59+08', true);
SELECT is(holiday_review_year('d7000000-0000-0000-0000-0000000000a0'),2026,'last second of the school year');
SELECT confirm_holiday_year('d7000000-0000-0000-0000-0000000000a0',2026);
SELECT is(holiday_review_year('d7000000-0000-0000-0000-0000000000a0'),NULL,'year acknowledged');
SELECT set_config('swimsync.now', '2027-01-01 00:00+08', true);
SELECT is(holiday_review_year('d7000000-0000-0000-0000-0000000000a0'),2027,'new Singapore year requires fresh confirmation');
SELECT throws_ok($q$SELECT confirm_holiday_year('d7000000-0000-0000-0000-0000000000a0',2026)$q$,'22023','invalid_parameter_value','stale year refused');
SELECT is((SELECT count(*)::int FROM tenant_public_holidays WHERE tenant_id='d7000000-0000-0000-0000-0000000000a0'),2,'confirmation leaves holidays alone');
ROLLBACK TO enabled;
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
SELECT pg_temp.review_day('void') IS NOT NULL;
SELECT throws_ok($q$SELECT pg_temp.review('correct',pg_temp.waive_request()||'{"status":"trial_free"}'::jsonb)$q$,
 'TR003','Check the trial booking before correcting the lesson.','a holiday correction cannot turn an enrolled child into a free trial');
ROLLBACK TO enabled;
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SELECT throws_ok($q$SELECT * FROM family_lesson_estimates('d7000000-0000-0000-0000-0000000000a0','[]')$q$,'42501','insufficient_privilege','staff cannot query prices through a parent forecast');
SELECT throws_ok($q$SELECT * FROM school_coverage_gaps('d7000000-0000-0000-0000-0000000000b0')$q$,'42501','insufficient_privilege','school boundaries apply to reminders');
SELECT throws_ok($q$SELECT confirm_holiday_year('d7000000-0000-0000-0000-0000000000b0',2026)$q$,'42501','insufficient_privilege','a school cannot confirm another school’s holidays');
SELECT confirm_holiday_year('d7000000-0000-0000-0000-0000000000a0',2026);
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000b1');
SELECT is(holiday_review_year('d7000000-0000-0000-0000-0000000000b0'),2026,'each school confirms its own holiday calendar even when it runs lessons on holidays');
ROLLBACK TO enabled;
SELECT pg_temp.sell(1,'P1',4,'2026-08-20');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SELECT is((SELECT count(*)::int FROM school_coverage_gaps('d7000000-0000-0000-0000-0000000000a0') WHERE expired),2,'five expired credits do not cover the next class');
INSERT INTO parent_packages(tenant_id,parent_id,product_id,status)
 VALUES('d7000000-0000-0000-0000-0000000000a0',pg_temp.id('P1'),'d7600000-0000-0000-0000-000000000002','pending');
SELECT is((SELECT count(*)::int FROM school_coverage_gaps('d7000000-0000-0000-0000-0000000000a0')),2,'pending offer or no reply leaves the gap visible');
UPDATE student_class_enrolments SET is_active=false,unenrolled_at=app_now() WHERE student_id=pg_temp.id('ava');
SELECT is((SELECT count(*)::int FROM school_coverage_gaps('d7000000-0000-0000-0000-0000000000a0')),1,'leaving clears only that child’s reminder');
ROLLBACK TO enabled;
SELECT pg_temp.mark('nine','2026-09-01','ava','trial_paid');
UPDATE class_rates SET price_per_lesson=0 WHERE class_id=pg_temp.id('nine');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SELECT throws_ok($q$SELECT pg_temp.review('waive',pg_temp.waive_request())$q$,'PV005','Set the missing lesson price before reviewing charges.','a paid trial cannot fall back to a zero class price');
ROLLBACK TO enabled;
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
SELECT pg_temp.review_day('void') IS NOT NULL;
UPDATE students SET tenant_id='d7000000-0000-0000-0000-0000000000b0',full_name='Transferred child' WHERE id=pg_temp.id('ava');
SELECT is((SELECT child FROM holiday_recovery_cases('d7000000-0000-0000-0000-0000000000a0','2026-09-01')
 WHERE student_id=pg_temp.id('ava') AND class_id=pg_temp.id('nine')),'Former student','holiday recovery protects names after transfer');
ROLLBACK TO enabled;
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
DELETE FROM class_rates WHERE class_id=pg_temp.id('nine');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SELECT throws_ok($q$SELECT pg_temp.review('waive',pg_temp.waive_request())$q$,'PV005','Set the missing lesson price before reviewing charges.','a waiver must also price the original charge');
SELECT is((SELECT count(*)::int FROM private.lesson_waivers WHERE student_id=pg_temp.id('ava')),0,'no waiver for an unknown amount');
ROLLBACK TO enabled;
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
SELECT pg_temp.review_day('void') IS NOT NULL;
SELECT pg_temp.mark('eleven','2026-09-08','cai','present');
DELETE FROM class_rates WHERE class_id=pg_temp.id('eleven');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SELECT lives_ok($q$SELECT pg_temp.review('correct',pg_temp.waive_request()||'{"status":"present"}'::jsonb)$q$,
 'another family missing a price does not block an individual correction');
ROLLBACK TO enabled;
SELECT pg_temp.mark('eleven','2026-09-01','ava','present');
UPDATE student_class_enrolments SET is_active=false,unenrolled_at='2026-09-01 12:00+08' WHERE student_id=pg_temp.id('ava');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SELECT lives_ok($q$SELECT book_trial(pg_temp.id('nine'),'2026-09-01',pg_temp.id('ava'))$q$,
 'booking a morning trial observes the same order as marking it');
ROLLBACK TO enabled;
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
UPDATE students SET tenant_id='d7000000-0000-0000-0000-0000000000b0',full_name='Transferred child' WHERE id=pg_temp.id('ava');
UPDATE parent_students SET parent_id=pg_temp.id('P3') WHERE student_id=pg_temp.id('ava');
DELETE FROM parent_tenants WHERE parent_id=pg_temp.id('P3');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SELECT is((SELECT student_name FROM lesson_family_reviews('d7000000-0000-0000-0000-0000000000a0')
 WHERE student_id=pg_temp.id('ava') AND parent_id IS NULL AND parent_name IS NULL),'Former student','only the local lesson is disclosed after a move');
SELECT ok((SELECT body NOT LIKE '%Transferred child%' AND strpos(body,pg_temp.id('P3')::text)=0
  FROM (SELECT pg_temp.review('void','{"date":"2026-09-01"}')::text AS body) preview),
 'a holiday preview does not reveal details from the new school');
ROLLBACK TO enabled;
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
SELECT pg_temp.review_day('void') IS NOT NULL;
INSERT INTO billing_periods(tenant_id,billing_month) VALUES('d7000000-0000-0000-0000-0000000000a0','2026-09');
DELETE FROM class_rates WHERE class_id=pg_temp.id('nine');
SELECT throws_ok($q$SELECT pg_temp.review('correct',pg_temp.waive_request()||'{"status":"present"}'::jsonb)$q$,
 'PV005','Set the missing lesson price before reviewing charges.','an unknown price never looks like a zero late charge');
ROLLBACK TO enabled;
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
SELECT pg_temp.mark('eleven','2026-09-08','ava','present');
DELETE FROM class_rates WHERE class_id=pg_temp.id('eleven');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SELECT throws_ok($q$SELECT pg_temp.review('waive',pg_temp.waive_request())$q$,'PV005','Set the missing lesson price before reviewing charges.','a mixed invoice cannot skip an unpriced lesson');
ROLLBACK TO enabled;
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000e3');
SELECT lives_ok($q$SELECT pg_temp.review('void','{"date":"2026-09-01"}')$q$,'operations can review an unmarked day with no financial change');
ROLLBACK TO enabled;
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
SELECT is(pg_temp.review_day('void'),'ok','day voided before the financial access check');
INSERT INTO billing_periods(tenant_id,billing_month) VALUES('d7000000-0000-0000-0000-0000000000a0','2026-09');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000e3');
SELECT throws_ok($q$SELECT pg_temp.review('correct',pg_temp.waive_request()||'{"status":"present"}'::jsonb)$q$,
  '42501','Ask an admin with Billing and Packages edit access to review this change.','front desk cannot restore a late charge');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SELECT is((SELECT (e#>>'{after,amount}')::numeric FROM jsonb_array_elements(
 pg_temp.review('correct',pg_temp.waive_request()||'{"status":"present"}'::jsonb)->'changes') e
 WHERE e#>>'{after,kind}'='lesson'),35.00,'a late correction shows the amount for individual recovery');
ROLLBACK TO enabled;
DELETE FROM parent_students WHERE student_id IN (SELECT v FROM ids WHERE k IN ('ava','ben','cai'));
SELECT lives_ok($q$SELECT pg_temp.review_day('void')$q$,'holiday works before anyone links a parent');
ROLLBACK TO enabled;
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
SELECT is(pg_temp.review_day('void'),'ok','day voided before testing individual recovery');
INSERT INTO billing_periods(tenant_id,billing_month) VALUES('d7000000-0000-0000-0000-0000000000a0','2026-09');
SELECT throws_ok($q$SELECT pg_temp.review_day('restore')$q$,'HD004','This day includes billed or settled lessons. Review the lessons individually.','closed restore refuses the whole day');
SELECT is((SELECT previous_status::text FROM holiday_recovery_cases('d7000000-0000-0000-0000-0000000000a0','2026-09-01')
 WHERE student_id=pg_temp.id('ava') AND class_id=pg_temp.id('nine')),'present','refused day identifies the original attendance');
SELECT lives_ok($q$SELECT pg_temp.confirm_review('correct',pg_temp.waive_request()||'{"status":"present"}'::jsonb)$q$,'individual reviewed correction remains possible');
ROLLBACK TO enabled;
SELECT pg_temp.sell(1,'P1',1,'2026-08-20');
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
SELECT pg_temp.mark('nine','2026-09-08','ben','present');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
CREATE TEMP TABLE proposal AS SELECT pg_temp.review('waive',pg_temp.waive_request()) AS view;
SELECT is((SELECT (e#>>'{before,due}')::numeric FROM proposal,jsonb_array_elements(view->'changes') e
  WHERE e#>>'{before,kind}'='invoice'),35.00,'preview shows the 35 removed from the family invoice');
SELECT is(pg_temp.drew('nine','2026-09-01','ava'),1,'review preserves the live draw');
SELECT is((SELECT count(*)::integer FROM private.lesson_waivers),0,'review does not post a waiver');
SELECT throws_ok($q$SELECT reassign_package_child('d7700000-0000-0000-0000-000000000001',pg_temp.id('ben'))$q$,'PV003','Review the change of child before confirming.','reassignment cannot bypass financial review');
SELECT is((SELECT count(*)::integer FROM audit_log WHERE action='lesson_waived'),0,'review does not post an audit');
SELECT is((SELECT count(*)::integer FROM proposal,jsonb_array_elements(view->'changes') e WHERE e#>>'{before,kind}'='lesson'),2,'review includes both children');
SELECT ok((SELECT (pg_temp.review('waive',pg_temp.waive_request(),view->>'proof')->>'confirmed')::boolean FROM proposal),'confirmation completes');
SELECT is(pg_temp.drew('nine','2026-09-08','ben'),1,'Ben receives the credit on confirmation');
SELECT throws_ok($q$SELECT pg_temp.review('waive',pg_temp.waive_request(),view->>'proof') FROM proposal$q$,'AB002','This lesson is no longer charged.','repeated confirmation refused');
ROLLBACK TO enabled;
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
CREATE TEMP TABLE proposal AS SELECT pg_temp.review('waive',pg_temp.waive_request()) AS view;
SAVEPOINT changing_price;
UPDATE class_rates SET price_per_lesson=40 WHERE class_id=pg_temp.id('nine');
SELECT throws_ok($q$SELECT pg_temp.review('waive',pg_temp.waive_request(),view->>'proof') FROM proposal$q$,'PV002','The result has changed. Review the updated amounts.','a different individual price invalidates the review');
ROLLBACK TO changing_price;
SELECT pg_temp.sell(1,'P1',3,'2026-08-20');
SELECT throws_ok($q$SELECT pg_temp.review('waive',pg_temp.waive_request(),view->>'proof') FROM proposal$q$,'PV002','The result has changed. Review the updated amounts.','changed funding prevents confirmation');
SELECT is(pg_temp.left(1),0,'stale refusal rolls back the release');
ROLLBACK TO enabled;
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SELECT ok((pg_temp.confirm_review('sale',jsonb_build_object('parent',pg_temp.id('P1'),'product','d7600000-0000-0000-0000-000000000003','start','2026-08-20'))->>'confirmed')::boolean,'confirmed sale');
SELECT is(pg_temp.drew('nine','2026-09-01','ava'),1,'confirmed sale funds earlier attendance');
ROLLBACK TO enabled;
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000c1');
SELECT throws_ok($q$SELECT pg_temp.review('waive',pg_temp.waive_request())$q$,'42501','Admin access required.','a coach cannot preview charges');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000d1');
SELECT throws_ok($q$SELECT pg_temp.review('waive',pg_temp.waive_request())$q$,'42501','Admin access required.','a parent cannot preview a waiver');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000b1');
SELECT throws_ok($q$SELECT pg_temp.review('waive',pg_temp.waive_request())$q$,'42501','Admin access required.','another school cannot preview a waiver');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SELECT throws_ok($q$SELECT mark_day_holiday('d7000000-0000-0000-0000-0000000000a0','2026-09-01')$q$,'PV003','Review the change before confirming.','holiday changes require review');
SELECT throws_ok($q$SELECT record_absence_message(pg_temp.id('ava'),pg_temp.id('nine'),'2026-09-01','2026-09-01 04:00+08','chat')$q$,'PV003','This action is no longer available. Refresh the page.','staff cannot backdate an external message');
SELECT throws_ok($q$SELECT record_absence_notice(pg_temp.id('ava'),pg_temp.id('nine'),'2026-09-29')$q$,'42501','Only the parent can submit notice. Staff can mark attendance on lesson day.','the school cannot use parent notice');
SELECT throws_ok($q$SELECT set_package_end_date_removed('d7700000-0000-0000-0000-000000000001',true)$q$,'PV003','This action is no longer available. Refresh the page.','expiry type cannot be changed');
SELECT is((pg_temp.review('void','{"date":"2026-09-01"}')->'recorded_by'->>0),'AB Coach','a holiday preview identifies the coach to verify with');
SELECT is((SELECT status::text FROM attendance WHERE student_id=pg_temp.id('ava')),'present','holiday preview leaves attendance alone');
ROLLBACK TO enabled;
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
SELECT throws_ok($q$SELECT pg_temp.mark('nine','2026-09-08','ava','trial_free')$q$,'TR004','This student has attended a regular or paid trial lesson here. Cancel the trial or record regular attendance.','no trial after regular attendance');
ROLLBACK TO enabled;
SELECT pg_temp.mark('nine','2026-09-01','ava','trial_paid');
SELECT throws_ok($q$SELECT pg_temp.mark('nine','2026-09-08','ava','trial_free')$q$,'TR004','This student has attended a regular or paid trial lesson here. Cancel the trial or record regular attendance.','no trial after paid trial');
ROLLBACK TO enabled;
SELECT pg_temp.mark('nine','2026-09-01','ava','trial_free');
SELECT lives_ok($q$SELECT pg_temp.mark('nine','2026-09-08','ava','trial_free')$q$,'repeated free trials remain possible');
ROLLBACK TO enabled;
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SELECT is((SELECT count(*)::int FROM parent_packages WHERE parent_id=pg_temp.id('P1')),0,'before the bypass attempt there is no package');
SET LOCAL ROLE authenticated;
SELECT throws_ok($q$INSERT INTO parent_packages(tenant_id,parent_id,product_id,status,start_date)
 VALUES('d7000000-0000-0000-0000-0000000000a0',pg_temp.id('P1'),'d7600000-0000-0000-0000-000000000003','active','2026-09-01')$q$,'PV003','Review the effects before confirming this package.','even the owner cannot insert an active sale directly');
RESET ROLE;
ROLLBACK TO enabled;
UPDATE students SET tenant_id='d7000000-0000-0000-0000-0000000000b0' WHERE id=pg_temp.id('dee');
INSERT INTO parent_students(parent_id,student_id,created_at) VALUES(pg_temp.id('P1'),pg_temp.id('dee'),'2026-09-02 09:00+08');
SELECT pg_temp.sell(1,'P1',3,'2026-08-20');
SELECT pg_temp.mark('nine','2026-09-01','dee','present');
SELECT is(pg_temp.left(1),1,'hold late attendance with a link only after transfer for review');
ROLLBACK TO enabled;
DELETE FROM parent_students WHERE student_id=pg_temp.id('ben');
UPDATE parent_students SET created_at='2026-08-20 09:00+08' WHERE student_id=pg_temp.id('ava');
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
UPDATE students SET tenant_id='d7000000-0000-0000-0000-0000000000b0' WHERE id=pg_temp.id('ava');
SELECT pg_temp.sell(1,'P1',1,'2026-08-20');
SELECT is(pg_temp.left(1),0,'backdating at the original school covers its transferred child');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SELECT pg_temp.waive('ava','2026-09-01',false);
SELECT is(pg_temp.left(1),1,'the original school still controls its own waiver');
SELECT pg_temp.waive('ava','2026-09-01',true);
SELECT is(pg_temp.left(1),0,'reversal is confined to the original school');
ROLLBACK TO enabled;
SELECT pg_temp.sell(1,'P1',1,'2026-08-20');
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
UPDATE parent_students SET created_at='2026-08-20 09:00+08' WHERE student_id=pg_temp.id('ava');
UPDATE students SET tenant_id='d7000000-0000-0000-0000-0000000000b0' WHERE id=pg_temp.id('ava');
SELECT pg_temp.mark('nine','2026-09-01','ava','cancelled_rain');
SELECT is(pg_temp.left(1),1,'original school returns the credit');
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
SELECT is(pg_temp.left(1),0,'original school can fund its corrected lesson again');
SELECT is((SELECT disposition FROM private.lesson_charges('d7000000-0000-0000-0000-0000000000a0',NULL,'2026-09-01','2026-09-02')
 WHERE student_id=pg_temp.id('ava')),'funded','never bill a transferred child twice');
ROLLBACK TO enabled;
SELECT pg_temp.sell(1,'P1',3,'2026-08-20');
UPDATE parent_students SET created_at='2026-08-20 09:00+08' WHERE student_id=pg_temp.id('ava');
UPDATE students SET tenant_id='d7000000-0000-0000-0000-0000000000b0' WHERE id=pg_temp.id('ava');
SELECT pg_temp.mark('nine','2026-09-01','ava','absent');
SELECT is(pg_temp.why('nine','2026-09-01','ava'),'dated_package','late marking respects coverage at the school that ran the class');
ROLLBACK TO enabled;
SELECT pg_temp.mark('nine','2026-09-01','dee','present');
UPDATE parent_students SET created_at='2026-08-20 09:00+08' WHERE student_id=pg_temp.id('ava');
UPDATE students SET tenant_id='d7000000-0000-0000-0000-0000000000b0' WHERE id=pg_temp.id('dee');
INSERT INTO parent_students(parent_id,student_id) VALUES(pg_temp.id('P1'),pg_temp.id('dee'));
SELECT is((SELECT disposition FROM private.lesson_charges('d7000000-0000-0000-0000-0000000000a0',NULL,'2026-09-01','2026-09-02')
 WHERE student_id=pg_temp.id('dee')),'unresolved','a new school cannot claim an unlinked historical lesson');
ROLLBACK TO enabled;
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
UPDATE parent_students SET created_at='2026-08-20 09:00+08' WHERE student_id=pg_temp.id('ava');
UPDATE students SET tenant_id='d7000000-0000-0000-0000-0000000000b0' WHERE id=pg_temp.id('ava');
SELECT is((SELECT disposition FROM private.lesson_charges('d7000000-0000-0000-0000-0000000000a0',NULL,'2026-09-01','2026-09-02')
 WHERE student_id=pg_temp.id('ava')),'invoice','the original school keeps its unbilled lesson after a transfer');
SELECT is((SELECT count(*)::int FROM private.lesson_charges('d7000000-0000-0000-0000-0000000000b0',NULL,'2026-09-01','2026-09-02')
 WHERE student_id=pg_temp.id('ava')),0,'the destination does not inherit the old school charge');
UPDATE parent_students SET parent_id=pg_temp.id('P3') WHERE student_id=pg_temp.id('ava');
SELECT is((SELECT disposition FROM private.lesson_charges('d7000000-0000-0000-0000-0000000000a0',NULL,'2026-09-01','2026-09-02')
 WHERE student_id=pg_temp.id('ava')),'unresolved','a change of family still requires review after transfer');
ROLLBACK TO enabled;
SELECT pg_temp.mark('nine','2026-09-01','dee','cancelled_rain');
SELECT pg_temp.mark('nine','2026-09-01','dee','present');
INSERT INTO parent_students(parent_id,student_id,created_at) SELECT pg_temp.id('P1'),pg_temp.id('dee'),marked_at + interval '1 day' FROM attendance WHERE student_id=pg_temp.id('dee');
SELECT is(pg_temp.allocation(),'2026-09-01/D/individual','a corrected mark can be claimed at the first link');
ROLLBACK TO enabled;
SELECT pg_temp.mark('nine','2026-09-01','dee','present');
UPDATE parent_students SET student_id=pg_temp.id('dee'),created_at=(SELECT marked_at + interval '1 day' FROM attendance WHERE student_id=pg_temp.id('dee'))
 WHERE student_id=pg_temp.id('cai');
SELECT is((SELECT parent_id FROM private.mark_facts WHERE attendance_id=(SELECT id FROM attendance WHERE student_id=pg_temp.id('dee'))),
          pg_temp.id('P2'),'linking a duplicate to the roster child claims the earlier attendance');
ROLLBACK TO enabled;
SELECT pg_temp.mark('nine','2026-09-01','ava','absent');
DELETE FROM absence_decisions WHERE student_id=pg_temp.id('ava');
SELECT throws_ok($q$SELECT * FROM billing_lesson_decisions('d7000000-0000-0000-0000-0000000000a0',
 ARRAY(SELECT id FROM attendance WHERE student_id=pg_temp.id('ava')))$q$,'MK001','Could not confirm every lesson charge. Refresh and try again.','a genuinely missing decision stops billing');
ROLLBACK TO enabled;
SELECT pg_temp.mark('nine','2026-09-01','ava,ben','present');
SELECT set_config('swimsync.now', '2026-10-02 08:00+08', true);
CREATE FUNCTION pg_temp.issue(who text, price numeric) RETURNS uuid LANGUAGE sql AS $$
  SELECT invoice_id FROM create_invoice_with_items(pg_temp.id('P1'),'d7000000-0000-0000-0000-0000000000a0','2026-09',
    jsonb_build_array(jsonb_build_object('lesson_session_id',pg_temp.s('nine','2026-09-01'),'student_id',pg_temp.id(who),
      'class_title','nine','session_date','2026-09-01','amount',price,'attendance_status','present','price_class_id',pg_temp.id('nine'))))
$$;
SAVEPOINT payable;
DELETE FROM student_class_enrolments WHERE student_id IN (SELECT v FROM ids WHERE k IN ('ava','ben','cai','dee'));
SELECT throws_ok($q$SELECT pg_temp.issue('ava',35)$q$,'MK001','a mark changed after this invoice was worked out','a sibling charge cannot be omitted');
ROLLBACK TO payable;
DELETE FROM student_class_enrolments WHERE student_id IN (SELECT v FROM ids WHERE k IN ('ava','ben','cai','dee'));
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SELECT private.change_lesson_waiver('d7000000-0000-0000-0000-0000000000a0',pg_temp.s('nine','2026-09-01'),pg_temp.id('ben'),'short lesson',NULL);
SELECT throws_ok($q$SELECT pg_temp.issue('ben',35)$q$,'MK001','a mark changed after this invoice was worked out','a waived attendance cannot be invoiced');
SELECT throws_ok($q$SELECT create_invoice_with_items(pg_temp.id('P1'),'d7000000-0000-0000-0000-0000000000a0','2026-09',
  (SELECT jsonb_agg(jsonb_build_object('lesson_session_id',pg_temp.s('nine','2026-09-01'),'student_id',pg_temp.id(who),
    'class_title','nine','session_date','2026-09-01','amount',35,'attendance_status','present','price_class_id',pg_temp.id('nine')))
   FROM unnest(ARRAY['ava','ben']) who))$q$,'MK001','a mark changed after this invoice was worked out','reject an extra waived lesson even when the other items are complete');
ROLLBACK TO payable;
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SELECT private.change_lesson_waiver('d7000000-0000-0000-0000-0000000000a0',pg_temp.s('nine','2026-09-01'),pg_temp.id('ben'),'private note',NULL);
SELECT is((SELECT string_agg(disposition,',' ORDER BY student_id) FROM billing_lesson_decisions('d7000000-0000-0000-0000-0000000000a0',
 ARRAY(SELECT id FROM attendance WHERE lesson_session_id=pg_temp.s('nine','2026-09-01')))),'invoice,waived','effective decisions keep the real mark but exclude a waiver');
SELECT throws_ok($q$SELECT * FROM billing_lesson_decisions('d7000000-0000-0000-0000-0000000000b0',
 ARRAY(SELECT id FROM attendance WHERE lesson_session_id=pg_temp.s('nine','2026-09-01')))$q$,'MK001','Could not confirm every lesson charge. Refresh and try again.','a foreign school cannot produce an incomplete answer');
SELECT throws_ok($q$SELECT * FROM billing_lesson_decisions('d7000000-0000-0000-0000-0000000000a0',
 ARRAY[pg_temp.id('ava'),pg_temp.id('ava')])$q$,'22023','Request a unique batch of up to 500 marks.','duplicate request refused');
SELECT ok(NOT has_function_privilege('authenticated','billing_lesson_decisions(uuid,uuid[])','execute')
  AND NOT has_function_privilege('authenticated','seal_billing_month(uuid,text)','execute')
  AND NOT has_function_privilege('anon','seal_billing_month(uuid,text)','execute')
  AND has_function_privilege('service_role','billing_lesson_decisions(uuid,uuid[])','execute')
  AND has_function_privilege('service_role','seal_billing_month(uuid,text)','execute'),'only the invoice service can read all decisions and close');
SELECT throws_ok($q$SELECT pg_temp.issue('ava',35)$q$,'MK001','Check attendance and earlier billing before invoicing.','unmarked attendance also blocks invoice creation');
SELECT is(seal_billing_month('d7000000-0000-0000-0000-0000000000a0','2026-09'),false,'attendance incomplete');
DELETE FROM student_class_enrolments WHERE student_id IN (SELECT v FROM ids WHERE k IN ('ava','ben','cai','dee'));
SELECT throws_ok($q$SELECT pg_temp.issue('ava',25)$q$,'PR001','a class price changed after this invoice was worked out','incorrect price is rejected');
SELECT is(seal_billing_month('d7000000-0000-0000-0000-0000000000a0','2026-09'),false,'an unpaid lesson prevents the month from sealing');
SELECT isnt(pg_temp.issue('ava',35),NULL,'only the correct complete set is accepted');
SELECT is((SELECT gross_amount FROM invoices WHERE parent_id=pg_temp.id('P1')),35.00,'Ava pays 35 and Ben is waived');
SAVEPOINT late;
SELECT pg_temp.mark('nine','2026-09-08','ava','present');
SELECT is((SELECT disposition FROM billing_lesson_decisions('d7000000-0000-0000-0000-0000000000a0',
  ARRAY(SELECT id FROM attendance WHERE lesson_session_id=pg_temp.s('nine','2026-09-08')))),'reported_late','a correction after a family invoice uses individual recovery');
SELECT is(seal_billing_month('d7000000-0000-0000-0000-0000000000a0','2026-09'),true,'no second invoice is required before closing');
SELECT is((SELECT lessons::int FROM unbilled_sealed_lessons('d7000000-0000-0000-0000-0000000000a0') WHERE student_id=pg_temp.id('ava')),1,'the corrected lesson appears for audited recovery');
ROLLBACK TO late;
SELECT is(seal_billing_month('d7000000-0000-0000-0000-0000000000a0','2026-09'),true,'correct invoice permits a seal');
SELECT is(seal_billing_month('d7000000-0000-0000-0000-0000000000a0','2026-09'),true,'seal is idempotent');
SELECT is((SELECT invoices_issued::int FROM billing_periods WHERE tenant_id='d7000000-0000-0000-0000-0000000000a0' AND billing_month='2026-09'),1,'the server counted the original invoice');
ROLLBACK TO payable;
DELETE FROM student_class_enrolments WHERE student_id IN (SELECT v FROM ids WHERE k IN ('ava','ben','cai','dee'));
SELECT pg_temp.mark('nine','2026-09-01','ava,ben','cancelled_rain');
SELECT is(seal_billing_month('d7000000-0000-0000-0000-0000000000a0','2026-09'),true,'a fully marked month can have zero invoices');
SELECT is(seal_billing_month('d7000000-0000-0000-0000-0000000000a0','2026-10'),false,'cannot seal an unfinished month');
SELECT is(seal_billing_month('d7000000-0000-0000-0000-0000000000a0','2026-08'),false,'no lessons keeps a month open');
ROLLBACK TO enabled;
SELECT pg_temp.mark('nine','2026-09-01','dee','present');
INSERT INTO parent_students(parent_id,student_id,created_at) SELECT pg_temp.id('P1'),pg_temp.id('dee'),marked_at + interval '1 day' FROM attendance WHERE student_id=pg_temp.id('dee');
SELECT pg_temp.sell(1,'P1',3,'2026-08-20');
SELECT pg_temp.mark('nine','2026-09-01','dee','absent');
SELECT is(pg_temp.why('nine','2026-09-01','dee'),'dated_package','first link before later correction');
ROLLBACK TO enabled;
SELECT pg_temp.sell(1,'P1',1,'2026-08-20');
SELECT pg_temp.mark('nine','2026-09-01','ben','present');
SELECT pg_temp.mark('nine','2026-09-08','ava','absent');
UPDATE parent_students SET parent_id=pg_temp.id('P3') WHERE student_id=pg_temp.id('ben');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SELECT throws_ok($q$SELECT pg_temp.waive('ben','2026-09-01',false)$q$,'AB002','Review the original family before changing this charge.','a transfer requires separate recovery');
UPDATE parent_packages SET status='cancelled' WHERE parent_id=pg_temp.id('P1');
SELECT throws_ok($q$SELECT pg_temp.waive('ben','2026-09-01',false)$q$,'AB002','Review the original family before changing this charge.','transfer refusal survives package cancellation');
ROLLBACK TO enabled;
SELECT pg_temp.sell(1,'P1',1,'2026-08-20');
SELECT pg_temp.mark('nine','2026-09-01','ava','absent');
UPDATE parent_packages SET status='cancelled' WHERE id='d7700000-0000-0000-0000-000000000001';
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
SELECT is(pg_temp.drew('nine','2026-09-01','ava'),1,'a cancelled package retains its original deduction on correction');
ROLLBACK TO enabled;
SELECT pg_temp.sell(1,'P1',1,'2026-08-20');
SELECT pg_temp.mark('nine','2026-09-01','ava','absent');
INSERT INTO billing_periods(tenant_id,billing_month) VALUES('d7000000-0000-0000-0000-0000000000a0','2026-09');
SELECT pg_temp.sell(2,'P1',3,'2026-08-20');
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
SELECT is(pg_temp.left(1)||'/'||pg_temp.left(2),'0/1','do not replace an existing closed draw with a new purchase');
ROLLBACK TO enabled;
SELECT pg_temp.sell(1,'P1',1,'2026-08-20');
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
UPDATE students SET tenant_id='d7000000-0000-0000-0000-0000000000b0' WHERE id=pg_temp.id('ava');
SELECT pg_temp.mark('nine','2026-09-01','ava','cancelled_rain');
SELECT is(pg_temp.left(1),1,'school transfer preserves original return');
ROLLBACK TO enabled;
SELECT pg_temp.sell(1,'P1',3,'2026-08-20');
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
INSERT INTO billing_periods(tenant_id,billing_month) VALUES('d7000000-0000-0000-0000-0000000000a0','2026-09');
SELECT pg_temp.mark('nine','2026-09-01','ava','cancelled_rain');
SELECT pg_temp.mark('nine','2026-09-08','ava','absent');
SELECT is(pg_temp.why('nine','2026-09-08','ava'),'dated_package','a late mark with an available dated credit is still free');
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
SELECT is(pg_temp.left(1),0,'individual correction uses the returned credit without reopening September');
ROLLBACK TO enabled;
SELECT set_config('swimsync.now', '2026-09-01 08:00+08', true);
SELECT pg_temp.mark('eleven', '2026-09-01', 'cai', 'present');
UPDATE lesson_sessions SET start_time='18:00', end_time='18:45' WHERE id=pg_temp.s('eleven','2026-09-01');
SELECT pg_temp.mark('eleven','2026-09-01','cai','absent');
SELECT is(pg_temp.why('eleven','2026-09-01','cai'),'marked_early','first absence after a reschedule uses the actual lesson time');
ROLLBACK TO enabled;
SELECT pg_temp.sell(1,'P1',1,'2026-08-20');
SELECT pg_temp.mark('nine','2026-09-01','ben','present');
SELECT pg_temp.mark('nine','2026-09-08','ava','absent');
UPDATE parent_students SET parent_id=pg_temp.id('P3') WHERE student_id=pg_temp.id('ben');
SELECT pg_temp.mark('nine','2026-09-01','ben','absent');
SELECT is(pg_temp.why('nine','2026-09-01','ben')||'/'||pg_temp.why('nine','2026-09-08','ava'),'charged_adhoc/charged_package','a moved child releases the old family credit to the original sibling');
ROLLBACK TO enabled;
SELECT pg_temp.mark('nine','2026-09-01','dee','present');
INSERT INTO parent_students(parent_id,student_id,created_at) SELECT pg_temp.id('P1'),pg_temp.id('dee'),marked_at + interval '1 day' FROM attendance WHERE student_id = pg_temp.id('dee');
SELECT lives_ok($q$SELECT pg_temp.mark('nine','2026-09-08','ava,dee,cai','present')$q$,'a later link does not block the whole class');
ROLLBACK TO enabled;
SELECT pg_temp.sell(1,'P1',3,'2026-08-20');
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
INSERT INTO billing_periods(tenant_id,billing_month) VALUES('d7000000-0000-0000-0000-0000000000a0','2026-09');
SELECT pg_temp.mark('nine','2026-09-01','ava','absent');
SELECT is(pg_temp.why('nine','2026-09-01','ava')||'/'||pg_temp.left(1),'dated_package/1','correcting paid attendance after closure returns its dated credit');
ROLLBACK TO enabled;
SELECT set_config('swimsync.now', '2026-09-01 08:00+08', true);
SELECT pg_temp.mark('eleven', '2026-09-01', 'cai', 'absent');
SELECT pg_temp.mark('eleven', '2026-09-01', 'cai', 'present');
UPDATE lesson_sessions SET start_time = '18:00', end_time = '18:45' WHERE id = pg_temp.s('eleven', '2026-09-01');
SELECT set_config('swimsync.now', '2026-09-01 20:00+08', true);

SELECT pg_temp.mark('eleven', '2026-09-01', 'cai', 'absent');
SELECT is((SELECT to_char(deadline AT TIME ZONE 'Asia/Singapore', 'HH24:MI') FROM absence_decisions WHERE lesson_session_id = pg_temp.s('eleven', '2026-09-01')), '14:00', 'a lesson moved before it ran uses its new time');
ROLLBACK TO enabled;
SELECT pg_temp.sell(1,'P1',1,'2026-08-20');
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
SELECT pg_temp.mark('nine','2026-09-08','ben','absent');
SELECT is(pg_temp.why('nine','2026-09-08','ben'),'charged_adhoc','an uncovered sibling owes the individual rate immediately');
SELECT pg_temp.mark('nine','2026-09-01','ava','cancelled_rain');
SELECT is(pg_temp.drew('nine','2026-09-08','ben')||'/'||pg_temp.left(1),'1/0','the open sibling miss now uses the returned credit');
ROLLBACK TO enabled;
DELETE FROM absence_charge_terms;
SELECT pg_temp.sell(1,'P1',3,'2026-08-20');
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
SELECT pg_temp.mark('nine','2026-09-08','ben','present');
SELECT pg_temp.mark('nine','2026-09-01','ava','cancelled_rain');
SELECT is(pg_temp.drew('nine','2026-09-08','ben')||'/'||pg_temp.left(1),'1/0','a school without missed lesson charges redistributes the released draw');
ROLLBACK TO enabled;
SELECT pg_temp.sell(1,'P1',1,'2026-08-20');
SELECT pg_temp.mark('nine','2026-09-01','ava','absent');
SELECT pg_temp.mark('nine','2026-09-08','ben','present');
SELECT is(pg_temp.review_day('void'),'ok','the holiday was recorded');
SELECT is(pg_temp.drew('nine','2026-09-08','ben')||'/'||pg_temp.left(1),'1/0','voiding the day transfers the draw');
SELECT is(pg_temp.review_day('restore'),'ok','the open day can be restored');
SELECT is(pg_temp.drew('nine','2026-09-08','ben')||'/'||pg_temp.drew('nine','2026-09-01','ava')||'/'||pg_temp.left(1),'0/1/0','restoring gives Ava the only credit');
ROLLBACK TO enabled;
SELECT pg_temp.sell(1,'P1',1,'2026-08-20');
SELECT pg_temp.mark('nine','2026-09-01','ava','absent');
SELECT pg_temp.mark('nine','2026-09-08','ben','present');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SELECT pg_temp.waive('ava','2026-09-01',false);
SELECT is(pg_temp.drew('nine','2026-09-08','ben')||'/'||pg_temp.left(1),'1/0','Ben receives the credit released by a waiver');
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
SELECT is(pg_temp.drew('nine','2026-09-08','ben')||'/'||pg_temp.left(1),'1/0','correcting to present leaves the waiver intact');
SELECT pg_temp.waive('ava','2026-09-01',true);
SELECT is(pg_temp.drew('nine','2026-09-01','ava')||'/'||pg_temp.drew('nine','2026-09-08','ben')||'/'||pg_temp.left(1),'1/0/0','reversing intentionally restores normal lesson order');
SELECT pg_temp.waive('ava','2026-09-01',false);
SELECT is((SELECT count(*)::int FROM private.lesson_waivers WHERE student_id=pg_temp.id('ava')),2,'the prior waiver and its reversal survive a new waiver');
SELECT pg_temp.another_mark();
SELECT is((SELECT count(*)::int FROM package_applications WHERE parent_package_id='d7700000-0000-0000-0000-000000000001'),4,'unchanged save causes no extra financial entries');
ROLLBACK TO enabled;
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
INSERT INTO coach_rates(coach_id,amount,unit_minutes,effective_from) VALUES(pg_temp.id('coach'),60,60,'2026-01-01');
SELECT is((SELECT gross FROM generate_coach_payouts('d7000000-0000-0000-0000-0000000000a0','2026-09') WHERE coach_id=pg_temp.id('coach')),45.00,'the real payroll draft includes the 45-minute class');
SELECT pg_temp.waive('ava','2026-09-01',false);
SELECT ok(session_pays_coach(pg_temp.s('nine','2026-09-01')),'waiving the fee keeps the lesson payable to the coach');
SELECT is((SELECT gross FROM generate_coach_payouts('d7000000-0000-0000-0000-0000000000a0','2026-09') WHERE coach_id=pg_temp.id('coach')),45.00,'waiving changes no draft pay');
UPDATE coach_payouts SET status='paid' WHERE coach_id=pg_temp.id('coach') AND period_month='2026-09';
SELECT pg_temp.waive('ava','2026-09-01',true);
SELECT is(pg_temp.allocation(),'2026-09-01/A/individual','reversal without a package restores individual billing');
SELECT pg_temp.waive('ava','2026-09-01',false);
SELECT is((SELECT gross FROM generate_coach_payouts('d7000000-0000-0000-0000-0000000000a0','2026-10') WHERE coach_id=pg_temp.id('coach')),0.00,'no adjustment to paid wages after changing a waiver');
SELECT is((SELECT count(*)::int FROM audit_log WHERE action IN ('lesson_waived','lesson_waiver_reversed') AND entity_id=pg_temp.s('nine','2026-09-01')),3,'each waiver and reversal records the actor');
SELECT throws_ok($q$SELECT pg_temp.waive('ava','2026-09-01',false)$q$,'AB002','This lesson is no longer charged.','duplicate waiver refused');
SELECT throws_ok($q$SELECT private.change_lesson_waiver('d7000000-0000-0000-0000-0000000000a0',pg_temp.s('nine','2026-09-01'),pg_temp.id('ava'),'reversal',
  (SELECT id FROM private.lesson_waivers WHERE student_id=pg_temp.id('ava') AND reversed_at IS NOT NULL))$q$,'AB002','Reload the waiver.','cannot reverse the wrong waiver');
ROLLBACK TO enabled;
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
SELECT pg_temp.mark('nine','2026-09-08','ava','absent');
SELECT pg_temp.sell(1,'P1',2,'2026-09-01');
SELECT is(pg_temp.left(1),3,'activation pays earlier eligible attendance and missed lessons');
SELECT is(pg_temp.why('nine','2026-09-08','ava'),'charged_package','the earlier absence is actually paid');
ROLLBACK TO enabled;
SELECT pg_temp.sell(1,'P1',4,'2026-08-31');
SELECT pg_temp.mark('nine','2026-09-08','ava','present');
SELECT pg_temp.mark('nine','2026-09-15','ava','absent');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SELECT pg_temp.confirm_review('extend','{"package":"d7700000-0000-0000-0000-000000000001","seen_end":"2026-09-07","end":"2026-09-30"}');
SELECT is(pg_temp.left(1),4,'extension pays the open attendance');
SELECT is(pg_temp.why('nine','2026-09-15','ava'),'dated_package','extended coverage makes this absence free');
ROLLBACK TO enabled;
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
SELECT is(pg_temp.review_day('void'),'ok','void before closing');
INSERT INTO billing_periods(tenant_id,billing_month) VALUES ('d7000000-0000-0000-0000-0000000000a0','2026-09');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SELECT throws_ok($q$SELECT pg_temp.review_day('restore')$q$,'HD004','This day includes billed or settled lessons. Review the lessons individually.','a closed day stays void');
SELECT is((SELECT status::text FROM attendance WHERE lesson_session_id=pg_temp.s('nine','2026-09-01') AND student_id=pg_temp.id('ava')),'holiday','refusal changes no mark');
ROLLBACK TO enabled;
INSERT INTO package_products (id,tenant_id,name,category_id,lesson_count,rate_per_lesson,validity_weeks,no_expiry)
VALUES ('d7600000-0000-0000-0000-000000000005','d7000000-0000-0000-0000-0000000000a0','Private',pg_temp.id('priv'),5,30,20,false);
SELECT pg_temp.sell(1,'P1',3,'2026-08-20');
SELECT pg_temp.sell(2,'P1',5,'2026-08-20');
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
SELECT pg_temp.mark('nine','2026-09-01','ava','cancelled_rain');
UPDATE classes SET category_id=pg_temp.id('priv') WHERE id=pg_temp.id('nine');
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
SELECT is((SELECT paid = held FROM private.allocate_open_lessons('d7000000-0000-0000-0000-0000000000a0',ARRAY[pg_temp.id('ava')],'[]')),true,'conflicting historical class after correction');
ROLLBACK TO enabled;
ROLLBACK TO allocation;
SELECT pg_temp.sell(1,'P1',1,'2026-08-20');
SELECT pg_temp.mark('nine','2026-09-01','ava','absent');
SELECT is(pg_temp.undo('nine','2026-09-01','ava'),'ok ','miss waived before the package correction');
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
SELECT is(pg_temp.drew('nine','2026-09-01','ava'),1,'the legacy attendance correction used one credit');
SAVEPOINT before_seal;
INSERT INTO billing_periods(tenant_id,billing_month) VALUES('d7000000-0000-0000-0000-0000000000a0','2026-09');
SELECT throws_ok('INSERT INTO private.billing_release VALUES(true)','BW002',
  'Review protected package deductions for old waivers before enabling lesson billing.','a closed deduction cannot become a waiver');
ROLLBACK TO before_seal;
INSERT INTO private.billing_release VALUES(true);
SELECT private.redistribute_open_lessons('d7000000-0000-0000-0000-0000000000a0',ARRAY[pg_temp.id('ava'),pg_temp.id('ben')]);
SELECT is(pg_temp.drew('nine','2026-09-01','ava'),0,'the same waiver on an open lesson releases the draw');
SELECT is(pg_temp.left(1),1,'the open credit returns exactly once');
ROLLBACK TO allocation;
SELECT pg_temp.mark('nine','2026-09-01','ava','absent');
SAVEPOINT legacy_miss;
SELECT set_config('swimsync.now', '2026-10-02 10:00+08', true);
SELECT invoice_id FROM create_invoice_with_items(pg_temp.id('P1'),'d7000000-0000-0000-0000-0000000000a0','2026-09',
  jsonb_build_array(jsonb_build_object('lesson_session_id',pg_temp.s('nine','2026-09-01'),'student_id',pg_temp.id('ava'),
    'class_title','nine','session_date','2026-09-01','amount',35,'attendance_status','absent','price_class_id',pg_temp.id('nine'))));
SELECT is(pg_temp.undo('nine','2026-09-01','ava'),'ok ','a billed absence is waived');
SELECT is((SELECT amount FROM credit_notes WHERE parent_id=pg_temp.id('P1') AND status='available'),35.00,'the waiver already credited the invoice');
INSERT INTO private.billing_release VALUES(true);
SELECT pg_temp.mark('nine','2026-09-01','ava','cancelled_rain');
SELECT pg_temp.mark('nine','2026-09-01','ava','absent');
SELECT is(pg_temp.why('nine','2026-09-01','ava'),'undone','import preserves the credited waiver across rain');
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
SELECT is((SELECT amount FROM credit_notes WHERE parent_id=pg_temp.id('P1') AND status='available'),35.00,'the credited waiver still applies after correction');
ROLLBACK TO legacy_miss;
SELECT is(pg_temp.undo('nine','2026-09-01','ava'),'ok ','undo recorded before changeover');
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
SAVEPOINT previously_waived;
SELECT set_config('swimsync.now', '2026-10-02 10:00+08', true);
SELECT invoice_id FROM create_invoice_with_items(pg_temp.id('P1'),'d7000000-0000-0000-0000-0000000000a0','2026-09',
  jsonb_build_array(jsonb_build_object('lesson_session_id',pg_temp.s('nine','2026-09-01'),'student_id',pg_temp.id('ava'),
    'class_title','nine','session_date','2026-09-01','amount',35,'attendance_status','present','price_class_id',pg_temp.id('nine'))));
SELECT throws_ok('INSERT INTO private.billing_release VALUES(true)','BW001',
  'Review invoiced corrections to old waivers before enabling lesson billing.','old undo conflicts with the later billed correction');
SELECT pg_temp.mark('nine','2026-09-01','ava','cancelled_rain');
SELECT is((SELECT sum(amount) FROM credit_notes WHERE parent_id=pg_temp.id('P1') AND status='available'),35.00,'marking rain issues credit for the billed correction');
SELECT throws_ok('INSERT INTO private.billing_release VALUES(true)','BW001',
  'Review invoiced corrections to old waivers before enabling lesson billing.','a rain credit cannot establish the purpose of the old waiver');
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
SELECT is((SELECT status::text FROM credit_notes WHERE parent_id=pg_temp.id('P1')),'reversed','correcting the rain mark reverses that credit');
SELECT pg_temp.mark('nine','2026-09-01','ava','absent');
SELECT is(pg_temp.why('nine','2026-09-01','ava'),'undone','a subsequent absence can revive the old decision');
SELECT throws_ok('INSERT INTO private.billing_release VALUES(true)','BW001',
  'Review invoiced corrections to old waivers before enabling lesson billing.','the original invoice is evidence even after another absence');
ROLLBACK TO previously_waived;
INSERT INTO private.billing_release VALUES(true);
SELECT is(pg_temp.allocation(),'2026-09-01/A/undone','old waiver survives correction before import');
SELECT is((SELECT count(*)::int FROM private.lesson_waivers WHERE student_id=pg_temp.id('ava')),1,'imported once with original evidence');
ROLLBACK TO allocation;
SELECT pg_temp.sell(1,'P1',1,'2026-08-20');
SELECT pg_temp.mark('nine','2026-09-01','ava','absent');
SELECT pg_temp.mark('nine','2026-09-08','ava','absent');
SELECT is(pg_temp.allocation(),'2026-09-01/A/charged_package,2026-09-08/A/charged_adhoc','first uncovered miss costs the individual rate');
SELECT is(pg_temp.undo('nine','2026-09-01','ava'),'ok ','waiver actually accepted');
SELECT is(pg_temp.allocation(),'2026-09-01/A/undone,2026-09-08/A/charged_package','the next miss uses the released credit');
SELECT is(pg_temp.left(1),1,'preview alone does not write the new deduction');
ROLLBACK TO allocation;
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
SELECT pg_temp.mark('nine','2026-09-08','ava','absent');
SELECT pg_temp.sell(1,'P1',2,'2026-09-01');
SELECT is(pg_temp.allocation(),'2026-09-01/A/paid,2026-09-08/A/charged_package','a backdated package covers earlier eligible marks');
ROLLBACK TO allocation;
SELECT pg_temp.sell(1,'P1',1,'2026-08-20');
SELECT pg_temp.mark('nine','2026-09-01','ava','absent');
SELECT pg_temp.mark('nine','2026-09-01','ben','present');
SELECT is(pg_temp.allocation(),'2026-09-01/A/charged_adhoc,2026-09-01/B/paid','attendance wins a tie and the missed lesson is charged separately');
INSERT INTO billing_periods(tenant_id,billing_month) VALUES ('d7000000-0000-0000-0000-0000000000a0','2026-09');
SELECT is(pg_temp.allocation(),NULL,'closed lessons cannot enter reallocation');
ROLLBACK TO allocation;
SELECT pg_temp.sell(1,'P1',4,'2026-08-31');
SELECT pg_temp.mark('nine','2026-09-08','ava','present');
SELECT pg_temp.mark('nine','2026-09-15','ava','absent');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SELECT extend_package_to('d7700000-0000-0000-0000-000000000001','2026-09-07','2026-09-30');
SELECT is(pg_temp.allocation(),'2026-09-08/A/paid,2026-09-15/A/dated_package','extended validity covers attendance and exempts the later absence');
ROLLBACK TO allocation;
DELETE FROM absence_charge_terms;
SELECT pg_temp.sell(1,'P1',3,'2026-08-20');
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
SELECT pg_temp.mark('nine','2026-09-08','ava','present');
SELECT pg_temp.mark('nine','2026-09-01','ava','cancelled_rain');
SELECT is(pg_temp.allocation(),'2026-09-08/A/paid','schools that never charged redistribute the same way');
ROLLBACK TO allocation;
SELECT pg_temp.sell(1,'P1',1,'2026-08-20');
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
SELECT pg_temp.mark('nine','2026-09-08','ava','present');
INSERT INTO private.lesson_waivers(tenant_id,student_id,lesson_session_id,granted_by,granted_at,reason)
VALUES ('d7000000-0000-0000-0000-0000000000a0',pg_temp.id('ava'),pg_temp.s('nine','2026-09-01'),'d7100000-0000-0000-0000-0000000000a1',app_now(),'shortened lesson');
SELECT is(pg_temp.allocation(),'2026-09-01/A/undone,2026-09-08/A/paid','an attended waiver releases its draw but preserves attendance');
SELECT is((SELECT count(*)::int FROM private.allocate_open_lessons('d7000000-0000-0000-0000-0000000000a0',ARRAY[pg_temp.id('ava')],jsonb_build_array(
  jsonb_build_object('n',1,'student_id',pg_temp.id('ava'),'starts_at','2026-09-02 09:00+08','category_id',pg_temp.id('group'),'missed',true),
  jsonb_build_object('n',2,'student_id',pg_temp.id('ava'),'starts_at','2026-09-03 09:00+08','category_id',pg_temp.id('group'),'missed',true)))
  WHERE asked IS NOT NULL AND reason='charged_package'),2,'each hypothetical miss sees the same available credit');
INSERT INTO invoices (parent_id, tenant_id, billing_month, gross_amount, package_applied, credit_applied, net_amount, status)
VALUES (pg_temp.id('P1'),'d7000000-0000-0000-0000-0000000000a0','2026-09',35,0,0,35,'outstanding');
SELECT is(pg_temp.allocation(),NULL,'a family invoice closes that family even before the school closes the month');
ROLLBACK TO allocation;
SELECT pg_temp.sell(1,'P1',4,'2026-08-27');
SELECT set_config('swimsync.now', '2026-09-01 20:00+08', true);
SELECT pg_temp.mark('nine','2026-09-01','ava','absent');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SELECT set_package_end_date_removed('d7700000-0000-0000-0000-000000000001',true);
SELECT set_config('swimsync.now', '2026-09-08 20:00+08', true);
SELECT pg_temp.mark('nine','2026-09-08','ava','absent');
SELECT is(pg_temp.allocation(),'2026-09-01/A/dated_package,2026-09-08/A/charged_package','historical conversion respects the original expiry policy on both dates');
SELECT set_package_end_date_removed('d7700000-0000-0000-0000-000000000001',false);
SELECT is(pg_temp.allocation(),'2026-09-01/A/dated_package,2026-09-08/A/charged_package','past undated coverage survives a prior conversion back to dated');
ROLLBACK TO allocation;
SELECT pg_temp.notice('nine','2026-09-01','ava','2026-09-01 04:00+08');
SELECT pg_temp.mark('nine','2026-09-01','ava','absent');
INSERT INTO private.lesson_waivers(tenant_id,student_id,lesson_session_id,granted_by,granted_at,reason,reversed_at,reversed_by,reversal_reason)
VALUES ('d7000000-0000-0000-0000-0000000000a0',pg_temp.id('ava'),pg_temp.s('nine','2026-09-01'),'d7100000-0000-0000-0000-0000000000a1',app_now(),'late start',app_now(),'d7100000-0000-0000-0000-0000000000a1','notice found');
SELECT is(pg_temp.allocation(),'2026-09-01/A/notice_in_time','reversing a waiver does not override notice');
UPDATE absence_decisions SET reason = 'undone', undone_at = app_now(), undone_by = 'd7100000-0000-0000-0000-0000000000a1', undone_reason = 'late start';
SELECT is(pg_temp.allocation(),'2026-09-01/A/notice_in_time','legacy waiver reversal recovers the underlying notice');
ROLLBACK TO allocation;
SELECT pg_temp.sell(1,'P1',1,'2026-08-20');
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
INSERT INTO student_settlements (tenant_id, student_id, settled_through, kind, amount, recorded_by)
VALUES ('d7000000-0000-0000-0000-0000000000a0', pg_temp.id('ava'), '2026-09-08', 'paid_outside', 50, 'd7100000-0000-0000-0000-0000000000a1');
SELECT pg_temp.mark('nine','2026-09-08','ava','present');
SELECT pg_temp.mark('nine','2026-09-15','ava','present');
SELECT is((SELECT count(*)::int FROM private.settlement_lessons WHERE lesson_session_id = pg_temp.s('nine','2026-09-01')),1,'settlement records the package-funded lesson');
SELECT is(pg_temp.allocation(),'2026-09-15/A/individual','settled draw stays spent and later mark inside the cutoff stays out of redistribution');
SELECT pg_temp.mark('nine','2026-09-01','ava','absent');
SELECT is((SELECT count(*)::int FROM package_applications WHERE student_id = pg_temp.id('ava') AND reversed_at IS NOT NULL),1,'the actual correction returned one credit');
SELECT is(pg_temp.allocation(),'2026-09-15/A/paid','only the open lesson can use the returned credit');
ROLLBACK TO allocation;
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
UPDATE parent_students SET parent_id = pg_temp.id('P2') WHERE student_id = pg_temp.id('ava');
SELECT is(pg_temp.allocation(),NULL,'a historical mark stays out of a different family even when no package was used');
DELETE FROM private.mark_facts WHERE attendance_id IN (SELECT id FROM attendance WHERE student_id = pg_temp.id('ava'));
UPDATE parent_students SET created_at = (SELECT max(marked_at) FROM attendance) + interval '1 day' WHERE student_id = pg_temp.id('ava');
SELECT is(pg_temp.allocation(),NULL,'a new parent link cannot claim a pre-link mark missing its original family');
ROLLBACK TO allocation;
SELECT pg_temp.sell(1,'P1',4,'2026-08-27');
SELECT set_config('swimsync.now', '2026-09-08 20:00+08', true);
SELECT pg_temp.mark('nine','2026-09-08','ava','present');
SELECT set_config('swimsync.now', '2026-09-10 20:00+08', true);
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SELECT set_package_end_date_removed('d7700000-0000-0000-0000-000000000001',true);
SELECT is(pg_temp.check_marked(1),1,'converted package already covers this attendance');
SELECT is(pg_temp.allocation(),'2026-09-08/A/paid','prior conversion preserves attendance paid after the old expiry');
ROLLBACK TO allocation;
SELECT set_config('swimsync.now', '2026-09-01 05:00+08', true);
SELECT pg_temp.mark('nine','2026-09-01','ava','absent');
SELECT set_config('swimsync.now', '2026-09-01 12:00+08', true);
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
INSERT INTO student_settlements (tenant_id, student_id, settled_through, kind, amount, recorded_by)
VALUES ('d7000000-0000-0000-0000-0000000000a0', pg_temp.id('ava'), '2026-09-01', 'paid_outside', 35, 'd7100000-0000-0000-0000-0000000000a1');
SELECT pg_temp.mark('nine','2026-09-01','ava','absent');
SELECT is(pg_temp.why('nine','2026-09-01','ava'),'settled_outside','settlement currently masks the timely mark');
UPDATE student_settlements SET reversed_at = recorded_at, reversed_by = 'd7100000-0000-0000-0000-0000000000a1' WHERE student_id = pg_temp.id('ava');
SELECT is(pg_temp.allocation(),'2026-09-01/A/marked_early','reversal preserves a first mark exactly on the deadline');
ROLLBACK TO allocation;
SELECT pg_temp.sell(1,'P1',1,'2026-08-20');
SELECT pg_temp.mark('eleven','2026-09-01','ben','present');
SELECT pg_temp.mark('nine','2026-09-01','ava','absent');
SELECT is((SELECT string_agg(coalesce(reason,'individual'),',' ORDER BY student) FROM private.allocate_open_lessons(
  'd7000000-0000-0000-0000-0000000000a0',ARRAY[pg_temp.id('ben')],'[]')),'charged_package,individual','selecting Ben includes his earlier sibling');
SELECT is((SELECT count(*)::int FROM private.allocate_open_lessons('d7000000-0000-0000-0000-0000000000b0',ARRAY[pg_temp.id('ben')],'[]')),0,'cannot use another school');
ROLLBACK TO allocation;
SELECT pg_temp.mark('nine','2026-09-01','dee','present');
INSERT INTO parent_students(parent_id,student_id) VALUES(pg_temp.id('P1'),pg_temp.id('dee'));
SELECT pg_temp.sell(1,'P1',1,'2026-08-20');
SELECT is((SELECT paid FROM private.allocate_open_lessons('d7000000-0000-0000-0000-0000000000a0',ARRAY[pg_temp.id('dee')],'[]')),
          'd7700000-0000-0000-0000-000000000001'::uuid,'attendance linked within the original transaction is eligible');
ROLLBACK TO allocation;
SELECT pg_temp.sell(1,'P1',4,'2026-08-27');
SELECT set_config('swimsync.now', '2026-09-01 20:00+08', true);
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SELECT set_package_end_date_removed('d7700000-0000-0000-0000-000000000001',true);
SELECT set_config('swimsync.now', '2026-09-08 20:00+08', true);
SELECT pg_temp.mark('nine','2026-09-08','ava','present');
SELECT set_package_end_date_removed('d7700000-0000-0000-0000-000000000001',false);
SELECT is(pg_temp.drew('nine','2026-09-08','ava'),1,'attendance kept its draw after restoring expiry');
SELECT is(pg_temp.allocation(),'2026-09-08/A/paid','restoring expiry preserves the existing attendance draw');
SELECT package_return_for(pg_temp.s('nine','2026-09-08'),pg_temp.id('ava'));
SELECT is(pg_temp.allocation(),'2026-09-08/A/paid','historic eligibility after displacement');
ROLLBACK TO allocation;
SELECT pg_temp.mark('nine','2026-09-08','dee','present');
INSERT INTO parent_students(parent_id,student_id,created_at) SELECT pg_temp.id('P1'),pg_temp.id('dee'),marked_at + interval '1 day' FROM attendance WHERE student_id = pg_temp.id('dee');
SELECT pg_temp.sell(1,'P1',1,'2026-08-20');
SELECT is(pg_temp.check_marked(1),1,'link followed by draw');
SELECT package_return_for(pg_temp.s('nine','2026-09-08'),pg_temp.id('dee'));
SELECT is((SELECT paid FROM private.allocate_open_lessons('d7000000-0000-0000-0000-0000000000a0',ARRAY[pg_temp.id('dee')],'[]')),
          'd7700000-0000-0000-0000-000000000001'::uuid,'displaced draw stays eligible for the same family');
ROLLBACK TO allocation;
DELETE FROM absence_charge_terms;
SELECT pg_temp.mark('nine','2026-09-01','dee','present');
INSERT INTO parent_students(parent_id,student_id,created_at)
SELECT pg_temp.id('P1'),pg_temp.id('dee'),marked_at + interval '1 day' FROM attendance WHERE student_id = pg_temp.id('dee');
SELECT pg_temp.sell(1,'P1',3,'2026-08-20');
SELECT is((SELECT review_family FROM private.open_lesson_marks('d7000000-0000-0000-0000-0000000000a0',ARRAY[pg_temp.id('dee')])),
          true,'flag uncertain ownership instead of guessing who should get an older lesson');
ROLLBACK TO allocation;
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
DELETE FROM parent_students WHERE student_id=pg_temp.id('ava');
INSERT INTO parent_students(parent_id,student_id,created_at)
SELECT pg_temp.id('P2'),pg_temp.id('ava'),marked_at + interval '1 day' FROM attendance WHERE student_id = pg_temp.id('ava');
SELECT pg_temp.mark('nine','2026-09-01','ava','absent');
SELECT is(pg_temp.allocation(),NULL,'correction after family changed');
ROLLBACK TO allocation;
SELECT pg_temp.sell(1,'P1',4,'2026-08-31');
UPDATE parent_packages SET holiday_extension_days=1,expires_on='2026-09-08' WHERE parent_id=pg_temp.id('P1');
SELECT pg_temp.mark('nine','2026-09-08','ava','present');
SELECT is(pg_temp.drew('nine','2026-09-08','ava'),1,'used holiday extension');
UPDATE parent_packages SET holiday_extension_days=0,expires_on='2026-09-07' WHERE parent_id=pg_temp.id('P1');
SELECT is(pg_temp.allocation(),'2026-09-08/A/individual','removed holiday extension');
ROLLBACK TO allocation;
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
DELETE FROM parent_students WHERE student_id=pg_temp.id('ava');
SELECT pg_temp.mark('nine','2026-09-01','ava','absent');
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
INSERT INTO parent_students(parent_id,student_id,created_at)
SELECT pg_temp.id('P2'),pg_temp.id('ava'),marked_at + interval '1 day' FROM attendance WHERE student_id = pg_temp.id('ava');
SELECT pg_temp.sell(1,'P2',3,'2026-08-20');
SELECT is(pg_temp.allocation(),NULL,'unlinked correction');
ROLLBACK TO allocation;
DELETE FROM absence_charge_terms;
SELECT pg_temp.sell(1,'P1',3,'2026-08-20');
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
UPDATE classes SET category_id=pg_temp.id('priv') WHERE id=pg_temp.id('nine');
SELECT is(pg_temp.allocation(),'2026-09-01/A/paid','keep existing category when class changed');
ROLLBACK TO allocation;
SELECT pg_temp.mark('nine','2026-09-01','dee','present');
INSERT INTO parent_students(parent_id,student_id,created_at) SELECT pg_temp.id('P1'),pg_temp.id('dee'),marked_at + interval '1 day' FROM attendance WHERE student_id = pg_temp.id('dee');
SELECT pg_temp.mark('nine','2026-09-01','dee','absent');
SELECT pg_temp.mark('nine','2026-09-01','dee','present');
SELECT pg_temp.sell(1,'P1',3,'2026-08-20');
SELECT is((SELECT review_family FROM private.open_lesson_marks('d7000000-0000-0000-0000-0000000000a0',ARRAY[pg_temp.id('dee')])),
          true,'a later link still needs review after correction');
ROLLBACK TO allocation;
INSERT INTO makeup_bookings (tenant_id, student_id, class_id, session_date, category_id, home_class_id, booked_by)
VALUES ('d7000000-0000-0000-0000-0000000000a0', pg_temp.id('ava'), pg_temp.id('private'), '2026-09-08', pg_temp.id('group'), pg_temp.id('nine'), 'd7100000-0000-0000-0000-0000000000a1');
SELECT pg_temp.sell(1, 'P1', 2, '2026-08-20'), pg_temp.mark('private', '2026-09-08', 'ava,ben', 'absent');
SELECT is(pg_temp.allocation(),'2026-09-08/A/charged_package,2026-09-08/B/charged_adhoc','make-up uses the home class category');
ROLLBACK TO allocation;
INSERT INTO trial_bookings (tenant_id, student_id, class_id, session_date, category_id, booked_by) VALUES ('d7000000-0000-0000-0000-0000000000a0', pg_temp.id('ava'), pg_temp.id('nine'), '2026-09-01', pg_temp.id('group'), 'd7100000-0000-0000-0000-0000000000a1');
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent'), pg_temp.mark('nine', '2026-09-01', 'ava', 'absent');
SELECT is(pg_temp.allocation(),'2026-09-01/A/trial,2026-09-08/A/charged_package','a trial miss leaves the credit available');
ROLLBACK TO allocation;
SELECT pg_temp.sell(1,'P1',3,'2026-08-20');
SELECT pg_temp.mark('nine','2026-09-01','ben','present');
INSERT INTO package_products (id, tenant_id, name, category_id, lesson_count, rate_per_lesson, validity_weeks, no_expiry, single_child)
VALUES ('d7600000-0000-0000-0000-000000000009', 'd7000000-0000-0000-0000-0000000000a0', 'One child', pg_temp.id('group'), 1, 30.00, 20, true, true);
INSERT INTO parent_packages(id,tenant_id,parent_id,student_id,product_id,status,start_date,confirmed_at)
VALUES ('d7700000-0000-0000-0000-000000000002','d7000000-0000-0000-0000-0000000000a0',pg_temp.id('P1'),pg_temp.id('ava'),
        'd7600000-0000-0000-0000-000000000009','active','2026-08-21','2026-08-21 00:00+08');
SELECT pg_temp.mark('nine','2026-09-01','ben','cancelled_rain');
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
SELECT is((SELECT paid FROM private.allocate_open_lessons('d7000000-0000-0000-0000-0000000000a0',ARRAY[pg_temp.id('ava')],'[]')),
          'd7700000-0000-0000-0000-000000000002'::uuid,'child package precedes a shared one with an earlier expiry');
ROLLBACK TO allocation;
SELECT pg_temp.sell(1,'P1',3,'2026-08-20');
SELECT pg_temp.sell(2,'P1',4,'2026-08-31');
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
SELECT is((SELECT paid FROM private.allocate_open_lessons('d7000000-0000-0000-0000-0000000000a0',ARRAY[pg_temp.id('ava')],'[]')),
          'd7700000-0000-0000-0000-000000000002'::uuid,'earliest expiry wins within shared coverage');
ROLLBACK TO allocation;
SELECT pg_temp.mark('nine','2026-09-01','dee','absent');
INSERT INTO parent_students(parent_id,student_id) VALUES(pg_temp.id('P1'),pg_temp.id('dee'));
SELECT is(pg_temp.allocation(),'2026-09-01/D/no_parent','a miss while unclaimed never becomes a charge');
ROLLBACK TO allocation;
SELECT pg_temp.mark('nine','2026-09-01','ava','present');
INSERT INTO parent_packages(tenant_id,parent_id,product_id,status,start_date,carried_over_start,carried_over_lessons)
VALUES ('d7000000-0000-0000-0000-0000000000a0',pg_temp.id('P1'),'d7600000-0000-0000-0000-000000000002','active','2026-08-30','2026-08-30',2);
SELECT pg_temp.mark('nine','2026-09-29','ava','present');
SELECT is(pg_temp.allocation(),'2026-09-01/A/individual,2026-09-29/A/paid','carried-over lessons start on the date brought in');
ROLLBACK TO returned;

SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20'), pg_temp.sell(2, 'P1', 2, '2026-08-21');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
SELECT is(pg_temp.undo('nine', '2026-09-01', 'ava') || pg_temp.paid('nine', '2026-09-08', 'ava') || '/' || pg_temp.left(1) || pg_temp.left(2), 'ok charged_package 2/14', 'undoing the first miss leaves the next one on its own package');
SELECT pg_temp.another_mark();
SELECT is(pg_temp.paid('nine', '2026-09-08', 'ava') || '/' || pg_temp.left(1) || pg_temp.left(2), 'charged_package 2/14', 'and so does the next save');

ROLLBACK TO returned;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'present'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
SELECT is(pg_temp.paid('nine', '2026-09-08', 'ava'), 'package_ended', 'the lesson went to the earlier Present');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'cancelled_rain');
SELECT is(pg_temp.paid('nine', '2026-09-08', 'ava') || '/' || pg_temp.left(1), 'charged_package 1/0', 'a corrected mark frees it for the later miss, as if marked that way first');

ROLLBACK TO returned;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'present'), pg_temp.mark('eleven', '2026-09-01', 'ava', 'present');
SELECT pg_temp.mark('nine', '2026-09-08', 'ava', 'absent'), pg_temp.mark('nine', '2026-09-15', 'ava', 'absent');
SELECT is(pg_temp.paid('nine', '2026-09-08', 'ava') || '/' || pg_temp.paid('nine', '2026-09-15', 'ava'), 'charged_adhoc/charged_adhoc', 'both misses are billed after a lesson paid ad-hoc');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'cancelled_rain'), pg_temp.mark('eleven', '2026-09-01', 'ava', 'cancelled_rain');
SELECT is(pg_temp.paid('nine', '2026-09-08', 'ava') || '/' || pg_temp.paid('nine', '2026-09-15', 'ava') || '/' || pg_temp.left(1), 'charged_package 1/package_ended/0', 'two corrected marks give what marking from scratch gives');

ROLLBACK TO returned;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent'), pg_temp.mark('eleven', '2026-09-01', 'ava', 'present'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
SELECT is(pg_temp.undo('nine', '2026-09-01', 'ava') || pg_temp.paid('nine', '2026-09-08', 'ava'), 'ok charged_adhoc', 'a billed miss stays billed after an undo');
SELECT is(pg_temp.day_off('mark_day_holiday', '2026-09-08') || pg_temp.day_off('restore_day_holiday', '2026-09-08') || pg_temp.paid('nine', '2026-09-08', 'ava') || '/' || pg_temp.left(1), 'okokcharged_adhoc/1', 'and after its day is voided and restored');

ROLLBACK TO returned;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
SELECT is(pg_temp.day_off('mark_day_holiday', '2026-09-01') || pg_temp.paid('nine', '2026-09-08', 'ava') || '/' || pg_temp.left(1), 'okpackage_ended/1', 'a voided day gives its lesson back to the family, not to the later miss');
SELECT is(pg_temp.day_off('restore_day_holiday', '2026-09-01') || pg_temp.paid('nine', '2026-09-01', 'ava') || '/' || pg_temp.paid('nine', '2026-09-08', 'ava') || '/' || pg_temp.left(1), 'okcharged_package 1/package_ended/0', 'and restoring it puts both back');

ROLLBACK TO returned;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
SELECT is(left(pg_temp.try('d7100000-0000-0000-0000-0000000000a1', format('SELECT record_absence_message(%L, %L, ''2026-09-01'', ''2026-08-31 20:00+08'', ''told us'')', pg_temp.id('ava'), pg_temp.id('nine'))), 2)
  || pg_temp.paid('nine', '2026-09-01', 'ava') || '/' || pg_temp.paid('nine', '2026-09-08', 'ava') || '/' || pg_temp.left(1), 'oknotice_in_time/package_ended/1', 'a message recorded late gives the lesson back to the family, not to the later miss');
SELECT pg_temp.another_mark();
SELECT is(pg_temp.paid('nine', '2026-09-08', 'ava') || '/' || pg_temp.left(1), 'package_ended/1', 'and the next save leaves it there');

ROLLBACK TO returned;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
SELECT is(pg_temp.undo('nine', '2026-09-01', 'ava'), 'ok ', 'the first miss is undone');
SELECT pg_temp.mark('nine', '2026-09-15', 'ava', 'absent');
SELECT is(pg_temp.paid('nine', '2026-09-15', 'ava'), 'charged_package 1', 'a new miss uses the returned lesson');
SELECT pg_temp.another_mark();
SELECT is(pg_temp.paid('nine', '2026-09-08', 'ava') || '/' || pg_temp.paid('nine', '2026-09-15', 'ava'), 'package_ended/charged_package 1', 'and an earlier decided miss never takes it away');

ROLLBACK TO returned;
SELECT pg_temp.sell(2, 'P1', 2, '2026-08-20');
SELECT pg_temp.mark('nine', d::date, 'ava', 'absent') FROM generate_series('2026-09-01'::date, '2026-09-15', '7 days') d;
SELECT pg_temp.mark('eleven', '2026-09-01', 'ava,ben', 'present');
SELECT pg_temp.mark('nine', '2026-09-22', 'ava,ben', 'absent');
SELECT is(pg_temp.paid('nine', '2026-09-22', 'ava') || '/' || pg_temp.paid('nine', '2026-09-22', 'ben'), 'package_ended/package_ended', 'five lessons used, two later misses');
SELECT is(pg_temp.undo('nine', '2026-09-01', 'ava'), 'ok ', 'one is returned');
SELECT pg_temp.mark('eleven', '2026-09-01', 'ben', 'cancelled_rain');
SELECT is(pg_temp.paid('nine', '2026-09-22', 'ava') || '/' || pg_temp.paid('nine', '2026-09-22', 'ben') || '/' || pg_temp.left(2), 'charged_package 2/package_ended/1', 'one corrected mark pays for one miss, and the returned lesson stays');

ROLLBACK TO returned;
SELECT pg_temp.sell(2, 'P1', 2, '2026-08-20');
SELECT pg_temp.mark('nine', d::date, 'ava', 'absent') FROM generate_series('2026-09-01'::date, '2026-09-15', '7 days') d;
SELECT pg_temp.mark('eleven', '2026-09-01', 'ava,ben', 'present');
SELECT pg_temp.mark('nine', '2026-09-22', 'ava', 'absent');
SELECT is(pg_temp.undo('nine', '2026-09-01', 'ava'), 'ok ', 'one of five is returned');
SELECT pg_temp.mark('eleven', '2026-09-01', 'ben', 'absent');
SELECT is(pg_temp.paid('eleven', '2026-09-01', 'ben') || '/' || pg_temp.paid('nine', '2026-09-22', 'ava') || '/' || pg_temp.left(2), 'charged_package 2/package_ended/1', 'a Present corrected to a charged miss keeps its own lesson');

ROLLBACK TO returned;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20'), pg_temp.sell(2, 'P1', 2, '2026-08-21');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'present'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
SELECT is(pg_temp.paid('nine', '2026-09-08', 'ava'), 'charged_package 2', 'the second package pays while the first is used up');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'cancelled_rain');
SELECT is(pg_temp.paid('nine', '2026-09-08', 'ava') || '/' || pg_temp.left(1) || pg_temp.left(2), 'charged_package 1/05', 'a corrected mark puts the miss back on the first package');

ROLLBACK TO returned;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20'), pg_temp.sell(2, 'P1', 1, '2026-08-21');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'present'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent'), pg_temp.mark('nine', '2026-09-15', 'ava', 'absent');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'cancelled_rain');
SELECT is(pg_temp.paid('nine', '2026-09-08', 'ava') || '/' || pg_temp.paid('nine', '2026-09-15', 'ava'), 'charged_package 1/charged_package 2', 'a miss that moves up frees its lesson for the next one');

ROLLBACK TO returned;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT pg_temp.mark('eleven', '2026-09-01', 'ava', 'present'), pg_temp.mark('nine', '2026-09-01', 'ava', 'absent'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
SELECT is(pg_temp.undo('nine', '2026-09-01', 'ava') || pg_temp.drew('eleven', '2026-09-01', 'ava') || pg_temp.left(1), 'ok 01', 'the Present lost its lesson to the earlier miss, which was then undone');
SELECT pg_temp.mark('eleven', '2026-09-01', 'ava', 'cancelled_rain');
SELECT is(pg_temp.paid('nine', '2026-09-08', 'ava') || '/' || pg_temp.left(1), 'package_ended/1', 'correcting a Present that no package paid for frees nothing');

ROLLBACK TO returned;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
SELECT is(pg_temp.undo('nine', '2026-09-01', 'ava') || pg_temp.day_off('mark_day_holiday', '2026-09-01') || pg_temp.paid('nine', '2026-09-08', 'ava') || '/' || pg_temp.left(1), 'ok okpackage_ended/1', 'voiding the day of an undone miss frees nothing more');

ROLLBACK TO returned;
SELECT pg_temp.sell(2, 'P1', 2, '2026-08-20');
SELECT pg_temp.mark('nine', d::date, 'ava', 'absent') FROM generate_series('2026-09-01'::date, '2026-09-15', '7 days') d;
SELECT pg_temp.mark('eleven', '2026-09-01', 'ava,ben', 'present');
SELECT pg_temp.mark('nine', '2026-09-22', 'ava', 'absent');
SELECT is(pg_temp.undo('nine', '2026-09-01', 'ava'), 'ok ', 'a returned lesson');
SELECT pg_temp.mark('nine', '2026-09-29', 'ava', 'absent');
INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
SELECT pg_temp.s(c, '2026-09-01'), pg_temp.id('ben'), st::attendance_status, 'd7100000-0000-0000-0000-0000000000c1' FROM (VALUES ('eleven', 'cancelled_rain'), ('nine', 'absent')) v(c, st)
ON CONFLICT (lesson_session_id, student_id) DO UPDATE SET status = EXCLUDED.status;
SELECT is(concat_ws('/', pg_temp.paid('nine', '2026-09-01', 'ben'), pg_temp.paid('nine', '2026-09-22', 'ava'), pg_temp.paid('nine', '2026-09-29', 'ava')), 'charged_package 2/charged_package 2/package_ended', 'five lessons go to the five earliest that may use them, so the last miss has none');

ROLLBACK TO returned;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
SELECT is(pg_temp.undo('nine', '2026-09-01', 'ava'), 'ok ', 'a lesson is returned');
SELECT pg_temp.mark('eleven', d::date, 'ava,ben', 'cancelled_rain'), pg_temp.mark('nine', d::date, 'ben', 'cancelled_rain') FROM generate_series('2026-09-01'::date, '2026-09-08', '7 days') d;
SELECT pg_temp.mark('nine', '2026-09-15', 'ava', 'present');
SELECT is(pg_temp.drew('nine', '2026-09-15', 'ava') || '/' || pg_temp.left(1), '1/0', 'an attended lesson uses it');
SELECT pg_temp.mark('nine', '2026-09-15', 'ava', 'cancelled_rain');
SELECT is(pg_temp.paid('nine', '2026-09-08', 'ava') || '/' || pg_temp.left(1), 'package_ended/1', 'and correcting that mark gives it back to the family, not to the older miss');

ROLLBACK TO returned;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'present'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
SELECT pg_temp.day_off('mark_day_holiday', '2026-09-08') IS NULL;
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'cancelled_rain');
SELECT is(pg_temp.day_off('restore_day_holiday', '2026-09-08') || pg_temp.paid('nine', '2026-09-08', 'ava') || '/' || pg_temp.left(1), 'okcharged_package 1/0', 'a mark corrected while a day is voided counts once the day is restored');

ROLLBACK TO returned;
SELECT pg_temp.sell(2, 'P1', 2, '2026-08-20');
SELECT pg_temp.mark(c, d::date, 'ava', 'absent') FROM generate_series('2026-09-01'::date, '2026-09-15', '7 days') d, unnest(ARRAY['nine', 'eleven']) c ORDER BY d, c DESC;
SELECT is(pg_temp.undo('nine', '2026-09-01', 'ava') || pg_temp.paid('eleven', '2026-09-15', 'ava') || '/' || pg_temp.left(2), 'ok package_ended/1', 'five lessons, six misses, one returned');
SELECT is(pg_temp.day_off('mark_day_holiday', '2026-09-08') || pg_temp.paid('eleven', '2026-09-15', 'ava') || '/' || pg_temp.left(2), 'okpackage_ended/3', 'a voided day doesn''t pay for the last miss');
SELECT is(pg_temp.day_off('restore_day_holiday', '2026-09-08') || pg_temp.paid('eleven', '2026-09-15', 'ava') || '/' || pg_temp.left(2), 'okpackage_ended/1', 'and restoring it leaves the returned lesson alone');

ROLLBACK TO returned;
SELECT pg_temp.sell(2, 'P1', 2, '2026-08-20');
SELECT pg_temp.mark('nine', d::date, 'ava', 'absent') FROM generate_series('2026-09-01'::date, '2026-09-15', '7 days') d;
SELECT pg_temp.mark('eleven', '2026-09-01', 'ava,ben', 'present');
SELECT pg_temp.mark('nine', '2026-09-22', 'ava', 'absent');
SELECT pg_temp.undo('nine', '2026-09-01', 'ava') IS NULL, pg_temp.mark('nine', '2026-09-01', 'ava', 'present');
SELECT pg_temp.mark('eleven', '2026-09-01', 'ben', 'cancelled_rain');
SELECT is(pg_temp.paid('nine', '2026-09-22', 'ava') || '/' || pg_temp.left(2), 'charged_package 2/0', 'a returned lesson the child then attended with is no longer held back');

ROLLBACK TO returned;
SELECT pg_temp.sell(2, 'P1', 2, '2026-08-20');
SELECT pg_temp.mark('nine', d::date, 'ava', 'absent') FROM generate_series('2026-09-01'::date, '2026-09-15', '7 days') d;
SELECT pg_temp.mark('eleven', '2026-09-01', 'ava,ben', 'present');
SELECT is(pg_temp.undo('nine', '2026-09-01', 'ava'), 'ok ', 'the first of three misses is undone');
SELECT pg_temp.mark('nine', '2026-09-01', 'ben', 'present');
SELECT is(pg_temp.void_and_restore('2026-09-08') || pg_temp.paid('nine', '2026-09-08', 'ava') || '/' || pg_temp.paid('nine', '2026-09-15', 'ava') || '/' || pg_temp.left(2), 'okokcharged_package 2/charged_package 2/0', 'a void and restore after a sibling used the returned lesson changes nothing');

ROLLBACK TO returned;
SELECT pg_temp.sell(2, 'P1', 2, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent'), pg_temp.mark('eleven', '2026-09-01', 'ava,ben', 'present'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent'), pg_temp.mark('eleven', '2026-09-08', 'ava', 'absent');
SELECT is(pg_temp.undo('nine', '2026-09-01', 'ava'), 'ok ', 'the same with both later misses on one day');
SELECT pg_temp.mark('nine', '2026-09-01', 'ben', 'present');
SELECT is(pg_temp.void_and_restore('2026-09-08') || pg_temp.paid('nine', '2026-09-08', 'ava') || '/' || pg_temp.paid('eleven', '2026-09-08', 'ava') || '/' || pg_temp.left(2), 'okokcharged_package 2/charged_package 2/0', 'both come back as they were');

ROLLBACK TO returned;
INSERT INTO package_products (id, tenant_id, name, category_id, lesson_count, rate_per_lesson, validity_weeks, no_expiry, single_child)
VALUES ('d7600000-0000-0000-0000-000000000009', 'd7000000-0000-0000-0000-0000000000a0', 'One child', pg_temp.id('group'), 1, 30.00, 20, true, true);
INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status, start_date, confirmed_at, student_id)
SELECT ('d7700000-0000-0000-0000-00000000000' || n)::uuid, 'd7000000-0000-0000-0000-0000000000a0', pg_temp.id('P1'), 'd7600000-0000-0000-0000-000000000009', 'active', '2026-08-20', '2026-08-20 00:00+08', pg_temp.id(w)
  FROM (VALUES (1, 'ava'), (2, 'ben')) v(n, w);
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
SELECT is(pg_temp.try('d7100000-0000-0000-0000-0000000000a1', format('SELECT reassign_package_child(%L, %L)', 'd7700000-0000-0000-0000-000000000002', pg_temp.id('ava'))), 'ok ', 'an unused package is moved to the child');
SELECT pg_temp.mark('eleven', '2026-09-01', 'ben', 'present');
SELECT is(pg_temp.paid('nine', '2026-09-08', 'ava') || '/' || pg_temp.left(2), 'package_ended/1', 'and a miss already decided as free never uses it');

ROLLBACK TO returned;
INSERT INTO package_products (id, tenant_id, name, category_id, lesson_count, rate_per_lesson, validity_weeks, no_expiry)
VALUES ('d7600000-0000-0000-0000-000000000009', 'd7000000-0000-0000-0000-0000000000a0', 'Private 5', pg_temp.id('priv'), 5, 30.00, 20, true);
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20'), pg_temp.sell(2, 'P1', 9, '2026-08-21');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent'), pg_temp.mark('eleven', '2026-09-01', 'ava', 'present'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
SELECT is(pg_temp.paid('nine', '2026-09-01', 'ava') || '/' || pg_temp.paid('nine', '2026-09-08', 'ava'), 'charged_package 1/charged_adhoc', 'one miss is on the package, the next is billed');
UPDATE classes SET category_id = pg_temp.id('priv') WHERE id = pg_temp.id('nine');
SELECT pg_temp.another_mark();
SELECT is(pg_temp.paid('nine', '2026-09-01', 'ava') || '/' || pg_temp.paid('nine', '2026-09-08', 'ava') || '/' || pg_temp.left(1) || pg_temp.left(2), 'charged_package 1/charged_adhoc/05', 'a new class type changes neither');

ROLLBACK TO returned;
SELECT pg_temp.sell(2, 'P1', 2, '2026-08-20');
SELECT pg_temp.mark(c, d::date, 'ava', 'absent') FROM generate_series('2026-09-01'::date, '2026-09-15', '7 days') d, unnest(ARRAY['nine', 'eleven']) c ORDER BY d, c DESC;
SELECT is(pg_temp.undo('nine', '2026-09-01', 'ava'), 'ok ', 'the first of six is undone');
SELECT pg_temp.mark('nine', '2026-09-22', 'ava', 'absent');
SELECT is(pg_temp.paid('nine', '2026-09-22', 'ava') || '/' || pg_temp.undo('nine', '2026-09-22', 'ava') || pg_temp.left(2), 'charged_package 2/ok 1', 'a seventh uses that lesson and is undone too');
SELECT pg_temp.mark('eleven', '2026-09-01', 'ava', 'cancelled_rain');
SELECT is(pg_temp.paid('eleven', '2026-09-15', 'ava') || '/' || pg_temp.left(2), 'charged_package 2/1', 'a lesson returned twice is held back once');

ROLLBACK TO returned;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20'), pg_temp.sell(2, 'P1', 2, '2026-08-21');
SELECT pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent');
SELECT is(pg_temp.paid('nine', '2026-09-01', 'ava') || '/' || pg_temp.paid('nine', '2026-09-08', 'ava'), 'charged_package 1/charged_package 2', 'an earlier miss saved later pushes the next one on to the second package');

ROLLBACK TO returned;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'present');
SELECT is(pg_temp.paid('nine', '2026-09-08', 'ava') || '/' || pg_temp.left(1), 'package_ended/0', 'an earlier Present saved later takes the lesson');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'cancelled_rain');
SELECT is(pg_temp.paid('nine', '2026-09-08', 'ava') || '/' || pg_temp.left(1), 'charged_package 1/0', 'and gives it back when it is corrected');

ROLLBACK TO returned;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
DELETE FROM parent_students WHERE student_id = pg_temp.id('ava');
INSERT INTO parent_students (parent_id, student_id) VALUES (pg_temp.id('P3'), pg_temp.id('ava'));
SELECT pg_temp.sell(3, 'P3', 2, '2026-08-20');
SELECT pg_temp.mark('eleven', '2026-09-01', 'ava', 'present'), pg_temp.mark('eleven', '2026-09-08', 'ben', 'absent');
SELECT is(pg_temp.paid('nine', '2026-09-01', 'ava') || '/' || pg_temp.paid('nine', '2026-09-08', 'ava') || '/' || pg_temp.paid('eleven', '2026-09-08', 'ben') || '/' || pg_temp.left(1) || pg_temp.left(3), 'charged_package 1/package_ended/package_ended/04', 'a child linked to another parent keeps both answers, and the old family can''t use that lesson twice');

ROLLBACK TO returned;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'holiday');
SELECT is(pg_temp.paid('nine', '2026-09-08', 'ava') || '/' || pg_temp.left(1), 'package_ended/1', 'Holiday set by hand frees nothing for the later miss');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent');
SELECT is(pg_temp.paid('nine', '2026-09-01', 'ava') || '/' || pg_temp.paid('nine', '2026-09-08', 'ava') || '/' || pg_temp.left(1), 'charged_package 1/package_ended/0', 'and setting it back gives both answers back');

ROLLBACK TO returned;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-08', 'ava', 'absent'), pg_temp.mark('nine', '2026-09-01', 'ava', 'cancelled_rain');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava,ben', 'present');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava,ben', 'cancelled_rain');
SELECT is(pg_temp.paid('nine', '2026-09-08', 'ava') || '/' || pg_temp.left(1), 'charged_package 1/0', 'correcting a save that had a new mark and a changed one gives the later miss its package back');

ROLLBACK TO returned;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'present'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
SELECT is(pg_temp.void_and_restore('2026-09-01') || pg_temp.paid('nine', '2026-09-08', 'ava'), 'okokpackage_ended', 'a Present mark voided and restored takes its lesson back');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'cancelled_rain');
SELECT is(pg_temp.paid('nine', '2026-09-08', 'ava') || '/' || pg_temp.left(1), 'charged_package 1/0', 'and correcting it later still frees that lesson for the miss');

ROLLBACK TO returned;
SELECT pg_temp.sell(1, 'P1', 3, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
DELETE FROM parent_students WHERE student_id = pg_temp.id('ava');
INSERT INTO parent_students (parent_id, student_id) VALUES (pg_temp.id('P3'), pg_temp.id('ava'));
SELECT pg_temp.mark('eleven', '2026-09-01', 'ava', 'present');
SELECT is(pg_temp.paid('nine', '2026-09-08', 'ava'), 'dated_package', 'a miss covered by a package with an end date stays free when the child is linked to another parent');

ROLLBACK TO returned;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent'), pg_temp.mark('nine', '2026-09-08', 'ava', 'present'), pg_temp.mark('eleven', '2026-09-08', 'ava', 'absent');
UPDATE classes SET category_id = pg_temp.id('priv') WHERE id = pg_temp.id('nine');
SELECT pg_temp.another_mark();
SELECT is(pg_temp.paid('eleven', '2026-09-08', 'ava'), 'charged_adhoc', 'a billed miss stays billed when the class of an earlier lesson changes type');

ROLLBACK TO returned;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
UPDATE classes SET category_id = pg_temp.id('priv') WHERE id = pg_temp.id('nine');
SELECT pg_temp.mark('eleven', '2026-09-01', 'ava', 'present');
SELECT is(pg_temp.paid('nine', '2026-09-08', 'ava') || '/' || pg_temp.left(1), 'package_ended/0', 'after a new class type an earlier lesson still takes the package lesson, and the miss is worked out under its old type');

ROLLBACK TO returned;
INSERT INTO package_products (id, tenant_id, name, category_id, lesson_count, rate_per_lesson, validity_weeks, no_expiry)
VALUES ('d7600000-0000-0000-0000-000000000007', 'd7000000-0000-0000-0000-0000000000a0', 'Open 2', pg_temp.id('group'), 2, 30.00, 20, true);
SELECT pg_temp.sell(1, 'P1', 7, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent');
UPDATE parent_packages SET start_date = '2026-09-05' WHERE id = 'd7700000-0000-0000-0000-000000000001';
SELECT pg_temp.mark('nine', '2026-09-08', 'ava', 'absent'), pg_temp.mark('eleven', '2026-09-08', 'ava', 'absent');
SELECT is(pg_temp.paid('nine', '2026-09-01', 'ava') || '/' || pg_temp.paid('nine', '2026-09-08', 'ava') || '/' || pg_temp.paid('eleven', '2026-09-08', 'ava') || '/' || pg_temp.left(1), 'charged_package 1/charged_package 1/package_ended/0', 'a lesson kept from before a new start date is counted as used');

ROLLBACK TO returned;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
SELECT is(pg_temp.undo('nine', '2026-09-01', 'ava'), 'ok ', 'a lesson is given back while a later miss is free');
SELECT pg_temp.mark('nine', '2026-09-15', 'ava', 'absent');
SELECT pg_temp.mark('eleven', '2026-09-01', 'ava', 'present');
SELECT pg_temp.mark('eleven', '2026-09-01', 'ava', 'cancelled_rain');
SELECT is(pg_temp.paid('nine', '2026-09-08', 'ava') || '/' || pg_temp.paid('nine', '2026-09-15', 'ava') || '/' || pg_temp.left(1), 'package_ended/charged_package 1/0', 'a lesson pushed on and freed again goes back to the miss that had it');

ROLLBACK TO returned;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT pg_temp.mark(c, d::date, 'ava,ben', 'cancelled_rain') FROM generate_series('2026-09-01'::date, '2026-09-08', '7 days') d, unnest(ARRAY['nine', 'eleven']) c;
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
SELECT is(pg_temp.undo('nine', '2026-09-01', 'ava'), 'ok ', 'a lesson is given back and attended with');
SELECT pg_temp.mark('nine', '2026-09-15', 'ava', 'present');
SELECT pg_temp.mark('eleven', '2026-09-01', 'ava', 'absent');
SELECT pg_temp.mark('eleven', '2026-09-01', 'ava', 'cancelled_rain');
SELECT is(pg_temp.paid('nine', '2026-09-08', 'ava'), 'package_ended', 'an earlier miss that takes that lesson and is corrected doesn''t pass it to the older free miss');

ROLLBACK TO returned;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20'), pg_temp.sell(2, 'P1', 1, '2026-08-20');
SELECT pg_temp.mark(c, d::date, 'ava,ben', 'cancelled_rain') FROM generate_series('2026-09-01'::date, '2026-09-08', '7 days') d, unnest(ARRAY['nine', 'eleven']) c;
SELECT pg_temp.mark('nine', '2026-09-15', 'ava', 'present'), pg_temp.mark('nine', '2026-09-22', 'ava', 'absent'), pg_temp.mark('eleven', '2026-09-22', 'ava', 'absent');
SELECT is(pg_temp.undo('nine', '2026-09-22', 'ava'), 'ok ', 'a second package''s lesson is given back');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent');
SELECT pg_temp.mark('nine', '2026-09-15', 'ava', 'cancelled_rain');
SELECT is(pg_temp.paid('nine', '2026-09-01', 'ava') || '/' || pg_temp.paid('eleven', '2026-09-22', 'ava') || '/' || pg_temp.left(1) || pg_temp.left(2), 'charged_package 1/package_ended/01', 'a lesson moved on to that package and then corrected leaves it given back');

ROLLBACK TO returned;
INSERT INTO package_products (id, tenant_id, name, category_id, lesson_count, rate_per_lesson, validity_weeks, no_expiry)
VALUES ('d7600000-0000-0000-0000-000000000007', 'd7000000-0000-0000-0000-0000000000a0', 'Open 2', pg_temp.id('group'), 2, 30.00, 20, true);
SELECT pg_temp.sell(1, 'P1', 7, '2026-08-20');
SELECT pg_temp.mark(c, d::date, 'ava,ben', 'cancelled_rain') FROM generate_series('2026-09-01'::date, '2026-09-08', '7 days') d, unnest(ARRAY['nine', 'eleven']) c;
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'present'), pg_temp.mark('eleven', '2026-09-01', 'ava', 'absent'), pg_temp.mark('nine', '2026-09-15', 'ava', 'absent');
SELECT is(pg_temp.undo('eleven', '2026-09-01', 'ava'), 'ok ', 'one of two lessons is given back');
SELECT pg_temp.mark('nine', '2026-09-08', 'ava', 'present');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'cancelled_rain');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'present');
SELECT is(pg_temp.paid('nine', '2026-09-15', 'ava'), 'package_ended', 'a miss is charged, then free again');
SELECT pg_temp.mark('nine', '2026-09-08', 'ava', 'cancelled_rain');
SELECT is(pg_temp.paid('nine', '2026-09-15', 'ava') || '/' || pg_temp.left(1), 'charged_package 1/0', 'and its latest answer counts, so any lesson used at that time can come back to it');

ROLLBACK TO returned;
INSERT INTO package_products (id, tenant_id, name, category_id, lesson_count, rate_per_lesson, validity_weeks, no_expiry)
VALUES ('d7600000-0000-0000-0000-000000000007', 'd7000000-0000-0000-0000-0000000000a0', 'Open 2', pg_temp.id('group'), 2, 30.00, 20, true);
SELECT pg_temp.sell(1, 'P1', 7, '2026-08-20');
SELECT pg_temp.mark(c, d::date, 'ava,ben', 'cancelled_rain') FROM generate_series('2026-09-01'::date, '2026-09-08', '7 days') d, unnest(ARRAY['nine', 'eleven']) c;
SELECT pg_temp.mark('eleven', '2026-09-01', 'ava', 'absent'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
SELECT is(pg_temp.undo('eleven', '2026-09-01', 'ava'), 'ok ', 'one lesson is spare and one is used');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava,ben', 'present');
SELECT is(pg_temp.paid('nine', '2026-09-08', 'ava') || '/' || pg_temp.left(1), 'package_ended/0', 'one save takes both');
SAVEPOINT both_taken;
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'cancelled_rain');
SELECT is(pg_temp.paid('nine', '2026-09-08', 'ava'), 'charged_package 1', 'correcting one of the two frees it again');
ROLLBACK TO both_taken;
SELECT pg_temp.mark('nine', '2026-09-01', 'ben', 'cancelled_rain');
SELECT is(pg_temp.paid('nine', '2026-09-08', 'ava'), 'charged_package 1', 'and so does correcting the other');

ROLLBACK TO returned;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
DELETE FROM parent_students WHERE student_id = pg_temp.id('ava');
INSERT INTO parent_students (parent_id, student_id) VALUES (pg_temp.id('P3'), pg_temp.id('ava'));
SELECT pg_temp.mark('eleven', '2026-09-01', 'ava', 'present');
SELECT is(pg_temp.paid('nine', '2026-09-08', 'ava'), 'package_ended', 'a free miss is not billed because the child''s new parent has no package');

ROLLBACK TO returned;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT pg_temp.mark(c, d::date, 'ava,ben', 'cancelled_rain') FROM generate_series('2026-09-01'::date, '2026-09-08', '7 days') d, unnest(ARRAY['nine', 'eleven']) c;
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent'), pg_temp.mark('nine', '2026-09-15', 'ava', 'absent');
SELECT is(pg_temp.undo('nine', '2026-09-01', 'ava'), 'ok ', 'a lesson is given back before a second Present mark');
SELECT pg_temp.mark('nine', '2026-09-08', 'ava', 'present');
SELECT pg_temp.mark('nine', '2026-09-15', 'ava', 'cancelled_rain');
SELECT pg_temp.mark('nine', '2026-09-15', 'ava', 'absent');
SELECT pg_temp.mark('nine', '2026-09-08', 'ava', 'cancelled_rain');
SELECT is(pg_temp.paid('nine', '2026-09-15', 'ava') || '/' || pg_temp.left(1), 'charged_package 1/0', 'a miss marked again is a new answer, so a lesson used at that time can come to it');

ROLLBACK TO returned;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-01', 'ben', 'present'), pg_temp.mark('eleven', '2026-09-01', 'ava', 'present');
SELECT pg_temp.mark('nine', '2026-09-01', 'ben', 'cancelled_rain');
SELECT pg_temp.mark('nine', '2026-09-15', 'ava', 'absent');
SELECT is(pg_temp.paid('nine', '2026-09-15', 'ava') || '/' || pg_temp.left(1), 'package_ended/0', 'a lesson a sibling gave up goes to the next lesson in order, one the child came to');
SELECT pg_temp.mark('nine', '2026-09-08', 'ava', 'present');
SELECT is(pg_temp.paid('nine', '2026-09-15', 'ava'), 'charged_adhoc', 'so a miss after her next Present is billed');

ROLLBACK TO returned;
INSERT INTO package_products (id, tenant_id, name, category_id, lesson_count, rate_per_lesson, validity_weeks, no_expiry, single_child)
VALUES ('d7600000-0000-0000-0000-000000000009', 'd7000000-0000-0000-0000-0000000000a0', 'One child', pg_temp.id('group'), 1, 30.00, 20, true, true);
INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status, start_date, confirmed_at, student_id)
VALUES ('d7700000-0000-0000-0000-000000000001', 'd7000000-0000-0000-0000-0000000000a0', pg_temp.id('P1'), 'd7600000-0000-0000-0000-000000000009', 'active', '2026-08-20', '2026-08-20 00:00+08', pg_temp.id('ava'));
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent'), pg_temp.sell(2, 'P1', 3, '2026-08-21');
SELECT pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
SELECT is(pg_temp.undo('nine', '2026-09-01', 'ava'), 'ok ', 'a one-child package''s lesson is given back after a shared package was bought');
SELECT pg_temp.mark('eleven', '2026-09-01', 'ben', 'absent');
SELECT is(pg_temp.paid('nine', '2026-09-08', 'ava') || '/' || pg_temp.left(1), 'dated_package/1', 'a miss that was free under a package with an end date doesn''t use it');

ROLLBACK TO returned;
INSERT INTO package_products (id, tenant_id, name, category_id, lesson_count, rate_per_lesson, validity_weeks, no_expiry, single_child)
VALUES ('d7600000-0000-0000-0000-000000000009', 'd7000000-0000-0000-0000-0000000000a0', 'One child', pg_temp.id('group'), 1, 30.00, 20, true, true);
INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status, start_date, confirmed_at, student_id)
VALUES ('d7700000-0000-0000-0000-000000000001', 'd7000000-0000-0000-0000-0000000000a0', pg_temp.id('P1'), 'd7600000-0000-0000-0000-000000000009', 'active', '2026-08-20', '2026-08-20 00:00+08', pg_temp.id('ben'));
SELECT pg_temp.mark(c, d::date, 'ava,ben', 'cancelled_rain') FROM generate_series('2026-09-01'::date, '2026-09-08', '7 days') d, unnest(ARRAY['nine', 'eleven']) c;
SELECT pg_temp.mark('nine', '2026-09-15', 'ben', 'present'), pg_temp.sell(2, 'P1', 1, '2026-08-21');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
SELECT is(pg_temp.undo('nine', '2026-09-01', 'ava'), 'ok ', 'the shared package''s lesson is given back');
SELECT pg_temp.mark('eleven', '2026-09-01', 'ben', 'absent');
SELECT pg_temp.mark('nine', '2026-09-15', 'ben', 'cancelled_rain');
SELECT is(pg_temp.paid('nine', '2026-09-08', 'ava') || '/' || pg_temp.left(2), 'package_ended/1', 'a sibling''s lesson that moved on to it and was corrected leaves it given back');

ROLLBACK TO returned;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent'), pg_temp.mark('nine', '2026-09-08', 'ava', 'present'), pg_temp.mark('eleven', '2026-09-08', 'ava', 'absent');
UPDATE classes SET category_id = pg_temp.id('priv') WHERE id = pg_temp.id('nine');
SELECT pg_temp.mark('eleven', '2026-09-01', 'ben', 'present');
SELECT is(pg_temp.paid('eleven', '2026-09-08', 'ava'), 'charged_adhoc', 'a sibling''s Present mark doesn''t reopen a billed miss after a class changed type');

ROLLBACK TO returned;
CREATE FUNCTION pg_temp.both(p_date date) RETURNS text LANGUAGE sql AS $$ SELECT pg_temp.drew('nine', p_date, 'ava') || '/' || pg_temp.left(1) $$;
SAVEPOINT in_order;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'present'), pg_temp.mark('nine', '2026-09-08', 'ava', 'present');
SELECT is(pg_temp.both('2026-09-01') || ' ' || pg_temp.both('2026-09-08'), '1/0 0/0', 'the last package lesson pays for 1 Sep, so 8 Sep is paid on its own');
SAVEPOINT on_its_own;
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'cancelled_rain');
SELECT is(pg_temp.both('2026-09-08'), '1/0', 'correcting 1 Sep to rained off puts 8 Sep on the package');

ROLLBACK TO on_its_own;
INSERT INTO billing_periods (tenant_id, billing_month) VALUES ('d7000000-0000-0000-0000-0000000000a0', '2026-09');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'cancelled_rain');
SELECT is(pg_temp.both('2026-09-08'), '0/1', 'but never in a month that is closed');

ROLLBACK TO on_its_own;
SELECT isnt((SELECT create_invoice_with_items(pg_temp.id('P1'), 'd7000000-0000-0000-0000-0000000000a0', '2026-09', jsonb_build_array(jsonb_build_object(
  'student_id', pg_temp.id('ava'), 'lesson_session_id', pg_temp.s('nine', '2026-09-08'), 'attendance_status', 'present', 'amount', 35, 'class_title', 'nine', 'session_date', '2026-09-08')))), NULL, '8 Sep goes on an invoice');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'cancelled_rain');
SELECT is(pg_temp.both('2026-09-08'), '0/1', 'and a lesson on an invoice is never moved to the package');

ROLLBACK TO in_order;
DELETE FROM absence_charge_terms;
SELECT pg_temp.sell(1, 'P1', 3, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'present'), pg_temp.mark('nine', '2026-09-08', 'ava', 'present');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'cancelled_rain');
SELECT is(pg_temp.both('2026-09-08') || ' ' || (SELECT count(*) FROM private.mark_facts f JOIN attendance a ON a.id = f.attendance_id WHERE a.student_id = pg_temp.id('ava')), '0/1 0', 'a school that doesn''t charge for missed lessons keeps its rule: the lesson goes back to the package');
SELECT pg_temp.terms(true, 4, '2026-08-20 08:00+08'), pg_temp.another_mark();
SELECT is(pg_temp.both('2026-09-08'), '0/1', 'charging moves nothing that was marked before it was switched on');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava,ben', 'cancelled_rain'), pg_temp.mark('eleven', '2026-09-01', 'ava,ben', 'cancelled_rain'), pg_temp.mark('nine', '2026-09-08', 'ava', 'cancelled_rain');
SELECT pg_temp.mark('nine', '2026-09-08', 'ava', 'present');
SELECT is(pg_temp.both('2026-09-08'), '1/0', 'until that lesson is marked again');

ROLLBACK TO in_order;
DELETE FROM absence_charge_terms;
SELECT pg_temp.sell(1, 'P1', 3, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'present'), pg_temp.mark('nine', '2026-09-08', 'ava', 'present');
SELECT pg_temp.terms(true, 4, '2026-08-20 08:00+08');
SELECT is(pg_temp.told('nine', '2026-09-15'), 'adhoc', 'a parent is told a miss will be billed even before the family''s first save after charging is switched on');
SELECT pg_temp.mark('nine', '2026-09-15', 'ava', 'absent');
SELECT is(pg_temp.paid('nine', '2026-09-15', 'ava'), 'charged_adhoc', 'and it is');

ROLLBACK TO in_order;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'present'), pg_temp.mark('nine', '2026-09-08', 'ava', 'present');
UPDATE classes SET category_id = pg_temp.id('priv') WHERE id = pg_temp.id('nine');
SELECT is(pg_temp.told('eleven', '2026-09-15'), 'adhoc', 'a parent is told the same after a class changed type');
SELECT pg_temp.mark('eleven', '2026-09-15', 'ava', 'absent');
SELECT is(pg_temp.paid('eleven', '2026-09-15', 'ava'), 'charged_adhoc', 'and that is what the miss costs');

ROLLBACK TO in_order;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent'), pg_temp.mark('nine', '2026-09-08', 'ava', 'present');
SELECT is(pg_temp.undo('nine', '2026-09-01', 'ava') || pg_temp.both('2026-09-08') || ' ' || pg_temp.told('nine', '2026-09-15'), 'ok 0/1 package', 'a lesson given back doesn''t pay for a lesson already attended, only for a later mark');
SELECT is(pg_temp.check_marked(1), 1, 'until an admin draws it with Check marked lessons');
SELECT pg_temp.another_mark();
SELECT is(pg_temp.both('2026-09-08'), '1/0', 'and the next save leaves it there');

ROLLBACK TO in_order;
SELECT pg_temp.sell(2, 'P1', 2, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
UPDATE parent_packages SET status = 'cancelled' WHERE id = 'd7700000-0000-0000-0000-000000000002';
SELECT pg_temp.mark('nine', '2026-09-15', 'ava', 'absent');
SELECT is(concat_ws('/', pg_temp.paid('nine', '2026-09-01', 'ava'), pg_temp.paid('nine', '2026-09-08', 'ava'), pg_temp.paid('nine', '2026-09-15', 'ava'), pg_temp.left(2)), 'charged_package 2/charged_package 2/package_ended/3',
  'a cancelled package keeps the misses it paid for and pays for no more');
SAVEPOINT cancelled_package;
SELECT pg_temp.mark('nine', '2026-09-08', 'ava', 'cancelled_rain');
SELECT is(concat_ws('/', pg_temp.paid('nine', '2026-09-01', 'ava'), pg_temp.paid('nine', '2026-09-15', 'ava'), pg_temp.left(2)), 'charged_package 2/package_ended/4', 'a corrected mark gives its lesson back, and nothing takes it');
ROLLBACK TO cancelled_package;
SELECT is(pg_temp.void_and_restore('2026-09-01') || pg_temp.paid('nine', '2026-09-01', 'ava') || '/' || pg_temp.left(2), 'okokcharged_package 2/3', 'and a day voided and restored puts its own lesson back');

ROLLBACK TO in_order;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent');
INSERT INTO billing_periods (tenant_id, billing_month) VALUES ('d7000000-0000-0000-0000-0000000000a0', '2026-09');
SELECT set_config('swimsync.now', '2026-10-06 20:00+08', true);
SAVEPOINT closed;
SELECT is(pg_temp.void_and_restore('2026-09-01') || pg_temp.paid('nine', '2026-09-01', 'ava') || '/' || pg_temp.left(1), 'okokcharged_package 1/0', 'a day voided and restored in a closed month puts its own lesson back');
ROLLBACK TO closed;
SELECT is(pg_temp.day_off('mark_day_holiday', '2026-09-01') || pg_temp.left(1), 'ok1', 'the voided day gives its lesson back');
SELECT pg_temp.mark('nine', '2026-10-06', 'ava', 'absent');
SAVEPOINT used_later;
SELECT is(pg_temp.day_off('restore_day_holiday', '2026-09-01') || concat_ws('/', pg_temp.paid('nine', '2026-09-01', 'ava'), pg_temp.paid('nine', '2026-10-06', 'ava'), pg_temp.left(1)), 'okcharged_package 1/package_ended/0',
  'restoring the day takes it back from the later miss that used it');
ROLLBACK TO used_later;
INSERT INTO billing_periods (tenant_id, billing_month) VALUES ('d7000000-0000-0000-0000-0000000000a0', '2026-10');
SELECT is(pg_temp.day_off('restore_day_holiday', '2026-09-01') || concat_ws('/', pg_temp.paid('nine', '2026-09-01', 'ava'), pg_temp.paid('nine', '2026-10-06', 'ava'), pg_temp.left(1)), 'okpackage_ended/charged_package 1/0',
  'unless that month is closed too: then the restored miss is free');

ROLLBACK TO in_order;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
UPDATE parent_packages SET value_remaining = 20 WHERE id = 'd7700000-0000-0000-0000-000000000001';
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent');
SELECT is(pg_temp.paid('nine', '2026-09-01', 'ava') || '/' || (SELECT value_remaining FROM parent_packages WHERE id = 'd7700000-0000-0000-0000-000000000001'), 'package_ended/20.00', 'two thirds of a lesson never pays for one');

SELECT is((SELECT count(*)::int FROM unnest(ARRAY['anon', 'authenticated', 'service_role']) r, unnest(ARRAY['private.mark_facts', 'private.returned_lessons']) t
            WHERE has_table_privilege(r, t, 'SELECT, INSERT, UPDATE, DELETE') OR has_sequence_privilege(r, 'private.mark_step', 'USAGE, SELECT, UPDATE')), 0, 'no login can read or change what a mark remembers');
SELECT is((SELECT count(*)::int FROM pg_class WHERE oid IN ('private.mark_facts'::regclass, 'private.returned_lessons'::regclass) AND relrowsecurity), 2, 'and both tables have row security on');
SELECT is((SELECT string_agg(DISTINCT p.proname, ', ') FROM unnest(ARRAY['anon', 'authenticated', 'service_role']) r, pg_proc p
            WHERE p.pronamespace = 'private'::regnamespace AND has_function_privilege(r, p.oid, 'EXECUTE') AND p.proname IN ('may_use_package', 'packages_for_mark', 'save_mark_facts',
              'save_old_mark_facts', 'give_lesson_back', 'end_void', 'only_package', 'take_in_marks', 'work_out_lessons', 'pay_in_lesson_order', 'settle_absences')), NULL, 'nor run the rule');

ROLLBACK TO returned;
ALTER TABLE attendance DISABLE TRIGGER guard_package_draw_order_trg;
SELECT set_config('swimsync.now', '2026-10-20 20:00+08', true);
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
INSERT INTO package_products (id, tenant_id, name, category_id, lesson_count, rate_per_lesson, validity_weeks, no_expiry, single_child) VALUES
  ('d7600000-0000-0000-0000-000000000005', 'd7000000-0000-0000-0000-0000000000a0', 'One child 1', pg_temp.id('group'), 1, 30.00, 20, true, true);
CREATE FUNCTION pg_temp.answers() RETURNS jsonb LANGUAGE sql AS $$
  SELECT COALESCE(jsonb_object_agg(concat_ws('/', c.title, ls.session_date, i.k),
           concat_ws(' ', CASE a.status WHEN 'absent' THEN d.reason ELSE 'came' END, right(pa.parent_package_id::text, 1))), '{}')
    FROM attendance a JOIN ids i ON i.v = a.student_id JOIN lesson_sessions ls ON ls.id = a.lesson_session_id JOIN classes c ON c.id = ls.class_id
    LEFT JOIN absence_decisions d ON d.attendance_id = a.id
    LEFT JOIN package_applications pa ON pa.lesson_session_id = a.lesson_session_id AND pa.student_id = a.student_id AND pa.reversed_at IS NULL
   WHERE a.status IN ('present', 'absent') $$;
CREATE FUNCTION pg_temp.got(VARIADIC p_lessons text[]) RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(COALESCE(pg_temp.answers() ->> x.k, 'nothing'), ', ' ORDER BY x.n) FROM unnest(p_lessons) WITH ORDINALITY x(k, n) $$;
CREATE FUNCTION pg_temp.sell_for(p_n int, p_who text) RETURNS void LANGUAGE sql AS $$
  INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status, start_date, confirmed_at, student_id)
  VALUES (('d7700000-0000-0000-0000-00000000000' || p_n)::uuid, 'd7000000-0000-0000-0000-0000000000a0', pg_temp.id('P1'), 'd7600000-0000-0000-0000-000000000005', 'active', '2026-08-20', '2026-08-20 00:00+08', pg_temp.id(p_who)) $$;
CREATE FUNCTION pg_temp.new_parent(p_who text) RETURNS void LANGUAGE sql AS $$ UPDATE parent_students SET parent_id = pg_temp.id('P3') WHERE student_id = pg_temp.id(p_who) $$;
CREATE FUNCTION pg_temp.close_month(p_month text) RETURNS void LANGUAGE sql AS $$ INSERT INTO billing_periods (tenant_id, billing_month) VALUES ('d7000000-0000-0000-0000-0000000000a0', p_month) $$;
CREATE FUNCTION pg_temp.paid_outside(p_who text, p_date date) RETURNS void LANGUAGE sql AS $$
  INSERT INTO student_settlements (tenant_id, student_id, settled_through, kind, amount, recorded_by) VALUES ('d7000000-0000-0000-0000-0000000000a0', pg_temp.id(p_who), p_date, 'paid_outside', 50, 'd7100000-0000-0000-0000-0000000000a1') $$;
CREATE FUNCTION pg_temp.invoice(p_who text, VARIADIC p_dates date[]) RETURNS text LANGUAGE sql AS $$
  SELECT create_invoice_with_items(pg_temp.id('P1'), 'd7000000-0000-0000-0000-0000000000a0', '2026-09', (SELECT jsonb_agg(jsonb_build_object('student_id', a.student_id, 'lesson_session_id', a.lesson_session_id,
    'attendance_status', a.status, 'amount', 35, 'class_title', 'nine', 'session_date', ls.session_date)) FROM attendance a JOIN lesson_sessions ls ON ls.id = a.lesson_session_id
     WHERE (a.student_id = pg_temp.id(p_who) AND ls.class_id = pg_temp.id('nine') AND ls.session_date = ANY (p_dates))
        OR a.id IN (SELECT l.id FROM private.lesson_charges('d7000000-0000-0000-0000-0000000000a0', NULL, '2026-09-01', '2026-10-01') l
                     WHERE l.parent_id = pg_temp.id('P1') AND l.disposition = 'invoice')))::text $$;
CREATE FUNCTION pg_temp.has_invoice(p_parent text, p_tenant uuid, p_month text) RETURNS void LANGUAGE sql AS $$
  INSERT INTO invoices (parent_id, tenant_id, billing_month, gross_amount, package_applied, credit_applied, net_amount, status) VALUES (pg_temp.id(p_parent), p_tenant, p_month, 35, 0, 0, 35, 'outstanding') $$;
CREATE FUNCTION pg_temp.late_message(p_who text, p_date date) RETURNS text LANGUAGE sql AS $$
  SELECT pg_temp.try('d7100000-0000-0000-0000-0000000000a1', format('SELECT record_absence_message(%L, %L, %L, %L) IS NOT NULL', pg_temp.id(p_who), pg_temp.id('nine'), p_date, private.lesson_starts_at(pg_temp.id('nine'), p_date) - interval '1 hour')) $$;
CREATE FUNCTION pg_temp.credit(p_date date) RETURNS text LANGUAGE sql AS $$ SELECT COALESCE(string_agg(cn.status, ','), 'none') FROM credit_notes cn WHERE cn.lesson_session_id = pg_temp.s('nine', p_date) $$;
CREATE FUNCTION pg_temp.new_hours(p_hours int) RETURNS text LANGUAGE sql AS $$
  SELECT left(pg_temp.try('d7100000-0000-0000-0000-0000000000a1', format('SELECT set_absence_charging(%L, true, %s, %s)', 'd7000000-0000-0000-0000-0000000000a0', p_hours, (SELECT max(id) FROM absence_charge_terms))), 2) $$;
SAVEPOINT rules;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'present'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent'), pg_temp.close_month('2026-09');
SELECT NULL, pg_temp.day_off('mark_day_holiday', '2026-09-08'), pg_temp.mark('nine', '2026-09-01', 'ava', 'cancelled_rain');
SELECT is(pg_temp.day_off('restore_day_holiday', '2026-09-08') || '/' || pg_temp.got('nine/2026-09-08/ava') || '/' || pg_temp.left(1), 'ok/package_ended/1', 'a miss restored in a closed month gets the answer it had, even if a lesson was freed in between');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'present'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent'), pg_temp.close_month('2026-09'), pg_temp.mark('nine', '2026-09-01', 'ava', 'cancelled_rain');
SELECT is(pg_temp.late_message('ava', '2026-09-08') || '/' || pg_temp.got('nine/2026-09-08/ava') || '/' || pg_temp.left(1), 'ok true/package_ended/1', 'a message that came too late changes nothing in a closed month');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
SELECT is(pg_temp.try('d7100000-0000-0000-0000-0000000000a1', format('SELECT record_absence_message(%L, %L, %L, %L, %L) IS NOT NULL', pg_temp.id('ava'), pg_temp.id('nine'), '2026-09-08', private.lesson_starts_at(pg_temp.id('nine'), '2026-09-08') - interval '4 hours', 'told us'))
  || '/' || pg_temp.got('nine/2026-09-08/ava') || '/' || pg_temp.left(1), 'ok true/notice_in_time/1', 'one that came at the last minute allowed gives the lesson back');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent'), pg_temp.undo('nine', '2026-09-01', 'ava'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent'), pg_temp.close_month('2026-09');
SELECT is(pg_temp.void_and_restore('2026-09-08') || '/' || pg_temp.got('nine/2026-09-08/ava') || '/' || pg_temp.left(1), 'okok/charged_package 1/0', 'and its own package lesson, even one that was given back before');

ROLLBACK TO rules;
DELETE FROM absence_charge_terms;
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent'), pg_temp.terms(true, 4, '2026-08-20 08:00+08');
SAVEPOINT before_charging;
SELECT is(pg_temp.void_and_restore('2026-09-01') || '/' || pg_temp.got('nine/2026-09-01/ava'), 'okok/setting_off', 'a miss from before the school charged stays free after its day is voided and restored');
ROLLBACK TO before_charging;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20'), pg_temp.mark('nine', '2026-09-01', 'ava', 'present'), pg_temp.mark('nine', '2026-09-01', 'ava', 'absent');
SELECT is(pg_temp.got('nine/2026-09-01/ava'), 'charged_package 1', 'until it is marked again');
SELECT pg_temp.mark('eleven', '2026-08-25', 'ava', 'absent');
SELECT is(pg_temp.got('eleven/2026-08-25/ava', 'nine/2026-09-01/ava'), 'charged_package 1, package_ended', 'and then it waits its turn like any other');

ROLLBACK TO rules;
DELETE FROM absence_charge_terms;
SELECT pg_temp.sell(1, 'P1', 3, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-08', 'ava', 'present'), pg_temp.terms(true, 4, '2026-08-20 08:00+08'), pg_temp.mark('nine', '2026-09-01', 'ava', 'present');
SELECT is(pg_temp.void_and_restore('2026-09-08') || '/' || pg_temp.got('nine/2026-09-01/ava', 'nine/2026-09-08/ava'), 'okok/came, came 1', 'and a lesson a package paid before then keeps it, next to an earlier one paid on its own');

ROLLBACK TO rules;
DELETE FROM absence_charge_terms;
SELECT pg_temp.sell(1, 'P1', 3, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'present'), pg_temp.mark('nine', '2026-09-08', 'ava', 'present'), pg_temp.terms(true, 4, '2026-08-20 08:00+08'), pg_temp.mark('eleven', '2026-09-15', 'ava', 'absent');
UPDATE classes SET category_id = pg_temp.id('priv') WHERE id = pg_temp.id('nine');
SELECT pg_temp.another_mark();
SELECT is(pg_temp.got('eleven/2026-09-15/ava'), 'charged_adhoc', 'a class that changes type leaves lessons from before then as they were');
SELECT pg_temp.mark('nine', '2026-09-08', 'ava', 'absent'), pg_temp.mark('nine', '2026-09-08', 'ava', 'present');
SELECT is(pg_temp.got('eleven/2026-09-15/ava'), 'package_ended', 'and a lesson marked again counts as the type it has now');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 2, '2026-08-20');
UPDATE parent_packages SET value_remaining = 60 WHERE id = 'd7700000-0000-0000-0000-000000000001';
SELECT pg_temp.mark('nine', '2026-09-08', 'ava', 'absent'), pg_temp.mark('nine', '2026-09-15', 'ben', 'absent'), pg_temp.mark('eleven', '2026-09-01', 'ava', 'absent');
SELECT NULL, pg_temp.undo('eleven', '2026-09-01', 'ava'), pg_temp.mark('nine', '2026-09-08', 'ava', 'present');
SELECT is(pg_temp.got('nine/2026-09-08/ava', 'nine/2026-09-15/ben') || '/' || pg_temp.left(1), 'came 1, package_ended/1', 'a miss changed to Present keeps its own package lesson, so one given back still waits for a new mark');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 2, '2026-08-20');
UPDATE parent_packages SET value_remaining = 60 WHERE id = 'd7700000-0000-0000-0000-000000000001';
SELECT pg_temp.mark('nine', '2026-09-01', 'ava,ben', 'absent'), pg_temp.undo('nine', '2026-09-01', 'ava'), pg_temp.mark('nine', '2026-09-15', 'ava', 'absent');
SELECT NULL, pg_temp.undo('nine', '2026-09-01', 'ben'), pg_temp.mark('nine', '2026-09-08', 'ava', 'present');
SELECT is(pg_temp.got('nine/2026-09-08/ava', 'nine/2026-09-15/ava') || '/' || pg_temp.left(1), 'came 1, charged_package 1/0', 'two lessons given back pay for the marks made after each of them');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 2, '2026-08-20');
UPDATE parent_packages SET value_remaining = 60 WHERE id = 'd7700000-0000-0000-0000-000000000001';
SELECT pg_temp.mark('nine', '2026-09-01', 'ava,ben', 'absent'), pg_temp.undo('nine', '2026-09-01', 'ava'), pg_temp.undo('nine', '2026-09-01', 'ben');
SELECT pg_temp.mark('nine', '2026-09-15', 'ava', 'absent'), pg_temp.mark('nine', '2026-09-08', 'ava', 'present');
SELECT is(pg_temp.got('nine/2026-09-08/ava', 'nine/2026-09-15/ava') || '/' || pg_temp.left(1), 'came 1, charged_package 1/0', 'also when the later lesson is marked first');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-08', 'ben', 'present'), pg_temp.mark('nine', '2026-09-15', 'ava', 'absent'), pg_temp.new_parent('ben'), pg_temp.mark('nine', '2026-09-08', 'ben', 'absent');
SELECT is(pg_temp.got('nine/2026-09-08/ben', 'nine/2026-09-15/ava'), 'charged_adhoc, charged_package 1', 'a child who moved to another parent lets go of the old family''s package, and the old family gets the lesson at once');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'present'), pg_temp.new_parent('ava'), pg_temp.day_off('mark_day_holiday', '2026-09-01'), pg_temp.mark('nine', '2026-09-08', 'ben', 'absent');
SELECT is(pg_temp.got('nine/2026-09-08/ben') || '/' || pg_temp.day_off('restore_day_holiday', '2026-09-01') || '/' || pg_temp.got('nine/2026-09-01/ava', 'nine/2026-09-08/ben'), 'charged_package 1/ok/came 1, package_ended',
  'a restored day takes its lesson back from the old family too');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 3, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-08', 'ava', 'absent'), pg_temp.new_parent('ava'), pg_temp.mark('nine', '2026-09-01', 'ben', 'present'), pg_temp.mark('nine', '2026-09-15', 'ava', 'present');
SELECT is(pg_temp.got('nine/2026-09-08/ava'), 'dated_package', 'a child who moves to another parent keeps the answers they had');

ROLLBACK TO rules;
SELECT pg_temp.mark('nine', '2026-09-08', 'dee', 'absent');
INSERT INTO parent_students (parent_id, student_id) VALUES (pg_temp.id('P3'), pg_temp.id('dee'));
SELECT is(pg_temp.late_message('dee', '2026-09-08') || '/' || pg_temp.got('nine/2026-09-08/dee'), 'ok true/no_parent', 'a miss from before the parent joined stays free when a message is added');
SELECT pg_temp.mark('nine', '2026-09-08', 'dee', 'present'), pg_temp.mark('nine', '2026-09-08', 'dee', 'absent');
SELECT is(pg_temp.got('nine/2026-09-08/dee'), 'no_parent', 'and when the mark is changed and changed back');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT set_config('swimsync.now', '2026-09-08 07:00+08', true);
SELECT pg_temp.mark('nine', '2026-09-08', 'ava', 'absent'), pg_temp.mark('nine', '2026-09-08', 'dee', 'absent'), pg_temp.new_parent('ava');
INSERT INTO parent_students (parent_id, student_id) VALUES (pg_temp.id('P3'), pg_temp.id('dee'));
SELECT is(pg_temp.new_hours(6) || '/' || pg_temp.got('nine/2026-09-08/ava'), 'ok/charged_package 1', 'when the school changes its notice, a miss still to come keeps the answer it had under an old parent');
SELECT is(pg_temp.got('nine/2026-09-08/dee'), 'no_parent', 'and one from before the parent joined stays free');

ROLLBACK TO rules;
SELECT pg_temp.mark('nine', '2026-09-08', 'ava', 'absent'), pg_temp.new_parent('ava');
SELECT is(pg_temp.late_message('ava', '2026-09-08') || '/' || pg_temp.got('nine/2026-09-08/ava'), 'ok true/charged_adhoc', 'and a message that came too late changes none of them');
SELECT is(pg_temp.day_off('mark_day_holiday', '2026-09-08') || '/' || pg_temp.day_off('restore_day_holiday', '2026-09-08') || '/' || pg_temp.got('nine/2026-09-08/ava'), 'ok/ok/charged_adhoc', 'nor does a day voided and restored');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent'), pg_temp.paid_outside('ava', '2026-09-08');
SELECT is(pg_temp.late_message('ava', '2026-09-01') || '/' || pg_temp.got('nine/2026-09-01/ava') || '/' || pg_temp.left(1), 'ok true/charged_package 1/0', 'nor a miss a package paid for before the family paid outside SwimSync');
SELECT pg_temp.sell(2, 'P1', 1, '2026-08-20'), pg_temp.mark('nine', '2026-09-08', 'ava', 'present');
SELECT is(pg_temp.got('nine/2026-09-08/ava') || '/' || pg_temp.left(2), 'came/1', 'a lesson they paid outside takes none from a package');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent'), pg_temp.mark('nine', '2026-09-08', 'ava', 'present'), pg_temp.mark('nine', '2026-09-15', 'ava', 'absent');
SELECT isnt(pg_temp.invoice('ava', '2026-09-08', '2026-09-15'), NULL, 'a lesson and a later miss go on an invoice');
SELECT pg_temp.mark('nine', '2026-09-08', 'ava', 'cancelled_rain');
SELECT is(pg_temp.got('nine/2026-09-15/ava'), 'charged_adhoc', 'correcting the lesson leaves the miss as it was billed');
SELECT is(pg_temp.late_message('ava', '2026-09-15') || '/' || pg_temp.got('nine/2026-09-15/ava') || '/' || pg_temp.credit('2026-09-15'), 'ok true/charged_adhoc/none', 'and a message that came too late gives no money back');

ROLLBACK TO rules;
SELECT pg_temp.mark('nine', '2026-09-08', 'ava', 'present'), pg_temp.invoice('ava', '2026-09-08'), pg_temp.sell(1, 'P1', 1, '2026-08-20'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
SELECT is(pg_temp.got('nine/2026-09-08/ava') || '/' || pg_temp.left(1), 'package_ended/1', 'and an invoiced lesson corrected to a miss takes none from a package');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava,ben', 'present'), pg_temp.mark('nine', '2026-09-08', 'ben', 'absent');
SELECT is(pg_temp.got('nine/2026-09-01/ava', 'nine/2026-09-01/ben', 'nine/2026-09-08/ben'), 'came 1, came, package_ended', 'a package ends with the last lesson it paid for, so a brother who paid for that lesson misses the next one free');
UPDATE parent_packages SET status = 'cancelled' WHERE id = 'd7700000-0000-0000-0000-000000000001';
SELECT pg_temp.mark('nine', '2026-09-15', 'ben', 'absent');
SELECT is(pg_temp.got('nine/2026-09-15/ben'), 'package_ended', 'also once that package is cancelled');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'cancelled_rain');
SELECT is(pg_temp.got('nine/2026-09-01/ben') || '/' || pg_temp.left(1), 'came/1', 'and a lesson that comes back to a cancelled package pays for nothing');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT pg_temp.mark('eleven', '2026-09-15', 'ava', 'absent'), pg_temp.undo('eleven', '2026-09-15', 'ava'), pg_temp.mark('nine', '2026-09-01', 'ava', 'present'), pg_temp.mark('nine', '2026-09-08', 'ben', 'present'), pg_temp.mark('nine', '2026-09-15', 'ben', 'absent');
SELECT is(pg_temp.got('nine/2026-09-15/ben'), 'charged_adhoc', 'a lesson used later and given back doesn''t make an earlier miss free');

ROLLBACK TO rules;
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'present'), pg_temp.sell(1, 'P1', 4, '2026-08-28'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
SELECT is(pg_temp.got('nine/2026-09-08/ava'), 'package_ended', 'a package that ran out of time with lessons left ended on its last day');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 3, '2026-08-20');
SELECT pg_temp.mark('nine', d, 'ava', 'present') FROM unnest('{2026-10-06,2026-10-13,2026-10-20}'::date[]) d;
SELECT pg_temp.close_month('2026-10'), pg_temp.mark('nine', '2026-09-01', 'ava', 'present'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
SELECT is(pg_temp.got('nine/2026-09-01/ava', 'nine/2026-09-08/ava') || '/' || pg_temp.left(1), 'came, dated_package/0', 'a miss is free on a package with an end date, even when later days used it up');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 4, '2026-08-28');
UPDATE parent_packages SET value_remaining = 30 WHERE id = 'd7700000-0000-0000-0000-000000000001';
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'present'), pg_temp.mark('eleven', '2026-09-01', 'ben', 'present'), pg_temp.mark('nine', '2026-09-08', 'ben', 'absent');
SELECT is(pg_temp.got('nine/2026-09-08/ben'), 'charged_adhoc', 'one with none left ended when the last was used');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'present'), pg_temp.mark('nine', '2026-09-08', 'ava', 'trial_paid'), pg_temp.mark('nine', '2026-09-15', 'ava', 'absent');
SELECT is(pg_temp.got('nine/2026-09-15/ava'), 'package_ended', 'a paid trial is not a lesson that makes the next miss count');
SELECT pg_temp.close_month('2026-09'), pg_temp.mark('nine', '2026-10-06', 'ava', 'absent');
SELECT is(pg_temp.got('nine/2026-10-06/ava'), 'package_ended', 'nor is one in a closed month');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20'), pg_temp.mark('nine', '2026-08-25', 'ava', 'present'), pg_temp.mark('nine', '2026-10-06', 'ava', 'absent'), pg_temp.sell(2, 'P1', 1, '2026-08-21');
UPDATE parent_packages SET confirmed_at = app_now() + interval '1 minute' WHERE id = 'd7700000-0000-0000-0000-000000000002';
SELECT set_config('swimsync.now', '2026-10-27 23:00+08', true);
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'present'), pg_temp.close_month('2026-09'), pg_temp.mark('private', '2026-10-06', 'ben', 'cancelled_rain');
SELECT is(pg_temp.got('nine/2026-09-01/ava', 'nine/2026-10-06/ava'), 'came 2, package_ended', 'and a lesson that a newer package paid for is not one they paid for themselves');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava,ben', 'present'), pg_temp.mark('eleven', '2026-09-01', 'ben', 'present'), pg_temp.mark('nine', '2026-09-08', 'ben', 'absent');
SELECT is(pg_temp.day_off('mark_day_holiday', '2026-09-01') || '/' || pg_temp.got('nine/2026-09-08/ben'), 'ok/package_ended', 'voiding the day of the only lesson they paid for makes a later miss free');
SELECT is(pg_temp.day_off('restore_day_holiday', '2026-09-01') || '/' || pg_temp.got('nine/2026-09-08/ben'), 'ok/charged_adhoc', 'and restoring the day bills it again');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'present'), pg_temp.close_month('2026-09'), pg_temp.day_off('mark_day_holiday', '2026-09-01');
UPDATE parent_packages SET status = 'cancelled' WHERE id = 'd7700000-0000-0000-0000-000000000001';
SELECT is(pg_temp.day_off('restore_day_holiday', '2026-09-01') || '/' || pg_temp.left(1), 'HD/1', 'in a closed month, a day isn''t restored when its package was cancelled meanwhile');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20'), pg_temp.mark('nine', '2026-09-01', 'ava', 'present'), pg_temp.day_off('mark_day_holiday', '2026-09-01');
UPDATE parent_packages SET status = 'cancelled' WHERE id = 'd7700000-0000-0000-0000-000000000001';
SELECT is(pg_temp.day_off('restore_day_holiday', '2026-09-01') || '/' || pg_temp.got('nine/2026-09-01/ava') || '/' || pg_temp.left(1), 'ok/came/1', 'a package cancelled after the day was voided pays for nothing when it is restored');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent'), pg_temp.paid_outside('ava', '2026-09-08'), pg_temp.day_off('mark_day_holiday', '2026-09-01');
SAVEPOINT voided;
SELECT is(pg_temp.day_off('restore_day_holiday', '2026-09-01') || '/' || pg_temp.got('nine/2026-09-01/ava') || '/' || pg_temp.left(1), 'ok/charged_package 1/0', 'a miss the package paid for is paid by it again, though the family paid outside for other lessons before the void');
ROLLBACK TO voided;
SELECT pg_temp.paid_outside('ava', '2026-09-08');
SELECT is(pg_temp.day_off('restore_day_holiday', '2026-09-01') || '/' || pg_temp.got('nine/2026-09-01/ava') || '/' || pg_temp.left(1), 'ok/settled_outside/1', 'if they paid outside again after the void, the package is left alone');

ROLLBACK TO rules;
SELECT pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
SAVEPOINT missed;
SELECT NULL, pg_temp.day_off('mark_day_holiday', '2026-09-08'), pg_temp.paid_outside('ava', '2026-09-08');
SELECT is(pg_temp.day_off('restore_day_holiday', '2026-09-08') || '/' || pg_temp.got('nine/2026-09-08/ava'), 'ok/settled_outside', 'a miss no package paid for is free when they paid outside while the day was voided');
SELECT pg_temp.close_month('2026-09');
SELECT is((SELECT count(*)::int FROM unbilled_sealed_lessons('d7000000-0000-0000-0000-0000000000a0')), 0, 'and nobody asks for it later');
ROLLBACK TO missed;
SELECT pg_temp.paid_outside('ava', '2026-09-08'), pg_temp.void_and_restore('2026-09-08');
SELECT is(pg_temp.got('nine/2026-09-08/ava'), 'charged_adhoc', 'one they paid for outside before the void stays paid for');
SELECT pg_temp.close_month('2026-09');
SELECT is((SELECT count(*)::int FROM unbilled_sealed_lessons('d7000000-0000-0000-0000-0000000000a0')), 0, 'so nobody asks for it again');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent'), pg_temp.mark('eleven', '2026-09-01', 'ava', 'present'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
SELECT pg_temp.invoice('ava', '2026-09-08');
SAVEPOINT invoiced_miss;
SELECT pg_temp.mark('eleven', '2026-09-01', 'ava', 'cancelled_rain');
SELECT is(pg_temp.day_off('mark_day_holiday', '2026-09-08') || '/' || pg_temp.day_off('restore_day_holiday', '2026-09-08') || '/' || pg_temp.got('nine/2026-09-08/ava') || '/' || pg_temp.credit('2026-09-08'),
  'ok/ok/charged_adhoc/reversed', 'an invoiced miss is billed again when its day is restored, whatever changed before');
ROLLBACK TO invoiced_miss;
SELECT pg_temp.paid_outside('ava', '2026-09-08');
SELECT is(pg_temp.day_off('mark_day_holiday', '2026-09-08') || '/' || pg_temp.day_off('restore_day_holiday', '2026-09-08') || '/' || pg_temp.got('nine/2026-09-08/ava') || '/' || pg_temp.credit('2026-09-08'),
  'ok/ok/charged_adhoc/reversed', 'also when the family paid outside for other lessons before the void');
ROLLBACK TO invoiced_miss;
SELECT NULL, pg_temp.day_off('mark_day_holiday', '2026-09-08'), pg_temp.paid_outside('ava', '2026-09-08');
SELECT is(pg_temp.day_off('restore_day_holiday', '2026-09-08') || '/' || pg_temp.got('nine/2026-09-08/ava') || '/' || pg_temp.credit('2026-09-08'),
  'ok/charged_adhoc/reversed', 'and when they paid outside for other lessons while the day was voided');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
ALTER TABLE student_settlements DISABLE TRIGGER trg_settlement_tenant;
INSERT INTO student_settlements (tenant_id, student_id, settled_through, kind, amount, recorded_by)
SELECT t.id, pg_temp.id('ava'), '2026-09-15', 'paid_outside', 50, 'd7100000-0000-0000-0000-0000000000a1' FROM tenants t WHERE t.id <> 'd7000000-0000-0000-0000-0000000000a0' LIMIT 1;
ALTER TABLE student_settlements ENABLE TRIGGER trg_settlement_tenant;
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'present'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent'), pg_temp.day_off('mark_day_holiday', '2026-09-08'), pg_temp.day_off('restore_day_holiday', '2026-09-08');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'cancelled_rain');
SELECT is(pg_temp.got('nine/2026-09-08/ava'), 'charged_package 1', 'what a family paid another school changes nothing here');
SELECT pg_temp.sell(2, 'P1', 1, '2026-08-21');
SELECT is((SELECT m.cost FROM missed_lesson_costs(pg_temp.id('ava'), ARRAY[pg_temp.id('nine')], ARRAY['2026-09-15']::date[]) m), 'package', 'and the parent is told so');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent'), pg_temp.day_off('mark_day_holiday', '2026-09-01');
SELECT pg_temp.mark('nine', '2026-09-08', 'ava', 'absent'), pg_temp.mark('nine', '2026-09-15', 'ava', 'absent'), pg_temp.day_off('mark_day_holiday', '2026-09-08');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'cancelled_rain');
SELECT is(pg_temp.got('nine/2026-09-15/ava') || '/' || pg_temp.left(1), 'package_ended/1', 'correcting one voided day leaves the lesson another voided day gave back alone');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent'), pg_temp.undo('nine', '2026-09-01', 'ava'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent'), pg_temp.mark('nine', '2026-09-15', 'ava', 'absent'), pg_temp.undo('nine', '2026-09-08', 'ava');
DELETE FROM attendance WHERE student_id = pg_temp.id('ava') AND lesson_session_id = pg_temp.s('nine', '2026-09-01');
SELECT pg_temp.another_mark();
SELECT is(pg_temp.got('nine/2026-09-15/ava') || '/' || pg_temp.left(1), 'package_ended/1', 'so does deleting a mark');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20'), pg_temp.mark('nine', '2026-09-01', 'ava', 'present'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
DELETE FROM attendance WHERE student_id = pg_temp.id('ava') AND lesson_session_id = pg_temp.s('nine', '2026-09-01');
SELECT is(pg_temp.got('nine/2026-09-08/ava') || '/' || pg_temp.left(1), 'charged_package 1/0', 'a deleted mark frees its lesson for the next one');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'present'), pg_temp.day_off('mark_day_holiday', '2026-09-01'), pg_temp.new_parent('ava');
SELECT is(pg_temp.day_off('restore_day_holiday', '2026-09-01') || '/' || pg_temp.got('nine/2026-09-01/ava') || '/' || pg_temp.left(1), 'ok/came 1/0', 'a child who moved to another parent while the day was voided gets the old family''s lesson back');


ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20'), pg_temp.mark('nine', '2026-09-01', 'ava', 'present'), pg_temp.new_parent('ava'), pg_temp.mark('nine', '2026-09-01', 'ava', 'trial_paid');
SELECT is(pg_temp.void_and_restore('2026-09-01') || '/' || pg_temp.left(1), 'okok/0', 'so does one who moved before the void, while the old family''s package still paid');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20'), pg_temp.mark('nine', '2026-09-01', 'ava', 'absent'), pg_temp.day_off('mark_day_holiday', '2026-09-01');
DELETE FROM parent_students WHERE student_id = pg_temp.id('ava');
SELECT is(pg_temp.day_off('restore_day_holiday', '2026-09-01') || '/' || pg_temp.got('nine/2026-09-01/ava') || '/' || pg_temp.left(1), 'ok/charged_package 1/0', 'and so does a child who has no parent any more');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20'), pg_temp.mark('nine', '2026-09-01', 'ava', 'absent'), pg_temp.day_off('mark_day_holiday', '2026-09-01');
SELECT pg_temp.mark('nine', '2026-09-08', 'ava', 'absent'), pg_temp.undo('nine', '2026-09-08', 'ava');
SELECT is(pg_temp.day_off('restore_day_holiday', '2026-09-01') || '/' || pg_temp.got('nine/2026-09-01/ava') || '/' || pg_temp.left(1), 'ok/charged_package 1/0', 'a restored miss takes its lesson back, even after a later miss used it and was undone');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent'), pg_temp.paid_outside('ava', '2026-09-08'), pg_temp.day_off('mark_day_holiday', '2026-09-08');
UPDATE parent_packages SET status = 'cancelled' WHERE id = 'd7700000-0000-0000-0000-000000000001';
SELECT is(pg_temp.day_off('restore_day_holiday', '2026-09-08') || '/' || pg_temp.got('nine/2026-09-08/ava'), 'ok/settled_outside', 'a restored miss whose package was cancelled meanwhile is covered by what the family paid outside');

ROLLBACK TO rules;
DELETE FROM absence_charge_terms;
SELECT pg_temp.sell(1, 'P1', 3, '2026-08-20'), pg_temp.mark('nine', '2026-09-01', 'ava', 'present'), pg_temp.day_off('mark_day_holiday', '2026-09-01'), pg_temp.terms(true, 4, '2026-09-02 08:00+08');
SELECT is(pg_temp.day_off('restore_day_holiday', '2026-09-01') || '/' || pg_temp.got('nine/2026-09-01/ava') || '/' || pg_temp.left(1), 'ok/came 1/0', 'a day voided before the school charged gets its lessons back as well');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent'), pg_temp.close_month('2026-09'), pg_temp.void_and_restore('2026-09-08'), pg_temp.day_off('mark_day_holiday', '2026-09-08');
UPDATE parent_packages SET status = 'cancelled' WHERE id = 'd7700000-0000-0000-0000-000000000001';
SELECT is(pg_temp.day_off('restore_day_holiday', '2026-09-08') || '/' || pg_temp.got('nine/2026-09-08/ava'), 'ok/package_ended', 'a package cancelled before a second restore doesn''t pay');

ROLLBACK TO rules;
SELECT pg_temp.mark('nine', '2026-09-08', 'ava', 'absent'), pg_temp.day_off('mark_day_holiday', '2026-09-08');
DELETE FROM parent_students WHERE student_id = pg_temp.id('ava');
SELECT is(pg_temp.day_off('restore_day_holiday', '2026-09-08') || '/' || pg_temp.got('nine/2026-09-08/ava'), 'ok/no_parent', 'a restored miss nobody can pay for is free');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 3, '2026-08-20'), pg_temp.sell(2, 'P1', 4, '2026-08-27'), pg_temp.mark('nine', '2026-09-01', 'ava', 'present');
SELECT is(pg_temp.got('nine/2026-09-01/ava'), 'came 2', 'the package that ends first pays first');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 3, '2026-08-20');
UPDATE parent_packages SET status = 'cancelled' WHERE id = 'd7700000-0000-0000-0000-000000000001';
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'present'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
SELECT is(pg_temp.got('nine/2026-09-01/ava', 'nine/2026-09-08/ava'), 'came, charged_adhoc', 'a cancelled package with an end date doesn''t make a miss free once the family pays for a lesson');

ROLLBACK TO rules;
SELECT pg_temp.sell_for(1, 'ava'), pg_temp.mark('nine', '2026-09-01', 'ava', 'present');
UPDATE parent_packages SET student_id = pg_temp.id('ben') WHERE id = 'd7700000-0000-0000-0000-000000000001';
SELECT pg_temp.another_mark();
SELECT is(pg_temp.got('nine/2026-09-01/ava') || '/' || pg_temp.left(1), 'came 1/0', 'a package that goes to a brother later still pays for what it paid for');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 2, '2026-08-20');
UPDATE parent_packages SET value_remaining = 60 WHERE id = 'd7700000-0000-0000-0000-000000000001';
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent'), pg_temp.undo('nine', '2026-09-01', 'ava'), pg_temp.close_month('2026-09');
SELECT NULL, pg_temp.day_off('mark_day_holiday', '2026-09-08'), pg_temp.mark('nine', '2026-10-06', 'ava', 'absent'), pg_temp.close_month('2026-10');
SELECT is(pg_temp.day_off('restore_day_holiday', '2026-09-08') || '/' || pg_temp.got('nine/2026-09-08/ava', 'nine/2026-10-06/ava') || '/' || pg_temp.left(1), 'ok/package_ended, charged_package 1/1', 'a restored miss doesn''t take a lesson that an undo gave back for later ones');

ROLLBACK TO rules;
SELECT pg_temp.mark('nine', '2026-08-25', 'ava', 'present'), pg_temp.close_month('2026-08'), pg_temp.sell(1, 'P1', 1, '2026-08-20'), pg_temp.mark('nine', '2026-09-01', 'ava', 'present'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
SELECT is(pg_temp.got('nine/2026-09-08/ava') || '/' || pg_temp.day_off('mark_day_holiday', '2026-09-01') || '/' || pg_temp.got('nine/2026-09-08/ava'), 'package_ended/ok/package_ended', 'voiding the day that used a package up leaves a later free miss free');
SELECT NULL, pg_temp.day_off('restore_day_holiday', '2026-09-01'), pg_temp.paid_outside('ava', '2026-09-01');
SELECT pg_temp.mark('nine', '2026-09-01', 'ben', 'cancelled_rain'), pg_temp.mark('eleven', '2026-09-01', 'ava,ben', 'cancelled_rain'), pg_temp.mark('private', '2026-09-01', 'ava,ben', 'cancelled_rain');
SELECT is(pg_temp.void_and_restore('2026-09-01') || '/' || pg_temp.got('nine/2026-09-01/ava', 'nine/2026-09-08/ava'), 'okok/came 1, package_ended', 'so does restoring it');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 2, '2026-08-20');
UPDATE parent_packages SET value_remaining = 60 WHERE id = 'd7700000-0000-0000-0000-000000000001';
SELECT pg_temp.mark('nine', '2026-10-06', 'ben', 'present'), pg_temp.mark('nine', '2026-10-20', 'ben', 'present'), pg_temp.close_month('2026-10');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent'), pg_temp.mark('nine', '2026-09-08', 'ava', 'present'), pg_temp.mark('nine', '2026-10-13', 'ava', 'absent');
SELECT is(pg_temp.got('nine/2026-09-01/ava', 'nine/2026-09-08/ava', 'nine/2026-10-13/ava'), 'package_ended, came, package_ended', 'a miss is free when the package was last used between it and the lesson they paid for');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 2, '2026-08-20');
UPDATE parent_packages SET value_remaining = 90 WHERE id = 'd7700000-0000-0000-0000-000000000001';
SELECT pg_temp.mark('nine', '2026-10-06', 'ben', 'absent'), pg_temp.mark('nine', '2026-10-13', 'ben', 'absent'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent'), pg_temp.undo('nine', '2026-09-08', 'ava');
SELECT pg_temp.mark('nine', '2026-09-15', 'ava', 'absent'), pg_temp.mark('nine', '2026-09-01', 'ava', 'present'), pg_temp.mark('nine', '2026-09-01', 'ava', 'cancelled_rain'), pg_temp.close_month('2026-09');
SELECT pg_temp.mark('private', '2026-10-06', 'ben', 'cancelled_rain');
SELECT is(pg_temp.got('nine/2026-09-15/ava', 'nine/2026-10-06/ben', 'nine/2026-10-13/ben') || '/' || pg_temp.left(1), 'charged_package 1, charged_package 1, charged_package 1/0', 'a lesson given back is used once, also after its month is closed');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT set_config('swimsync.now', '2026-09-08 10:30+08', true);
SELECT pg_temp.mark('eleven', '2026-09-08', 'ava', 'absent'), pg_temp.new_parent('ava'), pg_temp.mark('nine', '2026-09-08', 'ava', 'cancelled_rain');
SELECT set_config('swimsync.now', '2026-09-08 12:30+08', true);
UPDATE parent_students SET parent_id = pg_temp.id('P1') WHERE student_id = pg_temp.id('ava');
SELECT pg_temp.another_mark();
SELECT is(pg_temp.got('eleven/2026-09-08/ava') || '/' || pg_temp.left(1), 'charged_package 1/0', 'a child who moves to another parent and back keeps the answers they had');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 4, '2026-08-27');
SELECT set_config('swimsync.now', '2026-09-08 12:30+08', true);
SELECT pg_temp.mark('nine', '2026-09-08', 'ava', 'present'), pg_temp.mark('eleven', '2026-09-08', 'ava', 'absent');
SELECT NULL, pg_temp.try('d7100000-0000-0000-0000-0000000000a1', $q$SELECT extend_package_to('d7700000-0000-0000-0000-000000000001', '2026-09-03', '2026-09-10')$q$), pg_temp.another_mark();
SELECT is(pg_temp.got('eleven/2026-09-08/ava'), 'charged_adhoc', 'once the lesson has started, extending the package changes nothing for it');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 4, '2026-08-27');
SELECT set_config('swimsync.now', '2026-09-08 10:30+08', true);
SELECT pg_temp.mark('nine', '2026-09-08', 'ava', 'present'), pg_temp.mark('eleven', '2026-09-08', 'ava', 'absent');
SELECT is(pg_temp.got('eleven/2026-09-08/ava'), 'charged_adhoc', 'a miss marked before the lesson, after the package ended, is billed');
SELECT NULL, pg_temp.try('d7100000-0000-0000-0000-0000000000a1', $q$SELECT extend_package_to('d7700000-0000-0000-0000-000000000001', '2026-09-03', '2026-09-10')$q$), pg_temp.another_mark();
SELECT is(pg_temp.got('eleven/2026-09-08/ava'), 'charged_adhoc', 'extending the package changes nothing for a miss already marked, also before its lesson starts');
SELECT pg_temp.mark('eleven', '2026-09-08', 'ava', 'present'), pg_temp.mark('eleven', '2026-09-08', 'ava', 'absent');
SELECT is(pg_temp.got('eleven/2026-09-08/ava'), 'dated_package', 'until the lesson is marked again');

ROLLBACK TO rules;
INSERT INTO package_products (id, tenant_id, name, lesson_count, rate_per_lesson, validity_weeks, no_expiry) VALUES ('d7600000-0000-0000-0000-000000000008', 'd7000000-0000-0000-0000-0000000000a0', 'Any type', 1, 30.00, 20, true);
SELECT pg_temp.sell(1, 'P1', 4, '2026-08-27'), pg_temp.sell(2, 'P1', 8, '2026-08-20');
SELECT set_config('swimsync.now', '2026-09-08 10:30+08', true);
SELECT pg_temp.mark('eleven', '2026-09-08', 'ava', 'absent'), pg_temp.try('d7100000-0000-0000-0000-0000000000a1', $q$SELECT extend_package_to('d7700000-0000-0000-0000-000000000001', '2026-09-03', '2026-09-10')$q$);
SELECT is(pg_temp.told('private', '2026-09-08'), 'free', 'after the package is extended, a parent is told what the next miss will cost');
SELECT pg_temp.mark('private', '2026-09-08', 'ava', 'absent');
SELECT is(pg_temp.got('eleven/2026-09-08/ava', 'private/2026-09-08/ava'), 'charged_package 2, package_ended', 'and that is what it costs');

ROLLBACK TO rules;
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'present'), pg_temp.sell(1, 'P1', 1, '2026-08-20'), pg_temp.mark('nine', '2026-09-08', 'ava', 'present'), pg_temp.sell(2, 'P1', 1, '2026-08-21');
SELECT is(pg_temp.got('nine/2026-09-01/ava', 'nine/2026-09-08/ava'), 'came, came 1', 'a lesson from before the family had a package waits for the next invoice');
SELECT is(pg_temp.check_marked(2) || '/' || pg_temp.got('nine/2026-09-01/ava', 'nine/2026-09-08/ava'), '1/came 2, came 1', 'Check marked lessons pays for it from the package it shows, and the other lesson keeps its own');
SELECT pg_temp.another_mark();
SELECT is(pg_temp.got('nine/2026-09-01/ava', 'nine/2026-09-08/ava'), 'came 2, came 1', 'also after the next save');

ROLLBACK TO rules;
SELECT set_config('swimsync.now', '2026-09-08 10:30+08', true);
SELECT pg_temp.mark('nine', '2026-09-08', 'ava', 'present'), pg_temp.mark('eleven', '2026-09-08', 'ava', 'absent'), pg_temp.sell(1, 'P1', 1, '2026-09-08');
UPDATE parent_packages SET confirmed_at = app_now() + interval '1 minute';
SELECT set_config('swimsync.now', '2026-09-08 10:45+08', true);
SELECT pg_temp.another_mark();
SELECT is(pg_temp.got('eleven/2026-09-08/ava') || '/' || pg_temp.left(1), 'charged_adhoc/1', 'a package bought after a miss was marked doesn''t pay for it, even before the lesson starts');
SELECT is(pg_temp.new_hours(6) || '/' || pg_temp.got('eleven/2026-09-08/ava'), 'ok/charged_adhoc', 'also when the school changes its notice');
SELECT pg_temp.mark('eleven', '2026-09-08', 'ava', 'present'), pg_temp.mark('eleven', '2026-09-08', 'ava', 'absent');
SELECT is(pg_temp.got('eleven/2026-09-08/ava') || '/' || pg_temp.left(1), 'charged_adhoc/1', 'or the miss is marked again');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20'), pg_temp.sell(2, 'P1', 1, '2026-08-21'), pg_temp.mark('nine', '2026-09-01', 'ben', 'present');
SELECT set_config('swimsync.now', '2026-09-08 10:30+08', true);
SELECT pg_temp.mark('eleven', '2026-09-08', 'ava', 'absent');
UPDATE parent_packages SET status = 'cancelled' WHERE id = 'd7700000-0000-0000-0000-000000000002';
SELECT NULL, pg_temp.void_and_restore('2026-09-08'), pg_temp.mark('nine', '2026-09-01', 'ben', 'cancelled_rain');
SELECT is(pg_temp.new_hours(6) || '/' || pg_temp.got('eleven/2026-09-08/ava') || '/' || pg_temp.left(1), 'ok/charged_package 2/1', 'a restored miss still to come keeps its answer when the school changes its notice');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20'), pg_temp.mark('nine', '2026-09-01', 'ava', 'absent');
UPDATE parent_packages SET start_date = '2026-09-04' WHERE id = 'd7700000-0000-0000-0000-000000000001';
SELECT private.settle_absences('d7000000-0000-0000-0000-0000000000a0', jsonb_build_array(jsonb_build_object('attendance_id', a.id, 'lesson_session_id', a.lesson_session_id, 'student_id', a.student_id, 'old_status', 'absent', 'new_status', 'absent')))
  FROM attendance a WHERE a.lesson_session_id = pg_temp.s('nine', '2026-09-01');
SELECT is(pg_temp.got('nine/2026-09-01/ava'), 'charged_package 1', 'a past miss keeps the packages it was marked with');

ROLLBACK TO rules;
INSERT INTO package_products (id, tenant_id, name, category_id, lesson_count, rate_per_lesson, validity_weeks, no_expiry) VALUES ('d7600000-0000-0000-0000-000000000008', 'd7000000-0000-0000-0000-0000000000a0', 'Dated 2', pg_temp.id('group'), 2, 30.00, 20, false);
DELETE FROM absence_charge_terms;
SELECT pg_temp.sell(1, 'P1', 8, '2026-08-20'), pg_temp.mark('nine', '2026-09-01', 'ava', 'present'), pg_temp.mark('nine', '2026-09-08', 'ava', 'present'), pg_temp.terms(true, 4, '2026-08-20 08:00+08');
SELECT pg_temp.mark('nine', '2026-09-08', 'ben,cai,dee', 'cancelled_rain'), pg_temp.mark('eleven', '2026-09-08', 'ava,ben,cai,dee', 'cancelled_rain'), pg_temp.mark('private', '2026-09-08', 'ava,ben,cai,dee', 'cancelled_rain');
SELECT pg_temp.mark('nine', '2026-09-15', 'ava', 'absent'), pg_temp.day_off('mark_day_holiday', '2026-09-01'), pg_temp.day_off('mark_day_holiday', '2026-09-08'), pg_temp.mark('nine', '2026-08-25', 'ben', 'present'), pg_temp.close_month('2026-08');
SELECT is(pg_temp.day_off('restore_day_holiday', '2026-09-08') || '/' || pg_temp.got('nine/2026-09-08/ava', 'nine/2026-09-15/ava') || '/' || pg_temp.left(1), 'ok/came, charged_adhoc/1', 'a restored lesson the family now pays for bills a later free miss straight away');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20'), pg_temp.mark('nine', '2026-09-01', 'ava', 'present'), pg_temp.mark('nine', '2026-09-08', 'ava', 'present');
SELECT NULL, pg_temp.day_off('mark_day_holiday', '2026-09-01'), pg_temp.mark('nine', '2026-09-22', 'ben', 'present');
SAVEPOINT used_since;
SELECT is(pg_temp.day_off('restore_day_holiday', '2026-09-01') || '/' || pg_temp.got('nine/2026-09-01/ava', 'nine/2026-09-08/ava', 'nine/2026-09-22/ben'), 'ok/came 1, came, came', 'a restored lesson takes its package lesson back from a later one');
ROLLBACK TO used_since;
SELECT pg_temp.invoice('ava', '2026-09-08');
SELECT is(pg_temp.day_off('restore_day_holiday', '2026-09-01') || '/' || pg_temp.got('nine/2026-09-08/ava', 'nine/2026-09-22/ben'), 'HD/came, came 1', 'but nothing is restored once the family has its invoice for that month');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20'), pg_temp.sell(2, 'P2', 1, '2026-08-20'), pg_temp.mark('nine', '2026-09-08', 'ava,cai', 'present'), pg_temp.mark('nine', '2026-09-15', 'ava', 'present');
SELECT pg_temp.invoice('ava', '2026-09-15'), pg_temp.mark('nine', '2026-09-01', 'ava,cai', 'present');
SELECT is(pg_temp.got('nine/2026-09-01/ava', 'nine/2026-09-08/ava'), 'came, came 1', 'once a family has its invoice for a month, its other lessons in that month keep what paid for them');
SELECT is(pg_temp.got('nine/2026-09-01/cai', 'nine/2026-09-08/cai'), 'came 2, came', 'while another family''s lessons are still paid for in order');

ROLLBACK TO rules;
INSERT INTO parent_tenants (parent_id, tenant_id) VALUES (pg_temp.id('P1'), 'd7000000-0000-0000-0000-0000000000b0');
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20'), pg_temp.mark('nine', '2026-09-08', 'ava', 'present'), pg_temp.has_invoice('P1', 'd7000000-0000-0000-0000-0000000000a0', '2026-10'), pg_temp.has_invoice('P1', 'd7000000-0000-0000-0000-0000000000b0', '2026-09');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'present');
SELECT is(pg_temp.got('nine/2026-09-01/ava', 'nine/2026-09-08/ava'), 'came 1, came', 'an invoice for another month, or from another school, closes nothing');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20'), pg_temp.sell(2, 'P1', 2, '2026-08-21'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
SELECT NULL, pg_temp.day_off('mark_day_holiday', '2026-09-08'), pg_temp.mark('nine', '2026-09-01', 'ben', 'present');
SAVEPOINT given_away;
SELECT pg_temp.has_invoice('P2', 'd7000000-0000-0000-0000-0000000000a0', '2026-09');
SELECT is(pg_temp.day_off('restore_day_holiday', '2026-09-08') || '/' || pg_temp.got('nine/2026-09-01/ben', 'nine/2026-09-08/ava'), 'ok/came 1, charged_package 2', 'another family''s invoice doesn''t close the month for this one');
ROLLBACK TO given_away;
SELECT pg_temp.has_invoice('P1', 'd7000000-0000-0000-0000-0000000000a0', '2026-09');
SELECT is(pg_temp.day_off('restore_day_holiday', '2026-09-08') || '/' || pg_temp.got('nine/2026-09-01/ben', 'nine/2026-09-08/ava'), 'ok/came 1, package_ended', 'once the family has its invoice, a restored miss is free when its package lesson was used meanwhile');

ROLLBACK TO rules;
SELECT pg_temp.mark('nine', '2026-09-08', 'ava', 'absent'), pg_temp.invoice('ava', '2026-09-08'), pg_temp.sell(1, 'P1', 1, '2026-08-20'), pg_temp.mark('nine', '2026-09-08', 'ava', 'present');
SELECT is(pg_temp.got('nine/2026-09-08/ava') || '/' || pg_temp.left(1), 'came/1', 'a miss on an invoice that is corrected to Present isn''t paid from a package too');

ROLLBACK TO rules;
SELECT pg_temp.mark('nine', '2026-09-08', 'ava', 'present'), pg_temp.invoice('ava', '2026-09-08'), pg_temp.new_parent('ava'), pg_temp.sell(1, 'P3', 2, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-08', 'ava', 'cancelled_rain');
SELECT pg_temp.mark('nine', '2026-09-08', 'ava', 'present');
SELECT pg_temp.mark('nine', '2026-09-15', 'ava', 'present');
SELECT is(pg_temp.got('nine/2026-09-08/ava', 'nine/2026-09-15/ava') || '/' || pg_temp.left(1), 'came, came 1/4', 'a lesson on an earlier parent''s invoice isn''t paid from the new parent''s package too');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20'), pg_temp.mark('nine', '2026-09-01', 'ava', 'absent'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
SELECT NULL, pg_temp.day_off('mark_day_holiday', '2026-09-01'), pg_temp.paid_outside('ava', '2026-09-01');
SELECT is(pg_temp.day_off('restore_day_holiday', '2026-09-01') || '/' || pg_temp.got('nine/2026-09-01/ava', 'nine/2026-09-08/ava') || '/' || pg_temp.left(1), 'ok/settled_outside, package_ended/1', 'a restored miss the family paid outside leaves its package lesson for later marks');
SELECT pg_temp.mark('nine', '2026-09-15', 'ava', 'absent');
SELECT is(pg_temp.got('nine/2026-09-08/ava', 'nine/2026-09-15/ava') || '/' || pg_temp.left(1), 'package_ended, charged_package 1/0', 'and the next one marked uses it');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20'), pg_temp.mark('nine', '2026-09-01', 'ava', 'present'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
SELECT NULL, pg_temp.day_off('mark_day_holiday', '2026-09-01'), pg_temp.paid_outside('ava', '2026-09-01');
UPDATE student_settlements SET recorded_at = recorded_at + interval '1 minute';
SELECT is(pg_temp.day_off('restore_day_holiday', '2026-09-01') || '/' || pg_temp.got('nine/2026-09-01/ava', 'nine/2026-09-08/ava') || '/' || pg_temp.left(1), 'ok/came, package_ended/1', 'so does a restored lesson the child came to');

ROLLBACK TO rules;
INSERT INTO package_products (id, tenant_id, name, lesson_count, rate_per_lesson, validity_weeks, no_expiry, single_child) VALUES ('d7600000-0000-0000-0000-000000000009', 'd7000000-0000-0000-0000-0000000000a0', 'One child', 1, 30.00, 20, true, true);
INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status, start_date, confirmed_at, student_id)
VALUES ('d7700000-0000-0000-0000-000000000001', 'd7000000-0000-0000-0000-0000000000a0', pg_temp.id('P1'), 'd7600000-0000-0000-0000-000000000009', 'active', '2026-08-20', '2026-08-20 00:00+08', pg_temp.id('ben'));
SELECT set_config('swimsync.now', '2026-09-08 10:30+08', true);
SELECT pg_temp.mark('eleven', '2026-09-08', 'ava', 'absent'), pg_temp.try('d7100000-0000-0000-0000-0000000000a1', format('SELECT reassign_package_child(%L, %L)', 'd7700000-0000-0000-0000-000000000001', pg_temp.id('ava')));
SELECT is(pg_temp.told('private', '2026-09-08'), 'package', 'with two lessons still to come, a parent is told the second miss uses the package just moved to the child');
SELECT pg_temp.mark('private', '2026-09-08', 'ava', 'absent');
SELECT is(pg_temp.got('eleven/2026-09-08/ava', 'private/2026-09-08/ava'), 'charged_adhoc, charged_package 1', 'and it does');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 4, '2026-09-04');
SELECT set_config('swimsync.now', '2026-09-08 07:30+08', true);
SELECT NULL, pg_temp.try('d7100000-0000-0000-0000-0000000000a1', format('SELECT set_package_end_date_removed(%L, true) IS NULL', 'd7700000-0000-0000-0000-000000000001')), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
SELECT is(pg_temp.got('nine/2026-09-08/ava') || '/' || pg_temp.left(1), 'charged_package 1/4', 'a miss still to come uses a package that lost its end date');
SELECT NULL, pg_temp.day_off('mark_day_holiday', '2026-09-08'), pg_temp.try('d7100000-0000-0000-0000-0000000000a1', format('SELECT set_package_end_date_removed(%L, false) IS NULL', 'd7700000-0000-0000-0000-000000000001'));
SELECT is(pg_temp.day_off('restore_day_holiday', '2026-09-08') || '/' || pg_temp.got('nine/2026-09-08/ava') || '/' || pg_temp.left(1), 'ok/dated_package/5', 'and is free when its day is restored after the package got its end date back');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent'), pg_temp.mark('nine', '2026-09-15', 'ava', 'absent'), pg_temp.undo('nine', '2026-09-08', 'ava');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'present'), pg_temp.mark('eleven', '2026-09-01', 'ava', 'present'), pg_temp.mark('nine', '2026-09-22', 'ava', 'absent');
SELECT is(pg_temp.got('nine/2026-09-01/ava', 'eleven/2026-09-01/ava', 'nine/2026-09-22/ava'), 'came 1, came, charged_adhoc', 'a charge that was undone doesn''t make a miss marked later free');
SELECT is(pg_temp.got('nine/2026-09-15/ava'), 'package_ended', 'a miss that was already free stays free');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 3, '2026-08-20'), pg_temp.mark('nine', '2026-09-08', 'ava', 'present'), pg_temp.mark('private', '2026-09-01', 'ava', 'absent'), pg_temp.mark('eleven', '2026-09-01', 'ben', 'absent');
SELECT NULL, pg_temp.day_off('mark_day_holiday', '2026-09-08'), pg_temp.mark('nine', '2026-08-25', 'ava', 'present'), pg_temp.mark('nine', '2026-09-01', 'ava,ben', 'present'), pg_temp.mark('eleven', '2026-09-01', 'ava', 'absent');
SELECT is(pg_temp.got('nine/2026-08-25/ava', 'nine/2026-09-01/ava', 'eleven/2026-09-01/ava'), 'came 1, came, charged_adhoc', 'nor does a package with an end date whose lesson was given back from a voided day');
SELECT is(pg_temp.got('nine/2026-09-01/ben', 'eleven/2026-09-01/ben'), 'came, dated_package', 'and there too a miss that was already free stays free');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20'), pg_temp.mark('nine', '2026-09-01', 'ava', 'absent'), pg_temp.mark('eleven', '2026-09-01', 'ava', 'present'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
SELECT NULL, pg_temp.undo('nine', '2026-09-01', 'ava'), pg_temp.mark('nine', '2026-09-15', 'ava', 'absent'), pg_temp.undo('nine', '2026-09-15', 'ava');
SELECT is(pg_temp.got('eleven/2026-09-01/ava', 'nine/2026-09-08/ava'), 'came, charged_adhoc', 'a later lesson that was given back doesn''t make an earlier miss free');

ROLLBACK TO rules;
INSERT INTO package_products (id, tenant_id, name, category_id, lesson_count, rate_per_lesson, validity_weeks, no_expiry) VALUES ('d7600000-0000-0000-0000-000000000009', 'd7000000-0000-0000-0000-0000000000a0', 'Private 5', pg_temp.id('priv'), 5, 30.00, 20, true);
SELECT pg_temp.sell(2, 'P1', 9, '2026-08-20'), pg_temp.mark('private', '2026-09-08', 'ben', 'absent'), pg_temp.mark('private', '2026-09-22', 'ben', 'absent');
SAVEPOINT private_package;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20'), pg_temp.mark('nine', '2026-09-01', 'ava', 'present'), pg_temp.mark('eleven', '2026-09-01', 'ava', 'present'), pg_temp.mark('nine', '2026-09-15', 'ava', 'absent');
SELECT is(pg_temp.undo('private', '2026-09-08', 'ben') || pg_temp.got('eleven/2026-09-01/ava', 'nine/2026-09-15/ava') || '/' || pg_temp.left(2), 'ok came, charged_adhoc/4', 'a lesson given back to a package for another class type doesn''t make her miss free');
ROLLBACK TO private_package;
SELECT pg_temp.sell(1, 'P1', 3, '2026-08-20'), pg_temp.mark('nine', '2026-08-25', 'ava', 'present'), pg_temp.mark('nine', '2026-09-01', 'ava', 'present'), pg_temp.mark('eleven', '2026-09-01', 'ava', 'absent');
SELECT is(pg_temp.undo('private', '2026-09-08', 'ben') || pg_temp.got('nine/2026-08-25/ava', 'eleven/2026-09-01/ava') || '/' || pg_temp.left(2), 'ok came 1, charged_adhoc/4', 'also when her own package had an end date');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 3, '2026-08-20'), pg_temp.mark('nine', '2026-09-01', 'ava', 'present');
SELECT NULL, pg_temp.day_off('mark_day_holiday', '2026-09-01'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
SELECT is(pg_temp.got('nine/2026-09-08/ava') || '/' || pg_temp.left(1), 'dated_package/1', 'a package with an end date and a lesson left makes a miss free, also when that lesson was given back');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
SELECT NULL, pg_temp.undo('nine', '2026-09-08', 'ava');
UPDATE parent_packages SET value_remaining = 0;
SELECT pg_temp.mark('nine', '2026-09-15', 'ava', 'present');
SELECT is(pg_temp.got('nine/2026-09-15/ava') || '/' || pg_temp.left(1), 'came/0', 'a lesson given back pays for nothing once its package is empty');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20'), pg_temp.sell(2, 'P1', 1, '2026-08-21');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent'), pg_temp.mark('eleven', '2026-09-01', 'ava', 'absent'), pg_temp.mark('nine', '2026-10-06', 'ava', 'present');
SAVEPOINT two_packages;
SELECT NULL, pg_temp.undo('eleven', '2026-09-01', 'ava'), pg_temp.undo('nine', '2026-09-01', 'ava'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
SELECT is(pg_temp.got('nine/2026-09-08/ava', 'nine/2026-10-06/ava'), 'charged_package 1, came', 'a miss uses the lesson given back to the first of two packages');
SELECT NULL, pg_temp.day_off('mark_day_holiday', '2026-09-08'), pg_temp.close_month('2026-09'), pg_temp.day_off('restore_day_holiday', '2026-09-08'), pg_temp.mark('private', '2026-10-06', 'ben', 'cancelled_rain');
SELECT is(pg_temp.got('nine/2026-09-08/ava', 'nine/2026-10-06/ava') || '/' || pg_temp.left(1) || pg_temp.left(2), 'charged_package 1, came/01', 'restored in a closed month, it takes that one back and not the other package''s');
ROLLBACK TO two_packages;
SELECT NULL, pg_temp.undo('nine', '2026-09-01', 'ava'), pg_temp.mark('nine', '2026-08-25', 'ava', 'absent'), pg_temp.undo('eleven', '2026-09-01', 'ava'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
SELECT is(pg_temp.got('nine/2026-08-25/ava', 'nine/2026-09-08/ava', 'nine/2026-10-06/ava'), 'charged_package 1, charged_package 2, came', 'the next miss uses the second package''s');
SELECT NULL, pg_temp.day_off('mark_day_holiday', '2026-09-08'), pg_temp.mark('nine', '2026-08-25', 'ava', 'cancelled_rain'), pg_temp.close_month('2026-09'), pg_temp.day_off('restore_day_holiday', '2026-09-08'), pg_temp.mark('private', '2026-10-06', 'ben', 'cancelled_rain');
SELECT is(pg_temp.got('nine/2026-09-08/ava', 'nine/2026-10-06/ava') || '/' || pg_temp.left(1) || pg_temp.left(2), 'charged_package 2, came/10', 'and takes that one back as well, though the first package has a lesson again');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20'), pg_temp.mark('nine', '2026-09-08', 'ava', 'present'), pg_temp.terms(false, 4, '2026-10-20 19:00+08'), pg_temp.mark('nine', '2026-09-01', 'ava', 'present');
SELECT is(pg_temp.got('nine/2026-09-01/ava', 'nine/2026-09-08/ava'), 'came 1, came', 'a school that stopped charging still pays in lesson order');

ROLLBACK TO rules;
INSERT INTO makeup_bookings (tenant_id, student_id, class_id, session_date, category_id, home_class_id, booked_by)
VALUES ('d7000000-0000-0000-0000-0000000000a0', pg_temp.id('ava'), pg_temp.id('private'), '2026-09-08', pg_temp.id('group'), pg_temp.id('nine'), 'd7100000-0000-0000-0000-0000000000a1');
SELECT pg_temp.sell(1, 'P1', 2, '2026-08-20'), pg_temp.mark('private', '2026-09-08', 'ava,ben', 'absent');
SELECT is(pg_temp.got('private/2026-09-08/ava', 'private/2026-09-08/ben'), 'charged_package 1, charged_adhoc', 'a missed make-up is paid for as the class type it makes up for');

ROLLBACK TO rules;
INSERT INTO trial_bookings (tenant_id, student_id, class_id, session_date, category_id, booked_by) VALUES ('d7000000-0000-0000-0000-0000000000a0', pg_temp.id('ava'), pg_temp.id('nine'), '2026-09-01', pg_temp.id('group'), 'd7100000-0000-0000-0000-0000000000a1');
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent'), pg_temp.mark('nine', '2026-09-01', 'ava', 'absent');
SELECT is(pg_temp.got('nine/2026-09-01/ava', 'nine/2026-09-08/ava'), 'trial, charged_package 1', 'a missed trial is free and takes no package lesson from a later miss');

ROLLBACK TO rules;
SELECT set_config('swimsync.now', '2026-08-31 08:00+08', true);
SELECT is(left(pg_temp.try('d7100000-0000-0000-0000-0000000000a1', format('SELECT cancel_lesson(%L, %L, %L)', pg_temp.id('nine'), '2026-09-01', 'Pool closed')), 2), 'ok', 'a lesson is cancelled before its day');
SELECT set_config('swimsync.now', '2026-10-20 20:00+08', true);
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent'), pg_temp.mark('nine', '2026-09-01', 'ava', 'absent');
SELECT is(pg_temp.got('nine/2026-09-01/ava', 'nine/2026-09-08/ava'), 'lesson_cancelled, charged_package 1', 'a miss in it is free and takes no package lesson from a later miss');

ROLLBACK TO rules;
INSERT INTO students (id, full_name, assignment_status, is_active, tenant_id) VALUES ('d7300000-0000-0000-0000-000000000009', 'AB ava again', 'unassigned', true, 'd7000000-0000-0000-0000-0000000000a0');
INSERT INTO parent_students (parent_id, student_id) VALUES (pg_temp.id('P1'), 'd7300000-0000-0000-0000-000000000009');
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20'), pg_temp.mark('nine', '2026-09-01', 'ava', 'absent'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
SELECT is(left(pg_temp.try('d7100000-0000-0000-0000-0000000000a1', format('SELECT merged FROM (SELECT ''yes'' AS merged FROM merge_students(%L, %L)) x', pg_temp.id('ava'), 'd7300000-0000-0000-0000-000000000009')), 6), 'ok yes', 'a duplicate child is merged');
SELECT pg_temp.another_mark();
SELECT is(pg_temp.got('nine/2026-09-01/ava', 'nine/2026-09-08/ava'), 'charged_package 1, package_ended', 'and the child keeps the same answers');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20'), pg_temp.mark('nine', '2026-09-01', 'ava', 'present');
UPDATE students SET tenant_id = 'd7000000-0000-0000-0000-0000000000b0' WHERE id = pg_temp.id('ava');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent'), pg_temp.mark('nine', '2026-09-08', 'ava', 'present');
SELECT is(pg_temp.got('nine/2026-09-01/ava', 'nine/2026-09-08/ava') || '/' || pg_temp.left(1), 'charged_package 1, came/0', 'a child who moved to another school keeps paying from the package for lessons here');
ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20'), pg_temp.mark('nine', '2026-09-01', 'ava', 'absent'), pg_temp.mark('nine', '2026-09-08', 'ava', 'present');
SAVEPOINT before_move;
UPDATE students SET tenant_id = 'd7000000-0000-0000-0000-0000000000b0' WHERE id = pg_temp.id('ava');
SELECT is(pg_temp.void_and_restore('2026-09-01') || '/' || pg_temp.got('nine/2026-09-01/ava', 'nine/2026-09-08/ava') || '/' || pg_temp.left(1), 'okok/charged_package 1, came/0', 'also when a day is voided and restored after the move');
ROLLBACK TO before_move;
SELECT NULL, pg_temp.day_off('mark_day_holiday', '2026-09-01');
UPDATE students SET tenant_id = 'd7000000-0000-0000-0000-0000000000b0' WHERE id = pg_temp.id('ava');
SELECT is(pg_temp.day_off('restore_day_holiday', '2026-09-01') || '/' || pg_temp.got('nine/2026-09-01/ava', 'nine/2026-09-08/ava') || '/' || pg_temp.left(1), 'ok/charged_package 1, came/0', 'or moves while the day is voided');

ROLLBACK TO rules;
INSERT INTO tenant_public_holidays (tenant_id, holiday_date, name) VALUES ('d7000000-0000-0000-0000-0000000000a0', '2026-09-15', 'Closed');
DELETE FROM absence_charge_terms;
SELECT pg_temp.sell(1, 'P1', 3, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-15', 'ava', 'present'), pg_temp.mark('nine', '2026-09-15', 'ben', 'cancelled_rain'), pg_temp.mark('eleven', '2026-09-15', 'ava,ben', 'cancelled_rain'), pg_temp.mark('private', '2026-09-15', 'ava,ben', 'cancelled_rain');
SELECT pg_temp.terms(true, 4, '2026-08-20 08:00+08');
SELECT pg_temp.mark('nine', '2026-09-08', 'ava', 'absent'), pg_temp.day_off('mark_day_holiday', '2026-09-15'), pg_temp.mark('nine', '2026-08-25', 'ben', 'present'), pg_temp.close_month('2026-08'), pg_temp.mark('nine', '2026-09-22', 'ava', 'absent');
SELECT is(pg_temp.day_off('restore_day_holiday', '2026-09-15') || '/' || pg_temp.got('nine/2026-09-08/ava', 'nine/2026-09-15/ava', 'nine/2026-09-22/ava'), 'ok/package_ended, came, charged_adhoc', 'a restored lesson they pay for bills a miss after it, never one before it');
SELECT pg_temp.mark('nine', '2026-08-25', 'ben', 'cancelled_rain');
SELECT is(pg_temp.left(1) || pg_temp.day_off('mark_day_holiday', '2026-09-15') || pg_temp.day_off('restore_day_holiday', '2026-09-15') || '/' || pg_temp.got('nine/2026-09-15/ava') || '/' || pg_temp.left(1), '1okok/came/1', 'and stays one they pay for when the day is restored again');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT set_config('swimsync.now', '2026-09-08 07:00+08', true);
SELECT pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
UPDATE classes SET category_id = pg_temp.id('priv') WHERE id = pg_temp.id('nine');
SELECT is(pg_temp.new_hours(6) || '/' || pg_temp.got('nine/2026-09-08/ava') || '/' || pg_temp.left(1), 'ok/charged_package 1/0', 'a new class type changes no miss still to come when the school changes its notice');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 3, '2026-08-20');
SELECT set_config('swimsync.now', '2026-09-08 07:00+08', true);
SELECT pg_temp.mark('nine', '2026-09-08', 'ava', 'absent'), pg_temp.new_parent('ava');
SELECT is(pg_temp.new_hours(6) || '/' || pg_temp.got('nine/2026-09-08/ava'), 'ok/dated_package', 'nor does a new parent');
UPDATE parent_students SET parent_id = pg_temp.id('P1') WHERE student_id = pg_temp.id('ava');
SELECT pg_temp.another_mark();
SELECT is(pg_temp.got('nine/2026-09-08/ava'), 'dated_package', 'not even once the child is back with the first parent');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT set_config('swimsync.now', '2026-09-08 07:00+08', true);
SELECT pg_temp.mark('nine', '2026-09-08', 'ava', 'absent'), pg_temp.paid_outside('ava', '2026-09-08');
SELECT is(pg_temp.new_hours(6) || '/' || pg_temp.got('nine/2026-09-08/ava') || '/' || pg_temp.left(1), 'ok/charged_package 1/0', 'nor does a payment outside SwimSync');

ROLLBACK TO rules;
DELETE FROM absence_charge_terms;
SELECT pg_temp.terms(true, 6, '2026-08-01 08:00+08'), pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT set_config('swimsync.now', '2026-09-08 05:30+08', true);
SELECT pg_temp.notice('nine', '2026-09-08', 'ava', '2026-09-08 04:00+08'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
SELECT is(pg_temp.got('nine/2026-09-08/ava'), 'charged_package 1', 'five hours is too late where the school wants six');
SELECT NULL, pg_temp.day_off('mark_day_holiday', '2026-09-08'), pg_temp.new_hours(4);
SELECT is(pg_temp.day_off('restore_day_holiday', '2026-09-08') || '/' || pg_temp.got('nine/2026-09-08/ava') || '/' || pg_temp.left(1), 'ok/notice_in_time/1', 'a restored miss is free once the school''s new notice makes the message in time');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20'), pg_temp.paid_outside('ava', '2026-09-08'), pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
SELECT is(pg_temp.got('nine/2026-09-08/ava'), 'settled_outside', 'a miss the family paid outside for is free');
UPDATE student_settlements SET reversed_at = recorded_at, reversed_by = 'd7100000-0000-0000-0000-0000000000a1';
SELECT pg_temp.another_mark();
SELECT is(pg_temp.got('nine/2026-09-08/ava'), 'charged_package 1', 'and takes a lesson from the package once that payment is reversed');

ROLLBACK TO rules;
INSERT INTO ids VALUES ('other', 'd7500000-0000-0000-0000-0000000000b1');
INSERT INTO locations (id, tenant_id, name) VALUES ('d7800000-0000-0000-0000-0000000000b1', 'd7000000-0000-0000-0000-0000000000b0', 'Other pool');
SELECT pg_temp.mkuser('d7100000-0000-0000-0000-0000000000c2', 'ab-coach2@test.local', '{"full_name":"AB Coach2","role":"coach","tenant_id":"d7000000-0000-0000-0000-0000000000b0"}');
INSERT INTO class_categories (id, tenant_id, name) VALUES ('d7400000-0000-0000-0000-0000000000b1', 'd7000000-0000-0000-0000-0000000000b0', 'Other');
INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT pg_temp.id('other'), co.id, 'other', 'tuesday', '09:00', '09:45', 'd7800000-0000-0000-0000-0000000000b1', 35.00, 'd7400000-0000-0000-0000-0000000000b1' FROM coaches co WHERE co.profile_id = 'd7100000-0000-0000-0000-0000000000c2';
SELECT pg_temp.mark('other', '2026-08-25', 'ava', 'present');
INSERT INTO absence_charge_terms (tenant_id, enabled, notice_hours, changed_at, changed_by) VALUES ('d7000000-0000-0000-0000-0000000000b0', true, 4, '2026-08-01 08:00+08', 'd7100000-0000-0000-0000-0000000000b1');
INSERT INTO package_products (id, tenant_id, name, lesson_count, rate_per_lesson, validity_weeks, no_expiry) VALUES ('d7600000-0000-0000-0000-0000000000b9', 'd7000000-0000-0000-0000-0000000000b0', 'Other', 1, 30.00, 20, true);
INSERT INTO parent_tenants (parent_id, tenant_id) VALUES (pg_temp.id('P1'), 'd7000000-0000-0000-0000-0000000000b0') ON CONFLICT DO NOTHING;
INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status, start_date) VALUES ('d7700000-0000-0000-0000-0000000000b9', 'd7000000-0000-0000-0000-0000000000b0', pg_temp.id('P1'), 'd7600000-0000-0000-0000-0000000000b9', 'active', '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-08', 'ava', 'present');
SELECT is(pg_temp.got('nine/2026-09-08/ava'), 'came', 'the parent''s package at another school pays for nothing here');
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20'), pg_temp.another_mark();
SELECT is((SELECT count(*)::int FROM private.mark_facts f JOIN attendance a ON a.id = f.attendance_id WHERE a.lesson_session_id = pg_temp.s('other', '2026-08-25')), 0, 'a save here writes nothing down about lessons at another school');
SELECT pg_temp.mark('other', '2026-09-08', 'ava', 'absent');
INSERT INTO billing_periods (tenant_id, billing_month) VALUES ('d7000000-0000-0000-0000-0000000000b0', '2026-09');
SELECT pg_temp.mark('other', '2026-09-01', 'ava', 'absent'), pg_temp.mark('nine', '2026-09-15', 'ava', 'absent');
SELECT is(pg_temp.got('other/2026-09-01/ava', 'other/2026-09-08/ava'), 'charged_adhoc, charged_package 9', 'nor does it change any');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'present'), pg_temp.mark('nine', '2026-09-15', 'ava', 'absent'), pg_temp.sell(2, 'P1', 1, '2026-08-21'), pg_temp.mark('nine', '2026-09-08', 'ava', 'present');
SELECT is(pg_temp.got('nine/2026-09-08/ava') || '/' || pg_temp.day_off('mark_day_holiday', '2026-09-08') || '/' || pg_temp.got('nine/2026-09-15/ava'), 'came 2/ok/package_ended', 'and voiding one that a package paid leaves it free');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 1, '2026-09-04');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'present');
SELECT is(pg_temp.got('nine/2026-09-01/ava') || '/' || pg_temp.left(1), 'came/1', 'a lesson before the package starts is paid on its own');

ROLLBACK TO rules;
SELECT pg_temp.sell_for(1, 'ben');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'present');
SELECT is(pg_temp.try('d7100000-0000-0000-0000-0000000000a1', format('SELECT reassign_package_child(%L, %L)', 'd7700000-0000-0000-0000-000000000001', pg_temp.id('ava'))), 'ok ', 'a brother''s package is given to her later');
SELECT pg_temp.another_mark();
SELECT is(pg_temp.got('nine/2026-09-01/ava') || '/' || pg_temp.left(1), 'came/1', 'and pays for nothing she came to before');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'present'), pg_temp.sell_for(2, 'ben'), pg_temp.mark('nine', '2026-09-08', 'ben', 'present'), pg_temp.mark('nine', '2026-09-01', 'ava', 'cancelled_rain');
SELECT is(pg_temp.got('nine/2026-09-08/ben') || '/' || pg_temp.left(1), 'came 2/1', 'a child''s own package goes before one the family shares');

ROLLBACK TO rules;
SELECT pg_temp.sell(1, 'P1', 1, '2026-08-20');
SELECT is((SELECT string_agg(m.cost, ',') FROM missed_lesson_costs(pg_temp.id('ava'), ARRAY[pg_temp.id('nine'), pg_temp.id('nine')], ARRAY['2026-10-27', '2026-11-03']::date[]) m), 'package,package', 'a parent who asks about two lessons is told about each on its own');

ROLLBACK TO rules;
CREATE FUNCTION pg_temp.pick(p_from text[]) RETURNS text LANGUAGE sql AS $$ SELECT p_from[1 + floor(random() * cardinality(p_from))::int] $$;
CREATE FUNCTION pg_temp.two_packages() RETURNS void LANGUAGE sql AS $$
  SELECT pg_temp.sell(1, 'P1', pg_temp.pick('{1,2,3,4}')::int, '2026-08-20'), pg_temp.sell(2, 'P1', pg_temp.pick('{1,2,3,4}')::int, '2026-08-21') $$;
CREATE FUNCTION pg_temp.any_order(p_n int) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v_marks jsonb := '{}'; v_got jsonb; v_want jsonb; v_class text; v_day text; v_kid text; v_status text; x record;
BEGIN
  BEGIN
    PERFORM setseed(p_n / 1000.0), pg_temp.two_packages();
    FOR x IN
      SELECT c, d, kid FROM unnest(ARRAY['nine','eleven']) c
      CROSS JOIN unnest(ARRAY['2026-09-01','2026-09-08','2026-10-06']) d
      CROSS JOIN unnest(ARRAY['ava','ben']) kid
      ORDER BY random()
    LOOP
      v_class := x.c; v_day := x.d; v_kid := x.kid;
      v_status := pg_temp.pick('{absent,absent,present,cancelled_rain}');
      PERFORM pg_temp.mark(v_class, v_day::date, v_kid, v_status);
      v_marks := v_marks || jsonb_build_object(concat_ws('/', v_day, CASE v_class WHEN 'nine' THEN 1 ELSE 2 END, v_kid), jsonb_build_array(v_class, v_day, v_kid, v_status));
    END LOOP;
    FOR x IN SELECT key, value FROM jsonb_each(v_marks) ORDER BY random() LIMIT 2 LOOP
      v_status := pg_temp.pick(array_remove(ARRAY['present','absent','cancelled_rain'], x.value ->> 3));
      PERFORM pg_temp.mark(x.value ->> 0, (x.value ->> 1)::date, x.value ->> 2, v_status);
      v_marks := jsonb_set(v_marks, ARRAY[x.key, '3'], to_jsonb(v_status));
    END LOOP;
    v_got := pg_temp.answers();
    RAISE EXCEPTION USING ERRCODE = 'ZZ001';
  EXCEPTION WHEN SQLSTATE 'ZZ001' THEN NULL;
  END;
  BEGIN
    PERFORM setseed(p_n / 1000.0), pg_temp.two_packages();
    FOR x IN SELECT m.value AS v FROM jsonb_each(v_marks) m ORDER BY left(m.key, 12), m.value ->> 3 = 'absent', m.key LOOP
      PERFORM pg_temp.mark(x.v ->> 0, (x.v ->> 1)::date, x.v ->> 2, x.v ->> 3);
    END LOOP;
    v_want := pg_temp.answers();
    RAISE EXCEPTION USING ERRCODE = 'ZZ001';
  EXCEPTION WHEN SQLSTATE 'ZZ001' THEN NULL;
  END;
  RETURN CASE WHEN v_got IS DISTINCT FROM v_want THEN format('%s: %s instead of %s', p_n, v_got, v_want) END;
END $$;
SELECT is((SELECT min(pg_temp.any_order(n)) FROM generate_series(1, 60) n), NULL, 'marked in any order, with corrections, every lesson is paid for as if it had been marked in order');

CREATE FUNCTION pg_temp.story(p_n int) RETURNS TABLE(promise text, broken text) LANGUAGE plpgsql AS $$
DECLARE
  v_was jsonb;
  v_now jsonb;
  v_kid text;
  v_class text;
  v_said text;
  v_money text;
  v_mark text;
  v_history int := (p_n - 1) / 4;
BEGIN
  BEGIN
    PERFORM setseed(p_n / 1000.0);
    IF p_n <= 20 THEN
      PERFORM pg_temp.sell(1, 'P1', CASE WHEN p_n % 5 = 4 THEN 1 ELSE 2 END, '2026-08-20');
    ELSIF p_n <= 50 THEN
      PERFORM pg_temp.sell(1, 'P1', 1, '2026-08-20');
    ELSE
      PERFORM pg_temp.two_packages();
    END IF;
    v_kid := pg_temp.pick('{ava,ben}');
    v_class := pg_temp.pick('{nine,eleven}');
    v_mark := v_class || '/2026-09-01/' || v_kid;
    SELECT cost INTO STRICT v_said FROM missed_lesson_costs(pg_temp.id(v_kid), ARRAY[pg_temp.id(v_class)], ARRAY['2026-09-01'::date]);
    PERFORM pg_temp.mark(v_class, '2026-09-01', v_kid, 'absent');
    v_money := pg_temp.why(v_class, '2026-09-01', v_kid);
    RETURN QUERY SELECT 'told', CASE WHEN v_said IS DISTINCT FROM
      CASE v_money WHEN 'charged_package' THEN 'package' WHEN 'charged_adhoc' THEN 'adhoc' ELSE 'free' END
      THEN format('story %s: %s instead of %s', p_n, v_money, v_said) END;

    PERFORM pg_temp.mark('nine', '2026-09-08', 'ava', pg_temp.pick('{present,absent}'));
    PERFORM pg_temp.mark('nine', '2026-09-08', 'ben', pg_temp.pick('{present,absent}'));
    v_was := pg_temp.answers();
    IF p_n <= 20 THEN
      IF p_n % 2 = 0 THEN
        PERFORM undo_absence_charge(pg_temp.s(v_class, '2026-09-01'), pg_temp.id(v_kid), 'ill');
      ELSE
        PERFORM record_absence_message(pg_temp.id(v_kid), pg_temp.id(v_class), '2026-09-01',
          private.lesson_starts_at(pg_temp.id(v_class), '2026-09-01') - interval '5 hours', 'told us');
      END IF;
      v_now := pg_temp.answers();
      RETURN QUERY SELECT 'undo', CASE WHEN v_money IS DISTINCT FROM 'charged_package'
        OR pg_temp.why(v_class,'2026-09-01',v_kid) IS DISTINCT FROM CASE WHEN p_n % 2 = 0 THEN 'undone' ELSE 'notice_in_time' END
        OR v_now - v_mark IS DISTINCT FROM v_was - v_mark THEN format('story %s: %s after %s', p_n, v_now, v_was) END;
      v_was := v_now;
      IF p_n % 5 <> 4 AND pg_temp.drew('nine', '2026-09-08', v_kid) IS DISTINCT FROM 1 THEN
        RAISE EXCEPTION 'story %: no package draw to protect', p_n;
      END IF;
      CASE p_n % 5
        WHEN 0 THEN UPDATE classes SET category_id = pg_temp.id('priv') WHERE id = pg_temp.id('nine');
        WHEN 1 THEN PERFORM pg_temp.new_parent(v_kid);
        WHEN 2 THEN UPDATE parent_packages SET start_date = '2026-09-10' WHERE id = 'd7700000-0000-0000-0000-000000000001';
        WHEN 3 THEN UPDATE parent_packages SET status = 'cancelled' WHERE id = 'd7700000-0000-0000-0000-000000000001';
        ELSE PERFORM pg_temp.sell(2, 'P1', 1, '2026-08-21');
      END CASE;
      PERFORM pg_temp.mark('private', '2026-10-06', 'ava,ben', 'cancelled_rain');
      RETURN QUERY SELECT 'later', CASE WHEN pg_temp.answers() IS DISTINCT FROM v_was THEN format('story %s', p_n) END;
    ELSIF p_n <= 40 THEN
      PERFORM pg_temp.mark('eleven', '2026-08-25', v_kid, pg_temp.pick('{absent,present}'));
      IF pg_temp.answers() - ('eleven/2026-08-25/' || v_kid) = v_was THEN
        RAISE EXCEPTION 'story %: no later lesson changed', p_n;
      END IF;
      PERFORM pg_temp.mark('eleven', '2026-08-25', v_kid, 'cancelled_rain');
      RETURN QUERY SELECT 'slip', CASE WHEN pg_temp.answers() IS DISTINCT FROM v_was THEN format('story %s', p_n) END;
    ELSE
      PERFORM mark_day_holiday('d7000000-0000-0000-0000-0000000000a0', '2026-09-01');
      IF pg_temp.answers() IS DISTINCT FROM v_was - v_mark THEN RAISE EXCEPTION 'story %: wrong void', p_n; END IF;
      PERFORM restore_day_holiday('d7000000-0000-0000-0000-0000000000a0', '2026-09-01');
      RETURN QUERY SELECT 'restore', CASE WHEN pg_temp.answers() IS DISTINCT FROM v_was THEN format('story %s', p_n) END;
    END IF;
    RETURN QUERY SELECT 'count', (SELECT format('story %s: package %s', p_n, pp.id) FROM parent_packages pp
      WHERE pp.value_remaining < 0 OR pp.value_remaining <> pp.total_value - COALESCE((SELECT sum(pa.amount)
        FROM package_applications pa WHERE pa.parent_package_id = pp.id AND pa.reversed_at IS NULL), 0) LIMIT 1);
    RAISE EXCEPTION USING ERRCODE = 'ZZ001';
  EXCEPTION WHEN SQLSTATE 'ZZ001' THEN NULL;
  END;

  IF p_n <= 20 THEN
    BEGIN
      v_class := CASE WHEN p_n % 2 = 0 THEN 'nine' ELSE 'eleven' END;
      v_kid := CASE WHEN p_n % 4 < 2 THEN 'ava' ELSE 'ben' END;
      v_mark := v_class || '/2026-09-01/' || v_kid;
      PERFORM pg_temp.sell(1, 'P1', 1, '2026-08-20');
      IF v_history = 2 THEN
        PERFORM pg_temp.sell(2, 'P1', 1, '2026-08-21');
        PERFORM pg_temp.mark(v_class, '2026-08-25', v_kid, 'present');
      ELSIF v_history IN (3, 4) THEN
        PERFORM pg_temp.mark(v_class, '2026-08-25', v_kid, 'absent');
        IF v_history = 3 THEN
          PERFORM undo_absence_charge(pg_temp.s(v_class, '2026-08-25'), pg_temp.id(v_kid), 'ill');
        ELSE
          PERFORM record_absence_message(pg_temp.id(v_kid), pg_temp.id(v_class), '2026-08-25',
            private.lesson_starts_at(pg_temp.id(v_class), '2026-08-25') - interval '5 hours', 'told us');
        END IF;
      END IF;
      PERFORM pg_temp.mark(v_class, '2026-09-08', v_kid, CASE WHEN v_history IN (1,4) THEN 'absent' ELSE 'present' END);
      IF pg_temp.drew(v_class, '2026-09-08', v_kid) <> 1 THEN RAISE EXCEPTION 'story %: no September draw', p_n; END IF;
      PERFORM pg_temp.mark(v_class, '2026-09-15', v_kid, 'present');
      SELECT cost INTO STRICT v_said FROM missed_lesson_costs(pg_temp.id(v_kid), ARRAY[pg_temp.id(v_class)], ARRAY['2026-09-22'::date]);
      PERFORM pg_temp.mark(v_class, '2026-09-22', v_kid, 'absent');
      v_money := pg_temp.why(v_class, '2026-09-22', v_kid);
      RETURN QUERY SELECT 'told', CASE WHEN v_said IS DISTINCT FROM 'adhoc' OR v_money IS DISTINCT FROM 'charged_adhoc'
        THEN format('story %s: forecast %s, charge %s after package ran out', p_n, v_said, v_money) END;

      v_was := pg_temp.answers();
      PERFORM pg_temp.close_month('2026-09');
      PERFORM pg_temp.mark(v_class, '2026-09-01', v_kid, 'present');
      RETURN QUERY SELECT 'closed', CASE WHEN pg_temp.drew(v_class, '2026-09-08', v_kid) <> 1
        OR pg_temp.answers() - v_mark IS DISTINCT FROM v_was THEN format('story %s: late mark changed September', p_n) END;
      RAISE EXCEPTION USING ERRCODE = 'ZZ001';
    EXCEPTION WHEN SQLSTATE 'ZZ001' THEN NULL;
    END;
  ELSIF p_n <= 40 THEN
    BEGIN
      PERFORM pg_temp.sell(1, 'P1', 1, '2026-08-20');
      PERFORM pg_temp.mark(v_class, '2026-09-01', v_kid, pg_temp.pick('{present,absent}'));
      PERFORM pg_temp.mark(v_class, '2026-09-08', v_kid, 'absent');
      PERFORM pg_temp.close_month('2026-09');
      PERFORM pg_temp.mark(v_class, '2026-09-01', v_kid, 'cancelled_rain');
      v_was := pg_temp.answers();
      IF pg_temp.left(1) <> 1 OR pg_temp.why(v_class, '2026-09-08', v_kid) IS DISTINCT FROM 'package_ended' THEN
        RAISE EXCEPTION 'story %: expected a spare lesson and a free miss', p_n;
      END IF;
      PERFORM record_absence_message(pg_temp.id(v_kid), pg_temp.id(v_class), '2026-09-08',
        private.lesson_starts_at(pg_temp.id(v_class), '2026-09-08') - interval '1 hour');
      RETURN QUERY SELECT 'late', CASE WHEN pg_temp.answers() IS DISTINCT FROM v_was OR pg_temp.left(1) <> 1
        THEN format('story %s: late message changed a closed month', p_n) END;
      RAISE EXCEPTION USING ERRCODE = 'ZZ001';
    EXCEPTION WHEN SQLSTATE 'ZZ001' THEN NULL;
    END;
  END IF;
END $$;
CREATE TEMP TABLE promises AS SELECT s.promise, count(*) AS tried, min(s.broken) AS broken FROM generate_series(1, 60) n, pg_temp.story(n) s GROUP BY 1;
SELECT is((SELECT p.broken FROM promises p WHERE p.promise = v.k), NULL, v.say) FROM (VALUES
  ('slip', 'a wrong mark put right leaves every other lesson as it was'),
  ('undo', 'an undo, or a message that came in time, changes that lesson only'),
  ('late', 'a message that came too late changes nothing'),
  ('restore', 'a day voided and restored leaves every lesson as it was'),
  ('later', 'a later change to a class, a parent or a package changes no lesson already marked'),
  ('closed', 'a mark never changes another lesson in a closed month'),
  ('told', 'a parent is told what the miss then costs'),
  ('count', 'and every package has the lessons it should')) v(k, say);
SELECT is((SELECT count(*)::int FROM promises p WHERE p.tried >= 20), 8, 'each promise was tried at least 20 times');

ROLLBACK TO returned;
INSERT INTO tenant_public_holidays (tenant_id, holiday_date, name) VALUES ('d7000000-0000-0000-0000-0000000000a0', '2026-09-15', 'Closed');
DELETE FROM student_class_enrolments WHERE student_id = pg_temp.id('cai') AND class_id = pg_temp.id('eleven');
SELECT pg_temp.mark('nine', '2026-09-01', 'cai', 'present');
SELECT pg_temp.sell(1, 'P2', 4, '2026-08-31');
UPDATE parent_packages SET value_remaining = 30 WHERE id = 'd7700000-0000-0000-0000-000000000001';
SELECT pg_temp.mark('nine', '2026-09-08', 'cai', 'absent');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SELECT extend_package_to('d7700000-0000-0000-0000-000000000001', '2026-09-07', '2026-09-30');
SELECT pg_temp.mark('nine', '2026-09-15', 'cai', 'present');
SELECT is(pg_temp.paid('nine', '2026-09-08', 'cai') || '/' || pg_temp.left(1), 'package_ended/0', 'a miss after the package ended is free, and the extension pays for the next lesson');
SELECT is(pg_temp.day_off('mark_day_holiday', '2026-09-15') || pg_temp.paid('nine', '2026-09-08', 'cai') || '/' || pg_temp.left(1), 'okpackage_ended/1', 'voiding that later day leaves the miss free');

ROLLBACK TO returned;
SELECT set_config('swimsync.now', '2026-09-07 08:00+08', true);
SELECT pg_temp.sell(1, 'P2', 4, '2026-09-05');
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SELECT set_package_end_date_removed('d7700000-0000-0000-0000-000000000001', true);
SELECT set_config('swimsync.now', '2026-09-08 06:00+08', true);
SELECT pg_temp.mark('nine', '2026-09-08', 'cai', 'absent');
SELECT is(pg_temp.paid('nine', '2026-09-08', 'cai') || '/' || pg_temp.left(1), 'charged_package 1/4', 'a miss on a package with no end date uses a lesson');
SELECT is(pg_temp.day_off('mark_day_holiday', '2026-09-08'), 'ok', 'the day is voided before the lesson');
SELECT set_config('swimsync.now', '2026-09-08 07:00+08', true);
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1');
SELECT set_package_end_date_removed('d7700000-0000-0000-0000-000000000001', false);
SELECT set_config('swimsync.now', '2026-09-08 10:00+08', true);
SELECT is(pg_temp.day_off('restore_day_holiday', '2026-09-08') || pg_temp.paid('nine', '2026-09-08', 'cai') || '/' || pg_temp.left(1), 'okdated_package/5', 'restored after the end date came back, the miss is free');

SELECT * FROM finish();
ROLLBACK;

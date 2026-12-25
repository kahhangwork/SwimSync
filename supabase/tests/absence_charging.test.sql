
BEGIN;
SELECT set_config('swimsync.now', '2026-09-01 08:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(138);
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
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'present');
SELECT is(pg_temp.left(1)::text || '/' || pg_temp.drew('nine','2026-09-01','ava') || '/' || pg_temp.why('nine','2026-09-01','ava'), '4/1/not_missed',
  'corrected to present, the same lesson pays and it is no longer a miss');
SELECT is(pg_temp.used(), 'ok false true', 'and the list of lessons used says so');
SELECT pg_temp.mark('nine', '2026-09-01', 'ava', 'absent');
SELECT is(pg_temp.left(1), 4, 'corrected back to absent, still one lesson');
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
CREATE TEMP TABLE lesson AS SELECT pg_temp.s('nine', '2026-09-01') AS id;
SELECT set_config('swimsync.now', '2026-09-08 20:00+08', true);
SELECT pg_temp.mark('nine', '2026-09-08', 'ava', 'absent');
SELECT is(pg_temp.why('nine','2026-09-08','ava'), 'package_ended', 'the next miss is free, the package is used up');
SELECT is(ARRAY[
  pg_temp.try('d7100000-0000-0000-0000-0000000000e1', format('SELECT undo_absence_charge(%L, %L, ''ill'')', (SELECT id FROM lesson), pg_temp.id('ava'))),
  pg_temp.try('d7100000-0000-0000-0000-0000000000e2', format('SELECT undo_absence_charge(%L, %L, ''ill'')', (SELECT id FROM lesson), pg_temp.id('cai'))),
  pg_temp.try('d7100000-0000-0000-0000-0000000000e3', format('SELECT undo_absence_charge(%L, %L, ''ill'')', (SELECT id FROM lesson), pg_temp.id('cai'))),
  pg_temp.try('d7100000-0000-0000-0000-0000000000d1', format('SELECT undo_absence_charge(%L, %L, ''ill'')', (SELECT id FROM lesson), pg_temp.id('ava'))),
  pg_temp.try('d7100000-0000-0000-0000-0000000000a1', format('SELECT undo_absence_charge(%L, %L, '' '')', (SELECT id FROM lesson), pg_temp.id('ava')))],
  ARRAY['42501','42501','42501','42501','23514'], 'undo needs Packages edit for a package lesson, Billing edit for an ad-hoc one, and a reason');
SELECT is(pg_temp.try('d7100000-0000-0000-0000-0000000000e2', format('SELECT undo_absence_charge(%L, %L, ''ill'')', (SELECT id FROM lesson), pg_temp.id('ava'))), 'ok ', 'Packages edit returns a package lesson');
SELECT is(pg_temp.why('nine','2026-09-01','ava') || '/' || pg_temp.left(1) || '/' || pg_temp.why('nine','2026-09-08','ava'), 'undone/1/package_ended', 'the lesson is back, and the later free miss stays free');
SELECT is(pg_temp.try('d7100000-0000-0000-0000-0000000000e2', format('SELECT undo_absence_charge(%L, %L, ''ill'')', (SELECT id FROM lesson), pg_temp.id('ava'))), 'AB002', 'a second undo is refused');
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
SELECT pg_temp.mark('eleven', '2026-09-01', 'cai', 'trial_free');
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

SELECT * FROM finish();
ROLLBACK;

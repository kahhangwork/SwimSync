BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(41);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

CREATE FUNCTION pg_temp.i(p_kind text, n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT (p_kind || '000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid
$$;
CREATE FUNCTION pg_temp.act_as(n integer) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', pg_temp.i('e1', n), 'role', 'authenticated')::text, true)
$$;
INSERT INTO tenants (id, slug, display_name, join_code, created_at)
VALUES (pg_temp.i('e0', 1), 'mg', 'Marked Guests', 'SWIM-MGST', '2026-01-01 00:00+08');
INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change)
SELECT '00000000-0000-0000-0000-000000000000', pg_temp.i('e1', n), 'authenticated', 'authenticated', 'mg-' || n || '@test.local', 'x',
       app_now(), '{"provider":"email"}',
       jsonb_strip_nulls(jsonb_build_object('full_name', 'MG ' || n, 'role', kind,
         'tenant_id', CASE WHEN kind <> 'parent' THEN pg_temp.i('e0', 1) END)), app_now(), app_now(), '', '', '', ''
  FROM (VALUES (1, 'tenant_admin'), (2, 'coach'), (3, 'parent')) v(n, kind);
UPDATE tenants SET owner_profile_id = pg_temp.i('e1', 1) WHERE id = pg_temp.i('e0', 1);
INSERT INTO parent_tenants (parent_id, tenant_id) SELECT id, pg_temp.i('e0', 1) FROM parents WHERE profile_id = pg_temp.i('e1', 3);
INSERT INTO class_categories (id, tenant_id, name) VALUES (pg_temp.i('e2', 1), pg_temp.i('e0', 1), 'MG Group');
INSERT INTO locations (id, tenant_id, name) VALUES (pg_temp.i('e3', 1), pg_temp.i('e0', 1), 'MG Pool');
INSERT INTO classes (id, tenant_id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT pg_temp.i('e4', n), pg_temp.i('e0', 1), id, 'MG Class ' || n, 'tuesday', '10:00', '11:00', pg_temp.i('e3', 1), 50, pg_temp.i('e2', 1)
  FROM generate_series(1, 2) n, coaches WHERE profile_id = pg_temp.i('e1', 2);
INSERT INTO students (id, full_name, assignment_status, tenant_id)
SELECT pg_temp.i('e5', n), name, 'assigned', pg_temp.i('e0', 1)
  FROM (VALUES (1, 'Ava'), (2, 'Bea'), (3, 'Cal'), (4, 'Dee'), (5, 'Eli'), (6, 'Fay'), (7, 'Gil')) v(n, name);
INSERT INTO parent_students (parent_id, student_id) SELECT p.id, pg_temp.i('e5', n) FROM parents p, generate_series(1, 7) n
 WHERE p.profile_id = pg_temp.i('e1', 3);
INSERT INTO student_class_enrolments (student_id, class_id, is_active, enrolled_at)
VALUES (pg_temp.i('e5', 2), pg_temp.i('e4', 2), true, '2026-09-01 08:00+08'),
       (pg_temp.i('e5', 5), pg_temp.i('e4', 1), true, '2026-09-15 08:00+08');
INSERT INTO student_class_enrolments (student_id, class_id, is_active, enrolled_at, unenrolled_at)
VALUES (pg_temp.i('e5', 6), pg_temp.i('e4', 1), false, '2026-09-01 08:00+08', '2026-09-14 08:00+08');
INSERT INTO trial_bookings (id, tenant_id, student_id, class_id, session_date, category_id, booked_by)
SELECT pg_temp.i('e6', n), pg_temp.i('e0', 1), pg_temp.i('e5', kid), pg_temp.i('e4', 1), d::date, pg_temp.i('e2', 1), pg_temp.i('e1', 1)
  FROM (VALUES (1, 1, '2026-09-15'), (2, 3, '2026-09-15'), (3, 3, '2026-09-22')) v(n, kid, d);
INSERT INTO makeup_bookings (id, tenant_id, student_id, class_id, session_date, category_id, home_class_id, booked_by)
VALUES (pg_temp.i('e7', 1), pg_temp.i('e0', 1), pg_temp.i('e5', 2), pg_temp.i('e4', 1), '2026-09-15', pg_temp.i('e2', 1), pg_temp.i('e4', 2), pg_temp.i('e1', 1));
INSERT INTO lesson_sessions (id, class_id, session_date, start_time, end_time)
VALUES (pg_temp.i('e8', 1), pg_temp.i('e4', 1), '2026-09-15', '10:00', '11:00');

CREATE FUNCTION pg_temp.save(VARIADIC p_marks text[]) RETURNS void LANGUAGE sql AS $$
  INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
  SELECT pg_temp.i('e8', 1), pg_temp.i('e5', split_part(m, ' ', 1)::int), split_part(m, ' ', 2)::attendance_status, auth.uid()
    FROM unnest(p_marks) m
  ON CONFLICT (lesson_session_id, student_id) DO UPDATE SET status = EXCLUDED.status, marked_by = EXCLUDED.marked_by
$$;
CREATE FUNCTION pg_temp.marks() RETURNS text LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT string_agg(s.full_name || ' ' || a.status, ', ' ORDER BY s.full_name)
    FROM public.attendance a JOIN public.students s ON s.id = a.student_id WHERE a.lesson_session_id = pg_temp.i('e8', 1)
$$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA pg_temp TO authenticated;

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as(1);
SELECT lives_ok($$ SELECT cancel_trial_booking(pg_temp.i('e6', 3)) $$, 'a booking whose lesson has no record yet cancels');
SELECT pg_temp.act_as(2);
SELECT pg_temp.save('1 trial_paid', '2 present');
SELECT pg_temp.act_as(1);
SELECT throws_ok($$ SELECT cancel_trial_booking(pg_temp.i('e6', 1)) $$, 'TR002',
  'Ava is already marked for the lesson on 15 Sept 2026, so this booking can''t be cancelled. Change the mark first. If the child didn''t come, mark them Absent.',
  'a marked trial cannot be cancelled');
SELECT throws_ok($$ SELECT cancel_makeup_booking(pg_temp.i('e7', 1)) $$, 'TR002',
  'Bea is already marked for the lesson on 15 Sept 2026, so this booking can''t be cancelled. Change the mark first. If the child didn''t come, mark them Absent.',
  'nor a marked make-up');
SELECT lives_ok($$ SELECT cancel_trial_booking(pg_temp.i('e6', 2)) $$, 'a child not marked on a marked lesson cancels as before');
SELECT lives_ok($$ SELECT cancel_trial_booking(pg_temp.i('e6', 2)) $$, 'and pressing it twice is still harmless');
SELECT throws_ok($$ UPDATE trial_bookings SET cancelled_at = app_now() WHERE id = pg_temp.i('e6', 1) $$, '42501',
  'permission denied for table trial_bookings', 'an admin cannot cancel a trial past the check');
SELECT throws_ok($$ UPDATE makeup_bookings SET cancelled_at = app_now() WHERE id = pg_temp.i('e7', 1) $$, '42501',
  'permission denied for table makeup_bookings', 'nor a make-up');
RESET ROLE;
INSERT INTO trial_bookings (tenant_id, student_id, class_id, session_date, category_id, booked_by, cancelled_at, cancelled_by)
SELECT pg_temp.i('e0', 1), pg_temp.i('e5', n), pg_temp.i('e4', 1), '2026-09-15', pg_temp.i('e2', 1), pg_temp.i('e1', 1), app_now(), pg_temp.i('e1', 1)
  FROM unnest(ARRAY[5, 6]) n;
SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as(2);
SELECT throws_ok($$ SELECT pg_temp.save('1 trial_paid', '3 trial_paid') $$, 'TR003',
  'Cal: this booking was cancelled, so no mark can be saved. None of your changes were saved. Open the lesson again to take Cal off the list.',
  'a list opened before the cancel cannot mark that child, and says who');
SELECT throws_ok($$ SELECT pg_temp.save('3 absent') $$, 'TR003',
  'Cal: this booking was cancelled, so no mark can be saved. None of your changes were saved. Open the lesson again to take Cal off the list.',
  'whatever the mark');
SELECT throws_ok($$ SELECT pg_temp.save('6 present') $$, 'TR003',
  'Fay: this booking was cancelled, so no mark can be saved. None of your changes were saved. Open the lesson again to take Fay off the list.',
  'nor a child who left the class before that day');
SELECT lives_ok($$ SELECT pg_temp.save('5 present') $$, 'a child in the class that day is marked as usual');
SELECT pg_temp.save('5 absent');
SELECT pg_temp.act_as(1);
SELECT pg_temp.save('1 absent');
SELECT throws_ok($$ SELECT cancel_trial_booking(pg_temp.i('e6', 1)) $$, 'TR002',
  'Ava is already marked for the lesson on 15 Sept 2026 and nothing is charged, so this booking doesn''t need cancelling.',
  'with Absent there is no charge left to cancel');
SELECT lives_ok($$ SELECT pg_temp.save('1 present') $$, 'before any invoice a mark can go from Absent to Present');
SELECT lives_ok($$ SELECT pg_temp.save('1 trial_paid', '4 present') $$, 'and from Present to a paid trial');

RESET ROLE;
INSERT INTO invoices (id, tenant_id, parent_id, billing_month, gross_amount, net_amount, status)
SELECT pg_temp.i('e9', 1), pg_temp.i('e0', 1), id, '2026-09', 130, 130, 'outstanding' FROM parents WHERE profile_id = pg_temp.i('e1', 3);
INSERT INTO invoice_items (invoice_id, student_id, lesson_session_id, attendance_status, amount, class_title, session_date)
SELECT pg_temp.i('e9', 1), pg_temp.i('e5', n), pg_temp.i('e8', 1), st::attendance_status, amt, 'MG', '2026-09-15'
  FROM (VALUES (1, 'trial_paid', 30), (2, 'present', 50), (4, 'present', 50), (7, 'present', 50)) v(n, st, amt);
SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as(2);
SELECT throws_ok($$ SELECT pg_temp.save('1 present', '2 present', '4 present') $$, 'TR001',
  'Ava: this lesson is already on an invoice as a paid trial, so it can''t be changed to Present. None of your changes were saved. Mark Ava Absent to credit the trial in full, then collect the lesson price separately.',
  'a coach saving everyone Present over an invoiced trial is told which child');
SELECT throws_ok($$ SELECT pg_temp.save('2 trial_paid') $$, 'TR001',
  'Bea: this lesson is already on an invoice as Present, so it can''t be changed to a paid trial. None of your changes were saved. Mark Bea Absent to credit the lesson in full, then collect the trial price separately.',
  'and the other way round');
SELECT lives_ok($$ SELECT pg_temp.save('1 trial_paid', '2 present', '4 present') $$, 'saving the same marks again passes, as an old tab does');
SELECT throws_ok($$ SELECT pg_temp.save('7 trial_paid') $$, 'TR001',
  'Gil: this lesson is already on an invoice as Present, so it can''t be changed to a paid trial. None of your changes were saved. Mark Gil Absent to credit the lesson in full, then collect the trial price separately.',
  'an invoiced lesson with no mark cannot get the opposite one either');
SELECT is(pg_temp.marks(), 'Ava trial_paid, Bea present, Dee present, Eli absent', 'nothing moved');
SELECT lives_ok($$ SELECT pg_temp.save('7 present') $$, 'but can get the mark that was invoiced');
SELECT lives_ok($$ SELECT pg_temp.save('2 absent') $$, 'following the message, Absent works');
RESET ROLE;
SELECT is((SELECT status || ' ' || amount FROM credit_notes WHERE student_id = pg_temp.i('e5', 2)), 'available 50.00', 'and credits the lesson in full');
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT pg_temp.save('2 trial_paid') $$, 'TR001',
  'Bea: this lesson is already on an invoice as Present, so it can''t be changed to a paid trial. None of your changes were saved. Mark Bea Absent to credit the lesson in full, then collect the trial price separately.',
  'a paid trial after that would take the credit back at the lesson price, so it is refused too');
SELECT lives_ok($$ SELECT pg_temp.save('2 trial_free') $$, 'a free trial charges nothing and is allowed');
SELECT lives_ok($$ SELECT pg_temp.save('2 present') $$, 'going back to what was invoiced is allowed');
RESET ROLE;
SELECT is((SELECT status FROM credit_notes WHERE student_id = pg_temp.i('e5', 2)), 'reversed', 'and the charge stands again');

ALTER TABLE attendance DISABLE TRIGGER guard_invoiced_mark_trg;
UPDATE attendance SET status = 'trial_paid' WHERE student_id = pg_temp.i('e5', 4);
ALTER TABLE attendance ENABLE TRIGGER guard_invoiced_mark_trg;
INSERT INTO tenant_public_holidays (tenant_id, holiday_date, name) VALUES (pg_temp.i('e0', 1), '2026-09-15', 'MG Day');
SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as(1);
UPDATE attendance SET status = 'holiday' WHERE lesson_session_id = pg_temp.i('e8', 1);
SELECT is((restore_day_holiday(pg_temp.i('e0', 1), '2026-09-15')->>'restored')::int, 5, 'Restore puts back a mark that already differed from its invoice');
SELECT is(pg_temp.marks(), 'Ava trial_paid, Bea present, Dee trial_paid, Eli absent, Gil present', 'exactly as it was');
SELECT lives_ok($$ SELECT pg_temp.save('4 trial_paid') $$, 'saving such a mark again unchanged is not refused');
SELECT lives_ok($$ SELECT pg_temp.save('4 present') $$, 'and such a mark can be put right');
RESET ROLE;

SELECT throws_ok($$ INSERT INTO invoice_items (invoice_id, student_id, lesson_session_id, attendance_status, amount, class_title, session_date)
  VALUES (pg_temp.i('e9', 1), pg_temp.i('e5', 5), pg_temp.i('e8', 1), 'present', 50, 'MG', '2026-09-15') $$, 'MK001',
  'a mark changed after this invoice was worked out', 'an invoice line that no longer matches the mark is refused');
UPDATE attendance SET status = 'present' WHERE student_id = pg_temp.i('e5', 5);
SELECT lives_ok($$ INSERT INTO invoice_items (invoice_id, student_id, lesson_session_id, attendance_status, amount, class_title, session_date)
  VALUES (pg_temp.i('e9', 1), pg_temp.i('e5', 5), pg_temp.i('e8', 1), 'present', 50, 'MG', '2026-09-15') $$, 'and one that matches is written');

INSERT INTO package_products (id, tenant_id, name, lesson_count, rate_per_lesson, validity_weeks)
VALUES (pg_temp.i('ea', 1), pg_temp.i('e0', 1), 'MG Five', 5, 40, 20);
INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status, start_date)
SELECT pg_temp.i('eb', 1), pg_temp.i('e0', 1), id, pg_temp.i('ea', 1), 'active', '2026-09-01' FROM parents WHERE profile_id = pg_temp.i('e1', 3);
INSERT INTO trial_bookings (tenant_id, student_id, class_id, session_date, category_id, booked_by)
VALUES (pg_temp.i('e0', 1), pg_temp.i('e5', 3), pg_temp.i('e4', 1), '2026-09-15', pg_temp.i('e2', 1), pg_temp.i('e1', 1));
SET LOCAL ROLE authenticated;
SELECT lives_ok($$ SELECT pg_temp.save('3 present') $$, 'a child booked again after a cancel is marked as usual');
SELECT lives_ok($$ SELECT pg_temp.save('3 trial_paid') $$, 'a lesson paid from a package can become a paid trial');
RESET ROLE;
SELECT is((SELECT value_remaining FROM parent_packages WHERE id = pg_temp.i('eb', 1)), 160.00, 'because the package pays one lesson either way');

UPDATE trial_bookings SET cancelled_at = app_now(), cancelled_by = pg_temp.i('e1', 1) WHERE student_id = pg_temp.i('e5', 3) AND cancelled_at IS NULL;
SET LOCAL ROLE authenticated;
SELECT lives_ok($$ SELECT pg_temp.save('3 trial_paid') $$, 'a mark that is already there can still be saved');
RESET ROLE;

SELECT ok((SELECT bool_and((t.tgtype & 2) = 2 AND (t.tgtype & 16) = 16 AND (t.tgtype & 4) = 4 AND t.tgname < o.tgname)
             FROM pg_trigger t, pg_trigger o
            WHERE t.tgrelid = 'attendance'::regclass AND t.tgname = 'guard_invoiced_mark_trg'
              AND o.tgrelid = 'attendance'::regclass AND o.tgname IN ('guard_package_draw_order_trg', 'trg_attendance_before_holiday')),
  'the refusal runs before the package order check, and before the saved holiday mark it reads is cleared');
SELECT ok((SELECT tgname < 'guard_package_draw_order_trg' AND tgname > 'guard_attendance_date_trg' AND (tgtype & 2) = 2 FROM pg_trigger
            WHERE tgrelid = 'attendance'::regclass AND tgname = 'guard_cancelled_guest_trg'),
  'a closed month is said first, then a cancelled booking, then which lesson the package needs');
SELECT is((SELECT count(*)::int FROM pg_trigger WHERE tgrelid = 'attendance'::regclass AND (tgtype & 2) = 0
             AND tgname IN ('trg_attendance_package_draw', 'trg_attendance_update')), 2, 'and money only moves after every check');
SELECT is(has_function_privilege('authenticated', 'refuse_marked_guest(uuid,uuid,date)', 'EXECUTE')
       OR has_function_privilege('authenticated', 'guard_invoiced_mark()', 'EXECUTE'), FALSE, 'nobody signed in can call the helpers');

SELECT * FROM finish();
ROLLBACK;

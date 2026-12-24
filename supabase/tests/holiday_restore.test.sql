BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(39);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

CREATE FUNCTION pg_temp.i(p_kind text, n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT (p_kind || '000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid
$$;
CREATE FUNCTION pg_temp.act_as(n integer) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', pg_temp.i('b1', n), 'role', 'authenticated')::text, true)
$$;
CREATE FUNCTION pg_temp.mkuser(n integer, p_meta jsonb) RETURNS void LANGUAGE sql AS $$
  INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change)
  VALUES ('00000000-0000-0000-0000-000000000000', pg_temp.i('b1', n), 'authenticated', 'authenticated',
    'hb-' || n || '@test.local', 'x', app_now(), '{"provider":"email"}', p_meta,
    app_now(), app_now(), '', '', '', '')
$$;

INSERT INTO tenants (id, slug, display_name, join_code, holiday_extension_days, created_at)
VALUES (pg_temp.i('b0', 1), 'hb', 'Holiday Back', 'SWIM-HBCK', 7, '2026-01-01 00:00+08');
SELECT pg_temp.mkuser(1, jsonb_build_object('full_name', 'HB Owner', 'role', 'tenant_admin', 'tenant_id', pg_temp.i('b0', 1)));
SELECT pg_temp.mkuser(2, jsonb_build_object('full_name', 'HB Coach', 'role', 'coach', 'tenant_id', pg_temp.i('b0', 1)));
UPDATE tenants SET owner_profile_id = pg_temp.i('b1', 1) WHERE id = pg_temp.i('b0', 1);
SELECT pg_temp.mkuser(3, jsonb_build_object('full_name', 'HB Desk', 'role', 'tenant_admin', 'tenant_id', pg_temp.i('b0', 1),
  'admin_role_id', (SELECT id FROM tenant_roles WHERE tenant_id = pg_temp.i('b0', 1) AND standard_key = 'front_desk')));
SELECT pg_temp.mkuser(10 + n, jsonb_build_object('full_name', 'HB Parent ' || n, 'role', 'parent')) FROM generate_series(1, 8) n;

CREATE FUNCTION pg_temp.parent(n integer) RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT id FROM parents WHERE profile_id = pg_temp.i('b1', 10 + n)
$$;
INSERT INTO parent_tenants (parent_id, tenant_id) SELECT pg_temp.parent(n), pg_temp.i('b0', 1) FROM generate_series(1, 8) n;
INSERT INTO class_categories (id, tenant_id, name) VALUES (pg_temp.i('b2', 1), pg_temp.i('b0', 1), 'HB Group');
INSERT INTO locations (id, tenant_id, name) VALUES (pg_temp.i('b3', 1), pg_temp.i('b0', 1), 'HB Pool');
INSERT INTO classes (id, tenant_id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT pg_temp.i('b4', n), pg_temp.i('b0', 1), co.id, 'HB Class ' || n, 'tuesday', '10:00', '11:00',
       pg_temp.i('b3', 1), 50.00, pg_temp.i('b2', 1)
  FROM generate_series(1, 3) n, coaches co WHERE co.profile_id = pg_temp.i('b1', 2);

INSERT INTO students (id, full_name, assignment_status, tenant_id)
SELECT pg_temp.i('b5', n), name, 'assigned', pg_temp.i('b0', 1)
  FROM (VALUES (1, 'Ann'), (2, 'Ben'), (3, 'Cat'), (4, 'Dan'), (5, 'Eve'), (6, 'Fay'), (7, 'Gus'), (8, 'Hal')) v(n, name);
INSERT INTO parent_students (parent_id, student_id) SELECT pg_temp.parent(n), pg_temp.i('b5', n) FROM generate_series(1, 8) n;
INSERT INTO student_class_enrolments (student_id, class_id, is_active, enrolled_at)
SELECT pg_temp.i('b5', n), pg_temp.i('b4', CASE WHEN n = 5 THEN 2 ELSE 1 END), true, '2026-09-01 08:00+08' FROM generate_series(1, 8) n;

INSERT INTO lesson_sessions (id, class_id, session_date, start_time, end_time) VALUES
  (pg_temp.i('b6', 1), pg_temp.i('b4', 1), '2026-09-01', '10:00', '11:00'),
  (pg_temp.i('b6', 2), pg_temp.i('b4', 1), '2026-09-08', '10:00', '11:00'),
  (pg_temp.i('b6', 3), pg_temp.i('b4', 2), '2026-09-08', '10:00', '11:00'),
  (pg_temp.i('b6', 4), pg_temp.i('b4', 3), '2026-09-08', '10:00', '11:00');
INSERT INTO session_coaches (lesson_session_id, coach_id)
SELECT pg_temp.i('b6', 4), id FROM coaches WHERE profile_id = pg_temp.i('b1', 2);

INSERT INTO package_products (id, tenant_id, name, lesson_count, rate_per_lesson, validity_weeks)
VALUES (pg_temp.i('b7', 1), pg_temp.i('b0', 1), 'HB Two', 2, 40.00, 20),
       (pg_temp.i('b7', 2), pg_temp.i('b0', 1), 'HB Soon', 5, 30.00, 2);
INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status, start_date) VALUES
  (pg_temp.i('b8', 2), pg_temp.i('b0', 1), pg_temp.parent(2), pg_temp.i('b7', 1), 'active', '2026-09-01'),
  (pg_temp.i('b8', 6), pg_temp.i('b0', 1), pg_temp.parent(6), pg_temp.i('b7', 1), 'active', '2026-09-01');

INSERT INTO invoices (id, tenant_id, parent_id, billing_month, gross_amount, net_amount, status)
SELECT pg_temp.i('b9', n), pg_temp.i('b0', 1), pg_temp.parent(n), '2026-09', 50, 50, 'outstanding' FROM unnest(ARRAY[1, 5, 6]) n;
INSERT INTO invoice_items (id, invoice_id, student_id, lesson_session_id, attendance_status, amount, class_title, session_date)
SELECT pg_temp.i('ba', n), pg_temp.i('b9', n), pg_temp.i('b5', n), pg_temp.i('b6', CASE WHEN n = 5 THEN 3 ELSE 2 END),
       'present', 50, 'HB', '2026-09-08' FROM unnest(ARRAY[1, 5, 6]) n;

INSERT INTO attendance (lesson_session_id, student_id, status, marked_by, marked_at, last_edited_by, last_edited_at, edit_reason)
SELECT pg_temp.i('b6', s), pg_temp.i('b5', n), st::attendance_status, pg_temp.i('b1', 2), '2026-09-08 11:00:00.123456+08',
       CASE WHEN n = 3 THEN pg_temp.i('b1', 2) END, CASE WHEN n = 3 THEN '2026-09-08 12:00+08'::timestamptz END,
       CASE WHEN n = 3 THEN 'was ill' END
  FROM (VALUES (2, 1, 'present'), (2, 2, 'present'), (2, 3, 'absent'), (2, 6, 'present'), (2, 7, 'present'),
               (2, 8, 'trial_paid'), (3, 5, 'holiday')) v(s, n, st);
INSERT INTO package_applications (parent_package_id, invoice_item_id, amount) VALUES (pg_temp.i('b8', 6), pg_temp.i('ba', 6), 40);
UPDATE parent_packages SET value_remaining = value_remaining - 40 WHERE id = pg_temp.i('b8', 6);
INSERT INTO credit_notes (reference_number, parent_id, student_id, invoice_id, invoice_item_id, lesson_session_id, amount,
                          original_status, corrected_status, tenant_id)
VALUES ('HB-OLD', pg_temp.parent(5), pg_temp.i('b5', 5), pg_temp.i('b9', 5), pg_temp.i('ba', 5), pg_temp.i('b6', 3), 50,
        'present', 'holiday', pg_temp.i('b0', 1));

INSERT INTO tenant_public_holidays (id, tenant_id, holiday_date, name) VALUES
  (pg_temp.i('bb', 1), pg_temp.i('b0', 1), '2026-09-08', 'Wrong day'),
  (pg_temp.i('bb', 2), pg_temp.i('b0', 1), '2026-09-15', 'Quiet day');

CREATE FUNCTION pg_temp.mark(n integer) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT status::text FROM attendance
   WHERE student_id = pg_temp.i('b5', n) AND lesson_session_id IN (pg_temp.i('b6', 2), pg_temp.i('b6', 3))
$$;
CREATE FUNCTION pg_temp.marks() RETURNS text LANGUAGE sql STABLE AS $$
  SELECT string_agg(COALESCE(pg_temp.mark(n), '-'), ' ' ORDER BY n) FROM generate_series(1, 8) n
$$;
CREATE FUNCTION pg_temp.credit(n integer) RETURNS numeric LANGUAGE sql STABLE AS $$
  SELECT credit_balance FROM parent_tenant_balances WHERE parent_id = pg_temp.parent(n) AND tenant_id = pg_temp.i('b0', 1)
$$;
CREATE FUNCTION pg_temp.left_on(n integer) RETURNS numeric LANGUAGE sql STABLE AS $$
  SELECT value_remaining FROM parent_packages WHERE id = pg_temp.i('b8', n)
$$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA pg_temp TO authenticated;
GRANT SELECT ON parents TO authenticated;

SELECT is(pg_temp.left_on(2) || '/' || pg_temp.left_on(6), '40.00/40.00', 'Ben and Fay each paid this lesson from a package');

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as(3);
UPDATE attendance SET status = 'holiday' WHERE lesson_session_id = pg_temp.i('b6', 2) AND student_id = pg_temp.i('b5', 8);
SELECT mark_day_holiday(pg_temp.i('b0', 1), '2026-09-08');
SELECT mark_day_holiday(pg_temp.i('b0', 1), '2026-09-08');
RESET ROLE;
SELECT is(pg_temp.marks(), 'holiday holiday holiday holiday holiday holiday holiday holiday', 'the whole day is voided, twice');
SELECT is(pg_temp.credit(1), 50.00, 'Ann got a credit note');
SELECT is(pg_temp.left_on(2) || '/' || pg_temp.left_on(6), '80.00/80.00', 'both package lessons went back');
SELECT is((SELECT holiday_extension_days FROM parent_packages WHERE id = pg_temp.i('b8', 2)), 7, 'Ben''s package was extended');

SET LOCAL ROLE authenticated;
SELECT throws_ok($$ DELETE FROM tenant_public_holidays WHERE id = pg_temp.i('bb', 1) $$, 'HD001',
  'The lessons on 8 Sept 2026 are still voided. Press Restore first, then remove the holiday.',
  'a voided holiday cannot be removed');
SELECT throws_ok($$ UPDATE tenant_public_holidays SET holiday_date = '2026-09-09' WHERE id = pg_temp.i('bb', 1) $$, 'HD001',
  'The lessons on 8 Sept 2026 are still voided. Press Restore first, then remove the holiday.',
  'nor moved to another date');
SELECT lives_ok($$ UPDATE tenant_public_holidays SET name = 'Renamed' WHERE id = pg_temp.i('bb', 1) $$, 'but it can be renamed');
SELECT lives_ok($$ DELETE FROM tenant_public_holidays WHERE id = pg_temp.i('bb', 2) $$, 'a holiday with nothing voided can be removed');
UPDATE attendance SET status = 'absent' WHERE lesson_session_id = pg_temp.i('b6', 2) AND student_id = pg_temp.i('b5', 7);
RESET ROLE;

UPDATE student_class_enrolments SET is_active = false, unenrolled_at = '2026-09-07 10:00+08' WHERE student_id = pg_temp.i('b5', 3);
INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status, start_date)
VALUES (pg_temp.i('b8', 3), pg_temp.i('b0', 1), pg_temp.parent(2), pg_temp.i('b7', 2), 'active', '2026-09-01');

INSERT INTO invoices (id, tenant_id, parent_id, billing_month, gross_amount, net_amount, status)
VALUES (pg_temp.i('b9', 20), pg_temp.i('b0', 1), pg_temp.parent(1), '2026-10', 60, 60, 'outstanding');
SELECT apply_credit_to_invoice(pg_temp.i('b9', 20));

SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT unmark_day_holiday(pg_temp.i('b0', 1), '2026-09-08') $$, 'HD002',
  'Nothing was restored. An invoice has already used the credit note for this day: Ann. Void that credit note first, then press Restore again.',
  'a used credit note refuses the whole day and names the child');
RESET ROLE;
SELECT is(pg_temp.marks(), 'holiday holiday holiday holiday holiday holiday absent holiday', 'no mark on the day moved');
SELECT is(pg_temp.left_on(2) || '/' || pg_temp.left_on(6), '80.00/80.00', 'no package moved');

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as(1);
SELECT void_credit_note((SELECT id FROM credit_notes WHERE student_id = pg_temp.i('b5', 1)), 'wrong day');
RESET ROLE;
SELECT is((SELECT net_amount FROM invoices WHERE id = pg_temp.i('b9', 20)), 60.00, 'voiding the note put the later invoice back');

UPDATE parent_packages SET value_remaining = 0 WHERE id = pg_temp.i('b8', 6);
SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as(3);
SELECT throws_ok($$ SELECT unmark_day_holiday(pg_temp.i('b0', 1), '2026-09-08') $$, 'HD003',
  'Nothing was restored. No package or later invoice would charge for this day: Fay. Mark that day''s lessons by hand, and collect for the children named here yourself.',
  'an invoiced package lesson that cannot be taken again refuses the whole day');
RESET ROLE;
SELECT is(pg_temp.marks() || pg_temp.left_on(2), 'holiday holiday holiday holiday holiday holiday absent holiday80.00', 'again nothing moved');
UPDATE parent_packages SET value_remaining = 80 WHERE id = pg_temp.i('b8', 6);

SET LOCAL ROLE authenticated;
SELECT is(unmark_day_holiday(pg_temp.i('b0', 1), '2026-09-08'), 5, 'Restore counts the marks it brought back');
RESET ROLE;
SELECT is(pg_temp.marks(), 'present present absent - - present absent trial_paid',
  'earlier marks are back, new and old holiday marks are gone, and a mark made after the void stays');
SELECT is(
  (SELECT to_jsonb(array_agg(x)) FROM (SELECT marked_by, marked_at, last_edited_by, last_edited_at, edit_reason FROM attendance
    WHERE student_id = pg_temp.i('b5', 3)) x),
  jsonb_build_array(jsonb_build_object('marked_by', pg_temp.i('b1', 2), 'marked_at', '2026-09-08 11:00:00.123456+08'::timestamptz,
    'last_edited_by', pg_temp.i('b1', 2), 'last_edited_at', '2026-09-08 12:00+08'::timestamptz, 'edit_reason', 'was ill')),
  'who marked it, when, and the edit come back too');
SELECT is(pg_temp.credit(1), 0.00, 'Ann has no credit left');
SELECT is((SELECT string_agg(status, ',') FROM credit_notes WHERE student_id = pg_temp.i('b5', 1)), 'reversed', 'and one credit note, cancelled');
SELECT is(pg_temp.left_on(2) || '/' || pg_temp.left_on(6), '40.00/40.00', 'both package lessons are taken again');
SELECT is(pg_temp.left_on(3), 150.00, 'the package bought since, which ends sooner, is not touched');
SELECT is(
  (SELECT count(*)::int FROM package_applications WHERE reversed_at IS NULL
     AND ((lesson_session_id = pg_temp.i('b6', 2) AND student_id = pg_temp.i('b5', 2)) OR invoice_item_id = pg_temp.i('ba', 6))),
  2, 'one live package lesson each, never two');
SELECT is((SELECT sum(holiday_extension_days)::int FROM parent_packages WHERE parent_id = pg_temp.parent(2)), 0, 'the extra days are taken back');
SELECT is((SELECT status || pg_temp.i('b6', 3)::text FROM credit_notes WHERE reference_number = 'HB-OLD'),
  'available' || (SELECT id FROM lesson_sessions WHERE id = pg_temp.i('b6', 3)),
  'a day voided before marks were saved still restores, and its invoiced lesson is kept');
SELECT is((SELECT count(*)::int FROM session_coaches WHERE lesson_session_id = pg_temp.i('b6', 4)), 1,
  'a substitute on an unmarked lesson survives');

SET LOCAL ROLE authenticated;
SELECT is(unmark_day_holiday(pg_temp.i('b0', 1), '2026-09-08'), 0, 'pressing Restore again does nothing');
SELECT throws_ok('SELECT * FROM private.mark_before_holiday', '42501', 'permission denied for schema private', 'nobody signed in can read or write a saved mark');

SELECT mark_day_holiday(pg_temp.i('b0', 1), '2026-09-08');
RESET ROLE;
SELECT is(pg_temp.credit(1), 50.00, 'voiding again credits Ann once');
UPDATE parent_packages SET value_remaining = 0 WHERE id = pg_temp.i('b8', 2);
SET LOCAL ROLE authenticated;
SELECT unmark_day_holiday(pg_temp.i('b0', 1), '2026-09-08');
RESET ROLE;
SELECT is(pg_temp.credit(1), 0.00, 'and restoring again takes it back once');
SELECT is(pg_temp.left_on(2) || '/' || pg_temp.left_on(3), '0.00/120.00', 'with the first package used up, the lesson comes from the next one');

SET LOCAL ROLE authenticated;
SELECT mark_day_holiday(pg_temp.i('b0', 1), '2026-09-08');
RESET ROLE;
INSERT INTO student_settlements (tenant_id, student_id, settled_through, kind, amount, recorded_by)
VALUES (pg_temp.i('b0', 1), pg_temp.i('b5', 2), '2026-09-08', 'paid_outside', 50, pg_temp.i('b1', 1));
UPDATE student_settlements SET recorded_at = (SELECT max(reversed_at) + interval '1 hour' FROM package_applications) WHERE student_id = pg_temp.i('b5', 2);
SET LOCAL ROLE authenticated;
SELECT unmark_day_holiday(pg_temp.i('b0', 1), '2026-09-08');
RESET ROLE;
SELECT is(pg_temp.left_on(3), 150.00, 'a lesson settled in cash since is not taken from the package as well');

SET LOCAL ROLE authenticated;
SELECT is(jsonb_path_query_array(history_table('{"search":"","searchField":"all","filters":{},"sort":{"key":"created_at","dir":"desc"},"offset":0,"limit":50}'::jsonb
    || '{"search":"holiday_"}', '', 'Tenant'), '$.rows[*].action') @> '["holiday_voided","holiday_restored"]', true,
  'Change history lists both under Tenant');
SELECT is((SELECT count(*)::int FROM audit_log WHERE action = 'holiday_restored' AND tenant_id = pg_temp.i('b0', 1)), 3,
  'a refused or empty Restore writes no row');
SELECT is((SELECT DISTINCT new_value FROM audit_log WHERE action = 'holiday_restored' AND tenant_id = pg_temp.i('b0', 1)),
  '{"holiday_date":"2026-09-08","holiday_name":"Renamed","marks_restored":5,"marks_removed":2}'::jsonb, 'with the day and the counts');
SELECT is((SELECT DISTINCT actor_id FROM audit_log WHERE action LIKE 'holiday_%' AND tenant_id = pg_temp.i('b0', 1)),
  pg_temp.i('b1', 3), 'and who did it');
SELECT lives_ok($$ DELETE FROM tenant_public_holidays WHERE id = pg_temp.i('bb', 1) $$, 'after Restore the holiday can be removed');
RESET ROLE;
SELECT is((SELECT count(*)::int FROM tenant_public_holidays WHERE tenant_id = pg_temp.i('b0', 1)), 0, 'and it is gone');

SELECT * FROM finish();
ROLLBACK;

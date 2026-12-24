BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(32);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

CREATE FUNCTION pg_temp.i(p_kind text, n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
  SELECT (p_kind || '000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid
$$;
INSERT INTO tenants (id, slug, display_name, join_code, created_at)
VALUES (pg_temp.i('d0', 1), 'hp', 'Holiday Pays', 'SWIM-HPAY', '2026-01-01 00:00+08');
INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change)
SELECT '00000000-0000-0000-0000-000000000000', pg_temp.i('d1', n), 'authenticated', 'authenticated', 'hp-' || n || '@test.local', 'x',
       app_now(), '{"provider":"email"}',
       jsonb_strip_nulls(jsonb_build_object('full_name', 'HP ' || n, 'role', kind,
         'tenant_id', CASE WHEN kind <> 'parent' THEN pg_temp.i('d0', 1) END)), app_now(), app_now(), '', '', '', ''
  FROM (VALUES (1, 'tenant_admin'), (2, 'coach'), (11, 'parent'), (12, 'parent'), (13, 'parent'), (14, 'parent'), (15, 'parent'), (16, 'parent'), (17, 'parent')) v(n, kind);
UPDATE tenants SET owner_profile_id = pg_temp.i('d1', 1) WHERE id = pg_temp.i('d0', 1);
CREATE FUNCTION pg_temp.parent(n integer) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT id FROM public.parents WHERE profile_id = pg_temp.i('d1', 10 + n)
$$;
INSERT INTO parent_tenants (parent_id, tenant_id) SELECT pg_temp.parent(n), pg_temp.i('d0', 1) FROM generate_series(1, 7) n;
INSERT INTO class_categories (id, tenant_id, name) VALUES (pg_temp.i('d2', 1), pg_temp.i('d0', 1), 'HP Group');
INSERT INTO locations (id, tenant_id, name) VALUES (pg_temp.i('d3', 1), pg_temp.i('d0', 1), 'HP Pool');
INSERT INTO classes (id, tenant_id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT pg_temp.i('d4', 1), pg_temp.i('d0', 1), id, 'HP Class', 'tuesday', '10:00', '11:00', pg_temp.i('d3', 1), 50.00, pg_temp.i('d2', 1)
  FROM coaches WHERE profile_id = pg_temp.i('d1', 2);
INSERT INTO students (id, full_name, assignment_status, tenant_id)
SELECT pg_temp.i('d5', n), name, 'assigned', pg_temp.i('d0', 1)
  FROM (VALUES (1, 'Ivy'), (2, 'Jon'), (3, 'Kim'), (4, 'Lou'), (5, 'Mia'), (6, 'Ned'), (7, 'Oli')) v(n, name);
INSERT INTO parent_students (parent_id, student_id) SELECT pg_temp.parent(n), pg_temp.i('d5', n) FROM generate_series(1, 7) n;
INSERT INTO lesson_sessions (id, class_id, session_date, start_time, end_time)
SELECT pg_temp.i('d6', n), pg_temp.i('d4', 1), d::date, '10:00', '11:00'
  FROM (VALUES (1, '2026-08-11'), (2, '2026-08-18'), (3, '2026-08-25'), (4, '2026-09-08'), (5, '2026-09-15'), (6, '2026-09-01')) v(n, d);
INSERT INTO tenant_public_holidays (tenant_id, holiday_date, name)
SELECT pg_temp.i('d0', 1), session_date, 'HP Day' FROM lesson_sessions WHERE class_id = pg_temp.i('d4', 1);

INSERT INTO package_products (id, tenant_id, name, lesson_count, rate_per_lesson, validity_weeks)
VALUES (pg_temp.i('d7', 1), pg_temp.i('d0', 1), 'HP One', 1, 40.00, 20);
CREATE FUNCTION pg_temp.sell(n integer, p integer) RETURNS void LANGUAGE sql AS $$
  INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status, start_date)
  VALUES (pg_temp.i('d8', n), pg_temp.i('d0', 1), pg_temp.parent(p), pg_temp.i('d7', 1), 'active', '2026-08-01')
$$;
SELECT pg_temp.sell(1, 1), pg_temp.sell(2, 2), pg_temp.sell(5, 5), pg_temp.sell(6, 6);
CREATE FUNCTION pg_temp.mark(s integer, n integer) RETURNS void LANGUAGE sql AS $$
  INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
  VALUES (pg_temp.i('d6', s), pg_temp.i('d5', n), 'present', pg_temp.i('d1', 2))
$$;
CREATE FUNCTION pg_temp.saw(s integer, n integer) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT status::text FROM attendance WHERE lesson_session_id = pg_temp.i('d6', s) AND student_id = pg_temp.i('d5', n)
$$;
CREATE FUNCTION pg_temp.paid_by(s integer, n integer) RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT parent_package_id FROM package_applications
   WHERE lesson_session_id = pg_temp.i('d6', s) AND student_id = pg_temp.i('d5', n) AND reversed_at IS NULL
$$;
CREATE FUNCTION pg_temp.day(s integer) RETURNS date LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT session_date FROM public.lesson_sessions WHERE id = pg_temp.i('d6', s)
$$;
CREATE FUNCTION pg_temp.void(s integer) RETURNS void LANGUAGE sql AS $$
  UPDATE attendance SET status = 'holiday' WHERE lesson_session_id = pg_temp.i('d6', s)
$$;
CREATE FUNCTION pg_temp.back(s integer) RETURNS jsonb LANGUAGE sql AS $$
  SELECT restore_day_holiday(pg_temp.i('d0', 1), pg_temp.day(s))
$$;
CREATE FUNCTION pg_temp.settle(n integer, p_recorded timestamptz) RETURNS void LANGUAGE sql AS $$
  INSERT INTO student_settlements (tenant_id, student_id, settled_through, kind, amount, recorded_by, recorded_at)
  VALUES (pg_temp.i('d0', 1), pg_temp.i('d5', n), '2026-09-15', 'paid_outside', 50, pg_temp.i('d1', 1), p_recorded)
$$;
CREATE FUNCTION pg_temp.remaining(n integer) RETURNS numeric LANGUAGE sql STABLE AS $$
  SELECT value_remaining FROM parent_packages WHERE id = pg_temp.i('d8', n)
$$;
SELECT set_config('request.jwt.claims', json_build_object('sub', pg_temp.i('d1', 1), 'role', 'authenticated')::text, true);

SELECT pg_temp.mark(4, 1), pg_temp.mark(1, 2), pg_temp.mark(2, 3), pg_temp.mark(2, 4);
SELECT is(pg_temp.paid_by(4, 1), pg_temp.i('d8', 1), 'Ivy''s lesson is paid from her parent''s package');
SELECT pg_temp.void(4);
SELECT lives_ok($$ SELECT unlink_parent_from_student(pg_temp.parent(1), pg_temp.i('d5', 1)) $$, 'a voided day lets that parent be unlinked');
SELECT is(pg_temp.back(4), '{"restored":1,"unsaved":0,"invoiced":["Ivy"]}', 'the open day restores, and says who now goes on an invoice');
SELECT is(pg_temp.saw(4, 1), 'present', 'Ivy is present again');
SELECT is(pg_temp.paid_by(4, 1), NULL, 'but a package of someone who is no longer her parent does not pay');
SELECT is(pg_temp.remaining(1), 40.00, 'and keeps its lesson');

SELECT pg_temp.void(1);
SELECT pg_temp.mark(5, 2);
SELECT is(pg_temp.paid_by(5, 2), pg_temp.i('d8', 2), 'Jon''s returned lesson was used for another day');
INSERT INTO invoices (id, tenant_id, parent_id, billing_month, gross_amount, net_amount, status)
SELECT pg_temp.i('d9', n), pg_temp.i('d0', 1), pg_temp.parent(n), '2026-08', 50, 50, 'outstanding' FROM unnest(ARRAY[4, 5]) n;
INSERT INTO invoice_items (id, invoice_id, student_id, lesson_session_id, attendance_status, amount, class_title, session_date)
VALUES (pg_temp.i('da', 4), pg_temp.i('d9', 4), pg_temp.i('d5', 4), pg_temp.i('d6', 2), 'present', 50, 'HP', '2026-08-18'),
       (pg_temp.i('da', 5), pg_temp.i('d9', 5), pg_temp.i('d5', 5), pg_temp.i('d6', 3), 'present', 50, 'HP', '2026-08-25');
SELECT pg_temp.void(2);
SELECT pg_temp.mark(3, 5);
INSERT INTO package_applications (parent_package_id, invoice_item_id, amount) VALUES (pg_temp.i('d8', 5), pg_temp.i('da', 5), 40);
UPDATE parent_packages SET value_remaining = 0 WHERE id = pg_temp.i('d8', 5);
SELECT pg_temp.void(3);

SAVEPOINT still_open;
SELECT is(pg_temp.back(1), '{"restored":1,"unsaved":0,"invoiced":["Jon"]}', 'while August is open, a lesson nothing has paid for yet restores and Jon is named');
SELECT is(pg_temp.saw(1, 2) || COALESCE(pg_temp.paid_by(1, 2)::text, ' unpaid'), 'present unpaid', 'and waits for the August invoice');
ROLLBACK TO still_open;

INSERT INTO billing_periods (tenant_id, billing_month) VALUES (pg_temp.i('d0', 1), '2026-08');
SELECT throws_ok($$ SELECT pg_temp.back(1) $$, 'HD003',
  'Nothing was restored. No package or later invoice would charge for this day: Jon. Mark that day''s lessons by hand, and collect for the children named here yourself.',
  'once August is billed, a package lesson nothing can pay for refuses the day');
SAVEPOINT settled_before;
SELECT pg_temp.settle(2, app_now() - interval '30 days');
SELECT throws_ok($$ SELECT pg_temp.back(1) $$, 'HD003',
  'Nothing was restored. No package or later invoice would charge for this day: Jon. Mark that day''s lessons by hand, and collect for the children named here yourself.',
  'an older settlement never covered a lesson the package paid for, so it does not hide it');
ROLLBACK TO settled_before;
SELECT pg_temp.sell(3, 2);
SELECT is(pg_temp.back(1), '{"restored":1,"unsaved":0,"invoiced":[]}', 'with a new package that covers the date');
SELECT is(pg_temp.paid_by(1, 2), pg_temp.i('d8', 3), 'that package pays and the day restores');

SELECT throws_ok($$ SELECT pg_temp.back(2) $$, 'HD003',
  'Nothing was restored. No package or later invoice would charge for this day: Kim. Mark that day''s lessons by hand, and collect for the children named here yourself.',
  'a cash lesson that was never invoiced refuses the day, and only Kim is named');
SELECT pg_temp.settle(3, app_now());
SELECT is(pg_temp.back(2)->>'restored', '2', 'once Kim is settled the closed day restores');
SELECT is((SELECT status FROM credit_notes WHERE student_id = pg_temp.i('d5', 4)), 'reversed', 'and Lou''s invoice stands again');

DELETE FROM parent_students WHERE student_id = pg_temp.i('d5', 5);
SELECT throws_ok($$ SELECT pg_temp.back(3) $$, 'HD003',
  'Nothing was restored. No package or later invoice would charge for this day: Mia. Mark that day''s lessons by hand, and collect for the children named here yourself.',
  'an invoiced lesson whose package belongs to someone unlinked refuses the day');

UPDATE attendance SET status = 'present' WHERE lesson_session_id = pg_temp.i('d6', 3);
SELECT is(pg_temp.saw(3, 5) || pg_temp.remaining(5) || (SELECT count(*) FROM package_applications WHERE invoice_item_id = pg_temp.i('da', 5) AND reversed_at IS NULL)
  || (SELECT count(*) FROM credit_notes WHERE student_id = pg_temp.i('d5', 5)), 'present40.0000', 'marking it by hand works and charges nothing, so the school collects it');

SELECT pg_temp.settle(6, app_now() - interval '1 day');
SELECT pg_temp.sell(7, 6);
UPDATE student_settlements SET settled_through = '2026-08-31' WHERE student_id = pg_temp.i('d5', 6);
SELECT pg_temp.mark(6, 6);
UPDATE student_settlements SET settled_through = '2026-09-15' WHERE student_id = pg_temp.i('d5', 6);
SELECT is(pg_temp.remaining(6) + pg_temp.remaining(7), 40.00, 'Ned''s lesson came from a package, and a settlement now covers its date');
SELECT pg_temp.void(6);
SELECT is(pg_temp.remaining(6) + pg_temp.remaining(7), 80.00, 'voiding gives it back');
SAVEPOINT settled;
SELECT is(pg_temp.back(6), '{"restored":1,"unsaved":0,"invoiced":[]}', 'the settlement is older than the void');
SELECT is(pg_temp.remaining(6) + pg_temp.remaining(7), 40.00, 'so the package pays again');
ROLLBACK TO settled;
INSERT INTO tenants (id, slug, display_name, join_code) VALUES (pg_temp.i('d0', 2), 'hp-next', 'HP Next School', 'SWIM-HNXT');
ALTER TABLE student_settlements DISABLE TRIGGER trg_settlement_tenant;
INSERT INTO student_settlements (tenant_id, student_id, settled_through, kind, amount, recorded_by, recorded_at)
SELECT pg_temp.i('d0', 2), pg_temp.i('d5', 6), '2026-09-15', 'paid_outside', 50, pg_temp.i('d1', 1), max(reversed_at) + interval '1 minute' FROM package_applications;
ALTER TABLE student_settlements ENABLE TRIGGER trg_settlement_tenant;
SELECT is(pg_temp.back(6)->>'restored', '1', 'a settlement at the school Ned moved to');
SELECT is(pg_temp.remaining(6) + pg_temp.remaining(7), 40.00, 'does not stop the package either');
ROLLBACK TO settled;
UPDATE student_settlements SET recorded_at = (SELECT max(reversed_at) + interval '1 minute' FROM package_applications) WHERE student_id = pg_temp.i('d5', 6);
SELECT is(pg_temp.back(6), '{"restored":1,"unsaved":0,"invoiced":[]}', 'a settlement recorded after the void did count this lesson');
SELECT is(pg_temp.remaining(6) + pg_temp.remaining(7), 80.00, 'so the package is left alone');
SELECT pg_temp.void(6);
UPDATE attendance SET student_id = pg_temp.i('d5', 7) WHERE lesson_session_id = pg_temp.i('d6', 6);
SELECT is(pg_temp.back(6), '{"restored":0,"unsaved":1,"invoiced":[]}', 'a holiday mark moved to another child brings nothing back');

INSERT INTO student_class_enrolments (student_id, class_id, is_active, enrolled_at)
VALUES (pg_temp.i('d5', 7), pg_temp.i('d4', 1), true, '2026-09-01 08:00+08');
SELECT pg_temp.mark(4, 7);
SELECT pg_temp.void(4);
SELECT pg_temp.sell(8, 7);
SELECT throws_ok($$ SELECT pg_temp.back(4) $$, 'PK001',
  'Mark 1 Sept first — the package has 1 lesson left. (Oli · HP Class) Nothing was saved.',
  'a package bought since still pays the oldest unmarked lesson first, and the refusal says which');

SELECT pg_temp.settle(2, app_now() - interval '30 days');
SAVEPOINT open_month;
DELETE FROM billing_periods WHERE tenant_id = pg_temp.i('d0', 1);
UPDATE parent_packages SET value_remaining = 0 WHERE id IN (pg_temp.i('d8', 2), pg_temp.i('d8', 3));
SELECT pg_temp.void(5);
UPDATE parent_packages SET value_remaining = 0 WHERE id = pg_temp.i('d8', 2);
SELECT throws_ok($$ SELECT pg_temp.back(5) $$, 'HD003',
  'Nothing was restored. No package or later invoice would charge for this day: Jon. Mark that day''s lessons by hand, and collect for the children named here yourself.',
  'in an open month, billing skips a settled child with a parent too, so the day is refused');
ROLLBACK TO open_month;

UPDATE student_settlements SET reversed_at = recorded_at, reversed_by = pg_temp.i('d1', 1) WHERE student_id = pg_temp.i('d5', 2);
SELECT pg_temp.void(5);
UPDATE parent_packages SET value_remaining = 0 WHERE id = pg_temp.i('d8', 2);
INSERT INTO invoices (tenant_id, parent_id, billing_month, gross_amount, net_amount, status)
VALUES (pg_temp.i('d0', 1), pg_temp.parent(2), '2026-08', 10, 10, 'outstanding');
SAVEPOINT other_month;
SELECT is(pg_temp.back(5), '{"restored":1,"unsaved":0,"invoiced":["Jon"]}', 'an invoice for another month does not matter');
ROLLBACK TO other_month;
INSERT INTO invoices (tenant_id, parent_id, billing_month, gross_amount, net_amount, status)
VALUES (pg_temp.i('d0', 1), pg_temp.parent(2), '2026-09', 10, 10, 'paid');
SELECT throws_ok($$ SELECT pg_temp.back(5) $$, 'HD003',
  'Nothing was restored. No package or later invoice would charge for this day: Jon. Mark that day''s lessons by hand, and collect for the children named here yourself.',
  'a family already invoiced for an open month gets no second invoice, so the day is refused');

SELECT * FROM finish();
ROLLBACK;

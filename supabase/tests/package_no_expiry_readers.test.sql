
BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(87);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code, created_at) VALUES
  ('9f000000-0000-0000-0000-0000000000a0','nr','Readers','SWIM-NRDR', app_now() - INTERVAL '400 days'),
  ('9f000000-0000-0000-0000-0000000000b0','nr2','Readers2','SWIM-NRD2', app_now() - INTERVAL '400 days');

CREATE FUNCTION pg_temp.mkuser(p_id UUID, p_email TEXT, p_meta JSONB) RETURNS VOID AS $$
  INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
    updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  VALUES ('00000000-0000-0000-0000-000000000000', p_id, 'authenticated', 'authenticated',
    p_email, crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}', p_meta,
    app_now(), app_now(), '', '', '', '') $$ LANGUAGE sql;
SELECT pg_temp.mkuser('9f100000-0000-0000-0000-0000000000a1','nr-admin@test.local',
  '{"full_name":"NR Admin","role":"tenant_admin","is_coach":true,"tenant_id":"9f000000-0000-0000-0000-0000000000a0"}');
SELECT pg_temp.mkuser('9f100000-0000-0000-0000-0000000000b1','nr-admin2@test.local',
  '{"full_name":"NR Admin2","role":"tenant_admin","tenant_id":"9f000000-0000-0000-0000-0000000000b0"}');
INSERT INTO tenant_roles (id, tenant_id, name) VALUES ('9f700000-0000-0000-0000-000000000001','9f000000-0000-0000-0000-0000000000a0','NR Viewer');
INSERT INTO tenant_role_permissions (role_id, area, level) VALUES ('9f700000-0000-0000-0000-000000000001','packages','view');
SELECT pg_temp.mkuser('9f100000-0000-0000-0000-0000000000e1','nr-viewer@test.local',
  '{"full_name":"NR Viewer","role":"tenant_admin","tenant_id":"9f000000-0000-0000-0000-0000000000a0","admin_role_id":"9f700000-0000-0000-0000-000000000001"}');
SELECT pg_temp.mkuser(('9f200000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'nr-parent' || n || '@test.local',
  jsonb_build_object('full_name', 'NR Parent ' || lpad(n::text, 2, '0'), 'role', 'parent')) FROM generate_series(1, 15) n;

CREATE FUNCTION pg_temp.par(n INT) RETURNS UUID AS $$
  SELECT id FROM parents WHERE profile_id = ('9f200000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid $$ LANGUAGE sql STABLE;
CREATE FUNCTION pg_temp.kid(n INT) RETURNS UUID AS $$ SELECT ('9f300000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid $$ LANGUAGE sql IMMUTABLE;
CREATE FUNCTION pg_temp.cls(n INT) RETURNS UUID AS $$ SELECT ('9f400000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid $$ LANGUAGE sql IMMUTABLE;
CREATE FUNCTION pg_temp.prod(k TEXT) RETURNS UUID AS $$ SELECT id FROM package_products WHERE tenant_id = '9f000000-0000-0000-0000-0000000000a0' AND name = k $$ LANGUAGE sql STABLE;
CREATE FUNCTION pg_temp.pkg(n INT, k TEXT) RETURNS UUID AS $$
  SELECT id FROM parent_packages WHERE parent_id = pg_temp.par(n) AND name = k $$ LANGUAGE sql STABLE;

INSERT INTO parent_tenants (parent_id, tenant_id) SELECT pg_temp.par(n), '9f000000-0000-0000-0000-0000000000a0' FROM generate_series(1, 15) n;
INSERT INTO class_categories (id, tenant_id, name) VALUES ('9f500000-0000-0000-0000-000000000001','9f000000-0000-0000-0000-0000000000a0','NR Group'),
  ('9f500000-0000-0000-0000-000000000002','9f000000-0000-0000-0000-0000000000a0','NR Private');
INSERT INTO locations (id, tenant_id, name) VALUES ('9f600000-0000-0000-0000-000000000001','9f000000-0000-0000-0000-0000000000a0','NR Pool');
INSERT INTO classes (id, tenant_id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT pg_temp.cls(n), '9f000000-0000-0000-0000-0000000000a0',
       (SELECT id FROM coaches WHERE profile_id = '9f100000-0000-0000-0000-0000000000a1'), 'NR Class ' || lpad(n::text, 2, '0'), 'tuesday',
       make_time(5 + n, 0, 0), make_time(5 + n, 45, 0), '9f600000-0000-0000-0000-000000000001', 40, '9f500000-0000-0000-0000-000000000001'
  FROM generate_series(1, 15) n;
INSERT INTO students (id, full_name, assignment_status, is_active, tenant_id)
SELECT pg_temp.kid(n), 'NR Kid ' || lpad(n::text, 2, '0'), CASE WHEN n = 13 THEN 'unassigned' ELSE 'assigned' END::assignment_status, TRUE,
       '9f000000-0000-0000-0000-0000000000a0' FROM generate_series(1, 16) n;
INSERT INTO parent_students (parent_id, student_id) SELECT pg_temp.par(LEAST(n, 15)), pg_temp.kid(n) FROM generate_series(1, 16) n;
INSERT INTO student_class_enrolments (student_id, class_id, enrolled_at, is_active)
SELECT pg_temp.kid(n), pg_temp.cls(n), '2026-08-04 00:00+08', TRUE FROM generate_series(1, 15) n WHERE n <> 13;

INSERT INTO absence_charge_terms (tenant_id, enabled, notice_hours, changed_by) VALUES ('9f000000-0000-0000-0000-0000000000a0', true, 4, '9f100000-0000-0000-0000-0000000000a1');
INSERT INTO package_products (tenant_id, name, category_id, lesson_count, rate_per_lesson, validity_weeks, no_expiry)
VALUES ('9f000000-0000-0000-0000-0000000000a0', 'Open private', '9f500000-0000-0000-0000-000000000002', 10, 30, 1, true);
INSERT INTO package_products (tenant_id, name, lesson_count, rate_per_lesson, validity_weeks, no_expiry, single_child)
SELECT '9f000000-0000-0000-0000-0000000000a0', * FROM (VALUES
  ('Dated', 10, 30, 10, false, false), ('One lesson', 1, 30, 10, false, false), ('Two weeks', 10, 30, 2, false, false),
  ('Open', 10, 30, 1, true, false), ('Own open', 10, 30, 1, true, true), ('Own dated', 10, 30, 10, false, true)) v;

CREATE FUNCTION pg_temp.sell(n INT, k TEXT, p_start DATE) RETURNS UUID AS $$
  INSERT INTO parent_packages (tenant_id, parent_id, product_id, status, start_date, student_id)
  SELECT tenant_id, pg_temp.par(n), id, 'active', p_start, CASE WHEN single_child THEN pg_temp.kid(n) END
    FROM package_products WHERE id = pg_temp.prod(k) RETURNING id $$ LANGUAGE sql;
CREATE FUNCTION pg_temp.credit(n INT, k TEXT, lessons INT) RETURNS VOID AS $$
  UPDATE parent_packages SET value_remaining = lessons * rate_per_lesson WHERE id = pg_temp.pkg(n, k) $$ LANGUAGE sql;
CREATE FUNCTION pg_temp.ses(n INT, p_date DATE) RETURNS UUID AS $$
DECLARE v UUID;
BEGIN
  SELECT id INTO v FROM lesson_sessions WHERE class_id = pg_temp.cls(n) AND session_date = p_date;
  IF v IS NULL THEN
    INSERT INTO lesson_sessions (class_id, session_date, start_time, end_time)
    SELECT id, p_date, start_time, end_time FROM classes WHERE id = pg_temp.cls(n) RETURNING id INTO v;
  END IF;
  RETURN v;
END $$ LANGUAGE plpgsql;
CREATE FUNCTION pg_temp.mark(n INT, p_date DATE, p_status TEXT) RETURNS VOID AS $$
  INSERT INTO attendance (lesson_session_id, student_id, status, marked_by)
  VALUES (pg_temp.ses(n, p_date), pg_temp.kid(n), p_status::attendance_status, '9f100000-0000-0000-0000-0000000000a1')
  ON CONFLICT (lesson_session_id, student_id) DO UPDATE SET status = EXCLUDED.status $$ LANGUAGE sql;
CREATE FUNCTION pg_temp.paid(n INT, p_date DATE) RETURNS TEXT AS $$
  SELECT coalesce((SELECT pp.name FROM package_applications pa JOIN parent_packages pp ON pp.id = pa.parent_package_id
                    WHERE pa.lesson_session_id = pg_temp.ses(n, p_date) AND pa.student_id = pg_temp.kid(n) AND pa.reversed_at IS NULL), 'ad-hoc') $$ LANGUAGE sql;
CREATE FUNCTION pg_temp.terms(n INT, k TEXT) RETURNS TEXT AS $$
  SELECT coalesce(expires_on::text, 'none') || '/' || holiday_extension_days || '/' || cancel_extension_days || '/' || manual_extension_days
    FROM parent_packages WHERE id = pg_temp.pkg(n, k) $$ LANGUAGE sql;
CREATE FUNCTION pg_temp.ext(n INT, k TEXT) RETURNS TEXT AS $$
  SELECT (SELECT count(*) FROM package_holiday_extensions WHERE parent_package_id = pg_temp.pkg(n, k)) || '/' ||
         (SELECT count(*) FROM package_cancel_extensions WHERE parent_package_id = pg_temp.pkg(n, k)) $$ LANGUAGE sql;
CREATE FUNCTION pg_temp.cover(n INT) RETURNS TEXT AS $$
  SELECT coverage || '/' || coalesce(lessons_remaining::text, '-') || '/' || coalesce(package_name, '-') || '/' || coalesce(expires_on::text, 'none') || '/' || low
    FROM student_package_coverage() WHERE student_id = pg_temp.kid(n) $$ LANGUAGE sql;
CREATE FUNCTION pg_temp.act_as(p_uid TEXT) RETURNS VOID AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true) $$ LANGUAGE sql;
SELECT pg_temp.act_as('9f100000-0000-0000-0000-0000000000a1');
SELECT ok(has_admin_area('9f000000-0000-0000-0000-0000000000a0', 'packages', 'edit'), 'PRECONDITION: signed in as the packages admin');

SELECT pg_temp.sell(1, 'Open', '2026-08-01');
SELECT pg_temp.sell(1, 'One lesson', '2026-08-01');
SELECT pg_temp.mark(1, '2026-08-04', 'present');
SELECT is(pg_temp.paid(1, '2026-08-04'), 'One lesson', 'draw: a package with an end date pays before one without');
SELECT pg_temp.mark(1, '2026-08-11', 'present');
SELECT is(pg_temp.paid(1, '2026-08-11'), 'Open', 'draw: then the one without an end date pays');
SELECT pg_temp.mark(1, '2026-09-15', 'present');
SELECT is(pg_temp.paid(1, '2026-09-15'), 'Open', 'draw: it still pays long after its placeholder weeks');

SELECT pg_temp.sell(2, 'Open', '2026-09-01');
SELECT pg_temp.mark(2, '2026-08-25', 'present');
SELECT is(pg_temp.paid(2, '2026-08-25'), 'ad-hoc', 'draw: it never pays before its start date');

SELECT pg_temp.sell(3, 'Own open', '2026-08-01');
SELECT pg_temp.credit(3, 'Own open', 0);
SELECT pg_temp.sell(3, 'Dated', '2026-08-01');
SELECT pg_temp.credit(3, 'Own open', 10);
SELECT pg_temp.ses(3, '2026-09-15');
SELECT is((SELECT string_agg(pp.name, ' > ' ORDER BY c.draw_rank) FROM package_candidates_for(pg_temp.ses(3, '2026-09-15'), pg_temp.kid(3)) c
             JOIN parent_packages pp ON pp.id = c.package_id),
  'Own open > Dated', 'draw: a child''s own package pays before a shared one, end date or not');

SELECT pg_temp.sell(4, 'Open', '2026-08-01');
SELECT throws_ok($$ SELECT pg_temp.sell(4, 'Own dated', '2026-09-15') $$, '23514',
  'This family already has a shared package that is pending or has lessons left — a one-child package can be bought once it is used up.',
  'sale: an undated shared package with lessons left blocks a one-child sale');
SELECT pg_temp.credit(4, 'Open', 0);
SELECT lives_ok($$ SELECT pg_temp.sell(4, 'Own dated', '2026-09-15') $$, 'sale: a used up one does not');

SELECT pg_temp.sell(5, 'Open', '2026-09-08');
SELECT pg_temp.credit(5, 'Open', 1);
SELECT throws_ok($$ SELECT pg_temp.mark(5, '2026-09-15', 'present') $$, 'PK001',
  'Mark 8 Sept first — the package has 1 lesson left. (NR Kid 05 · NR Class 05) Nothing was saved.',
  'marking: the last credit still goes to the earliest unmarked lesson');

SELECT pg_temp.sell(6, 'Open', '2026-09-15');
SELECT lives_ok($$ SELECT pg_temp.mark(6, '2026-09-15', 'holiday') $$, 'holiday: can be marked for a child on a package sold without an end date');
SELECT isnt(cancel_lesson(pg_temp.cls(6), '2026-09-22', 'rain'), NULL, 'cancel: so can a cancelled lesson');
SELECT is(pg_temp.terms(6, 'Open') || ' ' || pg_temp.ext(6, 'Open'), 'none/0/0/0 0/0', 'and neither extends it');

SELECT pg_temp.sell(7, 'Open', '2026-09-01');
SELECT pg_temp.sell(7, 'Dated', '2026-09-01');
SELECT pg_temp.mark(7, '2026-09-15', 'holiday');
SELECT is(pg_temp.terms(7, 'Dated') || ' ' || pg_temp.terms(7, 'Open'), '2026-11-17/7/0/0 none/0/0/0',
  'holiday: extends the dated package of a family that holds both');

SELECT pg_temp.sell(8, 'Dated', '2026-09-01');
SELECT pg_temp.mark(8, '2026-09-08', 'holiday');
SELECT cancel_lesson(pg_temp.cls(8), '2026-09-22', 'rain');
SELECT extend_package(pg_temp.pkg(8, 'Dated'), 14, 'goodwill');
SELECT is(pg_temp.terms(8, 'Dated') || ' ' || pg_temp.ext(8, 'Dated'), '2026-12-08/7/7/14 1/1', 'PRECONDITION: a dated package extended three ways');
CREATE TEMP TABLE kept AS SELECT to_jsonb(pp) AS row FROM parent_packages pp WHERE id = pg_temp.pkg(8, 'Dated');
UPDATE parent_packages SET no_expiry = true WHERE id = pg_temp.pkg(8, 'Dated');
SELECT lives_ok($$ SELECT pg_temp.mark(8, '2026-09-08', 'absent') $$, 'removed: its holiday can be undone');
SELECT lives_ok($$ SELECT restore_lesson(pg_temp.cls(8), '2026-09-22') $$, 'removed: its cancelled lesson can be restored');
SELECT lives_ok($$ SELECT pg_temp.mark(8, '2026-09-01', 'holiday') $$, 'removed: another holiday can be marked');
SELECT isnt(cancel_lesson(pg_temp.cls(8), '2026-09-29', 'rain'), NULL, 'removed: another lesson can be cancelled');
SELECT is(pg_temp.terms(8, 'Dated') || ' ' || pg_temp.ext(8, 'Dated'), 'none/7/7/14 1/1', 'removed: its extension days and their records are untouched');
SELECT throws_ok($$ SELECT extend_package(pg_temp.pkg(8, 'Dated'), 7, 'x') $$, '23514', 'This package has no end date to extend.', 'removed: Extend refuses it');
SELECT throws_ok($$ SELECT extend_package_to(pg_temp.pkg(8, 'Dated'), NULL, '2027-01-01', 'x') $$, '23514',
  'This package has no end date to extend.', 'removed: so does the checked extend');
UPDATE parent_packages SET no_expiry = false WHERE id = pg_temp.pkg(8, 'Dated');
SELECT is((SELECT to_jsonb(pp) FROM parent_packages pp WHERE id = pg_temp.pkg(8, 'Dated')), (SELECT row FROM kept),
  'restored: the package is exactly as it was, end date included');

SELECT pg_temp.sell(9, 'Dated', '2026-09-01');
SELECT pg_temp.mark(9, '2026-09-08', 'holiday');
UPDATE parent_packages SET no_expiry = true WHERE id = pg_temp.pkg(9, 'Dated');
UPDATE parent_packages SET status = 'cancelled' WHERE id = pg_temp.pkg(9, 'Dated');
SELECT lives_ok($$ SELECT pg_temp.mark(9, '2026-09-08', 'absent') $$, 'cancelled: a holiday can be undone after an undated package is cancelled');
SELECT is(pg_temp.terms(9, 'Dated') || ' ' || pg_temp.ext(9, 'Dated'), 'none/7/0/0 1/0', 'cancelled: and it gains no end date');

SELECT pg_temp.mark(9, d::date, 'present') FROM unnest(ARRAY['2026-08-25','2026-09-01','2026-09-15']) d;
SELECT pg_temp.sell(9, 'Open', '2026-09-01');
SELECT is((SELECT string_agg(session_date::text, ',' ORDER BY session_date) FROM package_backlog_lessons(pg_temp.pkg(9, 'Open'))),
  '2026-09-01,2026-09-15', 'marked lessons: an undated package covers every one from its start date');
SELECT is(draw_previewed_lessons(pg_temp.pkg(9, 'Open'), NULL, NULL, package_backlog_page(pg_temp.pkg(9, 'Open'), NULL, NULL,
    '{"search":"","searchField":"all","filters":{},"sort":{"key":"session_date","dir":"asc"},"offset":0,"limit":50}')#>>'{summary,fingerprint}'),
  2, 'marked lessons: and draws them');

SELECT pg_temp.sell(10, 'Open', '2026-08-01');
SELECT is(pg_temp.cover(10), 'package/10/Open/none/false', 'coverage: an undated package covers the child and is not running low');
SELECT is((SELECT count(*)::int FROM package_renewal_candidates() WHERE parent_id = pg_temp.par(10)), 0, 'renewal: it is not offered a renewal');
SELECT is(suggest_package_start(pg_temp.par(10), pg_temp.prod('Dated')), '2026-11-25'::date, 'next start: the day after its lessons run out');
SELECT pg_temp.credit(10, 'Open', 2);
SELECT is(pg_temp.cover(10), 'package/2/Open/none/true', 'coverage: it runs low by lesson count');
SELECT is((SELECT package_name || '/' || lessons_left || '/' || coalesce(expires_on::text, 'none') || '/' || coalesce(expired_days_ago::text, '-')
             FROM package_renewal_candidates() WHERE parent_id = pg_temp.par(10)), 'Open/2/none/-', 'renewal: then it is offered one, with no end date shown');

SELECT pg_temp.sell(11, 'Open', '2026-08-01');
SELECT pg_temp.sell(11, 'Two weeks', '2026-09-08');
SELECT is(pg_temp.cover(11), 'package/20/Two weeks/2026-09-22/false', 'coverage: a dated package ending soon is no warning while undated lessons remain');
SELECT pg_temp.credit(11, 'Open', 0);
SELECT is(pg_temp.cover(11), 'package/10/Two weeks/2026-09-22/true', 'coverage: it is once the undated lessons are used up');

SELECT pg_temp.sell(11, 'Open private', '2026-09-01');
SELECT is(pg_temp.cover(11), 'package/10/Two weeks/2026-09-22/true', 'coverage: lessons for a category the child does not take never hide the warning');

SELECT pg_temp.credit(8, 'Dated', 2);
SELECT pg_temp.sell(8, 'Open private', '2026-09-01');
SELECT is(pg_temp.cover(8), 'package/2/Dated/2026-12-01/true', 'coverage: nor do they count towards how many are left');

SELECT pg_temp.sell(12, 'Two weeks', '2026-08-01');
SELECT is((SELECT count(*)::int FROM package_renewal_candidates() WHERE parent_id = pg_temp.par(12)), 0, 'PRECONDITION: a package that ended 31 days ago is past the renewal window');
UPDATE parent_packages SET status = 'cancelled' WHERE id = pg_temp.pkg(12, 'Two weeks');
SELECT pg_temp.sell(12, 'One lesson', '2026-07-01');
SELECT is((SELECT expired_days_ago FROM package_renewal_candidates() WHERE parent_id = pg_temp.par(12)), 6, 'PRECONDITION: one that ended 6 days ago is a renewal');
SELECT pg_temp.sell(12, 'Open', '2026-09-01');
SELECT is((SELECT count(*)::int FROM package_renewal_candidates() WHERE parent_id = pg_temp.par(12)), 0, 'renewal: holding an undated package with lessons ends that prompt');

SELECT pg_temp.sell(13, 'Own open', '2026-08-01');
SELECT is(suggest_package_start(pg_temp.par(13), pg_temp.prod('Own dated'), pg_temp.kid(13)), app_today(), 'next start: today when the child has no class to forecast from');
SELECT is((SELECT count(*)::int FROM package_renewal_candidates() WHERE student_id = pg_temp.kid(13)), 0, 'renewal: a child''s own undated package is not offered one');
SELECT pg_temp.credit(13, 'Own open', 1);
SELECT is((SELECT count(*)::int FROM package_renewal_candidates() WHERE student_id = pg_temp.kid(13)), 1, 'renewal: until it runs low, and then for that child');

SELECT pg_temp.credit(12, 'Open', 0);
SELECT is((SELECT count(*)::int FROM package_renewal_candidates() WHERE parent_id = pg_temp.par(12)), 1, 'renewal: and a used up one brings it back');

SELECT pg_temp.credit(13, 'Own open', 0);
SELECT pg_temp.sell(13, 'Dated', '2026-08-01');
UPDATE parent_packages SET confirmed_at = '2026-07-01 10:00+08' WHERE id = pg_temp.pkg(13, 'Own open');
SELECT pg_temp.credit(13, 'Dated', 1);
SELECT is((SELECT string_agg(coalesce(student_id::text, 'family') || '/' || original_product_id, ',') FROM package_renewal_candidates() WHERE parent_id = pg_temp.par(13)),
  'family/' || pg_temp.prod('Dated'), 'renewal: after a used up own package is replaced by a shared one, only the shared one is renewed');

SELECT pg_temp.sell(14, 'One lesson', '2026-07-01');
SELECT pg_temp.credit(14, 'One lesson', 0);
SELECT pg_temp.sell(14, 'Own open', '2026-09-01');
SELECT pg_temp.credit(14, 'Own open', 0);
SELECT is((SELECT string_agg(CASE WHEN student_id IS NULL THEN 'family/' || expired_days_ago ELSE 'child' END, ',' ORDER BY student_id NULLS FIRST)
             FROM package_renewal_candidates() WHERE parent_id = pg_temp.par(14)), 'family/6,child',
  'renewal: a child''s used up own package does not hide the family''s expired one');
UPDATE parent_packages SET status = 'cancelled' WHERE parent_id = pg_temp.par(14);

SELECT isnt(record_carried_over_package(pg_temp.par(14), pg_temp.prod('Open'), '2024-01-01', 3), NULL,
  'bring in: an undated package bought long ago is accepted');
SELECT is((SELECT start_date || '/' || coalesce(expires_on::text, 'none') || '/' || value_remaining FROM parent_packages WHERE id = pg_temp.pkg(14, 'Open')),
  '2026-09-15/none/90.00', 'bring in: with its remaining lessons and no end date');

INSERT INTO parent_packages (tenant_id, parent_id, product_id, status, start_date, student_id)
VALUES ('9f000000-0000-0000-0000-0000000000a0', pg_temp.par(15), pg_temp.prod('Own open'), 'active', '2026-08-01', pg_temp.kid(16));
SELECT pg_temp.mark(15, '2026-09-08', 'holiday');
SELECT lives_ok($$ SELECT reassign_package_child(pg_temp.pkg(15, 'Own open'), pg_temp.kid(15)) $$, 'change child: works on an undated package');
SELECT is(pg_temp.terms(15, 'Own open') || ' ' || pg_temp.ext(15, 'Own open'), 'none/0/0/0 0/0', 'change child: the new child''s holiday does not extend it');
UPDATE parent_packages SET status = 'cancelled' WHERE id = pg_temp.pkg(15, 'Own open');

SELECT pg_temp.mark(15, d::date, 'present') FROM unnest(ARRAY['2026-08-04','2026-08-11','2026-08-18','2026-08-25','2026-09-01']) d;
SELECT pg_temp.sell(15, 'Two weeks', '2026-08-01');
SELECT pg_temp.credit(15, 'Two weeks', 2);
CREATE FUNCTION pg_temp.page(p_after DATE, p_through DATE) RETURNS JSONB AS $$
  SELECT package_backlog_page(pg_temp.pkg(15, 'Two weeks'), p_after, p_through,
    '{"search":"","searchField":"all","filters":{},"sort":{"key":"session_date","dir":"asc"},"offset":0,"limit":50}') $$ LANGUAGE sql;
SELECT is(jsonb_array_length(pg_temp.page(NULL, NULL)->'rows'), 2, 'PRECONDITION: two earlier lessons were kept ad-hoc');
SELECT throws_ok($$ SELECT extend_package_to(pg_temp.pkg(15, 'Two weeks'), '2026-08-14', '2026-08-29', 'x') $$, 'PK003',
  'The end date is now 15 Aug 2026, so nothing was changed. Check the new end date before extending.', 'extend: refuses when the end date is not the one seen');
SELECT throws_ok($$ SELECT extend_package_to(pg_temp.pkg(15, 'Two weeks'), '2026-08-15', '2026-08-15', 'x') $$, '23514',
  'Extension must be between 1 and 365 days.', 'extend: refuses the same date');
SELECT throws_ok($$ SELECT extend_package_to(pg_temp.pkg(15, 'Two weeks'), '2026-08-15', '2027-08-16', 'x') $$, '23514',
  'Extension must be between 1 and 365 days.', 'extend: refuses over 365 days');
SELECT is(extend_package_to(pg_temp.pkg(15, 'Two weeks'), '2026-08-15', '2026-08-29', 'late start'), '2026-08-29'::date, 'extend: returns the saved end date');
SELECT is((SELECT delta_days || '/' || reason FROM package_extension_events WHERE parent_package_id = pg_temp.pkg(15, 'Two weeks')), '14/late start', 'extend: records it');
SELECT throws_ok($$ SELECT extend_package_to(pg_temp.pkg(15, 'Two weeks'), '2026-08-15', '2026-08-29', 'x') $$, 'PK003',
  'The end date is now 29 Aug 2026, so nothing was changed. Check the new end date before extending.', 'extend: a second admin who saw the old date cannot add to it');

CREATE TEMP TABLE shown AS SELECT pg_temp.page('2026-08-15', '2026-08-29') AS p;
SELECT is((SELECT jsonb_path_query_array(p, '$.rows[*].session_date') FROM shown), '["2026-08-18", "2026-08-25"]'::jsonb, 'preview: only the newly covered lessons');
SELECT ok((SELECT p->'summary' @> '{"total":2,"thisPackage":2,"adhoc":0}' FROM shown), 'preview: the older ones do not take the credits');
SELECT is(jsonb_array_length(pg_temp.page(NULL, NULL)->'rows'), 4, 'preview: without dates it lists every eligible lesson');
SELECT is(pg_temp.page(NULL, NULL) #- '{summary,fingerprint}', package_backlog_table(pg_temp.pkg(15, 'Two weeks'),
    '{"search":"","searchField":"all","filters":{},"sort":{"key":"session_date","dir":"asc"},"offset":0,"limit":50}'), 'preview: the same list Check marked lessons shows today');
SELECT is(extend_package_to(pg_temp.pkg(15, 'Two weeks'), '2026-08-29', '2026-09-05', ''), '2026-09-05'::date, 'the package is extended again while the question is open');
CREATE FUNCTION pg_temp.draw(p_print TEXT) RETURNS INTEGER AS $$
  SELECT draw_previewed_lessons(pg_temp.pkg(15, 'Two weeks'), '2026-08-15', '2026-08-29', p_print) $$ LANGUAGE sql;
SELECT throws_ok($$ SELECT pg_temp.draw(NULL) $$, 'PK004',
  'The lessons changed since you opened this list. Nothing was drawn. Check marked lessons again.', 'draw: refuses without the list that was shown');
SELECT throws_ok($$ UPDATE attendance SET status = 'absent' WHERE lesson_session_id = pg_temp.ses(15, '2026-08-25');
                    SELECT pg_temp.draw((SELECT p#>>'{summary,fingerprint}' FROM shown)) $$, 'PK004',
  'The lessons changed since you opened this list. Nothing was drawn. Check marked lessons again.', 'draw: refuses when a lesson changed');
SELECT throws_ok($$ SELECT pg_temp.credit(15, 'Two weeks', 1);
                    SELECT pg_temp.draw((SELECT p#>>'{summary,fingerprint}' FROM shown)) $$, 'PK004',
  'The lessons changed since you opened this list. Nothing was drawn. Check marked lessons again.', 'draw: refuses when a lesson would no longer be paid');
SELECT pg_temp.act_as('9f200000-0000-0000-0000-000000000015');
SELECT throws_ok($$ SELECT pg_temp.draw('x') $$, '42501', 'not authorised to change this package', 'draw: refuses the parent');
SELECT throws_ok($$ SELECT extend_package_to(pg_temp.pkg(15, 'Two weeks'), '2026-09-05', '2026-09-12') $$, '42501',
  'Not authorized to extend this package.', 'extend: refuses the parent');
SELECT throws_ok($$ SELECT extend_package_to(pg_temp.pkg(15, 'Two weeks'), '2026-01-01', '2026-09-12') $$, '42501',
  'Not authorized to extend this package.', 'extend: and does not tell them the real end date');
SELECT pg_temp.act_as('9f100000-0000-0000-0000-0000000000e1');
SELECT ok(has_admin_area('9f000000-0000-0000-0000-0000000000a0', 'packages', 'view') AND NOT has_admin_area('9f000000-0000-0000-0000-0000000000a0', 'packages', 'edit'),
  'PRECONDITION: this admin may only view packages');
SELECT is(jsonb_array_length(pg_temp.page('2026-08-15', '2026-08-29')->'rows'), 2, 'preview: a view-only admin can read it');
SELECT throws_ok($$ SELECT pg_temp.draw((SELECT p#>>'{summary,fingerprint}' FROM shown)) $$, '42501', 'not authorised to change this package', 'draw: refuses a view-only admin');
SELECT throws_ok($$ SELECT extend_package_to(pg_temp.pkg(15, 'Two weeks'), '2026-09-05', '2026-09-12') $$, '42501',
  'Not authorized to extend this package.', 'extend: refuses a view-only admin');
SELECT pg_temp.act_as('9f100000-0000-0000-0000-0000000000b1');
SELECT throws_ok($$ SELECT pg_temp.page(NULL, NULL) $$, '42501', 'insufficient_privilege', 'preview: refuses another business');
SELECT throws_ok($$ SELECT pg_temp.draw('x') $$, '42501', 'not authorised to change this package', 'draw: refuses another business');
SELECT pg_temp.act_as('9f100000-0000-0000-0000-0000000000a1');
SELECT throws_ok($$ CREATE OR REPLACE FUNCTION package_draw_for(p_session uuid, p_student uuid) RETURNS uuid LANGUAGE sql AS 'SELECT NULL::uuid';
                    SELECT pg_temp.draw((SELECT p#>>'{summary,fingerprint}' FROM shown)) $$, 'PK004',
  'The lessons changed since you opened this list. Nothing was drawn. Check marked lessons again.', 'draw: refuses if a lesson would not be paid by the package shown');
SELECT throws_ok($$ DO $d$ BEGIN EXECUTE replace(pg_get_functiondef('package_backlog_lessons(uuid)'::regprocedure), 'AND a.status IN (''present'', ''trial_paid'')', ''); END $d$;
                    UPDATE attendance SET status = 'absent' WHERE lesson_session_id = pg_temp.ses(15, '2026-08-18');
                    SELECT pg_temp.draw(pg_temp.page('2026-08-15', '2026-08-29')#>>'{summary,fingerprint}') $$, 'PK004',
  'The lessons changed since you opened this list. Nothing was drawn. Check marked lessons again.', 'draw: never pays for a lesson that is no longer marked present, even if it is on the list');
SELECT is(pg_temp.draw((SELECT p#>>'{summary,fingerprint}' FROM shown)), 2, 'draw: draws exactly what was shown');
SELECT is((SELECT count(*)::int FROM attendance a CROSS JOIN LATERAL pg_get_multixact_members(a.xmax) m
            WHERE a.student_id = pg_temp.kid(15) AND m.xid = pg_current_xact_id()::xid AND m.mode = 'fornokeyupd'
             AND a.lesson_session_id IN (pg_temp.ses(15, '2026-08-18'), pg_temp.ses(15, '2026-08-25'))), 2,
  'draw: holds those lessons'' attendance, so a correction or an invoice waits for it');
SELECT is((SELECT string_agg(pg_temp.paid(15, d::date), ',' ORDER BY d) FROM unnest(ARRAY['2026-08-04','2026-08-11','2026-08-18','2026-08-25','2026-09-01']) d),
  'ad-hoc,ad-hoc,Two weeks,Two weeks,ad-hoc', 'draw: lessons before and after those dates stay ad-hoc');
SELECT ok(bool_and(has_function_privilege('authenticated', f, 'EXECUTE') AND NOT has_function_privilege('anon', f, 'EXECUTE')),
  'the three new functions are callable by signed-in users only')
  FROM unnest(ARRAY['public.package_backlog_page(uuid,date,date,jsonb,text)','public.draw_previewed_lessons(uuid,date,date,text)','public.extend_package_to(uuid,date,date,text)']) f;

SELECT is((SELECT string_agg(p.oid::regprocedure::text, ', ') FROM pg_proc p CROSS JOIN unnest(ARRAY['anon','authenticated','service_role']) who
            WHERE p.pronamespace = 'admin_tables'::regnamespace AND p.proname LIKE 'backlog%' AND has_function_privilege(who, p.oid, 'EXECUTE')), NULL,
  'nobody can call the preview helpers directly');

CREATE FUNCTION pg_temp.q(p_field TEXT, p_sort TEXT, p_dir TEXT, p_filters JSONB DEFAULT '{}') RETURNS JSONB AS $$
  SELECT jsonb_build_object('search', '', 'searchField', p_field, 'filters', p_filters, 'sort', jsonb_build_object('key', p_sort, 'dir', p_dir), 'offset', 0, 'limit', 1000) $$ LANGUAGE sql;
GRANT EXECUTE ON FUNCTION pg_temp.q(TEXT, TEXT, TEXT, JSONB), pg_temp.kid(INT) TO authenticated;
SET LOCAL ROLE authenticated;
SELECT is((SELECT array_agg(r->>'name' ORDER BY r->>'name') FROM jsonb_array_elements(package_product_table(pg_temp.q('name', 'validity_weeks', 'desc'))->'rows') WITH ORDINALITY x(r, n) WHERE n > 4),
  ARRAY['Open', 'Open private', 'Own open'], 'products: undated ones sort last, never by their placeholder weeks');
SELECT ok(package_product_table(pg_temp.q('name', 'name', 'asc'), 'validity_weeks')->'rows' @> '[{"value":"no_expiry","label":"No end date"}]',
  'products: No end date is a filter choice');
SELECT ok((SELECT bool_and((r->>'no_expiry')::boolean) AND count(*) = 3 FROM jsonb_array_elements(
    package_product_table(pg_temp.q('name', 'name', 'asc', '{"validity_weeks":["no_expiry"]}'))->'rows') r), 'products: and it finds only those');
SELECT ok(package_purchase_table(pg_temp.q('all', 'expires_on', 'asc'), 'held', 'expires_on')->'rows' @> '[{"value":"no_expiry","label":"No end date"}]',
  'purchases: No end date is a filter choice');
SELECT ok((SELECT bool_and((r->>'no_expiry')::boolean AND r->>'expires_on' IS NULL) AND count(*) > 5 FROM jsonb_array_elements(
    package_purchase_table(pg_temp.q('all', 'expires_on', 'asc', '{"expires_on":["no_expiry"]}'), 'held')->'rows') r), 'purchases: and it finds only those');
SELECT is((SELECT r->>'lessons_remaining' FROM jsonb_array_elements(parent_table(pg_temp.q('all', 'full_name', 'asc'))->'rows') r WHERE r->>'full_name' = 'NR Parent 10'),
  '2', 'parents: undated lessons count in the family''s balance');
SELECT is((SELECT array_agg(r->>'full_name' ORDER BY r->>'full_name') FROM jsonb_array_elements(student_table_choices(
    pg_temp.q('student', 'full_name', 'asc', '{"expires":["no_expiry"]}') || '{"statusFilter":"All","lowOnly":true,"unclaimedOnly":false}', NULL)->'rows') r),
  ARRAY['NR Kid 05', 'NR Kid 10', 'NR Kid 12'], 'students: filtering by No end date and running low finds the right children');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;

BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(306);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

CREATE FUNCTION pg_temp.sid(n integer) RETURNS uuid LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT ('17000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid
$$;

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  (pg_temp.sid(1), 'tap-same-a', 'TAP Same A', 'SWIM-TA17'),
  (pg_temp.sid(2), 'tap-same-b', 'TAP Same B', 'SWIM-TB17'),
  (pg_temp.sid(3), 'tap-same-s', 'TAP Same S', 'SWIM-TS17');

CREATE TEMP TABLE people (n integer PRIMARY KEY, label text, kind text, school integer, children text, places text);
INSERT INTO people VALUES
  (10, 'platform admin',            'platform_admin', NULL, 'a1 a2 a3 a4 a5 a6 a7 a8 a9 aa b1 b2 s1 s2', 'A1:a1 A1:a2 A2:a3 A3:a7 A4:a8 B1:b1 B1:b2 S1:s1 S1:s2'),
  (11, 'owner',                     'tenant_admin', 1, 'a1 a2 a3 a4 a5 a6 a7 a8 a9 aa', 'A1:a1 A1:a2 A2:a3 A3:a7 A4:a8'),
  (12, 'admin, Operations view',    'tenant_admin', 1, 'a1 a2 a3 a4 a5 a6 a7 a8 a9 aa', 'A1:a1 A1:a2 A2:a3 A3:a7 A4:a8'),
  (13, 'admin, Operations edit',    'tenant_admin', 1, 'a1 a2 a3 a4 a5 a6 a7 a8 a9 aa', 'A1:a1 A1:a2 A2:a3 A3:a7 A4:a8'),
  (14, 'admin, no Operations',      'tenant_admin', 1, '', ''),
  (15, 'disabled admin',            'tenant_admin', 1, '', ''),
  (16, 'admin who coaches',         'tenant_admin', 1, 'a7', 'A3:a7'),
  (20, 'main coach',                'coach', 1, 'a1 a2 a9 aa', 'A1:a1 A1:a2'),
  (21, 'substitute',                'coach', 1, 'a1 a2 a9 aa', 'A1:a1 A1:a2'),
  (22, 'shadow coach',              'coach', 1, 'a1 a2 a9 aa', 'A1:a1 A1:a2'),
  (23, 'shadow coach, ended',       'coach', 1, '', ''),
  (24, 'shadow coach, not started, also a parent', 'coach', 1, 'a2 a8', 'A1:a2 A4:a8'),
  (25, 'coach with guests',         'coach', 1, 'a3 a4 a5', 'A2:a3'),
  (26, 'disabled coach',            'coach', 1, '', ''),
  (30, 'parent in two schools',     'parent', NULL, 'a1 b1', 'A1:a1 B1:b1'),
  (31, 'parent who added a child',  'parent', NULL, 'a6', ''),
  (32, 'parent with no child',      'parent', NULL, '', ''),
  (33, 'parent, one school suspended', 'parent', NULL, 'a7', 'A3:a7'),
  (40, 'owner of the other school', 'tenant_admin', 2, 'b1 b2', 'B1:b1 B1:b2'),
  (41, 'coach of the other school', 'coach', 2, 'b1 b2', 'B1:b1 B1:b2'),
  (50, 'suspended owner',           'tenant_admin', 3, '', ''),
  (51, 'suspended coach',           'coach', 3, '', ''),
  (52, 'parent, suspended school',  'parent', NULL, '', ''),
  (98, 'signed out',                NULL, NULL, '', ''),
  (99, 'no account',                NULL, NULL, '', '');

CREATE FUNCTION pg_temp.make_user(n integer, role_name text DEFAULT NULL) RETURNS void LANGUAGE sql AS $$
  INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change)
  SELECT '00000000-0000-0000-0000-000000000000', pg_temp.sid(p.n), 'authenticated', 'authenticated',
    'tap-same-' || p.n || '@test.local', crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
    jsonb_strip_nulls(jsonb_build_object('full_name', p.label, 'role', p.kind, 'tenant_id', pg_temp.sid(p.school),
      'admin_role_id', (SELECT id FROM tenant_roles WHERE tenant_id = pg_temp.sid(p.school) AND name = role_name))),
    app_now(), app_now(), '', '', '', ''
  FROM people p WHERE p.n = make_user.n
$$;

SELECT pg_temp.make_user(n) FROM people WHERE kind IS NOT NULL AND n NOT IN (12, 13, 14, 15, 16) ORDER BY n;
SELECT set_config('request.jwt.claims', json_build_object('sub', pg_temp.sid(11), 'role', 'authenticated')::text, true);
SELECT create_role(label, jsonb_build_object('operations', ops, 'packages', 'none', 'profile', 'none', 'admins', 'none',
  'pricing', 'none', 'billing', 'none', 'wages', 'none', 'accounting', 'none'))
FROM (VALUES ('Same none', 'none'), ('Same view', 'view'), ('Same edit', 'edit')) AS r(label, ops);
SELECT pg_temp.make_user(12, 'Same view'), pg_temp.make_user(13, 'Same edit'), pg_temp.make_user(14, 'Same none'),
  pg_temp.make_user(15, 'Same edit'), pg_temp.make_user(16, 'Same none');
SELECT set_config('request.jwt.claims', '', true);

INSERT INTO class_categories (id, tenant_id, name) SELECT pg_temp.sid(60 + s), pg_temp.sid(s), 'TAP Same' FROM generate_series(1, 3) s;
INSERT INTO locations (id, tenant_id, name) SELECT pg_temp.sid(70 + s), pg_temp.sid(s), 'TAP Same' FROM generate_series(1, 3) s;

SET LOCAL session_replication_role = replica;
INSERT INTO coaches (id, profile_id, tenant_id)
SELECT gen_random_uuid(), pg_temp.sid(16), pg_temp.sid(1)
WHERE NOT EXISTS (SELECT 1 FROM coaches WHERE profile_id = pg_temp.sid(16));
CREATE FUNCTION pg_temp.coach(n integer) RETURNS uuid LANGUAGE sql AS $$ SELECT id FROM coaches WHERE profile_id = pg_temp.sid(n) $$;
CREATE FUNCTION pg_temp.parent(n integer) RETURNS uuid LANGUAGE sql AS $$ SELECT id FROM parents WHERE profile_id = pg_temp.sid(n) $$;

INSERT INTO students (id, tenant_id, full_name, assignment_status, is_active, created_by)
SELECT pg_temp.sid(v.n), pg_temp.sid(v.school), v.name, 'assigned', true, pg_temp.sid(v.by)
FROM (VALUES (101, 1, 'a1', NULL), (102, 1, 'a2', NULL), (103, 1, 'a3', NULL), (104, 1, 'a4', NULL), (105, 1, 'a5', NULL),
  (106, 1, 'a6', 31), (107, 1, 'a7', NULL), (108, 1, 'a8', NULL), (109, 1, 'a9', NULL), (110, 1, 'aa', NULL), (111, 2, 'b1', NULL), (112, 2, 'b2', NULL),
  (121, 3, 's1', 52), (122, 3, 's2', NULL)) AS v(n, school, name, by);

INSERT INTO classes (id, tenant_id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT pg_temp.sid(v.n), pg_temp.sid(v.school), pg_temp.coach(v.coach), v.title, 'monday', '09:00', '10:00',
  pg_temp.sid(70 + v.school), 30, pg_temp.sid(60 + v.school)
FROM (VALUES (201, 1, 20, 'A1'), (202, 1, 25, 'A2'), (203, 1, 16, 'A3'), (204, 1, 26, 'A4'), (205, 1, 20, 'A5'),
  (211, 2, 41, 'B1'), (221, 3, 51, 'S1')) AS v(n, school, coach, title);

INSERT INTO student_class_enrolments (student_id, class_id, is_active, unenrolled_at)
SELECT pg_temp.sid(v.child), pg_temp.sid(v.class), v.active, CASE WHEN NOT v.active THEN app_now() END
FROM (VALUES (101, 201, true), (102, 201, false), (103, 202, true), (107, 203, true), (108, 204, true),
  (111, 211, true), (112, 211, false), (121, 221, true), (122, 221, true)) AS v(child, class, active);

INSERT INTO parents (profile_id) SELECT pg_temp.sid(24) WHERE NOT EXISTS (SELECT 1 FROM parents WHERE profile_id = pg_temp.sid(24));
INSERT INTO parent_students (parent_id, student_id) VALUES
  (pg_temp.parent(33), pg_temp.sid(107)), (pg_temp.parent(33), pg_temp.sid(122)), (pg_temp.parent(24), pg_temp.sid(108)), (pg_temp.parent(24), pg_temp.sid(102)),
  (pg_temp.parent(30), pg_temp.sid(101)), (pg_temp.parent(30), pg_temp.sid(111)), (pg_temp.parent(52), pg_temp.sid(121));
INSERT INTO trial_bookings (tenant_id, student_id, class_id, session_date, category_id, booked_by, cancelled_at, cancelled_by)
VALUES (pg_temp.sid(1), pg_temp.sid(110), pg_temp.sid(201), '2026-09-14', pg_temp.sid(61), pg_temp.sid(11), app_now(), pg_temp.sid(11)),
  (pg_temp.sid(1), pg_temp.sid(104), pg_temp.sid(202), '2026-09-14', pg_temp.sid(61), pg_temp.sid(11), NULL, NULL);
INSERT INTO makeup_bookings (tenant_id, student_id, class_id, session_date, category_id, home_class_id, booked_by)
VALUES (pg_temp.sid(1), pg_temp.sid(109), pg_temp.sid(201), '2026-09-14', pg_temp.sid(61), pg_temp.sid(204), pg_temp.sid(11)),
  (pg_temp.sid(1), pg_temp.sid(105), pg_temp.sid(202), '2026-09-14', pg_temp.sid(61), pg_temp.sid(204), pg_temp.sid(11));
INSERT INTO lesson_sessions (id, class_id, session_date, start_time, end_time)
VALUES (pg_temp.sid(301), pg_temp.sid(201), '2026-09-14', '09:00', '10:00');
INSERT INTO session_coaches (tenant_id, lesson_session_id, coach_id) VALUES (pg_temp.sid(1), pg_temp.sid(301), pg_temp.coach(21));
INSERT INTO class_shadow_coaches (tenant_id, class_id, coach_id, effective_from, effective_to) VALUES
  (pg_temp.sid(1), pg_temp.sid(201), pg_temp.coach(22), '2026-09-15', '2026-09-15'),
  (pg_temp.sid(1), pg_temp.sid(201), pg_temp.coach(23), '2026-09-01', '2026-09-14'),
  (pg_temp.sid(1), pg_temp.sid(201), pg_temp.coach(24), '2026-09-16', NULL);
INSERT INTO parent_tenants (parent_id, tenant_id) VALUES (pg_temp.parent(30), pg_temp.sid(1)), (pg_temp.parent(30), pg_temp.sid(2)),
  (pg_temp.parent(32), pg_temp.sid(1)), (pg_temp.parent(52), pg_temp.sid(3));
UPDATE tenants SET owner_profile_id = pg_temp.sid(id_n) FROM (VALUES (1, 11), (2, 40), (3, 50)) v(s, id_n) WHERE id = pg_temp.sid(v.s);
UPDATE profiles SET admin_disabled_at = app_now() WHERE id = pg_temp.sid(15);
UPDATE coaches SET disabled_at = app_now() WHERE profile_id = pg_temp.sid(26);
UPDATE tenants SET suspended_at = app_now() WHERE id = pg_temp.sid(3);
SET LOCAL session_replication_role = origin;

CREATE TEMP TABLE seen (n integer, what text, new_rule text, old_rule text);
GRANT ALL ON people, seen TO authenticated;
GRANT EXECUTE ON FUNCTION pg_temp.sid(integer) TO authenticated;

DO $$
DECLARE p record; child text; place text; old_child text; old_place text; old_edit text; edited text; added text; old_add text; c record; new_id uuid; saved text; moved text; removed text; old_parents text; old_links text; old_profiles text; new_parents text; new_links text; new_profiles text;
BEGIN
  FOR p IN SELECT * FROM people ORDER BY n LOOP
    PERFORM set_config('request.jwt.claims', CASE WHEN p.n = 98 THEN '{"role":"authenticated"}'
      ELSE json_build_object('sub', pg_temp.sid(p.n), 'role', 'authenticated')::text END, true);

    SELECT COALESCE(string_agg(full_name, ' ' ORDER BY full_name), '') INTO old_child FROM students s
     WHERE s.id::text LIKE '17000000-%' AND (is_platform_admin() OR (s.created_by = auth.uid() AND NOT tenant_suspended(s.tenant_id))
       OR parent_owns_student(s.id) OR has_admin_area(s.tenant_id, 'operations', 'view')
       OR coach_serves_student(s.id) OR coach_rostered_with_student(s.id) OR coach_taught_student(s.id));
    SELECT COALESCE(string_agg(c2.title || ':' || s.full_name, ' ' ORDER BY c2.title, s.full_name), ''),
           COALESCE(string_agg(c2.title || ':' || s.full_name, ' ' ORDER BY c2.title, s.full_name)
             FILTER (WHERE is_platform_admin() OR has_admin_area(class_tenant(e.class_id), 'operations', 'edit')), '')
      INTO old_place, old_edit
      FROM student_class_enrolments e JOIN students s ON s.id = e.student_id JOIN classes c2 ON c2.id = e.class_id
     WHERE e.class_id::text LIKE '17000000-%' AND (is_platform_admin() OR parent_owns_student(e.student_id) OR coach_owns_class(e.class_id)
       OR coach_rostered_in_class(e.class_id) OR has_admin_area(class_tenant(e.class_id), 'operations', 'view'));
    SELECT COALESCE(string_agg(c2.title, ' ' ORDER BY c2.title), '') INTO old_add FROM classes c2
     WHERE c2.title IN ('A5', 'B1', 'S1') AND c2.id::text LIKE '17000000-%'
       AND (is_platform_admin() OR has_admin_area(class_tenant(c2.id), 'operations', 'edit'));

    SELECT COALESCE(string_agg(f.profile_id::text, ' ' ORDER BY f.profile_id), '') INTO old_parents FROM parents f
     WHERE f.profile_id::text LIKE '17000000-%' AND (f.profile_id = auth.uid() OR is_platform_admin() OR tenant_serves_parent(f.id) OR tenant_admin_has_member(f.id));
    SELECT COALESCE(string_agg(l.parent_id || ':' || l.student_id, ' ' ORDER BY l.parent_id, l.student_id), '') INTO old_links FROM parent_students l
     WHERE l.student_id::text LIKE '17000000-%' AND ((l.parent_id = current_parent_id() AND parent_owns_student(l.student_id))
       OR is_platform_admin() OR tenant_serves_parent(l.parent_id) OR coach_serves_parent(l.parent_id));
    SELECT COALESCE(string_agg(f.id::text, ' ' ORDER BY f.id), '') INTO old_profiles FROM profiles f
     WHERE f.id::text LIKE '17000000-%' AND (f.id = auth.uid() OR is_platform_admin() OR f.tenant_id = current_tenant_id() OR (f.tenant_id IS NOT NULL AND parent_in_tenant(f.tenant_id))
       OR EXISTS (SELECT 1 FROM parents g WHERE g.profile_id = f.id AND (tenant_serves_parent(g.id) OR tenant_admin_has_member(g.id))));

    CREATE TEMP TABLE got (id uuid, class_id uuid, kind text);
    GRANT ALL ON got TO authenticated;
    SET LOCAL ROLE authenticated;
    INSERT INTO got SELECT id, NULL, 'child' FROM students WHERE id::text LIKE '17000000-%';
    INSERT INTO got SELECT student_id, class_id, 'place' FROM student_class_enrolments WHERE class_id::text LIKE '17000000-%';
    SELECT COALESCE(string_agg(f.profile_id::text, ' ' ORDER BY f.profile_id), '') INTO new_parents FROM parents f WHERE f.profile_id::text LIKE '17000000-%';
    SELECT COALESCE(string_agg(l.parent_id || ':' || l.student_id, ' ' ORDER BY l.parent_id, l.student_id), '') INTO new_links FROM parent_students l WHERE l.student_id::text LIKE '17000000-%';
    SELECT COALESCE(string_agg(f.id::text, ' ' ORDER BY f.id), '') INTO new_profiles FROM profiles f WHERE f.id::text LIKE '17000000-%';
    RESET ROLE;

    edited := ''; added := '';
    SET LOCAL session_replication_role = replica;
    BEGIN
      SET LOCAL ROLE authenticated;
      WITH u AS (UPDATE student_class_enrolments SET enrolled_at = enrolled_at WHERE class_id::text LIKE '17000000-%' RETURNING student_id, class_id)
      INSERT INTO got SELECT student_id, class_id, 'edit' FROM u;
      RESET ROLE;
      SELECT COALESCE(string_agg(c2.title || ':' || s.full_name, ' ' ORDER BY c2.title, s.full_name), '') INTO edited
        FROM got g JOIN students s ON s.id = g.id JOIN classes c2 ON c2.id = g.class_id WHERE g.kind = 'edit';
      RAISE EXCEPTION 'undo' USING ERRCODE = 'P0999';
    EXCEPTION WHEN SQLSTATE 'P0999' THEN NULL;
    END;
    saved := '';
    FOR c IN SELECT id, title, CASE title WHEN 'B1' THEN 101 WHEN 'S1' THEN 101 ELSE 103 END AS child, read_back FROM classes CROSS JOIN (VALUES (true), (false)) AS v(read_back)
              WHERE title IN ('A5', 'B1', 'S1') AND id::text LIKE '17000000-%' ORDER BY title LOOP
      BEGIN
        SET LOCAL ROLE authenticated;
        IF c.read_back THEN
          INSERT INTO student_class_enrolments (student_id, class_id) VALUES (pg_temp.sid(c.child), c.id) RETURNING id INTO new_id;
        ELSE
          INSERT INTO student_class_enrolments (student_id, class_id) VALUES (pg_temp.sid(c.child), c.id);
        END IF;
        RAISE EXCEPTION 'undo' USING ERRCODE = 'P0999';
      EXCEPTION WHEN SQLSTATE 'P0999' THEN
          IF c.read_back THEN saved := trim(saved || ' ' || c.title); ELSE added := trim(added || ' ' || c.title); END IF;
        WHEN insufficient_privilege THEN NULL;
      END;
      RESET ROLE;
    END LOOP;
    moved := '';
    BEGIN
      SET LOCAL ROLE authenticated;
      UPDATE student_class_enrolments SET class_id = pg_temp.sid(211) WHERE class_id = pg_temp.sid(202);
      IF FOUND THEN moved := 'moved'; END IF;
      RAISE EXCEPTION 'undo' USING ERRCODE = 'P0999';
    EXCEPTION WHEN SQLSTATE 'P0999' THEN NULL; WHEN insufficient_privilege THEN moved := 'refused';
    END;
    RESET ROLE;
    removed := '';
    BEGIN
      SET LOCAL ROLE authenticated;
      WITH gone AS (DELETE FROM student_class_enrolments WHERE class_id::text LIKE '17000000-%' RETURNING student_id, class_id)
      INSERT INTO got SELECT student_id, class_id, 'gone' FROM gone;
      RESET ROLE;
      SELECT COALESCE(string_agg(c2.title || ':' || s.full_name, ' ' ORDER BY c2.title, s.full_name), '') INTO removed
        FROM got g JOIN students s ON s.id = g.id JOIN classes c2 ON c2.id = g.class_id WHERE g.kind = 'gone';
      RAISE EXCEPTION 'undo' USING ERRCODE = 'P0999';
    EXCEPTION WHEN SQLSTATE 'P0999' THEN NULL;
    END;
    SET LOCAL session_replication_role = origin;

    SELECT COALESCE(string_agg(s.full_name, ' ' ORDER BY s.full_name), '') INTO child FROM got g JOIN students s ON s.id = g.id WHERE g.kind = 'child';
    SELECT COALESCE(string_agg(c2.title || ':' || s.full_name, ' ' ORDER BY c2.title, s.full_name), '') INTO place
      FROM got g JOIN students s ON s.id = g.id JOIN classes c2 ON c2.id = g.class_id WHERE g.kind = 'place';
    INSERT INTO seen VALUES (p.n, 'children', child, old_child), (p.n, 'places', place, old_place),
      (p.n, 'edit', edited, old_edit), (p.n, 'add', added, old_add), (p.n, 'save', saved, old_add), (p.n, 'remove', removed, old_edit),
      (p.n, 'move', moved, CASE WHEN p.n = 10 THEN 'moved' WHEN old_edit LIKE '%A2:a3%' THEN 'refused' ELSE '' END),
      (p.n, 'parents', new_parents, old_parents), (p.n, 'links', new_links, old_links), (p.n, 'profiles', new_profiles, old_profiles);
    DROP TABLE got;
  END LOOP;
END $$;
SELECT set_config('request.jwt.claims', '', true);

SELECT is(s.new_rule, CASE s.what WHEN 'children' THEN p.children ELSE p.places END,
  p.label || ': sees exactly the expected ' || CASE s.what WHEN 'children' THEN 'children' ELSE 'class places' END)
FROM seen s JOIN people p USING (n) WHERE s.what IN ('children', 'places') ORDER BY n, what;

SELECT is(s.new_rule, s.old_rule, p.label || ': ' ||
  CASE s.what WHEN 'edit' THEN 'can change' WHEN 'add' THEN 'can add to' WHEN 'save' THEN 'can add and read back' WHEN 'remove' THEN 'can remove' WHEN 'move' THEN 'can move to another school' ELSE 'sees' END || ' the same as under the old per-row rules (' || s.what || ')')
FROM seen s JOIN people p USING (n) ORDER BY n, what;

SELECT is((SELECT string_agg(p.label || '=' || s.new_rule, ', ' ORDER BY n) FROM seen s JOIN people p USING (n) WHERE s.what = 'add' AND s.new_rule <> ''),
  'platform admin=A5 B1 S1, owner=A5, admin, Operations edit=A5, owner of the other school=B1',
  'only these people can put a child in a class, and only in their own school');

SELECT is((SELECT string_agg(p.label || '=' || (length(s.new_rule) - length(replace(s.new_rule, '17000000-', ''))) / 9, ', ' ORDER BY n)
    FROM seen s JOIN people p USING (n) WHERE s.what = 'parents' AND s.new_rule <> ''),
  'platform admin=6, owner=4, admin, Operations view=4, admin, Operations edit=4, admin, no Operations=3, disabled admin=3, admin who coaches=3, '
  'main coach=3, substitute=3, shadow coach=3, shadow coach, ended=3, shadow coach, not started, also a parent=3, coach with guests=3, disabled coach=3, '
  'parent in two schools=1, parent who added a child=1, parent with no child=1, parent, one school suspended=1, owner of the other school=1, '
  'coach of the other school=1, suspended owner=2, suspended coach=2, parent, suspended school=1',
  'how many families each person can read, so that an empty comparison can never pass');

SELECT set_config('request.jwt.claims', json_build_object('sub', pg_temp.sid(20), 'role', 'authenticated')::text, true);
SELECT is((SELECT array_agg(x) FROM my_coached_parent_ids() x), ARRAY[pg_temp.parent(30)], 'a coach''s families come from active places in their own classes');
SELECT is((SELECT string_agg(DISTINCT p.policyname || ' ' || c.fn[1], ', ') FROM pg_policies p
    CROSS JOIN LATERAL regexp_matches(regexp_replace(p.qual || COALESCE(p.with_check, ''), '\(\s*SELECT [a-z_.]+\((current_tenant_id\(\)(, ''[a-z]+''::[a-z_]+)+)?\) AS [a-z_]+\)', '', 'g'), '([a-z_.]+)\(', 'g') c(fn)
    WHERE p.schemaname = 'public' AND p.policyname IN ('students_select', 'enrolments_select', 'enrolments_write', 'parent_students_select', 'parents_select')
      AND c.fn[1] NOT IN ('class_tenant', 'tenant_suspended')),
  NULL, 'who the person is gets worked out once per request; only the school of a class and a suspended school are looked up per row');
SELECT is((SELECT count(*)::int FROM pg_policies WHERE schemaname = 'public'
    AND policyname IN ('students_select', 'enrolments_select', 'enrolments_write', 'parent_students_select', 'parents_select')), 5, 'all five rules are there');

SELECT * FROM finish();
ROLLBACK;

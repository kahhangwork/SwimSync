
BEGIN;
SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(153);
SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');

INSERT INTO tenants (id, slug, display_name, join_code) VALUES
  ('5e100000-0000-0000-0000-000000000001','prog-a','PROG A','SWIM-PRGA'),
  ('5e100000-0000-0000-0000-000000000002','prog-b','PROG B','SWIM-PRGB');
INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at,
  updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
SELECT '00000000-0000-0000-0000-000000000000', ('5e200000-0000-0000-0000-0000000000' || v.id)::uuid, 'authenticated','authenticated', v.who || '@test.local',
       crypt('x', gen_salt('bf')), app_now(), '{"provider":"email"}',
       jsonb_build_object('full_name', 'PROG ' || v.who, 'role', v.role) || CASE WHEN v.role = 'parent' THEN '{}'::jsonb ELSE jsonb_build_object('tenant_id', '5e100000-0000-0000-0000-00000000000' || v.school) END
         || CASE WHEN v.who = 'both' THEN '{"is_coach":true}'::jsonb ELSE '{}'::jsonb END,
       app_now(), app_now(), '', '', '', ''
  FROM (VALUES ('a1','admin','tenant_admin',1), ('a3','viewer','tenant_admin',1), ('a2','both','tenant_admin',1), ('b1','otheradmin','tenant_admin',2),
               ('c1','lee','coach',1), ('c2','tan','coach',1), ('c3','other','coach',2),
               ('d1','mum','parent',0), ('d2','stranger','parent',0), ('f1','platform','parent',0)) v(id, who, role, school);
UPDATE profiles SET role = 'platform_admin', tenant_id = NULL WHERE id = '5e200000-0000-0000-0000-0000000000f1';
INSERT INTO tenant_roles (id, tenant_id, name) VALUES ('5ea00000-0000-0000-0000-000000000001', '5e100000-0000-0000-0000-000000000001', 'PROG Viewer');
INSERT INTO tenant_role_permissions (role_id, area, level) SELECT '5ea00000-0000-0000-0000-000000000001', a, 'view'::admin_level FROM unnest(enum_range(NULL::admin_area)) a;
UPDATE profiles SET admin_role_id = '5ea00000-0000-0000-0000-000000000001' WHERE id = '5e200000-0000-0000-0000-0000000000a3';
UPDATE tenants SET owner_profile_id = '5e200000-0000-0000-0000-0000000000a1' WHERE id = '5e100000-0000-0000-0000-000000000001';

CREATE FUNCTION pg_temp.kid(n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('5e500000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
CREATE FUNCTION pg_temp.key(n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('5e700000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
CREATE FUNCTION pg_temp.upd(n int) RETURNS uuid LANGUAGE sql AS $$
  SELECT md5((SELECT pg_temp.kid(v.kid)::text || '5e200000-0000-0000-0000-0000000000' || v.who
    FROM (VALUES (1, 1, 'c1'), (2, 2, 'c1'), (3, 16, 'a2'), (4, 13, 'c2'), (5, 3, 'c2'), (10, 6, 'c1'), (11, 7, 'c1')) v(n, kid, who) WHERE v.n = upd.n) || pg_temp.key(n)::text)::uuid $$;
CREATE FUNCTION pg_temp.be(p_who text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', '{"sub":"5e200000-0000-0000-0000-0000000000' || p_who || '","role":"authenticated"}', true) $$;
CREATE FUNCTION pg_temp.try(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v text;
BEGIN
  EXECUTE p_sql INTO v;
  RETURN 'ok ' || COALESCE(v, '');
EXCEPTION WHEN OTHERS THEN RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
CREATE FUNCTION pg_temp.seen(p_kid int) RETURNS text LANGUAGE sql AS $$
  SELECT COALESCE(string_agg(to_char(happened_on, 'DD/MM') || ' ' || kind || ' ' || COALESCE(words, level_move || ' ' || COALESCE(from_level, '-') || '>' || COALESCE(to_level, '-'),
    (SELECT string_agg((c->>'skill') || ' ' || COALESCE(c->>'from', '-') || '>' || COALESCE(c->>'to', '-'), '+') FROM jsonb_array_elements(grade_changes) c)), ', '), '')
    FROM public.student_timeline(pg_temp.kid(p_kid)) $$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA pg_temp TO authenticated;

INSERT INTO tenant_levels (id, tenant_id, label, sort_order) VALUES
  ('5e300000-0000-0000-0000-000000000001','5e100000-0000-0000-0000-000000000001','Seahorse', 1),
  ('5e300000-0000-0000-0000-000000000002','5e100000-0000-0000-0000-000000000001','Dolphin', 2);
INSERT INTO tenant_level_skills (id, level_id, label, sort_order) VALUES
  ('5e400000-0000-0000-0000-000000000001','5e300000-0000-0000-0000-000000000001','Glide', 1),
  ('5e400000-0000-0000-0000-000000000002','5e300000-0000-0000-0000-000000000001','Kick', 2);
INSERT INTO class_categories (id, tenant_id, name) VALUES ('5ec00000-0000-0000-0000-000000000001','5e100000-0000-0000-0000-000000000001','PROG Group'),
  ('5ec00000-0000-0000-0000-000000000002','5e100000-0000-0000-0000-000000000002','PROG Group');
INSERT INTO locations (id, tenant_id, name) VALUES ('5ed00000-0000-0000-0000-000000000001','5e100000-0000-0000-0000-000000000001','PROG Pool'),
  ('5ed00000-0000-0000-0000-000000000002','5e100000-0000-0000-0000-000000000002','PROG Pool');
INSERT INTO classes (id, coach_id, title, day_of_week, start_time, end_time, location_id, price_per_lesson, category_id)
SELECT ('5ef00000-0000-0000-0000-00000000000' || v.n)::uuid, co.id, 'PROG ' || v.n, (ARRAY['monday','tuesday','wednesday','thursday'])[v.n]::day_of_week, '16:00', '17:00',
       ('5ed00000-0000-0000-0000-00000000000' || v.school)::uuid, 40, ('5ec00000-0000-0000-0000-00000000000' || v.school)::uuid
  FROM (VALUES (1,'c1',1), (2,'c2',1), (3,'a2',1), (4,'c3',2)) v(n, coach, school)
  JOIN coaches co ON co.profile_id = ('5e200000-0000-0000-0000-0000000000' || v.coach)::uuid;

INSERT INTO students (id, full_name, date_of_birth, gender, tenant_id, created_by)
SELECT pg_temp.kid(n), 'PROG Kid ' || lpad(n::text, 2, '0'), '2018-01-01', 'female', '5e100000-0000-0000-0000-000000000001', '5e200000-0000-0000-0000-0000000000a1'
  FROM generate_series(1, 20) n;
INSERT INTO student_class_enrolments (student_id, class_id, enrolled_at)
SELECT pg_temp.kid(n), ('5ef00000-0000-0000-0000-00000000000' || CASE WHEN n <= 12 THEN 1 WHEN n <= 15 THEN 2 ELSE 3 END)::uuid, '2026-01-10 00:00+08'
  FROM generate_series(1, 16) n;
INSERT INTO parent_tenants (parent_id, tenant_id) SELECT id, '5e100000-0000-0000-0000-000000000001' FROM parents WHERE profile_id IN ('5e200000-0000-0000-0000-0000000000d1','5e200000-0000-0000-0000-0000000000d2');
INSERT INTO parent_students (parent_id, student_id) SELECT p.id, pg_temp.kid(k) FROM parents p, unnest(ARRAY[1, 16]) k WHERE p.profile_id = '5e200000-0000-0000-0000-0000000000d1';
INSERT INTO parent_students (parent_id, student_id) SELECT p.id, pg_temp.kid(2) FROM parents p WHERE p.profile_id = '5e200000-0000-0000-0000-0000000000d2';

SELECT is(
  (SELECT string_agg(r.r || ' ' || c.relname || ' ' || x.cmd, ', ')
     FROM pg_class c, (VALUES ('anon'),('authenticated'),('service_role')) r(r), (VALUES ('SELECT'),('INSERT'),('UPDATE'),('DELETE'),('TRUNCATE')) x(cmd)
    WHERE c.relname IN ('progress_updates','progress_update_versions','progress_update_views','progress_spread_dates') AND has_table_privilege(r.r, c.oid, x.cmd)),
  NULL, 'nobody can reach the four tables directly');
SELECT is((SELECT count(*)::int FROM pg_constraint WHERE contype = 'f' AND confdeltype NOT IN ('c', 'n') AND conrelid::regclass::text IN ('progress_updates','progress_update_versions','progress_update_views','progress_spread_dates')), 0, 'none of them can block deleting a child, coach, parent or school');
SELECT is((SELECT count(*)::int FROM pg_class WHERE relname IN ('progress_updates','progress_update_versions','progress_update_views','progress_spread_dates') AND relrowsecurity), 4, 'all four have row level security on');

SET LOCAL ROLE authenticated;
SELECT pg_temp.be('c1');
SELECT is(pg_temp.try($$SELECT update_status || update_version FROM write_progress_update(pg_temp.key(1), pg_temp.kid(1), '  Kick good now. Next breathing.  ')$$), 'ok waiting1', 'a coach writes, and it waits for the school');
SELECT is(pg_temp.try($$SELECT update_status || update_version FROM write_progress_update(pg_temp.key(1), pg_temp.kid(1), 'Kick good now. Next breathing.')$$), 'ok waiting1', 'a double tap is answered the same way');
SELECT is(pg_temp.try($$SELECT update_status || update_version FROM write_progress_update(pg_temp.key(4), pg_temp.kid(4), 'First try')$$), 'ok waiting1', 'a save whose answer is lost');
SELECT is(pg_temp.try($$SELECT update_status || update_version FROM write_progress_update(pg_temp.key(4), pg_temp.kid(4), 'Second try')$$),
  'PU001 An earlier version of this was already saved. Close this and look at it before you send more.', 'and is sent again with other words is refused, never answered as saved');
SELECT is((SELECT string_agg(words, ',') FROM student_timeline(pg_temp.kid(4))), 'First try', 'so a late copy can never undo a newer change');
SELECT is((SELECT pg_temp.try(format('SELECT delete_my_progress_update(%L, 1)', update_id)) FROM student_timeline(pg_temp.kid(4))), 'ok ', 'the coach deletes it');
SELECT is((SELECT count(*)::int FROM student_timeline(pg_temp.kid(4))), 0, 'it is gone');
SELECT is(left(pg_temp.try($$SELECT update_status FROM write_progress_update(pg_temp.key(4), pg_temp.kid(4), 'First try')$$), 5), 'PU001', 'and a late copy of the save does not bring it back');
SELECT is((SELECT count(*)::int FROM student_timeline(pg_temp.kid(1))), 1, 'and saves one update');
SELECT is(pg_temp.try($$SELECT update_status FROM write_progress_update(pg_temp.key(9), pg_temp.kid(1), '   ')$$), '23514 Write something first.', 'an empty update is refused');
SELECT is(pg_temp.try($$SELECT update_status FROM write_progress_update(pg_temp.key(9), pg_temp.kid(1), repeat('x', 1001))$$), '23514 Keep it under 1,000 characters.', 'and a very long one');
SELECT is((SELECT words || '|' || update_status || '|' || can_change || '|' || COALESCE(original_words, 'none') FROM student_timeline(pg_temp.kid(1))),
  'Kick good now. Next breathing.|waiting|true|none', 'the coach sees their own words, that it is with the school, and that they can change it');
SELECT is(pg_temp.try($$SELECT change_my_progress_update(pg_temp.upd(1), 1, 'Kick good. Next breathing side.')$$), 'ok 2', 'they can change it while it waits');
SELECT is(pg_temp.try($$SELECT change_my_progress_update(pg_temp.upd(1), 1, 'Stale')$$), 'PU001 This update changed since you opened it. Look at it again.', 'but not from an old copy');
SELECT is(pg_temp.try($$SELECT share_progress_update(pg_temp.upd(1), 2, 'x')$$), '42501 That update could not be found. The coach may have deleted it.', 'a coach cannot share');
SELECT is(pg_temp.try($$SELECT count(*) FROM progress_review_queue()$$), 'ok 0', 'nor see the queue');
SELECT is(pg_temp.try($$SELECT update_status FROM write_progress_update(pg_temp.key(8), pg_temp.kid(13), 'x')$$), '42501 Only the coach of this child''s class can write an update.', 'nor write about another coach''s child');

SELECT pg_temp.be('c2');
SELECT is(pg_temp.try($$SELECT change_my_progress_update(pg_temp.upd(1), 2, 'x')$$), '42501 That update is not yours to change.', 'another coach cannot change it');
SELECT is(pg_temp.try($$SELECT delete_my_progress_update(pg_temp.upd(1), 2)$$), '42501 That update is not yours to change.', 'or delete it');
SELECT is(pg_temp.try($$SELECT update_status FROM write_progress_update(pg_temp.key(1), pg_temp.kid(13), 'x')$$), 'ok waiting', 'the same save key from another coach for another child');
SELECT isnt((SELECT update_id FROM student_timeline(pg_temp.kid(13))), pg_temp.upd(1), 'makes a different update, so an old review screen can never share onto it');
SELECT is((SELECT pg_temp.try(format('SELECT delete_my_progress_update(%L, 1)', update_id)) FROM student_timeline(pg_temp.kid(13))), 'ok ', 'and its writer can delete it');
SELECT is(left(pg_temp.try($$SELECT count(*) FROM student_timeline(pg_temp.kid(1))$$), 5), '42501', 'or read a child who is not theirs');

RESET ROLE;
UPDATE classes SET coach_id = (SELECT id FROM coaches WHERE profile_id = '5e200000-0000-0000-0000-0000000000a2') WHERE id = '5ef00000-0000-0000-0000-000000000001';
SET LOCAL ROLE authenticated;
SELECT pg_temp.be('c1');
SELECT is(pg_temp.try($$SELECT change_my_progress_update(pg_temp.upd(1), 2, 'x')$$), '42501 That update is not yours to change.', 'a coach whose class went to someone else can no longer change it');
RESET ROLE;
UPDATE classes SET coach_id = (SELECT id FROM coaches WHERE profile_id = '5e200000-0000-0000-0000-0000000000c1') WHERE id = '5ef00000-0000-0000-0000-000000000001';
SET LOCAL ROLE authenticated;

SELECT pg_temp.be('d1');
SELECT is(pg_temp.seen(1), '', 'the parent sees nothing while it waits');
SELECT is((SELECT count(*)::int FROM my_new_progress()), 0, 'and is told of nothing');
SELECT is(pg_temp.try($$SELECT count(*) FROM progress_updates$$), '42501 permission denied for table progress_updates', 'the table refuses them');
SELECT is(pg_temp.try($$SELECT words FROM progress_update_history(pg_temp.upd(1))$$), 'ok ', 'the edit history is empty for them');
SELECT is(pg_temp.try($$SELECT count(*) FROM progress_review_queue()$$), 'ok 0', 'so is the queue');
SELECT is(pg_temp.try($$SELECT update_status FROM write_progress_update(pg_temp.key(7), pg_temp.kid(1), 'x')$$), '42501 Only the coach of this child''s class can write an update.', 'and they cannot write one');

SELECT pg_temp.be('b1');
SELECT is(pg_temp.try($$SELECT share_progress_update(pg_temp.upd(1), 2, 'x')$$), '42501 That update could not be found. The coach may have deleted it.', 'another school''s admin cannot share it');
SELECT is(pg_temp.try($$SELECT count(*) FROM progress_review_queue()$$), 'ok 0', 'nor see it');
SELECT pg_temp.be('c3');
SELECT is(left(pg_temp.try($$SELECT update_status FROM write_progress_update(pg_temp.key(9), pg_temp.kid(1), 'x')$$), 5), '42501', 'another school''s coach cannot write');
SELECT pg_temp.be('f1');
SELECT is(left(pg_temp.try($$SELECT share_progress_update(pg_temp.upd(1), 2, 'x')$$), 5), '42501', 'a platform admin cannot share for a school');
SELECT pg_temp.be('a3');
SELECT is((SELECT count(*)::int FROM progress_review_queue()), 1, 'an admin who may only look sees the queue');
SELECT is((SELECT string_agg(left(pg_temp.try(q), 5), ',') FROM unnest(ARRAY['SELECT share_progress_update(pg_temp.upd(1), 2, ''x'')', 'SELECT dont_share_progress_update(pg_temp.upd(1), 2)', 'SELECT set_progress_schedule(1, ''week'')']) q), '42501,42501,42501', 'and can change nothing');
SELECT pg_temp.be('b1');
SELECT is(left(pg_temp.try($$SELECT count(*) FROM student_timeline(pg_temp.kid(1))$$), 5), '42501', 'nor read the child');

SELECT pg_temp.be('a1');
SELECT is((SELECT student_name || '|' || coach_name || '|' || words || '|' || update_version FROM progress_review_queue()), 'PROG Kid 01|PROG lee|Kick good. Next breathing side.|2', 'the admin finds it in the queue');
SELECT is(progress_review_count(), 1, 'the badge counts it');
SELECT is(pg_temp.try($$SELECT share_progress_update(pg_temp.upd(1), 1, 'Old copy')$$), 'PU001 This update changed since you opened it. Look at it again.', 'they cannot share a version the coach has since changed');
SELECT is(pg_temp.try($$SELECT share_progress_update(pg_temp.upd(1), 2, 'Her kick is good. Next, breathing to the side.')$$), 'ok 3', 'they tidy the words and share');
SELECT is(pg_temp.try($$SELECT dont_share_progress_update(pg_temp.upd(1), 3)$$), 'PU001 This update changed since you opened it. Look at it again.', 'it cannot be turned down after that');
SELECT is(progress_review_count(), 0, 'and it leaves the queue');
SELECT is((SELECT original_words FROM student_timeline(pg_temp.kid(1))), 'Kick good. Next breathing side.', 'the admin still sees what the coach wrote');

SELECT pg_temp.be('c1');
SELECT is((SELECT words || '|' || update_status || '|' || can_change || '|' || COALESCE(original_words, 'none') FROM student_timeline(pg_temp.kid(1))),
  'Her kick is good. Next, breathing to the side.|shared|false|none', 'the coach sees the final words and that it was shared');
SELECT is(pg_temp.try($$SELECT delete_my_progress_update(pg_temp.upd(1), 3)$$), 'PU001 The school has already checked this update, so it can''t be changed here.', 'and can no longer delete it');

SELECT is(pg_temp.try($$SELECT update_status FROM write_progress_update(pg_temp.key(1), pg_temp.kid(1), 'Late retry')$$),
  'PU001 An earlier version of this was already saved. Close this and look at it before you send more.', 'nor slip new words in under the old save');
SELECT is((SELECT is_mine FROM student_timeline(pg_temp.kid(1))), true, 'they still see it is theirs');

SELECT pg_temp.be('d1');
SELECT is(pg_temp.seen(1), '15/09 update Her kick is good. Next, breathing to the side.', 'the parent sees the shared words');
SELECT is((SELECT count(*)::int FROM student_timeline(pg_temp.kid(1)) t WHERE to_jsonb(t)::text LIKE '%Next breathing side%' OR t.update_status IS NOT NULL OR t.original_words IS NOT NULL OR t.update_version IS NOT NULL), 0,
  'and nothing of the coach''s own words or the review');
SELECT is((SELECT student_id || ' ' || new_updates FROM my_new_progress()), pg_temp.kid(1) || ' 1', 'Home can say there is a new update');
SELECT lives_ok($$SELECT mark_progress_seen(pg_temp.kid(1), ARRAY[pg_temp.key(1)])$$, 'marking something they were not shown is harmless');
SELECT is((SELECT count(*)::int FROM my_new_progress()), 1, 'and does not clear the line');
SELECT lives_ok($$SELECT mark_progress_seen(pg_temp.kid(1), ARRAY[pg_temp.upd(1)])$$, 'opening it marks it seen');
SELECT is((SELECT count(*)::int FROM my_new_progress()), 0, 'and the line goes away');
SELECT is(left(pg_temp.try($$SELECT count(*) FROM student_timeline(pg_temp.kid(2))$$), 5), '42501', 'another family''s child is refused');
SELECT is(left(pg_temp.try($$SELECT mark_progress_seen(pg_temp.kid(2), ARRAY[pg_temp.upd(2)])$$), 5), '42501', 'so is marking theirs');

SELECT pg_temp.be('a1');
SELECT is(pg_temp.try($$SELECT edit_shared_progress_update(pg_temp.upd(1), 3, 'Her kick is strong.')$$), 'ok 4', 'an admin edits a shared update');
SELECT is(pg_temp.try($$SELECT edit_shared_progress_update(pg_temp.upd(1), 3, 'Two admins at once')$$), 'PU001 This update changed since you opened it. Look at it again.', 'a second admin on the old copy is refused');
SELECT pg_temp.be('d1');
SELECT is(pg_temp.seen(1) || '|' || (SELECT count(*) FROM my_new_progress()), '15/09 update Her kick is strong.|0', 'the parent sees the new words and is not told again');
SELECT pg_temp.be('a1');
SELECT is(pg_temp.try($$SELECT take_back_progress_update(pg_temp.upd(1), 4)$$), 'ok 5', 'an admin takes it back');
SELECT pg_temp.be('d1');
SELECT is(pg_temp.seen(1), '', 'and the parent sees nothing');
SELECT is(pg_temp.try($$SELECT words FROM progress_update_history(pg_temp.upd(1))$$), 'ok ', 'not even in its history');
SELECT pg_temp.be('a1');
SELECT is((SELECT string_agg(update_version || ' ' || update_status || ' ' || changed_by_name || ': ' || words, ' / ' ORDER BY update_version) FROM progress_update_history(pg_temp.upd(1))),
  '1 waiting PROG lee: Kick good now. Next breathing. / 2 waiting PROG lee: Kick good. Next breathing side. / 3 shared PROG admin: Her kick is good. Next, breathing to the side. / 4 shared PROG admin: Her kick is strong. / 5 taken_back PROG admin: Her kick is strong.',
  'the admin can see every version, who and what');
SELECT is(pg_temp.try($$SELECT share_progress_update(pg_temp.upd(1), 5, 'Shared again.')$$), 'ok 6', 'it can be shared again');
SELECT pg_temp.be('d1');
SELECT is((SELECT new_updates FROM my_new_progress()), 1, 'and then the parent is told again');
RESET ROLE;
SELECT is((SELECT string_agg(action, ', ' ORDER BY (new_value->>'status'), action) FROM audit_log WHERE entity_id = pg_temp.kid(1) AND action LIKE 'progress%'),
  'progress_update_edited, progress_update_shared, progress_update_shared, progress_update_taken_back', 'the change log has each step');
SELECT is((SELECT count(*)::int FROM audit_log WHERE action LIKE 'progress%' AND (old_value::text || new_value::text) LIKE '%kick%'), 0, 'without the words');

SET LOCAL ROLE authenticated;
SELECT pg_temp.be('c1');
SELECT is(pg_temp.try($$SELECT update_status FROM write_progress_update(pg_temp.key(2), pg_temp.kid(2), 'Not ready')$$), 'ok waiting', 'a second child''s update waits');
SELECT pg_temp.be('a1');
SELECT is(pg_temp.try($$SELECT dont_share_progress_update(pg_temp.upd(2), 1)$$), 'ok 2', 'and is not shared');
SELECT pg_temp.be('d2');
SELECT is(pg_temp.seen(2), '', 'that parent sees nothing');
SELECT pg_temp.be('c1');
SELECT is((SELECT words || '|' || update_status FROM student_timeline(pg_temp.kid(2))), 'Not ready|not_shared', 'the coach is told it was not shared');

SELECT is((SELECT bool_and(needs_review) FROM coach_progress_list()), true, 'their list says the school checks first');
SELECT pg_temp.be('a2');
SELECT is((SELECT bool_or(needs_review) FROM coach_progress_list()), false, 'an admin who coaches is told it goes straight to the parents');
SELECT is(pg_temp.try($$SELECT update_status FROM write_progress_update(pg_temp.key(3), pg_temp.kid(16), 'From the owner')$$), 'ok shared', 'an admin who coaches shares straight away');
SELECT pg_temp.be('d1');
SELECT is(pg_temp.seen(16), '15/09 update From the owner', 'and the parent sees it');

SELECT pg_temp.be('c2');
SELECT is(pg_temp.try($$SELECT update_status FROM write_progress_update(pg_temp.key(4), pg_temp.kid(13), 'Mistake')$$), 'ok waiting', 'a coach writes by mistake');
SELECT is(pg_temp.try($$SELECT delete_my_progress_update(pg_temp.upd(4), 1)$$), 'ok ', 'and deletes it');
SELECT is((SELECT count(*)::int FROM student_timeline(pg_temp.kid(13))), 0, 'it is gone');
RESET ROLE;

UPDATE student_class_enrolments SET enrolled_at = '2026-09-14 00:00+08' WHERE student_id = pg_temp.kid(14);
SET LOCAL ROLE authenticated;
SELECT pg_temp.be('c1');
SELECT is((SELECT count(*) || ' ' || count(due_on) || ' ' || count(days_late) FROM coach_progress_list()), '12 0 0', 'with the setting off the coach sees their twelve children and nobody is due');
SELECT is(pg_temp.try($$SELECT set_progress_schedule(1, 'month')$$), '42501 Your role cannot change this setting.', 'a coach cannot switch it on');
SELECT pg_temp.be('d1');
SELECT is(pg_temp.try($$SELECT set_progress_schedule(1, 'month')$$), '42501 Your role cannot change this setting.', 'nor a parent');
SELECT pg_temp.be('f1');
SELECT is(pg_temp.try($$SELECT set_progress_schedule(1, 'month')$$), '42501 Your role cannot change this setting.', 'nor a platform admin, who has no school');
SELECT pg_temp.be('a1');
SELECT is((SELECT string_agg(pg_temp.try(format('SELECT set_progress_schedule(%s, %L)', v.n, v.u)), '|') FROM (VALUES (0, 'week'), (53, 'week'), (13, 'month'), (1, 'day')) v(n, u)),
  '23514 Choose 1 to 52 weeks, or 1 to 12 months.|23514 Choose 1 to 52 weeks, or 1 to 12 months.|23514 Choose 1 to 52 weeks, or 1 to 12 months.|23514 Choose 1 to 52 weeks, or 1 to 12 months.', 'odd periods are refused');
SELECT is(pg_temp.try($$SELECT set_progress_schedule(1, NULL)$$), '23514 Choose 1 to 52 weeks, or 1 to 12 months.', 'and half a setting');
SELECT is(left(pg_temp.try($$UPDATE tenants SET progress_update_every = 1, progress_update_unit = 'week' WHERE id = '5e100000-0000-0000-0000-000000000001' RETURNING 1$$), 5), '42501', 'the columns cannot be changed directly');
SELECT is(pg_temp.try($$SELECT set_progress_schedule(1, 'month')$$), 'ok ', 'an admin sets monthly');
SELECT is((SELECT update_every || update_unit || (coaches->0->>'name') || (coaches->0->>'children') FROM progress_settings()), '1monthPROG lee12', 'the setting page reads it back, with each coach''s children');
SELECT is((SELECT count(*)::int FROM progress_overdue()), 0, 'nobody is late on the first day');

CREATE FUNCTION pg_temp.worst(p_who text) RETURNS int LANGUAGE sql AS $$
  SELECT max(n)::int FROM (SELECT (SELECT count(*) FROM coach_progress_list() b WHERE b.due_on BETWEEN a.due_on AND a.due_on + 6) AS n FROM coach_progress_list() a WHERE a.due_on IS NOT NULL) x $$;
SELECT pg_temp.be('c1');
SELECT is(coach_progress_due_count(), 0, 'and nobody is due that day');
SELECT cmp_ok(pg_temp.worst('c1'), '<=', 4, 'twelve children never put more than four in one week');
SELECT is((SELECT count(DISTINCT due_on)::int FROM coach_progress_list() WHERE student_id NOT IN (pg_temp.kid(1), pg_temp.kid(2))), 10, 'the ten with no update get ten different days');
SELECT is((SELECT string_agg(to_char(due_on, 'DD/MM'), ',') FROM coach_progress_list() WHERE student_id IN (pg_temp.kid(1), pg_temp.kid(2))), '15/10,15/10', 'those with an update today are due in a month, the unshared one too');
SELECT is((SELECT array_agg(due_on ORDER BY student_id) FROM coach_progress_list()), (SELECT array_agg(due_on ORDER BY student_id) FROM coach_progress_list()), 'opening it twice gives the same dates');
SELECT pg_temp.be('c2');
SELECT is((SELECT to_char(due_on, 'DD/MM') FROM coach_progress_list() WHERE student_id = pg_temp.kid(14)), '14/10', 'a child who joined yesterday gets a full month from then');
SELECT is((SELECT count(*)::int FROM coach_progress_list() WHERE due_on > '2026-10-15'), 0, 'each coach''s children are spread on their own');

SELECT pg_temp.be('a1');
SELECT pg_temp.be('c1');
SELECT is(pg_temp.try($$SELECT update_status FROM write_progress_update(pg_temp.key(12), pg_temp.kid(12), 'x')$$), 'ok waiting', 'an update after the setting was saved');
SELECT is((SELECT pg_temp.try(format('SELECT delete_my_progress_update(%L, 1)', update_id)) FROM student_timeline(pg_temp.kid(12))), 'ok ', 'and deleted');
RESET ROLE;
UPDATE progress_updates SET student_id = pg_temp.kid(12) WHERE id = pg_temp.upd(2);
SET LOCAL ROLE authenticated;
SELECT is((SELECT to_char(due_on, 'DD/MM') FROM coach_progress_list() WHERE student_id = pg_temp.kid(2)), '15/10', 'losing the update a due date came from leaves the date saved with the setting');
RESET ROLE;
UPDATE progress_updates SET student_id = pg_temp.kid(2) WHERE id = pg_temp.upd(2);
SET LOCAL ROLE authenticated;
SELECT pg_temp.be('a1');
SELECT is(pg_temp.try($$SELECT set_progress_schedule(NULL, NULL)$$), 'ok ', 'it can be switched off');
SELECT is(pg_temp.try($$SELECT set_progress_schedule(1, 'month')$$), 'ok ', 'and on again');
SELECT pg_temp.be('c1');
SELECT cmp_ok(pg_temp.worst('c1'), '<=', 4, 'which still never piles them up');
SELECT set_config('swimsync.now', '2026-10-20 10:00+08', true);
SELECT pg_temp.be('a1');
SELECT is(pg_temp.try($$SELECT set_progress_schedule(2, 'week')$$), 'ok ', 'a month later the school asks for every two weeks');
SELECT is((SELECT count(*)::int FROM progress_overdue()), 0, 'nobody becomes late at once');
SELECT pg_temp.be('c1');
SELECT is(coach_progress_due_count(), 0, 'or due that day');
SELECT set_config('swimsync.now', '2026-11-30 10:00+08', true);
SELECT is(coach_progress_due_count(), 12, 'all twelve are due once time passes');
SELECT is((SELECT bool_and(days_late >= 0) FROM (SELECT days_late FROM coach_progress_list() LIMIT 12) x), true, 'due children come first');
SELECT is((SELECT array_agg(due_on) FROM coach_progress_list()), (SELECT array_agg(due_on ORDER BY due_on, full_name) FROM coach_progress_list()), 'the longest overdue first');
RESET ROLE;
INSERT INTO student_class_enrolments (student_id, class_id, enrolled_at) VALUES (pg_temp.kid(3), '5ef00000-0000-0000-0000-000000000002', '2026-02-01 00:00+08');
SET LOCAL ROLE authenticated;
SELECT pg_temp.be('a1');
SELECT is((SELECT count(*)::int FROM progress_overdue() WHERE student_id = pg_temp.kid(3)), 1, 'a child with two coaches is listed once');
SELECT pg_temp.be('c2');
SELECT is((SELECT days_late > 0 FROM coach_progress_list() WHERE student_id = pg_temp.kid(3)), true, 'and is due for the second coach too');
SELECT is(pg_temp.try($$SELECT update_status FROM write_progress_update(pg_temp.key(5), pg_temp.kid(3), 'From Tan')$$), 'ok waiting', 'who writes');
SELECT is((SELECT days_late < 0 FROM coach_progress_list() WHERE student_id = pg_temp.kid(3)), true, 'which clears it for them');
SELECT pg_temp.be('c1');
SELECT is((SELECT days_late < 0 FROM coach_progress_list() WHERE student_id = pg_temp.kid(3)), true, 'and for the first coach');
SELECT is(coach_progress_due_count(), 11, 'and nobody else moves');
SELECT pg_temp.be('c2');
SELECT is(pg_temp.try($$SELECT delete_my_progress_update(pg_temp.upd(5), 1)$$), 'ok ', 'the second coach deletes it');
SELECT pg_temp.be('c1');
SELECT is(coach_progress_due_count(), 12, 'and the child is due again');
SELECT is((SELECT count(*)::int FROM coach_progress_list() WHERE due_on < '2026-10-20'), 0, 'on the date it had before, not months late');

RESET ROLE;
INSERT INTO lesson_sessions (id, class_id, session_date) VALUES ('5e900000-0000-0000-0000-000000000001', '5ef00000-0000-0000-0000-000000000003', '2026-12-03');
INSERT INTO session_coaches (lesson_session_id, coach_id) SELECT '5e900000-0000-0000-0000-000000000001', id FROM coaches WHERE profile_id = '5e200000-0000-0000-0000-0000000000c1';
SET LOCAL ROLE authenticated;
SELECT pg_temp.be('c1');
RESET ROLE;
INSERT INTO progress_updates (id, tenant_id, student_id, coach_name, written_at, original_words, shared_words, status) VALUES
  ('5e700000-0000-0000-0000-0000000000a1', '5e100000-0000-0000-0000-000000000001', pg_temp.kid(16), 'PROG both', app_now(), 'A draft', NULL, 'waiting');
SET LOCAL ROLE authenticated;
SELECT is(pg_temp.seen(16), '15/09 update From the owner', 'a covering coach reads what was shared, never another coach''s draft');
SELECT is((SELECT can_write || '|' || COALESCE(due_on::text, 'never asked') FROM coach_progress_list() WHERE student_id = pg_temp.kid(16)), 'false|never asked', 'a coach covering a lesson this week can find the child and is never asked for an update');
SELECT is(left(pg_temp.try($$SELECT update_status FROM write_progress_update(pg_temp.key(13), pg_temp.kid(16), 'x')$$), 5), '42501', 'nor can they write one');
SELECT is((SELECT bool_and(can_write) FROM coach_progress_list() WHERE student_id <> pg_temp.kid(16)), true, 'they can write for their own');
RESET ROLE;
INSERT INTO class_shadow_coaches (class_id, coach_id, effective_from) SELECT '5ef00000-0000-0000-0000-000000000003', id, '2026-11-01' FROM coaches WHERE profile_id = '5e200000-0000-0000-0000-0000000000c2';
SET LOCAL ROLE authenticated;
SELECT pg_temp.be('c2');
SELECT is((SELECT can_write || '|' || COALESCE(due_on::text, 'never asked') FROM coach_progress_list() WHERE student_id = pg_temp.kid(16)), 'false|never asked', 'so can a coach who shadows the class');
RESET ROLE;
UPDATE coaches SET disabled_at = app_now() WHERE profile_id = '5e200000-0000-0000-0000-0000000000c2';
SET LOCAL ROLE authenticated;
SELECT pg_temp.be('a1');
SELECT is((SELECT count(*)::int FROM progress_overdue() WHERE coach_name = 'PROG tan'), 0, 'a disabled coach is never listed');
SELECT pg_temp.be('c2');
SELECT is((SELECT count(*)::int FROM coach_progress_list()), 0, 'and sees no list');
SELECT is(left(pg_temp.try($$SELECT update_status FROM write_progress_update(pg_temp.key(13), pg_temp.kid(13), 'x')$$), 5), '42501', 'and cannot write');
SELECT is(left(pg_temp.try($$SELECT count(*) FROM student_timeline(pg_temp.kid(13))$$), 5), '42501', 'nor a child');
RESET ROLE;

CREATE FUNCTION pg_temp.grade(p_kid int, p_skill int, p_rank int) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.student_skill_progress (tenant_id, student_id, skill_id, grade_level_id)
  SELECT '5e100000-0000-0000-0000-000000000001', pg_temp.kid(p_kid), ('5e400000-0000-0000-0000-00000000000' || p_skill)::uuid, id
    FROM public.skill_grade_levels WHERE tenant_id = '5e100000-0000-0000-0000-000000000001' AND rank = p_rank
  ON CONFLICT (student_id, skill_id) DO UPDATE SET grade_level_id = EXCLUDED.grade_level_id $$;
SELECT set_config('swimsync.now', '2026-12-01 10:00+08', true);
SELECT pg_temp.grade(1, 1, 3), pg_temp.grade(1, 1, 1), pg_temp.grade(1, 1, 2), pg_temp.grade(1, 2, 1);
UPDATE students SET level_id = '5e300000-0000-0000-0000-000000000002' WHERE id = pg_temp.kid(1);
UPDATE students SET level_id = '5e300000-0000-0000-0000-000000000001' WHERE id = pg_temp.kid(1);
SELECT set_config('swimsync.now', '2026-12-02 00:30+08', true);
SELECT pg_temp.grade(1, 1, 3), pg_temp.grade(1, 1, 2), pg_temp.grade(1, 2, 3);
UPDATE students SET level_id = '5e300000-0000-0000-0000-000000000002' WHERE id = pg_temp.kid(1);
SELECT set_config('swimsync.now', '2026-12-03 10:00+08', true);
DELETE FROM student_skill_progress WHERE student_id = pg_temp.kid(1) AND skill_id = '5e400000-0000-0000-0000-000000000002';
SET LOCAL ROLE authenticated;
SELECT pg_temp.be('d1');
SELECT is(pg_temp.seen(1),
  '02/12 grades Kick Developing>Mastered, 02/12 level up Seahorse>Dolphin, 01/12 grades Glide ->Competent+Kick ->Developing, 01/12 level placed ->Seahorse, 15/09 update Shared again.',
  'the parent sees one entry a day with the last grade, days are Singapore days, and a removed or confirmed grade is not shown');
SELECT pg_temp.be('a1');
SELECT is((SELECT string_agg(to_char(happened_on, 'DD/MM') || ' ' || (grade_changes::text), '') FROM student_timeline(pg_temp.kid(1)) WHERE happened_on = '2026-12-03'),
  '03/12 [{"to": null, "from": "Mastered", "skill": "Kick"}]', 'the admin also sees the removed grade');
RESET ROLE;

DELETE FROM student_skill_progress WHERE student_id = pg_temp.kid(1);
UPDATE students SET level_id = NULL WHERE id = pg_temp.kid(1);
UPDATE students SET level_id = '5e300000-0000-0000-0000-000000000002' WHERE id = pg_temp.kid(5);
SELECT set_config('swimsync.now', '2026-12-04 10:00+08', true);
DELETE FROM tenant_levels WHERE id = '5e300000-0000-0000-0000-000000000002';
INSERT INTO parent_students (parent_id, student_id) SELECT p.id, pg_temp.kid(5) FROM parents p WHERE p.profile_id = '5e200000-0000-0000-0000-0000000000d1';
SET LOCAL ROLE authenticated;
SELECT pg_temp.be('d1');
SELECT is(pg_temp.seen(5), '03/12 level placed ->Dolphin', 'a deleted level is not shown to the parent as a change');
SELECT pg_temp.be('a1');
SELECT is(pg_temp.seen(5), '04/12 level level_deleted Dolphin>-, 03/12 level placed ->Dolphin', 'the admin sees it for what it is');

RESET ROLE;
SELECT set_config('swimsync.now', '2026-12-05 10:00+08', true);
INSERT INTO tenant_levels (id, tenant_id, label, sort_order) VALUES ('5e300000-0000-0000-0000-000000000003','5e100000-0000-0000-0000-000000000001','Whale', 3);
UPDATE students SET level_id = '5e300000-0000-0000-0000-000000000001' WHERE id = pg_temp.kid(8);
UPDATE students SET level_id = '5e300000-0000-0000-0000-000000000003' WHERE id = pg_temp.kid(17);
SELECT pg_temp.grade(8, 1, 1), pg_temp.grade(17, 1, 3), pg_temp.grade(17, 2, 2);
INSERT INTO parent_students (parent_id, student_id) SELECT p.id, pg_temp.kid(8) FROM parents p WHERE p.profile_id = '5e200000-0000-0000-0000-0000000000d1';
SET LOCAL ROLE authenticated;
SELECT pg_temp.be('a1');
SELECT lives_ok($$SELECT * FROM merge_students(pg_temp.kid(8), pg_temp.kid(17))$$, 'two records with different levels and grades are joined');
SELECT pg_temp.be('d1');
SELECT is(pg_temp.seen(8), '05/12 grades Glide ->Developing+Kick ->Competent, 05/12 level placed ->Seahorse',
  'the parent sees the level and grade the child kept, no promotion that never happened, and the grade only the other record had');

SELECT pg_temp.be('c1');
SELECT is(pg_temp.try($$SELECT update_status FROM write_progress_update(pg_temp.key(10), pg_temp.kid(6), 'Six')$$), 'ok waiting', 'one update for the child to keep');
SELECT is(pg_temp.try($$SELECT update_status FROM write_progress_update(pg_temp.key(11), pg_temp.kid(7), 'Seven')$$), 'ok waiting', 'one for its duplicate');
RESET ROLE;
DELETE FROM student_class_enrolments WHERE student_id = pg_temp.kid(7);
INSERT INTO progress_spread_dates (student_id, tenant_id, due_on, set_at) VALUES
  (pg_temp.kid(6), '5e100000-0000-0000-0000-000000000001', '2026-12-20', app_now()), (pg_temp.kid(7), '5e100000-0000-0000-0000-000000000001', '2026-12-21', app_now())
  ON CONFLICT DO NOTHING;
SET LOCAL ROLE authenticated;
SELECT pg_temp.be('a1');
SELECT lives_ok($$SELECT * FROM merge_students(pg_temp.kid(6), pg_temp.kid(7))$$, 'they can be merged');
SELECT is((SELECT string_agg(words, ',' ORDER BY words) FROM student_timeline(pg_temp.kid(6)) WHERE kind = 'update'), 'Seven,Six', 'and both updates are kept');
SELECT is((SELECT string_agg(words || update_version, ',' ORDER BY words) FROM progress_review_queue() WHERE student_id = pg_temp.kid(6)), 'Seven2,Six1', 'still waiting for the school, and an old review screen of the joined record can no longer share');

SELECT pg_temp.be('f1');
SELECT lives_ok($$SELECT reassign_student_tenant(pg_temp.kid(6), '5e100000-0000-0000-0000-000000000002',
  (SELECT jsonb_build_object('from_tenant_id', '5e100000-0000-0000-0000-000000000001', 'enrolment_ids', COALESCE(jsonb_agg(id), '[]'::jsonb), 'credit', 0, 'stranded_credit', 0)
     FROM student_class_enrolments WHERE student_id = pg_temp.kid(6) AND is_active)) $$, 'the child moves to another school');
SELECT pg_temp.be('a1');
SELECT is((SELECT count(*)::int FROM progress_review_queue() WHERE student_id = pg_temp.kid(6)), 0, 'their updates leave the old school''s queue');
SELECT is(pg_temp.try($$SELECT share_progress_update(pg_temp.upd(10), 1, 'x')$$), 'PU001 This child has moved to another school.', 'and cannot be shared');
SELECT pg_temp.be('b1');
SELECT is(pg_temp.seen(6), '', 'the new school sees none of the old school''s history');
RESET ROLE;
UPDATE tenants SET owner_profile_id = '5e200000-0000-0000-0000-0000000000b1' WHERE id = '5e100000-0000-0000-0000-000000000002';
INSERT INTO student_class_enrolments (student_id, class_id, enrolled_at) VALUES (pg_temp.kid(6), '5ef00000-0000-0000-0000-000000000004', '2026-10-01 00:00+08');
SELECT is((SELECT tenant_id FROM progress_spread_dates WHERE student_id = pg_temp.kid(6)), '5e100000-0000-0000-0000-000000000001'::uuid, 'the child still has a due date saved by the old school');
SET LOCAL ROLE authenticated;
SELECT is(pg_temp.try($$SELECT set_progress_schedule(1, 'week')$$), 'ok ', 'which does not stop the new school choosing its own');
SELECT pg_temp.be('c3');
SELECT is((SELECT days_late < 0 FROM coach_progress_list() WHERE student_id = pg_temp.kid(6)), true, 'and the child gets a new date there');
RESET ROLE;
INSERT INTO parent_students (parent_id, student_id) SELECT p.id, pg_temp.kid(6) FROM parents p WHERE p.profile_id = '5e200000-0000-0000-0000-0000000000d1';
UPDATE progress_updates SET status = 'shared', shared_words = 'old school' WHERE id = pg_temp.upd(10);
SET LOCAL ROLE authenticated;
SELECT pg_temp.be('d1');
SELECT is(pg_temp.seen(6) || (SELECT count(*) FROM my_new_progress() WHERE student_id = pg_temp.kid(6)), '0', 'nor does the parent, even what was shared there');

RESET ROLE;
UPDATE tenants SET suspended_at = app_now() WHERE id = '5e100000-0000-0000-0000-000000000001';
SET LOCAL ROLE authenticated;
SELECT is(left(pg_temp.try($$SELECT count(*) FROM student_timeline(pg_temp.kid(1))$$), 5) || (SELECT count(*) FROM my_new_progress()), '425010', 'a suspended school shows its parents nothing');
SELECT pg_temp.be('c1');
SELECT is((SELECT count(*)::int FROM coach_progress_list()), 0, 'nor its coaches');
SELECT pg_temp.be('a1');
SELECT is((SELECT count(*)::int FROM progress_review_queue()) + (SELECT count(*)::int FROM progress_overdue()), 0, 'nor its admins');
RESET ROLE;
DELETE FROM student_class_enrolments WHERE student_id = pg_temp.kid(2);
SELECT lives_ok($$DELETE FROM students WHERE id = pg_temp.kid(2)$$, 'a child with updates can still be deleted');

SELECT * FROM finish();
ROLLBACK;

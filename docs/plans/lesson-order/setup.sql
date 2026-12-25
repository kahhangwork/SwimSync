SELECT set_config('swimsync.now', '2026-10-06 10:30+08', true) \g /dev/null
UPDATE tenants SET holiday_extension_days = 0 WHERE id = 'd7000000-0000-0000-0000-0000000000a0';
DELETE FROM student_class_enrolments WHERE student_id IN (pg_temp.id('cai'), pg_temp.id('dee')) OR class_id = pg_temp.id('private');
UPDATE student_class_enrolments SET enrolled_at = '2026-08-20 12:00+08';
SELECT pg_temp.terms(true, 4, '2026-08-01 08:00+08') \g /dev/null
INSERT INTO tenant_public_holidays (tenant_id, holiday_date, name)
SELECT 'd7000000-0000-0000-0000-0000000000a0', d::date, 'Closed' FROM unnest(ARRAY['2026-08-25','2026-09-01','2026-09-08','2026-10-06']) d;
ALTER TABLE attendance DISABLE TRIGGER guard_package_draw_order_trg;
DO $$ DECLARE t record; BEGIN
  FOR t IN SELECT tgrelid::regclass AS tab, tgname FROM pg_trigger WHERE tgfoid = 'public.undated_needs_charging'::regproc LOOP
    EXECUTE format('ALTER TABLE %s DISABLE TRIGGER %I', t.tab, t.tgname);
  END LOOP;
END $$;
CREATE OR REPLACE FUNCTION public.assert_package_kind_free(p_tenant uuid, p_parent uuid, p_single_child boolean) RETURNS void LANGUAGE sql AS 'SELECT NULL::void';
CREATE FUNCTION pg_temp.pk(p_n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('d7700000-0000-0000-0000-' || lpad(p_n::text, 12, '0'))::uuid $$;
CREATE FUNCTION pg_temp.day(p_at numeric) RETURNS date LANGUAGE sql IMMUTABLE AS $$ SELECT CASE p_at WHEN 0 THEN '2026-08-19' WHEN 1.5 THEN '2026-08-28' ELSE '2026-09-04' END::date $$;
DROP FUNCTION pg_temp.sell(int, text, int, date);
CREATE FUNCTION pg_temp.sell(p_n int, p_size int, p_kind text, p_child text, p_parent text, p_start numeric, p_conf int) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v uuid := ('d7600000-0000-0000-0001-' || lpad((p_size * 100 + position(left(p_kind, 1) IN 'ods') * 10 + CASE WHEN p_child IS NULL THEN 0 ELSE 1 END)::text, 12, '0'))::uuid;
BEGIN
  INSERT INTO package_products (id, tenant_id, name, category_id, lesson_count, rate_per_lesson, validity_weeks, no_expiry, single_child)
  VALUES (v, 'd7000000-0000-0000-0000-0000000000a0', p_kind || p_size || COALESCE(p_child, ''), pg_temp.id('group'), p_size, 30, CASE p_kind WHEN 'short' THEN 2 ELSE 20 END, p_kind = 'open', p_child IS NOT NULL)
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO parent_packages (id, tenant_id, parent_id, product_id, status, start_date, confirmed_at, student_id)
  VALUES (pg_temp.pk(p_n), 'd7000000-0000-0000-0000-0000000000a0', pg_temp.id(p_parent), v, 'active', pg_temp.day(p_start), CASE p_conf WHEN 0 THEN app_now() ELSE '2026-08-19 08:00+08'::timestamptz + p_conf * interval '1 hour' END, pg_temp.id(p_child));
END $$;
CREATE FUNCTION pg_temp.undo(p_class text, p_date date, p_who text) RETURNS void LANGUAGE sql AS $$ SELECT undo_absence_charge(pg_temp.s(p_class, p_date), pg_temp.id(p_who), 'ill') $$;
CREATE FUNCTION pg_temp.message(p_class text, p_date date, p_who text) RETURNS void LANGUAGE sql AS $$
  SELECT record_absence_message(pg_temp.id(p_who), pg_temp.id(p_class), p_date, private.lesson_starts_at(pg_temp.id(p_class), p_date) - interval '5 hours', 'told us') $$;
CREATE FUNCTION pg_temp.late_message(p_class text, p_date date, p_who text) RETURNS void LANGUAGE sql AS $$
  SELECT record_absence_message(pg_temp.id(p_who), pg_temp.id(p_class), p_date, private.lesson_starts_at(pg_temp.id(p_class), p_date) - interval '1 hour') $$;
CREATE FUNCTION pg_temp.void(p_date date) RETURNS void LANGUAGE sql AS $$ SELECT mark_day_holiday('d7000000-0000-0000-0000-0000000000a0', p_date) $$;
CREATE FUNCTION pg_temp.restore(p_date date, p_refused text DEFAULT NULL) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM restore_day_holiday('d7000000-0000-0000-0000-0000000000a0', p_date);
  IF p_refused IS NOT NULL THEN RAISE EXCEPTION 'the restore was not refused'; END IF;
EXCEPTION WHEN OTHERS THEN
  IF SQLSTATE IS DISTINCT FROM p_refused THEN RAISE; END IF;
END $$;
CREATE FUNCTION pg_temp.type(p_class text, p_cat text) RETURNS void LANGUAGE sql AS $$ UPDATE classes SET category_id = pg_temp.id(p_cat) WHERE id = pg_temp.id(p_class) $$;
CREATE FUNCTION pg_temp.link(p_who text) RETURNS void LANGUAGE sql AS $$ UPDATE parent_students SET parent_id = pg_temp.id('P3') WHERE student_id = pg_temp.id(p_who) $$;
CREATE FUNCTION pg_temp.unlink(p_who text) RETURNS void LANGUAGE sql AS $$ DELETE FROM parent_students WHERE student_id = pg_temp.id(p_who) $$;
CREATE FUNCTION pg_temp.relink(p_who text, p_to text) RETURNS void LANGUAGE sql AS $$ INSERT INTO parent_students (parent_id, student_id) VALUES (pg_temp.id(p_to), pg_temp.id(p_who)) $$;
CREATE FUNCTION pg_temp.start(p_n int, p_start numeric) RETURNS void LANGUAGE sql AS $$ UPDATE parent_packages SET start_date = pg_temp.day(p_start) WHERE id = pg_temp.pk(p_n) $$;
CREATE FUNCTION pg_temp.move(p_n int, p_who text) RETURNS void LANGUAGE sql AS $$ SELECT reassign_package_child(pg_temp.pk(p_n), pg_temp.id(p_who)) $$;
CREATE FUNCTION pg_temp.cancel(p_n int) RETURNS void LANGUAGE sql AS $$ UPDATE parent_packages SET status = 'cancelled' WHERE id = pg_temp.pk(p_n) $$;
CREATE FUNCTION pg_temp.erase(p_class text, p_date date, p_who text) RETURNS void LANGUAGE sql AS $$
  DELETE FROM attendance WHERE lesson_session_id = pg_temp.s(p_class, p_date) AND student_id = pg_temp.id(p_who) $$;
CREATE FUNCTION pg_temp.school(p_who text) RETURNS void LANGUAGE sql AS $$
  UPDATE students SET tenant_id = CASE tenant_id WHEN 'd7000000-0000-0000-0000-0000000000a0' THEN 'd7000000-0000-0000-0000-0000000000b0' ELSE 'd7000000-0000-0000-0000-0000000000a0' END::uuid WHERE id = pg_temp.id(p_who) $$;
CREATE FUNCTION pg_temp.notice() RETURNS void LANGUAGE sql AS $$
  SELECT set_absence_charging('d7000000-0000-0000-0000-0000000000a0', true, 10 - t.notice_hours, t.id) FROM absence_charge_terms t WHERE t.tenant_id = 'd7000000-0000-0000-0000-0000000000a0' ORDER BY t.id DESC LIMIT 1 $$;
CREATE FUNCTION pg_temp.switch_off() RETURNS void LANGUAGE sql AS $$
  SELECT set_absence_charging('d7000000-0000-0000-0000-0000000000a0', false, t.notice_hours, t.id) FROM absence_charge_terms t WHERE t.tenant_id = 'd7000000-0000-0000-0000-0000000000a0' ORDER BY t.id DESC LIMIT 1 $$;
CREATE FUNCTION pg_temp.end_date(p_n int) RETURNS void LANGUAGE sql AS $$ SELECT set_package_end_date_removed(pp.id, NOT pp.no_expiry) FROM parent_packages pp WHERE pp.id = pg_temp.pk(p_n) $$;
CREATE FUNCTION pg_temp.extend(p_n int) RETURNS void LANGUAGE sql AS $$ SELECT extend_package_to(pp.id, pp.expires_on, '2026-10-10') FROM parent_packages pp WHERE pp.id = pg_temp.pk(p_n) $$;
SELECT set_config('lesson_order.start', '2026-10-06 10:30+08', true) \g /dev/null
CREATE FUNCTION pg_temp.start_at(p_time text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('lesson_order.start', '2026-10-06 ' || p_time || '+08', true), set_config('swimsync.now', '2026-10-06 ' || p_time || '+08', true) $$;
CREATE FUNCTION pg_temp.stamp(p_n int) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('swimsync.now', (current_setting('lesson_order.start')::timestamptz + p_n * interval '1 second')::text, true);
  UPDATE package_applications SET reversed_at = now() + p_n * interval '1 second' WHERE reversed_at = now();
  UPDATE student_settlements SET recorded_at = now() + p_n * interval '1 second' WHERE recorded_at = now() $$;
CREATE FUNCTION pg_temp.seal(p_month text) RETURNS void LANGUAGE sql AS $$ INSERT INTO billing_periods (tenant_id, billing_month) VALUES ('d7000000-0000-0000-0000-0000000000a0', p_month) $$;
CREATE FUNCTION pg_temp.settle(p_who text, p_date date) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_date IS NULL THEN
    UPDATE student_settlements SET reversed_at = now(), reversed_by = 'd7100000-0000-0000-0000-0000000000a1' WHERE student_id = pg_temp.id(p_who) AND reversed_at IS NULL;
    PERFORM private.settle_absences('d7000000-0000-0000-0000-0000000000a0', jsonb_build_array(jsonb_build_object('student_id', pg_temp.id(p_who))));
  ELSE
    INSERT INTO student_settlements (tenant_id, student_id, settled_through, kind, amount, recorded_by)
    VALUES ('d7000000-0000-0000-0000-0000000000a0', pg_temp.id(p_who), p_date, (enum_range(NULL::settlement_kind))[1], 1, 'd7100000-0000-0000-0000-0000000000a1');
  END IF;
END $$;
CREATE FUNCTION pg_temp.bill(p_month text, p_lessons text[]) RETURNS void LANGUAGE sql AS $$
  SELECT create_invoice_with_items(pg_temp.id('P1'), 'd7000000-0000-0000-0000-0000000000a0', p_month, (
    SELECT jsonb_agg(jsonb_build_object('student_id', a.student_id, 'lesson_session_id', a.lesson_session_id, 'attendance_status', a.status, 'amount', 35,
                                        'class_title', split_part(l, '/', 2), 'session_date', split_part(l, '/', 1), 'student_name', split_part(l, '/', 3)))
      FROM unnest(p_lessons) l JOIN attendance a ON a.lesson_session_id = pg_temp.s(split_part(l, '/', 2), split_part(l, '/', 1)::date) AND a.student_id = pg_temp.id(split_part(l, '/', 3)))) $$;
CREATE FUNCTION pg_temp.check(p_n int, p_from date, p_to date) RETURNS void LANGUAGE plpgsql AS $$
DECLARE v_shown jsonb; v_bad text; v_n int;
BEGIN
  SELECT COALESCE(jsonb_agg(to_jsonb(b)), '[]') INTO v_shown FROM admin_tables.backlog_source(pg_temp.pk(p_n), p_from - 1, p_to) b;
  PERFORM draw_previewed_lessons(pg_temp.pk(p_n), p_from - 1, p_to, (
    SELECT admin_tables.backlog_fingerprint(array_agg(admin_tables.backlog_line(b.lesson_session_id, b.student_id, b.funding_package_id)))
      FROM jsonb_to_recordset(v_shown) AS b(lesson_session_id uuid, student_id uuid, funding_package_id uuid)));
  SELECT count(*), string_agg(concat_ws(' ', x.session_date, x.class_title, x.student_name, 'said', COALESCE(right(x.funding_package_id::text, 1), 'none'), 'got', COALESCE(right(pa.parent_package_id::text, 1), 'none')), '; ')
           FILTER (WHERE x.funding_package_id IS DISTINCT FROM pa.parent_package_id) INTO v_n, v_bad
    FROM jsonb_to_recordset(v_shown) AS x(lesson_session_id uuid, student_id uuid, funding_package_id uuid, session_date date, class_title text, student_name text)
    LEFT JOIN package_applications pa ON pa.lesson_session_id = x.lesson_session_id AND pa.student_id = x.student_id AND pa.reversed_at IS NULL;
  RAISE NOTICE 'shown % %', v_n, COALESCE('| ' || v_bad, '');
END $$;
CREATE FUNCTION pg_temp.answers() RETURNS text LANGUAGE sql AS $$
  SELECT COALESCE((SELECT string_agg(concat_ws('/', to_char(ls.session_date, 'MM-DD'), c.title, i.k, CASE a.status WHEN 'absent' THEN 'A' WHEN 'present' THEN 'P' ELSE 'T' END,
                   CASE WHEN a.status = 'absent' THEN COALESCE(d.reason, 'none') WHEN pa.id IS NOT NULL THEN 'paid' ELSE 'adhoc' END, COALESCE(right(pa.parent_package_id::text, 12)::int::text, '-')), ' ' ORDER BY ls.session_date, ls.start_time, i.k)
             FROM attendance a JOIN lesson_sessions ls ON ls.id = a.lesson_session_id JOIN classes c ON c.id = ls.class_id JOIN ids i ON i.v = a.student_id
             LEFT JOIN absence_decisions d ON d.attendance_id = a.id
             LEFT JOIN package_applications pa ON pa.lesson_session_id = a.lesson_session_id AND pa.student_id = a.student_id AND pa.reversed_at IS NULL
            WHERE a.status IN ('present', 'trial_paid', 'absent')), '')
      || ' | ' || COALESCE((SELECT string_agg(right(pp.id::text, 12)::int || ':' || (pp.value_remaining / pp.rate_per_lesson)::int, ' ' ORDER BY pp.id) FROM parent_packages pp WHERE pp.tenant_id = 'd7000000-0000-0000-0000-0000000000a0'), '') $$;
CREATE FUNCTION pg_temp.wrong() RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(w, '; ') FROM (
    SELECT 'value ' || right(pp.id::text, 2) AS w FROM parent_packages pp
     WHERE pp.tenant_id = 'd7000000-0000-0000-0000-0000000000a0' AND pp.value_remaining <> pp.total_value - COALESCE((SELECT sum(pa.amount) FROM package_applications pa WHERE pa.parent_package_id = pp.id AND pa.reversed_at IS NULL), 0)
    UNION ALL
    SELECT 'charge ' || d.reason FROM absence_decisions d
      LEFT JOIN package_applications pa ON pa.lesson_session_id = d.lesson_session_id AND pa.student_id = d.student_id AND pa.reversed_at IS NULL
      JOIN attendance a ON a.id = d.attendance_id
     WHERE d.tenant_id = 'd7000000-0000-0000-0000-0000000000a0' AND a.status = 'absent' AND d.parent_package_id IS DISTINCT FROM pa.parent_package_id
    UNION ALL
    SELECT 'credit ' || a.status || ' ' || COALESCE(d.reason, '') FROM invoice_items ii
      JOIN invoices i ON i.id = ii.invoice_id AND i.tenant_id = 'd7000000-0000-0000-0000-0000000000a0'
      JOIN attendance a ON a.lesson_session_id = ii.lesson_session_id AND a.student_id = ii.student_id
      LEFT JOIN absence_decisions d ON d.attendance_id = a.id
     WHERE (a.status IN ('present', 'trial_paid') OR (a.status = 'absent' AND COALESCE(d.charged, false)))
           = EXISTS (SELECT 1 FROM credit_notes cn WHERE cn.invoice_item_id = ii.id AND cn.status <> 'reversed')
    UNION ALL
    SELECT 'paid twice' FROM package_applications pa JOIN invoice_items ii ON ii.lesson_session_id = pa.lesson_session_id AND ii.student_id = pa.student_id WHERE pa.reversed_at IS NULL
    UNION ALL
    SELECT 'given back and used' FROM private.returned_lessons r WHERE r.used_by IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM attendance a JOIN package_applications pa ON pa.lesson_session_id = a.lesson_session_id AND pa.student_id = a.student_id AND pa.reversed_at IS NULL
       WHERE a.id = r.used_by AND pa.parent_package_id = r.parent_package_id)) x $$;
CREATE FUNCTION pg_temp.forecast() RETURNS text LANGUAGE plpgsql AS $$
DECLARE x record; v_said text; v_got text; v_bad text; v_n int := 0;
BEGIN
  FOR x IN SELECT c.k AS class, d::date AS day, w.k AS who FROM unnest(ARRAY['nine','eleven']) c(k), unnest(ARRAY['2026-08-25','2026-09-01','2026-09-08','2026-10-06']) d, unnest(ARRAY['ava','ben']) w(k)
            WHERE EXISTS (SELECT 1 FROM students z WHERE z.id = pg_temp.id(w.k) AND z.tenant_id = 'd7000000-0000-0000-0000-0000000000a0') AND NOT EXISTS (SELECT 1 FROM attendance a JOIN lesson_sessions ls ON ls.id = a.lesson_session_id WHERE ls.class_id = pg_temp.id(c.k) AND ls.session_date = d::date AND a.student_id = pg_temp.id(w.k))
              AND NOT EXISTS (SELECT 1 FROM absence_notices t WHERE t.student_id = pg_temp.id(w.k) AND t.class_id = pg_temp.id(c.k) AND t.session_date = d::date AND t.withdrawn_at IS NULL)
              AND NOT EXISTS (SELECT 1 FROM billing_periods bp WHERE bp.billing_month = left(d, 7) AND bp.tenant_id = 'd7000000-0000-0000-0000-0000000000a0') LOOP
    v_n := v_n + 1;
    SELECT m.cost INTO v_said FROM missed_lesson_costs(pg_temp.id(x.who), ARRAY[pg_temp.id(x.class)], ARRAY[x.day]) m;
    BEGIN
      PERFORM pg_temp.mark(x.class, x.day, x.who, 'absent');
      RAISE EXCEPTION USING ERRCODE = 'ZZ001', MESSAGE = CASE pg_temp.why(x.class, x.day, x.who) WHEN 'charged_package' THEN 'package' WHEN 'charged_adhoc' THEN 'adhoc' ELSE 'free' END;
    EXCEPTION WHEN SQLSTATE 'ZZ001' THEN GET STACKED DIAGNOSTICS v_got = MESSAGE_TEXT;
    END;
    IF v_said IS DISTINCT FROM v_got THEN
      v_bad := concat_ws('; ', v_bad, concat_ws(' ', x.class, x.day, x.who, 'said', v_said, 'got', v_got));
    END IF;
  END LOOP;
  RETURN v_n || ' checked' || COALESCE(' | ' || v_bad, '');
END $$;
SELECT pg_temp.as_user('d7100000-0000-0000-0000-0000000000a1') \g /dev/null
SAVEPOINT start;

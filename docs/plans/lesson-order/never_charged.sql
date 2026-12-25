ROLLBACK TO start;
DELETE FROM absence_charge_terms;
CREATE OR REPLACE FUNCTION pg_temp.erase(p_class text, p_date date, p_who text) RETURNS void LANGUAGE sql AS $$
  DELETE FROM attendance a USING lesson_sessions ls WHERE ls.id = a.lesson_session_id AND ls.class_id = pg_temp.id(p_class) AND ls.session_date = p_date AND a.student_id = pg_temp.id(p_who) $$;
CREATE FUNCTION pg_temp.go(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE v text;
BEGIN
  EXECUTE p_sql INTO v;
  RETURN 'ok ' || COALESCE(v, '');
EXCEPTION WHEN OTHERS THEN
  RETURN SQLSTATE || ' ' || SQLERRM;
END $$;
CREATE FUNCTION pg_temp.bill_month(p_parent text, p_month text) RETURNS text LANGUAGE sql AS $$
  SELECT concat_ws('/', r.credit_applied, r.net_amount)
    FROM (SELECT jsonb_agg(jsonb_build_object('student_id', a.student_id, 'lesson_session_id', a.lesson_session_id, 'attendance_status', a.status, 'amount', 35,
                                              'class_title', c.title, 'session_date', ls.session_date, 'student_name', s.full_name) ORDER BY ls.session_date, c.title, s.full_name) AS items
            FROM attendance a JOIN lesson_sessions ls ON ls.id = a.lesson_session_id JOIN classes c ON c.id = ls.class_id
            JOIN students s ON s.id = a.student_id JOIN parent_students ps ON ps.student_id = a.student_id
           WHERE ps.parent_id = pg_temp.id(p_parent) AND to_char(ls.session_date, 'YYYY-MM') = p_month AND a.status IN ('present', 'trial_paid')
             AND NOT EXISTS (SELECT 1 FROM package_applications pa WHERE pa.lesson_session_id = a.lesson_session_id AND pa.student_id = a.student_id AND pa.reversed_at IS NULL)
             AND NOT EXISTS (SELECT 1 FROM invoice_items ii WHERE ii.lesson_session_id = a.lesson_session_id AND ii.student_id = a.student_id)) q
    CROSS JOIN LATERAL create_invoice_with_items(pg_temp.id(p_parent), 'd7000000-0000-0000-0000-0000000000a0', p_month, q.items) r $$;
CREATE FUNCTION pg_temp.costs(p_who text) RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(to_jsonb(m)::text, ' ' ORDER BY m.class_id, m.session_date)
    FROM missed_lesson_costs(pg_temp.id(p_who), ARRAY[pg_temp.id('nine'), pg_temp.id('eleven'), pg_temp.id('private')], ARRAY['2026-10-13', '2026-10-06', '2026-09-08']::date[]) m $$;
CREATE FUNCTION pg_temp.trial(p_who text, p_class text, p_date date) RETURNS void LANGUAGE sql AS $$
  INSERT INTO trial_bookings (tenant_id, student_id, class_id, session_date, category_id, booked_by)
  SELECT c.tenant_id, pg_temp.id(p_who), c.id, p_date, c.category_id, 'd7100000-0000-0000-0000-0000000000a1' FROM classes c WHERE c.id = pg_temp.id(p_class) $$;
CREATE FUNCTION pg_temp.makeup(p_who text, p_class text, p_date date) RETURNS void LANGUAGE sql AS $$
  INSERT INTO makeup_bookings (tenant_id, student_id, class_id, session_date, category_id, home_class_id, booked_by)
  SELECT c.tenant_id, pg_temp.id(p_who), pg_temp.id(p_class), p_date, c.category_id, c.id, 'd7100000-0000-0000-0000-0000000000a1'
    FROM classes c WHERE c.id = pg_temp.id(CASE p_class WHEN 'nine' THEN 'eleven' ELSE 'nine' END) $$;
CREATE FUNCTION pg_temp.tidy(p text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT regexp_replace(regexp_replace(p, to_char(now(), '"(2026|2027)-"MM"-[0-9]{2}T[^\"]*"'), 'now', 'g'), '"(public_token|reference_number|referral_code|id)": ("[^"]*"|[0-9]+)', '', 'g') $$;
CREATE FUNCTION pg_temp.money() RETURNS text LANGUAGE sql AS $$
  SELECT concat_ws(' | ', pg_temp.answers(),
    (SELECT string_agg(x, ' ' ORDER BY x) FROM (SELECT concat_ws('/', 'credit', cn.amount, cn.status, cn.student_id, cn.lesson_session_id) FROM credit_notes cn) q(x)),
    (SELECT string_agg(x, ' ' ORDER BY x) FROM (SELECT concat_ws('/', 'invoice', n.parent_id, n.billing_month, n.gross_amount, n.credit_applied, n.net_amount, n.status) FROM invoices n) q(x))) $$;
CREATE FUNCTION pg_temp.tables() RETURNS SETOF text LANGUAGE plpgsql AS $$
DECLARE t regclass; v text;
BEGIN
  FOR t IN SELECT c.oid FROM pg_class c WHERE c.relkind = 'r' AND c.relnamespace IN ('public'::regnamespace, 'private'::regnamespace)
              AND c.relname NOT IN ('mark_facts', 'returned_lessons') ORDER BY c.relnamespace::regnamespace::text, c.relname LOOP
    EXECUTE format('SELECT count(*) || '' '' || md5(COALESCE(string_agg(l, chr(10) ORDER BY l), '''')) FROM (SELECT pg_temp.tidy(to_jsonb(x)::text) AS l FROM %s x) y', t) INTO v;
    RETURN NEXT t || ' ' || v;
  END LOOP;
END $$;
CREATE FUNCTION pg_temp.new_tables_used() RETURNS text LANGUAGE plpgsql AS $$
DECLARE v bigint := 0;
BEGIN
  IF to_regclass('private.mark_facts') IS NOT NULL THEN
    EXECUTE 'SELECT (SELECT count(*) FROM private.mark_facts) + (SELECT count(*) FROM private.returned_lessons)' INTO v;
  END IF;
  RETURN v;
END $$;
SAVEPOINT ready;

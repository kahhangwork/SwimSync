
BEGIN;

DO $$
DECLARE
  v_tenant UUID := '70000000-0000-0000-0000-000000000001';
  v_month  DATE;
  v_class  UUID := 'fb000000-0000-0000-0000-000000000001';
BEGIN
  v_month := date_trunc('month', app_today())
             - INTERVAL '1 month';

  DELETE FROM attendance a USING students s
    WHERE a.student_id = s.id AND s.full_name = 'Fixture Walkin';
  DELETE FROM student_class_enrolments e USING students s
    WHERE e.student_id = s.id AND s.full_name = 'Fixture Walkin';
  DELETE FROM student_settlements ss USING students s
    WHERE ss.student_id = s.id AND s.full_name = 'Fixture Walkin';
  DELETE FROM students WHERE full_name = 'Fixture Walkin';

  DELETE FROM invoices i
   WHERE i.tenant_id = v_tenant
     AND i.billing_month = to_char(v_month, 'YYYY-MM')
     AND EXISTS (
       SELECT 1 FROM invoice_items ii
        JOIN lesson_sessions ls ON ls.id = ii.lesson_session_id
        WHERE ii.invoice_id = i.id
          AND ls.class_id = v_class);

  DELETE FROM attendance a
   USING lesson_sessions ls
   WHERE a.lesson_session_id = ls.id
     AND ls.class_id = v_class
     AND ls.session_date >= v_month
     AND ls.session_date <  v_month + INTERVAL '1 month';

  DELETE FROM lesson_sessions ls
   WHERE ls.class_id = v_class
     AND ls.session_date >= v_month
     AND ls.session_date <  v_month + INTERVAL '1 month'
     AND NOT EXISTS (SELECT 1 FROM attendance a WHERE a.lesson_session_id = ls.id);

  DELETE FROM billing_periods
    WHERE tenant_id = v_tenant AND billing_month = to_char(v_month, 'YYYY-MM');

  DELETE FROM billing_runs
    WHERE tenant_id = v_tenant AND billing_month = to_char(v_month, 'YYYY-MM')
      AND unclaimed_students @> '[{"student_name": "Fixture Walkin"}]';

  DELETE FROM class_rates WHERE class_id = v_class;
  DELETE FROM classes     WHERE id       = v_class;
  DELETE FROM locations   WHERE id       = 'fb000000-0000-0000-0000-0000000010c1';

  RAISE NOTICE 'torn down trial-onboarding for billing month %',
    to_char(v_month, 'YYYY-MM');
END $$;

COMMIT;

SELECT
  (SELECT count(*) FROM students WHERE full_name = 'Fixture Walkin')     AS walkin,
  (SELECT count(*) FROM billing_periods
    WHERE tenant_id = '70000000-0000-0000-0000-000000000001'
      AND billing_month = to_char(
            date_trunc('month', app_today())
            - INTERVAL '1 month', 'YYYY-MM'))                            AS seal,
  (SELECT count(*) FROM invoices i
    WHERE i.tenant_id = '70000000-0000-0000-0000-000000000001'
      AND i.billing_month = to_char(
            date_trunc('month', app_today())
            - INTERVAL '1 month', 'YYYY-MM')
      AND EXISTS (SELECT 1 FROM invoice_items ii
                    JOIN lesson_sessions ls ON ls.id = ii.lesson_session_id
                   WHERE ii.invoice_id = i.id
                     AND ls.class_id = 'fb000000-0000-0000-0000-000000000001')) AS invoices,
  (SELECT count(*) FROM classes
    WHERE tenant_id = '70000000-0000-0000-0000-000000000001')            AS seed_class_intact,
  (SELECT count(*) FROM classes
    WHERE id = 'fb000000-0000-0000-0000-000000000001')                   AS own_class;

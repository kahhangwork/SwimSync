BEGIN;
SELECT DISTINCT tenant_id AS school FROM invoices
WHERE parent_id = 'beec0000-0000-4000-8000-000000000010' \gset
SELECT gen_random_uuid() AS owner \gset
INSERT INTO auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data)
VALUES (:'owner', :'owner' || '@test.local', 'authenticated', 'authenticated', '{"provider":"email"}',
        jsonb_build_object('full_name', 'Owner', 'role', 'tenant_admin', 'tenant_id', :'school'));
UPDATE tenants SET owner_profile_id = :'owner' WHERE id = :'school';
INSERT INTO coach_rates (coach_id, amount, unit_minutes, effective_from, role)
SELECT id, 60, 60, '2026-01-01', 'main' FROM coaches WHERE tenant_id = :'school';

CREATE TEMP VIEW bills AS
SELECT id, right(parent_id::text, 3) AS family, billing_month AS month, status, gross_amount, package_applied,
       referral_discount, credit_applied, balance_adjustment, net_amount, due_date
FROM invoices WHERE tenant_id = :'school';
CREATE TEMP VIEW charges AS
SELECT b.family, b.month, i.student_name, i.class_title, i.session_date, i.attendance_status, i.amount, i.referral_discount
FROM invoice_items i JOIN bills b ON b.id = i.invoice_id;
CREATE TEMP VIEW balances AS
SELECT right(parent_id::text, 3) AS family, credit_balance, debit_balance
FROM parent_tenant_balances WHERE tenant_id = :'school';
CREATE TEMP VIEW credits AS
SELECT c.id, b.family, right(c.parent_id::text, 3) AS owner,
       (c.parent_id = src.parent_id AND c.tenant_id = src.tenant_id) AS ownership_valid,
       b.month, c.student_name, i.class_title, i.session_date, c.original_status,
       c.corrected_status, c.amount, c.status
FROM credit_notes c JOIN invoices src ON src.id = c.invoice_id LEFT JOIN bills b ON b.id = c.invoice_id
LEFT JOIN invoice_items i ON i.id = c.invoice_item_id
WHERE c.tenant_id = :'school' OR src.tenant_id = :'school';
CREATE TEMP VIEW applications AS
SELECT c.family, c.student_name, c.class_title, c.session_date, b.month, b.family AS recipient,
       a.amount, a.reversed_at IS NOT NULL AS reversed
FROM credit_applications a JOIN credits c ON c.id = a.credit_note_id JOIN bills b ON b.id = a.invoice_id;
CREATE TEMP VIEW packages AS
SELECT right(parent_id::text, 3) AS family, status, lesson_count, value_remaining, amount_payable, start_date, expires_on
FROM parent_packages WHERE tenant_id = :'school';
CREATE TEMP VIEW draws AS
SELECT right(p.parent_id::text, 3) AS family, s.full_name, c.title, a.lesson_date, a.amount,
       a.reversed_at IS NOT NULL AS reversed
FROM package_applications a JOIN parent_packages p ON p.id = a.parent_package_id
JOIN students s ON s.id = a.student_id JOIN lesson_sessions l ON l.id = a.lesson_session_id
JOIN classes c ON c.id = l.class_id WHERE p.tenant_id = :'school';
CREATE TEMP VIEW ledger AS SELECT jsonb_build_object(
  'invoices', (SELECT jsonb_agg(to_jsonb(b) - 'id') FROM bills b),
  'lines', (SELECT jsonb_agg(x) FROM charges x),
  'balances', (SELECT jsonb_agg(x) FROM balances x),
  'credits', (SELECT jsonb_agg(to_jsonb(x) - 'id') FROM credits x),
  'applications', (SELECT jsonb_agg(x) FROM applications x),
  'packages', (SELECT jsonb_agg(x) FROM packages x),
  'draws', (SELECT jsonb_agg(x) FROM draws x)
) AS rows;
CREATE TEMP TABLE original AS SELECT * FROM ledger;
CREATE TEMP TABLE marks AS
SELECT s.full_name, c.title, l.session_date, a.status
FROM attendance a JOIN students s ON s.id = a.student_id JOIN lesson_sessions l ON l.id = a.lesson_session_id
JOIN classes c ON c.id = l.class_id WHERE s.tenant_id = :'school';

SELECT set_config('request.jwt.claims', json_build_object('sub', :'owner', 'role', 'authenticated')::text, true) AS claims \gset
SET LOCAL ROLE authenticated;
SELECT count(*) AS confirmed FROM (
  SELECT confirm_invoice_paid(i.id, 'cash') FROM invoices i
  WHERE i.tenant_id = :'school' AND i.billing_month = '2026-10'
    AND i.parent_id IN ('beec0000-0000-4000-8000-000000000010', 'beec0000-0000-4000-8000-000000000005', 'beec0000-0000-4000-8000-000000000001')
) x \gset
RESET ROLE;
WITH changed AS (
  UPDATE attendance SET status = 'absent' WHERE id IN (
    SELECT DISTINCT ON (a.student_id) a.id FROM attendance a JOIN lesson_sessions l ON l.id = a.lesson_session_id
    WHERE a.status = 'present' AND l.session_date BETWEEN '2026-10-01' AND '2026-10-31'
      AND a.student_id IN ('beec1000-0000-4000-8000-000000020000', 'beec1000-0000-4000-8000-000000010000', 'beec1000-0000-4000-8000-000000003000')
    ORDER BY a.student_id, l.session_date
  ) RETURNING id
) SELECT count(*) AS corrected FROM changed \gset

SET LOCAL ROLE authenticated;
SELECT count(*) AS payroll FROM generate_coach_payouts(:'school', '2026-10') \gset
SELECT count(*) AS paid FROM (
  SELECT mark_payout_paid(id, gross_amount) FROM coach_payouts WHERE tenant_id = :'school'
) x \gset
SELECT jsonb_agg(to_jsonb(a) || jsonb_build_object('month', m)) AS accounting
FROM unnest(ARRAY['2026-09', '2026-10']) m, LATERAL accounting_summary(:'school', m::char(7)) a \gset
RESET ROLE;
SELECT jsonb_build_object(
  'side', :'side', 'revision', :'revision', 'mode', :'mode', 'date', :'today',
  'confirmed', :confirmed, 'corrected', :corrected, 'payroll', :payroll, 'paid', :paid,
  'marks', (SELECT jsonb_agg(x) FROM marks x),
  'generated', (SELECT rows FROM original), 'correctedLedger', (SELECT rows FROM ledger),
  'periods', (SELECT jsonb_agg(jsonb_build_array(billing_month, invoices_issued, completed_at IS NOT NULL))
               FROM billing_periods WHERE tenant_id = :'school'),
  'payments', (SELECT jsonb_agg(jsonb_build_array(b.family, b.month, b.status, b.net_amount))
                FROM payment_records p JOIN bills b ON p.invoice_id = b.id),
  'payouts', (SELECT jsonb_agg(jsonb_build_array(period_month, status, gross_amount))
              FROM coach_payouts WHERE tenant_id = :'school'),
  'paylines', (SELECT jsonb_agg(jsonb_build_array(i.class_title, i.session_date, i.basis, i.minutes, i.amount, i.is_adjustment, i.original_period))
               FROM coach_payout_items i JOIN coach_payouts p ON p.id = i.payout_id WHERE p.tenant_id = :'school'),
  'accounting', :'accounting'::jsonb
);
ROLLBACK;

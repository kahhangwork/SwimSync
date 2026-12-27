
BEGIN;
SELECT plan(9);

SELECT is(
  (SELECT COALESCE(string_agg(sig, ', ' ORDER BY sig), '')
     FROM (
       SELECT p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' AS sig
         FROM pg_proc p
         JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public'
          AND pg_get_function_result(p.oid) NOT IN ('trigger', 'event_trigger')
          AND has_function_privilege('anon', p.oid, 'EXECUTE')
     ) q),
  '',
  'no function in public grants EXECUTE to anon');

SELECT ok(
  NOT has_function_privilege('anon', 'public.next_credit_note_ref(uuid)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.next_credit_note_ref(uuid)', 'EXECUTE')
  AND NOT has_function_privilege('service_role', 'public.next_credit_note_ref(uuid)', 'EXECUTE'),
  'next_credit_note_ref is callable by NOBODY — same posture as next_invoice_ref');

SELECT ok(
  NOT has_function_privilege('anon', 'public.next_invoice_ref(uuid,text)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.next_invoice_ref(uuid,text)', 'EXECUTE')
  AND NOT has_function_privilege('service_role', 'public.next_invoice_ref(uuid,text)', 'EXECUTE'),
  'next_invoice_ref is callable by NOBODY');

SELECT ok(
  NOT has_function_privilege('anon', 'public.next_package_ref(uuid,text)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.next_package_ref(uuid,text)', 'EXECUTE')
  AND NOT has_function_privilege('service_role', 'public.next_package_ref(uuid,text)', 'EXECUTE'),
  'next_package_ref is callable by NOBODY');

SELECT ok(
  has_function_privilege('authenticated', 'public.void_credit_note(uuid,text)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.void_credit_note(uuid,text)', 'EXECUTE')
  AND NOT has_function_privilege('service_role', 'public.void_credit_note(uuid,text)', 'EXECUTE'),
  'void_credit_note is callable by authenticated ONLY');

SELECT ok(
  has_function_privilege('service_role', 'public.apply_credit_to_invoice(uuid)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.apply_credit_to_invoice(uuid)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.apply_credit_to_invoice(uuid)', 'EXECUTE'),
  'apply_credit_to_invoice is callable by service_role ONLY (survives the Item 3 replace)');

SELECT ok(has_function_privilege('supabase_read_only_user','private.billing_changeover_report()','EXECUTE')
  AND NOT has_function_privilege('authenticated','private.billing_changeover_report()','EXECUTE')
  AND NOT has_function_privilege('anon','private.billing_changeover_report()','EXECUTE')
  AND NOT has_function_privilege('service_role','private.billing_changeover_report()','EXECUTE'),
  'only the read-only operator can run the fixed changeover report among client roles');
SELECT throws_ok('SELECT private.billing_changeover_report()', '25006',
  'Run the report read-only before activation.', 'the operator report rejects write transactions');
SELECT ok(NOT has_function_privilege('authenticated','private.unmarked_pairs(uuid,uuid[])','EXECUTE')
  AND NOT has_function_privilege('anon','private.unmarked_pairs(uuid,uuid[])','EXECUTE')
  AND NOT has_function_privilege('service_role','private.unmarked_pairs(uuid,uuid[])','EXECUTE'),
  'the filtered roster is internal');

SELECT * FROM finish();
ROLLBACK;

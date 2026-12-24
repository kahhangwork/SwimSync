
BEGIN;
SELECT plan(14);

CREATE TEMP TABLE _ambiguous_pairs ON COMMIT DROP AS
SELECT least(src.relname, dst.relname) || '|' || greatest(src.relname, dst.relname) AS pair
  FROM pg_constraint c
  JOIN pg_class src ON src.oid = c.conrelid
  JOIN pg_class dst ON dst.oid = c.confrelid
  JOIN pg_namespace sn ON sn.oid = src.relnamespace
  JOIN pg_namespace dn ON dn.oid = dst.relnamespace
 WHERE c.contype = 'f'
   AND sn.nspname = 'public' AND dn.nspname = 'public'
   AND c.conrelid <> c.confrelid
 GROUP BY 1
HAVING count(*) > 1;

CREATE TEMP TABLE _known_pairs (pair text) ON COMMIT DROP;
INSERT INTO _known_pairs VALUES
  ('absence_notices|profiles'),
  ('attendance|profiles'),
  ('class_categories|package_products'),
  ('class_shadow_coaches|profiles'),
  ('classes|makeup_bookings'),
  ('credit_applications|invoices'),
  ('credit_applications|profiles'),
  ('credit_notes|invoices'),
  ('makeup_bookings|profiles'),
  ('package_products|tenants'),
  ('package_refunds|profiles'),
  ('parent_packages|profiles'),
  ('parent_packages|referral_rewards'),
  ('parents|referrals'),
  ('profiles|referral_rewards'),
  ('profiles|student_settlements'),
  ('profiles|tenants'),
  ('profiles|trial_bookings');

SELECT is(
  (SELECT COALESCE(string_agg(pair, ', ' ORDER BY pair), '')
     FROM _ambiguous_pairs WHERE pair NOT IN (SELECT pair FROM _known_pairs)),
  '',
  'no NEW table pair is joined by two foreign keys (qualify its embeds, then allowlist it — §7.90)');

SELECT is(
  (SELECT COALESCE(string_agg(p.proname, ', ' ORDER BY p.proname), '')
     FROM pg_proc p
     JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prosecdef
      AND regexp_replace(
            regexp_replace(p.prosrc, '/\*.*?\*/', '', 'g'),
            '--[^\n]*', '', 'g') ~* '\mcurrent_user\M'),
  '',
  'no SECURITY DEFINER function reads current_user (it is always the owner — §7.38)');

SELECT is(
  (SELECT COALESCE(string_agg(pair, ', ' ORDER BY pair), '')
     FROM _known_pairs WHERE pair NOT IN (SELECT pair FROM _ambiguous_pairs)),
  '',
  'every allowlisted pair is still joined by two foreign keys');

SELECT is(
  (SELECT COALESCE(string_agg(c.relname, ', ' ORDER BY c.relname), '')
     FROM pg_class c
    WHERE c.relnamespace = 'public'::regnamespace
      AND c.relkind IN ('r', 'p')
      AND NOT c.relrowsecurity),
  '',
  'every table in public has ROW LEVEL SECURITY enabled — a new table does not inherit it (§7.20)');

CREATE TEMP TABLE _inline_rls_reads ON COMMIT DROP AS
SELECT p.tablename || '.' || p.policyname || '>' || c.relname AS read
  FROM pg_policies p
  JOIN pg_class c ON c.relnamespace = 'public'::regnamespace AND c.relkind = 'r' AND c.relrowsecurity
 WHERE p.schemaname = 'public'
   AND (COALESCE(p.qual, '') || ' ' || COALESCE(p.with_check, '')) ~* ('\mFROM\s+(public\.)?' || c.relname || '\M');
CREATE TEMP TABLE _known_inline_reads (read text) ON COMMIT DROP;
INSERT INTO _known_inline_reads VALUES
  ('coach_payout_items.coach_payout_items_select>coach_payouts'),
  ('coach_rates.coach_rates_admin>coaches'),
  ('coach_rates.coach_rates_admin_select>coaches'),
  ('credit_applications.credit_applications_select>credit_notes'),
  ('invoice_items.invoice_items_select>invoices'),
  ('makeup_bookings.makeup_bookings_select>classes'),
  ('package_applications.package_applications_select>parent_packages'),
  ('package_cancel_extensions.package_cancel_extensions_select>parent_packages'),
  ('package_extension_events.package_extension_events_select>parent_packages'),
  ('package_holiday_extensions.package_holiday_extensions_select>parent_packages'),
  ('payment_records.payment_records_insert>invoices'),
  ('payment_records.payment_records_select>invoices'),
  ('profiles.profiles_select>parents'),
  ('profiles.profiles_update>tenants'),
  ('tenant_level_skills.tenant_level_skills_select>tenant_levels'),
  ('tenant_level_skills.tenant_level_skills_write>tenant_levels'),
  ('tenant_public_holidays.tenant_public_holidays_select>coaches'),
  ('tenant_role_permissions.tenant_role_permissions_select>tenant_roles'),
  ('trial_bookings.trial_bookings_select>classes');
SELECT is(
  (SELECT COALESCE(string_agg('new ' || read, ', ' ORDER BY read), '') FROM _inline_rls_reads
    WHERE read NOT IN (SELECT read FROM _known_inline_reads))
  || (SELECT COALESCE(string_agg(' gone ' || read, ', ' ORDER BY read), '') FROM _known_inline_reads
    WHERE read NOT IN (SELECT read FROM _inline_rls_reads)),
  '',
  'no NEW policy reads an RLS table inline — the subquery runs under the CALLER''s RLS and a hidden row reads NULL; use a SECURITY DEFINER helper (parent_owns_student), or allowlist it if inheriting visibility is the intent (§7.149)');

CREATE TEMP TABLE _invoker_trigger_rls ON COMMIT DROP AS
SELECT p.proname AS fn, c.relname AS tbl, p.proname || '>' || c.relname AS touch,
       p.prosrc ~* ('\mINSERT\s+INTO\s+(public\.)?' || c.relname || '\M') AS inserts
  FROM pg_proc p
  JOIN pg_class c ON c.relnamespace = 'public'::regnamespace AND c.relkind = 'r' AND c.relrowsecurity
 WHERE p.pronamespace = 'public'::regnamespace
   AND p.prorettype = 'trigger'::regtype
   AND NOT p.prosecdef
   AND p.prosrc ~* ('\m(FROM|INTO|UPDATE|JOIN)\s+(public\.)?' || c.relname || '\M');
CREATE TEMP TABLE _known_invoker_trigger_rls (touch text) ON COMMIT DROP;
INSERT INTO _known_invoker_trigger_rls VALUES
  ('clear_defaults_on_product_retire>class_categories'),
  ('clear_defaults_on_product_retire>tenants'),
  ('enforce_category_default_product>package_products'),
  ('enforce_class_category_tenant>class_categories'),
  ('enforce_parent_package_lifecycle>package_products'),
  ('enforce_student_level_tenant>tenant_levels'),
  ('enforce_tenant_default_product>package_products'),
  ('guard_attendance_date>attendance'),
  ('guard_attendance_date>classes'),
  ('guard_attendance_date>lesson_sessions'),
  ('guard_session_date>classes'),
  ('profiles_admin_role_shape>tenant_roles');

SELECT is(
  (SELECT COALESCE(string_agg(touch, ', ' ORDER BY touch), '') FROM _invoker_trigger_rls WHERE inserts),
  '',
  'no SECURITY INVOKER trigger function INSERTs into an RLS table — the writer''s RLS refuses it; make the trigger SECURITY DEFINER with a search_path (§7.120)');

SELECT is(
  (SELECT COALESCE(string_agg('new ' || touch, ', ' ORDER BY touch), '') FROM _invoker_trigger_rls
    WHERE touch NOT IN (SELECT touch FROM _known_invoker_trigger_rls))
  || (SELECT COALESCE(string_agg(' gone ' || touch, ', ' ORDER BY touch), '') FROM _known_invoker_trigger_rls
    WHERE touch NOT IN (SELECT touch FROM _invoker_trigger_rls)),
  '',
  'no NEW SECURITY INVOKER trigger reads an RLS table — under the writer''s RLS a hidden row reads as absent and the guard passes; make it DEFINER, or allowlist it if the writer always sees the row (§7.125)');

SELECT is(
  (SELECT COALESCE(string_agg(p.proname, ', ' ORDER BY p.proname), '')
     FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.prorettype = 'trigger'::regtype
      AND NOT p.prosecdef
      AND p.prosrc ~ '\mgen_random_bytes\('),
  '',
  'no SECURITY INVOKER trigger calls gen_random_bytes — the client role cannot; mint from a DEFINER trigger (§7.160)');

SELECT is(
  (WITH params AS (
     SELECT p.oid, p.proname, p.prosrc, a.name AS arg
       FROM pg_proc p
      CROSS JOIN LATERAL unnest(p.proargnames, COALESCE(p.proargmodes, array_fill('i'::"char", ARRAY[COALESCE(cardinality(p.proargnames), 0)])))
                 AS a(name, mode)
      WHERE p.pronamespace = 'public'::regnamespace AND p.prosecdef
        AND a.mode IN ('i', 'b') AND a.name ~ 'tenant_id$'),
   writers AS (
     SELECT DISTINCT pr.proname, pr.prosrc, pr.arg
       FROM params pr
       JOIN information_schema.columns col ON col.table_schema = 'public' AND col.column_name = 'tenant_id'
      WHERE pr.prosrc ~* ('\m(INSERT\s+INTO|UPDATE)\s+(public\.)?' || col.table_name || '\M'))
   SELECT COALESCE(string_agg(proname || '(' || arg || ')', ', ' ORDER BY proname), '')
     FROM writers
    WHERE NOT (prosrc ~ ('\m(has_admin_area|is_tenant_admin|is_tenant_owner|parent_in_tenant)\(\s*' || arg || '\M')
               OR prosrc ~ '\mis_platform_admin\(\)')),
  '',
  'every SECURITY DEFINER writer that accepts a tenant_id authorises the caller for THAT tenant — DEFINER is exempt from pin_student_tenant; derive it or check it (§7.42)');

SELECT is(
  (SELECT COALESCE(string_agg(DISTINCT c.relname || '.' || t.tgname, ', '), '')
     FROM pg_trigger t
     JOIN pg_proc p ON p.oid = t.tgfoid
     JOIN pg_class c ON c.oid = t.tgrelid
    WHERE NOT t.tgisinternal
      AND c.relnamespace = 'public'::regnamespace
      AND p.prosrc ~* '\mUPDATE\s+(public\.)?(parent_tenants|parents)\M'),
  '',
  'no trigger writes a family''s status — propagation stays in the write path, or a returning family with no active child could never rejoin (§7.61)');

SELECT is(
  (SELECT COALESCE(string_agg(DISTINCT p.proname, ', '), '')
     FROM pg_proc p, regexp_matches(p.prosrc, '\mIF\s+(?:[^;]*?\mOR\s+)?NOT\s*\(([^;]*?)\mTHEN\M', 'gi') m
    WHERE p.pronamespace = 'public'::regnamespace
      AND m[1] ~ '\m(current_parent_id|current_coach_id|current_tenant_id)\(\)'),
  '',
  'no IF … NOT ( … ) gate over a nullable identity helper — for a non-parent NOT(false OR NULL) is NULL and the IF takes the else; write NOT COALESCE(…, false) (§7.328)');

SELECT is(
  (SELECT COALESCE(string_agg(proname || ' x' || n, ', ' ORDER BY proname), '')
     FROM (SELECT proname, count(*) AS n FROM pg_proc
            WHERE pronamespace = 'public'::regnamespace GROUP BY proname HAVING count(*) > 1) o
    WHERE proname NOT IN ('session_pay_amount')),
  '',
  'no NEW public function name has two overloads — a defaulted parameter makes a second function and PostgREST may keep calling the old body; DROP the old exact signature, then re-apply its ACL (§7.124, §7.189)');

SELECT is(
  (SELECT COALESCE(string_agg(c.column_name, ', ' ORDER BY c.column_name), '')
     FROM information_schema.columns c
    WHERE c.table_schema = 'public' AND c.table_name = 'tenants'
      AND (SELECT prosrc FROM pg_proc WHERE oid = 'public.guard_tenant_columns'::regproc)
          NOT LIKE '%"' || c.column_name || '":%'),
  '',
  'every tenants column is mapped to an area in guard_tenant_columns() — an unmapped column refuses every admin edit of it (§7.386)');

SELECT is(
  (SELECT COALESCE(string_agg(c.conrelid::regclass::text, ', ' ORDER BY c.conrelid::regclass::text), '')
     FROM pg_constraint c
    WHERE c.contype = 'f' AND c.confrelid = 'public.tenants'::regclass AND c.confdeltype <> 'c'
      AND NOT has_table_privilege('service_role', c.conrelid, 'DELETE')
      AND NOT EXISTS (SELECT 1 FROM pg_constraint p
                       WHERE p.conrelid = c.conrelid AND p.contype = 'f' AND p.confdeltype = 'c'
                         AND p.confrelid <> 'public.tenants'::regclass)),
  '',
  'every table service_role cannot DELETE either cascades from tenants or from another parent — otherwise a test tenant cannot be deleted and the second Deno pass runs on leaked state (§7.258, §7.15)');

SELECT * FROM finish();
ROLLBACK;

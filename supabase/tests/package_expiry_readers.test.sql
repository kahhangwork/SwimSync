
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(3);

CREATE TEMP TABLE reviewed (fn TEXT PRIMARY KEY, undated TEXT NOT NULL CHECK (length(undated) > 10));
INSERT INTO reviewed VALUES
  ('public.school_coverage_gaps(uuid)', 'counts a whole undated credit as usable from its start and flags it when exhausted'),
  ('admin_tables.backlog_source(uuid, date, date)', 'reads only through the two functions that decide'),
  ('private.calculate_funding(uuid, uuid[], jsonb, uuid)', 'orders undated packages last, respects past conversions and deducts a credit for an eligible undated miss'),
  ('private.funding_snapshot(uuid, uuid[], uuid, date)', 'compares package expiry including the undated state before and after a change'),
  ('private.invoice_projection(uuid, uuid, jsonb)', 'an undated package can retain referral value for a purchase'),
  ('private.school_holiday_reconcile(date[], uuid)', 'leaves undated package extension history untouched for the selected school'),
  ('private.fund_open_lessons()', 'checks whether package coverage changed, including a null expiry'),
  ('private.package_undated_at(uuid, boolean, timestamp with time zone)', 'says whether it had an end date when the lesson started'),
  ('private.packages_for_mark(uuid, uuid, uuid, date, timestamp with time zone, timestamp with time zone, boolean)', 'lists it for any lesson from its start, and charges a miss to it only while it had no end date'),
  ('private.redistribute_open_lessons(uuid, uuid[], uuid)', 'locks in expiry order with undated packages last'),
  ('private.take_in_marks(uuid, jsonb, text[])', 'when a voided miss is restored, frees it if the package had an end date again by the lesson'),
  ('private.settle_absences(uuid, jsonb)', 'reads the end date only to lock packages in draw order'),
  ('private.settle_open_marks(uuid, jsonb)', 'uses the expiry policy at lesson time when correcting an already funded lesson'),
  ('public.apply_cancel_reconcile(uuid, date)', 'keeps the extension records of an undated package'),
  ('public.apply_holiday_reconcile(date[])', 'keeps the extension records of an undated package'),
  ('public.assert_package_kind_free(uuid, uuid, boolean)', 'an undated package counts while it has lessons left'),
  ('public.book_trial(uuid, date, uuid)', 'already treats a missing end date as open'),
  ('public.derive_package_product_validity()', 'fills in weeks and months, which an undated package keeps as a placeholder'),
  ('public.discount_invoice(uuid)', 'a referrer with an undated package that has lessons left keeps the reward for their next package'),
  ('public.draw_previewed_lessons(uuid, date, date, text)', 'reads the end date only to lock packages in draw order'),
  ('public.enforce_parent_package_lifecycle()', 'copies, removes and restores it'),
  ('public.extend_package(uuid, integer, text)', 'refuses an undated package'),
  ('public.extend_package_to(uuid, date, date, text)', 'leaves the refusal to extend_package'),
  ('public.guard_package_draw_order()', 'has no last date to look up to'),
  ('public.holiday_covering_package(uuid, date, uuid, uuid)', 'never chooses an undated package'),
  ('public.holiday_reconcile_on_activation()', 'rechecks holidays, which never choose an undated package'),
  ('public.overview_table(jsonb, text, text)', 'counts its lessons in the balance'),
  ('public.package_backlog_lessons(uuid)', 'has no last date'),
  ('public.package_candidates_for(uuid, uuid)', 'pays any lesson from its start, after dated ones'),
  ('public.package_draw_for(uuid, uuid)', 'reads the end date only to lock packages in draw order'),
  ('public.package_effective_end(date, integer, integer, integer, integer)', 'arithmetic only, never called for an undated package'),
  ('public.package_live_balances()', 'returns no end date and sorts it last'),
  ('public.package_product_table(jsonb, text, boolean)', 'shows No end date, never the placeholder weeks'),
  ('public.package_purchase_table(jsonb, text, text, boolean)', 'shows No end date'),
  ('public.package_renewal_candidates()', 'prompts by lesson count only'),
  ('public.parent_table(jsonb, text, boolean)', 'counts its lessons in the balance'),
  ('public.pin_package_product_terms()', 'pins it with the other terms'),
  ('public.reassign_package_child(uuid, uuid)', 'rechecks holidays, which never choose an undated package'),
  ('public.record_carried_over_package(uuid, uuid, date, integer, uuid)', 'skips the expired check'),
  ('public.restore_day_holiday(uuid, date)', 'takes a lesson back from an undated package too'),
  ('public.set_package_end_date_removed(uuid, boolean)', 'removes and restores it'),
  ('public.student_package_coverage()', 'runs low by lesson count only'),
  ('public.student_table_choices(jsonb, text)', 'shows No end date'),
  ('public.suggest_package_start(uuid, uuid, uuid)', 'forecasts from lessons left, or today without classes'),
  ('public.unassigned_table(jsonb, text)', 'uses the end date only to pick one row, undated last');

CREATE TEMP VIEW readers AS
SELECT n.nspname::text || '.' || p.proname::text || '(' || oidvectortypes(p.proargtypes) || ')' AS fn
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
 WHERE n.nspname NOT IN ('pg_catalog', 'information_schema') AND n.nspname NOT LIKE 'pg\_temp%'
   AND p.prosrc ~* '(expires_on|validity_weeks|no_expiry|package_effective_end|package_candidates_for|package_live_balances|student_package_coverage|holiday_covering_package)';

SELECT is((SELECT string_agg(DISTINCT fn, ', ' ORDER BY fn) FROM readers WHERE fn NOT IN (SELECT fn FROM reviewed)), NULL,
  'every function that reads a package end date was reviewed for packages without one — add yours to the list with what it does');
SELECT is((SELECT string_agg(fn, ', ' ORDER BY fn) FROM reviewed WHERE fn NOT IN (SELECT fn FROM readers)), NULL,
  'the list names no function that stopped reading it');
SELECT is((SELECT string_agg(viewname, ', ' ORDER BY viewname) FROM pg_views
            WHERE schemaname = 'public' AND definition ~* '(expires_on|validity_weeks|no_expiry)'), NULL,
  'no view reads it');

SELECT * FROM finish();
ROLLBACK;

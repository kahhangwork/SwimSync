
BEGIN;

SELECT plan(4);

SELECT is_empty(
  $$ SELECT 1 FROM public.app_settings WHERE key = 'invoice_run_day' $$,
  'the dead global app_settings.invoice_run_day row is gone'
);

SELECT has_column(
  'public', 'tenants', 'invoice_run_day',
  'the run day lives on tenants (the column the engine reads)'
);

SELECT is_empty(
  $$ SELECT 1 FROM public.app_settings WHERE key = 'auto_invoice_enabled' $$,
  'the dead global app_settings.auto_invoice_enabled row is gone'
);

SELECT has_column(
  'public', 'tenants', 'auto_invoice_enabled',
  'the auto-invoice switch lives on tenants (the column the engine reads)'
);

SELECT * FROM finish();
ROLLBACK;

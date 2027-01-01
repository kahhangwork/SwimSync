BEGIN;
SELECT set_config('swimsync.now', '2027-01-02 10:00+08', true);
CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(10);
SELECT is(app_today(), '2027-01-02'::date, 'clock pinned');

SELECT is((SELECT public FROM storage.buckets WHERE id = 'paynow-qr'), FALSE, 'an old link to a PayNow picture no longer opens it');
SELECT is((SELECT count(*) FROM pg_policies WHERE schemaname = 'storage' AND coalesce(qual, '') || coalesce(with_check, '') LIKE '%paynow-qr%'),
  0::bigint, 'no rule lets anyone into the old pictures');

SELECT hasnt_column('public', 'tenants', 'paynow_qr_url', 'a school no longer keeps a picture link');
SELECT unalike((SELECT prosrc FROM pg_proc WHERE oid = 'public.guard_tenant_columns'::regproc), '%paynow_qr_url%', 'and the settings guard no longer names it');

INSERT INTO storage.objects (bucket_id, name) VALUES ('paynow-qr', '70000000-0000-0000-0000-000000000001/tap-old-picture');
SELECT set_config('request.jwt.claims', json_build_object('sub', id, 'role', 'authenticated')::text, true) FROM auth.users WHERE email = 'coach@swimsync.test';
SET LOCAL ROLE authenticated;
SELECT ok(has_admin_area('70000000-0000-0000-0000-000000000001', 'billing', 'edit'), 'PRECONDITION: this admin edits the school''s billing');
SELECT is((SELECT count(*) FROM storage.objects WHERE bucket_id = 'paynow-qr'), 0::bigint, 'even they see no picture');
SELECT throws_ok($$INSERT INTO storage.objects (bucket_id, name) VALUES ('paynow-qr', '70000000-0000-0000-0000-000000000001/new')$$,
  '42501', 'new row violates row-level security policy for table "objects"', 'and can add none');
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
SELECT is((SELECT count(*) FROM storage.objects WHERE bucket_id = 'paynow-qr'), 0::bigint, 'nor does a signed-out visitor');
RESET ROLE;
SELECT is((SELECT count(*) FROM storage.objects WHERE bucket_id = 'paynow-qr' AND name LIKE '%/tap-old-picture'), 1::bigint, 'the picture was there to be hidden');

SELECT * FROM finish();
ROLLBACK;

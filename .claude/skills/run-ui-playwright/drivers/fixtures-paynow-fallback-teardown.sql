
BEGIN;

DELETE FROM parent_packages WHERE id = 'ef000000-0000-0000-0000-0000000000f1';
DELETE FROM package_products WHERE id = 'df000000-0000-0000-0000-0000000000f1';
DELETE FROM class_categories WHERE id = 'cf000000-0000-0000-0000-0000000000f1';

DELETE FROM audit_log
 WHERE actor_id IN ('b1000000-0000-0000-0000-0000000000f1',
                    'b1000000-0000-0000-0000-0000000000f2');

DELETE FROM auth.users
 WHERE id IN ('b1000000-0000-0000-0000-0000000000f1',
              'b1000000-0000-0000-0000-0000000000f2');

UPDATE tenants
   SET paynow_uen = NULL, paynow_mobile = NULL, paynow_qr_url = NULL
 WHERE id = '70000000-0000-0000-0000-000000000001';

COMMIT;

SELECT
  (SELECT count(*) FROM auth.users
    WHERE id::text LIKE 'b1000000-0000-0000-0000-0000000000f%')     AS fixture_users,
  (SELECT count(*) FROM parent_packages
    WHERE id = 'ef000000-0000-0000-0000-0000000000f1')              AS fixture_packages,
  (SELECT count(*) FROM package_products
    WHERE id = 'df000000-0000-0000-0000-0000000000f1')              AS fixture_products,
  (SELECT count(*) FROM class_categories
    WHERE id = 'cf000000-0000-0000-0000-0000000000f1')              AS fixture_categories,
  (SELECT count(*) FROM tenants
    WHERE id = '70000000-0000-0000-0000-000000000001'
      AND (paynow_uen IS NOT NULL OR paynow_mobile IS NOT NULL
           OR paynow_qr_url IS NOT NULL))                           AS seed_tenant_dirty;

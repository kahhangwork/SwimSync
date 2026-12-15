
BEGIN;

DELETE FROM invoices
 WHERE tenant_id IN (SELECT id FROM tenants WHERE slug = 'harbour-swim');
DELETE FROM parent_tenant_balances
 WHERE tenant_id IN (SELECT id FROM tenants WHERE slug = 'harbour-swim');

CREATE TEMP TABLE _p4_students ON COMMIT DROP AS
SELECT s.id
  FROM students s
  JOIN parent_students ps ON ps.student_id = s.id
  JOIN parents p          ON p.id = ps.parent_id
  JOIN profiles pr        ON pr.id = p.profile_id
 WHERE pr.email = 'phase4-parent@test.local'
   AND s.full_name IN ('Phase4 KidA', 'Phase4 KidB');

DELETE FROM student_class_enrolments WHERE student_id IN (SELECT id FROM _p4_students);
DELETE FROM parent_students          WHERE student_id IN (SELECT id FROM _p4_students);
DELETE FROM students                 WHERE id         IN (SELECT id FROM _p4_students);

DELETE FROM invoices i
 USING parents p, profiles pr
 WHERE i.parent_id = p.id AND p.profile_id = pr.id
   AND pr.email = 'phase4-parent@test.local'
   AND i.billing_month = '2026-06';

DELETE FROM parent_tenant_balances ptb
 USING parents p, profiles pr
 WHERE ptb.parent_id = p.id AND p.profile_id = pr.id
   AND pr.email = 'phase4-parent@test.local';

DELETE FROM parent_tenants pt
 USING parents p, profiles pr
 WHERE pt.parent_id = p.id AND p.profile_id = pr.id
   AND pr.email = 'phase4-parent@test.local'
   AND pt.tenant_id IN (SELECT id FROM tenants
                         WHERE slug IN ('harbour-swim', 'marcus-swim'));

UPDATE tenants SET paynow_qr_url = NULL
 WHERE slug = 'marcus-swim'
   AND paynow_qr_url = 'https://example.test/marcus-qr.png';

DELETE FROM tenants WHERE slug = 'harbour-swim';

DELETE FROM audit_log
 WHERE actor_id IN (SELECT id FROM auth.users WHERE email = 'phase4-parent@test.local');
DELETE FROM auth.users WHERE email = 'phase4-parent@test.local';

COMMIT;

SELECT
  (SELECT count(*) FROM auth.users
    WHERE email = 'phase4-parent@test.local')                           AS p4_parent,
  (SELECT count(*) FROM tenants WHERE slug = 'harbour-swim')            AS second_tenant,
  (SELECT count(*) FROM students
    WHERE full_name IN ('Phase4 KidA', 'Phase4 KidB'))                  AS p4_students,
  (SELECT count(*) FROM invoices i JOIN parents p ON p.id = i.parent_id
     JOIN profiles pr ON pr.id = p.profile_id
    WHERE pr.email = 'phase4-parent@test.local')                        AS p4_invoices,
  (SELECT count(*) FROM tenants WHERE slug = 'marcus-swim')             AS seed_tenant_intact;

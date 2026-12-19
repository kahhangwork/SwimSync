BEGIN;
SET LOCAL lock_timeout = '2s';
INSERT INTO students(id,full_name,tenant_id,gender,provisional_contact_phone)
SELECT gen_random_uuid(), 'Contact rehearsal '||n, t.id, 'female', value
FROM (SELECT id FROM tenants LIMIT 1) AS t
CROSS JOIN (VALUES (1,'9123 4567'),(2,'964'),(3,'+6581234567'),(4,'0065 8222 4444'),(5,'8111 2222')) AS sample(n,value)
RETURNING id,full_name;
CREATE TEMP TABLE phone_review ON COMMIT DROP AS
SELECT id, provisional_contact_phone AS original, normalize_phone(provisional_contact_phone) AS proposed,
       xmin AS original_version, NULL::xid AS saved_version
FROM students WHERE full_name LIKE 'Contact rehearsal %' AND xmin=pg_current_xact_id()::xid
AND normalize_phone(provisional_contact_phone) ~ '^[+]65[89][0-9]{7}$'
AND provisional_contact_phone IS DISTINCT FROM normalize_phone(provisional_contact_phone);
DO $$
BEGIN
  IF (SELECT count(*) FROM phone_review) <> 3 THEN RAISE EXCEPTION 'Unexpected cohort'; END IF;
END
$$;
\ir student-phone-contract.sql
SET LOCAL ROLE service_role;
DO $$
BEGIN
  UPDATE profiles SET phone='+6591234567' WHERE email='coach@swimsync.test';
  IF NOT FOUND THEN RAISE EXCEPTION 'Local coach fixture required'; END IF;
END
$$;
RESET ROLE;
WITH changed AS (
  UPDATE students s SET provisional_contact_phone=r.proposed
  FROM phone_review r WHERE s.id=r.id AND s.xmin=r.original_version AND s.provisional_contact_phone=r.original
    AND NOT EXISTS(SELECT 1 FROM student_claims WHERE student_id=s.id AND status='pending')
    AND NOT EXISTS(SELECT 1 FROM parent_students WHERE student_id=s.id)
  RETURNING s.id,s.xmin
)
UPDATE phone_review r SET saved_version=c.xmin FROM changed c WHERE c.id=r.id;
DO $$
BEGIN
  IF (SELECT count(saved_version) FROM phone_review) <> 3 THEN RAISE EXCEPTION 'Unexpected skip'; END IF;
  IF EXISTS(SELECT FROM students s JOIN phone_review r USING(id) WHERE s.provisional_contact_phone=r.original)
    THEN RAISE EXCEPTION 'Second pass would modify data'; END IF;
  BEGIN
    UPDATE students SET provisional_contact_phone='964' WHERE id IN (SELECT id FROM phone_review);
    RAISE EXCEPTION 'Invalid phone accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
END
$$;
SAVEPOINT later_edit;
UPDATE students SET provisional_contact_name='Later edit' WHERE id IN (SELECT id FROM phone_review WHERE proposed='+6581112222');
UPDATE students SET provisional_contact_phone='+6591112222' WHERE id IN (SELECT id FROM phone_review WHERE proposed='+6582224444');
RELEASE SAVEPOINT later_edit;
ALTER TABLE students DISABLE TRIGGER require_student_contact_number;
UPDATE students s SET provisional_contact_phone=r.original FROM phone_review r
WHERE s.id=r.id AND s.xmin=r.saved_version AND s.provisional_contact_phone=r.proposed;
ALTER TABLE students ENABLE TRIGGER require_student_contact_number;
DO $$
BEGIN
  IF (SELECT count(*) FROM students s JOIN phone_review r USING(id) WHERE s.provisional_contact_phone=r.original) <> 1
     OR (SELECT count(*) FROM students s JOIN phone_review r USING(id) WHERE s.provisional_contact_phone='+6591112222') <> 1
     OR (SELECT count(*) FROM students s JOIN phone_review r USING(id) WHERE s.provisional_contact_name='Later edit' AND s.provisional_contact_phone=r.proposed AND s.xmin<>r.saved_version) <> 1
     THEN RAISE EXCEPTION 'Rollback did not protect later changes'; END IF;
END
$$;
ROLLBACK;

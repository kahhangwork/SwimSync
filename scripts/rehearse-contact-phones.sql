\set ON_ERROR_STOP on
BEGIN;
SET LOCAL lock_timeout = '2s';
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM profiles WHERE email='coach@swimsync.test') THEN
    RAISE EXCEPTION 'Local seed required';
  END IF;
END
$$;

CREATE TEMP TABLE sample ON COMMIT DROP AS
SELECT n, gen_random_uuid() AS profile_id, gen_random_uuid() AS student_id, t.id AS tenant_id, value
FROM (SELECT id FROM tenants LIMIT 1) t
CROSS JOIN (VALUES (1,'9123 4567'),(2,'964'),(3,'+6581234567'),(4,'0065 8222 4444'),
  (5,'8111 2222'),(6,'9123 0006'),(7,'9123 0007'),(8,'9123 0008')) v(n,value);

INSERT INTO auth.users(id,email,raw_user_meta_data)
SELECT profile_id,'contact-'||n||'@swimsync.test','{"full_name":"Contact rehearsal","role":"parent"}' FROM sample;
UPDATE profiles p SET phone=s.value FROM sample s WHERE p.id=s.profile_id;
INSERT INTO students(id,full_name,tenant_id,gender,provisional_contact_phone)
SELECT student_id,'Contact rehearsal '||n,tenant_id,'female',value FROM sample;

CREATE TEMP TABLE phone_review ON COMMIT DROP AS
SELECT n,kind,id,original,normalize_phone(original) AS proposed,original_version,NULL::xid AS saved_version
FROM (
  SELECT s.n,'profile' AS kind,p.id,p.phone AS original,p.xmin AS original_version
  FROM profiles p JOIN sample s ON s.profile_id=p.id WHERE s.n<>8
  UNION ALL
  SELECT s.n,'student',t.id,t.provisional_contact_phone,t.xmin
  FROM students t JOIN sample s ON s.student_id=t.id
) c WHERE normalize_phone(original) ~ '^[+]65[89][0-9]{7}$' AND original<>normalize_phone(original);

INSERT INTO student_claims(tenant_id,student_id,parent_id,claimed_name,certainty,match_reason)
SELECT s.tenant_id,s.student_id,p.id,'Pending','unsure','name'
FROM sample s JOIN parents p USING(profile_id) WHERE s.n=7;
INSERT INTO parent_students(parent_id,student_id)
SELECT p.id,s.student_id FROM sample s JOIN parents p USING(profile_id) WHERE s.n=8;
SAVEPOINT stale;
UPDATE profiles SET full_name='Changed' WHERE id IN (SELECT profile_id FROM sample WHERE n=6);
UPDATE students SET provisional_contact_name='Changed' WHERE id IN (SELECT student_id FROM sample WHERE n=6);
RELEASE SAVEPOINT stale;

\ir student-phone-contract.sql
SAVEPOINT contract_probe;
\if :{?contact_cases}
CREATE TEMP TABLE cases AS
SELECT item->>0 AS phone,(item->>1)::boolean AS valid FROM jsonb_array_elements(:'contact_cases'::jsonb) item;
DO $$
DECLARE c record;
BEGIN
  IF NOT EXISTS(SELECT FROM cases WHERE valid) OR NOT EXISTS(SELECT FROM cases WHERE NOT valid) THEN
    RAISE EXCEPTION 'Both accepted and rejected phones are required';
  END IF;
  FOR c IN SELECT * FROM cases LOOP
    IF private.contact_shape(c.phone) IS DISTINCT FROM c.valid THEN
      RAISE EXCEPTION 'Merge validation disagrees with the contact cases';
    END IF;
    BEGIN
      UPDATE profiles SET phone=c.phone WHERE id IN (SELECT profile_id FROM sample WHERE n=2);
      IF NOT c.valid THEN RAISE EXCEPTION 'Profile accepted invalid contact'; END IF;
    EXCEPTION WHEN check_violation THEN
      IF c.valid OR SQLERRM NOT LIKE 'Please refresh and enter%' THEN RAISE; END IF;
    END;
    BEGIN
      UPDATE students SET provisional_contact_phone=c.phone WHERE id IN (SELECT student_id FROM sample WHERE n=2);
      IF NOT c.valid THEN RAISE EXCEPTION 'Student accepted invalid contact'; END IF;
    EXCEPTION WHEN check_violation THEN
      IF c.valid OR SQLERRM NOT LIKE 'Please refresh and enter%' THEN RAISE; END IF;
    END;
  END LOOP;
END
$$;
ROLLBACK TO contract_probe;
\endif
DO $$
BEGIN
  BEGIN
    UPDATE profiles p SET phone=CASE WHEN s.n=1 THEN '+6591112222' ELSE '91234567' END
    FROM sample s WHERE s.profile_id=p.id AND s.n IN (1,2);
    RAISE EXCEPTION 'Mixed batch accepted';
  EXCEPTION WHEN check_violation THEN
    IF SQLERRM NOT LIKE 'Please refresh and enter%' THEN RAISE; END IF;
  END;
  IF EXISTS(SELECT FROM sample s JOIN profiles p ON p.id=s.profile_id WHERE p.phone IS DISTINCT FROM s.value) THEN
    RAISE EXCEPTION 'Partial profile write';
  END IF;
END
$$;
UPDATE profiles SET phone=phone,full_name='Legacy edit' WHERE id IN (SELECT profile_id FROM sample WHERE n=2);
INSERT INTO students(id,full_name,tenant_id,gender,provisional_contact_phone)
SELECT student_id,'Legacy edit',tenant_id,'female',value FROM sample WHERE n=2
ON CONFLICT(id) DO UPDATE SET full_name=excluded.full_name,provisional_contact_phone=excluded.provisional_contact_phone;
DO $$
DECLARE bad text;
BEGIN
  IF NOT EXISTS(SELECT FROM sample s JOIN profiles p ON p.id=s.profile_id JOIN students t ON t.id=s.student_id
                WHERE n=2 AND p.full_name='Legacy edit' AND t.full_name='Legacy edit'
                  AND p.phone='964' AND t.provisional_contact_phone='964') THEN
    RAISE EXCEPTION 'Legacy edit failed';
  END IF;
  FOREACH bad IN ARRAY ARRAY['91234567','+659123456','+6511234567','+01234567','+1234567890123456',''] LOOP
    BEGIN
      INSERT INTO students(full_name,tenant_id,gender,provisional_contact_phone)
      SELECT 'Invalid insert',tenant_id,'female',bad FROM sample WHERE n=2;
      RAISE EXCEPTION 'Invalid insert accepted';
    EXCEPTION WHEN check_violation THEN
      IF SQLERRM NOT LIKE 'Please refresh and enter%' THEN RAISE; END IF;
    END;
    BEGIN
      UPDATE profiles SET phone=bad WHERE id IN (SELECT profile_id FROM sample WHERE n=2);
      RAISE EXCEPTION 'Invalid profile accepted';
    EXCEPTION WHEN check_violation THEN
      IF SQLERRM NOT LIKE 'Please refresh and enter%' THEN RAISE; END IF;
    END;
  END LOOP;
END
$$;
UPDATE profiles SET phone='+61491234567' WHERE id IN (SELECT profile_id FROM sample WHERE n=2);
UPDATE profiles SET phone=NULL WHERE id IN (SELECT profile_id FROM sample WHERE n=2);
INSERT INTO students(full_name,tenant_id,gender,provisional_contact_phone)
SELECT 'Valid insert',tenant_id,'female','+61491234567' FROM sample WHERE n=2;
UPDATE students SET provisional_contact_phone=NULL WHERE id IN (SELECT student_id FROM sample WHERE n=2);
ROLLBACK TO contract_probe;
RELEASE SAVEPOINT contract_probe;
SET LOCAL ROLE service_role;
UPDATE profiles SET phone='+6591234567' WHERE email='coach@swimsync.test';
RESET ROLE;

CREATE FUNCTION pg_temp.convert_contacts() RETURNS int LANGUAGE plpgsql AS $$
DECLARE a int; b int;
BEGIN
  WITH changed AS (
    UPDATE profiles f SET phone=r.proposed FROM phone_review r
    WHERE r.kind='profile' AND f.id=r.id AND f.xmin=r.original_version AND f.phone=r.original
      AND NOT EXISTS(SELECT FROM parents p JOIN student_claims c ON c.parent_id=p.id
                     WHERE p.profile_id=f.id AND c.status='pending')
    RETURNING f.id,f.xmin
  )
  UPDATE phone_review r SET saved_version=c.xmin FROM changed c WHERE r.kind='profile' AND r.id=c.id;
  GET DIAGNOSTICS a = ROW_COUNT;
  WITH changed AS (
    UPDATE students s SET provisional_contact_phone=r.proposed FROM phone_review r
    WHERE r.kind='student' AND s.id=r.id AND s.xmin=r.original_version AND s.provisional_contact_phone=r.original
      AND NOT EXISTS(SELECT FROM student_claims WHERE student_id=s.id AND status='pending')
      AND NOT EXISTS(SELECT FROM parent_students WHERE student_id=s.id)
    RETURNING s.id,s.xmin
  )
  UPDATE phone_review r SET saved_version=c.xmin FROM changed c WHERE r.kind='student' AND r.id=c.id;
  GET DIAGNOSTICS b = ROW_COUNT;
  RETURN a+b;
END
$$;
SAVEPOINT conversion;
DO $$
BEGIN
  IF (SELECT count(*) FROM phone_review)<>11 OR pg_temp.convert_contacts()<>6 THEN
    RAISE EXCEPTION 'Unexpected cohort';
  END IF;
  IF EXISTS(SELECT FROM phone_review WHERE (saved_version IS NOT NULL)<>(n IN (1,4,5)))
    OR pg_temp.convert_contacts()<>0 THEN RAISE EXCEPTION 'Exclusion or repeat failed'; END IF;
  BEGIN
    UPDATE profiles SET phone='964' WHERE id IN (SELECT profile_id FROM sample WHERE n=1);
    RAISE EXCEPTION 'Invalid profile accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    UPDATE students SET provisional_contact_phone='964' WHERE id IN (SELECT student_id FROM sample WHERE n=1);
    RAISE EXCEPTION 'Invalid student accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
END
$$;
RELEASE SAVEPOINT conversion;
SAVEPOINT later_edit;
UPDATE profiles SET full_name='Later edit' WHERE id IN (SELECT profile_id FROM sample WHERE n=5);
UPDATE profiles SET phone='+6591112222' WHERE id IN (SELECT profile_id FROM sample WHERE n=4);
UPDATE students SET provisional_contact_name='Later edit' WHERE id IN (SELECT student_id FROM sample WHERE n=5);
UPDATE students SET provisional_contact_phone='+6591112222' WHERE id IN (SELECT student_id FROM sample WHERE n=4);
RELEASE SAVEPOINT later_edit;

SET CONSTRAINTS ALL IMMEDIATE;
ALTER TABLE profiles DISABLE TRIGGER require_profile_contact_number;
UPDATE profiles p SET phone=r.original FROM phone_review r
WHERE r.kind='profile' AND p.id=r.id AND p.xmin=r.saved_version AND p.phone=r.proposed;
ALTER TABLE profiles ENABLE TRIGGER require_profile_contact_number;
ALTER TABLE students DISABLE TRIGGER require_student_contact_number;
UPDATE students s SET provisional_contact_phone=r.original FROM phone_review r
WHERE r.kind='student' AND s.id=r.id AND s.xmin=r.saved_version AND s.provisional_contact_phone=r.proposed;
ALTER TABLE students ENABLE TRIGGER require_student_contact_number;
DO $$
BEGIN
  IF (SELECT count(*) FROM sample s JOIN profiles p ON p.id=s.profile_id JOIN students t ON t.id=s.student_id
      WHERE p.phone=CASE n WHEN 4 THEN '+6591112222' WHEN 5 THEN '+6581112222' ELSE s.value END
        AND t.provisional_contact_phone=p.phone
        AND (n<>5 OR (p.full_name='Later edit' AND t.provisional_contact_name='Later edit')))<>8
    THEN RAISE EXCEPTION 'Rollback or protection of later edits failed'; END IF;
END
$$;
ROLLBACK;

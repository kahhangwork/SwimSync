
INSERT INTO tenant_levels (id, tenant_id, label, sort_order)
VALUES
  ('12000000-0000-0000-0000-000000000001'::uuid,
   '70000000-0000-0000-0000-000000000001', 'Assess Water Confidence', 1),
  ('12000000-0000-0000-0000-000000000002'::uuid,
   '70000000-0000-0000-0000-000000000001', 'Assess Front Crawl', 2),
  ('12000000-0000-0000-0000-000000000003'::uuid,
   '70000000-0000-0000-0000-000000000001', 'Assess Wide Level', 3)
ON CONFLICT (id) DO NOTHING;

INSERT INTO tenant_level_skills (id, level_id, label, sort_order)
VALUES
  ('12100000-0000-0000-0000-000000000001'::uuid,
   '12000000-0000-0000-0000-000000000001', 'Assess Float unaided', 1),
  ('12100000-0000-0000-0000-000000000002'::uuid,
   '12000000-0000-0000-0000-000000000001', 'Assess Glide 5 metres', 2),
  ('12100000-0000-0000-0000-000000000003'::uuid,
   '12000000-0000-0000-0000-000000000002', 'Assess Arms over water', 1),
  ('12100000-0000-0000-0000-000000000004'::uuid,
   '12000000-0000-0000-0000-000000000002', 'Assess Breathe to the side', 2),
  ('12100000-0000-0000-0000-000000000010'::uuid,
   '12000000-0000-0000-0000-000000000003', 'Assess Tread water', 1),
  ('12100000-0000-0000-0000-000000000011'::uuid,
   '12000000-0000-0000-0000-000000000003', 'Assess Dive to the floor', 2),
  ('12100000-0000-0000-0000-000000000012'::uuid,
   '12000000-0000-0000-0000-000000000003', 'Assess Backstroke kick', 3),
  ('12100000-0000-0000-0000-000000000013'::uuid,
   '12000000-0000-0000-0000-000000000003', 'Assess Breaststroke arms', 4),
  ('12100000-0000-0000-0000-000000000014'::uuid,
   '12000000-0000-0000-0000-000000000003', 'Assess Swim 25 metres', 5),
  ('12100000-0000-0000-0000-000000000015'::uuid,
   '12000000-0000-0000-0000-000000000003', 'Assess Turn at the wall', 6),
  ('12100000-0000-0000-0000-000000000016'::uuid,
   '12000000-0000-0000-0000-000000000003', 'Assess Rescue a brick', 7)
ON CONFLICT (id) DO NOTHING;

INSERT INTO students (id, full_name, tenant_id, assignment_status, is_active, level_id)
VALUES
  ('12200000-0000-0000-0000-000000000001'::uuid,'Assess Stale Child',
   '70000000-0000-0000-0000-000000000001','assigned', TRUE,
   '12000000-0000-0000-0000-000000000001'::uuid),
  ('12200000-0000-0000-0000-000000000002'::uuid,'Assess Fresh Child',
   '70000000-0000-0000-0000-000000000001','assigned', TRUE,
   '12000000-0000-0000-0000-000000000001'::uuid),
  ('12200000-0000-0000-0000-000000000003'::uuid,'Assess Second Level Child',
   '70000000-0000-0000-0000-000000000001','assigned', TRUE,
   '12000000-0000-0000-0000-000000000002'::uuid),
  ('12200000-0000-0000-0000-000000000004'::uuid,'Assess Unlevelled Child',
   '70000000-0000-0000-0000-000000000001','assigned', TRUE, NULL),
  ('12200000-0000-0000-0000-000000000005'::uuid,'Assess Wide Child',
   '70000000-0000-0000-0000-000000000001','assigned', TRUE,
   '12000000-0000-0000-0000-000000000003'::uuid)
ON CONFLICT (id) DO NOTHING;

DO $$
DECLARE
  v_class uuid;
BEGIN
  SELECT id INTO v_class FROM classes
   WHERE title = 'Saturday Beginners' ORDER BY created_at, id LIMIT 1;
  IF v_class IS NULL THEN
    RAISE EXCEPTION 'seed class "Saturday Beginners" is missing — is the database seeded?';
  END IF;

  INSERT INTO student_class_enrolments (student_id, class_id, is_active)
  SELECT v.student_id, v_class, TRUE
    FROM (VALUES
      ('12200000-0000-0000-0000-000000000001'::uuid),
      ('12200000-0000-0000-0000-000000000002'::uuid),
      ('12200000-0000-0000-0000-000000000003'::uuid),
      ('12200000-0000-0000-0000-000000000004'::uuid),
      ('12200000-0000-0000-0000-000000000005'::uuid)
    ) AS v(student_id)
   WHERE NOT EXISTS (
     SELECT 1 FROM student_class_enrolments e
      WHERE e.student_id = v.student_id
        AND e.class_id = v_class
   );
END $$;

INSERT INTO student_skill_progress (tenant_id, student_id, skill_id, grade_level_id)
SELECT '70000000-0000-0000-0000-000000000001'::uuid,
       '12200000-0000-0000-0000-000000000001'::uuid, v.skill_id,
       (SELECT id FROM skill_grade_levels
         WHERE tenant_id = '70000000-0000-0000-0000-000000000001'
         ORDER BY rank DESC LIMIT 1)
  FROM (VALUES
    ('12100000-0000-0000-0000-000000000001'::uuid),
    ('12100000-0000-0000-0000-000000000002'::uuid)
  ) AS v(skill_id)
 WHERE NOT EXISTS (
   SELECT 1 FROM student_skill_progress p
    WHERE p.student_id = '12200000-0000-0000-0000-000000000001'::uuid
      AND p.skill_id = v.skill_id
 );

INSERT INTO student_skill_progress (tenant_id, student_id, skill_id, grade_level_id)
SELECT '70000000-0000-0000-0000-000000000001'::uuid,
       '12200000-0000-0000-0000-000000000002'::uuid,
       '12100000-0000-0000-0000-000000000001'::uuid,
       (SELECT id FROM skill_grade_levels
         WHERE tenant_id = '70000000-0000-0000-0000-000000000001'
         ORDER BY rank ASC LIMIT 1)
 WHERE NOT EXISTS (
   SELECT 1 FROM student_skill_progress p
    WHERE p.student_id = '12200000-0000-0000-0000-000000000002'::uuid
      AND p.skill_id = '12100000-0000-0000-0000-000000000001'::uuid
 );

BEGIN;
ALTER TABLE student_skill_progress DISABLE TRIGGER trg_skill_progress_tenant;
ALTER TABLE student_skill_progress DISABLE TRIGGER trg_record_grade_history;
UPDATE student_skill_progress
   SET graded_at = app_now() - interval '90 days'
 WHERE student_id = '12200000-0000-0000-0000-000000000001'::uuid;
ALTER TABLE student_skill_progress ENABLE TRIGGER trg_skill_progress_tenant;
ALTER TABLE student_skill_progress ENABLE TRIGGER trg_record_grade_history;
UPDATE student_grade_history SET changed_at = app_now() - interval '90 days'
 WHERE student_id = '12200000-0000-0000-0000-000000000001' AND from_grade_id IS NULL
   AND skill_id IN ('12100000-0000-0000-0000-000000000001', '12100000-0000-0000-0000-000000000002');
COMMIT;


SELECT s.full_name,
       COALESCE(l.label, '(no level)')                    AS level,
       count(p.id)                                        AS graded,
       count(p.id) FILTER (WHERE p.graded_at >= app_today()) AS graded_today
  FROM students s
  LEFT JOIN tenant_levels l ON l.id = s.level_id
  LEFT JOIN student_skill_progress p ON p.student_id = s.id
 WHERE s.full_name LIKE 'Assess %'
 GROUP BY s.full_name, l.label
 ORDER BY s.full_name;

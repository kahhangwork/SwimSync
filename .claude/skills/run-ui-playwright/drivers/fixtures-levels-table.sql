
INSERT INTO tenant_levels (id, tenant_id, label, sort_order)
VALUES
  ('11000000-0000-0000-0000-000000000001'::uuid,
   '70000000-0000-0000-0000-000000000001', 'LvlTbl SwimSafer Silver', 1),
  ('11000000-0000-0000-0000-000000000002'::uuid,
   '70000000-0000-0000-0000-000000000001', 'LvlTbl SwimSafer Gold', 2),
  ('11000000-0000-0000-0000-000000000003'::uuid,
   '70000000-0000-0000-0000-000000000001', 'LvlTbl FrontCrawl', 3)
ON CONFLICT (id) DO NOTHING;

INSERT INTO tenant_level_skills (level_id, label, sort_order)
SELECT v.level_id, v.label, v.sort_order
  FROM (VALUES
    ('11000000-0000-0000-0000-000000000001'::uuid, 'LvlTbl Float unaided',      1),
    ('11000000-0000-0000-0000-000000000001'::uuid, 'LvlTbl Glide 5 metres',     2),
    ('11000000-0000-0000-0000-000000000001'::uuid, 'LvlTbl Rotate to breathe',  3),
    ('11000000-0000-0000-0000-000000000001'::uuid, 'LvlTbl Tread water 30s',    4),
    ('11000000-0000-0000-0000-000000000001'::uuid, 'LvlTbl Enter and exit',     5),
    ('11000000-0000-0000-0000-000000000002'::uuid, 'LvlTbl Survival backstroke',1)
  ) AS v(level_id, label, sort_order)
 WHERE NOT EXISTS (
   SELECT 1 FROM tenant_level_skills s
    WHERE s.level_id = v.level_id AND s.label = v.label
 );

INSERT INTO students (id, full_name, tenant_id, assignment_status, is_active, level_id)
VALUES
  ('11000000-0000-0000-0000-0000000000a1'::uuid,'LvlTbl Child One',
   '70000000-0000-0000-0000-000000000001','unassigned', TRUE,
   '11000000-0000-0000-0000-000000000001'::uuid),
  ('11000000-0000-0000-0000-0000000000a2'::uuid,'LvlTbl Child Two',
   '70000000-0000-0000-0000-000000000001','unassigned', TRUE,
   '11000000-0000-0000-0000-000000000001'::uuid),
  ('11000000-0000-0000-0000-0000000000a3'::uuid,'LvlTbl Child Three',
   '70000000-0000-0000-0000-000000000001','unassigned', TRUE,
   '11000000-0000-0000-0000-000000000002'::uuid)
ON CONFLICT (id) DO NOTHING;

SELECT l.sort_order, l.label,
       (SELECT count(*) FROM tenant_level_skills s WHERE s.level_id = l.id) AS skills,
       (SELECT count(*) FROM students st WHERE st.level_id = l.id)          AS students
  FROM tenant_levels l
 WHERE l.label LIKE 'LvlTbl %'
 ORDER BY l.sort_order;

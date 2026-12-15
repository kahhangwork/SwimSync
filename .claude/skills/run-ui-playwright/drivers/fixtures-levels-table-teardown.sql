
DELETE FROM students WHERE full_name LIKE 'LvlTbl %';

DELETE FROM tenant_level_skills
 WHERE level_id IN (
   '11000000-0000-0000-0000-000000000001'::uuid,
   '11000000-0000-0000-0000-000000000002'::uuid,
   '11000000-0000-0000-0000-000000000003'::uuid
 );

DELETE FROM tenant_levels WHERE label LIKE 'LvlTbl %';

SELECT (SELECT count(*) FROM tenant_levels WHERE label LIKE 'LvlTbl %')      AS levels,
       (SELECT count(*) FROM students      WHERE full_name LIKE 'LvlTbl %')  AS students,
       (SELECT count(*) FROM tenant_level_skills WHERE label LIKE 'LvlTbl %') AS skills;

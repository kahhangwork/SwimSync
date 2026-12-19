WITH contacts AS (
  SELECT role::text AS source,phone AS raw FROM public.profiles
  UNION ALL
  SELECT 'provisional',provisional_contact_phone FROM public.students
), numbers AS (
  SELECT source,raw,regexp_replace(raw,'[[:space:]().-]','','g') AS digits FROM contacts
)
SELECT source,
  count(*) FILTER (WHERE nullif(btrim(raw),'') IS NULL) AS missing,
  count(*) FILTER (WHERE raw ~ '^[+][1-9][0-9]{6,14}$') AS international_shape,
  count(*) FILTER (WHERE digits ~ '^([+]?65|0065)?[89][0-9]{7}$' AND raw !~ '^[+]65[89][0-9]{7}$') AS sg_mobile_candidates,
  count(*) FILTER (WHERE nullif(btrim(raw),'') IS NOT NULL AND raw !~ '^[+][1-9][0-9]{6,14}$' AND digits !~ '^([+]?65|0065)?[89][0-9]{7}$') AS review
FROM numbers GROUP BY source ORDER BY source

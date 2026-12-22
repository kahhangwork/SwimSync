DROP POLICY tenant_logos_delete ON storage.objects;
DROP POLICY tenant_logos_update ON storage.objects;
DROP POLICY tenant_logos_insert ON storage.objects;
DROP POLICY tenant_logos_select ON storage.objects;
SELECT set_config('storage.allow_delete_query', 'true', false);
DELETE FROM storage.buckets b
 WHERE b.id = 'tenant-logos' AND NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id = b.id);
SELECT set_config('storage.allow_delete_query', '', false);

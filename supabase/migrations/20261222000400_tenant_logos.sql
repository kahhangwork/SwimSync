INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('tenant-logos', 'tenant-logos', TRUE, 1048576, ARRAY['image/png', 'image/jpeg'])
ON CONFLICT (id) DO UPDATE
  SET public = EXCLUDED.public, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;

CREATE POLICY tenant_logos_select ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'tenant-logos' AND EXISTS (
    SELECT 1 FROM public.tenants t
     WHERE objects.name = t.id::text || '/logo' AND public.has_admin_area(t.id, 'profile', 'edit')));

CREATE POLICY tenant_logos_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'tenant-logos' AND EXISTS (
    SELECT 1 FROM public.tenants t
     WHERE objects.name = t.id::text || '/logo' AND public.has_admin_area(t.id, 'profile', 'edit')));

CREATE POLICY tenant_logos_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'tenant-logos' AND EXISTS (
    SELECT 1 FROM public.tenants t
     WHERE objects.name = t.id::text || '/logo' AND public.has_admin_area(t.id, 'profile', 'edit')))
  WITH CHECK (bucket_id = 'tenant-logos' AND EXISTS (
    SELECT 1 FROM public.tenants t
     WHERE objects.name = t.id::text || '/logo' AND public.has_admin_area(t.id, 'profile', 'edit')));

CREATE POLICY tenant_logos_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'tenant-logos' AND EXISTS (
    SELECT 1 FROM public.tenants t
     WHERE objects.name = t.id::text || '/logo' AND public.has_admin_area(t.id, 'profile', 'edit')));

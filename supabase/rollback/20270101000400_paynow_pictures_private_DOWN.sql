CREATE POLICY paynow_qr_public_read ON storage.objects
  FOR SELECT
  USING (bucket_id = 'paynow-qr');
CREATE POLICY paynow_qr_tenant_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'paynow-qr'
    AND (is_platform_admin() OR has_admin_area(NULLIF((storage.foldername(name))[1], '')::uuid, 'billing', 'edit')));
CREATE POLICY paynow_qr_tenant_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'paynow-qr'
    AND (is_platform_admin() OR has_admin_area(NULLIF((storage.foldername(name))[1], '')::uuid, 'billing', 'edit')));
CREATE POLICY paynow_qr_tenant_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'paynow-qr'
    AND (is_platform_admin() OR has_admin_area(NULLIF((storage.foldername(name))[1], '')::uuid, 'billing', 'edit')));

UPDATE storage.buckets SET public = TRUE WHERE id = 'paynow-qr';

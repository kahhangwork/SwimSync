UPDATE storage.buckets SET public = FALSE WHERE id = 'paynow-qr';

DROP POLICY paynow_qr_public_read ON storage.objects;
DROP POLICY paynow_qr_tenant_insert ON storage.objects;
DROP POLICY paynow_qr_tenant_update ON storage.objects;
DROP POLICY paynow_qr_tenant_delete ON storage.objects;

import { supabase } from "@/lib/supabase";

const logos = () => supabase.storage.from("tenant-logos");
const pathOf = (tenantId: string) => `${tenantId}/logo`;

export function uploadLogoFile(tenantId: string, file: File) {
  return logos().upload(pathOf(tenantId), file, { upsert: true, contentType: file.type });
}

export function removeLogoFile(tenantId: string) {
  return logos().remove([pathOf(tenantId)]);
}

export function logoPublicUrl(tenantId: string) {
  return logos().getPublicUrl(pathOf(tenantId)).data.publicUrl;
}

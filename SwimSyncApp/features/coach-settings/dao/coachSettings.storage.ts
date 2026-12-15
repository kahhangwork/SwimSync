import { supabase } from "@/lib/supabase";

export const readImageBytes = async (uri: string) =>
  (await fetch(uri)).arrayBuffer();

export const uploadQrImage = (path: string, bytes: ArrayBuffer, contentType: string) =>
  supabase.storage
    .from("paynow-qr")
    .upload(path, bytes, { contentType, upsert: true });

export const qrPublicUrl = (path: string) =>
  supabase.storage
    .from("paynow-qr")
    .getPublicUrl(path);

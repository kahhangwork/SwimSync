
import { supabase } from "@/lib/supabase";

export async function authedFetch(path: string, body?: unknown) {
  const { data: session } = await supabase.auth.getSession();
  const res = await fetch(path, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${session.session?.access_token ?? ""}`,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const json = await res.json().catch(() => ({}));
  return { ok: res.ok, json };
}

export async function listAdmins() {
  const { data: session } = await supabase.auth.getSession();
  const res = await fetch("/api/list-admins", {
    headers: {
      Authorization: `Bearer ${session.session?.access_token ?? ""}`,
    },
  }).catch(() => null);
  if (!res?.ok) return null;
  return res.json().catch(() => null);
}

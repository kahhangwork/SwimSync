
import { apiFetch } from "@/lib/apiFetch";
import { supabase } from "@/lib/supabase";

export async function authedFetch(path: string, body?: unknown) {
  const { data: session } = await supabase.auth.getSession();
  return apiFetch(path, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${session.session?.access_token ?? ""}`,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

export async function listAdmins() {
  const { ok, json } = await authedFetch("/api/list-admins");
  return ok ? json : null;
}

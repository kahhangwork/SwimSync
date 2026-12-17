
import { apiFetch } from "@/lib/apiFetch";
import { supabase } from "@/lib/supabase";

export type ApiResult<T> = T & { error?: string };

export async function postAs<T>(
  path: string,
  body: unknown
): Promise<{ res: { ok: boolean }; json: ApiResult<T> }> {
  const { data: sess } = await supabase.auth.getSession();
  const { ok, json } = await apiFetch(path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${sess.session?.access_token ?? ""}`,
    },
    body: JSON.stringify(body),
  });
  return { res: { ok }, json };
}

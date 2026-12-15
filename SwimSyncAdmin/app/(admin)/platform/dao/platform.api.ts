
import { supabase } from "@/lib/supabase";

export type ApiResult<T> = T & { error?: string };

export async function postAs<T>(
  path: string,
  body: unknown
): Promise<{ res: Response; json: ApiResult<T> }> {
  const { data: sess } = await supabase.auth.getSession();
  const res = await fetch(path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${sess.session?.access_token ?? ""}`,
    },
    body: JSON.stringify(body),
  });
  return { res, json: await res.json().catch(() => ({})) };
}

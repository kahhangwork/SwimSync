
import { apiFetch } from "@/lib/apiFetch";
import { supabase } from "@/lib/supabase";

async function post(path: string, body: unknown) {
  const { data: session } = await supabase.auth.getSession();
  return apiFetch(path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${session.session?.access_token ?? ""}`,
    },
    body: JSON.stringify(body),
  });
}

export function createCoach(body: {
  name: string;
  email: string;
  phone: string;
  password: string;
}) {
  return post("/api/create-coach", body);
}

export function disableCoach(coachId: string, replacementCoachId: string | null) {
  return post("/api/disable-coach", { coachId, replacementCoachId });
}

export function reactivateCoach(coachId: string) {
  return post("/api/reactivate-coach", { coachId });
}

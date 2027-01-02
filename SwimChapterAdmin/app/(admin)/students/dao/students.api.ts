
import { apiFetch } from "@/lib/apiFetch";
import { supabase } from "@/lib/supabase";

export async function inviteParent(studentId: string, email: string) {
  const {
    data: { session },
  } = await supabase.auth.getSession();

  return apiFetch("/api/invite-parent", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${session?.access_token ?? ""}`,
    },
    body: JSON.stringify({ student_id: studentId, email }),
  });
}

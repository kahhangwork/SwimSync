import { supabase } from "@/lib/supabase";

export async function updateStudentLevel(studentId: string, levelId: string | null, currentLevel: string | null) {
  const unconfirmed = { error: { code: "", message: "Level change unconfirmed. Reload before trying again." } };
  try {
    let query = supabase
      .from("students")
      .update({ level_id: levelId })
      .eq("id", studentId);
    query = currentLevel === null ? query.is("level_id", null) : query.eq("level_id", currentLevel);
    const { data, error } = await query.select("id, level_id");
    if (error) return { error };
    if (data?.length !== 1 || data[0].id !== studentId || data[0].level_id !== levelId) return unconfirmed;
    return { error: null };
  } catch {
    return unconfirmed;
  }
}

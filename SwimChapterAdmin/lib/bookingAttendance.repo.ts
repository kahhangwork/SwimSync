import { readTableRows } from "./readTableRows";
import { supabase } from "./supabase";

type Booking = { student_id: string; session_date: string };
const key = (b: Booking) => b.student_id + ":" + b.session_date;

export async function loadAttendance(bookings: readonly Booking[]) {
  try {
    const pairs = [...new Map(bookings.map(b => [key(b), b])).values()];
    const result = [];
    for (let i = 0; i < pairs.length; i += 80) {
      const batch = pairs.slice(i, i + 80);
      const wanted = new Set(batch.map(key));
      const students = [...new Set(batch.map(b => b.student_id))];
      const dates = [...new Set(batch.map(b => b.session_date))];
      const rows = await readTableRows((from, to) => supabase.from("attendance")
        .select("id, student_id, lesson_sessions!inner(session_date)", { count: "exact" })
        .in("student_id", students).in("lesson_sessions.session_date", dates)
        .order("id").range(from, to), row => {
        if (!students.includes(row.student_id) || !dates.includes(row.lesson_sessions?.session_date)) {
          throw new Error("Unexpected booking attendance.");
        }
        return row.id;
      });
      for (const { student_id, lesson_sessions } of rows) {
        if (wanted.has(key({ student_id, session_date: lesson_sessions.session_date }))) {
          result.push({ student_id, lesson_sessions });
        }
      }
    }
    return { data: result, error: null };
  } catch {
    return { data: null, error: { message: "Could not check booking attendance." } };
  }
}

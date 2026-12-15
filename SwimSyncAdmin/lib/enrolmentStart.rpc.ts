
import { supabase } from "./supabase";

export type EnrolmentMode = "add" | "change";

export const fetchStartBounds = (classId: string) =>
  supabase.rpc("enrolment_start_bounds", { p_class_id: classId });

export const setEnrolmentStart = (
  studentId: string,
  classId: string,
  startsOn: string | null,
  mode: EnrolmentMode
) =>
  supabase.rpc("set_enrolment_start", {
    p_student_id: studentId,
    p_class_id: classId,
    p_starts_on: startsOn,
    p_mode: mode,
  });

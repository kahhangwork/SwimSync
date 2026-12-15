
import { supabase } from "@/lib/supabase";
import { removeFromClass } from "@/lib/studentStatus";

export { fetchMarkableFloor } from "@/lib/markableFloor";

export const removeStudentFromClass = (studentId: string, classId: string) =>
  removeFromClass(supabase, studentId, classId);

import { supabase } from "@/lib/supabase";
import * as studentStatus from "@/lib/studentStatus";
import type { Assert, Extends, Rpc } from "@/lib/database.overrides";

export function studentPackageCoverage(from: number, to: number) {
  return supabase.rpc("student_package_coverage", {}, { count: "exact" }).order("student_id").range(from, to);
}

export type AssignClassShadowArgs = {
  p_class_id: string;
  p_coach_id: string;
  p_effective_from: string | null;
};
type _CheckAssignClassShadowArgs = Assert<Extends<AssignClassShadowArgs, Rpc<"assign_class_shadow">["Args"]>>;
export function assignClassShadow(args: AssignClassShadowArgs) {
  return supabase.rpc("assign_class_shadow", args);
}

export type EndClassShadowArgs = {
  p_class_id: string;
  p_coach_id: string;
  p_effective_to: string | null;
};
type _CheckEndClassShadowArgs = Assert<Extends<EndClassShadowArgs, Rpc<"end_class_shadow">["Args"]>>;
export function endClassShadow(args: EndClassShadowArgs) {
  return supabase.rpc("end_class_shadow", args);
}

export { setClassPrice } from "@/lib/classPrice.rpc";

export type SetClassCoachArgs = {
  p_class_id: string;
  p_coach_id: string;
  p_from: string;
  p_expected: string;
  p_until: string;
};
export function setClassCoach(args: SetClassCoachArgs) {
  return supabase.rpc("set_class_coach", args);
}

export type SetClassLengthArgs = {
  p_class_id: string;
  p_minutes: number;
  p_from: string;
  p_expected: number;
  p_until: string;
};
export function setClassLength(args: SetClassLengthArgs) {
  return supabase.rpc("set_class_length", args);
}

export function classCoachTerms(classId: string) {
  return supabase.rpc("class_coach_terms", { p_class_ids: [classId] });
}

export type ScheduleExtraLessonArgs = {
  p_class_id: string;
  p_date: string;
  p_reason: string;
};
type _CheckScheduleExtraLessonArgs = Assert<Extends<ScheduleExtraLessonArgs, Rpc<"schedule_extra_lesson">["Args"]>>;
export function scheduleExtraLesson(args: ScheduleExtraLessonArgs) {
  return supabase.rpc("schedule_extra_lesson", args);
}

export type CancelLessonArgs = {
  p_class_id: string;
  p_date: string;
  p_reason: string;
};
type _CheckCancelLessonArgs = Assert<Extends<CancelLessonArgs, Rpc<"cancel_lesson">["Args"]>>;
export function cancelLesson(args: CancelLessonArgs) {
  return supabase.rpc("cancel_lesson", args);
}

export function deactivateClass(args: { p_class_id: string }) {
  return supabase.rpc("deactivate_class", args);
}

export function reactivateClass(args: { p_class_id: string }) {
  return supabase.rpc("reactivate_class", args);
}

export const removeFromClass = (studentId: string, classId: string) =>
  studentStatus.removeFromClass(supabase, studentId, classId);

export type RenameStudentArgs = { p_student_id: string; p_new_name: string };
type _CheckRenameStudentArgs = Assert<Extends<RenameStudentArgs, Rpc<"rename_student">["Args"]>>;
export function renameStudent(args: RenameStudentArgs) {
  return supabase.rpc("rename_student", args);
}

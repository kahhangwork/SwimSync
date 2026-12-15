import { canMark, roleNotice, type LessonRole } from "@/lib/coachRoster";

export { isShowingDate } from "@/lib/attendanceSession";

export function roleView(role: LessonRole) {
  const readOnly = !canMark(role);
  const notice = roleNotice(role);
  return { readOnly, notice };
}

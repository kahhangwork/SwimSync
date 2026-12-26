
import { notifyCreditNoteEmails } from "@/lib/creditNoteEmail";
import { supabase } from "@/lib/supabase";

export function cancelLesson(classId: string, date: string, reason: string) {
  return supabase.rpc("cancel_lesson", { p_class_id: classId, p_date: date, p_reason: reason });
}

export function restoreLesson(classId: string, date: string) {
  return supabase.rpc("restore_lesson", { p_class_id: classId, p_date: date });
}

export function assignSessionCoach(classId: string, date: string, coachId: string) {
  return supabase.rpc("assign_session_coach", { p_class_id: classId, p_session_date: date, p_coach_id: coachId });
}

export function bookMakeup(classId: string, date: string, studentId: string, homeClassId: string | null) {
  return supabase.rpc("book_makeup", { p_class_id: classId, p_session_date: date, p_student_id: studentId, p_home_class_id: homeClassId });
}

export function bookTrial(classId: string, date: string, studentId: string) {
  return supabase.rpc("book_trial", { p_class_id: classId, p_session_date: date, p_student_id: studentId });
}

export function recordAbsenceNotice(studentId: string, classId: string, date: string) {
  return supabase.rpc("record_absence_notice", { p_student_id: studentId, p_class_id: classId, p_session_date: date });
}

export function withdrawAbsenceNotice(noticeId: string) {
  return supabase.rpc("withdraw_absence_notice", { p_notice_id: noticeId });
}

export function cancelTrialBooking(bookingId: string) {
  return supabase.rpc("cancel_trial_booking", { p_booking_id: bookingId });
}

export function cancelMakeupBooking(bookingId: string) {
  return supabase.rpc("cancel_makeup_booking", { p_booking_id: bookingId });
}

export function recordAbsenceMessage(studentId: string, classId: string, date: string, receivedAt: string, reason: string) {
  return supabase.rpc("record_absence_message", {
    p_student: studentId, p_class: classId, p_date: date, p_received_at: receivedAt, p_reason: reason,
  });
}

export function readUndoReasons(sessionId: string) {
  return supabase.rpc("absence_undo_reasons", { p_session: sessionId });
}

export function readLessonWaivers(school: string, sessionId: string) {
  return supabase.rpc("lesson_waiver_status", { p_school: school, p_session: sessionId }, { count: "exact" });
}

export function reviewHistoryPage(school: string, sessionId: string, from: number, to: number) {
  return supabase.rpc("lesson_review_history", { p_school: school, p_session: sessionId }, { count: "exact" })
    .range(from, to);
}

export function undoAbsenceCharge(sessionId: string, studentId: string, reason: string) {
  return supabase.rpc("undo_absence_charge", { p_session: sessionId, p_student: studentId, p_reason: reason });
}

export function emailCreditNotes(sessionId: string) {
  return notifyCreditNoteEmails(supabase, sessionId);
}

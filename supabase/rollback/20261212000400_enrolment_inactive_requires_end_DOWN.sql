-- Rollback for 20261212000400: drop the "inactive enrolment must record when it
-- ended" CHECK. No data was changed by the UP (no back-fill), so nothing to undo.
ALTER TABLE public.student_class_enrolments
  DROP CONSTRAINT IF EXISTS student_class_enrolments_inactive_requires_unenrolled_at;

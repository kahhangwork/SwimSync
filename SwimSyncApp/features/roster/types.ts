import type { LessonProgress } from "@/lib/attendanceSummary";

export type Student = {
  id: string;
  full_name: string;
  date_of_birth: string | null;
  level_label: string | null;
  level_note: string | null;
  level_skills: string[];
};

export type Session = {
  id: string | null;
  session_date: string;
  progress: LessonProgress;
  summary: string;
  cancelled?: boolean;
  cancelReason?: string | null;
};

export type ClassInfo = {
  title: string;
  day_of_week: string;
  start_time: string;
  end_time: string;
  location_name: string;
};

export type Guest = { id: string; full_name: string; session_date: string };

export type Extra = { id: string; session_date: string; reason: string };

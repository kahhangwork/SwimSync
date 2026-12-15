import type { LessonProgress } from "@/lib/attendanceSummary";
import type { LessonRole } from "@/lib/coachRoster";

export type WeekLesson = {
  classId: string;
  date: string;
  startTime: string;
  endTime: string;
  title: string;
  location: string;
  locationId: string | null;
  sessionId: string | null;
  progress: LessonProgress;
  summary: string;
  students: number;
  guests: number;
  role: LessonRole;
  cancelled: boolean;
};

export type BacklogItem = {
  class_id: string;
  class_title: string;
  date: string;
  session_id: string | null;
  progress: LessonProgress;
  summary: string;
};

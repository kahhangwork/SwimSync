import type { DbStatus, LessonProgress } from "@/lib/attendanceSummary";
import type { LessonRole } from "@/lib/coachRoster";

export type TopStatus = "unmarked" | "present" | "absent" | "cancelled" | "trial" | "holiday";
export type DBStatus =
  | "present"
  | "absent"
  | "cancelled_rain"
  | "cancelled_coach"
  | "trial_paid"
  | "trial_free"
  | "holiday";

export type StudentRow = {
  id: string;
  full_name: string;
  attendedOnly?: boolean;
  isTrial?: boolean;
  isMakeup?: boolean;
};

export type AttState = {
  top: TopStatus;
  sub: string | null;
};

export type Informed = Pick<ReadonlySet<string>, "has">;

export type LessonChild = {
  id: string;
  name: string;
  guest: "Make-up" | "Trial" | null;
  status: DbStatus | null;
};

export type WeekLesson = {
  classId: string;
  date: string;
  startTime: string;
  endTime: string;
  title: string;
  location: string;
  locationId: string | null;
  address: string | null;
  colour: string | null;
  sessionId: string | null;
  progress: LessonProgress;
  summary: string;
  students: number;
  guests: number;
  children: LessonChild[];
  told: string[];
  role: LessonRole;
  classCoach: string | null;
  cancelled: boolean;
  cancelReason: string | null;
};

export type BacklogItem = {
  class_id: string;
  class_title: string;
  date: string;
  session_id: string | null;
  progress: LessonProgress;
  summary: string;
  lesson: WeekLesson;
};

export type CoachChild = {
  id: string;
  name: string;
  classes: { title: string; dayOfWeek: string; startTime: string }[];
};

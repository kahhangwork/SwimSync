
import type { DayOfWeek } from "@/lib/lessonDates";
import type { Rpc } from "@/lib/database.overrides";
import type { DbStatus, RosterKind } from "./domain/lessonMarking";

export type ClassInfo = {
  id: string;
  title: string;
  day_of_week: DayOfWeek;
  start_time: string;
  end_time: string;
  location_name: string;
  coach_id: string;
  category_id: string;
  colour: string | null;
  capacity: number | null;
  is_active: boolean;
  deactivated_at: string | null;
};

export type RosterRow = {
  studentId: string;
  name: string;
  kind: RosterKind;
  bookingId: string | null;
  expected: boolean;
  prev: DbStatus | null;
  marked?: Marked;
};

export type Marked = { at: string; by: string | null };

export type AbsenceNotice = { id: string; received_at: string; source?: string };
export type LessonReviewEvent = Rpc<"lesson_review_history">["Returns"][number] & { actorName: string | null };
export type Notices = ReadonlyMap<string, AbsenceNotice>;
export type Marks = Record<string, DbStatus | null>;

export type CoachOpt = { id: string; name: string; email?: string | null; disabledOn?: string };

export type EligibleKid = {
  id: string;
  full_name: string;
  date_of_birth: string | null;
  home_classes: Pick<ClassInfo, "id" | "title" | "category_id" | "day_of_week" | "start_time">[];
  home_class_titles: string[];
};

export type SaveMsg = { kind: "ok" | "error"; text: string } | null;

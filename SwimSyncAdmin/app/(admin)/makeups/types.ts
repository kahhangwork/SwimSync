import type { DayOfWeek } from "@/lib/lessonDates";

export type Booking = {
  id: string;
  session_date: string;
  student_id: string;
  student_name: string;
  date_of_birth?: string | null;
  class_id: string;
  class_title: string;
  class_colour: string | null | undefined;
  marked: boolean;
};

export type ClassRow = {
  id: string;
  title: string;
  day_of_week: DayOfWeek;
  start_time: string;
  category_id: string;
};

export type EligibleKid = {
  id: string;
  full_name: string;
  home_classes: ClassRow[];
};

export type LivePackage = {
  parent_id: string;
  student_id: string | null;
  category_id: string | null;
  start_date: string;
  expires_on: string | null;
  live_lessons_remaining: number;
};

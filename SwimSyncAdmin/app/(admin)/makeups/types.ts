import type { DayOfWeek } from "@/lib/lessonDates";

export type Booking = {
  id: string;
  session_date: string;
  student_id: string;
  student_name: string;
  class_id: string;
  class_title: string;
  marked: boolean;
};

export type ClassRow = {
  id: string;
  title: string;
  day_of_week: DayOfWeek;
  category_id: string;
};

export type EligibleKid = {
  id: string;
  full_name: string;
  home_classes: { id: string; title: string; category_id: string }[];
};

export type LivePackage = {
  parent_id: string;
  student_id: string | null;
  category_id: string | null;
  expires_on: string;
  live_lessons_remaining: number;
};

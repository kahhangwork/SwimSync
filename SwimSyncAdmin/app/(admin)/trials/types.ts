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

export type ClassRow = { id: string; title: string; day_of_week: DayOfWeek; start_time: string };
export type Category = { id: string; name: string; rate: number | null };

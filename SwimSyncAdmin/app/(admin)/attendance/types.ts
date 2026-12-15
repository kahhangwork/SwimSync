import type { DayOfWeek } from "@/lib/lessonDates";


export type AttendanceRow = {
  id: string;
  student_id: string;
  student_name: string;
  class_id: string;
  class_title: string;
  session_date: string;
  status: string;
  main_coach_id: string | null;
  is_cover: boolean;
  shadow_coach_ids: string[];
};

export type RawAttendanceRow = {
  id: string;
  student_id: string;
  student_name: string;
  class_id: string;
  class_title: string;
  session_date: string;
  status: string;
  lesson_session_id: string;
};

export type MakeupClass = {
  id: string;
  title: string;
  day_of_week: DayOfWeek;
  category_id: string;
  is_active: boolean;
};

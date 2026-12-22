import type { SearchQuery } from "@/lib/tableQuery";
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

export type MakeupClass = {
  id: string;
  title: string;
  day_of_week: DayOfWeek;
  start_time: string;
  category_id: string;
  is_active: boolean;
  colour: string | null;
};

export type AttendanceColumn = "student_name" | "class_title" | "coach_name" | "session_date" | "status";
export type AttendanceQuery = SearchQuery<AttendanceColumn | "from" | "to", AttendanceColumn, "student" | "class" | "coach">;
export type AttendanceRecord = AttendanceRow & {
  lesson_session_id: string;
  coach_name: string | null;
  shadow_coach_names: string[];
};

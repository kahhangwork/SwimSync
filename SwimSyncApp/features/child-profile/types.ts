import type { GradeLevel, LevelSkill } from "@/lib/skillProgress";
import type { Enums } from "@/lib/database.overrides";

export type ChildDetail = {
  id: string;
  full_name: string;
  date_of_birth: string | null;
  gender: string | null;
  level_label: string | null;
  level_note: string | null;
  level_skills: LevelSkill[];
  skill_grades: Record<string, string>;
  scale: GradeLevel[];
  notes: string | null;
  assignment_status: Enums<"assignment_status">;
  is_active: boolean;
  classes: {
    coach_name: string | null;
    day: string | null;
    time: string | null;
    location: string | null;
    location_address: string | null;
    location_notes: string | null;
  }[];
  outstanding_amount: number;
  credit_balance: number;
};

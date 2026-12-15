export type Skill = { id: string; label: string; sort_order: number };

export type Level = {
  id: string;
  label: string;
  sort_order: number;
  note: string | null;
  student_count: number;
  inactive_count: number;
  skills: Skill[];
};

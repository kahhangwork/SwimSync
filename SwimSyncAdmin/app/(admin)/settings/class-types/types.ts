export type ClassType = {
  id: string;
  name: string;
  default_capacity: number | null;
  default_product_id: string | null;
  class_count: number;
};

export type TrialRate = { category_id: string; rate: number };

export type PackageOption = {
  id: string;
  name: string;
  category_id: string | null;
  is_active: boolean;
  lesson_count: number;
  rate_per_lesson: number;
};

export type Cell = number | string | null;
export type ClassTypeValues = Record<string, Cell>;

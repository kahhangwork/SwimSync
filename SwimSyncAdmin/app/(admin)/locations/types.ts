export type Location = {
  id: string;
  name: string;
  address: string | null;
  notes: string | null;
  sort_order: number;
  active_class_count: number;
  retired_class_count: number;
};

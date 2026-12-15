import { supabase } from "@/lib/supabase";
import type { Enums } from "@/lib/database.overrides";

export const fetchChildForEdit = (id: string) =>
  supabase
    .from("students")
    .select("full_name, date_of_birth, gender, notes")
    .eq("id", id)
    .single();

export type ChildEdit = {
  full_name: string;
  date_of_birth: string;
  gender: Enums<"gender_type">;
  notes: string | null;
};

export const updateChild = (id: string, changes: ChildEdit) =>
  supabase
    .from("students")
    .update(changes)
    .eq("id", id);

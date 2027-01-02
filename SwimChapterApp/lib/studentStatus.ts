
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.overrides";

type RpcClient = Pick<SupabaseClient<Database>, "rpc">;

export type FamilyChild = {
  student_id: string;
  full_name: string;
  is_self: boolean;
};

export async function removeFromClass(
  db: RpcClient,
  studentId: string,
  classId: string
): Promise<{ error?: string }> {
  const { error } = await db.rpc("close_student_enrolment", {
    p_student_id: studentId,
    p_set_inactive: false,
    p_class_id: classId,
  });
  return error ? { error: error.message } : {};
}

export async function familyActiveChildren(
  db: RpcClient,
  studentId: string
): Promise<{ children: FamilyChild[]; error?: string }> {
  const { data, error } = await db.rpc("family_active_children", {
    p_student_id: studentId,
  });
  if (error) return { children: [], error: error.message };
  return { children: (data as FamilyChild[]) ?? [] };
}

export async function setStudentsActive(
  db: RpcClient,
  studentIds: string[],
  active: boolean
): Promise<{ error?: string }> {
  const { error } = await db.rpc("set_students_active", {
    p_student_ids: studentIds,
    p_active: active,
  });
  return error ? { error: error.message } : {};
}

export async function setStudentInactive(
  db: RpcClient,
  studentId: string
): Promise<{ error?: string }> {
  return await setStudentsActive(db, [studentId], false);
}

export async function setFamilyActive(
  db: RpcClient,
  parentId: string,
  tenantId: string,
  active: boolean,
  studentIds: string[]
): Promise<{ error?: string }> {
  const { error } = await db.rpc("set_parent_tenant_active", {
    p_parent_id: parentId,
    p_tenant_id: tenantId,
    p_active: active,
    p_student_ids: studentIds,
  });
  return error ? { error: error.message } : {};
}

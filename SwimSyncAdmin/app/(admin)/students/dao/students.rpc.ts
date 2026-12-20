
import type { Gender } from "@/lib/gender";
import { supabase } from "@/lib/supabase";
import * as studentStatus from "@/lib/studentStatus";


export const familyActiveChildren = (studentId: string) =>
  studentStatus.familyActiveChildren(supabase, studentId);

export const setStudentsActive = (studentIds: string[], active: boolean) =>
  studentStatus.setStudentsActive(supabase, studentIds, active);

export const removeFromClass = (studentId: string, classId: string) =>
  studentStatus.removeFromClass(supabase, studentId, classId);

export const studentMergeContact = (
  survivorId: string,
  duplicateId: string,
  action: "review" | "merge" | "correct" | "clear",
  version = "",
  phone = "",
) =>
  supabase.rpc("student_merge_contact", {
    p_survivor_id: survivorId,
    p_duplicate_id: duplicateId,
    p_action: action,
    p_version: version,
    p_phone: phone,
  });

export const renameStudent = (studentId: string, newName: string) =>
  supabase.rpc("rename_student", {
    p_student_id: studentId,
    p_new_name: newName,
  });

export const setStudentGender = (studentId: string, gender: Gender) =>
  supabase.rpc("set_student_gender", { p_student_id: studentId, p_gender: gender });

export const fetchPackageCoverage = () =>
  supabase.rpc("student_package_coverage");

export const findRosterDuplicates = (args: {
  p_tenant_id: string | null;
  p_full_name: string;
  p_phone: string | null;
  p_dob: string | null;
}) => supabase.rpc("find_roster_duplicates", args);

export const addUnclaimedStudent = (args: {
  p_class_id: string;
  p_full_name: string;
  p_kind: "ongoing";
  p_date_of_birth: string | null;
  p_contact_phone: string | null;
  p_contact_email: string | null;
  p_starts_on: string | null;
  p_gender: Gender;
}) => supabase.rpc("add_unclaimed_student", args);

export const setStudentDateOfBirth = (studentId: string, dob: string | null) =>
  supabase.rpc("set_student_date_of_birth", { p_student_id: studentId, p_dob: dob });

export const setParentContact = (parentId: string, fullName: string, phone: string | null) =>
  supabase.rpc("set_parent_contact", { p_parent_id: parentId, p_full_name: fullName, p_phone: phone });

export const unlinkParentFromStudent = (parentId: string, studentId: string) =>
  supabase.rpc("unlink_parent_from_student", { p_parent_id: parentId, p_student_id: studentId });

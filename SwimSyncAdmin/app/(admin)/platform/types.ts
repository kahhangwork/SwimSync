
export type TenantRow = {
  tenant_id: string;
  display_name: string;
  join_code: string;
  active_students: number;
  active_classes: number;
  coaches: number;
  staff_without_rate: number;
  last_attendance_date: string | null;
  sessions_this_month: number;
  sessions_fully_marked: number;
  last_month_billing: "sealed" | "open" | "never run";
  active_families: number;
  admin_email: string | null;
  admin_status: "none" | "invited" | "active";
  suspended_at: string | null;
};

export type TenantAdminOption = {
  profile_id: string;
  email: string;
  full_name: string;
  is_owner: boolean;
  is_disabled: boolean;
};

export type StrandedParent = {
  parent_id: string;
  full_name: string | null;
  email: string | null;
  joined_at: string;
};

export type StudentRow = {
  id: string;
  full_name: string;
  tenant_id: string;
  assignment_status: string;
  is_active: boolean;
};

export type MoveShown = {
  from_tenant_id: string | null;
  enrolment_ids: string[] | null;
  credit: number | null;
  stranded_credit: number | null;
};

export type PendingMove = {
  studentId: string;
  tenantId: string;
  studentName: string;
  oldTenantName: string;
  newTenantName: string;
  classTitles: string[] | null;
  credit: number;
  strandedCredit: number;
  checkFailed: boolean;
  shown: MoveShown;
};

export type FamilyStatusRow = {
  parent_id: string;
  tenant_id: string;
  parent_name: string;
  email: string;
  tenant_name: string;
  family_active: boolean;
  children: { full_name: string; is_active: boolean }[];
};

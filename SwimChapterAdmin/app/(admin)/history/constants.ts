export const ENTITY_TYPES = [
  "Student",
  "Class",
  "Profile",
  "Tenant",
  "ParentTenant",
  "lesson_session",
  "Coach",
];

export const ENTITY_LABELS: Readonly<Record<string, string>> = {
  Tenant: "Business",
  TenantRole: "Role",
  ParentTenant: "Family",
  lesson_session: "Lesson",
  credit_note: "Credit note",
  parent_package: "Package",
  referral: "Referral",
};

export const UUID = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;

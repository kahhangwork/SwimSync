export const ENTITY_TYPES = [
  "Student",
  "Class",
  "Profile",
  "Tenant",
  "ParentTenant",
  "lesson_session",
  "Coach",
];

export const ROW_LIMIT = 1000;

export const sgDayStart = (date: string) => `${date}T00:00:00+08:00`;
export const sgDayEnd = (date: string) => `${date}T23:59:59+08:00`;

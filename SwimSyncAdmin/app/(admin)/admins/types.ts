
export type AdminRow = {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  isOwner: boolean;
  isCoach: boolean;
  status: "active" | "invited" | "deactivated" | null;
  roleId: string | null;
};

export type RoleOption = {
  id: string;
  name: string;
  standardKey: string | null;
  grid: import("@/lib/permissions").Grid;
};

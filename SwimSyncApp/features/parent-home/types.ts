
export type Child = {
  id: string;
  full_name: string;
  assignment_status: "unassigned" | "assigned";
  is_active: boolean;
  classes: ChildClass[];
  trial: { class_title: string; session_date: string } | null;
  makeup: { class_title: string; session_date: string } | null;
};

export type ChildClass = {
  coach_name: string | null;
  day: string | null;
  time: string | null;
  location: string | null;
};

export type PendingClaim = {
  id: string;
  claimed_name: string;
  status: "pending" | "declined";
  created_at: string;
};

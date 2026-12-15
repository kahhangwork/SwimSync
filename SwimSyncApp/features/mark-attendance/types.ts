
export type TopStatus = "unmarked" | "present" | "absent" | "cancelled" | "trial" | "holiday";
export type DBStatus =
  | "present"
  | "absent"
  | "cancelled_rain"
  | "cancelled_coach"
  | "trial_paid"
  | "trial_free"
  | "holiday";

export type StudentRow = {
  id: string;
  full_name: string;
  attendedOnly?: boolean;
  isTrial?: boolean;
  isMakeup?: boolean;
};

export type AttState = {
  top: TopStatus;
  sub: string | null;
};


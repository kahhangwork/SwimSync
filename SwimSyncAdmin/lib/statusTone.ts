
export type StatusTone = "neutral" | "info" | "warning" | "danger" | "success";

const TONES: Record<string, StatusTone> = {
  Paid: "success",
  Present: "success",
  Assigned: "success",
  Active: "success",
  Converted: "success",
  Applied: "success",
  "Credit Applied": "success",
  Used: "success",
  Closed: "success",
  Marked: "success",
  Approved: "success",
  "Nothing to bill": "success",
  Claimed: "info",
  Pending: "info",
  Reserved: "info",
  Trial: "info",
  Outstanding: "warning",
  Due: "warning",
  Unassigned: "warning",
  "Not billed yet": "warning",
  Open: "warning",
  "Not marked": "warning",
  "Partly marked": "warning",
  Overdue: "danger",
  "Blocks billing": "danger",
  Failed: "danger",
  Absent: "neutral",
  Cancelled: "neutral",
  "Public Holiday": "neutral",
  Inactive: "neutral",
  Disabled: "neutral",
  Void: "neutral",
  Reversed: "neutral",
  Available: "neutral",
  Expired: "neutral",
  "Not Marked": "neutral",
  "Not run yet": "neutral",
  Declined: "neutral",
  Withdrawn: "neutral",
};

export function knownTone(status: string): StatusTone | undefined {
  const own = (k: string) => (Object.prototype.hasOwnProperty.call(TONES, k) ? TONES[k] : undefined);
  return own(status) ?? own(status.split(/ \(| · /)[0]);
}

export function statusTone(status: string): StatusTone {
  return knownTone(status) ?? "neutral";
}

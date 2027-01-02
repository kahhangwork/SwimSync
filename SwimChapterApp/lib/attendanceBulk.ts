
export type BulkTop = "present" | "absent" | "cancelled";

export type BulkOption = {
  label: string;
  top: BulkTop;
  sub: "rain" | "coach" | null;
};

export const SET_ALL_OPTIONS: BulkOption[] = [
  { label: "Present", top: "present", sub: null },
  { label: "Absent", top: "absent", sub: null },
  { label: "Cancelled — Rain", top: "cancelled", sub: "rain" },
  { label: "Cancelled — Coach", top: "cancelled", sub: "coach" },
];

export type BulkState = { top: BulkTop; sub: "rain" | "coach" | null };

export function applyBulkStatus<T>(
  studentIds: string[],
  current: Record<string, T>,
  next: BulkState
): Record<string, T | BulkState> {
  const result: Record<string, T | BulkState> = { ...current };
  for (const id of studentIds) {
    result[id] = {
      top: next.top,
      sub: next.sub,
    };
  }
  return result;
}

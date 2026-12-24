const WINDOW_GUARD_MESSAGE = /^That lesson \([^)]+\) /;

export const ATTENDANCE_GUARD_SQLSTATES = ["AN001", "AN002", "CN001", "CN002", "PK001", "TR003"] as const;

export const changedMeanwhile = (code: string | undefined) => code === "AN001" || code === "AN002" || code === "TR003";

export type Reader = "coach" | "admin";

export function attendanceSaveErrorMessage(
  code: string | undefined,
  dbMessage?: string,
  reader: Reader = "coach"
): string {
  if (code === "AN001" || code === "AN002") {
    return (
      dbMessage ||
      "Something about this lesson changed while you had it open. None of your changes were saved. Open the lesson again and check the marks."
    );
  }
  if (code === "CN001") {
    return "This lesson's credit was already applied to an invoice, so re-marking it present was refused. None of your changes were saved. " +
      (reader === "admin" ? "Void" : "Ask your admin to void") +
      " this lesson's credit note on the Credit notes page, then mark it again.";
  }
  if (code === "CN002") {
    return "This lesson's credit note was voided and the charge it left has already been billed or written off, so re-marking it was refused. None of your changes were saved. " +
      (reader === "admin" ? "Reverse" : "Ask your admin to reverse") +
      " that charge, then mark it again.";
  }
  if (code === "PK001") {
    return (
      dbMessage ||
      "A family package can't cover an earlier unmarked lesson. None of your changes were saved — mark the earlier lesson first, then this one."
    );
  }
  if (code === "TR003") {
    return dbMessage || "A booking for this lesson was cancelled, so no mark can be saved for that child. None of your changes were saved. Open the lesson again to take them off the list.";
  }
  if (code === "P0001" && dbMessage && WINDOW_GUARD_MESSAGE.test(dbMessage)) {
    return dbMessage;
  }
  return "Failed to save attendance. Please try again.";
}

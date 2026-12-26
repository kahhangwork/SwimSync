const WINDOW_GUARD_MESSAGE = /^That lesson \([^)]+\) /;

export const ATTENDANCE_GUARD_SQLSTATES = ["AN001", "AN002", "CN001", "CN002", "PK001", "PV003", "PV004", "TR001", "TR003", "TR004"] as const;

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
  if (code === "PV003") {
    return reader === "admin"
      ? "None of your changes were saved. A school admin must review the holiday change and confirm it."
      : "None of your changes were saved. Ask your admin to review and confirm the holiday change.";
  }
  if (code === "PV004") {
    const reason = reader === "admin"
      ? "This attendance record has a waiver history and can't be deleted."
      : "This attendance record can't be deleted.";
    return reason + " None of your changes were saved. Correct the mark instead.";
  }
  if (code === "TR001") {
    return (
      dbMessage ||
      "A lesson already on an invoice can't change between Present and a paid trial. None of your changes were saved — mark that child Absent to credit it in full, then collect the right price separately."
    );
  }
  if (code === "TR003") {
    return (
      dbMessage ||
      "A trial or make-up in this lesson was cancelled. None of your changes were saved — open the lesson again to see who is still on the list, then mark it."
    );
  }
  if (code === "TR004") {
    return "This child already attended a regular lesson or a paid trial at this school and can't take a trial. None of your changes were saved. " +
      (reader === "admin" ? "Cancel" : "Ask your admin to cancel") +
      " the trial booking if the child didn't attend, or record a regular lesson if they did.";
  }
  if (code === "P0001" && dbMessage && WINDOW_GUARD_MESSAGE.test(dbMessage)) {
    return dbMessage;
  }
  return "Failed to save attendance. Please try again.";
}

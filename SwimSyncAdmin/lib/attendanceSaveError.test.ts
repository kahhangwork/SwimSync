
import { describe, expect, it } from "vitest";
import { ATTENDANCE_GUARD_SQLSTATES, attendanceSaveErrorMessage } from "./attendanceSaveError";

describe("attendanceSaveErrorMessage (admin copy)", () => {
  it("returns the DB message verbatim for a PK001 (package out-of-order guard)", () => {
    const db = "Mark 3 Oct first — the package has 1 lesson left. (Ava · Dolphins Fri 4pm)";
    expect(attendanceSaveErrorMessage("PK001", db)).toBe(db);
  });

  it("never sends a PK001 to the retry-forever line, even with no DB text", () => {
    for (const empty of [undefined, ""]) {
      expect(attendanceSaveErrorMessage("PK001", empty)).not.toMatch(/try again/i);
    }
  });

  it("CN001 keeps its own recovery text; anything else is the generic retry", () => {
    expect(attendanceSaveErrorMessage("CN001", "raw")).toMatch(/credit notes page/i);
    expect(attendanceSaveErrorMessage("23505", "raw")).toBe("Failed to save attendance. Please try again.");
  });
  it("gives every attendance guard SQLSTATE its own message, never the retry-forever line (§7.324)", () => {
    for (const code of ATTENDANCE_GUARD_SQLSTATES) {
      for (const db of [undefined, ""]) {
        const msg = attendanceSaveErrorMessage(code, db);
        expect(msg).not.toMatch(/try again/i);
        expect(msg).toMatch(/none of your changes were saved/i);
      }
    }
  });

  it("tells an admin what to do, never to ask an admin", () => {
    expect(attendanceSaveErrorMessage("CN001", undefined, "admin")).toMatch(/saved\. Void this lesson's credit note/);
    expect(attendanceSaveErrorMessage("CN002", undefined, "admin")).toMatch(/saved\. Reverse that charge/);
    for (const code of ATTENDANCE_GUARD_SQLSTATES) expect(attendanceSaveErrorMessage(code, undefined, "admin")).not.toMatch(/your admin/i);
  });

  it("returns the DB message verbatim for a TR001, so the child is named", () => {
    const db = "Ava: this lesson is already on an invoice as a paid trial, so it can't be changed to Present.";
    expect(attendanceSaveErrorMessage("TR001", db)).toBe(db);
    expect(attendanceSaveErrorMessage("TR001", "")).toMatch(/absent/i);
  });

  it("returns the DB message verbatim for a TR003, and otherwise says to open the lesson again", () => {
    const db = "Cal: this booking was cancelled, so no mark can be saved.";
    expect(attendanceSaveErrorMessage("TR003", db)).toBe(db);
    expect(attendanceSaveErrorMessage("TR003", "")).toMatch(/open the lesson again/i);
  });

  it("directs a holiday change to a school admin for review", () => {
    expect(attendanceSaveErrorMessage("PV003")).toMatch(/ask your admin to review.*holiday/i);
    expect(attendanceSaveErrorMessage("PV003", "", "admin")).toMatch(/review.*holiday.*confirm/i);
  });

  it("explains how to correct a protected attendance record without deleting it", () => {
    expect(attendanceSaveErrorMessage("PV004")).toMatch(/can't be deleted.*correct the mark/i);
    expect(attendanceSaveErrorMessage("PV004", "", "admin")).toMatch(/waiver history.*can't be deleted.*correct the mark/i);
  });

  it("explains why a trial is blocked and how to resolve the booking", () => {
    for (const reader of ["coach", "admin"] as const) {
      const message = attendanceSaveErrorMessage("TR004", undefined, reader);
      expect(message).toMatch(/already attended a regular lesson or a paid trial/i);
      expect(message).toMatch(/cancel the trial.*record.*regular lesson/i);
    }
  });

  it.each(["PV003", "PV004", "TR004"])("registers %s and keeps private details out of the refusal", (code) => {
    expect(ATTENDANCE_GUARD_SQLSTATES).toContain(code);
    for (const reader of ["coach", "admin"] as const) {
      const message = attendanceSaveErrorMessage(code, "private reason", reader);
      expect(message).not.toMatch(/private reason|try again/i);
      expect(message).toMatch(/none of your changes were saved/i);
    }
  });

  it("names the refusal + recovery for a CN002 (voided note, charge already billed)", () => {
    const msg = attendanceSaveErrorMessage("CN002");
    expect(msg).toMatch(/admin/i);
    expect(msg).toMatch(/reverse/i);
  });
});

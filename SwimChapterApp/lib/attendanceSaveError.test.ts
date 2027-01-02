import { ATTENDANCE_GUARD_SQLSTATES, attendanceSaveErrorMessage, changedMeanwhile } from "./attendanceSaveError";

describe("attendanceSaveErrorMessage", () => {
  it("names the refusal + recovery for a CN001 (spent-credit) rollback", () => {
    const msg = attendanceSaveErrorMessage("CN001");
    expect(msg).toMatch(/void/i);
    expect(msg).toMatch(/admin/i);
    expect(msg).toMatch(/credit notes page/i);
    expect(msg).toMatch(/none of your changes were saved/i);
    expect(msg).not.toMatch(/contact support/i);
  });

  it("returns the DB message verbatim for a PK001 (package out-of-order guard)", () => {
    const db = "Mark 3 Oct first — the package has 1 lesson left. (Ava · Dolphins Fri 4pm)";
    expect(attendanceSaveErrorMessage("PK001", db)).toBe(db);
  });

  it.each(["AN001", "AN002", "TR003"])("passes on the database's words for %s, which name the child", (code) => {
    const db = "The school was just told that Ava can't come. Nothing was saved. Check the marks, then save again.";
    expect(attendanceSaveErrorMessage(code, db)).toBe(db);
    expect(changedMeanwhile(code)).toBe(true);
    expect(changedMeanwhile("PK001")).toBe(false);
  });

  it("never sends a PK001 to the retry-forever line, even with no DB text", () => {
    for (const empty of [undefined, ""]) {
      const msg = attendanceSaveErrorMessage("PK001", empty);
      expect(msg).not.toMatch(/try again/i);
      expect(msg).toMatch(/earlier/i);
      expect(msg).toMatch(/none of your changes were saved/i);
    }
  });

  it("returns the marking-window guard's message verbatim (P0001)", () => {
    for (const db of [
      "That lesson (06 Sept 2026) is closed. Attendance can be marked back to 01 Oct 2026; an earlier lesson sits behind an invoice already sent, so it needs a credit note rather than a late mark.",
      "That lesson (15 Oct 2026) has not happened yet — attendance cannot be marked ahead of time.",
      "That lesson (06 Oct 2026) was cancelled by your business's admin. Restore it on the admin panel before recording attendance.",
    ]) {
      expect(attendanceSaveErrorMessage("P0001", db)).toBe(db);
    }
  });

  it("keeps the generic line for any OTHER P0001", () => {
    expect(attendanceSaveErrorMessage("P0001", "Your business is suspended.")).toBe(
      "Failed to save attendance. Please try again."
    );
    expect(attendanceSaveErrorMessage("P0001", "")).toBe(
      "Failed to save attendance. Please try again."
    );
    expect(attendanceSaveErrorMessage("23514", "That lesson (06 Sept 2026) is closed.")).toBe(
      "Failed to save attendance. Please try again."
    );
  });

  it("falls back to the generic retry for any other error", () => {
    expect(attendanceSaveErrorMessage("23505")).toBe(
      "Failed to save attendance. Please try again."
    );
    expect(attendanceSaveErrorMessage(undefined)).toBe(
      "Failed to save attendance. Please try again."
    );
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

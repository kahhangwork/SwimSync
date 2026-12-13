// The mapper is a byte-identical copy of the coach app's (attendanceSave.drift.test.ts),
// but the admin build runs it — so its behaviour is pinned here too, not only the bytes.

import { describe, expect, it } from "vitest";
import { ATTENDANCE_GUARD_SQLSTATES, attendanceSaveErrorMessage } from "./attendanceSaveError";

describe("attendanceSaveErrorMessage (admin copy)", () => {
  // Wave 6 D6: the package out-of-order guard refuses with PK001; its message
  // names the date, child and class, and it is the only route forward (§7.67).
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

  it("names the refusal + recovery for a CN002 (voided note, charge already billed)", () => {
    const msg = attendanceSaveErrorMessage("CN002");
    expect(msg).toMatch(/admin/i);
    expect(msg).toMatch(/reverse/i);
  });
});

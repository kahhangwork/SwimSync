import { describe, it, expect } from "vitest";
import { creditAfterMove } from "./moveStudentWarning";

const NOBODY = new Set<string>();

describe("creditAfterMove — the family's credit, and the part a cross-business move would strand", () => {
  it("sums every linked parent's balance (⚠ RISK fable — not just one)", () => {
    expect(
      creditAfterMove(
        [{ parent_id: "p1", credit_balance: 40 }, { parent_id: "p2", credit_balance: 12.5 }],
        NOBODY
      )
    ).toEqual({ credit: 52.5, strandedCredit: 52.5 });
  });

  it("strands only the credit of a parent with no other child there", () => {
    expect(
      creditAfterMove(
        [{ parent_id: "p1", credit_balance: 40 }, { parent_id: "p2", credit_balance: 12.5 }],
        new Set(["p1"])
      )
    ).toEqual({ credit: 52.5, strandedCredit: 12.5 });
  });

  it("coerces PostgREST's numeric-as-string", () => {
    expect(creditAfterMove([{ parent_id: "p1", credit_balance: "40.00" }], NOBODY)).toEqual({
      credit: 40,
      strandedCredit: 40,
    });
  });

  it("treats a null balance as zero", () => {
    expect(
      creditAfterMove(
        [{ parent_id: "p1", credit_balance: null }, { parent_id: "p2", credit_balance: 8 }],
        NOBODY
      ).credit
    ).toBe(8);
  });

  it("is zero for a family with no balance rows", () => {
    expect(creditAfterMove([], NOBODY)).toEqual({ credit: 0, strandedCredit: 0 });
  });
});

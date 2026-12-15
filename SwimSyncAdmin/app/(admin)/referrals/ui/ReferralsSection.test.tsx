import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ReferralsSection } from "./ReferralsSection";
import type { Referral } from "../types";


const row = (id: string, status: string): Referral => ({
  id, referrer: "Ann", referee: `Friend ${id}`, status, void_reason: status === "void" ? "same_household" : null,
  created_at: "2026-11-01T02:00:00Z", converted_at: status === "converted" ? "2026-11-05T02:00:00Z" : null,
});

describe("ReferralsSection — Void referral", () => {
  it("exactly one Void referral button for one pending, one converted and one void row", () => {
    render(<ReferralsSection referrals={[row("r1", "converted"), row("r2", "pending"), row("r3", "void")]}
                             busy={false} onVoid={() => {}} />);
    expect(screen.getAllByRole("button", { name: "Void referral" })).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Void" })).toBeNull();
  });

  it("passes the row's own id", () => {
    const onVoid = vi.fn();
    render(<ReferralsSection referrals={[row("r1", "converted"), row("r2", "pending")]} busy={false} onVoid={onVoid} />);
    fireEvent.click(screen.getByRole("button", { name: "Void referral" }));
    expect(onVoid).toHaveBeenCalledWith("r2");
  });

  it("is disabled while busy", () => {
    render(<ReferralsSection referrals={[row("r2", "pending")]} busy={true} onVoid={() => {}} />);
    expect((screen.getByRole("button", { name: "Void referral" }) as HTMLButtonElement).disabled).toBe(true);
  });
});

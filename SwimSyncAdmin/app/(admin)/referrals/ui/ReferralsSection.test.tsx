import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ReferralsSection } from "./ReferralsSection";
import type { Referral } from "../types";


const row = (id: string, status: string): Referral => ({
  id, referrerId: "origin", refereeId: "friend-" + id, referrer: "Ann", referee: `Friend ${id}`, status, void_reason: status === "void" ? "same_household" : null,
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

const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const search = (value: string) => fireEvent.change(screen.getByLabelText("Search referrals"), { target: { value } });

it("pages joined times before filtering by Singapore date or void reason and retains total", () => {
  const referrals = Array.from({ length: 51 }, (_, i) => ({
    ...row(String(i), i === 0 ? "void" : "pending"),
    created_at: i === 0 ? "2026-10-31T15:59:59Z" : "2026-10-31T16:00:00." + String(i).padStart(6, "0") + "Z",
  }));
  render(<ReferralsSection count={51} referrals={referrals} busy={false} onVoid={vi.fn()} />);
  expect(screen.getAllByRole("row")[1].textContent).toContain("Friend 50");
  expect(screen.queryByText("Friend 0")).toBeNull();
  click("Next");
  expect(screen.getByText("Friend 0")).toBeTruthy();
  search("2026-11-01");
  expect(screen.getByTestId("list-count").textContent).toBe("Showing 50 of 51 referrals");
  search("same_household");
  expect(screen.getByTestId("list-count").textContent).toBe("Showing 1 of 51 referrals");
  expect(screen.getByText("Friend 0")).toBeTruthy();
  click("Clear all");
  expect(screen.getByText("1–50 of 51")).toBeTruthy();
});

it("intersects referrer and friend selections and voids the matching ID", async () => {
  const onVoid = vi.fn();
  const referrals = [row("a", "pending"), row("b", "pending"), { ...row("c", "pending"), referrerId: "other", referrer: "Other" }];
  render(<ReferralsSection referrals={referrals} busy={false} onVoid={onVoid} />);
  click("Filters");
  expect(screen.getAllByRole("option").map(o => o.textContent)).toEqual(["Referrer", "Friend", "Joined", "Status", "Converted"]);
  fireEvent.click(await screen.findByRole("checkbox", { name: "Ann" }));
  click("Apply");
  click("Filters");
  fireEvent.change(screen.getByLabelText("Filter column"), { target: { value: "referee" } });
  fireEvent.click(await screen.findByRole("checkbox", { name: "Friend b" }));
  expect(screen.queryByRole("checkbox", { name: "Friend c" })).toBeNull();
  click("Apply");
  click("Void referral");
  expect(onVoid.mock.calls).toEqual([["b"]]);
});

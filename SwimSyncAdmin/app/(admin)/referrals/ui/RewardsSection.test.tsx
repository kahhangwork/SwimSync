import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { RewardsSection } from "./RewardsSection";

const rewards = Array.from({ length: 51 }, (_, i) => ({
  id: String(i), beneficiaryId: "family-" + i, beneficiary: "Family " + i, kind: i === 0 ? "referee_first" : "manual", onInvoice: null,
  status: i === 0 ? "available" : "reserved", earned_at: "2020-12-31T16:00:00." + String(i).padStart(6, "0") + "Z",
  expires_at: i === 0 ? "2021-01-31T16:00:00Z" : null, void_reason: null,
}));
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const search = (value: string) => fireEvent.change(screen.getByLabelText("Search rewards"), { target: { value } });

it("sorts earned instants before paging and searches displayed kind and SGT expiry", () => {
  const onGrant = vi.fn();
  render(<RewardsSection rewards={rewards} busy={false} onVoid={vi.fn()} onGrant={onGrant} />);
  expect(screen.getAllByRole("row")[1].textContent).toContain("Family 50");
  expect(screen.queryByText("Family 0")).toBeNull();
  click("Next");
  expect(screen.getByText("Family 0")).toBeTruthy();
  search("never");
  expect(screen.getAllByRole("row")).toHaveLength(51);
  search("Friend's first");
  expect(screen.getByText("Family 0")).toBeTruthy();
  search("2021-02-01");
  expect(screen.getByText("Expired")).toBeTruthy();
  click("Grant a reward");
  expect(onGrant).toHaveBeenCalledTimes(1);
});

it("filters by derived expiry while preserving the stored-status void rule", async () => {
  const onVoid = vi.fn();
  render(<RewardsSection rewards={rewards} busy={false} onVoid={onVoid} onGrant={vi.fn()} />);
  click("Filters");
  expect(screen.getAllByRole("option").map(o => o.textContent)).toEqual(["Beneficiary", "Kind", "Status", "Earned", "Expires"]);
  fireEvent.change(screen.getByLabelText("Filter column"), { target: { value: "status" } });
  fireEvent.click(await screen.findByRole("checkbox", { name: "Expired" }));
  expect(screen.queryByRole("checkbox", { name: "Available" })).toBeNull();
  click("Apply");
  click("Void");
  expect(onVoid.mock.calls).toEqual([["0"]]);
});

it("says when a reward went on a monthly invoice", () => {
  render(<RewardsSection rewards={[{ ...rewards[0], status: "used", onInvoice: "on the Dec 2026 invoice" }, { ...rewards[1], status: "used" }]} busy={false} onVoid={vi.fn()} onGrant={vi.fn()} />);
  expect(screen.getAllByText("on the Dec 2026 invoice")).toHaveLength(1);
});

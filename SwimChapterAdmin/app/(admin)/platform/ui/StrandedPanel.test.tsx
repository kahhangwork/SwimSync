import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { StrandedPanel } from "./StrandedPanel";

const rows = Array.from({ length: 51 }, (_, i) => ({
  parent_id: "parent-" + i, full_name: "Family " + i, email: "mail-" + i,
  joined_at: i === 0 ? "2026-11-30T15:59:59Z" : "2026-11-30T16:00:00." + String(i).padStart(6, "0") + "Z",
}));
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const search = (value: string) => fireEvent.change(screen.getByLabelText("Search stranded parents"), { target: { value } });

it("orders registration instants before paging, searches SGT days and retains the overall count", () => {
  render(<StrandedPanel stranded={rows} />);
  expect(screen.getAllByRole("row")[1].textContent).toContain("Family 50");
  expect(screen.queryByText("Family 0")).toBeNull();
  click("Next");
  expect(screen.getByText("Family 0")).toBeTruthy();
  search("2026-12-01");
  expect(screen.queryByText("Family 0")).toBeNull();
  expect(screen.getAllByRole("row")).toHaveLength(51);
  search("30 Nov");
  expect(screen.getByText("mail-0")).toBeTruthy();
  expect(screen.getByRole("heading").textContent).toContain("(51)");
  search("mail-49");
  expect(screen.getByText("Family 49")).toBeTruthy();
  click("Clear all");
  expect(screen.getByText("1–50 of 51")).toBeTruthy();
});

it("offers three filters and distinguishes namesakes even with missing email", async () => {
  render(<StrandedPanel stranded={[rows[0], { ...rows[1], full_name: "Family 0", email: null }]} />);
  click("Filters");
  expect(screen.getAllByRole("option").map(o => o.textContent)).toEqual(["Parent", "Email", "Registered"]);
  fireEvent.click(await screen.findByRole("checkbox", { name: /Family 0.*parent-1/ }));
  click("Apply");
  expect(screen.queryByText("mail-0")).toBeNull();
  expect(screen.getAllByRole("row")).toHaveLength(2);
});

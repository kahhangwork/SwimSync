import { expect, it, vi } from "vitest";
import { render, fireEvent, screen } from "@testing-library/react";
import { FamilyStatusSection } from "./FamilyStatusSection";

it("keeps business-specific children together and filters across the entire match set", async () => {
  const families = Array.from({ length: 51 }, (_, i) => ({
    parent_id: "parent", tenant_id: "t" + i, parent_name: "Same", email: "test", tenant_name: "School " + i,
    family_active: i !== 50, children: i === 50 ? [{ full_name: "Child", is_active: true }] : [],
  }));
  render(<FamilyStatusSection families={families} famSearch="Same" setFamSearch={vi.fn()} famMessage={null} onSearch={vi.fn()} />);
  const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
  expect(screen.getByText("1–50 of 51")).toBeTruthy();
  click("Filters");
  expect(screen.getAllByRole("option").map(o => o.textContent)).toEqual(["Parent", "Email", "Business", "Family", "Children there"]);
  fireEvent.change(screen.getByLabelText("Filter column"), { target: { value: "tenant_name" } });
  fireEvent.click(await screen.findByRole("checkbox", { name: "School 50" }));
  click("Apply");
  expect(screen.getByText("Child")).toBeTruthy();
  expect(screen.getByText("Inactive")).toBeTruthy();
  expect(screen.getAllByRole("row")).toHaveLength(2);
  click("Clear all");
  click("Children there");
  click("Children there");
  expect(screen.getAllByRole("row")[1].textContent).toContain("School 50");
});

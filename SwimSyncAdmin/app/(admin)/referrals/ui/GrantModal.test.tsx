import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { GrantModal } from "./GrantModal";

it("requires a listed family when the selected family disappears", () => {
  const props = { open: true, error: null, busy: false, onClose: vi.fn(), grantParent: "p1",
    setGrantParent: vi.fn(), grantReason: "", setGrantReason: vi.fn(), onGrant: vi.fn() };
  const current = { parent_id: "p1", membership_id: "m1", name: "Family", code: null, disabled_at: null };
  const { rerender } = render(<GrantModal {...props} memberships={[current]} />);
  const button = screen.getByRole("button", { name: "Grant" });
  expect(button).toHaveProperty("disabled", false);
  rerender(<GrantModal {...props} memberships={[{ ...current, parent_id: "p2", membership_id: "m2" }]} />);
  expect(screen.getByRole("combobox")).toHaveProperty("value", "");
  expect(button).toHaveProperty("disabled", true);
  fireEvent.click(button);
  expect(props.onGrant).not.toHaveBeenCalled();
});

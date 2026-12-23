import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { controlledTableSort } from "@/components/Table";
import type { CreditNoteRow } from "../types";
import { CreditNotesTable } from "./CreditNotesTable";

const note: CreditNoteRow = {
  id: "n1", reference_number: "CN-1", student_id: "s1", student_name: "Emma Tan", parent_name: "Wei Ling Ong",
  amount: 30, reason: "Rain", linked_invoice_id: null, created_at: "2026-12-01", status: "available",
  email_sent_at: null, email_state: "SENT", tenant_id: "t1", applied_to_invoice_id: null, has_applications: false,
};

function show(over: { visible?: CreditNoteRow[]; loading?: boolean; narrowed?: boolean } = {}) {
  return render(<CreditNotesTable readOnly loading={false} narrowed={false} visible={[]} covMap={new Map()}
    sort={controlledTableSort({ key: "created_at", dir: "desc" }, vi.fn())}
    viewer={{ role: null, tenantId: null, adminDisabled: true }} voidOpen={null} setVoidOpen={vi.fn()}
    voidReason="" setVoidReason={vi.fn()} voiding={new Set()} voidError={{}} onVoid={vi.fn()}
    resending={new Set()} resendError={{}} onResend={vi.fn()} {...over} />);
}

it("the cells read as before, with initials for the child and a green tag once emailed", () => {
  const { container } = show({ visible: [note] });
  const cells = [...container.querySelectorAll("tbody td")];
  expect(cells.slice(0, 5).map((cell) => cell.textContent)).toEqual(["CN-1", "Emma Tan", "Wei Ling Ong", "−S$30.00", "Rain"]);
  expect(cells.map((cell) => cell.querySelector("[data-initials]")?.getAttribute("data-initials") ?? null).slice(0, 5))
    .toEqual([null, "ET", null, null, null]);
  expect(screen.getByText("Emailed").className).toContain("text-status-success-text");
  expect(screen.getByText("Available").className).toContain("text-status-info-text");
});

it("no credit notes yet is not the same as none that match", () => {
  const { container, unmount } = show();
  expect(container.textContent).toBe("No credit notes yet.One appears when a billed lesson is changed to absent or cancelled.");
  expect(container.querySelector("svg")).toBeTruthy();
  unmount();
  show({ narrowed: true });
  screen.getByRole("cell", { name: "No credit notes match these filters." });
  expect(screen.queryByText("No credit notes yet.")).toBeNull();
});

it("says Loading while the list is on its way", () => {
  show({ loading: true });
  screen.getByRole("cell", { name: "Loading…" });
});

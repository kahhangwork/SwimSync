import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ReminderQueue, type QueueRow } from "./ReminderQueue";

const STAMP = "2026-09-30T17:30:00Z";

const row = (over: Partial<QueueRow> = {}): QueueRow => ({
  id: "inv-1",
  parent_name: "Alice Tan",
  student_names: "Ben Tan",
  net_amount: 85,
  reference_number: "INV-2026-0001",
  reminded_at: STAMP,
  wa_number: "6591234567",
  raw_phone: "91234567",
  due_date: "2026-11-26",
  is_overdue: false,
  ...over,
});

describe("ReminderQueue copy: a reminded row is a chat opened, never a message sent", () => {
  it("the explainer and the row stamp say opened, and nothing says sent or reminded", () => {
    const onOpenChat = vi.fn();
    render(<ReminderQueue open onClose={() => {}} rows={[row()]} onOpenChat={onOpenChat} />);
    const text = document.body.textContent ?? "";
    expect(text).toContain("press Send in WhatsApp");
    expect(text).toContain("Opening it does not send a message");
    fireEvent.click(screen.getByRole("button", { name: "About WhatsApp reminders" }));
    expect(screen.getByText(/when the chat opened/)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/\b(sent|reminded)\b/i);
    expect(onOpenChat).not.toHaveBeenCalled();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(text).toContain("chat opened 01/10/2026");
    expect(text).not.toMatch(/\bsent\b/i);
    expect(text).not.toMatch(/\breminded\b/i);
    fireEvent.click(screen.getByRole("button", { name: /Open next chat — Alice Tan/ }));
    expect(onOpenChat).toHaveBeenCalledWith("inv-1");
    expect(document.body.textContent ?? "").not.toMatch(/\bsent\b/i);
  });
});

it("says who isn't listed, and what to do when the list is empty", () => {
  const { rerender } = render(<ReminderQueue open onClose={() => {}} rows={[row()]} onOpenChat={() => {}} />);
  expect(document.body.textContent).toContain("Parents who say they have paid aren’t listed.");
  rerender(<ReminderQueue open onClose={() => {}} rows={[]} onOpenChat={() => {}} />);
  expect(document.body.textContent).toContain("Nobody here needs a reminder. If a parent says they have paid, check your bank, then press Confirm payment.");
});

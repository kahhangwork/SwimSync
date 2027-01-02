import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import type { ComponentProps } from "react";
import { PACKAGE_FUNDED_REASON, type BillingMonthRow } from "@/lib/billingMonths";
import type { UndeliveredEmail } from "../domain/undeliveredEmails";
import { BillingMonthsCard } from "./BillingMonthsCard";


const month = (m: string, state: BillingMonthRow["state"] = "closed"): BillingMonthRow => ({
  month: m,
  state,
  needsAttention: false,
  reason: null,
  period: null,
  recentRuns: [],
});

const email = (invoiceId: string, billingMonth: string): UndeliveredEmail => ({
  invoiceId,
  billingMonth,
  reference: `INV-${invoiceId}`,
  parentName: `Parent ${invoiceId}`,
  claimedAt: "2026-09-01T02:00:00+00:00",
});

function renderCard(overrides: Partial<ComponentProps<typeof BillingMonthsCard>> = {}) {
  const props: ComponentProps<typeof BillingMonthsCard> = {
    rows: [month("2026-08"), month("2026-07")],
    loaded: true,
    loadError: null,
    showAll: false,
    setShowAll: vi.fn(),
    expanded: null,
    setExpanded: vi.fn(),
    staleNote: null,
    onSelectMonth: vi.fn(),
    onOpenUnclaimed: vi.fn(),
    onOpenBlocked: vi.fn(),
    recordedLater: [],
    undelivered: [],
    undeliveredError: null,
    resendingInvoice: new Set(),
    resendInvoiceError: {},
    onResendInvoice: vi.fn(),
    ...overrides,
  };
  render(<BillingMonthsCard {...props} />);
  return props;
}

describe("BillingMonthsCard — Nothing to bill (Wave 6 D2)", () => {
  it("labels a package-funded month and says Generate is optional", () => {
    renderCard({
      rows: [{ ...month("2026-08", "package_funded"), reason: PACKAGE_FUNDED_REASON }],
    });
    const row = screen.getByTestId("billing-month-2026-08");
    expect(row.getAttribute("data-state")).toBe("package_funded");
    expect(row.textContent).toMatch(/Nothing to bill/);
    expect(row.textContent).toMatch(/All package-funded\. Generate to close it for Accounting \(optional\)\./);
  });
});

describe("BillingMonthsCard — may not have arrived", () => {
  it("shows no count when no invoice email is MAY_HAVE_SENT", () => {
    renderCard();
    expect(screen.queryByText(/may not have arrived/)).toBeNull();
  });

  it("shows the count on the month that has them, on a closed month too, and only there", () => {
    renderCard({ undelivered: [email("a", "2026-08"), email("b", "2026-08")] });
    expect(screen.getByText("2 invoice emails may not have arrived")).toBeTruthy();
    expect(screen.getAllByText(/may not have arrived/)).toHaveLength(1);
  });

  it("opens a list with one Resend per email, each wired to its invoice", () => {
    const props = renderCard({ undelivered: [email("a", "2026-08"), email("b", "2026-08")] });
    expect(screen.queryByText("Parent a")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Review: 2 invoice emails may not have arrived, Aug 2026" }));
    expect(screen.getByText("Parent a")).toBeTruthy();
    expect(screen.getByText("INV-b")).toBeTruthy();
    const buttons = screen.getAllByRole("button", { name: "Resend" });
    expect(buttons).toHaveLength(2);
    fireEvent.click(buttons[1]);
    expect(props.onResendInvoice).toHaveBeenCalledWith("b");
  });

  it("a resend in flight disables that row's button; its error shows inline", () => {
    renderCard({
      undelivered: [email("a", "2026-08"), email("b", "2026-08")],
      resendingInvoice: new Set(["a"]),
      resendInvoiceError: { b: "The email service refused it." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Review: 2 invoice emails may not have arrived, Aug 2026" }));
    expect((screen.getByRole("button", { name: "Sending…" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("The email service refused it.")).toBeTruthy();
  });

  it("counts an email in a month the card is not showing", () => {
    renderCard({ undelivered: [email("z", "2025-01")] });
    expect(screen.getByText(/1 invoice email may not have arrived in months not shown/)).toBeTruthy();
  });
});

describe("BillingMonthsCard — a closed month (§7.259: invoices_issued counts only the sealing run)", () => {
  it("shows its close date and never the sealing run's invoice count", () => {
    renderCard({
      showAll: true,
      rows: [
        {
          ...month("2026-08"),
          period: { billing_month: "2026-08", completed_at: "2026-09-22T04:00:00+00:00" },
        },
      ],
    });
    const row = screen.getByTestId("billing-month-2026-08");
    expect(row.textContent).toMatch(/Closed on 22 Sept/);
    expect(row.textContent).not.toMatch(/\binvoices?\b/i);
  });
});

describe("BillingMonthsCard — a run that stopped with a message", () => {
  it.each([
    ["invoice_write_failed", "1 family was not billed: the invoice could not be saved. Press Generate again."],
    ["class_without_price", "Tadpoles (3 lessons) is still priced S$0. Set the price, then generate again."],
  ])("shows the engine's message in the run history, not the raw status %s", (status, message) => {
    renderCard({
      expanded: "2026-08",
      rows: [{
        ...month("2026-08", "open"),
        recentRuns: [{
          id: "r1", billing_month: "2026-08", ran_at: "2026-09-14T01:00:00Z", ran_by_name: "Owner",
          mode: "manual", status, sealed: false, invoices_created: 4,
          unclaimed_billable: 0, earlier_unbilled_month: null, blocking: null,
          unclaimed_students: null, message, error: null,
        }],
      }],
    });
    const row = screen.getByTestId("billing-month-2026-08");
    expect(row.textContent).toContain(message);
    expect(row.textContent).not.toContain(status);
  });
});

describe("BillingMonthsCard — Past months", () => {
  it("folds closed months with nothing left to do, and says how many", () => {
    const props = renderCard();
    expect(screen.queryByTestId("billing-month-2026-08")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Past months 2 closed, latest Aug 2026" }));
    expect(props.setShowAll).toHaveBeenCalledWith(true);
  });

  it("keeps a closed month out of the fold when lessons were recorded after it was billed", () => {
    const later = { student_id: "s", student_name: "Noah", lessons: 2, earliest_session_date: "2026-08-03", latest_session_date: "2026-08-10", billing_month: "2026-08" };
    renderCard({ recordedLater: [later] });
    expect(screen.getByTestId("billing-month-2026-08").textContent).toContain("2 lessons recorded after billing");
    expect(screen.getByRole("button", { name: "Past months 1 more, all closed" })).toBeTruthy();
  });
});

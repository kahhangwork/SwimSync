import { describe, it, expect, beforeEach, vi } from "vitest";
import { act, render, screen, waitFor, fireEvent } from "@testing-library/react";
import AccountingPage from "./page";

const { state, rpcMock } = vi.hoisted(() => {
  const state = {
    myId: "me",
    ownerId: "me",
    months: ["2026-07"] as string[],
    summary: null as Record<string, unknown> | null,
    tenantsError: false,
    authError: false,
  };
  const rpcMock = vi.fn(async (name: string) => {
    if (name === "accounting_months") {
      return { data: state.months.map((m) => ({ billing_month: m })), error: null };
    }
    return { data: state.summary ? [state.summary] : [], error: null };
  });
  return { state, rpcMock };
});

const permState = vi.hoisted(() => ({
  status: "ready" as "ready" | "loading",
  tenantId: "t1",
  isOwner: false,
  perms: { levels: { operations: "edit", profile: "none", admins: "none", pricing: "none",
    billing: "none", packages: "none", wages: "none", accounting: "none" } as Record<string, string> },
}));
vi.mock("@/components/PermissionsProvider", () => ({ usePermissions: () => permState }));

vi.mock("@/lib/supabase", () => ({
  supabase: {
    auth: {
      getUser: async () =>
        state.authError
          ? { data: { user: null }, error: { message: "auth down" } }
          : { data: { user: { id: state.myId } }, error: null },
    },
    from: () => ({
      select: async () =>
        state.tenantsError
          ? { data: null, error: { message: "tenants down" } }
          : { data: [{ id: "t1", owner_profile_id: state.ownerId }], error: null },
    }),
    rpc: rpcMock,
  },
}));

const FINAL = {
  revenue: "190.00", revenue_invoiced: "150.00", revenue_settlements: "40.00",
  revenue_gross: "180.00", revenue_package_applied: "10.00",
  revenue_credit_applied: "20.00", revenue_balance_adjustment: "15.00",
  outstanding: "100.00", wages: "180.00", net: "10.00", wages_state: "final",
  revenue_packages: "0.00", revenue_package_refunds: "0.00",
};

const RUN_PAYOUTS = {
  ...FINAL, wages: null, net: null, wages_state: "run_payouts",
};

beforeEach(() => {
  rpcMock.mockClear();
  state.myId = "me";
  state.ownerId = "me";
  state.months = ["2026-07"];
  state.summary = FINAL;
  state.tenantsError = false;
  state.authError = false;
  permState.status = "ready";
  permState.perms.levels.accounting = "none";
  permState.perms.levels.billing = "none";
});

describe("AccountingPage owner gate", () => {
  it("shows the owner-only notice to a co-admin and fires NO accounting RPC", async () => {
    state.ownerId = "someone-else";
    render(<AccountingPage />);
    await screen.findByTestId("owner-only-notice");
    expect(screen.queryByTestId("tile-revenue")).toBeNull();
    await waitFor(() => expect(rpcMock).not.toHaveBeenCalled());
  });

  it("shows figures to a co-admin whose ROLE includes Accounting", async () => {
    state.ownerId = "someone-else";
    permState.perms.levels.accounting = "view";
    render(<AccountingPage />);
    const revenue = await screen.findByTestId("tile-revenue");
    expect(revenue.textContent).toContain("S$190.00");
  });

  it("fires nothing and refuses nothing while the role is still loading", async () => {
    state.ownerId = "someone-else";
    permState.status = "loading";
    render(<AccountingPage />);
    await waitFor(() => expect(rpcMock).not.toHaveBeenCalled());
    expect(screen.queryByTestId("owner-only-notice")).toBeNull();
  });

  it("shows figures to the owner", async () => {
    render(<AccountingPage />);
    const revenue = await screen.findByTestId("tile-revenue");
    expect(revenue.textContent).toContain("S$190.00");
  });
});

describe("AccountingPage wages withholding", () => {
  it("run_payouts renders NO number for wages or net — only the prompt", async () => {
    state.summary = RUN_PAYOUTS;
    render(<AccountingPage />);
    const wages = await screen.findByTestId("tile-wages");
    const net = await screen.findByTestId("tile-net");
    expect(wages.textContent).toContain("Run coach payouts to see");
    expect(wages.textContent).not.toContain("S$");
    expect(net.textContent).not.toContain("S$");
  });

  it("final state shows the wage and net figures", async () => {
    render(<AccountingPage />);
    const wages = await screen.findByTestId("tile-wages");
    const net = await screen.findByTestId("tile-net");
    expect(wages.textContent).toContain("S$180.00");
    expect(net.textContent).toContain("S$10.00");
  });
});

describe("AccountingPage money bars", () => {
  const widths = () => screen.getAllByTestId("bar").map((b) => (b.firstElementChild as HTMLElement).style.width);
  const words = () => screen.getAllByTestId("money-bar").map((b) => b.textContent);

  it("draws invoices, packages and wages against the largest of them", async () => {
    state.summary = { ...FINAL, revenue_invoiced: "200.00", revenue_packages: "50.00", wages: "100.00" };
    render(<AccountingPage />);
    await screen.findByText("Net in July 2026");
    expect(words()).toEqual(["InvoicesS$200.00Paid S$115.00Outstanding S$100.00S$15.00 prior-month debit was added", "Packages soldS$50.00", "WagesS$100.00"]);
    expect(widths()).toEqual(["100%", "25%", "50%"]);
  });

  it("fills the invoices bar solid only as far as families have paid", async () => {
    state.summary = {
      ...FINAL, revenue_invoiced: "1000.00", revenue_balance_adjustment: "0.00", outstanding: "250.00",
      revenue_packages: "2000.00", wages: "0.00",
    };
    render(<AccountingPage />);
    expect((await screen.findByTestId("invoice-payments")).textContent).toBe("Paid S$750.00Outstanding S$250.00");
    const [invoices, packages] = screen.getAllByTestId("bar").map((b) => b.firstElementChild as HTMLElement);
    expect(invoices.style.width).toBe("50%");
    expect((invoices.firstElementChild as HTMLElement).style.width).toBe("75%");
    expect(packages.firstElementChild).toBeNull();
  });

  it("shows an empty bar and no paid line in a month with no invoices", async () => {
    state.summary = {
      ...FINAL, revenue_invoiced: "0.00", revenue_balance_adjustment: "0.00", outstanding: "0.00", revenue_packages: "100.00",
    };
    render(<AccountingPage />);
    await screen.findByText("Net in July 2026");
    expect(screen.queryByTestId("invoice-payments")).toBeNull();
    expect(widths()[0]).toBe("0%");
  });

  it("draws no wages before the payouts are run, and keeps Outstanding in view", async () => {
    state.summary = RUN_PAYOUTS;
    render(<AccountingPage />);
    expect((await screen.findByTestId("tile-outstanding")).textContent).toBe("Outstanding S$100.00");
    expect(words()[2]).toBe("Wages—");
    expect(widths()[2]).toBe("0%");
  });
});

describe("AccountingPage package revenue (Wave 2 U1)", () => {
  it("shows packages sold as its own line, apart from packages applied, with the basis note", async () => {
    state.summary = { ...FINAL, revenue: "460.00", revenue_packages: "270.00", net: "280.00" };
    render(<AccountingPage />);
    const revenue = await screen.findByTestId("tile-revenue");
    expect(revenue.textContent).toContain("S$460.00");
    const sold = screen.getByText("+ Packages sold (paid this month)");
    expect(sold.nextElementSibling?.textContent).toBe("S$270.00");
    const applied = screen.getByText("− Packages applied");
    fireEvent.click(screen.getByRole("button", { name: "About packages applied" }));
    expect(screen.getByText(/sale already counts towards revenue/)).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(applied.nextElementSibling?.textContent).toBe("S$10.00");
    fireEvent.click(screen.getByRole("button", { name: "About revenue timing" }));
    expect(screen.getByText(/month billed/).textContent).toContain("month paid");
  });
});

describe("AccountingPage package refunds (Wave 2 U2)", () => {
  it("shows refunds as their own line, and a negative revenue as -S$", async () => {
    state.summary = {
      ...FINAL, revenue: "-50.00", revenue_invoiced: "0.00", revenue_settlements: "0.00",
      revenue_packages: "100.00", revenue_package_refunds: "150.00", wages: "0.00", net: "-50.00",
    };
    render(<AccountingPage />);
    const revenue = await screen.findByTestId("tile-revenue");
    expect(revenue.textContent).toContain("-S$50.00");
    const refunds = screen.getByText("− Package refunds (paid out this month)");
    expect(refunds.nextElementSibling?.textContent).toBe("S$150.00");
    expect(screen.getByText("= Revenue").nextElementSibling?.textContent).toBe("-S$50.00");
  });
});

describe("AccountingPage before the first closed month", () => {
  const sentence = "No closed months yet — figures appear after your first billing run.";
  const drawing = () => document.querySelector('svg[viewBox="0 0 180 120"]');
  beforeEach(() => {
    state.months = [];
  });

  it("shows the drawing and the way to Monthly invoices to a role that can open it", async () => {
    permState.perms.levels.billing = "view";
    render(<AccountingPage />);
    const box = await screen.findByTestId("no-months");
    expect(box.contains(screen.getByText(sentence))).toBe(true);
    expect(box.contains(drawing())).toBe(true);
    expect(screen.getByRole("link", { name: "Go to Monthly invoices" }).getAttribute("href")).toBe("/invoices");
  });

  it("offers no link to a role that can't open Monthly invoices", async () => {
    render(<AccountingPage />);
    expect((await screen.findByTestId("no-months")).textContent).toBe(sentence);
    expect(drawing()).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("loading and a failed read show no drawing", async () => {
    let fail!: (answer: unknown) => void;
    rpcMock.mockImplementationOnce(() => new Promise((resolve) => { fail = resolve; }) as never);
    render(<AccountingPage />);
    await screen.findByText("Loading figures…");
    await waitFor(() => expect(rpcMock).toHaveBeenCalled());
    expect(drawing()).toBeNull();
    await act(async () => fail({ data: null, error: { message: "months down" } }));
    expect(screen.getByText("months down")).toBeTruthy();
    expect(screen.queryByTestId("no-months")).toBeNull();
    expect(drawing()).toBeNull();
  });
});

describe("AccountingPage ownership read error", () => {
  it("a failed business read shows the error and never the owner-only notice", async () => {
    state.tenantsError = true;
    render(<AccountingPage />);
    await screen.findByText("Could not load the business. Reload to retry.");
    expect(screen.queryByTestId("owner-only-notice")).toBeNull();
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("a failed account read shows the error and never the owner-only notice", async () => {
    state.authError = true;
    render(<AccountingPage />);
    await screen.findByText("Could not verify your account. Reload to retry.");
    expect(screen.queryByTestId("owner-only-notice")).toBeNull();
  });
});

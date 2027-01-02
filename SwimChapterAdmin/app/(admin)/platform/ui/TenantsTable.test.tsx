import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { TenantsTable } from "./TenantsTable";
import type { TenantRow } from "../types";


function tenant(over: Partial<TenantRow>): TenantRow {
  return {
    tenant_id: "t1",
    display_name: "Alpha Swim",
    join_code: "SWIM-AAAA",
    active_students: 3,
    active_classes: 1,
    coaches: 1,
    staff_without_rate: 0,
    last_attendance_date: "2026-11-01",
    sessions_this_month: 2,
    sessions_fully_marked: 2,
    last_month_billing: "sealed",
    active_families: 2,
    admin_email: "a@alpha.test",
    admin_status: "active",
    suspended_at: null,
    ...over,
  } as TenantRow;
}

function setup(tenants: TenantRow[]) {
  const props = {
    tenants,
    loadError: null,
    resending: null,
    onResend: vi.fn(),
    onChangeOwner: vi.fn(),
    onSuspend: vi.fn(),
    onCheckLogins: vi.fn(),
    onResetTwoStep: vi.fn(),
  };
  render(<TenantsTable {...props} />);
  return props;
}

const row = (name: string) => within(screen.getByText(name).closest("tr")!);
const menu = (name: string) => {
  fireEvent.click(row(name).getByRole("button", { name: "More actions" }));
  return row(name);
};

describe("TenantsTable", () => {
  it("Change owner and Suspend sit in THAT row's menu, never inline", () => {
    const a = tenant({});
    const b = tenant({ tenant_id: "t2", display_name: "Bravo Swim" });
    const props = setup([a, b]);
    expect(row("Bravo Swim").queryByRole("button", { name: "Suspend" })).toBeNull();
    expect(row("Bravo Swim").queryByRole("button", { name: "Change owner" })).toBeNull();
    fireEvent.click(menu("Bravo Swim").getByRole("button", { name: "Suspend" }));
    expect(props.onSuspend).toHaveBeenCalledWith({ tenantId: "t2", tenantName: "Bravo Swim", suspended: false });
    fireEvent.click(menu("Bravo Swim").getByRole("button", { name: "Change owner" }));
    expect(props.onChangeOwner).toHaveBeenCalledWith(b);
    fireEvent.click(menu("Bravo Swim").getByRole("button", { name: "Check staff logins" }));
    expect(props.onCheckLogins).toHaveBeenCalledWith({ tenantId: "t2", tenantName: "Bravo Swim" });
    fireEvent.click(menu("Bravo Swim").getByRole("button", { name: "Reset two-step sign-in" }));
    expect(props.onResetTwoStep).toHaveBeenCalledWith({ tenantId: "t2", tenantName: "Bravo Swim" });
  });

  it("a suspended business offers Unsuspend in its menu", () => {
    const props = setup([tenant({ suspended_at: "2026-11-01T00:00:00Z" })]);
    expect(row("Alpha Swim").getByText("suspended")).toBeTruthy();
    fireEvent.click(menu("Alpha Swim").getByRole("button", { name: "Unsuspend" }));
    expect(props.onSuspend).toHaveBeenCalledWith({ tenantId: "t1", tenantName: "Alpha Swim", suspended: true });
  });

  it("an invited admin keeps Resend inline", () => {
    const props = setup([tenant({ admin_status: "invited" })]);
    fireEvent.click(row("Alpha Swim").getByRole("button", { name: "Resend" }));
    expect(props.onResend).toHaveBeenCalledWith("t1");
  });

  it("an ownerless business offers Set owner inline and no Change owner", () => {
    const t = tenant({ admin_status: "none", admin_email: null });
    const props = setup([t]);
    fireEvent.click(row("Alpha Swim").getByRole("button", { name: "Set owner" }));
    expect(props.onChangeOwner).toHaveBeenCalledWith(t);
    expect(menu("Alpha Swim").queryByRole("button", { name: "Change owner" })).toBeNull();
  });

  it("a business that has never marked attendance shows 'never' as a danger badge, distinct from a date", () => {
    setup([
      tenant({ last_attendance_date: null }),
      tenant({ tenant_id: "t2", display_name: "Bravo Swim", last_attendance_date: "2026-11-01" }),
    ]);
    const never = row("Alpha Swim").getByText("never");
    expect(never.tagName).toBe("SPAN");
    expect(never.className).toMatch(/\bbg-status-danger-bg\b/);
    expect(never.className).toMatch(/\btext-status-danger-text\b/);
    expect(row("Bravo Swim").queryByText("never")).toBeNull();
  });
});

const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const search = (value: string) => fireEvent.change(screen.getByLabelText("Search businesses"), { target: { value } });

it("sorts metrics numerically before paging and searches dates, admin, unpaid and attendance details", () => {
  const tenants = Array.from({ length: 51 }, (_, n) => tenant({
    tenant_id: String(n), display_name: "Pool " + n, active_students: n, sessions_this_month: n,
    sessions_fully_marked: n ? n - 1 : 0, staff_without_rate: n === 50 ? 1 : 0,
    last_attendance_date: n === 50 ? "2026-12-25" : null, admin_email: "desk-" + n,
  }));
  setup(tenants);
  expect(screen.queryByText("Pool 50")).toBeNull();
  click("Next");
  expect(screen.getByText("Pool 50")).toBeTruthy();
  click("Students");
  expect(screen.getAllByRole("row")[1].textContent).toContain("Pool 50");
  for (const term of ["49/50 marked", "1 unpaid", "desk-50", "2026-12-25", "25 Dec"]) {
    search(term);
    expect(screen.getAllByRole("row")).toHaveLength(2);
    expect(screen.getByText("Pool 50")).toBeTruthy();
  }
  search("none recorded");
  expect(screen.getByText("Pool 0")).toBeTruthy();
  search("%_,");
  expect(screen.getByText("No matching businesses.")).toBeTruthy();
  click("Clear all");
  expect(screen.getByText("1–50 of 51")).toBeTruthy();
});

it("filters all ten data columns and selects namesakes by tenant ID for management actions", async () => {
  const b = tenant({ tenant_id: "b", join_code: "SWIM-BBBB", suspended_at: "2026-12-01T00:00:00Z" });
  const props = setup([tenant({}), b]);
  click("Filters");
  expect(screen.getAllByRole("option").map(o => o.textContent)).toEqual([
    "Name", "Admin", "Join code", "Families", "Students", "Classes", "Coaches", "Last attendance",
    "Sessions this month", "Last month's billing",
  ]);
  fireEvent.click(await screen.findByRole("checkbox", { name: /Alpha Swim.*SWIM-BBBB/ }));
  click("Apply");
  expect(screen.getByText("suspended")).toBeTruthy();
  expect(screen.queryByText("SWIM-AAAA")).toBeNull();
  click("More actions");
  click("Change owner");
  expect(props.onChangeOwner.mock.calls[0][0]).toBe(b);
});

it("intersects admin state and marked session choices", async () => {
  setup([
    tenant({ admin_status: "invited" }),
    tenant({ tenant_id: "b", display_name: "Second", admin_status: "invited", sessions_fully_marked: 1 }),
    tenant({ tenant_id: "c", display_name: "Third", admin_status: "none", admin_email: null }),
  ]);
  click("Filters");
  fireEvent.change(screen.getByLabelText("Filter column"), { target: { value: "admin_status" } });
  fireEvent.click(await screen.findByRole("checkbox", { name: /invited/i }));
  click("Apply");
  expect(screen.queryByText("Third")).toBeNull();
  click("Filters");
  fireEvent.change(screen.getByLabelText("Filter column"), { target: { value: "sessions_this_month" } });
  fireEvent.click(await screen.findByRole("checkbox", { name: "1/2 marked" }));
  click("Apply");
  expect(screen.getAllByRole("row")).toHaveLength(2);
  expect(screen.getByText("Second")).toBeTruthy();
});

it("keeps last attendance choices distinct across years with identical weekday, day and month", async () => {
  setup([tenant({}), tenant({ tenant_id: "t2", display_name: "Old", last_attendance_date: "2020-11-01" })]);
  click("Filters");
  fireEvent.change(screen.getByLabelText("Filter column"), { target: { value: "last_attendance_date" } });
  const dates = await screen.findAllByRole("checkbox");
  expect(dates).toHaveLength(2);
  expect(dates[0].closest("label")!.textContent).not.toBe(dates[1].closest("label")!.textContent);
});

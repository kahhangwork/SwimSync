import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NO_ACCESS, type Grid } from "@/lib/permissions";
import type { StudentPage } from "./domain/studentTableContract";

const { h, repo, page, tags, sizes } = vi.hoisted(() => ({
  h: { levels: {} as Record<string, string>, asked: "" },
  repo: {
    getCurrentUser: vi.fn(), fetchTenantPackageSettings: vi.fn(), fetchActiveClasses: vi.fn(), fetchLevels: vi.fn(),
    fetchClassColours: vi.fn(),
    studentColumns: vi.fn(), studentDetails: vi.fn(), fetchSkillProgress: vi.fn(), fetchGradeScale: vi.fn(),
    fetchLevelsWithSkills: vi.fn(), countReferredBy: vi.fn(), countConvertedReferrals: vi.fn(),
    upsertGrades: vi.fn(), clearGrade: vi.fn(), updateStudentLevel: vi.fn(),
  },
  page: { fetchStudentPage: vi.fn(), fetchStudentChoices: vi.fn() },
  tags: { readPaymentTag: vi.fn(), savePaymentTag: vi.fn() },
  sizes: { readPackageSizes: vi.fn() },
}));

vi.mock("@/components/PermissionsProvider", () => ({
  usePermissions: () => ({ userId: "u1", tenantId: "t1", isOwner: false, perms: { levels: h.levels } }),
}));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(h.asked) }));
vi.mock("./dao/students.repo", () => repo);
vi.mock("./dao/students.rpc", () => ({}));
vi.mock("./dao/students.api", () => ({}));
vi.mock("./dao/studentPage.rpc", () => page);
vi.mock("@/lib/paymentTag.rpc", () => tags);
vi.mock("@/lib/packageSizes.repo", () => sizes);
vi.mock("@/lib/supabase", () => ({
  get supabase() { throw new Error("tripwire: StudentsPage test reached the real supabase client"); },
}));

import StudentsPage from "./page";

const ok = (data: unknown) => async () => ({ data, error: null });

function result(paymentTag: "monthly" | "package" | null): StudentPage {
  return {
    offset: 0, total: 1, totals: { active: 1, inactive: 0, all: 1 }, unclaimedCount: 0, missedCount: 0,
    rows: [{
      id: "s1", full_name: "Mia Koh", date_of_birth: null, gender: null, level_id: null, level_label: null,
      assignment_status: "unassigned", is_active: true, inactivated_at: null, parent_id: null, parent_name: "—",
      classes: [], class_sort_key: null, coach_name: null, lessons: 0, postalCodes: [], coverage: null, paymentTag, missedInARow: null,
    }],
  };
}

const role = (levels: Partial<Grid>) => { h.levels = { ...NO_ACCESS, operations: "edit", ...levels }; };
const heads = () => screen.getAllByRole("columnheader").map((th) => th.textContent);

async function open() {
  const view = render(<StudentsPage />);
  await screen.findByRole("button", { name: "Mia Koh" });
  await waitFor(() => expect((screen.getByRole("button", { name: /Columns/ }) as HTMLButtonElement).disabled).toBe(false));
  return view;
}

async function openAccount() {
  const view = await open();
  fireEvent.click(screen.getByRole("button", { name: "Mia Koh" }));
  const drawer = within(screen.getByRole("dialog", { name: "Mia Koh" }));
  fireEvent.click(drawer.getByRole("button", { name: "Account" }));
  await drawer.findByText("Inactive since");
  return { ...view, drawer };
}

beforeEach(() => {
  vi.resetAllMocks();
  h.asked = "";
  role({ packages: "view" });
  repo.getCurrentUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  repo.fetchTenantPackageSettings.mockImplementation(ok({ tenant_id: "t1", tenants: null }));
  for (const read of [repo.fetchActiveClasses, repo.fetchLevels, repo.fetchSkillProgress, repo.fetchGradeScale, repo.fetchLevelsWithSkills]) {
    read.mockImplementation(ok([]));
  }
  repo.fetchClassColours.mockResolvedValue([{ id: "c1", colour: "rose" }]);
  sizes.readPackageSizes.mockResolvedValue([]);
  repo.studentColumns.mockImplementation(ok(["postal"]));
  repo.studentDetails.mockImplementation(ok({
    id: "s1", notes: null, parent_students: [], student_class_enrolments: [],
    provisional_contact_name: null, provisional_contact_phone: null, provisional_contact_email: null,
  }));
  page.fetchStudentPage.mockImplementation(async () => result(["view", "edit"].includes(h.levels.packages) ? "monthly" : null));
  page.fetchStudentChoices.mockResolvedValue([{ value: "monthly", label: "Monthly" }, { value: "package", label: "Package" }]);
  tags.readPaymentTag.mockResolvedValue("package");
  tags.savePaymentTag.mockResolvedValue(null);
});

describe("Payment tag in the list", () => {
  it("shows the column, the filter and the picker entry to a role with Packages", async () => {
    await open();
    expect(heads()).toContain("Payment tag");
    fireEvent.click(screen.getByRole("button", { name: /Columns/ }));
    expect((screen.getByLabelText("Payment tag") as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Filters" }));
    expect(screen.getByRole("option", { name: "Payment tag" })).toBeTruthy();
    await screen.findByText("Monthly", { selector: "span" });
  });

  it.each([["no money access", {}], ["Billing without Packages", { billing: "edit" }]] as [string, Partial<Grid>][])(
    "offers none of them to a role with %s", async (_, levels) => {
      role(levels);
      await open();
      expect(heads()).not.toContain("Payment tag");
      fireEvent.click(screen.getByRole("button", { name: /Columns/ }));
      expect(screen.queryByLabelText("Payment tag")).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Filters" }));
      expect(screen.getByRole("option", { name: "Postal code" })).toBeTruthy();
      expect(screen.queryByRole("option", { name: "Payment tag" })).toBeNull();
      await screen.findByText("Monthly", { selector: "span" });
      expect(page.fetchStudentChoices.mock.calls.map(([, column]) => column)).not.toContain("payment_tag");
      expect(JSON.stringify(page.fetchStudentPage.mock.calls)).not.toContain("payment_tag");
    });

  it("keeps a choice saved before the column existed, and shows the new column", async () => {
    repo.studentColumns.mockImplementation(ok(["gender", "package", "postal"]));
    await open();
    expect(heads()).toEqual(["Student", "Age", "DOB", "Level", "Parent", "Payment tag", "Left", "Expires", "Status", "Class", "Coach", "Actions"]);
    expect(screen.queryByText(/Could not load column choices/)).toBeNull();
  });

  it("hides the column once an admin saves that choice", async () => {
    repo.studentColumns.mockImplementation(async (_: string, hidden?: string[]) => ({ data: hidden ?? ["postal"], error: null }));
    await open();
    fireEvent.click(screen.getByRole("button", { name: /Columns/ }));
    fireEvent.click(screen.getByLabelText("Payment tag"));
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() => expect(heads()).not.toContain("Payment tag"));
    expect(repo.studentColumns).toHaveBeenLastCalledWith("t1", ["postal", "payment_tag"]);
  });

  it("asks the database to sort and to filter by the tag", async () => {
    await open();
    fireEvent.click(screen.getByTitle("Sort by Payment tag"));
    await waitFor(() => expect(page.fetchStudentPage).toHaveBeenLastCalledWith(
      expect.objectContaining({ sort: { key: "payment_tag", dir: "asc" }, offset: 0 })));
    fireEvent.click(screen.getByRole("button", { name: "Filters" }));
    fireEvent.change(screen.getByLabelText("Filter column"), { target: { value: "payment_tag" } });
    fireEvent.click(await screen.findByRole("checkbox", { name: "Package" }));
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(page.fetchStudentPage).toHaveBeenCalledWith(
      expect.objectContaining({ filters: { payment_tag: ["package"] }, sort: { key: "payment_tag", dir: "asc" } })));
    expect(page.fetchStudentChoices).toHaveBeenLastCalledWith(expect.anything(), "payment_tag");
  });

  it("starts a fresh list without the tag sort when the role loses Packages", async () => {
    const { rerender } = await open();
    fireEvent.click(screen.getByTitle("Sort by Payment tag"));
    await waitFor(() => expect(page.fetchStudentPage).toHaveBeenCalledTimes(2));
    role({});
    rerender(<StudentsPage />);
    await waitFor(() => expect(page.fetchStudentPage).toHaveBeenLastCalledWith(
      expect.objectContaining({ sort: { key: "class_sort_key", dir: "asc" } })));
    await screen.findByRole("button", { name: "Mia Koh" });
    expect(heads()).not.toContain("Payment tag");
  });
});

describe("Payment tag in the student's details", () => {
  const field = "Payment tag for Mia Koh";

  it("is neither shown nor read for a role without Billing or Packages", async () => {
    role({});
    const { drawer } = await openAccount();
    expect(drawer.queryByText("Payment tag")).toBeNull();
    expect(tags.readPaymentTag).not.toHaveBeenCalled();
  });

  it.each([
    ["Billing view", { billing: "view" }],
    ["Packages view without Billing", { packages: "view" }],
    ["Packages edit without Billing", { packages: "edit" }],
  ] as [string, Partial<Grid>][])("is plain text for %s", async (_, levels) => {
    role(levels);
    const { drawer } = await openAccount();
    expect(tags.readPaymentTag).toHaveBeenCalledWith("t1", "s1");
    expect(drawer.getByText("Payment tag").nextElementSibling?.textContent).toBe("Package");
    expect(drawer.queryByLabelText(field)).toBeNull();
  });

  it("saves for Billing edit without Packages, even when Operations is view only, and stays on the new tag", async () => {
    role({ operations: "view", billing: "edit" });
    const { drawer } = await openAccount();
    const select = () => drawer.getByLabelText(field) as HTMLSelectElement;
    expect(select().value).toBe("package");
    expect(drawer.queryByText("Lessons left")).toBeNull();
    const before = page.fetchStudentPage.mock.calls.length;
    await act(async () => { fireEvent.change(select(), { target: { value: "monthly" } }); });
    expect(tags.savePaymentTag).toHaveBeenCalledWith("s1", "monthly");
    expect(page.fetchStudentPage).toHaveBeenCalledTimes(before + 1);
    fireEvent.click(drawer.getByRole("button", { name: "Profile" }));
    fireEvent.click(drawer.getByRole("button", { name: "Account" }));
    expect(select().value).toBe("monthly");
  });

  it("shows a refused save, keeps the old tag and does not reload", async () => {
    role({ billing: "edit" });
    tags.savePaymentTag.mockResolvedValue("Access denied");
    const { drawer } = await openAccount();
    const before = page.fetchStudentPage.mock.calls.length;
    await act(async () => { fireEvent.change(drawer.getByLabelText(field), { target: { value: "monthly" } }); });
    expect(drawer.getByRole("alert").textContent).toContain("Access denied");
    expect((drawer.getByLabelText(field) as HTMLSelectElement).value).toBe("package");
    expect(page.fetchStudentPage).toHaveBeenCalledTimes(before);
  });

  it.each([
    ["answers nothing", () => tags.readPaymentTag.mockResolvedValue(null)],
    ["drops", () => tags.readPaymentTag.mockRejectedValue(new Error("offline"))],
  ])("says Unavailable, with nothing to change, when the read %s", async (_, fail) => {
    role({ billing: "edit" });
    fail();
    const { drawer } = await openAccount();
    expect(drawer.getByText("Payment tag").nextElementSibling?.textContent).toBe("Unavailable");
    expect(drawer.queryByLabelText(field)).toBeNull();
  });
});

describe("colour and bars in the list", () => {
  const withPackage = (lessonsRemaining: number): StudentPage => {
    const list = result("package");
    return { ...list, rows: [{ ...list.rows[0],
      classes: [{ id: "c1", title: "Lane A", coach_name: null, day: "monday", start: "9:00 AM", start_time: "09:00:00" }],
      coverage: { parentId: "p1", tenantId: "t1", coverage: "package", lessonsRemaining, low: false,
        packageId: "k1", packageName: "Ten", expiresOn: null } }] };
  };
  const size = { id: "k1", parentId: "p1", tenantId: "t1", studentId: null, categoryId: null,
    startsOn: "2020-01-01", expiresOn: null, bought: 10, left: 7 };
  const cell = (text: string) => screen.getByText((_, el) => el?.tagName === "TD" && el.textContent === text);
  const bar = (text: string) => cell(text).querySelector<HTMLElement>("[style]")?.style.width;

  it("draws the bar from the packages it read, and reads them again when the list reloads", async () => {
    page.fetchStudentPage.mockResolvedValue(withPackage(7));
    sizes.readPackageSizes.mockResolvedValue([size]);
    await open();
    await waitFor(() => expect(bar("7 left")).toBe("70%"));
    expect(sizes.readPackageSizes).toHaveBeenCalledTimes(1);
    page.fetchStudentPage.mockResolvedValue(withPackage(6));
    sizes.readPackageSizes.mockResolvedValue([{ ...size, left: 6 }]);
    fireEvent.click(screen.getByRole("button", { name: "All" }));
    await waitFor(() => expect(bar("6 left")).toBe("60%"));
    expect(sizes.readPackageSizes).toHaveBeenCalledTimes(2);
  });

  it.each([["do not add up", async () => [{ ...size, left: 6 }]], ["fail to load", async () => { throw new Error("offline"); }]])(
    "draws no bar and no error when the packages %s", async (_, read) => {
      page.fetchStudentPage.mockResolvedValue(withPackage(7));
      sizes.readPackageSizes.mockImplementation(read);
      await open();
      await waitFor(() => expect(sizes.readPackageSizes).toHaveBeenCalled());
      await act(async () => {});
      expect(bar("7 left")).toBeUndefined();
      expect(screen.queryByText(/offline/)).toBeNull();
    });

  it("reads no packages for a role without them", async () => {
    role({ billing: "edit" });
    page.fetchStudentPage.mockResolvedValue(withPackage(7));
    await open();
    await act(async () => {});
    expect(sizes.readPackageSizes).not.toHaveBeenCalled();
  });

  it("colours the class, and stays neutral with no error when the colours fail", async () => {
    page.fetchStudentPage.mockResolvedValue(withPackage(7));
    const view = await open();
    await waitFor(() => expect(screen.getByTitle("Lane A").querySelector(".bg-rose-500")).toBeTruthy());
    view.unmount();
    repo.fetchClassColours.mockRejectedValue(new Error("offline"));
    await open();
    expect(screen.getByTitle("Lane A").textContent).toBe("Mon 9:00 AM");
    expect(screen.getByTitle("Lane A").querySelector(".bg-gray-400")).toBeTruthy();
    expect(screen.queryByText(/offline/)).toBeNull();
  });
});

describe("a business with no students", () => {
  const none = (all = 0): StudentPage => ({ ...result(null), rows: [], total: 0, totals: { active: 0, inactive: all, all } });
  const show = async () => {
    render(<StudentsPage />);
    await screen.findByText(/No students found\./);
  };
  const adds = () => screen.queryAllByRole("button", { name: "Add student" });

  it("shows the drawing with one Add student button, which opens the form", async () => {
    page.fetchStudentPage.mockResolvedValue(none());
    await show();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.getByText("No students found.")).toBeTruthy();
    expect(adds()).toHaveLength(1);
    fireEvent.click(adds()[0]);
    expect(screen.getByText("Add a student")).toBeTruthy();
  });

  it("offers no button to a view-only role", async () => {
    role({ operations: "view" });
    page.fetchStudentPage.mockResolvedValue(none());
    await show();
    expect(screen.queryByRole("table")).toBeNull();
    expect(adds()).toHaveLength(0);
  });

  it("keeps the table and its hint when only inactive students exist", async () => {
    page.fetchStudentPage.mockResolvedValue(none(2));
    await show();
    expect(screen.getByRole("table")).toBeTruthy();
    expect(screen.getByText(/Showing Active only — try All\./)).toBeTruthy();
    expect(adds()).toHaveLength(1);
  });

  it.each(["Inactive", "Assigned", "Package running low"])("keeps the table when narrowed by %s", async (name) => {
    page.fetchStudentPage.mockResolvedValue(none());
    await show();
    fireEvent.click(screen.getByRole("button", { name }));
    await screen.findByText(/No students found\./, { selector: "td" });
    expect(adds()).toHaveLength(1);
  });

  it("keeps the table when a search finds nothing", async () => {
    page.fetchStudentPage.mockResolvedValue(none());
    await show();
    fireEvent.change(screen.getByPlaceholderText("Search student name…"), { target: { value: "zed" } });
    await screen.findByText(/No students found\./, { selector: "td" });
  });
});

it("opens on the children who missed 2 in a row when Home sends you, and marks them", async () => {
  h.asked = "missed=2";
  const missed = result("monthly");
  page.fetchStudentPage.mockResolvedValue({ ...missed, missedCount: 1, rows: [{ ...missed.rows[0], missedInARow: 3 }] });
  await open();
  expect(page.fetchStudentPage.mock.calls[0][0]).toMatchObject({ missedOnly: true, statusFilter: "Active" });
  expect(screen.getByText("Missed 3 in a row")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Missed 2 in a row (1)" }));
  await waitFor(() => expect(page.fetchStudentPage.mock.lastCall![0]).toMatchObject({ missedOnly: false }));
});

it("shows no missed badge or filter while nobody has missed 2 in a row", async () => {
  await open();
  expect(page.fetchStudentPage.mock.calls[0][0]).toMatchObject({ missedOnly: false });
  expect(screen.queryByText(/in a row/)).toBeNull();
});

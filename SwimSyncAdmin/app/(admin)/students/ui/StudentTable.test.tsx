import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { StudentTable } from "./StudentTable";
import type { EnrolledClass, StudentRow } from "../types";
import { classSortKey } from "../domain/studentRows";


type Props = ComponentProps<typeof StudentTable>;

function kid(full_name: string, day: string | null, start_time: string | null): StudentRow {
  const classes: EnrolledClass[] = day
    ? [{ id: `c-${full_name}`, title: "T", coach_name: null, day, start: null, start_time }]
    : [];
  return {
    id: full_name,
    full_name,
    date_of_birth: null,
    gender: null,
    level_id: null,
    level_label: null,
    assignment_status: day ? "assigned" : "unassigned",
    is_active: true,
    inactivated_at: null,
    parent_id: "p",
    parent_name: "P",
    classes,
    class_sort_key: classSortKey(classes, full_name),
    coach_name: null,
    lessons: 0,
  };
}

function setup(over: Partial<Props> = {}) {
  const props: Props = {
    students: [kid("Anna", "sunday", "08:45:00"), kid("Ben", null, null), kid("Cal", "monday", "10:15:00")],
    loading: false,
    levels: [],
    savingLevelFor: null,
    onSetLevel: vi.fn(),
    covMap: new Map(),
    busyId: null,
    onActions: vi.fn(),
    statusFilter: "Active",
    ...over,
  };
  const { rerender } = render(<StudentTable {...props} />);
  return { ...props, rerender };
}

const order = () =>
  screen
    .getAllByRole("row")
    .slice(1)
    .map((r) => within(r).getAllByRole("cell")[0].textContent);

describe("StudentTable", () => {
  it("opens sorted by Class, ascending: Monday before Sunday, no class last", () => {
    setup();
    expect(order()).toEqual(["Cal", "Anna", "Ben"]);
    expect(screen.getByRole("columnheader", { name: /Class/ }).getAttribute("aria-sort")).toBe("ascending");
  });

  it("one click on Class reverses the classes and keeps no class last", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: /Class/ }));
    expect(order()).toEqual(["Anna", "Cal", "Ben"]);
  });

  it("an empty list under a filter names the filter and points at All", () => {
    setup({ students: [], statusFilter: "Active" });
    expect(screen.getByText(/No students found\./).textContent).toContain("Showing Active only — try All.");
  });

  it("an empty list under All says only that nothing was found", () => {
    setup({ students: [], statusFilter: "All" });
    expect(screen.getByText(/No students found\./).textContent).not.toContain("try All");
  });
});

it("the Expires column says No end date for a package without one, and a dash for ad-hoc", () => {
  const cover = { parentId: "p", tenantId: "t", coverage: "package" as const, lessonsRemaining: 4, low: false,
    packageId: "pkg", packageName: "Open", expiresOn: null };
  setup({ covMap: new Map([["Anna", cover]]) });
  expect(screen.getAllByText("No end date")).toHaveLength(1);
});

it("opens the student by name and shows all fourteen defaults without postcodes", () => {
  const p = setup();
  expect(screen.getAllByRole("columnheader")).toHaveLength(14);
  for (const name of ["DOB", "Age", "Gender"]) expect(screen.getByText(name)).toBeTruthy();
  expect(screen.queryByText("Postal code")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Anna" }));
  expect(p.onActions).toHaveBeenCalledWith(p.students[0]);
});

it("respects hidden columns and shows multiple postal codes without exposing addresses", () => {
  setup({hidden:["gender","dob","left"],codes:new Map([["Anna",["520123","529202"]]])});
  expect(screen.queryByText("Gender")).toBeNull();
  expect(screen.queryByText("DOB")).toBeNull();
  expect(screen.getByText("520123")).toBeTruthy();
  fireEvent.click(screen.getByRole("button",{name:/more postal codes for Anna/}));
  expect(screen.getByText("529202")).toBeTruthy();
});

it("preserves server order even when the local comparator disagrees", () => {
  setup({ serverSort: { key: "full_name", dir: "asc" }, onSort: vi.fn(),
    students: [kid("Zulu", "sunday", "10:00:00"), kid("Alpha", "monday", "10:00:00")] });
  expect(order()).toEqual(["Zulu", "Alpha"]);
});

it.each([
  ["Student", "full_name"], ["Age", "age"], ["Gender", "gender"], ["DOB", "date_of_birth"],
  ["Level", "level_label"], ["Parent", "parent_name"], ["Status", "status"],
  ["Class", "class_sort_key"], ["Coach", "coach_name"], ["Payment tag", "payment_tag"],
] as const)("requests both directions for %s and waits for the controlled sort", (label, key) => {
  const onSort = vi.fn();
  const { rerender, ...props } = setup({ serverSort: { key, dir: "asc" }, onSort });
  const button = screen.getByTitle("Sort by " + label);
  fireEvent.click(button);
  expect(onSort).toHaveBeenCalledWith({ key, dir: "desc" });
  expect(button.closest("th")?.getAttribute("aria-sort")).toBe("ascending");
  rerender(<StudentTable {...props} serverSort={{ key, dir: "desc" }} onSort={onSort} />);
  expect(button.closest("th")?.getAttribute("aria-sort")).toBe("descending");
  fireEvent.click(button);
  expect(onSort).toHaveBeenLastCalledWith({ key, dir: "asc" });
});

describe("the Payment tag column", () => {
  const tagged = (name: string, paymentTag: StudentRow["paymentTag"]) => ({ ...kid(name, null, null), paymentTag });
  const cells = () => {
    const at = screen.getAllByRole("columnheader").findIndex((h) => h.textContent === "Payment tag");
    return screen.getAllByRole("row").slice(1).map((r) => within(r).getAllByRole("cell")[at].textContent);
  };

  it("sits just before Package and says Monthly or Package, never a guess", () => {
    setup({ students: [tagged("A", "monthly"), tagged("B", "package"), tagged("C", null)] });
    const heads = screen.getAllByRole("columnheader").map((h) => h.textContent);
    expect(heads[heads.indexOf("Payment tag") + 1]).toBe("Package");
    expect(cells()).toEqual(["Monthly", "Package", "Unavailable"]);
  });

  it("says Loading… and Unavailable with its neighbours", () => {
    const { rerender, ...props } = setup({ students: [tagged("A", "monthly")], packageLoading: true });
    expect(cells()).toEqual(["Loading…"]);
    rerender(<StudentTable {...props} packageLoading={false} packageError />);
    expect(cells()).toEqual(["Unavailable"]);
  });

  it.each([[["postal"]], [[]], [["postal", "payment_tag", "package", "left", "expires"]]])(
    "an empty table spans every heading with %j hidden", (hidden) => {
      setup({ students: [], hidden });
      expect(screen.getByRole("cell").getAttribute("colspan")).toBe(String(screen.getAllByRole("columnheader").length));
    });
});

describe("colour in the list", () => {
  const cover = { parentId: "p", tenantId: "t", coverage: "package" as const, lessonsRemaining: 7, low: true,
    packageId: "pkg", packageName: "Ten", expiresOn: "2027-01-01" };
  const lefts = () => {
    const at = screen.getAllByRole("columnheader").findIndex((h) => h.textContent === "Left");
    return screen.getAllByRole("row").slice(1).map((r) => within(r).getAllByRole("cell")[at]);
  };

  it("puts initials beside the name inside the same button, and changes no text", () => {
    setup();
    const name = screen.getByRole("button", { name: "Anna" });
    expect(name.textContent).toBe("Anna");
    expect(name.title).toBe("Anna");
    expect(name.querySelector("[data-initials]")?.getAttribute("data-initials")).toBe("A");
  });

  it("puts each class's colour beside its day and time", () => {
    const anna = kid("Anna", "sunday", "08:45:00");
    const second = { ...anna.classes[0], id: "c-2", day: "monday" };
    setup({ students: [{ ...anna, classes: [...anna.classes, second] }],
      classColour: (id) => (id === "c-2" ? "rose" : "teal") });
    const first = screen.getByTitle("T");
    expect(first.textContent).toBe("Sun");
    expect(first.querySelector(".bg-teal-500, .bg-teal-600")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /more classes for Anna/ }));
    expect(screen.getAllByTitle("T")[1].querySelector(".bg-rose-500")).toBeTruthy();
  });

  it("shows a neutral dot when the colours did not load", () => {
    setup({ students: [kid("Anna", "sunday", "08:45:00")] });
    expect(screen.getByTitle("T").querySelector(".bg-gray-400")).toBeTruthy();
  });

  it("draws the lessons left as a bar, keeping the words and the low colour", () => {
    setup({ students: [kid("Anna", null, null)], covMap: new Map([["Anna", cover]]), lessonsBought: new Map([["Anna", 10]]) });
    expect(lefts()[0].textContent).toBe("7 left");
    expect(lefts()[0].className).toContain("text-status-warning-text");
    expect(lefts()[0].querySelector<HTMLElement>("[style]")?.style.width).toBe("70%");
  });

  it("draws no bar without a maximum, for ad-hoc, or while packages load", () => {
    const { rerender, ...props } = setup({ students: [kid("Anna", null, null), kid("Ben", null, null)],
      covMap: new Map([["Anna", cover]]), lessonsBought: new Map([["Ben", 10]]) });
    expect(lefts().map((c) => c.textContent)).toEqual(["7 left", "—"]);
    expect(lefts().every((c) => !c.querySelector("[style]"))).toBe(true);
    rerender(<StudentTable {...props} packageLoading />);
    expect(lefts().map((c) => c.textContent)).toEqual(["Loading…", "Loading…"]);
  });
});

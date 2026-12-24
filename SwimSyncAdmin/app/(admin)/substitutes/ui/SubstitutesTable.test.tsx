import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { formatSgDate } from "@/lib/lessonDates";
import { mapCoaches } from "../domain/substituteRows";
import { SubstitutesTable } from "./SubstitutesTable";

const LINE = "The class's regular coach is not paid for this lesson.";
const lesson = (session_date: string) => ({
  session_date,
  session_id: session_date,
  off_pattern: false,
  class_coach: { id: "k1", name: "Lead" },
  main: { coach_id: "k1", name: "Lead", is_cover: false, assigned: false, row_id: null },
});

const date = "2026-12-06";

function table(picking: { date: string } | null, { busy = false, readOnly = false, extra = false } = {}) {
  const actions = {
    setPickedCoach: vi.fn(),
    setPicking: vi.fn(),
    openPicker: vi.fn(),
    handleAssign: vi.fn(),
    handleRemove: vi.fn(),
  };
  render(
    <SubstitutesTable
      coaches={[{ id: "k2", name: "Sam" }, { id: "k3", name: "Sam" }, { id: "k4", name: "A%_," }]}
      lessons={[
        {
          ...lesson(date),
          main: { coach_id: "k2", name: "Sam", is_cover: true, assigned: true, row_id: "assignment" },
        },
        lesson("2026-12-13"),
        ...(extra ? [
          {
            ...lesson("2026-12-20"),
            main: { coach_id: "k3", name: "Sam", is_cover: true, assigned: true, row_id: "other" },
          },
          {
            ...lesson("2026-12-21"),
            off_pattern: true,
            main: { coach_id: "k4", name: "A%_,", is_cover: true, assigned: true, row_id: "extra" },
          },
        ] : []),
      ]}
      loading={false}
      loadError={null}
      busy={busy}
      readOnly={readOnly}
      picking={picking}
      pickedCoach=""
      {...actions}
    />
  );
  return actions;
}

describe("SubstitutesTable row actions", () => {
  it("keeps Change and Assign inline and clears only an assignment through More actions", () => {
    const { openPicker, handleRemove } = table(null);
    expect(screen.queryByRole("button", { name: "Clear" })).toBeNull();
    const assigned = within(screen.getByRole("row", { name: /Sam/ }));
    const regular = within(screen.getByRole("row", { name: /class coach/ }));
    expect(assigned.getAllByRole("button")).toHaveLength(2);
    expect(regular.getAllByRole("button")).toHaveLength(1);
    fireEvent.click(regular.getByRole("button", { name: "Assign a substitute" }));
    fireEvent.click(assigned.getByRole("button", { name: "Change" }));
    expect(openPicker.mock.calls).toEqual([["2026-12-13"], [date]]);
    fireEvent.click(assigned.getByRole("button", { name: "More actions" }));
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(handleRemove.mock.calls).toEqual([["assignment", `${formatSgDate(date)} is back with Lead.`]]);
  });

  it("disables Clear while busy", () => {
    const { handleRemove } = table(null, { busy: true });
    fireEvent.click(screen.getByRole("button", { name: "More actions" }));
    const clear = screen.getByRole("button", { name: "Clear" });
    expect(clear).toHaveProperty("disabled", true);
    fireEvent.click(clear);
    expect(handleRemove).not.toHaveBeenCalled();
  });

  it("replaces the assigned row actions with the picker, Save and Cancel", () => {
    const { setPickedCoach, handleAssign, setPicking } = table({ date });
    expect(screen.queryByRole("button", { name: /More actions|Change|Clear/ })).toBeNull();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "k2" } });
    expect(setPickedCoach).toHaveBeenCalledWith("k2");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(handleAssign).toHaveBeenCalledWith(date);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(setPicking).toHaveBeenCalledWith(null);
  });

  it("hides the menu, picker and primary actions in read-only mode", () => {
    table({ date: "2026-12-13" }, { readOnly: true });
    expect(screen.getByText("Sam")).toBeTruthy();
    expect(screen.getByText("class coach")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Assign a substitute|Change|More actions|Clear|Save|Cancel/ })).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
  });
});

const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const search = (value: string) => fireEvent.change(screen.getByLabelText("Search lessons"), { target: { value } });
const dates = () => screen.getAllByRole("row").slice(1)
  .map(row => row.textContent?.match(/(\d+) Dec/)?.[1]);

describe("SubstitutesTable month", () => {
  it("searches coach, punctuation, covering name, ISO date and Extra in read-only mode", () => {
    table(null, { readOnly: true, extra: true });
    search("20");
    expect(dates()).toEqual(["20"]);
    search("sam");
    expect(dates()).toEqual(["6", "20"]);
    search("%_,");
    expect(dates()).toEqual(["21"]);
    search("Extra");
    expect(dates()).toEqual(["21"]);
    search("2026-12-13");
    expect(dates()).toEqual(["13"]);
    search("Lead");
    expect(dates()).toEqual(["6", "13", "20", "21"]);
    search("absent");
    expect(screen.getByText(/No matching lessons/i)).toBeTruthy();
    click("Clear all");
    expect(screen.getByLabelText("Search lessons")).toHaveProperty("value", "");
    expect(dates()).toEqual(["6", "13", "20", "21"]);
  });

  it("keeps the picker and pay warning on their lesson when sorting either column", () => {
    const { handleAssign } = table({ date });
    expect(dates()).toEqual(["6", "13"]);
    click("Lesson");
    expect(dates()).toEqual(["13", "6"]);
    click("Teaching");
    expect(dates()).toEqual(["13", "6"]);
    click("Teaching");
    expect(dates()).toEqual(["6", "13"]);
    expect(screen.getByText(LINE).closest("tr")!.textContent).toContain(formatSgDate(date));
    click("Save");
    expect(handleAssign.mock.calls).toEqual([[date]]);
  });

  it("separates namesake teachers, unions selected IDs and intersects with Lesson", async () => {
    const { openPicker } = table(null, { extra: true });
    click("Filters");
    expect(screen.getByRole("option", { name: "Lesson" })).toHaveProperty("value", "session_date");
    expect(screen.getByRole("option", { name: "Teaching" })).toHaveProperty("value", "coach_id");
    fireEvent.change(screen.getByLabelText("Filter column"), { target: { value: "coach_id" } });
    const sams = await screen.findAllByRole("checkbox", { name: /Sam/ });
    expect(sams).toHaveLength(2);
    expect(sams.map(box => box.closest("label")!.textContent).join(" ")).toMatch(/20 Dec/);
    expect(sams[0].closest("label")!.textContent).not.toBe(sams[1].closest("label")!.textContent);
    fireEvent.click(screen.getByRole("checkbox", { name: /Sam.*20 Dec/ }));
    click("Apply");
    expect(dates()).toEqual(["20"]);
    click("Filters");
    const other = await screen.findByRole("checkbox", { name: /Sam/, checked: false });
    fireEvent.click(other);
    click("Apply");
    expect(dates()).toEqual(["6", "20"]);
    click("Filters");
    fireEvent.change(screen.getByLabelText("Filter column"), { target: { value: "session_date" } });
    fireEvent.click(await screen.findByRole("checkbox", { name: /20 Dec|2026-12-20/ }));
    click("Apply");
    expect(dates()).toEqual(["20"]);
    click("Change");
    expect(openPicker.mock.calls).toEqual([["2026-12-20"]]);
    click("Clear all");
    expect(dates()).toEqual(["6", "13", "20", "21"]);
  });
});

describe("SubstitutesTable — the pay line beside Save", () => {
  it("shows once, in the row being assigned", () => {
    table({ date: "2026-12-13" });
    const line = screen.getByText(LINE);
    expect(line.closest("tr")!.textContent).toContain("13 Dec");
    expect(line.closest("td")!.textContent).toContain("Save");
  });

  it("is absent until a substitute is being assigned", () => {
    table(null);
    expect(screen.queryByText(LINE)).toBeNull();
  });
});

it("keeps a hidden picker reachable without losing its draft", () => {
  table({ date });
  search("2026-12-13");
  expect(screen.getByRole("status").textContent).toMatch(/6 Dec/);
  click("Clear all");
  expect(screen.getByText(LINE)).toBeTruthy();
});

it("orders eligible coaches by name and keeps namesake lesson labels attached to their IDs", () => {
  const { setPickedCoach } = table({ date }, { extra: true });
  const options = screen.getAllByRole("option") as HTMLOptionElement[];
  expect(options.map(option => option.value)).toEqual(["", "k4", "k2", "k3"]);
  expect(options[2].textContent).toMatch(/Sam.*6 Dec/);
  expect(options[3].textContent).toMatch(/Sam.*20 Dec/);
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "k3" } });
  expect(setPickedCoach.mock.calls).toEqual([["k3"]]);
});

describe("a class handed from Ben to Alice between two covered lessons", () => {
  const coaches = [{ id: "ben", name: "Ben" }, { id: "alice", name: "Alice" }, { id: "carl", name: "Carl" }];
  const covered = (session_date: string, class_coach: { id: string; name: string }) => ({
    ...lesson(session_date),
    class_coach,
    main: { coach_id: "carl", name: "Carl", is_cover: true, assigned: true, row_id: session_date },
  });
  const show = (date: string | null, handleRemove = vi.fn()) => {
    render(
      <SubstitutesTable
        coaches={coaches}
        lessons={[covered("2026-12-07", coaches[0]), covered("2026-12-21", coaches[1])]}
        loading={false} loadError={null} busy={false} picking={date ? { date } : null} pickedCoach=""
        setPickedCoach={vi.fn()} setPicking={vi.fn()} openPicker={vi.fn()} handleAssign={vi.fn()} handleRemove={handleRemove}
      />
    );
    return handleRemove;
  };

  it("says who was covered for on each date, and search finds it", () => {
    show(null);
    expect(screen.getAllByText(/Covering for/).map(tag => tag.textContent)).toEqual(["Covering for Ben", "Covering for Alice"]);
    search("Covering for Ben");
    expect(dates()).toEqual(["7"]);
  });

  it.each([["2026-12-07", ["", "alice", "carl"]], ["2026-12-21", ["", "ben", "carl"]]])(
    "leaves only that date's class coach out of the choices for %s", (date, ids) => {
      show(date);
      expect((screen.getAllByRole("option") as HTMLOptionElement[]).map(o => o.value)).toEqual(ids);
    });

  it("hands a cleared lesson back to that date's coach", () => {
    const handleRemove = show(null);
    fireEvent.click(screen.getAllByRole("button", { name: "More actions" })[0]);
    click("Clear");
    expect(handleRemove.mock.calls).toEqual([["2026-12-07", `${formatSgDate("2026-12-07")} is back with Ben.`]]);
  });
});

it.each([["2026-12-05", false], [date, true]])("a coach disabled on %s is offered for 6 December: %s, and stays named on lessons they cover", (disabledOn, offered) => {
  render(
    <SubstitutesTable
      coaches={mapCoaches([
        { id: "k2", disabled_at: `${disabledOn}T08:00:00+00:00`, profiles: { full_name: "Sam" } },
        { id: "k3", disabled_at: null, profiles: { full_name: "Bea" } },
      ])}
      lessons={[{ ...lesson(date), main: { coach_id: "k2", name: "Sam", is_cover: true, assigned: true, row_id: "a" } }]}
      loading={false} loadError={null} busy={false} picking={{ date }} pickedCoach=""
      setPickedCoach={vi.fn()} setPicking={vi.fn()} openPicker={vi.fn()} handleAssign={vi.fn()} handleRemove={vi.fn()}
    />
  );
  expect(screen.queryByRole("option", { name: "Bea" })).toBeTruthy();
  expect(!!screen.queryByRole("option", { name: "Sam" })).toBe(offered);
  expect(screen.getAllByText("Sam").some((el) => el.tagName !== "OPTION")).toBe(true);
});

it("says so when no coach is left to pick, with nothing to save", () => {
  render(
    <SubstitutesTable
      coaches={mapCoaches([
        { id: "k1", disabled_at: null, profiles: { full_name: "Lead" } },
        { id: "k2", disabled_at: "2026-12-01T08:00:00+00:00", profiles: { full_name: "Sam" } },
      ])}
      lessons={[lesson(date)]}
      loading={false} loadError={null} busy={false} picking={{ date }} pickedCoach=""
      setPickedCoach={vi.fn()} setPicking={vi.fn()} openPicker={vi.fn()} handleAssign={vi.fn()} handleRemove={vi.fn()}
    />
  );
  expect(screen.getByText("No other coach can cover this lesson.")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  expect(screen.queryByText(LINE)).toBeNull();
  expect(screen.getByRole("button", { name: "Cancel" })).toBeTruthy();
});

import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { formatSgDate } from "@/lib/lessonDates";
import { SubstitutesTable } from "./SubstitutesTable";

const LINE = "The class's regular coach is not paid for this lesson.";
const lesson = (session_date: string) => ({
  session_date,
  session_id: session_date,
  off_pattern: false,
  main: { coach_id: "k1", name: "Lead", is_cover: false, assigned: false, row_id: null },
});

const date = "2026-12-06";

function table(picking: { date: string } | null, { busy = false, readOnly = false } = {}) {
  const actions = {
    setPickedCoach: vi.fn(),
    setPicking: vi.fn(),
    openPicker: vi.fn(),
    handleAssign: vi.fn(),
    handleRemove: vi.fn(),
  };
  render(
    <SubstitutesTable
      selected={{ id: "c1", title: "Sun 9am", coach_id: "k1", coach_name: "Lead", day_of_week: "sunday", is_active: true }}
      coaches={[{ id: "k2", name: "Sam" }]}
      lessons={[
        {
          ...lesson(date),
          main: { coach_id: "k2", name: "Sam", is_cover: true, assigned: true, row_id: "assignment" },
        },
        lesson("2026-12-13"),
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
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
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

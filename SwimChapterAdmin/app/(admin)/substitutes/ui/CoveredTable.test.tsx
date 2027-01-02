import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { CoveredLesson } from "../domain/coveredLessons";
import { CoveredTable } from "./CoveredTable";

const lesson = (id: string, patch: Partial<CoveredLesson> = {}): CoveredLesson => ({
  id, class_id: "c1", class_title: "Squad", class_colour: "teal", session_date: "2026-12-06",
  off_pattern: false, class_coach: "Lead", coach: "Sam", ...patch,
});
const LESSONS = [
  lesson("a", { session_date: "2026-12-20" }),
  lesson("b", { class_title: "Lane", session_date: "2026-12-07", off_pattern: true, class_coach: "Bo", coach: "Ana" }),
];

function table(props: Partial<Parameters<typeof CoveredTable>[0]> = {}) {
  const onAssign = vi.fn();
  const onChange = vi.fn();
  render(<CoveredTable lessons={LESSONS} loading={false} loadError={null} busy={false} canChange={() => true} onAssign={onAssign} onChange={onChange} {...props} />);
  return { onAssign, onChange };
}
const rows = () => screen.getAllByRole("row").slice(1).map(row => row.textContent);
const search = (value: string) => fireEvent.change(screen.getByLabelText("Search covered lessons"), { target: { value } });
const buttons = (name: string) => screen.queryAllByRole("button", { name });

describe("CoveredTable", () => {
  it("lists every covered lesson by date, with its coaches and the Extra tag", () => {
    table();
    expect(screen.getAllByRole("columnheader").map(th => th.textContent)).toEqual(["Lesson", "Date", "Class coach", "Teaching", "Actions"]);
    expect(rows()).toEqual([
      expect.stringMatching(/^LaneExtra.*7 Dec.*BoAnaChange$/),
      expect.stringMatching(/^Squad.*20 Dec.*LeadSamChange$/),
    ]);
    expect(screen.getByTestId("list-count").textContent).toBe("Total covered lessons: 2");
  });

  it("searches class, both coaches, Extra and the date, and says when nothing matches", () => {
    table();
    for (const term of ["lane", "bo", "ana", "extra", "2026-12-07", "7 dec"]) {
      search(term);
      expect(rows(), term).toEqual([expect.stringContaining("Lane")]);
    }
    search("20");
    expect(rows()).toEqual([expect.stringContaining("Squad")]);
    expect(screen.getByTestId("list-count").textContent).toBe("Showing 1 of 2 covered lessons");
    search("nobody");
    expect(rows()).toEqual(["No matching lessons."]);
    expect(buttons("Assign a substitute")).toHaveLength(1);
  });

  it("sorts by teacher", () => {
    table();
    fireEvent.click(screen.getByRole("button", { name: "Teaching" }));
    expect(rows()).toEqual([expect.stringContaining("Ana"), expect.stringContaining("Sam")]);
    fireEvent.click(screen.getByRole("button", { name: "Teaching" }));
    expect(rows()).toEqual([expect.stringContaining("Sam"), expect.stringContaining("Ana")]);
  });

  it("opens the row's own lesson, and the class view", () => {
    const { onAssign, onChange } = table();
    fireEvent.click(within(screen.getByRole("row", { name: /Squad/ })).getByRole("button", { name: "Change" }));
    expect(onChange.mock.calls).toEqual([[LESSONS[0]]]);
    fireEvent.click(buttons("Assign a substitute")[0]);
    expect(onAssign).toHaveBeenCalledOnce();
  });

  it("offers a view-only role neither button nor the column", () => {
    table({ readOnly: true });
    expect(rows()).toHaveLength(2);
    expect(screen.queryByRole("columnheader", { name: "Actions" })).toBeNull();
    expect([...buttons("Change"), ...buttons("Assign a substitute")]).toEqual([]);
  });

  it("says an empty month is empty, with one Assign a substitute button", () => {
    const { onAssign } = table({ lessons: [] });
    expect(screen.getByText("No covered lessons in this month.")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
    expect(buttons("Assign a substitute")).toHaveLength(1);
    fireEvent.click(buttons("Assign a substitute")[0]);
    expect(onAssign).toHaveBeenCalledOnce();
  });

  it("shows a view-only role the empty month without a button", () => {
    table({ lessons: [], readOnly: true });
    expect(screen.getByText("No covered lessons in this month.")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it.each([
    [{ loading: true }, "Loading…"],
    [{ loadError: "down" }, "Could not load the lessons — see the error above."],
  ])("never calls %j an empty month", (props, text) => {
    table({ lessons: [], ...props });
    expect(rows()).toEqual([text]);
    expect(screen.queryByText("No covered lessons in this month.")).toBeNull();
    expect(screen.queryByTestId("list-count")).toBeNull();
  });

  it("pages past 50 lessons", () => {
    table({ lessons: Array.from({ length: 51 }, (_, n) => lesson(String(n).padStart(2, "0"))) });
    expect(rows()).toHaveLength(50);
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(rows()).toHaveLength(1);
  });

  it("waits for a running save before opening another lesson", () => {
    table({ busy: true });
    expect(buttons("Change").every(b => (b as HTMLButtonElement).disabled)).toBe(true);
  });
});

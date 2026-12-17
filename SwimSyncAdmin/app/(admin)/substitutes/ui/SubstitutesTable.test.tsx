import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { SubstitutesTable } from "./SubstitutesTable";

const LINE = "The class's regular coach is not paid for this lesson.";
const lesson = (session_date: string) => ({
  session_date,
  off_pattern: false,
  main: { name: "Lead", is_cover: false, assigned: false, row_id: null },
});

function table(picking: { date: string } | null) {
  render(
    <SubstitutesTable
      selected={{ id: "c1", title: "Sun 9am", coach_id: "k1", coach_name: "Lead" } as never}
      coaches={[{ id: "k2", name: "Sam" }] as never}
      lessons={[lesson("2026-12-06"), lesson("2026-12-13")] as never}
      loading={false}
      loadError={null}
      busy={false}
      picking={picking}
      pickedCoach=""
      setPickedCoach={vi.fn()}
      setPicking={vi.fn()}
      openPicker={vi.fn()}
      handleAssign={vi.fn()}
      handleRemove={vi.fn()}
    />
  );
}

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

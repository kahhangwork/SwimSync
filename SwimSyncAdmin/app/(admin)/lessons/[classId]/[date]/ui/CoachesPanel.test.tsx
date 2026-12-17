import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { CoachesPanel } from "./CoachesPanel";
import type { LessonDetail } from "../domain/useLessonDetail";
import type { SubstituteState } from "../domain/useSubstitute";

const LINE = "The class's regular coach is not paid for this lesson.";

function panel(coachPick: string) {
  const ld = { mainName: "Lead", attr: null, coaches: [] } as unknown as LessonDetail;
  const sub = {
    coachPick,
    setCoachPick: vi.fn(),
    coachBusy: false,
    coachMsg: null,
    classCoachName: "Lead",
    substituteOptions: [{ id: "k2", name: "Sam" }],
    assignCoach: vi.fn(),
    removeCover: vi.fn(),
  } as unknown as SubstituteState;
  render(<CoachesPanel ld={ld} sub={sub} />);
}

describe("CoachesPanel — the pay line beside Assign", () => {
  it("shows once a substitute is chosen, with the Assign button", () => {
    panel("k2");
    const line = screen.getByText(LINE);
    expect(line.parentElement!.textContent).toContain("Assign");
    expect(screen.getByRole("button", { name: "Assign" }).hasAttribute("disabled")).toBe(false);
  });

  it("is absent until a substitute is chosen", () => {
    panel("");
    expect(screen.queryByText(LINE)).toBeNull();
  });
});

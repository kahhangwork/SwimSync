import { dayLabel, toTimeline, type TimelineRow } from "./progressTimeline";

const TODAY = "2026-12-24";
const row = (over: Partial<TimelineRow>): TimelineRow => ({
  entry_key: "k", kind: "update", happened_on: "2026-10-26", is_mine: false, can_change: false, words: null, coach_name: null, update_id: null,
  update_status: null, update_version: null, original_words: null, grade_changes: null, from_level: null, to_level: null, level_move: null, ...over,
});

describe("toTimeline", () => {
  it("an update names its day and coach, and keeps what a save needs", () => {
    expect(toTimeline([row({ words: "Good kick.", coach_name: "Lee", update_id: "u1", update_status: "waiting", update_version: 2, is_mine: true, can_change: true })], TODAY)).toEqual([
      { key: "k", look: "update", when: "26 Oct, Coach Lee", changes: [], update: { id: "u1", version: 2, status: "waiting", mine: true, canChange: true, words: "Good kick." } },
    ]);
  });

  it("one assessment day is one entry, with a line for each skill", () => {
    const grade_changes = [{ skill: "Glide", from: "Developing", to: "Mastered" }, { skill: "Kick", from: null, to: "Developing" }, { skill: "Float", from: "Mastered", to: null }];
    expect(toTimeline([row({ kind: "grades", grade_changes })], TODAY)).toEqual([
      {
        key: "k", look: "grade", when: "26 Oct, Assessment", update: null,
        changes: [
          { title: "Glide", detail: "Developing to Mastered" },
          { title: "Kick", detail: "First graded, Developing" },
          { title: "Float", detail: "Grade removed, was Mastered" },
        ],
      },
    ]);
  });

  it.each([
    ["up", "up", "Moved up to Dolphin", "From Seahorse"],
    ["down", "level", "Moved to Dolphin", "From Seahorse"],
    ["moved", "level", "Moved to Dolphin", "From Seahorse"],
    ["placed", "level", "Started in Dolphin", null],
    ["removed", "level", "No level now", "From Seahorse"],
    ["level_deleted", "level", "No level now", "Seahorse was deleted"],
    ["merge", "level", "Level is Dolphin", "Two records of this child were joined"],
  ])("a level change that is %s", (level_move, look, title, detail) => {
    const [entry] = toTimeline([row({ kind: "level", level_move, from_level: "Seahorse", to_level: "Dolphin" })], TODAY);
    expect([entry.look, entry.when, entry.changes]).toEqual([look, "26 Oct, School", [{ title, detail }]]);
  });

  it("only a move up is drawn as a promotion, and an unknown kind is left out", () => {
    expect(toTimeline([row({ kind: "photo" })], TODAY)).toEqual([]);
  });
});

it("the year shows only when it is not this year", () => {
  expect([dayLabel("2026-01-02", TODAY), dayLabel("2025-12-31", TODAY)]).toEqual(["2 Jan", "31 Dec 2025"]);
});

import type { AttState, StudentRow } from "../types";
import { fromDBStatus, toDBStatus } from "./attendanceStatus";
import {
  allAbsent,
  allPresent,
  MARK_LABEL,
  markOf,
  marksFor,
  modeOf,
  optionsFor,
  saveButton,
  STATE_OF,
  tally,
  tapped,
  type Mark,
  type Marks,
} from "./marks";

const kid = (id: string, extra: Partial<StudentRow> = {}): StudentRow => ({ id, full_name: `${id} Tan`, ...extra });
const none: AttState = { top: "unmarked", sub: null };
const holiday: AttState = { top: "holiday", sub: null };
const of = (m: Record<string, Mark | null>): Marks =>
  Object.fromEntries(Object.entries(m).map(([id, v]) => [id, v ? STATE_OF[v] : none]));

describe("each mark is one saved status", () => {
  it.each([
    ["here", "present"],
    ["away", "absent"],
    ["rain", "cancelled_rain"],
    ["coach", "cancelled_coach"],
    ["free", "trial_free"],
    ["paid", "trial_paid"],
  ] as const)("%s ↔ %s", (mark, status) => {
    expect(toDBStatus(STATE_OF[mark].top, STATE_OF[mark].sub)).toBe(status);
    expect(markOf(fromDBStatus(status))).toBe(mark);
  });

  it("an unanswered trial, no mark and a public holiday have no status to save", () => {
    expect(toDBStatus(STATE_OF.ask.top, STATE_OF.ask.sub)).toBeNull();
    expect([markOf(none), markOf(holiday), markOf(undefined)]).toEqual([null, null, null]);
  });

  it("the words on the buttons", () => {
    expect(MARK_LABEL).toEqual({
      here: "Present", away: "Absent", rain: "Rained out", coach: "Cancelled", free: "Free trial", paid: "Paid trial",
    });
  });
});

describe("what each child can be marked", () => {
  it("everyone: the full list; a make-up: no trial; a trial: no Present", () => {
    expect(optionsFor(kid("a"))).toEqual(["here", "away", "rain", "coach", "free", "paid"]);
    expect(optionsFor(kid("m", { isMakeup: true }))).toEqual(["here", "away", "rain", "coach"]);
    expect(optionsFor(kid("t", { isTrial: true }))).toEqual(["away", "rain", "coach", "free", "paid"]);
  });

  it("tapping Present on a trial asks; the same tap again clears", () => {
    const t = kid("t", { isTrial: true });
    expect(tapped(t, none, "here")).toEqual(STATE_OF.ask);
    expect(tapped(t, STATE_OF.ask, "here")).toEqual(none);
    expect(tapped(kid("a"), STATE_OF.away, "here")).toEqual(STATE_OF.here);
    expect(tapped(kid("a"), STATE_OF.here, "here")).toEqual(none);
  });
});

describe("All present and All absent", () => {
  const kids = [kid("a"), kid("b"), kid("t", { isTrial: true }), kid("h")];

  it("an informed child stays Absent unless already here; a trial keeps its answer or waits for one", () => {
    const start = { ...of({ a: null, b: null, t: null }), h: holiday };
    expect(allPresent(kids, start, new Set(["b"]))).toEqual({ ...of({ a: "here", b: "away", t: "ask" }), h: holiday });
    expect(allPresent(kids, { ...start, b: STATE_OF.here, t: STATE_OF.paid }, new Set(["b"]))).toEqual({
      ...of({ a: "here", b: "here", t: "paid" }), h: holiday,
    });
  });

  it("an informed trial child stays Absent", () => {
    expect(allPresent([kids[2]], of({ t: null }), new Set(["t"]))).toEqual(of({ t: "away" }));
  });

  it("All absent leaves only the public holiday", () => {
    expect(allAbsent(kids, { ...of({ a: "here", b: null, t: "paid" }), h: holiday })).toEqual({
      ...of({ a: "away", b: "away", t: "away" }), h: holiday,
    });
  });
});

describe("It ran, Rained out, Cancelled", () => {
  const kids = [kid("a"), kid("b"), kid("h")];

  it("the whole lesson takes one status and the marks underneath are kept", () => {
    const marks = { ...of({ a: "here", b: null }), h: holiday };
    expect(marksFor("rain", kids, marks)).toEqual({ ...of({ a: "rain", b: "rain" }), h: holiday });
    expect(marksFor("coach", kids, marks)).toEqual({ ...of({ a: "coach", b: "coach" }), h: holiday });
    expect(marksFor("ran", kids, marks)).toBe(marks);
  });

  it("is read back from the saved marks, and only when every child has the same one", () => {
    expect(modeOf(kids, { ...of({ a: "rain", b: "rain" }), h: holiday })).toBe("rain");
    expect(modeOf(kids, of({ a: "coach", b: "coach", h: "coach" }))).toBe("coach");
    expect(modeOf(kids, of({ a: "rain", b: "coach", h: "rain" }))).toBe("ran");
    expect(modeOf(kids, of({ a: null, b: null, h: null }))).toBe("ran");
    expect(modeOf([], {})).toBe("ran");
  });
});

describe("the Save button", () => {
  const kids = [kid("Anna"), kid("Ben"), kid("Cara")];
  const label = (m: Marks, mode: "ran" | "rain" | "coach" = "ran", later = 0) => saveButton(kids, m, mode, later);

  it.each([
    [{ Anna: null, Ben: null, Cara: null }, "Mark all 3 children to save"],
    [{ Anna: "here", Ben: null, Cara: null }, "Mark 2 more children to save"],
    [{ Anna: "here", Ben: "away", Cara: null }, "Mark Cara to save"],
    [{ Anna: "here", Ben: "away", Cara: "ask" }, "Choose free or paid for Cara"],
  ] as [Record<string, Mark | null>, string][])("%j is grey: %s", (m, text) => {
    expect(label(of(m))).toEqual({ ready: false, label: text });
  });

  it("counts every kind of mark", () => {
    expect(label(of({ Anna: "here", Ben: "away", Cara: "paid" }))).toEqual({ ready: true, label: "Save: 1 present, 1 absent, 1 paid trial" });
    expect(label(of({ Anna: "rain", Ben: "rain", Cara: "rain" }))).toEqual({ ready: true, label: "Save: rained out" });
  });

  it("names the number of lessons when later ones go with it", () => {
    expect(label({}, "rain").label).toBe("Save: rained out");
    expect(label({}, "coach", 2).label).toBe("Save: cancelled, 3 lessons");
  });

  it("tally in words", () => {
    expect(tally(["here", "here", "free", null, "ask"])).toBe("2 present, 1 free trial");
    expect(tally(["coach", "coach"])).toBe("Cancelled");
    expect(tally(["coach", "here"])).toBe("1 present, 1 cancelled");
  });
});

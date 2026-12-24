import React from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { dayOfWeekOf } from "@/lib/lessonDates";
import { calls, childrenMock, confirms, refusalFor, repoMock, resetHarness, toasts, when, writesIn } from "./testing/saveHarness";

import { shownMarks } from "./testing/shownMarks";

const DATE = "2026-09-05";

jest.mock("@/lib/lessonDates", () => ({
  ...jest.requireActual("@/lib/lessonDates"),
  todayInSg: () => "2026-09-05",
}));

jest.mock("@expo/vector-icons", () => {
  const { Text } = jest.requireActual("react-native");
  const Glyph = (p: { name: string }) => <Text>{`icon:${p.name}`}</Text>;
  return { Ionicons: Glyph, Feather: Glyph };
});

const mockReplace = jest.fn();
jest.mock("expo-router", () => ({
  router: { replace: (...a: unknown[]) => mockReplace(...a) },
  useLocalSearchParams: () => ({ id: "class-1", date: "2026-09-05" }),
}));

jest.mock("./dao/markAttendance.repo", () => require("./testing/saveHarness").repoMock);
jest.mock("./dao/markAttendance.rpc", () => require("./testing/saveHarness").rpcMock);
jest.mock("./dao/children.repo", () => require("./testing/saveHarness").childrenMock);
jest.mock("@/store/useAppStore", () => ({
  useAppStore: (sel: any) => sel(require("./testing/saveHarness").store),
}));
jest.mock("@/lib/confirm", () => ({
  confirmAction: (...a: any[]) => require("./testing/saveHarness").confirmAction(...a),
}));
jest.mock("@/lib/supabase", () => require("./testing/saveHarness").supabaseTripwire);

import MarkAttendanceScreen from "@/app/(coach)/classes/[id]/attendance";

const NAMES: Record<string, string> = {
  anna: "Anna Tan",
  ben: "Ben Lim",
  cara: "Cara Ng",
  hana: "Hana Goh",
  tia: "Tia Low",
  mak: "Mak Ong",
  benOnly: "Ben",
};

type Saved = Record<string, string>;
let db: { marks: Saved; by: string; notices: Record<string, string>; cancelled: string[]; accepted: Saved[] };
const notes = (ids: string[]) => Object.fromEntries(ids.map((id) => [id, `note-${id}`]));

const person = (id: string) => ({ id, full_name: NAMES[id] });

type Setup = {
  enrolled?: string[];
  trials?: string[];
  makeups?: string[];
  saved?: Record<string, string>;
  told?: string[];
  coaches?: { coach_id: string; full_name: string; absent: boolean }[];
};

function lesson({ enrolled = ["anna", "ben"], trials = [], makeups = [], saved = {}, told = [], coaches = [] }: Setup) {
  when("loadClass", async () => ({
    data: {
      title: "Tadpoles",
      day_of_week: dayOfWeekOf(DATE),
      coach_id: "coach-1",
      student_class_enrolments: enrolled.map((id) => ({
        is_active: true,
        enrolled_at: "2026-01-01T00:00:00+08:00",
        unenrolled_at: null,
        students: person(id),
      })),
    },
    error: null,
  }));
  when("loadSession", async () => ({
    data: { id: "sess-1", cancelled_at: null, cancellation_reason: null },
    error: null,
  }));
  db = { marks: { ...saved }, by: "profile-1", notices: notes(told), cancelled: [], accepted: [] };
  when("loadAttendance", async () => ({
    data: Object.entries(db.marks).map(([id, status]) => ({
      id: `att-${id}`, student_id: id, status, students: person(id), marked_by: "admin-0", marker: { full_name: "First Marker" },
      last_edited_by: db.by, editor: { full_name: "Olive Owner" },
    })),
    error: null,
  }));
  when("upsertAttendance", async (rows: Parameters<typeof refusalFor>[0]) => {
    const error = refusalFor(rows, { ...db, nameOf: (id) => NAMES[id] });
    if (!error) db.accepted.push(Object.fromEntries(rows.map((r) => [r.student_id, r.status])));
    return { error };
  });
  const booked = (ids: string[]) => async () => ({
    data: ids.filter((id) => !db.cancelled.includes(id)).map((id) => ({ student_id: id, students: person(id) })),
    error: null,
  });
  when("loadTrialBookings", booked(trials));
  when("loadMakeupBookings", booked(makeups));
  when("loadNotices", async () => ({ data: Object.entries(db.notices).map(([student_id, id]) => ({ id, student_id })), error: null }));
  when("sessionShadowCoaches", async () => ({ data: coaches, error: null }));
}

async function open(setup: Setup) {
  lesson(setup);
  const view = render(<MarkAttendanceScreen />);
  await screen.findByTestId("lesson-save");
  return view;
}

const press = (label: string) => fireEvent.press(screen.getByLabelText(label));
const pressText = (text: string) => fireEvent.press(screen.getByText(text));
const saveLabel = () => within(screen.getByTestId("lesson-save")).getByText(/./).props.children as string;
const saveReady = () => screen.getByTestId("lesson-save").props.accessibilityState.disabled === false;
const on = (label: string) => screen.getByLabelText(label).props.accessibilityState.selected as boolean;
const row = (id: string) => within(screen.getByTestId(`child-row-${id}`));

async function save() {
  fireEvent.press(screen.getByTestId("lesson-save"));
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/(coach)/schedule"));
}

function written(): Saved {
  expect(db.accepted).toHaveLength(1);
  return db.accepted[0];
}

beforeEach(() => {
  resetHarness();
  mockReplace.mockClear();
});

describe("Mark Attendance screen", () => {
  it("happy save: each child's mark is the row written, then the screen is left", async () => {
    await open({});
    press("Anna Tan: Present");
    press("Ben Lim: Absent");
    expect(saveLabel()).toBe("Save: 1 present, 1 absent");
    await save();
    const rows = calls.find((c) => c.fn === "upsertAttendance")!.args[0] as any[];
    expect(rows.map(({ student_id, status, lesson_session_id }) => ({ student_id, status, lesson_session_id }))).toEqual([
      { student_id: "anna", status: "present", lesson_session_id: "sess-1" },
      { student_id: "ben", status: "absent", lesson_session_id: "sess-1" },
    ]);
    expect(toasts()).toContainEqual(["Attendance saved.", "success"]);
  });

  it("incomplete: Save is grey, names who is left, and pressing it writes nothing", async () => {
    await open({});
    expect(saveLabel()).toBe("Mark all 2 children to save");
    press("Anna Tan: Present");
    expect(saveLabel()).toBe("Mark Ben to save");
    expect(saveReady()).toBe(false);
    fireEvent.press(screen.getByTestId("lesson-save"));
    await act(async () => {});
    expect(writesIn()).toEqual([]);
    expect(repoMock.upsertAttendance).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("All present → save: every child written, a public-holiday void left out", async () => {
    await open({ enrolled: ["anna", "ben", "hana"], saved: { hana: "holiday" } });
    expect(row("hana").queryByText("Present")).toBeNull();
    expect(row("hana").getByText("Public holiday, no charge")).toBeTruthy();
    pressText("All present");
    await save();
    expect(written()).toEqual({ anna: "present", ben: "present" });
  });

  it("All absent → save: every child absent, the holiday void left out", async () => {
    await open({ enrolled: ["anna", "ben", "hana"], saved: { hana: "holiday" } });
    pressText("All absent");
    await save();
    expect(written()).toEqual({ anna: "absent", ben: "absent" });
  });
});

describe("marks already made", () => {
  it("All present asks before it changes them, names whose, and changes nothing if the coach says no", async () => {
    await open({ enrolled: ["anna", "ben"], saved: {} });
    press("Anna Tan: Absent");
    pressText("All present");
    expect(confirms).toHaveLength(1);
    expect(confirms[0].message).toBe("This also changes the mark you made for Anna.");
    expect(on("Anna Tan: Absent")).toBe(true);
    expect(on("Ben Lim: Present")).toBe(false);
    act(() => confirms[0].onConfirm());
    expect(on("Anna Tan: Present")).toBe(true);
    expect(on("Ben Lim: Present")).toBe(true);
  });
});

describe("telling children apart", () => {
  const twins = (error: unknown = null) =>
    when("fetchChildDetails", async () => ({
      data: error ? null : [
        { id: "ava", full_name: "Kim Ong", date_of_birth: "2018-05-14", notes: "Asthma", tenant_levels: null },
        { id: "ben", full_name: "Kim Ong", date_of_birth: "2018-09-02", notes: null, tenant_levels: null },
      ],
      error,
    }));
  const lessonOfTwins = () => {
    when("loadClass", async () => ({
      data: {
        title: "Tadpoles", day_of_week: dayOfWeekOf(DATE), coach_id: "coach-1",
        student_class_enrolments: ["ava", "ben"].map((id) => ({
          is_active: true, enrolled_at: "2026-01-01T00:00:00+08:00", unenrolled_at: null, students: { id, full_name: "Kim Ong", is_active: true },
        })),
      },
      error: null,
    }));
    when("loadAttendance", async () => ({ data: [], error: null }));
  };

  it("two children with one name carry their birthdays on every button", async () => {
    lesson({ enrolled: ["ava", "ben"], saved: {} });
    lessonOfTwins();
    twins();
    render(<MarkAttendanceScreen />);
    await screen.findByLabelText("Kim Ong, born 14 May 2018: Present");
    press("Kim Ong, born 2 Sept 2018: Absent");
    expect(on("Kim Ong, born 2 Sept 2018: Absent")).toBe(true);
    expect(on("Kim Ong, born 14 May 2018: Absent")).toBe(false);
  });

  it("they can't be marked until their birthdays have loaded", async () => {
    lesson({ enrolled: ["ava", "ben"], saved: {} });
    lessonOfTwins();
    when("fetchChildDetails", () => new Promise(() => {}));
    render(<MarkAttendanceScreen />);
    const buttons = await screen.findAllByLabelText("Kim Ong, birthday loading: Present");
    expect(buttons.map((b) => b.props.accessibilityState.disabled)).toEqual([true, true]);
  });

  it("an empty answer still lets them be marked", async () => {
    lesson({ enrolled: ["ava", "ben"], saved: {} });
    lessonOfTwins();
    when("fetchChildDetails", async () => ({ data: [], error: null }));
    render(<MarkAttendanceScreen />);
    const buttons = await screen.findAllByLabelText("Kim Ong, birthday not known: Present");
    expect(buttons.map((b) => b.props.accessibilityState.disabled)).toEqual([false, false]);
  });

  it("notes that can't be loaded are said to be missing", async () => {
    lesson({ enrolled: ["anna", "ben"], saved: {} });
    twins({ message: "offline" });
    render(<MarkAttendanceScreen />);
    await screen.findByText(/notes could not be loaded/);
  });
});

describe("every button saves its own status", () => {
  it.each([
    ["Present", "present"],
    ["Absent", "absent"],
    ["Rained out", "cancelled_rain"],
    ["Cancelled", "cancelled_coach"],
    ["Free trial", "trial_free"],
    ["Paid trial", "trial_paid"],
  ])("three dots, %s → %s, for that child only", async (button, status) => {
    await open({});
    press("Ben Lim: Absent");
    press("More for Anna Tan");
    const options = screen.getAllByText(button);
    fireEvent.press(options[options.length - 1]);
    await save();
    expect(written()).toEqual({ anna: status, ben: "absent" });
  });

  it.each([
    ["Rained out", "cancelled_rain", "Save: rained out"],
    ["Cancelled", "cancelled_coach", "Save: cancelled"],
  ])("%s for the lesson → %s for every child, and the lesson itself is not touched", async (button, status, label) => {
    await open({ enrolled: ["anna", "ben", "hana"], saved: { hana: "holiday" }, trials: ["tia"] });
    pressText(button);
    expect(screen.getByText(`All 3 children: ${button.toLowerCase()}`)).toBeTruthy();
    expect(saveLabel()).toBe(label);
    await save();
    expect(written()).toEqual({ anna: status, ben: status, tia: status });
    expect(repoMock.createSession).not.toHaveBeenCalled();
  });

  it("a trial child: Present asks free or paid, and Save waits for the answer", async () => {
    await open({ enrolled: ["anna"], trials: ["tia"] });
    press("Anna Tan: Present");
    press("Tia Low: Present");
    expect(saveLabel()).toBe("Choose free or paid for Tia");
    expect(saveReady()).toBe(false);
    press("Tia Low: Paid trial");
    expect(saveLabel()).toBe("Save: 1 present, 1 paid trial");
    press("Tia Low: Free trial");
    await save();
    expect(written()).toEqual({ anna: "present", tia: "trial_free" });
  });

  it("a trial's list has no Present, a make-up's has no trial", async () => {
    await open({ enrolled: [], trials: ["tia"], makeups: ["mak"] });
    press("More for Tia Low");
    expect(screen.getAllByText("Present")).toHaveLength(2);
    expect(screen.getByText("Free trial")).toBeTruthy();
    expect(screen.getByText("Paid trial")).toBeTruthy();
    press("Close");
    press("More for Mak Ong");
    expect(screen.getAllByText("Present")).toHaveLength(3);
    expect(screen.queryByText("Free trial")).toBeNull();
    expect(screen.queryByText("Paid trial")).toBeNull();
  });

  it("tapping the same button again clears the mark", async () => {
    await open({});
    press("Anna Tan: Present");
    expect(on("Anna Tan: Present")).toBe(true);
    press("Anna Tan: Present");
    expect(on("Anna Tan: Present")).toBe(false);
    expect(saveLabel()).toBe("Mark all 2 children to save");
  });
});

describe("looking writes nothing", () => {
  it("opening the screen, and leaving without Save, writes nothing", async () => {
    const view = await open({ told: ["ben"] });
    press("Anna Tan: Present");
    pressText("Rained out");
    press("Back");
    view.unmount();
    await act(async () => {});
    expect(mockReplace).toHaveBeenCalledWith("/(coach)/schedule");
    expect(writesIn()).toEqual([]);
  });

  it("a saved lesson opens as it was saved", async () => {
    await open({ saved: { anna: "present", ben: "absent" } });
    expect(on("Anna Tan: Present")).toBe(true);
    expect(on("Ben Lim: Absent")).toBe(true);
    expect(saveLabel()).toBe("Save: 1 present, 1 absent");
  });

  it("a lesson saved as rained out opens as rained out; It ran starts the marks again", async () => {
    await open({ saved: { anna: "cancelled_rain", ben: "cancelled_rain" } });
    expect(screen.getByText("All 2 children: rained out")).toBeTruthy();
    pressText("It ran");
    expect(saveLabel()).toBe("Mark all 2 children to save");
    expect(writesIn()).toEqual([]);
  });

  it("choosing Rained out and then It ran again brings back the marks already made", async () => {
    await open({});
    press("Anna Tan: Present");
    pressText("Rained out");
    pressText("It ran");
    expect(on("Anna Tan: Present")).toBe(true);
    expect(saveLabel()).toBe("Mark Ben to save");
  });
});

describe("a parent has said the child can't come", () => {
  it("Absent is filled in for a child with no mark, and the coach is told why", async () => {
    await open({ told: ["ben"] });
    expect(on("Ben Lim: Absent")).toBe(true);
    expect(row("ben").getByText("Parent informed")).toBeTruthy();
    expect(saveLabel()).toBe("Mark Anna to save");
  });

  it("the parent's notes stay in view beside it", async () => {
    lesson({ told: ["ben"] });
    when("fetchChildDetails", async () => ({
      data: [{ id: "ben", full_name: "Ben Lim", date_of_birth: null, notes: "Asthma", tenant_levels: null }],
      error: null,
    }));
    render(<MarkAttendanceScreen />);
    await waitFor(() => expect(row("ben").getByText("Asthma")).toBeTruthy());
    expect(row("ben").getByText("Parent informed")).toBeTruthy();
    press("Ben Lim: Present");
    expect(row("ben").getByText("Came after all")).toBeTruthy();
    expect(row("ben").getByText("Asthma")).toBeTruthy();
  });

  it("it never changes a mark already saved", async () => {
    await open({ told: ["ben"], saved: { anna: "present", ben: "present" } });
    expect(on("Ben Lim: Present")).toBe(true);
    expect(row("ben").getByText("Came after all")).toBeTruthy();
  });

  it("All present keeps the informed child Absent and leaves a trial unanswered", async () => {
    await open({ trials: ["tia"], told: ["ben"] });
    pressText("All present");
    expect(on("Anna Tan: Present")).toBe(true);
    expect(on("Ben Lim: Absent")).toBe(true);
    expect(saveLabel()).toBe("Choose free or paid for Tia");
  });

  it("All present leaves the informed child Present when the coach already tapped Present", async () => {
    await open({ told: ["ben"] });
    press("Ben Lim: Present");
    pressText("All present");
    await save();
    expect(written()).toEqual({ anna: "present", ben: "present" });
  });

  it("saved Present, reopened, another child corrected and saved: the first child stays Present", async () => {
    await open({ told: ["ben"], saved: { anna: "present", ben: "present" } });
    press("Anna Tan: Absent");
    await save();
    expect(written()).toEqual({ anna: "absent", ben: "present" });
  });

  it("when notices can't be read the screen says so, and marking still works", async () => {
    lesson({});
    when("loadNotices", async () => ({ data: null, error: { message: "nope" } }));
    render(<MarkAttendanceScreen />);
    await screen.findByText(/Messages from parents could not be loaded/);
    pressText("All present");
    await save();
    expect(written()).toEqual({ anna: "present", ben: "present" });
  });

  describe("and it changes while the lesson is open", () => {
    const tell = (ids: string[]) => {
      db.notices = notes(ids);
    };
    async function refused(text: RegExp) {
      fireEvent.press(screen.getByTestId("lesson-save"));
      await waitFor(() => expect(toasts().at(-1)).toEqual([expect.stringMatching(text), "error"]));
      await waitFor(() => expect(screen.queryByText("Saving…")).toBeNull());
      expect(db.accepted).toEqual([]);
      expect(writesIn().filter((fn) => fn !== "upsertAttendance")).toEqual([]);
      expect(mockReplace).not.toHaveBeenCalled();
    }

    it("a late message fills in Absent and saves nothing; the next Save writes it", async () => {
      await open({});
      pressText("All present");
      tell(["ben"]);
      await refused(/^Not saved yet\. The school was just told that Ben Lim can't come, so Absent is filled in\. Check the marks/);
      expect([on("Anna Tan: Present"), on("Ben Lim: Absent")]).toEqual([true, true]);
      expect(row("ben").getByText("Parent informed")).toBeTruthy();
      await save();
      expect(written()).toEqual({ anna: "present", ben: "absent" });
    });

    it("the coach can still mark that child Present, because they came", async () => {
      await open({});
      pressText("All present");
      tell(["ben"]);
      await refused(/Ben Lim can't come/);
      press("Ben Lim: Present");
      await save();
      expect(written()).toEqual({ anna: "present", ben: "present" });
    });

    it("a mark the coach tapped for one child is kept, and the coach is told once", async () => {
      await open({});
      press("Ben Lim: Present");
      pressText("All present");
      tell(["ben"]);
      await refused(/^Not saved yet\. The school was just told that Ben Lim can't come\. Your mark is kept\. Check the marks/);
      expect(on("Ben Lim: Present")).toBe(true);
      expect(row("ben").getByText("Came after all")).toBeTruthy();
      await save();
      expect(written()).toEqual({ anna: "present", ben: "present" });
    });

    it("an Absent the coach tapped stays when the message is taken back", async () => {
      await open({ told: ["ben"] });
      press("Ben Lim: Present");
      press("Ben Lim: Absent");
      press("Anna Tan: Present");
      tell([]);
      await refused(/^Not saved yet\. Ben Lim can come after all\. Check the marks/);
      expect(on("Ben Lim: Absent")).toBe(true);
      await save();
      expect(written()).toEqual({ anna: "present", ben: "absent" });
    });

    it("All absent stays when a message is taken back, because the coach saw nobody came", async () => {
      await open({ told: ["ben"] });
      pressText("All absent");
      tell([]);
      await refused(/Ben Lim can come after all/);
      await save();
      expect(written()).toEqual({ anna: "absent", ben: "absent" });
    });

    it("All present over a tapped Absent is no longer the coach's own mark for that child", async () => {
      await open({});
      press("Ben Lim: Absent");
      pressText("All present");
      act(() => confirms[0].onConfirm());
      await waitFor(() => expect(on("Ben Lim: Present")).toBe(true));
      tell(["ben"]);
      await refused(/Ben Lim can't come, so Absent is filled in/);
      expect(on("Ben Lim: Absent")).toBe(true);
    });

    it("a mark tapped on and off again is not the coach's own mark", async () => {
      await open({});
      press("Ben Lim: Present");
      press("Ben Lim: Present");
      pressText("All present");
      tell(["ben"]);
      await refused(/Ben Lim can't come, so Absent is filled in/);
    });

    it("a message taken back clears the Absent it filled in, and the coach marks the child", async () => {
      await open({ told: ["ben"] });
      press("Anna Tan: Present");
      tell([]);
      await refused(/^Not saved yet\. Ben Lim can come after all\. Check the marks/);
      expect(saveLabel()).toBe("Mark Ben to save");
      press("Ben Lim: Present");
      await save();
      expect(written()).toEqual({ anna: "present", ben: "present" });
    });

    it("a mark saved earlier is never changed by a late message", async () => {
      await open({ saved: { anna: "present", ben: "present" } });
      press("Anna Tan: Absent");
      tell(["ben"]);
      await save();
      expect(written()).toEqual({ anna: "absent", ben: "present" });
    });

    it("a message the screen has not seen is named even when the coach marked that child Absent already", async () => {
      await open({});
      pressText("All absent");
      tell(["ben"]);
      await refused(/^Not saved yet\. The school was just told that Ben Lim can't come\. Check the marks/);
      await save();
      expect(written()).toEqual({ anna: "absent", ben: "absent" });
    });

    it("messages that can't be read again: the database's words are shown, and the next Save works", async () => {
      await open({});
      pressText("All present");
      tell(["ben"]);
      when("loadNotices", async () => ({ data: null, error: { message: "offline" } }));
      await refused(/^database: message about Ben Lim/);
      expect(screen.getByText(/Messages from parents could not be loaded/)).toBeTruthy();
      await save();
      expect(written()).toEqual({ anna: "present", ben: "present" });
    });

    it("messages that can't be read again: each child is named before their mark is saved over a message", async () => {
      await open({});
      pressText("All present");
      tell(["anna", "ben"]);
      when("loadNotices", async () => ({ data: null, error: { message: "offline" } }));
      await refused(/^database: message about Anna Tan/);
      await refused(/^database: message about Ben Lim/);
      await save();
      expect(written()).toEqual({ anna: "present", ben: "present" });
    });

    it("messages that can't be read again: naming Ben Lim does not let Ben through", async () => {
      await open({ enrolled: ["ben", "benOnly"] });
      pressText("All present");
      tell(["ben", "benOnly"]);
      when("loadNotices", async () => ({ data: null, error: { message: "offline" } }));
      await refused(/^database: message about Ben Lim\.$/);
      await refused(/^database: message about Ben\.$/);
      await save();
      expect(written()).toEqual({ ben: "present", benOnly: "present" });
    });

    describe("what the screen shows after a refusal is what the next Save sends", () => {
      const RAIN = "cancelled_rain";
      it.each<[string, Setup, string[], Partial<typeof db>, RegExp, Saved]>([
        ["rained out over All present", {}, ["All present", "Rained out"], { marks: { ben: "present" } }, /marked Ben Lim while/, { anna: RAIN, ben: "present" }],
        ["rained out over saved marks", { saved: { anna: "present", ben: "present" } }, ["Rained out"], { marks: { anna: "present", ben: "absent" } }, /marked Ben Lim while/, { anna: RAIN, ben: "absent" }],
        ["cancelled over All present", {}, ["All present", "Cancelled"], { marks: { ben: "present" } }, /marked Ben Lim while/, { anna: "cancelled_coach", ben: "present" }],
        ["rained out, with a trial", { trials: ["tia"] }, ["Rained out"], { marks: { ben: "present" } }, /marked Ben Lim while/, { anna: RAIN, ben: "present", tia: RAIN }],
        ["rained out, and someone else marked it cancelled", {}, ["All present", "Rained out"], { marks: { ben: "cancelled_coach" } }, /marked Ben Lim while/, { anna: RAIN, ben: "cancelled_coach" }],
        ["rained out, and a booking is cancelled", { makeups: ["mak"] }, ["All present", "Rained out"], { cancelled: ["mak"] }, /Mak Ong/, { anna: RAIN, ben: RAIN }],
        ["All present, and a message", {}, ["All present"], { notices: notes(["ben"]) }, /Ben Lim can't come, so Absent is filled in/, { anna: "present", ben: "absent" }],
        ["All absent, and a message", {}, ["All absent"], { notices: notes(["ben"]) }, /Ben Lim can't come\. Check/, { anna: "absent", ben: "absent" }],
        ["Present for a child whose message was sent again", { told: ["ben"] }, ["Ben Lim: Present", "Anna Tan: Present"], { notices: { ben: "note-2" } }, /Ben Lim can't come\. Your mark is kept/, { anna: "present", ben: "present" }],
        ["a saved mark removed, and a message", { saved: { anna: "present", ben: "present" } }, ["Anna Tan: Absent"], { marks: { anna: "present" }, notices: notes(["ben"]) }, /mark for Ben Lim was removed\..*Ben Lim can't come, so Absent is filled in/, { anna: "absent", ben: "absent" }],
        ["a removed mark the coach had tapped, and a message", { saved: { anna: "present", ben: "absent" } }, ["Ben Lim: Present"], { marks: { anna: "present" }, notices: notes(["ben"]) }, /mark for Ben Lim was removed\..*Ben Lim can't come, so Absent is filled in/, { anna: "present", ben: "absent" }],
      ])("%s", async (_name, setup, taps, change, says, expected) => {
        await open(setup);
        for (const t of taps) (screen.queryByLabelText(t) ? press : pressText)(t);
        Object.assign(db, { by: "admin-1", ...change });
        await refused(says);
        const shown = shownMarks(screen, Object.keys(NAMES));
        await save();
        expect([shown, written()]).toEqual([expect.objectContaining(expected), expected]);
      });
    });

    it.each<[string, Setup, string[], string[], Saved]>([
      ["the marks made before are back", {}, ["Anna Tan: Present", "Ben Lim: Absent"], [], { anna: "present", ben: "absent" }],
      ["a child whose parent sent a message meanwhile is Absent, not Present", {}, ["All present"], ["ben"], { anna: "present", ben: "absent" }],
      ["an Absent filled in for a message since taken back is cleared", { told: ["ben"] }, ["Anna Tan: Present"], [], { anna: "present", ben: null as never }],
    ])("rained out, refused for a cancelled booking, then It ran: %s", async (_name, setup, taps, told, expected) => {
      await open({ ...setup, makeups: ["mak"] });
      for (const t of taps) (screen.queryByLabelText(t) ? press : pressText)(t);
      pressText("Rained out");
      Object.assign(db, { cancelled: ["mak"], notices: notes(told) });
      await refused(/Mak Ong is off the list/);
      expect(shownMarks(screen, ["anna", "ben"])).toEqual({ anna: "cancelled_rain", ben: "cancelled_rain" });
      pressText("It ran");
      expect(shownMarks(screen, ["anna", "ben"])).toEqual(expected);
    });

    it("marks an admin saved meanwhile are shown with who saved them, not written over", async () => {
      await open({});
      press("Anna Tan: Present");
      press("Ben Lim: Present");
      Object.assign(db, { marks: { anna: "present", ben: "absent" }, by: "admin-1" });
      await refused(/^Not saved yet\. Olive Owner marked Anna Tan and Ben Lim while this was open\. The new marks are shown\. Check the marks/);
      expect([on("Anna Tan: Present"), on("Ben Lim: Absent")]).toEqual([true, true]);
      press("Ben Lim: Present");
      await save();
      expect(written()).toEqual({ anna: "present", ben: "present" });
    });

    it("a saved mark changed meanwhile is shown; the coach's other changes are kept", async () => {
      await open({ saved: { anna: "present", ben: "present" } });
      press("Anna Tan: Absent");
      Object.assign(db, { marks: { anna: "present", ben: "trial_paid" }, by: "admin-1" });
      await refused(/Olive Owner marked Ben Lim while this was open/);
      expect(on("Anna Tan: Absent")).toBe(true);
      await save();
      expect(written()).toEqual({ anna: "absent", ben: "trial_paid" });
    });

    it("a lesson chosen as rained out shows the marks made meanwhile instead", async () => {
      await open({});
      pressText("Rained out");
      Object.assign(db, { marks: { ben: "present" }, by: "admin-1" });
      await refused(/Olive Owner marked Ben Lim while this was open/);
      expect([on("Ben Lim: Present"), saveLabel()]).toEqual([true, "Save: 1 present, 1 rained out"]);
      fireEvent.press(screen.getAllByText("Rained out")[0]);
      await save();
      expect(written()).toEqual({ anna: "cancelled_rain", ben: "cancelled_rain" });
    });

    it("a holiday mark taken off meanwhile leaves that child for the coach to mark", async () => {
      await open({ saved: { ben: "holiday" } });
      press("Anna Tan: Present");
      Object.assign(db, { marks: {}, notices: notes(["anna"]) });
      await refused(/The saved mark for Ben Lim was removed\..*Anna Tan can't come\. Your mark is kept/);
      expect(saveLabel()).toBe("Mark Ben to save");
    });

    it.each([
      [{ trials: ["tia"] }, "tia", ["Tia Low: Present", "Tia Low: Free trial"]],
      [{ makeups: ["mak"] }, "mak", ["Mak Ong: Present"]],
    ])("a booking cancelled meanwhile: %j is taken off, the other marks stay, and the next Save works", async (guest, id, taps) => {
      await open(guest);
      press("Anna Tan: Present");
      press("Ben Lim: Absent");
      taps.forEach(press);
      db.cancelled = [id];
      await refused(new RegExp(`^Not saved yet\\. ${NAMES[id]} is off the list, because the booking was cancelled\\. Check the marks, then save again\\.$`));
      expect(screen.queryByTestId(`child-row-${id}`)).toBeNull();
      expect([on("Anna Tan: Present"), on("Ben Lim: Absent")]).toEqual([true, true]);
      await save();
      expect(written()).toEqual({ anna: "present", ben: "absent" });
    });

    it("a booking cancelled and a parent's message at once: both are said", async () => {
      await open({ makeups: ["mak"] });
      pressText("All present");
      db.cancelled = ["mak"];
      tell(["ben"]);
      await refused(/^Not saved yet\. Mak Ong is off the list, because the booking was cancelled\. The school was just told that Ben Lim can't come, so Absent is filled in\. Check/);
      expect(screen.queryByTestId("child-row-mak")).toBeNull();
      expect(on("Ben Lim: Absent")).toBe(true);
      await save();
      expect(written()).toEqual({ anna: "present", ben: "absent" });
    });

    it("the only child's booking was cancelled: nothing is left to save", async () => {
      await open({ enrolled: [], makeups: ["mak"] });
      press("Mak Ong: Present");
      db.cancelled = ["mak"];
      await refused(/^Not saved yet\. Mak Ong is off the list, because the booking was cancelled\.$/);
      expect(screen.queryByTestId("lesson-save")).toBeNull();
    });

    it("a public holiday set over an old mark names who set it, not who marked before", async () => {
      await open({ saved: { ben: "present" } });
      pressText("All present");
      Object.assign(db, { marks: { ben: "holiday" }, by: "coach-9" });
      await refused(/^Not saved yet\. First Marker marked Ben Lim while this was open/);
    });

    it("the coach's own mark from another phone is called theirs", async () => {
      await open({});
      pressText("All present");
      Object.assign(db, { marks: { ben: "absent" } });
      await refused(/^Not saved yet\. You marked Ben Lim while this was open/);
    });

    it("a rained out lesson does not wait for the check", async () => {
      await open({});
      pressText("Rained out");
      tell(["ben"]);
      await save();
      expect(written()).toEqual({ anna: "cancelled_rain", ben: "cancelled_rain" });
    });
  });
});

describe("coaches who shadowed, and what the coach sees about a child", () => {
  it("unticking a shadow records them away; opening alone writes nothing", async () => {
    await open({ coaches: [{ coach_id: "jo", full_name: "Jo", absent: false }] });
    expect(screen.getByText("Coach Jo was present")).toBeTruthy();
    expect(screen.getByRole("checkbox").props.accessibilityState.checked).toBe(true);
    fireEvent.press(screen.getByRole("checkbox"));
    pressText("All present");
    await save();
    expect(calls.filter((c) => c.fn === "upsertAbsences").map((c) => (c.args[0] as any[]).map((r) => r.coach_id))).toEqual([["jo"]]);
    expect(repoMock.deleteAbsences).not.toHaveBeenCalled();
  });

  it("shadowing coaches that can't be loaded are said to be missing", async () => {
    lesson({});
    when("sessionShadowCoaches", async () => ({ data: null, error: { message: "offline" } }));
    render(<MarkAttendanceScreen />);
    await screen.findByText(/Coaches who shadow this lesson could not be loaded/);
  });

  it("the line under a name: the parent's notes, else the level, else make-up or trial", async () => {
    when("fetchChildDetails", async () => ({
      data: [
        { id: "anna", full_name: "Anna Tan", date_of_birth: null, notes: "Asthma, inhaler in bag", tenant_levels: { label: "Level 3" } },
        { id: "ben", full_name: "Ben Lim", date_of_birth: null, notes: null, tenant_levels: { label: "Level 1" } },
        { id: "cara", full_name: "Cara Ng", date_of_birth: null, notes: " ", tenant_levels: null },
      ],
      error: null,
    }));
    await open({ enrolled: ["anna", "ben", "cara"], makeups: ["mak"], trials: ["tia"] });
    await waitFor(() => expect(row("anna").getByText("Asthma, inhaler in bag")).toBeTruthy());
    expect(row("ben").getByText("Level 1")).toBeTruthy();
    expect(row("cara").getByText("No level yet")).toBeTruthy();
    expect(row("mak").getByText("Make-up")).toBeTruthy();
    expect(row("tia").getByText("Trial")).toBeTruthy();
    expect(childrenMock.fetchChildDetails).toHaveBeenCalled();
  });

  it("a shadow sees the children and no way to mark them", async () => {
    lesson({ saved: { anna: "present" } });
    when("loadMyRosterRow", async () => ({ data: null, error: null }));
    when("loadMyCoach", async () => ({ data: { id: "someone-else" }, error: null }));
    when("isActiveClassShadow", async () => ({ data: true, error: null }));
    render(<MarkAttendanceScreen />);
    await screen.findByText("You're shadowing this lesson");
    expect(row("anna").getByText("Present")).toBeTruthy();
    expect(screen.queryByLabelText("Ben Lim: Present")).toBeNull();
    expect(screen.queryByTestId("lesson-save")).toBeNull();
    expect(screen.queryByText("Rained out")).toBeNull();
    expect(screen.queryByText("All present")).toBeNull();
  });

  it("a lesson with no children says so and offers no Save", async () => {
    lesson({ enrolled: [] });
    render(<MarkAttendanceScreen />);
    await screen.findByText("No children in this lesson");
    expect(screen.queryByTestId("lesson-save")).toBeNull();
  });

  it("while saving, Save says so and nothing else can be pressed", async () => {
    await open({});
    pressText("All present");
    let finish: (v: unknown) => void = () => {};
    when("upsertAttendance", () => new Promise((r) => (finish = r)));
    fireEvent.press(screen.getByTestId("lesson-save"));
    await screen.findByText("Saving…");
    expect(saveReady()).toBe(false);
    expect(screen.getByLabelText("Anna Tan: Absent").props.accessibilityState.disabled).toBe(true);
    await act(async () => finish({ error: null }));
    await waitFor(() => expect(mockReplace).toHaveBeenCalled());
  });
});

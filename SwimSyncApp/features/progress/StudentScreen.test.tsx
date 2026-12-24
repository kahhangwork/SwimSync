import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react-native";

const mockRpc = {
  fetchChildren: jest.fn(), fetchDueCount: jest.fn(), fetchTimeline: jest.fn(),
  writeUpdate: jest.fn(), changeUpdate: jest.fn(), deleteUpdate: jest.fn(),
};
const mockRepo = { fetchLevelSkills: jest.fn(), fetchSkillGrades: jest.fn(), fetchGradeScale: jest.fn() };
jest.mock("./dao/progress.rpc", () => ({
  fetchChildren: () => mockRpc.fetchChildren(),
  fetchDueCount: () => mockRpc.fetchDueCount(),
  fetchTimeline: (...a: unknown[]) => mockRpc.fetchTimeline(...a),
  writeUpdate: (...a: unknown[]) => mockRpc.writeUpdate(...a),
  changeUpdate: (...a: unknown[]) => mockRpc.changeUpdate(...a),
  deleteUpdate: (...a: unknown[]) => mockRpc.deleteUpdate(...a),
}));
jest.mock("./dao/skills.repo", () => ({
  fetchLevelSkills: () => mockRepo.fetchLevelSkills(),
  fetchSkillGrades: () => mockRepo.fetchSkillGrades(),
  fetchGradeScale: () => mockRepo.fetchGradeScale(),
}));
jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null, Feather: () => null }));
jest.mock("@/components/Toast", () => () => null);
const mockConfirm = jest.fn();
jest.mock("@/lib/confirm", () => ({ confirmAction: (...a: unknown[]) => mockConfirm(...a) }));
jest.mock("@/lib/lessonDates", () => ({ ...jest.requireActual("@/lib/lessonDates"), todayInSg: () => "2026-12-24" }));
const mockDismissTo = jest.fn();
let mockFocus: () => void = () => undefined;
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  return {
    router: { dismissTo: (...a: unknown[]) => mockDismissTo(...a) },
    useLocalSearchParams: () => ({ id: "ava" }),
    useFocusEffect: (cb: () => void) =>
      useEffect(() => {
        mockFocus = cb;
        cb();
      }, [cb]),
  };
});

import StudentScreen from "@/app/(coach)/students/[id]";
import { useAppStore } from "@/store/useAppStore";

const ok = (data: unknown) => ({ data, error: null });
const refused = (code: string, message: string) => ({ data: null, error: { code, message } });
const OFFLINE = { data: null, error: { message: "TypeError: Failed to fetch", code: "" } };
const QUESTION = "What has improved, and what's next?";

const ava = {
  student_id: "ava", full_name: "Ava Sample", date_of_birth: "2019-03-01", level_label: "Dolphin",
  classes: [{ id: "c1", title: "Dolphins", day_of_week: "monday", start_time: "16:00:00" }],
  last_update_on: "2026-10-26", due_on: "2026-11-26", days_late: 28, can_write: true, needs_review: true,
};
const update = (over: object = {}) => ({
  entry_key: "update:u1", kind: "update", happened_on: "2026-10-26", words: "Kicks are stronger.", coach_name: "Sam Coach",
  update_id: "u1", update_status: "shared", update_version: 2, is_mine: true, can_change: false, original_words: null,
  grade_changes: null, from_level: null, to_level: null, level_move: null, ...over,
});
const waiting = update({ entry_key: "update:u2", update_id: "u2", happened_on: "2026-12-20", words: "Floats alone.", update_status: "waiting", update_version: 3, can_change: true });

beforeEach(() => {
  mockConfirm.mockReset();
  mockDismissTo.mockReset();
  mockRpc.fetchChildren.mockReset().mockResolvedValue(ok([ava]));
  mockRpc.fetchDueCount.mockReset().mockResolvedValue(ok(1));
  mockRpc.fetchTimeline.mockReset().mockResolvedValue(ok([update()]));
  mockRpc.writeUpdate.mockReset().mockResolvedValue(ok([{ update_id: "u9", update_status: "waiting", update_version: 1 }]));
  mockRpc.changeUpdate.mockReset().mockResolvedValue(ok(4));
  mockRpc.deleteUpdate.mockReset().mockResolvedValue(ok(null));
  mockRepo.fetchLevelSkills.mockReset().mockResolvedValue(ok({ tenant_id: "t", tenant_levels: { tenant_level_skills: [{ id: "k1", label: "Glide", sort_order: 1 }, { id: "k2", label: "Kick", sort_order: 2 }] } }));
  mockRepo.fetchSkillGrades.mockReset().mockResolvedValue(ok([{ skill_id: "k1", grade_level_id: "g2" }, { skill_id: "k2", grade_level_id: "g1" }]));
  mockRepo.fetchGradeScale.mockReset().mockResolvedValue(ok([{ id: "g1", rank: 1, label: "Developing" }, { id: "g2", rank: 2, label: "Mastered" }]));
  useAppStore.setState({ session: { id: "p1", email: "", role: "coach", fullName: "" }, updatesDue: 1, toast: null });
});

const flush = () => act(async () => {});
async function open() {
  render(<StudentScreen />);
  await flush();
}
const press = async (label: string) => {
  await act(async () => fireEvent.press(screen.getByRole("button", { name: label })));
};
const type = (words: string) => fireEvent.changeText(screen.getByLabelText(QUESTION), words);
const isOff = (label: string) => screen.getByRole("button", { name: label }).props.accessibilityState.disabled;
const toast = () => useAppStore.getState().toast?.message;

describe("the child's page", () => {
  it("shows age, class, how late, the level's skills and the timeline, and goes back to Students", async () => {
    await open();
    for (const words of ["Ava Sample", "Age 7. Dolphins, Mon 4:00 PM", "4 weeks late", "Dolphin", "1 of 2 skills done", "26 Oct, Coach Sam Coach", "Kicks are stronger."]) {
      expect(screen.getByText(words)).toBeTruthy();
    }
    expect(screen.getByTestId("skills-bar", { includeHiddenElements: true }).props.style).toMatchObject({ width: "50%" });
    fireEvent.press(screen.getByText("Students"));
    expect(mockDismissTo).toHaveBeenCalledWith("/(coach)/students");
  });

  it("a child who is not in the coach's list gets a plain message and nothing to write", async () => {
    mockRpc.fetchChildren.mockResolvedValue(ok([]));
    mockRpc.fetchTimeline.mockResolvedValue(refused("42501", "You can't see this child's progress."));
    await open();
    expect(screen.getByText("This child is not in your classes")).toBeTruthy();
    expect(screen.queryByText("Write update")).toBeNull();
  });

  it("a failed list is not a missing child, and Try again loads the page", async () => {
    mockRpc.fetchChildren.mockResolvedValueOnce(OFFLINE);
    await open();
    expect(screen.queryByText("This child is not in your classes")).toBeNull();
    expect(screen.getByText("This child could not be loaded")).toBeTruthy();
    await press("Try again");
    expect(screen.getByText("Ava Sample")).toBeTruthy();
  });

  it.each([["thrown", () => { throw new Error("broken"); }], ["rubbish", () => Promise.resolve(ok(7))]])("a list that is %s says so, with Try again", async (_how, answer) => {
    mockRpc.fetchChildren.mockImplementationOnce(answer);
    await open();
    expect(screen.getByText("This child could not be loaded")).toBeTruthy();
    await press("Try again");
    expect(screen.getByText("Ava Sample")).toBeTruthy();
  });

  it("a failed timeline or failed skills leave the rest of the page, with no made-up numbers", async () => {
    mockRpc.fetchTimeline.mockResolvedValueOnce(OFFLINE);
    mockRepo.fetchSkillGrades.mockResolvedValue(OFFLINE);
    await open();
    expect(screen.getByText("Progress could not be loaded")).toBeTruthy();
    expect(screen.getByText("Skills could not be loaded")).toBeTruthy();
    expect(screen.queryByText(/skills done/)).toBeNull();
    expect(screen.getByText("Write update")).toBeTruthy();
    await press("Try again");
    expect(screen.getByText("Kicks are stronger.")).toBeTruthy();
  });

  it("a coach who only shadows or covers can read, and has nothing to write or change", async () => {
    mockRpc.fetchChildren.mockResolvedValue(ok([{ ...ava, can_write: false, days_late: null, due_on: null }]));
    mockRpc.fetchTimeline.mockResolvedValue(ok([waiting]));
    await open();
    expect(screen.getByText("Floats alone.")).toBeTruthy();
    expect(screen.queryByText("Write update")).toBeNull();
    expect(screen.queryByText("Change")).toBeNull();
  });
});

describe("writing an update", () => {
  it("shows the coach's last words, is off while empty, and sends to the school once", async () => {
    let answer: (v: unknown) => void = () => {};
    mockRpc.writeUpdate.mockReturnValue(new Promise((r) => (answer = r)));
    await open();
    await press("Write update");
    expect(screen.getByText("Your last update, 26 Oct")).toBeTruthy();
    expect(screen.getByText("The school checks this before Ava's parents see it.")).toBeTruthy();
    expect(isOff("Send to the school")).toBe(true);
    type("   ");
    expect(isOff("Send to the school")).toBe(true);
    type("  Breathes to the side.  ");
    const send = screen.getByRole("button", { name: "Send to the school" });
    act(() => {
      fireEvent.press(send);
      fireEvent.press(send);
    });
    expect(mockRpc.writeUpdate).toHaveBeenCalledTimes(1);
    expect(mockRpc.writeUpdate.mock.calls[0].slice(1)).toEqual(["ava", "Breathes to the side."]);
    fireEvent.press(screen.getByLabelText("Close"));
    expect(mockConfirm).not.toHaveBeenCalled();
    expect(screen.getByLabelText(QUESTION)).toBeTruthy();
    mockRpc.fetchDueCount.mockResolvedValue(ok(0));
    mockRpc.fetchTimeline.mockResolvedValue(ok([waiting, update()]));
    await act(async () => answer(ok([{ update_id: "u2", update_status: "waiting", update_version: 1 }])));
    expect(screen.queryByLabelText(QUESTION)).toBeNull();
    expect(toast()).toBe("Sent to the school");
    expect(screen.getByText("With the school")).toBeTruthy();
    expect(useAppStore.getState().updatesDue).toBe(0);
  });

  it("another coach's words are not shown as mine", async () => {
    mockRpc.fetchTimeline.mockResolvedValue(ok([update({ is_mine: false })]));
    await open();
    await press("Write update");
    expect(screen.queryByText(/^Your last update/)).toBeNull();
  });

  it("a coach whose words skip the check is told parents see them straight away", async () => {
    mockRpc.fetchChildren.mockResolvedValue(ok([{ ...ava, needs_review: false }]));
    mockRpc.writeUpdate.mockResolvedValue(ok([{ update_id: "u9", update_status: "shared", update_version: 1 }]));
    await open();
    await press("Write update");
    expect(screen.getByText("Ava's parents see this straight away.")).toBeTruthy();
    type("Dives well.");
    await press("Share with parents");
    expect(toast()).toBe("Shared with Ava's parents");
  });

  it("a failed save keeps the words and the save key, so a retry can't save twice; the next box gets a new key", async () => {
    mockRpc.writeUpdate.mockResolvedValueOnce(OFFLINE);
    await open();
    await press("Write update");
    type("Breathes to the side.");
    await press("Send to the school");
    expect(screen.getByText("Could not save. Check your connection and try again.")).toBeTruthy();
    expect(screen.getByLabelText(QUESTION).props.value).toBe("Breathes to the side.");
    await press("Send to the school");
    await press("Write update");
    type("Something else.");
    await press("Send to the school");
    const keys = mockRpc.writeUpdate.mock.calls.map((c) => c[0]);
    expect(keys[0]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
    expect([keys[1] === keys[0], keys[2] === keys[0]]).toEqual([true, false]);
  });

  it("refused as already saved: the message and the words stay, and the page loads again, even if that load fails", async () => {
    mockRpc.writeUpdate.mockResolvedValue(refused("PU001", "An earlier version of this was already saved."));
    await open();
    await press("Write update");
    type("New words.");
    mockRpc.fetchChildren.mockResolvedValue(OFFLINE);
    await press("Send to the school");
    expect(screen.getByText("An earlier version of this was already saved.")).toBeTruthy();
    expect(screen.getByLabelText(QUESTION).props.value).toBe("New words.");
    expect(mockRpc.fetchTimeline).toHaveBeenCalledTimes(2);
  });

  it("closing with typed words asks first; closing an empty box doesn't", async () => {
    await open();
    await press("Write update");
    await press("Close");
    expect(mockConfirm).not.toHaveBeenCalled();
    expect(screen.queryByLabelText(QUESTION)).toBeNull();
    await press("Write update");
    type("Half a thou");
    await press("Close");
    expect(mockConfirm.mock.calls[0].slice(0, 2)).toEqual(["Leave without sending?", "Your words are not sent. Leave without sending?"]);
    expect(screen.getByLabelText(QUESTION)).toBeTruthy();
    await act(async () => mockConfirm.mock.calls[0][2]());
    expect(screen.queryByLabelText(QUESTION)).toBeNull();
    expect(mockRpc.fetchTimeline).toHaveBeenCalledTimes(1);
  });

  it("leaving after a save that may have gone through loads the page again", async () => {
    mockRpc.writeUpdate.mockResolvedValue(OFFLINE);
    await open();
    await press("Write update");
    type("Maybe saved.");
    await press("Send to the school");
    await press("Close");
    expect(mockConfirm.mock.calls[0].slice(0, 2)).toEqual(["Leave this update?", "Your words may already have been sent. Leave and check the child's page?"]);
    await act(async () => mockConfirm.mock.calls[0][2]());
    expect(mockRpc.fetchTimeline).toHaveBeenCalledTimes(2);
  });

  it.each(["PU001", "42501", "23514"])("refused with %s, nothing was sent, and leaving says so", async (code) => {
    mockRpc.writeUpdate.mockResolvedValue(refused(code, "The school's own words."));
    await open();
    await press("Write update");
    type("Refused.");
    await press("Send to the school");
    expect(screen.getByText("The school's own words.")).toBeTruthy();
    await press("Close");
    expect(mockConfirm.mock.calls[0][1]).toBe("Your words are not sent. Leave without sending?");
  });

  it("a lost answer is remembered when the next try is refused", async () => {
    mockRpc.writeUpdate.mockResolvedValueOnce(OFFLINE).mockResolvedValueOnce(refused("42501", "Not your child."));
    await open();
    await press("Write update");
    type("Maybe saved.");
    await press("Send to the school");
    await press("Send to the school");
    await press("Close");
    expect(mockConfirm.mock.calls[0][1]).toMatch(/^Your words may already have been sent\./);
  });

  it("a save that throws keeps the words, says so, and leaves the box usable", async () => {
    mockRpc.writeUpdate.mockRejectedValueOnce(new Error("socket hang up"));
    await open();
    await press("Write update");
    type("Thrown away?");
    await press("Send to the school");
    expect(screen.getByText("Could not save. Check your connection and try again.")).toBeTruthy();
    expect(screen.getByLabelText(QUESTION).props.value).toBe("Thrown away?");
    await press("Close");
    expect(mockConfirm).toHaveBeenCalledTimes(1);
    await press("Send to the school");
    expect(toast()).toBe("Sent to the school");
  });

  it("more than 1,000 characters is said before sending, counted as people see them", async () => {
    await open();
    await press("Write update");
    type("🏊".repeat(1000));
    expect(isOff("Send to the school")).toBe(false);
    type("a".repeat(1003));
    expect(screen.getByText("Keep it under 1,000 characters. Take out 3.")).toBeTruthy();
    expect(isOff("Send to the school")).toBe(true);
  });
});

describe("changing an update the school has not checked", () => {
  beforeEach(() => mockRpc.fetchTimeline.mockResolvedValue(ok([waiting, update()])));

  it("only the waiting one has Change, and its words are filled in and saved with the version shown", async () => {
    await open();
    expect(screen.getAllByText("Change")).toHaveLength(1);
    await press("Change");
    expect(screen.getByLabelText(QUESTION).props.value).toBe("Floats alone.");
    expect(isOff("Save changes")).toBe(true);
    type(" ");
    expect(isOff("Save changes")).toBe(true);
    type("Floats alone for 10 seconds.");
    await press("Save changes");
    expect(mockRpc.changeUpdate).toHaveBeenCalledWith("u2", 3, "Floats alone for 10 seconds.");
    expect(mockRpc.writeUpdate).not.toHaveBeenCalled();
    expect(toast()).toBe("Changes saved");
  });

  it.each([
    ["changed", "Save changes", async () => { type("Floats and kicks."); }],
    ["deleted", "Delete", async () => { await press("Delete"); }],
  ])("until the page has read again after an update is %s, it shows no old status, no Change and no late tag", async (_what, button, edit) => {
    mockRpc.fetchTimeline.mockResolvedValue(ok([waiting, update()]));
    await open();
    expect(screen.getByText("With the school")).toBeTruthy();
    await press("Change");
    let release = (_: unknown) => {};
    mockRpc.fetchTimeline.mockReturnValueOnce(new Promise((done) => { release = done; }));
    mockRpc.fetchChildren.mockReturnValueOnce(new Promise(() => {}));
    await edit();
    await act(async () => {
      if (button === "Delete") mockConfirm.mock.calls[0][2]();
      else fireEvent.press(screen.getByRole("button", { name: button }));
    });
    expect(screen.queryByText("With the school")).toBeNull();
    expect(screen.queryByText("Floats alone.")).toBeNull();
    expect(screen.queryByText("4 weeks late")).toBeNull();
    expect(screen.queryByRole("button", { name: "Change" })).toBeNull();
    expect(screen.getByLabelText("Loading progress")).toBeTruthy();
    let releaseNewer = (_: unknown) => {};
    mockRpc.fetchTimeline.mockReturnValueOnce(new Promise((done) => { releaseNewer = done; }));
    await act(async () => mockFocus());
    await act(async () => release(ok([waiting, update()])));
    expect(screen.queryByText("With the school")).toBeNull();
    await act(async () => releaseNewer(ok([update()])));
    expect(screen.getByText("Kicks are stronger.")).toBeTruthy();
  });

  it("a tab number that never answers doesn't hold the timeline back after a save", async () => {
    await open();
    await press("Change");
    type("Floats and kicks.");
    mockRpc.fetchDueCount.mockReturnValue(new Promise(() => {}));
    mockRpc.fetchTimeline.mockResolvedValue(ok([update()]));
    await act(async () => { fireEvent.press(screen.getByRole("button", { name: "Save changes" })); });
    expect(screen.getByText("Kicks are stronger.")).toBeTruthy();
    expect(screen.queryByLabelText("Loading progress")).toBeNull();
  });

  it("Delete asks first, then deletes and refreshes the number", async () => {
    await open();
    await press("Change");
    await press("Delete");
    expect(mockRpc.deleteUpdate).not.toHaveBeenCalled();
    mockRpc.fetchDueCount.mockResolvedValue(ok(2));
    await act(async () => mockConfirm.mock.calls[0][2]());
    expect(mockRpc.deleteUpdate).toHaveBeenCalledWith("u2", 3);
    expect(toast()).toBe("Update deleted");
    expect(useAppStore.getState().updatesDue).toBe(2);
  });

  it("checked by the school meanwhile: the message shows and nothing closes", async () => {
    mockRpc.deleteUpdate.mockResolvedValue(refused("PU001", "The school has already checked this update, so it can't be changed here."));
    await open();
    await press("Change");
    await press("Delete");
    await act(async () => mockConfirm.mock.calls[0][2]());
    expect(screen.getByText("The school has already checked this update, so it can't be changed here.")).toBeTruthy();
    expect(screen.getByLabelText(QUESTION).props.value).toBe("Floats alone.");
  });
});

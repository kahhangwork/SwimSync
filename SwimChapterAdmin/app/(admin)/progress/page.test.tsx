import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NO_ACCESS } from "@/lib/permissions";
import type { ReviewRow } from "./types";

const h = vi.hoisted(() => ({
  level: { current: "edit" },
  rpc: { reviewQueue: vi.fn(), overdueUpdates: vi.fn(), progressSettings: vi.fn(), shareUpdate: vi.fn(), dontShareUpdate: vi.fn() },
}));
vi.mock("./dao/progress.rpc", () => h.rpc);
vi.mock("@/lib/lessonDates", async (load) => ({ ...(await load<object>()), todayInSg: () => "2026-12-24" }));
vi.mock("@/components/PageHeader", () => ({ PageHeader: () => null }));
vi.mock("@/components/PermissionsProvider", () => ({
  usePermissions: () => ({ perms: { levels: { ...NO_ACCESS, operations: h.level.current } } }),
}));

import ProgressPage from "./page";

const ava: ReviewRow = {
  update_id: "u1", update_version: 1, student_id: "s1", student_name: "Ava Tan", coach_name: "Lee", words: "Good kick.", written_at: "2026-12-20T02:00:00+00:00",
};
const kai: ReviewRow = { ...ava, update_id: "u2", student_id: "s2", student_name: "Kai Lim", words: "Floats alone.", written_at: "2026-12-21T02:00:00+00:00" };
const CHANGED = { code: "PU001", message: "This update changed since you opened it. Look at it again." };
const ok = <T,>(data: T) => ({ data, error: null });
const failed = (error: object = { message: "offline" }) => ({ data: null, error });

const card = (name: string) => within(screen.getByRole("article", { name }));
const box = (name: string) => card(name).getByRole<HTMLTextAreaElement>("textbox");
const type = (name: string, value: string) => fireEvent.change(box(name), { target: { value } });
const press = async (name: string, label: string) => {
  await act(async () => fireEvent.click(card(name).getByRole("button", { name: label })));
};
const open = async () => {
  render(<ProgressPage />);
  await waitFor(() => expect(screen.queryByText("Loading…")).toBeNull());
};

beforeEach(() => {
  h.level.current = "edit";
  h.rpc.reviewQueue = vi.fn().mockResolvedValue(ok([ava, kai]));
  h.rpc.overdueUpdates = vi.fn().mockResolvedValue(ok([]));
  h.rpc.progressSettings = vi.fn().mockResolvedValue(ok([{ update_every: 1, update_unit: "month", coaches: [] }]));
  h.rpc.shareUpdate = vi.fn().mockResolvedValue(ok(2));
  h.rpc.dontShareUpdate = vi.fn().mockResolvedValue(ok(2));
});

describe("waiting for review", () => {
  it("lists the oldest first, each with its child, coach, day and words", async () => {
    await open();
    expect(screen.getAllByRole("article").map((a) => a.getAttribute("aria-label"))).toEqual(["Ava Tan", "Kai Lim"]);
    expect(card("Ava Tan").getByText("Coach Lee, 20 Dec")).toBeTruthy();
    expect(box("Ava Tan").value).toBe("Good kick.");
    expect(screen.getByText("2 updates")).toBeTruthy();
  });

  it("shares the edited words with the version on screen, and keeps what is typed on the next one", async () => {
    await open();
    type("Ava Tan", "Strong kick.");
    type("Kai Lim", "Floats well.");
    h.rpc.reviewQueue.mockResolvedValue(ok([kai]));
    await press("Ava Tan", "Share with parent");
    expect(h.rpc.shareUpdate.mock.calls).toEqual([["u1", 1, "Strong kick."]]);
    expect(screen.queryByRole("article", { name: "Ava Tan" })).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("Shared with Ava Tan's parent.");
    expect(box("Kai Lim").value).toBe("Floats well.");
  });

  it("does not share with one press", async () => {
    await open();
    h.rpc.reviewQueue.mockResolvedValue(ok([kai]));
    await press("Ava Tan", "Don't share");
    expect(h.rpc.dontShareUpdate.mock.calls).toEqual([["u1", 1]]);
    expect(h.rpc.shareUpdate).not.toHaveBeenCalled();
    expect(screen.getByRole("status").textContent).toContain("Not shared.");
  });

  it("saves one at a time: a double press sends once, and the other cards wait", async () => {
    let finish = (_: unknown) => {};
    h.rpc.shareUpdate.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    await open();
    const share = card("Ava Tan").getByRole("button", { name: "Share with parent" });
    act(() => { share.click(); share.click(); });
    expect(h.rpc.shareUpdate).toHaveBeenCalledTimes(1);
    expect(card("Kai Lim").getByRole<HTMLButtonElement>("button", { name: "Share with parent" }).disabled).toBe(true);
    await act(async () => finish(ok(2)));
    expect(card("Kai Lim").getByRole<HTMLButtonElement>("button", { name: "Share with parent" }).disabled).toBe(false);
  });

  it("refused because the coach changed it: typed words stay beside the new ones, and the next press sends the new version", async () => {
    await open();
    type("Ava Tan", "Strong kick.");
    h.rpc.shareUpdate.mockResolvedValueOnce(failed(CHANGED));
    h.rpc.reviewQueue.mockResolvedValue(ok([{ ...ava, update_version: 2, words: "Good kick and glide." }, kai]));
    await press("Ava Tan", "Share with parent");
    expect(card("Ava Tan").getByRole("alert").textContent).toBe(CHANGED.message);
    expect(box("Ava Tan").value).toBe("Strong kick.");
    expect(card("Ava Tan").getByTestId("new-words").textContent).toContain("Good kick and glide.");
    await press("Ava Tan", "Share with parent");
    expect(h.rpc.shareUpdate.mock.calls.at(-1)).toEqual(["u1", 2, "Strong kick."]);
  });

  it("two records joined while typing: names the child it now belongs to, never blames the coach, and keeps the words", async () => {
    await open();
    type("Ava Tan", "Strong kick.");
    h.rpc.shareUpdate.mockResolvedValueOnce(failed(CHANGED));
    h.rpc.reviewQueue.mockResolvedValue(ok([{ ...ava, update_version: 2, student_id: "s9", student_name: "Ava Tan Li" }, kai]));
    await press("Ava Tan", "Share with parent");
    const moved = card("Ava Tan Li");
    expect(moved.getByText("This update now belongs to Ava Tan Li's record. Your words are kept below.")).toBeTruthy();
    expect(moved.queryByText(/The coach changed/)).toBeNull();
    expect(box("Ava Tan Li").value).toBe("Strong kick.");
    await press("Ava Tan Li", "Share with parent");
    expect(h.rpc.shareUpdate.mock.calls.at(-1)).toEqual(["u1", 2, "Strong kick."]);
  });

  it("the coach's new words can be taken instead", async () => {
    await open();
    type("Ava Tan", "Strong kick.");
    h.rpc.shareUpdate.mockResolvedValueOnce(failed(CHANGED));
    h.rpc.reviewQueue.mockResolvedValue(ok([{ ...ava, update_version: 2, words: "Good kick and glide." }]));
    await press("Ava Tan", "Share with parent");
    await press("Ava Tan", "Use the coach's new words");
    expect(box("Ava Tan").value).toBe("Good kick and glide.");
    expect(card("Ava Tan").queryByTestId("new-words")).toBeNull();
  });

  it("already checked by someone else: typed words stay on screen until cleared, with nothing left to send", async () => {
    await open();
    type("Ava Tan", "Strong kick.");
    h.rpc.shareUpdate.mockResolvedValueOnce(failed(CHANGED));
    h.rpc.reviewQueue.mockResolvedValue(ok([kai]));
    await press("Ava Tan", "Share with parent");
    expect(box("Ava Tan").value).toBe("Strong kick.");
    expect(card("Ava Tan").getByText(/no longer waiting/)).toBeTruthy();
    expect(card("Ava Tan").queryByRole("button", { name: "Share with parent" })).toBeNull();
    await press("Ava Tan", "Clear");
    expect(screen.queryByRole("article", { name: "Ava Tan" })).toBeNull();
  });

  it("already checked with nothing typed: says so by name instead of dropping the card silently", async () => {
    await open();
    h.rpc.dontShareUpdate.mockResolvedValueOnce(failed(CHANGED));
    h.rpc.reviewQueue.mockResolvedValue(ok([kai]));
    await press("Ava Tan", "Don't share");
    expect(screen.getByRole("alert").textContent).toContain("Ava Tan's update is no longer waiting.");
  });

  it.each([
    ["answers with an error", () => h.rpc.shareUpdate.mockResolvedValueOnce(failed({ code: "", message: "TypeError: Failed to fetch" }))],
    ["throws", () => h.rpc.shareUpdate.mockRejectedValueOnce(new Error("offline"))],
  ])("a share that %s keeps the words and can be pressed again", async (_how, breakIt) => {
    await open();
    type("Ava Tan", "Strong kick.");
    breakIt();
    await press("Ava Tan", "Share with parent");
    expect(card("Ava Tan").getByRole("alert").textContent).toBe("Could not save this. Check your connection and try again.");
    expect(box("Ava Tan").value).toBe("Strong kick.");
    await press("Ava Tan", "Share with parent");
    expect(h.rpc.shareUpdate).toHaveBeenCalledTimes(2);
  });

  it("empty words can't be shared, and the reason is beside the button", async () => {
    await open();
    type("Ava Tan", "  ");
    expect(card("Ava Tan").getByRole<HTMLButtonElement>("button", { name: "Share with parent" }).disabled).toBe(true);
    expect(card("Ava Tan").getByText("Write something first.")).toBeTruthy();
  });

  it("an admin who can only view reads the words and sees no buttons", async () => {
    h.level.current = "view";
    await open();
    expect(card("Ava Tan").getByText("Good kick.")).toBeTruthy();
    expect(screen.queryAllByRole("button")).toEqual([]);
    expect(screen.queryAllByRole("textbox")).toEqual([]);
  });

  it("says nothing waits only when the list was read", async () => {
    h.rpc.reviewQueue.mockResolvedValue(failed());
    await open();
    expect(screen.queryByText("Nothing to check.")).toBeNull();
    expect(screen.getByRole("alert").textContent).toContain("Could not load the updates waiting for review.");
    h.rpc.reviewQueue.mockResolvedValue(ok([]));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Retry" })));
    expect(screen.getByText("Nothing to check.")).toBeTruthy();
  });

  it("a refresh that fails after a share keeps the other cards and says the list may be old", async () => {
    await open();
    h.rpc.reviewQueue.mockResolvedValue(failed());
    await press("Ava Tan", "Share with parent");
    expect(screen.getAllByRole("article")).toHaveLength(1);
    expect(screen.getByRole("alert").textContent).toContain("may be out of date");
  });
});

describe("overdue", () => {
  const late = (student_id: string, student_name: string, coach_id: string, coach_name: string, last_update_on: string | null, days_late: number) =>
    ({ student_id, student_name, coach_id, coach_name, last_update_on, due_on: "2026-12-01", days_late });

  it("groups by coach, with the late words", async () => {
    h.rpc.overdueUpdates.mockResolvedValue(ok([
      late("s1", "Ava Tan", "c1", "Lee", "2026-10-26", 28), late("s2", "Kai Lim", "c1", "Lee", null, 4), late("s3", "Emma Ng", "c2", "Coach Wen", null, 1),
    ]));
    await open();
    const lee = screen.getByRole("region", { name: "Coach Lee" });
    expect(within(lee).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Ava TanLast update 26 Oct4 weeks late", "Kai LimNo update yet4 days late"]);
    expect(within(screen.getByRole("region", { name: "Coach Wen" })).getByText("1 day late")).toBeTruthy();
    expect(screen.getByText("3 children")).toBeTruthy();
  });

  it("with the setting off: one line with a link, and the queue still shows", async () => {
    h.rpc.progressSettings.mockResolvedValue(ok([{ update_every: null, update_unit: null, coaches: [] }]));
    await open();
    expect(screen.getByRole("link", { name: "Open Update schedule" }).getAttribute("href")).toBe("/settings/progress");
    expect(screen.getAllByRole("article")).toHaveLength(2);
  });

  it("nobody overdue is said only when it was read, and a failure leaves the queue alone", async () => {
    h.rpc.overdueUpdates.mockRejectedValueOnce(new Error("offline"));
    await open();
    expect(screen.queryByText("Nobody is overdue.")).toBeNull();
    expect(screen.getByRole("alert").textContent).toContain("Could not load the overdue updates.");
    expect(screen.getAllByRole("article")).toHaveLength(2);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Retry" })));
    expect(screen.getByText("Nobody is overdue.")).toBeTruthy();
  });
});

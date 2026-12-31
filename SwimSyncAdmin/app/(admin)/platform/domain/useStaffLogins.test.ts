import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

const { api } = vi.hoisted(() => ({ api: { postAs: vi.fn() } }));

vi.mock("../dao/platform.api", () => ({
  postAs: (...sent: unknown[]) => api.postAs(...sent),
}));

import { useStaffLogins } from "./useStaffLogins";
import type { StaffLogin, StaffLoginBatch } from "@/lib/staffLogins";

const TO = { tenantId: "t1", tenantName: "Alpha Swim" };
const person = (id: string, verified = true): StaffLogin => ({
  id, email: null, name: id, expected: "blocked", actual: verified ? "blocked" : "allowed", verified,
  adminDisabled: false, coach: "active",
});
const batch = (rows: StaffLogin[], total: number, next: string | null = null, suspended = true): StaffLoginBatch =>
  ({ success: true, suspended, total, rows, next });
const lost = { res: { ok: false }, json: { error: "Connection lost" } };

function setup(...answers: (StaffLoginBatch | typeof lost)[]) {
  for (const a of answers) api.postAs.mockResolvedValueOnce("res" in a ? a : { res: { ok: true }, json: a });
  const setMessage = vi.fn();
  const { result } = renderHook(() => useStaffLogins(setMessage));
  return { result, setMessage, ids: () => result.current.rows.map((row) => row.id) };
}
const WAITING = [expect.stringContaining("not confirmed yet")];
const sent = () => api.postAs.mock.calls.map(([, body]) => [body.after, body.fix]);
const [a, b] = [person("a"), person("b")];

beforeEach(() => {
  api.postAs = vi.fn();
});

describe("useStaffLogins", () => {
  it("opening reads every batch without fixing anything", async () => {
    const { result, ids } = setup(batch([a], 2, "a"), batch([b], 2));
    await act(() => result.current.open(TO));
    expect(sent()).toEqual([[null, false], ["a", false]]);
    expect(ids()).toEqual(["a", "b"]);
    expect(result.current).toMatchObject({ target: TO, total: 2, busy: false, unfinished: false, error: null });
  });

  it("finishing fixes the rest, then reads everyone again before saying it is done", async () => {
    const { result, setMessage } = setup(batch([b], 2), batch([a, b], 2));
    await act(() => result.current.finish(TO, batch([a], 2, "a")));
    expect(sent()).toEqual([["a", true], [null, false]]);
    expect(setMessage.mock.calls).toEqual([WAITING, [expect.stringContaining("all 2 staff logins are blocked")]]);
  });

  it("a login that stays wrong is shown, and nothing is reported as done", async () => {
    const { result, setMessage } = setup();
    await act(() => result.current.finish(TO, batch([person("a", false)], 1)));
    expect(api.postAs).not.toHaveBeenCalled();
    expect(setMessage.mock.lastCall).toEqual(WAITING);
    expect(result.current.rows).toMatchObject([{ id: "a", verified: false }]);
  });

  it("a login that changed after it was fixed is caught by the second reading", async () => {
    const { result, setMessage } = setup(batch([person("a", false)], 1));
    await act(() => result.current.finish(TO, batch([a], 1)));
    expect(setMessage.mock.lastCall).toEqual(WAITING);
    expect(result.current.rows).toMatchObject([{ id: "a", verified: false }]);
  });

  it("a second reading that fails takes back the verified list", async () => {
    const { result, setMessage } = setup(lost);
    await act(() => result.current.finish(TO, batch([a], 1)));
    expect(result.current).toMatchObject({ rows: [], total: null, error: "Connection lost" });
    expect(setMessage.mock.lastCall).toEqual(WAITING);
  });

  it("a problem found by the second reading stays on screen when a later request fails", async () => {
    const { result } = setup(batch([person("a", false)], 2, "a"), lost);
    await act(() => result.current.finish(TO, batch([a, b], 2)));
    expect(result.current.rows).toMatchObject([{ id: "a", verified: false }]);
  });

  it("a check that finds a problem replaces an earlier success on the page", async () => {
    const { result, setMessage } = setup(batch([a], 1), batch([person("a", false)], 1));
    await act(() => result.current.open(TO));
    expect(setMessage.mock.lastCall).toEqual([expect.stringContaining("blocked")]);
    await act(() => result.current.open(TO));
    expect(setMessage.mock.lastCall).toEqual(WAITING);
  });

  it("fewer people than the business has is never reported as done", async () => {
    const { result, setMessage } = setup(batch([a, b], 3));
    await act(() => result.current.finish(TO, batch([a, b], 2)));
    expect(setMessage.mock.lastCall).toEqual(WAITING);
    expect(result.current.error).toMatch(/its staff changed/);
  });

  it("a lost request keeps what is done, and Fix carries on from there", async () => {
    const { result, ids } = setup(batch([a], 2, "a"), lost, batch([b], 2), batch([a, b], 2));
    await act(() => result.current.open(TO));
    expect(result.current).toMatchObject({ error: "Connection lost", unfinished: true, busy: false });
    await act(() => result.current.fix());
    expect(sent()).toEqual([[null, false], ["a", false], ["a", true], [null, false]]);
    expect(ids()).toEqual(["a", "b"]);
    expect(result.current).toMatchObject({ error: null, unfinished: false });
  });

  it("Fix starts again from the first person when an interrupted check had already found a problem", async () => {
    const { result } = setup(batch([person("a", false)], 2, "a"), lost, batch([a, b], 2), batch([a, b], 2));
    await act(() => result.current.open(TO));
    await act(() => result.current.fix());
    expect(sent().slice(2)).toEqual([[null, true], [null, false]]);
  });

  it("a successful Fix replaces the earlier warning on the page", async () => {
    const { result, setMessage } = setup(batch([a], 1), batch([a], 1));
    await act(() => result.current.finish(TO, batch([person("a", false)], 1)));
    expect(setMessage.mock.lastCall).toEqual(WAITING);
    await act(() => result.current.fix());
    expect(setMessage.mock.lastCall).toEqual([expect.stringContaining("all 1 staff logins are blocked")]);
  });

  it.each([
    ["between batches", [batch([a], 2, "a"), batch([b], 2, null, false)], false],
    ["between fixing and the second reading", [batch([a], 1, null, false)], true],
  ] as const)("a business suspended or unsuspended %s clears the list and says so", async (_name, answers, finishing) => {
    const { result, setMessage } = setup(...answers);
    await act(() => finishing ? result.current.finish(TO, batch([a], 1)) : result.current.open(TO));
    expect(result.current.rows).toEqual([]);
    expect(result.current.error).toMatch(/changed while the logins were being checked/);
    expect(result.current).toMatchObject({ busy: false, unfinished: false });
    expect(setMessage.mock.lastCall).toEqual(WAITING);
  });

  it("holds the dialog open while it fixes, and lets go for the second reading", async () => {
    const answers: ((_: unknown) => void)[] = [];
    api.postAs.mockImplementation(() => new Promise((resolve) => { answers.push(resolve); }));
    const { result } = setup();
    let running: Promise<void>;
    act(() => { running = result.current.finish(TO, batch([a], 2, "a")); });
    expect(result.current.fixing).toBe(true);
    await act(async () => answers[0]({ res: { ok: true }, json: batch([b], 2) }));
    expect(result.current).toMatchObject({ busy: true, fixing: false });
    await act(async () => {
      answers[1]({ res: { ok: true }, json: batch([a, b], 2) });
      await running;
    });
    expect(result.current).toMatchObject({ busy: false, fixing: false });
  });

  it("closing stops the run and ignores a late answer", async () => {
    let answerLate = (_: unknown) => {};
    api.postAs.mockReturnValueOnce(new Promise((resolve) => { answerLate = resolve; }));
    const { result } = setup();
    let running: Promise<void>;
    act(() => { running = result.current.open(TO); });
    expect(result.current.busy).toBe(true);
    await act(() => result.current.close());
    await act(async () => {
      answerLate({ res: { ok: true }, json: batch([a], 2, "a") });
      await running;
    });
    expect(result.current).toMatchObject({ target: null, rows: [], busy: false });
    expect(api.postAs).toHaveBeenCalledTimes(1);
  });
});

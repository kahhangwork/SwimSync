import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";

const { repo, rpc, read } = vi.hoisted(() => ({
  repo: { loadPackageEnd: vi.fn() },
  rpc: { extendPackageTo: vi.fn(), drawPreviewedLessons: vi.fn() },
  read: vi.fn(),
}));
vi.mock("../dao/backlogPage.rpc", () => ({ fetchBacklogPage: read }));
vi.mock("../dao/packages.repo", () => repo);
vi.mock("../dao/packages.rpc", () => rpc);
vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: reached the real supabase client");
});

import { useExtend } from "./useExtend";
import { ExtendModal } from "../ui/ExtendModal";
import type { Purchase } from "../types";

const setBusy = vi.fn();
const reload = vi.fn();
const onCovered = vi.fn();
const pkg = (expires_on: string) =>
  ({ id: "pkg-1", name: "10 Group", parent_name: "Mum", expires_on }) as Purchase;
const end = (expires_on: string | null) => ({ data: { expires_on }, error: null });

function Dialog({ purchase }: { purchase: Purchase }) {
  const form = useExtend({ setBusy, reload, onCovered });
  return <>
    <button onClick={() => form.openExtend(purchase)}>Open</button>
    <ExtendModal form={form} busy={false} />
  </>;
}
function open(expires = "2026-12-31") {
  render(<Dialog purchase={pkg(expires)} />);
  fireEvent.click(screen.getByText("Open"));
}
const weeks = (value: string) => fireEvent.change(screen.getByLabelText("Extra weeks"), { target: { value } });
const pick = (value: string) => {
  fireEvent.click(screen.getByLabelText("Choose an end date"));
  fireEvent.change(screen.getByLabelText("New end date"), { target: { value } });
};
const save = () => act(async () => { fireEvent.click(screen.getByText("Extend package")); });
const preview = () => screen.getByTestId("extend-preview").textContent;

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-22T10:00:00+08:00") });
  rpc.extendPackageTo.mockImplementation(async (_id: string, _seen: string, newEnd: string) => ({ data: newEnd, error: null, status: 200 }));
  read.mockResolvedValue({ scopeTotal: 0 });
});
afterEach(() => vi.useRealTimers());

describe("Extend", () => {
  it("previews the resulting date for weeks, sends the date it showed and shows the date saved", async () => {
    open();
    weeks("2");
    expect(preview()).toBe("New end date: 14/01/2027 (+14 days).");
    fireEvent.change(screen.getByLabelText(/Reason/), { target: { value: " Goodwill " } });
    await save();
    expect(rpc.extendPackageTo.mock.calls).toEqual([["pkg-1", "2026-12-31", "2027-01-14", "Goodwill"]]);
    const status = screen.getByRole("status").textContent;
    expect(status).toContain("Extended to 14/01/2027");
    expect(status).not.toContain("you chose");
    expect(status).not.toContain("Check marked lessons");
    expect(reload).toHaveBeenCalledTimes(1);
    expect(setBusy.mock.calls).toEqual([[true], [false]]);
  });

  it("an exact date is sent as chosen, and the picker is limited to 1 to 365 days", async () => {
    open();
    pick("2027-01-05");
    const input = screen.getByLabelText("New end date") as HTMLInputElement;
    expect([input.min, input.max]).toEqual(["2027-01-01", "2027-12-31"]);
    expect(preview()).toBe("New end date: 05/01/2027 (+5 days).");
    await save();
    expect(rpc.extendPackageTo).toHaveBeenCalledWith("pkg-1", "2026-12-31", "2027-01-05", "");
  });

  it("a date outside the range is refused without reading or writing", async () => {
    open();
    pick("2028-01-01");
    await save();
    expect(screen.getByRole("alert").textContent).toMatch(/365 days/);
    expect(read).not.toHaveBeenCalled();
    expect(rpc.extendPackageTo).not.toHaveBeenCalled();
  });

  it("clears the error when the entry or the option changes", async () => {
    open();
    weeks("0");
    await save();
    expect(screen.getByRole("alert")).toBeTruthy();
    weeks("2");
    expect(screen.queryByRole("alert")).toBeNull();
    weeks("0");
    await save();
    fireEvent.click(screen.getByLabelText("Choose an end date"));
    expect(screen.queryByRole("alert")).toBeNull();
    await save();
    expect(screen.getByRole("alert")).toBeTruthy();
    pick("2027-01-05");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("says a package extended to a past date will still have ended, but not one ending today", () => {
    open("2026-12-01");
    weeks("1");
    expect(preview()).toContain("will still have ended");
    pick("2026-12-22");
    expect(preview()).not.toContain("will still have ended");
  });

  const moved = { data: null, status: 400, error: { code: "PK003", message: "The end date is now 7 Jan 2027, so nothing was changed." } };

  it("shows the refusal and the new date when the end date changed since the dialog opened", async () => {
    rpc.extendPackageTo.mockResolvedValueOnce(moved);
    repo.loadPackageEnd.mockResolvedValue(end("2027-01-07"));
    open();
    await save();
    expect(screen.getByRole("alert").textContent).toBe(moved.error.message);
    expect(preview()).toContain("14/01/2027");
    await save();
    expect(rpc.extendPackageTo).toHaveBeenLastCalledWith("pkg-1", "2027-01-07", "2027-01-14", "");
  });

  it("still shows the refusal when the new date cannot be read", async () => {
    rpc.extendPackageTo.mockResolvedValueOnce(moved);
    repo.loadPackageEnd.mockRejectedValue(new Error("down"));
    open();
    await save();
    expect(screen.getByRole("alert").textContent).toBe(moved.error.message);
    expect(reload).toHaveBeenCalledOnce();
  });

  it.each([
    ["Only an active package can be extended.", "Only an active package can be extended."],
    ["  ", "Could not extend that package."],
  ])("shows the refusal %j as %j", async (message, shown) => {
    rpc.extendPackageTo.mockResolvedValue({ error: { message, code: "23514" }, status: 400 });
    open();
    await save();
    expect(screen.getByRole("alert").textContent).toBe(shown);
    expect(reload).not.toHaveBeenCalled();
  });

  it("says so when the saved date is not the one chosen", async () => {
    rpc.extendPackageTo.mockResolvedValue({ data: "2027-01-14", error: null, status: 200 });
    open();
    await save();
    expect(screen.getByRole("status").textContent).toContain("This is not the 07/01/2027 you chose");
  });

  it("a missing saved date is treated as unknown and never invites a second extension", async () => {
    rpc.extendPackageTo.mockResolvedValue({ data: null, error: null, status: 200 });
    open();
    await save();
    expect(screen.getByRole("status").textContent).toContain("may or may not have been extended");
    expect(screen.queryByText("Extend package")).toBeNull();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["a dropped connection", () => Promise.resolve({ error: { message: "TypeError: Failed to fetch", code: "" }, status: 0 })],
    ["a gateway failure", () => Promise.resolve({ error: { message: "<html>" }, status: 504 })],
    ["a thrown failure", () => Promise.reject(new Error("network"))],
  ])("%s says the outcome is unknown, refreshes the table and cannot be pressed again", async (_name, answer) => {
    rpc.extendPackageTo.mockImplementation(answer);
    open();
    await save();
    expect(screen.getByRole("status").textContent).toContain("may or may not have been extended");
    expect(screen.getByRole("status").textContent).not.toContain("fetch");
    expect(screen.queryByText("Extend package")).toBeNull();
    expect(rpc.extendPackageTo).toHaveBeenCalledTimes(1);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(setBusy).toHaveBeenLastCalledWith(false);
  });

  const lost = { data: null, error: { message: "TypeError: Failed to fetch", code: "" }, status: 0 };
  const again = () => act(async () => { fireEvent.click(screen.getByText("Check again")); });

  it("checking an unknown outcome that did save asks only about the newly covered lessons", async () => {
    rpc.extendPackageTo.mockResolvedValue(lost);
    repo.loadPackageEnd.mockResolvedValue(end("2026-12-08"));
    read.mockResolvedValue({ scopeTotal: 1 });
    open("2026-12-01");
    await save();
    expect(read).not.toHaveBeenCalled();
    await again();
    expect(onCovered).toHaveBeenCalledWith(expect.objectContaining({ window: { after: "2026-12-01", through: "2026-12-08" } }));
    expect(rpc.extendPackageTo).toHaveBeenCalledOnce();
  });

  it.each([
    ["the old date", "2026-12-01", "01/12/2026"],
    ["an earlier date", "2026-11-24", "24/11/2026"],
    ["someone else's later date", "2026-12-15", "15/12/2026"],
  ])("an unknown outcome is never called saved or failed when the package ends on %s", async (_name, now, shown) => {
    rpc.extendPackageTo.mockResolvedValueOnce(lost);
    repo.loadPackageEnd.mockResolvedValue(end(now));
    open("2026-12-01");
    await save();
    await again();
    expect(screen.getByRole("alert").textContent).toBe(
      `The package ends on ${shown}. Look for your extension in the package's details before trying again.`);
    expect(read).not.toHaveBeenCalled();
    await save();
    expect(rpc.extendPackageTo).toHaveBeenLastCalledWith("pkg-1", now, expect.any(String), "");
  });

  it("an unknown outcome stays unknown while the end date cannot be read", async () => {
    rpc.extendPackageTo.mockResolvedValue(lost);
    repo.loadPackageEnd.mockRejectedValue(new Error("down"));
    open();
    await save();
    await again();
    expect(screen.getByRole("status").textContent).toContain("may or may not have been extended");
    expect(read).not.toHaveBeenCalled();
  });

  it("a second press while the first is saving sends nothing", async () => {
    let answer = (_value: unknown) => {};
    rpc.extendPackageTo.mockImplementationOnce(() => new Promise((resolve) => { answer = resolve; }));
    open();
    await save();
    await save();
    await act(async () => answer({ data: "2027-01-07", error: null, status: 200 }));
    expect(rpc.extendPackageTo).toHaveBeenCalledTimes(1);
  });

  it("⚠ RISK 3 — reads only lessons after the old end and up to the saved one, then asks and draws nothing", async () => {
    const page = { scopeTotal: 3 };
    read.mockResolvedValue(page);
    open("2026-12-01");
    await save();
    const window = { after: "2026-12-01", through: "2026-12-08" };
    expect(read.mock.calls).toEqual([["pkg-1", window, expect.objectContaining({ offset: 0, search: "", filters: {} })]]);
    expect(onCovered.mock.calls).toEqual([[{ packageId: "pkg-1", packageName: "10 Group", window, initialPage: page }]]);
    expect(screen.queryByText("Extend package")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
    expect(rpc.drawPreviewedLessons).not.toHaveBeenCalled();
  });

  it("asks nothing when the new end date covers no marked lesson", async () => {
    open("2026-12-01");
    await save();
    expect(onCovered).not.toHaveBeenCalled();
    expect(screen.getByRole("status").textContent).toBe("Extended to 08/12/2026.");
  });

  it("⚠ RISK 3 — a failed lesson check is retried between the same two dates, never the whole package", async () => {
    read.mockRejectedValueOnce(new Error("down")).mockResolvedValueOnce({ scopeTotal: 1 });
    open("2026-12-01");
    await save();
    const status = screen.getByRole("status").textContent;
    expect(status).toContain("Extended to 08/12/2026");
    expect(status).toContain("could not be checked");
    expect(status).not.toContain("Check marked lessons");
    expect(onCovered).not.toHaveBeenCalled();
    await again();
    const window = { after: "2026-12-01", through: "2026-12-08" };
    expect(read.mock.calls.map(call => call[1])).toEqual([window, window]);
    expect(onCovered).toHaveBeenCalledWith(expect.objectContaining({ window }));
  });
});

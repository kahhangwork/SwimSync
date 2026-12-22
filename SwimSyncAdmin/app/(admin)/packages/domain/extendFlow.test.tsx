import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";

const { repo, rpc } = vi.hoisted(() => ({
  repo: { loadPackageEnd: vi.fn() },
  rpc: { extendPackage: vi.fn(), drawPackageBacklog: vi.fn() },
}));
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
const pkg = (expires_on: string) =>
  ({ id: "pkg-1", name: "10 Group", parent_name: "Mum", expires_on }) as Purchase;
const end = (expires_on: string | null) => ({ data: { expires_on }, error: null });

function Dialog({ purchase }: { purchase: Purchase }) {
  const form = useExtend({ setBusy, reload });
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
  rpc.extendPackage.mockResolvedValue({ error: null, status: 204 });
});
afterEach(() => vi.useRealTimers());

describe("Extend", () => {
  it("previews the resulting date for weeks, saves the days and shows the date read back", async () => {
    repo.loadPackageEnd.mockResolvedValueOnce(end("2026-12-31")).mockResolvedValueOnce(end("2027-01-14"));
    open();
    weeks("2");
    expect(preview()).toBe("New end date: 14/01/2027 (+14 days).");
    fireEvent.change(screen.getByLabelText(/Reason/), { target: { value: " Goodwill " } });
    await save();
    expect(rpc.extendPackage.mock.calls).toEqual([["pkg-1", 14, "Goodwill"]]);
    const status = screen.getByRole("status").textContent;
    expect(status).toContain("now ends on 14/01/2027");
    expect(status).not.toContain("you chose");
    expect(status).not.toContain("Check marked lessons");
    expect(reload).toHaveBeenCalledTimes(1);
    expect(setBusy.mock.calls).toEqual([[true], [false]]);
  });

  it("an exact date sends the days between, and the picker is limited to 1 to 365 days", async () => {
    repo.loadPackageEnd.mockResolvedValueOnce(end("2026-12-31")).mockResolvedValueOnce(end("2027-01-05"));
    open();
    pick("2027-01-05");
    const input = screen.getByLabelText("New end date") as HTMLInputElement;
    expect([input.min, input.max]).toEqual(["2027-01-01", "2027-12-31"]);
    expect(preview()).toBe("New end date: 05/01/2027 (+5 days).");
    await save();
    expect(rpc.extendPackage).toHaveBeenCalledWith("pkg-1", 5, "");
  });

  it("a date outside the range is refused without reading or writing", async () => {
    open();
    pick("2028-01-01");
    await save();
    expect(screen.getByRole("alert").textContent).toMatch(/365 days/);
    expect(repo.loadPackageEnd).not.toHaveBeenCalled();
    expect(rpc.extendPackage).not.toHaveBeenCalled();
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

  it("refuses when the end date changed since the dialog opened, then shows the new date", async () => {
    repo.loadPackageEnd.mockResolvedValue(end("2027-01-07"));
    open();
    await save();
    expect(rpc.extendPackage).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain("now 07/01/2027, so nothing was changed");
    expect(preview()).toContain("14/01/2027");
  });

  it.each([
    () => Promise.resolve({ data: null, error: { message: "down" } }),
    () => Promise.reject(new Error("down")),
  ])("writes nothing when the current end date cannot be read (%#)", async (answer) => {
    repo.loadPackageEnd.mockImplementation(answer);
    open();
    await save();
    expect(rpc.extendPackage).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain("Nothing was changed");
  });

  it.each([
    ["Only an active package can be extended.", "Only an active package can be extended."],
    ["  ", "Could not extend that package."],
  ])("shows the refusal %j as %j", async (message, shown) => {
    repo.loadPackageEnd.mockResolvedValue(end("2026-12-31"));
    rpc.extendPackage.mockResolvedValue({ error: { message, code: "23514" }, status: 400 });
    open();
    await save();
    expect(screen.getByRole("alert").textContent).toBe(shown);
    expect(reload).not.toHaveBeenCalled();
  });

  it("says so when the saved date is not the one chosen", async () => {
    repo.loadPackageEnd.mockResolvedValueOnce(end("2026-12-31")).mockResolvedValueOnce(end("2027-01-14"));
    open();
    await save();
    expect(screen.getByRole("status").textContent).toContain("This is not the 07/01/2027 you chose");
  });

  it("a failed read-back never invites a second extension", async () => {
    repo.loadPackageEnd.mockResolvedValueOnce(end("2026-12-31")).mockRejectedValueOnce(new Error("down"));
    open();
    await save();
    expect(screen.getByRole("status").textContent).toContain("could not be read back");
    expect(screen.queryByText("Extend package")).toBeNull();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["a dropped connection", () => Promise.resolve({ error: { message: "TypeError: Failed to fetch", code: "" }, status: 0 })],
    ["a gateway failure", () => Promise.resolve({ error: { message: "<html>" }, status: 504 })],
    ["a thrown failure", () => Promise.reject(new Error("network"))],
  ])("%s says the outcome is unknown, refreshes the table and cannot be pressed again", async (_name, answer) => {
    repo.loadPackageEnd.mockResolvedValue(end("2026-12-31"));
    rpc.extendPackage.mockImplementation(answer);
    open();
    await save();
    expect(screen.getByRole("status").textContent).toContain("may or may not have been extended");
    expect(screen.getByRole("status").textContent).not.toContain("fetch");
    expect(screen.queryByText("Extend package")).toBeNull();
    expect(rpc.extendPackage).toHaveBeenCalledTimes(1);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(setBusy).toHaveBeenLastCalledWith(false);
  });

  it("an unknown outcome on an expired package still points to Check marked lessons", async () => {
    repo.loadPackageEnd.mockResolvedValue(end("2026-12-01"));
    rpc.extendPackage.mockResolvedValue({ error: { message: "TypeError: Failed to fetch", code: "" }, status: 0 });
    open("2026-12-01");
    await save();
    expect(screen.getByRole("status").textContent).toContain("Check marked lessons");
  });

  it("a second press while the first is saving sends nothing", async () => {
    let answer = (_value: unknown) => {};
    repo.loadPackageEnd.mockImplementationOnce(() => new Promise((resolve) => { answer = resolve; }))
      .mockResolvedValue(end("2026-12-31"));
    open();
    await save();
    await save();
    await act(async () => answer(end("2026-12-31")));
    expect(rpc.extendPackage).toHaveBeenCalledTimes(1);
  });

  it("⚠ RISK 3 — extending an expired package points to Check marked lessons and draws nothing", async () => {
    repo.loadPackageEnd.mockResolvedValueOnce(end("2026-12-01")).mockResolvedValueOnce(end("2026-12-08"));
    open("2026-12-01");
    await save();
    expect(screen.getByRole("status").textContent).toContain("Nothing was drawn");
    expect(screen.getByRole("status").textContent).toContain("Check marked lessons");
    expect(rpc.drawPackageBacklog).not.toHaveBeenCalled();
  });
});

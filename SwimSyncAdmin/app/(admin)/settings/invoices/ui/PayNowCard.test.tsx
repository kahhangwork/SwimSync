import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { PayNowKind } from "../types";

const h = vi.hoisted(() => ({
  level: "edit", loadNumbers: vi.fn(), loadWaiting: vi.fn(), removeNumber: vi.fn(),
  saveNumber: vi.fn(), confirmNumber: vi.fn(), discardNumber: vi.fn(), draw: vi.fn(),
}));
vi.mock("@/components/PermissionsProvider", () => ({
  usePermissions: () => ({ userId: "u1", tenantId: "t1", perms: { levels: { billing: h.level } } }),
}));
vi.mock("../dao/payNow.repo", () => ({
  loadNumbers: (...a: unknown[]) => h.loadNumbers(...a), loadWaiting: (...a: unknown[]) => h.loadWaiting(...a), removeNumber: (...a: unknown[]) => h.removeNumber(...a),
}));
vi.mock("../dao/payNow.rpc", () => ({
  saveNumber: (...a: unknown[]) => h.saveNumber(...a), confirmNumber: (...a: unknown[]) => h.confirmNumber(...a), discardNumber: (...a: unknown[]) => h.discardNumber(...a),
}));
vi.mock("qrcode", () => ({ default: { toDataURL: (...a: unknown[]) => h.draw(...a) } }));

import { PayNowCard } from "./PayNowCard";

type Numbers = Record<PayNowKind, string | null>;
let inUse: Numbers;
let waiting: Numbers;
const ok = { error: null, status: 200 };

beforeEach(() => {
  for (const name of ["loadNumbers", "loadWaiting", "removeNumber", "saveNumber", "confirmNumber", "discardNumber", "draw"] as const) h[name] = vi.fn();
  h.level = "edit";
  inUse = { uen: null, mobile: "91112222" };
  waiting = { uen: null, mobile: null };
  h.loadNumbers.mockImplementation(async () => ({ data: { display_name: "Look Swim", paynow_uen: inUse.uen, paynow_mobile: inUse.mobile, paynow_qr_url: "https://x/qr" }, error: null }));
  h.loadWaiting.mockImplementation(async () => ({ data: (["uen", "mobile"] as const).flatMap((kind) => (waiting[kind] ? [{ kind, value: waiting[kind] }] : [])), error: null }));
  h.saveNumber.mockImplementation(async (_t: string, kind: PayNowKind, typed: string) => { waiting[kind] = typed.replace(/\s|\+65/g, ""); return ok; });
  h.confirmNumber.mockImplementation(async (_t: string, kind: PayNowKind, value: string) => { inUse[kind] = value; waiting[kind] = null; return ok; });
  h.discardNumber.mockImplementation(async (_t: string, kind: PayNowKind) => { waiting[kind] = null; return ok; });
  h.removeNumber.mockImplementation(async (_t: string, kind: PayNowKind) => { inUse[kind] = null; return ok; });
  h.draw.mockImplementation(async (payload: string) => `data:${payload}`);
});

const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const box = (kind: PayNowKind) => within(screen.getByTestId(`paynow-${kind}`));
async function open() {
  render(<PayNowCard />);
  await flush();
}
async function press(kind: PayNowKind, name: string) {
  fireEvent.click(box(kind).getByRole("button", { name }));
  await flush();
}
async function saveNew(kind: PayNowKind, typed: string) {
  fireEvent.change(box(kind).getByRole("textbox"), { target: { value: typed } });
  await press(kind, "Save and test");
}

it("a changed number waits beside the one bills still use, and only confirming switches them", async () => {
  await open();
  expect(box("mobile").getByText("Used on bills")).toBeTruthy();
  await press("mobile", "Change");
  await saveNew("mobile", "+65 8123 4567");
  expect(h.saveNumber).toHaveBeenCalledWith("t1", "mobile", "+65 8123 4567");
  expect(box("mobile").getByText("Check 81234567 before bills use it")).toBeTruthy();
  expect(box("mobile").getByText("Bills use 91112222 until you confirm.")).toBeTruthy();
  expect(box("mobile").getByText("91112222")).toBeTruthy();
  await press("mobile", "The name is right");
  expect(h.confirmNumber.mock.calls).toEqual([["t1", "mobile", "81234567"]]);
  expect(box("mobile").getByText("81234567")).toBeTruthy();
  expect(box("mobile").queryByText(/before bills use it/)).toBeNull();
});

it("the test QR and the confirmation both use the number the database kept, not what was typed", async () => {
  h.saveNumber.mockImplementation(async () => { waiting.uen = "T08LL1234A"; return ok; });
  await open();
  await saveNew("uen", " t08ll 1234a ");
  expect(box("uen").getByAltText("Test QR for T08LL1234A").getAttribute("src")).toContain("T08LL1234A");
  await press("uen", "The name is right");
  expect(h.confirmNumber.mock.calls).toEqual([["t1", "uen", "T08LL1234A"]]);
});

it("a refused number says why, keeps what was typed and shows no QR", async () => {
  h.saveNumber.mockResolvedValue({ error: { message: "That isn't a UEN. Check it against your ACRA or bank papers." }, status: 400 });
  await open();
  await saveNew("uen", "12AB");
  expect(box("uen").getByRole("alert").textContent).toBe("That isn't a UEN. Check it against your ACRA or bank papers.");
  expect((box("uen").getByRole("textbox") as HTMLInputElement).value).toBe("12AB");
  expect(box("uen").queryByRole("img")).toBeNull();
  expect(box("mobile").queryByRole("alert")).toBeNull();
});

it("can't be confirmed while there is no QR to scan", async () => {
  waiting.uen = "T08LL1234A";
  h.draw.mockRejectedValue(new Error("no canvas"));
  await open();
  expect(box("uen").getByRole("alert").textContent).toMatch(/test QR could not be made/);
  expect((box("uen").getByRole("button", { name: "The name is right" }) as HTMLButtonElement).disabled).toBe(true);
});

it("discarding sends the number on the screen and leaves bills alone", async () => {
  waiting.mobile = "81234567";
  await open();
  await press("mobile", "Wrong name, discard");
  expect(h.discardNumber.mock.calls).toEqual([["t1", "mobile", "81234567"]]);
  expect(h.confirmNumber).not.toHaveBeenCalled();
  expect(box("mobile").getByText("91112222")).toBeTruthy();
});

it("with both saved, says the UEN is used, and each can be tested by itself", async () => {
  inUse = { uen: "T08LL1234A", mobile: "91112222" };
  await open();
  expect(box("uen").getByText("Used on bills")).toBeTruthy();
  expect(box("mobile").getByText("Spare")).toBeTruthy();
  await press("mobile", "Test QR");
  expect(screen.getByAltText("Test QR for 91112222").getAttribute("src")).toContain("+6591112222");
});

it("removing asks first, says what bills will show, and sends the number on the screen", async () => {
  inUse = { uen: "T08LL1234A", mobile: "91112222" };
  await open();
  await press("uen", "Remove");
  expect(h.removeNumber).not.toHaveBeenCalled();
  expect(screen.getByText("Unpaid bills will use your mobile number, 91112222, straight away.")).toBeTruthy();
  fireEvent.click(within(screen.getByText("Keep it").parentElement!).getByRole("button", { name: "Remove" }));
  await flush();
  expect(h.removeNumber.mock.calls).toEqual([["t1", "uen", { uen: "T08LL1234A", mobile: "91112222" }]]);
});

it("an old QR picture is never mentioned: with no other number, bills show no PayNow", async () => {
  waiting.uen = "T08LL1234A";
  inUse.mobile = null;
  await open();
  expect(box("uen").getByText("Bills show no PayNow until you confirm.")).toBeTruthy();
  await press("uen", "Wrong name, discard");
  inUse.mobile = "91112222";
  await saveNew("uen", "T08LL1234A");
  await press("mobile", "Remove");
  expect(screen.getByText("Unpaid bills will show no PayNow until you add and check another number.")).toBeTruthy();
});

it("a dropped connection says it may not have saved, and shows what the database has", async () => {
  waiting.mobile = "81234567";
  h.confirmNumber.mockRejectedValue(new TypeError("Failed to fetch"));
  await open();
  await press("mobile", "The name is right");
  expect(box("mobile").getByRole("alert").textContent).toMatch(/connection dropped/);
  expect(box("mobile").getByText("91112222")).toBeTruthy();
});

it("Cancel puts the box back and saves nothing", async () => {
  await open();
  await press("mobile", "Change");
  fireEvent.change(box("mobile").getByRole("textbox"), { target: { value: "81234567" } });
  await press("mobile", "Cancel");
  expect(h.saveNumber).not.toHaveBeenCalled();
  expect(box("mobile").queryByRole("textbox")).toBeNull();
});

it("says so when another admin replaced the number this screen was testing", async () => {
  waiting.mobile = "81234567";
  await open();
  expect(screen.queryByText(/changed on another screen/)).toBeNull();
  waiting.mobile = "98765432";
  await saveNew("uen", "T08LL1234A");
  expect(box("mobile").getByText("This number was changed on another screen. Scan the new QR before you confirm.")).toBeTruthy();
  expect(box("uen").queryByText(/changed on another screen/)).toBeNull();
});

it("says so when another admin's save of the same number got there last, until it is discarded", async () => {
  h.saveNumber.mockImplementation(async () => { waiting.uen = "52912345A"; return { ...ok, data: "T08LL1234A" }; });
  await open();
  await saveNew("uen", "T08LL1234A");
  expect(box("uen").getByText(/changed on another screen/)).toBeTruthy();
  await press("uen", "Wrong name, discard");
  h.saveNumber.mockImplementation(async () => { waiting.uen = "52912345A"; return { ...ok, data: "52912345A" }; });
  await saveNew("uen", "52912345A");
  expect(box("uen").getByText("Check 52912345A before bills use it")).toBeTruthy();
  expect(box("uen").queryByText(/changed on another screen/)).toBeNull();
});

it("a role that can only view sees the numbers and the test QR, and can change nothing", async () => {
  h.level = "view";
  waiting.uen = "T08LL1234A";
  await open();
  expect(box("uen").getByAltText("Test QR for T08LL1234A")).toBeTruthy();
  expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["Test QR", ""]);
});

it("shows no numbers at all when they can't be loaded", async () => {
  h.loadWaiting.mockResolvedValue({ data: null, error: { message: "offline" } });
  await open();
  expect(screen.getByRole("alert").textContent).toContain("Could not load your PayNow numbers.");
  expect(screen.queryByTestId("paynow-uen")).toBeNull();
});

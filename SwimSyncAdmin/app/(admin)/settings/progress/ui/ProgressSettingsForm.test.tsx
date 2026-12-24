import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ level: { current: "edit" }, rpc: { loadProgressSettings: vi.fn(), setProgressSchedule: vi.fn() } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/PermissionsProvider", () => {
  const who = { userId: "u1", tenantId: "t1" };
  return { usePermissions: () => ({ ...who, perms: { levels: { operations: h.level.current } } }) };
});
vi.mock("../dao/progressSettings.rpc", () => h.rpc);

import { ProgressSettingsForm } from "./ProgressSettingsForm";

const reply = (update_every: number | null, update_unit: string | null) =>
  ({ data: [{ update_every, update_unit, coaches: [{ name: "Lee", children: 12 }] }], error: null, status: 200 });
const open = async () => {
  render(<ProgressSettingsForm />);
  await act(async () => {});
};
const save = async () => {
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save changes" })));
};

beforeEach(() => {
  window.sessionStorage.clear();
  h.level.current = "edit";
  h.rpc.loadProgressSettings = vi.fn().mockResolvedValue(reply(null, null));
  h.rpc.setProgressSchedule = vi.fn().mockResolvedValue({ error: null, status: 204 });
});

it("starts off, and switching on shows the number, the example and what saving does", async () => {
  await open();
  const toggle = screen.getByRole("switch", { name: "Ask coaches for updates" });
  expect(toggle.getAttribute("aria-checked")).toBe("false");
  expect(screen.queryByLabelText("How often")).toBeNull();
  fireEvent.click(toggle);
  expect(screen.getByTestId("settings-example").textContent).toBe("Coach Lee has 12 children, so about 3 become due each week.");
  expect(screen.getByText("Saving a change spreads the first round, so no coach gets every child at once.")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("How often"), { target: { value: "6" } });
  fireEvent.change(screen.getByLabelText("Weeks or months"), { target: { value: "week" } });
  h.rpc.setProgressSchedule.mockImplementation(async () => {
    h.rpc.loadProgressSettings.mockResolvedValue(reply(6, "week"));
    return { error: null, status: 204 };
  });
  await save();
  expect(h.rpc.setProgressSchedule.mock.calls).toEqual([[6, "week"]]);
  expect(screen.getByText("Saved")).toBeTruthy();
});

it("the due date rule is behind the info button", async () => {
  h.rpc.loadProgressSettings.mockResolvedValue(reply(1, "month"));
  await open();
  expect(screen.queryByText(/Each child has their own date/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "About when an update is due" }));
  expect(screen.getByText(/Each child has their own date/)).toBeTruthy();
});

it("an empty number is refused before anything is sent", async () => {
  h.rpc.loadProgressSettings.mockResolvedValue(reply(1, "month"));
  await open();
  fireEvent.change(screen.getByLabelText("How often"), { target: { value: "" } });
  await save();
  expect(screen.getByRole("alert").textContent).toBe("Enter how many weeks or months.");
  expect(h.rpc.setProgressSchedule).not.toHaveBeenCalled();
});

it("a refused save shows the reason and keeps the change", async () => {
  await open();
  fireEvent.click(screen.getByRole("switch"));
  h.rpc.setProgressSchedule.mockResolvedValue({ error: { code: "42501", message: "Your role cannot change this setting." }, status: 403 });
  await save();
  expect(screen.getByRole("alert").textContent).toContain("Your role cannot change this setting.");
  expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("true");
});

it("an admin who can only view reads the setting and can't change it", async () => {
  h.level.current = "view";
  h.rpc.loadProgressSettings.mockResolvedValue(reply(1, "month"));
  await open();
  expect(screen.getByLabelText<HTMLInputElement>("How often").value).toBe("1");
  expect(screen.getByLabelText("How often").closest("fieldset")!.disabled).toBe(true);
  fireEvent.click(screen.getByRole("switch"));
  expect(screen.queryByRole("button", { name: "Save changes" })).toBeNull();
});

it("off, on, 2 weeks and off again leaves nothing to save", async () => {
  await open();
  const toggle = screen.getByRole("switch");
  fireEvent.click(toggle);
  fireEvent.change(screen.getByLabelText("How often"), { target: { value: "2" } });
  fireEvent.change(screen.getByLabelText("Weeks or months"), { target: { value: "week" } });
  expect(screen.getByText("Unsaved changes")).toBeTruthy();
  fireEvent.click(toggle);
  expect(screen.queryByTestId("save-bar")).toBeNull();
});

it("a saved schedule switched off and on again comes back as it was, with nothing to save", async () => {
  h.rpc.loadProgressSettings.mockResolvedValue(reply(6, "week"));
  await open();
  fireEvent.click(screen.getByRole("switch"));
  expect(screen.getByText("Unsaved changes")).toBeTruthy();
  fireEvent.click(screen.getByRole("switch"));
  expect(screen.getByLabelText<HTMLInputElement>("How often").value).toBe("6");
  expect(screen.queryByTestId("save-bar")).toBeNull();
});

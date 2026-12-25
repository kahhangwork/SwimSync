import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { clearAllDrafts } from "@/lib/settingsDrafts";

const h = vi.hoisted(() => ({ readChargeTerms: vi.fn(), setAbsenceCharging: vi.fn(), levels: {} as Record<string, string> }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/PermissionsProvider", () => ({ usePermissions: () => ({ userId: "u1", tenantId: "t1", perms: { levels: h.levels } }) }));
vi.mock("@/lib/chargeTerms.repo", () => ({ readChargeTerms: h.readChargeTerms }));
vi.mock("../dao/missedLessons.rpc", () => ({ setAbsenceCharging: h.setAbsenceCharging }));

import { MissedLessonsForm } from "./MissedLessonsForm";

beforeEach(() => {
  vi.clearAllMocks();
  clearAllDrafts();
  h.levels = { billing: "edit", packages: "edit" };
  h.readChargeTerms.mockResolvedValue({ data: null, error: null });
  h.setAbsenceCharging.mockResolvedValue({ data: 1, error: null, status: 200 });
});

const toggle = () => screen.getByRole("switch", { name: "Charge for lessons missed without notice" });
const press = async (name: string) => {
  fireEvent.click(screen.getByRole("button", { name }));
  await act(async () => {});
};

it("asks before it charges anyone, and Cancel saves nothing", async () => {
  render(<MissedLessonsForm />);
  await act(async () => {});
  fireEvent.click(toggle());
  await press("Save changes");
  expect(screen.getByText("Charge for missed lessons?")).toBeTruthy();
  expect(screen.getByText(/at least 4 hours before it starts/)).toBeTruthy();
  await press("Cancel");
  expect(h.setAbsenceCharging).not.toHaveBeenCalled();
  expect(screen.getByText("Unsaved changes")).toBeTruthy();
  await press("Save changes");
  await press("Save");
  expect(h.setAbsenceCharging.mock.calls).toEqual([["t1", true, 4, null]]);
  expect(screen.getByText("Saved")).toBeTruthy();
});

it.each([["billing"], ["packages"]])("someone with only %s edit can look but not change it", async (area) => {
  h.levels = { billing: "view", packages: "view", [area]: "edit" };
  render(<MissedLessonsForm />);
  await act(async () => {});
  expect(toggle().closest("fieldset")!.disabled).toBe(true);
  fireEvent.click(toggle());
  expect(screen.queryByText("Unsaved changes")).toBeNull();
});

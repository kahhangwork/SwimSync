import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi, type Mock } from "vitest";

const h = vi.hoisted(() => ({
  repo: {} as Record<"loadBusinessProfile" | "saveBusinessProfile", Mock>,
  access: { userId: "u1", tenantId: "t1", perms: { levels: { profile: "edit" } } },
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("../dao/business.repo", () => ({
  loadBusinessProfile: (...args: unknown[]) => h.repo.loadBusinessProfile(...args),
  saveBusinessProfile: (...args: unknown[]) => h.repo.saveBusinessProfile(...args),
}));
vi.mock("@/components/PermissionsProvider", () => ({ usePermissions: () => h.access }));

import { businessSettings } from "../domain/businessSettings";
import { NameSettings } from "./NameSettings";

const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const phone = () => screen.getByRole("textbox", { name: "Contact number" });
async function type(value: string) {
  fireEvent.change(phone(), { target: { value } });
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  await flush();
}
let db: { display_name: string; contact_phone: string | null };

beforeEach(async () => {
  sessionStorage.clear();
  h.access.perms.levels.profile = "edit";
  db = { display_name: "Splash", contact_phone: "+6561234567" };
  h.repo.loadBusinessProfile = vi.fn(async () => ({ data: { ...db }, error: null }));
  h.repo.saveBusinessProfile = vi.fn(async (_tenant: string, patch: object) => {
    Object.assign(db, patch);
    return { data: { ...db }, error: null, status: 200 };
  });
});

it("saves the number alone, in the form the database keeps", async () => {
  render(<NameSettings notes={null} />);
  await flush();
  expect(phone()).toHaveProperty("value", "6123 4567");
  await type("9123 4567");
  expect(h.repo.saveBusinessProfile.mock.calls).toEqual([["t1", { contact_phone: "+6591234567" }, { contact_phone: "+6561234567" }]]);
});

it("saves an empty number as none", async () => {
  render(<NameSettings notes={null} />);
  await flush();
  await type("");
  expect(h.repo.saveBusinessProfile.mock.calls[0][1]).toEqual({ contact_phone: null });
});

it.each(["612", "1800 123 4567"])("refuses %s", async (value) => {
  render(<NameSettings notes={null} />);
  await flush();
  await type(value);
  expect(screen.getByRole("alert").textContent).toBe("Enter a full contact number, or leave it empty.");
  expect(screen.queryByText(/family account/)).toBeNull();
  expect(h.repo.saveBusinessProfile).not.toHaveBeenCalled();
});

it("is read-only for a role with Profile view", async () => {
  h.access.perms.levels.profile = "view";
  render(<NameSettings notes={null} />);
  await flush();
  expect(phone().closest("fieldset")!.disabled).toBe(true);
});

it("shows a half-typed number as it was typed after leaving the page", async () => {
  const { unmount } = render(<NameSettings notes={null} />);
  await flush();
  fireEvent.change(phone(), { target: { value: "612" } });
  unmount();
  render(<NameSettings notes={null} />);
  await flush();
  expect(phone()).toHaveProperty("value", "612");
});

it("shows only the contact number as a phone number when two people edit", () => {
  expect(businessSettings.describe("display_name", "91234567")).toBe("91234567");
  expect(businessSettings.describe("contact_phone", "+6561234567")).toBe("+65 6123 4567");
  expect(businessSettings.describe("contact_phone", null)).toBe("None");
});

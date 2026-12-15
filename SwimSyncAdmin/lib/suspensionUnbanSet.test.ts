import { describe, expect, it } from "vitest";
import { suspensionUnbanSet, type StaffProfile } from "./suspensionUnbanSet";


const admin = (id: string, disabledAt: string | null = null): StaffProfile => ({
  id,
  email: `${id}@test.local`,
  role: "tenant_admin",
  admin_disabled_at: disabledAt,
});
const coach = (id: string): StaffProfile => ({
  id,
  email: `${id}@test.local`,
  role: "coach",
  admin_disabled_at: null,
});

describe("suspensionUnbanSet (⚠ RISK 3)", () => {
  it("unbans every active staff member when nobody is individually disabled", () => {
    const staff = [admin("a1"), coach("c1"), coach("c2")];
    expect(suspensionUnbanSet(staff, [])).toEqual(staff);
  });

  it("keeps a deactivated admin banned", () => {
    const out = suspensionUnbanSet([admin("a1"), admin("a2", "2026-08-01")], []);
    expect(out.map((s) => s.id)).toEqual(["a1"]);
  });

  it("keeps a disabled PURE coach banned", () => {
    const out = suspensionUnbanSet([coach("c1"), coach("c2")], ["c2"]);
    expect(out.map((s) => s.id)).toEqual(["c1"]);
  });

  it("an admin-who-coaches follows their ADMIN half, not their coach row", () => {
    const out = suspensionUnbanSet([admin("aw1")], ["aw1"]);
    expect(out.map((s) => s.id)).toEqual(["aw1"]);
  });

  it("a deactivated admin-who-coaches stays banned even with a live coach row", () => {
    const out = suspensionUnbanSet([admin("aw1", "2026-08-01")], []);
    expect(out).toEqual([]);
  });

  it("handles the empty tenant", () => {
    expect(suspensionUnbanSet([], [])).toEqual([]);
  });
});


import { describe, expect, it } from "vitest";
import { activeChildCount } from "./parentsRows";
import type { FamilyRow } from "../types";

describe("parents domain — pure mapping", () => {
  it("counts only active children", () => {
    const f = { children: [{ is_active: true }, { is_active: false }, { is_active: true }] } as unknown as FamilyRow;
    expect(activeChildCount(f)).toBe(2);
  });
});

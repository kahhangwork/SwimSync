import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";

const { rpc } = vi.hoisted(() => ({ rpc: { reactivateClass: vi.fn(), deactivateClass: vi.fn() } }));
vi.mock("../dao/classes.rpc", () => rpc);

import { useRetire } from "./useRetire";
import type { ClassRow, Coach } from "../types";

const cls = { id: "c1", title: "Dolphins", coach_id: "k1" } as ClassRow;
const coaches = (disabled: boolean) => [{ id: "k1", full_name: "Ann", disabled }, { id: "k2", full_name: "Bo", disabled: true }] as Coach[];

async function restore(disabled: boolean) {
  const load = vi.fn();
  const { result } = renderHook(() => useRetire(load, coaches(disabled)));
  await act(() => result.current.handleRestore(cls));
  return { load, said: result.current.retireError };
}

describe("useRetire: restoring a class", () => {
  beforeEach(() => rpc.reactivateClass.mockResolvedValue({ error: null }));

  it("says to change the coach when the class's coach is disabled, and shows the class as restored", async () => {
    const { load, said } = await restore(true);
    expect(said).toBe("Dolphins is restored, but its coach is disabled. Press More actions, then Edit, and change the coach.");
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("says nothing when its coach is active, whoever else is disabled", async () => {
    const { load, said } = await restore(false);
    expect(said).toBeNull();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("a refusal is shown and nothing is reloaded", async () => {
    rpc.reactivateClass.mockResolvedValue({ error: { message: "not permitted" } });
    const { load, said } = await restore(true);
    expect(said).toBe("Could not restore Dolphins: not permitted");
    expect(load).not.toHaveBeenCalled();
  });
});

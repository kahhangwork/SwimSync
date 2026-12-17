import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useEffect, useState } from "react";
import { useGuardedLoad } from "./useGuardedLoad";

function setup() {
  const asked: { id: string; answer: (v: string) => void }[] = [];
  const get = (id: string) => new Promise<string>((answer) => asked.push({ id, answer }));
  const hook = renderHook(
    ({ id }) => {
      const [value, setValue] = useState("");
      const load = useGuardedLoad(async (isStale, suffix: string = "") => {
        const v = await get(id + suffix);
        if (isStale()) return;
        setValue(v);
      });
      useEffect(() => {
        void load();
      }, [id]);
      return { value, load };
    },
    { initialProps: { id: "A" } }
  );
  return { asked, ...hook };
}

describe("useGuardedLoad", () => {
  it("an old answer that lands after a newer load is ignored", async () => {
    const { asked, result, rerender } = setup();
    rerender({ id: "B" });
    await act(async () => asked[1].answer("b"));
    await act(async () => asked[0].answer("a"));
    expect(result.current.value).toBe("b");
  });

  it("a reload held from an earlier render loads what is on screen now", async () => {
    const { asked, result, rerender } = setup();
    const held = result.current.load;
    rerender({ id: "B" });
    act(() => void held());
    expect(asked.map((a) => a.id)).toEqual(["A", "B", "B"]);
    expect(result.current.load).toBe(held);
  });

  it("passes the caller's own arguments through", () => {
    const { asked, result } = setup();
    act(() => void result.current.load("-x"));
    expect(asked.at(-1)?.id).toBe("A-x");
  });
});

import { useCallback, useRef, useState } from "react";

type Get = (x: string) => Promise<string>;

export function usePull(id: string, get: Get) {
  const [value, setValue] = useState("");
  const turn = useRef(0);
  const unguarded = useCallback(async () => {
    setValue(await get(id));
  }, [id, get]);
  const guarded = useCallback(async () => {
    const mine = ++turn.current;
    const next = await get(id);
    if (mine === turn.current) setValue(next);
  }, [id, get]);
  const once = useCallback(async () => {
    setValue(await Promise.resolve("x"));
  }, []);
  async function plain() {
    setValue(await get(id));
  }
  return { value, unguarded, guarded, once, plain };
}

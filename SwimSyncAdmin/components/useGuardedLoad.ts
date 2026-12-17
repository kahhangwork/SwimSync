import { useCallback, useLayoutEffect, useRef } from "react";

export function useGuardedLoad<Args extends unknown[]>(
  load: (isStale: () => boolean, ...args: Args) => Promise<void>
) {
  const latest = useRef(load);
  const turn = useRef(0);

  useLayoutEffect(() => {
    latest.current = load;
  });

  return useCallback((...args: Args) => {
    const mine = ++turn.current;
    return latest.current(() => mine !== turn.current, ...args);
  }, []);
}

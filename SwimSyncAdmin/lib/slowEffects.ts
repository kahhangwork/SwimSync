import { afterAll } from "vitest";

const DELAY_MS = 25;
const later = globalThis.setTimeout;
const drop = globalThis.clearTimeout;
const normal = globalThis.setImmediate;
const waiting = new Set<ReturnType<typeof setTimeout>>();
let ended = false;

Reflect.set(globalThis, "setImmediate", (run: (...args: unknown[]) => void, ...args: unknown[]) => {
  if (ended) return;
  const timer = later(() => {
    waiting.delete(timer);
    run(...args);
  }, DELAY_MS);
  waiting.add(timer);
  return timer;
});

afterAll(() => {
  ended = true;
  waiting.forEach((timer) => drop(timer));
  Reflect.set(globalThis, "setImmediate", normal);
});

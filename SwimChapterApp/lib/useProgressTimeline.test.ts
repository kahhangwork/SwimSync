import { act, renderHook } from "@testing-library/react-native";
import { useProgressTimeline } from "./useProgressTimeline";

const mockFetch = jest.fn();

const answer = (words: string) => ({
  data: [{ entry_key: words, kind: "update", happened_on: "2026-10-26", can_change: false, words, coach_name: "Lee", update_id: "u" }],
  error: null,
});

beforeEach(() => mockFetch.mockReset());

it("reads a child's timeline", async () => {
  mockFetch.mockResolvedValue(answer("One"));
  const { result } = renderHook(() => useProgressTimeline("a", mockFetch));
  expect(result.current.status).toBe("loading");
  await act(() => result.current.reload());
  expect([result.current.status, result.current.entries.map((e) => e.update?.words)]).toEqual(["ready", ["One"]]);
});

it.each([
  ["refused", () => Promise.resolve({ data: null, error: { message: "no" } })],
  ["offline", () => Promise.reject(new Error("offline"))],
])("says it failed when %s, and never throws into the page around it", async (_name, reply) => {
  mockFetch.mockImplementation(reply);
  const { result } = renderHook(() => useProgressTimeline("a", mockFetch));
  await act(() => result.current.reload());
  expect(result.current.status).toBe("failed");
});

it("never shows one child's timeline under another's name", async () => {
  let release: (v: unknown) => void = () => {};
  mockFetch.mockImplementation((id: string) => (id === "a" ? new Promise((r) => (release = r)) : Promise.resolve(answer("Two"))));
  const { result, rerender } = renderHook(({ id }: { id: string }) => useProgressTimeline(id, mockFetch), { initialProps: { id: "a" } });
  let first: Promise<void> = Promise.resolve();
  act(() => void (first = result.current.reload()));
  rerender({ id: "b" });
  expect(result.current.status).toBe("loading");
  await act(() => result.current.reload());
  await act(async () => { release(answer("One")); await first; });
  expect(result.current.entries.map((e) => e.update?.words)).toEqual(["Two"]);
});

it("goes back to loading when another child is opened", async () => {
  mockFetch.mockResolvedValue(answer("One"));
  const { result, rerender } = renderHook(({ id }: { id: string }) => useProgressTimeline(id, mockFetch), { initialProps: { id: "a" } });
  await act(() => result.current.reload());
  rerender({ id: "b" });
  expect([result.current.status, result.current.entries]).toEqual(["loading", []]);
});

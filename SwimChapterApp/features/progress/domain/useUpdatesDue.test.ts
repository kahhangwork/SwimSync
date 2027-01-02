import { act, renderHook } from "@testing-library/react-native";
import { useAppStore } from "@/store/useAppStore";
import { useRefreshUpdatesDue, useUpdatesDue } from "./useUpdatesDue";

const mockCount = jest.fn();
jest.mock("../dao/progress.rpc", () => ({ fetchDueCount: () => mockCount() }));

const session = (id: string) => ({ id, email: "", role: "coach" as const, fullName: "" });

beforeEach(() => {
  mockCount.mockReset();
  useAppStore.setState({ session: session("a"), updatesDue: 0 });
});

it("reads the number once a coach is signed in", async () => {
  mockCount.mockResolvedValue({ data: 4, error: null });
  const { result } = renderHook(() => useUpdatesDue());
  await act(async () => {});
  expect([result.current, mockCount.mock.calls.length]).toEqual([4, 1]);
});

it("keeps the last number when it can't be read, and asks for none before sign-in", async () => {
  useAppStore.setState({ updatesDue: 3 });
  mockCount.mockResolvedValue({ data: null, error: { message: "down" } });
  const { result, rerender } = renderHook(() => useUpdatesDue());
  await act(async () => {});
  expect(result.current).toBe(3);
  act(() => useAppStore.setState({ session: null }));
  rerender({});
  expect(mockCount).toHaveBeenCalledTimes(1);
});

it("never shows one coach's number to the next", async () => {
  let release: (v: unknown) => void = () => {};
  mockCount.mockReturnValueOnce(new Promise((r) => (release = r))).mockResolvedValue({ data: 1, error: null });
  const { result } = renderHook(() => useUpdatesDue());
  await act(async () => useAppStore.setState({ session: session("b") }));
  await act(async () => release({ data: 9, error: null }));
  expect(result.current).toBe(1);
});

it("a refresh shows the new number, and a slow older answer never replaces it", async () => {
  mockCount.mockResolvedValueOnce({ data: 4, error: null });
  const { result } = renderHook(() => ({ due: useUpdatesDue(), refresh: useRefreshUpdatesDue() }));
  await act(async () => {});
  let release: (v: unknown) => void = () => {};
  mockCount.mockReturnValueOnce(new Promise((r) => (release = r))).mockResolvedValueOnce({ data: 3, error: null });
  await act(async () => {
    const slow = result.current.refresh();
    await result.current.refresh();
    release({ data: 9, error: null });
    await slow;
  });
  expect(result.current.due).toBe(3);
});

it("a number that arrives after signing out is dropped", async () => {
  let release: (v: unknown) => void = () => {};
  mockCount.mockReturnValueOnce(new Promise((r) => (release = r)));
  renderHook(() => useUpdatesDue());
  act(() => useAppStore.getState().clearSession());
  await act(async () => release({ data: 9, error: null }));
  expect(useAppStore.getState().updatesDue).toBe(0);
});

it("after an update is sent, a number that can't be read again is taken away, not left wrong", async () => {
  mockCount.mockResolvedValueOnce({ data: 4, error: null });
  const { result } = renderHook(() => ({ due: useUpdatesDue(), refresh: useRefreshUpdatesDue() }));
  await act(async () => {});
  mockCount.mockResolvedValue({ data: null, error: { message: "down" } });
  await act(async () => result.current.refresh());
  expect(result.current.due).toBe(4);
  await act(async () => {
    await Promise.all([result.current.refresh(true), result.current.refresh()]);
  });
  expect(result.current.due).toBe(0);
  mockCount.mockResolvedValue({ data: 3, error: null });
  await act(async () => result.current.refresh());
  mockCount.mockRejectedValue(new TypeError("Failed to fetch"));
  await act(async () => result.current.refresh());
  expect(result.current.due).toBe(3);
});

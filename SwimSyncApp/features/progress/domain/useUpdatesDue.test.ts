import { act, renderHook } from "@testing-library/react-native";
import { useAppStore } from "@/store/useAppStore";
import { useUpdatesDue } from "./useUpdatesDue";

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

import { act, renderHook, waitFor } from "@testing-library/react-native";

const mockSelect = jest.fn();
const mockFrom = jest.fn((_table: string) => ({ select: (...a: unknown[]) => mockSelect(...a) }));
jest.mock("./supabase", () => ({
  supabase: { from: (t: string) => mockFrom(t) },
}));

import { useCoachHasPayouts } from "./useCoachHasPayouts";
import { useAppStore } from "@/store/useAppStore";

const coach = { id: "coach-user-1", email: "c@example.com", role: "coach" as const, fullName: "Coach C" };

beforeEach(() => {
  mockSelect.mockReset();
  mockFrom.mockClear();
  useAppStore.setState({ session: null });
});

describe("useCoachHasPayouts", () => {
  it("useCoachHasPayouts: a payout count shows the tab", async () => {
    useAppStore.setState({ session: coach });
    mockSelect.mockResolvedValue({ count: 2, error: null });
    const { result } = renderHook(() => useCoachHasPayouts());
    await waitFor(() => expect(result.current).toBe(true));
    expect(mockFrom).toHaveBeenCalledWith("coach_payouts");
  });

  it("useCoachHasPayouts: a query error resolves false", async () => {
    useAppStore.setState({ session: coach });
    mockSelect.mockResolvedValue({ count: 3, error: { message: "permission denied" } });
    const { result } = renderHook(() => useCoachHasPayouts());
    await act(async () => {});
    expect(mockSelect).toHaveBeenCalled();
    expect(result.current).toBe(false);
  });

  it("useCoachHasPayouts: a rejected query resolves false without throwing", async () => {
    useAppStore.setState({ session: coach });
    mockSelect.mockRejectedValue(new TypeError("fetch failed"));
    const { result } = renderHook(() => useCoachHasPayouts());
    await act(async () => {});
    expect(mockSelect).toHaveBeenCalled();
    expect(result.current).toBe(false);
  });

  it("useCoachHasPayouts: with no session it never queries", async () => {
    mockSelect.mockResolvedValue({ count: 5, error: null });
    const { result } = renderHook(() => useCoachHasPayouts());
    await act(async () => {});
    expect(mockFrom).not.toHaveBeenCalled();
    expect(result.current).toBe(false);
  });

  it("useCoachHasPayouts: a session that arrives after mount re-asks and shows the tab", async () => {
    mockSelect.mockResolvedValue({ count: 1, error: null });
    const { result } = renderHook(() => useCoachHasPayouts());
    await act(async () => {});
    expect(result.current).toBe(false);
    await act(async () => {
      useAppStore.setState({ session: coach });
    });
    await waitFor(() => expect(result.current).toBe(true));
  });

  it("useCoachHasPayouts: signing out hides the tab", async () => {
    useAppStore.setState({ session: coach });
    mockSelect.mockResolvedValue({ count: 1, error: null });
    const { result } = renderHook(() => useCoachHasPayouts());
    await waitFor(() => expect(result.current).toBe(true));
    await act(async () => {
      useAppStore.setState({ session: null });
    });
    expect(result.current).toBe(false);
  });
});

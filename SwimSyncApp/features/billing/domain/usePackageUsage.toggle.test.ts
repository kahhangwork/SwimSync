import { act, renderHook } from "@testing-library/react-native";

const mockFetch = jest.fn();
jest.mock("../dao/billing.rpc", () => ({
  fetchPackageUsage: (...a: unknown[]) => mockFetch(...a),
}));
jest.mock("@/lib/supabase", () => {
  throw new Error("tripwire: usePackageUsage test reached the real supabase client");
});

import { usePackageUsage } from "./usePackageUsage";

beforeEach(() => mockFetch.mockReset());

it("two toggles in one tick fetch once", async () => {
  mockFetch.mockResolvedValue({ data: [], error: null });
  const { result } = renderHook(() => usePackageUsage());
  const toggle = result.current.toggle;
  await act(async () => {
    await Promise.all([toggle("pkg-1"), toggle("pkg-1")]);
  });
  expect(mockFetch).toHaveBeenCalledTimes(1);
  expect(result.current.stateOf("pkg-1")).toMatchObject({ loading: false });
});

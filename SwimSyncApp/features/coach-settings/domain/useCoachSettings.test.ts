import { act, renderHook } from "@testing-library/react-native";

const mockFetchCoach = jest.fn();
const mockFetchTenantPaynow = jest.fn();
const mockFetchProfileRole = jest.fn();
const mockFetchCanEditBilling = jest.fn();
jest.mock("../dao/coachSettings.repo", () => ({
  fetchCoach: (...a: unknown[]) => mockFetchCoach(...a),
  fetchTenantPaynow: (...a: unknown[]) => mockFetchTenantPaynow(...a),
  fetchProfileRole: (...a: unknown[]) => mockFetchProfileRole(...a),
  fetchCanEditBilling: (...a: unknown[]) => mockFetchCanEditBilling(...a),
}));
jest.mock("../dao/coachSettings.auth", () => ({ signOut: jest.fn() }));
jest.mock("@/lib/supabase", () => {
  throw new Error("tripwire: useCoachSettings test reached the real supabase client");
});

jest.mock("expo-router", () => ({ router: { replace: jest.fn() } }));
jest.mock("@/lib/confirm", () => ({ confirmAction: jest.fn() }));

const mockShowToast = jest.fn();
const mockSession = { id: "u1", email: "coach@x.sg", fullName: "Marcus" };
jest.mock("@/store/useAppStore", () => ({
  useAppStore: (sel: (s: object) => unknown) =>
    sel({ session: mockSession, showToast: mockShowToast, clearSession: jest.fn() }),
}));

import { useCoachSettings } from "./useCoachSettings";

beforeEach(() => {
  jest.clearAllMocks();
  mockFetchCoach.mockResolvedValue({ data: { id: "c1", tenant_id: "t1" }, error: null });
  mockFetchTenantPaynow.mockResolvedValue({ data: { paynow_uen: null, paynow_mobile: null } });
  mockFetchProfileRole.mockResolvedValue({ data: { role: "tenant_admin" } });
  mockFetchCanEditBilling.mockResolvedValue({ data: true });
});

it("PayNow reads as loading until every answer is in", async () => {
  let release!: (v: { data: boolean }) => void;
  mockFetchCanEditBilling.mockReturnValue(new Promise((r) => { release = r; }));
  const { result } = renderHook(() => useCoachSettings());
  let load!: Promise<void>;
  act(() => { load = result.current.loadCoach(); });
  expect(result.current.loaded).toBe(false);
  await act(async () => { release({ data: true }); await load; });
  expect(result.current.loaded).toBe(true);
});

it.each([
  [{ paynow_uen: "T08LL1234A", paynow_mobile: null }, true],
  [{ paynow_uen: null, paynow_mobile: "81234567" }, true],
  [{ paynow_uen: " ", paynow_mobile: null }, false],
  [{ paynow_uen: null, paynow_mobile: null }, false],
])("%j: a PayNow ID is set: %s", async (numbers, set) => {
  mockFetchTenantPaynow.mockResolvedValue({ data: numbers });
  const { result } = renderHook(() => useCoachSettings());
  await act(() => result.current.loadCoach());
  expect(result.current.hasPaynowId).toBe(set);
});

it("a coach who is no admin and can't edit billing doesn't run the school", async () => {
  mockFetchProfileRole.mockResolvedValue({ data: { role: "coach" } });
  mockFetchCanEditBilling.mockResolvedValue({ data: false });
  const { result } = renderHook(() => useCoachSettings());
  await act(() => result.current.loadCoach());
  expect(result.current.runsSchool).toBe(false);
});

it("a failed load still settles", async () => {
  mockFetchCoach.mockResolvedValue({ data: null, error: { message: "boom" } });
  const { result } = renderHook(() => useCoachSettings());
  await act(() => result.current.loadCoach());
  expect(result.current.loaded).toBe(true);
  expect(result.current.runsSchool).toBe(false);
});

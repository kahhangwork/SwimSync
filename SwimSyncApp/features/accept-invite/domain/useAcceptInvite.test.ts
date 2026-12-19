import { act, renderHook, waitFor } from "@testing-library/react-native";
import { useAcceptInvite } from "./useAcceptInvite";
const mockPassword = jest.fn();
const mockProfile = jest.fn();
const mockLogout = jest.fn();
jest.mock("expo-router", () => ({ router: { replace: jest.fn() } }));
jest.mock("@/store/useAppStore", () => ({ useAppStore: () => jest.fn() }));
jest.mock("../dao/acceptInvite.auth", () => ({
  getSession: async () => ({ data: { session: {} } }),
  getUser: async () => ({ data: { user: { id: "parent" } } }),
  updatePassword: (v: string) => mockPassword(v),
  signOut: () => mockLogout(),
}));
jest.mock("../dao/acceptInvite.repo", () => ({
  fetchInvitedChildName: async () => ({ data: [] }),
  updateInvitedProfile: (...a: unknown[]) => mockProfile(...a),
}));
it("validates before setting a password and retries only the failed contact save", async () => {
  mockPassword.mockResolvedValue({ error: null });
  mockProfile.mockResolvedValueOnce({ error: { message: "failed" } }).mockResolvedValue({ error: null });
  const { result } = renderHook(() => useAcceptInvite());
  await waitFor(() => expect(result.current.checking).toBe(false));
  act(() => {
    result.current.setFullName("Example");
    result.current.setPhone("964");
    result.current.setPassword("test-input");
    result.current.setConfirm("test-input");
  });
  await act(() => result.current.handleSetPassword());
  expect(mockPassword).not.toHaveBeenCalled();
  act(() => result.current.setPhone("+61 491 234 567"));
  await act(() => result.current.handleSetPassword());
  expect(result.current.error).toMatch(/Password saved/);
  expect(mockLogout).not.toHaveBeenCalled();
  await act(() => result.current.handleSetPassword());
  expect(mockPassword).toHaveBeenCalledTimes(1);
  expect(mockProfile).toHaveBeenLastCalledWith("parent", { full_name: "Example", phone: "+61491234567" });
  expect(mockLogout).toHaveBeenCalledTimes(1);
});

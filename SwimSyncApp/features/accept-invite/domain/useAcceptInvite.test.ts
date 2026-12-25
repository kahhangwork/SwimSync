import { act, renderHook, waitFor } from "@testing-library/react-native";
import { useAcceptInvite } from "./useAcceptInvite";
const mockPassword = jest.fn();
const mockProfile = jest.fn();
const mockLogout = jest.fn();
const mockPrivacy = jest.fn();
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
jest.mock("../dao/acceptInvite.rpc", () => ({ recordInvitedPrivacy: () => mockPrivacy() }));
beforeEach(() => {
  jest.clearAllMocks();
  mockPrivacy.mockResolvedValue({ error: null });
});
it("validates before setting a password and retries only the failed contact save", async () => {
  mockPassword.mockResolvedValue({ error: null });
  mockProfile.mockResolvedValueOnce({ error: { message: "failed" } }).mockResolvedValue({ error: null });
  const { result } = renderHook(() => useAcceptInvite());
  await waitFor(() => expect(result.current.checking).toBe(false));
  act(() => {
    result.current.accept();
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
  expect(mockPrivacy).not.toHaveBeenCalled();
  expect(mockLogout).not.toHaveBeenCalled();
  await act(() => result.current.handleSetPassword());
  expect(mockPassword).toHaveBeenCalledTimes(1);
  expect(mockProfile).toHaveBeenLastCalledWith("parent", { full_name: "Example", phone: "+61491234567" });
  expect(mockLogout).toHaveBeenCalledTimes(1);
});

async function submit(accepted: boolean) {
  mockPassword.mockResolvedValue({ error: null });
  mockProfile.mockResolvedValue({ error: null });
  const { result } = renderHook(() => useAcceptInvite());
  await waitFor(() => expect(result.current.checking).toBe(false));
  act(() => {
    if (accepted) result.current.accept();
    result.current.setFullName("Example");
    result.current.setPassword("test-input");
    result.current.setConfirm("test-input");
  });
  await act(() => result.current.handleSetPassword());
  return result;
}

it("sets no password before the policy is accepted", async () => {
  await submit(false);
  expect(mockPassword).not.toHaveBeenCalled();
});

it("keeps the password when the acceptance is not saved, says so, and does not set it again on a retry", async () => {
  mockPrivacy.mockResolvedValueOnce({ error: { message: "failed" } });
  const result = await submit(true);
  expect(mockPassword).toHaveBeenCalledTimes(1);
  expect(result.current.passwordSaved).toBe(true);
  expect(result.current.error).toMatch(/not your answer about the privacy policy/);
  expect(mockLogout).not.toHaveBeenCalled();
  await act(() => result.current.handleSetPassword());
  expect(mockPassword).toHaveBeenCalledTimes(1);
  expect(mockPrivacy).toHaveBeenCalledTimes(2);
  expect(mockLogout).toHaveBeenCalledTimes(1);
});

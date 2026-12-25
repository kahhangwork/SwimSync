import { act, renderHook } from "@testing-library/react-native";

const mockReplace = jest.fn();
jest.mock("expo-router", () => ({
  router: { replace: (...a: unknown[]) => mockReplace(...a) },
}));
const mockSetSession = jest.fn();
jest.mock("@/store/useAppStore", () => ({
  useAppStore: (sel: (s: any) => unknown) => sel({ setSession: mockSetSession }),
}));
const mockSignUp = jest.fn();
jest.mock("../dao/register.auth", () => ({
  signUp: (...a: unknown[]) => mockSignUp(...a),
}));
const mockPhone = jest.fn();
const mockAddress = jest.fn();
jest.mock("../dao/register.repo", () => ({
  updateProfilePhone: (...a: unknown[]) => mockPhone(...a),
  updateParentAddress: (...a: unknown[]) => mockAddress(...a),
}));
jest.mock("@/lib/supabase", () => {
  throw new Error("tripwire: useRegister test reached the real supabase client");
});

import { useRegister } from "./useRegister";

const USER = { id: "user-1", email: "ava.parent@example.com" };

beforeEach(() => {
  jest.clearAllMocks();
  mockPhone.mockResolvedValue({ error: null });
  mockAddress.mockResolvedValue({ error: { message: "permission denied for table parents" } });
});

async function fillAndSubmit(session: unknown, accepted = true) {
  mockSignUp.mockResolvedValue({ data: { user: USER, session }, error: null });
  const { result } = renderHook(() => useRegister());
  act(() => {
    if (accepted) result.current.accept();
    result.current.setName("Ava Parent");
    result.current.setEmail(USER.email);
    result.current.setPhone("91234567");
    result.current.setAddress("1 Pool Road");
    result.current.setPostal("123456");
    result.current.setPassword("hunter2hunter2");
    result.current.setConfirm("hunter2hunter2");
  });
  await act(async () => {
    await result.current.handleRegister();
  });
  return result;
}

describe("useRegister — the address write is best-effort", () => {
  it("a failed address write still signs the parent in", async () => {
    const result = await fillAndSubmit({ access_token: "t" });
    expect(mockAddress).toHaveBeenCalledWith("user-1", { address: "1 Pool Road", postal_code: "123456" });
    expect(result.current.error).toBeNull();
    expect(result.current.loading).toBe(false);
    expect(mockSetSession).toHaveBeenCalledWith(expect.objectContaining({ id: "user-1", role: "parent" }));
    expect(mockReplace).toHaveBeenCalledWith("/(parent)/home");
  });

  it("a failed address write still shows check-your-email", async () => {
    const result = await fillAndSubmit(null);
    expect(result.current.error).toBeNull();
    expect(result.current.emailSent).toBe(true);
    expect(result.current.loading).toBe(false);
  });
});

it("saves a canonical number and reports a failed contact write",async()=>{
  mockPhone.mockResolvedValueOnce({error:{message:"failed"}});
  const result=await fillAndSubmit({access_token:"t"});
  expect(mockPhone).toHaveBeenCalledWith("user-1","+6591234567");
  expect(result.current.error).toMatch(/account was created/i);
  expect(mockReplace).not.toHaveBeenCalled();
});

it("never submits signup twice after a refused profile write", async () => {
  mockPhone.mockResolvedValueOnce({error:{code:"23514"}});
  const result = await fillAndSubmit({ access_token: "t" });
  await act(async () => result.current.handleRegister());
  expect(mockSignUp).toHaveBeenCalledTimes(1);
  expect(mockReplace).not.toHaveBeenCalled();
});

it("does not attempt authenticated contact writes before email confirmation", async () => {
  const result = await fillAndSubmit(null);
  expect(result.current.emailSent).toBe(true);
  expect(mockPhone).not.toHaveBeenCalled();
  expect(mockAddress).not.toHaveBeenCalled();
});

it("tells the database the policy was accepted", async () => {
  await fillAndSubmit({ access_token: "t" });
  expect(mockSignUp.mock.calls[0][0].options.data).toMatchObject({ role: "parent", privacy_accepted: true });
});

it("never signs anyone up who has not accepted the policy", async () => {
  await fillAndSubmit({ access_token: "t" }, false);
  expect(mockSignUp).not.toHaveBeenCalled();
});

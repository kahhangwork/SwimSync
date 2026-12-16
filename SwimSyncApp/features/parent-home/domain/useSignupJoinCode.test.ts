import { renderHook, act } from "@testing-library/react-native";
import { useSignupJoinCode } from "./useSignupJoinCode";

const mockClear = jest.fn(async (_id: string) => ({ error: null }));
const mockJoin = jest.fn();
jest.mock("../dao/parentHome.repo", () => ({
  fetchSignupJoinCode: async () => ({ data: { id: "parent-1", signup_join_code: "SWIM-4821" } }),
  clearSignupJoinCode: (id: string) => mockClear(id),
}));
jest.mock("../dao/parentHome.rpc", () => ({ joinTenantByCode: (code: string) => mockJoin(code) }));
jest.mock("@/lib/supabase", () => {
  throw new Error("test reached the real database client — mock the dao seam");
});

const session = { id: "profile-1" } as Parameters<typeof useSignupJoinCode>[0];

async function run(answer: unknown) {
  mockJoin.mockResolvedValue(answer);
  const showToast = jest.fn();
  const loadData = jest.fn(async () => {});
  renderHook(() => useSignupJoinCode(session, showToast, loadData));
  await act(async () => {});
  return { showToast, loadData };
}

beforeEach(() => jest.clearAllMocks());

it("a dropped connection keeps the code for the next try and tells the parent", async () => {
  const { showToast, loadData } = await run({ data: null, error: { code: "", message: "TypeError: Failed to fetch" } });
  expect(mockClear).not.toHaveBeenCalled();
  expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Reopen the app/), "error");
  expect(loadData).not.toHaveBeenCalled();
});

it("a refused code is dropped, and the parent is told where to enter another", async () => {
  const { showToast } = await run({ data: null, error: { code: "P0001", message: "that join code was not recognised" } });
  expect(mockClear).toHaveBeenCalledWith("parent-1");
  expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/SWIM-4821 didn't work.*Add child/), "error");
});

it("a successful join clears the code, says so and reloads", async () => {
  const { showToast, loadData } = await run({ data: [{ display_name: "Marcus", referred: false }], error: null });
  expect(mockClear).toHaveBeenCalledWith("parent-1");
  expect(showToast).toHaveBeenCalledWith("Joined Marcus.", "success");
  expect(loadData).toHaveBeenCalledTimes(1);
});

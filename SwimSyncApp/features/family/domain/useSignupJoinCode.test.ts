import { renderHook, act } from "@testing-library/react-native";
import { useSignupJoinCode } from "./useSignupJoinCode";

const mockUndated = { now: false };
const mockClear = jest.fn(async (_id: string) => ({ error: null }));
const mockJoin = jest.fn();
const mockTerms = jest.fn();
jest.mock("../dao/family.repo", () => ({
  fetchSignupJoinCode: async () => ({ data: { id: "parent-1", signup_join_code: "SWIM-4821" } }),
  clearSignupJoinCode: (id: string) => mockClear(id),
  fetchReferralTerms: (id: string) => mockTerms(id),
  fetchChargeTerms: async () => ({ data: [{ enabled: false }], error: null }),
  fetchProducts: async (ids: string[]) => ({ data: ids.map(() => ({ no_expiry: mockUndated.now, lesson_count: 10, rate_per_lesson: 35, referral_discount_type: null, referral_discount_value: null })), error: null }),
}));
jest.mock("../dao/family.rpc", () => ({ joinTenantByCode: (code: string) => mockJoin(code) }));
jest.mock("@/lib/supabase", () => {
  throw new Error("test reached the real database client — mock the dao seam");
});

const mockToast = jest.fn();
jest.mock("@/store/useAppStore", () => ({
  useAppStore: (pick: (s: { showToast: unknown }) => unknown) => pick({ showToast: mockToast }),
}));

const session = { id: "profile-1" } as Parameters<typeof useSignupJoinCode>[0];

async function run(answer: unknown) {
  mockJoin.mockResolvedValue(answer);
  const loadData = jest.fn(async () => {});
  renderHook(() => useSignupJoinCode(session, loadData));
  await act(async () => {});
  return { showToast: mockToast, loadData };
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

it("a join that breaks off half way is said out loud, never left silent", async () => {
  mockClear.mockRejectedValueOnce(new TypeError("Failed to fetch"));
  const { showToast } = await run({ data: [{ display_name: "Marcus", referred: false }], error: null });
  expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Reopen the app/), "error");
});

const terms = { referral_enabled: true, referral_discount_type: "percent", referral_discount_value: 10 };
it.each([
  ["every package gives one", { data: terms, error: null }, "Joined Marcus. Your first package is discounted!"],
  ["referrals are off", { data: { ...terms, referral_enabled: false }, error: null }, "Joined Marcus."],
  ["the discount rounds to nothing", { data: { ...terms, referral_discount_value: 0.001 }, error: null }, "Joined Marcus."],
  ["the school's terms can't be read", { data: null, error: { message: "down" } }, "Joined Marcus."],
])("a friend's code promises a discount only when it is true: %s", async (_name, answer, said) => {
  mockTerms.mockResolvedValue(answer);
  const { showToast, loadData } = await run({ data: [{ tenant_id: "t1", display_name: "Marcus", referred: true }], error: null });
  expect(mockTerms).toHaveBeenCalledWith("t1");
  expect(showToast.mock.calls).toEqual([[said, "success"]]);
  expect(loadData).toHaveBeenCalledTimes(1);
});

it("promises no package discount when the only package isn't on sale", async () => {
  mockUndated.now = true;
  mockTerms.mockResolvedValue({ data: terms, error: null });
  const { showToast } = await run({ data: [{ tenant_id: "t1", display_name: "Marcus", referred: true }], error: null });
  expect(showToast).toHaveBeenCalledWith("Joined Marcus.", "success");
  mockUndated.now = false;
});

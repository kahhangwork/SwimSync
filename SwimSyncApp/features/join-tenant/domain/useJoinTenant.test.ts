import { act, renderHook } from "@testing-library/react-native";
import { useAppStore } from "@/store/useAppStore";
import { useJoinTenant } from "./useJoinTenant";

const mockJoin = jest.fn();
const mockTerms = jest.fn();
const mockBack = jest.fn();
jest.mock("../dao/joinTenant.rpc", () => ({ joinTenantByCode: (code: string) => mockJoin(code) }));
jest.mock("../dao/joinTenant.repo", () => ({
  fetchReferralTerms: (id: string) => mockTerms(id),
  fetchDiscountsOnSale: async () => mockOnSale.now,
  fetchChargeTerms: async (id: string) => ({ data: id === "t1" ? [{ enabled: false }] : [], error: null }),
}));
jest.mock("expo-router", () => ({ router: { back: () => mockBack() } }));

const mockOnSale: { now: unknown } = { now: null };
const usual = { no_expiry: false, lesson_count: 10, rate_per_lesson: 35, referral_discount_type: null, referral_discount_value: null };
const terms = { referral_enabled: true, referral_discount_type: "amount", referral_discount_value: 20 };

async function join(referred: boolean) {
  mockJoin.mockResolvedValue({ data: [{ tenant_id: "t1", display_name: "Marcus", referred }], error: null });
  const { result } = renderHook(() => useJoinTenant());
  act(() => result.current.setCode(" REF-ABCDE "));
  await act(async () => result.current.handleJoin());
  expect(result.current.loading).toBe(false);
  return useAppStore.getState().toast?.message;
}

beforeEach(() => jest.clearAllMocks());

it.each([
  ["every package gives one", [usual], { data: terms, error: null }, "You've joined Marcus. Your first package is discounted!"],
  ["its only package isn't on sale", [{ ...usual, no_expiry: true }], { data: terms, error: null }, "You've joined Marcus."],
  ["referrals are off", [usual], { data: { ...terms, referral_enabled: false }, error: null }, "You've joined Marcus."],
  ["one package gives none", [usual, { ...usual, referral_discount_type: "amount", referral_discount_value: 0 }], { data: terms, error: null }, "You've joined Marcus."],
  ["the discount rounds to nothing", [{ ...usual, lesson_count: 1 }], { data: { ...terms, referral_discount_type: "percent", referral_discount_value: 0.01 }, error: null }, "You've joined Marcus."],
  ["the school's terms can't be read", [usual], { data: null, error: { message: "down" } }, "You've joined Marcus."],
])("a friend's code promises a discount only when it is true: %s", async (_name, onSale, answer, said) => {
  mockOnSale.now = { data: onSale, error: null };
  mockTerms.mockResolvedValue(answer);
  expect(await join(true)).toBe(said);
  expect([mockJoin.mock.calls, mockTerms.mock.calls, mockBack.mock.calls.length]).toEqual([[["REF-ABCDE"]], [["t1"]], 1]);
});

it("promises nothing when the packages can't be read", async () => {
  mockOnSale.now = { data: null, error: { message: "down" } };
  mockTerms.mockResolvedValue({ data: terms, error: null });
  expect(await join(true)).toBe("You've joined Marcus.");
});

it("a school's own code asks nothing about referrals", async () => {
  expect(await join(false)).toBe("You've joined Marcus.");
  expect(mockTerms).not.toHaveBeenCalled();
});

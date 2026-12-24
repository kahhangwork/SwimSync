import { act, renderHook } from "@testing-library/react-native";
import { useAppStore } from "@/store/useAppStore";
import { useJoinTenant } from "./useJoinTenant";

const mockJoin = jest.fn();
const mockTerms = jest.fn();
const mockBack = jest.fn();
jest.mock("../dao/joinTenant.rpc", () => ({ joinTenantByCode: (code: string) => mockJoin(code) }));
jest.mock("../dao/joinTenant.repo", () => ({
  fetchReferralTerms: (id: string) => mockTerms(id),
  fetchDiscountsOnSale: async () => ({ data: mockOnSale.now, error: null }),
}));
jest.mock("expo-router", () => ({ router: { back: () => mockBack() } }));

const mockOnSale: { now: unknown[] } = { now: [] };
const usual = { referral_discount_type: null, referral_discount_value: null };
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
  ["referrals are off", [usual], { data: { ...terms, referral_enabled: false }, error: null }, "You've joined Marcus."],
  ["one package gives none", [usual, { referral_discount_type: "amount", referral_discount_value: 0 }], { data: terms, error: null }, "You've joined Marcus."],
  ["the school's terms can't be read", [usual], { data: null, error: { message: "down" } }, "You've joined Marcus."],
])("a friend's code promises a discount only when it is true: %s", async (_name, onSale, answer, said) => {
  mockOnSale.now = onSale;
  mockTerms.mockResolvedValue(answer);
  expect(await join(true)).toBe(said);
  expect([mockJoin.mock.calls, mockTerms.mock.calls, mockBack.mock.calls.length]).toEqual([[["REF-ABCDE"]], [["t1"]], 1]);
});

it("a school's own code asks nothing about referrals", async () => {
  expect(await join(false)).toBe("You've joined Marcus.");
  expect(mockTerms).not.toHaveBeenCalled();
});

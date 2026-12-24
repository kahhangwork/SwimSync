import { canPromiseDiscount, everyPackageDiscounted } from "./referralPromise";

const school = { referral_enabled: true, referral_discount_type: "percent", referral_discount_value: 10 };
const usual = { referral_discount_type: null, referral_discount_value: null };
const none = { referral_discount_type: "amount", referral_discount_value: 0 };
const own = { referral_discount_type: "amount", referral_discount_value: 20 };

it.each([
  ["every package takes the usual discount", school, [usual, usual], true],
  ["a package has a discount of its own", { ...school, referral_discount_type: null, referral_discount_value: null }, [own], true],
  ["referrals are off", { ...school, referral_enabled: false }, [usual], false],
  ["one package gives none", school, [usual, none], false],
  ["no package is on sale", school, [], false],
  ["the school can't be read", null, [usual], false],
])("promises a discount only when it is certain: %s", (_name, terms, onSale, promised) => {
  expect(everyPackageDiscounted(terms, onSale)).toBe(promised);
});

it("promises nothing when the terms can't be read", async () => {
  const read = async <T,>(data: T | null, error: unknown = null) => ({ data, error });
  const down = { message: "down" };
  expect(await canPromiseDiscount(read(school), read([usual]))).toBe(true);
  expect(await canPromiseDiscount(read(school, down), read([usual]))).toBe(false);
  expect(await canPromiseDiscount(read(school), read([usual], down))).toBe(false);
  expect(await canPromiseDiscount(read(school), read<typeof usual[]>(null))).toBe(false);
  expect(await canPromiseDiscount(Promise.reject(new TypeError("Failed to fetch")), read([usual]))).toBe(false);
});

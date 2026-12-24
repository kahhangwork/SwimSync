import { canPromiseDiscount, everyPackageDiscounted } from "./referralPromise";

const school = { referral_enabled: true, referral_discount_type: "percent", referral_discount_value: 10 };
const ten = { lesson_count: 10, rate_per_lesson: 35 };
const usual = { ...ten, referral_discount_type: null, referral_discount_value: null };
const none = { ...ten, referral_discount_type: "amount", referral_discount_value: 0 };
const own = { ...ten, referral_discount_type: "amount", referral_discount_value: 20 };

it.each([
  ["every package takes the usual discount", school, [usual, usual], true],
  ["a package has a discount of its own", { ...school, referral_discount_type: null, referral_discount_value: null }, [own], true],
  ["referrals are off", { ...school, referral_enabled: false }, [usual], false],
  ["one package gives none", school, [usual, none], false],
  ["the percentage rounds to nothing on one package", { ...school, referral_discount_value: 0.01 }, [{ ...usual, rate_per_lesson: 500 }, { ...usual, lesson_count: 1, rate_per_lesson: 49.99 }], false],
  ["half a cent rounds up to a cent, as the database does", { ...school, referral_discount_value: 0.01 }, [{ ...usual, lesson_count: 1, rate_per_lesson: 50 }], true],
  ["a free package can't be cheaper", { ...school, referral_discount_type: "amount" }, [{ ...usual, rate_per_lesson: 0 }], false],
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

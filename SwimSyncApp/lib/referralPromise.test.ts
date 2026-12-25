import { discountedFirst, everyPackageDiscounted } from "./referralPromise";

const school = { referral_enabled: true, referral_discount_type: "percent", referral_discount_value: 10, referral_invoice_enabled: false, referral_invoice_discount_type: null as string | null, referral_invoice_discount_value: null as number | null };
const ten = { lesson_count: 10, rate_per_lesson: 35, no_expiry: false };
const on = Promise.resolve({ data: [{ enabled: true }], error: null });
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
  expect(await discountedFirst(read(school), read([usual]), on)).toBe("first package");
  expect(await discountedFirst(read(school, down), read([usual]), on)).toBeNull();
  expect(await discountedFirst(read(school), read([usual], down), on)).toBeNull();
  expect(await discountedFirst(read(school), read<typeof usual[]>(null), on)).toBeNull();
  expect(await discountedFirst(Promise.reject(new TypeError("Failed to fetch")), read([usual]), on)).toBeNull();
});

it.each([
  ["both", {}, [usual], "first package or monthly invoice"],
  ["monthly invoices only", { referral_discount_type: null, referral_discount_value: null }, [usual], "first monthly invoice"],
  ["no package on sale", {}, [], "first monthly invoice"],
  ["that part off", { referral_invoice_enabled: false }, [usual], "first package"],
  ["the whole programme off", { referral_enabled: false }, [usual], null],
])("names the bill that is discounted: %s", async (_name, over, onSale, said) => {
  const terms = { ...school, referral_invoice_enabled: true, referral_invoice_discount_type: "amount", referral_invoice_discount_value: 15, ...over };
  expect(await discountedFirst(Promise.resolve({ data: terms, error: null }), Promise.resolve({ data: onSale, error: null }), on)).toBe(said);
});

it.each([
  ["charging is on", { data: [{ enabled: true }], error: null }, [{ ...usual, no_expiry: true }], "first package"],
  ["charging is off", { data: [{ enabled: false }], error: null }, [{ ...usual, no_expiry: true }], null],
  ["charging was never set", { data: [], error: null }, [{ ...usual, no_expiry: true }], null],
  ["off, with a dated package that is discounted", { data: [{ enabled: false }], error: null }, [usual, { ...none, no_expiry: true }], "first package"],
  ["the setting can't be read", { data: null, error: { message: "down" } }, [usual, { ...usual, no_expiry: true }], null],
  ["the setting can't be read, and every package has an end date", { data: null, error: { message: "down" } }, [usual], "first package"],
])("a package with no end date counts only while it is on sale: %s", async (_name, charging, packages, said) => {
  expect(await discountedFirst(Promise.resolve({ data: school, error: null }), Promise.resolve({ data: packages, error: null }), Promise.resolve(charging))).toBe(said);
});

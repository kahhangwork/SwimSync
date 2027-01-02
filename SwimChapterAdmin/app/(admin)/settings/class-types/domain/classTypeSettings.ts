import type { SettingsSpec } from "@/components/settings/useSettingsForm";
import { todayInSg } from "@/lib/lessonDates";
import * as repo from "../dao/classTypes.repo";
import type { Cell, ClassType, ClassTypeValues, PackageOption, TrialRate } from "../types";

const MAX_STUDENTS = 32_767;
const MAX_PRICE = 99_999_999.99;

export const money = (price: Cell) => `S$${Number(price).toFixed(2)}`;

const REFUSED: Record<string, string> = {
  "23505": "This price was already changed today. You can change it again tomorrow.",
  "23514": "That package can't be offered for this class type any more. Reload to see the current packages.",
  P0001: "This class type was removed. Reload to see the current list.",
};

function toValues(types: ClassType[], rates: TrialRate[]): ClassTypeValues {
  return Object.fromEntries(types.flatMap((t) => {
    const now = rates.find((r) => r.category_id === t.id)?.rate ?? null;
    return [
      [`${t.id}.capacity`, t.default_capacity],
      [`${t.id}.product`, t.default_product_id],
      [`${t.id}.price`, now],
      [`${t.id}.now`, now],
    ];
  }));
}

function checkType(name: string, capacity: Cell, price: Cell, now: Cell): string | null {
  if (capacity !== null && !(Number.isInteger(capacity) && Number(capacity) >= 1)) {
    return `Most students in ${name} must be a whole number of 1 or more, or blank for no limit.`;
  }
  if (Number(capacity) > MAX_STUDENTS) return `Most students in ${name} is too large.`;
  if (price === null) return now === null ? null : `A trial price can't be removed once it is set. Enter a price for ${name}.`;
  if (!(Number(price) > 0)) return `The trial price for ${name} must be more than zero.`;
  if (Number(Number(price).toFixed(2)) !== price) return `Enter the trial price for ${name} with no more than 2 decimals.`;
  if (price > MAX_PRICE) return `The trial price for ${name} is too large.`;
  return null;
}

export function classTypeSettings(
  types: ClassType[],
  packages: PackageOption[] | null,
  userId: string | null,
  charging: boolean | null,
): SettingsSpec<ClassTypeValues> {
  const fieldOf = (key: string) => key.split(".")[1];

  async function load(tenantId: string) {
    const [list, rates] = await Promise.all([repo.loadClassTypes(tenantId), repo.loadTrialRates(tenantId, todayInSg())]);
    if (!list.data || !rates.data) return { data: null, error: list.error ?? rates.error };
    return { data: toValues(list.data, rates.data), error: null };
  }

  async function save(tenantId: string, patch: Partial<ClassTypeValues>, seen: Partial<ClassTypeValues>) {
    const [key, value = null] = Object.entries(patch)[0];
    const [id, field] = key.split(".");
    const { error, status } = field === "price"
      ? await repo.insertTrialRate({
          tenant_id: tenantId, category_id: id, rate: Number(value), effective_from: todayInSg(), created_by: userId,
        })
      : await repo.saveClassType(
          tenantId, id, field === "capacity" ? "default_capacity" : "default_product_id", value, seen[key] ?? null,
        );
    if (error) return { data: null, error: { code: error.code, message: REFUSED[error.code] ?? error.message.trim() }, status };
    return load(tenantId);
  }

  return {
    id: "class-types",
    area: "operations",
    areaOf: (key) => (fieldOf(key) === "price" ? "pricing" : "operations"),
    labels: Object.fromEntries(types.flatMap((t) => [
      [`${t.id}.capacity`, `Most students in ${t.name}`],
      [`${t.id}.product`, `Package to offer for ${t.name}`],
      [`${t.id}.price`, `Trial price for ${t.name}`],
    ])),
    groups: types.flatMap((t) => [[`${t.id}.capacity`], ...(packages ? [[`${t.id}.product`]] : []), [`${t.id}.price`]]),
    checkChange: (values, saved) => {
      for (const { id, name } of types) {
        const chosen = packages?.find((p) => p.id === values[`${id}.product`]);
        if (charging === false && chosen?.no_expiry && chosen.id !== saved[`${id}.product`]) {
          return `${chosen.name} isn't on sale, because you don't charge for missed lessons. Choose another package for ${name}.`;
        }
      }
      return null;
    },
    check: (values) => {
      for (const { id, name } of types) {
        const [capacity, price, now] = ["capacity", "price", "now"].map((field) => values[`${id}.${field}`] ?? null);
        const problem = checkType(name, capacity, price, now);
        if (problem) return problem;
      }
      return null;
    },
    describe: (key, value: Cell | undefined) => {
      if (value === undefined) return "This class type was removed";
      if (fieldOf(key) === "capacity") return value === null ? "No limit" : String(value);
      if (fieldOf(key) === "price") return value === null ? "Not set" : money(value);
      return value === null ? "None" : packages?.find((p) => p.id === value)?.name ?? "Another package";
    },
    load,
    save,
  };
}

export function packageChoices(packages: PackageOption[] | null, typeId: string, chosen: Cell, charging: boolean | null): { id: string; label: string }[] {
  const offered = (packages ?? [])
    .filter((p) => p.is_active && (p.category_id === typeId || p.category_id === null) && !(p.no_expiry && charging === false))
    .map((p) => ({ id: p.id, label: p.name }));
  if (chosen === null || offered.some((p) => p.id === chosen)) return offered;
  const kept = packages?.find((p) => p.id === chosen);
  return [{ id: String(chosen), label: kept ? `${kept.name} (${kept.is_active ? "not on sale" : "no longer sold"})` : "Could not load" }, ...offered];
}

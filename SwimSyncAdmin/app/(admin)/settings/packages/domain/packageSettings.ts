import type { SettingsSpec } from "@/components/settings/useSettingsForm";
import type { Product } from "@/app/(admin)/packages/types";
import { loadPackageSettings, savePackageSettings } from "../dao/packageSettings.repo";
import type { PackageSettings } from "../types";

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;
const whole = (n: number | null): n is number => n !== null && Number.isInteger(n) && n >= 0;

function check(v: PackageSettings): string | null {
  if (!whole(v.low_package_lessons)) return "Enter the lessons left as a whole number, 0 or more.";
  if (!whole(v.package_expiry_warning_days)) return "Enter the days before the end date as a whole number, 0 or more.";
  if (!whole(v.holiday_extension_days) || v.holiday_extension_days > 90) {
    return "Enter the days a cancelled holiday adds as a whole number from 0 to 90.";
  }
  return null;
}

const nameOf = (product: Product) => product.is_active ? product.name : `${product.name} (retired)`;

export function defaultChoices(products: Product[], current: string | null, charging: boolean | null): { id: string; name: string }[] {
  const choices = products
    .filter((p) => p.id === current || (p.is_active && p.category_id === null && !(p.no_expiry && charging === false)))
    .map((p) => ({ id: p.id, name: p.is_active && p.no_expiry && charging === false ? `${p.name} (not on sale)` : nameOf(p) }));
  return current === null || choices.some((c) => c.id === current)
    ? choices
    : [{ id: current, name: "Current package" }, ...choices];
}

export function packageSettings(products: Product[], charging: boolean | null): SettingsSpec<PackageSettings> {
  const describe: { [K in keyof PackageSettings]: (value: PackageSettings[K]) => string } = {
    default_package_product_id: (id) => {
      if (id === null) return "None";
      const product = products.find((p) => p.id === id);
      return product ? nameOf(product) : "Another package";
    },
    low_package_lessons: (n) => (n === null ? "None" : count(n, "lesson")),
    package_expiry_warning_days: (n) => (n === null ? "None" : count(n, "day")),
    holiday_extension_days: (n) => (n === null ? "None" : count(n, "day")),
  };
  return {
    id: "packages",
    area: "packages",
    labels: {
      default_package_product_id: "Default package for all classes",
      low_package_lessons: "Running low at",
      package_expiry_warning_days: "Days before the end date",
      holiday_extension_days: "Days a cancelled holiday adds",
    },
    groups: [
      ["default_package_product_id"],
      ["low_package_lessons"],
      ["package_expiry_warning_days"],
      ["holiday_extension_days"],
    ],
    check,
    checkChange: (values, saved) => {
      const id = values.default_package_product_id;
      if (id === null || id === saved.default_package_product_id) return null;
      const chosen = products.find((p) => p.id === id);
      if (!chosen) return "The package list hasn't loaded, so the default package can't be checked. Reload the page and save again.";
      if (charging === false && chosen.no_expiry) {
        return `${chosen.name} isn't on sale, because you don't charge for missed lessons. Choose another default package.`;
      }
      return null;
    },
    describe: (key, value) => describe[key](value),
    load: loadPackageSettings,
    save: savePackageSettings,
  };
}

export function packageExample(v: PackageSettings): string | null {
  const { low_package_lessons: lessons, package_expiry_warning_days: days, holiday_extension_days: extra } = v;
  if (check(v) || lessons === null || days === null || extra === null) return null;
  const few = lessons === 0 ? "no lessons left" : `${count(lessons, "lesson")} or fewer left`;
  const soon = days === 0 ? "on its last day" : `within ${count(days, "day")} of its end date`;
  return `A package is running low with ${few}, or ${soon}. A cancelled holiday adds ${
    extra === 0 ? "no days" : count(extra, "day")} to each affected package.`;
}

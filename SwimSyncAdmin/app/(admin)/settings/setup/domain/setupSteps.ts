import { areaForPath } from "@/lib/adminNav";
import { todayInSg } from "@/lib/lessonDates";
import { can, type AdminArea, type Permissions } from "@/lib/permissions";
import {
  countClasses,
  countClassTypes,
  countCoaches,
  countFamilies,
  countLocations,
  countPackages,
  countPayNowWaiting,
  loadClassTypeNames,
  loadLevelSkills,
  loadName,
  loadNotUsed,
  loadPayNow,
  loadPricedClassTypes,
  saveNotUsed,
} from "../dao/setup.repo";
import type { SetupStep, StepKey } from "../types";

type Missing = { missing: string };

type Counted = { count: number | null; error: unknown };

type Spec = {
  key: StepKey;
  title: string;
  href: string;
  optional?: true;
  readBy?: AdminArea;
  none: string;
  found: (tenantId: string) => Promise<string | null | Missing>;
};

const counted = (load: (tenantId: string) => PromiseLike<Counted>, one: string, many: string) =>
  async (tenantId: string) => {
    const { count, error } = await load(tenantId);
    if (error || count === null) throw new Error("Could not check");
    return count === 0 ? null : `${count} ${count === 1 ? one : many}`;
  };

async function businessName(tenantId: string) {
  const { data, error } = await loadName(tenantId);
  if (error) throw new Error("Could not check");
  return data.display_name.trim() || null;
}

async function payNow(tenantId: string) {
  const { data, error } = await loadPayNow(tenantId);
  if (error) throw new Error("Could not check");
  if (data.paynow_uen?.trim()) return "UEN added";
  if (data.paynow_mobile?.trim()) return "Mobile number added";
  const waiting = await countPayNowWaiting(tenantId);
  if (waiting.error) throw new Error("Could not check");
  if (waiting.count) return { missing: "Number not checked yet" };
  return data.paynow_qr_url?.trim() ? "QR image added" : null;
}

function missingFrom(names: string[], one: string, many: string): Missing {
  return { missing: names.length === 1 ? `${names[0]} has ${one}` : `${names.length} ${many}` };
}

async function trialPrices(tenantId: string) {
  const [types, priced] = await Promise.all([loadClassTypeNames(tenantId), loadPricedClassTypes(tenantId, todayInSg())]);
  if (types.error || priced.error) throw new Error("Could not check");
  if (types.data.length === 0) return null;
  const done = new Set(priced.data.map((t) => t.id));
  const without = types.data.filter((t) => !done.has(t.id)).map((t) => t.name);
  return without.length ? missingFrom(without, "no trial price", "class types have no trial price") : "Every class type has one";
}

async function levels(tenantId: string) {
  const { data, error } = await loadLevelSkills(tenantId);
  if (error) throw new Error("Could not check");
  if (data.length === 0) return null;
  const without = data.filter((l) => l.tenant_level_skills.length === 0).map((l) => l.label);
  if (without.length) return missingFrom(without, "no skills yet", "levels have no skills yet");
  return `${data.length} ${data.length === 1 ? "level" : "levels"}, all with skills`;
}

const SPECS: readonly Spec[] = [
  { key: "name", title: "Business name", href: "/business", none: "No name yet", found: businessName },
  { key: "locations", title: "Locations", href: "/locations", none: "No locations yet", found: counted(countLocations, "location", "locations") },
  { key: "classTypes", title: "Class types", href: "/settings/class-types", none: "No class types yet", found: counted(countClassTypes, "class type", "class types") },
  { key: "coaches", title: "Coaches", href: "/coaches", none: "No coaches yet", found: counted(countCoaches, "coach", "coaches") },
  { key: "classes", title: "Classes", href: "/classes", readBy: "operations", none: "No classes yet", found: counted(countClasses, "class", "classes") },
  { key: "paynow", title: "PayNow", href: "/settings/invoices", none: "No PayNow details yet", found: payNow },
  { key: "trialPrices", title: "Trial prices", href: "/settings/class-types", optional: true, readBy: "pricing", none: "No class types yet", found: trialPrices },
  { key: "levels", title: "Levels and skills", href: "/levels", optional: true, none: "No levels yet", found: levels },
  { key: "packages", title: "Packages for sale", href: "/settings/packages", optional: true, readBy: "packages", none: "No packages for sale yet", found: counted(countPackages, "package for sale", "packages for sale") },
  { key: "joinCode", title: "Share your join code", href: "/parents", optional: true, none: "No families yet", found: counted(countFamilies, "family", "families") },
];

async function check(
  spec: Spec,
  tenantId: string,
  perms: Permissions,
  notUsed: Promise<string[] | null>
): Promise<Pick<SetupStep, "status" | "detail">> {
  if (spec.readBy && !can(perms, spec.readBy, "view")) return { status: "hidden", detail: null };
  const failed = { status: "failed", detail: "Could not check" } as const;
  try {
    const found = await spec.found(tenantId);
    if (typeof found === "string") return { status: "done", detail: found };
    if (spec.optional) {
      const skipped = await notUsed;
      if (!skipped) return failed;
      if (skipped.includes(spec.key)) return { status: "notUsed", detail: "Not used" };
    }
    return { status: "todo", detail: found?.missing ?? spec.none };
  } catch {
    return failed;
  }
}

async function readNotUsed(tenantId: string): Promise<string[] | null> {
  try {
    const { data, error } = await loadNotUsed(tenantId);
    return error ? null : data.setup_not_used;
  } catch {
    return null;
  }
}

export function loadSteps(tenantId: string, perms: Permissions): Promise<SetupStep[]> {
  const notUsed = readNotUsed(tenantId);
  return Promise.all(
    SPECS.map(async (spec) => {
      const area = areaForPath(spec.href);
      return {
        key: spec.key,
        title: spec.title,
        optional: spec.optional === true,
        href: area === null || can(perms, area, "view") ? spec.href : null,
        ...(await check(spec, tenantId, perms, notUsed)),
      };
    })
  );
}

export async function markNotUsed(tenantId: string, key: StepKey, skip: boolean): Promise<boolean> {
  const now = await readNotUsed(tenantId);
  if (!now) return false;
  const others = [...new Set(now)].filter((k) => k !== key);
  try {
    const { data, error } = await saveNotUsed(tenantId, now, skip ? [...others, key] : others);
    return !error && data.setup_not_used.includes(key) === skip;
  } catch {
    return false;
  }
}

export function setupProgress(steps: readonly SetupStep[]) {
  const titles = (status: SetupStep["status"]) => steps.filter((s) => s.status === status).map((s) => s.title);
  const done = titles("done").length;
  const left = titles("todo");
  const unchecked = titles("failed");
  return { done, total: done + left.length + unchecked.length, left, unchecked };
}

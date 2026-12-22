import { areaForPath } from "@/lib/adminNav";
import { todayInSg } from "@/lib/lessonDates";
import { can, type AdminArea, type Permissions } from "@/lib/permissions";
import {
  countClasses,
  countClassTypes,
  countCoaches,
  countFamilies,
  countLevels,
  countLocations,
  countPackages,
  countPricedClassTypes,
  loadName,
  loadPayNow,
} from "../dao/setup.repo";
import type { SetupStep, StepKey } from "../types";

type Counted = { count: number | null; error: unknown };

type Spec = {
  key: StepKey;
  title: string;
  href: string;
  optional?: true;
  readBy?: AdminArea;
  none: string;
  found: (tenantId: string) => Promise<string | null>;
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
  return data.paynow_qr_url?.trim() ? "QR image added" : null;
}

const SPECS: readonly Spec[] = [
  { key: "name", title: "Business name", href: "/business", none: "No name yet", found: businessName },
  { key: "locations", title: "Locations", href: "/locations", none: "No locations yet", found: counted(countLocations, "location", "locations") },
  { key: "classTypes", title: "Class types", href: "/settings/class-types", none: "No class types yet", found: counted(countClassTypes, "class type", "class types") },
  { key: "coaches", title: "Coaches", href: "/coaches", none: "No coaches yet", found: counted(countCoaches, "coach", "coaches") },
  { key: "classes", title: "Classes", href: "/classes", readBy: "operations", none: "No classes yet", found: counted(countClasses, "class", "classes") },
  { key: "paynow", title: "PayNow", href: "/settings/invoices", none: "No PayNow details yet", found: payNow },
  { key: "trialPrices", title: "Trial prices", href: "/settings/class-types", optional: true, readBy: "pricing", none: "No trial prices yet", found: counted((tenantId) => countPricedClassTypes(tenantId, todayInSg()), "class type has a trial price", "class types have a trial price") },
  { key: "levels", title: "Levels and skills", href: "/levels", optional: true, none: "No levels yet", found: counted(countLevels, "level", "levels") },
  { key: "packages", title: "Packages for sale", href: "/settings/packages", optional: true, readBy: "packages", none: "No packages for sale yet", found: counted(countPackages, "package for sale", "packages for sale") },
  { key: "joinCode", title: "Share your join code", href: "/parents", optional: true, none: "No families yet", found: counted(countFamilies, "family", "families") },
];

async function check(spec: Spec, tenantId: string, perms: Permissions): Promise<Pick<SetupStep, "status" | "detail">> {
  if (spec.readBy && !can(perms, spec.readBy, "view")) return { status: "hidden", detail: null };
  try {
    const found = await spec.found(tenantId);
    return found ? { status: "done", detail: found } : { status: "todo", detail: spec.none };
  } catch {
    return { status: "failed", detail: "Could not check" };
  }
}

export function loadSteps(tenantId: string, perms: Permissions, withOptional: boolean): Promise<SetupStep[]> {
  return Promise.all(
    SPECS.filter((spec) => withOptional || !spec.optional).map(async (spec) => {
      const area = areaForPath(spec.href);
      return {
        key: spec.key,
        title: spec.title,
        optional: spec.optional === true,
        href: area === null || can(perms, area, "view") ? spec.href : null,
        ...(await check(spec, tenantId, perms)),
      };
    })
  );
}

export function setupProgress(steps: readonly SetupStep[]) {
  const required = steps.filter((s) => !s.optional);
  const titles = (status: SetupStep["status"]) => required.filter((s) => s.status === status).map((s) => s.title);
  return { done: titles("done").length, total: required.length, left: titles("todo"), unchecked: titles("failed") };
}

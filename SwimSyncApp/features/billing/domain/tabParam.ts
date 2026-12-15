import type { Tab } from "../types";

const BY_PARAM: Record<string, Tab> = {
  invoices: "Invoices",
  packages: "Packages",
  "credit-notes": "Credit Notes",
};

export function tabFromParam(param: string | string[] | undefined): Tab | null {
  const v = Array.isArray(param) ? param[0] : param;
  return (v && BY_PARAM[v.toLowerCase()]) || null;
}

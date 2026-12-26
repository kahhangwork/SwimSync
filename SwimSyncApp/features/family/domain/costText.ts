import { formatSgd } from "@/lib/money";
import type { Cost, Family } from "../types";
import { monthName } from "./format";

export const packOwner = (child: string | null) => (child ? `${child}'s package` : "your package");

export function costText(cost: Cost, f: Family): string {
  if (cost.from === "trial") return "Trial lesson. Ask the school";
  if (cost.from === "ask") return f.refreshing ? "Checking cost…" : f.billing === "legacy" ? "Ask the school" : "Cost unavailable";
  if (cost.from === "invoice") return `${formatSgd(cost.price)}, on ${monthName(cost.month, cost.month)}'s invoice`;
  return `1 lesson from ${packOwner(f.packs.find((p) => p.id === cost.packageId)?.child ?? null)}`;
}

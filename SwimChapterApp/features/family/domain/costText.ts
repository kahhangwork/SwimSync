import { formatSgd } from "@/lib/money";
import type { Cost, Family } from "../types";
import { lessonCount, monthName, weekday } from "./format";

export const packOwner = (child: string | null) => (child ? `${child}'s package` : "your package");

function sharedText({ left, lessons, later, date, prices }: Extract<Cost, { from: "shared" }>): string {
  const over = lessons - left;
  const price = prices.map(formatSgd).join(" or ");
  const who = lessons === 2 ? "both attend" : `all ${lessons} go ahead`;
  const pays = over === 1 ? "one" : String(over);
  const cost = price ? `cost ${price}${over > 1 ? " each" : ""}.` : "be charged. Ask the school for the price.";
  return `${lessonCount(left)} ${later ? "will be left" : "left"} for ${lessonCount(lessons)} on ${weekday(date)}. If ${who}, ${pays} will ${cost}`;
}

export function costText(cost: Cost, f: Family): string {
  if (cost.from === "trial") return "Trial lesson. Ask the school";
  if (cost.from === "ask") return f.refreshing ? "Checking cost…" : f.billing === "legacy" ? "Ask the school" : "Cost unavailable";
  if (cost.from === "invoice") return `${formatSgd(cost.price)}, on ${monthName(cost.month, cost.month)}'s invoice`;
  if (cost.from === "shared") return sharedText(cost);
  return `1 lesson from ${packOwner(f.packs.find((p) => p.id === cost.packageId)?.child ?? null)}`;
}

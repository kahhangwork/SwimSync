import type { Child, ClassInfo, Family, Pack } from "../types";
import { covers, drawOrder } from "./lessons";

export function packsFor(f: Family, child: Child): { packs: Pack[]; priced: ClassInfo[] } {
  const covering = f.packs.filter((p) => child.classes.some((c) => covers(p, child.id, c, f.today))).sort(drawOrder);
  const usable = covering.filter((p) => p.left > 0);
  const priced = child.classes.filter((c) => !usable.some((p) => covers(p, child.id, c, f.today)));
  return { packs: usable.length > 0 ? usable : covering.slice(-1), priced };
}

export type PriceRow = { key: string; name: string; rate: number | null };

export function priceRows(f: Family): PriceRow[] {
  return f.children
    .filter((c) => c.active)
    .flatMap((child) =>
      child.classes.map((cls) => {
        const packs = f.packs.filter((p) => p.left > 0 && covers(p, child.id, cls, f.today)).sort(drawOrder);
        const which = child.classes.length > 1 ? `, ${cls.title}` : "";
        const key = `${child.id}:${cls.id}`;
        if (packs.length === 0) return { key, name: `${child.name}, ${cls.title}`, rate: cls.price || null };
        const mixed = packs.some((p) => p.childId === null) && packs[0].childId !== null;
        const from = mixed ? `from ${child.name}'s package` : packs.length > 1 ? "from the package that ends first" : "from the package";
        return { key, name: `${child.name}${which}, ${from}`, rate: packs[0].rate };
      })
    );
}

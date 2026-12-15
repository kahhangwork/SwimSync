
export function fundingByItem(rows: unknown): Map<string, string> {
  const map = new Map<string, string>();
  if (!Array.isArray(rows)) return map;
  for (const raw of rows) {
    const r = raw as {
      invoice_item_id?: unknown;
      reversed_at?: unknown;
      parent_packages?: unknown;
    } | null;
    if (!r || typeof r.invoice_item_id !== "string") continue;
    if (r.reversed_at != null) continue;
    const pkg = Array.isArray(r.parent_packages)
      ? r.parent_packages[0]
      : r.parent_packages;
    const name = (pkg as { name?: unknown } | null | undefined)?.name;
    map.set(
      r.invoice_item_id,
      typeof name === "string" && name.trim() !== "" ? name : "Package"
    );
  }
  return map;
}


export type ClassLocationRef = { location_id: string; location_name: string };
export type LocationLite = { id: string; name: string; archived_at: string | null };

export function locationFilterOptions(
  classes: readonly ClassLocationRef[]
): { id: string; name: string }[] {
  const m = new Map<string, string>();
  for (const c of classes) if (c.location_id) m.set(c.location_id, c.location_name);
  return [...m.entries()]
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function formLocationOptions(
  locations: readonly LocationLite[],
  selectedId: string
): LocationLite[] {
  const opts = locations.filter((l) => !l.archived_at);
  const current = locations.find((l) => l.id === selectedId);
  if (current && current.archived_at && !opts.some((l) => l.id === current.id)) {
    return [current, ...opts];
  }
  return opts;
}

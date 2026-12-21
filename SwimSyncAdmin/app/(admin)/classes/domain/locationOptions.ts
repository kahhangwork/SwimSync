export type LocationLite = { id: string; name: string; archived_at: string | null };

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


export function locationChips(
  items: readonly { id: string | null | undefined; name: string }[]
): { id: string; name: string }[] {
  const m = new Map<string, string>();
  for (const it of items) if (it.id) m.set(it.id, it.name);
  return [...m.entries()]
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

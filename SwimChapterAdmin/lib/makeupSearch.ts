
export type SearchableKid = {
  id: string;
  full_name: string;
  home_class_titles: readonly string[];
};

export function filterEligibleKids<K extends SearchableKid>(
  kids: readonly K[],
  query: string
): K[] {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return [...kids];
  return kids.filter((k) => {
    const name = k.full_name.toLowerCase();
    const classes = k.home_class_titles.map((t) => t.toLowerCase());
    return terms.every(
      (t) => name.includes(t) || classes.some((c) => c.includes(t))
    );
  });
}

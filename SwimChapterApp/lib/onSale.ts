export function onSaleNow<P extends { no_expiry: boolean }>(products: readonly P[], charging: boolean | null): P[] | null {
  if (charging === null && products.some((p) => p.no_expiry)) return null;
  return products.filter((p) => !p.no_expiry || charging);
}

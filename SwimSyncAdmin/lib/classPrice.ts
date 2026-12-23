export function priceFrom(text: string): number | null {
  const clean = text.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const price = Number(clean);
  return price > 0 ? price : null;
}

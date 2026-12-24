export function priceFrom(text: string): number | null {
  const clean = text.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const price = Number(clean);
  return price > 0 ? price : null;
}

export const PRICE_HINT = "Enter a price above S$0, in dollars and cents, such as 30.50.";

export const priceProblem = (text: string): string | null =>
  text.trim() === "" || priceFrom(text) !== null ? null : PRICE_HINT;

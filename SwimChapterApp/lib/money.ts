
export function formatSgd(amount: number | string): string {
  const n = Number(amount);
  const [whole, cents] = Math.abs(n).toFixed(2).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${n < 0 ? "−" : ""}S$${grouped}.${cents}`;
}

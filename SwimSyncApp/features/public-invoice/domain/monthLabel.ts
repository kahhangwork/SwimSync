
export function monthLabel(billingMonth: string): string {
  const [y, m] = billingMonth.split("-").map(Number);
  if (!y || !m) return billingMonth;
  return `${new Date(y, m - 1, 1).toLocaleString("en-SG", { month: "long" })} ${y}`;
}

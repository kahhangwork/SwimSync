
export type WagesState = "final" | "draft" | "run_payouts";

export function moneyOrDash(v: number | null): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  const sign = v < 0 ? "-" : "";
  return `${sign}S$${Math.abs(v).toLocaleString("en-SG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatMonth(m: string): string {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(m)) return m;
  const [y, mo] = m.split("-").map(Number);
  const month = new Date(Date.UTC(y, mo - 1, 1)).toLocaleString("en-SG", {
    month: "long",
    timeZone: "UTC",
  });
  return `${month} ${y}`;
}

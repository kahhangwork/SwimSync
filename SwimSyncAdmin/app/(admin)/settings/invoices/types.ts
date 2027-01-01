export type InvoiceSettings = {
  auto_invoice_enabled: boolean;
  invoice_run_day: number | null;
  invoice_payment_days: number | null;
};

export type PayNowKind = "uen" | "mobile";

export type PayNowNumbers = {
  school: string;
  picture: boolean;
  inUse: Record<PayNowKind, string | null>;
  waiting: Record<PayNowKind, string | null>;
};

export type InvoiceSettings = {
  auto_invoice_enabled: boolean;
  invoice_run_day: number | null;
  invoice_payment_days: number | null;
  paynow_uen: string | null;
  paynow_mobile: string | null;
};

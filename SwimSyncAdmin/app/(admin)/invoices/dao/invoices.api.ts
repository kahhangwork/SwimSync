import { apiFetch } from "@/lib/apiFetch";

export const generateInvoices = (accessToken: string, billingMonth: string) =>
  apiFetch("/api/generate-invoices", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ billing_month: billingMonth }),
  });

export const resendInvoiceEmail = (accessToken: string, invoiceId: string) =>
  apiFetch("/api/resend-invoice-email", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ invoice_id: invoiceId }),
  });

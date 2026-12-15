
export const generateInvoices = (accessToken: string, billingMonth: string) =>
  fetch("/api/generate-invoices", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ billing_month: billingMonth }),
  });

export const resendInvoiceEmail = (accessToken: string, invoiceId: string) =>
  fetch("/api/resend-invoice-email", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ invoice_id: invoiceId }),
  });

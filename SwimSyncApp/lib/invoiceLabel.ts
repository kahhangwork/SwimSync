
export type InvoiceIdentity = {
  id: string;
  reference_number?: string | null;
};

export function invoiceLabel(invoice: InvoiceIdentity): string {
  const ref = invoice.reference_number?.trim();
  if (ref) return ref;
  return `Invoice #${invoice.id.slice(0, 8).toUpperCase()}`;
}

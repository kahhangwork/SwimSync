import { ConfirmModal } from "@/components/ConfirmModal";
import type { InvoiceRow } from "../types";
import { formatBillingMonth } from "../domain/invoiceRows";

type Props = { inv: InvoiceRow | undefined; loading: boolean; onClose: () => void; onMarkPaid: (id: string) => void };

export function InvoicePaidModal({ inv, loading, onClose, onMarkPaid }: Props) {
  if (!inv) return null;
  return (
    <ConfirmModal
      open
      title="Confirm payment received?"
      no="Not yet"
      yes="Payment received"
      wait={loading}
      onNo={onClose}
      onYes={() => { onClose(); onMarkPaid(inv.id); }}
    >
      <p>
        <strong className="text-ink">{inv.parent_name}</strong> paid <strong className="text-ink">S${inv.net_amount.toFixed(2)}</strong> for{" "}
        {formatBillingMonth(inv.billing_month)} ({inv.reference_number}).
      </p>
      <p>You can&rsquo;t undo this, so check your bank first.</p>
    </ConfirmModal>
  );
}

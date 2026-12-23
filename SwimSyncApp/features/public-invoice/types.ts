
export interface PublicInvoice {
  business_name: string;
  paynow_uen: string | null;
  paynow_mobile: string | null;
  reference: string;
  amount: number;
  billing_month: string;
  status: string;
  paid_claimed_at: string | null;
  payment_not_received?: boolean;
  due_date: string;
  is_overdue: boolean;
  students: string[];
}

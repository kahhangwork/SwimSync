
export interface PublicPackage {
  business_name: string;
  paynow_uen: string | null;
  paynow_mobile: string | null;
  reference: string;
  amount: number;
  total_value: number;
  discount_amount: number;
  package_name: string;
  lesson_count: number;
  rate: number;
  start_date: string | null;
  valid_until_preview: string | null;
  no_expiry: boolean;
  status: string;
  paid_claimed_at: string | null;
  payment_not_received?: boolean;
}

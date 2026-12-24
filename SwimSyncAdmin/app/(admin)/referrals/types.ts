export type Membership = {
  membership_id: string;
  parent_id: string;
  name: string;
  code: string | null;
  disabled_at: string | null;
};

export type Referral = {
  id: string;
  referrerId: string;
  refereeId: string;
  referrer: string;
  referee: string;
  status: string;
  void_reason: string | null;
  created_at: string;
  converted_at: string | null;
};

export type Reward = {
  id: string;
  beneficiaryId: string;
  beneficiary: string;
  kind: string;
  onInvoice: string | null;
  status: string;
  earned_at: string;
  expires_at: string | null;
  void_reason: string | null;
};

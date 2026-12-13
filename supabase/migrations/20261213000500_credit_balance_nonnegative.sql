ALTER TABLE public.parent_tenant_balances
  ADD CONSTRAINT parent_tenant_balances_credit_balance_check CHECK (credit_balance >= 0);

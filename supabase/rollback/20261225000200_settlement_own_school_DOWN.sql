BEGIN;
DROP TRIGGER IF EXISTS trg_settlement_tenant ON public.student_settlements;
DROP FUNCTION IF EXISTS public.enforce_settlement_tenant();
COMMIT;

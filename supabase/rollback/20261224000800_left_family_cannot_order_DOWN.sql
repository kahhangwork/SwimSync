BEGIN;
DROP TRIGGER trg_zz_order_needs_active_membership ON public.parent_packages;
DROP FUNCTION public.guard_package_order_membership();
DROP FUNCTION public.parent_active_in_tenant(uuid);
COMMIT;

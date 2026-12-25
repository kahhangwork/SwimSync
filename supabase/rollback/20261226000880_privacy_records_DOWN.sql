DROP TRIGGER IF EXISTS trg_record_privacy_at_sign_up ON public.parents;
DROP FUNCTION IF EXISTS public.record_my_privacy(boolean);
DROP FUNCTION IF EXISTS public.my_privacy_step();
DROP FUNCTION IF EXISTS private.record_privacy_at_sign_up();
DO $$
DECLARE
  v_kept text := 'privacy_records_kept_' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISS');
BEGIN
  IF to_regclass('private.privacy_records') IS NOT NULL THEN
    EXECUTE format('ALTER TABLE private.privacy_records RENAME TO %I', v_kept);
    EXECUTE format('ALTER INDEX private.privacy_records_pkey RENAME TO %I', v_kept || '_pkey');
  END IF;
END;
$$;
DROP FUNCTION IF EXISTS private.privacy_version();

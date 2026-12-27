BEGIN;
LOCK TABLE private.billing_release IN ACCESS EXCLUSIVE MODE;
DO $$
BEGIN
  IF private.use_open_lessons() THEN
    RAISE EXCEPTION 'Keep the compatible billing version after activation.';
  END IF;
END;
$$;
DROP FUNCTION private.billing_changeover_report();
COMMIT;

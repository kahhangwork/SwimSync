CREATE OR REPLACE FUNCTION public.normalize_phone(p_phone text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO public AS $$
  WITH cleaned AS (SELECT regexp_replace(p_phone, '[[:space:]().-]', '', 'g') AS n)
  SELECT CASE
    WHEN n ~ '^(0065|65)?[3689][0-9]{7}$' THEN '+65' || right(n, 8)
    WHEN n ~ '^([+]|00)65' THEN CASE WHEN n ~ '^[+]65[3689][0-9]{7}$' THEN n END
    WHEN n ~ '^([+]|00)[1-9][0-9]{6,14}$' THEN regexp_replace(n, '^00', '+')
  END FROM cleaned
$$;

CREATE TABLE private.student_column_choices (
  admin_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  hidden text[] NOT NULL,
  PRIMARY KEY (admin_id, tenant_id)
);
ALTER TABLE private.student_column_choices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.student_column_choices FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.student_columns(p_tenant uuid, p_hidden text[] DEFAULT NULL)
RETURNS text[] LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF public.has_admin_area(p_tenant,'operations','view') IS NOT TRUE THEN
    RAISE EXCEPTION 'Access denied' USING ERRCODE = '42501';
  END IF;
  IF p_hidden IS NOT NULL THEN
    IF cardinality(p_hidden)>12 OR NOT (p_hidden <@ ARRAY['age','gender','dob','postal','parent','level','package','left','expires','status','class','coach']) THEN
      RAISE EXCEPTION 'Invalid column selection';
    END IF;
    INSERT INTO private.student_column_choices VALUES (auth.uid(),p_tenant,p_hidden)
    ON CONFLICT (admin_id,tenant_id) DO UPDATE SET hidden=excluded.hidden;
  END IF;
  RETURN coalesce((SELECT hidden FROM private.student_column_choices
    WHERE tenant_id=p_tenant AND admin_id=auth.uid()), ARRAY['postal']);
END;
$$;
REVOKE ALL ON FUNCTION public.student_columns(uuid,text[]) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.student_columns(uuid,text[]) TO authenticated;

CREATE FUNCTION public.student_postcodes(p_tenant uuid, p_students uuid[])
RETURNS TABLE(student_id uuid, codes text[]) LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT s.id, array_agg(DISTINCT p.postal_code ORDER BY p.postal_code)
  FROM public.students s JOIN public.parent_students ps ON ps.student_id=s.id
  JOIN public.parents p ON p.id=ps.parent_id
  WHERE s.tenant_id=p_tenant AND s.id=ANY(p_students) AND p.postal_code IS NOT NULL
    AND public.has_admin_area(p_tenant,'operations','view')
  GROUP BY s.id
$$;
REVOKE ALL ON FUNCTION public.student_postcodes(uuid,uuid[]) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.student_postcodes(uuid,uuid[]) TO authenticated;
CREATE OR REPLACE FUNCTION public.settle_referral_reward()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_became_active boolean;
  v_reward        referral_rewards%ROWTYPE;
  v_ref           referrals%ROWTYPE;
  v_same_house    boolean;
  v_expiry        timestamptz;
BEGIN
  IF NEW.carried_over_start IS NOT NULL THEN
    RETURN NULL;
  END IF;

  IF TG_OP = 'INSERT' THEN
    v_became_active := (NEW.status = 'active');
  ELSE
    v_became_active := (NEW.status = 'active' AND OLD.status <> 'active');
  END IF;

  IF NEW.referral_reward_id IS NOT NULL AND v_became_active THEN
    SELECT * INTO v_reward FROM referral_rewards
      WHERE id = NEW.referral_reward_id FOR UPDATE;
    IF v_reward.status = 'reserved' THEN
      IF v_reward.expires_at IS NOT NULL AND v_reward.expires_at <= app_now()
         AND NEW.paid_claimed_at IS NULL THEN
        UPDATE referral_rewards SET status = 'expired' WHERE id = v_reward.id;
        UPDATE parent_packages
           SET discount_amount = 0, amount_payable = total_value, referral_reward_id = NULL
         WHERE id = NEW.id;
      ELSE
        UPDATE referral_rewards
           SET status = 'used', used_package_id = NEW.id, used_at = now()  -- clock: stamp
         WHERE id = v_reward.id;
      END IF;
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.status = 'pending' AND NEW.status = 'cancelled'
     AND NEW.referral_reward_id IS NOT NULL THEN
    UPDATE referral_rewards
       SET status = CASE WHEN expires_at IS NOT NULL AND expires_at <= app_now()
                         THEN 'expired' ELSE 'available' END,
           reserved_package_id = NULL
     WHERE id = NEW.referral_reward_id
       AND status = 'reserved'
       AND reserved_package_id = NEW.id;
  END IF;

  IF v_became_active THEN
    SELECT * INTO v_ref FROM referrals
      WHERE referee_parent_id = NEW.parent_id
        AND tenant_id = NEW.tenant_id
        AND status = 'pending'
      FOR UPDATE;
    IF FOUND THEN
      v_same_house := (
        EXISTS (
          SELECT 1 FROM parent_students a
          JOIN parent_students b ON a.student_id = b.student_id
          WHERE a.parent_id = v_ref.referrer_parent_id
            AND b.parent_id = v_ref.referee_parent_id
        )
        OR EXISTS (
          SELECT 1
          FROM parents pa1 JOIN profiles pr1 ON pr1.id = pa1.profile_id
          JOIN parents pa2 ON pa2.id = v_ref.referee_parent_id
          JOIN profiles pr2 ON pr2.id = pa2.profile_id
          WHERE pa1.id = v_ref.referrer_parent_id
            AND pr1.phone IS NOT NULL AND (pr1.phone = pr2.phone OR normalize_phone(pr1.phone) = normalize_phone(pr2.phone))
        )
        OR EXISTS (
          SELECT 1 FROM parents pa1 JOIN parents pa2 ON pa2.id = v_ref.referee_parent_id
          WHERE pa1.id = v_ref.referrer_parent_id
            AND pa1.postal_code IS NOT NULL AND pa1.postal_code = pa2.postal_code
        )
      );

      IF v_same_house THEN
        UPDATE referrals
           SET status = 'void', void_reason = 'same_household'
         WHERE id = v_ref.id;
      ELSE
        UPDATE referrals
           SET status = 'converted', converted_package_id = NEW.id, converted_at = now()  -- clock: stamp
         WHERE id = v_ref.id;

        SELECT CASE WHEN t.referral_reward_expiry_days IS NULL THEN NULL
                    ELSE app_now() + (t.referral_reward_expiry_days || ' days')::interval END
          INTO v_expiry
          FROM tenants t WHERE t.id = NEW.tenant_id;

        INSERT INTO referral_rewards (tenant_id, parent_id, kind, referral_id, expires_at)
        VALUES (NEW.tenant_id, v_ref.referrer_parent_id, 'referrer', v_ref.id, v_expiry);
      END IF;
    END IF;
  END IF;

  RETURN NULL;
END;
$function$;


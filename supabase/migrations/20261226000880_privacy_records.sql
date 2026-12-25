CREATE TABLE private.privacy_records (
  profile_id  uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('must_accept', 'accepted', 'told', 'joined_before', 'made_by_hand')),
  version     date NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(), -- clock: stamp
  PRIMARY KEY (profile_id, kind, version)
);
ALTER TABLE private.privacy_records ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.privacy_records FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.privacy_version()
 RETURNS date
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$ SELECT DATE '2026-12-29' $function$;
REVOKE ALL ON FUNCTION private.privacy_version() FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.record_privacy_at_sign_up()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  INSERT INTO private.privacy_records (profile_id, kind, version)
  SELECT NEW.profile_id,
         CASE WHEN session_user IN ('postgres', 'supabase_admin') THEN 'made_by_hand'
              WHEN u.raw_user_meta_data -> 'privacy_accepted' = 'true'::jsonb THEN 'accepted'
              ELSE 'must_accept' END,
         private.privacy_version()
    FROM auth.users u
   WHERE u.id = NEW.profile_id;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'privacy record not saved for %: %', NEW.profile_id, SQLERRM;
  RETURN NULL;
END;
$function$;
REVOKE ALL ON FUNCTION private.record_privacy_at_sign_up() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER trg_record_privacy_at_sign_up
  AFTER INSERT ON public.parents
  FOR EACH ROW EXECUTE FUNCTION private.record_privacy_at_sign_up();

INSERT INTO private.privacy_records (profile_id, kind, version)
SELECT p.profile_id, 'joined_before', private.privacy_version()
  FROM public.parents p
ON CONFLICT DO NOTHING;

CREATE FUNCTION public.my_privacy_step()
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT CASE
           WHEN NOT EXISTS (SELECT 1 FROM public.parents p JOIN public.profiles pr ON pr.id = p.profile_id
                             WHERE pr.id = auth.uid() AND pr.role = 'parent') THEN 'none'
           WHEN count(*) FILTER (WHERE r.kind IN ('accepted', 'joined_before', 'made_by_hand')) = 0 THEN 'must_accept'
           WHEN bool_or(r.kind IN ('accepted', 'told') AND r.version = private.privacy_version()) THEN 'none'
           WHEN bool_or(r.kind = 'made_by_hand') THEN 'none'
           ELSE 'note'
         END
    FROM private.privacy_records r
   WHERE r.profile_id = auth.uid()
$function$;
REVOKE ALL ON FUNCTION public.my_privacy_step() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.my_privacy_step() TO authenticated;

CREATE FUNCTION public.record_my_privacy(p_accepted boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF p_accepted IS NULL THEN
    RAISE EXCEPTION 'say whether the policy was accepted or only shown';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.parents WHERE profile_id = auth.uid()) THEN
    RAISE EXCEPTION 'only a parent can do this' USING ERRCODE = 'insufficient_privilege';
  END IF;
  INSERT INTO private.privacy_records (profile_id, kind, version)
  VALUES (auth.uid(), CASE WHEN p_accepted THEN 'accepted' ELSE 'told' END, private.privacy_version())
  ON CONFLICT DO NOTHING;
END;
$function$;
REVOKE ALL ON FUNCTION public.record_my_privacy(boolean) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.record_my_privacy(boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.history_table(p_query jsonb, p_column text DEFAULT ''::text, p_entity text DEFAULT 'All'::text, p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
DECLARE
  business uuid := public.current_tenant_id();
  keys text[] := ARRAY['created_at','actor','what','change'];
  sees_price boolean := public.has_admin_area(business,'pricing','view') IS TRUE;
  term text := lower(btrim(p_query->>'search'));
  sort_key text := p_query#>>'{sort,key}';
  result jsonb;
BEGIN
  IF public.has_admin_area(business,'operations','view') IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
  PERFORM admin_tables.check_query(p_query,p_column,ARRAY['all'],keys,keys);

  WITH scoped AS MATERIALIZED (
    SELECT a.id,a.created_at,a.actor_id,p.full_name AS actor_name,a.action,a.entity_type,
      a.entity_id,a.old_value,a.new_value
    FROM (
      SELECT l.id,l.created_at,l.actor_id,l.action,l.entity_type,l.entity_id,l.old_value,l.new_value
      FROM public.audit_log l
      WHERE l.tenant_id=business AND (sees_price OR NOT admin_tables.holds_class_price(l.old_value,l.new_value))
      UNION ALL
      SELECT * FROM admin_tables.class_changes() WHERE NOT sees_price
    ) a LEFT JOIN public.profiles p ON p.id=a.actor_id
    WHERE (p_entity='All' OR p_entity IN (a.entity_type,admin_tables.entity_label(a.entity_type)))
      AND (p_from IS NULL OR a.created_at >= (p_from::timestamp AT TIME ZONE 'Asia/Singapore'))
      AND (p_to IS NULL OR a.created_at < ((p_to+1)::timestamp AT TIME ZONE 'Asia/Singapore'))
  ), described AS (
    SELECT a.*,
      to_char(a.created_at AT TIME ZONE 'Asia/Singapore','YYYY-MM-DD') AS day_label,
      CASE WHEN a.actor_id IS NULL THEN 'system'
        WHEN nullif(btrim(a.actor_name),'') IS NULL THEN 'unknown user ('||left(a.actor_id::text,8)||'…)'
        ELSE a.actor_name END AS actor_label,
      CASE WHEN jsonb_typeof(a.old_value)='object' THEN a.old_value END AS before_row,
      CASE WHEN jsonb_typeof(a.new_value)='object' THEN a.new_value END AS after_row
    FROM scoped a
  ), named AS (
    SELECT d.*,
      CASE WHEN before_row IS NOT NULL AND after_row IS NOT NULL THEN 'Changed'
        WHEN before_row IS NOT NULL THEN 'Removed' WHEN after_row IS NOT NULL THEN 'Created'
        ELSE '—' END AS kind,
      CASE action
        WHEN 'holiday_voided' THEN 'Holiday voided'
        WHEN 'holiday_restored' THEN 'Holiday restored'
        WHEN 'substitute_assigned' THEN 'Substitute assigned'
        WHEN 'substitute_changed' THEN 'Substitute changed'
        WHEN 'substitute_removed' THEN 'Substitute removed'
        WHEN 'absence_charging_changed' THEN 'Missed lesson charges changed'
        WHEN 'absence_charge_undone' THEN 'Missed lesson charge undone'
        WHEN 'absence_message_recorded' THEN 'Absence message recorded'
        WHEN 'package_end_date_removed' THEN 'Package end date removed'
        WHEN 'package_end_date_restored' THEN 'Package end date restored'
        WHEN 'referral_invoice_discount_changed' THEN 'Referral discount on invoices changed'
        WHEN 'coach_presence_answered' THEN 'Coach was there answered' END AS event
    FROM described d
  ), expanded AS (
    SELECT d.*,coalesce(event,kind||' '||entity_type) AS what_stored,
      coalesce(event,kind||' '||admin_tables.entity_label(entity_type)) AS what_label,
      diff.first_field,diff.options,diff.details
    FROM named d CROSS JOIN LATERAL (
      SELECT min(k COLLATE "C") AS first_field,
        jsonb_agg(jsonb_build_array(k,k) ORDER BY k COLLATE "C") AS options,
        string_agg(concat_ws(' ',k,before_row->>k,after_row->>k),' ') AS details
      FROM jsonb_object_keys(coalesce(before_row,'{}')||coalesce(after_row,'{}')) f(k)
      WHERE before_row IS NULL OR after_row IS NULL OR
        coalesce(before_row->k,'null'::jsonb) IS DISTINCT FROM coalesce(after_row->k,'null'::jsonb)
    ) diff
  ), projected AS (
    SELECT jsonb_build_object(
      'data',jsonb_build_object('id',id,'created_at',created_at,'actor_id',actor_id,'actor_name',actor_name,
        'action',action,'entity_type',entity_type,'entity_id',entity_id,'old_value',old_value,'new_value',new_value),
      'sort',CASE sort_key WHEN 'created_at' THEN to_jsonb(extract(epoch FROM created_at))
        WHEN 'actor' THEN to_jsonb(actor_label) WHEN 'what' THEN to_jsonb(what_label)
        ELSE to_jsonb(coalesce(first_field,action)) END,
      'options',jsonb_build_object(
        'created_at',jsonb_build_array(jsonb_build_array(day_label,day_label)),
        'actor',jsonb_build_array(jsonb_build_array(actor_id,actor_label)),
        'what',jsonb_build_array(jsonb_build_array(what_stored,what_label))||
          CASE WHEN p_column='what' THEN '[]'::jsonb ELSE jsonb_build_array(jsonb_build_array(what_label)) END,
        'change',coalesce(options,jsonb_build_array(jsonb_build_array(action,action))))) AS item
    FROM expanded
    WHERE term='' OR strpos(lower(actor_label),term)>0 OR strpos(lower(what_label),term)>0 OR strpos(lower(what_stored),term)>0
      OR strpos(day_label,term)>0 OR strpos(lower(action),term)>0 OR strpos(lower(details),term)>0
  )
  SELECT admin_tables.page(p_query,p_column,jsonb_agg(item),(SELECT count(*) FROM scoped))
  INTO result FROM projected;
  RETURN result;
END;
$function$;

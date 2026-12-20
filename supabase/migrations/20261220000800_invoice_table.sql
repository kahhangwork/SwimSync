CREATE FUNCTION admin_tables.billing_invoice_lines()
RETURNS TABLE(id uuid,invoice_id uuid,student_id uuid,student_name text,session_date date)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  business uuid := public.current_tenant_id();
BEGIN
  IF public.has_admin_area(business,'billing','view') IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
  RETURN QUERY SELECT l.id,l.invoice_id,l.student_id,l.student_name,l.session_date
    FROM public.invoices i JOIN public.invoice_items l ON l.invoice_id=i.id
    WHERE i.tenant_id=business;
END;
$$;
REVOKE ALL ON FUNCTION admin_tables.billing_invoice_lines() FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION admin_tables.billing_invoice_lines() TO authenticated;

CREATE FUNCTION public.invoice_table(p_query jsonb, p_column text DEFAULT '')
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  business uuid := public.current_tenant_id();
  keys text[] := ARRAY['parent_name','student_names','billing_month','gross_amount','package_applied',
    'credit_applied','net_amount','due_date','status'];
  term text := lower(btrim(p_query->>'search'));
  sort_key text := p_query#>>'{sort,key}';
  result jsonb;
BEGIN
  IF public.has_admin_area(business,'billing','view') IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
  PERFORM admin_tables.check_query(p_query,p_column,ARRAY['student','parent'],keys,keys);

  WITH scoped AS MATERIALIZED (
    SELECT i.id,i.parent_id,i.billing_month,i.gross_amount,i.package_applied,i.credit_applied,
      i.balance_adjustment,i.net_amount,i.status,i.reference_number,i.public_token,i.reminded_at,
      i.paid_claimed_at,i.due_date,public.is_overdue(i) AS is_overdue,
      coalesce(pr.full_name,'—') AS parent_name,
      CASE WHEN p.id IS NOT NULL THEN jsonb_build_object('profiles',
        CASE WHEN pr.id IS NOT NULL THEN jsonb_build_object('full_name',pr.full_name,'phone',pr.phone) END) END AS parents
    FROM public.invoices i LEFT JOIN public.parents p ON p.id=i.parent_id
    LEFT JOIN public.profiles pr ON pr.id=p.profile_id
    WHERE i.tenant_id=business
  ), lines AS MATERIALIZED (
    SELECT ii.id,ii.invoice_id,ii.student_id,ii.student_name,ii.session_date,
      coalesce(ii.student_name,s.full_name) AS label,
      CASE WHEN s.id IS NOT NULL THEN jsonb_build_object('full_name',s.full_name) END AS students
    FROM scoped i JOIN admin_tables.billing_invoice_lines() ii ON ii.invoice_id=i.id
    LEFT JOIN public.students s ON s.id=ii.student_id AND s.tenant_id=business
  ), searched AS MATERIALIZED (
    SELECT i.*, CASE WHEN status<>'outstanding' THEN 'Paid' WHEN paid_claimed_at IS NOT NULL THEN 'Claimed'
      WHEN is_overdue THEN 'Overdue' ELSE 'Outstanding' END AS tag
    FROM scoped i WHERE term='' OR CASE WHEN p_query->>'searchField'='parent'
      THEN strpos(lower(i.parent_name),term)>0
      ELSE i.id IN (SELECT invoice_id FROM lines WHERE strpos(lower(label),term)>0) END
  ), items AS (
    SELECT l.invoice_id,
      jsonb_agg(jsonb_build_object('student_id',l.student_id,'student_name',l.student_name,'students',l.students)
        ORDER BY l.session_date,l.student_id,l.id) AS invoice_items,
      jsonb_agg(jsonb_build_array(l.student_id,l.label,i.parent_name)) AS children
    FROM lines l JOIN searched i ON i.id=l.invoice_id
    GROUP BY l.invoice_id
  ), names AS (
    SELECT invoice_id,string_agg(label,', ' ORDER BY first_day,student_id,label) AS joined
    FROM (SELECT invoice_id,student_id,label,min(session_date) AS first_day FROM lines
          WHERE nullif(label,'') IS NOT NULL GROUP BY invoice_id,student_id,label) n
    GROUP BY invoice_id
  ), changes AS (
    SELECT c.invoice_id,jsonb_agg(jsonb_build_object('old_due_date',c.old_due_date,'new_due_date',c.new_due_date,
      'reason',c.reason,'changed_at',c.changed_at,'profiles',
      CASE WHEN p.id IS NOT NULL THEN jsonb_build_object('full_name',p.full_name) END)
      ORDER BY c.changed_at,c.id) AS history
    FROM public.invoice_due_date_changes c JOIN searched i ON i.id=c.invoice_id
    LEFT JOIN public.profiles p ON p.id=c.changed_by WHERE c.tenant_id=business
    GROUP BY c.invoice_id
  ), hydrated AS (
    SELECT i.*,coalesce(n.joined,'—') AS student_names,coalesce(it.children,'[[null,null]]') AS children,
      (to_jsonb(i)-ARRAY['parent_id','parent_name','tag']) || jsonb_build_object(
        'invoice_items',coalesce(it.invoice_items,'[]'),'invoice_due_date_changes',coalesce(c.history,'[]')) AS data
    FROM searched i LEFT JOIN items it ON it.invoice_id=i.id
    LEFT JOIN names n ON n.invoice_id=i.id LEFT JOIN changes c ON c.invoice_id=i.id
  ), projected AS (
    SELECT jsonb_build_object('data',data,
      'sort',CASE sort_key WHEN 'status' THEN to_jsonb(tag) WHEN 'parent_name' THEN to_jsonb(parent_name)
        WHEN 'student_names' THEN to_jsonb(student_names) ELSE data->sort_key END,
      'options',jsonb_build_object(
        'parent_name',jsonb_build_array(jsonb_build_array(parent_id,parent_name,student_names)),
        'student_names',children,
        'billing_month',jsonb_build_array(jsonb_build_array(billing_month,billing_month)),
        'gross_amount',jsonb_build_array(jsonb_build_array(gross_amount::text,'S$'||gross_amount::text)),
        'package_applied',jsonb_build_array(jsonb_build_array(package_applied::text,'S$'||package_applied::text)),
        'credit_applied',jsonb_build_array(jsonb_build_array(credit_applied::text,'S$'||credit_applied::text)),
        'net_amount',jsonb_build_array(jsonb_build_array(net_amount::text,'S$'||net_amount::text)),
        'due_date',jsonb_build_array(jsonb_build_array(due_date,due_date)),
        'status',jsonb_build_array(jsonb_build_array(tag,tag)))) AS item
    FROM hydrated
  ), amounts AS (
    SELECT jsonb_build_object(
      'total',jsonb_build_object('amount',coalesce(sum(net_amount),0),'invoices',count(*)),
      'overdue',jsonb_build_object('amount',coalesce(sum(net_amount) FILTER (WHERE tag='Overdue'),0),
        'invoices',count(*) FILTER (WHERE tag='Overdue')),
      'claimed',jsonb_build_object('amount',coalesce(sum(net_amount) FILTER (WHERE tag='Claimed'),0),
        'invoices',count(*) FILTER (WHERE tag='Claimed'))) AS summary
    FROM searched WHERE status='outstanding'
  )
  SELECT admin_tables.page(p_query,p_column,jsonb_agg(item),(SELECT count(*) FROM scoped))
    || jsonb_build_object('summary',(SELECT summary FROM amounts)) INTO result FROM projected;
  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.invoice_table(jsonb,text) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.invoice_table(jsonb,text) TO authenticated;

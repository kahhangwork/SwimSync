DO $patch$
DECLARE
  target regprocedure;
  body text;
  fragment text;
  replacement text;
BEGIN
  FOR target,fragment,replacement IN VALUES
    ('admin_tables.page(jsonb,text,jsonb,bigint)'::regprocedure,
      $old$SELECT payload,row_number() OVER (ORDER BY priority ASC NULLS LAST,$old$,
      $new$SELECT payload,row_number() OVER (ORDER BY$new$),
    ('admin_tables.page(jsonb,text,jsonb,bigint)'::regprocedure,
      $old$(r->>'priority')::integer AS priority,(r->>'secondary')::numeric AS secondary,$old$,
      $new$(r->>'secondary')::numeric AS secondary,$new$),
    ('public.package_purchase_table(jsonb,text,text,boolean)'::regprocedure,
      $old$'priority',CASE WHEN p_panel='pending' THEN (panel='superseded')::int END,
      'secondary',CASE WHEN p_panel='held' AND sort_key='parent_name'
        THEN -dense_rank() OVER (ORDER BY status,requested_at DESC) END,
      'sort',CASE sort_key$old$,
      $new$'sort',CASE sort_key$new$)
  LOOP
    body := pg_get_functiondef(target);
    IF array_length(string_to_array(body,fragment),1) IS DISTINCT FROM 2 THEN
      RAISE EXCEPTION 'Unexpected sort in %',target;
    END IF;
    EXECUTE replace(body,fragment,replacement);
  END LOOP;
END
$patch$;

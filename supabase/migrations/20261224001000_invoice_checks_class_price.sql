CREATE OR REPLACE FUNCTION public.create_invoice_with_items(p_parent_id uuid, p_tenant_id uuid, p_billing_month text, p_items jsonb)
 RETURNS TABLE(invoice_id uuid, credit_applied numeric, balance_adjustment numeric, net_amount numeric, due_date date)
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_invoice_id UUID;
  v_gross      NUMERIC(10, 2);
  v_expected   INT;
  v_inserted   INT;
BEGIN
  SELECT count(*), COALESCE(sum(x.amount), 0)
    INTO v_expected, v_gross
    FROM jsonb_to_recordset(p_items) AS x(amount NUMERIC(10, 2));

  IF v_expected = 0 THEN
    RAISE EXCEPTION 'create_invoice_with_items: an invoice needs at least one line item';
  END IF;

  PERFORM 1 FROM classes c
   WHERE c.id IN (SELECT x.price_class_id FROM jsonb_to_recordset(p_items) AS x(price_class_id UUID))
   ORDER BY c.id
     FOR SHARE;

  IF EXISTS (
    SELECT 1
      FROM jsonb_to_recordset(p_items) AS x(price_class_id UUID, session_date DATE, amount NUMERIC(10, 2))
     WHERE x.price_class_id IS NOT NULL
       AND (SELECT r.price_per_lesson FROM class_rate_on(x.price_class_id, x.session_date) r)
             IS DISTINCT FROM x.amount
  ) THEN
    RAISE EXCEPTION 'a class price changed after this invoice was worked out' USING ERRCODE = 'PR001';
  END IF;

  INSERT INTO invoices (parent_id, tenant_id, billing_month, gross_amount, package_applied,
                        credit_applied, net_amount, status)
  VALUES (p_parent_id, p_tenant_id, p_billing_month, v_gross, 0, 0, v_gross,
          CASE WHEN v_gross = 0 THEN 'paid'::invoice_status ELSE 'outstanding'::invoice_status END)
  RETURNING id INTO v_invoice_id;

  INSERT INTO invoice_items (invoice_id, student_id, lesson_session_id, attendance_status,
                             amount, class_title, session_date, student_name)
  SELECT v_invoice_id, x.student_id, x.lesson_session_id, x.attendance_status,
         x.amount, x.class_title, x.session_date, x.student_name
    FROM jsonb_to_recordset(p_items) AS x(
      student_id        UUID,
      lesson_session_id UUID,
      attendance_status attendance_status,
      amount            NUMERIC(10, 2),
      class_title       TEXT,
      session_date      DATE,
      student_name      TEXT
    );
  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  IF v_inserted <> v_expected THEN
    RAISE EXCEPTION 'create_invoice_with_items: % of % line items written', v_inserted, v_expected;
  END IF;

  PERFORM apply_credit_to_invoice(v_invoice_id);

  RETURN QUERY
    SELECT i.id, i.credit_applied, i.balance_adjustment, i.net_amount, i.due_date
      FROM invoices i
     WHERE i.id = v_invoice_id;
END;
$function$;

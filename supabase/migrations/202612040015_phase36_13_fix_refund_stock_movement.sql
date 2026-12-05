-- Etapa 36.13: Corrige INSERT em stock_movements dentro de process_sale_refund (remove coluna inexistente company_id)

CREATE OR REPLACE FUNCTION public.process_sale_refund(_sale_id uuid, _reason text, _manager_pin text, _items jsonb DEFAULT NULL::jsonb, _return_to_stock boolean DEFAULT true, _idempotency_key uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _comp uuid := public.auth_company_id();
  _uid uuid := auth.uid();
  _real_pin text;
  _sale record;
  _existing record;
  _refund_id uuid;
  _refund_total numeric(12,2) := 0;
  _refund_type text;
  _remaining_items numeric;
  si record;
  req_item record;
  qty_to_refund numeric;
  item_unit_price numeric(12,2);
  item_subtotal numeric(12,2);
BEGIN
  IF _uid IS NULL OR _comp IS NULL THEN RAISE EXCEPTION 'Não autenticado.'; END IF;
  IF trim(COALESCE(_reason, '')) = '' THEN RAISE EXCEPTION 'O motivo do cancelamento/estorno é obrigatório.'; END IF;

  SELECT manager_pin INTO _real_pin FROM public.companies WHERE id = _comp;
  IF _real_pin IS NULL OR trim(COALESCE(_manager_pin, '')) <> _real_pin THEN
    INSERT INTO public.security_logs (user_id, company_id, event_type, details)
    VALUES (_uid, _comp, 'INVALID_MANAGER_PIN', 'Tentativa de estorno com PIN de gerente incorreto na venda: ' || COALESCE(_sale_id::text, 'null'));
    RAISE EXCEPTION 'PIN do gerente inválido. Autorização negada.';
  END IF;

  IF _idempotency_key IS NOT NULL THEN
    SELECT id, refunded_amount, refund_type INTO _existing
    FROM public.sale_refunds
    WHERE company_id = _comp AND idempotency_key = _idempotency_key LIMIT 1;

    IF _existing.id IS NOT NULL THEN
      RETURN jsonb_build_object('refund_id', _existing.id, 'refunded_amount', _existing.refunded_amount, 'type', _existing.refund_type);
    END IF;
  END IF;

  PERFORM public.check_rate_limit('process_sale_refund', 15, 60);

  SELECT * INTO _sale FROM public.sales
  WHERE id = _sale_id AND company_id = _comp FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'Venda não encontrada ou pertence a outra empresa.'; END IF;
  IF _sale.status IN ('cancelled', 'cancelada') THEN RAISE EXCEPTION 'Esta venda já foi totalmente cancelada.'; END IF;

  INSERT INTO public.sale_refunds (
    company_id, sale_id, operator_id, authorized_by_role,
    refund_type, refunded_amount, refund_reason, idempotency_key
  )
  VALUES (_comp, _sale_id, _uid, 'gerente', 'parcial', 0, trim(_reason), _idempotency_key)
  RETURNING id INTO _refund_id;

  PERFORM set_config('nexa.stock_ledger_authorized', 'true', true);

  IF _items IS NULL OR jsonb_array_length(_items) = 0 THEN
    FOR si IN SELECT * FROM public.sale_items WHERE sale_id = _sale_id FOR UPDATE LOOP
      qty_to_refund := si.quantity - COALESCE(si.refunded_qty, 0);
      IF qty_to_refund > 0 THEN
        item_unit_price := COALESCE(si.unit_price, si.price, 0);
        item_subtotal := ROUND(item_unit_price * qty_to_refund, 2);
        _refund_total := ROUND(_refund_total + item_subtotal, 2);

        UPDATE public.sale_items SET refunded_qty = COALESCE(refunded_qty, 0) + qty_to_refund WHERE id = si.id;

        INSERT INTO public.sale_refund_items (refund_id, sale_item_id, product_id, quantity, unit_price, subtotal, returned_to_stock)
        VALUES (_refund_id, si.id, si.product_id, qty_to_refund, item_unit_price, item_subtotal, _return_to_stock);

        IF _return_to_stock THEN
          UPDATE public.products SET stock = COALESCE(stock, 0) + qty_to_refund, updated_at = now()
          WHERE id = si.product_id AND company_id = _comp;

          INSERT INTO public.stock_movements (product_id, kind, quantity, sale_id, reason)
          VALUES (_comp, si.product_id, _uid, 'cancelamento', qty_to_refund, _sale_id, 'Estorno integral: ' || trim(_reason));
        END IF;
      END IF;
    END LOOP;
  ELSE
    FOR req_item IN
      SELECT (elem->>'sale_item_id')::uuid AS item_id, SUM((elem->>'quantity')::numeric) AS qty
      FROM jsonb_array_elements(_items) AS elem
      GROUP BY (elem->>'sale_item_id')::uuid
    LOOP
      SELECT * INTO si FROM public.sale_items WHERE id = req_item.item_id AND sale_id = _sale_id FOR UPDATE;
      IF NOT FOUND THEN RAISE EXCEPTION 'Item da venda não encontrado.'; END IF;
      IF req_item.qty <= 0 OR (COALESCE(si.refunded_qty, 0) + req_item.qty) > si.quantity THEN
        RAISE EXCEPTION 'Quantidade de estorno inválida ou maior que o saldo disponível do item.';
      END IF;

      item_unit_price := COALESCE(si.unit_price, si.price, 0);
      item_subtotal := ROUND(item_unit_price * req_item.qty, 2);
      _refund_total := ROUND(_refund_total + item_subtotal, 2);

      UPDATE public.sale_items SET refunded_qty = COALESCE(refunded_qty, 0) + req_item.qty WHERE id = si.id;

      INSERT INTO public.sale_refund_items (refund_id, sale_item_id, product_id, quantity, unit_price, subtotal, returned_to_stock)
      VALUES (_refund_id, si.id, si.product_id, req_item.qty, item_unit_price, item_subtotal, _return_to_stock);

      IF _return_to_stock THEN
        UPDATE public.products SET stock = COALESCE(stock, 0) + req_item.qty, updated_at = now()
        WHERE id = si.product_id AND company_id = _comp;

        INSERT INTO public.stock_movements (product_id, kind, quantity, sale_id, reason)
        VALUES (si.product_id, 'cancelamento', req_item.qty, _sale_id, 'Estorno parcial: ' || trim(_reason));
      END IF;
    END LOOP;
  END IF;

  IF _refund_total <= 0 THEN RAISE EXCEPTION 'Nenhum saldo disponível para estorno nesta venda.'; END IF;

  SELECT COALESCE(SUM(quantity - COALESCE(refunded_qty, 0)), 0) INTO _remaining_items
  FROM public.sale_items WHERE sale_id = _sale_id;

  _refund_type := CASE WHEN _remaining_items = 0 THEN 'integral' ELSE 'parcial' END;

  UPDATE public.sale_refunds
  SET refund_type = _refund_type, refunded_amount = _refund_total
  WHERE id = _refund_id;

  UPDATE public.sales
  SET status = CASE WHEN _remaining_items = 0 THEN 'cancelled' ELSE 'parcialmente_cancelada' END
  WHERE id = _sale_id;

  INSERT INTO public.audit_logs (company_id, user_id, entity_type, entity_id, action, new_data, details)
  VALUES (
    _comp, _uid, 'sale', _sale_id, 'SALE_REFUND_' || upper(_refund_type),
    jsonb_build_object('refund_id', _refund_id, 'type', _refund_type, 'amount', _refund_total, 'return_to_stock', _return_to_stock),
    format('Estorno %s de R$ %s na venda #%s. Motivo: %s', _refund_type, _refund_total, _sale.number, trim(_reason))
  );

  RETURN jsonb_build_object('refund_id', _refund_id, 'refunded_amount', _refund_total, 'type', _refund_type);
END;
$function$;

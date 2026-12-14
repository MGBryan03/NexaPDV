-- =============================================================================
-- FASE 39.9/39.11 — Correções achadas pela concorrência real e pelo
-- desempenho medido (Unidade 3, 14/12/2026)
-- =============================================================================
-- 1) BUG (39.9): dois cancelamentos SIMULTÂNEOS da mesma venda com a
--    MESMA chave de idempotência: o perdedor da corrida recebia
--    "Esta venda já foi totalmente cancelada." em vez do replay
--    idempotente. O re-check de idempotência após o lock da venda já
--    existia, mas ficava DEPOIS do check de status — quem esperava no
--    FOR UPDATE acordava, via status 'cancelada' e levantava erro antes
--    de re-checar a chave. O efeito sempre foi único (estoque/reembolso
--    uma vez só); o erro é que quebra o retry após resposta perdida.
--    Correção mínima: repetir o re-check logo após o lock, antes do
--    status. O bloco posterior permanece (inalcançável quando a chave
--    existe, no-op quando não existe).
--    Reproduzido em PostgreSQL real com conexões paralelas
--    (scripts/phase39-real-pg-concurrency.mjs): 5/5 repetições com a
--    mesma chave falhavam antes; o replay sequencial sempre funcionou.
--
-- 2) DESEMPENHO (39.11): vw_product_availability calcula in_transit_stock
--    com LATERAL sobre purchase_order_items por produto, sem índice por
--    product_id. Com 50k produtos o relatório mensal (indicadores, que
--    agrega a valoração de estoque) mediu p95 4,92s no PostgreSQL real
--    isolado (meta 5s) e 5,94s no PGlite/WASM. Índice composto para o
--    lateral virar index scan.
-- =============================================================================

DO $patch$
DECLARE
  _def text;
  _marker constant text := '  IF _sale.status IN (''cancelled'', ''cancelada'') THEN';
  _recheck constant text := $recheck$
  -- Fase 39.9: re-check de idempotência logo após o lock da venda e
  -- ANTES do status: cancelamento concorrente com a mesma chave retorna
  -- o replay idempotente, não "já foi totalmente cancelada".
  IF _idempotency_key IS NOT NULL THEN
    SELECT id, request_hash INTO _existing
    FROM public.sale_refunds
    WHERE company_id = _comp AND idempotency_key = _idempotency_key
    LIMIT 1;
    IF _existing.id IS NOT NULL THEN
      IF _existing.request_hash IS NOT NULL AND _existing.request_hash <> _hash THEN
        RAISE EXCEPTION 'Chave de reversão reutilizada com dados diferentes.';
      END IF;
      RETURN public.sale_reversal_result(_existing.id, true);
    END IF;
  END IF;

$recheck$;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO _def
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.proname = 'reverse_sale_tx';

  IF _def IS NULL THEN
    RAISE EXCEPTION 'Fase 39.9: reverse_sale_tx não encontrada para aplicar a correção.';
  END IF;
  IF position('Fase 39.9: re-check de idempotência' IN _def) > 0 THEN
    RETURN; -- já aplicado (migration reexecutada em ambiente de teste)
  END IF;
  IF position(_marker IN _def) = 0 THEN
    RAISE EXCEPTION 'Fase 39.9: marcador de status não encontrado em reverse_sale_tx; correção não aplicada.';
  END IF;

  EXECUTE replace(_def, _marker, _recheck || _marker);
END;
$patch$;

CREATE INDEX IF NOT EXISTS idx_purchase_order_items_product_company
  ON public.purchase_order_items (product_id, company_id)
  INCLUDE (purchase_order_id, quantity, received_quantity);

-- ============================================================================
-- FASE 38.5 — PEDIDOS EXTERNOS E WHITE LABEL (38.9 + 38.10 + 38.11)
-- ----------------------------------------------------------------------------
-- Diagnóstico corrigido (auditoria Fase 38, frente compras/pedidos):
-- * 38.10: a idempotência externa era SELECT da chave -> RPC do pedido ->
--   INSERT da chave com erro ignorado, em 3 operações separadas. Falha entre
--   a RPC e o INSERT fazia o retry receber 422 genérico sem o resultado
--   anterior; a mesma chave concorrente com external_order_id diferente
--   criava 2 pedidos e baixava/reservava estoque 2x; a rotação da API key
--   mudava a identidade da integração (`key:<id da chave>`) e duplicava o
--   pedido reenviado. Agora chave + hash canônico + resultado são gravados
--   NA MESMA TRANSAÇÃO do pedido (placeholder inserido no início, resposta
--   gravada antes do commit; advisory lock serializa chave e pedido
--   externo concorrentes), reenvio retorna o resultado anterior, mesma
--   chave com payload diferente é rejeitada (IDEMPOTENCY_CONFLICT) e a
--   identidade da integração é estável na rotação (api_keys.integration_id,
--   herdado via rotated_from_id; a raiz da cadeia preserva o provedor
--   legado `key:<id>` dos pedidos já registrados).
-- * 38.9: o ERP é a fonte oficial de estoque e preço. `unit_price` do
--   chamador NÃO manda: o preço do item é a regra do canal no ERP
--   (product_external_mappings.channel_price -> products.online_price ->
--   products.price) e divergência do preço declarado é rejeitada
--   explicitamente (PRICE_DIVERGENCE). `sync_online=false` é respeitado na
--   listagem, no pedido e no outbox de produto. Conexão de integração
--   desativada bloqueia a API de verdade (edge function). DECISÃO sobre
--   POST /v1/stock/sync (recomendação da auditoria): a escrita absoluta
--   externa NÃO é removida, mas vira AJUSTE AUDITADO COM CAS obrigatório
--   (adjust_stock_external_tx: expected_revision obrigatório e conferido
--   sob lock, motivo obrigatório, movimentação `adjustment` no ledger com
--   a integração de origem; revisão defasada/forjada é rejeitada).
-- * 38.11: as 4 dimensões ganham CHECK e máquina de estados com
--   compensações (transition_omnichannel_order_tx reescrita; confirmar NÃO
--   declara pago; concluir exige pago + baixado; cancelar após despacho é
--   proibido — vira devolução). Cancelamento parcial é completo pelo
--   núcleo: libera reserva/baixa conforme o estado, recalcula total,
--   rejeita item inválido com erro (nada é ignorado em silêncio), gera
--   estorno financeiro pendente de evidência e não duplica em retry com
--   chave de idempotência. Histórico e outbox registram as 4 dimensões.
-- * Pagamento online honesto (mesma regra do Pix estático da unidade 3):
--   `payment_status='paid'` declaratório do corpo NÃO nasce confirmado.
--   Pago exige evidência registrada (provedor + referência + valor
--   conferido com o total do ERP) na criação ou em
--   confirm_omnichannel_payment_tx; o operador do ERP pode confirmar
--   manualmente (fonte `manual_registered`, auditada). A venda online paga
--   gera lançamento financeiro no canal online (financial_entries
--   source='omnichannel_order', paid=true, sem conta de caixa físico —
--   nunca dinheiro na gaveta; 38.20: vendas online líquidas R$ 100 e
--   saldo caixa+banco R$ 1.050).
-- * DECISÃO sobre segment_orders (recomendação da auditoria): é comanda
--   operacional do segmento (marmita/cozinha/produção), FORA do motor
--   comercial — não movimenta estoque, pagamento nem entrega do núcleo e
--   não entra no modelo de 4 dimensões. Recebe a validação mínima: CHECK
--   de status, máquina de transições no banco (trigger) e filtro de
--   tenant no serviço.
--
-- Nada aqui desativa o guard de estoque nem enfraquece a fase 37: escrita
-- direta autenticada nas dimensões do pedido é bloqueada por trigger e as
-- policies omnichannel viram somente leitura para `authenticated` (a
-- operação passa pelas RPCs com permissão validada no banco).
-- ============================================================================

-- 1. Identidade estável da integração (38.10) --------------------------------
-- integration_id é a identidade da INTEGRAÇÃO, não da credencial: nasce com
-- a chave e é herdado na rotação. Backfill: raiz da cadeia rotated_from_id,
-- para o provedor legado `key:<id da raiz>` continuar casando com os
-- pedidos/chaves já registrados.
ALTER TABLE public.api_keys
  ADD COLUMN IF NOT EXISTS integration_id uuid NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS integration_connection_id uuid
    REFERENCES public.integration_connections(id) ON DELETE SET NULL;

COMMENT ON COLUMN public.api_keys.integration_id IS
  'Identidade estável da integração (38.10): herdada na rotação da chave; o provedor do pedido é key:<integration_id>. Rotacionar a credencial não duplica pedidos.';
COMMENT ON COLUMN public.api_keys.integration_connection_id IS
  'Conexão de integração vinculada (38.9): se desativada, a API rejeita as requisições desta chave. Sem vínculo, vale a conexão ecommerce_generic da empresa.';

SET LOCAL session_replication_role = replica;
WITH RECURSIVE chain AS (
  SELECT id, id AS root_id, rotated_from_id
  FROM public.api_keys
  WHERE rotated_from_id IS NULL
  UNION ALL
  SELECT k.id, c.root_id, k.rotated_from_id
  FROM public.api_keys k
  JOIN chain c ON k.rotated_from_id = c.id
)
UPDATE public.api_keys k
SET integration_id = c.root_id
FROM chain c
WHERE k.id = c.id AND k.integration_id IS DISTINCT FROM c.root_id;

-- Pedidos/chaves/mappings gravados sob o id de uma chave já rotacionada são
-- remapeados para a identidade estável. Linhas que colidiriam com um
-- registro já existente na identidade estável (duplicidade criada pelo bug
-- antigo) são preservadas como estão para saneamento manual — a migration
-- não apaga nem funde histórico silenciosamente.
UPDATE public.omnichannel_orders o
SET integration_provider = 'key:' || k.integration_id::text
FROM public.api_keys k
WHERE o.company_id = k.company_id
  AND o.integration_provider = 'key:' || k.id::text
  AND k.integration_id <> k.id
  AND NOT EXISTS (
    SELECT 1 FROM public.omnichannel_orders o2
    WHERE o2.company_id = o.company_id
      AND o2.integration_provider = 'key:' || k.integration_id::text
      AND o2.external_order_id = o.external_order_id
  );

UPDATE public.api_idempotency_keys i
SET integration_provider = 'key:' || k.integration_id::text
FROM public.api_keys k
WHERE i.company_id = k.company_id
  AND i.integration_provider = 'key:' || k.id::text
  AND k.integration_id <> k.id
  AND NOT EXISTS (
    SELECT 1 FROM public.api_idempotency_keys i2
    WHERE i2.company_id = i.company_id
      AND i2.integration_provider = 'key:' || k.integration_id::text
      AND i2.idempotency_key = i.idempotency_key
  );

UPDATE public.product_external_mappings m
SET integration_provider = 'key:' || k.integration_id::text
FROM public.api_keys k
WHERE m.company_id = k.company_id
  AND m.integration_provider = 'key:' || k.id::text
  AND k.integration_id <> k.id
  AND NOT EXISTS (
    SELECT 1 FROM public.product_external_mappings m2
    WHERE m2.company_id = m.company_id
      AND m2.integration_provider = 'key:' || k.integration_id::text
      AND m2.external_product_id = m.external_product_id
  );

SET LOCAL session_replication_role = DEFAULT;
-- Rotação preserva identidade e vínculo de conexão.
CREATE OR REPLACE FUNCTION public.rotate_api_key_tx(
  p_company_id uuid,
  p_old_key_id uuid,
  p_new_key_hash text,
  p_new_key_prefix text,
  p_expires_at timestamptz DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_old record;
  v_new_id uuid;
BEGIN
  SELECT * INTO v_old
  FROM public.api_keys
  WHERE id = p_old_key_id
    AND company_id = p_company_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'API_KEY_NOT_FOUND';
  END IF;

  UPDATE public.api_keys
  SET active = false,
      revoked_at = now(),
      revoked_reason = 'rotated'
  WHERE id = p_old_key_id;

  INSERT INTO public.api_keys (
    company_id, name, key_hash, key_prefix, scopes, active,
    expires_at, rate_limit_per_min, rotated_from_id,
    integration_id, integration_connection_id
  )
  VALUES (
    p_company_id,
    v_old.name,
    p_new_key_hash,
    p_new_key_prefix,
    v_old.scopes,
    true,
    COALESCE(p_expires_at, v_old.expires_at),
    v_old.rate_limit_per_min,
    p_old_key_id,
    v_old.integration_id,
    v_old.integration_connection_id
  )
  RETURNING id INTO v_new_id;

  RETURN jsonb_build_object(
    'ok', true,
    'old_key_id', p_old_key_id,
    'new_key_id', v_new_id,
    'integration_id', v_old.integration_id,
    'name', v_old.name,
    'scopes', v_old.scopes,
    'rate_limit_per_min', v_old.rate_limit_per_min
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.rotate_api_key_tx(uuid, uuid, text, text, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rotate_api_key_tx(uuid, uuid, text, text, timestamptz) FROM anon;
REVOKE ALL ON FUNCTION public.rotate_api_key_tx(uuid, uuid, text, text, timestamptz) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.rotate_api_key_tx(uuid, uuid, text, text, timestamptz) TO service_role;

-- 2. Pedido: pagamento com evidência, valores e hash --------------------------
ALTER TABLE public.omnichannel_orders
  ADD COLUMN IF NOT EXISTS paid_amount numeric(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS refunded_amount numeric(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS refund_pending_amount numeric(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS payment_evidence jsonb,
  ADD COLUMN IF NOT EXISTS payment_confirmed_at timestamptz,
  ADD COLUMN IF NOT EXISTS payment_confirmation_source text,
  ADD COLUMN IF NOT EXISTS request_hash text;

COMMENT ON COLUMN public.omnichannel_orders.paid_amount IS
  'Valor efetivamente confirmado como pago (38.11), com evidência ou confirmação manual auditada. Nunca nasce de declaração do corpo sem evidência.';
COMMENT ON COLUMN public.omnichannel_orders.refund_pending_amount IS
  'Estorno devido ao cliente ainda sem evidência de devolução do provedor (38.11): lançamento financeiro correspondente nasce paid=false.';
COMMENT ON COLUMN public.omnichannel_orders.payment_evidence IS
  'Evidência do pagamento (38.10/38.11): provider, reference (txid/NSU/id da transação), amount, method. Sem evidência não há payment_status=paid.';
COMMENT ON COLUMN public.omnichannel_orders.payment_confirmation_source IS
  'integration_evidence (evidência do provedor enviada pela integração) | manual_registered (operador do ERP confirmou o recebimento) | provider_webhook.';
COMMENT ON COLUMN public.omnichannel_orders.request_hash IS
  'Hash canônico do payload de criação (38.10): reenvio do mesmo external_order_id com dados diferentes é rejeitado mesmo após expirar a chave de idempotência.';

-- Custo histórico do item online (CMV do canal; alteração de custo atual
-- não reescreve o resultado da venda — 38.8/38.20).
ALTER TABLE public.omnichannel_order_items
  ADD COLUMN IF NOT EXISTS cost_price numeric(14,4);

COMMENT ON COLUMN public.omnichannel_order_items.cost_price IS
  'Snapshot do custo médio vigente na criação do pedido (38.8): base do CMV do canal online.';

-- Histórico por dimensão (38.11).
ALTER TABLE public.omnichannel_order_history
  ADD COLUMN IF NOT EXISTS dimension text NOT NULL DEFAULT 'order',
  ADD COLUMN IF NOT EXISTS previous_dimensions jsonb,
  ADD COLUMN IF NOT EXISTS new_dimensions jsonb;

COMMENT ON COLUMN public.omnichannel_order_history.new_dimensions IS
  'As 4 dimensões após o evento (order/payment/stock/delivery): mudança de pagamento, estoque ou entrega também é auditável (38.11).';

-- Lançamento financeiro do canal online (38.11): título/recebimento do
-- pedido, nunca dinheiro na gaveta (sem cash_session, sem bank_account de
-- caixa físico; a conciliação bancária é da unidade 38.16).
ALTER TABLE public.financial_entries
  ADD COLUMN IF NOT EXISTS omnichannel_order_id uuid
    REFERENCES public.omnichannel_orders(id) ON DELETE SET NULL;

COMMENT ON COLUMN public.financial_entries.omnichannel_order_id IS
  'Pedido omnichannel de origem (38.11): source=omnichannel_order é o recebimento da venda online paga; source=omnichannel_refund é o estorno devido (paid=false até haver evidência).';

CREATE UNIQUE INDEX IF NOT EXISTS uq_financial_entries_omnichannel_order
  ON public.financial_entries (omnichannel_order_id)
  WHERE source = 'omnichannel_order' AND omnichannel_order_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_financial_entries_omnichannel_refund
  ON public.financial_entries (omnichannel_order_id, document_number)
  WHERE source = 'omnichannel_refund' AND omnichannel_order_id IS NOT NULL;

-- 3. Vocabulários oficiais + CHECKs (NOT VALID p/ histórico) -------------------
-- Pedido: received | awaiting_payment (legado derivado: recebido aguardando
-- pagamento) | confirmed | preparing | ready | out_for_delivery |
-- completed | cancelled | refunded (legado: cancelado com estorno total).
-- Pagamento: pending | authorized | paid | partially_refunded | refunded |
-- failed. Estoque: none | reserved | committed (confirmado em separação,
-- ainda reservado no físico) | deducted | partially_returned | returned |
-- released. Entrega: pending | packing | ready | dispatched | delivered |
-- returned | cancelled.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'omnichannel_orders_order_status_chk') THEN
    ALTER TABLE public.omnichannel_orders
      ADD CONSTRAINT omnichannel_orders_order_status_chk
      CHECK (order_status IN ('received', 'awaiting_payment', 'confirmed', 'preparing',
                              'ready', 'out_for_delivery', 'completed', 'cancelled', 'refunded'))
      NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'omnichannel_orders_payment_status_chk') THEN
    ALTER TABLE public.omnichannel_orders
      ADD CONSTRAINT omnichannel_orders_payment_status_chk
      CHECK (payment_status IN ('pending', 'authorized', 'paid',
                                'partially_refunded', 'refunded', 'failed'))
      NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'omnichannel_orders_stock_status_chk') THEN
    ALTER TABLE public.omnichannel_orders
      ADD CONSTRAINT omnichannel_orders_stock_status_chk
      CHECK (stock_status IN ('none', 'reserved', 'committed', 'deducted',
                              'partially_returned', 'returned', 'released'))
      NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'omnichannel_orders_delivery_status_chk') THEN
    ALTER TABLE public.omnichannel_orders
      ADD CONSTRAINT omnichannel_orders_delivery_status_chk
      CHECK (delivery_status IN ('pending', 'packing', 'ready', 'dispatched',
                                 'delivered', 'returned', 'cancelled'))
      NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'omnichannel_orders_amounts_chk') THEN
    ALTER TABLE public.omnichannel_orders
      ADD CONSTRAINT omnichannel_orders_amounts_chk
      CHECK (subtotal >= 0 AND discount_amount >= 0 AND shipping_amount >= 0
             AND total_amount >= 0 AND paid_amount >= 0
             AND refunded_amount >= 0 AND refund_pending_amount >= 0
             AND refunded_amount + refund_pending_amount <= paid_amount + 0.01)
      NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'omnichannel_order_items_cancelled_chk') THEN
    ALTER TABLE public.omnichannel_order_items
      ADD CONSTRAINT omnichannel_order_items_cancelled_chk
      CHECK (cancelled_quantity >= 0 AND cancelled_quantity <= quantity
             AND unit_price >= 0 AND discount_amount >= 0 AND total_price >= 0)
      NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'stock_reservations_status_chk') THEN
    ALTER TABLE public.stock_reservations
      ADD CONSTRAINT stock_reservations_status_chk
      CHECK (status IN ('reserved', 'confirmed', 'released', 'expired'))
      NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'segment_orders_status_chk') THEN
    ALTER TABLE public.segment_orders
      ADD CONSTRAINT segment_orders_status_chk
      CHECK (status IN ('pending', 'preparing', 'ready',
                        'out_for_delivery', 'completed', 'cancelled'))
      NOT VALID;
  END IF;
END $$;

COMMENT ON COLUMN public.omnichannel_orders.order_status IS
  'Dimensão PEDIDO (38.11): received | awaiting_payment | confirmed | preparing | ready | out_for_delivery | completed | cancelled | refunded. Transições só pela máquina de estados da RPC.';
COMMENT ON COLUMN public.omnichannel_orders.payment_status IS
  'Dimensão PAGAMENTO (38.11): pending | authorized | paid | partially_refunded | refunded | failed. Paid exige evidência ou confirmação manual auditada.';
COMMENT ON COLUMN public.omnichannel_orders.stock_status IS
  'Dimensão ESTOQUE (38.11): none | reserved | committed | deducted | partially_returned | returned | released.';
COMMENT ON COLUMN public.omnichannel_orders.delivery_status IS
  'Dimensão ENTREGA (38.11): pending | packing | ready | dispatched | delivered | returned | cancelled.';
COMMENT ON TABLE public.segment_orders IS
  'Comanda operacional do segmento (marmita/cozinha/produção), fora do motor comercial (38.11): não movimenta estoque/pagamento do núcleo; status único com máquina de transições mínima.';

-- 4. RLS: operação omnichannel só pelas RPCs -----------------------------------
-- Antes, `strict_company_isolation` FOR ALL deixava o frontend gravar
-- direto nas dimensões do pedido. Agora authenticated lê (tenant) e opera
-- pelas RPCs com permissão validada; chaves de idempotência e outbox não
-- são legíveis pelo frontend.
DO $$
DECLARE
  tbl text;
  pol text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'omnichannel_orders', 'omnichannel_order_items', 'omnichannel_order_history',
    'stock_reservations'
  ] LOOP
    -- Policies antigas: strict_company_isolation (fase 28) e as granulares
    -- <tabela>_insert/_update/_delete/_select (37.3), que permitiam escrita
    -- direta autenticada nas dimensões do pedido.
    FOREACH pol IN ARRAY ARRAY[
      'strict_company_isolation', tbl || '_insert', tbl || '_update',
      tbl || '_delete', tbl || '_select', 'omnichannel_tenant_select'
    ] LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol, tbl);
    END LOOP;
    EXECUTE format(
      'CREATE POLICY "omnichannel_tenant_select" ON public.%I FOR SELECT TO authenticated USING (company_id = public.current_company_id())',
      tbl
    );
  END LOOP;

  FOREACH tbl IN ARRAY ARRAY['api_idempotency_keys', 'integration_outbox_events'] LOOP
    FOREACH pol IN ARRAY ARRAY[
      'strict_company_isolation', tbl || '_insert', tbl || '_update',
      tbl || '_delete', tbl || '_select', 'omnichannel_tenant_select'
    ] LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol, tbl);
    END LOOP;
  END LOOP;
END $$;

-- Guard: dimensão/valor do pedido não muda por escrita direta (37.5).
CREATE OR REPLACE FUNCTION public.guard_omnichannel_order_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF public.is_trusted_mutation() THEN
    RETURN NEW;
  END IF;
  IF NEW.order_status IS DISTINCT FROM OLD.order_status
     OR NEW.payment_status IS DISTINCT FROM OLD.payment_status
     OR NEW.stock_status IS DISTINCT FROM OLD.stock_status
     OR NEW.delivery_status IS DISTINCT FROM OLD.delivery_status
     OR NEW.total_amount IS DISTINCT FROM OLD.total_amount
     OR NEW.paid_amount IS DISTINCT FROM OLD.paid_amount
     OR NEW.refunded_amount IS DISTINCT FROM OLD.refunded_amount
     OR NEW.refund_pending_amount IS DISTINCT FROM OLD.refund_pending_amount
     OR NEW.payment_evidence IS DISTINCT FROM OLD.payment_evidence
     OR NEW.company_id IS DISTINCT FROM OLD.company_id
     OR NEW.integration_provider IS DISTINCT FROM OLD.integration_provider
     OR NEW.external_order_id IS DISTINCT FROM OLD.external_order_id THEN
    RAISE EXCEPTION 'BLOQUEIO DE SEGURANÇA (37.5/38.11): Dimensões e valores do pedido omnichannel só mudam pelas RPCs da máquina de estados.';
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_guard_omnichannel_order_mutation ON public.omnichannel_orders;
CREATE TRIGGER trg_guard_omnichannel_order_mutation
  BEFORE UPDATE ON public.omnichannel_orders
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_omnichannel_order_mutation();

-- segment_orders: máquina mínima de transições no banco (fora do motor
-- comercial, mas sem salto livre de status).
CREATE OR REPLACE FUNCTION public.guard_segment_order_transition()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT (
      (OLD.status = 'pending' AND NEW.status IN ('preparing', 'cancelled'))
      OR (OLD.status = 'preparing' AND NEW.status IN ('ready', 'cancelled'))
      OR (OLD.status = 'ready' AND NEW.status IN ('out_for_delivery', 'completed', 'cancelled'))
      OR (OLD.status = 'out_for_delivery' AND NEW.status IN ('completed'))
    ) THEN
      RAISE EXCEPTION 'Transição de comanda inválida: % -> %.', OLD.status, NEW.status;
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_guard_segment_order_transition ON public.segment_orders;
CREATE TRIGGER trg_guard_segment_order_transition
  BEFORE UPDATE OF status ON public.segment_orders
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_segment_order_transition();

-- 5. Helpers internos ----------------------------------------------------------
-- Quem chama: service_role (edge function, empresa derivada da API key) ou
-- operador autenticado do ERP (empresa da sessão + permissão). Nunca
-- confiar em p_company_id de sessão autenticada (37.2).
CREATE OR REPLACE FUNCTION public.assert_omnichannel_actor(p_company_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF p_company_id IS NULL THEN
    RAISE EXCEPTION 'Empresa alvo (p_company_id) obrigatória.';
  END IF;
  IF auth.uid() IS NOT NULL AND NOT public.is_superadmin() THEN
    IF p_company_id IS DISTINCT FROM public.current_company_id() THEN
      RAISE EXCEPTION 'Violação de isolamento multi-tenant: p_company_id não pertence à sessão autenticada.';
    END IF;
    IF NOT (public.has_company_permission('can_sell')
            OR public.has_company_permission('can_move_stock')) THEN
      RAISE EXCEPTION 'BLOQUEIO DE SEGURANÇA (38.11): Permissão can_sell ou can_move_stock exigida para operar pedidos online.';
    END IF;
    RETURN 'erp:' || auth.uid()::text;
  END IF;
  RETURN NULL;
END;
$function$;

REVOKE ALL ON FUNCTION public.assert_omnichannel_actor(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.assert_omnichannel_actor(uuid) FROM anon;
REVOKE ALL ON FUNCTION public.assert_omnichannel_actor(uuid) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.assert_omnichannel_actor(uuid) TO service_role;

-- Dimensões atuais do pedido como jsonb (histórico/outbox/resposta).
CREATE OR REPLACE FUNCTION public.omnichannel_dimensions(p_order public.omnichannel_orders)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT jsonb_build_object(
    'order_status', p_order.order_status,
    'payment_status', p_order.payment_status,
    'stock_status', p_order.stock_status,
    'delivery_status', p_order.delivery_status
  );
$function$;

REVOKE ALL ON FUNCTION public.omnichannel_dimensions(public.omnichannel_orders) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.omnichannel_dimensions(public.omnichannel_orders) FROM anon;
GRANT EXECUTE ON FUNCTION public.omnichannel_dimensions(public.omnichannel_orders) TO authenticated;
GRANT EXECUTE ON FUNCTION public.omnichannel_dimensions(public.omnichannel_orders) TO service_role;

-- Histórico + outbox na mesma transação, com as 4 dimensões.
CREATE OR REPLACE FUNCTION public.record_omnichannel_event(
  p_order public.omnichannel_orders,
  p_previous_dimensions jsonb,
  p_event_type text,
  p_actor text,
  p_reason text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_new_dimensions jsonb := public.omnichannel_dimensions(p_order);
BEGIN
  INSERT INTO public.omnichannel_order_history (
    order_id, company_id, previous_status, new_status, actor, reason,
    dimension, previous_dimensions, new_dimensions
  ) VALUES (
    p_order.id, p_order.company_id,
    p_previous_dimensions ->> 'order_status',
    p_order.order_status,
    COALESCE(NULLIF(p_actor, ''), 'api'),
    p_reason,
    'order',
    p_previous_dimensions,
    v_new_dimensions
  );

  INSERT INTO public.integration_outbox_events (
    company_id, event_type, aggregate_type, aggregate_id, payload
  ) VALUES (
    p_order.company_id,
    p_event_type,
    'omnichannel_order',
    p_order.id,
    jsonb_build_object(
      'order_id', p_order.id,
      'order_number', p_order.order_number,
      'external_order_id', p_order.external_order_id,
      'channel', p_order.channel,
      'previous_dimensions', p_previous_dimensions,
      'dimensions', v_new_dimensions,
      'order_status', p_order.order_status,
      'payment_status', p_order.payment_status,
      'stock_status', p_order.stock_status,
      'delivery_status', p_order.delivery_status,
      'total_amount', p_order.total_amount,
      'paid_amount', p_order.paid_amount,
      'refund_pending_amount', p_order.refund_pending_amount,
      'reason', p_reason
    )
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.record_omnichannel_event(public.omnichannel_orders, jsonb, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.record_omnichannel_event(public.omnichannel_orders, jsonb, text, text, text) FROM anon;
REVOKE ALL ON FUNCTION public.record_omnichannel_event(public.omnichannel_orders, jsonb, text, text, text) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.record_omnichannel_event(public.omnichannel_orders, jsonb, text, text, text) TO service_role;

-- Resposta pública do pedido (criação/replay/transição): sempre as 4
-- dimensões, para o canal nunca inferir estado de uma dimensão só.
CREATE OR REPLACE FUNCTION public.omnichannel_order_response(p_order public.omnichannel_orders)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT jsonb_build_object(
    'ok', true,
    'order_id', p_order.id,
    'order_number', p_order.order_number,
    'external_order_id', p_order.external_order_id,
    'channel', p_order.channel,
    'order_status', p_order.order_status,
    'payment_status', p_order.payment_status,
    'stock_status', p_order.stock_status,
    'delivery_status', p_order.delivery_status,
    'subtotal', p_order.subtotal,
    'discount_amount', p_order.discount_amount,
    'shipping_amount', p_order.shipping_amount,
    'total_amount', p_order.total_amount,
    'paid_amount', p_order.paid_amount,
    'refund_pending_amount', p_order.refund_pending_amount
  );
$function$;

REVOKE ALL ON FUNCTION public.omnichannel_order_response(public.omnichannel_orders) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.omnichannel_order_response(public.omnichannel_orders) FROM anon;
GRANT EXECUTE ON FUNCTION public.omnichannel_order_response(public.omnichannel_orders) TO authenticated;
GRANT EXECUTE ON FUNCTION public.omnichannel_order_response(public.omnichannel_orders) TO service_role;

-- 6. Criação de pedido externo: idempotência NA transação (38.10) -------------
-- Assinatura antiga removida para não sobrar caminho sem idempotência/
-- evidência. Os parâmetros novos têm DEFAULT para compatibilidade de
-- chamada, mas a edge function sempre envia chave + hash canônico.
DROP FUNCTION IF EXISTS public.create_omnichannel_order_tx(
  uuid, text, text, text, jsonb, jsonb, numeric, numeric, text, text, integer, text, jsonb
);

CREATE OR REPLACE FUNCTION public.create_omnichannel_order_tx(
  p_company_id uuid,
  p_provider text,
  p_channel text,
  p_external_order_id text,
  p_customer jsonb,
  p_items jsonb,
  p_discount numeric DEFAULT 0,
  p_shipping numeric DEFAULT 0,
  p_payment_method text DEFAULT 'online'::text,
  p_payment_status text DEFAULT 'pending'::text,
  p_reserve_minutes integer DEFAULT 30,
  p_notes text DEFAULT NULL::text,
  p_metadata jsonb DEFAULT '{}'::jsonb,
  p_idempotency_key text DEFAULT NULL::text,
  p_request_hash text DEFAULT NULL::text,
  p_payment_evidence jsonb DEFAULT NULL::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_provider text := COALESCE(NULLIF(trim(p_provider), ''), 'ecommerce_whitelabel');
  v_order public.omnichannel_orders%ROWTYPE;
  v_existing public.omnichannel_orders%ROWTYPE;
  v_idem record;
  v_item jsonb;
  v_prod record;
  v_qty numeric;
  v_channel_price numeric;
  v_declared_price numeric;
  v_item_discount numeric;
  v_item_total numeric;
  v_subtotal numeric := 0;
  v_total numeric := 0;
  v_line record;
  v_paid boolean := false;
  v_evidence_amount numeric;
  v_response jsonb;
BEGIN
  PERFORM public.assert_omnichannel_actor(p_company_id);

  IF NULLIF(trim(COALESCE(p_external_order_id, '')), '') IS NULL THEN
    RAISE EXCEPTION 'EXTERNAL_ORDER_ID_REQUIRED: external_order_id obrigatório.';
  END IF;
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'INVALID_ITEMS: Pedido omnichannel deve conter ao menos um item válido.';
  END IF;
  IF COALESCE(p_discount, 0) < 0 OR COALESCE(p_shipping, 0) < 0 THEN
    RAISE EXCEPTION 'INVALID_AMOUNTS: Desconto e frete não podem ser negativos.';
  END IF;
  IF COALESCE(NULLIF(p_payment_status, ''), 'pending')
       NOT IN ('pending', 'authorized', 'paid', 'failed') THEN
    RAISE EXCEPTION 'INVALID_PAYMENT_STATUS: payment_status de criação deve ser pending, authorized, paid (com evidência) ou failed.';
  END IF;

  -- Pago só com evidência (provedor + referência + valor). Declaração do
  -- corpo sem evidência é rejeitada explicitamente, nunca nasce confirmada.
  IF p_payment_evidence IS NOT NULL
     AND jsonb_typeof(p_payment_evidence) = 'object'
     AND p_payment_evidence <> '{}'::jsonb THEN
    IF NULLIF(trim(COALESCE(p_payment_evidence ->> 'provider', '')), '') IS NULL
       OR NULLIF(trim(COALESCE(p_payment_evidence ->> 'reference', '')), '') IS NULL
       OR (p_payment_evidence ->> 'amount') IS NULL THEN
      RAISE EXCEPTION 'PAYMENT_EVIDENCE_INCOMPLETE: Evidência de pagamento exige provider, reference e amount.';
    END IF;
    v_evidence_amount := (p_payment_evidence ->> 'amount')::numeric;
    IF v_evidence_amount < 0 THEN
      RAISE EXCEPTION 'PAYMENT_EVIDENCE_INCOMPLETE: Valor da evidência não pode ser negativo.';
    END IF;
    v_paid := true;
  ELSIF p_payment_status = 'paid' THEN
    RAISE EXCEPTION 'PAYMENT_EVIDENCE_REQUIRED: payment_status=paid exige payment_evidence (provedor, referência e valor). Sem evidência o pedido nasce pendente.';
  END IF;

  PERFORM set_config('nexa.trusted_rpc', 'true', true);

  -- Serializa a mesma chave e o mesmo pedido externo: concorrência não
  -- duplica pedido, estoque nem pagamento (38.10).
  IF NULLIF(trim(COALESCE(p_idempotency_key, '')), '') IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(
      hashtextextended(p_company_id::text || '|' || v_provider || '|idem|' || p_idempotency_key, 0)
    );
  END IF;
  PERFORM pg_advisory_xact_lock(
    hashtextextended(p_company_id::text || '|' || v_provider || '|order|' || p_external_order_id, 0)
  );

  -- Replay pela chave: resultado anterior, sem reprocessar.
  IF NULLIF(trim(COALESCE(p_idempotency_key, '')), '') IS NOT NULL THEN
    SELECT * INTO v_idem
    FROM public.api_idempotency_keys
    WHERE company_id = p_company_id
      AND integration_provider = v_provider
      AND idempotency_key = p_idempotency_key
    FOR UPDATE;

    IF FOUND THEN
      IF v_idem.expires_at <= now() THEN
        -- Janela de replay encerrada (30 dias): a chave pode ser reusada,
        -- mas o external_order_id abaixo continua protegendo o pedido.
        DELETE FROM public.api_idempotency_keys WHERE id = v_idem.id;
      ELSE
        IF p_request_hash IS NOT NULL AND v_idem.request_hash IS DISTINCT FROM p_request_hash THEN
          RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT: Chave de idempotência já utilizada com payload diferente.';
        END IF;
        RETURN v_idem.response_body || jsonb_build_object('idempotent_replay', true);
      END IF;
    END IF;
  END IF;

  -- Replay pelo pedido externo (ex.: resposta perdida e chave expirada/
  -- ausente): mesmo payload retorna o pedido existente; payload diferente
  -- com o mesmo external_order_id é conflito explícito, não 422 genérico.
  SELECT * INTO v_existing
  FROM public.omnichannel_orders
  WHERE company_id = p_company_id
    AND integration_provider = v_provider
    AND external_order_id = p_external_order_id;

  IF FOUND THEN
    IF p_request_hash IS NOT NULL AND v_existing.request_hash IS NOT NULL
       AND v_existing.request_hash IS DISTINCT FROM p_request_hash THEN
      RAISE EXCEPTION 'EXTERNAL_ORDER_CONFLICT: external_order_id já registrado com dados diferentes.';
    END IF;
    v_response := public.omnichannel_order_response(v_existing)
      || jsonb_build_object('idempotent_replay', true);
    IF NULLIF(trim(COALESCE(p_idempotency_key, '')), '') IS NOT NULL THEN
      INSERT INTO public.api_idempotency_keys (
        company_id, integration_provider, idempotency_key, endpoint,
        request_hash, response_status, response_body, expires_at
      ) VALUES (
        p_company_id, v_provider, p_idempotency_key, 'POST /v1/orders',
        COALESCE(p_request_hash, ''), 201, v_response, now() + interval '30 days'
      )
      ON CONFLICT (company_id, integration_provider, idempotency_key) DO NOTHING;
    END IF;
    RETURN v_response;
  END IF;

  -- Placeholder da idempotência NA MESMA TRANSAÇÃO do pedido: se qualquer
  -- validação falhar, tudo sofre rollback e o retry corrigido funciona; se
  -- commitar, chave + hash + resultado existem junto com o pedido.
  IF NULLIF(trim(COALESCE(p_idempotency_key, '')), '') IS NOT NULL THEN
    INSERT INTO public.api_idempotency_keys (
      company_id, integration_provider, idempotency_key, endpoint,
      request_hash, response_status, response_body, expires_at
    ) VALUES (
      p_company_id, v_provider, p_idempotency_key, 'POST /v1/orders',
      COALESCE(p_request_hash, ''), 0, '{}'::jsonb, now() + interval '30 days'
    );
  END IF;

  INSERT INTO public.omnichannel_orders (
    company_id, integration_provider, channel, external_order_id,
    customer_name, customer_document, customer_phone, customer_email, delivery_address,
    discount_amount, shipping_amount, payment_method, payment_status,
    order_status, delivery_status, stock_status, notes, metadata, request_hash
  ) VALUES (
    p_company_id,
    v_provider,
    COALESCE(NULLIF(p_channel, ''), 'ecommerce'),
    p_external_order_id,
    COALESCE(NULLIF(p_customer ->> 'name', ''), 'Cliente Online'),
    p_customer ->> 'document',
    p_customer ->> 'phone',
    p_customer ->> 'email',
    COALESCE(p_customer -> 'address', '{}'::jsonb),
    COALESCE(p_discount, 0),
    COALESCE(p_shipping, 0),
    COALESCE(NULLIF(p_payment_method, ''), 'online'),
    CASE WHEN v_paid THEN 'paid'
         ELSE COALESCE(NULLIF(p_payment_status, ''), 'pending') END,
    CASE WHEN v_paid THEN 'confirmed' ELSE 'awaiting_payment' END,
    'pending',
    CASE WHEN v_paid THEN 'deducted' ELSE 'reserved' END,
    p_notes,
    COALESCE(p_metadata, '{}'::jsonb),
    p_request_hash
  )
  RETURNING * INTO v_order;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := COALESCE((v_item ->> 'quantity')::numeric, (v_item ->> 'qty')::numeric, 0);
    IF v_qty <= 0 THEN
      RAISE EXCEPTION 'INVALID_ITEM_QUANTITY: Quantidade inválida para o item %.',
        COALESCE(v_item ->> 'sku', v_item ->> 'product_id', 'desconhecido');
    END IF;

    SELECT p.id, p.name, p.sku, p.barcode, p.unit, p.price, p.online_price,
           p.cost, p.active, p.sync_online,
           m.channel_price
    INTO v_prod
    FROM public.products p
    LEFT JOIN public.product_external_mappings m
      ON m.company_id = p.company_id
     AND m.integration_provider = v_provider
     AND m.product_id = p.id
    WHERE p.company_id = p_company_id
      AND (
        (v_item ->> 'product_id' IS NOT NULL AND p.id = (v_item ->> 'product_id')::uuid)
        OR (v_item ->> 'sku' IS NOT NULL AND p.sku = v_item ->> 'sku')
        OR (v_item ->> 'barcode' IS NOT NULL AND p.barcode = v_item ->> 'barcode')
      )
    LIMIT 1;

    IF NOT FOUND OR NOT v_prod.active THEN
      RAISE EXCEPTION 'PRODUCT_NOT_FOUND: Produto não encontrado ou inativo: %.',
        COALESCE(v_item ->> 'sku', v_item ->> 'product_id');
    END IF;
    IF NOT COALESCE(v_prod.sync_online, true) THEN
      RAISE EXCEPTION 'PRODUCT_NOT_SYNCED: Produto % não está sincronizado com o canal online (sync_online=false).',
        COALESCE(v_prod.sku, v_prod.id::text);
    END IF;

    -- Preço do canal definido no ERP (38.9): mapping do canal, senão
    -- online_price, senão preço presencial. O unit_price do chamador é só
    -- conferência: divergência é rejeitada, nunca aceita em silêncio.
    v_channel_price := COALESCE(v_prod.channel_price, v_prod.online_price, v_prod.price, 0);
    v_declared_price := (v_item ->> 'unit_price')::numeric;
    IF v_declared_price IS NOT NULL AND ABS(v_declared_price - v_channel_price) > 0.005 THEN
      RAISE EXCEPTION 'PRICE_DIVERGENCE: Preço declarado % diverge do preço do canal no ERP % para o produto %. Atualize a vitrine a partir do catálogo do ERP.',
        v_declared_price, v_channel_price, COALESCE(v_prod.sku, v_prod.id::text);
    END IF;

    v_item_discount := COALESCE((v_item ->> 'discount')::numeric, 0);
    IF v_item_discount < 0 OR v_item_discount > v_qty * v_channel_price THEN
      RAISE EXCEPTION 'INVALID_ITEM_DISCOUNT: Desconto do item % fora do intervalo permitido.',
        COALESCE(v_prod.sku, v_prod.id::text);
    END IF;
    v_item_total := ROUND((v_qty * v_channel_price) - v_item_discount, 2);
    v_subtotal := v_subtotal + v_item_total;

    INSERT INTO public.omnichannel_order_items (
      order_id, company_id, product_id, sku, product_name, unit,
      quantity, unit_price, discount_amount, total_price, cost_price
    ) VALUES (
      v_order.id, p_company_id, v_prod.id, v_prod.sku, v_prod.name,
      COALESCE(v_prod.unit, 'UN'),
      v_qty, v_channel_price, v_item_discount, v_item_total, v_prod.cost
    );
  END LOOP;

  IF COALESCE(p_discount, 0) > v_subtotal + COALESCE(p_shipping, 0) THEN
    RAISE EXCEPTION 'INVALID_AMOUNTS: Desconto do pedido supera subtotal + frete.';
  END IF;
  v_total := ROUND(v_subtotal - COALESCE(p_discount, 0) + COALESCE(p_shipping, 0), 2);

  -- Valor da evidência confere com o total calculado pelo ERP.
  IF v_paid AND ABS(COALESCE(v_evidence_amount, 0) - v_total) > 0.01 THEN
    RAISE EXCEPTION 'PAYMENT_EVIDENCE_AMOUNT_MISMATCH: Valor da evidência % diverge do total do pedido % calculado pelo ERP.',
      v_evidence_amount, v_total;
  END IF;

  -- Estoque pelo núcleo, agregado e com lock ordenado: pago (com
  -- evidência) baixa; pendente reserva (compromete o disponível).
  FOR v_line IN
    SELECT product_id, SUM(quantity) AS quantity
    FROM public.omnichannel_order_items
    WHERE order_id = v_order.id
    GROUP BY product_id
    ORDER BY product_id
  LOOP
    IF v_paid THEN
      PERFORM public.apply_stock_movement_tx(
        p_company_id := p_company_id,
        p_product_id := v_line.product_id,
        p_movement_type := 'sale',
        p_quantity_delta := -v_line.quantity,
        p_reference_type := 'omnichannel_order',
        p_reference_id := v_order.id::text,
        p_idempotency_key := 'omni-sale:' || v_order.id::text || ':' || v_line.product_id::text,
        p_reason := format('Pedido Omnichannel #%s (%s)', v_order.order_number, p_external_order_id),
        p_actor_user_id := auth.uid()
      );
    ELSE
      PERFORM public.apply_stock_movement_tx(
        p_company_id := p_company_id,
        p_product_id := v_line.product_id,
        p_movement_type := 'reserve',
        p_quantity_delta := 0,
        p_reference_type := 'omnichannel_order',
        p_reference_id := v_order.id::text,
        p_idempotency_key := 'omni-reserve:' || v_order.id::text || ':' || v_line.product_id::text,
        p_reason := format('Reserva Pedido Omnichannel #%s (%s)', v_order.order_number, p_external_order_id),
        p_actor_user_id := auth.uid(),
        p_reserved_delta := v_line.quantity
      );

      INSERT INTO public.stock_reservations (
        company_id, product_id, order_id, external_reference, quantity, status, expires_at
      ) VALUES (
        p_company_id, v_line.product_id, v_order.id, p_external_order_id,
        v_line.quantity, 'reserved',
        now() + make_interval(mins => GREATEST(5, COALESCE(p_reserve_minutes, 30)))
      );
    END IF;
  END LOOP;

  UPDATE public.omnichannel_orders
  SET subtotal = v_subtotal,
      total_amount = v_total,
      paid_amount = CASE WHEN v_paid THEN v_total ELSE 0 END,
      payment_evidence = CASE WHEN v_paid THEN p_payment_evidence ELSE NULL END,
      payment_confirmed_at = CASE WHEN v_paid THEN now() ELSE NULL END,
      payment_confirmation_source = CASE WHEN v_paid THEN 'integration_evidence' ELSE NULL END,
      updated_at = now()
  WHERE id = v_order.id
  RETURNING * INTO v_order;

  -- Recebimento do canal online: título pago no financeiro, nunca gaveta.
  IF v_paid AND v_total > 0 THEN
    INSERT INTO public.financial_entries (
      company_id, kind, expense_type, category, description, party_name,
      document_number, amount, due_date, paid, paid_at, notes,
      omnichannel_order_id, source
    ) VALUES (
      p_company_id, 'income', 'variable', 'Vendas online — e-commerce',
      format('Pedido online #%s (%s)', v_order.order_number, p_external_order_id),
      v_order.customer_name,
      p_external_order_id, v_total, CURRENT_DATE, true, now(),
      format('Recebimento do canal online com evidência %s/%s (38.11); não é dinheiro do caixa físico.',
             p_payment_evidence ->> 'provider', p_payment_evidence ->> 'reference'),
      v_order.id, 'omnichannel_order'
    )
    ON CONFLICT (omnichannel_order_id) WHERE source = 'omnichannel_order' AND omnichannel_order_id IS NOT NULL
    DO NOTHING;
  END IF;

  PERFORM public.record_omnichannel_event(
    v_order, NULL, 'order.created', v_provider,
    'Pedido recebido via Nexa Connect API'
  );

  v_response := public.omnichannel_order_response(v_order);

  IF NULLIF(trim(COALESCE(p_idempotency_key, '')), '') IS NOT NULL THEN
    UPDATE public.api_idempotency_keys
    SET response_status = 201, response_body = v_response
    WHERE company_id = p_company_id
      AND integration_provider = v_provider
      AND idempotency_key = p_idempotency_key;
  END IF;

  RETURN v_response;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_omnichannel_order_tx(uuid, text, text, text, jsonb, jsonb, numeric, numeric, text, text, integer, text, jsonb, text, text, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.create_omnichannel_order_tx(uuid, text, text, text, jsonb, jsonb, numeric, numeric, text, text, integer, text, jsonb, text, text, jsonb) FROM anon;
REVOKE ALL ON FUNCTION public.create_omnichannel_order_tx(uuid, text, text, text, jsonb, jsonb, numeric, numeric, text, text, integer, text, jsonb, text, text, jsonb) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.create_omnichannel_order_tx(uuid, text, text, text, jsonb, jsonb, numeric, numeric, text, text, integer, text, jsonb, text, text, jsonb) TO service_role;

-- 7. Confirmação de pagamento com evidência (38.11) ----------------------------
-- Dois caminhos honestos, nenhum declaratório:
-- * integração (service_role via edge): evidência do provedor (provider +
--   reference + amount conferido com o total vigente do ERP);
-- * operador do ERP (autenticado com permissão): confirmação manual do
--   recebimento, registrada como manual_registered com o ator.
-- Confirmar converte reserva/comprometido em baixa pelo núcleo e gera o
-- recebimento do canal online uma única vez (índice único + replay).
CREATE OR REPLACE FUNCTION public.confirm_omnichannel_payment_tx(
  p_company_id uuid,
  p_order_id uuid,
  p_evidence jsonb,
  p_actor text DEFAULT 'api'::text,
  p_idempotency_key text DEFAULT NULL::text,
  p_request_hash text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_order public.omnichannel_orders%ROWTYPE;
  v_prev jsonb;
  v_actor text;
  v_manual boolean := false;
  v_amount numeric;
  v_line record;
  v_idem record;
  v_response jsonb;
BEGIN
  v_actor := COALESCE(public.assert_omnichannel_actor(p_company_id),
                      NULLIF(trim(COALESCE(p_actor, '')), ''), 'api');
  PERFORM set_config('nexa.trusted_rpc', 'true', true);

  PERFORM pg_advisory_xact_lock(
    hashtextextended(p_company_id::text || '|omni-order|' || p_order_id::text, 0)
  );

  SELECT * INTO v_order
  FROM public.omnichannel_orders
  WHERE id = p_order_id AND company_id = p_company_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORDER_NOT_FOUND: Pedido omnichannel não encontrado neste estabelecimento.';
  END IF;

  IF NULLIF(trim(COALESCE(p_idempotency_key, '')), '') IS NOT NULL THEN
    SELECT * INTO v_idem
    FROM public.api_idempotency_keys
    WHERE company_id = p_company_id
      AND integration_provider = v_order.integration_provider
      AND idempotency_key = p_idempotency_key
    FOR UPDATE;
    IF FOUND AND v_idem.expires_at > now() THEN
      IF p_request_hash IS NOT NULL AND v_idem.request_hash IS DISTINCT FROM p_request_hash THEN
        RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT: Chave de idempotência já utilizada com payload diferente.';
      END IF;
      RETURN v_idem.response_body || jsonb_build_object('idempotent_replay', true);
    ELSIF FOUND THEN
      DELETE FROM public.api_idempotency_keys WHERE id = v_idem.id;
    END IF;
    INSERT INTO public.api_idempotency_keys (
      company_id, integration_provider, idempotency_key, endpoint,
      request_hash, response_status, response_body, expires_at
    ) VALUES (
      p_company_id, v_order.integration_provider, p_idempotency_key,
      'POST /v1/orders/:id/payment-confirm',
      COALESCE(p_request_hash, ''), 0, '{}'::jsonb, now() + interval '30 days'
    );
  END IF;

  v_prev := public.omnichannel_dimensions(v_order);

  -- Replay pela evidência: mesma referência não contabiliza 2x; referência
  -- diferente sobre pedido já pago é conflito explícito.
  IF v_order.payment_status IN ('paid', 'partially_refunded', 'refunded') THEN
    IF p_evidence IS NOT NULL
       AND NULLIF(trim(COALESCE(p_evidence ->> 'reference', '')), '') IS NOT NULL
       AND (v_order.payment_evidence ->> 'reference') IS NOT DISTINCT FROM (p_evidence ->> 'reference') THEN
      v_response := public.omnichannel_order_response(v_order)
        || jsonb_build_object('idempotent_replay', true);
      IF NULLIF(trim(COALESCE(p_idempotency_key, '')), '') IS NOT NULL THEN
        UPDATE public.api_idempotency_keys
        SET response_status = 200, response_body = v_response
        WHERE company_id = p_company_id
          AND integration_provider = v_order.integration_provider
          AND idempotency_key = p_idempotency_key;
      END IF;
      RETURN v_response;
    END IF;
    RAISE EXCEPTION 'PAYMENT_ALREADY_CONFIRMED: Pagamento do pedido já confirmado; nova evidência exige tratamento de divergência.';
  END IF;

  IF v_order.order_status IN ('cancelled', 'refunded', 'completed') THEN
    RAISE EXCEPTION 'INVALID_TRANSITION: Pedido % não aceita confirmação de pagamento.', v_order.order_status;
  END IF;

  IF p_evidence IS NULL OR jsonb_typeof(p_evidence) <> 'object'
     OR p_evidence = '{}'::jsonb THEN
    RAISE EXCEPTION 'PAYMENT_EVIDENCE_REQUIRED: Confirmação de pagamento exige evidência (provider, reference, amount) ou confirmação manual do operador.';
  END IF;

  v_manual := COALESCE(p_evidence ->> 'source', '') = 'manual';
  IF v_manual THEN
    -- Manual só pelo operador autenticado do ERP, nunca pela API externa.
    IF auth.uid() IS NULL THEN
      RAISE EXCEPTION 'PAYMENT_EVIDENCE_REQUIRED: Confirmação manual só pode ser feita pelo operador do ERP; a integração deve enviar a evidência do provedor.';
    END IF;
    v_amount := COALESCE((p_evidence ->> 'amount')::numeric, v_order.total_amount);
  ELSE
    IF NULLIF(trim(COALESCE(p_evidence ->> 'provider', '')), '') IS NULL
       OR NULLIF(trim(COALESCE(p_evidence ->> 'reference', '')), '') IS NULL
       OR (p_evidence ->> 'amount') IS NULL THEN
      RAISE EXCEPTION 'PAYMENT_EVIDENCE_INCOMPLETE: Evidência de pagamento exige provider, reference e amount.';
    END IF;
    v_amount := (p_evidence ->> 'amount')::numeric;
  END IF;

  IF ABS(v_amount - v_order.total_amount) > 0.01 THEN
    RAISE EXCEPTION 'PAYMENT_EVIDENCE_AMOUNT_MISMATCH: Valor confirmado % diverge do total vigente do pedido %.',
      v_amount, v_order.total_amount;
  END IF;

  -- Reserva/comprometido vira baixa física pelo núcleo (disponível não
  -- muda: o físico e o reservado caem juntos).
  IF v_order.stock_status IN ('reserved', 'committed') THEN
    FOR v_line IN
      SELECT product_id, SUM(quantity - cancelled_quantity) AS quantity
      FROM public.omnichannel_order_items
      WHERE order_id = v_order.id
      GROUP BY product_id
      HAVING SUM(quantity - cancelled_quantity) > 0
      ORDER BY product_id
    LOOP
      PERFORM public.apply_stock_movement_tx(
        p_company_id := p_company_id,
        p_product_id := v_line.product_id,
        p_movement_type := 'sale',
        p_quantity_delta := -v_line.quantity,
        p_reference_type := 'omnichannel_order',
        p_reference_id := v_order.id::text,
        p_idempotency_key := 'omni-sale:' || v_order.id::text || ':' || v_line.product_id::text,
        p_reason := format('Pagamento confirmado Pedido Omnichannel #%s', v_order.order_number),
        p_actor_user_id := auth.uid(),
        p_reserved_delta := -v_line.quantity
      );
    END LOOP;

    UPDATE public.stock_reservations
    SET status = 'confirmed', resolved_at = now()
    WHERE order_id = v_order.id AND status IN ('reserved', 'confirmed');
  END IF;

  UPDATE public.omnichannel_orders
  SET payment_status = 'paid',
      paid_amount = v_order.total_amount,
      payment_evidence = p_evidence,
      payment_confirmed_at = now(),
      payment_confirmation_source = CASE WHEN v_manual THEN 'manual_registered'
                                         ELSE 'integration_evidence' END,
      order_status = CASE WHEN order_status IN ('received', 'awaiting_payment')
                          THEN 'confirmed' ELSE order_status END,
      stock_status = CASE WHEN stock_status IN ('reserved', 'committed')
                          THEN 'deducted' ELSE stock_status END,
      updated_at = now()
  WHERE id = v_order.id
  RETURNING * INTO v_order;

  IF v_order.total_amount > 0 THEN
    INSERT INTO public.financial_entries (
      company_id, kind, expense_type, category, description, party_name,
      document_number, amount, due_date, paid, paid_at, notes,
      omnichannel_order_id, source
    ) VALUES (
      p_company_id, 'income', 'variable', 'Vendas online — e-commerce',
      format('Pedido online #%s (%s)', v_order.order_number, v_order.external_order_id),
      v_order.customer_name,
      v_order.external_order_id, v_order.total_amount, CURRENT_DATE, true, now(),
      CASE WHEN v_manual
           THEN format('Recebimento do canal online confirmado manualmente pelo operador %s (38.11); não é dinheiro do caixa físico.', v_actor)
           ELSE format('Recebimento do canal online com evidência %s/%s (38.11); não é dinheiro do caixa físico.',
                       p_evidence ->> 'provider', p_evidence ->> 'reference')
      END,
      v_order.id, 'omnichannel_order'
    )
    ON CONFLICT (omnichannel_order_id) WHERE source = 'omnichannel_order' AND omnichannel_order_id IS NOT NULL
    DO NOTHING;
  END IF;

  PERFORM public.record_omnichannel_event(
    v_order, v_prev, 'order.payment_confirmed', v_actor,
    CASE WHEN v_manual THEN 'Pagamento confirmado manualmente pelo operador'
         ELSE 'Pagamento confirmado com evidência do provedor' END
  );

  v_response := public.omnichannel_order_response(v_order);

  IF NULLIF(trim(COALESCE(p_idempotency_key, '')), '') IS NOT NULL THEN
    UPDATE public.api_idempotency_keys
    SET response_status = 200, response_body = v_response
    WHERE company_id = p_company_id
      AND integration_provider = v_order.integration_provider
      AND idempotency_key = p_idempotency_key;
  END IF;

  RETURN v_response;
END;
$function$;

REVOKE ALL ON FUNCTION public.confirm_omnichannel_payment_tx(uuid, uuid, jsonb, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.confirm_omnichannel_payment_tx(uuid, uuid, jsonb, text, text, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.confirm_omnichannel_payment_tx(uuid, uuid, jsonb, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_omnichannel_payment_tx(uuid, uuid, jsonb, text, text, text) TO service_role;

-- 8. Máquina de estados das 4 dimensões (38.11) --------------------------------
-- Compensação do cancelamento total (também finaliza o parcial que cancela
-- tudo): libera reserva/comprometido ou devolve a baixa pelo núcleo, gera o
-- estorno financeiro pendente de evidência e fecha as 4 dimensões.
CREATE OR REPLACE FUNCTION public.compensate_omnichannel_cancellation(
  p_order public.omnichannel_orders,
  p_target_status text,
  p_refund_amount numeric,
  p_refund_document text,
  p_actor text
)
RETURNS public.omnichannel_orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_order public.omnichannel_orders%ROWTYPE := p_order;
  v_line record;
  v_refund numeric := ROUND(GREATEST(COALESCE(p_refund_amount, 0), 0), 2);
BEGIN
  FOR v_line IN
    SELECT product_id, SUM(quantity - cancelled_quantity) AS quantity,
           SUM(cancelled_quantity) AS cancelled_before
    FROM public.omnichannel_order_items
    WHERE order_id = v_order.id
    GROUP BY product_id
    HAVING SUM(quantity - cancelled_quantity) > 0
    ORDER BY product_id
  LOOP
    IF v_order.stock_status IN ('reserved', 'committed') THEN
      PERFORM public.apply_stock_movement_tx(
        p_company_id := v_order.company_id,
        p_product_id := v_line.product_id,
        p_movement_type := 'reserve_release',
        p_quantity_delta := 0,
        p_reference_type := 'omnichannel_order_cancel',
        p_reference_id := v_order.id::text,
        p_idempotency_key := 'omni-release:' || v_order.id::text || ':' || v_line.product_id::text
          || ':' || (v_line.cancelled_before + v_line.quantity)::text,
        p_reason := format('Cancelamento Pedido Omnichannel #%s', v_order.order_number),
        p_actor_user_id := auth.uid(),
        p_reserved_delta := -v_line.quantity
      );
    ELSIF v_order.stock_status IN ('deducted', 'partially_returned') THEN
      PERFORM public.apply_stock_movement_tx(
        p_company_id := v_order.company_id,
        p_product_id := v_line.product_id,
        p_movement_type := 'cancellation',
        p_quantity_delta := v_line.quantity,
        p_reference_type := 'omnichannel_order_cancel',
        p_reference_id := v_order.id::text,
        p_idempotency_key := 'omni-cancel:' || v_order.id::text || ':' || v_line.product_id::text
          || ':' || (v_line.cancelled_before + v_line.quantity)::text,
        p_reason := format('Cancelamento Pedido Omnichannel #%s', v_order.order_number),
        p_actor_user_id := auth.uid()
      );
    END IF;
  END LOOP;

  UPDATE public.omnichannel_order_items
  SET cancelled_quantity = quantity
  WHERE order_id = v_order.id;

  UPDATE public.stock_reservations
  SET status = 'released', resolved_at = now()
  WHERE order_id = v_order.id AND status IN ('reserved', 'confirmed');

  IF v_order.paid_amount > 0 AND v_refund > 0 THEN
    INSERT INTO public.financial_entries (
      company_id, kind, expense_type, category, description, party_name,
      document_number, amount, due_date, paid, notes,
      omnichannel_order_id, source
    ) VALUES (
      v_order.company_id, 'expense', 'variable', 'Estornos vendas online',
      format('Estorno pedido online #%s (%s)', v_order.order_number, v_order.external_order_id),
      v_order.customer_name,
      p_refund_document, v_refund, CURRENT_DATE, false,
      'Estorno devido ao cliente, pendente de evidência de devolução do provedor (38.11); não sai da gaveta do caixa físico.',
      v_order.id, 'omnichannel_refund'
    )
    ON CONFLICT (omnichannel_order_id, document_number)
      WHERE source = 'omnichannel_refund' AND omnichannel_order_id IS NOT NULL
    DO NOTHING;
  END IF;

  UPDATE public.omnichannel_orders
  SET order_status = p_target_status,
      payment_status = CASE
        WHEN paid_amount > 0 THEN 'refunded'
        WHEN payment_status IN ('pending', 'authorized') THEN 'failed'
        ELSE payment_status END,
      stock_status = CASE
        WHEN stock_status IN ('deducted', 'partially_returned') THEN 'returned'
        WHEN stock_status IN ('reserved', 'committed') THEN 'released'
        ELSE stock_status END,
      delivery_status = CASE WHEN delivery_status = 'delivered'
                             THEN delivery_status ELSE 'cancelled' END,
      subtotal = 0,
      total_amount = 0,
      refund_pending_amount = LEAST(
        paid_amount - refunded_amount,
        refund_pending_amount + CASE WHEN paid_amount > 0 THEN v_refund ELSE 0 END
      ),
      updated_at = now()
  WHERE id = v_order.id
  RETURNING * INTO v_order;

  RETURN v_order;
END;
$function$;

REVOKE ALL ON FUNCTION public.compensate_omnichannel_cancellation(public.omnichannel_orders, text, numeric, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.compensate_omnichannel_cancellation(public.omnichannel_orders, text, numeric, text, text) FROM anon;
REVOKE ALL ON FUNCTION public.compensate_omnichannel_cancellation(public.omnichannel_orders, text, numeric, text, text) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.compensate_omnichannel_cancellation(public.omnichannel_orders, text, numeric, text, text) TO service_role;

DROP FUNCTION IF EXISTS public.transition_omnichannel_order_tx(uuid, uuid, text, text, jsonb);

CREATE OR REPLACE FUNCTION public.transition_omnichannel_order_tx(
  p_company_id uuid,
  p_order_id uuid,
  p_new_status text,
  p_reason text DEFAULT NULL::text,
  p_cancel_items jsonb DEFAULT NULL::jsonb,
  p_actor text DEFAULT 'api'::text,
  p_idempotency_key text DEFAULT NULL::text,
  p_request_hash text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_order public.omnichannel_orders%ROWTYPE;
  v_prev jsonb;
  v_actor text;
  v_idem record;
  v_response jsonb;
  v_partial boolean := p_cancel_items IS NOT NULL
    AND jsonb_typeof(p_cancel_items) = 'array'
    AND jsonb_array_length(p_cancel_items) > 0;
  v_citem record;
  v_remaining numeric;
  v_cancelled_before numeric;
  v_to_cancel numeric;
  v_item_line record;
  v_old_total numeric;
  v_new_subtotal numeric;
  v_new_total numeric;
  v_refund numeric;
  v_all_cancelled boolean;
  v_refund_document text;
  v_rows integer;
BEGIN
  v_actor := COALESCE(public.assert_omnichannel_actor(p_company_id),
                      NULLIF(trim(COALESCE(p_actor, '')), ''), 'api');
  PERFORM set_config('nexa.trusted_rpc', 'true', true);

  IF p_new_status NOT IN ('confirmed', 'preparing', 'ready', 'out_for_delivery',
                          'completed', 'cancelled', 'refunded') THEN
    RAISE EXCEPTION 'INVALID_TRANSITION: Status de destino inválido: %.', p_new_status;
  END IF;
  IF p_cancel_items IS NOT NULL AND jsonb_typeof(p_cancel_items) <> 'array' THEN
    RAISE EXCEPTION 'INVALID_CANCEL_ITEMS: cancel_items deve ser um array de itens.';
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtextextended(p_company_id::text || '|omni-order|' || p_order_id::text, 0)
  );

  SELECT * INTO v_order
  FROM public.omnichannel_orders
  WHERE id = p_order_id AND company_id = p_company_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ORDER_NOT_FOUND: Pedido omnichannel não encontrado neste estabelecimento.';
  END IF;

  -- Idempotência da transição na mesma transação (retry do cancelamento
  -- parcial não cancela 2x).
  IF NULLIF(trim(COALESCE(p_idempotency_key, '')), '') IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(
      hashtextextended(p_company_id::text || '|' || v_order.integration_provider
                       || '|idem|' || p_idempotency_key, 0)
    );
    SELECT * INTO v_idem
    FROM public.api_idempotency_keys
    WHERE company_id = p_company_id
      AND integration_provider = v_order.integration_provider
      AND idempotency_key = p_idempotency_key
    FOR UPDATE;
    IF FOUND AND v_idem.expires_at > now() THEN
      IF p_request_hash IS NOT NULL AND v_idem.request_hash IS DISTINCT FROM p_request_hash THEN
        RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT: Chave de idempotência já utilizada com payload diferente.';
      END IF;
      RETURN v_idem.response_body || jsonb_build_object('idempotent_replay', true);
    ELSIF FOUND THEN
      DELETE FROM public.api_idempotency_keys WHERE id = v_idem.id;
    END IF;
    INSERT INTO public.api_idempotency_keys (
      company_id, integration_provider, idempotency_key, endpoint,
      request_hash, response_status, response_body, expires_at
    ) VALUES (
      p_company_id, v_order.integration_provider, p_idempotency_key,
      'POST /v1/orders/:id/transition',
      COALESCE(p_request_hash, ''), 0, '{}'::jsonb, now() + interval '30 days'
    );
  END IF;

  v_prev := public.omnichannel_dimensions(v_order);
  v_refund_document := 'refund:' || COALESCE(
    NULLIF(trim(COALESCE(p_idempotency_key, '')), ''),
    gen_random_uuid()::text
  );

  -- Terminal repetido / mesmo estado: replay idempotente, sem histórico novo.
  IF NOT v_partial AND (
       (v_order.order_status IN ('cancelled', 'refunded')
        AND p_new_status IN ('cancelled', 'refunded'))
       OR v_order.order_status = p_new_status
     ) THEN
    v_response := public.omnichannel_order_response(v_order)
      || jsonb_build_object('idempotent_replay', true);
    IF NULLIF(trim(COALESCE(p_idempotency_key, '')), '') IS NOT NULL THEN
      UPDATE public.api_idempotency_keys
      SET response_status = 200, response_body = v_response
      WHERE company_id = p_company_id
        AND integration_provider = v_order.integration_provider
        AND idempotency_key = p_idempotency_key;
    END IF;
    RETURN v_response;
  END IF;

  IF v_partial THEN
    ------------------------------------------------------------------
    -- Cancelamento parcial completo (38.11)
    ------------------------------------------------------------------
    IF p_new_status NOT IN ('cancelled', 'refunded') THEN
      RAISE EXCEPTION 'INVALID_TRANSITION: cancel_items só é aceito em cancelamento.';
    END IF;
    IF v_order.order_status NOT IN ('received', 'awaiting_payment', 'confirmed',
                                    'preparing', 'ready') THEN
      RAISE EXCEPTION 'INVALID_TRANSITION: Pedido % não aceita cancelamento parcial (após despacho é devolução).',
        v_order.order_status;
    END IF;

    v_old_total := v_order.total_amount;

    -- Agrega por produto e valida TUDO antes de aplicar: item inválido é
    -- erro explícito, nunca ignorado em silêncio.
    FOR v_citem IN
      SELECT
        COALESCE(
          NULLIF(ci ->> 'product_id', '')::uuid,
          (SELECT oi.product_id FROM public.omnichannel_order_items oi
           WHERE oi.order_id = v_order.id AND oi.sku = ci ->> 'sku'
           ORDER BY oi.id LIMIT 1)
        ) AS product_id,
        SUM(COALESCE((ci ->> 'quantity')::numeric, 0)) AS quantity
      FROM jsonb_array_elements(p_cancel_items) AS ci
      GROUP BY 1
    LOOP
      IF v_citem.product_id IS NULL OR v_citem.quantity <= 0 THEN
        RAISE EXCEPTION 'INVALID_CANCEL_ITEM: Item de cancelamento inválido (produto ou quantidade).';
      END IF;
      SELECT SUM(quantity - cancelled_quantity), SUM(cancelled_quantity)
      INTO v_remaining, v_cancelled_before
      FROM public.omnichannel_order_items
      WHERE order_id = v_order.id AND product_id = v_citem.product_id;
      IF v_remaining IS NULL OR v_citem.quantity > v_remaining THEN
        RAISE EXCEPTION 'INVALID_CANCEL_ITEM: Quantidade a cancelar % supera o restante % do produto % neste pedido.',
          v_citem.quantity, COALESCE(v_remaining, 0), v_citem.product_id;
      END IF;
    END LOOP;

    FOR v_citem IN
      SELECT
        COALESCE(
          NULLIF(ci ->> 'product_id', '')::uuid,
          (SELECT oi.product_id FROM public.omnichannel_order_items oi
           WHERE oi.order_id = v_order.id AND oi.sku = ci ->> 'sku'
           ORDER BY oi.id LIMIT 1)
        ) AS product_id,
        SUM(COALESCE((ci ->> 'quantity')::numeric, 0)) AS quantity
      FROM jsonb_array_elements(p_cancel_items) AS ci
      GROUP BY 1
      ORDER BY 1
    LOOP
      SELECT SUM(cancelled_quantity) INTO v_cancelled_before
      FROM public.omnichannel_order_items
      WHERE order_id = v_order.id AND product_id = v_citem.product_id;

      -- Distribui o cancelamento pelas linhas do produto.
      v_to_cancel := v_citem.quantity;
      FOR v_item_line IN
        SELECT * FROM public.omnichannel_order_items
        WHERE order_id = v_order.id AND product_id = v_citem.product_id
          AND quantity > cancelled_quantity
        ORDER BY id
        FOR UPDATE
      LOOP
        EXIT WHEN v_to_cancel <= 0;
        UPDATE public.omnichannel_order_items
        SET cancelled_quantity = cancelled_quantity
          + LEAST(v_to_cancel, v_item_line.quantity - v_item_line.cancelled_quantity)
        WHERE id = v_item_line.id;
        v_to_cancel := v_to_cancel
          - LEAST(v_to_cancel, v_item_line.quantity - v_item_line.cancelled_quantity);
      END LOOP;

      IF v_order.stock_status IN ('reserved', 'committed') THEN
        PERFORM public.apply_stock_movement_tx(
          p_company_id := p_company_id,
          p_product_id := v_citem.product_id,
          p_movement_type := 'reserve_release',
          p_quantity_delta := 0,
          p_reference_type := 'omnichannel_order_cancel',
          p_reference_id := v_order.id::text,
          p_idempotency_key := 'omni-release:' || v_order.id::text || ':'
            || v_citem.product_id::text || ':'
            || (COALESCE(v_cancelled_before, 0) + v_citem.quantity)::text,
          p_reason := format('Cancelamento Parcial Pedido Omnichannel #%s', v_order.order_number),
          p_actor_user_id := auth.uid(),
          p_reserved_delta := -v_citem.quantity
        );
        -- Reserva proporcional: reduz a linha do produto; zerada, sai (o
        -- ledger é o histórico da liberação; quantity tem CHECK > 0).
        DELETE FROM public.stock_reservations
        WHERE id = (
          SELECT id FROM public.stock_reservations
          WHERE order_id = v_order.id AND product_id = v_citem.product_id
            AND status IN ('reserved', 'confirmed')
            AND quantity <= v_citem.quantity
          ORDER BY id LIMIT 1
        );
        GET DIAGNOSTICS v_rows = ROW_COUNT;
        IF v_rows = 0 THEN
          UPDATE public.stock_reservations
          SET quantity = quantity - v_citem.quantity
          WHERE id = (
            SELECT id FROM public.stock_reservations
            WHERE order_id = v_order.id AND product_id = v_citem.product_id
              AND status IN ('reserved', 'confirmed')
            ORDER BY id LIMIT 1
          );
        END IF;
      ELSIF v_order.stock_status IN ('deducted', 'partially_returned') THEN
        PERFORM public.apply_stock_movement_tx(
          p_company_id := p_company_id,
          p_product_id := v_citem.product_id,
          p_movement_type := 'cancellation',
          p_quantity_delta := v_citem.quantity,
          p_reference_type := 'omnichannel_order_cancel',
          p_reference_id := v_order.id::text,
          p_idempotency_key := 'omni-cancel:' || v_order.id::text || ':'
            || v_citem.product_id::text || ':'
            || (COALESCE(v_cancelled_before, 0) + v_citem.quantity)::text,
          p_reason := format('Cancelamento Parcial Pedido Omnichannel #%s', v_order.order_number),
          p_actor_user_id := auth.uid()
        );
      END IF;
    END LOOP;

    SELECT
      COALESCE(SUM(total_price * (quantity - cancelled_quantity) / quantity), 0),
      COALESCE(SUM(quantity - cancelled_quantity), 0) <= 0
    INTO v_new_subtotal, v_all_cancelled
    FROM public.omnichannel_order_items
    WHERE order_id = v_order.id;

    v_new_subtotal := ROUND(v_new_subtotal, 2);
    v_new_total := CASE WHEN v_all_cancelled THEN 0
                        ELSE ROUND(GREATEST(0, v_new_subtotal
                          - v_order.discount_amount + v_order.shipping_amount), 2) END;
    v_refund := ROUND(GREATEST(v_old_total - v_new_total, 0), 2);

    IF v_all_cancelled THEN
      v_order := public.compensate_omnichannel_cancellation(
        v_order, p_new_status, v_refund, v_refund_document, v_actor
      );
    ELSE
      IF v_order.paid_amount > 0 AND v_refund > 0 THEN
        INSERT INTO public.financial_entries (
          company_id, kind, expense_type, category, description, party_name,
          document_number, amount, due_date, paid, notes,
          omnichannel_order_id, source
        ) VALUES (
          p_company_id, 'expense', 'variable', 'Estornos vendas online',
          format('Estorno parcial pedido online #%s (%s)',
                 v_order.order_number, v_order.external_order_id),
          v_order.customer_name,
          v_refund_document, v_refund, CURRENT_DATE, false,
          'Estorno parcial devido ao cliente, pendente de evidência de devolução do provedor (38.11); não sai da gaveta do caixa físico.',
          v_order.id, 'omnichannel_refund'
        )
        ON CONFLICT (omnichannel_order_id, document_number)
          WHERE source = 'omnichannel_refund' AND omnichannel_order_id IS NOT NULL
        DO NOTHING;
      END IF;

      UPDATE public.omnichannel_orders
      SET subtotal = v_new_subtotal,
          total_amount = v_new_total,
          stock_status = CASE WHEN stock_status = 'deducted'
                              THEN 'partially_returned' ELSE stock_status END,
          payment_status = CASE
            WHEN paid_amount > 0 AND v_refund > 0 THEN 'partially_refunded'
            ELSE payment_status END,
          refund_pending_amount = LEAST(
            paid_amount - refunded_amount,
            refund_pending_amount + CASE WHEN paid_amount > 0 THEN v_refund ELSE 0 END
          ),
          updated_at = now()
      WHERE id = v_order.id
      RETURNING * INTO v_order;
    END IF;

  ELSIF p_new_status = 'confirmed' THEN
    IF v_order.order_status NOT IN ('received', 'awaiting_payment') THEN
      RAISE EXCEPTION 'INVALID_TRANSITION: Pedido % não pode ser confirmado.', v_order.order_status;
    END IF;
    -- Confirmar compromete o estoque (reserva firme, sem expiração) e NÃO
    -- declara pagamento: pagamento muda só com evidência/manual auditado.
    UPDATE public.stock_reservations
    SET status = 'confirmed'
    WHERE order_id = v_order.id AND status = 'reserved';

    UPDATE public.omnichannel_orders
    SET order_status = 'confirmed',
        stock_status = CASE WHEN stock_status = 'reserved'
                            THEN 'committed' ELSE stock_status END,
        updated_at = now()
    WHERE id = v_order.id
    RETURNING * INTO v_order;

  ELSIF p_new_status = 'preparing' THEN
    IF v_order.order_status <> 'confirmed' THEN
      RAISE EXCEPTION 'INVALID_TRANSITION: Separação exige pedido confirmado (atual: %).', v_order.order_status;
    END IF;
    UPDATE public.stock_reservations
    SET status = 'confirmed'
    WHERE order_id = v_order.id AND status = 'reserved';
    UPDATE public.omnichannel_orders
    SET order_status = 'preparing',
        delivery_status = 'packing',
        stock_status = CASE WHEN stock_status = 'reserved'
                            THEN 'committed' ELSE stock_status END,
        updated_at = now()
    WHERE id = v_order.id
    RETURNING * INTO v_order;

  ELSIF p_new_status = 'ready' THEN
    IF v_order.order_status <> 'preparing' THEN
      RAISE EXCEPTION 'INVALID_TRANSITION: Pronto exige pedido em separação (atual: %).', v_order.order_status;
    END IF;
    UPDATE public.omnichannel_orders
    SET order_status = 'ready',
        delivery_status = 'ready',
        updated_at = now()
    WHERE id = v_order.id
    RETURNING * INTO v_order;

  ELSIF p_new_status = 'out_for_delivery' THEN
    IF v_order.order_status <> 'ready' THEN
      RAISE EXCEPTION 'INVALID_TRANSITION: Despacho exige pedido pronto (atual: %).', v_order.order_status;
    END IF;
    IF v_order.payment_status NOT IN ('paid', 'partially_refunded')
       OR v_order.stock_status NOT IN ('deducted', 'partially_returned') THEN
      RAISE EXCEPTION 'PAYMENT_REQUIRED_BEFORE_DISPATCH: Despacho exige pagamento confirmado e estoque baixado (pagamento: %, estoque: %). Pagamento na entrega deve ser confirmado manualmente pelo operador antes do despacho.',
        v_order.payment_status, v_order.stock_status;
    END IF;
    UPDATE public.omnichannel_orders
    SET order_status = 'out_for_delivery',
        delivery_status = 'dispatched',
        updated_at = now()
    WHERE id = v_order.id
    RETURNING * INTO v_order;

  ELSIF p_new_status = 'completed' THEN
    IF v_order.order_status <> 'out_for_delivery' THEN
      RAISE EXCEPTION 'INVALID_TRANSITION: Conclusão exige pedido em transporte (atual: %).', v_order.order_status;
    END IF;
    IF v_order.payment_status NOT IN ('paid', 'partially_refunded')
       OR v_order.stock_status NOT IN ('deducted', 'partially_returned') THEN
      RAISE EXCEPTION 'INVALID_TRANSITION: Conclusão exige pagamento confirmado e estoque baixado (pagamento: %, estoque: %).',
        v_order.payment_status, v_order.stock_status;
    END IF;
    UPDATE public.omnichannel_orders
    SET order_status = 'completed',
        delivery_status = 'delivered',
        updated_at = now()
    WHERE id = v_order.id
    RETURNING * INTO v_order;

  ELSIF p_new_status IN ('cancelled', 'refunded') THEN
    IF v_order.order_status NOT IN ('received', 'awaiting_payment', 'confirmed',
                                    'preparing', 'ready') THEN
      RAISE EXCEPTION 'INVALID_TRANSITION: Pedido % não pode ser cancelado (após despacho é devolução).',
        v_order.order_status;
    END IF;
    IF p_new_status = 'refunded' AND v_order.paid_amount <= 0 THEN
      RAISE EXCEPTION 'INVALID_TRANSITION: Pedido sem pagamento confirmado não é estornado; use cancelled.';
    END IF;
    v_order := public.compensate_omnichannel_cancellation(
      v_order, p_new_status, v_order.total_amount, v_refund_document, v_actor
    );
  END IF;

  PERFORM public.record_omnichannel_event(
    v_order, v_prev,
    CASE WHEN v_order.order_status IN ('cancelled', 'refunded') THEN 'order.cancelled'
         ELSE 'order.updated' END,
    v_actor, p_reason
  );

  v_response := public.omnichannel_order_response(v_order);

  IF NULLIF(trim(COALESCE(p_idempotency_key, '')), '') IS NOT NULL THEN
    UPDATE public.api_idempotency_keys
    SET response_status = 200, response_body = v_response
    WHERE company_id = p_company_id
      AND integration_provider = v_order.integration_provider
      AND idempotency_key = p_idempotency_key;
  END IF;

  RETURN v_response;
END;
$function$;

REVOKE ALL ON FUNCTION public.transition_omnichannel_order_tx(uuid, uuid, text, text, jsonb, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.transition_omnichannel_order_tx(uuid, uuid, text, text, jsonb, text, text, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.transition_omnichannel_order_tx(uuid, uuid, text, text, jsonb, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.transition_omnichannel_order_tx(uuid, uuid, text, text, jsonb, text, text, text) TO service_role;

-- 9. Ajuste externo de estoque auditado com CAS (38.9, decisão registrada) ----
-- O ERP é a fonte oficial: a integração não sobrescreve o físico em
-- silêncio. Este ajuste exige a revisão que o canal leu (compare-and-swap
-- sob lock), motivo e produto sincronizado; a diferença vira movimentação
-- `adjustment` no ledger com a integração de origem. Revisão defasada ou
-- forjada é rejeitada com a revisão atual para o canal reler o catálogo.
CREATE OR REPLACE FUNCTION public.adjust_stock_external_tx(
  p_company_id uuid,
  p_product_id uuid,
  p_sku text,
  p_target_stock numeric,
  p_expected_revision bigint,
  p_integration_provider text,
  p_reason text,
  p_idempotency_key text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_prod record;
  v_delta numeric;
  v_result jsonb;
BEGIN
  PERFORM public.assert_omnichannel_actor(p_company_id);

  IF p_expected_revision IS NULL THEN
    RAISE EXCEPTION 'EXPECTED_REVISION_REQUIRED: Ajuste externo exige expected_revision (CAS); releia o catálogo e tente de novo.';
  END IF;
  IF NULLIF(trim(COALESCE(p_reason, '')), '') IS NULL THEN
    RAISE EXCEPTION 'ADJUSTMENT_REASON_REQUIRED: Ajuste externo de estoque exige motivo auditável.';
  END IF;
  IF p_target_stock IS NULL OR p_target_stock < 0 THEN
    RAISE EXCEPTION 'INVALID_STOCK: Estoque alvo não pode ser negativo.';
  END IF;

  PERFORM set_config('nexa.trusted_rpc', 'true', true);

  SELECT id, sku, stock, reserved_stock, damaged_stock, stock_revision, sync_online, active
  INTO v_prod
  FROM public.products
  WHERE company_id = p_company_id
    AND ((p_product_id IS NOT NULL AND id = p_product_id)
         OR (p_product_id IS NULL AND p_sku IS NOT NULL AND sku = p_sku))
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PRODUCT_NOT_FOUND: Produto não encontrado neste estabelecimento.';
  END IF;
  IF NOT COALESCE(v_prod.sync_online, true) THEN
    RAISE EXCEPTION 'PRODUCT_NOT_SYNCED: Produto % não está sincronizado com o canal online (sync_online=false).',
      COALESCE(v_prod.sku, v_prod.id::text);
  END IF;
  IF COALESCE(v_prod.stock_revision, 1) IS DISTINCT FROM p_expected_revision THEN
    RAISE EXCEPTION 'STALE_REVISION: Revisão esperada % diverge da atual %; releia o catálogo antes de ajustar.',
      p_expected_revision, v_prod.stock_revision;
  END IF;

  v_delta := ROUND(p_target_stock - COALESCE(v_prod.stock, 0), 4);
  IF v_delta = 0 THEN
    RETURN jsonb_build_object(
      'ok', true, 'updated', false, 'product_id', v_prod.id, 'sku', v_prod.sku,
      'physical_stock', v_prod.stock, 'stock_revision', v_prod.stock_revision,
      'available_stock', v_prod.stock - COALESCE(v_prod.reserved_stock, 0)
        - COALESCE(v_prod.damaged_stock, 0)
    );
  END IF;

  v_result := public.apply_stock_movement_tx(
    p_company_id := p_company_id,
    p_product_id := v_prod.id,
    p_movement_type := 'adjustment',
    p_quantity_delta := v_delta,
    p_reference_type := 'api_stock_adjustment',
    p_reference_id := COALESCE(NULLIF(trim(p_integration_provider), ''), 'api'),
    p_idempotency_key := CASE
      WHEN NULLIF(trim(COALESCE(p_idempotency_key, '')), '') IS NOT NULL
      THEN 'ext-adjust:' || COALESCE(NULLIF(trim(p_integration_provider), ''), 'api')
           || ':' || p_idempotency_key
      ELSE NULL END,
    p_reason := format('Ajuste externo auditado (%s): %s',
                       COALESCE(NULLIF(trim(p_integration_provider), ''), 'api'),
                       trim(p_reason)),
    p_actor_user_id := auth.uid()
  );

  SELECT id, sku, stock, reserved_stock, damaged_stock, stock_revision
  INTO v_prod
  FROM public.products
  WHERE id = v_prod.id AND company_id = p_company_id;

  RETURN jsonb_build_object(
    'ok', true,
    'updated', NOT COALESCE((v_result ->> 'idempotent_replay')::boolean, false),
    'idempotent_replay', COALESCE((v_result ->> 'idempotent_replay')::boolean, false),
    'product_id', v_prod.id,
    'sku', v_prod.sku,
    'physical_stock', v_prod.stock,
    'reserved_stock', v_prod.reserved_stock,
    'damaged_stock', v_prod.damaged_stock,
    'available_stock', v_prod.stock - COALESCE(v_prod.reserved_stock, 0)
      - COALESCE(v_prod.damaged_stock, 0),
    'stock_revision', v_prod.stock_revision
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.adjust_stock_external_tx(uuid, uuid, text, numeric, bigint, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.adjust_stock_external_tx(uuid, uuid, text, numeric, bigint, text, text, text) FROM anon;
REVOKE ALL ON FUNCTION public.adjust_stock_external_tx(uuid, uuid, text, numeric, bigint, text, text, text) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.adjust_stock_external_tx(uuid, uuid, text, numeric, bigint, text, text, text) TO service_role;

-- 10. Expiração de reservas com as 4 dimensões --------------------------------
-- Só reserva de pedido aguardando pagamento expira (confirmado vira
-- committed e não expira). Agendamento automático continua sendo da
-- unidade 38.12; quando executada, fecha pagamento/entrega/estoque e
-- registra histórico + outbox.
CREATE OR REPLACE FUNCTION public.release_expired_stock_reservations()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_res record;
  v_order public.omnichannel_orders%ROWTYPE;
  v_prev jsonb;
  v_count integer := 0;
BEGIN
  PERFORM set_config('nexa.trusted_rpc', 'true', true);

  FOR v_res IN
    SELECT * FROM public.stock_reservations
    WHERE status = 'reserved' AND expires_at <= now()
    ORDER BY product_id, id
    FOR UPDATE SKIP LOCKED
  LOOP
    IF v_res.order_id IS NOT NULL THEN
      SELECT * INTO v_order
      FROM public.omnichannel_orders
      WHERE id = v_res.order_id
      FOR UPDATE;
      -- Pedido que já avançou (confirmado em diante) não é cancelado por
      -- reserva antiga: a divergência fica para tratamento, sem liberar
      -- estoque comprometido por baixo do pedido.
      IF FOUND AND v_order.order_status <> 'awaiting_payment' THEN
        CONTINUE;
      END IF;
    ELSE
      v_order := NULL;
    END IF;

    PERFORM public.apply_stock_movement_tx(
      p_company_id := v_res.company_id,
      p_product_id := v_res.product_id,
      p_movement_type := 'reserve_release',
      p_quantity_delta := 0,
      p_reference_type := 'stock_reservation_expired',
      p_reference_id := v_res.id::text,
      p_idempotency_key := 'reserve-expire:' || v_res.id::text,
      p_reason := 'Reserva de estoque expirada automaticamente',
      p_reserved_delta := -v_res.quantity
    );

    UPDATE public.stock_reservations
    SET status = 'expired', resolved_at = now()
    WHERE id = v_res.id;

    v_count := v_count + 1;

    IF v_order.id IS NOT NULL
       AND NOT EXISTS (
         SELECT 1 FROM public.stock_reservations
         WHERE order_id = v_order.id AND status = 'reserved'
       ) THEN
      v_prev := public.omnichannel_dimensions(v_order);
      UPDATE public.omnichannel_order_items
      SET cancelled_quantity = quantity
      WHERE order_id = v_order.id;

      UPDATE public.omnichannel_orders
      SET order_status = 'cancelled',
          payment_status = CASE WHEN payment_status IN ('pending', 'authorized')
                                THEN 'failed' ELSE payment_status END,
          stock_status = 'released',
          delivery_status = 'cancelled',
          subtotal = 0,
          total_amount = 0,
          notes = COALESCE(notes || ' | ', '')
            || 'Reserva de estoque expirada automaticamente',
          updated_at = now()
      WHERE id = v_order.id
      RETURNING * INTO v_order;

      PERFORM public.record_omnichannel_event(
        v_order, v_prev, 'order.cancelled', 'system',
        'Reserva de estoque expirada automaticamente'
      );
    END IF;
  END LOOP;

  RETURN v_count;
END;
$function$;

REVOKE ALL ON FUNCTION public.release_expired_stock_reservations() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.release_expired_stock_reservations() FROM anon;
REVOKE ALL ON FUNCTION public.release_expired_stock_reservations() FROM authenticated;
GRANT EXECUTE ON FUNCTION public.release_expired_stock_reservations() TO service_role;

-- 11. Outbox de produto respeitando sync_online (38.9) -------------------------
-- Produto fora do canal não gera evento para a loja; a transição
-- sincronizado -> não sincronizado gera product.channel_disabled para a
-- vitrine remover o item. Sem nenhuma integração ativa (chave ou webhook),
-- nada é enfileirado.
CREATE OR REPLACE FUNCTION public.enqueue_product_outbox_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_event text;
  v_available numeric;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.api_keys
    WHERE company_id = NEW.company_id AND active AND revoked_at IS NULL
  ) AND NOT EXISTS (
    SELECT 1 FROM public.webhook_endpoints
    WHERE company_id = NEW.company_id AND active
  ) THEN
    RETURN NEW;
  END IF;

  v_available := NEW.stock - COALESCE(NEW.reserved_stock, 0) - COALESCE(NEW.damaged_stock, 0);

  IF TG_OP = 'UPDATE'
     AND COALESCE(OLD.sync_online, true)
     AND NOT COALESCE(NEW.sync_online, true) THEN
    INSERT INTO public.integration_outbox_events (company_id, event_type, aggregate_type, aggregate_id, payload)
    VALUES (
      NEW.company_id, 'product.channel_disabled', 'product', NEW.id,
      jsonb_build_object(
        'product_id', NEW.id, 'sku', NEW.sku, 'barcode', NEW.barcode,
        'sync_online', false, 'stock_revision', NEW.stock_revision
      )
    );
    RETURN NEW;
  END IF;

  IF NOT COALESCE(NEW.sync_online, true) THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    v_event := 'product.created';
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.stock IS DISTINCT FROM OLD.stock
       OR NEW.reserved_stock IS DISTINCT FROM OLD.reserved_stock
       OR NEW.damaged_stock IS DISTINCT FROM OLD.damaged_stock THEN
      INSERT INTO public.integration_outbox_events (company_id, event_type, aggregate_type, aggregate_id, payload)
      VALUES (
        NEW.company_id, 'stock.updated', 'product', NEW.id,
        jsonb_build_object(
          'product_id', NEW.id, 'sku', NEW.sku, 'barcode', NEW.barcode,
          'physical_stock', NEW.stock,
          'reserved_stock', NEW.reserved_stock,
          'damaged_stock', NEW.damaged_stock,
          'available_stock', v_available,
          'stock_revision', NEW.stock_revision
        )
      );
    END IF;

    IF NEW.price IS DISTINCT FROM OLD.price
       OR NEW.online_price IS DISTINCT FROM OLD.online_price THEN
      INSERT INTO public.integration_outbox_events (company_id, event_type, aggregate_type, aggregate_id, payload)
      VALUES (
        NEW.company_id, 'price.updated', 'product', NEW.id,
        jsonb_build_object(
          'product_id', NEW.id, 'sku', NEW.sku,
          'pos_price', NEW.price,
          'online_price', COALESCE(NEW.online_price, NEW.price)
        )
      );
    END IF;

    v_event := 'product.updated';
  END IF;

  INSERT INTO public.integration_outbox_events (company_id, event_type, aggregate_type, aggregate_id, payload)
  VALUES (
    NEW.company_id, v_event, 'product', NEW.id,
    jsonb_build_object(
      'product_id', NEW.id,
      'name', NEW.name,
      'sku', NEW.sku,
      'barcode', NEW.barcode,
      'pos_price', NEW.price,
      'online_price', COALESCE(NEW.online_price, NEW.price),
      'physical_stock', NEW.stock,
      'reserved_stock', NEW.reserved_stock,
      'damaged_stock', NEW.damaged_stock,
      'available_stock', v_available,
      'active', NEW.active,
      'sync_online', NEW.sync_online,
      'stock_revision', NEW.stock_revision,
      'updated_at', NEW.updated_at
    )
  );

  RETURN NEW;
END;
$function$;

-- Preço do canal por mapping também avisa a loja (regra do canal no ERP).
CREATE OR REPLACE FUNCTION public.enqueue_channel_price_outbox_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.channel_price IS NOT DISTINCT FROM OLD.channel_price THEN
    RETURN NEW;
  END IF;
  INSERT INTO public.integration_outbox_events (company_id, event_type, aggregate_type, aggregate_id, payload)
  VALUES (
    NEW.company_id, 'price.updated', 'product', NEW.product_id,
    jsonb_build_object(
      'product_id', NEW.product_id,
      'integration_provider', NEW.integration_provider,
      'external_product_id', NEW.external_product_id,
      'channel_price', NEW.channel_price
    )
  );
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_enqueue_channel_price_outbox ON public.product_external_mappings;
CREATE TRIGGER trg_enqueue_channel_price_outbox
  AFTER INSERT OR UPDATE OF channel_price ON public.product_external_mappings
  FOR EACH ROW
  EXECUTE FUNCTION public.enqueue_channel_price_outbox_event();

COMMENT ON TABLE public.api_idempotency_keys IS
  'Idempotência transacional da API (38.10): chave + hash canônico + resultado gravados na mesma transação da operação; replay por 30 dias, depois o external_order_id continua protegendo o pedido.';
COMMENT ON COLUMN public.product_external_mappings.channel_price IS
  'Preço do canal definido no ERP (38.9): tem prioridade sobre online_price/price no pedido daquela integração.';

-- 12. Cadastro de produto preserva a regra do canal (38.9) ---------------------
-- Mesma função da unidade 2, gravando também online_price/sync_online para
-- o produto novo já nascer com a regra do canal definida no ERP.
CREATE OR REPLACE FUNCTION public.create_products_with_opening_stock_tx(
  p_products jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_company_id uuid;
  v_item jsonb;
  v_product_id uuid;
  v_opening numeric(14,4);
  v_ids uuid[] := ARRAY[]::uuid[];
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'BLOQUEIO DE SEGURANÇA (38.2): Autenticação obrigatória para cadastrar produtos.';
  END IF;
  v_company_id := public.current_company_id();
  IF v_company_id IS NULL THEN
    RAISE EXCEPTION 'BLOQUEIO DE SEGURANÇA (38.2): Empresa não identificada para o usuário.';
  END IF;
  IF NOT (public.has_company_permission('can_manage_products')
          OR public.has_company_permission('can_move_stock')) THEN
    RAISE EXCEPTION 'BLOQUEIO DE SEGURANÇA (38.2): Permissão can_manage_products exigida.';
  END IF;
  IF p_products IS NULL OR jsonb_typeof(p_products) <> 'array'
     OR jsonb_array_length(p_products) = 0 THEN
    RAISE EXCEPTION 'Informe ao menos um produto.';
  END IF;

  PERFORM set_config('nexa.trusted_rpc', 'true', true);

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_products) LOOP
    IF NULLIF(trim(coalesce(v_item ->> 'name', '')), '') IS NULL THEN
      RAISE EXCEPTION 'Informe o nome do produto.';
    END IF;
    v_opening := ROUND(COALESCE((v_item ->> 'opening_stock')::numeric, 0), 4);
    IF v_opening < 0 THEN
      RAISE EXCEPTION 'Saldo inicial não pode ser negativo.';
    END IF;

    INSERT INTO public.products (
      company_id, name, sku, barcode, category, subcategory, brand_name,
      unit, is_weighted, location, cost, price, stock, reserved_stock,
      damaged_stock, committed_stock, min_stock, ideal_stock, active,
      online_price, sync_online
    ) VALUES (
      v_company_id,
      trim(v_item ->> 'name'),
      NULLIF(trim(coalesce(v_item ->> 'sku', '')), ''),
      NULLIF(trim(coalesce(v_item ->> 'barcode', '')), ''),
      COALESCE(NULLIF(trim(coalesce(v_item ->> 'category', '')), ''), 'Geral'),
      NULLIF(trim(coalesce(v_item ->> 'subcategory', '')), ''),
      NULLIF(trim(coalesce(v_item ->> 'brand_name', '')), ''),
      COALESCE(NULLIF(trim(coalesce(v_item ->> 'unit', '')), ''), 'UN'),
      COALESCE((v_item ->> 'is_weighted')::boolean, false),
      NULLIF(trim(coalesce(v_item ->> 'location', '')), ''),
      GREATEST(COALESCE((v_item ->> 'cost')::numeric, 0), 0),
      GREATEST(COALESCE((v_item ->> 'price')::numeric, 0), 0),
      0, 0, 0, 0,
      GREATEST(COALESCE((v_item ->> 'min_stock')::numeric, 0), 0),
      GREATEST(COALESCE((v_item ->> 'ideal_stock')::numeric, 0), 0),
      COALESCE((v_item ->> 'active')::boolean, true),
      CASE WHEN v_item ->> 'online_price' IS NULL THEN NULL
           ELSE GREATEST((v_item ->> 'online_price')::numeric, 0) END,
      COALESCE((v_item ->> 'sync_online')::boolean, true)
    )
    RETURNING id INTO v_product_id;

    IF v_opening > 0 THEN
      PERFORM public.apply_stock_movement_tx(
        p_company_id := v_company_id,
        p_product_id := v_product_id,
        p_movement_type := 'opening',
        p_quantity_delta := v_opening,
        p_reference_type := 'product_opening',
        p_reference_id := v_product_id::text,
        p_idempotency_key := 'opening:' || v_product_id::text,
        p_reason := COALESCE(
          NULLIF(trim(coalesce(v_item ->> 'opening_reason', '')), ''),
          'Saldo inicial do produto'
        ),
        p_actor_user_id := auth.uid()
      );
    END IF;

    v_ids := v_ids || v_product_id;
  END LOOP;

  RETURN jsonb_build_object(
    'ok', true,
    'created', array_length(v_ids, 1),
    'product_ids', to_jsonb(v_ids)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.create_products_with_opening_stock_tx(jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.create_products_with_opening_stock_tx(jsonb) FROM anon;
GRANT EXECUTE ON FUNCTION public.create_products_with_opening_stock_tx(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_products_with_opening_stock_tx(jsonb) TO service_role;

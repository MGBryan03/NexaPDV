-- ============================================================================
-- FASE 38.2/38.3/38.4 — NÚCLEO DE ESTOQUE COMPLETO, DISPONIBILIDADE E
-- POLÍTICA DE ESTOQUE NEGATIVO
-- ----------------------------------------------------------------------------
-- Diagnóstico corrigido (auditoria Fase 38): nenhuma origem da tabela da
-- spec gravava no stock_ledger; as RPCs ligavam a flag do guard e alteravam
-- a quantidade direto (checkout truncava com GREATEST(0, stock-qty), o PDV
-- vendia contra o físico puro consumindo reserva online, cancelamento e
-- pedido online pago/confirmado quebravam por colunas inexistentes em
-- stock_movements — inclusive o bug type x kind —, avariado não existia e
-- committed_stock era coluna morta).
--
-- Semântica oficial das quantidades (38.3):
-- * products.stock          = estoque FÍSICO (mercadoria existente na loja,
--                             incluindo a avariada ainda não descartada);
-- * products.reserved_stock = RESERVADO (comprometido temporariamente, ex.:
--                             pedido online aguardando pagamento);
-- * products.damaged_stock  = AVARIADO (existe fisicamente, sem condição
--                             normal de venda; subconjunto do físico);
-- * DISPONÍVEL              = físico - reservado - avariado (sem GREATEST:
--                             divergência aparece, não é mascarada);
-- * EM TRÂNSITO             = derivado na view: itens de compra aprovados
--                             (ordered/partially_received) ainda não
--                             recebidos. Pedido em draft é intenção e
--                             pedido cancelado não chega: fora do trânsito.
-- * committed_stock         = DEPRECADO (decisão registrada: a auditoria
--                             oferecia dar semântica ou remover; nenhum
--                             fluxo o lê/escreve, então ele é mantido só
--                             por compatibilidade, fora do disponível e
--                             sob o guard. Remoção física fica para uma
--                             migration futura com os types regenerados.)
--
-- Política de estoque negativo (38.4, decisão conservadora): operação que
-- levaria o DISPONÍVEL a negativo (piorando a posição) é REJEITADA no
-- núcleo, com lock da linha do produto (FOR UPDATE) e lock ordenado por
-- product_id nos fluxos multi-item — dois caixas/pedidos simultâneos não
-- vendem a mesma unidade. Única exceção: sincronização de venda offline
-- (já aconteceu fisicamente), que registra a divergência quantificada no
-- ledger (divergence_quantity) e em offline_stock_divergences, sem rejeitar
-- e sem apagar a operação. Por isso NÃO há CHECK (stock >= 0): ele
-- bloquearia justamente o registro da divergência offline. As constraints
-- de não-negatividade valem para reservado/avariado/comprometido.
--
-- Toda origem da tabela 38.2 passa pelo núcleo apply_stock_movement_tx:
-- venda presencial/online (sale), reserva/liberação (reserve/
-- reserve_release, sem tocar o físico), compra (purchase, unidade 1),
-- devolução de cliente revendável (return) ou avariada (return com
-- damaged_delta), devolução ao fornecedor (purchase_return, unidade 1),
-- perda (loss), avaria (damage), inventário (adjustment), cancelamento
-- (cancellation), venda offline sincronizada (sale com divergência),
-- abertura de saldo (opening) e transferência futura (transfer, tipo
-- reservado — ainda não há fluxo de filiais).
--
-- O guard_direct_product_stock_update NÃO é desativado nem enfraquecido:
-- passa a disparar também para reserved_stock/damaged_stock/
-- committed_stock (antes o trigger era só UPDATE OF stock e a proteção das
-- reservas era inócua) e produto novo só nasce com quantidades zeradas —
-- saldo inicial entra como movimentação de abertura no ledger. As flags de
-- confiança passam a ser explícitas no corpo de cada RPC redefinida aqui
-- (aposentando, para estes fluxos, o patch por regex da 37.5).
-- ============================================================================

-- 1. Avariado + semântica documentada das quantidades -----------------------
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS damaged_stock numeric(14,4) NOT NULL DEFAULT 0;

COMMENT ON COLUMN public.products.stock IS
  'Estoque físico (38.3): mercadoria existente, incluindo avariada não descartada. Só muda pelo núcleo apply_stock_movement_tx.';
COMMENT ON COLUMN public.products.reserved_stock IS
  'Estoque reservado (38.3): comprometido temporariamente (ex.: pedido online aguardando pagamento). Não baixa o físico.';
COMMENT ON COLUMN public.products.damaged_stock IS
  'Estoque avariado (38.3): subconjunto do físico sem condição normal de venda. Disponível = stock - reserved_stock - damaged_stock.';
COMMENT ON COLUMN public.products.committed_stock IS
  'DEPRECADO (38.3): coluna morta mantida por compatibilidade; fora do cálculo de disponível e sob o guard de estoque. Não usar em fluxos novos.';

-- 2. stock_ledger: deltas de reservado/avariado, saldos e divergência -------
ALTER TABLE public.stock_ledger
  ADD COLUMN IF NOT EXISTS reserved_delta numeric(14,4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS damaged_delta numeric(14,4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS reserved_after numeric(14,4),
  ADD COLUMN IF NOT EXISTS damaged_after numeric(14,4),
  ADD COLUMN IF NOT EXISTS available_after numeric(14,4),
  ADD COLUMN IF NOT EXISTS divergence_quantity numeric(14,4) NOT NULL DEFAULT 0;

COMMENT ON COLUMN public.stock_ledger.divergence_quantity IS
  'Quantidade vendida acima do disponível aceita só na sincronização offline (38.4): divergência quantificada para tratamento autorizado, nunca truncada.';

DO $$
DECLARE
  v_con record;
BEGIN
  -- Sem exigir 'IN' no texto: o Postgres normaliza a lista para
  -- movement_type = ANY (ARRAY[...]), e o padrão antigo não derrubava a
  -- constraint original (que barraria 'opening'/'purchase_return').
  FOR v_con IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.stock_ledger'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%movement_type%'
  LOOP
    EXECUTE format('ALTER TABLE public.stock_ledger DROP CONSTRAINT %I', v_con.conname);
  END LOOP;
END $$;

ALTER TABLE public.stock_ledger
  ADD CONSTRAINT stock_ledger_movement_type_chk CHECK (
    movement_type IN (
      'opening',         -- Saldo inicial do produto (38.2)
      'purchase',        -- Compra (recebimento)
      'purchase_return', -- Devolução ao fornecedor (38.7)
      'sale',            -- Venda presencial, online ou offline sincronizada
      'return',          -- Devolução de cliente (revendável ou avariada)
      'cancellation',    -- Cancelamento de venda/pedido baixado
      'adjustment',      -- Ajuste de inventário / entrada-saída manual
      'loss',            -- Perda (mercadoria some do físico)
      'damage',          -- Avaria (sai do disponível, fica no físico)
      'transfer',        -- Transferência entre filiais (futura)
      'reserve',         -- Reserva de pedido (compromete disponível)
      'reserve_release'  -- Liberação de reserva
    )
  );

-- 3. Constraints de não-negatividade (NOT VALID p/ dados antigos) ------------
-- Sem CHECK (stock >= 0) de propósito: a divergência offline quantificada
-- precisa poder deixar o físico negativo até o tratamento autorizado.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'products_reserved_stock_nonneg_chk') THEN
    ALTER TABLE public.products
      ADD CONSTRAINT products_reserved_stock_nonneg_chk
      CHECK (reserved_stock >= 0) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'products_damaged_stock_nonneg_chk') THEN
    ALTER TABLE public.products
      ADD CONSTRAINT products_damaged_stock_nonneg_chk
      CHECK (damaged_stock >= 0) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'products_committed_stock_nonneg_chk') THEN
    ALTER TABLE public.products
      ADD CONSTRAINT products_committed_stock_nonneg_chk
      CHECK (committed_stock >= 0) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'product_variants_stock_nonneg_chk') THEN
    ALTER TABLE public.product_variants
      ADD CONSTRAINT product_variants_stock_nonneg_chk
      CHECK (stock >= 0) NOT VALID;
  END IF;
END $$;

-- 4. View única de disponibilidade (38.3) ------------------------------------
-- security_invoker: a RLS de products/purchase_orders vale para quem lê.
CREATE OR REPLACE VIEW public.vw_product_availability
WITH (security_invoker = true) AS
SELECT
  p.id AS product_id,
  p.company_id,
  p.name,
  p.sku,
  p.barcode,
  p.category,
  p.unit,
  p.price,
  p.online_price,
  p.cost,
  p.active,
  p.sync_online,
  p.stock AS physical_stock,
  COALESCE(p.reserved_stock, 0) AS reserved_stock,
  COALESCE(p.damaged_stock, 0) AS damaged_stock,
  (p.stock - COALESCE(p.reserved_stock, 0) - COALESCE(p.damaged_stock, 0))
    AS available_stock,
  COALESCE(transit.in_transit_stock, 0) AS in_transit_stock,
  p.min_stock,
  p.stock_revision,
  p.updated_at
FROM public.products p
LEFT JOIN LATERAL (
  SELECT SUM(GREATEST(poi.quantity - poi.received_quantity, 0)) AS in_transit_stock
  FROM public.purchase_order_items poi
  JOIN public.purchase_orders po ON po.id = poi.purchase_order_id
  WHERE poi.product_id = p.id
    AND poi.company_id = p.company_id
    AND po.status IN ('ordered', 'partially_received')
) transit ON true;

COMMENT ON VIEW public.vw_product_availability IS
  'Disponibilidade oficial (38.3): available_stock = físico - reservado - avariado (sem truncar); in_transit_stock = compra aprovada não recebida.';

REVOKE ALL ON public.vw_product_availability FROM PUBLIC;
REVOKE ALL ON public.vw_product_availability FROM anon;
GRANT SELECT ON public.vw_product_availability TO authenticated;
GRANT SELECT ON public.vw_product_availability TO service_role;

-- 5. Núcleo estendido ---------------------------------------------------------
-- Reproduz a definição vigente (38.1: hardening 37.6 + custo médio na
-- entrada E na saída valorada) e adiciona: deltas de reservado/avariado,
-- validação de tipo x sinal, política de negativo (rejeita acima do
-- disponível; exceção offline quantificada), replay idempotente também sob
-- concorrência (unique_violation) e stock_revision no próprio núcleo.
-- A assinatura antiga é removida para não sobrar overload sem a política.
DROP FUNCTION IF EXISTS public.apply_stock_movement_tx(
  uuid, uuid, text, numeric, numeric, text, text, text, text, uuid, boolean
);

CREATE OR REPLACE FUNCTION public.apply_stock_movement_tx(
  p_company_id uuid,
  p_product_id uuid,
  p_movement_type text,
  p_quantity_delta numeric,
  p_unit_cost numeric DEFAULT NULL::numeric,
  p_reference_type text DEFAULT 'manual'::text,
  p_reference_id text DEFAULT ''::text,
  p_idempotency_key text DEFAULT NULL::text,
  p_reason text DEFAULT NULL::text,
  p_actor_user_id uuid DEFAULT NULL::uuid,
  p_update_avg_cost boolean DEFAULT false,
  p_reserved_delta numeric DEFAULT 0,
  p_damaged_delta numeric DEFAULT 0,
  p_allow_negative boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_existing_id uuid;
  v_curr_stock numeric(14,4);
  v_curr_reserved numeric(14,4);
  v_curr_damaged numeric(14,4);
  v_curr_cost numeric(14,4);
  v_new_stock numeric(14,4);
  v_new_reserved numeric(14,4);
  v_new_damaged numeric(14,4);
  v_new_cost numeric(14,4);
  v_effective_cost numeric(14,4);
  v_available_before numeric(14,4);
  v_available_after numeric(14,4);
  v_divergence numeric(14,4) := 0;
  v_delta numeric(14,4) := ROUND(COALESCE(p_quantity_delta, 0), 4);
  v_reserved_delta numeric(14,4) := ROUND(COALESCE(p_reserved_delta, 0), 4);
  v_damaged_delta numeric(14,4) := ROUND(COALESCE(p_damaged_delta, 0), 4);
  v_trusted boolean;
  v_ledger_id uuid;
BEGIN
  v_trusted := COALESCE(current_setting('request.jwt.claim.role', true), '') = 'service_role'
    OR COALESCE(current_setting('nexa.trusted_rpc', true), 'false') = 'true'
    OR (auth.uid() IS NULL AND session_user IN ('postgres', 'supabase_admin'));

  -- Validar identidade, empresa e permissão quando invocado fora de
  -- service_role / trusted_rpc (hardening 37.6 preservado; a permissão
  -- 'adjust_stock' não existe na matriz 37.4 — a oficial é can_move_stock).
  IF NOT v_trusted THEN
    IF auth.uid() IS NULL THEN
      RAISE EXCEPTION 'BLOQUEIO DE SEGURANÇA (37.6): Autenticação obrigatória para movimentação de estoque.';
    END IF;
    IF p_company_id IS NULL OR p_company_id IS DISTINCT FROM public.current_company_id() THEN
      RAISE EXCEPTION 'BLOQUEIO DE SEGURANÇA (37.6): Empresa não autorizada para movimentação de estoque.';
    END IF;
    IF NOT public.has_company_permission('can_move_stock') THEN
      RAISE EXCEPTION 'BLOQUEIO DE SEGURANÇA (37.6): Permissão can_move_stock exigida.';
    END IF;
    p_actor_user_id := auth.uid();
    -- Exceção de negativo nunca é pedida direto pelo cliente: só RPCs
    -- internas autorizadas (sincronização offline) em contexto confiável.
    IF COALESCE(p_allow_negative, false) THEN
      RAISE EXCEPTION 'BLOQUEIO DE SEGURANÇA (38.4): Estoque negativo só é aceito na sincronização offline autorizada.';
    END IF;
  END IF;

  PERFORM set_config('nexa.trusted_rpc', 'true', true);

  -- Tipo x sinal: cada origem da tabela 38.2 tem direção definida.
  IF p_movement_type = 'sale' THEN
    -- Venda baixa o físico; na confirmação de reserva, libera o reservado
    -- na mesma movimentação (disponível não muda).
    IF v_delta >= 0 OR v_reserved_delta > 0 OR v_damaged_delta <> 0 THEN
      RAISE EXCEPTION 'Venda exige saída do físico (delta negativo).';
    END IF;
  ELSIF p_movement_type = 'purchase_return' THEN
    -- Devolução ao fornecedor pode levar mercadoria avariada junto.
    IF v_delta >= 0 OR v_reserved_delta <> 0 OR v_damaged_delta > 0
       OR v_damaged_delta < v_delta THEN
      RAISE EXCEPTION 'Devolução ao fornecedor exige saída do físico (avariado no máximo igual à saída).';
    END IF;
  ELSIF p_movement_type = 'loss' THEN
    -- Perda some do físico; descarte de avariado baixa físico e avariado.
    IF v_delta >= 0 OR v_reserved_delta <> 0 OR v_damaged_delta > 0 THEN
      RAISE EXCEPTION 'Perda exige saída do físico sem aumentar reservado/avariado.';
    END IF;
  ELSIF p_movement_type IN ('opening', 'purchase', 'return', 'cancellation') THEN
    IF v_delta < 0 OR v_reserved_delta <> 0 OR v_damaged_delta < 0
       OR v_damaged_delta > v_delta THEN
      RAISE EXCEPTION 'Movimentação % exige entrada no físico (avariado no máximo igual à entrada).', p_movement_type;
    END IF;
    IF p_movement_type <> 'opening' AND v_delta = 0 THEN
      RAISE EXCEPTION 'Movimentação % exige quantidade maior que zero.', p_movement_type;
    END IF;
  ELSIF p_movement_type = 'damage' THEN
    IF v_delta <> 0 OR v_reserved_delta <> 0 OR v_damaged_delta <= 0 THEN
      RAISE EXCEPTION 'Avaria compromete o disponível sem baixar o físico (damaged_delta positivo).';
    END IF;
  ELSIF p_movement_type = 'reserve' THEN
    IF v_delta <> 0 OR v_damaged_delta <> 0 OR v_reserved_delta <= 0 THEN
      RAISE EXCEPTION 'Reserva compromete o disponível sem baixar o físico (reserved_delta positivo).';
    END IF;
  ELSIF p_movement_type = 'reserve_release' THEN
    IF v_delta <> 0 OR v_damaged_delta <> 0 OR v_reserved_delta >= 0 THEN
      RAISE EXCEPTION 'Liberação de reserva exige reserved_delta negativo.';
    END IF;
  ELSIF p_movement_type IN ('adjustment', 'transfer') THEN
    IF v_delta = 0 AND v_reserved_delta = 0 AND v_damaged_delta = 0 THEN
      RAISE EXCEPTION 'Movimentação % sem quantidade.', p_movement_type;
    END IF;
  ELSE
    RAISE EXCEPTION 'Tipo de movimentação de estoque inválido: %', p_movement_type;
  END IF;

  IF p_idempotency_key IS NOT NULL THEN
    SELECT id INTO v_existing_id
    FROM public.stock_ledger
    WHERE company_id = p_company_id AND idempotency_key = p_idempotency_key;

    IF v_existing_id IS NOT NULL THEN
      RETURN jsonb_build_object('ok', true, 'idempotent_replay', true, 'ledger_id', v_existing_id);
    END IF;
  END IF;

  -- Lock da linha: serializa caixas/pedidos concorrentes no mesmo produto.
  SELECT COALESCE(stock, 0), COALESCE(reserved_stock, 0),
         COALESCE(damaged_stock, 0), COALESCE(cost, 0)
  INTO v_curr_stock, v_curr_reserved, v_curr_damaged, v_curr_cost
  FROM public.products
  WHERE id = p_product_id AND company_id = p_company_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Produto % não encontrado ou pertence a outra empresa.', p_product_id;
  END IF;

  -- Recheca idempotência já com o lock (corrida com a mesma chave).
  IF p_idempotency_key IS NOT NULL THEN
    SELECT id INTO v_existing_id
    FROM public.stock_ledger
    WHERE company_id = p_company_id AND idempotency_key = p_idempotency_key;

    IF v_existing_id IS NOT NULL THEN
      RETURN jsonb_build_object('ok', true, 'idempotent_replay', true, 'ledger_id', v_existing_id);
    END IF;
  END IF;

  v_new_stock := ROUND(v_curr_stock + v_delta, 4);
  v_new_reserved := ROUND(v_curr_reserved + v_reserved_delta, 4);
  v_new_damaged := ROUND(v_curr_damaged + v_damaged_delta, 4);
  v_available_before := ROUND(v_curr_stock - v_curr_reserved - v_curr_damaged, 4);
  v_available_after := ROUND(v_new_stock - v_new_reserved - v_new_damaged, 4);
  v_effective_cost := ROUND(COALESCE(p_unit_cost, v_curr_cost), 4);
  v_new_cost := v_curr_cost;

  IF v_new_reserved < 0 THEN
    RAISE EXCEPTION 'Reserva do produto ficaria negativa (reservado atual: %).', v_curr_reserved;
  END IF;
  IF v_new_damaged < 0 THEN
    RAISE EXCEPTION 'Avariado do produto ficaria negativo (avariado atual: %).', v_curr_damaged;
  END IF;
  IF v_new_stock >= 0 AND v_new_damaged > v_new_stock
     AND NOT COALESCE(p_allow_negative, false) THEN
    RAISE EXCEPTION 'Avariado (%) não pode superar o físico (%).', v_new_damaged, v_new_stock;
  END IF;

  -- Política 38.4: rejeita o que piora o disponível abaixo de zero.
  -- Entradas que apenas reduzem uma divergência antiga continuam aceitas.
  IF v_available_after < 0 AND v_available_after < v_available_before THEN
    IF NOT COALESCE(p_allow_negative, false) THEN
      RAISE EXCEPTION
        'Estoque insuficiente: disponível % (físico %, reservado %, avariado %), operação exige %.',
        v_available_before, v_curr_stock, v_curr_reserved, v_curr_damaged,
        ROUND(v_available_before - v_available_after, 4);
    END IF;
    v_divergence := ROUND(
      GREATEST(-v_available_after, 0) - GREATEST(-v_available_before, 0), 4
    );
  END IF;

  IF p_update_avg_cost AND v_delta > 0 AND v_effective_cost >= 0 THEN
    -- Entrada valorada (ex.: recebimento de compra): média ponderada pelo
    -- saldo anterior + nova quantidade/custo (38.8).
    IF (GREATEST(v_curr_stock, 0) + v_delta) > 0 THEN
      v_new_cost := ROUND(
        ((GREATEST(v_curr_stock, 0) * v_curr_cost) + (v_delta * v_effective_cost))
        / (GREATEST(v_curr_stock, 0) + v_delta),
        4
      );
    ELSE
      v_new_cost := v_effective_cost;
    END IF;
  ELSIF p_update_avg_cost AND v_delta < 0 AND v_effective_cost >= 0 THEN
    -- Saída valorada (ex.: devolução ao fornecedor pelo custo da compra
    -- original): remove o valor da mercadoria que saiu e recalcula a média
    -- do saldo restante. Sem saldo restante, mantém o custo vigente.
    IF v_new_stock > 0 AND v_curr_stock > 0 THEN
      v_new_cost := ROUND(
        GREATEST(
          (GREATEST(v_curr_stock, 0) * v_curr_cost) + (v_delta * v_effective_cost),
          0
        ) / v_new_stock,
        4
      );
    END IF;
  END IF;

  BEGIN
    INSERT INTO public.stock_ledger (
      company_id, product_id, movement_type, quantity_delta,
      reserved_delta, damaged_delta,
      balance_before, balance_after, reserved_after, damaged_after,
      available_after, divergence_quantity, unit_cost,
      reference_type, reference_id, idempotency_key, reason, actor_user_id
    ) VALUES (
      p_company_id, p_product_id, p_movement_type, v_delta,
      v_reserved_delta, v_damaged_delta,
      v_curr_stock, v_new_stock, v_new_reserved, v_new_damaged,
      v_available_after, v_divergence, v_effective_cost,
      p_reference_type, p_reference_id, p_idempotency_key, p_reason, p_actor_user_id
    )
    RETURNING id INTO v_ledger_id;
  EXCEPTION WHEN unique_violation THEN
    -- Mesma chave gravada por transação concorrente: replay, sem duplicar.
    SELECT id INTO v_existing_id
    FROM public.stock_ledger
    WHERE company_id = p_company_id AND idempotency_key = p_idempotency_key;
    RETURN jsonb_build_object('ok', true, 'idempotent_replay', true, 'ledger_id', v_existing_id);
  END;

  PERFORM set_config('nexa.stock_ledger_authorized', 'true', true);

  UPDATE public.products
  SET stock = v_new_stock,
      reserved_stock = v_new_reserved,
      damaged_stock = v_new_damaged,
      cost = v_new_cost,
      stock_revision = COALESCE(stock_revision, 1) + 1,
      updated_at = now()
  WHERE id = p_product_id AND company_id = p_company_id;

  RETURN jsonb_build_object(
    'ok', true,
    'ledger_id', v_ledger_id,
    'balance_before', v_curr_stock,
    'balance_after', v_new_stock,
    'reserved_after', v_new_reserved,
    'damaged_after', v_new_damaged,
    'available_before', v_available_before,
    'available_after', v_available_after,
    'divergence_quantity', v_divergence,
    'cost', v_new_cost
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.apply_stock_movement_tx(uuid, uuid, text, numeric, numeric, text, text, text, text, uuid, boolean, numeric, numeric, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.apply_stock_movement_tx(uuid, uuid, text, numeric, numeric, text, text, text, text, uuid, boolean, numeric, numeric, boolean) FROM anon;
GRANT EXECUTE ON FUNCTION public.apply_stock_movement_tx(uuid, uuid, text, numeric, numeric, text, text, text, text, uuid, boolean, numeric, numeric, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.apply_stock_movement_tx(uuid, uuid, text, numeric, numeric, text, text, text, text, uuid, boolean, numeric, numeric, boolean) TO service_role;

-- 6. Guard cobrindo todas as colunas de quantidade + abertura ---------------
CREATE OR REPLACE FUNCTION public.guard_direct_product_stock_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF NEW.stock IS DISTINCT FROM OLD.stock
     OR NEW.reserved_stock IS DISTINCT FROM OLD.reserved_stock
     OR NEW.damaged_stock IS DISTINCT FROM OLD.damaged_stock
     OR NEW.committed_stock IS DISTINCT FROM OLD.committed_stock THEN
    IF NOT public.is_trusted_mutation()
       AND COALESCE(current_setting('nexa.stock_ledger_authorized', true), 'false') <> 'true' THEN
      RAISE EXCEPTION 'BLOQUEIO DE SEGURANÇA (37.5/38.2): Alteração direta de estoque bloqueada. Utilize apply_stock_movement_tx ou reservas autorizadas.';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_guard_direct_product_stock_update ON public.products;
CREATE TRIGGER trg_guard_direct_product_stock_update
  BEFORE UPDATE OF stock, reserved_stock, damaged_stock, committed_stock
  ON public.products
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_direct_product_stock_update();

-- Produto nasce zerado: saldo inicial só como movimentação de abertura.
CREATE OR REPLACE FUNCTION public.guard_product_opening_stock()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF NOT public.is_trusted_mutation()
     AND (COALESCE(NEW.stock, 0) <> 0
          OR COALESCE(NEW.reserved_stock, 0) <> 0
          OR COALESCE(NEW.damaged_stock, 0) <> 0
          OR COALESCE(NEW.committed_stock, 0) <> 0) THEN
    RAISE EXCEPTION 'BLOQUEIO (38.2): Produto nasce com estoque zerado; saldo inicial entra como movimentação de abertura (create_products_with_opening_stock_tx).';
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_guard_product_opening_stock ON public.products;
CREATE TRIGGER trg_guard_product_opening_stock
  BEFORE INSERT ON public.products
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_product_opening_stock();

-- 7. Criar produtos com saldo de abertura no ledger (atômico) ----------------
-- Usado por cadastro, importação CSV e onboarding: insere zerado e registra
-- 'opening' pelo núcleo na mesma transação. Empresa derivada da sessão.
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
      damaged_stock, committed_stock, min_stock, ideal_stock, active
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
      COALESCE((v_item ->> 'active')::boolean, true)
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

-- 8. adjust_stock: wrapper fino do núcleo, com permissão no banco ------------
-- in/entrada = ajuste de entrada; out/saida = ajuste de saída (rejeita
-- acima do disponível); loss/perda = perda (some do físico);
-- damage/avaria = avaria (sai do disponível, fica no físico);
-- adjust/ajuste = inventário (define o físico; delta calculado sob lock).
CREATE OR REPLACE FUNCTION public.adjust_stock(
  _product uuid,
  _kind text,
  _qty numeric,
  _reason text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  _comp uuid := public.current_company_id();
  v_current numeric(14,4);
  v_qty numeric(14,4) := ROUND(COALESCE(_qty, 0), 4);
  v_kind text := lower(trim(COALESCE(_kind, '')));
BEGIN
  IF auth.uid() IS NULL OR _comp IS NULL THEN
    RAISE EXCEPTION 'Empresa não identificada.';
  END IF;
  IF NOT public.has_company_permission('can_move_stock') THEN
    RAISE EXCEPTION 'BLOQUEIO DE SEGURANÇA (38.2): Permissão can_move_stock exigida para movimentar estoque.';
  END IF;
  IF NULLIF(trim(coalesce(_reason, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Informe o motivo da movimentação de estoque.';
  END IF;

  -- Lock antes de calcular o delta do inventário (o núcleo relê sob o
  -- mesmo lock, na mesma transação).
  SELECT COALESCE(stock, 0) INTO v_current
  FROM public.products
  WHERE id = _product AND company_id = _comp
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Acesso negado: produto não pertence à sua empresa.';
  END IF;

  PERFORM set_config('nexa.trusted_rpc', 'true', true);

  IF v_kind IN ('in', 'entrada') THEN
    IF v_qty <= 0 THEN RAISE EXCEPTION 'Informe uma quantidade válida.'; END IF;
    PERFORM public.apply_stock_movement_tx(
      _comp, _product, 'adjustment', v_qty, NULL,
      'manual_adjustment', _product::text, NULL, trim(_reason), auth.uid()
    );
  ELSIF v_kind IN ('out', 'saida') THEN
    IF v_qty <= 0 THEN RAISE EXCEPTION 'Informe uma quantidade válida.'; END IF;
    PERFORM public.apply_stock_movement_tx(
      _comp, _product, 'adjustment', -v_qty, NULL,
      'manual_adjustment', _product::text, NULL, trim(_reason), auth.uid()
    );
  ELSIF v_kind IN ('loss', 'perda') THEN
    IF v_qty <= 0 THEN RAISE EXCEPTION 'Informe uma quantidade válida.'; END IF;
    PERFORM public.apply_stock_movement_tx(
      _comp, _product, 'loss', -v_qty, NULL,
      'manual_loss', _product::text, NULL, trim(_reason), auth.uid()
    );
  ELSIF v_kind IN ('damage', 'avaria') THEN
    IF v_qty <= 0 THEN RAISE EXCEPTION 'Informe uma quantidade válida.'; END IF;
    PERFORM public.apply_stock_movement_tx(
      _comp, _product, 'damage', 0, NULL,
      'manual_damage', _product::text, NULL, trim(_reason), auth.uid(),
      false, 0, v_qty
    );
  ELSIF v_kind IN ('adjust', 'ajuste', 'inventory', 'inventario') THEN
    IF v_qty < 0 THEN
      RAISE EXCEPTION 'Estoque não pode ser negativo.';
    END IF;
    IF v_qty = v_current THEN
      RETURN;
    END IF;
    PERFORM public.apply_stock_movement_tx(
      _comp, _product, 'adjustment', v_qty - v_current, NULL,
      'inventory', _product::text, NULL, trim(_reason), auth.uid()
    );
  ELSE
    RAISE EXCEPTION 'Tipo de movimentação inválido: %', _kind;
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.adjust_stock(uuid, text, numeric, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.adjust_stock(uuid, text, numeric, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.adjust_stock(uuid, text, numeric, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.adjust_stock(uuid, text, numeric, text) TO service_role;

-- 9. checkout_sale_v2 sobre o núcleo ------------------------------------------
-- Mantém o contrato e a atomicidade atuais (cabeçalho + itens + pagamentos
-- numa transação; redesenho de finalização/idempotência é a unidade 3) e
-- troca a baixa truncada por movimentação 'sale' no núcleo: itens
-- agregados e travados em ordem de product_id, rejeição acima do
-- disponível (reserva online não é consumida pelo PDV). Na sincronização
-- offline (terminal provisionado ativo + client_operation_id), a venda já
-- aconteceu fisicamente: não rejeita, grava a divergência quantificada no
-- ledger e em offline_stock_divergences na mesma transação.
DROP FUNCTION IF EXISTS public.checkout_sale_v2(
  jsonb, jsonb, numeric, numeric, numeric, numeric, integer, boolean,
  text, text, text, text
);

CREATE OR REPLACE FUNCTION public.checkout_sale_v2(
  _items jsonb,
  _payments jsonb,
  _discount numeric DEFAULT 0,
  _surcharge numeric DEFAULT 0,
  _delivery_fee numeric DEFAULT 0,
  _service_fee numeric DEFAULT 0,
  _split_people integer DEFAULT 1,
  _allow_partial boolean DEFAULT false,
  _idempotency_key text DEFAULT NULL::text,
  _customer_name text DEFAULT NULL::text,
  _customer_address text DEFAULT NULL::text,
  _customer_phone text DEFAULT NULL::text,
  _client_operation_id text DEFAULT NULL::text,
  _offline_terminal_id text DEFAULT NULL::text,
  _offline_created_at timestamptz DEFAULT NULL::timestamp with time zone
)
RETURNS TABLE(sale_id uuid, number bigint)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  _comp uuid := public.auth_company_id();
  _uid uuid := auth.uid();
  _session_id uuid;
  _idem_uuid uuid;
  _existing_id uuid;
  _existing_num bigint;
  _sale_id uuid;
  _sale_num bigint;
  _subtotal numeric := 0;
  _grand_total numeric := 0;
  _total_paid numeric := 0;
  _cash_paid numeric := 0;
  _change numeric := 0;
  _remaining numeric := 0;
  _primary_method text := 'dinheiro';
  _pay_count integer := 0;
  _item jsonb;
  _pay jsonb;
  _prod_id uuid;
  _prod_name text;
  _qty numeric;
  _price numeric;
  _offline boolean := NULLIF(trim(coalesce(_offline_terminal_id, '')), '') IS NOT NULL;
  _line record;
  _movement jsonb;
BEGIN
  IF _comp IS NULL THEN
    RAISE EXCEPTION 'Empresa não identificada.';
  END IF;

  IF _offline THEN
    IF NULLIF(trim(coalesce(_client_operation_id, '')), '') IS NULL THEN
      RAISE EXCEPTION 'Sincronização offline exige o identificador permanente da operação.';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.offline_terminals
      WHERE company_id = _comp
        AND terminal_id = trim(_offline_terminal_id)
        AND status = 'active'
    ) THEN
      RAISE EXCEPTION 'Terminal offline não provisionado ou inativo para esta empresa.';
    END IF;
  END IF;

  IF _idempotency_key IS NOT NULL AND TRIM(_idempotency_key) <> '' THEN
    BEGIN
      _idem_uuid := TRIM(_idempotency_key)::uuid;
    EXCEPTION WHEN others THEN
      _idem_uuid := md5(TRIM(_idempotency_key))::uuid;
    END;

    SELECT s.id, s.number INTO _existing_id, _existing_num
    FROM public.sales s
    WHERE s.company_id = _comp AND s.idempotency_key = _idem_uuid
    LIMIT 1;

    IF _existing_id IS NOT NULL THEN
      RETURN QUERY SELECT _existing_id, _existing_num;
      RETURN;
    END IF;
  END IF;

  SELECT cs.id INTO _session_id
  FROM public.cash_sessions cs
  WHERE cs.company_id = _comp AND cs.status = 'open'
  ORDER BY cs.opened_at DESC
  LIMIT 1;

  IF _session_id IS NULL THEN
    RAISE EXCEPTION 'Nenhum caixa aberto encontrado.';
  END IF;

  FOR _item IN SELECT * FROM jsonb_array_elements(COALESCE(_items, '[]'::jsonb))
  LOOP
    _qty := COALESCE((_item->>'qty')::numeric, 0);
    _price := COALESCE((_item->>'price')::numeric, 0);
    IF _qty <= 0 THEN
      RAISE EXCEPTION 'Quantidade inválida no item da venda.';
    END IF;
    _subtotal := _subtotal + (_qty * _price);
  END LOOP;

  _grand_total := GREATEST(0, ROUND(_subtotal - COALESCE(_discount, 0) + COALESCE(_surcharge, 0) + COALESCE(_delivery_fee, 0) + COALESCE(_service_fee, 0), 2));

  FOR _pay IN SELECT * FROM jsonb_array_elements(COALESCE(_payments, '[]'::jsonb))
  LOOP
    _pay_count := _pay_count + 1;
    _total_paid := _total_paid + COALESCE((_pay->>'amount')::numeric, 0);
    IF (_pay->>'method') = 'dinheiro' THEN
      _cash_paid := _cash_paid + COALESCE((_pay->>'amount')::numeric, 0);
    END IF;
    IF _pay_count = 1 THEN
      _primary_method := COALESCE(_pay->>'method', 'dinheiro');
    END IF;
  END LOOP;

  IF _pay_count > 1 THEN
    _primary_method := 'multiplo';
  END IF;

  IF NOT COALESCE(_allow_partial, false) AND (_total_paid + 0.009) < _grand_total THEN
    RAISE EXCEPTION 'Valor pago (%) é menor que o total da venda (%).', _total_paid, _grand_total;
  END IF;

  IF _total_paid > _grand_total AND _cash_paid > 0 THEN
    _change := LEAST(_cash_paid, ROUND(_total_paid - _grand_total, 2));
  END IF;

  _remaining := GREATEST(0, ROUND(_grand_total - _total_paid, 2));

  SELECT COALESCE(MAX(s.number), 0) + 1 INTO _sale_num
  FROM public.sales s
  WHERE s.company_id = _comp;

  -- Contexto confiável explícito (substitui o patch por regex da 37.5
  -- neste fluxo): as gravações abaixo são do checkout autorizado.
  PERFORM set_config('nexa.trusted_rpc', 'true', true);

  INSERT INTO public.sales (
    company_id, session_id, user_id, number,
    subtotal, discount, surcharge, delivery_fee, service_fee,
    total, payment_method, amount_paid, change_amount, remaining_amount,
    split_people, status, idempotency_key,
    customer_name, customer_address, customer_phone,
    client_operation_id, synced_from_offline, offline_terminal_id,
    offline_created_at
  )
  VALUES (
    _comp, _session_id, _uid, _sale_num,
    ROUND(_subtotal, 2), COALESCE(_discount, 0), COALESCE(_surcharge, 0), COALESCE(_delivery_fee, 0), COALESCE(_service_fee, 0),
    _grand_total, _primary_method, ROUND(_total_paid, 2), _change, _remaining,
    GREATEST(1, COALESCE(_split_people, 1)), 'completed', _idem_uuid,
    NULLIF(TRIM(COALESCE(_customer_name, '')), ''),
    NULLIF(TRIM(COALESCE(_customer_address, '')), ''),
    NULLIF(TRIM(COALESCE(_customer_phone, '')), ''),
    NULLIF(trim(coalesce(_client_operation_id, '')), ''),
    _offline,
    NULLIF(trim(coalesce(_offline_terminal_id, '')), ''),
    _offline_created_at
  )
  RETURNING id INTO _sale_id;

  FOR _item IN SELECT * FROM jsonb_array_elements(COALESCE(_items, '[]'::jsonb))
  LOOP
    _prod_id := (_item->>'id')::uuid;
    _qty := COALESCE((_item->>'qty')::numeric, 0);
    _price := COALESCE((_item->>'price')::numeric, 0);

    SELECT p.name INTO _prod_name
    FROM public.products p
    WHERE p.id = _prod_id AND p.company_id = _comp;

    IF _prod_name IS NULL THEN
      RAISE EXCEPTION 'Produto % não encontrado ou pertence a outra empresa.', _prod_id;
    END IF;

    INSERT INTO public.sale_items (
      sale_id, product_id, product_name, quantity, unit_price, total
    )
    VALUES (
      _sale_id, _prod_id, _prod_name, _qty, _price, ROUND(_qty * _price, 2)
    );
  END LOOP;

  -- Baixa pelo núcleo, agregada por produto e em ordem determinística de
  -- lock: dois caixas com carrinhos cruzados não deadlockam nem vendem a
  -- mesma unidade; acima do disponível, a venda inteira é rejeitada.
  FOR _line IN
    SELECT (elem ->> 'id')::uuid AS product_id,
           SUM(COALESCE((elem ->> 'qty')::numeric, 0)) AS quantity
    FROM jsonb_array_elements(COALESCE(_items, '[]'::jsonb)) AS elem
    GROUP BY 1
    ORDER BY 1
  LOOP
    _movement := public.apply_stock_movement_tx(
      p_company_id := _comp,
      p_product_id := _line.product_id,
      p_movement_type := 'sale',
      p_quantity_delta := -_line.quantity,
      p_reference_type := CASE WHEN _offline THEN 'offline_sale' ELSE 'sale' END,
      p_reference_id := _sale_id::text,
      p_idempotency_key := 'sale:' || _sale_id::text || ':' || _line.product_id::text,
      p_reason := CASE WHEN _offline
        THEN format('Venda offline sincronizada #%s (terminal %s)', _sale_num, trim(_offline_terminal_id))
        ELSE format('Venda #%s', _sale_num) END,
      p_actor_user_id := _uid,
      p_allow_negative := _offline
    );

    IF _offline AND COALESCE((_movement ->> 'divergence_quantity')::numeric, 0) > 0 THEN
      SELECT p.name INTO _prod_name FROM public.products p WHERE p.id = _line.product_id;
      INSERT INTO public.offline_stock_divergences (
        company_id, terminal_id, client_operation_id, sale_id, product_id,
        product_name, expected_local_stock, central_stock_at_sync,
        sold_offline_qty, resolution_status
      ) VALUES (
        _comp, trim(_offline_terminal_id), trim(_client_operation_id),
        _sale_id, _line.product_id, COALESCE(_prod_name, 'Produto'), NULL,
        COALESCE((_movement ->> 'balance_before')::numeric, 0),
        _line.quantity, 'pending_review'
      );
    END IF;
  END LOOP;

  FOR _pay IN SELECT * FROM jsonb_array_elements(COALESCE(_payments, '[]'::jsonb))
  LOOP
    INSERT INTO public.sale_payments (company_id, sale_id, method, amount)
    VALUES (_comp, _sale_id, COALESCE(_pay->>'method', 'dinheiro'), COALESCE((_pay->>'amount')::numeric, 0));
  END LOOP;

  RETURN QUERY SELECT _sale_id, _sale_num;
END;
$function$;

REVOKE ALL ON FUNCTION public.checkout_sale_v2(jsonb, jsonb, numeric, numeric, numeric, numeric, integer, boolean, text, text, text, text, text, text, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.checkout_sale_v2(jsonb, jsonb, numeric, numeric, numeric, numeric, integer, boolean, text, text, text, text, text, text, timestamptz) FROM anon;
GRANT EXECUTE ON FUNCTION public.checkout_sale_v2(jsonb, jsonb, numeric, numeric, numeric, numeric, integer, boolean, text, text, text, text, text, text, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.checkout_sale_v2(jsonb, jsonb, numeric, numeric, numeric, numeric, integer, boolean, text, text, text, text, text, text, timestamptz) TO service_role;

-- 10. cancel_sale sobre o núcleo ----------------------------------------------
-- Corrige o insert quebrado em stock_movements (colunas inexistentes) e
-- devolve só o que ainda não foi estornado (sem retorno em dobro).
CREATE OR REPLACE FUNCTION public.cancel_sale(
  _sale_id uuid,
  _reason text DEFAULT 'Cancelamento operacional'
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  _line record;
  _comp uuid := public.auth_company_id();
  _uid uuid := auth.uid();
BEGIN
  IF _uid IS NULL OR _comp IS NULL THEN
    RAISE EXCEPTION 'Não autenticado.';
  END IF;

  IF trim(COALESCE(_reason, '')) = '' THEN
    RAISE EXCEPTION 'Informe o motivo do cancelamento.';
  END IF;

  PERFORM public.check_rate_limit('cancel_sale', 10, 60);
  PERFORM set_config('nexa.trusted_rpc', 'true', true);

  UPDATE public.sales
  SET status = 'cancelled'
  WHERE id = _sale_id
    AND company_id = _comp
    AND status IN ('completed', 'concluida');

  IF NOT FOUND THEN
    INSERT INTO public.security_logs (user_id, company_id, event_type, details)
    VALUES (_uid, _comp, 'UNAUTHORIZED_CANCEL_ATTEMPT', 'Tentativa de cancelar venda inexistente, já cancelada ou de outra empresa: ' || COALESCE(_sale_id::text, 'null'));
    RAISE EXCEPTION 'Venda não encontrada, já cancelada ou pertence a outra empresa.';
  END IF;

  FOR _line IN
    SELECT si.product_id,
           SUM(si.quantity - COALESCE(si.refunded_qty, 0)) AS quantity
    FROM public.sale_items si
    WHERE si.sale_id = _sale_id
    GROUP BY si.product_id
    HAVING SUM(si.quantity - COALESCE(si.refunded_qty, 0)) > 0
    ORDER BY si.product_id
  LOOP
    PERFORM public.apply_stock_movement_tx(
      p_company_id := _comp,
      p_product_id := _line.product_id,
      p_movement_type := 'cancellation',
      p_quantity_delta := _line.quantity,
      p_reference_type := 'sale_cancel',
      p_reference_id := _sale_id::text,
      p_idempotency_key := 'cancel_sale:' || _sale_id::text || ':' || _line.product_id::text,
      p_reason := 'Cancelamento: ' || trim(_reason),
      p_actor_user_id := _uid
    );
  END LOOP;

  INSERT INTO public.audit_logs (company_id, user_id, entity_type, entity_id, action, details)
  VALUES (_comp, _uid, 'sale', _sale_id, 'SALE_CANCELLED', 'Venda cancelada. Motivo: ' || trim(_reason));
END;
$function$;

REVOKE ALL ON FUNCTION public.cancel_sale(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cancel_sale(uuid, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.cancel_sale(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_sale(uuid, text) TO service_role;

-- 11. process_sale_refund sobre o núcleo --------------------------------------
-- Corrige o estorno integral quebrado (insert com 5 colunas e 7 valores).
-- Devolução revendável volta ao disponível; devolução não revendável
-- (_return_to_stock = false) volta ao físico como AVARIADO — não some do
-- controle nem volta automaticamente ao disponível (38.3/38.15).
CREATE OR REPLACE FUNCTION public.process_sale_refund(
  _sale_id uuid,
  _reason text,
  _manager_pin text,
  _items jsonb DEFAULT NULL::jsonb,
  _return_to_stock boolean DEFAULT true,
  _idempotency_key uuid DEFAULT NULL::uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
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

  PERFORM set_config('nexa.trusted_rpc', 'true', true);

  INSERT INTO public.sale_refunds (
    company_id, sale_id, operator_id, authorized_by_role,
    refund_type, refunded_amount, refund_reason, idempotency_key
  )
  VALUES (_comp, _sale_id, _uid, 'gerente', 'parcial', 0, trim(_reason), _idempotency_key)
  RETURNING id INTO _refund_id;

  IF _items IS NULL OR jsonb_array_length(_items) = 0 THEN
    FOR si IN
      SELECT * FROM public.sale_items WHERE sale_id = _sale_id
      ORDER BY product_id, id
      FOR UPDATE
    LOOP
      qty_to_refund := si.quantity - COALESCE(si.refunded_qty, 0);
      IF qty_to_refund > 0 THEN
        item_unit_price := COALESCE(si.unit_price, si.price, 0);
        item_subtotal := ROUND(item_unit_price * qty_to_refund, 2);
        _refund_total := ROUND(_refund_total + item_subtotal, 2);

        UPDATE public.sale_items SET refunded_qty = COALESCE(refunded_qty, 0) + qty_to_refund WHERE id = si.id;

        INSERT INTO public.sale_refund_items (refund_id, sale_item_id, product_id, quantity, unit_price, subtotal, returned_to_stock)
        VALUES (_refund_id, si.id, si.product_id, qty_to_refund, item_unit_price, item_subtotal, _return_to_stock);

        PERFORM public.apply_stock_movement_tx(
          p_company_id := _comp,
          p_product_id := si.product_id,
          p_movement_type := 'return',
          p_quantity_delta := qty_to_refund,
          p_reference_type := 'sale_refund',
          p_reference_id := _refund_id::text,
          p_idempotency_key := 'refund:' || _refund_id::text || ':' || si.id::text,
          p_reason := CASE WHEN _return_to_stock
            THEN 'Estorno integral: ' || trim(_reason)
            ELSE 'Estorno integral (avariado): ' || trim(_reason) END,
          p_actor_user_id := _uid,
          p_damaged_delta := CASE WHEN _return_to_stock THEN 0 ELSE qty_to_refund END
        );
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

      PERFORM public.apply_stock_movement_tx(
        p_company_id := _comp,
        p_product_id := si.product_id,
        p_movement_type := 'return',
        p_quantity_delta := req_item.qty,
        p_reference_type := 'sale_refund',
        p_reference_id := _refund_id::text,
        p_idempotency_key := 'refund:' || _refund_id::text || ':' || si.id::text,
        p_reason := CASE WHEN _return_to_stock
          THEN 'Estorno parcial: ' || trim(_reason)
          ELSE 'Estorno parcial (avariado): ' || trim(_reason) END,
        p_actor_user_id := _uid,
        p_damaged_delta := CASE WHEN _return_to_stock THEN 0 ELSE req_item.qty END
      );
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

REVOKE ALL ON FUNCTION public.process_sale_refund(uuid, text, text, jsonb, boolean, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.process_sale_refund(uuid, text, text, jsonb, boolean, uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.process_sale_refund(uuid, text, text, jsonb, boolean, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.process_sale_refund(uuid, text, text, jsonb, boolean, uuid) TO service_role;

-- 12. Pedidos omnichannel (Nexa Connect) sobre o núcleo -----------------------
-- Corrige o bug stock_movements.type x kind que quebrava pedido pago,
-- confirmação de reservado e cancelamento de pedido baixado. Reserva
-- compromete o disponível sem baixar o físico; confirmação baixa o físico
-- e libera a reserva na mesma movimentação; cancelamento libera/devolve
-- pelo núcleo. Lock ordenado por product_id (agregado).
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
  p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_order_id uuid;
  v_order_number bigint;
  v_item jsonb;
  v_prod record;
  v_qty numeric;
  v_unit_price numeric;
  v_item_discount numeric;
  v_item_total numeric;
  v_subtotal numeric := 0;
  v_total numeric := 0;
  v_initial_status text;
  v_stock_mode text;
  v_line record;
BEGIN
  -- Etapa 37.2: Nunca confiar em p_company_id enviado pelo frontend/usuário autenticado
  IF auth.uid() IS NOT NULL AND NOT public.is_superadmin() THEN
    IF p_company_id IS DISTINCT FROM public.current_company_id() THEN
      RAISE EXCEPTION 'Violação de isolamento multi-tenant: p_company_id não pertence à sessão autenticada.';
    END IF;
  END IF;
  IF p_company_id IS NULL THEN
    RAISE EXCEPTION 'Empresa alvo (p_company_id) obrigatória.';
  END IF;
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Pedido omnichannel deve conter ao menos um item válido.';
  END IF;

  PERFORM set_config('nexa.trusted_rpc', 'true', true);

  v_initial_status := CASE WHEN p_payment_status = 'paid' THEN 'confirmed' ELSE 'awaiting_payment' END;
  v_stock_mode := CASE WHEN p_payment_status = 'paid' THEN 'deducted' ELSE 'reserved' END;

  INSERT INTO public.omnichannel_orders (
    company_id, integration_provider, channel, external_order_id,
    customer_name, customer_document, customer_phone, customer_email, delivery_address,
    discount_amount, shipping_amount, payment_method, payment_status,
    order_status, delivery_status, stock_status, notes, metadata
  ) VALUES (
    p_company_id,
    COALESCE(NULLIF(p_provider, ''), 'ecommerce_whitelabel'),
    COALESCE(NULLIF(p_channel, ''), 'ecommerce'),
    p_external_order_id,
    COALESCE(NULLIF(p_customer->>'name', ''), 'Cliente Online'),
    p_customer->>'document',
    p_customer->>'phone',
    p_customer->>'email',
    COALESCE(p_customer->'address', '{}'::jsonb),
    COALESCE(p_discount, 0),
    COALESCE(p_shipping, 0),
    COALESCE(NULLIF(p_payment_method, ''), 'online'),
    COALESCE(NULLIF(p_payment_status, ''), 'pending'),
    v_initial_status,
    'pending',
    v_stock_mode,
    p_notes,
    COALESCE(p_metadata, '{}'::jsonb)
  )
  RETURNING id, order_number INTO v_order_id, v_order_number;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := COALESCE((v_item->>'quantity')::numeric, (v_item->>'qty')::numeric, 0);
    IF v_qty <= 0 THEN
      RAISE EXCEPTION 'Quantidade inválida para o item %', COALESCE(v_item->>'sku', v_item->>'product_id', 'desconhecido');
    END IF;

    SELECT id, name, sku, barcode, unit, price, online_price, active
    INTO v_prod
    FROM public.products
    WHERE company_id = p_company_id
      AND (
        (v_item->>'product_id' IS NOT NULL AND id = (v_item->>'product_id')::uuid)
        OR (v_item->>'sku' IS NOT NULL AND sku = v_item->>'sku')
        OR (v_item->>'barcode' IS NOT NULL AND barcode = v_item->>'barcode')
      )
    LIMIT 1;

    IF NOT FOUND OR NOT v_prod.active THEN
      RAISE EXCEPTION 'Produto não encontrado ou inativo: %', COALESCE(v_item->>'sku', v_item->>'product_id');
    END IF;

    v_unit_price := COALESCE((v_item->>'unit_price')::numeric, v_prod.online_price, v_prod.price, 0);
    v_item_discount := COALESCE((v_item->>'discount')::numeric, 0);
    v_item_total := GREATEST(0, (v_qty * v_unit_price) - v_item_discount);
    v_subtotal := v_subtotal + v_item_total;

    INSERT INTO public.omnichannel_order_items (
      order_id, company_id, product_id, sku, product_name, unit,
      quantity, unit_price, discount_amount, total_price
    ) VALUES (
      v_order_id, p_company_id, v_prod.id, v_prod.sku, v_prod.name, COALESCE(v_prod.unit, 'UN'),
      v_qty, v_unit_price, v_item_discount, v_item_total
    );
  END LOOP;

  -- Estoque pelo núcleo, agregado e com lock ordenado: pedido pago baixa
  -- (rejeita acima do disponível); pendente reserva (compromete).
  FOR v_line IN
    SELECT product_id, SUM(quantity) AS quantity
    FROM public.omnichannel_order_items
    WHERE order_id = v_order_id
    GROUP BY product_id
    ORDER BY product_id
  LOOP
    IF p_payment_status = 'paid' THEN
      PERFORM public.apply_stock_movement_tx(
        p_company_id := p_company_id,
        p_product_id := v_line.product_id,
        p_movement_type := 'sale',
        p_quantity_delta := -v_line.quantity,
        p_reference_type := 'omnichannel_order',
        p_reference_id := v_order_id::text,
        p_idempotency_key := 'omni-sale:' || v_order_id::text || ':' || v_line.product_id::text,
        p_reason := format('Pedido Omnichannel #%s (%s)', v_order_number, p_external_order_id),
        p_actor_user_id := auth.uid()
      );
    ELSE
      PERFORM public.apply_stock_movement_tx(
        p_company_id := p_company_id,
        p_product_id := v_line.product_id,
        p_movement_type := 'reserve',
        p_quantity_delta := 0,
        p_reference_type := 'omnichannel_order',
        p_reference_id := v_order_id::text,
        p_idempotency_key := 'omni-reserve:' || v_order_id::text || ':' || v_line.product_id::text,
        p_reason := format('Reserva Pedido Omnichannel #%s (%s)', v_order_number, p_external_order_id),
        p_actor_user_id := auth.uid(),
        p_reserved_delta := v_line.quantity
      );

      INSERT INTO public.stock_reservations (
        company_id, product_id, order_id, external_reference, quantity, status, expires_at
      ) VALUES (
        p_company_id, v_line.product_id, v_order_id, p_external_order_id, v_line.quantity, 'reserved',
        now() + make_interval(mins => GREATEST(5, COALESCE(p_reserve_minutes, 30)))
      );
    END IF;
  END LOOP;

  v_total := GREATEST(0, v_subtotal - COALESCE(p_discount, 0) + COALESCE(p_shipping, 0));

  UPDATE public.omnichannel_orders
  SET subtotal = v_subtotal,
      total_amount = v_total,
      updated_at = now()
  WHERE id = v_order_id;

  INSERT INTO public.omnichannel_order_history (order_id, company_id, previous_status, new_status, actor, reason)
  VALUES (v_order_id, p_company_id, NULL, v_initial_status, p_provider, 'Pedido recebido via Nexa Connect API');

  INSERT INTO public.integration_outbox_events (company_id, event_type, aggregate_type, aggregate_id, payload)
  VALUES (
    p_company_id,
    'order.created',
    'omnichannel_order',
    v_order_id,
    jsonb_build_object(
      'order_id', v_order_id,
      'order_number', v_order_number,
      'external_order_id', p_external_order_id,
      'channel', p_channel,
      'order_status', v_initial_status,
      'payment_status', p_payment_status,
      'total_amount', v_total
    )
  );

  RETURN jsonb_build_object(
    'ok', true,
    'order_id', v_order_id,
    'order_number', v_order_number,
    'external_order_id', p_external_order_id,
    'order_status', v_initial_status,
    'payment_status', p_payment_status,
    'stock_status', v_stock_mode,
    'subtotal', v_subtotal,
    'total_amount', v_total
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.create_omnichannel_order_tx(uuid, text, text, text, jsonb, jsonb, numeric, numeric, text, text, integer, text, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.create_omnichannel_order_tx(uuid, text, text, text, jsonb, jsonb, numeric, numeric, text, text, integer, text, jsonb) FROM anon;
REVOKE ALL ON FUNCTION public.create_omnichannel_order_tx(uuid, text, text, text, jsonb, jsonb, numeric, numeric, text, text, integer, text, jsonb) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.create_omnichannel_order_tx(uuid, text, text, text, jsonb, jsonb, numeric, numeric, text, text, integer, text, jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.transition_omnichannel_order_tx(
  p_company_id uuid,
  p_order_id uuid,
  p_new_status text,
  p_reason text DEFAULT NULL::text,
  p_cancel_items jsonb DEFAULT NULL::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_order record;
  v_it record;
  v_line record;
  v_citem jsonb;
  v_cancel_qty numeric;
BEGIN
  -- Etapa 37.2: Nunca confiar em p_company_id enviado pelo frontend/usuário autenticado
  IF auth.uid() IS NOT NULL AND NOT public.is_superadmin() THEN
    IF p_company_id IS DISTINCT FROM public.current_company_id() THEN
      RAISE EXCEPTION 'Violação de isolamento multi-tenant: p_company_id não pertence à sessão autenticada.';
    END IF;
  END IF;
  IF p_company_id IS NULL THEN
    RAISE EXCEPTION 'Empresa alvo (p_company_id) obrigatória.';
  END IF;

  PERFORM set_config('nexa.trusted_rpc', 'true', true);

  SELECT * INTO v_order
  FROM public.omnichannel_orders
  WHERE id = p_order_id AND company_id = p_company_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido omnichannel não encontrado neste estabelecimento.';
  END IF;

  IF v_order.order_status IN ('cancelled', 'refunded') AND p_new_status IN ('cancelled', 'refunded') THEN
    RETURN jsonb_build_object('ok', true, 'order_id', v_order.id, 'order_status', v_order.order_status, 'idempotent', true);
  END IF;

  IF p_new_status = 'confirmed' AND v_order.stock_status = 'reserved' THEN
    -- Baixa o físico e libera a reserva na mesma movimentação: o
    -- disponível não muda e nada é truncado se a reserva sumiu.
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
        p_idempotency_key := 'omni-confirm:' || v_order.id::text || ':' || v_line.product_id::text,
        p_reason := format('Confirmação Pedido Omnichannel #%s', v_order.order_number),
        p_actor_user_id := auth.uid(),
        p_reserved_delta := -v_line.quantity
      );
    END LOOP;

    UPDATE public.stock_reservations
    SET status = 'confirmed', resolved_at = now()
    WHERE order_id = v_order.id AND status = 'reserved';

    UPDATE public.omnichannel_orders
    SET order_status = 'confirmed',
        payment_status = 'paid',
        stock_status = 'deducted',
        updated_at = now()
    WHERE id = v_order.id;

  ELSIF p_new_status IN ('cancelled', 'refunded') THEN
    IF p_cancel_items IS NOT NULL AND jsonb_array_length(p_cancel_items) > 0 THEN
      FOR v_citem IN SELECT * FROM jsonb_array_elements(p_cancel_items) LOOP
        v_cancel_qty := COALESCE((v_citem->>'quantity')::numeric, 0);
        SELECT * INTO v_it FROM public.omnichannel_order_items
        WHERE order_id = v_order.id AND product_id = (v_citem->>'product_id')::uuid
        ORDER BY id
        LIMIT 1
        FOR UPDATE;

        IF FOUND AND v_cancel_qty > 0 AND (v_it.quantity - v_it.cancelled_quantity) >= v_cancel_qty THEN
          UPDATE public.omnichannel_order_items
          SET cancelled_quantity = cancelled_quantity + v_cancel_qty
          WHERE id = v_it.id;

          IF v_order.stock_status = 'reserved' THEN
            PERFORM public.apply_stock_movement_tx(
              p_company_id := p_company_id,
              p_product_id := v_it.product_id,
              p_movement_type := 'reserve_release',
              p_quantity_delta := 0,
              p_reference_type := 'omnichannel_order_cancel',
              p_reference_id := v_order.id::text,
              p_idempotency_key := 'omni-release:' || v_order.id::text || ':' || v_it.id::text || ':' || (v_it.cancelled_quantity + v_cancel_qty)::text,
              p_reason := format('Cancelamento Parcial Pedido #%s', v_order.order_number),
              p_actor_user_id := auth.uid(),
              p_reserved_delta := -v_cancel_qty
            );
          ELSIF v_order.stock_status = 'deducted' THEN
            PERFORM public.apply_stock_movement_tx(
              p_company_id := p_company_id,
              p_product_id := v_it.product_id,
              p_movement_type := 'cancellation',
              p_quantity_delta := v_cancel_qty,
              p_reference_type := 'omnichannel_order_cancel',
              p_reference_id := v_order.id::text,
              p_idempotency_key := 'omni-cancel:' || v_order.id::text || ':' || v_it.id::text || ':' || (v_it.cancelled_quantity + v_cancel_qty)::text,
              p_reason := format('Cancelamento Parcial Pedido #%s', v_order.order_number),
              p_actor_user_id := auth.uid()
            );
          END IF;
        END IF;
      END LOOP;
    ELSE
      FOR v_line IN
        SELECT product_id, SUM(quantity - cancelled_quantity) AS quantity
        FROM public.omnichannel_order_items
        WHERE order_id = v_order.id
        GROUP BY product_id
        HAVING SUM(quantity - cancelled_quantity) > 0
        ORDER BY product_id
      LOOP
        IF v_order.stock_status = 'reserved' THEN
          PERFORM public.apply_stock_movement_tx(
            p_company_id := p_company_id,
            p_product_id := v_line.product_id,
            p_movement_type := 'reserve_release',
            p_quantity_delta := 0,
            p_reference_type := 'omnichannel_order_cancel',
            p_reference_id := v_order.id::text,
            p_idempotency_key := 'omni-release-full:' || v_order.id::text || ':' || v_line.product_id::text,
            p_reason := format('Cancelamento Pedido #%s', v_order.order_number),
            p_actor_user_id := auth.uid(),
            p_reserved_delta := -v_line.quantity
          );
        ELSIF v_order.stock_status = 'deducted' THEN
          PERFORM public.apply_stock_movement_tx(
            p_company_id := p_company_id,
            p_product_id := v_line.product_id,
            p_movement_type := 'cancellation',
            p_quantity_delta := v_line.quantity,
            p_reference_type := 'omnichannel_order_cancel',
            p_reference_id := v_order.id::text,
            p_idempotency_key := 'omni-cancel-full:' || v_order.id::text || ':' || v_line.product_id::text,
            p_reason := format('Cancelamento Pedido #%s', v_order.order_number),
            p_actor_user_id := auth.uid()
          );
        END IF;
      END LOOP;

      UPDATE public.omnichannel_order_items
      SET cancelled_quantity = quantity
      WHERE order_id = v_order.id;

      UPDATE public.stock_reservations
      SET status = 'released', resolved_at = now()
      WHERE order_id = v_order.id AND status = 'reserved';

      UPDATE public.omnichannel_orders
      SET order_status = p_new_status,
          payment_status = CASE WHEN p_new_status = 'refunded' THEN 'refunded' ELSE payment_status END,
          stock_status = 'released',
          updated_at = now()
      WHERE id = v_order.id;
    END IF;
  ELSE
    UPDATE public.omnichannel_orders
    SET order_status = p_new_status,
        delivery_status = CASE
          WHEN p_new_status = 'preparing' THEN 'packing'
          WHEN p_new_status = 'out_for_delivery' THEN 'dispatched'
          WHEN p_new_status = 'completed' THEN 'delivered'
          ELSE delivery_status
        END,
        updated_at = now()
    WHERE id = v_order.id;
  END IF;

  INSERT INTO public.omnichannel_order_history (order_id, company_id, previous_status, new_status, actor, reason)
  VALUES (v_order.id, p_company_id, v_order.order_status, p_new_status, 'api', p_reason);

  INSERT INTO public.integration_outbox_events (company_id, event_type, aggregate_type, aggregate_id, payload)
  VALUES (
    p_company_id,
    CASE WHEN p_new_status IN ('cancelled', 'refunded') THEN 'order.cancelled' ELSE 'order.updated' END,
    'omnichannel_order',
    v_order.id,
    jsonb_build_object(
      'order_id', v_order.id,
      'external_order_id', v_order.external_order_id,
      'previous_status', v_order.order_status,
      'order_status', p_new_status,
      'reason', p_reason
    )
  );

  RETURN jsonb_build_object('ok', true, 'order_id', v_order.id, 'order_status', p_new_status);
END;
$function$;

REVOKE ALL ON FUNCTION public.transition_omnichannel_order_tx(uuid, uuid, text, text, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.transition_omnichannel_order_tx(uuid, uuid, text, text, jsonb) FROM anon;
REVOKE ALL ON FUNCTION public.transition_omnichannel_order_tx(uuid, uuid, text, text, jsonb) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.transition_omnichannel_order_tx(uuid, uuid, text, text, jsonb) TO service_role;

-- 13. Expiração de reservas pelo núcleo ---------------------------------------
-- (Agendamento automático continua pendente — unidade 38.12; aqui a
-- liberação passa a gravar no ledger quando executada.)
CREATE OR REPLACE FUNCTION public.release_expired_stock_reservations()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_res record;
  v_count integer := 0;
BEGIN
  PERFORM set_config('nexa.trusted_rpc', 'true', true);

  FOR v_res IN
    SELECT * FROM public.stock_reservations
    WHERE status = 'reserved' AND expires_at <= now()
    ORDER BY product_id, id
    FOR UPDATE SKIP LOCKED
  LOOP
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

    IF v_res.order_id IS NOT NULL THEN
      UPDATE public.omnichannel_orders
      SET order_status = 'cancelled',
          stock_status = 'released',
          notes = COALESCE(notes || ' | ', '') || 'Reserva de estoque expirada automaticamente',
          updated_at = now()
      WHERE id = v_res.order_id AND order_status = 'awaiting_payment';
    END IF;

    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$function$;

REVOKE ALL ON FUNCTION public.release_expired_stock_reservations() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.release_expired_stock_reservations() FROM anon;
REVOKE ALL ON FUNCTION public.release_expired_stock_reservations() FROM authenticated;
GRANT EXECUTE ON FUNCTION public.release_expired_stock_reservations() TO service_role;

-- 14. Outbox de produto com a disponibilidade oficial -------------------------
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
  v_available := NEW.stock - COALESCE(NEW.reserved_stock, 0) - COALESCE(NEW.damaged_stock, 0);

  IF TG_OP = 'INSERT' THEN
    v_event := 'product.created';
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.stock IS DISTINCT FROM OLD.stock
       OR NEW.reserved_stock IS DISTINCT FROM OLD.reserved_stock
       OR NEW.damaged_stock IS DISTINCT FROM OLD.damaged_stock THEN
      INSERT INTO public.integration_outbox_events (company_id, event_type, aggregate_type, aggregate_id, payload)
      VALUES (
        NEW.company_id,
        'stock.updated',
        'product',
        NEW.id,
        jsonb_build_object(
          'product_id', NEW.id,
          'sku', NEW.sku,
          'barcode', NEW.barcode,
          'physical_stock', NEW.stock,
          'reserved_stock', NEW.reserved_stock,
          'damaged_stock', NEW.damaged_stock,
          'available_stock', v_available,
          'stock_revision', NEW.stock_revision
        )
      );
    END IF;

    IF NEW.price IS DISTINCT FROM OLD.price OR NEW.online_price IS DISTINCT FROM OLD.online_price THEN
      INSERT INTO public.integration_outbox_events (company_id, event_type, aggregate_type, aggregate_id, payload)
      VALUES (
        NEW.company_id,
        'price.updated',
        'product',
        NEW.id,
        jsonb_build_object(
          'product_id', NEW.id,
          'sku', NEW.sku,
          'pos_price', NEW.price,
          'online_price', COALESCE(NEW.online_price, NEW.price)
        )
      );
    END IF;

    v_event := 'product.updated';
  END IF;

  INSERT INTO public.integration_outbox_events (company_id, event_type, aggregate_type, aggregate_id, payload)
  VALUES (
    NEW.company_id,
    v_event,
    'product',
    NEW.id,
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
      'updated_at', NEW.updated_at
    )
  );

  RETURN NEW;
END;
$function$;

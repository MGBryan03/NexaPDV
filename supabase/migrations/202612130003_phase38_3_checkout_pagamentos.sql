-- ============================================================================
-- FASE 38.3 — CHECKOUT COMO OPERAÇÃO DO NÚCLEO + ID ÚNICO ONLINE/OFFLINE +
-- PAGAMENTOS COM ESTADO (38.5 + 38.6 + 38.13)
-- ----------------------------------------------------------------------------
-- Diagnóstico corrigido (auditoria Fase 38):
-- * 38.6: o ID da tentativa online (`sale-<ts>-<random>`, só em estado React)
--   era diferente do UUID criado para a fila offline. Resposta perdida após
--   o commit = segunda venda completa na sincronização. Agora existe UM
--   identificador permanente da operação (`client_operation_id`, UUID criado
--   no início da venda e persistido no terminal), usado na tentativa online,
--   na fila offline e em retries; o servidor reconhece a operação já
--   processada e devolve o resultado anterior, inclusive sob
--   `unique_violation` concorrente.
-- * 38.5: o checkout era atômico, mas preço/desconto/permissão eram confiados
--   ao cliente, a sessão de caixa era "a última aberta da empresa", variação
--   baixava o produto pai, a numeração era MAX(number)+1 sem lock e não havia
--   auditoria nem evento outbox `sale.created`. Agora o servidor valida
--   preço do catálogo, desconto do cargo, permissão `can_sell`, sessão do
--   operador e terminal; baixa pelo núcleo incluindo variação; numeração por
--   contador transacional por empresa + comprovante alocado na transação;
--   auditoria e outbox na mesma transação.
-- * 38.13: `sale_payments` não tinha estado, o troco entrava no pagamento
--   (Σ = total + troco), parcial não gerava conta a receber e
--   taxas/parcelas/recebíveis nunca eram gerados. Agora cada pagamento tem
--   estado honesto, o valor aplicado é líquido de troco (Σ aplicadas = total
--   devido; dinheiro líquido na gaveta = recebido - troco), parcial gera
--   conta a receber e cartão gera taxa + recebíveis por parcela conforme
--   `payment_fee_configs`.
--
-- Decisão Pix (conservadora): Pix é ESTÁTICO (BR Code local por chave+valor)
-- com confirmação MANUAL do operador, registrada como tal
-- (`manual_registered`/`capture_mode='manual'`). Nenhum caminho desta fase
-- marca pagamento como `provider_confirmed` sem evidência de provedor
-- (`verified_by_provider`); confirmação por provedor continua exclusiva do
-- webhook assinado (fase 29/37.15).
--
-- Fontes oficiais eleitas nos fluxos tocados (colunas duplicadas viram
-- espelho de compatibilidade, sempre gravadas com o mesmo valor):
-- * total da venda: `sales.total` (espelho: `sales.total_amount`);
-- * modalidade: `sale_payments.payment_method` (espelho: `sale_payments.method`);
-- * sessão de caixa: `sales.session_id` (espelho: `sales.cash_session_id`);
-- * preço do item: `sale_items.unit_price` (espelho: `sale_items.price`);
-- * custo histórico: `sale_items.cost_price` + `unit_cost_at_sale` (ambos
--   snapshot do custo médio vigente na venda; histórico nunca é reescrito).
-- Registros antigos são preservados: backfills só preenchem espelhos vazios
-- e pagamentos antigos nascem `manual_registered` (não há evidência de
-- confirmação de provedor para eles).
--
-- Nada aqui desativa o guard de estoque nem enfraquece a fase 37: as flags
-- de confiança são explícitas no corpo da RPC e os guards de pagamento/Pix
-- são estendidos aos novos campos.
-- ============================================================================

-- 1. Venda: cliente vinculado, terminal e fontes oficiais --------------------
ALTER TABLE public.sales
  ADD COLUMN IF NOT EXISTS customer_id uuid REFERENCES public.customers(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS terminal_id text;

COMMENT ON COLUMN public.sales.total IS
  'Fonte oficial do total da venda (38.5). total_amount é espelho de compatibilidade com o mesmo valor.';
COMMENT ON COLUMN public.sales.total_amount IS
  'Espelho de compatibilidade de sales.total (fonte oficial). Não usar como definição própria em relatórios novos.';
COMMENT ON COLUMN public.sales.session_id IS
  'Fonte oficial da sessão de caixa da venda (38.5): sessão do operador validada no servidor. cash_session_id é espelho.';
COMMENT ON COLUMN public.sales.cash_session_id IS
  'Espelho de compatibilidade de sales.session_id (fonte oficial).';
COMMENT ON COLUMN public.sales.client_operation_id IS
  'Identificador permanente da operação de venda (38.6): mesmo ID na tentativa online, na fila offline e em retries. Único por empresa.';
COMMENT ON COLUMN public.sales.terminal_id IS
  'Terminal que registrou a venda (online ou offline sincronizado).';
COMMENT ON COLUMN public.sale_items.unit_price IS
  'Fonte oficial do preço unitário vendido (snapshot do catálogo no servidor). price é espelho.';
COMMENT ON COLUMN public.sale_items.price IS
  'Espelho de compatibilidade de sale_items.unit_price (fonte oficial).';

SET LOCAL session_replication_role = replica;
-- Espelhos históricos vazios (nunca sobrescreve valor existente divergente:
-- divergência antiga continua visível para a reconciliação 38.17).
UPDATE public.sales SET total_amount = total
WHERE COALESCE(total_amount, 0) = 0 AND COALESCE(total, 0) <> 0;
UPDATE public.sales SET cash_session_id = session_id
WHERE cash_session_id IS NULL AND session_id IS NOT NULL;
UPDATE public.sales SET terminal_id = offline_terminal_id
WHERE terminal_id IS NULL AND offline_terminal_id IS NOT NULL;
UPDATE public.sale_items SET price = unit_price
WHERE COALESCE(price, 0) = 0 AND COALESCE(unit_price, 0) <> 0;

-- 2. Item: variação vendida ----------------------------------------------------
ALTER TABLE public.sale_items
  ADD COLUMN IF NOT EXISTS variant_id uuid REFERENCES public.product_variants(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS variant_name_snapshot text;

COMMENT ON COLUMN public.sale_items.variant_id IS
  'Variação efetivamente vendida (38.5): a baixa de estoque atinge product_variants.stock e o físico do produto pai pelo núcleo.';

-- Saldo de variação inicializado: variantes legadas com saldo já têm saldo
-- próprio; variante legada zerada pode receber abertura alocada do físico do
-- pai na primeira venda (registrada em auditoria), sem ressuscitar saldo
-- depois de inicializada.
ALTER TABLE public.product_variants
  ADD COLUMN IF NOT EXISTS stock_initialized boolean NOT NULL DEFAULT false;
UPDATE public.product_variants SET stock_initialized = true WHERE stock > 0;

-- 3. Pagamentos com estado (38.13) ---------------------------------------------
ALTER TABLE public.sale_payments
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'manual_registered',
  ADD COLUMN IF NOT EXISTS capture_mode text NOT NULL DEFAULT 'manual',
  ADD COLUMN IF NOT EXISTS verified_by_provider boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS amount_received numeric(14,2),
  ADD COLUMN IF NOT EXISTS change_amount numeric(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS confirmed_at timestamptz,
  ADD COLUMN IF NOT EXISTS confirmation_source text;

COMMENT ON COLUMN public.sale_payments.payment_method IS
  'Fonte oficial da modalidade do pagamento (38.13). method é espelho de compatibilidade.';
COMMENT ON COLUMN public.sale_payments.method IS
  'Espelho de compatibilidade de sale_payments.payment_method (fonte oficial).';
COMMENT ON COLUMN public.sale_payments.amount IS
  'Valor APLICADO à venda, líquido de troco (38.13): Σ amount = total devido (ou total - saldo a receber).';
COMMENT ON COLUMN public.sale_payments.amount_received IS
  'Valor entregue pelo cliente nesta modalidade. Dinheiro líquido na gaveta = amount (recebido - troco).';
COMMENT ON COLUMN public.sale_payments.status IS
  'Estado honesto (38.13): manual_registered (operador informou o recebimento, ex. Pix estático conferido manualmente) | charge_generated (cobrança gerada, sem evidência) | provider_confirmed (provedor comprovou, exige verified_by_provider).';

-- Histórico: sem evidência de provedor, pagamento antigo é registro manual.
-- amount_received histórico = amount gravado (que incluía troco); o troco
-- antigo por modalidade não é reconstruível e não é inventado.
UPDATE public.sale_payments
SET payment_method = method
WHERE payment_method IS NULL AND method IS NOT NULL;
UPDATE public.sale_payments
SET method = payment_method
WHERE method IS NULL AND payment_method IS NOT NULL;
UPDATE public.sale_payments
SET amount_received = amount
WHERE amount_received IS NULL;
SET LOCAL session_replication_role = DEFAULT;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sale_payments_status_chk') THEN
    ALTER TABLE public.sale_payments
      ADD CONSTRAINT sale_payments_status_chk
      CHECK (status IN ('manual_registered', 'charge_generated', 'provider_confirmed'))
      NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sale_payments_verified_chk') THEN
    ALTER TABLE public.sale_payments
      ADD CONSTRAINT sale_payments_verified_chk
      CHECK (status <> 'provider_confirmed' OR verified_by_provider)
      NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sale_payments_amounts_chk') THEN
    ALTER TABLE public.sale_payments
      ADD CONSTRAINT sale_payments_amounts_chk
      CHECK (amount >= 0 AND change_amount >= 0
             AND (amount_received IS NULL OR amount_received >= amount))
      NOT VALID;
  END IF;
END $$;

-- 4. Recebíveis de cartão por parcela + conta a receber do parcial ------------
ALTER TABLE public.card_receivables
  ADD COLUMN IF NOT EXISTS sale_payment_id uuid REFERENCES public.sale_payments(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS installment_number integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS installment_count integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS fee_amount numeric(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'pending';

COMMENT ON COLUMN public.card_receivables.status IS
  'pending (aguardando liquidação) | settled | cancelled. settled boolean é espelho de compatibilidade.';

CREATE UNIQUE INDEX IF NOT EXISTS uq_card_receivables_payment_installment
  ON public.card_receivables (sale_payment_id, installment_number)
  WHERE sale_payment_id IS NOT NULL;

ALTER TABLE public.financial_entries
  ADD COLUMN IF NOT EXISTS sale_id uuid REFERENCES public.sales(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS source text;

COMMENT ON COLUMN public.financial_entries.source IS
  'Origem do título: sale_remaining = conta a receber do saldo parcial/fiado gerada pelo checkout (38.13); NULL = lançamento manual/legado.';

-- Um único título de saldo por venda: replay do checkout não duplica a
-- conta a receber.
CREATE UNIQUE INDEX IF NOT EXISTS uq_financial_entries_sale_remaining
  ON public.financial_entries (sale_id)
  WHERE source = 'sale_remaining' AND sale_id IS NOT NULL;

-- 5. Numeração transacional por empresa (sem MAX+1 racy) ----------------------
CREATE TABLE IF NOT EXISTS public.company_sale_counters (
  company_id uuid PRIMARY KEY REFERENCES public.companies(id) ON DELETE CASCADE,
  next_number bigint NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.company_sale_counters IS
  'Contador transacional do número da venda por empresa (38.5). Alocação com UPDATE ... RETURNING sob lock da linha; substitui MAX(number)+1.';

ALTER TABLE public.company_sale_counters ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.company_sale_counters FROM PUBLIC;
REVOKE ALL ON public.company_sale_counters FROM anon;
REVOKE ALL ON public.company_sale_counters FROM authenticated;
GRANT ALL ON public.company_sale_counters TO service_role;

INSERT INTO public.company_sale_counters (company_id, next_number)
SELECT s.company_id, COALESCE(MAX(s.number), 0) + 1
FROM public.sales s
WHERE s.company_id IS NOT NULL
GROUP BY s.company_id
ON CONFLICT (company_id) DO UPDATE
SET next_number = GREATEST(public.company_sale_counters.next_number, EXCLUDED.next_number);

-- Unicidade do número/comprovante por empresa quando o histórico já está
-- limpo; se houver duplicidade antiga, a migration não quebra nem apaga
-- histórico — registra aviso para saneamento (38.17) e o contador novo
-- impede duplicidades futuras a partir do maior número existente.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.sales
    WHERE company_id IS NOT NULL
    GROUP BY company_id, number HAVING COUNT(*) > 1
  ) THEN
    CREATE UNIQUE INDEX IF NOT EXISTS uq_sales_company_number
      ON public.sales (company_id, number);
  ELSE
    RAISE NOTICE 'Fase 38.3: números de venda duplicados no histórico; índice único (company_id, number) não criado até o saneamento.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.sales
    WHERE company_id IS NOT NULL AND receipt_number IS NOT NULL
    GROUP BY company_id, receipt_number HAVING COUNT(*) > 1
  ) THEN
    CREATE UNIQUE INDEX IF NOT EXISTS uq_sales_company_receipt_number
      ON public.sales (company_id, receipt_number)
      WHERE receipt_number IS NOT NULL;
  ELSE
    RAISE NOTICE 'Fase 38.3: números de comprovante duplicados no histórico; índice único não criado até o saneamento.';
  END IF;
END $$;

-- 6. Guards estendidos aos novos campos (37.5/37.15 preservados) --------------
-- Pagamento: estado/confirmação não muda por escrita direta do frontend.
CREATE OR REPLACE FUNCTION public.guard_sensitive_payment_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF public.is_trusted_mutation() THEN
    RETURN NEW;
  END IF;

  IF TG_TABLE_NAME = 'payment_transactions' THEN
    IF NEW.status IS DISTINCT FROM OLD.status
       OR NEW.gross_amount IS DISTINCT FROM OLD.gross_amount
       OR NEW.net_amount IS DISTINCT FROM OLD.net_amount
       OR NEW.verified_by_provider IS DISTINCT FROM OLD.verified_by_provider THEN
      RAISE EXCEPTION 'BLOQUEIO DE SEGURANÇA (37.5): Alteração direta de status ou valor de pagamento não permitida.';
    END IF;
  ELSIF TG_TABLE_NAME = 'financial_entries' THEN
    IF (NEW.paid IS TRUE AND OLD.paid IS DISTINCT FROM TRUE)
       OR NEW.amount IS DISTINCT FROM OLD.amount THEN
      RAISE EXCEPTION 'BLOQUEIO DE SEGURANÇA (37.5): Baixa ou alteração direta de lançamento financeiro não permitida.';
    END IF;
  ELSIF TG_TABLE_NAME = 'sale_payments' THEN
    IF NEW.amount IS DISTINCT FROM OLD.amount
       OR NEW.net_amount IS DISTINCT FROM OLD.net_amount
       OR NEW.status IS DISTINCT FROM OLD.status
       OR NEW.verified_by_provider IS DISTINCT FROM OLD.verified_by_provider
       OR NEW.capture_mode IS DISTINCT FROM OLD.capture_mode
       OR (NEW.reconciled IS TRUE AND OLD.reconciled IS DISTINCT FROM TRUE) THEN
      RAISE EXCEPTION 'BLOQUEIO DE SEGURANÇA (37.5/38.13): Alteração direta de pagamento de venda não permitida.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- Pix: cobrança não nasce "paga" por INSERT do frontend; confirmação exige
-- webhook assinado do provedor (service_role / flag verificada), como na
-- 37.15 para UPDATE. Pix estático nasce pending (cobrança gerada) e a
-- confirmação manual do operador é registrada no pagamento da venda como
-- manual_registered, nunca como paid confirmado pelo banco.
CREATE OR REPLACE FUNCTION public.enforce_verified_pix_confirmation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF lower(coalesce(NEW.status, '')) IN ('paid', 'confirmed', 'approved', 'concluido')
     AND (TG_OP = 'INSERT' OR NEW.status IS DISTINCT FROM OLD.status) THEN
    IF auth.role() <> 'service_role'
       AND coalesce(current_setting('nexa.pix_webhook_verified', true), '') <> 'true' THEN
      RAISE EXCEPTION 'BLOQUEIO DE SEGURANÇA (37.15/38.13): Confirmação de Pix sem evidência de provedor bloqueada. Pix estático é confirmado manualmente pelo operador no registro da venda.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_verified_pix_confirmation ON public.pix_charges;
CREATE TRIGGER trg_enforce_verified_pix_confirmation
  BEFORE INSERT OR UPDATE ON public.pix_charges
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_verified_pix_confirmation();

-- 7. Snapshot de pagamento lê a fonte oficial ----------------------------------
-- Corrige o snapshot que nascia com método nulo (lia payment_method enquanto
-- o checkout gravava só method): agora lê a fonte oficial com fallback ao
-- espelho histórico e inclui o estado honesto do pagamento.
CREATE OR REPLACE FUNCTION public.sync_sale_payment_methods_snapshot()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_sale_id uuid := COALESCE(NEW.sale_id, OLD.sale_id);
BEGIN
  UPDATE public.sales s
     SET payment_methods_snapshot = COALESCE((
       SELECT jsonb_agg(
         jsonb_strip_nulls(jsonb_build_object(
           'payment_id', sp.id,
           'method', COALESCE(sp.payment_method, sp.method),
           'amount', sp.amount,
           'amount_received', sp.amount_received,
           'change_amount', sp.change_amount,
           'installments', sp.installments,
           'status', sp.status,
           'capture_mode', sp.capture_mode,
           'verified_by_provider', sp.verified_by_provider
         ))
         ORDER BY sp.created_at, sp.id
       )
       FROM public.sale_payments sp
       WHERE sp.sale_id = v_sale_id
     ), '[]'::jsonb)
   WHERE s.id = v_sale_id;

  RETURN COALESCE(NEW, OLD);
END;
$fn$;

DROP TRIGGER IF EXISTS trg_sync_sale_payment_methods_snapshot ON public.sale_payments;
CREATE TRIGGER trg_sync_sale_payment_methods_snapshot
  AFTER INSERT OR UPDATE OR DELETE ON public.sale_payments
  FOR EACH ROW EXECUTE FUNCTION public.sync_sale_payment_methods_snapshot();

-- 8. Criar variação com saldo de abertura alocado do pai -----------------------
-- O saldo da variação é sub-saldo do físico do produto: abertura aloca do
-- disponível do pai sem inventar mercadoria. Sem físico suficiente, o
-- operador ajusta o estoque do produto pelo núcleo antes de abrir a variação.
CREATE OR REPLACE FUNCTION public.create_product_variant_tx(
  _product_id uuid,
  _name text,
  _sku text DEFAULT NULL::text,
  _barcode text DEFAULT NULL::text,
  _price numeric DEFAULT NULL::numeric,
  _opening_stock numeric DEFAULT 0
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  _comp uuid := public.auth_company_id();
  _available numeric;
  _variant_id uuid;
BEGIN
  IF _comp IS NULL THEN
    RAISE EXCEPTION 'Empresa não identificada.';
  END IF;
  IF NOT (public.is_superadmin() OR public.has_company_permission('can_manage_products')) THEN
    RAISE EXCEPTION 'Permissão can_manage_products exigida para criar variação.';
  END IF;
  IF NULLIF(trim(coalesce(_name, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Nome da variação é obrigatório.';
  END IF;
  IF COALESCE(_opening_stock, 0) < 0 THEN
    RAISE EXCEPTION 'Saldo de abertura da variação não pode ser negativo.';
  END IF;

  SELECT COALESCE(p.stock, 0) - COALESCE(p.reserved_stock, 0) - COALESCE(p.damaged_stock, 0)
  INTO _available
  FROM public.products p
  WHERE p.id = _product_id AND p.company_id = _comp
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Produto % não encontrado ou pertence a outra empresa.', _product_id;
  END IF;
  IF COALESCE(_opening_stock, 0) > _available THEN
    RAISE EXCEPTION
      'Saldo de abertura da variação (%) supera o disponível do produto (%). Ajuste o estoque do produto pelo núcleo antes.',
      _opening_stock, _available;
  END IF;

  PERFORM set_config('nexa.trusted_rpc', 'true', true);

  INSERT INTO public.product_variants (
    company_id, product_id, name, sku, barcode, price, stock, stock_initialized
  ) VALUES (
    _comp, _product_id, trim(_name),
    NULLIF(trim(coalesce(_sku, '')), ''),
    NULLIF(trim(coalesce(_barcode, '')), ''),
    _price, COALESCE(_opening_stock, 0), true
  )
  RETURNING id INTO _variant_id;

  INSERT INTO public.audit_logs (
    company_id, user_id, entity_type, entity_id, action, new_data, details
  ) VALUES (
    _comp, auth.uid(), 'product_variant', _variant_id, 'product_variant.created',
    jsonb_build_object(
      'product_id', _product_id, 'name', trim(_name),
      'opening_stock', COALESCE(_opening_stock, 0)
    ),
    'Variação criada com saldo de abertura alocado do físico do produto (38.5).'
  );

  RETURN _variant_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_product_variant_tx(uuid, text, text, text, numeric, numeric) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.create_product_variant_tx(uuid, text, text, text, numeric, numeric) FROM anon;
GRANT EXECUTE ON FUNCTION public.create_product_variant_tx(uuid, text, text, text, numeric, numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_product_variant_tx(uuid, text, text, text, numeric, numeric) TO service_role;

-- 9. Checkout como operação do núcleo (38.5 + 38.6 + 38.13) -------------------
-- Contrato: itens [{id, variant_id?, qty, price?}] — preço é conferido com o
-- catálogo no servidor (online, divergência rejeita para o operador revisar;
-- offline sincronizado aceita o preço histórico da venda já realizada).
-- Pagamentos [{method, amount (entregue), installments?, status?,
-- reference_code?, brand?}] — o servidor calcula aplicado/troco/saldo, taxa
-- e recebíveis; `provider_confirmed` vindo do cliente é rebaixado para
-- registro manual (confirmação de provedor só via webhook assinado).
DROP FUNCTION IF EXISTS public.checkout_sale_v2(
  jsonb, jsonb, numeric, numeric, numeric, numeric, integer, boolean,
  text, text, text, text, text, text, timestamptz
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
  _offline_created_at timestamptz DEFAULT NULL::timestamp with time zone,
  _cash_session_id uuid DEFAULT NULL::uuid,
  _terminal_id text DEFAULT NULL::text,
  _customer_id uuid DEFAULT NULL::uuid,
  _offline_auth_jti uuid DEFAULT NULL::uuid,
  _receivable_due_days integer DEFAULT 30
)
RETURNS TABLE(
  sale_id uuid,
  number bigint,
  receipt_number bigint,
  idempotent_replay boolean,
  total numeric,
  amount_applied numeric,
  change_amount numeric,
  remaining_amount numeric
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  _comp uuid := public.auth_company_id();
  _uid uuid := auth.uid();
  _offline boolean := NULLIF(trim(coalesce(_offline_terminal_id, '')), '') IS NOT NULL;
  _op_text text;
  _op_uuid uuid;
  _existing record;
  _session record;
  _session_id uuid;
  _session_terminal text;
  _terminal text;
  _role_slug text;
  _role_id uuid;
  _is_super boolean := false;
  _discount_mode text := 'none';
  _max_discount_percent numeric := 0;
  _offline_perms jsonb;
  _discount_over_limit boolean := false;
  _items_arr jsonb := COALESCE(_items, '[]'::jsonb);
  _payments_arr jsonb := COALESCE(_payments, '[]'::jsonb);
  _validated_items jsonb := '[]'::jsonb;
  _validated_payments jsonb := '[]'::jsonb;
  _item jsonb;
  _pay jsonb;
  _prod record;
  _variant record;
  _item_variant_id uuid;
  _item_variant_name text;
  _qty numeric;
  _client_price numeric;
  _server_price numeric;
  _subtotal numeric := 0;
  _grand_total numeric := 0;
  _discount_val numeric := ROUND(COALESCE(_discount, 0), 2);
  _surcharge_val numeric := ROUND(COALESCE(_surcharge, 0), 2);
  _delivery_val numeric := ROUND(COALESCE(_delivery_fee, 0), 2);
  _service_val numeric := ROUND(COALESCE(_service_fee, 0), 2);
  _max_discount numeric;
  _total_promised numeric := 0;
  _total_received numeric := 0;
  _cash_received numeric := 0;
  _pending_receipt numeric := 0;
  _excess numeric := 0;
  _change numeric := 0;
  _change_left numeric := 0;
  _remaining numeric := 0;
  _total_applied numeric := 0;
  _cash_net numeric := 0;
  _primary_method text := 'dinheiro';
  _sale_id uuid;
  _sale_num bigint;
  _receipt_num bigint;
  _line record;
  _movement jsonb;
  _divergences jsonb := '[]'::jsonb;
  _variant_openings jsonb := '[]'::jsonb;
  _payment_id uuid;
  _fee_config record;
  _fee_percent numeric;
  _fee_amount numeric;
  _net_amount numeric;
  _installments integer;
  _settlement_days integer;
  _inst integer;
  _inst_gross numeric;
  _inst_fee numeric;
  _allocated numeric;
  _base_date date;
  _payload jsonb;
  _idx integer;
BEGIN
  IF _comp IS NULL OR _uid IS NULL THEN
    RAISE EXCEPTION 'Empresa ou operador não identificado.';
  END IF;
  IF jsonb_typeof(_items_arr) <> 'array' OR jsonb_array_length(_items_arr) = 0 THEN
    RAISE EXCEPTION 'Venda sem itens.';
  END IF;
  IF jsonb_array_length(_items_arr) > 500 THEN
    RAISE EXCEPTION 'Venda com itens demais (máximo 500).';
  END IF;
  IF jsonb_typeof(_payments_arr) <> 'array' OR jsonb_array_length(_payments_arr) > 20 THEN
    RAISE EXCEPTION 'Pagamentos inválidos (máximo 20 modalidades).';
  END IF;

  -- 38.6: UM identificador permanente da operação. client_operation_id e
  -- idempotency_key são o mesmo ID; divergência entre eles é erro do cliente.
  _op_text := NULLIF(trim(coalesce(_client_operation_id, '')), '');
  IF _op_text IS NULL THEN
    _op_text := NULLIF(trim(coalesce(_idempotency_key, '')), '');
  ELSIF NULLIF(trim(coalesce(_idempotency_key, '')), '') IS NOT NULL
        AND trim(_idempotency_key) <> _op_text THEN
    RAISE EXCEPTION 'Identificadores da operação divergentes: tentativa online e fila offline devem usar o mesmo client_operation_id.';
  END IF;
  IF _op_text IS NULL THEN
    RAISE EXCEPTION 'Identificador permanente da operação (client_operation_id) é obrigatório.';
  END IF;
  BEGIN
    _op_uuid := _op_text::uuid;
  EXCEPTION WHEN others THEN
    -- Chave legada não-UUID: deriva UUID estável (compatibilidade), mas o
    -- cliente novo sempre envia o UUID permanente da operação.
    _op_uuid := md5(_op_text)::uuid;
    _op_text := _op_uuid::text;
  END;

  -- Replay: operação já processada devolve o resultado anterior, mesmo que
  -- a sessão já tenha fechado ou a permissão tenha mudado depois da venda.
  SELECT s.id, s.number, s.receipt_number, s.total, s.change_amount, s.remaining_amount,
         COALESCE((SELECT SUM(sp.amount) FROM public.sale_payments sp WHERE sp.sale_id = s.id), 0) AS applied
  INTO _existing
  FROM public.sales s
  WHERE s.company_id = _comp
    AND (s.client_operation_id = _op_text OR s.idempotency_key = _op_uuid)
  LIMIT 1;

  IF FOUND THEN
    RETURN QUERY SELECT _existing.id, _existing.number, _existing.receipt_number,
      true, _existing.total, _existing.applied, _existing.change_amount, _existing.remaining_amount;
    RETURN;
  END IF;

  IF _offline THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.offline_terminals
      WHERE company_id = _comp
        AND terminal_id = trim(_offline_terminal_id)
        AND status = 'active'
    ) THEN
      RAISE EXCEPTION 'Terminal offline não provisionado ou inativo para esta empresa.';
    END IF;
    IF _offline_auth_jti IS NOT NULL THEN
      SELECT oa.permissions INTO _offline_perms
      FROM public.offline_authorizations oa
      WHERE oa.jti = _offline_auth_jti
        AND oa.company_id = _comp
        AND oa.user_id = _uid
        AND oa.terminal_id = trim(_offline_terminal_id)
        AND oa.revoked_at IS NULL
        AND COALESCE(_offline_created_at, now()) >= oa.issued_at - interval '5 minutes'
        AND COALESCE(_offline_created_at, now()) <= oa.expires_at;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Autorização offline inválida, revogada ou expirada para esta operação.';
      END IF;
    END IF;
  END IF;

  -- Permissão de vender e limite de desconto do cargo, no banco (38.5).
  SELECT lower(coalesce(p.role, '')), p.role_id, COALESCE(p.is_superadmin, false)
  INTO _role_slug, _role_id, _is_super
  FROM public.user_profiles p
  WHERE p.id = _uid AND p.company_id = _comp;

  IF NOT (_is_super OR public.is_superadmin() OR public.has_company_permission('can_sell')) THEN
    RAISE EXCEPTION 'Seu cargo não tem permissão para finalizar vendas (can_sell).';
  END IF;

  IF _is_super OR public.is_superadmin() OR _role_slug IN ('admin', 'proprietario', 'owner') THEN
    _discount_mode := 'all';
    _max_discount_percent := 100;
  ELSIF _role_id IS NOT NULL THEN
    SELECT r.discount_mode, COALESCE(r.max_discount_percent, 0)
    INTO _discount_mode, _max_discount_percent
    FROM public.company_roles r
    WHERE r.id = _role_id AND r.company_id = _comp;
  ELSE
    SELECT r.discount_mode, COALESCE(r.max_discount_percent, 0)
    INTO _discount_mode, _max_discount_percent
    FROM public.company_roles r
    WHERE r.company_id = _comp AND lower(r.slug) = _role_slug
    LIMIT 1;
  END IF;
  _discount_mode := COALESCE(_discount_mode, 'none');

  IF _offline_perms IS NOT NULL THEN
    IF COALESCE((_offline_perms ->> 'can_sell')::boolean, false) IS NOT TRUE THEN
      RAISE EXCEPTION 'Autorização offline sem permissão de venda.';
    END IF;
    _discount_mode := CASE
      WHEN COALESCE((_offline_perms ->> 'can_apply_discount')::boolean, false)
        THEN 'limited' ELSE 'none' END;
    _max_discount_percent := COALESCE((_offline_perms ->> 'max_discount_percent')::numeric, 0);
  END IF;

  -- Sessão de caixa do operador (nunca "a última da empresa").
  IF _cash_session_id IS NOT NULL THEN
    SELECT cs.id, cs.user_id, cs.status, cs.terminal_name INTO _session
    FROM public.cash_sessions cs
    WHERE cs.id = _cash_session_id AND cs.company_id = _comp;
    IF FOUND THEN
      IF NOT _offline AND _session.status <> 'open' THEN
        RAISE EXCEPTION 'Sessão de caixa informada não está aberta.';
      END IF;
      IF NOT _offline AND _session.user_id <> _uid THEN
        RAISE EXCEPTION 'Sessão de caixa pertence a outro operador. Abra o seu caixa para vender.';
      END IF;
      _session_id := _session.id;
      _session_terminal := _session.terminal_name;
    ELSIF NOT _offline THEN
      RAISE EXCEPTION 'Sessão de caixa não encontrada para esta empresa.';
    END IF;
    -- Offline com sessão desconhecida/fechada: a venda já aconteceu; registra
    -- sem sessão e sinaliza na auditoria em vez de travar a sincronização.
  END IF;

  IF _session_id IS NULL AND _offline AND _offline_created_at IS NOT NULL THEN
    SELECT cs.id, cs.terminal_name INTO _session
    FROM public.cash_sessions cs
    WHERE cs.company_id = _comp
      AND cs.user_id = _uid
      AND cs.opened_at <= _offline_created_at
      AND (cs.closed_at IS NULL OR cs.closed_at >= _offline_created_at)
    ORDER BY cs.opened_at DESC
    LIMIT 1;
    IF FOUND THEN
      _session_id := _session.id;
      _session_terminal := _session.terminal_name;
    END IF;
  END IF;

  IF _session_id IS NULL AND NOT _offline THEN
    SELECT cs.id, cs.terminal_name INTO _session
    FROM public.cash_sessions cs
    WHERE cs.company_id = _comp AND cs.status = 'open' AND cs.user_id = _uid
    ORDER BY cs.opened_at DESC
    LIMIT 1;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Nenhum caixa aberto para o operador. Abra o caixa antes de vender.';
    END IF;
    _session_id := _session.id;
    _session_terminal := _session.terminal_name;
  END IF;

  _terminal := COALESCE(
    NULLIF(trim(coalesce(_terminal_id, '')), ''),
    NULLIF(trim(coalesce(_offline_terminal_id, '')), ''),
    NULLIF(trim(coalesce(_session_terminal, '')), '')
  );

  IF _customer_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.customers c
    WHERE c.id = _customer_id AND c.company_id = _comp
  ) THEN
    RAISE EXCEPTION 'Cliente não encontrado ou pertence a outra empresa.';
  END IF;

  -- Itens validados contra o catálogo, com lock ordenado por produto e por
  -- variação: dois caixas com carrinhos cruzados não deadlockam nem vendem
  -- a mesma unidade (a rejeição acima do disponível é do núcleo, 38.4).
  FOR _line IN
    SELECT DISTINCT (elem ->> 'id')::uuid AS product_id
    FROM jsonb_array_elements(_items_arr) AS elem
    ORDER BY 1
  LOOP
    PERFORM 1 FROM public.products p
    WHERE p.id = _line.product_id AND p.company_id = _comp
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Produto % não encontrado ou pertence a outra empresa.', _line.product_id;
    END IF;
  END LOOP;

  FOR _line IN
    SELECT DISTINCT (elem ->> 'variant_id')::uuid AS variant_id
    FROM jsonb_array_elements(_items_arr) AS elem
    WHERE NULLIF(trim(coalesce(elem ->> 'variant_id', '')), '') IS NOT NULL
    ORDER BY 1
  LOOP
    PERFORM 1 FROM public.product_variants v
    WHERE v.id = _line.variant_id AND v.company_id = _comp
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Variação % não encontrada ou pertence a outra empresa.', _line.variant_id;
    END IF;
  END LOOP;

  FOR _item IN SELECT * FROM jsonb_array_elements(_items_arr)
  LOOP
    _qty := COALESCE((_item ->> 'qty')::numeric, (_item ->> 'quantity')::numeric, 0);
    IF _qty <= 0 OR _qty > 100000 THEN
      RAISE EXCEPTION 'Quantidade inválida no item da venda.';
    END IF;
    _client_price := NULLIF(_item ->> 'price', '')::numeric;

    SELECT p.id, p.name, p.price, p.cost, p.active, p.unit
    INTO _prod
    FROM public.products p
    WHERE p.id = (_item ->> 'id')::uuid AND p.company_id = _comp;

    IF NOT _offline AND NOT COALESCE(_prod.active, false) THEN
      RAISE EXCEPTION 'Produto % está inativo e não pode ser vendido.', _prod.name;
    END IF;

    _item_variant_id := NULL;
    _item_variant_name := NULL;
    _server_price := ROUND(COALESCE(_prod.price, 0), 2);
    IF NULLIF(trim(coalesce(_item ->> 'variant_id', '')), '') IS NOT NULL THEN
      SELECT v.id, v.product_id, v.name, v.price, v.stock, v.active, v.stock_initialized
      INTO _variant
      FROM public.product_variants v
      WHERE v.id = (_item ->> 'variant_id')::uuid AND v.company_id = _comp;

      IF _variant.product_id <> _prod.id THEN
        RAISE EXCEPTION 'Variação % não pertence ao produto %.', _variant.name, _prod.name;
      END IF;
      IF NOT _offline AND NOT COALESCE(_variant.active, false) THEN
        RAISE EXCEPTION 'Variação % está inativa e não pode ser vendida.', _variant.name;
      END IF;
      IF _variant.price IS NOT NULL THEN
        _server_price := ROUND(_variant.price, 2);
      END IF;
      _item_variant_id := _variant.id;
      _item_variant_name := _variant.name;
    END IF;

    IF _server_price < 0 THEN
      RAISE EXCEPTION 'Preço inválido no catálogo para %.', _prod.name;
    END IF;

    -- Preço do servidor manda: online, divergência rejeita para revisão do
    -- operador (nunca cobra outro valor em silêncio); offline sincronizado
    -- preserva o preço histórico da venda já realizada no terminal.
    IF _offline AND _client_price IS NOT NULL AND _client_price >= 0 THEN
      _server_price := ROUND(_client_price, 2);
    ELSIF _client_price IS NOT NULL AND ABS(ROUND(_client_price, 2) - _server_price) > 0.01 THEN
      RAISE EXCEPTION
        'Preço atualizado no catálogo para %: tela %, servidor %. Atualize o carrinho e tente novamente.',
        _prod.name, ROUND(_client_price, 2), _server_price;
    END IF;

    _subtotal := ROUND(_subtotal + (_qty * _server_price), 2);
    _validated_items := _validated_items || jsonb_build_object(
      'product_id', _prod.id,
      'product_name', _prod.name,
      'variant_id', _item_variant_id,
      'variant_name', _item_variant_name,
      'qty', _qty,
      'unit_price', _server_price,
      'unit_cost', ROUND(COALESCE(_prod.cost, 0), 4),
      'unit', COALESCE(_prod.unit, 'UN'),
      'total', ROUND(_qty * _server_price, 2)
    );
  END LOOP;

  IF _discount_val < 0 OR _surcharge_val < 0 OR _delivery_val < 0 OR _service_val < 0 THEN
    RAISE EXCEPTION 'Desconto, acréscimo e taxas não podem ser negativos.';
  END IF;
  IF _discount_val > _subtotal THEN
    RAISE EXCEPTION 'Desconto (%) maior que o subtotal (%).', _discount_val, _subtotal;
  END IF;

  _max_discount := CASE
    WHEN _discount_mode = 'all' THEN _subtotal
    WHEN _discount_mode = 'limited'
      THEN ROUND(_subtotal * COALESCE(_max_discount_percent, 0) / 100, 2)
    ELSE 0
  END;
  IF _discount_val > _max_discount + 0.009 THEN
    IF _offline THEN
      -- A venda já aconteceu com o desconto concedido: registra a divergência
      -- para tratamento autorizado em vez de travar a sincronização.
      _discount_over_limit := true;
    ELSE
      RAISE EXCEPTION 'Desconto acima do permitido para o seu cargo (máximo %).', _max_discount;
    END IF;
  END IF;

  _grand_total := GREATEST(0, ROUND(
    _subtotal - _discount_val + _surcharge_val + _delivery_val + _service_val, 2
  ));

  -- Pagamentos: estado honesto, troco líquido e saldo a receber (38.13).
  FOR _pay IN SELECT * FROM jsonb_array_elements(_payments_arr)
  LOOP
    DECLARE
      _method text := lower(trim(coalesce(_pay ->> 'method', _pay ->> 'payment_method', '')));
      _amount numeric := ROUND(COALESCE((_pay ->> 'amount')::numeric, 0), 2);
      _status text := lower(trim(coalesce(_pay ->> 'status', 'manual_registered')));
      _inst_count integer := COALESCE(NULLIF(_pay ->> 'installments', '')::integer, 1);
    BEGIN
      IF _method NOT IN (
        'dinheiro', 'pix', 'debito', 'credito', 'fiado',
        'vale_presente', 'vale_alimentacao', 'vale_refeicao',
        'credito_cliente', 'transferencia'
      ) THEN
        RAISE EXCEPTION 'Forma de pagamento inválida: %.', _method;
      END IF;
      IF _amount <= 0 THEN
        RAISE EXCEPTION 'Valor inválido na forma de pagamento %.', _method;
      END IF;
      IF _inst_count < 1 OR _inst_count > 12 THEN
        RAISE EXCEPTION 'Parcelamento inválido (%x): permitido de 1 a 12x.', _inst_count;
      END IF;
      IF _inst_count > 1 AND _method <> 'credito' THEN
        RAISE EXCEPTION 'Parcelamento só é permitido no cartão de crédito.';
      END IF;
      -- Confirmação de provedor nunca vem do cliente: sem webhook assinado,
      -- o registro é manual (Pix estático conferido pelo operador).
      IF _status NOT IN ('manual_registered', 'charge_generated') THEN
        _status := 'manual_registered';
      END IF;
      IF _status = 'charge_generated' AND _method <> 'pix' THEN
        RAISE EXCEPTION 'Cobrança gerada só se aplica ao Pix.';
      END IF;

      _total_promised := ROUND(_total_promised + _amount, 2);
      IF _status = 'charge_generated' OR _method = 'fiado' THEN
        _pending_receipt := ROUND(_pending_receipt + _amount, 2);
      ELSE
        _total_received := ROUND(_total_received + _amount, 2);
        IF _method = 'dinheiro' THEN
          _cash_received := ROUND(_cash_received + _amount, 2);
        END IF;
      END IF;

      _validated_payments := _validated_payments || jsonb_build_object(
        'method', _method,
        'amount_received', _amount,
        'amount', _amount,
        'change_amount', 0,
        'installments', CASE WHEN _method = 'credito' THEN _inst_count ELSE 1 END,
        'status', _status,
        'reference_code', NULLIF(trim(coalesce(_pay ->> 'reference_code', '')), ''),
        'brand', NULLIF(trim(coalesce(_pay ->> 'brand', '')), '')
      );
    END;
  END LOOP;

  IF _grand_total > 0 AND jsonb_array_length(_validated_payments) = 0 THEN
    RAISE EXCEPTION 'Informe ao menos uma forma de pagamento.';
  END IF;

  _excess := GREATEST(0, ROUND(_total_promised - _grand_total, 2));
  _change := LEAST(_cash_received, _excess);
  IF _excess > _change + 0.009 THEN
    RAISE EXCEPTION 'Valor pago acima do total sem dinheiro suficiente para troco: reduza Pix/cartão ao valor devido.';
  END IF;

  _remaining := GREATEST(0, ROUND(_grand_total - (_total_received - _change), 2));
  IF _remaining - _pending_receipt > 0.009 AND NOT COALESCE(_allow_partial, false) THEN
    RAISE EXCEPTION 'Valor pago (%) é menor que o total da venda (%).',
      ROUND(_total_received - _change, 2), _grand_total;
  END IF;

  -- Troco sai do dinheiro (última modalidade em dinheiro primeiro): o
  -- aplicado soma exatamente o devido e a gaveta fica com o líquido.
  _change_left := _change;
  FOR _idx IN REVERSE jsonb_array_length(_validated_payments) - 1 .. 0
  LOOP
    EXIT WHEN _change_left <= 0;
    IF (_validated_payments -> _idx ->> 'method') = 'dinheiro'
       AND (_validated_payments -> _idx ->> 'status') <> 'charge_generated' THEN
      DECLARE
        _alloc numeric := LEAST(
          (_validated_payments -> _idx ->> 'amount_received')::numeric, _change_left
        );
      BEGIN
        _validated_payments := jsonb_set(
          _validated_payments, ARRAY[_idx::text, 'change_amount'], to_jsonb(_alloc)
        );
        _validated_payments := jsonb_set(
          _validated_payments, ARRAY[_idx::text, 'amount'],
          to_jsonb(ROUND((_validated_payments -> _idx ->> 'amount_received')::numeric - _alloc, 2))
        );
        _change_left := ROUND(_change_left - _alloc, 2);
      END;
    END IF;
  END LOOP;

  SELECT COALESCE(SUM((p ->> 'amount')::numeric), 0),
         COALESCE(SUM((p ->> 'amount')::numeric) FILTER (WHERE p ->> 'method' = 'dinheiro'), 0)
  INTO _total_applied, _cash_net
  FROM jsonb_array_elements(_validated_payments) AS p;

  _primary_method := CASE
    WHEN jsonb_array_length(_validated_payments) > 1 THEN 'multiplo'
    WHEN jsonb_array_length(_validated_payments) = 1
      THEN _validated_payments -> 0 ->> 'method'
    ELSE 'dinheiro'
  END;

  -- Contexto confiável explícito (substitui o patch por regex da 37.5 neste
  -- fluxo): as gravações abaixo são do checkout autorizado e validado acima.
  PERFORM set_config('nexa.trusted_rpc', 'true', true);

  -- Numeração transacional por empresa + rechecagem de replay sob o lock do
  -- contador: duas tentativas concorrentes da mesma operação serializam e a
  -- segunda devolve a venda da primeira, sem duplicar nada.
  INSERT INTO public.company_sale_counters (company_id, next_number)
  VALUES (_comp, 1)
  ON CONFLICT (company_id) DO NOTHING;

  PERFORM 1 FROM public.company_sale_counters
  WHERE company_id = _comp
  FOR UPDATE;

  SELECT s.id, s.number, s.receipt_number, s.total, s.change_amount, s.remaining_amount,
         COALESCE((SELECT SUM(sp.amount) FROM public.sale_payments sp WHERE sp.sale_id = s.id), 0) AS applied
  INTO _existing
  FROM public.sales s
  WHERE s.company_id = _comp
    AND (s.client_operation_id = _op_text OR s.idempotency_key = _op_uuid)
  LIMIT 1;

  IF FOUND THEN
    RETURN QUERY SELECT _existing.id, _existing.number, _existing.receipt_number,
      true, _existing.total, _existing.applied, _existing.change_amount, _existing.remaining_amount;
    RETURN;
  END IF;

  UPDATE public.company_sale_counters
  SET next_number = next_number + 1, updated_at = now()
  WHERE company_id = _comp
  RETURNING next_number - 1 INTO _sale_num;

  BEGIN
    INSERT INTO public.sales (
      company_id, session_id, cash_session_id, user_id, number,
      subtotal, discount, surcharge, surcharge_amount, delivery_fee, service_fee,
      total, total_amount, payment_method, amount_paid, change_amount,
      remaining_amount, remaining_balance, split_people, status,
      idempotency_key, client_operation_id, customer_id,
      customer_name, customer_address, customer_phone,
      terminal_id, synced_from_offline, offline_terminal_id, offline_created_at,
      offline_auth_jti
    ) VALUES (
      _comp, _session_id, _session_id, _uid, _sale_num,
      _subtotal, _discount_val, _surcharge_val, _surcharge_val, _delivery_val, _service_val,
      _grand_total, _grand_total, _primary_method,
      ROUND(_total_received - _change, 2), _change,
      _remaining, _remaining,
      LEAST(20, GREATEST(1, COALESCE(_split_people, 1))), 'completed',
      _op_uuid, _op_text, _customer_id,
      NULLIF(trim(coalesce(_customer_name, '')), ''),
      NULLIF(trim(coalesce(_customer_address, '')), ''),
      NULLIF(trim(coalesce(_customer_phone, '')), ''),
      _terminal, _offline,
      NULLIF(trim(coalesce(_offline_terminal_id, '')), ''),
      _offline_created_at, _offline_auth_jti
    )
    RETURNING id INTO _sale_id;
  EXCEPTION WHEN unique_violation THEN
    -- Corrida fora do lock do contador (ex.: operação gravada por outro
    -- caminho): devolve a venda existente em vez de erro/duplicidade.
    SELECT s.id, s.number, s.receipt_number, s.total, s.change_amount, s.remaining_amount,
           COALESCE((SELECT SUM(sp.amount) FROM public.sale_payments sp WHERE sp.sale_id = s.id), 0) AS applied
    INTO _existing
    FROM public.sales s
    WHERE s.company_id = _comp
      AND (s.client_operation_id = _op_text OR s.idempotency_key = _op_uuid)
    LIMIT 1;
    IF FOUND THEN
      RETURN QUERY SELECT _existing.id, _existing.number, _existing.receipt_number,
        true, _existing.total, _existing.applied, _existing.change_amount, _existing.remaining_amount;
      RETURN;
    END IF;
    RAISE;
  END;

  -- Comprovante alocado na mesma transação (sem janela venda-sem-número).
  _receipt_num := public.allocate_next_receipt_number(_sale_id);

  FOR _item IN SELECT * FROM jsonb_array_elements(_validated_items)
  LOOP
    INSERT INTO public.sale_items (
      sale_id, product_id, product_name, product_name_snapshot, unit_snapshot,
      variant_id, variant_name_snapshot, quantity, unit_price, price, total,
      cost_price, unit_cost_at_sale, cost_source, cost_is_estimated
    ) VALUES (
      _sale_id,
      (_item ->> 'product_id')::uuid,
      _item ->> 'product_name',
      _item ->> 'product_name',
      _item ->> 'unit',
      NULLIF(_item ->> 'variant_id', '')::uuid,
      NULLIF(_item ->> 'variant_name', ''),
      (_item ->> 'qty')::numeric,
      (_item ->> 'unit_price')::numeric,
      (_item ->> 'unit_price')::numeric,
      (_item ->> 'total')::numeric,
      (_item ->> 'unit_cost')::numeric,
      (_item ->> 'unit_cost')::numeric,
      'historical', false
    );
  END LOOP;

  -- Baixa pelo núcleo, agregada por produto em ordem de lock. Online rejeita
  -- acima do disponível; offline sincronizado registra a divergência
  -- quantificada no ledger e em offline_stock_divergences (38.4/38.18).
  FOR _line IN
    SELECT (elem ->> 'product_id')::uuid AS product_id,
           SUM((elem ->> 'qty')::numeric) AS quantity
    FROM jsonb_array_elements(_validated_items) AS elem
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
      SELECT p.name INTO _prod FROM public.products p WHERE p.id = _line.product_id;
      INSERT INTO public.offline_stock_divergences (
        company_id, terminal_id, client_operation_id, sale_id, product_id,
        product_name, expected_local_stock, central_stock_at_sync,
        sold_offline_qty, resolution_status
      ) VALUES (
        _comp, trim(_offline_terminal_id), _op_text,
        _sale_id, _line.product_id, COALESCE(_prod.name, 'Produto'), NULL,
        COALESCE((_movement ->> 'balance_before')::numeric, 0),
        _line.quantity, 'pending_review'
      );
      _divergences := _divergences || jsonb_build_object(
        'product_id', _line.product_id,
        'divergence_quantity', (_movement ->> 'divergence_quantity')::numeric
      );
    END IF;
  END LOOP;

  -- Variação baixa o próprio saldo (sub-saldo do físico já baixado acima).
  FOR _line IN
    SELECT (elem ->> 'variant_id')::uuid AS variant_id,
           SUM((elem ->> 'qty')::numeric) AS quantity
    FROM jsonb_array_elements(_validated_items) AS elem
    WHERE NULLIF(elem ->> 'variant_id', '') IS NOT NULL
    GROUP BY 1
    ORDER BY 1
  LOOP
    SELECT v.id, v.name, v.stock, v.stock_initialized INTO _variant
    FROM public.product_variants v
    WHERE v.id = _line.variant_id AND v.company_id = _comp;

    IF NOT COALESCE(_variant.stock_initialized, false)
       AND COALESCE(_variant.stock, 0) < _line.quantity THEN
      -- Abertura legada: aloca do físico do pai (já validado/baixado pelo
      -- núcleo) e marca inicializada; depois disso, saldo zerado é zerado.
      _variant_openings := _variant_openings || jsonb_build_object(
        'variant_id', _variant.id, 'variant_name', _variant.name,
        'opening_quantity', ROUND(_line.quantity - COALESCE(_variant.stock, 0), 4)
      );
      UPDATE public.product_variants
      SET stock = _line.quantity, stock_initialized = true
      WHERE id = _variant.id AND company_id = _comp;
      _variant.stock := _line.quantity;
    END IF;

    IF COALESCE(_variant.stock, 0) < _line.quantity THEN
      IF NOT _offline THEN
        RAISE EXCEPTION 'Estoque insuficiente na variação %: saldo %, venda exige %.',
          _variant.name, COALESCE(_variant.stock, 0), _line.quantity;
      END IF;
      _divergences := _divergences || jsonb_build_object(
        'variant_id', _variant.id, 'variant_name', _variant.name,
        'divergence_quantity', ROUND(_line.quantity - COALESCE(_variant.stock, 0), 4)
      );
    END IF;

    UPDATE public.product_variants
    SET stock = GREATEST(0, COALESCE(stock, 0) - _line.quantity),
        stock_initialized = true
    WHERE id = _variant.id AND company_id = _comp;
  END LOOP;

  -- Pagamentos gravados com estado, taxa e recebíveis (38.13).
  _base_date := COALESCE(_offline_created_at::date, CURRENT_DATE);
  FOR _pay IN SELECT * FROM jsonb_array_elements(_validated_payments)
  LOOP
    _installments := COALESCE((_pay ->> 'installments')::integer, 1);

    SELECT f.fee_percent, f.extra_installment_percent, f.settlement_days
    INTO _fee_config
    FROM public.payment_fee_configs f
    WHERE f.company_id = _comp AND f.payment_method = (_pay ->> 'method')
    LIMIT 1;

    IF FOUND THEN
      _fee_percent := ROUND(
        COALESCE(_fee_config.fee_percent, 0)
        + COALESCE(_fee_config.extra_installment_percent, 0) * GREATEST(0, _installments - 1),
        2
      );
      _settlement_days := GREATEST(0, COALESCE(_fee_config.settlement_days, 0));
    ELSE
      -- Sem configuração da empresa, nenhuma taxa é inventada; só o prazo
      -- padrão de liquidação do cartão é aplicado aos recebíveis.
      _fee_percent := 0;
      _settlement_days := CASE WHEN (_pay ->> 'method') = 'credito' THEN 30
                               WHEN (_pay ->> 'method') = 'debito' THEN 1
                               ELSE 0 END;
    END IF;

    _fee_amount := ROUND((_pay ->> 'amount')::numeric * _fee_percent / 100, 2);
    _net_amount := ROUND((_pay ->> 'amount')::numeric - _fee_amount, 2);

    INSERT INTO public.sale_payments (
      company_id, sale_id, payment_method, method, amount, amount_received,
      change_amount, installments, card_fee_percent, card_fee_amount,
      net_amount, reference_code, status, capture_mode, verified_by_provider,
      confirmation_source
    ) VALUES (
      _comp, _sale_id, _pay ->> 'method', _pay ->> 'method',
      (_pay ->> 'amount')::numeric, (_pay ->> 'amount_received')::numeric,
      (_pay ->> 'change_amount')::numeric, _installments,
      _fee_percent, _fee_amount, _net_amount,
      NULLIF(_pay ->> 'reference_code', ''),
      _pay ->> 'status', 'manual', false,
      CASE WHEN (_pay ->> 'status') = 'charge_generated'
        THEN 'charge_generated_static_pix' ELSE 'operator_manual' END
    )
    RETURNING id INTO _payment_id;

    -- Cartão gera recebível por parcela com vencimento (38.13/38.16).
    IF (_pay ->> 'method') IN ('credito', 'debito')
       AND (_pay ->> 'amount')::numeric > 0 THEN
      _allocated := 0;
      FOR _inst IN 1 .. _installments
      LOOP
        _inst_gross := CASE
          WHEN _inst = _installments
            THEN ROUND((_pay ->> 'amount')::numeric - _allocated, 2)
          ELSE FLOOR((_pay ->> 'amount')::numeric * 100 / _installments) / 100
        END;
        _allocated := ROUND(_allocated + _inst_gross, 2);
        _inst_fee := ROUND(_inst_gross * _fee_percent / 100, 2);

        INSERT INTO public.card_receivables (
          company_id, sale_id, sale_payment_id, brand, modality, installments,
          installment_number, installment_count, gross_amount, fee_percent,
          fee_amount, net_amount, expected_date, settled, status
        ) VALUES (
          _comp, _sale_id, _payment_id,
          COALESCE(NULLIF(_pay ->> 'brand', ''), 'Cartão'),
          CASE WHEN (_pay ->> 'method') = 'debito' THEN 'debit'
               WHEN _installments > 1 THEN 'credit_installment'
               ELSE 'credit' END,
          _installments, _inst, _installments, _inst_gross, _fee_percent,
          _inst_fee, ROUND(_inst_gross - _inst_fee, 2),
          _base_date + _settlement_days + (30 * (_inst - 1)),
          false, 'pending'
        )
        ON CONFLICT (sale_payment_id, installment_number)
          WHERE sale_payment_id IS NOT NULL
        DO NOTHING;
      END LOOP;
    END IF;
  END LOOP;

  -- Parcial/fiado/cobrança gerada: saldo vira conta a receber (38.13).
  IF _remaining > 0.009 THEN
    INSERT INTO public.financial_entries (
      company_id, kind, expense_type, category, description, party_name,
      document_number, amount, due_date, paid, notes, sale_id, source
    )
    SELECT
      _comp, 'income', 'variable', 'Contas a receber — vendas',
      format('Saldo da venda #%s', _sale_num),
      NULLIF(trim(coalesce(_customer_name, '')), ''),
      _sale_num::text, _remaining,
      _base_date + LEAST(365, GREATEST(0, COALESCE(_receivable_due_days, 30))),
      false,
      format('Gerado pelo checkout (38.13); operação %s.', _op_text),
      _sale_id, 'sale_remaining'
    WHERE NOT EXISTS (
      SELECT 1 FROM public.financial_entries fe
      WHERE fe.sale_id = _sale_id AND fe.source = 'sale_remaining'
    );
  END IF;

  _payload := jsonb_build_object(
    'sale_id', _sale_id,
    'number', _sale_num,
    'receipt_number', _receipt_num,
    'client_operation_id', _op_text,
    'company_id', _comp,
    'operator_id', _uid,
    'terminal_id', _terminal,
    'cash_session_id', _session_id,
    'customer_id', _customer_id,
    'subtotal', _subtotal,
    'discount', _discount_val,
    'surcharge', _surcharge_val,
    'delivery_fee', _delivery_val,
    'service_fee', _service_val,
    'total', _grand_total,
    'amount_applied', _total_applied,
    'amount_received_net', ROUND(_total_received - _change, 2),
    'change_amount', _change,
    'cash_net', _cash_net,
    'remaining_amount', _remaining,
    'payment_method', _primary_method,
    'items', _validated_items,
    'payments', _validated_payments,
    'synced_from_offline', _offline,
    'offline_created_at', _offline_created_at,
    'discount_over_limit', _discount_over_limit,
    'stock_divergences', _divergences,
    'variant_openings', _variant_openings
  );

  INSERT INTO public.audit_logs (
    company_id, user_id, entity_type, entity_id, action, new_data, details
  ) VALUES (
    _comp, _uid, 'sale', _sale_id, 'sale.created', _payload,
    CASE WHEN _offline
      THEN format('Venda offline sincronizada #%s (operação %s).', _sale_num, _op_text)
      ELSE format('Venda #%s finalizada no checkout (operação %s).', _sale_num, _op_text)
    END
  );

  INSERT INTO public.integration_outbox_events (
    company_id, event_type, aggregate_type, aggregate_id, payload, status
  ) VALUES (
    _comp, 'sale.created', 'sale', _sale_id, _payload, 'pending'
  );

  RETURN QUERY SELECT _sale_id, _sale_num, _receipt_num, false,
    _grand_total, _total_applied, _change, _remaining;
END;
$function$;

REVOKE ALL ON FUNCTION public.checkout_sale_v2(jsonb, jsonb, numeric, numeric, numeric, numeric, integer, boolean, text, text, text, text, text, text, timestamptz, uuid, text, uuid, uuid, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.checkout_sale_v2(jsonb, jsonb, numeric, numeric, numeric, numeric, integer, boolean, text, text, text, text, text, text, timestamptz, uuid, text, uuid, uuid, integer) FROM anon;
GRANT EXECUTE ON FUNCTION public.checkout_sale_v2(jsonb, jsonb, numeric, numeric, numeric, numeric, integer, boolean, text, text, text, text, text, text, timestamptz, uuid, text, uuid, uuid, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.checkout_sale_v2(jsonb, jsonb, numeric, numeric, numeric, numeric, integer, boolean, text, text, text, text, text, text, timestamptz, uuid, text, uuid, uuid, integer) TO service_role;

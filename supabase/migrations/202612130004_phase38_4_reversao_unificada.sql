-- ============================================================================
-- FASE 38.4 — CANCELAMENTO / DEVOLUÇÃO / ESTORNO UNIFICADOS (38.15)
-- ----------------------------------------------------------------------------
-- Diagnóstico corrigido (auditoria Fase 38 + estado após unidades 1-3):
-- * cancel_sale não exigia PIN nem permissão, não gerava registro de estorno
--   e não movia gaveta/financeiro/fiscal/fidelidade (a unidade 2 só corrigiu
--   o retorno de estoque quebrado);
-- * process_sale_refund estornava preço cheio x quantidade ignorando o
--   desconto, sem método de reembolso, sem teto pelo efetivamente pago e
--   devolvendo só ao produto pai (nunca à variação);
-- * condição era um booleano único do estorno inteiro: danificado ou voltava
--   ao disponível ou sumia (a unidade 2 mandou o não-revendável ao avariado,
--   mas sem condição por item);
-- * sale_reversals/loyalty_ledger (fase 32) nunca eram escritas.
--
-- Fluxo único reverse_sale_tx, distinguindo as quatro dimensões da spec:
-- * cancelamento comercial (_kind='cancelamento'): reversão integral do que
--   resta da venda, com retorno físico por condição de cada item;
-- * devolução de mercadoria (_kind='devolucao'): retorno físico parcial ou
--   integral, condição por item (revendável -> disponível; danificado ->
--   avariado, nunca disponível automaticamente);
-- * estorno financeiro (_kind='estorno_financeiro'): reversão do pagamento
--   sem retorno de mercadoria (valor informado ou itens sem retorno);
-- * cancelamento fiscal: NÃO é executado aqui — documento autorizado só é
--   marcado como pendência (cancellation_pending) para a unidade fiscal
--   (38.19); nenhum documento é fabricado nem cancelado em silêncio.
--
-- Valor: proporcional ao efetivamente cobrado (fator total/subtotal rateia
-- desconto/acréscimo/taxas), com teto pelo saldo ainda não revertido e pelo
-- efetivamente pago líquido de troco. Primeiro extingue o saldo a receber
-- aberto (sale_remaining/fiado/cobrança gerada); o restante é reembolso em
-- dinheiro/Pix/cartão/crédito, alocado por modalidade com teto pelo que
-- entrou em cada uma (não devolve em dinheiro o que entrou em Pix).
-- Efeitos por alocação, na mesma transação: dinheiro sai da gaveta da sessão
-- aberta do operador (cash_movements kind='estorno_venda', consumido pela
-- 38.14) ou vira pendência explícita se não há caixa aberto; Pix/cartão
-- manual gera lançamento financeiro de estorno e ajusta recebíveis de cartão
-- pendentes proporcionalmente; pagamento confirmado pelo provedor NÃO vira
-- estorno manual silencioso — fica pendente do provedor; crédito do cliente
-- volta como saldo. Fidelidade/cashback concedidos na venda revertem
-- proporcionalmente via loyalty_ledger. Auditoria + outbox na transação.
--
-- Autorização no banco pelo modo do cargo (37.4): cancel_sale_mode para
-- cancelamento, refund_sale_mode para devolução/estorno; 'pin' exige o PIN
-- do gerente (companies.manager_pin, padrão existente), 'direct' dispensa,
-- 'none' rejeita. cancel_sale/process_sale_refund viram wrappers finos do
-- fluxo único (assinaturas preservadas); nenhum caminho paralelo sobrevive.
-- A venda original é preservada: só status/saldo a receber mudam, com
-- registros compensatórios imutáveis. Guard de estoque e fase 37 intactos.
-- ============================================================================

-- 1. Registro da reversão: dimensões, método, efeitos e pendências ----------
ALTER TABLE public.sale_refunds
  ADD COLUMN IF NOT EXISTS reversal_kind text,
  ADD COLUMN IF NOT EXISTS gross_amount numeric(14,2),
  ADD COLUMN IF NOT EXISTS receivable_reduction_amount numeric(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS refund_method text,
  ADD COLUMN IF NOT EXISTS refund_status text NOT NULL DEFAULT 'completed',
  ADD COLUMN IF NOT EXISTS authorized_mode text,
  ADD COLUMN IF NOT EXISTS cash_session_id uuid REFERENCES public.cash_sessions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS cash_movement_id uuid,
  ADD COLUMN IF NOT EXISTS fiscal_status text,
  ADD COLUMN IF NOT EXISTS loyalty_points_reversed numeric(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS cashback_reversed numeric(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS request_hash text;

COMMENT ON COLUMN public.sale_refunds.gross_amount IS
  'Valor bruto revertido da venda (38.15), proporcional ao cobrado. refunded_amount é só o dinheiro devolvido; a diferença pode ter extinguido saldo a receber.';
COMMENT ON COLUMN public.sale_refunds.refund_status IS
  'completed | pending_provider (aguarda estorno do provedor) | pending_cash (sem caixa aberto p/ saída da gaveta) | mixed.';
COMMENT ON COLUMN public.sale_refunds.fiscal_status IS
  'sem_documento | cancelamento_pendente | devolucao_pendente | ja_cancelado. Pendência p/ 38.19; o documento nunca é cancelado aqui.';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sale_refunds_reversal_kind_chk') THEN
    ALTER TABLE public.sale_refunds
      ADD CONSTRAINT sale_refunds_reversal_kind_chk
      CHECK (reversal_kind IS NULL OR reversal_kind IN ('cancelamento', 'devolucao', 'estorno_financeiro'))
      NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sale_refunds_amounts_chk') THEN
    ALTER TABLE public.sale_refunds
      ADD CONSTRAINT sale_refunds_amounts_chk
      CHECK (refunded_amount >= 0
             AND (gross_amount IS NULL OR gross_amount >= 0)
             AND receivable_reduction_amount >= 0)
      NOT VALID;
  END IF;
END $$;

-- Idempotência com constraint de verdade (antes era só SELECT prévio):
-- mesma chave concorrente não duplica; chave reusada com dados diferentes é
-- rejeitada pelo request_hash na RPC.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.sale_refunds
    WHERE idempotency_key IS NOT NULL
    GROUP BY company_id, idempotency_key HAVING COUNT(*) > 1
  ) THEN
    CREATE UNIQUE INDEX IF NOT EXISTS uq_sale_refunds_company_idempotency
      ON public.sale_refunds (company_id, idempotency_key)
      WHERE idempotency_key IS NOT NULL;
  ELSE
    RAISE NOTICE 'Fase 38.4: chaves de idempotência de estorno duplicadas no histórico; índice único não criado até o saneamento.';
  END IF;
END $$;

ALTER TABLE public.sale_refund_items
  ADD COLUMN IF NOT EXISTS variant_id uuid REFERENCES public.product_variants(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS condition text,
  ADD COLUMN IF NOT EXISTS effective_unit_price numeric(14,2);

COMMENT ON COLUMN public.sale_refund_items.condition IS
  'revendavel (volta ao disponível) | danificado (volta ao avariado) | sem_retorno (estorno financeiro). returned_to_stock é espelho de revendavel.';
COMMENT ON COLUMN public.sale_refund_items.effective_unit_price IS
  'Preço efetivo rateado com desconto/acréscimo da venda; unit_price preserva o preço de tabela do item. subtotal = valor bruto revertido do item.';

-- Alocação do reembolso por modalidade, com o efeito de cada uma.
CREATE TABLE IF NOT EXISTS public.sale_refund_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  refund_id uuid NOT NULL REFERENCES public.sale_refunds(id) ON DELETE CASCADE,
  sale_id uuid NOT NULL REFERENCES public.sales(id) ON DELETE CASCADE,
  method text NOT NULL,
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  status text NOT NULL DEFAULT 'completed'
    CHECK (status IN ('completed', 'pending_provider', 'pending_cash')),
  cash_movement_id uuid,
  financial_entry_id uuid REFERENCES public.financial_entries(id) ON DELETE SET NULL,
  card_receivable_reduction_amount numeric(14,2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (refund_id, method, status)
);

COMMENT ON TABLE public.sale_refund_allocations IS
  'Como o reembolso saiu (38.15): uma linha por modalidade/estado, com o movimento de gaveta, lançamento financeiro ou redução de recebível que a executou.';

ALTER TABLE public.sale_refund_allocations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "sale_refund_allocations_select" ON public.sale_refund_allocations;
CREATE POLICY "sale_refund_allocations_select" ON public.sale_refund_allocations
  FOR SELECT TO authenticated
  USING (company_id = public.current_company_id());
REVOKE ALL ON public.sale_refund_allocations FROM PUBLIC;
REVOKE ALL ON public.sale_refund_allocations FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.sale_refund_allocations FROM authenticated;
GRANT SELECT ON public.sale_refund_allocations TO authenticated;
GRANT ALL ON public.sale_refund_allocations TO service_role;

-- sale_reversals (fase 32) passa a ser escrita pelo fluxo único.
ALTER TABLE public.sale_reversals
  ADD COLUMN IF NOT EXISTS refund_id uuid REFERENCES public.sale_refunds(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS gross_amount numeric(14,2),
  ADD COLUMN IF NOT EXISTS receivable_reduction_amount numeric(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS refund_status text,
  ADD COLUMN IF NOT EXISTS fiscal_status text,
  ADD COLUMN IF NOT EXISTS cashback_reversed numeric(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS cash_session_id uuid REFERENCES public.cash_sessions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS cash_movement_id uuid;

DO $$
DECLARE
  v_con record;
BEGIN
  FOR v_con IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'public.sale_reversals'::regclass AND contype = 'c'
      AND (pg_get_constraintdef(oid) LIKE '%reversal_type%'
           OR pg_get_constraintdef(oid) LIKE '%restock_condition%')
  LOOP
    EXECUTE format('ALTER TABLE public.sale_reversals DROP CONSTRAINT %I', v_con.conname);
  END LOOP;
END $$;

ALTER TABLE public.sale_reversals
  ADD CONSTRAINT sale_reversals_reversal_type_chk
    CHECK (reversal_type IN ('full_cancel', 'partial_cancel', 'return', 'financial_refund')),
  ADD CONSTRAINT sale_reversals_restock_condition_chk
    CHECK (restock_condition IN ('resellable', 'damaged', 'mixed', 'none'));

-- 2. Gaveta: movimento de estorno identificável pela 38.14 -------------------
ALTER TABLE public.cash_movements
  ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES public.companies(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS sale_id uuid REFERENCES public.sales(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS refund_id uuid REFERENCES public.sale_refunds(id) ON DELETE SET NULL;

SET LOCAL session_replication_role = replica;
UPDATE public.cash_movements cm
SET company_id = cs.company_id
FROM public.cash_sessions cs
WHERE cs.id = cm.session_id AND cm.company_id IS NULL;
SET LOCAL session_replication_role = DEFAULT;

COMMENT ON COLUMN public.cash_movements.kind IS
  'suprimento | sangria | estorno_venda (saída da gaveta por reembolso em dinheiro, 38.15; a 38.14 subtrai do esperado). amount é sempre positivo; o sinal vem do kind.';

CREATE UNIQUE INDEX IF NOT EXISTS uq_cash_movements_refund
  ON public.cash_movements (refund_id)
  WHERE refund_id IS NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sale_refunds_cash_movement_fk') THEN
    ALTER TABLE public.sale_refunds
      ADD CONSTRAINT sale_refunds_cash_movement_fk
      FOREIGN KEY (cash_movement_id) REFERENCES public.cash_movements(id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sale_refund_allocations_cash_movement_fk') THEN
    ALTER TABLE public.sale_refund_allocations
      ADD CONSTRAINT sale_refund_allocations_cash_movement_fk
      FOREIGN KEY (cash_movement_id) REFERENCES public.cash_movements(id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sale_reversals_cash_movement_fk') THEN
    ALTER TABLE public.sale_reversals
      ADD CONSTRAINT sale_reversals_cash_movement_fk
      FOREIGN KEY (cash_movement_id) REFERENCES public.cash_movements(id) ON DELETE SET NULL;
  END IF;
END $$;

-- 3. Financeiro/fiscal: vínculo do lançamento e pendência fiscal -------------
ALTER TABLE public.financial_entries
  ADD COLUMN IF NOT EXISTS refund_id uuid REFERENCES public.sale_refunds(id) ON DELETE SET NULL;

COMMENT ON COLUMN public.financial_entries.source IS
  'sale_remaining = conta a receber do saldo parcial/fiado (38.13); sale_refund = saída do reembolso Pix/cartão/transferência (paid) ou pendência de provedor/caixa (unpaid) da 38.15 — dedução de receita, não despesa operacional (classificação final na 38.16); NULL = manual/legado.';

ALTER TABLE public.fiscal_documents
  ADD COLUMN IF NOT EXISTS cancellation_pending boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS cancellation_pending_reason text,
  ADD COLUMN IF NOT EXISTS cancellation_pending_at timestamptz;

COMMENT ON COLUMN public.fiscal_documents.cancellation_pending IS
  'Reversão comercial registrou pendência de cancelamento/devolução fiscal (38.15). O documento só muda de status pelo fluxo fiscal verificado (38.19).';

-- 4. Autorização pelo modo do cargo (37.4), resolvida no banco ---------------
CREATE OR REPLACE FUNCTION public.sale_reversal_authorization_mode(_kind text)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _comp uuid := public.auth_company_id();
  _profile record;
  _role record;
  _mode text;
BEGIN
  IF _uid IS NULL OR _comp IS NULL THEN
    RETURN 'none';
  END IF;

  SELECT p.role, p.role_id, p.status, COALESCE(p.is_superadmin, false) AS is_superadmin
  INTO _profile
  FROM public.user_profiles p
  WHERE p.id = _uid AND p.company_id = _comp;

  IF NOT FOUND OR lower(coalesce(_profile.status, 'pendente')) <> 'ativo' THEN
    RETURN 'none';
  END IF;

  IF _profile.is_superadmin OR public.is_superadmin()
     OR lower(coalesce(_profile.role, '')) IN ('admin', 'proprietario', 'owner') THEN
    RETURN 'direct';
  END IF;

  IF _profile.role_id IS NOT NULL THEN
    SELECT * INTO _role FROM public.company_roles r
    WHERE r.id = _profile.role_id AND r.company_id = _comp;
  ELSE
    SELECT * INTO _role FROM public.company_roles r
    WHERE r.company_id = _comp AND lower(r.slug) = lower(coalesce(_profile.role, ''))
    LIMIT 1;
  END IF;

  IF NOT FOUND THEN
    RETURN 'none';
  END IF;

  _mode := CASE WHEN _kind = 'cancelamento'
    THEN _role.cancel_sale_mode ELSE _role.refund_sale_mode END;

  -- Normaliza os valores históricos do cargo.
  RETURN CASE lower(coalesce(_mode, 'none'))
    WHEN 'direct' THEN 'direct'
    WHEN 'all' THEN 'direct'
    WHEN 'pin' THEN 'pin'
    WHEN 'auth_required' THEN 'pin'
    ELSE 'none'
  END;
END;
$function$;

REVOKE ALL ON FUNCTION public.sale_reversal_authorization_mode(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.sale_reversal_authorization_mode(text) FROM anon;
REVOKE ALL ON FUNCTION public.sale_reversal_authorization_mode(text) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.sale_reversal_authorization_mode(text) TO service_role;

-- get_my_permissions passa a expor refund_sale_mode (a tela decide se pede
-- PIN; quem autoriza de verdade é reverse_sale_tx). Definição vigente da
-- 37.1 reproduzida com o campo novo nos dois ramos.
CREATE OR REPLACE FUNCTION public.get_my_permissions()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid uuid := auth.uid();
  _result jsonb;
  _is_active boolean;
  _company_ok boolean;
BEGIN
  SELECT
    (lower(coalesce(up.status, 'pendente')) = 'ativo'),
    public.is_company_operational(up.company_id)
  INTO _is_active, _company_ok
  FROM public.user_profiles up
  WHERE up.id = _uid;

  IF NOT FOUND OR NOT coalesce(_is_active, false) OR NOT coalesce(_company_ok, false) THEN
    RETURN jsonb_build_object(
      'user_id', _uid,
      'company_id', NULL,
      'status', coalesce((SELECT status FROM public.user_profiles WHERE id = _uid), 'bloqueado'),
      'company_operational', coalesce(_company_ok, false),
      'can_sell', false,
      'can_manage_products', false,
      'can_move_stock', false,
      'can_view_costs', false,
      'cancel_sale_mode', 'none',
      'refund_sale_mode', 'none',
      'discount_mode', 'none',
      'max_discount_percent', 0,
      'close_cash_mode', 'none',
      'can_view_profits', false,
      'manage_users_mode', 'none',
      'can_configure_company', false
    );
  END IF;

  SELECT jsonb_build_object(
    'user_id', up.id,
    'company_id', up.company_id,
    'full_name', up.full_name,
    'email', COALESCE(up.email, au.email),
    'status', up.status,
    'company_operational', true,
    'role_id', cr.id,
    'role_slug', COALESCE(cr.slug, up.role),
    'role_name', COALESCE(cr.name, up.role),
    'can_sell', COALESCE(cr.can_sell, up.role IN ('owner', 'proprietario', 'admin')),
    'can_manage_products', COALESCE(cr.can_manage_products, up.role IN ('owner', 'proprietario', 'admin')),
    'can_move_stock', COALESCE(cr.can_move_stock, up.role IN ('owner', 'proprietario', 'admin')),
    'can_view_costs', COALESCE(cr.can_view_costs, up.role IN ('owner', 'proprietario', 'admin')),
    'cancel_sale_mode', COALESCE(cr.cancel_sale_mode, CASE WHEN up.role IN ('owner', 'proprietario', 'admin') THEN 'all' ELSE 'none' END),
    'refund_sale_mode', COALESCE(cr.refund_sale_mode, CASE WHEN up.role IN ('owner', 'proprietario', 'admin') THEN 'direct' ELSE 'none' END),
    'discount_mode', COALESCE(cr.discount_mode, CASE WHEN up.role IN ('owner', 'proprietario', 'admin') THEN 'unlimited' ELSE 'none' END),
    'max_discount_percent', COALESCE(cr.max_discount_percent, CASE WHEN up.role IN ('owner', 'proprietario', 'admin') THEN 100 ELSE 0 END),
    'close_cash_mode', COALESCE(cr.close_cash_mode, CASE WHEN up.role IN ('owner', 'proprietario', 'admin') THEN 'all' ELSE 'none' END),
    'can_view_profits', COALESCE(cr.can_view_profits, up.role IN ('owner', 'proprietario', 'admin')),
    'manage_users_mode', COALESCE(cr.manage_users_mode, CASE WHEN up.role IN ('owner', 'proprietario', 'admin') THEN 'all' ELSE 'none' END),
    'can_configure_company', COALESCE(cr.can_configure_company, up.role IN ('owner', 'proprietario', 'admin'))
  )
  INTO _result
  FROM public.user_profiles up
  JOIN auth.users au ON au.id = up.id
  LEFT JOIN public.company_roles cr ON cr.company_id = up.company_id
    AND (cr.id = up.role_id OR (up.role_id IS NULL AND lower(cr.slug) = lower(coalesce(up.role, ''))))
  WHERE up.id = _uid;

  RETURN _result;
END;
$$;

ALTER TABLE public.sale_refunds
  ADD COLUMN IF NOT EXISTS warnings jsonb NOT NULL DEFAULT '[]'::jsonb;

-- Resultado canônico da reversão (também é o replay idempotente).
CREATE OR REPLACE FUNCTION public.sale_reversal_result(_refund_id uuid, _replay boolean)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  _r record;
BEGIN
  SELECT * INTO _r FROM public.sale_refunds WHERE id = _refund_id;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  RETURN jsonb_build_object(
    'refund_id', _r.id,
    'sale_id', _r.sale_id,
    'kind', _r.reversal_kind,
    'type', _r.refund_type,
    'gross_amount', COALESCE(_r.gross_amount, _r.refunded_amount),
    'refunded_amount', _r.refunded_amount,
    'receivable_reduction_amount', _r.receivable_reduction_amount,
    'refund_method', _r.refund_method,
    'refund_status', _r.refund_status,
    'fiscal_status', _r.fiscal_status,
    'cash_session_id', _r.cash_session_id,
    'cash_movement_id', _r.cash_movement_id,
    'loyalty_points_reversed', _r.loyalty_points_reversed,
    'cashback_reversed', _r.cashback_reversed,
    'warnings', COALESCE(_r.warnings, '[]'::jsonb),
    'allocations', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'method', a.method, 'amount', a.amount, 'status', a.status,
        'cash_movement_id', a.cash_movement_id,
        'financial_entry_id', a.financial_entry_id,
        'card_receivable_reduction_amount', a.card_receivable_reduction_amount
      ) ORDER BY a.method, a.status)
      FROM public.sale_refund_allocations a WHERE a.refund_id = _r.id
    ), '[]'::jsonb),
    'items', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'sale_item_id', ri.sale_item_id, 'product_id', ri.product_id,
        'variant_id', ri.variant_id, 'quantity', ri.quantity,
        'condition', ri.condition, 'subtotal', ri.subtotal
      ) ORDER BY ri.sale_item_id)
      FROM public.sale_refund_items ri WHERE ri.refund_id = _r.id
    ), '[]'::jsonb),
    'idempotent_replay', COALESCE(_replay, false)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.sale_reversal_result(uuid, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.sale_reversal_result(uuid, boolean) FROM anon;
REVOKE ALL ON FUNCTION public.sale_reversal_result(uuid, boolean) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.sale_reversal_result(uuid, boolean) TO service_role;

-- 5. Fluxo único de reversão --------------------------------------------------
CREATE OR REPLACE FUNCTION public.reverse_sale_tx(
  _sale_id uuid,
  _kind text,
  _reason text,
  _manager_pin text DEFAULT NULL::text,
  _items jsonb DEFAULT NULL::jsonb,
  _refund_method text DEFAULT NULL::text,
  _refund_allocations jsonb DEFAULT NULL::jsonb,
  _refund_amount numeric DEFAULT NULL::numeric,
  _cash_session_id uuid DEFAULT NULL::uuid,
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
  _kind_norm text := lower(trim(coalesce(_kind, '')));
  _mode text;
  _real_pin text;
  _hash text;
  _existing record;
  _sale record;
  _lines jsonb := '[]'::jsonb;
  _line jsonb;
  _req record;
  _item record;
  _items_subtotal numeric := 0;
  _total_qty numeric := 0;
  _remaining_qty_before numeric := 0;
  _returned_qty numeric := 0;
  _completes boolean := false;
  _factor numeric := 0;
  _raw_gross numeric := 0;
  _gross numeric := 0;
  _prior_gross numeric := 0;
  _prior_money numeric := 0;
  _paid_effective numeric := 0;
  _paid_by_method jsonb := '{}'::jsonb;
  _prior_by_method jsonb := '{}'::jsonb;
  _entry record;
  _outstanding numeric := 0;
  _receivable_reduction numeric := 0;
  _money numeric := 0;
  _warnings jsonb := '[]'::jsonb;
  _allocations jsonb := '[]'::jsonb;
  _suballocations jsonb := '[]'::jsonb;
  _alloc jsonb;
  _method text;
  _amount numeric;
  _cap numeric;
  _caps jsonb := '{}'::jsonb;
  _total_cap numeric := 0;
  _allocated numeric := 0;
  _idx integer;
  _refund_id uuid;
  _refund_type text;
  _method_label text;
  _restock_condition text;
  _conditions text[];
  _line_gross numeric;
  _allocated_gross numeric := 0;
  _session record;
  _cash_movement_id uuid;
  _cash_session_used uuid;
  _alloc_status text;
  _entry_id uuid;
  _card_reduction numeric;
  _recv record;
  _take numeric;
  _left numeric;
  _provider_portion numeric;
  _statuses text[] := ARRAY[]::text[];
  _refund_status text;
  _fiscal_status text;
  _customer record;
  _credit_key text;
  _credit record;
  _earned_points numeric := 0;
  _earned_cashback numeric := 0;
  _already_points numeric := 0;
  _already_cashback numeric := 0;
  _loyalty_points numeric := 0;
  _cashback_rev numeric := 0;
  _tx record;
  _charge record;
  _charge_left numeric;
  _payload jsonb;
  _event_type text;
  _remaining_after numeric := 0;
BEGIN
  IF _uid IS NULL OR _comp IS NULL THEN
    RAISE EXCEPTION 'Não autenticado.';
  END IF;

  _kind_norm := CASE _kind_norm
    WHEN 'cancelamento' THEN 'cancelamento'
    WHEN 'full_cancel' THEN 'cancelamento'
    WHEN 'devolucao' THEN 'devolucao'
    WHEN 'return' THEN 'devolucao'
    WHEN 'partial_cancel' THEN 'devolucao'
    WHEN 'estorno_financeiro' THEN 'estorno_financeiro'
    WHEN 'financial_refund' THEN 'estorno_financeiro'
    ELSE NULL
  END;
  IF _kind_norm IS NULL THEN
    RAISE EXCEPTION 'Tipo de reversão inválido: %. Use cancelamento, devolucao ou estorno_financeiro.', _kind;
  END IF;
  IF length(trim(coalesce(_reason, ''))) < 3 THEN
    RAISE EXCEPTION 'Informe a justificativa da reversão (mínimo 3 caracteres).';
  END IF;

  -- Autorização do cargo no banco; PIN só quando o modo exige.
  _mode := public.sale_reversal_authorization_mode(_kind_norm);
  IF _mode = 'none' THEN
    INSERT INTO public.security_logs (user_id, company_id, event_type, details)
    VALUES (_uid, _comp, 'UNAUTHORIZED_SALE_REVERSAL',
      'Cargo sem permissão de ' || _kind_norm || ' na venda: ' || coalesce(_sale_id::text, 'null'));
    RAISE EXCEPTION 'Seu cargo não tem permissão para % de venda.', _kind_norm;
  END IF;
  IF _mode = 'pin' THEN
    SELECT manager_pin INTO _real_pin FROM public.companies WHERE id = _comp;
    IF _real_pin IS NULL OR trim(coalesce(_real_pin, '')) = '' THEN
      RAISE EXCEPTION 'PIN do gerente não definido para a empresa. Defina em Configurar Empresa antes de reverter vendas.';
    END IF;
    IF trim(coalesce(_manager_pin, '')) <> _real_pin THEN
      INSERT INTO public.security_logs (user_id, company_id, event_type, details)
      VALUES (_uid, _comp, 'INVALID_MANAGER_PIN',
        'Tentativa de ' || _kind_norm || ' com PIN de gerente incorreto na venda: ' || coalesce(_sale_id::text, 'null'));
      RAISE EXCEPTION 'PIN do gerente inválido. Autorização negada.';
    END IF;
  END IF;

  _hash := md5(jsonb_build_object(
    'sale_id', _sale_id, 'kind', _kind_norm, 'reason', trim(_reason),
    'items', coalesce(_items, 'null'::jsonb),
    'refund_method', _refund_method,
    'refund_allocations', coalesce(_refund_allocations, 'null'::jsonb),
    'refund_amount', _refund_amount
  )::text);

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

  PERFORM public.check_rate_limit('reverse_sale', 15, 60);

  -- Lock da venda serializa reversões concorrentes (tetos por item/valor).
  SELECT * INTO _sale
  FROM public.sales
  WHERE id = _sale_id AND company_id = _comp
  FOR UPDATE;

  IF NOT FOUND THEN
    INSERT INTO public.security_logs (user_id, company_id, event_type, details)
    VALUES (_uid, _comp, 'UNAUTHORIZED_SALE_REVERSAL',
      'Tentativa de reverter venda inexistente ou de outra empresa: ' || coalesce(_sale_id::text, 'null'));
    RAISE EXCEPTION 'Venda não encontrada ou pertence a outra empresa.';
  END IF;
  IF _sale.status IN ('cancelled', 'cancelada') THEN
    RAISE EXCEPTION 'Esta venda já foi totalmente cancelada.';
  END IF;
  IF _sale.status NOT IN ('completed', 'concluida', 'parcialmente_cancelada', 'partially_refunded') THEN
    RAISE EXCEPTION 'Venda em status % não pode ser revertida.', _sale.status;
  END IF;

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

  PERFORM set_config('nexa.trusted_rpc', 'true', true);

  PERFORM 1 FROM public.sale_items
  WHERE sale_id = _sale_id
  ORDER BY product_id, id
  FOR UPDATE;

  SELECT COALESCE(SUM(quantity * COALESCE(unit_price, price, 0)), 0),
         COALESCE(SUM(quantity), 0),
         COALESCE(SUM(quantity - COALESCE(refunded_qty, 0)), 0)
  INTO _items_subtotal, _total_qty, _remaining_qty_before
  FROM public.sale_items
  WHERE sale_id = _sale_id;

  -- Linhas da reversão com condição por item.
  IF _items IS NULL OR jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) = 0 THEN
    IF _kind_norm = 'estorno_financeiro' THEN
      IF COALESCE(_refund_amount, 0) <= 0 THEN
        RAISE EXCEPTION 'Informe o valor do estorno financeiro.';
      END IF;
    ELSE
      FOR _item IN
        SELECT * FROM public.sale_items
        WHERE sale_id = _sale_id AND quantity - COALESCE(refunded_qty, 0) > 0
        ORDER BY product_id, id
      LOOP
        _lines := _lines || jsonb_build_object(
          'sale_item_id', _item.id, 'product_id', _item.product_id,
          'variant_id', _item.variant_id,
          'quantity', _item.quantity - COALESCE(_item.refunded_qty, 0),
          'condition', 'revendavel',
          'unit_price', COALESCE(_item.unit_price, _item.price, 0),
          'cost_price', COALESCE(_item.cost_price, _item.unit_cost_at_sale, 0)
        );
      END LOOP;
    END IF;
  ELSE
    IF _refund_amount IS NOT NULL THEN
      RAISE EXCEPTION 'Valor da reversão com itens é calculado proporcionalmente; não informe _refund_amount.';
    END IF;
    FOR _req IN
      SELECT (elem ->> 'sale_item_id')::uuid AS item_id,
             lower(trim(coalesce(elem ->> 'condition', 'revendavel'))) AS condition,
             SUM((elem ->> 'quantity')::numeric) AS qty
      FROM jsonb_array_elements(_items) AS elem
      GROUP BY 1, 2
      ORDER BY 1, 2
    LOOP
      IF _req.condition NOT IN ('revendavel', 'danificado', 'sem_retorno') THEN
        RAISE EXCEPTION 'Condição do item inválida: %.', _req.condition;
      END IF;
      IF _kind_norm = 'devolucao' AND _req.condition = 'sem_retorno' THEN
        RAISE EXCEPTION 'Devolução exige retorno físico (revendavel ou danificado). Sem retorno é estorno financeiro.';
      END IF;
      IF _kind_norm = 'estorno_financeiro' AND _req.condition <> 'sem_retorno' THEN
        RAISE EXCEPTION 'Estorno financeiro não retorna mercadoria. Retorno físico é devolução.';
      END IF;
      SELECT * INTO _item FROM public.sale_items
      WHERE id = _req.item_id AND sale_id = _sale_id;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Item da venda não encontrado.';
      END IF;
      IF _req.qty <= 0 THEN
        RAISE EXCEPTION 'Quantidade de reversão inválida no item.';
      END IF;
      _lines := _lines || jsonb_build_object(
        'sale_item_id', _item.id, 'product_id', _item.product_id,
        'variant_id', _item.variant_id,
        'quantity', _req.qty,
        'condition', _req.condition,
        'unit_price', COALESCE(_item.unit_price, _item.price, 0),
        'cost_price', COALESCE(_item.cost_price, _item.unit_cost_at_sale, 0)
      );
    END LOOP;
    -- Teto por item somando as condições do mesmo item.
    FOR _req IN
      SELECT (elem ->> 'sale_item_id')::uuid AS item_id,
             SUM((elem ->> 'quantity')::numeric) AS qty
      FROM jsonb_array_elements(_lines) AS elem
      GROUP BY 1
    LOOP
      SELECT * INTO _item FROM public.sale_items WHERE id = _req.item_id;
      IF COALESCE(_item.refunded_qty, 0) + _req.qty > _item.quantity THEN
        RAISE EXCEPTION 'Quantidade de reversão maior que o saldo disponível do item.';
      END IF;
    END LOOP;
  END IF;

  SELECT COALESCE(SUM((elem ->> 'quantity')::numeric), 0) INTO _returned_qty
  FROM jsonb_array_elements(_lines) AS elem;

  IF _kind_norm <> 'estorno_financeiro' AND _returned_qty <= 0 THEN
    RAISE EXCEPTION 'Nenhum item disponível para reversão nesta venda.';
  END IF;
  IF _kind_norm = 'cancelamento' AND _returned_qty < _remaining_qty_before - 0.0001 THEN
    RAISE EXCEPTION 'Cancelamento comercial reverte tudo o que resta da venda. Para parte dos itens, use devolução.';
  END IF;
  _completes := _remaining_qty_before > 0 AND _returned_qty >= _remaining_qty_before - 0.0001;

  -- Valor bruto proporcional ao cobrado, com teto pelo ainda não revertido.
  SELECT COALESCE(SUM(COALESCE(gross_amount, refunded_amount)), 0),
         COALESCE(SUM(refunded_amount), 0)
  INTO _prior_gross, _prior_money
  FROM public.sale_refunds
  WHERE sale_id = _sale_id AND company_id = _comp;

  IF _kind_norm = 'estorno_financeiro' AND jsonb_array_length(_lines) = 0 THEN
    _gross := ROUND(_refund_amount, 2);
    IF _gross > GREATEST(ROUND(COALESCE(_sale.total, 0) - _prior_gross, 2), 0) + 0.009 THEN
      RAISE EXCEPTION 'Estorno (%) maior que o saldo ainda não revertido da venda (%).',
        _gross, GREATEST(ROUND(COALESCE(_sale.total, 0) - _prior_gross, 2), 0);
    END IF;
  ELSIF _completes THEN
    _gross := GREATEST(ROUND(COALESCE(_sale.total, 0) - _prior_gross, 2), 0);
  ELSE
    IF _items_subtotal > 0 THEN
      _factor := COALESCE(_sale.total, 0) / _items_subtotal;
      SELECT COALESCE(SUM((elem ->> 'quantity')::numeric * (elem ->> 'unit_price')::numeric), 0)
      INTO _raw_gross FROM jsonb_array_elements(_lines) AS elem;
      _raw_gross := _raw_gross * _factor;
    ELSIF _total_qty > 0 THEN
      _raw_gross := _returned_qty * COALESCE(_sale.total, 0) / _total_qty;
    ELSE
      _raw_gross := 0;
    END IF;
    _gross := LEAST(ROUND(_raw_gross, 2),
                    GREATEST(ROUND(COALESCE(_sale.total, 0) - _prior_gross, 2), 0));
  END IF;

  -- Pagamentos efetivos (líquidos de troco; fiado e cobrança gerada não são
  -- dinheiro recebido) e saldo a receber aberto.
  PERFORM 1 FROM public.sale_payments
  WHERE sale_id = _sale_id
  ORDER BY created_at, id
  FOR UPDATE;

  SELECT COALESCE(jsonb_object_agg(method, amount), '{}'::jsonb),
         COALESCE(SUM(amount), 0)
  INTO _paid_by_method, _paid_effective
  FROM (
    SELECT COALESCE(payment_method, method) AS method, SUM(amount) AS amount
    FROM public.sale_payments
    WHERE sale_id = _sale_id
      AND COALESCE(status, 'manual_registered') <> 'charge_generated'
      AND COALESCE(payment_method, method) <> 'fiado'
      AND amount > 0
    GROUP BY 1
  ) paid;

  IF NOT EXISTS (SELECT 1 FROM public.sale_payments WHERE sale_id = _sale_id) THEN
    -- Venda legada sem pagamentos detalhados: usa o cabeçalho, sem inventar.
    _method := CASE WHEN COALESCE(_sale.payment_method, 'dinheiro') IN
      ('dinheiro','pix','debito','credito','transferencia','vale_presente',
       'vale_alimentacao','vale_refeicao','credito_cliente')
      THEN _sale.payment_method ELSE 'dinheiro' END;
    _paid_effective := LEAST(COALESCE(_sale.amount_paid, 0), COALESCE(_sale.total, 0));
    IF COALESCE(_sale.payment_method, '') = 'fiado' THEN
      _paid_effective := 0;
    END IF;
    _paid_by_method := CASE WHEN _paid_effective > 0
      THEN jsonb_build_object(_method, _paid_effective) ELSE '{}'::jsonb END;
    _warnings := _warnings || jsonb_build_array(
      'Venda sem pagamentos detalhados: teto de reembolso derivado do cabeçalho.');
  END IF;

  SELECT * INTO _entry
  FROM public.financial_entries
  WHERE sale_id = _sale_id AND company_id = _comp AND source = 'sale_remaining'
  FOR UPDATE;

  IF FOUND THEN
    IF COALESCE(_entry.paid, false) THEN
      _outstanding := 0;
      IF COALESCE(_entry.amount, 0) > 0 THEN
        -- Saldo recebido depois (baixa manual): vira valor pago reembolsável.
        _paid_effective := ROUND(_paid_effective + _entry.amount, 2);
        _paid_by_method := jsonb_set(_paid_by_method, ARRAY['dinheiro'],
          to_jsonb(ROUND(COALESCE((_paid_by_method ->> 'dinheiro')::numeric, 0) + _entry.amount, 2)));
        _warnings := _warnings || jsonb_build_array(
          'Saldo a receber baixado sem modalidade registrada: tratado como dinheiro para o teto de reembolso.');
      END IF;
    ELSE
      _outstanding := GREATEST(COALESCE(_entry.amount, 0), 0);
    END IF;
  ELSE
    _outstanding := GREATEST(COALESCE(_sale.remaining_amount, 0), 0);
  END IF;

  _receivable_reduction := ROUND(LEAST(_gross, _outstanding), 2);
  _money := ROUND(_gross - _receivable_reduction, 2);
  IF _money > GREATEST(ROUND(_paid_effective - _prior_money, 2), 0) + 0.009 THEN
    _warnings := _warnings || jsonb_build_array(
      'Reembolso limitado ao efetivamente pago ainda não devolvido; divergência histórica registrada.');
    _money := GREATEST(ROUND(_paid_effective - _prior_money, 2), 0);
  END IF;

  -- Alocações por modalidade, com teto pelo que entrou em cada uma.
  SELECT COALESCE(jsonb_object_agg(method, amount), '{}'::jsonb)
  INTO _prior_by_method
  FROM (
    SELECT method, SUM(amount) AS amount
    FROM public.sale_refund_allocations
    WHERE sale_id = _sale_id AND company_id = _comp
    GROUP BY method
  ) prior_alloc;

  IF _money > 0 THEN
    IF _refund_allocations IS NOT NULL
       AND jsonb_typeof(_refund_allocations) = 'array'
       AND jsonb_array_length(_refund_allocations) > 0 THEN
      FOR _req IN
        SELECT lower(trim(elem ->> 'method')) AS method,
               SUM(ROUND((elem ->> 'amount')::numeric, 2)) AS qty
        FROM jsonb_array_elements(_refund_allocations) AS elem
        GROUP BY 1
      LOOP
        _allocations := _allocations || jsonb_build_object(
          'method', _req.method, 'amount', _req.qty);
      END LOOP;
    ELSIF NULLIF(trim(coalesce(_refund_method, '')), '') IS NOT NULL THEN
      _allocations := jsonb_build_array(jsonb_build_object(
        'method', lower(trim(_refund_method)), 'amount', _money));
    ELSE
      -- Automático: devolve em cada modalidade o que nela entrou.
      FOR _method IN SELECT jsonb_object_keys(_paid_by_method)
      LOOP
        _cap := GREATEST(ROUND(
          COALESCE((_paid_by_method ->> _method)::numeric, 0)
          - COALESCE((_prior_by_method ->> _method)::numeric, 0)
          - GREATEST(
              _prior_money
              - COALESCE((SELECT SUM(value::numeric) FROM jsonb_each_text(_prior_by_method)), 0)
              - GREATEST(_paid_effective - COALESCE((_paid_by_method ->> _method)::numeric, 0), 0),
              0),
          2), 0);
        IF _cap > 0 THEN
          _caps := _caps || jsonb_build_object(_method, _cap);
          _total_cap := ROUND(_total_cap + _cap, 2);
        END IF;
      END LOOP;
      IF _total_cap <= 0 THEN
        RAISE EXCEPTION 'Sem modalidade com saldo reembolsável para devolver %.', _money;
      END IF;
      _idx := 0;
      FOR _method IN SELECT jsonb_object_keys(_caps) ORDER BY 1
      LOOP
        _idx := _idx + 1;
        _amount := CASE
          WHEN _idx = (SELECT COUNT(*) FROM jsonb_object_keys(_caps))
            THEN ROUND(_money - _allocated, 2)
          ELSE LEAST((_caps ->> _method)::numeric,
                     ROUND(_money * (_caps ->> _method)::numeric / _total_cap, 2))
        END;
        IF _amount > 0 THEN
          _allocations := _allocations || jsonb_build_object(
            'method', _method, 'amount', _amount);
          _allocated := ROUND(_allocated + _amount, 2);
        END IF;
      END LOOP;
    END IF;

    SELECT COALESCE(SUM((elem ->> 'amount')::numeric), 0) INTO _allocated
    FROM jsonb_array_elements(_allocations) AS elem;
    IF ABS(_allocated - _money) > 0.009 THEN
      RAISE EXCEPTION 'Alocações do reembolso (%) não somam o valor a devolver (%).',
        _allocated, _money;
    END IF;

    FOR _alloc IN SELECT * FROM jsonb_array_elements(_allocations)
    LOOP
      _method := _alloc ->> 'method';
      _amount := (_alloc ->> 'amount')::numeric;
      IF _method NOT IN ('dinheiro','pix','debito','credito','transferencia',
                         'vale_presente','vale_alimentacao','vale_refeicao','credito_cliente') THEN
        RAISE EXCEPTION 'Método de reembolso inválido: %.', _method;
      END IF;
      IF _amount <= 0 THEN
        RAISE EXCEPTION 'Valor de reembolso inválido na modalidade %.', _method;
      END IF;
      IF _method <> 'credito_cliente' THEN
        _cap := GREATEST(ROUND(
          COALESCE((_paid_by_method ->> _method)::numeric, 0)
          - COALESCE((_prior_by_method ->> _method)::numeric, 0)
          - GREATEST(
              _prior_money
              - COALESCE((SELECT SUM(value::numeric) FROM jsonb_each_text(_prior_by_method)), 0)
              - GREATEST(_paid_effective - COALESCE((_paid_by_method ->> _method)::numeric, 0), 0),
              0),
          2), 0);
        IF _amount > _cap + 0.009 THEN
          RAISE EXCEPTION
            'Reembolso em % (%) maior que o recebido nessa modalidade ainda não devolvido (%).',
            _method, _amount, _cap;
        END IF;
      END IF;
    END LOOP;
  END IF;

  _refund_type := CASE WHEN _completes
    OR (_kind_norm = 'estorno_financeiro' AND jsonb_array_length(_lines) = 0
        AND _prior_gross + _gross >= COALESCE(_sale.total, 0) - 0.009)
    THEN 'integral' ELSE 'parcial' END;
  _method_label := CASE
    WHEN jsonb_array_length(_allocations) = 0 AND _receivable_reduction > 0 THEN 'conta_receber'
    WHEN jsonb_array_length(_allocations) = 0 THEN 'sem_reembolso'
    WHEN jsonb_array_length(_allocations) = 1 THEN _allocations -> 0 ->> 'method'
    ELSE 'multiplo' END;

  SELECT array_agg(DISTINCT elem ->> 'condition') INTO _conditions
  FROM jsonb_array_elements(_lines) AS elem;
  _restock_condition := CASE
    WHEN _conditions IS NULL OR _conditions = ARRAY['sem_retorno'] THEN 'none'
    WHEN _conditions = ARRAY['revendavel'] THEN 'resellable'
    WHEN _conditions = ARRAY['danificado'] THEN 'damaged'
    ELSE 'mixed' END;

  BEGIN
    INSERT INTO public.sale_refunds (
      company_id, sale_id, operator_id, authorized_by_role, refund_type,
      refunded_amount, refund_reason, idempotency_key, reversal_kind,
      gross_amount, receivable_reduction_amount, refund_method, refund_status,
      authorized_mode, warnings, request_hash
    ) VALUES (
      _comp, _sale_id, _uid, _mode, _refund_type,
      _money, trim(_reason), _idempotency_key, _kind_norm,
      _gross, _receivable_reduction, _method_label, 'completed',
      _mode, _warnings, _hash
    )
    RETURNING id INTO _refund_id;
  EXCEPTION WHEN unique_violation THEN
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
    RAISE;
  END;

  -- Itens: teto consumido, espelhos returned/cancelled e valor rateado.
  _idx := 0;
  FOR _line IN SELECT * FROM jsonb_array_elements(_lines)
  LOOP
    _idx := _idx + 1;
    IF _idx = jsonb_array_length(_lines) THEN
      _line_gross := ROUND(_gross - _allocated_gross, 2);
    ELSIF _items_subtotal > 0 THEN
      _line_gross := ROUND(
        (_line ->> 'quantity')::numeric * (_line ->> 'unit_price')::numeric
        * COALESCE(_sale.total, 0) / _items_subtotal, 2);
    ELSIF _total_qty > 0 THEN
      _line_gross := ROUND(
        (_line ->> 'quantity')::numeric * COALESCE(_sale.total, 0) / _total_qty, 2);
    ELSE
      _line_gross := 0;
    END IF;
    _allocated_gross := ROUND(_allocated_gross + _line_gross, 2);

    UPDATE public.sale_items
    SET refunded_qty = COALESCE(refunded_qty, 0) + (_line ->> 'quantity')::numeric,
        returned_quantity = COALESCE(returned_quantity, 0)
          + CASE WHEN _kind_norm = 'devolucao'
              THEN (_line ->> 'quantity')::numeric ELSE 0 END,
        cancelled_quantity = COALESCE(cancelled_quantity, 0)
          + CASE WHEN _kind_norm = 'cancelamento'
              THEN (_line ->> 'quantity')::numeric ELSE 0 END
    WHERE id = (_line ->> 'sale_item_id')::uuid;

    INSERT INTO public.sale_refund_items (
      refund_id, sale_item_id, product_id, variant_id, quantity,
      unit_price, effective_unit_price, subtotal, returned_to_stock, condition
    ) VALUES (
      _refund_id,
      (_line ->> 'sale_item_id')::uuid,
      (_line ->> 'product_id')::uuid,
      NULLIF(_line ->> 'variant_id', '')::uuid,
      (_line ->> 'quantity')::numeric,
      (_line ->> 'unit_price')::numeric,
      CASE WHEN (_line ->> 'quantity')::numeric > 0
        THEN ROUND(_line_gross / (_line ->> 'quantity')::numeric, 2) ELSE 0 END,
      _line_gross,
      (_line ->> 'condition') = 'revendavel',
      _line ->> 'condition'
    );
  END LOOP;

  -- Retorno físico pelo núcleo, agregado por produto/condição em ordem de
  -- lock. Danificado entra no físico como avariado (disponível não sobe).
  FOR _req IN
    SELECT (elem ->> 'product_id')::uuid AS item_id,
           elem ->> 'condition' AS condition,
           SUM((elem ->> 'quantity')::numeric) AS qty
    FROM jsonb_array_elements(_lines) AS elem
    WHERE elem ->> 'condition' <> 'sem_retorno'
    GROUP BY 1, 2
    ORDER BY 1, 2
  LOOP
    PERFORM public.apply_stock_movement_tx(
      p_company_id := _comp,
      p_product_id := _req.item_id,
      p_movement_type := CASE WHEN _kind_norm = 'cancelamento'
        THEN 'cancellation' ELSE 'return' END,
      p_quantity_delta := _req.qty,
      p_unit_cost := (
        SELECT CASE WHEN SUM((e ->> 'quantity')::numeric) > 0
          THEN SUM((e ->> 'quantity')::numeric * (e ->> 'cost_price')::numeric)
               / SUM((e ->> 'quantity')::numeric)
          ELSE 0 END
        FROM jsonb_array_elements(_lines) AS e
        WHERE (e ->> 'product_id')::uuid = _req.item_id
          AND e ->> 'condition' = _req.condition
      ),
      p_reference_type := 'sale_reversal',
      p_reference_id := _refund_id::text,
      p_idempotency_key := 'reversal:' || _refund_id::text || ':'
        || _req.item_id::text || ':' || _req.condition,
      p_reason := CASE _req.condition
        WHEN 'danificado' THEN 'Reversão (avariado): ' || trim(_reason)
        ELSE 'Reversão: ' || trim(_reason) END,
      p_actor_user_id := _uid,
      p_damaged_delta := CASE WHEN _req.condition = 'danificado'
        THEN _req.qty ELSE 0 END
    );
  END LOOP;

  -- Variação revendável recupera o próprio saldo; danificado não ressuscita
  -- saldo vendável da variação (o avariado fica no produto pai).
  FOR _req IN
    SELECT (elem ->> 'variant_id')::uuid AS item_id,
           SUM((elem ->> 'quantity')::numeric) AS qty
    FROM jsonb_array_elements(_lines) AS elem
    WHERE NULLIF(elem ->> 'variant_id', '') IS NOT NULL
      AND elem ->> 'condition' = 'revendavel'
    GROUP BY 1
    ORDER BY 1
  LOOP
    UPDATE public.product_variants
    SET stock = COALESCE(stock, 0) + _req.qty,
        stock_initialized = true
    WHERE id = _req.item_id AND company_id = _comp;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Variação % não encontrada ou pertence a outra empresa.', _req.item_id;
    END IF;
  END LOOP;

  -- Conta a receber: baixa/ajuste do saldo extinto pela reversão.
  IF _receivable_reduction > 0 AND _entry.id IS NOT NULL
     AND NOT COALESCE(_entry.paid, false) THEN
    UPDATE public.financial_entries
    SET amount = ROUND(GREATEST(COALESCE(amount, 0) - _receivable_reduction, 0), 2),
        paid = (ROUND(GREATEST(COALESCE(amount, 0) - _receivable_reduction, 0), 2) = 0),
        paid_at = CASE
          WHEN ROUND(GREATEST(COALESCE(amount, 0) - _receivable_reduction, 0), 2) = 0
            THEN now() ELSE paid_at END,
        notes = COALESCE(notes || ' ', '')
          || format('Saldo reduzido em %s pela reversão %s da venda #%s (sem recebimento).',
                    _receivable_reduction, _refund_id, _sale.number)
    WHERE id = _entry.id;
  END IF;

  -- Cobrança Pix gerada e não confirmada acompanha o saldo extinto.
  _charge_left := _receivable_reduction;
  IF _charge_left > 0 THEN
    FOR _charge IN
      SELECT * FROM public.pix_charges
      WHERE sale_id = _sale_id AND company_id = _comp
        AND lower(coalesce(status, 'pending')) IN ('pending', 'pendente')
      ORDER BY created_at, id
      FOR UPDATE
    LOOP
      EXIT WHEN _charge_left <= 0;
      _take := LEAST(COALESCE(_charge.amount, 0), _charge_left);
      UPDATE public.pix_charges
      SET amount = ROUND(GREATEST(COALESCE(amount, 0) - _take, 0), 2),
          status = CASE WHEN ROUND(GREATEST(COALESCE(amount, 0) - _take, 0), 2) = 0
            THEN 'cancelled' ELSE status END,
          updated_at = now()
      WHERE id = _charge.id;
      _charge_left := ROUND(_charge_left - _take, 2);
    END LOOP;
  END IF;

  -- Subalocações: a parte confirmada pelo provedor fica pendente dele; a
  -- parte manual é declaração do operador de que devolveu.
  FOR _alloc IN SELECT * FROM jsonb_array_elements(_allocations)
  LOOP
    _method := _alloc ->> 'method';
    _amount := (_alloc ->> 'amount')::numeric;
    IF _method IN ('pix', 'debito', 'credito', 'transferencia') THEN
      SELECT COALESCE(SUM(amount), 0) INTO _provider_portion
      FROM public.sale_payments
      WHERE sale_id = _sale_id
        AND COALESCE(payment_method, method) = _method
        AND COALESCE(status, '') = 'provider_confirmed'
        AND COALESCE(verified_by_provider, false);
      _provider_portion := GREATEST(ROUND(_provider_portion - COALESCE((
        SELECT SUM(amount) FROM public.sale_refund_allocations
        WHERE sale_id = _sale_id AND company_id = _comp
          AND method = _method AND status = 'pending_provider'
      ), 0), 2), 0);
      _provider_portion := LEAST(_amount, _provider_portion);
      IF _provider_portion > 0 THEN
        _suballocations := _suballocations || jsonb_build_object(
          'method', _method, 'amount', _provider_portion,
          'status', 'pending_provider');
      END IF;
      IF _amount - _provider_portion > 0 THEN
        _suballocations := _suballocations || jsonb_build_object(
          'method', _method, 'amount', ROUND(_amount - _provider_portion, 2),
          'status', 'completed');
      END IF;
    ELSE
      _suballocations := _suballocations || jsonb_build_object(
        'method', _method, 'amount', _amount, 'status', 'completed');
    END IF;
  END LOOP;

  -- Efeitos por subalocação.
  FOR _alloc IN SELECT * FROM jsonb_array_elements(_suballocations)
  LOOP
    _method := _alloc ->> 'method';
    _amount := (_alloc ->> 'amount')::numeric;
    _alloc_status := _alloc ->> 'status';
    _entry_id := NULL;
    _card_reduction := 0;

    IF _method = 'dinheiro' THEN
      IF _cash_session_id IS NOT NULL THEN
        SELECT * INTO _session FROM public.cash_sessions
        WHERE id = _cash_session_id AND company_id = _comp
        FOR UPDATE;
        IF NOT FOUND OR _session.status <> 'open' THEN
          RAISE EXCEPTION 'Sessão de caixa informada não está aberta para esta empresa.';
        END IF;
      ELSE
        SELECT * INTO _session FROM public.cash_sessions
        WHERE company_id = _comp AND status = 'open' AND user_id = _uid
        ORDER BY opened_at DESC
        LIMIT 1
        FOR UPDATE;
      END IF;

      IF _session.id IS NOT NULL THEN
        INSERT INTO public.cash_movements (
          company_id, session_id, user_id, kind, amount, reason, sale_id, refund_id
        ) VALUES (
          _comp, _session.id, _uid, 'estorno_venda', _amount,
          format('Reembolso em dinheiro da venda #%s: %s', _sale.number, trim(_reason)),
          _sale_id, _refund_id
        )
        RETURNING id INTO _cash_movement_id;
        _cash_session_used := _session.id;
        _alloc_status := 'completed';
      ELSE
        -- Sem caixa aberto: pendência explícita, nunca saída invisível.
        INSERT INTO public.financial_entries (
          company_id, kind, expense_type, category, description, party_name,
          document_number, amount, due_date, paid, notes, sale_id, source, refund_id
        ) VALUES (
          _comp, 'expense', 'variable', 'Estornos de vendas',
          format('Reembolso em dinheiro pendente de caixa — venda #%s', _sale.number),
          _sale.customer_name, _sale.number::text, _amount, CURRENT_DATE, false,
          format('Reversão %s sem sessão de caixa aberta do operador; pagar/registrar na abertura do caixa. Motivo: %s',
                 _refund_id, trim(_reason)),
          _sale_id, 'sale_refund', _refund_id
        )
        RETURNING id INTO _entry_id;
        _alloc_status := 'pending_cash';
        _warnings := _warnings || jsonb_build_array(
          'Reembolso em dinheiro sem caixa aberto: registrado como pendência financeira.');
      END IF;

    ELSIF _method = 'credito_cliente' THEN
      _credit_key := lower(trim(coalesce(
        NULLIF(trim(coalesce(_sale.customer_phone, '')), ''),
        NULLIF(trim(coalesce(_sale.customer_name, '')), ''))));
      IF _credit_key IS NULL OR _credit_key = '' THEN
        RAISE EXCEPTION 'Reembolso em crédito exige cliente identificado na venda.';
      END IF;
      SELECT * INTO _credit FROM public.customer_credits
      WHERE company_id = _comp AND customer_key = _credit_key
      FOR UPDATE;
      IF FOUND THEN
        UPDATE public.customer_credits
        SET balance = ROUND(COALESCE(balance, 0) + _amount, 2),
            customer_name = COALESCE(NULLIF(trim(coalesce(_sale.customer_name, '')), ''), customer_name),
            updated_at = now()
        WHERE id = _credit.id;
      ELSE
        INSERT INTO public.customer_credits (company_id, customer_key, customer_name, balance)
        VALUES (_comp, _credit_key,
                COALESCE(NULLIF(trim(coalesce(_sale.customer_name, '')), ''), 'Cliente'),
                _amount);
      END IF;
      IF _sale.customer_id IS NOT NULL THEN
        INSERT INTO public.customer_ledger (
          company_id, customer_id, kind, amount, points, description, settled
        ) VALUES (
          _comp, _sale.customer_id, 'store_credit_refund', _amount, 0,
          format('Crédito de reversão da venda #%s: %s', _sale.number, trim(_reason)), true
        );
      END IF;

    ELSE
      -- Cartão: recebíveis pendentes caem proporcionalmente (últimas
      -- parcelas primeiro); o que já liquidou vira saída financeira.
      IF _method IN ('debito', 'credito') THEN
        _left := _amount;
        FOR _recv IN
          SELECT * FROM public.card_receivables
          WHERE sale_id = _sale_id AND company_id = _comp
            AND COALESCE(status, 'pending') = 'pending'
            AND NOT COALESCE(settled, false)
            AND COALESCE(gross_amount, 0) > 0
            AND ((_method = 'debito' AND modality = 'debit')
                 OR (_method = 'credito' AND modality LIKE 'credit%'))
          ORDER BY expected_date DESC, installment_number DESC, created_at DESC
          FOR UPDATE
        LOOP
          EXIT WHEN _left <= 0;
          _take := LEAST(COALESCE(_recv.gross_amount, 0), _left);
          UPDATE public.card_receivables
          SET gross_amount = ROUND(gross_amount - _take, 2),
              fee_amount = ROUND(GREATEST(COALESCE(fee_amount, 0)
                - CASE WHEN gross_amount > 0
                    THEN ROUND(COALESCE(fee_amount, 0) * _take / gross_amount, 2)
                    ELSE 0 END, 0), 2),
              net_amount = ROUND(
                (gross_amount - _take)
                - GREATEST(COALESCE(fee_amount, 0)
                    - CASE WHEN gross_amount > 0
                        THEN ROUND(COALESCE(fee_amount, 0) * _take / gross_amount, 2)
                        ELSE 0 END, 0), 2),
              status = CASE WHEN ROUND(gross_amount - _take, 2) = 0
                THEN 'cancelled' ELSE 'pending' END,
              settled = false
          WHERE id = _recv.id;
          _card_reduction := ROUND(_card_reduction + _take, 2);
          _left := ROUND(_left - _take, 2);
        END LOOP;
      END IF;

      IF _amount - _card_reduction > 0.009 THEN
        INSERT INTO public.financial_entries (
          company_id, kind, expense_type, category, description, party_name,
          document_number, amount, due_date, paid, paid_at, notes,
          sale_id, source, refund_id
        ) VALUES (
          _comp, 'expense', 'variable', 'Estornos de vendas',
          format('Estorno %s da venda #%s%s', _method, _sale.number,
                 CASE WHEN _alloc_status = 'pending_provider'
                   THEN ' (pendente do provedor)' ELSE '' END),
          _sale.customer_name, _sale.number::text,
          ROUND(_amount - _card_reduction, 2), CURRENT_DATE,
          _alloc_status = 'completed',
          CASE WHEN _alloc_status = 'completed' THEN now() ELSE NULL END,
          format('Reversão %s. Motivo: %s', _refund_id, trim(_reason)),
          _sale_id, 'sale_refund', _refund_id
        )
        RETURNING id INTO _entry_id;
      END IF;
    END IF;

    INSERT INTO public.sale_refund_allocations (
      company_id, refund_id, sale_id, method, amount, status,
      cash_movement_id, financial_entry_id, card_receivable_reduction_amount
    ) VALUES (
      _comp, _refund_id, _sale_id, _method, _amount, _alloc_status,
      CASE WHEN _method = 'dinheiro' THEN _cash_movement_id ELSE NULL END,
      _entry_id, _card_reduction
    );

    IF NOT (_alloc_status = ANY (_statuses)) THEN
      _statuses := _statuses || _alloc_status;
    END IF;
  END LOOP;

  _refund_status := CASE
    WHEN _statuses = ARRAY['pending_provider'] THEN 'pending_provider'
    WHEN _statuses = ARRAY['pending_cash'] THEN 'pending_cash'
    WHEN 'pending_provider' = ANY (_statuses)
      OR 'pending_cash' = ANY (_statuses) THEN 'mixed'
    ELSE 'completed' END;

  -- Transações de pagamento do provedor (quando existirem): estorno
  -- registrado nelas, sem transformar confirmado em manual.
  FOR _alloc IN SELECT * FROM jsonb_array_elements(_allocations)
  LOOP
    _method := _alloc ->> 'method';
    _left := (_alloc ->> 'amount')::numeric;
    FOR _tx IN
      SELECT * FROM public.payment_transactions
      WHERE sale_id = _sale_id AND company_id = _comp
        AND payment_method IN (
          CASE _method
            WHEN 'dinheiro' THEN 'cash'
            WHEN 'credito' THEN 'credit_card'
            WHEN 'debito' THEN 'debit_card'
            WHEN 'credito_cliente' THEN 'store_credit'
            ELSE _method
          END, _method)
        AND COALESCE(refunded_amount, 0) < gross_amount
      ORDER BY created_at, id
      FOR UPDATE
    LOOP
      EXIT WHEN _left <= 0;
      _take := LEAST(ROUND(_tx.gross_amount - COALESCE(_tx.refunded_amount, 0), 2), _left);
      IF _take <= 0 THEN
        CONTINUE;
      END IF;
      UPDATE public.payment_transactions
      SET refunded_amount = ROUND(COALESCE(refunded_amount, 0) + _take, 2),
          status = CASE
            WHEN ROUND(COALESCE(refunded_amount, 0) + _take, 2) >= gross_amount - 0.009
              THEN 'refunded' ELSE 'partially_refunded' END,
          updated_at = now()
      WHERE id = _tx.id;
      INSERT INTO public.payment_refunds (
        company_id, transaction_id, idempotency_key, amount, reason, status,
        authorized_by, completed_at
      ) VALUES (
        _comp, _tx.id,
        'sale-reversal:' || _refund_id::text || ':' || _tx.id::text,
        _take, trim(_reason),
        CASE WHEN COALESCE(_tx.verified_by_provider, false)
          THEN 'pending' ELSE 'completed' END,
        _uid,
        CASE WHEN COALESCE(_tx.verified_by_provider, false)
          THEN NULL ELSE now() END
      )
      ON CONFLICT (company_id, idempotency_key) DO NOTHING;
      _left := ROUND(_left - _take, 2);
    END LOOP;
  END LOOP;

  -- Fidelidade/cashback concedidos nesta venda revertem proporcionalmente.
  IF _sale.customer_id IS NOT NULL THEN
    SELECT * INTO _customer FROM public.customers
    WHERE id = _sale.customer_id AND company_id = _comp
    FOR UPDATE;
    IF FOUND THEN
      SELECT COALESCE(SUM(points_delta) FILTER (WHERE entry_type = 'earn' AND points_delta > 0), 0),
             COALESCE(SUM(cashback_delta) FILTER (WHERE entry_type = 'earn' AND cashback_delta > 0), 0),
             COALESCE(-SUM(points_delta) FILTER (WHERE entry_type = 'reversal'), 0),
             COALESCE(-SUM(cashback_delta) FILTER (WHERE entry_type = 'reversal'), 0)
      INTO _earned_points, _earned_cashback, _already_points, _already_cashback
      FROM public.loyalty_ledger
      WHERE sale_id = _sale_id AND company_id = _comp;

      IF COALESCE(_sale.total, 0) > 0 THEN
        _loyalty_points := GREATEST(ROUND(
          _earned_points * LEAST(_prior_gross + _gross, _sale.total) / _sale.total
          - _already_points, 2), 0);
        _cashback_rev := GREATEST(ROUND(
          _earned_cashback * LEAST(_prior_gross + _gross, _sale.total) / _sale.total
          - _already_cashback, 2), 0);
      END IF;

      IF _loyalty_points > 0 OR _cashback_rev > 0 THEN
        INSERT INTO public.loyalty_ledger (
          company_id, customer_id, sale_id, ledger_key, entry_type,
          points_delta, cashback_delta
        ) VALUES (
          _comp, _sale.customer_id, _sale_id,
          'sale-reversal:' || _refund_id::text, 'reversal',
          -_loyalty_points, -_cashback_rev
        )
        ON CONFLICT (company_id, ledger_key) DO NOTHING;
        UPDATE public.customers
        SET points_balance = COALESCE(points_balance, 0) - ROUND(_loyalty_points)::integer,
            cashback_balance = ROUND(COALESCE(cashback_balance, 0) - _cashback_rev, 2),
            updated_at = now()
        WHERE id = _sale.customer_id AND company_id = _comp;
      END IF;
    END IF;
  END IF;

  -- Fiscal: só marca a pendência; o documento não é cancelado aqui.
  IF EXISTS (
    SELECT 1 FROM public.fiscal_documents
    WHERE sale_id = _sale_id AND company_id = _comp AND status = 'authorized'
  ) THEN
    _fiscal_status := CASE _kind_norm
      WHEN 'cancelamento' THEN 'cancelamento_pendente'
      WHEN 'devolucao' THEN 'devolucao_pendente'
      ELSE 'ajuste_pendente' END;
    UPDATE public.fiscal_documents
    SET cancellation_pending = true,
        cancellation_pending_reason = trim(_reason),
        cancellation_pending_at = now(),
        updated_at = now()
    WHERE sale_id = _sale_id AND company_id = _comp AND status = 'authorized';
    _warnings := _warnings || jsonb_build_array(
      'Documento fiscal autorizado: cancelamento/devolução fiscal ficou pendente para o módulo fiscal.');
  ELSIF EXISTS (
    SELECT 1 FROM public.fiscal_documents
    WHERE sale_id = _sale_id AND company_id = _comp AND status = 'cancelled'
  ) THEN
    _fiscal_status := 'ja_cancelado';
  ELSE
    _fiscal_status := 'sem_documento';
  END IF;

  INSERT INTO public.sale_reversals (
    company_id, sale_id, reversal_key, reversal_type, reason, refund_amount,
    refund_method, restock_condition, loyalty_points_reversed, actor_user_id,
    refund_id, gross_amount, receivable_reduction_amount, refund_status,
    fiscal_status, cashback_reversed, cash_session_id, cash_movement_id
  ) VALUES (
    _comp, _sale_id,
    COALESCE(_idempotency_key::text, _refund_id::text),
    CASE
      WHEN _kind_norm = 'cancelamento' THEN 'full_cancel'
      WHEN _kind_norm = 'estorno_financeiro' THEN 'financial_refund'
      WHEN _refund_type = 'integral' THEN 'return'
      ELSE 'partial_cancel' END,
    trim(_reason), _money, _method_label, _restock_condition,
    _loyalty_points, _uid, _refund_id, _gross, _receivable_reduction,
    _refund_status, _fiscal_status, _cashback_rev,
    _cash_session_used, _cash_movement_id
  );

  UPDATE public.sale_refunds
  SET refund_status = _refund_status,
      fiscal_status = _fiscal_status,
      cash_session_id = _cash_session_used,
      cash_movement_id = _cash_movement_id,
      loyalty_points_reversed = _loyalty_points,
      cashback_reversed = _cashback_rev,
      warnings = _warnings
  WHERE id = _refund_id;

  SELECT COALESCE(SUM(quantity - COALESCE(refunded_qty, 0)), 0)
  INTO _remaining_after
  FROM public.sale_items
  WHERE sale_id = _sale_id;

  -- Venda original preservada: só status e saldo a receber corrente mudam.
  UPDATE public.sales
  SET status = CASE
        WHEN _remaining_after <= 0.0001 AND jsonb_array_length(_lines) > 0
          THEN 'cancelled'
        WHEN _returned_qty > 0 THEN 'parcialmente_cancelada'
        ELSE status END,
      remaining_amount = GREATEST(ROUND(_outstanding - _receivable_reduction, 2), 0),
      remaining_balance = GREATEST(ROUND(_outstanding - _receivable_reduction, 2), 0)
  WHERE id = _sale_id AND company_id = _comp;

  _payload := public.sale_reversal_result(_refund_id, false) || jsonb_build_object(
    'company_id', _comp,
    'sale_number', _sale.number,
    'operator_id', _uid,
    'authorized_mode', _mode,
    'reason', trim(_reason),
    'customer_id', _sale.customer_id,
    'sale_total', _sale.total,
    'cumulative_gross_reversed', ROUND(_prior_gross + _gross, 2),
    'remaining_items_quantity', _remaining_after,
    'outstanding_receivable_after',
      GREATEST(ROUND(_outstanding - _receivable_reduction, 2), 0)
  );

  INSERT INTO public.audit_logs (
    company_id, user_id, entity_type, entity_id, action, new_data, details
  ) VALUES (
    _comp, _uid, 'sale', _sale_id,
    CASE _kind_norm
      WHEN 'cancelamento' THEN 'sale.cancelled'
      WHEN 'devolucao' THEN 'sale.returned'
      ELSE 'sale.refunded' END,
    _payload,
    format('Reversão %s (%s) da venda #%s: bruto %s, reembolso %s, conta a receber -%s. Motivo: %s',
           _kind_norm, _refund_type, _sale.number, _gross, _money,
           _receivable_reduction, trim(_reason))
  );

  _event_type := CASE _kind_norm
    WHEN 'cancelamento' THEN 'sale.cancelled'
    WHEN 'devolucao' THEN 'sale.returned'
    ELSE 'sale.refunded' END;

  INSERT INTO public.integration_outbox_events (
    company_id, event_type, aggregate_type, aggregate_id, payload, status
  ) VALUES (
    _comp, _event_type, 'sale', _sale_id, _payload, 'pending'
  );

  RETURN _payload;
END;
$function$;

REVOKE ALL ON FUNCTION public.reverse_sale_tx(uuid, text, text, text, jsonb, text, jsonb, numeric, uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.reverse_sale_tx(uuid, text, text, text, jsonb, text, jsonb, numeric, uuid, uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.reverse_sale_tx(uuid, text, text, text, jsonb, text, jsonb, numeric, uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reverse_sale_tx(uuid, text, text, text, jsonb, text, jsonb, numeric, uuid, uuid) TO service_role;

-- 6. Wrappers legados sobre o fluxo único (sem caminho paralelo) -------------
CREATE OR REPLACE FUNCTION public.cancel_sale(
  _sale_id uuid,
  _reason text DEFAULT 'Cancelamento operacional'
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  -- Assinatura histórica preservada; autorização, valor proporcional,
  -- gaveta/financeiro/fiscal/fidelidade são do fluxo único. Cargo com modo
  -- 'pin' deve usar reverse_sale_tx informando o PIN do gerente.
  PERFORM public.reverse_sale_tx(
    _sale_id := _sale_id,
    _kind := 'cancelamento',
    _reason := _reason
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.cancel_sale(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cancel_sale(uuid, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.cancel_sale(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_sale(uuid, text) TO service_role;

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
  _items_with_condition jsonb;
BEGIN
  -- O booleano legado vira condição por item: não-revendável volta como
  -- avariado, nunca some nem volta ao disponível.
  IF _items IS NOT NULL AND jsonb_typeof(_items) = 'array'
     AND jsonb_array_length(_items) > 0 THEN
    SELECT jsonb_agg(jsonb_build_object(
      'sale_item_id', elem ->> 'sale_item_id',
      'quantity', (elem ->> 'quantity')::numeric,
      'condition', CASE WHEN COALESCE(_return_to_stock, true)
        THEN 'revendavel' ELSE 'danificado' END
    ))
    INTO _items_with_condition
    FROM jsonb_array_elements(_items) AS elem;
  ELSIF NOT COALESCE(_return_to_stock, true) THEN
    -- Integral avariado: explicita todos os itens restantes como danificado.
    SELECT jsonb_agg(jsonb_build_object(
      'sale_item_id', si.id,
      'quantity', si.quantity - COALESCE(si.refunded_qty, 0),
      'condition', 'danificado'
    ))
    INTO _items_with_condition
    FROM public.sale_items si
    JOIN public.sales s ON s.id = si.sale_id
    WHERE si.sale_id = _sale_id
      AND s.company_id = public.auth_company_id()
      AND si.quantity - COALESCE(si.refunded_qty, 0) > 0;
  END IF;

  RETURN public.reverse_sale_tx(
    _sale_id := _sale_id,
    _kind := 'devolucao',
    _reason := _reason,
    _manager_pin := _manager_pin,
    _items := _items_with_condition,
    _idempotency_key := _idempotency_key
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.process_sale_refund(uuid, text, text, jsonb, boolean, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.process_sale_refund(uuid, text, text, jsonb, boolean, uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.process_sale_refund(uuid, text, text, jsonb, boolean, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.process_sale_refund(uuid, text, text, jsonb, boolean, uuid) TO service_role;

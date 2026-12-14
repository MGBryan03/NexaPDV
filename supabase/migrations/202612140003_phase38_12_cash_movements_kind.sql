-- ============================================================================
-- FASE 38.12 (correção) — kinds reais de cash_movements
-- ============================================================================
-- O banco real tinha uma constraint histórica que aceitava somente
-- 'sangria' e 'suprimento'. As unidades 38.15/38.16 passaram a gravar
-- também 'estorno_venda', 'recebimento_titulo' e 'pagamento_titulo', mas
-- apenas documentaram os novos kinds em COMMENT ON COLUMN. Resultado:
-- devolução com reembolso em dinheiro e baixa de título em dinheiro
-- falhavam com violação de CHECK (23514) em produção.
--
-- Estes são exatamente os kinds gravados pelo código versionado:
--   * sangria/suprimento: register_cash_movement_tx (validado na RPC);
--   * estorno_venda: reverse_sale_tx e baixa de reembolso pendente;
--   * recebimento_titulo/pagamento_titulo: baixa de título em dinheiro.
-- Kinds legados apenas lidos em relatórios ('in'/'out') não são gravados
-- por nenhum fluxo atual e, portanto, não entram na constraint.
-- ============================================================================

ALTER TABLE public.cash_movements
  DROP CONSTRAINT IF EXISTS cash_movements_kind_check;

ALTER TABLE public.cash_movements
  ADD CONSTRAINT cash_movements_kind_check
  CHECK (kind IN (
    'sangria',
    'suprimento',
    'estorno_venda',
    'recebimento_titulo',
    'pagamento_titulo'
  ));

COMMENT ON COLUMN public.cash_movements.kind IS
  'sangria | suprimento | estorno_venda (reembolso em dinheiro) | recebimento_titulo | pagamento_titulo (baixa de título em dinheiro na gaveta, 38.16). amount sempre positivo; sinal vem do kind.';

-- Auditoria Revisão 4 §5.1 (16/12/2026) — fechar escrita direta em vendas.
--
-- Problema demonstrado: as políticas antigas tenant_sync_offline_sales /
-- tenant_sync_offline_sale_items (202612050010) e as políticas granulares
-- sales_insert / sales_update / sale_items_insert / sale_payments_* /
-- sale_refunds_insert / sale_refund_items_insert / sale_reversals_insert
-- (202612040018) permitiam a um usuário autenticado com can_sell gravar
-- vendas, itens, pagamentos e estornos DIRETO nas tabelas, fora do motor
-- transacional (checkout_sale_v2 / reverse_sale_tx, SECURITY DEFINER).
-- Pior: a exceção por client_operation_id / synced_from_offline no
-- trigger de licença (enforce_active_license_for_write) fazia essa
-- escrita direta passar mesmo com a licença suspensa — bastava preencher
-- um client_operation_id qualquer, sem autorização offline legítima.
--
-- Correção (sem funcionalidade nova; v1.20.0 congelada):
-- 1. Remover TODAS as políticas de escrita direta (INSERT/UPDATE) do
--    papel authenticated nas tabelas do motor de vendas. Leitura
--    (SELECT) permanece como está. DELETE já era negado
--    (deny_direct_delete restritiva, 202612040002).
-- 2. Revogar os privilégios de escrita de authenticated/anon nessas
--    tabelas (defesa em profundidade: nem uma política futura recriada
--    por engano volta a abrir escrita sem um GRANT explícito).
-- 3. Remover a exceção por client_operation_id / synced_from_offline do
--    trigger de licença. A ÚNICA exceção de reconciliação offline passa
--    a ser o GUC transacional nexa.offline_reconciliation, ligado dentro
--    de checkout_sale_v2 SOMENTE depois de
--    assert_offline_sale_authorization validar jti/empresa/terminal/
--    usuário/janela/revogação/teto. Um cliente não consegue ligar esse
--    GUC para escapar: sem política/GRANT de escrita, o INSERT direto
--    nem chega ao trigger; e o checkout valida a autorização antes.
--
-- Fluxos legítimos preservados (todos SECURITY DEFINER ou service_role):
-- checkout_sale_v2 (online e reconciliação offline autorizada, com
-- replay idempotente por client_operation_id), reverse_sale_tx /
-- cancelamento, register_receipt_print, purge de empresa autorizado e
-- Edge Functions com service_role. O frontend só faz SELECT nessas
-- tabelas (conferido em src/: nenhuma escrita direta em sales,
-- sale_items ou sale_payments).
-- O trigger de guarda de estoque NÃO é tocado.

-- 1. Políticas antigas de sincronização offline direta (o alvo do §5.1).
DROP POLICY IF EXISTS "tenant_sync_offline_sales" ON public.sales;
DROP POLICY IF EXISTS "tenant_sync_offline_sale_items" ON public.sale_items;

-- 2. Políticas granulares de escrita direta do motor de vendas.
DROP POLICY IF EXISTS "sales_insert" ON public.sales;
DROP POLICY IF EXISTS "sales_update" ON public.sales;
DROP POLICY IF EXISTS "sale_items_insert" ON public.sale_items;
DROP POLICY IF EXISTS "sale_payments_insert" ON public.sale_payments;
DROP POLICY IF EXISTS "sale_payments_update" ON public.sale_payments;
DROP POLICY IF EXISTS "sale_refunds_insert" ON public.sale_refunds;
DROP POLICY IF EXISTS "sale_refund_items_insert" ON public.sale_refund_items;
DROP POLICY IF EXISTS "sale_reversals_insert" ON public.sale_reversals;

-- 3. Privilégios: authenticated lê; escrever só pelo motor transacional
--    (SECURITY DEFINER) ou service_role. anon não lê nem escreve.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'sales', 'sale_items', 'sale_payments', 'sale_refunds',
    'sale_refund_items', 'sale_reversals', 'sale_refund_allocations'
  ]
  LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format(
        'REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.%I FROM authenticated, anon',
        t
      );
      EXECUTE format('GRANT SELECT ON public.%I TO authenticated', t);
      EXECUTE format('REVOKE SELECT ON public.%I FROM anon', t);
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    END IF;
  END LOOP;
END $$;

-- 4. Trigger de licença sem exceção por client_operation_id.
--    Idêntico ao de 202612150011, exceto pela remoção do bloco
--    v_is_offline_sync (a exceção baseada só no identificador).
CREATE OR REPLACE FUNCTION public.enforce_active_license_for_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_company_id uuid;
  v_state jsonb;
BEGIN
  IF TG_OP = 'DELETE'
     AND public.company_purge_delete_authorized(
           NULLIF(to_jsonb(OLD) ->> 'company_id', '')::uuid) THEN
    RETURN OLD;
  END IF;

  IF public.is_nexa_admin() OR auth.role() = 'service_role' THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  v_company_id := COALESCE(
    NULLIF(to_jsonb(NEW) ->> 'company_id', '')::uuid,
    NULLIF(to_jsonb(OLD) ->> 'company_id', '')::uuid
  );

  IF v_company_id IS NULL THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  -- Reconciliação offline legítima: GUC ligado apenas dentro da
  -- transação do checkout que validou a autorização offline daquela
  -- empresa (assert_offline_sale_authorization). Não é operação nova.
  IF coalesce(current_setting('nexa.offline_reconciliation', true), '')
       = v_company_id::text THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  -- Revisão 4 §5.1: NÃO há mais exceção por client_operation_id nem
  -- synced_from_offline. Preencher esses campos numa escrita direta
  -- não autoriza nada; venda nova com licença suspensa/vencida
  -- bloqueia aqui também (além de RLS/GRANT fecharem a escrita direta).
  v_state := public.get_company_license_state(v_company_id);
  IF NOT coalesce((v_state ->> 'can_write_operations')::boolean, false) THEN
    RAISE EXCEPTION 'Licença %: novas operações estão bloqueadas. Seus dados estão preservados para consulta e exportação; regularize a assinatura para reativar.',
      coalesce(v_state ->> 'effective_status', 'suspensa');
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

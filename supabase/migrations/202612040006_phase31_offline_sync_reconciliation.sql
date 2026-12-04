-- ==============================================================================
-- NEXAPDV v1.20.0 - FASE 31: MOTOR OFFLINE, POLÍTICA DE ESTOQUE & RECONCILIAÇÃO
-- ==============================================================================

-- 1. Terminais Offline Provisionados & Política de Estoque por Terminal
CREATE TABLE IF NOT EXISTS public.offline_terminals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  terminal_id text NOT NULL,
  hostname text,
  app_version text,
  local_schema_version integer NOT NULL DEFAULT 1,
  reserved_stock_buffer integer NOT NULL DEFAULT 2,
  max_offline_hours integer NOT NULL DEFAULT 72,
  max_offline_sales integer NOT NULL DEFAULT 500,
  last_online_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'active', -- active | suspended | revoked
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, terminal_id)
);

-- 2. Divergências de Estoque Offline & Reconciliação Auditada (nunca sobrescreve estoque central com dado antigo)
CREATE TABLE IF NOT EXISTS public.offline_stock_divergences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  terminal_id text NOT NULL,
  client_operation_id text NOT NULL,
  sale_id uuid REFERENCES public.sales(id) ON DELETE SET NULL,
  product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  product_name text NOT NULL,
  expected_local_stock numeric,
  central_stock_at_sync numeric NOT NULL,
  sold_offline_qty numeric NOT NULL,
  resolution_status text NOT NULL DEFAULT 'pending_review', -- pending_review | accepted_negative | inventory_adjusted | ignored
  resolved_by uuid REFERENCES auth.users(id),
  resolution_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);

-- 3. Garante colunas de rastreabilidade offline e índice único idempotente em sales e offline_sync_logs
ALTER TABLE public.sales
  ADD COLUMN IF NOT EXISTS client_operation_id text,
  ADD COLUMN IF NOT EXISTS synced_from_offline boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS offline_terminal_id text,
  ADD COLUMN IF NOT EXISTS offline_created_at timestamptz;

CREATE UNIQUE INDEX IF NOT EXISTS uq_sales_company_client_operation_id
  ON public.sales(company_id, client_operation_id)
  WHERE client_operation_id IS NOT NULL;

ALTER TABLE public.offline_sync_logs
  ADD COLUMN IF NOT EXISTS resolution_status text NOT NULL DEFAULT 'resolved',
  ADD COLUMN IF NOT EXISTS resolved_by uuid REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS resolved_at timestamptz;

-- 4. Blindagem RLS multiempresa nas tabelas offline
DO $$
DECLARE
  tbl text;
  off_tables text[] := ARRAY['offline_terminals', 'offline_stock_divergences'];
BEGIN
  FOREACH tbl IN ARRAY off_tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS "strict_company_isolation" ON public.%I', tbl);
    EXECUTE format(
      'CREATE POLICY "strict_company_isolation" ON public.%I FOR ALL TO authenticated USING (company_id = public.current_company_id()) WITH CHECK (company_id = public.current_company_id())',
      tbl
    );
  END LOOP;
END $$;

-- 5. RPC para registrar divergências de estoque na sincronização sem sobrescrever o estoque central
CREATE OR REPLACE FUNCTION public.record_offline_stock_divergence(
  p_company_id uuid,
  p_terminal_id text,
  p_client_operation_id text,
  p_sale_id uuid,
  p_product_id uuid,
  p_product_name text,
  p_expected_local_stock numeric,
  p_central_stock numeric,
  p_sold_qty numeric
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
BEGIN
  INSERT INTO public.offline_stock_divergences (
    company_id, terminal_id, client_operation_id, sale_id, product_id,
    product_name, expected_local_stock, central_stock_at_sync, sold_offline_qty
  ) VALUES (
    p_company_id, p_terminal_id, p_client_operation_id, p_sale_id, p_product_id,
    p_product_name, p_expected_local_stock, p_central_stock, p_sold_qty
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.record_offline_stock_divergence(uuid, text, text, uuid, uuid, text, numeric, numeric, numeric) FROM PUBLIC, anon;

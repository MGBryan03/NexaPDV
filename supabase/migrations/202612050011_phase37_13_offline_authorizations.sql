-- ==============================================================================
-- FASE 37.13 — Segurança das Autorizações Offline (Tokens Assinados no Servidor)
-- ==============================================================================

-- 1. Registro auditável de autorizações offline emitidas pelo servidor
CREATE TABLE IF NOT EXISTS public.offline_authorizations (
  jti uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  terminal_id text NOT NULL,
  key_id text NOT NULL DEFAULT 'nexa-offline-p256-v1',
  permissions jsonb NOT NULL DEFAULT '{}'::jsonb,
  limits jsonb NOT NULL DEFAULT '{}'::jsonb,
  issued_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  revoked_reason text,
  signature text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_offline_authorizations_company_user
  ON public.offline_authorizations (company_id, user_id, terminal_id, expires_at DESC);

ALTER TABLE public.offline_authorizations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_select_own_offline_authorizations" ON public.offline_authorizations;
CREATE POLICY "tenant_select_own_offline_authorizations" ON public.offline_authorizations
  FOR SELECT TO authenticated
  USING (
    company_id = public.current_company_id()
    AND (user_id = auth.uid() OR public.has_company_permission('can_configure_company'))
  );

-- 2. Limita o risco de revogação não propagada offline:
--    Nenhuma autorização offline pode ultrapassar o teto máximo de 24 horas (1440 min),
--    mesmo que o plano permita operação offline contínua mediante renovação diária.
ALTER TABLE public.offline_terminals
  ALTER COLUMN max_offline_hours SET DEFAULT 24;

UPDATE public.offline_terminals
SET max_offline_hours = LEAST(coalesce(max_offline_hours, 24), 24)
WHERE max_offline_hours > 24;

-- 3. Rastreabilidade do token de autorização offline nas vendas sincronizadas
ALTER TABLE public.sales
  ADD COLUMN IF NOT EXISTS offline_auth_jti uuid REFERENCES public.offline_authorizations(jti) ON DELETE SET NULL;

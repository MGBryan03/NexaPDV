-- Downgrade sem efeito (15/12/2026): a 202612150007 já removia, na
-- troca de plano, os módulos só do plano anterior — e no dev isso
-- funcionou (Novo Estabelecimento enterprise→essencial ficou só com
-- os módulos do essencial). O que continuava quebrado:
--  1. backfill/sync sem plano anterior conhecido era só-union: empresa
--     rebaixada antes da 007 (ou com enabled_modules inconsistente)
--     mantinha módulos fora do plano para sempre;
--  2. onboarding/superadmin sobrescreviam enabled_modules com os
--     módulos padrão do segmento, apagando módulos do plano
--     (settings/team/integrations) — corrigido no front;
--  3. a sessão aberta não era avisada da troca (cache do front) —
--     corrigido no front com realtime + invalidação.
--
-- Esta migration torna a sincronização ESTRITA e idempotente:
-- enabled_modules = módulos do plano vigente (saas_plans, sem
-- fiscal/offline) + concessões individuais documentadas fora de
-- qualquer plano (segment_ops/operacoes do segmento, nexacommerce,
-- nexa_payments; offline só com offline_authorized; integração
-- experimental só no canal pilot). Qualquer outro módulo — inclusive
-- integrations/api/omnichannel fora do plano e fiscal — é removido.
-- Upgrade adiciona, downgrade remove, backfill conserta o legado.
-- Toda troca/reconciliação grava histórico consultável em
-- company_plan_history (plano e módulos antes/depois).

CREATE TABLE IF NOT EXISTS public.company_plan_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  old_plan_code text,
  new_plan_code text NOT NULL,
  enabled_modules_before jsonb NOT NULL DEFAULT '[]'::jsonb,
  enabled_modules_after jsonb NOT NULL DEFAULT '[]'::jsonb,
  source text NOT NULL DEFAULT 'subscription_change',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS company_plan_history_company_idx
  ON public.company_plan_history (company_id, created_at DESC);

ALTER TABLE public.company_plan_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS company_plan_history_select ON public.company_plan_history;
CREATE POLICY company_plan_history_select
  ON public.company_plan_history
  FOR SELECT
  TO authenticated
  USING (
    public.is_nexa_admin()
    OR company_id = public.current_company_id()
  );

REVOKE ALL ON public.company_plan_history FROM PUBLIC, anon;
GRANT SELECT ON public.company_plan_history TO authenticated;
GRANT ALL ON public.company_plan_history TO service_role;

-- Sincronização estrita (substitui a da 007 mantendo a assinatura).
CREATE OR REPLACE FUNCTION public.sync_company_plan_modules(
  _company_id uuid,
  _new_plan_code text,
  _old_plan_code text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_new_modules jsonb := public.default_enabled_modules_for_plan(_new_plan_code);
  v_before jsonb;
  v_after jsonb;
  v_channel text;
  v_offline_authorized boolean;
BEGIN
  IF _company_id IS NULL THEN
    RETURN;
  END IF;

  SELECT enabled_modules, release_channel, offline_authorized
    INTO v_before, v_channel, v_offline_authorized
    FROM public.companies
   WHERE id = _company_id;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  SELECT coalesce(jsonb_agg(DISTINCT m ORDER BY m), '[]'::jsonb)
    INTO v_after
    FROM (
      SELECT lower(trim(n)) AS m
        FROM jsonb_array_elements_text(v_new_modules) AS n
      UNION
      -- Concessões individuais documentadas, fora de qualquer plano.
      SELECT lower(trim(e))
        FROM jsonb_array_elements_text(
               CASE WHEN jsonb_typeof(v_before) = 'array'
                    THEN v_before ELSE '[]'::jsonb END) AS e
       WHERE public.normalize_module_id(e) IN
               ('operacoes', 'nexacommerce', 'nexa_payments')
          OR (public.normalize_module_id(e) = 'offline'
              AND coalesce(v_offline_authorized, false))
          OR (public.normalize_module_id(e) = 'integracao_experimental'
              AND v_channel = 'pilot')
    ) sub;

  PERFORM set_config('nexa.provisioning', 'true', true);
  UPDATE public.companies
     SET enabled_modules = v_after
   WHERE id = _company_id;
  PERFORM set_config('nexa.provisioning', 'false', true);

  IF v_before IS DISTINCT FROM v_after
     OR (_old_plan_code IS NOT NULL
         AND lower(_old_plan_code) IS DISTINCT FROM lower(coalesce(_new_plan_code, ''))) THEN
    INSERT INTO public.company_plan_history (
      company_id, old_plan_code, new_plan_code,
      enabled_modules_before, enabled_modules_after, source
    ) VALUES (
      _company_id, _old_plan_code, coalesce(_new_plan_code, 'essencial'),
      coalesce(v_before, '[]'::jsonb), v_after,
      CASE WHEN _old_plan_code IS NULL THEN 'reconcile' ELSE 'subscription_change' END
    );
  END IF;
END;
$$;

COMMENT ON FUNCTION public.sync_company_plan_modules(uuid, text, text) IS
  'Provisionamento estrito: enabled_modules = módulos do plano vigente (saas_plans, sem fiscal/offline) + concessões documentadas (segment_ops, nexacommerce, nexa_payments, offline autorizado, experimental pilot). Downgrade/backfill removem módulos fora do plano; troca grava company_plan_history.';

REVOKE ALL ON FUNCTION public.sync_company_plan_modules(uuid, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_company_plan_modules(uuid, text, text)
  TO service_role;

-- Reconciliação de todas as empresas existentes pelo plano vigente
-- (conserta essencial com módulos enterprise e pro sem módulos do
-- plano apagados pelo onboarding).
DO $$
DECLARE
  c record;
BEGIN
  FOR c IN
    SELECT comp.id, coalesce(s.plan_code, 'essencial') AS plan_code
      FROM public.companies comp
      LEFT JOIN public.saas_subscriptions s ON s.company_id = comp.id
  LOOP
    PERFORM public.sync_company_plan_modules(c.id, c.plan_code, NULL);
  END LOOP;
END $$;

-- Efeito imediato na sessão aberta: front assina companies/
-- saas_subscriptions via realtime e invalida o contexto de plano.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime' AND schemaname = 'public'
         AND tablename = 'companies'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.companies;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime' AND schemaname = 'public'
         AND tablename = 'saas_subscriptions'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.saas_subscriptions;
    END IF;
  END IF;
END $$;

-- Fase 40.3 — Feature flags por empresa/canal (stable x pilot).
-- Espelha src/lib/commercial-catalog.ts: a restrição vale na UI e no backend.
-- NÃO aplicar em produção sem autorização explícita (Fase 40.18).

ALTER TABLE public.companies
  ADD COLUMN IF NOT EXISTS release_channel text NOT NULL DEFAULT 'stable';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'companies_release_channel_check'
  ) THEN
    ALTER TABLE public.companies
      ADD CONSTRAINT companies_release_channel_check
      CHECK (release_channel IN ('stable', 'pilot'));
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.company_feature_enabled(
  p_company_id uuid,
  p_feature text
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_channel text;
  v_modules jsonb;
BEGIN
  -- Fiscal não homologado: nenhum canal, nenhuma empresa.
  IF p_feature IN ('nexa_fiscal', 'fiscal') THEN
    RETURN false;
  END IF;

  SELECT release_channel, enabled_modules
    INTO v_channel, v_modules
    FROM public.companies
   WHERE id = p_company_id;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  -- Núcleo homologado para stable e pilot.
  IF p_feature IN ('pdv', 'estoque', 'caixa', 'compras', 'financeiro', 'relatorios') THEN
    RETURN true;
  END IF;

  -- Piloto: integração experimental e motor offline novo só com
  -- canal pilot E módulo explicitamente habilitado na empresa.
  IF p_feature IN ('integracao_experimental', 'offline') THEN
    RETURN v_channel = 'pilot'
       AND COALESCE(v_modules, '[]'::jsonb) ? p_feature;
  END IF;

  -- Demais módulos parciais: flag explícita da empresa ou canal pilot.
  RETURN COALESCE(v_modules, '[]'::jsonb) ? p_feature OR v_channel = 'pilot';
END;
$$;

REVOKE ALL ON FUNCTION public.company_feature_enabled(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.company_feature_enabled(uuid, text)
  TO authenticated, service_role;

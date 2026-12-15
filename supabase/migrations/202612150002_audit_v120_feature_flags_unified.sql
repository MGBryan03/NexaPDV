-- Auditoria técnica v1.20.0 §4.1/4.2/4.3 — política única de feature flags.
--
-- Unifica front (src/lib/commercial-catalog.ts resolveFeatureAccess) e banco
-- (company_feature_enabled): mesmos identificadores canônicos (aliases do
-- licenciamento histórico em inglês), mesmo respeito ao plano contratado e
-- à licença, fail-closed para módulo desconhecido, offline só para piloto
-- com autorização explícita, e expurgo de empresa protegido por conferência
-- prévia (preview) + backup + retenção verificada.
--
-- Pré-requisito: 202612150001 (release_channel + company_feature_enabled v1).

-- 4.2 — Autorização offline EXPLÍCITA (offline_enabled default true não basta).
ALTER TABLE public.companies
  ADD COLUMN IF NOT EXISTS offline_authorized boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.companies.offline_authorized IS
  'Auditoria v1.20.0 4.2: autorização explícita de offline; só vale com release_channel=pilot e módulo offline habilitado.';

-- Normalização de identificadores (espelha MODULE_ALIASES do front).
CREATE OR REPLACE FUNCTION public.normalize_module_id(p_module text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE lower(trim(coalesce(p_module, '')))
    WHEN 'products' THEN 'estoque'
    WHEN 'sales' THEN 'pdv'
    WHEN 'customers' THEN 'crm'
    WHEN 'cash' THEN 'caixa'
    WHEN 'finance' THEN 'financeiro'
    WHEN 'reports' THEN 'relatorios'
    WHEN 'purchases' THEN 'compras'
    WHEN 'integrations' THEN 'nexa_connect'
    WHEN 'api' THEN 'nexa_connect'
    WHEN 'omnichannel' THEN 'nexa_connect'
    WHEN 'fiscal' THEN 'nexa_fiscal'
    WHEN 'segment_ops' THEN 'operacoes'
    WHEN 'commerce' THEN 'nexacommerce'
    WHEN 'payments' THEN 'nexa_payments'
    WHEN 'desktop' THEN 'nexa_desktop'
    WHEN 'admin' THEN 'nexa_admin'
    ELSE lower(trim(coalesce(p_module, '')))
  END;
$$;

-- 4.1 — Política única. Mesma decisão do resolveFeatureAccess (TS):
-- fiscal negado; desconhecido negado; licença sem escrita negado;
-- disponível respeita o plano; parcial = flag ou pilot (nexa_connect
-- respeita o plano); piloto = pilot + flag (offline + autorização
-- explícita); desabilitado/aguardando homologação negado.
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
  v_id text := public.normalize_module_id(p_feature);
  v_channel text;
  v_enabled jsonb;
  v_offline_authorized boolean;
  v_state jsonb;
  v_plan_modules text[];
  v_enabled_norm text[];
BEGIN
  IF v_id = 'nexa_fiscal' THEN
    RETURN false;
  END IF;

  SELECT release_channel, enabled_modules, offline_authorized
    INTO v_channel, v_enabled, v_offline_authorized
    FROM public.companies
   WHERE id = p_company_id;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  v_state := public.get_company_license_state(p_company_id);
  IF NOT coalesce((v_state ->> 'can_write_operations')::boolean, false) THEN
    RETURN false;
  END IF;

  SELECT coalesce(array_agg(public.normalize_module_id(m)), '{}')
    INTO v_plan_modules
    FROM jsonb_array_elements_text(coalesce(v_state -> 'allowed_modules', '[]'::jsonb)) AS m;

  SELECT coalesce(array_agg(public.normalize_module_id(m)), '{}')
    INTO v_enabled_norm
    FROM jsonb_array_elements_text(coalesce(v_enabled, '[]'::jsonb)) AS m;

  -- Núcleo disponível: liberado se o plano contratado inclui o módulo.
  IF v_id IN ('pdv', 'estoque', 'caixa', 'compras', 'financeiro', 'relatorios') THEN
    RETURN v_id = ANY (v_plan_modules);
  END IF;

  -- Piloto: canal pilot + flag explícita; offline exige autorização explícita.
  IF v_id IN ('integracao_experimental', 'offline') THEN
    IF v_channel <> 'pilot' OR NOT (v_id = ANY (v_enabled_norm)) THEN
      RETURN false;
    END IF;
    IF v_id = 'offline' THEN
      RETURN coalesce(v_offline_authorized, false);
    END IF;
    RETURN true;
  END IF;

  -- Parciais conhecidos.
  IF v_id IN ('crm', 'operacoes', 'nexa_connect', 'nexacommerce', 'nexa_payments', 'nexa_admin') THEN
    IF v_id = 'nexa_connect' AND NOT (v_id = ANY (v_plan_modules)) THEN
      RETURN false;
    END IF;
    RETURN (v_id = ANY (v_enabled_norm)) OR v_channel = 'pilot';
  END IF;

  -- Desabilitado, aguardando homologação ou desconhecido: fail-closed.
  RETURN false;
END;
$$;

REVOKE ALL ON FUNCTION public.company_feature_enabled(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.company_feature_enabled(uuid, text)
  TO authenticated, service_role;

-- Conectar ao mecanismo de licenciamento existente: has_company_module
-- passa a delegar para a política única (ids legados normalizados).
CREATE OR REPLACE FUNCTION public.has_company_module(p_module text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.company_feature_enabled(
    public.current_company_id(),
    public.normalize_module_id(p_module)
  );
$$;

-- 4.3 — Expurgo protegido: conferência prévia (dry-run) dos registros.
-- Conta linhas por tabela com company_id + a própria empresa. Somente
-- papéis privilegiados; nunca exposto como botão comum no Super Admin.
CREATE OR REPLACE FUNCTION public.purge_company_preview(p_company_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_counts jsonb := '{}'::jsonb;
  v_total bigint := 0;
  v_n bigint;
  r record;
BEGIN
  IF NOT (session_user IN ('postgres', 'supabase_admin') OR auth.role() = 'service_role') THEN
    RAISE EXCEPTION 'purge_company_preview: apenas manutenção privilegiada.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.companies WHERE id = p_company_id) THEN
    RAISE EXCEPTION 'purge_company_preview: empresa % inexistente.', p_company_id;
  END IF;

  FOR r IN
    SELECT c.table_name
      FROM information_schema.columns c
      JOIN information_schema.tables t
        ON t.table_schema = c.table_schema AND t.table_name = c.table_name
     WHERE c.table_schema = 'public'
       AND c.column_name = 'company_id'
       AND t.table_type = 'BASE TABLE'
  LOOP
    EXECUTE format('SELECT count(*) FROM public.%I WHERE company_id = $1', r.table_name)
      INTO v_n USING p_company_id;
    IF v_n > 0 THEN
      v_counts := v_counts || jsonb_build_object(r.table_name, v_n);
      v_total := v_total + v_n;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'company_id', p_company_id,
    'counts', v_counts,
    'total_rows_with_company_id', v_total,
    'note', 'Conferência prévia: o expurgo definitivo exige backup protegido, autorização administrativa específica e verificação de retenção (purge_company_guarded). Suspender/encerrar contrato preserva dados e permite exportação.'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.purge_company_preview(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_company_preview(uuid) TO service_role;

-- 4.3 — Expurgo definitivo somente pelo caminho guardado: exige motivo,
-- referência de backup protegido, retenção verificada e total conferido
-- idêntico ao preview imediatamente anterior.
CREATE OR REPLACE FUNCTION public.purge_company_guarded(
  p_company_id uuid,
  p_reason text,
  p_backup_reference text,
  p_retention_checked boolean,
  p_confirmed_total bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_preview jsonb;
BEGIN
  IF NOT (session_user IN ('postgres', 'supabase_admin') OR auth.role() = 'service_role') THEN
    RAISE EXCEPTION 'purge_company_guarded: apenas manutenção privilegiada.';
  END IF;
  IF coalesce(trim(p_reason), '') = '' THEN
    RAISE EXCEPTION 'purge_company_guarded: motivo auditável obrigatório.';
  END IF;
  IF coalesce(trim(p_backup_reference), '') = '' THEN
    RAISE EXCEPTION 'purge_company_guarded: referência de backup protegido obrigatória.';
  END IF;
  IF NOT coalesce(p_retention_checked, false) THEN
    RAISE EXCEPTION 'purge_company_guarded: verificação de retenção obrigatória.';
  END IF;

  v_preview := public.purge_company_preview(p_company_id);
  IF (v_preview ->> 'total_rows_with_company_id')::bigint IS DISTINCT FROM p_confirmed_total THEN
    RAISE EXCEPTION 'purge_company_guarded: total conferido (%) difere do preview atual (%). Refaça a conferência.',
      p_confirmed_total, v_preview ->> 'total_rows_with_company_id';
  END IF;

  RETURN public.purge_company_tx(
    p_company_id,
    p_reason || ' | backup: ' || p_backup_reference || ' | retenção verificada'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.purge_company_guarded(uuid, text, text, boolean, bigint)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_company_guarded(uuid, text, text, boolean, bigint)
  TO service_role;

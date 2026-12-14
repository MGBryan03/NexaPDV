-- ==============================================================================
-- FASE 38.19 — MÓDULO FISCAL: BLOQUEIO HONESTO E CAMINHO DE HOMOLOGAÇÃO
-- ==============================================================================
-- Correções versionáveis; o módulo SEGUE BLOQUEADO (nenhum adaptador de
-- provedor real registrado). Não habilita emissão comercial nem inventa
-- provedor. Divergências corrigidas (auditoria 38.19):
--  1. prepare_fiscal_document_tx exigia auth.uid(), mas a edge function
--     chama com service_role (auth.uid() = NULL) -> emissão sempre falhava.
--     Agora valida p_actor_user_id (ator já autenticado pela edge) e mantém
--     assert_server_only_context (37.7): só o servidor chama.
--  2. UI gravava fiscal_settings.provider; a RPC lê active_provider_code +
--     fiscal_providers, sem caminho de produto para registrar provedor,
--     verificar homologação ou aprovar produção. RPCs guardadas novas:
--     save_fiscal_settings_tx / configure_fiscal_provider_tx /
--     verify_fiscal_homologation_tx / approve_fiscal_production_tx /
--     set_fiscal_emission_enabled_tx, sincronizando provider (legado) e
--     active_provider_code (oficial) na mesma transação.
--  3. CSC em texto puro em fiscal_settings, legível por quem tem can_sell.
--     Segredos fiscais vão para fiscal_secrets (server-only, sem policy
--     para authenticated/anon); fiscal_settings guarda só o fato de estar
--     configurado via get_fiscal_config_tx mascarado.
--  4. apply_fiscal_provider_result_tx aceitava status arbitrário. Agora
--     valida a máquina de estados e exige chave (44 dígitos) + protocolo +
--     XML para 'authorized' e protocolo para 'cancelled'.
--  5. Adaptador genérico inventado na edge (/v2/nfce etc.) e fallback DEV
--     que fabricava documento autorizado: removidos no código; no banco,
--     fiscal_providers.adapter_registered (default false, só migration de
--     adaptador real marca true) é pré-condição explícita da emissão.
--  6. Tipos de status divergentes: CHECK canônico em fiscal_documents.
-- ==============================================================================

-- 1. Segredos fiscais server-only ------------------------------------------------
CREATE TABLE IF NOT EXISTS public.fiscal_secrets (
  company_id uuid PRIMARY KEY REFERENCES public.companies(id) ON DELETE CASCADE,
  nfce_csc_id text,
  nfce_csc_token text,
  updated_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.fiscal_secrets ENABLE ROW LEVEL SECURITY;
-- Sem policy para authenticated/anon de propósito: só service_role e as
-- RPCs SECURITY DEFINER guardadas acessam. Caixa (can_sell) nunca lê CSC.
REVOKE ALL ON TABLE public.fiscal_secrets FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.fiscal_secrets TO service_role;

-- Migra CSC existente para a tabela server-only e limpa o texto puro.
INSERT INTO public.fiscal_secrets (company_id, nfce_csc_id, nfce_csc_token)
SELECT company_id, nfce_csc_id, nfce_csc_token
FROM public.fiscal_settings
WHERE NULLIF(TRIM(COALESCE(nfce_csc_id, '')), '') IS NOT NULL
   OR NULLIF(TRIM(COALESCE(nfce_csc_token, '')), '') IS NOT NULL
ON CONFLICT (company_id) DO UPDATE
  SET nfce_csc_id = EXCLUDED.nfce_csc_id,
      nfce_csc_token = EXCLUDED.nfce_csc_token,
      updated_at = now();

UPDATE public.fiscal_settings
SET nfce_csc_id = NULL, nfce_csc_token = NULL
WHERE nfce_csc_id IS NOT NULL OR nfce_csc_token IS NOT NULL;

COMMENT ON COLUMN public.fiscal_settings.nfce_csc_token IS
  'DEPRECADO (38.19): CSC vive em fiscal_secrets (server-only). Coluna mantida vazia por compatibilidade; escrita direta bloqueada por trigger.';
COMMENT ON COLUMN public.fiscal_settings.provider IS
  'DEPRECADO (38.19): espelho de active_provider_code, sincronizado pelas RPCs de configuração. Fonte oficial: active_provider_code + fiscal_providers.';

-- 2. Adaptador registrado + evidências de homologação/produção -------------------
ALTER TABLE public.fiscal_providers
  ADD COLUMN IF NOT EXISTS adapter_registered boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS homologation_evidence text,
  ADD COLUMN IF NOT EXISTS homologation_verified_by uuid REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS production_approved_by uuid REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS production_approved_at timestamptz,
  ADD COLUMN IF NOT EXISTS production_evidence text;

COMMENT ON COLUMN public.fiscal_providers.adapter_registered IS
  '38.19: true somente quando um adaptador real do provedor existir no código (edge + FISCAL_ADAPTER_REGISTRY) e for marcado por migration. Nenhuma RPC de produto altera esta coluna.';

-- Emissão nunca fica habilitada sem adaptador registrado (estado vigente).
UPDATE public.fiscal_providers SET emission_enabled = false WHERE adapter_registered = false;
UPDATE public.fiscal_settings SET fiscal_enabled = false
WHERE active_provider_code = 'disabled' OR active_provider_code IS NULL;

-- 3. Constraints canônicas (NOT VALID: não falham por legado, valem p/ escrita nova)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fiscal_documents_status_check') THEN
    ALTER TABLE public.fiscal_documents ADD CONSTRAINT fiscal_documents_status_check
      CHECK (status IN ('draft','pending','processing','authorized','rejected','comm_error','cancel_requested','cancelled')) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fiscal_providers_environment_check') THEN
    ALTER TABLE public.fiscal_providers ADD CONSTRAINT fiscal_providers_environment_check
      CHECK (environment IN ('disabled','homologation','production')) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fiscal_providers_code_check') THEN
    ALTER TABLE public.fiscal_providers ADD CONSTRAINT fiscal_providers_code_check
      CHECK (provider_code IN ('focus_nfe','nuvem_fiscal','plugnotas')) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fiscal_settings_active_provider_check') THEN
    ALTER TABLE public.fiscal_settings ADD CONSTRAINT fiscal_settings_active_provider_check
      CHECK (active_provider_code IN ('disabled','focus_nfe','nuvem_fiscal','plugnotas')) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fiscal_settings_environment_check') THEN
    ALTER TABLE public.fiscal_settings ADD CONSTRAINT fiscal_settings_environment_check
      CHECK (environment IN ('homologation','production')) NOT VALID;
  END IF;
END $$;

-- 4. Máquina de estados fiscal (espelho de src/lib/fiscal-rules.ts) --------------
CREATE OR REPLACE FUNCTION public.fiscal_document_transition_allowed(p_from text, p_to text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE p_from
    WHEN 'draft' THEN p_to IN ('pending')
    WHEN 'pending' THEN p_to IN ('processing','authorized','rejected','comm_error')
    WHEN 'processing' THEN p_to IN ('authorized','rejected','comm_error')
    WHEN 'authorized' THEN p_to IN ('cancel_requested')
    WHEN 'rejected' THEN p_to IN ('pending')
    WHEN 'comm_error' THEN p_to IN ('pending','processing','authorized','rejected')
    WHEN 'cancel_requested' THEN p_to IN ('cancelled','authorized')
    ELSE false
  END;
$$;
REVOKE ALL ON FUNCTION public.fiscal_document_transition_allowed(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fiscal_document_transition_allowed(text, text) TO authenticated, service_role;

-- 5. Guarda de configuração: colunas sensíveis só via RPC ------------------------
CREATE OR REPLACE FUNCTION public.guard_fiscal_settings_sensitive()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF public.is_trusted_mutation() THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.nfce_csc_id IS NOT NULL OR NEW.nfce_csc_token IS NOT NULL
       OR COALESCE(NEW.fiscal_enabled, false)
       OR COALESCE(NEW.production_approved, false)
       OR COALESCE(NEW.active_provider_code, 'disabled') <> 'disabled' THEN
      RAISE EXCEPTION 'BLOQUEIO FISCAL (38.19): configuração sensível só via save_fiscal_settings_tx/configure_fiscal_provider_tx.';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.nfce_csc_id IS DISTINCT FROM OLD.nfce_csc_id
     OR NEW.nfce_csc_token IS DISTINCT FROM OLD.nfce_csc_token
     OR NEW.active_provider_code IS DISTINCT FROM OLD.active_provider_code
     OR NEW.provider IS DISTINCT FROM OLD.provider
     OR NEW.fiscal_enabled IS DISTINCT FROM OLD.fiscal_enabled
     OR NEW.production_approved IS DISTINCT FROM OLD.production_approved
     OR NEW.production_approved_by IS DISTINCT FROM OLD.production_approved_by
     OR NEW.production_approved_at IS DISTINCT FROM OLD.production_approved_at
     OR NEW.nfce_next_number IS DISTINCT FROM OLD.nfce_next_number
     OR NEW.nfe_next_number IS DISTINCT FROM OLD.nfe_next_number THEN
    RAISE EXCEPTION 'BLOQUEIO FISCAL (38.19): provedor, CSC, ativação, aprovação de produção e numeração só mudam via RPC guardada.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_fiscal_settings_sensitive ON public.fiscal_settings;
CREATE TRIGGER trg_guard_fiscal_settings_sensitive
  BEFORE INSERT OR UPDATE ON public.fiscal_settings
  FOR EACH ROW EXECUTE FUNCTION public.guard_fiscal_settings_sensitive();

-- fiscal_providers: escrita direta do cliente bloqueada (só RPC/service).
CREATE OR REPLACE FUNCTION public.guard_fiscal_providers_direct_write()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF public.is_trusted_mutation() THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'BLOQUEIO FISCAL (38.19): fiscal_providers só muda via RPC guardada de configuração.';
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_fiscal_providers_direct_write ON public.fiscal_providers;
CREATE TRIGGER trg_guard_fiscal_providers_direct_write
  BEFORE INSERT OR UPDATE OR DELETE ON public.fiscal_providers
  FOR EACH ROW EXECUTE FUNCTION public.guard_fiscal_providers_direct_write();

-- Documentos/eventos: cliente não escreve direto (nem em DEV).
REVOKE INSERT, UPDATE, DELETE ON TABLE public.fiscal_documents FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.fiscal_document_events FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.fiscal_providers FROM anon, authenticated;
GRANT ALL ON TABLE public.fiscal_documents, public.fiscal_document_events, public.fiscal_providers TO service_role;

-- SELECT de fiscal_settings sem CSC: a policy antiga permitia can_sell ler a
-- linha inteira (incl. CSC). CSC saiu da tabela; leitura mascarada oficial é
-- get_fiscal_config_tx. Mantém-se a policy de SELECT existente (sem segredo).

-- 6. Helper de permissão de configuração (ator autenticado) ----------------------
CREATE OR REPLACE FUNCTION public.assert_fiscal_config_permission(p_company_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Acesso negado: autenticação obrigatória para configurar o fiscal.';
  END IF;
  IF p_company_id IS DISTINCT FROM public.current_company_id()
     AND NOT public.is_superadmin() THEN
    RAISE EXCEPTION 'Acesso negado: empresa fora do contexto do operador.';
  END IF;
  IF NOT (public.has_company_permission('can_configure_company') OR public.is_superadmin()) THEN
    RAISE EXCEPTION 'Acesso negado: permissão can_configure_company exigida para o fiscal.';
  END IF;
  RETURN v_uid;
END;
$$;
REVOKE ALL ON FUNCTION public.assert_fiscal_config_permission(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assert_fiscal_config_permission(uuid) TO authenticated, service_role;

-- 7. Leitura mascarada da configuração (sem segredo) -----------------------------
CREATE OR REPLACE FUNCTION public.get_fiscal_config_tx(p_company_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_settings jsonb;
  v_provider jsonb;
  v_csc_configured boolean := false;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Acesso negado: autenticação obrigatória.';
  END IF;
  IF p_company_id IS DISTINCT FROM public.current_company_id()
     AND NOT public.is_superadmin() THEN
    RAISE EXCEPTION 'Acesso negado: empresa fora do contexto do operador.';
  END IF;
  IF NOT (public.has_company_permission('can_configure_company')
          OR public.has_company_permission('can_sell')
          OR public.is_superadmin()) THEN
    RAISE EXCEPTION 'Acesso negado: sem permissão para ler a configuração fiscal.';
  END IF;

  SELECT to_jsonb(s) - 'nfce_csc_id' - 'nfce_csc_token'
  INTO v_settings
  FROM public.fiscal_settings s
  WHERE s.company_id = p_company_id;

  IF v_settings IS NULL THEN
    RETURN jsonb_build_object('exists', false, 'csc_configured', false, 'provider', NULL);
  END IF;

  SELECT to_jsonb(p) INTO v_provider
  FROM public.fiscal_providers p
  WHERE p.company_id = p_company_id
    AND p.provider_code = (v_settings->>'active_provider_code');

  SELECT EXISTS (
    SELECT 1 FROM public.fiscal_secrets fs
    WHERE fs.company_id = p_company_id
      AND NULLIF(TRIM(COALESCE(fs.nfce_csc_id, '')), '') IS NOT NULL
      AND NULLIF(TRIM(COALESCE(fs.nfce_csc_token, '')), '') IS NOT NULL
  ) INTO v_csc_configured;

  RETURN jsonb_build_object(
    'exists', true,
    'settings', v_settings,
    'provider', v_provider,
    'csc_configured', v_csc_configured
  );
END;
$$;
REVOKE ALL ON FUNCTION public.get_fiscal_config_tx(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_fiscal_config_tx(uuid) TO authenticated, service_role;

-- 8. Salvar emitente + CSC (write-only) sincronizando provedor -------------------
-- p_settings: campos não sensíveis do emitente + provider_code + environment
-- + fiscal_enabled (pedido; só efetiva se pré-condições completas).
-- CSC: p_nfce_csc_id/p_nfce_csc_token não vazios gravam em fiscal_secrets;
-- vazios mantêm o atual; p_clear_csc remove. O valor nunca é retornado.
CREATE OR REPLACE FUNCTION public.save_fiscal_settings_tx(
  p_company_id uuid,
  p_settings jsonb,
  p_nfce_csc_id text DEFAULT NULL,
  p_nfce_csc_token text DEFAULT NULL,
  p_clear_csc boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid;
  v_provider_code text := COALESCE(NULLIF(TRIM(p_settings->>'provider_code'), ''), 'disabled');
  v_environment text := COALESCE(NULLIF(TRIM(p_settings->>'environment'), ''), 'homologation');
  v_want_enabled boolean := COALESCE((p_settings->>'fiscal_enabled')::boolean, false);
  v_provider record;
  v_blocker text;
BEGIN
  v_uid := public.assert_fiscal_config_permission(p_company_id);

  IF v_provider_code NOT IN ('disabled','focus_nfe','nuvem_fiscal','plugnotas') THEN
    RAISE EXCEPTION 'Provedor fiscal inválido: %.', v_provider_code;
  END IF;
  IF v_environment NOT IN ('homologation','production') THEN
    RAISE EXCEPTION 'Ambiente fiscal inválido: %.', v_environment;
  END IF;

  PERFORM set_config('nexa.trusted_rpc', 'true', true);

  INSERT INTO public.fiscal_settings (
    company_id, fiscal_enabled, environment, provider, active_provider_code,
    cnpj, ie, im, legal_name, trade_name, uf, city_ibge_code, zip_code,
    street, street_number, neighborhood, tax_regime,
    nfce_enabled, nfce_series, nfe_enabled, nfe_series,
    cert_subject, cert_expires_at, cert_status,
    accountant_validated, accountant_name, accountant_crc, updated_at
  ) VALUES (
    p_company_id, false, v_environment, v_provider_code, v_provider_code,
    NULLIF(p_settings->>'cnpj',''), NULLIF(p_settings->>'ie',''), NULLIF(p_settings->>'im',''),
    NULLIF(p_settings->>'legal_name',''), NULLIF(p_settings->>'trade_name',''),
    COALESCE(NULLIF(p_settings->>'uf',''), 'SP'),
    NULLIF(p_settings->>'city_ibge_code',''), NULLIF(p_settings->>'zip_code',''),
    NULLIF(p_settings->>'street',''), NULLIF(p_settings->>'street_number',''),
    NULLIF(p_settings->>'neighborhood',''),
    COALESCE(NULLIF(p_settings->>'tax_regime',''), 'simples_nacional'),
    COALESCE((p_settings->>'nfce_enabled')::boolean, true),
    GREATEST(COALESCE((p_settings->>'nfce_series')::integer, 1), 1),
    COALESCE((p_settings->>'nfe_enabled')::boolean, false),
    GREATEST(COALESCE((p_settings->>'nfe_series')::integer, 1), 1),
    NULLIF(p_settings->>'cert_subject',''),
    NULLIF(p_settings->>'cert_expires_at','')::date,
    COALESCE(NULLIF(p_settings->>'cert_status',''), 'missing'),
    COALESCE((p_settings->>'accountant_validated')::boolean, false),
    NULLIF(p_settings->>'accountant_name',''), NULLIF(p_settings->>'accountant_crc',''),
    now()
  )
  ON CONFLICT (company_id) DO UPDATE SET
    environment = EXCLUDED.environment,
    provider = EXCLUDED.provider,
    active_provider_code = EXCLUDED.active_provider_code,
    cnpj = EXCLUDED.cnpj, ie = EXCLUDED.ie, im = EXCLUDED.im,
    legal_name = EXCLUDED.legal_name, trade_name = EXCLUDED.trade_name,
    uf = EXCLUDED.uf, city_ibge_code = EXCLUDED.city_ibge_code,
    zip_code = EXCLUDED.zip_code, street = EXCLUDED.street,
    street_number = EXCLUDED.street_number, neighborhood = EXCLUDED.neighborhood,
    tax_regime = EXCLUDED.tax_regime,
    nfce_enabled = EXCLUDED.nfce_enabled, nfce_series = EXCLUDED.nfce_series,
    nfe_enabled = EXCLUDED.nfe_enabled, nfe_series = EXCLUDED.nfe_series,
    cert_subject = EXCLUDED.cert_subject, cert_expires_at = EXCLUDED.cert_expires_at,
    cert_status = EXCLUDED.cert_status,
    accountant_validated = EXCLUDED.accountant_validated,
    accountant_name = EXCLUDED.accountant_name, accountant_crc = EXCLUDED.accountant_crc,
    -- Numeração e aprovação de produção nunca vêm do cliente.
    updated_at = now();

  -- Registra/atualiza o provedor escolhido (sem habilitar emissão).
  IF v_provider_code <> 'disabled' THEN
    INSERT INTO public.fiscal_providers (
      company_id, provider_code, display_name, environment, emission_enabled
    ) VALUES (
      p_company_id, v_provider_code, v_provider_code, v_environment, false
    )
    ON CONFLICT (company_id, provider_code) DO UPDATE SET
      environment = EXCLUDED.environment, updated_at = now();
  END IF;

  IF p_clear_csc THEN
    DELETE FROM public.fiscal_secrets WHERE company_id = p_company_id;
  ELSIF NULLIF(TRIM(COALESCE(p_nfce_csc_id, '')), '') IS NOT NULL
     OR NULLIF(TRIM(COALESCE(p_nfce_csc_token, '')), '') IS NOT NULL THEN
    IF NULLIF(TRIM(COALESCE(p_nfce_csc_id, '')), '') IS NULL
       OR NULLIF(TRIM(COALESCE(p_nfce_csc_token, '')), '') IS NULL THEN
      RAISE EXCEPTION 'Informe ID Token e Código CSC juntos, ou deixe ambos vazios para manter o atual.';
    END IF;
    INSERT INTO public.fiscal_secrets (company_id, nfce_csc_id, nfce_csc_token, updated_by)
    VALUES (p_company_id, TRIM(p_nfce_csc_id), TRIM(p_nfce_csc_token), v_uid)
    ON CONFLICT (company_id) DO UPDATE SET
      nfce_csc_id = EXCLUDED.nfce_csc_id,
      nfce_csc_token = EXCLUDED.nfce_csc_token,
      updated_by = EXCLUDED.updated_by,
      updated_at = now();
  END IF;

  -- Ativação só com pré-condições completas; senão permanece bloqueado
  -- com o motivo explícito (nunca "ativo" de fachada).
  IF v_want_enabled THEN
    SELECT * INTO v_provider FROM public.fiscal_providers
    WHERE company_id = p_company_id AND provider_code = v_provider_code;
    v_blocker := CASE
      WHEN v_provider_code = 'disabled' THEN 'nenhum provedor fiscal selecionado'
      WHEN NOT FOUND OR NOT v_provider.adapter_registered THEN
        format('adaptador do provedor "%s" não registrado/validado', v_provider_code)
      WHEN NOT v_provider.homologation_verified THEN 'homologação ainda não verificada'
      WHEN v_environment = 'production' AND NOT EXISTS (
        SELECT 1 FROM public.fiscal_settings
        WHERE company_id = p_company_id AND production_approved)
        THEN 'produção sem aprovação formal registrada'
      WHEN NOT v_provider.emission_enabled THEN 'emissão não habilitada para o provedor'
      ELSE NULL END;
    IF v_blocker IS NOT NULL THEN
      -- Salva a configuração, mantém desativado e devolve o motivo
      -- explícito (levantar exceção desfaria o salvamento inteiro).
      UPDATE public.fiscal_settings SET fiscal_enabled = false, updated_at = now()
      WHERE company_id = p_company_id;
      RETURN public.get_fiscal_config_tx(p_company_id)
        || jsonb_build_object('activation_blocker', v_blocker);
    END IF;
    UPDATE public.fiscal_settings SET fiscal_enabled = true, updated_at = now()
    WHERE company_id = p_company_id;
  ELSE
    UPDATE public.fiscal_settings SET fiscal_enabled = false, updated_at = now()
    WHERE company_id = p_company_id;
  END IF;

  RETURN public.get_fiscal_config_tx(p_company_id);
END;
$$;
REVOKE ALL ON FUNCTION public.save_fiscal_settings_tx(uuid, jsonb, text, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_fiscal_settings_tx(uuid, jsonb, text, text, boolean) TO authenticated, service_role;

-- 9. Registrar provedor / verificar homologação / aprovar produção / habilitar ----
CREATE OR REPLACE FUNCTION public.configure_fiscal_provider_tx(
  p_company_id uuid,
  p_provider_code text,
  p_environment text,
  p_display_name text DEFAULT NULL,
  p_provider_company_ref text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid;
BEGIN
  v_uid := public.assert_fiscal_config_permission(p_company_id);
  IF p_provider_code NOT IN ('focus_nfe','nuvem_fiscal','plugnotas') THEN
    RAISE EXCEPTION 'Provedor fiscal inválido: %.', p_provider_code;
  END IF;
  IF p_environment NOT IN ('homologation','production') THEN
    RAISE EXCEPTION 'Ambiente fiscal inválido: %.', p_environment;
  END IF;
  PERFORM set_config('nexa.trusted_rpc', 'true', true);

  INSERT INTO public.fiscal_providers (
    company_id, provider_code, display_name, environment, provider_company_ref, emission_enabled
  ) VALUES (
    p_company_id, p_provider_code, COALESCE(NULLIF(TRIM(p_display_name),''), p_provider_code),
    p_environment, NULLIF(TRIM(p_provider_company_ref),''), false
  )
  ON CONFLICT (company_id, provider_code) DO UPDATE SET
    display_name = EXCLUDED.display_name,
    environment = EXCLUDED.environment,
    provider_company_ref = COALESCE(EXCLUDED.provider_company_ref, public.fiscal_providers.provider_company_ref),
    updated_at = now();

  -- Sincroniza oficial + legado; trocar de provedor desativa a emissão
  -- até homologação/aprovação do novo provedor serem verificadas.
  INSERT INTO public.fiscal_settings (company_id, provider, active_provider_code, environment, fiscal_enabled)
  VALUES (p_company_id, p_provider_code, p_provider_code, p_environment, false)
  ON CONFLICT (company_id) DO UPDATE SET
    provider = EXCLUDED.provider,
    active_provider_code = EXCLUDED.active_provider_code,
    environment = EXCLUDED.environment,
    fiscal_enabled = false,
    updated_at = now();

  RETURN public.get_fiscal_config_tx(p_company_id);
END;
$$;
REVOKE ALL ON FUNCTION public.configure_fiscal_provider_tx(uuid, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.configure_fiscal_provider_tx(uuid, text, text, text, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.verify_fiscal_homologation_tx(
  p_company_id uuid,
  p_provider_code text,
  p_evidence text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid;
  v_provider record;
BEGIN
  v_uid := public.assert_fiscal_config_permission(p_company_id);
  IF char_length(TRIM(COALESCE(p_evidence, ''))) < 20 THEN
    RAISE EXCEPTION 'Evidência de homologação obrigatória (mín. 20 caracteres: ambiente, documentos de teste autorizados, data).';
  END IF;
  SELECT * INTO v_provider FROM public.fiscal_providers
  WHERE company_id = p_company_id AND provider_code = p_provider_code FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Provedor "%" não registrado para este estabelecimento.', p_provider_code;
  END IF;
  IF NOT v_provider.adapter_registered THEN
    RAISE EXCEPTION 'Homologação não pode ser verificada: adaptador do provedor "%" não registrado no código. Implemente o adaptador real primeiro.', p_provider_code;
  END IF;
  PERFORM set_config('nexa.trusted_rpc', 'true', true);
  UPDATE public.fiscal_providers SET
    homologation_verified = true,
    homologation_verified_at = now(),
    homologation_verified_by = v_uid,
    homologation_evidence = TRIM(p_evidence),
    updated_at = now()
  WHERE id = v_provider.id;
  RETURN public.get_fiscal_config_tx(p_company_id);
END;
$$;
REVOKE ALL ON FUNCTION public.verify_fiscal_homologation_tx(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verify_fiscal_homologation_tx(uuid, text, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.approve_fiscal_production_tx(
  p_company_id uuid,
  p_evidence text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid;
  v_settings record;
  v_provider record;
BEGIN
  v_uid := public.assert_fiscal_config_permission(p_company_id);
  IF char_length(TRIM(COALESCE(p_evidence, ''))) < 20 THEN
    RAISE EXCEPTION 'Evidência de aprovação de produção obrigatória (mín. 20 caracteres).';
  END IF;
  SELECT * INTO v_settings FROM public.fiscal_settings
  WHERE company_id = p_company_id FOR UPDATE;
  IF NOT FOUND OR v_settings.active_provider_code = 'disabled' THEN
    RAISE EXCEPTION 'Nenhum provedor fiscal ativo para aprovar produção.';
  END IF;
  SELECT * INTO v_provider FROM public.fiscal_providers
  WHERE company_id = p_company_id AND provider_code = v_settings.active_provider_code
  FOR UPDATE;
  IF NOT FOUND OR NOT v_provider.adapter_registered THEN
    RAISE EXCEPTION 'Produção bloqueada: adaptador do provedor não registrado.';
  END IF;
  IF NOT v_provider.homologation_verified THEN
    RAISE EXCEPTION 'Produção bloqueada: homologação ainda não verificada.';
  END IF;
  PERFORM set_config('nexa.trusted_rpc', 'true', true);
  UPDATE public.fiscal_settings SET
    production_approved = true,
    production_approved_by = v_uid::text,
    production_approved_at = now(),
    updated_at = now()
  WHERE company_id = p_company_id;
  UPDATE public.fiscal_providers SET
    production_approved_by = v_uid,
    production_approved_at = now(),
    production_evidence = TRIM(p_evidence),
    updated_at = now()
  WHERE id = v_provider.id;
  RETURN public.get_fiscal_config_tx(p_company_id);
END;
$$;
REVOKE ALL ON FUNCTION public.approve_fiscal_production_tx(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_fiscal_production_tx(uuid, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.set_fiscal_emission_enabled_tx(
  p_company_id uuid,
  p_enabled boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_settings record;
  v_provider record;
BEGIN
  PERFORM public.assert_fiscal_config_permission(p_company_id);
  SELECT * INTO v_settings FROM public.fiscal_settings
  WHERE company_id = p_company_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Configuração fiscal inexistente para este estabelecimento.';
  END IF;
  PERFORM set_config('nexa.trusted_rpc', 'true', true);
  IF NOT p_enabled THEN
    UPDATE public.fiscal_providers SET emission_enabled = false, updated_at = now()
    WHERE company_id = p_company_id;
    UPDATE public.fiscal_settings SET fiscal_enabled = false, updated_at = now()
    WHERE company_id = p_company_id;
    RETURN public.get_fiscal_config_tx(p_company_id);
  END IF;
  SELECT * INTO v_provider FROM public.fiscal_providers
  WHERE company_id = p_company_id AND provider_code = v_settings.active_provider_code
  FOR UPDATE;
  IF v_settings.active_provider_code = 'disabled' OR NOT FOUND THEN
    RAISE EXCEPTION 'Emissão fiscal bloqueada: nenhum provedor registrado.';
  END IF;
  IF NOT v_provider.adapter_registered THEN
    RAISE EXCEPTION 'Emissão fiscal bloqueada: adaptador do provedor "%" não registrado/validado.', v_provider.provider_code;
  END IF;
  IF NOT v_provider.homologation_verified THEN
    RAISE EXCEPTION 'Emissão fiscal bloqueada: homologação não verificada.';
  END IF;
  IF v_provider.environment = 'production' AND NOT v_settings.production_approved THEN
    RAISE EXCEPTION 'Emissão fiscal bloqueada: produção sem aprovação formal.';
  END IF;
  UPDATE public.fiscal_providers SET emission_enabled = true, updated_at = now()
  WHERE id = v_provider.id;
  UPDATE public.fiscal_settings SET fiscal_enabled = true, updated_at = now()
  WHERE company_id = p_company_id;
  RETURN public.get_fiscal_config_tx(p_company_id);
END;
$$;
REVOKE ALL ON FUNCTION public.set_fiscal_emission_enabled_tx(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_fiscal_emission_enabled_tx(uuid, boolean) TO authenticated, service_role;

-- 10. prepare: ator validado (edge service_role) + bloqueio explícito ------------
CREATE OR REPLACE FUNCTION public.prepare_fiscal_document_tx(
  p_company_id uuid,
  p_actor_user_id uuid,
  p_doc_model text,
  p_idempotency_key text,
  p_sale_id uuid DEFAULT NULL,
  p_customer_document text DEFAULT NULL,
  p_customer_name text DEFAULT NULL,
  p_total_amount numeric DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_settings record;
  v_provider record;
  v_existing record;
  v_series integer;
  v_number integer;
  v_doc_id uuid;
  v_has_perm boolean := false;
BEGIN
  -- Só o servidor (edge com service_role) chama; o ator humano já foi
  -- autenticado pela edge e é validado aqui contra o banco. auth.uid()
  -- é NULL sob service_role — validar auth.uid() era o bug que impedia
  -- qualquer emissão (auditoria 38.19).
  PERFORM public.assert_server_only_context('prepare_fiscal_document_tx');
  PERFORM set_config('nexa.trusted_rpc', 'true', true);

  IF p_doc_model NOT IN ('55','65') THEN
    RAISE EXCEPTION 'Modelo fiscal inválido (use 65 NFC-e ou 55 NF-e).';
  END IF;
  IF p_total_amount IS NULL OR p_total_amount <= 0 THEN
    RAISE EXCEPTION 'Valor total fiscal inválido.';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.user_profiles up
    LEFT JOIN public.company_roles cr ON cr.id = up.role_id
    WHERE up.id = p_actor_user_id
      AND up.company_id = p_company_id
      AND up.status = 'ativo'
      AND (
        COALESCE(up.is_superadmin, false) = true
        OR up.role IN ('owner', 'proprietario', 'admin', 'gerente', 'manager')
        OR COALESCE(cr.can_configure_company, false) = true
        OR COALESCE(cr.can_sell, false) = true
      )
  ) INTO v_has_perm;
  IF NOT v_has_perm THEN
    RAISE EXCEPTION 'Acesso negado: operador sem vínculo/permissão fiscal nesta empresa.';
  END IF;

  IF p_sale_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.sales WHERE id = p_sale_id AND company_id = p_company_id
  ) THEN
    RAISE EXCEPTION 'Venda não encontrada neste estabelecimento.';
  END IF;

  IF p_idempotency_key IS NOT NULL AND TRIM(p_idempotency_key) <> '' THEN
    SELECT * INTO v_existing
    FROM public.fiscal_documents
    WHERE company_id = p_company_id AND idempotency_key = p_idempotency_key;
    IF FOUND THEN
      RETURN jsonb_build_object(
        'ok', true, 'idempotent_replay', true,
        'document_id', v_existing.id, 'series', v_existing.series,
        'doc_number', v_existing.doc_number, 'status', v_existing.status,
        'provider_code', v_existing.provider_code,
        'environment', v_existing.environment
      );
    END IF;
  END IF;

  SELECT * INTO v_settings FROM public.fiscal_settings
  WHERE company_id = p_company_id FOR UPDATE;
  IF NOT FOUND OR NOT v_settings.fiscal_enabled THEN
    RAISE EXCEPTION 'Emissão fiscal bloqueada: módulo desativado para este estabelecimento.';
  END IF;
  IF char_length(regexp_replace(COALESCE(v_settings.cnpj, ''), '\D', '', 'g')) <> 14 THEN
    RAISE EXCEPTION 'CNPJ do emitente inválido.';
  END IF;
  IF v_settings.cert_status NOT IN ('valid', 'expiring_soon')
     OR (v_settings.cert_expires_at IS NOT NULL AND v_settings.cert_expires_at <= CURRENT_DATE) THEN
    RAISE EXCEPTION 'Certificado Digital A1 ausente, inválido ou vencido.';
  END IF;
  IF p_doc_model = '65' AND NOT EXISTS (
    SELECT 1 FROM public.fiscal_secrets fs
    WHERE fs.company_id = p_company_id
      AND NULLIF(TRIM(COALESCE(fs.nfce_csc_id, '')), '') IS NOT NULL
      AND NULLIF(TRIM(COALESCE(fs.nfce_csc_token, '')), '') IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Emissão NFC-e bloqueada: CSC não configurado no servidor.';
  END IF;

  SELECT * INTO v_provider FROM public.fiscal_providers
  WHERE company_id = p_company_id
    AND provider_code = v_settings.active_provider_code
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Emissão fiscal bloqueada: nenhum provedor registrado.';
  END IF;
  IF NOT v_provider.adapter_registered THEN
    RAISE EXCEPTION 'Emissão fiscal bloqueada: adaptador do provedor "%" não registrado/validado. Homologação com provedor real pendente.', v_provider.provider_code;
  END IF;
  IF NOT v_provider.emission_enabled OR v_provider.environment NOT IN ('homologation','production') THEN
    RAISE EXCEPTION 'Emissão fiscal bloqueada: provedor não habilitado.';
  END IF;
  IF NOT v_provider.homologation_verified THEN
    RAISE EXCEPTION 'Emissão fiscal bloqueada: homologação não verificada.';
  END IF;
  IF v_provider.environment = 'production' AND NOT COALESCE(v_settings.production_approved, false) THEN
    RAISE EXCEPTION 'Emissão em produção aguarda aprovação formal registrada.';
  END IF;

  v_series := CASE WHEN p_doc_model = '55' THEN COALESCE(v_settings.nfe_series, 1) ELSE COALESCE(v_settings.nfce_series, 1) END;
  v_number := CASE WHEN p_doc_model = '55' THEN COALESCE(v_settings.nfe_next_number, 1) ELSE COALESCE(v_settings.nfce_next_number, 1) END;

  INSERT INTO public.fiscal_documents (
    company_id, sale_id, doc_model, environment, series, doc_number,
    status, customer_document, customer_name, total_amount,
    provider_code, idempotency_key, authorization_source, verified_by_sefaz
  ) VALUES (
    p_company_id, p_sale_id, p_doc_model, v_provider.environment, v_series, v_number,
    'pending', p_customer_document, p_customer_name, p_total_amount,
    v_provider.provider_code, NULLIF(TRIM(p_idempotency_key), ''), 'provider_sefaz', false
  )
  RETURNING id INTO v_doc_id;

  IF p_doc_model = '55' THEN
    UPDATE public.fiscal_settings SET nfe_next_number = v_number + 1, updated_at = now() WHERE company_id = p_company_id;
  ELSE
    UPDATE public.fiscal_settings SET nfce_next_number = v_number + 1, updated_at = now() WHERE company_id = p_company_id;
  END IF;

  INSERT INTO public.fiscal_document_events (
    company_id, document_id, previous_status, new_status, event_type, actor_user_id, sefaz_message
  ) VALUES (
    p_company_id, v_doc_id, 'draft', 'pending', 'queued', p_actor_user_id,
    format('Numeração %s/%s reservada para transmissão ao provedor %s', v_series, v_number, v_provider.provider_code)
  );

  RETURN jsonb_build_object(
    'ok', true, 'document_id', v_doc_id,
    'provider_code', v_provider.provider_code,
    'environment', v_provider.environment,
    'series', v_series, 'doc_number', v_number, 'status', 'pending'
  );
END;
$$;
REVOKE ALL ON FUNCTION public.prepare_fiscal_document_tx(uuid, uuid, text, text, uuid, text, text, numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prepare_fiscal_document_tx(uuid, uuid, text, text, uuid, text, text, numeric) TO service_role;

-- 11. apply: máquina de estados + evidência real ---------------------------------
CREATE OR REPLACE FUNCTION public.apply_fiscal_provider_result_tx(
  p_company_id uuid,
  p_document_id uuid,
  p_new_status text,
  p_access_key text DEFAULT NULL,
  p_protocol_number text DEFAULT NULL,
  p_xml_content text DEFAULT NULL,
  p_sefaz_code text DEFAULT NULL,
  p_sefaz_message text DEFAULT NULL,
  p_provider_doc_id text DEFAULT NULL,
  p_raw_response jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_doc record;
  v_access_key text := NULLIF(regexp_replace(COALESCE(p_access_key, ''), '\D', '', 'g'), '');
BEGIN
  PERFORM public.assert_server_only_context('apply_fiscal_provider_result_tx');
  PERFORM set_config('nexa.trusted_rpc', 'true', true);

  SELECT * INTO v_doc FROM public.fiscal_documents
  WHERE id = p_document_id AND company_id = p_company_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Documento fiscal não encontrado neste estabelecimento.';
  END IF;

  -- Replay idempotente do mesmo resultado (retry da edge/provedor).
  IF p_new_status = v_doc.status
     AND COALESCE(p_protocol_number, '') = COALESCE(
       CASE WHEN v_doc.status = 'cancelled' THEN v_doc.cancellation_protocol ELSE v_doc.protocol_number END, '') THEN
    RETURN jsonb_build_object('ok', true, 'idempotent_replay', true,
      'document_id', v_doc.id, 'status', v_doc.status);
  END IF;

  IF NOT public.fiscal_document_transition_allowed(v_doc.status, p_new_status) THEN
    RAISE EXCEPTION 'Transição fiscal inválida: % -> %.', v_doc.status, p_new_status;
  END IF;

  IF p_new_status = 'authorized' THEN
    IF v_access_key IS NULL OR char_length(v_access_key) <> 44 THEN
      RAISE EXCEPTION 'Autorização fiscal exige chave de acesso real de 44 dígitos retornada pelo provedor.';
    END IF;
    IF NULLIF(TRIM(COALESCE(p_protocol_number, '')), '') IS NULL
       OR NULLIF(TRIM(COALESCE(p_xml_content, '')), '') IS NULL THEN
      RAISE EXCEPTION 'Autorização fiscal exige protocolo e XML efetivamente retornados pelo provedor/SEFAZ.';
    END IF;
    UPDATE public.fiscal_documents SET
      status = 'authorized',
      access_key = v_access_key,
      protocol_number = TRIM(p_protocol_number),
      xml_authorized = p_xml_content,
      provider_document_id = COALESCE(NULLIF(p_provider_doc_id,''), provider_document_id),
      verified_by_sefaz = true,
      authorization_source = 'provider_sefaz',
      rejection_code = NULL, rejection_message = NULL,
      issued_at = COALESCE(issued_at, now()),
      updated_at = now()
    WHERE id = v_doc.id;
  ELSIF p_new_status = 'cancelled' THEN
    IF NULLIF(TRIM(COALESCE(p_protocol_number, '')), '') IS NULL THEN
      RAISE EXCEPTION 'Cancelamento fiscal exige protocolo real do evento retornado pelo provedor/SEFAZ.';
    END IF;
    UPDATE public.fiscal_documents SET
      status = 'cancelled',
      cancellation_protocol = TRIM(p_protocol_number),
      xml_cancellation = COALESCE(NULLIF(p_xml_content,''), xml_cancellation),
      provider_document_id = COALESCE(NULLIF(p_provider_doc_id,''), provider_document_id),
      cancelled_at = now(),
      updated_at = now()
    WHERE id = v_doc.id;
  ELSIF p_new_status IN ('rejected','comm_error') THEN
    IF NULLIF(TRIM(COALESCE(p_sefaz_message, '')), '') IS NULL
       AND NULLIF(TRIM(COALESCE(p_sefaz_code, '')), '') IS NULL THEN
      RAISE EXCEPTION 'Rejeição/erro fiscal exige código ou mensagem real do provedor.';
    END IF;
    UPDATE public.fiscal_documents SET
      status = p_new_status,
      rejection_code = p_sefaz_code,
      rejection_message = p_sefaz_message,
      provider_document_id = COALESCE(NULLIF(p_provider_doc_id,''), provider_document_id),
      updated_at = now()
    WHERE id = v_doc.id;
  ELSE
    -- pending / processing / cancel_requested
    UPDATE public.fiscal_documents SET
      status = p_new_status,
      provider_document_id = COALESCE(NULLIF(p_provider_doc_id,''), provider_document_id),
      updated_at = now()
    WHERE id = v_doc.id;
  END IF;

  INSERT INTO public.fiscal_document_events (
    company_id, document_id, previous_status, new_status, event_type,
    provider_protocol, sefaz_code, sefaz_message, raw_response
  ) VALUES (
    p_company_id, v_doc.id, v_doc.status, p_new_status, p_new_status,
    p_protocol_number, p_sefaz_code, p_sefaz_message, COALESCE(p_raw_response, '{}'::jsonb)
  );

  RETURN jsonb_build_object('ok', true, 'document_id', v_doc.id, 'status', p_new_status);
END;
$$;
REVOKE ALL ON FUNCTION public.apply_fiscal_provider_result_tx(uuid, uuid, text, text, text, text, text, text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_fiscal_provider_result_tx(uuid, uuid, text, text, text, text, text, text, text, jsonb) TO service_role;

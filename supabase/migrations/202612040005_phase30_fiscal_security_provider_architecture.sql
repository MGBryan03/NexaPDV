-- ==============================================================================
-- NEXAPDV v1.20.0 - FASE 30: SEGURANÇA FISCAL & INTEGRAÇÃO REAL COM PROVEDOR
-- ==============================================================================

-- 1. Provedores Fiscais por Estabelecimento e Ambiente (emissão desabilitada por padrão)
CREATE TABLE IF NOT EXISTS public.fiscal_providers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  provider_code text NOT NULL, -- disabled | focus_nfe | nfe_io | plugnotas | webmania
  display_name text NOT NULL,
  environment text NOT NULL DEFAULT 'disabled', -- disabled | development | homologation | production
  emission_enabled boolean NOT NULL DEFAULT false,
  homologation_verified boolean NOT NULL DEFAULT false,
  homologation_verified_at timestamptz,
  provider_company_ref text,
  certificate_thumbprint text,
  certificate_expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, provider_code)
);

-- 2. Evolução de fiscal_settings (endereço fiscal, regime, provedor ativo e bloqueio de produção)
ALTER TABLE public.fiscal_settings
  ADD COLUMN IF NOT EXISTS active_provider_code text NOT NULL DEFAULT 'disabled',
  ADD COLUMN IF NOT EXISTS fiscal_address jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS production_approved boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS production_approved_by text,
  ADD COLUMN IF NOT EXISTS production_approved_at timestamptz,
  ADD COLUMN IF NOT EXISTS cert_thumbprint text,
  ADD COLUMN IF NOT EXISTS cert_expires_at timestamptz;

-- Força desativação segura da emissão automática até homologação real do provedor
UPDATE public.fiscal_settings
SET fiscal_enabled = false
WHERE active_provider_code = 'disabled' OR production_approved = false;

-- 3. Evolução de fiscal_documents: estados completos, rastreabilidade real e preservação de legado
ALTER TABLE public.fiscal_documents
  ADD COLUMN IF NOT EXISTS provider_code text NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS provider_document_id text,
  ADD COLUMN IF NOT EXISTS idempotency_key text,
  ADD COLUMN IF NOT EXISTS authorization_source text NOT NULL DEFAULT 'provider_sefaz', -- provider_sefaz | legacy_unverified
  ADD COLUMN IF NOT EXISTS verified_by_sefaz boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS rejection_code text,
  ADD COLUMN IF NOT EXISTS rejection_message text,
  ADD COLUMN IF NOT EXISTS danfe_url text,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

-- Marca todos os documentos históricos existentes antes da Fase 30 como não verificados pela SEFAZ,
-- preservando integralmente os registros sem excluir ou alterar XML/chaves históricas.
UPDATE public.fiscal_documents
SET authorization_source = 'legacy_unverified',
    verified_by_sefaz = false
WHERE verified_by_sefaz = false
  AND authorization_source = 'provider_sefaz';

CREATE UNIQUE INDEX IF NOT EXISTS uq_fiscal_docs_company_model_series_num
  ON public.fiscal_documents(company_id, doc_model, series, doc_number);

CREATE UNIQUE INDEX IF NOT EXISTS uq_fiscal_docs_company_idempotency
  ON public.fiscal_documents(company_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

-- 4. Cadastro Tributário Completo dos Produtos (ICMS, PIS, COFINS, IPI + IBS/CBS + Validação Contábil)
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS cest text,
  ADD COLUMN IF NOT EXISTS taxable_unit text,
  ADD COLUMN IF NOT EXISTS pis_cst text,
  ADD COLUMN IF NOT EXISTS pis_rate numeric,
  ADD COLUMN IF NOT EXISTS cofins_cst text,
  ADD COLUMN IF NOT EXISTS cofins_rate numeric,
  ADD COLUMN IF NOT EXISTS ipi_cst text,
  ADD COLUMN IF NOT EXISTS ipi_rate numeric,
  ADD COLUMN IF NOT EXISTS icms_rate numeric,
  ADD COLUMN IF NOT EXISTS ibs_cst text,
  ADD COLUMN IF NOT EXISTS ibs_rate numeric,
  ADD COLUMN IF NOT EXISTS cbs_cst text,
  ADD COLUMN IF NOT EXISTS cbs_rate numeric,
  ADD COLUMN IF NOT EXISTS tax_validated_by_accountant boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS tax_validated_at timestamptz,
  ADD COLUMN IF NOT EXISTS tax_accountant_notes text;

-- 5. Histórico Imutável de Eventos Fiscais e Inutilização de Numeração
CREATE TABLE IF NOT EXISTS public.fiscal_document_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  document_id uuid NOT NULL REFERENCES public.fiscal_documents(id) ON DELETE CASCADE,
  previous_status text,
  new_status text NOT NULL,
  event_type text NOT NULL, -- draft | queued | sent | processing | authorized | rejected | cancel_requested | cancelled | comm_error | queried
  provider_protocol text,
  sefaz_code text,
  sefaz_message text,
  actor_user_id uuid REFERENCES auth.users(id),
  raw_response jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.fiscal_number_voids (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  doc_model text NOT NULL CHECK (doc_model IN ('55', '65')),
  environment text NOT NULL CHECK (environment IN ('homologation', 'production')),
  series integer NOT NULL,
  start_number integer NOT NULL,
  end_number integer NOT NULL,
  justification text NOT NULL CHECK (char_length(justification) >= 15),
  status text NOT NULL DEFAULT 'pending', -- pending | authorized | rejected
  protocol_number text,
  xml_void text,
  requested_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Blindagem RLS em todas as novas tabelas fiscais da Fase 30
DO $$
DECLARE
  tbl text;
  fiscal_tables text[] := ARRAY[
    'fiscal_providers', 'fiscal_document_events', 'fiscal_number_voids'
  ];
BEGIN
  FOREACH tbl IN ARRAY fiscal_tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS "strict_company_isolation" ON public.%I', tbl);
    EXECUTE format(
      'CREATE POLICY "strict_company_isolation" ON public.%I FOR ALL TO authenticated USING (company_id = public.current_company_id()) WITH CHECK (company_id = public.current_company_id())',
      tbl
    );
  END LOOP;
END $$;
-- 6. Trigger no banco que IMPEDE fisicamente marcar documento como 'authorized' sem protocolo real verificado
CREATE OR REPLACE FUNCTION public.enforce_verified_fiscal_authorization()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'authorized' THEN
    IF NEW.verified_by_sefaz IS DISTINCT FROM true
       OR NEW.authorization_source <> 'provider_sefaz'
       OR NULLIF(TRIM(COALESCE(NEW.protocol_number, '')), '') IS NULL
       OR NULLIF(TRIM(COALESCE(NEW.xml_authorized, '')), '') IS NULL THEN
      RAISE EXCEPTION 'BLOQUEIO FISCAL: Documento não pode ser marcado como authorized sem protocolo e XML verificados pelo provedor fiscal.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_verified_fiscal_authorization ON public.fiscal_documents;
CREATE TRIGGER trg_enforce_verified_fiscal_authorization
  BEFORE INSERT OR UPDATE ON public.fiscal_documents
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_verified_fiscal_authorization();

-- 7. RPC Atômica: Reserva de Numeração Fiscal & Rascunho/Fila Idempotente (concorrência segura entre terminais)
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
  -- 1. Valida vínculo do usuário autenticado e permissão fiscal
  SELECT EXISTS (
    SELECT 1
    FROM public.user_profiles up
    LEFT JOIN public.company_roles cr ON cr.id = up.role_id
    WHERE up.id = auth.uid()
      AND up.company_id = p_company_id
      AND up.status = 'ativo'
      AND (
        COALESCE(up.is_superadmin, false) = true
        OR up.role IN ('owner', 'proprietario', 'admin', 'gerente', 'manager')
        OR COALESCE(cr.can_configure_company, false) = true
      )
  ) INTO v_has_perm;

  IF NOT v_has_perm THEN
    RAISE EXCEPTION 'Acesso negado: operador sem permissão fiscal nesta empresa.';
  END IF;

  -- 2. Idempotência: se a mesma venda/chave já possui documento em andamento ou autorizado, retorna sem duplicar número
  IF p_idempotency_key IS NOT NULL AND TRIM(p_idempotency_key) <> '' THEN
    SELECT * INTO v_existing
    FROM public.fiscal_documents
    WHERE company_id = p_company_id AND idempotency_key = p_idempotency_key;

    IF FOUND THEN
      RETURN jsonb_build_object(
        'ok', true,
        'idempotent_replay', true,
        'document_id', v_existing.id,
        'series', v_existing.series,
        'doc_number', v_existing.doc_number,
        'status', v_existing.status
      );
    END IF;
  END IF;

  -- 3. Trava linha de fiscal_settings (FOR UPDATE) garantindo numeração sequencial sem colisão entre terminais
  SELECT * INTO v_settings
  FROM public.fiscal_settings
  WHERE company_id = p_company_id
  FOR UPDATE;

  IF NOT FOUND OR NOT v_settings.fiscal_enabled THEN
    RAISE EXCEPTION 'Emissão fiscal desabilitada para este estabelecimento.';
  END IF;

  IF char_length(regexp_replace(COALESCE(v_settings.cnpj, ''), '\D', '', 'g')) <> 14 THEN
    RAISE EXCEPTION 'CNPJ do emitente inválido.';
  END IF;

  IF v_settings.cert_status NOT IN ('valid', 'expiring_soon')
     OR (v_settings.cert_expires_at IS NOT NULL AND v_settings.cert_expires_at <= now()) THEN
    RAISE EXCEPTION 'Certificado Digital A1 ausente, inválido ou vencido.';
  END IF;

  -- 4. Exige provedor fiscal ativo e homologado
  SELECT * INTO v_provider
  FROM public.fiscal_providers
  WHERE company_id = p_company_id
    AND provider_code = v_settings.active_provider_code
    AND emission_enabled = true
    AND environment IN ('homologation', 'production');

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Nenhum provedor fiscal homologado e habilitado. Emissão bloqueada por segurança.';
  END IF;

  IF v_provider.environment = 'production' AND NOT COALESCE(v_settings.production_approved, false) THEN
    RAISE EXCEPTION 'Emissão em produção aguarda aprovação técnica e fiscal formal.';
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
    v_provider.provider_code, p_idempotency_key, 'provider_sefaz', false
  )
  RETURNING id INTO v_doc_id;

  IF p_doc_model = '55' THEN
    UPDATE public.fiscal_settings SET nfe_next_number = v_number + 1 WHERE company_id = p_company_id;
  ELSE
    UPDATE public.fiscal_settings SET nfce_next_number = v_number + 1 WHERE company_id = p_company_id;
  END IF;

  INSERT INTO public.fiscal_document_events (
    company_id, document_id, previous_status, new_status, event_type, actor_user_id, sefaz_message
  ) VALUES (
    p_company_id, v_doc_id, 'draft', 'pending', 'queued', p_actor_user_id,
    format('Numeração %s/%s reservada para transmissão ao provedor %s', v_series, v_number, v_provider.provider_code)
  );

  RETURN jsonb_build_object(
    'ok', true,
    'document_id', v_doc_id,
    'provider_code', v_provider.provider_code,
    'environment', v_provider.environment,
    'series', v_series,
    'doc_number', v_number,
    'status', 'pending'
  );
END;
$$;

-- 8. RPC Atômica: Registro de Retorno Real do Provedor (Autorização, Rejeição, Falha ou Cancelamento)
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
BEGIN
  SELECT * INTO v_doc
  FROM public.fiscal_documents
  WHERE id = p_document_id AND company_id = p_company_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Documento fiscal não encontrado neste estabelecimento.';
  END IF;

  IF p_new_status = 'authorized' THEN
    UPDATE public.fiscal_documents
    SET status = 'authorized',
        access_key = COALESCE(NULLIF(p_access_key, ''), access_key),
        protocol_number = p_protocol_number,
        xml_authorized = p_xml_content,
        provider_document_id = COALESCE(p_provider_doc_id, provider_document_id),
        verified_by_sefaz = true,
        authorization_source = 'provider_sefaz',
        issued_at = COALESCE(issued_at, now()),
        updated_at = now()
    WHERE id = v_doc.id;
  ELSIF p_new_status = 'cancelled' THEN
    UPDATE public.fiscal_documents
    SET status = 'cancelled',
        cancellation_protocol = p_protocol_number,
        xml_cancellation = p_xml_content,
        cancelled_at = now(),
        updated_at = now()
    WHERE id = v_doc.id;
  ELSE
    UPDATE public.fiscal_documents
    SET status = p_new_status,
        rejection_code = p_sefaz_code,
        rejection_message = p_sefaz_message,
        updated_at = now()
    WHERE id = v_doc.id;
  END IF;

  INSERT INTO public.fiscal_document_events (
    company_id, document_id, previous_status, new_status, event_type,
    provider_protocol, sefaz_code, sefaz_message, raw_response
  ) VALUES (
    p_company_id, v_doc.id, v_doc.status, p_new_status, p_new_status,
    p_protocol_number, p_sefaz_code, p_sefaz_message, p_raw_response
  );

  RETURN jsonb_build_object('ok', true, 'document_id', v_doc.id, 'status', p_new_status);
END;
$$;

REVOKE ALL ON FUNCTION public.prepare_fiscal_document_tx(uuid, uuid, text, text, uuid, text, text, numeric) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.apply_fiscal_provider_result_tx(uuid, uuid, text, text, text, text, text, text, text, jsonb) FROM PUBLIC, anon;
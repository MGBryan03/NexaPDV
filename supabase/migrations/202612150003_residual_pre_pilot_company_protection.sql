-- Correções residuais pré-piloto (auditoria 15/12/2026) §4.1, §4.2 (banco)
-- e §4.3 — Unidade 1 (banco/segurança).
--
-- §4.1 CRÍTICA: release_channel, offline_authorized, limites offline,
-- módulos parciais/experimentais e licenciamento comercial NÃO podem ser
-- alterados pelo admin/proprietário da própria empresa. Só operação
-- administrativa Nexa autorizada: is_nexa_admin() (superadmin/platform
-- staff), service_role (Edge Functions/backend) ou manutenção direta no
-- banco (postgres/supabase_admin sem sessão de usuário). Nome, endereço,
-- logo, telefone, pix, segmento e módulos-núcleo seguem editáveis pelo
-- proprietário (onboarding/configurações autorizadas).
--
-- §4.2 (parte banco): pertencer ao canal pilot NÃO libera módulo parcial;
-- cada módulo parcial/experimental exige autorização individual registrada
-- em companies.enabled_modules (que só a Nexa concede, §4.1). Fiscal
-- continua negado para todos.
--
-- §4.3 CRÍTICA: purge_company_tx vira mecanismo interno. EXECUTE revogado
-- de service_role e demais serviços comuns; o único caminho operacional é
-- purge_company_preview + purge_company_guarded. A chamada interna só é
-- aceita com o GUC transacional que o guarded liga para a empresa exata
-- (ou manutenção direta postgres/supabase_admin, superusuário do banco,
-- fora do alcance de GRANT — documentado como manutenção, não operação).
-- O preview passa a contar também dependentes sem company_id próprio
-- (sale_items, sale_refund_items, stock_movements, api_rate_limit_buckets),
-- alinhando o total conferido ao total que o expurgo realmente apaga.

-- ============================================================================
-- §4.1 — Quem é operação administrativa Nexa autorizada?
-- session_user distingue manutenção direta (postgres/supabase_admin) do
-- PostgREST (authenticator); e manutenção exige auth.uid() NULL, para uma
-- sessão de usuário comum (mesmo via RPC SECURITY DEFINER) nunca virar
-- manutenção. service_role é reconhecido pelo papel do JWT (auth.role()).
-- ============================================================================
CREATE OR REPLACE FUNCTION public.is_nexa_commercial_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_nexa_admin()
      OR auth.role() = 'service_role'
      OR (session_user IN ('postgres', 'supabase_admin') AND auth.uid() IS NULL);
$$;

COMMENT ON FUNCTION public.is_nexa_commercial_admin() IS
  'Correções pré-piloto 4.1: true só para admin Nexa (superadmin/platform staff), service_role ou manutenção direta no banco sem sessão de usuário. Proprietário/admin da empresa: false.';

REVOKE ALL ON FUNCTION public.is_nexa_commercial_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_nexa_commercial_admin() TO authenticated, service_role;

-- Módulos que o proprietário pode adicionar sozinho a enabled_modules:
-- núcleo homologado + customers/crm e segment_ops/operacoes (defaults de
-- segmento do onboarding, já presentes no default histórico da tabela) +
-- settings/team legados do licenciamento. Todo o resto (parcial comercial,
-- piloto, fiscal, desktop, desconhecido) é concessão individual da Nexa.
CREATE OR REPLACE FUNCTION public.protect_company_commercial_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_added text;
BEGIN
  IF public.is_nexa_commercial_admin() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    -- Empresa nova nasce stable, sem autorização offline e sem módulos
    -- parciais/experimentais, mesmo se o INSERT tentar o contrário.
    NEW.release_channel := 'stable';
    NEW.offline_authorized := false;
    NEW.enabled_modules := coalesce((
      SELECT jsonb_agg(m)
        FROM jsonb_array_elements_text(coalesce(NEW.enabled_modules, '[]'::jsonb)) AS m
       WHERE public.normalize_module_id(m) IN
             ('pdv', 'estoque', 'caixa', 'compras', 'financeiro', 'relatorios',
              'crm', 'operacoes', 'settings', 'team')
    ), '[]'::jsonb);
    RETURN NEW;
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.release_channel IS DISTINCT FROM OLD.release_channel
     OR NEW.offline_authorized IS DISTINCT FROM OLD.offline_authorized
     OR NEW.offline_enabled IS DISTINCT FROM OLD.offline_enabled
     OR NEW.offline_max_hours IS DISTINCT FROM OLD.offline_max_hours
     OR NEW.offline_max_sales IS DISTINCT FROM OLD.offline_max_sales THEN
    RAISE EXCEPTION 'BLOQUEIO (pré-piloto 4.1): canal de lançamento, autorização offline e limites offline são controlados pela administração Nexa e não podem ser alterados pela empresa.'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.enabled_modules IS DISTINCT FROM OLD.enabled_modules THEN
    -- Remover módulo (desabilitar) é permitido; ADICIONAR módulo parcial,
    -- experimental, piloto, fiscal ou desconhecido, não.
    FOR v_added IN
      SELECT public.normalize_module_id(m)
        FROM jsonb_array_elements_text(coalesce(NEW.enabled_modules, '[]'::jsonb)) AS m
       WHERE public.normalize_module_id(m) NOT IN (
         SELECT public.normalize_module_id(o)
           FROM jsonb_array_elements_text(coalesce(OLD.enabled_modules, '[]'::jsonb)) AS o
       )
    LOOP
      IF v_added NOT IN ('pdv', 'estoque', 'caixa', 'compras', 'financeiro',
                         'relatorios', 'crm', 'operacoes', 'settings', 'team') THEN
        RAISE EXCEPTION 'BLOQUEIO (pré-piloto 4.1): o módulo "%" exige autorização individual da administração Nexa; a empresa não pode habilitá-lo sozinha.', v_added
          USING ERRCODE = '42501';
      END IF;
    END LOOP;
  END IF;

  RETURN NEW;
END;
$$;

-- trg_00: roda antes de trg_01_enforce_company_plan_modules (plano), para a
-- recusa de autoautorização ser a primeira e mais clara.
DROP TRIGGER IF EXISTS trg_00_protect_company_commercial_fields ON public.companies;
CREATE TRIGGER trg_00_protect_company_commercial_fields
  BEFORE INSERT OR UPDATE ON public.companies
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_company_commercial_fields();

-- Licenciamento comercial: estende o guard existente da assinatura
-- (status/plano/validade já bloqueados) para trial, desconto, cupom,
-- ciclo, renovação e identificadores do gateway.
CREATE OR REPLACE FUNCTION public.guard_sensitive_subscription_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  -- is_trusted_mutation() sozinho não basta: dentro de RPC SECURITY
  -- DEFINER o current_user é postgres mesmo para usuário comum. Contexto
  -- confiável só conta sem sessão de usuário (webhook/manutenção).
  IF (public.is_trusted_mutation() AND auth.uid() IS NULL)
     OR public.is_nexapdv_superadmin()
     OR public.is_nexa_commercial_admin() THEN
    RETURN NEW;
  END IF;

  IF NEW.company_id IS DISTINCT FROM OLD.company_id
     OR NEW.status IS DISTINCT FROM OLD.status
     OR NEW.plan_code IS DISTINCT FROM OLD.plan_code
     OR NEW.expires_at IS DISTINCT FROM OLD.expires_at
     OR NEW.grace_until IS DISTINCT FROM OLD.grace_until
     OR NEW.trial_ends_at IS DISTINCT FROM OLD.trial_ends_at
     OR NEW.discount_percent IS DISTINCT FROM OLD.discount_percent
     OR NEW.applied_coupon IS DISTINCT FROM OLD.applied_coupon
     OR NEW.billing_cycle IS DISTINCT FROM OLD.billing_cycle
     OR NEW.auto_renew IS DISTINCT FROM OLD.auto_renew
     OR NEW.gateway_customer_id IS DISTINCT FROM OLD.gateway_customer_id
     OR NEW.gateway_subscription_id IS DISTINCT FROM OLD.gateway_subscription_id THEN
    RAISE EXCEPTION 'BLOQUEIO DE SEGURANÇA (37.5/pré-piloto 4.1): Alteração direta de assinatura/plano/licenciamento não permitida; somente a administração Nexa.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

-- ============================================================================
-- §4.2 (banco) — Piloto não libera módulo parcial sem autorização individual.
-- Mesma política do front (resolveFeatureAccess): parcial exige o módulo
-- registrado em enabled_modules; o canal pilot, sozinho, não concede nada.
-- ============================================================================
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

  -- Piloto: canal pilot + autorização individual; offline exige ainda a
  -- autorização offline explícita.
  IF v_id IN ('integracao_experimental', 'offline') THEN
    IF v_channel <> 'pilot' OR NOT (v_id = ANY (v_enabled_norm)) THEN
      RETURN false;
    END IF;
    IF v_id = 'offline' THEN
      RETURN coalesce(v_offline_authorized, false);
    END IF;
    RETURN true;
  END IF;

  -- Parciais: autorização individual registrada é obrigatória em qualquer
  -- canal (pilot NÃO concede). nexa_connect respeita também o plano.
  IF v_id IN ('crm', 'operacoes', 'nexa_connect', 'nexacommerce', 'nexa_payments', 'nexa_admin') THEN
    IF v_id = 'nexa_connect' AND NOT (v_id = ANY (v_plan_modules)) THEN
      RETURN false;
    END IF;
    RETURN v_id = ANY (v_enabled_norm);
  END IF;

  -- Desabilitado, aguardando homologação ou desconhecido: fail-closed.
  RETURN false;
END;
$$;

REVOKE ALL ON FUNCTION public.company_feature_enabled(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.company_feature_enabled(uuid, text)
  TO authenticated, service_role;

-- ============================================================================
-- §4.3 — Expurgo só pelo caminho protegido.
-- ============================================================================

-- Preview completo: dependentes sem company_id próprio + tabelas com
-- company_id/target_company_id (exceto a auditoria de plataforma, que
-- sobrevive) — exatamente o conjunto que purge_company_tx apaga/conta.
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
  v_total_company_id bigint := 0;
  v_n bigint;
  r record;
BEGIN
  IF NOT (session_user IN ('postgres', 'supabase_admin') OR auth.role() = 'service_role') THEN
    RAISE EXCEPTION 'purge_company_preview: apenas manutenção privilegiada.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.companies WHERE id = p_company_id) THEN
    RAISE EXCEPTION 'purge_company_preview: empresa % inexistente.', p_company_id;
  END IF;

  -- Dependentes sem company_id próprio (resolvem a empresa pelo pai).
  IF to_regclass('public.sale_refund_items') IS NOT NULL THEN
    SELECT count(*) INTO v_n
      FROM public.sale_refund_items i
      JOIN public.sale_refunds rf ON rf.id = i.refund_id
     WHERE rf.company_id = p_company_id;
    IF v_n > 0 THEN
      v_counts := v_counts || jsonb_build_object('sale_refund_items', v_n);
      v_total := v_total + v_n;
    END IF;
  END IF;
  IF to_regclass('public.sale_items') IS NOT NULL THEN
    SELECT count(*) INTO v_n
      FROM public.sale_items i
      JOIN public.sales s ON s.id = i.sale_id
     WHERE s.company_id = p_company_id;
    IF v_n > 0 THEN
      v_counts := v_counts || jsonb_build_object('sale_items', v_n);
      v_total := v_total + v_n;
    END IF;
  END IF;
  IF to_regclass('public.stock_movements') IS NOT NULL THEN
    SELECT count(*) INTO v_n
      FROM public.stock_movements m
      JOIN public.products p ON p.id = m.product_id
     WHERE p.company_id = p_company_id;
    IF v_n > 0 THEN
      v_counts := v_counts || jsonb_build_object('stock_movements', v_n);
      v_total := v_total + v_n;
    END IF;
  END IF;
  IF to_regclass('public.api_rate_limit_buckets') IS NOT NULL THEN
    SELECT count(*) INTO v_n
      FROM public.api_rate_limit_buckets b
      JOIN public.api_keys k ON k.id = b.api_key_id
     WHERE k.company_id = p_company_id;
    IF v_n > 0 THEN
      v_counts := v_counts || jsonb_build_object('api_rate_limit_buckets', v_n);
      v_total := v_total + v_n;
    END IF;
  END IF;

  FOR r IN
    SELECT c.table_name, c.column_name
      FROM information_schema.columns c
      JOIN information_schema.tables t
        ON t.table_schema = c.table_schema AND t.table_name = c.table_name
     WHERE c.table_schema = 'public'
       AND c.column_name IN ('company_id', 'target_company_id')
       AND c.table_name <> 'superadmin_audit_logs'
       AND t.table_type = 'BASE TABLE'
     ORDER BY c.table_name
  LOOP
    EXECUTE format('SELECT count(*) FROM public.%I WHERE %I = $1', r.table_name, r.column_name)
      INTO v_n USING p_company_id;
    IF v_n > 0 THEN
      -- Tabela com as duas colunas: soma (mesma contagem do expurgo).
      v_counts := v_counts || jsonb_build_object(
        r.table_name,
        coalesce((v_counts ->> r.table_name)::bigint, 0) + v_n
      );
      v_total := v_total + v_n;
      v_total_company_id := v_total_company_id + v_n;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'company_id', p_company_id,
    'counts', v_counts,
    'total_rows', v_total,
    'total_rows_with_company_id', v_total_company_id,
    'note', 'Conferência prévia (inclui dependentes sem company_id): o expurgo definitivo exige backup protegido, autorização administrativa específica e verificação de retenção (purge_company_guarded, conferindo total_rows). Suspender/encerrar contrato preserva dados e permite exportação.'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.purge_company_preview(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_company_preview(uuid) TO service_role;

-- Guarded: mesmo contrato, mas confere total_rows (com dependentes) e liga
-- o GUC transacional que autoriza a chamada interna ao purge_company_tx.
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
  v_result jsonb;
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
  IF (v_preview ->> 'total_rows')::bigint IS DISTINCT FROM p_confirmed_total THEN
    RAISE EXCEPTION 'purge_company_guarded: total conferido (%) difere do preview atual (%). Refaça a conferência.',
      p_confirmed_total, v_preview ->> 'total_rows';
  END IF;

  -- Autoriza, só nesta transação e só para esta empresa, o mecanismo
  -- interno. Sem este GUC, purge_company_tx recusa chamada de serviço.
  PERFORM set_config('nexa.purge_guarded_company', p_company_id::text, true);
  BEGIN
    v_result := public.purge_company_tx(
      p_company_id,
      p_reason || ' | backup: ' || p_backup_reference || ' | retenção verificada'
    );
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('nexa.purge_guarded_company', '', true);
    RAISE;
  END;
  PERFORM set_config('nexa.purge_guarded_company', '', true);

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.purge_company_guarded(uuid, text, text, boolean, bigint)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_company_guarded(uuid, text, text, boolean, bigint)
  TO service_role;

-- purge_company_tx interno: além de revogar EXECUTE (abaixo), a própria
-- função recusa chamada direta de serviço comum — só aceita o GUC do
-- caminho guardado para a empresa exata, ou manutenção direta no banco
-- (session_user postgres/supabase_admin: superusuário, documentado).
-- Recriada a partir de 202612140005 com apenas esta trava inicial alterada;
-- contagens, auditoria prévia, GUC de DELETE e ordem de exclusão intactos
-- (trigger de estoque e demais guards NÃO são desativados).
CREATE OR REPLACE FUNCTION public.purge_company_tx(
  p_company_id uuid,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_company_name text;
  v_counts jsonb := '{}'::jsonb;
  v_total bigint := 0;
  v_table text;
  v_column text;
  v_count bigint;
  v_remaining text[];
  v_progress boolean;
  v_audit_id uuid;
  v_actor_role text := COALESCE(
    NULLIF(current_setting('request.jwt.claim.role', true), ''),
    session_user::text
  );
BEGIN
  IF session_user NOT IN ('postgres', 'supabase_admin')
     AND COALESCE(current_setting('nexa.purge_guarded_company', true), '')
         IS DISTINCT FROM p_company_id::text THEN
    RAISE EXCEPTION 'Expurgo de empresa somente pelo procedimento protegido (purge_company_preview + purge_company_guarded); chamada direta ao mecanismo interno é recusada.'
      USING ERRCODE = '42501';
  END IF;

  IF p_company_id IS NULL OR COALESCE(btrim(p_reason), '') = '' THEN
    RAISE EXCEPTION 'Expurgo exige company_id e motivo não vazio.';
  END IF;

  SELECT name INTO v_company_name
    FROM public.companies
   WHERE id = p_company_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Empresa % não encontrada para expurgo.', p_company_id
      USING ERRCODE = 'P0002';
  END IF;

  FOR v_table, v_column IN
    SELECT 'sale_refund_items', 'refund_id'
    UNION ALL SELECT 'sale_items', 'sale_id'
    UNION ALL SELECT 'stock_movements', 'product_id'
    UNION ALL SELECT 'api_rate_limit_buckets', 'api_key_id'
  LOOP
    IF to_regclass('public.' || v_table) IS NULL THEN
      CONTINUE;
    END IF;
    IF v_table = 'sale_refund_items' THEN
      SELECT count(*) INTO v_count
        FROM public.sale_refund_items i
        JOIN public.sale_refunds r ON r.id = i.refund_id
       WHERE r.company_id = p_company_id;
    ELSIF v_table = 'sale_items' THEN
      SELECT count(*) INTO v_count
        FROM public.sale_items i
        JOIN public.sales s ON s.id = i.sale_id
       WHERE s.company_id = p_company_id;
    ELSIF v_table = 'stock_movements' THEN
      SELECT count(*) INTO v_count
        FROM public.stock_movements m
        JOIN public.products p ON p.id = m.product_id
       WHERE p.company_id = p_company_id;
    ELSE
      SELECT count(*) INTO v_count
        FROM public.api_rate_limit_buckets b
        JOIN public.api_keys k ON k.id = b.api_key_id
       WHERE k.company_id = p_company_id;
    END IF;
    IF v_count > 0 THEN
      v_counts := v_counts || jsonb_build_object(v_table, v_count);
      v_total := v_total + v_count;
    END IF;
  END LOOP;

  FOR v_table, v_column IN
    SELECT c.table_name, c.column_name
      FROM information_schema.columns c
      JOIN information_schema.tables t
        ON t.table_schema = c.table_schema AND t.table_name = c.table_name
     WHERE c.table_schema = 'public'
       AND t.table_type = 'BASE TABLE'
       AND c.column_name IN ('company_id', 'target_company_id')
       AND c.table_name <> 'superadmin_audit_logs'
     ORDER BY c.table_name
  LOOP
    EXECUTE format('SELECT count(*) FROM public.%I WHERE %I = $1', v_table, v_column)
      INTO v_count USING p_company_id;
    IF v_count > 0 THEN
      v_counts := v_counts || jsonb_build_object(v_table, v_count);
      v_total := v_total + v_count;
    END IF;
  END LOOP;

  INSERT INTO public.superadmin_audit_logs (
    admin_user_id, admin_email, target_company_id, action, justification, metadata
  ) VALUES (
    COALESCE(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid),
    COALESCE(
      NULLIF(auth.jwt() ->> 'email', ''),
      session_user::text || '@nexa.local'
    ),
    p_company_id,
    'company_purge',
    p_reason,
    jsonb_build_object(
      'company_id', p_company_id,
      'company_name', v_company_name,
      'reason', p_reason,
      'actor_session_user', session_user::text,
      'actor_role', v_actor_role,
      'counts_by_table', v_counts,
      'total_rows', v_total,
      'purged_at', now()
    )
  )
  RETURNING id INTO v_audit_id;

  PERFORM set_config('nexa.allow_company_purge', p_company_id::text, true);

  DELETE FROM public.sale_refund_items i
   USING public.sale_refunds r
   WHERE r.id = i.refund_id AND r.company_id = p_company_id;
  DELETE FROM public.sale_items i
   USING public.sales s
   WHERE s.id = i.sale_id AND s.company_id = p_company_id;
  DELETE FROM public.stock_movements m
   USING public.products p
   WHERE p.id = m.product_id AND p.company_id = p_company_id;
  IF to_regclass('public.api_rate_limit_buckets') IS NOT NULL THEN
    DELETE FROM public.api_rate_limit_buckets b
     USING public.api_keys k
     WHERE k.id = b.api_key_id AND k.company_id = p_company_id;
  END IF;

  SELECT array_agg(c.table_name || ':' || c.column_name ORDER BY c.table_name)
    INTO v_remaining
    FROM information_schema.columns c
    JOIN information_schema.tables t
      ON t.table_schema = c.table_schema AND t.table_name = c.table_name
   WHERE c.table_schema = 'public'
     AND t.table_type = 'BASE TABLE'
     AND c.column_name IN ('company_id', 'target_company_id')
     AND c.table_name <> 'superadmin_audit_logs';

  LOOP
    EXIT WHEN v_remaining IS NULL OR cardinality(v_remaining) = 0;
    v_progress := false;
    DECLARE
      v_next text[] := '{}';
      v_item text;
    BEGIN
      FOREACH v_item IN ARRAY v_remaining LOOP
        v_table := split_part(v_item, ':', 1);
        v_column := split_part(v_item, ':', 2);
        BEGIN
          EXECUTE format('DELETE FROM public.%I WHERE %I = $1', v_table, v_column)
            USING p_company_id;
          v_progress := true;
        EXCEPTION WHEN foreign_key_violation OR restrict_violation THEN
          v_next := array_append(v_next, v_item);
        END;
      END LOOP;
      v_remaining := v_next;
    END;
    IF NOT v_progress THEN
      RAISE EXCEPTION 'Expurgo bloqueado por FK circular entre tabelas da empresa %: %',
        p_company_id, v_remaining;
    END IF;
  END LOOP;

  DELETE FROM public.companies WHERE id = p_company_id;

  PERFORM set_config('nexa.allow_company_purge', '', true);

  RETURN jsonb_build_object(
    'ok', true,
    'company_id', p_company_id,
    'company_name', v_company_name,
    'audit_log_id', v_audit_id,
    'counts_by_table', v_counts,
    'total_rows', v_total
  );
END;
$$;

COMMENT ON FUNCTION public.purge_company_tx(uuid, text) IS
  'Mecanismo INTERNO de expurgo (pré-piloto 4.3): sem EXECUTE para service_role/serviços comuns; caminho operacional único é purge_company_preview + purge_company_guarded (GUC transacional da empresa exata). Manutenção direta postgres/supabase_admin documentada. Registra em superadmin_audit_logs antes de apagar; não remove auth.users.';

-- O ponto central do §4.3: nenhum serviço comum chama o mecanismo direto.
-- O guarded (SECURITY DEFINER, dono postgres) continua chamando internamente.
REVOKE ALL ON FUNCTION public.purge_company_tx(uuid, text)
  FROM PUBLIC, anon, authenticated, service_role;

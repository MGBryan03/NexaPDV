-- ============================================================================
-- Migration 71 — Matriz QA backend (4 planos x 5 cargos + superadmin):
-- furos demonstrados por escrita/leitura direta via PostgREST/RPC que a
-- tela escondia mas o banco permitia. Fecha sem quebrar o fluxo legítimo
-- do front (chamadores verificados um a um):
--  C1 gerente virava proprietário (company_roles/company_invites direto);
--  C2 blind_closing desligável por UPDATE direto em cash_sessions;
--  A1 indicadores/DRE/fluxo sem gate de plano e custo p/ Caixa (close_cash);
--  A2 tenant_manage_cash_registers FOR ALL + seed de 2 terminais sem cargo;
--  A3 compras por OR de permissões (gerente/estoquista gerando payable);
--  A4/M1 escrita direta can_sell em saldos/ledgers/pagamentos/estoque/fiscal;
--  M3 integrações editáveis pós-downgrade, outbox entregando sem plano,
--     segredos legíveis (config/key_hash);
--  M5 allocate_next_receipt_number p/ qualquer membro; seed de taxas;
--  residual leitura: sale_payments/cash_movements/cash_sessions por
--     operador/gerencial; sales/products.cost documentado no fim.
-- Padrões reusados: is_trusted_mutation() (RPC SECURITY DEFINER/service),
-- assert_plan_subfeature/company_feature_enabled_mode (plano do card),
-- has_company_permission (matriz do cargo; proprietário/superadmin total
-- dentro do plano contratado).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 0. Helpers
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._qa71_patch(
  _fn regprocedure, _old text, _new text)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  _def text := replace(pg_get_functiondef(_fn), E'\r\n', E'\n');
BEGIN
  IF position(_old IN _def) = 0 THEN
    RAISE EXCEPTION 'QA71: trecho não encontrado em % — migration abortada.', _fn;
  END IF;
  EXECUTE replace(_def, _old, _new);
END;
$$;
REVOKE ALL ON FUNCTION public._qa71_patch(regprocedure, text, text)
  FROM PUBLIC, anon, authenticated;

-- Slug efetivo do ator (cargo vinculado ou slug legado do perfil).
CREATE OR REPLACE FUNCTION public.actor_role_slug()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN lower(coalesce(up.role, '')) IN ('admin', 'proprietario', 'owner')
      THEN 'proprietario'
    ELSE lower(coalesce(cr.slug, up.role, ''))
  END
  FROM public.user_profiles up
  LEFT JOIN public.company_roles cr
    ON cr.company_id = up.company_id
   AND (cr.id = up.role_id
        OR (up.role_id IS NULL AND lower(cr.slug) = lower(coalesce(up.role, ''))))
  WHERE up.id = auth.uid()
    AND lower(coalesce(up.status, 'pendente')) = 'ativo'
  LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.actor_role_slug() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.actor_role_slug() TO authenticated, service_role;

-- Modo de gestão de equipe do ator: all (proprietário/superadmin),
-- limited (gerente/customizado) ou none.
CREATE OR REPLACE FUNCTION public.actor_manage_users_mode()
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _mode text;
BEGIN
  IF public.is_nexa_superadmin_actor()
     OR public.actor_role_slug() = 'proprietario' THEN
    RETURN 'all';
  END IF;
  SELECT lower(coalesce(cr.manage_users_mode, 'none')) INTO _mode
  FROM public.user_profiles up
  JOIN public.company_roles cr
    ON cr.company_id = up.company_id
   AND (cr.id = up.role_id
        OR (up.role_id IS NULL AND lower(cr.slug) = lower(coalesce(up.role, ''))))
  WHERE up.id = auth.uid()
    AND lower(coalesce(up.status, 'pendente')) = 'ativo'
  LIMIT 1;
  RETURN coalesce(_mode, 'none');
END;
$$;
REVOKE ALL ON FUNCTION public.actor_manage_users_mode() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.actor_manage_users_mode()
  TO authenticated, service_role;


-- Flag do cargo ignorando licença operacional: leitura preservada e
-- reconciliação offline legítima (licença suspensa) não podem depender
-- de has_company_permission, que retorna false fora de operação.
-- Escrita nova continua barrada pelas policies/RPCs operacionais.
CREATE OR REPLACE FUNCTION public.qa71_actor_flag(_perm text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _role public.company_roles%ROWTYPE;
BEGIN
  IF public.is_nexa_superadmin_actor()
     OR public.actor_role_slug() = 'proprietario' THEN
    RETURN true;
  END IF;
  SELECT cr.* INTO _role
  FROM public.user_profiles up
  JOIN public.company_roles cr
    ON cr.company_id = up.company_id
   AND (cr.id = up.role_id
        OR (up.role_id IS NULL AND lower(cr.slug) = lower(coalesce(up.role, ''))))
  WHERE up.id = auth.uid()
    AND lower(coalesce(up.status, 'pendente')) = 'ativo'
  LIMIT 1;
  IF NOT FOUND THEN RETURN false; END IF;
  RETURN CASE _perm
    WHEN 'can_sell' THEN _role.can_sell
    WHEN 'can_view_costs' THEN _role.can_view_costs
    WHEN 'can_view_profits' THEN _role.can_view_profits
    WHEN 'can_configure_company' THEN _role.can_configure_company
    WHEN 'can_pay_suppliers' THEN _role.can_pay_suppliers
    WHEN 'can_move_stock' THEN _role.can_move_stock OR _role.can_perform_inventory
    WHEN 'can_manage_products' THEN _role.can_manage_products
    WHEN 'close_cash' THEN lower(coalesce(_role.close_cash_mode, 'none'))
                             IN ('own', 'any', 'all', 'full')
    ELSE false
  END;
END;
$$;
REVOKE ALL ON FUNCTION public.qa71_actor_flag(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.qa71_actor_flag(text)
  TO authenticated, service_role;

-- Quem pode ver custo/lucro (close_cash NÃO entra: Caixa fecha o próprio
-- caixa, não vê CMV/lucro).
CREATE OR REPLACE FUNCTION public.qa71_can_view_cost()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_nexa_superadmin_actor()
      OR public.actor_role_slug() = 'proprietario'
      OR EXISTS (
        SELECT 1
        FROM public.user_profiles up
        JOIN public.company_roles cr
          ON cr.company_id = up.company_id
         AND (cr.id = up.role_id
              OR (up.role_id IS NULL
                  AND lower(cr.slug) = lower(coalesce(up.role, ''))))
        WHERE up.id = auth.uid()
          AND lower(coalesce(up.status, 'pendente')) = 'ativo'
          AND (cr.can_view_profits OR cr.can_view_costs
               OR cr.can_configure_company)
      );
$$;
REVOKE ALL ON FUNCTION public.qa71_can_view_cost() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.qa71_can_view_cost()
  TO authenticated, service_role;

-- Leitura gerencial ampla (relatórios/financeiro): proprietário, gerente
-- (lucros/configurar conforme matriz), financeiro (lucros).
CREATE OR REPLACE FUNCTION public.qa71_managerial_read()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.qa71_can_view_cost()
      OR public.cash_close_mode() = 'any';
$$;
REVOKE ALL ON FUNCTION public.qa71_managerial_read() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.qa71_managerial_read()
  TO authenticated, service_role;

-- Acesso a relatórios/dashboard: plano (relatorios = Pro+) E cargo que a
-- tela já aceitava (vendas, custos/lucros, configurar, fechar caixa).
CREATE OR REPLACE FUNCTION public.qa71_reports_access(_company_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT _company_id IS NOT NULL
     AND _company_id = public.current_company_id()
     AND public.company_feature_enabled_mode(_company_id, 'relatorios', 'read')
     AND (public.qa71_actor_flag('can_sell')
          OR public.qa71_can_view_cost()
          OR public.qa71_actor_flag('close_cash'));
$$;
REVOKE ALL ON FUNCTION public.qa71_reports_access(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.qa71_reports_access(uuid)
  TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- C1. company_roles/company_invites: escrita direta não escala privilégio.
-- Front escreve só via RPC (upsert_company_role/invite_company_member/
-- update_company_member); direto só resta cancelar convite (status).
-- Trigger vale também p/ RPC: slug/empresa/sistema imutáveis, sem slug
-- reservado novo, cargo de sistema não apaga, convite limitado ao ator.
-- Provisionamento interno (seed/provision, GUC nexa.provisioning_roles)
-- e superadmin Nexa seguem livres p/ semear os 5 cargos canônicos.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_company_role_escalation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _reserved constant text[] :=
    ARRAY['proprietario', 'owner', 'admin', 'gerente', 'caixa',
          'estoquista', 'financeiro'];
  _provisioning boolean :=
    coalesce(current_setting('nexa.provisioning_roles', true), '')
      = coalesce(NEW.company_id, OLD.company_id)::text;
BEGIN
  IF public.is_nexa_superadmin_actor() OR _provisioning
     OR auth.role() = 'service_role'
     OR (session_user IN ('postgres', 'supabase_admin')
         AND auth.uid() IS NULL
         AND coalesce(auth.role(), '') NOT IN ('service_role', 'authenticated', 'anon')) THEN
    RETURN coalesce(NEW, OLD);
  END IF;

  IF TG_OP = 'INSERT' THEN
    -- Cargo novo nunca nasce de sistema nem com slug reservado (o slug
    -- 'proprietario' é o que concede matriz total em has_company_permission).
    IF coalesce(NEW.is_system, false)
       OR lower(coalesce(NEW.slug, '')) = ANY (_reserved) THEN
      RAISE EXCEPTION 'Cargo de sistema/reservado não pode ser criado manualmente.'
        USING ERRCODE = '42501';
    END IF;
    -- Só proprietário (RPC upsert_company_role) cria cargo; gerente
    -- limited não cria cargo todo-poderoso nem cargo nenhum.
    IF public.actor_manage_users_mode() <> 'all' THEN
      RAISE EXCEPTION 'Apenas o proprietário pode criar ou editar cargos.'
        USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.company_id IS DISTINCT FROM OLD.company_id
       OR lower(coalesce(NEW.slug, '')) IS DISTINCT FROM lower(coalesce(OLD.slug, ''))
       OR coalesce(NEW.is_system, false) IS DISTINCT FROM coalesce(OLD.is_system, false) THEN
      RAISE EXCEPTION 'Slug, empresa e marca de sistema do cargo são imutáveis.'
        USING ERRCODE = '42501';
    END IF;
    -- Editar matriz/nome: só proprietário, conforme plano (trigger
    -- permissoes_avancadas Pro+ continua valendo p/ matriz personalizada).
    IF public.actor_manage_users_mode() <> 'all' THEN
      RAISE EXCEPTION 'Apenas o proprietário pode criar ou editar cargos.'
        USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  -- DELETE: cargo de sistema nunca apaga pela empresa; personalizado só
  -- o proprietário apaga.
  IF coalesce(OLD.is_system, false) THEN
    RAISE EXCEPTION 'Cargo de sistema não pode ser excluído.'
      USING ERRCODE = '42501';
  END IF;
  IF public.actor_manage_users_mode() <> 'all' THEN
    RAISE EXCEPTION 'Apenas o proprietário pode excluir cargos.'
      USING ERRCODE = '42501';
  END IF;
  RETURN OLD;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_company_role_escalation()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_company_role_escalation ON public.company_roles;
CREATE TRIGGER trg_guard_company_role_escalation
  BEFORE INSERT OR UPDATE OR DELETE ON public.company_roles
  FOR EACH ROW EXECUTE FUNCTION public.guard_company_role_escalation();

CREATE OR REPLACE FUNCTION public.guard_company_invite_escalation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _mode text := public.actor_manage_users_mode();
  _target_slug text;
  _target_company uuid;
  _target_system boolean;
BEGIN
  IF public.is_nexa_superadmin_actor()
     OR auth.role() = 'service_role'
     OR (session_user IN ('postgres', 'supabase_admin')
         AND auth.uid() IS NULL
         AND coalesce(auth.role(), '') NOT IN ('service_role', 'authenticated', 'anon')) THEN
    RETURN coalesce(NEW, OLD);
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF _mode = 'none' THEN
      RAISE EXCEPTION 'Sem permissão para gerenciar convites.'
        USING ERRCODE = '42501';
    END IF;
    RETURN OLD;
  END IF;

  IF NEW.company_id IS DISTINCT FROM public.current_company_id() THEN
    RAISE EXCEPTION 'Convite fora da empresa do operador.'
      USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'UPDATE'
     AND NEW.company_id IS DISTINCT FROM OLD.company_id THEN
    RAISE EXCEPTION 'Empresa do convite é imutável.' USING ERRCODE = '42501';
  END IF;
  IF _mode = 'none' THEN
    RAISE EXCEPTION 'Sem permissão para convidar usuários.'
      USING ERRCODE = '42501';
  END IF;

  SELECT lower(cr.slug), cr.company_id, cr.is_system
    INTO _target_slug, _target_company, _target_system
  FROM public.company_roles cr WHERE cr.id = NEW.role_id;
  IF _target_slug IS NULL OR _target_company IS DISTINCT FROM NEW.company_id THEN
    RAISE EXCEPTION 'Cargo do convite inválido nesta empresa.'
      USING ERRCODE = '42501';
  END IF;
  -- Gerente limited convida só operadores (mesma regra da RPC, agora
  -- também no INSERT/UPDATE direto e em cargo personalizado com
  -- manage_users all/limited, que viraria escalação indireta).
  IF _mode = 'limited' AND (
       _target_slug IN ('proprietario', 'owner', 'admin', 'gerente')
       OR EXISTS (SELECT 1 FROM public.company_roles cr
                  WHERE cr.id = NEW.role_id
                    AND lower(coalesce(cr.manage_users_mode, 'none')) <> 'none')) THEN
    RAISE EXCEPTION 'Gerentes só podem convidar operadores.'
      USING ERRCODE = '42501';
  END IF;
  -- invited_by é o próprio ator (sem forjar autoria do convite).
  IF TG_OP = 'INSERT' AND NEW.invited_by IS NOT NULL
     AND NEW.invited_by IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'invited_by deve ser o próprio operador.'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_company_invite_escalation()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_company_invite_escalation ON public.company_invites;
CREATE TRIGGER trg_guard_company_invite_escalation
  BEFORE INSERT OR UPDATE OR DELETE ON public.company_invites
  FOR EACH ROW EXECUTE FUNCTION public.guard_company_invite_escalation();

-- Policies: leitura conforme manage_users; escrita direta de cargos sai
-- (só RPC SECURITY DEFINER, que o trigger acima ainda limita); convite
-- direto só p/ cancelar (status) por quem gerencia equipe — criar/trocar
-- cargo do convite é pela RPC invite_company_member.
DROP POLICY IF EXISTS "company_roles_insert" ON public.company_roles;
DROP POLICY IF EXISTS "company_roles_update" ON public.company_roles;
DROP POLICY IF EXISTS "company_roles_delete" ON public.company_roles;
REVOKE INSERT, UPDATE, DELETE ON public.company_roles FROM authenticated, anon;

DROP POLICY IF EXISTS "company_invites_insert" ON public.company_invites;
DROP POLICY IF EXISTS "company_invites_delete" ON public.company_invites;
REVOKE INSERT, DELETE ON public.company_invites FROM authenticated, anon;
DROP POLICY IF EXISTS "company_invites_update" ON public.company_invites;
CREATE POLICY "company_invites_update" ON public.company_invites
  FOR UPDATE TO authenticated
  USING (company_id = public.current_company_id()
         AND public.has_company_permission('manage_users'))
  WITH CHECK (company_id = public.current_company_id()
              AND public.has_company_permission('manage_users')
              AND status IN ('pendente', 'cancelado'));


-- invite_company_member usava ON CONFLICT (company_id, email, status)
-- sem unique correspondente nas migrations (drift dev x migrations):
-- upsert manual equivalente, sem depender de índice inexistente.
SELECT public._qa71_patch(
  'public.invite_company_member(text, text, uuid)',
  $old$  INSERT INTO public.company_invites (company_id, email, full_name, role_id, invited_by, status)
  VALUES (_comp, lower(trim(_email)), trim(_full_name), _role_id, _uid, 'pendente')
  ON CONFLICT (company_id, email, status) DO UPDATE
    SET full_name = EXCLUDED.full_name, role_id = EXCLUDED.role_id, created_at = now()
  RETURNING id INTO _invite_id;$old$,
  $new$  SELECT id INTO _invite_id FROM public.company_invites
  WHERE company_id = _comp AND email = lower(trim(_email))
    AND status = 'pendente'
  ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
  IF _invite_id IS NOT NULL THEN
    UPDATE public.company_invites
    SET full_name = trim(_full_name), role_id = _role_id, created_at = now()
    WHERE id = _invite_id;
  ELSE
    INSERT INTO public.company_invites (company_id, email, full_name, role_id, invited_by, status)
    VALUES (_comp, lower(trim(_email)), trim(_full_name), _role_id, _uid, 'pendente')
    RETURNING id INTO _invite_id;
  END IF;$new$);

-- ----------------------------------------------------------------------------
-- C2 + residual cash_sessions: sem UPDATE/INSERT direto (abrir/fechar/
-- movimentar/revisar são RPCs); leitura: próprio operador ou gerencial
-- (close any / lucros). Front caixa lista sessões p/ todos os cargos com
-- can_sell — Caixa passa a ver só as próprias (histórico alheio é
-- gerencial); gerente/proprietário/financeiro seguem vendo todas.
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "cash_sessions_insert" ON public.cash_sessions;
DROP POLICY IF EXISTS "cash_sessions_update" ON public.cash_sessions;
REVOKE INSERT, UPDATE, DELETE ON public.cash_sessions FROM authenticated, anon;
DROP POLICY IF EXISTS "cash_sessions_select" ON public.cash_sessions;
CREATE POLICY "cash_sessions_select" ON public.cash_sessions
  FOR SELECT TO authenticated
  USING (company_id = public.current_company_id()
         AND (user_id = auth.uid() OR public.qa71_managerial_read()));

-- Defesa em profundidade p/ qualquer caminho não-RPC que reste: campos
-- estruturais da sessão não mudam fora de fluxo confiável.
CREATE OR REPLACE FUNCTION public.guard_cash_session_structural()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF public.is_trusted_mutation() OR public.is_nexa_superadmin_actor() THEN
    RETURN NEW;
  END IF;
  IF NEW.company_id IS DISTINCT FROM OLD.company_id
     OR NEW.user_id IS DISTINCT FROM OLD.user_id
     OR coalesce(NEW.blind_closing, false) IS DISTINCT FROM coalesce(OLD.blind_closing, false)
     OR NEW.register_id IS DISTINCT FROM OLD.register_id
     OR NEW.terminal_name IS DISTINCT FROM OLD.terminal_name
     OR NEW.opening_amount IS DISTINCT FROM OLD.opening_amount
     OR NEW.status IS DISTINCT FROM OLD.status
     OR NEW.expected_amount IS DISTINCT FROM OLD.expected_amount
     OR NEW.counted_amount IS DISTINCT FROM OLD.counted_amount
     OR NEW.difference_amount IS DISTINCT FROM OLD.difference_amount THEN
    RAISE EXCEPTION 'Sessão de caixa só muda pelas RPCs de caixa (abertura/fechamento/movimento).'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_cash_session_structural()
  FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_guard_cash_session_structural ON public.cash_sessions;
CREATE TRIGGER trg_guard_cash_session_structural
  BEFORE UPDATE ON public.cash_sessions
  FOR EACH ROW EXECUTE FUNCTION public.guard_cash_session_structural();

-- cash_movements: leitura por operador da sessão ou gerencial; escrita
-- só RPC register_cash_movement_tx (front não insere direto).
DROP POLICY IF EXISTS "cash_movements_insert" ON public.cash_movements;
REVOKE INSERT, UPDATE, DELETE ON public.cash_movements FROM authenticated, anon;
DROP POLICY IF EXISTS "cash_movements_select" ON public.cash_movements;
CREATE POLICY "cash_movements_select" ON public.cash_movements
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.cash_sessions cs
                 WHERE cs.id = cash_movements.session_id
                   AND cs.company_id = public.current_company_id()
                   AND (cs.user_id = auth.uid()
                        OR public.qa71_managerial_read())));

-- ----------------------------------------------------------------------------
-- A1. Indicadores/dashboard: gate de plano (relatorios Pro+) + cargo;
-- custo/lucro só can_view_profits/can_view_costs/can_configure_company
-- (close_cash fora: Caixa não vê CMV/lucro). commercial_indicators_json
-- deixa de ser chamável direto (era bypass dos gates acima).
-- ----------------------------------------------------------------------------
-- SECURITY DEFINER: commercial_indicators_json sai do alcance direto do
-- authenticated; empresa continua pinada em auth_company_id() e os
-- gates de plano/cargo/custo são validados aqui antes de agregar.
CREATE OR REPLACE FUNCTION public.get_commercial_indicators(_from date, _to date)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  _comp uuid := public.auth_company_id();
BEGIN
  IF auth.uid() IS NULL OR _comp IS NULL THEN
    RAISE EXCEPTION 'Empresa não identificada.';
  END IF;
  IF NOT public.company_feature_enabled_mode(_comp, 'relatorios', 'read') THEN
    RAISE EXCEPTION 'Relatórios/dashboard não incluídos no plano contratado (Pro+).'
      USING ERRCODE = '42501';
  END IF;
  IF NOT (public.qa71_can_view_cost()
          OR public.qa71_actor_flag('close_cash')
          OR public.qa71_actor_flag('can_sell')) THEN
    RAISE EXCEPTION 'Sem permissão para relatórios comerciais.'
      USING ERRCODE = '42501';
  END IF;
  RETURN public.commercial_indicators_json(
    _comp, _from, _to, public.qa71_can_view_cost());
END;
$function$;
REVOKE ALL ON FUNCTION public.get_commercial_indicators(date, date)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_commercial_indicators(date, date)
  TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.commercial_indicators_json(uuid, date, date, boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.commercial_indicators_json(uuid, date, date, boolean)
  TO service_role;

-- DRE/fluxo e demais RPCs financeiras: financeiro é Business+ (card).
-- financial_actor_company é o funil de todas elas (banco, títulos,
-- conciliação, DRE, fluxo); gate de plano aqui fecha Essencial/Pro sem
-- tocar cada RPC. Leitura histórica pós-downgrade: módulo fora do plano
-- não lê (mesma regra dos demais módulos); dados preservados.
SELECT public._qa71_patch(
  'public.financial_actor_company(text[])',
  $old$  IF auth.uid() IS NULL OR _comp IS NULL THEN
    RAISE EXCEPTION 'Empresa não identificada.';
  END IF;$old$,
  $new$  IF auth.uid() IS NULL OR _comp IS NULL THEN
    RAISE EXCEPTION 'Empresa não identificada.';
  END IF;
  IF NOT public.company_feature_enabled_mode(_comp, 'financeiro', 'read') THEN
    RAISE EXCEPTION 'Gestão financeira não incluída no plano contratado (Business+).'
      USING ERRCODE = '42501';
  END IF;$new$);

-- Views oficiais: viram security-definer com filtro explícito de empresa
-- + plano/cargo e custo mascarado sem permissão de custo. A definição
-- original é preservada renomeada e sem grant p/ authenticated (só o
-- wrapper e service_role leem). Chamadores: relatórios (Pro+, custo
-- mascarado na tela p/ Caixa), CRM (Business+, sem custo na listagem) e
-- commercial_indicators_json via get_commercial_indicators (gate acima;
-- a view revalida o mesmo acesso do chamador).
DO $$
BEGIN
  IF to_regclass('public.vw_commercial_sale_facts_qa71_raw') IS NULL THEN
    ALTER VIEW public.vw_commercial_sale_facts
      RENAME TO vw_commercial_sale_facts_qa71_raw;
  END IF;
  IF to_regclass('public.vw_inventory_valuation_qa71_raw') IS NULL THEN
    ALTER VIEW public.vw_inventory_valuation
      RENAME TO vw_inventory_valuation_qa71_raw;
  END IF;
END $$;
REVOKE ALL ON public.vw_commercial_sale_facts_qa71_raw
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.vw_inventory_valuation_qa71_raw
  FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.vw_commercial_sale_facts_qa71_raw TO service_role;
GRANT SELECT ON public.vw_inventory_valuation_qa71_raw TO service_role;

CREATE OR REPLACE VIEW public.vw_commercial_sale_facts AS
SELECT
  f.company_id, f.channel, f.sale_id, f.order_id, f.reference_number,
  f.occurred_at, f.competence_date, f.customer_name, f.customer_phone,
  f.operator_id, f.status, f.is_cancelled, f.counts_in_sales_count,
  f.gross_amount, f.discount_amount, f.total_amount, f.refunds_amount,
  f.net_amount,
  CASE WHEN (SELECT public.qa71_can_view_cost()) THEN f.cmv_known_cost END
    AS cmv_known_cost,
  CASE WHEN (SELECT public.qa71_can_view_cost()) THEN f.cmv_estimated_amount END
    AS cmv_estimated_amount,
  f.has_estimated_cost, f.primary_payment_method
FROM public.vw_commercial_sale_facts_qa71_raw f
WHERE f.company_id = public.current_company_id()
  AND (SELECT public.qa71_reports_access(public.current_company_id()));
REVOKE ALL ON public.vw_commercial_sale_facts FROM PUBLIC, anon;
GRANT SELECT ON public.vw_commercial_sale_facts TO authenticated, service_role;

CREATE OR REPLACE VIEW public.vw_inventory_valuation AS
SELECT
  v.company_id, v.product_id, v.name, v.sku, v.category, v.active,
  v.physical_stock, v.reserved_stock, v.damaged_stock, v.available_stock,
  v.in_transit_stock, v.min_stock,
  CASE WHEN (SELECT public.qa71_can_view_cost()) THEN v.cost END AS cost,
  v.price,
  CASE WHEN (SELECT public.qa71_can_view_cost()) THEN v.stock_value_cost END
    AS stock_value_cost,
  CASE WHEN (SELECT public.qa71_can_view_cost()) THEN v.available_value_cost END
    AS available_value_cost,
  v.available_value_price
FROM public.vw_inventory_valuation_qa71_raw v
WHERE v.company_id = public.current_company_id()
  AND (SELECT public.qa71_reports_access(public.current_company_id()));
REVOKE ALL ON public.vw_inventory_valuation FROM PUBLIC, anon;
GRANT SELECT ON public.vw_inventory_valuation TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- A2. Terminais: tenant_manage_cash_registers (FOR ALL company-wide)
-- sobrepunha o granular. Gerenciar = can_configure_company (proprietário/
-- customizado); leitura = quem opera caixa (can_sell/close_cash/configurar)
-- — front caixa lista terminais p/ abrir sessão. get_company_cash_registers
-- não semeia mais p/ qualquer cargo nem estoura o limite do plano:
-- seed só de quem configura, respeitando max_registers (Essencial=1).
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "tenant_manage_cash_registers" ON public.cash_registers;
DROP POLICY IF EXISTS "tenant_select_cash_registers" ON public.cash_registers;
DROP POLICY IF EXISTS "cash_registers_select" ON public.cash_registers;
CREATE POLICY "cash_registers_select" ON public.cash_registers
  FOR SELECT TO authenticated
  USING (company_id = public.current_company_id()
         AND (public.has_company_permission('can_sell')
              OR public.has_company_permission('close_cash')
              OR public.has_company_permission('can_configure_company')));
DROP POLICY IF EXISTS "cash_registers_insert" ON public.cash_registers;
CREATE POLICY "cash_registers_insert" ON public.cash_registers
  FOR INSERT TO authenticated
  WITH CHECK (company_id = public.current_company_id()
              AND public.has_company_permission('can_configure_company'));
DROP POLICY IF EXISTS "cash_registers_update" ON public.cash_registers;
CREATE POLICY "cash_registers_update" ON public.cash_registers
  FOR UPDATE TO authenticated
  USING (company_id = public.current_company_id()
         AND public.has_company_permission('can_configure_company'))
  WITH CHECK (company_id = public.current_company_id()
              AND public.has_company_permission('can_configure_company'));
DROP POLICY IF EXISTS "cash_registers_delete" ON public.cash_registers;
CREATE POLICY "cash_registers_delete" ON public.cash_registers
  FOR DELETE TO authenticated
  USING (company_id = public.current_company_id()
         AND public.has_company_permission('can_configure_company'));

CREATE OR REPLACE FUNCTION public.get_company_cash_registers()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _comp uuid := public.auth_company_id();
  _res jsonb;
  _max integer;
  _current integer;
BEGIN
  IF _comp IS NULL THEN RAISE EXCEPTION 'Empresa não identificada.'; END IF;
  IF NOT (public.qa71_actor_flag('can_sell')
          OR public.qa71_actor_flag('close_cash')
          OR public.qa71_actor_flag('can_configure_company')) THEN
    RAISE EXCEPTION 'Sem permissão para listar terminais de caixa.'
      USING ERRCODE = '42501';
  END IF;

  -- Seed de onboarding só por quem configura e até o limite do plano
  -- (trigger enforce_plan_register_limit continua como trava final).
  IF public.has_company_permission('can_configure_company') THEN
    _max := coalesce(
      (public.get_company_license_state(_comp) -> 'limits' ->> 'max_registers')::integer, 1);
    SELECT count(*)::int INTO _current
    FROM public.cash_registers
    WHERE company_id = _comp AND active = true;
    IF _current < _max THEN
      INSERT INTO public.cash_registers (company_id, name, terminal_code)
      SELECT _comp, v.name, v.code
      FROM (VALUES ('Caixa 01 — Principal', 'PDV-01'),
                   ('Caixa 02 — Balcão', 'PDV-02')) AS v(name, code)
      WHERE NOT EXISTS (SELECT 1 FROM public.cash_registers cr
                        WHERE cr.company_id = _comp
                          AND cr.terminal_code = v.code)
      LIMIT (_max - _current);
    END IF;
  END IF;

  SELECT COALESCE(jsonb_agg(to_jsonb(cr) ORDER BY cr.terminal_code), '[]'::jsonb)
  INTO _res
  FROM public.cash_registers cr
  WHERE cr.company_id = _comp AND cr.active = true;

  RETURN _res;
END;
$$;
REVOKE ALL ON FUNCTION public.get_company_cash_registers() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_company_cash_registers()
  TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- A3. Compras: criar/aprovar/cancelar exige can_manage_suppliers (só
-- proprietário na matriz canônica; gerente/estoquista têm
-- can_manage_products/can_move_stock e NÃO gerenciam fornecedores).
-- Recebimento físico: can_move_stock ou can_manage_suppliers; a conta a
-- pagar só nasce se o ator também pode pagar/gerenciar fornecedores —
-- senão fica pendente de confirmação do financeiro (RPC nova abaixo),
-- sem perder a obrigação (purchase_receipts guarda o total recebido).
-- Devolução: física can_move_stock; crédito em payable só com
-- can_pay_suppliers/can_manage_suppliers (senão unapplied_credit).
-- Plano compras (Business+) já é gate de INSERT em purchase_orders/
-- suppliers/supplier_payables; purchasing_actor_company_id ganha o gate
-- de plano p/ aprovar/cancelar/receber/devolver pós-downgrade.
-- ----------------------------------------------------------------------------
SELECT public._qa71_patch(
  'public.purchasing_actor_company_id(text[])',
  $old$  FOREACH v_perm IN ARRAY p_permissions LOOP
    IF public.has_company_permission(v_perm) THEN
      RETURN v_company_id;
    END IF;
  END LOOP;$old$,
  $new$  IF NOT public.company_feature_enabled_mode(v_company_id, 'compras', 'read') THEN
    RAISE EXCEPTION 'Gestão de compras não incluída no plano contratado (Business+).'
      USING ERRCODE = '42501';
  END IF;

  FOREACH v_perm IN ARRAY p_permissions LOOP
    IF public.has_company_permission(v_perm) THEN
      RETURN v_company_id;
    END IF;
  END LOOP;$new$);

SELECT public._qa71_patch(
  'public.create_purchase_order_tx(text, jsonb, uuid, text, text, date, text)',
  $old$  v_company_id := public.purchasing_actor_company_id(
    ARRAY['can_manage_suppliers', 'can_manage_products', 'can_move_stock']
  );$old$,
  $new$  v_company_id := public.purchasing_actor_company_id(
    ARRAY['can_manage_suppliers']
  );$new$);

SELECT public._qa71_patch(
  'public.approve_purchase_order_tx(uuid)',
  $old$  v_company_id := public.purchasing_actor_company_id(
    ARRAY['can_manage_suppliers', 'can_manage_products']
  );$old$,
  $new$  v_company_id := public.purchasing_actor_company_id(
    ARRAY['can_manage_suppliers']
  );$new$);

SELECT public._qa71_patch(
  'public.cancel_purchase_order_tx(uuid, text)',
  $old$  v_company_id := public.purchasing_actor_company_id(
    ARRAY['can_manage_suppliers', 'can_manage_products']
  );$old$,
  $new$  v_company_id := public.purchasing_actor_company_id(
    ARRAY['can_manage_suppliers']
  );$new$);

SELECT public._qa71_patch(
  'public.receive_purchase_order_tx(uuid, text, jsonb, text, text, date, text)',
  $old$  v_company_id := public.purchasing_actor_company_id(
    ARRAY['can_move_stock', 'can_manage_suppliers', 'can_manage_products']
  );$old$,
  $new$  v_company_id := public.purchasing_actor_company_id(
    ARRAY['can_move_stock', 'can_manage_suppliers']
  );$new$);

-- Payable do recebimento só com autoridade financeira/fornecedor.
SELECT public._qa71_patch(
  'public.receive_purchase_order_tx(uuid, text, jsonb, text, text, date, text)',
  $old$  -- Obrigação pelo valor efetivamente recebido (sem opção de omitir).
  IF v_total_received > 0 THEN$old$,
  $new$  -- Obrigação pelo valor efetivamente recebido. Recebimento físico por
  -- estoquista (can_move_stock sem can_pay_suppliers/can_manage_suppliers)
  -- não gera payable: o financeiro confirma depois via
  -- confirm_purchase_receipt_payable (obrigação fica no receipt).
  IF v_total_received > 0
     AND (public.has_company_permission('can_pay_suppliers')
          OR public.has_company_permission('can_manage_suppliers')) THEN$new$);

SELECT public._qa71_patch(
  'public.register_purchase_return_tx(uuid, uuid, numeric, text, text)',
  $old$  v_company_id := public.purchasing_actor_company_id(
    ARRAY['can_move_stock', 'can_manage_suppliers', 'can_manage_products']
  );$old$,
  $new$  v_company_id := public.purchasing_actor_company_id(
    ARRAY['can_move_stock', 'can_manage_suppliers']
  );$new$);

-- Confirmação financeira do payable pendente de recebimento físico.
CREATE OR REPLACE FUNCTION public.confirm_purchase_receipt_payable(
  p_receipt_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  _comp uuid := public.purchasing_actor_company_id(
    ARRAY['can_pay_suppliers', 'can_manage_suppliers']);
  _receipt public.purchase_receipts%ROWTYPE;
  _order public.purchase_orders%ROWTYPE;
  _payable_id uuid;
BEGIN
  SELECT * INTO _receipt FROM public.purchase_receipts
  WHERE id = p_receipt_id AND company_id = _comp FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Recebimento não encontrado nesta empresa.';
  END IF;
  SELECT id INTO _payable_id FROM public.supplier_payables
  WHERE purchase_receipt_id = _receipt.id;
  IF _payable_id IS NOT NULL THEN
    RETURN jsonb_build_object('ok', true, 'idempotent_replay', true,
      'receipt_id', _receipt.id, 'payable_id', _payable_id);
  END IF;
  IF coalesce(_receipt.total_received, 0) <= 0 THEN
    RAISE EXCEPTION 'Recebimento sem valor a pagar.';
  END IF;
  SELECT * INTO _order FROM public.purchase_orders
  WHERE id = _receipt.purchase_order_id AND company_id = _comp;
  PERFORM set_config('nexa.trusted_rpc', 'true', true);
  INSERT INTO public.supplier_payables (
    company_id, purchase_order_id, purchase_receipt_id, supplier_name,
    document_number, description, amount, due_date, paid
  ) VALUES (
    _comp, _order.id, _receipt.id, _order.supplier_name,
    COALESCE(_receipt.invoice_number, format('PC-%s', _order.order_number)),
    format('Pedido de Compra #%s (%s)', _order.order_number, _order.supplier_name),
    _receipt.total_received, COALESCE(_receipt.due_date, _order.due_date), false
  )
  RETURNING id INTO _payable_id;
  RETURN jsonb_build_object('ok', true, 'idempotent_replay', false,
    'receipt_id', _receipt.id, 'payable_id', _payable_id);
END;
$$;
REVOKE ALL ON FUNCTION public.confirm_purchase_receipt_payable(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirm_purchase_receipt_payable(uuid)
  TO authenticated, service_role;

-- Devolução física sem autoridade financeira não abate payable:
-- crédito fica unapplied p/ o financeiro aplicar.
SELECT public._qa71_patch(
  'public.register_purchase_return_tx(uuid, uuid, numeric, text, text)',
  $old$    WHERE company_id = v_company_id
      AND purchase_order_id = v_order.id
      AND paid = false
      AND amount > 0$old$,
  $new$    WHERE company_id = v_company_id
      AND purchase_order_id = v_order.id
      AND paid = false
      AND amount > 0
      AND (public.has_company_permission('can_pay_suppliers')
           OR public.has_company_permission('can_manage_suppliers'))$new$);

-- ----------------------------------------------------------------------------
-- A4/M1. Escrita direta can_sell em saldos/ledgers/pagamentos.
-- Chamadores do front verificados:
--  * customer_credits/gift_cards: financeiro.tsx (Business+, financeiro)
--    escrevia direto -> RPCs novas com gate financeiro+cargo; leitura
--    gift_cards segue p/ lookup no PDV (can_sell) e financeiro.
--  * customer_ledger + saldos customers: CRM (Business+) escrevia direto
--    em 2 passos -> RPC única transacional; saldo direto em customers
--    bloqueado p/ não-RPC (fiado/pontos/cashback/limite).
--  * loyalty_ledger/payment_transactions/stock_ledger/stock_movements/
--    fiscal_number_voids: front não escreve -> escrita só RPC/service.
--  * pix_charges: front cria cobrança estática pending (can_sell) ->
--    INSERT direto restrito a pending/sem confirmação; UPDATE/DELETE fora.
--  * segment_orders: comanda operacional (operacoes Business+) front
--    cria/avança status -> policy cargo+plano, total imutável fora RPC.
-- Checkout/reversão (SECURITY DEFINER) continuam escrevendo via
-- is_trusted_mutation/current_user=postgres.
-- ----------------------------------------------------------------------------

-- RPC: crédito de cliente (financeiro Business+; cargo financeiro/
-- proprietário via can_view_profits ou can_pay_suppliers).
CREATE OR REPLACE FUNCTION public.add_customer_credit_tx(
  _customer_key text, _customer_name text, _amount numeric)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  _comp uuid := public.financial_actor_company(
    ARRAY['can_view_profits', 'can_pay_suppliers']);
  _row public.customer_credits%ROWTYPE;
BEGIN
  IF NULLIF(trim(coalesce(_customer_key, '')), '') IS NULL
     OR coalesce(_amount, 0) <= 0 THEN
    RAISE EXCEPTION 'Informe cliente e valor positivo do crédito.';
  END IF;
  PERFORM set_config('nexa.trusted_rpc', 'true', true);
  SELECT * INTO _row FROM public.customer_credits
  WHERE company_id = _comp AND customer_key = lower(trim(_customer_key))
  ORDER BY updated_at DESC LIMIT 1 FOR UPDATE;
  IF FOUND THEN
    UPDATE public.customer_credits
    SET balance = balance + ROUND(_amount, 2),
        customer_name = coalesce(
          NULLIF(trim(coalesce(_customer_name, '')), ''), customer_name),
        updated_at = now()
    WHERE id = _row.id
    RETURNING * INTO _row;
  ELSE
    INSERT INTO public.customer_credits (company_id, customer_key, customer_name, balance)
    VALUES (_comp, lower(trim(_customer_key)),
            coalesce(NULLIF(trim(coalesce(_customer_name, '')), ''),
                     trim(_customer_key)),
            ROUND(_amount, 2))
    RETURNING * INTO _row;
  END IF;
  RETURN to_jsonb(_row);
END;
$$;
REVOKE ALL ON FUNCTION public.add_customer_credit_tx(text, text, numeric)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_customer_credit_tx(text, text, numeric)
  TO authenticated, service_role;

-- RPC: vale-presente nasce com saldo = inicial, só financeiro.
CREATE OR REPLACE FUNCTION public.create_gift_card_tx(
  _code text, _initial_balance numeric, _customer_name text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  _comp uuid := public.financial_actor_company(
    ARRAY['can_view_profits', 'can_pay_suppliers']);
  _row public.gift_cards%ROWTYPE;
BEGIN
  IF NULLIF(trim(coalesce(_code, '')), '') IS NULL
     OR coalesce(_initial_balance, 0) <= 0 THEN
    RAISE EXCEPTION 'Informe código e valor positivo do vale-presente.';
  END IF;
  PERFORM set_config('nexa.trusted_rpc', 'true', true);
  INSERT INTO public.gift_cards (
    company_id, code, initial_balance, current_balance, customer_name, active)
  VALUES (_comp, upper(trim(_code)), ROUND(_initial_balance, 2),
          ROUND(_initial_balance, 2),
          NULLIF(trim(coalesce(_customer_name, '')), ''), true)
  RETURNING * INTO _row;
  RETURN to_jsonb(_row);
END;
$$;
REVOKE ALL ON FUNCTION public.create_gift_card_tx(text, numeric, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_gift_card_tx(text, numeric, text)
  TO authenticated, service_role;

-- RPC: lançamento CRM (fiado/pontos/cashback) transacional, espelhando
-- computeCustomerLedgerBalances do front; gate crm (Business+) + cargo
-- de atendimento/financeiro (can_sell, lucros ou pagar fornecedores —
-- Caixa registra fiado/pagamento no PDV, financeiro baixa, gerente tudo).
CREATE OR REPLACE FUNCTION public.add_customer_ledger_entry_tx(
  _customer_id uuid, _kind text, _amount numeric DEFAULT 0,
  _points integer DEFAULT 0, _description text DEFAULT NULL,
  _due_date date DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  _comp uuid := public.auth_company_id();
  _cust public.customers%ROWTYPE;
  _amt numeric := ROUND(coalesce(_amount, 0), 2);
  _pts integer := coalesce(_points, 0);
  _fiado numeric; _points_bal integer; _cashback numeric;
  _ledger_id uuid;
BEGIN
  IF _comp IS NULL THEN RAISE EXCEPTION 'Empresa não identificada.'; END IF;
  PERFORM public.assert_plan_subfeature(_comp, 'crm');
  IF NOT (public.has_company_permission('can_sell')
          OR public.has_company_permission('can_view_profits')
          OR public.has_company_permission('can_pay_suppliers')) THEN
    RAISE EXCEPTION 'Sem permissão para lançamento de cliente (CRM).'
      USING ERRCODE = '42501';
  END IF;
  IF _kind NOT IN ('fiado_debit', 'fiado_payment', 'points_earn',
                   'points_redeem', 'cashback_earn', 'cashback_redeem') THEN
    RAISE EXCEPTION 'Tipo de lançamento inválido: %', _kind;
  END IF;
  IF _amt < 0 OR _pts < 0 THEN
    RAISE EXCEPTION 'Valor/pontos do lançamento não podem ser negativos.';
  END IF;
  SELECT * INTO _cust FROM public.customers
  WHERE id = _customer_id AND company_id = _comp FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Cliente não encontrado nesta empresa.'; END IF;

  _fiado := coalesce(_cust.fiado_balance, 0);
  _points_bal := coalesce(_cust.points_balance, 0);
  _cashback := coalesce(_cust.cashback_balance, 0);
  IF _kind = 'fiado_debit' THEN
    IF coalesce(_cust.credit_limit, 0) > 0
       AND _fiado + _amt > _cust.credit_limit THEN
      RAISE EXCEPTION 'Limite de crédito excedido (Limite: R$ %).', _cust.credit_limit;
    END IF;
    _fiado := _fiado + _amt;
  ELSIF _kind = 'fiado_payment' THEN
    _fiado := GREATEST(0, _fiado - _amt);
  ELSIF _kind = 'points_earn' THEN
    _points_bal := _points_bal + _pts;
  ELSIF _kind = 'points_redeem' THEN
    IF _pts > _points_bal THEN
      RAISE EXCEPTION 'Saldo de pontos insuficiente.';
    END IF;
    _points_bal := _points_bal - _pts;
  ELSIF _kind = 'cashback_earn' THEN
    _cashback := _cashback + _amt;
  ELSIF _kind = 'cashback_redeem' THEN
    IF _amt > _cashback THEN
      RAISE EXCEPTION 'Saldo de cashback insuficiente.';
    END IF;
    _cashback := _cashback - _amt;
  END IF;

  PERFORM set_config('nexa.trusted_rpc', 'true', true);
  INSERT INTO public.customer_ledger (
    company_id, customer_id, kind, amount, points, description, due_date, settled)
  VALUES (_comp, _customer_id, _kind, _amt, _pts,
          NULLIF(trim(coalesce(_description, '')), ''), _due_date,
          _kind = 'fiado_payment')
  RETURNING id INTO _ledger_id;
  UPDATE public.customers
  SET fiado_balance = _fiado, points_balance = _points_bal,
      cashback_balance = _cashback, updated_at = now()
  WHERE id = _customer_id AND company_id = _comp;
  RETURN jsonb_build_object('ok', true, 'ledger_id', _ledger_id,
    'fiado_balance', _fiado, 'points_balance', _points_bal,
    'cashback_balance', _cashback);
END;
$$;
REVOKE ALL ON FUNCTION public.add_customer_ledger_entry_tx(uuid, text, numeric, integer, text, date)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_customer_ledger_entry_tx(uuid, text, numeric, integer, text, date)
  TO authenticated, service_role;

-- Revoga escrita direta das tabelas de saldo/ledger/pagamento/estoque/
-- fiscal; leitura fica nas policies existentes (ajustadas abaixo onde
-- o cargo importa). RPCs SECURITY DEFINER e service_role não dependem
-- destes grants.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'customer_credits', 'customer_ledger', 'gift_cards', 'loyalty_ledger',
    'payment_transactions', 'stock_ledger', 'stock_movements',
    'fiscal_number_voids']
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_insert', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_update', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_delete', t);
    EXECUTE format(
      'REVOKE INSERT, UPDATE, DELETE ON public.%I FROM authenticated, anon', t);
  END LOOP;
END $$;

-- Leitura: créditos/ledger CRM só atendimento/financeiro/gerencial;
-- gift_cards lookup do PDV (can_sell) + financeiro; loyalty idem CRM;
-- payment_transactions financeiro/gerencial; stock_ledger quem move
-- estoque/vê custo/relatórios; fiscal_number_voids só superadmin
-- (módulo fiscal é Nexa; cliente consulta notas, não inutilizações).
DROP POLICY IF EXISTS "customer_credits_select" ON public.customer_credits;
CREATE POLICY "customer_credits_select" ON public.customer_credits
  FOR SELECT TO authenticated
  USING (company_id = public.current_company_id()
         AND (public.has_company_permission('can_sell')
              OR public.qa71_can_view_cost()
              OR public.has_company_permission('can_pay_suppliers')));
DROP POLICY IF EXISTS "customer_ledger_select" ON public.customer_ledger;
CREATE POLICY "customer_ledger_select" ON public.customer_ledger
  FOR SELECT TO authenticated
  USING (company_id = public.current_company_id()
         AND (public.has_company_permission('can_sell')
              OR public.qa71_can_view_cost()
              OR public.has_company_permission('can_pay_suppliers')));
DROP POLICY IF EXISTS "gift_cards_select" ON public.gift_cards;
CREATE POLICY "gift_cards_select" ON public.gift_cards
  FOR SELECT TO authenticated
  USING (company_id = public.current_company_id()
         AND (public.has_company_permission('can_sell')
              OR public.qa71_can_view_cost()
              OR public.has_company_permission('can_pay_suppliers')));
DROP POLICY IF EXISTS "loyalty_ledger_select" ON public.loyalty_ledger;
CREATE POLICY "loyalty_ledger_select" ON public.loyalty_ledger
  FOR SELECT TO authenticated
  USING (company_id = public.current_company_id()
         AND (public.has_company_permission('can_sell')
              OR public.qa71_can_view_cost()
              OR public.has_company_permission('can_pay_suppliers')));
DROP POLICY IF EXISTS "payment_transactions_select" ON public.payment_transactions;
CREATE POLICY "payment_transactions_select" ON public.payment_transactions
  FOR SELECT TO authenticated
  USING (company_id = public.current_company_id()
         AND (public.qa71_can_view_cost()
              OR public.has_company_permission('can_pay_suppliers')));
DROP POLICY IF EXISTS "stock_ledger_select" ON public.stock_ledger;
CREATE POLICY "stock_ledger_select" ON public.stock_ledger
  FOR SELECT TO authenticated
  USING (company_id = public.current_company_id()
         AND (public.has_company_permission('can_move_stock')
              OR public.qa71_can_view_cost()
              OR public.has_company_permission('can_manage_products')));
DROP POLICY IF EXISTS "stock_movements_select" ON public.stock_movements;
CREATE POLICY "stock_movements_select" ON public.stock_movements
  FOR SELECT TO authenticated
  USING (public.is_own_company_product(product_id)
         AND (public.has_company_permission('can_move_stock')
              OR public.qa71_can_view_cost()
              OR public.has_company_permission('can_manage_products')));
DROP POLICY IF EXISTS "fiscal_number_voids_select" ON public.fiscal_number_voids;
CREATE POLICY "fiscal_number_voids_select" ON public.fiscal_number_voids
  FOR SELECT TO authenticated
  USING (public.is_nexa_superadmin_actor());

-- customers: cadastro/PII só atendimento/gerencial/financeiro lê e
-- edita dados cadastrais; saldos e limite só mudam via RPC confiável
-- (add_customer_ledger_entry_tx/checkout/reversão) — zerar fiado ou
-- subir limite por UPDATE direto fecha. Insert com saldo inicial != 0
-- também fecha (nasce zerado; crédito é lançamento).
DROP POLICY IF EXISTS "customers_select" ON public.customers;
CREATE POLICY "customers_select" ON public.customers
  FOR SELECT TO authenticated
  USING (company_id = public.current_company_id()
         AND (public.has_company_permission('can_sell')
              OR public.qa71_can_view_cost()
              OR public.has_company_permission('can_pay_suppliers')
              OR public.has_company_permission('can_manage_products')));
DROP POLICY IF EXISTS "customers_insert" ON public.customers;
CREATE POLICY "customers_insert" ON public.customers
  FOR INSERT TO authenticated
  WITH CHECK (company_id = public.current_company_id()
              AND (public.has_company_permission('can_sell')
                   OR public.qa71_can_view_cost()));
DROP POLICY IF EXISTS "customers_update" ON public.customers;
CREATE POLICY "customers_update" ON public.customers
  FOR UPDATE TO authenticated
  USING (company_id = public.current_company_id()
         AND (public.has_company_permission('can_sell')
              OR public.qa71_can_view_cost()))
  WITH CHECK (company_id = public.current_company_id()
              AND (public.has_company_permission('can_sell')
                   OR public.qa71_can_view_cost()));

CREATE OR REPLACE FUNCTION public.guard_customer_balances()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF public.is_trusted_mutation() OR public.is_nexa_superadmin_actor() THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF coalesce(NEW.fiado_balance, 0) <> 0
       OR coalesce(NEW.points_balance, 0) <> 0
       OR coalesce(NEW.cashback_balance, 0) <> 0 THEN
      RAISE EXCEPTION 'Cliente nasce sem saldo; fiado/pontos/cashback são lançamentos (CRM).'
        USING ERRCODE = '42501';
    END IF;
    -- Limite de crédito inicial é decisão gerencial/financeira.
    IF coalesce(NEW.credit_limit, 0) > 0
       AND NOT (public.qa71_can_view_cost()
                OR public.has_company_permission('can_pay_suppliers')) THEN
      RAISE EXCEPTION 'Limite de crédito só é definido por gerencial/financeiro.'
        USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.company_id IS DISTINCT FROM OLD.company_id
     OR coalesce(NEW.fiado_balance, 0) IS DISTINCT FROM coalesce(OLD.fiado_balance, 0)
     OR coalesce(NEW.points_balance, 0) IS DISTINCT FROM coalesce(OLD.points_balance, 0)
     OR coalesce(NEW.cashback_balance, 0) IS DISTINCT FROM coalesce(OLD.cashback_balance, 0) THEN
    RAISE EXCEPTION 'Saldos do cliente só mudam por lançamento transacional (CRM/checkout).'
      USING ERRCODE = '42501';
  END IF;
  IF coalesce(NEW.credit_limit, 0) IS DISTINCT FROM coalesce(OLD.credit_limit, 0)
     AND NOT (public.qa71_can_view_cost()
              OR public.has_company_permission('can_pay_suppliers')) THEN
    RAISE EXCEPTION 'Limite de crédito só é alterado por gerencial/financeiro.'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_customer_balances()
  FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_guard_customer_balances ON public.customers;
CREATE TRIGGER trg_guard_customer_balances
  BEFORE INSERT OR UPDATE ON public.customers
  FOR EACH ROW EXECUTE FUNCTION public.guard_customer_balances();

-- pix_charges: INSERT direto só cobrança estática pending do PDV
-- (can_sell), sem confirmação/valores de provedor; UPDATE/DELETE fora
-- (webhook service_role/checkout confirmam).
DROP POLICY IF EXISTS "pix_charges_update" ON public.pix_charges;
DROP POLICY IF EXISTS "pix_charges_delete" ON public.pix_charges;
REVOKE UPDATE, DELETE ON public.pix_charges FROM authenticated, anon;
DROP POLICY IF EXISTS "pix_charges_insert" ON public.pix_charges;
CREATE POLICY "pix_charges_insert" ON public.pix_charges
  FOR INSERT TO authenticated
  WITH CHECK (company_id = public.current_company_id()
              AND public.has_company_permission('can_sell')
              AND lower(coalesce(status, 'pending')) = 'pending'
              AND paid_at IS NULL
              AND coalesce(verified_by_provider, false) = false
              AND confirmed_amount IS NULL);
DROP POLICY IF EXISTS "pix_charges_select" ON public.pix_charges;
CREATE POLICY "pix_charges_select" ON public.pix_charges
  FOR SELECT TO authenticated
  USING (company_id = public.current_company_id()
         AND (public.has_company_permission('can_sell')
              OR public.qa71_can_view_cost()
              OR public.has_company_permission('can_pay_suppliers')));

-- segment_orders: comanda do módulo operacoes (Business+); cargo de
-- atendimento/estoque/gerencial; total/segmento/empresa imutáveis fora
-- de RPC, status segue a máquina de transições existente.
DROP POLICY IF EXISTS "segment_orders_select" ON public.segment_orders;
CREATE POLICY "segment_orders_select" ON public.segment_orders
  FOR SELECT TO authenticated
  USING (company_id = public.current_company_id()
         AND public.company_feature_enabled_mode(company_id, 'operacoes', 'read')
         AND (public.has_company_permission('can_sell')
              OR public.has_company_permission('can_move_stock')));
DROP POLICY IF EXISTS "segment_orders_insert" ON public.segment_orders;
CREATE POLICY "segment_orders_insert" ON public.segment_orders
  FOR INSERT TO authenticated
  WITH CHECK (company_id = public.current_company_id()
              AND public.company_feature_enabled_mode(company_id, 'operacoes', 'operate')
              AND (public.has_company_permission('can_sell')
                   OR public.has_company_permission('can_move_stock'))
              AND lower(coalesce(status, 'pending')) = 'pending');
DROP POLICY IF EXISTS "segment_orders_update" ON public.segment_orders;
CREATE POLICY "segment_orders_update" ON public.segment_orders
  FOR UPDATE TO authenticated
  USING (company_id = public.current_company_id()
         AND public.company_feature_enabled_mode(company_id, 'operacoes', 'operate')
         AND (public.has_company_permission('can_sell')
              OR public.has_company_permission('can_move_stock')))
  WITH CHECK (company_id = public.current_company_id()
              AND public.company_feature_enabled_mode(company_id, 'operacoes', 'operate')
              AND (public.has_company_permission('can_sell')
                   OR public.has_company_permission('can_move_stock')));
DROP POLICY IF EXISTS "segment_orders_delete" ON public.segment_orders;
REVOKE DELETE ON public.segment_orders FROM authenticated, anon;

CREATE OR REPLACE FUNCTION public.guard_segment_order_immutable()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF public.is_trusted_mutation() OR public.is_nexa_superadmin_actor() THEN
    RETURN NEW;
  END IF;
  IF NEW.company_id IS DISTINCT FROM OLD.company_id
     OR NEW.segment IS DISTINCT FROM OLD.segment
     OR coalesce(NEW.total_amount, 0) IS DISTINCT FROM coalesce(OLD.total_amount, 0) THEN
    RAISE EXCEPTION 'Empresa, segmento e total da comanda são imutáveis.'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_segment_order_immutable()
  FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_guard_segment_order_immutable ON public.segment_orders;
CREATE TRIGGER trg_guard_segment_order_immutable
  BEFORE UPDATE ON public.segment_orders
  FOR EACH ROW EXECUTE FUNCTION public.guard_segment_order_immutable();

-- ----------------------------------------------------------------------------
-- M3. Integrações (nexa_connect = Enterprise): INSERT já tinha gate de
-- plano; UPDATE pós-downgrade não tinha. Trigger: ativar/alterar exige
-- plano; desativar (active true->false) é sempre permitido (segurança).
-- Segredos: webhook_endpoints.secret já é column-revoked (38.12);
-- integration_connections.config (webhook_secret/api_token) e
-- api_keys.key_hash deixam de ser legíveis por authenticated — front lê
-- conexões sem segredo e grava via RPC que preserva segredo omitido.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_integration_plan_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.is_nexa_superadmin_actor()
     OR auth.role() = 'service_role'
     OR (session_user IN ('postgres', 'supabase_admin')
         AND auth.uid() IS NULL
         AND coalesce(auth.role(), '') NOT IN ('service_role', 'authenticated', 'anon')) THEN
    RETURN NEW;
  END IF;
  -- Desativar/revogar é sempre permitido, mesmo fora do plano.
  IF TG_TABLE_NAME IN ('api_keys', 'webhook_endpoints', 'integration_connections')
     AND coalesce(OLD.active, false) AND NOT coalesce(NEW.active, false)
     AND (to_jsonb(NEW) - 'active' - 'updated_at' - 'revoked_at' - 'revoked_reason')
         = (to_jsonb(OLD) - 'active' - 'updated_at' - 'revoked_at' - 'revoked_reason') THEN
    RETURN NEW;
  END IF;
  PERFORM public.assert_plan_subfeature(NEW.company_id, 'nexa_connect');
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_integration_plan_update()
  FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_guard_integration_plan_update ON public.api_keys;
CREATE TRIGGER trg_guard_integration_plan_update
  BEFORE UPDATE ON public.api_keys
  FOR EACH ROW EXECUTE FUNCTION public.guard_integration_plan_update();
DROP TRIGGER IF EXISTS trg_guard_integration_plan_update ON public.webhook_endpoints;
CREATE TRIGGER trg_guard_integration_plan_update
  BEFORE UPDATE ON public.webhook_endpoints
  FOR EACH ROW EXECUTE FUNCTION public.guard_integration_plan_update();
DROP TRIGGER IF EXISTS trg_guard_integration_plan_update ON public.integration_connections;
CREATE TRIGGER trg_guard_integration_plan_update
  BEFORE UPDATE ON public.integration_connections
  FOR EACH ROW EXECUTE FUNCTION public.guard_integration_plan_update();

-- api_keys.key_hash server-only (front já seleciona só key_prefix etc.).
REVOKE SELECT, INSERT, UPDATE ON public.api_keys FROM authenticated;
GRANT SELECT (id, company_id, integration_id, name, key_prefix, scopes,
              active, last_used_at, created_at, expires_at, revoked_at,
              revoked_reason, rotated_from_id, rate_limit_per_min,
              integration_connection_id)
  ON public.api_keys TO authenticated;
GRANT INSERT (company_id, name, key_prefix, key_hash, scopes, active)
  ON public.api_keys TO authenticated;
GRANT UPDATE (name, scopes, active, expires_at, revoked_at, revoked_reason)
  ON public.api_keys TO authenticated;

-- integration_connections.config server-only: leitura sem config via
-- colunas; escrita pela RPC abaixo (upsert preservando segredos quando
-- o front manda config sem eles / mascarado).
REVOKE SELECT, INSERT, UPDATE ON public.integration_connections FROM authenticated;
GRANT SELECT (id, company_id, provider, category, display_name, active,
              last_sync_at, last_sync_status, updated_at)
  ON public.integration_connections TO authenticated;
GRANT DELETE ON public.integration_connections TO authenticated;

CREATE OR REPLACE FUNCTION public.save_integration_connection_tx(
  _provider text, _category text, _display_name text,
  _config jsonb, _active boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  _comp uuid := public.auth_company_id();
  _existing jsonb;
  _merged jsonb;
  _row public.integration_connections%ROWTYPE;
BEGIN
  IF _comp IS NULL THEN RAISE EXCEPTION 'Empresa não identificada.'; END IF;
  IF NOT public.has_company_permission('can_configure_company') THEN
    RAISE EXCEPTION 'Sem permissão para configurar integrações.'
      USING ERRCODE = '42501';
  END IF;
  PERFORM public.assert_plan_subfeature(_comp, 'nexa_connect');
  SELECT config INTO _existing FROM public.integration_connections
  WHERE company_id = _comp AND provider = _provider;
  -- Segredo omitido/vazio/mascarado no payload preserva o gravado.
  _merged := coalesce(_existing, '{}'::jsonb) || coalesce(_config, '{}'::jsonb);
  IF coalesce(_config ->> 'webhook_secret', '') IN ('', '********')
     AND _existing ? 'webhook_secret' THEN
    _merged := jsonb_set(_merged, '{webhook_secret}', _existing -> 'webhook_secret');
  END IF;
  IF coalesce(_config ->> 'api_token', '') IN ('', '********')
     AND _existing ? 'api_token' THEN
    _merged := jsonb_set(_merged, '{api_token}', _existing -> 'api_token');
  END IF;
  SELECT * INTO _row FROM public.integration_connections
  WHERE company_id = _comp AND provider = _provider
  ORDER BY updated_at DESC NULLS LAST LIMIT 1 FOR UPDATE;
  IF FOUND THEN
    UPDATE public.integration_connections
    SET category = _category, display_name = _display_name,
        config = _merged, active = coalesce(_active, true),
        updated_at = now()
    WHERE id = _row.id
    RETURNING * INTO _row;
  ELSE
    INSERT INTO public.integration_connections (
      company_id, provider, category, display_name, config, active, updated_at)
    VALUES (_comp, _provider, _category, _display_name, _merged,
            coalesce(_active, true), now())
    RETURNING * INTO _row;
  END IF;
  RETURN to_jsonb(_row) - 'config';
END;
$$;
REVOKE ALL ON FUNCTION public.save_integration_connection_tx(text, text, text, jsonb, boolean)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_integration_connection_tx(text, text, text, jsonb, boolean)
  TO authenticated, service_role;

-- Leitura de conexões sem segredos (config mascarado: webhook_secret e
-- api_token nunca voltam p/ o navegador; demais campos p/ a tela).
CREATE OR REPLACE FUNCTION public.list_integration_connections_tx()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  _comp uuid := public.auth_company_id();
BEGIN
  IF _comp IS NULL THEN RAISE EXCEPTION 'Empresa não identificada.'; END IF;
  IF NOT public.has_company_permission('can_configure_company') THEN
    RAISE EXCEPTION 'Sem permissão para ver integrações.'
      USING ERRCODE = '42501';
  END IF;
  RETURN coalesce((
    SELECT jsonb_agg(
      (to_jsonb(ic) - 'config') || jsonb_build_object(
        'config', coalesce(ic.config, '{}'::jsonb)
                    - 'webhook_secret' - 'api_token')
      ORDER BY ic.provider)
    FROM public.integration_connections ic
    WHERE ic.company_id = _comp
  ), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.list_integration_connections_tx()
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_integration_connections_tx()
  TO authenticated, service_role;

-- Outbox não entrega fora do plano: claim (server-only) filtra empresas
-- sem nexa_connect vigente; eventos ficam pendentes (não apagam) e
-- voltam a entregar se o plano voltar. Materialização pode seguir.
SELECT public._qa71_patch(
  'public.claim_outbox_deliveries(text, integer, integer, uuid)',
  $old$    WHERE d.status IN ('pending', 'failed')
      AND d.next_retry_at <= now()
      AND (p_company_id IS NULL OR d.company_id = p_company_id)$old$,
  $new$    WHERE d.status IN ('pending', 'failed')
      AND d.next_retry_at <= now()
      AND (p_company_id IS NULL OR d.company_id = p_company_id)
      AND public.company_feature_enabled_mode(d.company_id, 'nexa_connect', 'operate')$new$);

-- ----------------------------------------------------------------------------
-- M5. Numeração de comprovante só quem vende (checkout/reimpressão do
-- PDV); taxas de pagamento: leitura p/ quem vende/configura, seed só
-- de quem configura (front financeiro/PDV lê; ninguém semeia à toa).
-- ----------------------------------------------------------------------------
SELECT public._qa71_patch(
  'public.allocate_next_receipt_number(uuid)',
  $old$  IF _comp IS NULL THEN RAISE EXCEPTION 'Empresa não identificada.'; END IF;$old$,
  $new$  IF _comp IS NULL THEN RAISE EXCEPTION 'Empresa não identificada.'; END IF;
  IF NOT public.qa71_actor_flag('can_sell') THEN
    RAISE EXCEPTION 'Sem permissão para alocar número de comprovante (vendas).'
      USING ERRCODE = '42501';
  END IF;$new$);

CREATE OR REPLACE FUNCTION public.get_company_payment_fees()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _comp uuid := public.auth_company_id();
  _res jsonb;
BEGIN
  IF _comp IS NULL THEN RAISE EXCEPTION 'Empresa não identificada.'; END IF;
  IF NOT (public.qa71_actor_flag('can_sell')
          OR public.qa71_can_view_cost()
          OR public.qa71_actor_flag('can_pay_suppliers')) THEN
    RAISE EXCEPTION 'Sem permissão para consultar taxas de pagamento.'
      USING ERRCODE = '42501';
  END IF;
  IF public.has_company_permission('can_configure_company') THEN
    INSERT INTO public.payment_fee_configs (company_id, payment_method, fee_percent, extra_installment_percent, settlement_days)
    SELECT _comp, v.method, v.fee, v.extra, v.days
    FROM (VALUES
      ('dinheiro', 0, 0, 0), ('pix', 0.99, 0, 0), ('debito', 1.99, 0, 1),
      ('credito', 3.49, 1.50, 30), ('vale_presente', 0, 0, 0),
      ('credito_cliente', 0, 0, 0)
    ) AS v(method, fee, extra, days)
    WHERE NOT EXISTS (SELECT 1 FROM public.payment_fee_configs pfc
                      WHERE pfc.company_id = _comp
                        AND pfc.payment_method = v.method);
  END IF;

  SELECT COALESCE(jsonb_agg(to_jsonb(pfc)), '[]'::jsonb)
  INTO _res
  FROM public.payment_fee_configs pfc
  WHERE pfc.company_id = _comp;

  RETURN _res;
END;
$$;
REVOKE ALL ON FUNCTION public.get_company_payment_fees() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_company_payment_fees()
  TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- Residual leitura: sale_payments por operador da venda ou gerencial/
-- financeiro (front financeiro lista p/ conciliação = gerencial;
-- Caixa reconstrói só o próprio esperado, não o da gaveta alheia).
-- sales/products.cost: NÃO restringido nesta migration — PDV/histórico/
-- CRM/offline leem sales company-wide e o catálogo do PDV lê products
-- inteiro (custo incluso) p/ todos os cargos que vendem; fechar exige
-- view/RPC de catálogo sem custo + migração dos chamadores (estrutural).
-- Registrado como residual consciente no relatório da migration 71.
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "sale_payments_select" ON public.sale_payments;
CREATE POLICY "sale_payments_select" ON public.sale_payments
  FOR SELECT TO authenticated
  USING (company_id = public.current_company_id()
         AND (public.qa71_managerial_read()
              OR public.has_company_permission('can_pay_suppliers')
              OR EXISTS (SELECT 1 FROM public.sales s
                         WHERE s.id = sale_payments.sale_id
                           AND s.company_id = sale_payments.company_id
                           AND s.user_id = auth.uid())));


-- Grants explícitos dos fluxos diretos legítimos que restam (as
-- migrations históricas dependiam dos default privileges do Supabase;
-- sem grant, policy sozinha não libera o front num banco novo).
GRANT SELECT ON public.company_roles TO authenticated;
GRANT SELECT ON public.company_invites TO authenticated;
GRANT UPDATE (status) ON public.company_invites TO authenticated;
GRANT SELECT ON public.cash_sessions TO authenticated;
GRANT SELECT ON public.cash_movements TO authenticated;
GRANT SELECT ON public.sale_payments TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.customers TO authenticated;
GRANT SELECT, INSERT ON public.pix_charges TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.segment_orders TO authenticated;
GRANT DELETE ON public.cash_registers TO authenticated;
GRANT SELECT ON public.customer_credits, public.customer_ledger,
  public.gift_cards, public.loyalty_ledger, public.payment_transactions,
  public.stock_ledger, public.stock_movements, public.fiscal_number_voids
  TO authenticated;

DROP FUNCTION public._qa71_patch(regprocedure, text, text);

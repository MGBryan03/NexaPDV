-- Implantacao oficial NexaPDV - passo 30: provisionamento e superadmin.
--
-- Planos: catalogo semeado pelas migrations (saas_plans, Essencial
-- R$ 100/mes). Cargos: provisionados pelo trigger ao criar a empresa
-- (proprietario/gerente/caixa/estoquista/financeiro). Licenca: passo 20.
-- Aqui: conferir modulos do Essencial, conceder a personalizacao de
-- comprovantes combinada com o Bar do Naldo e registrar o superadmin.
--
-- Concessao individual (16/12/2026): personalizacao de comprovantes e
-- do Pro+, mas Miguel ja combinou a funcao com o Naldo no plano atual
-- (Essencial R$ 100/mes). Ela entra como concessao documentada SO
-- desta empresa (company_feature_concessions, migration
-- 202612160002), nunca liberando para todo Essencial e sem mudar o
-- plano nem enabled_modules. A empresa e identificada pelo UUID
-- confirmado manualmente (implantacao.empresa_real_uuid, fora do
-- git - 4.5), nunca por nome. Sem o parametro, este passo ABORTA:
-- concessao combinada nao pode ficar esquecida em silencio.
--
-- Superadmin novo oficial (janela de virada):
--   1. Criar a conta NOVA no Auth (painel/API admin), com senha nova
--      definida pelo responsavel fora de chat e MFA. Credenciais de dev
--      nao sao importadas; trocar todas as credenciais na subida.
--   2. Definir a configuracao da sessao com o UUID da conta criada:
--        select set_config('implantacao.superadmin_user_id', '<uuid>', false);
--      e rodar este script na mesma sessao.
--   3. Conferir platform_staff: exatamente esse registro ativo
--      (nexa_admin), autoridade unica. A promocao automatica por e-mail
--      foi removida na migration 202612150011; resta apenas o bloco da
--      202612150007 que provisiona se a conta do responsavel ja existir
--      no momento das migrations - conferir o resultado de qualquer forma.
-- Sem a configuracao, este script apenas confere e avisa (nao inventa
-- usuario). Idempotente.

do $$
declare
  v_company uuid;
  v_modules jsonb;
  v_superadmin text := nullif(current_setting('implantacao.superadmin_user_id', true), '');
  v_empresa_uuid text := nullif(trim(coalesce(
    current_setting('implantacao.empresa_real_uuid', true), '')), '');
begin
  if v_empresa_uuid is null then
    raise exception 'Recusado: defina implantacao.empresa_real_uuid com o UUID confirmado do Bar do Naldo (fora do git) antes do passo 30';
  end if;
  begin
    v_company := v_empresa_uuid::uuid;
  exception when others then
    raise exception 'Recusado: implantacao.empresa_real_uuid nao e um UUID valido';
  end;
  if not exists (select 1 from public.companies where id = v_company) then
    raise exception 'Empresa nao migrada: rode o passo 20 antes';
  end if;

  select enabled_modules into v_modules from public.companies where id = v_company;
  raise notice 'Modulos habilitados do Bar do Naldo: %', v_modules;
  -- Essencial exato: sem dashboard/relatorios (reports), financeiro,
  -- CRM (customers), compras, integracoes, fiscal ou offline.
  if (select array_agg(x order by x) from jsonb_array_elements_text(v_modules) x)
     is distinct from array['cash', 'pdv', 'products', 'sales', 'settings', 'team'] then
    raise exception 'Modulos fora do Essencial habilitados: %', v_modules;
  end if;

  -- Concessao combinada: personalizacao de comprovantes so para esta
  -- empresa, com motivo registrado. Idempotente (indice parcial de
  -- concessao ativa); rodar de novo nao duplica nem revoga.
  insert into public.company_feature_concessions (company_id, feature, reason)
  values (v_company, 'personalizacao_comprovantes',
          'Combinado com o Bar do Naldo no plano Essencial atual (16/12/2026): personalizacao de comprovantes mantida sem mudar o plano.')
  on conflict (company_id, feature) where revoked_at is null do nothing;

  if not exists (
    select 1 from public.company_feature_concessions
     where company_id = v_company
       and feature = 'personalizacao_comprovantes'
       and revoked_at is null
  ) then
    raise exception 'Concessao de personalizacao de comprovantes nao registrada para o Bar do Naldo';
  end if;
  raise notice 'Concessao de personalizacao de comprovantes ativa para o Bar do Naldo (Essencial)';

  if v_superadmin is null then
    raise notice 'PENDENTE JANELA: criar conta superadmin oficial nova e rodar com implantacao.superadmin_user_id';
    return;
  end if;

  if not exists (select 1 from auth.users where id = v_superadmin::uuid) then
    raise exception 'Superadmin % nao existe em auth.users: crie a conta antes', v_superadmin;
  end if;

  insert into public.platform_staff (user_id, platform_role, active, notes)
  values (v_superadmin::uuid, 'nexa_admin', true,
          'Superadmin oficial criado na implantacao (janela de virada)')
  on conflict (user_id) do update
    set platform_role = 'nexa_admin', active = true, updated_at = now();

  raise notice 'platform_staff provisionado para o superadmin oficial';
end $$;

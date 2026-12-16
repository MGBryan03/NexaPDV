-- Implantacao oficial NexaPDV - passo 30: provisionamento e superadmin.
--
-- Planos: catalogo semeado pelas migrations (saas_plans, Essencial
-- R$ 100/mes). Cargos: provisionados pelo trigger ao criar a empresa
-- (proprietario/gerente/caixa/estoquista/financeiro). Licenca: passo 20.
-- Aqui: conferir modulos do Essencial e registrar o superadmin oficial.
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
begin
  select id into v_company from public.companies where name = 'Bar do Naldo';
  if v_company is null then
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

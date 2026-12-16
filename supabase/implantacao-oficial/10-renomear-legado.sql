-- Implantacao oficial NexaPDV - passo 10: isolar o esquema legado.
--
-- Move as 7 tabelas legadas e TODAS as funcoes legadas de public (exceto
-- funcoes de extensao) para o schema legado_oficial, preservando dados,
-- constraints, politicas, grants e IDs. Nada e apagado neste passo.
--
-- DECISAO 4.1 (Relatorio Final de Implantacao v1.20): o legado NAO e
-- excluido na janela inicial (sabado). As empresas de teste simplesmente
-- nao sao importadas ao modelo novo (passo 20); o schema legado fica
-- isolado/protegido por 7-14 dias apos a estabilidade e a exclusao
-- (passo 50) e um passo posterior explicito, com travas proprias.
--
-- DECISAO 4.5 (UUID exato): a empresa real NAO e decidida por nome+volume.
-- Exige o UUID confirmado manualmente (arquivo privado fora do git:
-- ~/workspace/nexapdv-migracao-oficial/confirmacao-uuids.md) na mesma
-- sessao:
--   select set_config('implantacao.empresa_real_uuid', '<uuid>', false);
-- Nome e volume sao apenas verificacao adicional: divergencia aborta.
-- Nenhum UUID real fica gravado neste repo.
--
-- DECISAO 4.2 (rollback funcional): antes de mover/remover qualquer
-- coisa, grava snapshot do estado original em legado_oficial.rollback_*
-- (triggers com definicao, politicas, grants de schema/tabela/funcao e
-- flags RLS). O 90-rollback-copia.sql usa esse snapshot para restaurar
-- tabelas + funcoes + trigger de cadastro + politicas/permissoes.
--
-- Idempotente: se ja estiver isolado, apenas revalida o UUID confirmado.
-- Executar como postgres (SQL editor do Supabase / psql), nunca como
-- authenticated/anon. Nao desabilita nenhum trigger do modelo novo;
-- remove apenas os triggers legados de signup (restauraveis no rollback).

create schema if not exists legado_oficial;
revoke all on schema legado_oficial from public, anon, authenticated, service_role;

-- Tabelas de snapshot/confirmacao (vivem no legado, fora do modelo novo).
create table if not exists legado_oficial.empresa_real_confirmada (
  id uuid primary key,
  nome text not null,
  vendas_no_snapshot bigint not null,
  confirmado_em timestamptz not null default now()
);
create table if not exists legado_oficial.rollback_triggers (
  trigger_name text not null,
  table_schema text not null,
  table_name text not null,
  definition text not null,
  primary key (trigger_name, table_schema, table_name)
);
create table if not exists legado_oficial.rollback_policies (
  tablename text not null,
  policyname text not null,
  cmd text not null,
  roles text not null,
  qual text,
  with_check text,
  primary key (tablename, policyname)
);
create table if not exists legado_oficial.rollback_grants (
  objeto text not null,          -- 'schema' | 'table' | 'function'
  nome text not null,            -- tabela ou assinatura da funcao
  grantee text not null,         -- 'PUBLIC' ou nome da role
  privilege_type text not null,
  is_grantable boolean not null default false,
  primary key (objeto, nome, grantee, privilege_type)
);
create table if not exists legado_oficial.rollback_rls (
  tablename text primary key,
  rls_enabled boolean not null,
  rls_forced boolean not null
);
revoke all on all tables in schema legado_oficial from public, anon, authenticated, service_role;

do $$
declare
  v_uuid_text text := nullif(btrim(coalesce(
    current_setting('implantacao.empresa_real_uuid', true), '')), '');
  v_uuid uuid;
  v_ja_isolado boolean := to_regclass('legado_oficial.companies') is not null;
  v_schema text := case when v_ja_isolado then 'legado_oficial' else 'public' end;
  v_nome text;
  v_vendas bigint;
  v_max_outra bigint;
  v_extra text;
begin
  -- 4.5: UUID confirmado e obrigatorio; sem ele, nada acontece.
  if v_uuid_text is null then
    raise exception 'Recusado: defina implantacao.empresa_real_uuid com o UUID confirmado manualmente (fora do git) antes do passo 10';
  end if;
  begin
    v_uuid := v_uuid_text::uuid;
  exception when invalid_text_representation then
    raise exception 'Recusado: implantacao.empresa_real_uuid nao e um UUID valido';
  end;

  execute format('select name from %I.companies where id = $1', v_schema)
    into v_nome using v_uuid;
  if v_nome is null then
    raise exception 'Recusado: UUID confirmado nao existe em %.companies', v_schema;
  end if;
  -- Verificacao adicional (nao e o criterio de escolha): nome esperado e
  -- volume estritamente maior que qualquer outra empresa de mesmo nome.
  if v_nome <> 'Bar do Naldo' then
    raise exception 'Recusado: UUID confirmado pertence a empresa "%", nao "Bar do Naldo"', v_nome;
  end if;
  execute format('select count(*) from %I.sales where company_id = $1', v_schema)
    into v_vendas using v_uuid;
  execute format(
    'select coalesce(max(cnt), 0) from ('
    '  select count(s.id) as cnt from %I.companies c'
    '  left join %I.sales s on s.company_id = c.id'
    '  where c.name = ''Bar do Naldo'' and c.id <> $1 group by c.id) t',
    v_schema, v_schema) into v_max_outra using v_uuid;
  if v_vendas <= v_max_outra then
    raise exception 'Recusado: volume nao confere (UUID confirmado tem % vendas; outra empresa de mesmo nome tem %)', v_vendas, v_max_outra;
  end if;

  if v_ja_isolado then
    -- Reexecucao: so revalida e garante que a confirmacao gravada bate.
    if exists (select 1 from legado_oficial.empresa_real_confirmada
               where id <> v_uuid) then
      raise exception 'Recusado: legado ja isolado com outro UUID confirmado gravado';
    end if;
    insert into legado_oficial.empresa_real_confirmada (id, nome, vendas_no_snapshot)
    values (v_uuid, v_nome, v_vendas) on conflict (id) do nothing;
    raise notice 'Legado ja isolado; UUID confirmado revalidado (% vendas)', v_vendas;
    return;
  end if;

  -- Seguranca: nao isolar se houver objeto publico inesperado (tabela,
  -- view ou sequencia fora das 7 legadas e fora de extensoes). Melhor
  -- abortar e inventariar do que deixar algo para tras ser derrubado
  -- por um rollback futuro.
  select string_agg(c.relname, ', ' order by c.relname) into v_extra
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'S')
    and c.relname not in ('companies', 'user_profiles', 'products', 'sales',
                          'sale_items', 'cash_sessions', 'cash_movements')
    and not exists (select 1 from pg_depend d
                    where d.objid = c.oid and d.deptype = 'e');
  if v_extra is not null then
    raise exception 'Recusado: objetos publicos inesperados fora do legado conhecido: %', v_extra;
  end if;

  -- 4.2: snapshot do estado original (so na primeira vez; nunca
  -- sobrescreve um snapshot ja gravado).
  if not exists (select 1 from legado_oficial.rollback_triggers) then
    insert into legado_oficial.rollback_triggers
    select t.tgname, ns.nspname, c.relname, pg_get_triggerdef(t.oid)
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace ns on ns.oid = c.relnamespace
    where not t.tgisinternal
      and ((ns.nspname = 'public' and c.relname in
              ('companies', 'user_profiles', 'products', 'sales',
               'sale_items', 'cash_sessions', 'cash_movements'))
           or (ns.nspname = 'auth' and c.relname = 'users'
               and t.tgfoid in (select p.oid from pg_proc p
                                join pg_namespace pn on pn.oid = p.pronamespace
                                where pn.nspname = 'public')));
  end if;
  if not exists (select 1 from legado_oficial.rollback_policies) then
    insert into legado_oficial.rollback_policies
    select tablename, policyname, cmd,
           array_to_string(roles, ', '), qual, with_check
    from pg_policies where schemaname = 'public';
  end if;
  if not exists (select 1 from legado_oficial.rollback_rls) then
    insert into legado_oficial.rollback_rls
    select c.relname, c.relrowsecurity, c.relforcerowsecurity
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r';
  end if;
  if not exists (select 1 from legado_oficial.rollback_grants) then
    -- Grants do schema public.
    insert into legado_oficial.rollback_grants
    select 'schema', 'public',
           case when a.grantee = 0 then 'PUBLIC' else r.rolname end,
           a.privilege_type, a.is_grantable
    from pg_namespace n, aclexplode(n.nspacl) a
    left join pg_roles r on r.oid = a.grantee
    where n.nspname = 'public' and n.nspacl is not null;
    -- nspacl nulo = default do PostgreSQL (PUBLIC: USAGE + CREATE);
    -- registrar explicitamente para o rollback restaurar igual.
    insert into legado_oficial.rollback_grants
    select 'schema', 'public', 'PUBLIC', priv, false
    from pg_namespace n, unnest(array['USAGE', 'CREATE']) priv
    where n.nspname = 'public' and n.nspacl is null
    on conflict do nothing;
    -- Grants das 7 tabelas.
    insert into legado_oficial.rollback_grants
    select 'table', c.relname,
           case when a.grantee = 0 then 'PUBLIC' else r.rolname end,
           a.privilege_type, a.is_grantable
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace,
         aclexplode(c.relacl) a
    left join pg_roles r on r.oid = a.grantee
    where n.nspname = 'public' and c.relkind = 'r' and c.relacl is not null;
    -- Grants de EXECUTE das funcoes legadas (proacl nulo = PUBLIC padrao;
    -- registrado explicitamente para o rollback reaplicar igual).
    insert into legado_oficial.rollback_grants
    select 'function',
           p.proname || '(' || oidvectortypes(p.proargtypes) || ')',
           case when p.proacl is null then 'PUBLIC'
                when a.grantee = 0 then 'PUBLIC' else r.rolname end,
           'EXECUTE',
           coalesce(a.is_grantable, false)
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    left join aclexplode(p.proacl) a on true
    left join pg_roles r on r.oid = a.grantee
    where n.nspname = 'public' and p.prokind in ('f', 'p', 'a')
      and not exists (select 1 from pg_depend d
                      where d.objid = p.oid and d.deptype = 'e')
    on conflict do nothing;
  end if;

  insert into legado_oficial.empresa_real_confirmada (id, nome, vendas_no_snapshot)
  values (v_uuid, v_nome, v_vendas) on conflict (id) do nothing;

  -- Move as 7 tabelas (politicas/grants/RLS viajam com a tabela).
  declare v_table text;
  begin
    foreach v_table in array array[
      'companies', 'user_profiles', 'products', 'sales',
      'sale_items', 'cash_sessions', 'cash_movements'
    ] loop
      if to_regclass('public.' || v_table) is not null then
        execute format('alter table public.%I set schema legado_oficial', v_table);
      end if;
    end loop;
  end;

  -- Move TODAS as funcoes legadas de public (nao so as conhecidas),
  -- exceto funcoes pertencentes a extensoes.
  declare r record;
  begin
    for r in
      select p.proname,
             pg_get_function_identity_arguments(p.oid) as args,
             p.prokind
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.prokind in ('f', 'p', 'a')
        and not exists (select 1 from pg_depend d
                        where d.objid = p.oid and d.deptype = 'e')
    loop
      if r.prokind = 'a' then
        execute format('alter aggregate public.%I(%s) set schema legado_oficial',
                       r.proname, r.args);
      else
        execute format('alter function public.%I(%s) set schema legado_oficial',
                       r.proname, r.args);
      end if;
    end loop;
  end;

  -- Triggers legados de signup sao removidos (definicoes ja gravadas no
  -- snapshot; o rollback os recria). O modelo atual nao usa trigger em
  -- auth.users; cadastro novo segue o fluxo do app/onboarding.
  drop trigger if exists trigger_on_user_signup on auth.users;
  drop trigger if exists trigger_on_user_signup on legado_oficial.user_profiles;
end $$;

revoke all on schema legado_oficial from public, anon, authenticated, service_role;
revoke all on all tables in schema legado_oficial from public, anon, authenticated, service_role;
revoke all on all functions in schema legado_oficial from public, anon, authenticated, service_role;
comment on schema legado_oficial is
  'Esquema legado do oficial isolado na implantacao v1.20. NAO excluir na '
  'janela inicial: manter isolado/protegido por 7-14 dias apos estabilidade; '
  'exclusao so pelo passo 50 posterior, com travas e lista de UUIDs conferida.';

-- Interface para os passos 20/40: SOMENTE a empresa do UUID confirmado.
create or replace view legado_oficial.empresa_real as
select c.id, c.name,
       (select count(*) from legado_oficial.sales s where s.company_id = c.id) as vendas
from legado_oficial.companies c
join legado_oficial.empresa_real_confirmada k on k.id = c.id;
revoke all on legado_oficial.empresa_real from public, anon, authenticated, service_role;

do $$
begin
  if (select count(*) from legado_oficial.empresa_real) <> 1 then
    raise exception 'Empresa real confirmada ausente ou ambigua no legado';
  end if;
end $$;

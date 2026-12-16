-- Implantacao oficial NexaPDV - rollback funcional completo (4.2).
--
-- Restaura o legado INTEGRAL em public a partir de legado_oficial:
-- as 7 tabelas, TODAS as funcoes legadas, o trigger de cadastro de
-- usuarios (auth.users e user_profiles), politicas, grants de
-- schema/tabela/funcao e flags RLS originais (snapshot gravado pelo
-- passo 10 em legado_oficial.rollback_*). Idempotente/seguro: sem
-- legado isolado ou sem as confirmacoes abaixo, recusa sem tocar nada.
--
-- DOIS CENARIOS (decidir e registrar ANTES de rodar):
--   A) Falha ANTES de novas operacoes legitimas no modelo novo:
--      restaurar o legado integral com este script.
--        select set_config('implantacao.rollback_confirmado', 'sim', false);
--        select set_config('implantacao.rollback_cenario',
--                          'antes_de_novas_operacoes', false);
--   B) Falha APOS novas vendas/operacoes no modelo novo: NUNCA restaurar
--      backup/legado por cima apagando transacao legitima. Primeiro
--      preservar/exportar e reconciliar as transacoes novas (vendas,
--      caixas, estoque) e so depois recuperar, com script corretivo
--      homologado na copia. Este script so roda nesse cenario com a
--      atestacao explicita de que a reconciliacao ja foi feita:
--        select set_config('implantacao.rollback_cenario',
--                          'apos_reconciliacao_transacoes_novas', false);
--      (a reconciliacao em si e passo humano registrado, nao automatico)
--
-- Limite honesto: hashes de senha nao estao no backup logico; login
-- antigo real depende de auth.users, que NAO e tocado pela migracao nem
-- por este rollback (preservado). O que se valida na copia e estrutural
-- (auth.users preservado + trigger recriado e disparando) e funcional
-- (RPCs legadas executaveis, caixa, venda legada, estoque, permissoes).
do $$
declare
  v_cenario text := coalesce(current_setting('implantacao.rollback_cenario', true), '');
  v_table text;
  r record;
  v_def text;
begin
  if coalesce(current_setting('implantacao.rollback_confirmado', true), '') <> 'sim' then
    raise exception 'Recusado: defina implantacao.rollback_confirmado=sim';
  end if;
  if v_cenario not in ('antes_de_novas_operacoes',
                       'apos_reconciliacao_transacoes_novas') then
    raise exception 'Recusado: defina implantacao.rollback_cenario (antes_de_novas_operacoes ou apos_reconciliacao_transacoes_novas, apos preservar/reconciliar transacoes novas)';
  end if;
  if to_regclass('legado_oficial.companies') is null then
    raise exception 'Recusado: schema legado_oficial nao existe (ja finalizado ou ja revertido?)';
  end if;
  if to_regclass('legado_oficial.rollback_triggers') is null then
    raise exception 'Recusado: snapshot de rollback ausente (passo 10 antigo?); nao restaurar pela metade';
  end if;

  -- Derruba o modelo novo inteiro (tabelas, funcoes, tipos de public).
  -- Triggers do modelo novo em auth.users que apontem para public caem
  -- junto; auth.users em si nao e tocado.
  drop schema public cascade;
  create schema public;
  -- Dono original do public no Supabase e pg_database_owner; restaurar
  -- se o papel executor puder (sem isso, os grants abaixo ainda valem).
  begin
    if exists (select 1 from pg_roles where rolname = 'pg_database_owner') then
      execute 'alter schema public owner to pg_database_owner';
    end if;
  exception when others then
    raise notice 'Owner do schema public nao restaurado (%); grants reaplicados mesmo assim', sqlerrm;
  end;

  -- Grants originais do schema public (snapshot); sem snapshot de
  -- schema, o minimo historico do Supabase.
  if exists (select 1 from legado_oficial.rollback_grants where objeto = 'schema') then
    for r in select * from legado_oficial.rollback_grants where objeto = 'schema' loop
      execute format('grant %s on schema public to %s%s', r.privilege_type,
                     case when r.grantee = 'PUBLIC' then 'public'
                          else quote_ident(r.grantee) end,
                     case when r.is_grantable then ' with grant option' else '' end);
    end loop;
  else
    grant usage on schema public to public, anon, authenticated, service_role;
  end if;

  -- Tabelas de volta (politicas/grants/RLS viajam; reaplicados abaixo
  -- a partir do snapshot para corrigir qualquer divergencia do periodo
  -- isolado, em que o legado ficou revogado de anon/authenticated).
  foreach v_table in array array[
    'companies', 'user_profiles', 'products', 'sales',
    'sale_items', 'cash_sessions', 'cash_movements'
  ] loop
    if to_regclass('legado_oficial.' || v_table) is not null then
      execute format('alter table legado_oficial.%I set schema public', v_table);
    end if;
  end loop;

  -- TODAS as funcoes legadas de volta para public.
  for r in
    select p.proname, pg_get_function_identity_arguments(p.oid) as args, p.prokind
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'legado_oficial' and p.prokind in ('f', 'p', 'a')
  loop
    if r.prokind = 'a' then
      execute format('alter aggregate legado_oficial.%I(%s) set schema public',
                     r.proname, r.args);
    else
      execute format('alter function legado_oficial.%I(%s) set schema public',
                     r.proname, r.args);
    end if;
  end loop;

  -- Flags RLS originais.
  for r in select * from legado_oficial.rollback_rls loop
    if to_regclass('public.' || r.tablename) is not null then
      execute format('alter table public.%I %s row level security', r.tablename,
                     case when r.rls_enabled then 'enable' else 'disable' end);
      execute format('alter table public.%I %s row level security', r.tablename,
                     case when r.rls_forced then 'force' else 'no force' end);
    end if;
  end loop;

  -- Politicas originais: recria as que faltarem (as que viajaram com a
  -- tabela ja existem e sao mantidas).
  for r in select * from legado_oficial.rollback_policies loop
    if to_regclass('public.' || r.tablename) is not null
       and not exists (select 1 from pg_policies
                       where schemaname = 'public' and tablename = r.tablename
                         and policyname = r.policyname) then
      v_def := format('create policy %I on public.%I for %s to %s',
                      r.policyname, r.tablename, lower(r.cmd), r.roles);
      if r.qual is not null then
        v_def := v_def || format(' using (%s)', r.qual);
      end if;
      if r.with_check is not null then
        v_def := v_def || format(' with check (%s)', r.with_check);
      end if;
      execute v_def;
    end if;
  end loop;

  -- Grants originais de tabela e funcao (snapshot do passo 10).
  for r in select * from legado_oficial.rollback_grants where objeto = 'table' loop
    if to_regclass('public.' || r.nome) is not null then
      execute format('grant %s on table public.%I to %s%s', r.privilege_type,
                     r.nome,
                     case when r.grantee = 'PUBLIC' then 'public'
                          else quote_ident(r.grantee) end,
                     case when r.is_grantable then ' with grant option' else '' end);
    end if;
  end loop;
  for r in select * from legado_oficial.rollback_grants where objeto = 'function' loop
    if to_regprocedure('public.' || r.nome) is not null then
      execute format('grant execute on function public.%s to %s%s', r.nome,
                     case when r.grantee = 'PUBLIC' then 'public'
                          else quote_ident(r.grantee) end,
                     case when r.is_grantable then ' with grant option' else '' end);
    end if;
  end loop;

  -- Triggers originais (inclui cadastro de usuarios em auth.users e em
  -- user_profiles): recria a partir da definicao gravada, qualificando
  -- a funcao em public. Drop antes para ser idempotente.
  for r in select * from legado_oficial.rollback_triggers loop
    v_def := r.definition;
    -- pg_get_triggerdef pode vir sem schema na funcao ou com o schema do
    -- momento do snapshot; normaliza para public.<funcao>(...).
    v_def := regexp_replace(v_def,
      'EXECUTE FUNCTION (legado_oficial\.|public\.)?([a-zA-Z_][a-zA-Z0-9_]*)\(',
      'EXECUTE FUNCTION public.\2(', 'i');
    execute format('drop trigger if exists %I on %I.%I',
                   r.trigger_name, r.table_schema, r.table_name);
    execute v_def;
  end loop;
end $$;

-- Snapshot consumido e view de confirmacao: legado nao existe mais.
drop schema if exists legado_oficial cascade;

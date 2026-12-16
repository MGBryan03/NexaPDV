-- Implantacao oficial NexaPDV - passo 10: isolar o esquema legado.
--
-- Move as 7 tabelas legadas e as funcoes legadas de public para o schema
-- legado_oficial, preservando dados, constraints, politicas e IDs.
-- Nada e apagado neste passo: a exclusao das 8 empresas de teste acontece
-- por NAO copiar os dados delas para o modelo novo (passo 20) e o schema
-- legado so e derrubado no passo 50, apos reconciliacao aprovada.
-- Rollback na copia: 90-rollback-copia.sql devolve as tabelas a public.
--
-- Idempotente: rodar de novo nao faz nada se ja estiver isolado.
-- Executar como postgres (SQL editor do Supabase / psql), nunca como
-- authenticated/anon. Nao desabilita nenhum trigger.

create schema if not exists legado_oficial;
revoke all on schema legado_oficial from public, anon, authenticated;

do $$
declare
  v_table text;
begin
  foreach v_table in array array[
    'companies', 'user_profiles', 'products', 'sales',
    'sale_items', 'cash_sessions', 'cash_movements'
  ] loop
    if to_regclass('public.' || v_table) is not null
       and to_regclass('legado_oficial.' || v_table) is null then
      execute format('alter table public.%I set schema legado_oficial', v_table);
    end if;
  end loop;
end $$;

-- Funcoes legadas (RPCs do app antigo). Assinaturas conferidas no
-- inventario de 16/12/2026; se alguma nao existir, o bloco ignora.
do $$
declare
  v_sig text;
begin
  foreach v_sig in array array[
    'adjust_stock(text, uuid, numeric, text)',
    'finalize_sale(double precision, double precision, double precision, jsonb, text)',
    'finalize_sale(numeric, numeric, numeric, jsonb, text)',
    'handle_new_user_registration()'
  ] loop
    if to_regprocedure('public.' || v_sig) is not null then
      execute format('alter function public.%s set schema legado_oficial', v_sig);
    end if;
  end loop;
end $$;

-- O trigger legado de signup e removido (nao apenas movido): ele criava
-- empresa + perfil 'pendente' a cada cadastro e, em caso de erro, ligava
-- o perfil a uma empresa de teste fixa. O modelo atual nao usa trigger
-- em auth.users (nenhuma das 64 migrations cria um); cadastro novo segue
-- o fluxo do app/onboarding. A funcao fica no legado ate o passo 50.
drop trigger if exists trigger_on_user_signup on auth.users;
drop trigger if exists trigger_on_user_signup on legado_oficial.user_profiles;
comment on schema legado_oficial is
  'Esquema legado do oficial isolado na implantacao (16/12/2026). '
  'Somente leitura operacional; derrubar apenas no passo 50 apos reconciliacao.';

-- Empresa real: ha empresas de teste com o mesmo nome "Bar do Naldo".
-- A real e a de maior volume de vendas (inventario: 648 vendas/225
-- produtos; testes tem no maximo 2 vendas). A view trava a escolha e
-- falha se houver empate no topo.
create or replace view legado_oficial.empresa_real as
with ranked as (
  select c.id, c.name,
         (select count(*) from legado_oficial.sales s where s.company_id = c.id) as vendas,
         rank() over (order by (select count(*) from legado_oficial.sales s
                                 where s.company_id = c.id) desc) as posicao
  from legado_oficial.companies c
  where c.name = 'Bar do Naldo'
)
select id, name, vendas from ranked where posicao = 1;

do $$
declare
  v_count integer;
  v_vendas bigint;
begin
  select count(*), max(vendas) into v_count, v_vendas from legado_oficial.empresa_real;
  if v_count <> 1 or coalesce(v_vendas, 0) < 100 then
    raise exception 'Empresa real ambigua: % candidatas no topo, max vendas %', v_count, v_vendas;
  end if;
end $$;

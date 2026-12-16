-- Implantacao oficial NexaPDV - rollback NA COPIA / pre-virada.
--
-- Devolve as 7 tabelas legadas de legado_oficial para public, derrubando
-- o modelo novo. So faz sentido ANTES da virada (nenhuma operacao nova
-- legitima gravada no modelo novo). Depois da publicacao, rollback e
-- script corretivo preservando transacoes novas (DEPLOYMENT.md 4.9) -
-- nunca restaurar backup por cima.
--
-- Exige confirmacao explicita na mesma sessao:
--   select set_config('implantacao.rollback_confirmado', 'sim', false);

do $$
declare
  v_table text;
begin
  if coalesce(current_setting('implantacao.rollback_confirmado', true), '') <> 'sim' then
    raise exception 'Recusado: defina implantacao.rollback_confirmado=sim';
  end if;
  if to_regclass('legado_oficial.companies') is null then
    raise exception 'Recusado: schema legado_oficial nao existe (ja finalizado?)';
  end if;

  -- Derruba o modelo novo inteiro (tabelas, funcoes, tipos de public).
  drop schema public cascade;
  create schema public;
  grant usage on schema public to public;

  foreach v_table in array array[
    'companies', 'user_profiles', 'products', 'sales',
    'sale_items', 'cash_sessions', 'cash_movements'
  ] loop
    execute format('alter table legado_oficial.%I set schema public', v_table);
  end loop;
end $$;

drop schema if exists legado_oficial cascade;

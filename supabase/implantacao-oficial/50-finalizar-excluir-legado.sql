-- Implantacao oficial NexaPDV - passo 50: excluir o legado (POSTERIOR).
--
-- DECISAO 4.1: este passo NAO faz parte da janela inicial (sabado
-- 19/12/2026). O schema legado_oficial fica isolado/protegido por
-- 7-14 dias apos a estabilidade comprovada; so entao, com confirmacao
-- explicita registrada, ele e derrubado (7 tabelas legadas incl. as
-- empresas de teste, que nunca foram importadas ao modelo novo, e as
-- funcoes legadas). O backup logico externo preserva o estado anterior.
--
-- TRAVAS (todas obrigatorias na mesma sessao; faltando qualquer uma,
-- aborta e nada e excluido):
--   select set_config('implantacao.finalizar_confirmado', 'sim', false);
--   select set_config('implantacao.retencao_7_14_dias_cumprida', 'sim', false);
--   -- 4.5: lista EXATA dos UUIDs das empresas de teste, confirmada
--   -- individualmente fora do git (confirmacao-uuids.md), separada
--   -- por virgula. Sem lista conferindo exatamente com o legado
--   -- (todas as empresas exceto a real confirmada), nada e excluido:
--   select set_config('implantacao.empresas_teste_uuids', '<uuid>,<uuid>,...', false);
-- Irreversivel no banco (reversivel apenas restaurando o backup externo).
do $$
declare
  v_lista text := nullif(btrim(coalesce(
    current_setting('implantacao.empresas_teste_uuids', true), '')), '');
  v_informados uuid[];
  v_no_legado uuid[];
begin
  if coalesce(current_setting('implantacao.finalizar_confirmado', true), '') <> 'sim' then
    raise exception 'Recusado: passo 50 e posterior a janela inicial; defina implantacao.finalizar_confirmado=sim somente apos estabilidade aprovada';
  end if;
  if coalesce(current_setting('implantacao.retencao_7_14_dias_cumprida', true), '') <> 'sim' then
    raise exception 'Recusado: retencao de 7-14 dias do legado nao atestada (implantacao.retencao_7_14_dias_cumprida=sim)';
  end if;
  if to_regclass('legado_oficial.companies') is null
     or to_regclass('legado_oficial.empresa_real_confirmada') is null then
    raise exception 'Recusado: legado isolado/confirmacao de UUID ausentes';
  end if;
  if v_lista is null then
    raise exception 'Recusado: sem lista confirmada de UUIDs de teste (implantacao.empresas_teste_uuids), nada e excluido';
  end if;
  begin
    select array_agg(btrim(x)::uuid) into v_informados
    from unnest(string_to_array(v_lista, ',')) x where btrim(x) <> '';
  exception when invalid_text_representation then
    raise exception 'Recusado: implantacao.empresas_teste_uuids contem valor que nao e UUID';
  end;
  select array_agg(c.id order by c.id) into v_no_legado
  from legado_oficial.companies c
  where c.id not in (select id from legado_oficial.empresa_real_confirmada);
  if (select array_agg(x order by x) from unnest(v_informados) x)
     is distinct from v_no_legado then
    raise exception 'Recusado: lista de UUIDs de teste nao confere exatamente com o legado (% informados, % no legado); nada excluido',
      coalesce(array_length(v_informados, 1), 0),
      coalesce(array_length(v_no_legado, 1), 0);
  end if;
  if not exists (select 1 from public.companies c
                 join legado_oficial.empresa_real_confirmada k on k.id = c.id) then
    raise exception 'Recusado: empresa real confirmada nao esta no modelo novo';
  end if;
end $$;

drop schema if exists legado_oficial cascade;

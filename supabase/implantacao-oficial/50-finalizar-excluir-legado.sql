-- Implantacao oficial NexaPDV - passo 50: finalizar (excluir o legado).
--
-- Derruba o schema legado_oficial inteiro: as 7 tabelas legadas (inclui
-- as 8 empresas de teste, exclusao decidida por Miguel em 16/12/2026) e
-- as funcoes legadas. O Bar do Naldo ja esta no modelo novo (passo 20) e
-- o backup logico externo preserva o estado anterior.
--
-- SO rodar depois de: backup validado + reconciliacao (passo 40) com
-- diferencas zero + aprovacao na janela. Exige confirmacao explicita na
-- mesma sessao:
--   select set_config('implantacao.finalizar_confirmado', 'sim', false);
-- Sem isso, o script recusa. Irreversivel no banco (reversivel apenas
-- restaurando o backup externo). Na copia isolada serve de prova da
-- exclusao limpa das 8 empresas de teste.

do $$
begin
  if coalesce(current_setting('implantacao.finalizar_confirmado', true), '') <> 'sim' then
    raise exception 'Recusado: defina implantacao.finalizar_confirmado=sim apos reconciliacao aprovada';
  end if;
  if not exists (select 1 from public.companies where name = 'Bar do Naldo') then
    raise exception 'Recusado: Bar do Naldo nao esta no modelo novo';
  end if;
end $$;

drop schema if exists legado_oficial cascade;

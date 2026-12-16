# Implantação controlada v1.20.0 — Item 6: Janela de virada Bar do Naldo

> Preparação documental de 16/12/2026. **Nada foi publicado** e
> nenhum acesso à Hostinger/Supabase oficial foi feito nesta
> preparação. Pré-requisitos (frentes separadas, não duplicar aqui):
> inventário, backup verdadeiro + restore isolado e migração
> incremental testada sobre cópia (DEPLOYMENT §4.1–§4.6); roteiro
> Hostinger pronto (`docs/IMPLANTACAO-4-HOSTINGER.md`); autorização
> do estabelecimento e janela combinada.

## Decisões já tomadas (Miguel, 16/12/2026)

- **Empresas de teste + legado (4.1)**: **não excluir no sábado**.
  As empresas de teste simplesmente não são importadas ao modelo novo;
  o schema legado fica isolado/protegido por **7–14 dias após a
  estabilidade** e a exclusão definitiva (passo 50, com travas) é
  passo posterior explícito, com a lista exata de UUIDs conferida
  individualmente (4.5). Sem lista conferindo, nada é excluído.
- **UUID exato (4.5)**: empresa real pelo UUID confirmado manualmente
  fora do git (`confirmacao-uuids.md` privado); nome+volume são só
  verificação adicional. **Backup (4.3)**: final só com operações
  congeladas (incl. integrações que escrevem), pasta nova com
  timestamp, contagens contra o inventário do congelamento — nada
  hardcoded. **Rollback (4.2)**: funcional completo e testado na
  cópia; antes de novas operações restaura o legado integral, após
  novas vendas preserva/reconcilia as transações novas primeiro.
- **Plano do Bar do Naldo**: **Essencial, R$ 100/mês**, provisionado
  exatamente no Essencial na migração — nem acima, nem abaixo. Pelos
  cards dos planos (fonte da verdade): Essencial **sem** Dashboard,
  relatórios, financeiro, CRM/fiado, compras, integrações, cargos
  personalizados, pagamentos divididos e e-commerce. **Exceção
  combinada (16/12/2026)**: personalização de comprovantes (Pro+)
  fica mantida **só para o Bar do Naldo** via concessão individual
  documentada (`company_feature_concessions`, passo 30 com
  `implantacao.empresa_real_uuid` confirmado — sem o parâmetro o
  passo aborta), sem mudar o plano e sem liberar para todo
  Essencial. A validação pós-virada confere que o Naldo acessa só o
  Essencial + essa concessão.

## Bloqueios comerciais (valem antes, durante e depois)

- **Fiscal real bloqueado**: sem provedor homologado, módulo fiscal
  invisível para o cliente, só superadmin Nexa; não prometer NFC-e.
- **Pix automático bloqueado**: sem PSP homologado; Pix apenas
  estático/manual conforme já existente, sem promessa de baixa
  automática.
- **Offline comercial bloqueado**: só piloto autorizado; não vender
  nem ativar offline irrestrito para o cliente nesta virada.

## Roteiro minuto a minuto (janela sugerida: loja fechada)

Horários relativos a **T0** = início da janela combinada (ex.:
22:30). Ajustar os relógios ao combinar; a ordem e os pontos de
decisão não mudam. Responsável único executa; cliente só valida no
passo indicado.

| Quando              | Passo                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T−60                | Conferir pré-requisitos: backup validado + restore isolado OK, scripts incrementais homologados, build oficial gerado, `release:check` aprovado, artefato/configuração do frontend legado preservados (sexta), lista das 8 empresas de teste conferida. Qualquer item falho = **adiar a janela**, avisar o cliente.                                                                                                               |
| T−30                | Avisar o estabelecimento (texto §Comunicação): início em 30 min, sistema indisponível durante a janela, nada a fazer do lado deles.                                                                                                                                                                                                                                                                                               |
| T−10                | Última conferência: ninguém operando o PDV, caixa do dia fechado/conferido pelo cliente, anotações de saldos (estoque de itens-chave, caixa) para reconciliação.                                                                                                                                                                                                                                                                  |
| **T0**              | Início. Registrar horário exato (`T_CUTOVER`) e congelar operação: ninguém vende no sistema até a liberação.                                                                                                                                                                                                                                                                                                                      |
| T+5                 | Backup final pré-virada do oficial (além do já validado) e conferência de tamanho/integridade.                                                                                                                                                                                                                                                                                                                                    |
| T+10                | Aplicar **somente os scripts incrementais homologados** no oficial. Nunca `db push`. Parar em qualquer erro: não improvisar script na hora.                                                                                                                                                                                                                                                                                       |
| T+20                | Provisionar o Bar do Naldo exatamente no plano **Essencial (R$ 100/mês)** (passo 30 com `implantacao.empresa_real_uuid` confirmado na mesma sessão: confere módulos do Essencial e registra a concessão de personalização de comprovantes só desta empresa) e criar a **conta superadmin oficial nova**; trocar todas as credenciais (decisão pendente de execução, ver abaixo). Conferir `platform_staff`: só UUIDs autorizados. |
| T+30                | Publicar as 4 Edge Functions reais no oficial e configurar segredos por nome (item 4, §5); reconfigurar agendamento da outbox e conferir HTTP 200.                                                                                                                                                                                                                                                                                |
| T+35                | **Preservar o legado isolado** (4.1): conferir `legado_oficial` revogado de anon/authenticated/service_role e empresas de teste fora do modelo novo. **Não** rodar o passo 50 nem excluir nada no sábado.                                                                                                                                                                                                                         |
| T+40                | Publicar o build oficial na Hostinger (Node/Nitro) e **só agora** apontar o DNS de `nexapdv.tech`/`www` para a VPS (nunca na sexta: o atalho do Naldo cairia no app novo contra o banco ainda legado; até aqui o domínio serve o sistema antigo), HTTPS, `www` redirecionando para o apex e `/api/health` 200 (item 4, §6; roteiro VPS §1/§5).                                                                                    |
| T+45                | Smoke test do responsável: login superadmin, login do estabelecimento, plano Essencial conferido (sem Dashboard/relatórios/financeiro/CRM/compras/integrações), fiscal invisível ao cliente.                                                                                                                                                                                                                                      |
| T+55                | Checklist de validação pós-virada completo (abaixo), com venda de teste controlada.                                                                                                                                                                                                                                                                                                                                               |
| T+75                | **Ponto de decisão**: tudo verde → liberar para o cliente e monitorar. Falha crítica sem correção homologada → rollback (abaixo), sem insistir na janela.                                                                                                                                                                                                                                                                         |
| T+80                | Comunicar o cliente (texto de conclusão ou de rollback) e registrar versão/commit, `T_CUTOVER`, resultado e observações no DEPLOYMENT §7.                                                                                                                                                                                                                                                                                         |
| T+80 → dia seguinte | Monitorar logs (`saas_system_logs`), erros de autenticação e a primeira operação real; acompanhar abertura de caixa do próximo turno.                                                                                                                                                                                                                                                                                             |

## Checklist de validação pós-virada

Com usuário real do estabelecimento (não só superadmin):

- [ ] **Login**: entra com a credencial nova; sem banner de
      homologação; menu mostra só o Essencial (sem Dashboard,
      relatórios, financeiro, CRM, compras, integrações, fiscal).
- [ ] **Abertura de caixa**: abre com saldo inicial, terminal correto.
- [ ] **Venda**: venda completa no PDV (item, pagamento, baixa de
      estoque) com produto real de teste controlado.
- [ ] **Cancelamento**: cancela a venda de teste (ou item) com a
      permissão/PIN exigidos e confere estorno de estoque/caixa.
- [ ] **Estoque**: saldos conferem com as anotações de T−10,
      considerando a venda/cancelamento de teste.
- [ ] **Comprovante personalizado**: login do Naldo abre Dados do
      Cupom & Impressora com largura/rodapé/código de barras
      editáveis (concessão combinada) e salva; nenhuma outra função
      fora do Essencial aparece (sem fiado/pagamento parcial no
      fechamento, sem matriz de permissões, sem preço online no
      produto, roteiro de implantação sem instalação de terminais).
- [ ] **Impressão**: comprovante imprime no equipamento do cliente
      (se o terminal já estiver homologado — item 5; sem homologação
      física, registrar como pendente, não como aprovado).
- [ ] **Relatórios**: como o Essencial não inclui relatórios,
      conferir que estão **ausentes/bloqueados** para o Naldo e que
      o superadmin Nexa enxerga o necessário para suporte.
- [ ] **Histórico preservado**: vendas, caixas e movimentações
      anteriores à virada presentes e íntegros (amostra conferida).
- [ ] **Empresas de teste/legado**: testes não aparecem no modelo
      novo, legado isolado e revogado preservado para a retenção de
      7–14 dias (exclusão só posterior, passo 50 com travas).
- [ ] **Bloqueios**: fiscal invisível ao cliente, Pix sem promessa
      automática, offline comercial não ativado.

## Rollback

Critério: falha crítica de login, caixa, venda, estoque ou dados
históricos sem correção homologada dentro da janela.

1. Frontend: o symlink de releases só alterna **entre releases
   novas**. Voltar ao sistema antigo exige o par junto, operação
   congelada: banco legado restaurado funcionalmente (item 4
   abaixo) **e** frontend legado republicado do artefato/
   configuração preservados na sexta, com o DNS de volta ao destino
   registrado na sexta se ele mudou — nunca frontend legado contra
   banco novo nem frontend novo contra banco legado (item 4, §7;
   roteiro VPS §6).
2. Banco: script corretivo homologado sobre cópia isolada,
   **preservando transações novas** criadas após a virada — nunca
   restaurar o backup pré-virada por cima apagando operação
   legítima; reconciliar o período.
3. Edge Functions: republicar versão anterior se forem a causa.
4. O legado isolado é a fonte do rollback funcional completo
   (tabelas, funções, trigger de cadastro, políticas/grants/RLS —
   `90-rollback-copia.sql`). Cenário A (antes de novas operações):
   restaurar o legado integral. Cenário B (após novas vendas):
   preservar/reconciliar as transações novas antes de recuperar;
   nunca restaurar backup por cima.
5. **Cron/Outbox/Edge no rollback**: desabilitar as 4 Edge Functions
   novas no oficial (despublicar ou invalidar segredos),
   `cron.unschedule` do job `nexapdv-outbox-processor` conferindo
   `cron.job` limpo, e drenar a outbox (processar o legítimo ou
   registrar pendências para reconciliação — nunca apagar sem
   registro). Limpar o registro das 66 migrations do histórico
   oficial (voltar a 0) e revogar sessões Auth; as senhas novas
   continuam valendo e o Naldo é avisado disso.
6. Comunicar o cliente com o texto de rollback, registrar motivo,
   horários e reconciliação; nova janela só após causa corrigida e
   re-homologada sobre cópia.

## Comunicação ao cliente (textos sugeridos)

**Aviso prévio (véspera):**

> Olá! Amanhã, [data], a partir das [hora], faremos a atualização
> programada do NexaPDV do Bar do Naldo para a nova versão. Durante
> a janela (estimativa de [X]h, com a loja fechada) o sistema fica
> indisponível. Seus produtos, estoque e histórico de vendas serão
> preservados. Ao final, avisamos aqui e pedimos só uma conferência
> rápida de login e caixa. Qualquer dúvida, é só chamar.

**Conclusão:**

> Atualização concluída ✅ O NexaPDV já está na nova versão, no seu
> plano Essencial (R$ 100/mês). Pode entrar com o login novo que te
> passei e conferir a abertura de caixa. Produtos, estoque e
> histórico foram preservados. Nas primeiras horas estarei de olho
> no sistema; se notar qualquer coisa diferente, me chama na hora.

**Rollback (se necessário):**

> Precisamos voltar temporariamente à versão anterior para corrigir
> um ponto que apareceu na atualização. O sistema já está de volta
> como estava, seus dados e vendas estão preservados e nada muda no
> seu plano. Combinamos uma nova janela assim que a correção estiver
> testada. Desculpe o transtorno e obrigado pela paciência.

## Decisões pendentes do responsável (Miguel)

- [ ] Data/hora da janela e autorização do estabelecimento.
- [ ] Criar a conta **superadmin oficial nova** (e-mail/credencial
      definidos por ele, fora de chat/repo) e **trocar todas as
      credenciais** na subida — contas atuais são de teste.
- [ ] Confirmar manualmente, no arquivo privado fora do git, o UUID
      da empresa real e a lista exata de UUIDs de teste (regerar/
      conferir com o backup final do congelamento).
- [ ] Confirmar forma de cobrança do Essencial R$ 100/mês
      (vencimento/forma de pagamento) — o plano já está decidido.
- [ ] Decidir se o terminal/impressora do cliente entra nesta janela
      ou só após a homologação física do item 5.

Decidido e **não** pendente: legado preservado isolado por 7–14 dias
(sem exclusão no sábado; passo 50 posterior com travas e lista de
UUIDs); plano Essencial R$ 100/mês provisionado exatamente no
Essencial; fiscal/Pix/offline comercial bloqueados.

## Cronograma de verificações — 46 itens (seção 6 do Relatório Final)

Fonte única do checklist da janela (o roteiro VPS aponta para cá, sem
duplicar). Avisos que valem para todos os dias: **não excluir o
legado** na janela inicial; **preservar transações novas** em caso de
falha; **CI verde do commit definitivo** antes de buildar; **UUID
confirmado** manualmente; **rollback funcional testado** na cópia.

### Registro da janela (preencher durante a execução)

| Campo                                  | Valor |
| -------------------------------------- | ----- |
| Commit aprovado (CI verde)             |       |
| Backup final (pasta com timestamp)     |       |
| Inventário do congelamento             |       |
| Responsável / horários (T0, liberação) |       |
| Resultado da reconciliação (passo 40)  |       |
| Cenário de rollback, se houver (A/B)   |       |
| Decisão final e comunicação ao Naldo   |       |

### Sexta 18/12/2026 — preparação (11 + 11a–11e)

- [ ] 1. Commit definitivo registrado e CI verde desse commit.
- [ ] 2. UUID da empresa real confirmado manualmente (arquivo privado
      fora do git) e lista de UUIDs de teste conferida.
- [ ] 3. Integração GitHub → Supabase oficial desativada no painel.
- [ ] 4. SSH da VPS funcionando e snapshot pré-instalação criado.
- [ ] 5. DNS atual de `nexapdv.tech`/`www` registrado (destino do
      rollback), TTL baixado para 300s e registro novo só preparado:
      **não apontar para a VPS na sexta** (só no T+40 de sábado);
      backup do artefato/configuração do frontend legado preservado.
- [ ] 6. Node 22 + Caddy + firewall + systemd no ensaio oficial
      acessado pelo túnel SSH (`127.0.0.1:3000`, sem DNS público):
      health 200, `/auth`, faixa de dev ausente — não prova login
      contra o banco oficial ainda legado.
- [ ] 7. Build oficial de ensaio com `release:check` verde e hash
      registrado + ensaio autenticado separado contra homologação/
      dev isolado (nunca o oficial legado), com variáveis/artefatos
      separados e proibição de misturar os dois.
- [ ] 8. Backup recente + restore de prova + harness da cópia
      (incl. rollback funcional) verdes.
- [ ] 9. Superadmin oficial novo e troca de credenciais preparados;
      variáveis/segredos oficiais em mãos (fora de git/chat).
- [ ] 10. Naldo avisado: sábado cedo, testes no fim de semana, uso
      real na segunda; contato confirmado.
- [ ] 11. Plano de congelamento definido, incluindo integrações que
      escrevem; responsáveis e horários registrados.
- [ ] 11a. **Auth (sexta)**: `site_url`/redirects oficiais conferidos
      no painel, plano de revogação de sessões no congelamento e
      senhas novas preparadas fora de chat/git; lembrar que, em
      rollback, as senhas novas continuam valendo (DEPLOYMENT §7B).
- [ ] 11b. **Storage (sexta)**: inventário de buckets/objetos do
      oficial (contagem e tamanho por bucket; vazio também se
      registra) e cópia externa do que existir, com hashes — o
      backup lógico de tabelas não contém binários.
- [ ] 11c. **Homologação às 66 migrations**: harness da cópia verde
      com o total de arquivos = 66 homologadas (incl. caso sintético
      de saldo histórico 7.3) **antes** de fechar o commit da CI
      definitiva; migration nova depois disso reabre a homologação.
- [ ] 11d. **CI definitiva (sexta)**: CI verde do commit definitivo
      registrada (run + commit no registro da janela); build oficial
      só desse commit, hash do artefato anotado.
- [ ] 11e. **Pré-voo de saldo (sexta, somente leitura)**: consulta do
      README de `supabase/implantacao-oficial/` executada —
      `payment_method` distintos, vendas com `amount_paid < total` e
      saldo pendente, ausência de `status`/`remaining_amount` no
      legado; resultado registrado sem UUIDs.

### Sábado 19/12/2026 — virada, bar fechado (20 + 21a–21d)

- [ ] 12. T0 registrado; operação congelada (incl. integrações).
- [ ] 13. Inventário do congelamento gerado (contagens atuais).
- [ ] 14. Backup final em pasta nova com timestamp (`--final`),
      contagens batendo com o inventário do congelamento.
- [ ] 15. Restore de prova do backup final na cópia isolada.
- [ ] 16. UUID real reconferido contra o backup final.
- [ ] 17. Passo 10 com UUID confirmado (legado isolado + snapshot
      de rollback gravado).
- [ ] 18. **66 migrations em ordem, como postgres**, sobre o `public` vazio (nunca `db push` sobre o legado); contagem conferida arquivo a arquivo.
- [ ] 19. Passo 20: dados do Bar do Naldo no Essencial.
- [ ] 20. Passo 30: superadmin oficial novo; `platform_staff` único.
- [ ] 21. Passo 40: reconciliação com diferenças zero — incluindo
      `amount_paid_soma`, `saldo_pendente_soma` e `vendas_com_saldo`
      (7.3) — registrada; saldo divergente = não liberar.
- [ ] 21a. **Hashes explícitos (sábado)**: SHA-256 do backup final,
      do artefato oficial deployado e do Caddyfile/unit conferidos
      contra os registrados na sexta e anotados no registro da
      janela; divergência = parar.
- [ ] 21b. **Storage no congelamento**: inventário repetido e
      conferido contra o de sexta; objetos novos copiados com hash.
- [ ] 21c. **Auth no congelamento**: sessões ativas revogadas antes
      da troca; login novo do Naldo e do superadmin testados só na
      validação pós-virada.
- [ ] 21d. **Histórico de migrations**: pós-virada, registrar as 66
      como aplicadas no histórico do oficial (nenhuma ferramenta pode
      tentar reaplicar); em rollback, limpar o registro (voltar a 0).
- [ ] 22. Legado preservado e revogado; passo 50 **não** executado;
      empresas de teste fora do modelo novo, nada excluído.
- [ ] 23. Edge Functions publicadas; segredos oficiais por nome.
- [ ] 24. Outbox agendada e HTTP 200 conferido.
- [ ] 25. Deploy na VPS com o artefato **oficial** de hash
      conferido (nunca o de homologação); restart OK.
- [ ] 26. DNS apontado para a VPS só agora (T+40), com **página de
      manutenção no Caddy** do apontamento até a liberação; HTTPS no
      domínio, `www` → apex, `/api/health` 200. Liberação só após
      **≥ 2× o TTL** (300s ⇒ ≥ 10 min) e **resolução externa**
      conferida (apex e `www` no destino novo fora da VPS).
- [ ] 27. Smoke login superadmin.
- [ ] 28. Login do Naldo: menu só Essencial, fiscal invisível.
- [ ] 29. Abertura de caixa + venda de teste controlada +
      cancelamento e estoque conferidos.
- [ ] 30. Histórico preservado (amostra) e saldos conferem.
- [ ] 31. Decisão liberar × rollback (cenário A/B) registrada e
      Naldo comunicado.

### Domingo 20/12/2026 — testes com o acesso do Naldo (8)

- [ ] 32. Logs da VPS e do Supabase sem erros de autenticação.
- [ ] 33. Atalho do Naldo abre o sistema novo; login dele funciona.
- [ ] 34. Abertura de caixa com o acesso dele.
- [ ] 35. Venda de teste com o acesso dele.
- [ ] 36. Estoque e histórico conferidos por ele.
- [ ] 37. Impressão/terminal conferidos ou pendência registrada.
- [ ] 38. Fiscal/Pix automático/offline comercial seguem bloqueados;
      plano continua exatamente o Essencial.
- [ ] 39. Decisão: uso real na segunda ou corretivo/rollback;
      registro atualizado.

### Segunda 21/12/2026 — uso real acompanhado (7)

- [ ] 40. Abertura de caixa do primeiro turno acompanhada.
- [ ] 41. Primeira venda real conferida.
- [ ] 42. Baixa de estoque da venda real confere.
- [ ] 43. Movimentações/fechamento de caixa conferidos.
- [ ] 44. Logs e erros monitorados no primeiro dia.
- [ ] 45. Cobrança do Essencial (R$ 100/mês) com vencimento definido.
- [ ] 46. Registro final da janela e revisão de 7–14 dias agendada
      para decidir o passo 50 (não executar ainda).

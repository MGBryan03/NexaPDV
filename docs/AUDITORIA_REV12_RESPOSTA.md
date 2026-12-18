# Auditoria Revisão 12 — resposta (18/12/2026, véspera da virada)

Base: `0e2af6b` (72 migrations). Veredito da auditoria: **aprovado
para os preparativos finais de implantação**; publicação condicionada
à homologação definitiva, CI aprovada e recuperação validada. Sem
funcionalidade nova e **sem 73ª migration** (nenhum bloqueio crítico
demonstrado). Oficial (Bar do Naldo/Hostinger) **intocado**; workflow
ativo ainda sem `billing-database` (cópia é do Miguel — integração
sem permissão `workflows`). Virada: sábado 19/12/2026, 7h, bar
fechado, condicionada às evidências (CI verde + backup definitivo
restaurado); se falhar, adia.

## 3.1 Padronização das 72 migrações — resolvido, mantido

Contagem derivada dos arquivos (`supabase/migrations/*.sql` = 72) e
conferida em harness, teste financeiro PG, DEPLOYMENT, histórico,
janela do Naldo, roteiro da VPS e README da implantação. Relatórios
anteriores (Rev9–Rev11) ficam como histórico datado, não roteiro.
Nada a alterar nesta resposta; a contagem continua 72.

## 3.2 Primeira venda pós-migração — implementado + ressalva fechada

O harness já provava, sobre a cópia do legado migrada às 72, como
proprietário autenticado no Essencial: próximo nº de venda/cupom,
líquido histórico, categorias, primeira venda nova, idempotência,
baixa de estoque, comprovante e cancelamento/reversão.

**Ressalva da Rev12** (a sessão de caixa era preparada/reutilizada
direto na cópia): o `harness-copia.mjs` agora também prova abertura e
fechamento pelo **fluxo normal da aplicação** — as RPCs
`open_cash_session_tx`/`close_cash_session_tx` que o front chama
(`src/repositories/cash.repository.ts`), como proprietário
autenticado, logo após o bloco da primeira venda:

1. Fecha pela RPC todas as sessões abertas do proprietário (a da
   primeira venda e o caixa antigo aberto do histórico — a RPC de
   abertura recusa com caixa aberto, como na aplicação; na cópia do
   backup de 16/12 o caixa antigo fechou com esperado de
   R$ 1.263,00 e diferença zero ao contar o esperado). Contado =
   esperado, sempre com justificativa válida; retorno conferido com
   o mascaramento do fechamento cego (esperado/diferença podem vir
   `null` sem visão gerencial — a linha no banco é a verdade).
2. Abre nova sessão pela RPC (abertura R$ 50,00, mesmo terminal),
   conferindo `pending_cash`: restante coerente com as alocações e
   esperado inicial = abertura menos o total baixado na abertura
   (na cópia: nenhuma pendência, esperado R$ 50,00).
3. Fecha a nova sessão pela RPC (esperado/contado/diferença
   coerentes, diferença zero) e confere que nenhuma sessão do
   proprietário resta aberta.

Resultado real sobre o backup existente: **harness 56/56 PASS**
(era 52/52; +4 checks Rev12), incluindo rollback funcional e passo
50 com travas. Repetir no backup definitivo do congelamento. Na
janela, o tratamento do caixa antigo aberto (contar/fechar e com que
valor) continua decisão do Miguel/Naldo — o harness prova que o
fluxo normal fecha, não decide o valor contado real.

## 3.3 Indicadores gerenciais do Caixa — corrigido (migration 72)

Mantido como auditado: `get_commercial_indicators`/
`get_dashboard_indicators` e views de relatórios exigem cargo com
visão de custo (proprietário/gerente/financeiro) além do plano Pro+;
Caixa bloqueado; CRM Business/Enterprise preservado com custo
mascarado. Provado em PG real descartável (**232/232**, Rev11). Sem
mudança nesta resposta.

## 4.1 Ativação do workflow financeiro — ação exclusiva do Miguel

Único bloqueio de publicação reproduzido pela auditoria. O preparado
(`docs/ci/ci-quality-gate.yml`) tem `billing-database` executável e
`commercial-approval` dependendo dos quatro jobs; o ativo
(`.github/workflows/ci-quality-gate.yml`) ainda não. `release:check`
bloqueia a publicação pré-cópia; aprovação anterior à cópia não
autoriza publicar.

Miguel, nesta ordem:

1. Copiar o corpo de `docs/ci/ci-quality-gate.yml` para
   `.github/workflows/ci-quality-gate.yml` (conferir
   `billing-database:` e `needs: [quality, database,
   billing-database, e2e]`), commit e push.
2. **Confirmar no GitHub que o environment `commercial-approval`
   tem required reviewers configurados** — o YAML declarar aprovação
   manual não basta sem a proteção no repositório.
3. Executar a pipeline completa do commit congelado (quality,
   database, billing-database, e2e), conferir os relatórios
   (database/e2e pelo log) e aprovar exatamente esse commit.
4. Congelar o commit aprovado — qualquer push depois invalida a
   evidência e exige CI/aprovação novas.

Simulação local pós-cópia nesta resposta (cópia temporária do
preparado sobre o ativo, restaurada em seguida, nada commitado em
`.github/workflows`): os 6 arquivos de teste que leem o workflow
verdes (**54/54**), incluindo igualdade total docs/ci × ativo — após
a cópia, o quality verdeia sem ajuste extra de código.

## 5.1 Rótulo enganoso do passo de concorrência — corrigido

O passo que executa `scripts/phase39-real-pg-concurrency.mjs` dizia
"(230 checks)"; os **232 checks** são do script financeiro
(`scripts/billing-rev8-real-pg.mjs`). Corrigido em
`docs/ci/ci-quality-gate.yml`:

- "Concorrência em PostgreSQL real **(Fase 39)**" (sem contagem
  alheia);
- "Cobrança Rev8/Rev9 em PostgreSQL real **(232 checks)**".

Testes pré/pós-cópia atualizados mantendo a lógica
(`phase39-ci-pipeline`, `residual-prepilot-u3-ci-env`): pré-cópia o
ativo mantém "(70 cenários)"; pós-cópia igualdade total docs/ci ×
ativo e o rótulo de 232 checks no passo de cobrança (provado na
simulação do §4.1). Interpretar evidências pelo script executado,
não só pelo título.

## 5.2 Contagem fixada em 72 — mantida de propósito

Harness e testes exigem exatamente 72 como proteção da release
congelada. Uma 73ª migration exigiria nova homologação completa;
só entra com bloqueio crítico demonstrado. Nenhum apareceu: a
ressalva do §3.2 fechou só com harness, sem migration.

## 6. Pós-virada (expressamente depois, não esquecido)

| Pendência | Momento |
|---|---|
| Restrição integral de leitura de custos por cargo | Pós-virada, antes da oferta ampla |
| Proteção completa contra reconstrução do fechamento cego | Pós-virada, observadas as permissões concedidas |
| Hash do PIN do gerente (hoje texto em tabela privada com rate-limit) | Pós-virada |
| Interface de confirmação de contas a pagar das compras | Homologação do Business (fora do Essencial) |
| Backup automático próprio (agendamento, criptografia, externo, monitoramento) | Após a implantação (check-in terça 22/12) |
| Homologação física do Electron/Windows e periféricos | Antes da distribuição desktop |
| Integração fiscal real | Após homologação específica |
| Pix automático | Após homologação específica |

Não anunciar proteção integral de custo nem de fechamento cego
enquanto a leitura company-wide das tabelas subjacentes existir
(§5.5 da Rev11). Fiscal e Pix automático continuam não vendáveis até
homologar; legado isolado por 7–14 dias após a virada, sem excluir
na janela; sem PITR (decisão registrada, não reabrir).

## 8. Checklist do Miguel — 0/8

Somente ações cuja autorização/execução depende dele:

- [ ] Ativar o workflow financeiro no GitHub (§4.1, incl. required
      reviewers do `commercial-approval`)
- [ ] Executar a CI definitiva e conferir os resultados
- [ ] Aprovar e congelar o commit validado
- [ ] Criar o novo snapshot da VPS Hostinger (válido durante a janela)
- [ ] Definir o vencimento da assinatura do Naldo (Essencial
      R$ 100/mês; única exceção: personalização de comprovantes)
- [ ] Confirmar a janela de manutenção com o cliente
- [ ] Decidir o tratamento das anomalias históricas sem alterar
      dados indevidamente (troco alto, caixa antigo aberto — o fluxo
      normal fecha, §3.2 —, estoque negativo)
- [ ] Autorizar a liberação ou o rollback após os testes

## 9. Cronograma condicionado às evidências

- **Sex 18/12** — congelamento definitivo: ativar workflow, aprovar
  a CI, confirmar snapshot, ensaiar infraestrutura, congelar versão.
- **Sáb 19/12, 7h** — implantação oficial: congelar gravações,
  backup definitivo, restauração isolada, harness sobre o backup
  final, 72 migrations, reconciliação (diferenças zero), publicação
  e testes com o acesso do Naldo (abertura de caixa e primeira
  venda reais pelo fluxo normal).
- **Dom 20/12** — homologação complementar: acesso do Naldo,
  conferências operacionais, backup manual.
- **Seg 21/12** — primeira operação comercial acompanhada: vendas,
  estoque, caixa, comprovantes e fechamento monitorados.
- **Ter 22/12** — rotina própria de backup: agendamento,
  criptografia, armazenamento externo e monitoramento de falhas.

Condição de liberação: se a CI falhar ou o backup definitivo não
restaurar corretamente, **adia a virada** — cronograma não autoriza
publicar sem evidência.

## 12. Decisões da auditoria — acatadas

| Decisão | Recomendação | Estado |
|---|---|---|
| Novas funcionalidades | Não | Acatado — esta resposta não adiciona nenhuma |
| 73ª migration | Não, salvo bloqueio crítico | Acatado — nenhuma criada |
| Congelar a v1.20.0 | Sim, após aprovação da CI | Aguarda §4.1 (Miguel) |
| Implantação de sábado | Sim, condicionada às verificações | Sáb 19/12 7h, §9 |
| Contratar PITR | Não neste momento | Mantido; backup lógico validado + externo |
| Alterar DNS | Não | Mantido (nginx atual, legado 3000, novo 3001) |
| Excluir o legado | Não | Retenção isolada 7–14 dias |
| Distribuir Electron | Adiar | Naldo usa o atalho web; desktop após homologação |
| Backup automático próprio | Após a virada | Ter 22/12 |
| Expansão comercial | Preparar | Depois da implantação acompanhada |

## Evidências desta resposta

- Harness completo sobre a cópia do backup existente: **56/56 PASS**
  (4 checks novos Rev12 §3.2; repetir no backup definitivo).
- Simulação pós-cópia do workflow: **54/54** nos testes que leem o
  workflow; ativo restaurado, `.github/workflows` não commitado.
- Vitest completo **595/595** (54 arquivos), typecheck limpo, lint
  0 erros (13 warnings pré-existentes), build:dev OK.
- Sem migration nova (72), oficial intocado, sem segredos/UUID/IP
  no git.

# Auditoria Revisão 11 — resposta (18/12/2026, véspera da virada)

Base: `c096b9d` (71 migrations). Remoto conferido antes: nenhum commit
novo do Miguel; workflow ativo ainda sem `billing-database`.
**Contagem oficial final: 72 migrations** (a §5.4 exigiu a 72ª,
cirúrgica). Oficial (Bar do Naldo/Hostinger) **intocado**; dev em
72/72. Sem PITR (decisão já registrada, não reabrir); legado não
excluir na janela (retenção 7–14 dias, passo 50 só depois).

## 5.1 Workflow financeiro — cópia é do Miguel

- Ativo (`.github/workflows/ci-quality-gate.yml`): quality/database/
  e2e/commercial-approval, `needs: [quality, database, e2e]`, rótulo
  "(70 cenários)". Preparado (`docs/ci/`): + job executável
  `billing-database`, `needs` com os quatro, rótulo "(230 checks)".
- `release:check` bloqueia a publicação sem o job no ativo (provado
  pelo teste Rev10 com probe). Aprovação anterior à cópia NÃO autoriza
  publicar.
- Correção da armadilha do diagnóstico de sexta: `phase39-ci-pipeline`
  e `residual-prepilot-u3` aceitam exatamente os dois estados
  (pré-cópia 3 jobs/rótulo antigo; pós-cópia 4 jobs/230 checks +
  igualdade total docs/ci × ativo). Qualquer outra divergência
  reprova. Simulação local pós-cópia (cópia temporária, restaurada):
  os três testes verdes — após Miguel copiar, o quality verdeia sem
  ajuste extra.
- **Cópia + CI + aprovação são do Miguel** (integração sem permissão
  `workflows`): copiar o corpo de `docs/ci/ci-quality-gate.yml` para
  `.github/workflows/`, conferir `billing-database:` e o `needs`,
  rodar a CI completa do commit congelado (olhar database/e2e pelo
  log — a cópia não explica vermelhos anteriores nesses jobs) e
  aprovar exatamente esse commit.

## 5.2 Contagem padronizada em 72, derivada dos arquivos

DEPLOYMENT (runner/R5/histórico), checklist da janela, VPS sábado e
README da implantação estavam em 70/71 misturados; todos em **72**.
Os testes (`audit-rev10-ops`, QA70, QA71, Rev9, Rev8) não fixam mais
número: derivam de `supabase/migrations/*.sql` e exigem harness, PG e
docs operativos na mesma contagem — doc velha reprova. Resposta
Rev10 (69) e QA matriz 17/12 (71/230) ficam como histórico datado,
não roteiro.

## 5.3 Harness decisivo — primeira venda sobre a cópia migrada

Obrigatório no `harness-copia.mjs` (backup existente, cópia PGlite):
próximo nº venda = maior histórico + 1 (648 → 649), próximo cupom
inicializado (649), pagamentos históricos sem líquido = 0 (0),
categorias formais = categorias dos produtos (3 = 3, nenhum produto
sem categoria) e, sobre a cópia já migrada às 72, como proprietário
autenticado no Essencial: **primeira venda nova registrada** com
número contínuo pelo contador, **segundo envio idempotente** sem
duplicação, **baixa de estoque** correta, **comprovante** com o
número semeado e **cancelamento/reversão** devolvendo o estoque.
Achado da execução: faltava o stub `extensions.pgcrypto` na cópia
(no Supabase já existe; sem ele o audit log do checkout quebra) —
adicionado só ao prelude da cópia local. Resultado real: **harness
52/52 PASS** (inclui rollback funcional e passo 50 com travas).

## 5.4 Caixa Pro+ sem indicadores gerenciais (migration 72)

`202612180001_audit_rev11_caixa_sem_indicadores.sql`: backend alinhado
à matriz (`access-matrix.ts`) — `get_commercial_indicators`/
`get_dashboard_indicators` e `qa71_reports_access` (views de
relatórios) exigem `qa71_can_view_cost` (proprietário/gerente/
financeiro) além do plano Pro+; `can_sell`/`close_cash` saíram do
gate. `vw_commercial_sale_facts` mantém o caminho do CRM Business+
(atendimento lê fatos com custo mascarado; Caixa Pro, sem CRM, vê
zero linhas). Essencial já bloqueado pelo plano, continua. Risco de
véspera avaliado: correção cirúrgica só de leitura gerencial, sem
tocar checkout/caixa/vendas do Essencial. Provada em PG real
descartável com sessões authenticated (**232/232**): Caixa Pro
negado em indicadores/dashboard/views, Essencial negado, cargos
permitidos seguem, CRM do Caixa Business preservado. Aplicada no
dev: **72/72** confirmadas.

## 5.5 Custos/fechamento cego reconstruíveis — residual estrutural

Leitura company-wide de tabelas subjacentes (produtos/vendas/
pagamentos) ainda permite a operador da mesma empresa reconstruir
custo e esperado do fechamento cego por fora da interface/RPCs.
**Não anunciar proteção integral** de custo nem de fechamento cego
enquanto isso existir. Decisão registrada: correção estrutural
(colunas/views por cargo) é **pós-virada**, com desenho próprio —
não inventar migração estrutural na véspera. Para o Naldo
(proprietário, Essencial) o risco prático é baixo; com operadores de
caixa, considerar na autorização de uso.

## 5.6 Compras/contas a pagar e PIN — pós-virada

- `confirm_purchase_receipt_payable` sem UI do financeiro: não
  bloqueia o Essencial (sem compras contratado); registrado para a
  homologação do Business, pós-virada.
- PIN do gerente em texto na tabela privada `company_manager_pins`
  (rate-limit persistido já existe): guardar só **hash do PIN**
  (representação criptográfica adequada) é pós-virada.

## Checklist Rev11 — 30 itens (dono/status)

Status: ✅ feito/provado · ⏳ janela (sábado) · 👤 Miguel.

### A — Homologação definitiva (8)

| ID | Item | Dono | Status |
|---|---|---|---|
| A1 | Ativar workflow billing-database no GitHub | Miguel | 👤 copiar docs/ci (5.1) |
| A2 | Padronizar roteiros/testes na contagem real (72) | Dexter | ✅ derivado dos arquivos |
| A3 | Verificações obrigatórias de contadores no harness | Dexter | ✅ 5.3 |
| A4 | Harness completo às 72 sobre a cópia | Dexter | ✅ 52/52 (backup existente; repetir no backup final) |
| A5 | Nova venda sobre a cópia do legado migrado | Dexter | ✅ idempotência/estoque/cupom/reversão |
| A6 | Conferir rollback funcional | Dexter | ✅ no harness (cópia 2) |
| A7 | CI completa do commit definitivo | Miguel | 👤 após a cópia |
| A8 | Aprovação humana e relatórios registrados | Miguel | 👤 só o commit congelado |

### B — Infraestrutura (6)

| ID | Item | Dono | Status |
|---|---|---|---|
| B1 | Novo snapshot da VPS e validade na janela | Miguel | 👤 painel Hostinger (o de 17/12 expirou) |
| B2 | Preservar aplicação antiga e Nginx | Dexter/Miguel | ✅ roteiro; conferir na janela |
| B3 | Testar maintenance 503 e proxy privado | Dexter | ⏳ ensaio na janela |
| B4 | Portas 3000/3001 e Node 22 | Dexter | ✅ preparado 17/12, legado intacto |
| B5 | Executar release:check | Dexter | ⏳ bloqueia até A1; verde só pós-cópia |
| B6 | Artefato oficial e SHA-256 | Dexter | ⏳ do commit aprovado (A7/A8) |

### C — Implantação oficial (10)

| ID | Item | Dono | Status |
|---|---|---|---|
| C1 | Congelar gravações e ativar manutenção | Miguel/Dexter | ⏳ sábado cedo, bar fechado |
| C2 | Inventário atualizado e backup definitivo | Dexter | ⏳ no congelamento |
| C3 | Hashes e cópia externa criptografada | Dexter | ⏳ do backup definitivo |
| C4 | Restaurar backup definitivo isolado | Dexter | ⏳ antes do destrutivo |
| C5 | Confirmar UUID do Bar do Naldo | Dexter | ✅ confirmado; reconferir no backup final |
| C6 | Isolar e preservar schema legado | Dexter | ⏳ passo 10; legado não excluir |
| C7 | Aplicar as 72 migrations pelo runner | Dexter | ⏳ DEPLOYMENT §4.10, nunca db push |
| C8 | Importar e reconciliar histórico | Dexter | ⏳ passos 20/40, diferenças zero |
| C9 | Essencial, vencimento e concessão de comprovantes | Miguel/Dexter | ⏳ vencimento = decisão do Miguel |
| C10 | Super Admin novo, MFA, Edge Functions e segredos | Miguel/Dexter | ⏳ na janela, fora de git/chat |

### D — Liberação comercial (6)

| ID | Item | Dono | Status |
|---|---|---|---|
| D1 | Validar autenticação e permissões | Dexter/Miguel | ⏳ com o acesso do Naldo |
| D2 | Abertura de caixa e primeira venda | Dexter/Miguel | ⏳ provado na cópia (A5); repetir real |
| D3 | Estoque, comprovantes, estorno e cancelamento | Dexter/Miguel | ⏳ provado na cópia; repetir real |
| D4 | Bloqueio dos módulos não homologados | Dexter | ✅ fiscal/Pix automático fora; Essencial à risca |
| D5 | Decisão liberar ou rollback | Miguel | 👤 sábado, com evidências |
| D6 | Comunicar o Naldo e acompanhar | Miguel | 👤 janela + fim de semana de testes |

Dependências só do Miguel: A1/A7/A8 (cópia, CI, aprovação), B1
(snapshot), C9 (vencimento), anomalias históricas (troco alto, caixa
antigo aberto, estoque negativo), comunicar a janela ao Naldo e D5.
Sem PITR confirmado; backup lógico definitivo + cópia externa +
restore isolado são a proteção (Auth/Storage não voltam pelo backup
lógico — limites no DEPLOYMENT).

# Fase 39 — Unidade 4: Playwright (39.7), fluxos por módulo (39.8) e viewports (39.13)

Data: 14/12/2026. Base: `main` 5b9716f (Unidade 3). Sem credencial E2E de
homologação neste ambiente (`E2E_USER_EMAIL`/`E2E_USER_PASSWORD` ausentes) —
o fluxo autenticado ficou estruturado e **skipped com motivo claro**, sem
inventar credencial e sem tocar produção.

## 39.7 — Specs Playwright de rotas reais

Novos arquivos em `e2e/` (o spec legado da Fase 33 foi mantido):

| Spec | Cobre | Resultado |
| --- | --- | --- |
| `fase39-rotas-publicas.spec.ts` | `/`→`/site`, CTA→`/auth`, `/download`, 404; `/auth` título/campos obrigatórios/validação nativa (vazio, e-mail inválido, senha <6); modos cadastro (`?mode=up` e clique), recuperação e volta; **proteção de rota: as 18 rotas de `_authenticated` redirecionam para `/auth` sem sessão** | 12/12 passed |
| `fase39-viewports.spec.ts` | 39.13 (abaixo) | 13/13 passed |
| `fase39-fluxo-autenticado.spec.ts` | login → navegação nos 16 módulos → abrir caixa (se fechado) → produto único → PDV → produtos/vendas; `/pdv` nos 4 viewports. Só roda com `E2E_USER_EMAIL`+`E2E_USER_PASSWORD` | 3 skipped (motivo explícito) |
| `nexapdv-critical-flows.spec.ts` (Fase 33) | smoke login + fluxo autenticado legado | 1 passed, 1 skipped |

**Total Playwright: 26 passed, 4 skipped, 0 failed** (Chromium, dev server
local porta 8181, ~1,3 min).

Observação de teste: o clique de troca de modo no `/auth` pode preceder a
hidratação (SSR) e se perder; os testes repetem o clique até o modo trocar
(`expect(...).toPass`), sem mascarar falha real — se o botão estivesse
quebrado, o teste falharia após os retries.

## 39.13 — Viewports

1366×768, 1920×1080, tablet 768×1024 e celular 390×844 × páginas-chave
públicas (`/site`, `/auth`, `/download`): sem overflow horizontal
(`scrollWidth − clientWidth ≤ 1px`), elemento crítico visível e dentro da
largura da viewport, submit do login tocável no celular e campos editáveis.
12 screenshots de evidência gerados em `test-results/fase39-viewports/`
(1,1 MB, diretório já ignorado pelo git — não versionados).

### Bug real de UI encontrado e corrigido

O header do `/site` estourava horizontalmente em tablet (103px) e celular
(26px): nav `md:flex` + logo + dois CTAs não cabem em 768px, e os dois CTAs
não cabem em 390px. Correção mínima em `src/routes/site.tsx`: nav só a
partir de `lg`, CTA "Cadastrar Empresa" oculto abaixo de `sm` (o hero já tem
"Criar Conta da Minha Empresa"). A tabela comparativa já tinha
`overflow-x-auto` e não expandia a página. Regressão coberta pelos testes
de viewport acima (falhavam antes, passam depois).

Telas autenticadas nos 4 viewports: pendentes da credencial E2E (spec já
escrito em `fase39-fluxo-autenticado.spec.ts`).

## 39.8 — Matriz de fluxos por módulo

Legenda: ✅ evidência executada · 🟡 parcial/estruturado · ⏳ pendente de
dependência (credencial, físico ou serviço externo).

| Módulo | Unitário (vitest) | Integração PG real | E2E público (U4) | E2E autenticado | Lacuna / classificação |
| --- | --- | --- | --- | --- | --- |
| Autenticação | ✅ permissões/sessão (permissions-matrix) | ✅ RLS/status (U3) | ✅ `/auth` completo + guard 18 rotas | 🟡 spec pronto, skipped | ⏳ login real depende de credencial de homologação |
| Empresa/onboarding | ✅ segmentos/licenciamento (39.5) | ✅ isolamento multi-tenant (U3) | ✅ cadastro `?mode=up` renderiza/valida | 🟡 navegação estruturada | ⏳ criar empresa real = credencial + não-destrutivo |
| Usuários | ✅ matriz de permissões | ✅ RLS por papel (U3) | ✅ rota protegida | 🟡 idem | ⏳ convite/PIN gerente = credencial |
| Produtos | ✅ estoque/custo (38.3/38.8, 39.5) | ✅ RPCs oficiais (U3) | ✅ rota protegida | 🟡 cadastro estruturado | ⏳ CRUD UI = credencial |
| PDV/vendas | ✅ carrinho/pagamentos/estorno (38.13/38.15, 39.5) | ✅ concorrência/idempotência (U3 39.9) | ✅ rota protegida | 🟡 venda estruturada | ⏳ venda UI + periféricos físicos (impressora/balança) |
| Caixa | ✅ esperado gaveta/DRE (38.14/38.16) | ✅ abertura/fechamento (U3) | ✅ rota protegida | 🟡 abertura condicional estruturada | ⏳ fechamento UI = credencial |
| Estoque | ✅ disponível/negativo (38.3/38.4) | ✅ guard trigger (U3) | ✅ rota protegida (via produtos) | 🟡 conferência estruturada | ⏳ inventário UI = credencial |
| Compras | ✅ recebimento/custo médio (38.7/38.8) | ✅ recebimento→estoque→pagável (U3) | ✅ rota protegida | 🟡 navegação estruturada | ⏳ fluxo UI completo = credencial |
| CRM/clientes | ✅ pontos/cashback/fiado (39.5) | 🟡 via vendas/fiado (U3) | ✅ rota protegida | 🟡 navegação estruturada | ⏳ tela CRM = credencial |
| Financeiro | ✅ baixas/parcelas/inadimplência (38.16/38.17) | ✅ contas a pagar/receber (U3) | ✅ rota protegida | 🟡 navegação estruturada | ⏳ baixa UI = credencial |
| Relatórios | ✅ consistência dashboard×relatório (38.17) | ✅ agregações (U3, desempenho 39.11) | ✅ rota protegida | 🟡 navegação estruturada | ⏳ exportação UI = credencial |
| Pedidos online/integrações | ✅ omnichannel/outbox (38.10–38.12) | ✅ webhook/idempotência (U3) | ✅ rota protegida | 🟡 navegação estruturada | ⏳ PSP Pix/fiscal reais = segredos/provedor (pendências Fase 38) |
| Fiscal | ✅ bloqueio honesto sem adaptador (38.19) | 🟡 máquina de estados | ✅ rota protegida | 🟡 navegação estruturada | ⏳ provedor + certificado reais |
| Offline | ✅ fila/lease/política (38.18) | ✅ sync/idempotência (U3) | 🟡 indicador não exercitado sem login | 🟡 não estruturado (exige sessão + rede controlada) | ⏳ credencial + cenário offline real |
| Desktop (Electron) | 🟡 build web OK | — | ✅ `/download` público | — | ⏳ packaging Windows + periféricos = máquina do Miguel |
| Super admin | ✅ permissões (is_superadmin) | ✅ elevação só via banco (U3) | ✅ rota protegida | 🟡 fora da navegação comum (exige conta superadmin) | ⏳ conta superadmin de homologação |

Resumo: a camada de regras/integração está coberta por vitest (266 testes) e
Postgres real (U3); a camada UI pública e o guard de rotas estão provados
nesta unidade; **toda a UI autenticada depende de uma única dependência: a
credencial E2E de homologação** — com ela, `npm run test:e2e` executa os 4
testes hoje skipped sem mudar código.

## Verificação da unidade

- `npx playwright test`: **26 passed, 4 skipped** (motivos acima).
- typecheck, lint (0 erros), vitest e build: ver registro da unidade no
  commit (executados antes do push).
- `.github/workflows` não tocado (sem permissão).
- Produção Supabase: nenhuma escrita; testes rodaram contra dev server local
  com fallback de env, sem sessão.

## Pendências

1. Credencial E2E de homologação (`E2E_USER_EMAIL`/`E2E_USER_PASSWORD`) para
   executar login→caixa→produto→venda→estoque e viewports autenticados.
2. Homologação física: desktop Windows (packaging), impressora/balança,
   cenário offline real.
3. Segredos/provedores já pendentes da Fase 38 (Pix PSP, fiscal) limitam
   integrações/fiscal a comportamento honesto/bloqueado.

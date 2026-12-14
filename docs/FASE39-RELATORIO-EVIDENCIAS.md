# Fase 39 — Relatório de evidências final (39.20)

Data: 14/12/2026. Versão do app: **1.20.0** (`package.json`).
Base da fase: `main` b2c6050. Commits da fase: b671116 + 9214108 (U1),
9b0e1a4 (U2), 5b9716f (U3), 6d3e54c (U4) e o commit desta Unidade 5.
Ambiente de execução: VM Linux (1,5 CPU compartilhada), Node v24.22.1
local (engines ≥22.12.0), Chromium headless do Playwright, Postgres
embarcado (PGlite/WASM) e PostgreSQL 19 real descartável local.
**Nenhum teste escreveu no Supabase de produção**; a única alteração em
produção da fase foi a migration corretiva `202612140008` (U3), aplicada
e conferida (banco em 52 migrations).

## Resultados reais por unidade

| Unidade | Escopo | Evidência executada |
| --- | --- | --- |
| U1 | 39.1 dependências, 39.14 Electron/porta, setup Playwright | typecheck 0, lint 0 erros, vitest 191/191, build OK, e2e 1 passed/1 skipped |
| U2 | 39.5 unitários de borda, 39.3/39.4 | +56 testes → **247/247**, 11 bugs corrigidos com regressão, zero `any`/`ts-ignore` |
| U3 | 39.6 integração, 39.9 concorrência, 39.10 falhas, 39.11/39.12 desempenho | vitest **266/266**; PG real **70/70** cenários; relatório 50k 4,73s p95 (meta 5s, sem folga) |
| U4 | 39.7 Playwright, 39.8 matriz, 39.13 viewports | **26 passed / 4 skipped** (credencial E2E ausente), bug de overflow do `/site` corrigido |
| U5 | 39.2 instalação, 39.15/39.16 checklists, 39.17 updates, 39.18 CI patch, 39.19 monitoramento | typecheck 0, lint 0 erros (14 warnings pré-existentes), vitest **268/268** (20 arquivos), build OK, `GET /api/health` provado no preview (503 degraded sem env, sem dado sensível), Playwright reexecutado 26 passed/4 skipped |

## Bugs reais encontrados e corrigidos na fase

U1: `tw-animate-css` nunca importado (animações sem CSS); `desktop:dev`
esperando porta 5173 (Electron nunca subia); app empacotado sem bundle
caía para o site hospedado; configs divergentes do electron-builder;
handlers de log inexistentes. U2: 11 bugs de borda (reembolso negativo,
teto de modalidade estourado, parser pt-BR, BR Code Pix inválido, CRM
criando saldo com lançamento negativo, link WhatsApp quebrado etc.).
U3: cancelamento simultâneo com mesma chave de idempotência retornava
erro em vez de replay (5/10 → 10/10). U4: overflow horizontal do header
do `/site` em tablet/celular. U5: update nunca baixava
(`downloadUpdate` ausente); guarda de operação crítica nunca acionada
pela UI; instalar sem download/backup; backup pré-update sem o banco
offline; base de update aceitava HTTP; diagnóstico desktop com saúde
fixa em `true`; `/download` anunciando versão 1.0.0 e compatibilidades
não homologadas.

## Classificação objetiva — itens 39.1–39.19

Legenda: **Aprovada** (evidência executada) · **Parcial** · **Pendente**
(falta execução/dependência) · **Desabilitada** (bloqueio honesto) ·
**Dependência externa** · **Reprovada** (nenhum item).

| Item | Classificação | Base |
| --- | --- | --- |
| 39.1 Dependências | Aprovada | auditoria, lock sincronizado; `npm audit` roda no CI (registry local bloqueado) |
| 39.2 Instalação reproduzível | Aprovada (docs/comandos conferidos) | execução por terceiro em máquina limpa: Pendente |
| 39.3 `any`/`ts-ignore` | Aprovada | varredura zero |
| 39.4 Limpeza pontual | Aprovada | mortos removidos; ligar flags no CI é decisão pendente |
| 39.5 Unitários | Aprovada | 247→268 testes |
| 39.6 Integração | Aprovada | PGlite com migrations reais, RLS provada |
| 39.7 Playwright | Parcial | público aprovado; autenticado Pendente de credencial E2E |
| 39.8 Matriz por módulo | Parcial | idem 39.7 (matriz na U4) |
| 39.9 Concorrência | Aprovada | PG real 70/70 |
| 39.10 Falhas | Parcial | software aprovado; físico (energia/periférico) Pendente |
| 39.11/39.12 Desempenho | Aprovada com ressalva | relatório 50k no limite da meta — vigiar |
| 39.13 Viewports | Parcial | públicos aprovados; autenticados Pendente de credencial |
| 39.14 Electron/porta | Parcial | código aprovado; packaging Windows Pendente físico |
| 39.15 Checklist Windows | Pendente | matriz entregue, execução física do Miguel |
| 39.16 Periféricos | Pendente | matriz entregue; nenhuma compatibilidade anunciada |
| 39.17 Atualizações | Parcial | cliente corrigido; certificado + feed publicado = Dependência externa |
| 39.18 CI | Parcial | patch completo em `docs/ci/`; aplicação = ação do Miguel (sem permissão workflows) |
| 39.19 Monitoramento | Parcial | `/api/health` + diagnóstico real; alertas/uptime = Dependência externa |

## Classificação por módulo (resumo da matriz U4 + U5)

| Módulo | Classificação |
| --- | --- |
| Autenticação, Empresa/onboarding, Usuários | Parcial (regras/RLS aprovadas; UI autenticada pendente de credencial E2E) |
| Produtos, Estoque, Compras, CRM, Financeiro, Relatórios, Caixa | Parcial (idem; integração PG aprovada) |
| PDV/vendas | Parcial (concorrência/idempotência aprovadas; venda UI + periféricos pendentes) |
| Pedidos online/integrações | Parcial (outbox/webhook aprovados; Pix PSP real = Dependência externa) |
| Fiscal | **Desabilitada** honestamente sem provedor/certificado reais (Dependência externa) |
| Offline | Parcial (fila/lease/sync aprovados; cenário físico real pendente) |
| Desktop/Electron | Parcial (código aprovado; Windows/periféricos/update físico pendentes) |
| Super admin | Parcial (permissões aprovadas; conta de homologação pendente) |

## Pendências (donos)

**Miguel:** aplicar o patch de CI (`docs/ci/`, Node 22 + required checks);
executar os checklists físicos 39.15/39.16 no Windows com periféricos;
fornecer credencial E2E de homologação (destrava 39.7/39.8/39.13
autenticados); decidir certificado de assinatura e publicar o feed de
updates; segredos/provedores da Fase 38 (Pix PSP, fiscal,
`SAAS_BILLING_WEBHOOK_SECRET`, `ALLOWED_ORIGINS`).
**Vigiar:** relatório mensal a 50k SKUs no limite da meta; CI segue em
Node 20 até o patch ser aplicado (funciona, mas fora do engines).

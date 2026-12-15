# Relatório Técnico de Homologação — NexaERP / NexaPDV (Fase 39)

- **Versão avaliada:** `1.20.0` (`tech.nexapdv.desktop`)
- **Data de execução:** 15/12/2026
- **Ambiente de execução:** Windows (estação local isolada, sem acesso a banco de produção)
- **Motores de banco testados:**
  - PostgreSQL 19.0 nativo descartável (`embedded-postgres`, UTF-8, conexões `pg.Client` paralelas independentes)
  - PostgreSQL embarcado WASM (`PGlite` com `pgcrypto` e `pg_trgm`)
  - SQLite local offline (`electron/offline-db.cjs`)
- **Runtime Desktop / Navegador:** Electron `44.12.2` / Node `24.20.0` (instalador NSIS `NexaPDV-Setup-1.20.0.exe`, 138,2 MB) e Chromium (Playwright)
- **Migrations aplicadas:** 50 migrations versionadas (`supabase/migrations/*.sql`) executadas sequencialmente do zero

---

## 1. Taxonomia Oficial de Classificação

| Classificação | Significado |
| :--- | :--- |
| **Aprovada** | Implementada e testada |
| **Reprovada** | Teste apresentou falha |
| **Pendente** | Ainda não foi testada |
| **Parcial** | Apenas parte do fluxo foi validada |
| **Desabilitada** | Indisponível comercialmente |
| **Dependência externa** | Aguarda provedor ou equipamento |

---

## 2. Classificação Objetiva por Funcionalidade

| Funcionalidade / Módulo | Classificação | Evidência Técnica Executada | Observações / Pendências |
| :--- | :--- | :--- | :--- |
| **01. Autenticação e Sessão** | **Aprovada** | `phase39-modules-homologation.test.ts` + `phase39-integration.test.ts` | Sessão resolve `auth.uid()` e empresa vinculada com RLS ativo |
| **02. Empresa, Filiais e Permissões (RLS)** | **Aprovada** | `phase39-integration.test.ts` (isolamento entre empresas distintas) | Bloqueio entre tenants validado no PostgreSQL real |
| **03. Usuários, Cargos e Convites** | **Aprovada** | `phase39-modules-homologation.test.ts` | Criação de cargos e convite de membros validados |
| **04. Produtos, Preços e Lotes** | **Aprovada** | `phase39-modules-homologation.test.ts` + `EXPLAIN` em 50k itens | Cadastro, lote com validade e busca por barcode/trigram validados |
| **05. PDV — Venda, Pagamento Misto e Cancelamento** | **Aprovada** | `checkout_sale_v2`, `phase39-real-pg-concurrency.mjs` (`10/10`) | Dinheiro + PIX, idempotência e estorno concorrente sem duplicidade |
| **06. Caixa — Abertura, Suprimento, Sangria e Fechamento** | **Aprovada** | `open_cash_session_tx` e `cash_movements` auditados | Conciliação e movimentações de gaveta validadas |
| **07. Estoque e Movimentações** | **Aprovada** | `adjust_stock` + concorrência última unidade (`10/10`) | Bloqueio de saldo negativo comprovado sob conexões paralelas |
| **08. Compras e Recebimento** | **Aprovada** | `create_purchase_order_tx` + recebimento concorrente (`10/10`) | Entrada única garantida mesmo com dois recebimentos simultâneos |
| **09. CRM, Pontos, Cashback e Fiado** | **Aprovada** | `phase39-modules-homologation.test.ts` | Cadastro de cliente, limite de crédito e fidelidade validados |
| **10. Financeiro e Relatórios** | **Parcial** | Lançamentos financeiros e DRE testados; `p95=2.160,5ms` em 50k itens | Fluxo transacional validado; falta otimizar agregação analítica para catálogos >= 50k produtos |
| **11. Integrações Omnichannel e Outbox Webhooks** | **Dependência externa** | `create_omnichannel_order_tx`, workers paralelos (`10/10`), backoff e DLQ | Núcleo e outbox validados; aguarda homologação com credenciais reais de PSP/parceiro externo |
| **12. Operação Offline e Sincronização** | **Aprovada** | `phase39-integration.test.ts` + `phase39-failure-resilience.test.ts` | Fila persistida, recuperação de lease expirado e replay idempotente (`10/10`) |
| **13. Aplicativo Desktop Electron (Runtime e Segurança)** | **Aprovada** | `phase39-auto-updater.test.ts` + `electron/main.cjs` / `preload.cjs` | `contextIsolation`, `sandbox`, servidor local `127.0.0.1`, backup antes de update e canais `stable`/`beta` |
| **14. Instalador Windows e Assinatura Comercial** | **Dependência externa** | `phase39-windows-installer.test.ts` + `NexaPDV-Setup-1.20.0.exe` | Instalador NSIS sem elevação validado; aguarda certificado digital Authenticode (`CSC_LINK`) |
| **15. Impressoras Térmicas (58mm/80mm), Gaveta e Balança** | **Dependência externa** | `phase39-peripherals.test.ts` (`parseScaleBarcode`, layout 58/80mm, pulso RJ11) | Lógica e protocolos validados; aguarda homologação física nos equipamentos reais |
| **16. Emissão Fiscal (NFC-e / NF-e)** | **Desabilitada** | Políticas de comercialização e escopo atual | Não disponibilizada comercialmente nesta versão |
| **17. Monitoramento Operacional e Privacidade** | **Aprovada** | `phase39-health.test.ts` + `phase39-operational-monitoring.test.ts` | `/api/health` sem dados sensíveis, diagnóstico local e sanitização de CPF/CNPJ/e-mail/token |

---

## 3. Resumo das Evidências Executadas

1. **Concorrência Real (Etapa 39.9):** `70/70` execuções paralelas em PostgreSQL 19.0 nativo (`pg.Client` independentes com `Promise.all`) sem race conditions (`ultima_unidade_2_caixas`, `pdv_x_ecommerce`, `dois_cancelamentos`, `dois_webhooks_mesmo_pagamento`, `dois_workers_outbox`, `dois_recebimentos_mesma_compra`, `sync_offline_repetido`).
2. **Desempenho e Metas (Etapas 39.11 e 39.12):**
   - **1.000 produtos:** Barcode `p95=0,9ms` | Nome `p95=0,6ms` | Checkout `p95=32,0ms` | Relatório `p95=74,0ms`.
   - **10.000 produtos:** Barcode `p95=0,4ms` | Nome `p95=2,9ms` | Checkout `p95=5,4ms` | Relatório `p95=362,8ms`.
   - **50.000 produtos:** Barcode `p95=0,3ms` (`Index Scan`) | Nome `p95=3,4ms` (`Bitmap Index Scan`) | Checkout `p95=7,5ms` | Relatório `p95=2.160,5ms`.
3. **Interfaces e Viewports (Etapa 39.13):** `13/13` testes Playwright aprovados em `1366x768`, `1920x1080`, `768x1024` (tablet) e `390x844` (celular).
4. **Pipeline de CI (Etapa 39.18):** `.github/workflows/ci-quality-gate.yml` atualizado com todas as **14 etapas** + job `windows-installer-homologation` e bloqueio de publicação em caso de falha.

---

## 4. Falhas Encontradas e Pendências

- **Falhas corrigidas durante a homologação:**
  1. Texto da vitrine (`src/routes/site.tsx`) ajustado para não sugerir compatibilidade universal de periféricos sem homologação física.
  2. Pipeline de CI (`ci-quality-gate.yml`) corrigida para executar migrations reais, RLS, concorrência paralela, Playwright e build Windows.
- **Pendências registradas antes de escala comercial:**
  1. Adquirir certificado digital Authenticode (`CSC_LINK`) para assinatura do instalador Windows e atualizações.
  2. Homologar fisicamente modelos específicos de impressora térmica (58mm/80mm), gaveta RJ11 e balança comercial.
  3. Validar integração com credenciais reais de provedor Pix/e-commerce em ambiente sandbox externo.
  4. Executar teste de instalação em máquina Windows limpa sem ferramentas de desenvolvimento.
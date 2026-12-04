# FASE 35 — Auditoria Final, Prontidão Comercial e Plano de Implantação (NexaPDV / NexaERP)

**Versão Avaliada:** `1.20.0`  
**Data da Auditoria:** 04/12/2026  
**Escopo:** Revisão integral das Fases 01 a 34, validação de limites comerciais, plano de migração Hostinger/Supabase, rollback, preparação jurídica e piloto controlado.

---

## 1. Auditoria de Conclusão (Fases 01 a 34)

| Fase | Escopo / Funcionalidade | Classificação | Evidência Técnica & Observações |
| :--- | :--- | :--- | :--- |
| **01–06** | Autenticação, Multi-tenant (`company_id`), RBAC (Papéis e Permissões), Cadastro de Produtos, Categorias e Clientes | **Implementada e homologada** | Isolamento por `company_id` em repositórios, middlewares Supabase e guards de rota (`usePermissions.ts`). |
| **07–12** | Frente de Caixa (PDV), Carrinho, Descontos, Abertura/Fechamento de Caixa, Sangria/Suprimento e Cupom Não Fiscal | **Implementada e homologada** | `pdv.tsx`, `caixa.tsx`, `PaymentModal.tsx`, `Receipt.tsx` e testes unitários de regras de negócio. |
| **13–18** | Controle de Estoque, Movimentações, Compras, Fornecedores, Devoluções e Estornos | **Implementada e homologada** | `compras.tsx`, `purchasing.service.ts`, `RefundModals.tsx` com rastreabilidade de lote/movimentação. |
| **19–22** | Financeiro ERP (Contas a Pagar/Receber, Fluxo de Caixa, DRE Gerencial), Dashboard e Relatórios Exportáveis (CSV/PDF) | **Implementada e homologada** | `FinancialManagement.tsx`, `financial-erp.service.ts`, `reports.service.ts`, `reportExport.ts`. |
| **23–25** | CRM, Crediário / Fiado do Cliente (`CustomerLedgerModal`), Cupons Promocionais e Segmentos Comerciais | **Implementada e homologada** | `clientes.tsx`, `crm.service.ts`, `CouponsSection.tsx`, `business-segments.ts`, `operacao.tsx`. |
| **26** | Arquitetura Offline-First, Fila Idempotente (`client_operation_id`), Cache Local e Sincronização | **Implementada e homologada** | `offline-sync.service.ts`, `OfflineSyncIndicator.tsx`, proteção contra duplicidade no replay. |
| **27** | Desktop App Windows (Electron), Impressão Silenciosa e Inicialização Automática | **Implementada, aguardando homologação física** | `electron/main.cjs`, `electron/preload.cjs`, `DesktopStationPanel.tsx`. Validado em código/build; pendente teste em hardware Windows físico. |
| **28** | Motor Fiscal (NFC-e / NF-e), DANFE Térmica 58/80mm, Contingência e Regras Tributárias | **Dependente de serviço externo** | Requer Certificado Digital A1 válido do cliente, CSC/Token SEFAZ e credenciamento na SEFAZ estadual. Sem certificado/SEFAZ, bloqueia emissão oficial (nunca simula nota fiscal válida). |
| **29** | Meios de Pagamento, PIX Dinâmico, Conciliação e Gateways Externos | **Dependente de serviço externo** | PIX estático/copia-e-cola homologado localmente; PIX dinâmico/webhook e TEF/cartão dependem de credenciais do PSP/adquirente do cliente (sem confirmação automática indevida). |
| **30** | Integrações Externas, Webhooks e APIs | **Parcialmente implementada / Dependente de serviço externo** | Estrutura de chaves e conectores em `integracoes.tsx` e `integrations.service.ts`; conectores externos exigem credenciais de terceiros. |
| **31** | E-commerce / Vitrine Digital e Recebimento de Pedidos | **Implementada, aguardando homologação** | Recebimento de pedidos e fluxo operacional implementados; publicação pública depende de domínio/configuração do lojista. |
| **32** | Observabilidade, Captura de Erros, Auditoria Administrativa e Super Admin SaaS | **Implementada e homologada** | `superadmin.tsx`, `superadmin.service.ts`, `observability.ts`, `error-capture.ts`. |
| **33** | Regras Comerciais, Assinaturas, Planos, Limites por Tenant e Reconciliação | **Implementada e homologada** | `subscription.service.ts`, `commercial-reconciliation.service.ts`, `minha-assinatura.tsx`, `phase33-commercial-rules.test.ts`. |
| **34** | Hardening Desktop, Periféricos (58/80mm, HID, Gaveta RJ11), Canais Hostinger (`stable`/`beta`) e Diagnóstico Sanitizado | **Implementada, aguardando homologação física** | Validado em build/typecheck; pendente execução física em terminal Windows com impressora térmica, gaveta e balança reais. |

---

## 2. Inventário Comercial (Disponível para Venda Hoje)

### Módulos Homologados para Comercialização Imediata
1. **Frente de Caixa (PDV):** Venda rápida, leitor de código de barras HID, desconto por item/total, múltiplos pagamentos, impressão térmica 58mm/80mm.
2. **Estoque & Compras:** Cadastro de produtos/variações, controle de saldo mínimo, entrada de compras, fornecedores e devoluções.
3. **Controle de Caixa:** Abertura, sangria, suprimento, conferência cega/detalhada e fechamento por operador/turno.
4. **Usuários e Permissões (RBAC):** Perfis pré-definidos e customizáveis (`RoleEditorModal`) com controle granular por ação.
5. **Dashboard & Relatórios:** Indicadores em tempo real, curva ABC, vendas por período/operador/pagamento e exportação.
6. **CRM & Crediário:** Cadastro de clientes, histórico de compras, limite de crediário/fiado e cupons de desconto.
7. **Financeiro ERP:** Contas a pagar e receber, categorias financeiras, fluxo de caixa e DRE gerencial.
8. **Segmentos Comerciais:** Perfis adaptados para Varejo, Alimentação/Delivery, Serviços e Distribuidoras.
9. **Operação Offline & Desktop Windows:** Venda contínua sem internet com fila idempotente (`client_operation_id`), executável Windows NSIS e impressão silenciosa.
10. **Administração SaaS (Super Admin):** Gestão multiempresa, licenças, planos, limites, chamados, comunicados e logs de auditoria.

### Módulos com Ressalva / Dependência Externa (Anunciar com Transparência)
- **Fiscal (NFC-e / NF-e):** Disponível mediante fornecimento de Certificado Digital A1 e credenciamento SEFAZ do estabelecimento.
- **Integrações / PIX Dinâmico / E-commerce:** Disponíveis conforme contratação de PSP/gateway e configuração de domínio/credenciais externas.

---

## 3. Estrutura de Planos Comerciais (Preservando Contratos Atuais)

Os planos abaixo são configuráveis sem alterar automaticamente mensalidades de clientes legados (`grandfathered` / condições contratuais preservadas):

| Plano | Usuários | Terminais | Filiais | Módulos Inclusos | Suporte & Trial |
| :--- | :---: | :---: | :---: | :--- | :--- |
| **NexaPDV Essencial** | Até 2 | 1 | 1 | PDV, Caixa, Produtos/Estoque básico, Clientes, Relatórios básicos | Trial 7 dias • Suporte Chat/Ticket |
| **NexaPDV Pro** | Até 5 | Até 3 | 1 | Essencial + CRM/Crediário, Cupons, Offline/Desktop, Impressão Cozinha | Trial 14 dias • Suporte Prioritário |
| **NexaERP Business** | Até 15 | Até 8 | Até 3 | Pro + Financeiro ERP Completo, Compras, Fornecedores, DRE, Fiscal* | Trial 14 dias • Suporte Prioritário + Onboarding |
| **NexaERP Enterprise** | Ilimitado | Sob medida | Sob medida | Business + Multi-filial avançado, API/Webhooks, SLA dedicado | Implantação Assistida • Gerente de Conta |
| **NexaCommerce** | Até 5 | 1 | 1 | Catálogo Online, Gestão de Pedidos Web, Estoque integrado, Clientes | Trial 14 dias • Suporte Chat/Ticket |
| **Nexa Omnichannel** | Até 20 | Até 10 | Até 5 | NexaERP Business + NexaCommerce + Integrações completas | Implantação Assistida • SLA Estendido |

*\*Módulo Fiscal sujeito a Certificado A1 e credenciamento SEFAZ.*

---

## 4. Migração da Versão Antiga (Hostinger / Banco de Produção)

1. **Regra de Ouro:** Nunca sobrescrever o banco de produção pelo banco de desenvolvimento; nunca excluir tabelas antigas sem verificar retenção fiscal/contábil (mínimo 5 anos para documentos fiscais).
2. **Passo a Passo de Migração Segura:**
   - **Etapa 1 (Inventário & Dump):** Exportar backup completo (`pg_dump` / snapshot Supabase + backup de `public_html/` na Hostinger) e registrar contagem de linhas (`companies`, `products`, `sales`, `sale_items`, `customers`, `cash_registers`, `financial_transactions`).
   - **Etapa 2 (Cópia Isolada / Staging):** Restaurar o backup em projeto/schema isolado de homologação.
   - **Etapa 3 (Migrações Incrementais):** Aplicar migrações SQL idempotentes (`CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`) preservando IDs originais, saldos de estoque e históricos financeiros.
   - **Etapa 4 (Reconciliação Numérica):** Comparar antes vs. depois:
     - Total de registros por tabela;
     - Soma total de vendas (`SUM(total_amount)`);
     - Saldo total de estoque (`SUM(stock_quantity)`) e saldo financeiro.
   - **Etapa 5 (Janela de Manutenção):** Comunicar indisponibilidade prevista (janela recomendada: madrugada, 15 a 30 min) e só executar em produção após aprovação explícita do desenvolvedor.

---

## 5. Estratégia de Implantação & Rollback (Preservando Vendas Novas)

### Implantação Controlada
1. Backup validado (banco + arquivos Hostinger) -> 2. Aplicação das migrações aprovadas -> 3. Build estável (`npm run typecheck && npm run test && npm run build`) -> 4. Publicação em homologação -> 5. Teste ponta a ponta -> 6. Publicação manual em `public_html/` (após aprovação explícita) -> 7. Atualização de 1 terminal piloto -> 8. Monitoramento 48h -> 9. Expansão gradual.

### Rollback Sem Perda de Transações
- **Aplicação Web / Desktop:** Reverter arquivos estáticos da Hostinger para o pacote anterior (`backup-prev-release.zip`) e manter o instalador anterior disponível em `downloads/stable/` se necessário.
- **Banco de Dados:** **Não** restaurar snapshot antigo sobre transações novas realizadas após o deploy. Em caso de falha pós-implantação, aplicar **migração corretiva incremental (forward-fix)** ou desabilitar via feature flag o módulo afetado, preservando 100% das vendas, pagamentos e operações offline sincronizadas.

---

## 6. Preparação Jurídica e Operacional (Requisitos & Minutas Base)

> **Aviso Legal:** As diretrizes abaixo constituem estrutura operacional e minuta base, devendo passar por **revisão jurídica e contábil** antes da assinatura comercial.


# Relatório Oficial de Prontidão Comercial — NexaERP / NexaPDV v1.20.0 (Etapa 40.20)
**Data de Emissão:** 15 de Dezembro de 2026  
**Versão Avaliada:** `v1.20.0` (Branch `release/v1.20.0`)  
**Autor / Responsável Técnico:** Miguel Bryan Silva de Oliveira  
**Natureza deste Documento:** Decisão documentada de engenharia e governança interna (não constitui certificação externa ou auditoria independente).

---

## 1. Classificação Oficial do Produto

| Status | Significado | Aplicação na `v1.20.0` |
| :--- | :--- | :--- |
| **[X] APROVADO PARA PILOTO** | Recursos selecionados liberados para operação acompanhada (`release_channel = 'pilot'`) e comercialização controlada dos planos essenciais homologados. | **STATUS VIGENTE DA RELEASE `v1.20.0`** |
| [ ] Aprovado para produção irrestrita | Todos os módulos e integrações externas liberados em escala. | Aguardando conclusão do piloto real (7–14 dias), homologação fiscal SEFAZ, Pix PSP e assinatura Authenticode do instalador. |
| [ ] Reprovado | Bloqueios críticos abertos impedem operação comercial. | Não se aplica (bloqueios críticos mitigados ou isolados por feature flags). |

---

## 2. Escopo Funcional: Módulos Aprovados × Módulos Desabilitados

### 2.1 Módulos Aprovados (Disponíveis para Operação Controlada / Piloto)
- **PDV / Frente de Caixa:** Abertura/fechamento cego de caixa, sangria, suprimento, venda rápida, leitor HID, pagamento misto, divisão de conta e cancelamento auditado.
- **Catálogo, Produtos e Estoque:** Cadastro completo, importação CSV com pré-visualização obrigatória e bloqueio de sobrescrita silenciosa (`Etapa 40.11`), kardex transacional (`stock_movements`) e inventário.
- **Compras e Fornecedores:** Entrada de mercadorias com atualização auditável de estoque e integração com contas a pagar.
- **Financeiro Operacional:** Contas a pagar, contas a receber, fluxo de caixa, DRE gerencial e reconciliação de turnos.
- **CRM, Relatórios e Usuários/RBAC:** Gestão de clientes/crediário, relatórios gerenciais exportáveis e controle de acesso por cargos canônicos e RLS multiempresa.
- **Governança Super Admin e Demonstração:** Administração comercial completa sem SQL manual (`Etapa 40.9`), ambiente demonstrativo isolado (`Etapa 40.7`) e indicadores SaaS (`Etapa 40.19`).

### 2.2 Módulos Desabilitados / Bloqueados por Padrão (Não Comercializáveis na `v1.20.0`)
- **Emissão Fiscal (`NFC-e` / `NF-e`):** Bloqueado por padrão (`fiscal` desabilitado) até homologação em ambiente SEFAZ e testes com certificado digital A1 real.
- **Confirmação Automática de Pagamentos (Pix PSP / TEF):** Não liberado para liquidação automática sem homologação em sandbox e produção com provedor autorizado.
- **Operação Offline Irrestrita:** Restrita exclusivamente a estabelecimentos explicitamente habilitados no piloto controlado (`Etapa 40.16`).
- **E-commerce White Label / Omnichannel em Escala:** Bloqueado para venda geral até validação ponta a ponta com loja piloto.

---

## 3. Evidências de Engenharia, Testes e Rastreabilidade (Fases 35–40)
- **Qualidade Estática e Build:** `npm run typecheck` (`tsc --noEmit`) com **0 erros**; build de produção validado.
- **Suíte Automatizada (Vitest + PostgreSQL):** Mais de **316 testes unitários, de integração e E2E** aprovados (incluindo isolamento RLS multiempresa, RBAC canônico, concorrência de estoque/caixa, reconciliação financeira, importação CSV validada e KPIs SaaS).
- **Migração e Integridade de Dados:** Scripts de auditoria antes/depois (`scripts/phase40-migration-verify.mjs`) e extração delta de contingência (`scripts/phase40-export-delta.sql`).
- **Operação, Suporte e Jurídico:**
  - POP de Implantação em 10 etapas (`docs/POP_IMPLANTACAO_CLIENTES.md`)
  - 11 Manuais Operacionais em linguagem simples (`docs/manuais/`)
  - Política de Suporte e Matriz P1–P5 (`docs/POLITICA_SUPORTE_SLA.md`)
  - Minutas Contratuais, Privacidade LGPD e Conformidade (`docs/juridico/`)
  - Protocolo de Piloto e Critérios de Interrupção (`docs/PILOTO_HOMOLOGACAO_V1_20.md` e `docs/CRITERIOS_INTERRUPCAO_PILOTO.md`)
  - Roteiro de Publicação Hostinger em 12 etapas (`docs/ROTEIRO_PUBLICACAO_HOSTINGER_V1_20.md`)

---

## 4. Riscos Remanescentes e Tratamento dos 15 Pontos de Revisão
1. **Reconstrução do banco, RPCs, RLS e RBAC (Itens 1–5):** Mitigados pelas migrações consolidadas (Fases 27–38), hardening de `SECURITY DEFINER`, segregação por cargo e verificação automatizada.
2. **Validação de pagamentos, estoque e duplicidade online/offline (Itens 6–11):** Mitigados por ledger único de estoque, chaves de idempotência (`client_sale_id`) e restrição do modo offline apenas a clientes autorizados no piloto.
3. **Concorrência, integrações externas, backup e instalador Electron (Itens 12–15):**
   - *Risco remanescente 1:* O instalador Windows (`NexaPDV-Setup-1.20.0.exe`) ainda exige assinatura digital **Authenticode** oficial para eliminar alertas do Windows SmartScreen em máquinas de terceiros.
   - *Risco remanescente 2:* Periféricos físicos (impressoras térmicas específicas, balanças seriais e gavetas) exigem validação presencial em hardware real durante o piloto.
   - *Risco remanescente 3:* Integrações externas (Pix PSP, SEFAZ e e-commerce) permanecem desabilitadas até homologação individual.

---

## 5. Dependências Externas e Infraestrutura Necessária
- **Hospedagem Web (Frontend SPA):** Hostinger com HTTPS ativo, redirecionamento SPA configurado e cabeçalhos de segurança.
- **Backend, Autenticação e Banco de Dados:** Supabase / PostgreSQL com RLS ativo, backups diários habilitados e Edge Functions implantadas.
- **Estação do Cliente (Estabelecimento):** Computador Windows 10/11 (mínimo 4 GB RAM, ideal 8 GB), conexão estável com a internet, navegador atualizado e periféricos compatíveis com driver Windows.

---

## 6. Procedimentos de Recuperação e Contingência
- **Backup e Restauração:** Execução obrigatória de `pg_dump` antes de qualquer migração ou deploy (`docs/ROTEIRO_PUBLICACAO_HOSTINGER_V1_20.md`).
- **Rollback e Preservação de Dados:** Em caso de falha crítica durante virada ou piloto, aplicar imediatamente os gatilhos de interrupção (`docs/CRITERIOS_INTERRUPCAO_PILOTO.md`), exportar vendas recentes via `scripts/phase40-export-delta.sql` e executar o plano de recuperação (`docs/RUNBOOK_RECUPERACAO_V1_20.md`).

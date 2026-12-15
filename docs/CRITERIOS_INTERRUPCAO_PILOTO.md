# Critérios de Interrupção Imediata e Contenção do Projeto Piloto (Etapa 40.17)
**Produto:** NexaERP / NexaPDV v1.20.0  
**Regra Absoluta:** É terminantemente proibida qualquer expansão comercial ou ativação de novos estabelecimentos enquanto existir qualquer bloqueio crítico aberto nos módulos disponibilizados.

---

## 1. Os 9 Gatilhos Obrigatórios de Interrupção Imediata (Kill-Switch)

Caso qualquer um dos eventos abaixo seja identificado durante o piloto, o recurso afetado ou o piloto inteiro deve ser **interrompido ou restrito imediatamente**:

| # | Gatilho Crítico (40.17) | Severidade | Ação Técnica Imediata (Contenção em < 15 min) |
| :---: | :--- | :---: | :--- |
| 1 | **Vazamento de informações entre empresas** | **BLOQUEIO TOTAL** | Suspender acesso externo imediatamente, revogar sessões ativas, auditar políticas RLS da tabela afetada e preservar evidências nos logs. |
| 2 | **Perda de vendas** | **BLOQUEIO TOTAL** | Pausar operação no piloto, extrair fila local/logs (`scripts/phase40-export-delta.sql`) e acionar plano de contingência (`docs/RUNBOOK_RECUPERACAO_V1_20.md`). |
| 3 | **Duplicação de transações** | **CRÍTICO** | Restringir operação afetada (PDV/webhook), verificar chaves de idempotência (`client_sale_id` / webhooks) e estornar duplicidades antes de retomar. |
| 4 | **Corrupção de estoque** | **CRÍTICO** | Bloquear movimentações automáticas no módulo afetado, auditar `stock_movements` (kardex) e reconciliar saldo físico vs. ledger. |
| 5 | **Confirmações indevidas de pagamentos** | **BLOQUEIO TOTAL** | Desabilitar imediatamente o módulo/integração de pagamento afetado via Super Admin (`enabled_modules`) e auditar conciliador. |
| 6 | **Documentos fiscais incorretamente autorizados** | **BLOQUEIO TOTAL** | Desativar imediatamente o módulo fiscal (`fiscal` deve permanecer bloqueado na v1.20.0), acionar contabilidade do estabelecimento para inutilização/cancelamento legal. |
| 7 | **Falhas que impeçam o estabelecimento de operar** | **BLOQUEIO TOTAL** | Acionar contorno operacional ou reverter camada de aplicação preservando vendas registradas (`docs/RUNBOOK_RECUPERACAO_V1_20.md`). |
| 8 | **Erros financeiros relevantes** | **CRÍTICO** | Restringir fechamento/lançamentos automáticos, auditar `financial_entries` e `cash_sessions` e corrigir cálculo antes de liberar novamente. |
| 9 | **Atualizações que comprometam dados locais** | **BLOQUEIO TOTAL** | Pausar distribuição de atualização (`auto-update` / deploy), instruir operadores a não limpar cache/IndexedDB e recuperar fila local. |

---

## 2. Sequência Operacional de Interrupção (Passo a Passo)
1. **Conter o impacto:** Desabilitar o módulo específico em `saas_subscriptions.enabled_modules` pelo painel **Super Admin** (ou retornar o estabelecimento piloto para o canal `stable`).
2. **Preservar os dados produzidos:** Executar `scripts/phase40-export-delta.sql` para garantir que nenhuma venda ou movimentação feita até o momento da interrupção seja perdida.
3. **Registrar incidente:** Abrir registro formal em `saas_system_logs` / histórico administrativo com horário, causa raiz, registros afetados e status **`BLOQUEADO_PARA_EXPANSAO`**.
4. **Critério para retomada:** O piloto só pode ser retomado (e a expansão comercial só pode ser desbloqueada) após:
   - Correção aplicada e coberta por teste automatizado de regressão;
   - Reconciliação 100% concluída dos dados do estabelecimento piloto;
   - Nova validação assistida sem recorrência do problema.

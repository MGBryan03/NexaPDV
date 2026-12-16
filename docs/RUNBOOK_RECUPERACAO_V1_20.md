# Runbook de Contingência e Recuperação — NexaERP / NexaPDV v1.20.0 (Etapa 40.6)

> **NÃO usar na janela de virada de 19/12/2026.** Os comandos
> genéricos de `db dump`/`pg_dump` deste documento não são o
> backup da virada. Fonte única da janela:
> `docs/IMPLANTACAO-6-JANELA-BAR-DO-NALDO.md` (§Backup B1–B4) +
> `docs/DEPLOYMENT.md` (§4.10 runner, §6 rollback).


## 1. Artefatos Obrigatórios Antes da Publicação
1. **Backup lógico do banco:** `pg_dump --format=custom --no-owner --file=backup_pre_v1_20.dump "$PROD_DB_URL"`
2. **Cópia de configurações:** backup criptografado das variáveis `.env` da Hostinger e secrets das Edge Functions.
3. **Artefato da versão anterior:** commit/build anterior da Hostinger empacotado para reativação rápida.
4. **Marco temporal (`T_CUTOVER`):** registrar timestamp exato (`YYYY-MM-DD HH:MM:SS-03`) do início da operação na nova versão.

## 2. Regra de Ouro do Rollback
- **Proibido** restaurar o backup pré-atualização diretamente sobre o banco de produção se houver qualquer venda, movimentação de caixa ou lançamento financeiro criado após `T_CUTOVER`.
- O rollback prioriza **reversão da camada de aplicação** (mantendo o banco compatível aditivo) ou **extração e reconciliação do delta** antes de qualquer restauração.

## 3. Procedimento de Contenção e Resgate (Se "Operações funcionando?" = Não)
1. **Contenção:** pausar webhooks externos e orientar o operador a aguardar 5 minutos sem fechar o navegador caso haja fila offline pendente.
2. **Extração Delta (`scripts/phase40-export-delta.sql`):** consultar e exportar todas as operações com `created_at >= T_CUTOVER` (`sales`, `sale_items`, `sale_payments`, `cash_sessions`, `cash_movements`, `stock_movements`, `financial_entries`).
3. **Recuperação:** restaurar a versão anterior da aplicação (ou aplicar hotfix na branch `release/v1.20.0`).
4. **Reconciliação:**
   - Conferir se todas as vendas do delta constam no histórico.
   - Validar saldo esperado do caixa aberto (`opening_amount + vendas dinheiro + suprimentos - sangrias`).
   - Conferir saldo físico vs. sistema dos produtos vendidos no período.
5. **Pós-incidente:** documentar horário, impacto, registros reconciliados e correção definitiva antes de nova janela.

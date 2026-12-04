# Política de Backup, Retenção e Restauração (Disaster Recovery) — NexaPDV v1.20.0

## 1. Objetivos de Recuperação
- **RPO (Recovery Point Objective):** Máximo de 24 horas (backup diário automatizado) ou contínuo com PITR (Point-in-Time Recovery) habilitado no projeto Supabase de Produção.
- **RTO (Recovery Time Objective):** Até 2 horas para restauração completa em instância limpa ou rollback pontual.

## 2. Rotina de Backup
- **Backup Automático Diário:** Habilitado na infraestrutura gerenciada Supabase/PostgreSQL com retenção mínima de 7 a 30 dias conforme plano.
- **Backup Lógico Pré-Migração (Obrigatório):** Antes de aplicar qualquer migração em produção, executar dump lógico do schema e dados:
  ```bash
  npx supabase db dump --db-url "\$PROD_DATABASE_URL" -f backup_pre_release_\$(date +%Y%m%d_%H%M).sql
  ```
- **Armazenamento Seguro:** Backups exportados manualmente devem ser armazenados criptografados fora do repositório Git.

## 3. Procedimento de Restauração e Validação (Restore Drill)
1. Provisionar um projeto Supabase/PostgreSQL isolado de **Homologação/Restauração**.
2. Restaurar o arquivo de backup lógico (`psql "$STAGING_DATABASE_URL" -f backup_arquivo.sql`) ou acionar o PITR no painel Supabase.
3. Validar integridade referencial e contagem de registros nas tabelas críticas (`companies`, `user_profiles`, `products`, `sales`, `sale_items`, `cash_sessions`, `saas_subscriptions`).
4. Testar login, consulta de histórico de vendas e abertura/fechamento de caixa no ambiente restaurado antes de redirecionar tráfego.

# Política de Backup, Retenção e Restauração (Disaster Recovery) — NexaPDV v1.20.0

> **NÃO usar na janela de virada de 19/12/2026.** Os comandos
> genéricos de `db dump`/`pg_dump` deste documento não são o
> backup da virada. Fonte única da janela:
> `docs/IMPLANTACAO-6-JANELA-BAR-DO-NALDO.md` (§Backup B1–B4) +
> `docs/DEPLOYMENT.md` (§4.10 runner, §6 rollback).


> **Estado real (16/12/2026) — não confundir com a política futura:**
> o projeto oficial **não tem** backup diário listado no painel e o
> **PITR está desligado**. Miguel decidiu em 16/12/2026 **não
> contratar** o PITR (add-on a partir de US$ 100/mês). A proteção
> atual é o backup lógico validado (restore isolado provado) + o
> backup final do congelamento da virada. A política futura é o
> backup próprio pós-virada de 6 em 6 horas especificado em
> `docs/BACKUP-AUTOMATICO-POS-VIRADA.md` (ainda não implementado;
> check-in terça 22/12/2026). Cenários e RPO aceito:
> `docs/DEPLOYMENT.md` §7B. Backup lógico ≠ cópia integral do projeto
> (sem hashes de senha, binários de Storage, segredos, Edge ou Cron).

## 1. Objetivos de Recuperação
- **RPO (Recovery Point Objective):** hoje, até o último backup lógico válido; pós-virada com o backup próprio, **até 6 horas**. Sem PITR — RPO contínuo não existe neste projeto até decisão contrária nos gatilhos do DEPLOYMENT §7B.
- **RTO (Recovery Time Objective):** Até 2 horas para restauração completa em instância limpa ou rollback pontual (meta, dependente do cenário da tabela do DEPLOYMENT §7B).

## 2. Rotina de Backup
- **Backup Automático Diário do provedor:** **não habilitado/não listado** no oficial em 16/12/2026 — não contar com ele. Se um dia for contratado, registrar aqui com evidência do painel, não por suposição de plano.
- **Backup próprio pós-virada (política futura):** 00/06/12/18h, retenção 7d/30d/12m, compressão + criptografia com chave fora da VPS, SHA-256, cópia externa, alerta de falha e restore mensal — especificação em `docs/BACKUP-AUTOMATICO-POS-VIRADA.md`.
- **Backup Lógico Pré-Migração (Obrigatório):** Antes de aplicar qualquer migração em produção, executar dump lógico do schema e dados:
  ```bash
  npx supabase db dump --db-url "\$PROD_DATABASE_URL" -f backup_pre_release_\$(date +%Y%m%d_%H%M).sql
  ```
- **Armazenamento Seguro:** Backups exportados manualmente devem ser armazenados criptografados fora do repositório Git.

## 3. Procedimento de Restauração e Validação (Restore Drill)
1. Provisionar um projeto Supabase/PostgreSQL isolado de **Homologação/Restauração**.
2. Restaurar o arquivo de backup lógico (`psql "$STAGING_DATABASE_URL" -f backup_arquivo.sql`). PITR no painel **não é opção hoje** (desligado e não contratado — decisão de 16/12/2026).
3. Validar integridade referencial e contagem de registros nas tabelas críticas (`companies`, `user_profiles`, `products`, `sales`, `sale_items`, `cash_sessions`, `saas_subscriptions`).
4. Testar login, consulta de histórico de vendas e abertura/fechamento de caixa no ambiente restaurado antes de redirecionar tráfego.

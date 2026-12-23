# Procedimento Oficial de Build, Release e Rollback — NexaPDV v1.20.0

> Revisão 4 §5.3 (16/12/2026): nomes das Edge Functions corrigidos para
> os diretórios reais de `supabase/functions/` e removida a instrução de
> aplicar todas as migrations no banco oficial. A v1.20.0 está
> **congelada**: nenhuma funcionalidade nova; só validações, correções
> demonstradas e documentação até a implantação controlada.

## 0. Ambientes (nunca confundir)

| Ambiente | Projeto Supabase | Uso |
|---|---|---|
| Desenvolvimento | `egfnckltqroptiefzacz` | Implementações e correções; migrations novas nascem aqui |
| Homologação | `pyplgpbrohdmnbtffwba` | Testes autenticados e validação da release (CI) |
| Produção oficial | `ynmigmkgvcdlzwhcoejn` | Bar do Naldo + Hostinger; **intocado** até a migração incremental homologada (§4) |

Regras permanentes:

- **Nunca** rodar `supabase db push` (aplicar todas as migrations)
  contra o projeto oficial. O banco oficial tem estrutura legada
  diferente da que reconstrói dev/homologação; a subida é incremental
  e testada sobre cópia isolada (§4).
- Confirmar que a integração automática GitHub → Supabase está
  **desativada** no projeto oficial (ela já tentou aplicar migrations
  do repositório a cada push). Push no GitHub não pode tocar produção.
- **Na janela de 19/12/2026 não usar os docs genéricos de backup**
  (`BACKUP-RESTORE.md`, `BACKUP_AND_DR_RUNBOOK.md`,
  `ROTEIRO_PUBLICACAO_HOSTINGER_V1_20.md`,
  `RUNBOOK_RECUPERACAO_V1_20.md`): os comandos `db dump`/`pg_dump`
  deles não são o backup da virada. Fonte única da janela:
  `IMPLANTACAO-6-JANELA-BAR-DO-NALDO.md` (backup em duas execuções do
  `01-export-backup.py`) + este documento (runner §4.10 e rollback §6).
- Fiscal real, Pix automático e offline comercial continuam
  **bloqueados** para venda até homologação própria (provedor fiscal,
  PSP Pix, terminais físicos). Offline só piloto autorizado.
- `SUPABASE_SERVICE_ROLE_KEY` nunca no frontend; segredos só em
  variáveis/segredos do provedor, nunca no repositório nem em chat.

## 1. Checklist Pré-Release

- [ ] Todos os testes aprovados (`npm run test`), incluindo as suítes
      de auditoria (`audit-rev3-security`, `audit-rev4-authenticated-role`).
- [ ] Typecheck e lint sem erros (`npm run typecheck`, `npm run lint`).
- [ ] Build validado para o ambiente alvo (`npm run build:dev` local;
      build de publicação só com as variáveis do ambiente alvo).
- [ ] Migrations testadas em desenvolvimento e homologação
      (`supabase/migrations/`, em ordem, sem editar migration antiga).
- [ ] CI verde no commit da release (Quality Gate completo, incluindo
      aprovação comercial manual).
- [ ] **Conectividade do ambiente de release comprovada (Revisão 3 §4.1):**
      `npm run release:check` (= `node scripts/check-env.mjs --publication --probe`)
      com as variáveis do ambiente alvo. O `--probe` faz GET somente
      leitura em `<url>/rest/v1/` e exige HTTP 200 — comprova que a
      chave pública pertence ao projeto declarado. É obrigatório no
      procedimento final de release (`release:check` e `desktop:dist`,
      que já o roda); build local (`npm run build:dev`) não exige rede.
      Ambiente omitido apontando para o projeto oficial de produção é
      bloqueado mesmo fora de publicação.
- [ ] Backup lógico pré-deploy realizado e **restaurado em ambiente
      isolado** ao menos uma vez (backup não testado não é backup).

## 2. Edge Functions reais

Os únicos diretórios em `supabase/functions/` (além de `_shared/`) são:

| Função | Papel |
|---|---|
| `nexapdv-api` | API REST autenticada por `x-api-key` e escopos |
| `nexapdv-fiscal` | Fiscal (bloqueado para cliente; só superadmin Nexa, até provedor homologado) |
| `nexapdv-offline-auth` | Emissão de autorização offline (piloto) |
| `nexapdv-outbox-processor` | Processador da outbox (server-to-server, token próprio) |

Publicação (sempre com o `--project-ref` do ambiente alvo explícito):

```bash
npx supabase functions deploy nexapdv-api nexapdv-fiscal nexapdv-offline-auth nexapdv-outbox-processor --project-ref <REF_DO_AMBIENTE_ALVO>
```

Não existem funções com os nomes antigos citados em documentos
anteriores a esta revisão — qualquer documento que os cite está
desatualizado e não deve ser seguido. Todas fazem autenticação
própria (`verify_jwt = false` em `supabase/config.toml`); os segredos
de cada uma são configurados no projeto alvo, nunca versionados.

## 3. Sequência de implantação (dev/homologação)

1. Aplicar migrations **no ambiente alvo de teste** (dev ou
   homologação), conferindo a contagem antes/depois:
   ```bash
   npx supabase db push --project-ref <REF_DEV_OU_HOMOLOGACAO>
   ```
2. Publicar as Edge Functions (§2) no mesmo ambiente.
3. Gerar o build com as variáveis exclusivas desse ambiente e
   publicar no provedor de hospedagem correspondente.
4. Gerar instalador desktop, se aplicável (experimental até a
   homologação física no Windows; atualizações automáticas
   desabilitadas):
   ```bash
   npm run desktop:dist
   ```

## 4. Migração incremental do Supabase oficial (produção)

Procedimento operacional, executado pelo responsável com autorização
do estabelecimento. **Não** é um `db push`: é uma migração desenhada
para o esquema legado real do oficial, testada sobre cópia isolada
antes de tocar produção. Ordem obrigatória:

1. **Inventário** do oficial (somente leitura): tabelas, colunas,
   usuários/auth, funções RPC, políticas RLS, triggers, índices,
   histórico de migrations, Storage, configurações e estado da
   integração automática com o GitHub (desativar se estiver ligada).
   Conferir especialmente `platform_staff`: migrations antigas têm
   concessões administrativas por e-mail/importação de superadmins
   legados — definir explicitamente quais UUIDs terão acesso
   administrativo e impedir que permissões indevidas sejam
   preservadas. Não apagar o histórico de migrations.
2. **Backup verdadeiro** do oficial (dump lógico completo, incluindo
   auth e Storage conforme o plano), guardado fora do projeto.
3. **Restore isolado**: restaurar o backup num projeto/ambiente
   isolado (nunca sobre dev, homologação ou o próprio oficial) e
   comprovar que ele sobe e os dados conferem.
4. **Comparação de esquemas**: diff entre o esquema legado restaurado
   e o esquema atual (dev/homologação), item a item.
5. **Migração incremental desenhada** a partir do diff: scripts
   idempotentes que transformam o legado no atual preservando
   integralmente produtos, estoque, histórico de vendas e itens,
   usuários/senhas (identidades existentes), caixas/movimentações,
   comprovantes e o plano comercial contratado. Dados e credenciais
   de dev **não** são importados. Criar a conta superadmin oficial
   nova e trocar todas as credenciais na subida.
6. **Teste da migração sobre a cópia isolada**: aplicar, rodar as
   validações (contagens, somas de vendas/estoque/caixa, login,
   abertura de caixa, venda de teste, RLS/papéis) e reconciliar
   vendas, estoque, usuários e caixa contra o inventário.
7. **Janela de publicação** acordada com o Bar do Naldo: aplicar
   somente os scripts homologados no oficial, publicar as Edge
   Functions (§2) com os segredos oficiais, gerar o build com as
   variáveis oficiais, rodar `npm run release:check` e publicar na
   Hostinger (runtime Node.js/Nitro).
8. **Validação pós-publicação**: autenticação, abertura de caixa,
   venda, cancelamento, estoque, impressão e relatórios; módulos
   experimentais (fiscal real, Pix automático, offline) bloqueados;
   monitoramento da operação inicial.
10. **Runner das 77 migrations (P6, fonte única).** A 73ª (`202612180002_audit_rev13_rate_limit_race`, Rev13 §4.1: corrida no rate-limit do PIN revelada pelo cancelamento concorrente legítimo) entrou em 18/12; a 72ª (`202612180001_audit_rev11_caixa_sem_indicadores`, Rev11 §5.4: Caixa sem indicadores gerenciais) entrou em 18/12; a 71ª (`202612170003_qa_matrix_backend_locks`, matriz QA backend 4 planos × 5 cargos) e a 70ª (`202612170002_audit_qa_backend_locks`, QA visual 17/12) entraram em 17/12; harness roda às 73 com o script 20 atualizado e a primeira venda pós-migração (Rev11 §5.3). A 67ª
    (`202612160004_billing_single_pending_invoice`) e a 68ª
    (`202612160005_billing_rev8_permissions_webhook_locks`, Auditoria
    Revisão 8 §5.2/§5.4/§5.5) entraram depois da homologação das 66.
    Revisão 8 §5.1 tratada em 16/12: `EXPECTED_MIGRATIONS` atualizado
    para 68 (não 67, porque §5.2/§5.4/§5.5 exigiram a migration 005;
    migration já aplicada no dev não se reescreve) e harness completo
    executado às 68 na cópia isolada — 42 PASS, reconciliação com
    diferenças zero, concessão de comprovantes do Naldo ativa,
    rollback funcional íntegro. Na sexta, repetir o harness com o
    backup recente antes de congelar: sem harness verde com as 73 no
    commit congelado, não congelar. Como `postgres`
   (conferir `select session_user, current_user;`), conexão do painel
   guardada fora do git (`DATABASE_URL`, nunca no repo/chat), um
   arquivo por invocação, em ordem, parando no primeiro erro — nunca
   `db push`, nunca pular arquivo, nunca continuar após erro:

   ```bash
   ls supabase/migrations/*.sql | wc -l   # precisa ser exatamente 77
   for f in supabase/migrations/*.sql; do
     echo "== $f"
     psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$f" || exit 1
   done
   ```

   Os `set_config('implantacao.*', ..., false)` dos passos 10/30/90
   são **de sessão**: ou rodam na mesma sessão `psql` do passo, ou
   são repetidos em cada invocação — nunca presumir que persistem
   entre comandos. As migrations em si não dependem desses
   parâmetros. **Validar na sexta** este mesmo runner (mesma ordem e
   flags, sem acrescentar flag nova no sábado) contra a cópia
   isolada, registrando contagem 73, log por arquivo e duração; erro
   no sábado = parar com o legado ainda isolado e decidir rollback
   (§6), não improvisar correção na janela.
11. **Rollback funcional completo** (`90-rollback-copia.sql`, testado
   na cópia isolada: tabelas, funções, trigger de cadastro, políticas,
   grants e RLS restaurados; RPCs/caixa/venda legada/estoque
   validados). Dois cenários: **(A)** falha antes de novas operações =
   restaurar o legado integral; **(B)** falha após novas vendas =
   preservar/reconciliar as transações novas antes de recuperar —
   **nunca** restaurar o backup pré-publicação por cima apagando
   operações legítimas. O script exige o cenário declarado.

## 5. Smoke Tests Pós-Deploy (obrigatório)

1. Carregamento da landing pública (`/site`) e da tela de login.
2. Autenticação com usuário de teste; ausência de banner de
   homologação em produção.
3. Abertura de caixa, venda no PDV e emissão de comprovante.
4. Painel Super Admin e ausência de erros críticos em
   `saas_system_logs`.

## 6. Plano de Rollback (fonte única R1–R5)

Ordem: página de manutenção ligada (roteiro VPS §4) → desagendar cron
→ despublicar Edge/secrets/Vault → rollback funcional do banco
(§4.11, cenário A/B) → frontend legado + destino interno do proxy
de volta ao legado (3000) → revogar sessões → histórico de
migrations → comunicar. O DNS nunca muda (Rev10 §5.2). Frontend
legado contra banco novo (ou o inverso) é proibido; libera-se só o
par antigo completo.

- **Frontend web:** symlink só entre releases novas; voltar ao
  sistema antigo = republicar o artefato legado preservado na sexta
  e apontar o proxy interno de volta ao legado (roteiro VPS §6).
- **Banco de dados:** `90-rollback-copia.sql` com cenário declarado,
  preservando/reconciliando transações novas no cenário B. Restore
  de dump só em desastre, com reconciliação posterior.
- **R2 — Cron (os dois jobs, conferir ambos):**

  ```sql
  select cron.unschedule(jobid) from cron.job
   where jobname in ('nexapdv-outbox-processor',
                     'nexapdv-release-expired-reservations');
  select jobname, active from cron.job
   where jobname in ('nexapdv-outbox-processor',
                     'nexapdv-release-expired-reservations');
  -- esperado: 0 linhas; e nenhum outro job do sistema novo em cron.job
  ```

  Drenar a outbox antes: processar o legítimo ou registrar
  pendências para reconciliação — nunca apagar sem registro.
- **R1 — Edge Functions: despublicar, não "versão anterior"** (no
  oficial não existia versão anterior das 4):

  ```bash
  for fn in nexapdv-api nexapdv-fiscal nexapdv-offline-auth nexapdv-outbox-processor; do
    npx supabase functions delete "$fn" --project-ref ynmigmkgvcdlzwhcoejn
  done
  npx supabase secrets unset ALLOWED_ORIGINS OUTBOX_PROCESSOR_TOKEN \
    SAAS_BILLING_WEBHOOK_SECRET ALLOW_INSECURE_WEBHOOK_HTTP \
    --project-ref ynmigmkgvcdlzwhcoejn
  npx supabase functions list --project-ref ynmigmkgvcdlzwhcoejn  # sem as 4
  ```

  Não remover `SUPABASE_URL`/`SUPABASE_ANON_KEY`/
  `SUPABASE_SERVICE_ROLE_KEY` (injetadas pelo Supabase). No Vault,
  apagar os dois segredos do agendamento:
  `delete from vault.secrets where name in
  ('nexapdv_outbox_processor_url','nexapdv_outbox_processor_token');`
  e conferir 0 linhas com esses nomes.
- **R3 — Pré-condições conferidas na sexta (somente leitura):**
  extensões `pg_cron`/`pg_net`/Vault e jobs existentes, sem alterar
  nada na sexta:

  ```sql
  select extname, extversion from pg_extension
   where extname in ('pg_cron','pg_net','supabase_vault');
  select to_regclass('cron.job'), to_regclass('vault.decrypted_secrets');
  select jobname, active from cron.job;  -- se cron.job existir; registrar
  ```

  Extensão ausente = habilitar só dentro da janela, antes de
  agendar. Vault **não é idempotente com `create_secret` repetido**:
  conferir o nome antes (`select name from vault.secrets where name
  in (...)`); se já existir, usar `vault.update_secret(id, novo)`;
  só criar com `vault.create_secret(...)` se não existir (detalhe e
  nomes em `docs/OUTBOX-WEBHOOKS-FASE38.md` §2).
  `schedule_outbox_processor()` é idempotente (desagenda e reagenda
  os dois jobs) e reporta `missing` sem fingir sucesso.
- **R4 — Credenciais.** Na janela trocam: senha do superadmin novo,
  senha do Naldo/proprietário e demais usuários, segredos das Edge
  Functions, token da outbox/Vault, senha do banco e acessos
  VPS/Hostinger/Supabase/DNS conforme o inventário de sexta.
  **Decisão operacional registrada: as chaves de API do projeto
  (anon/service_role) NÃO rotacionam na janela** — o frontend legado
  preservado depende da anon atual, e rotacionar quebraria o par de
  rollback; risco aceito e registrado. Rotacionar após os 7–14 dias
  de estabilidade/descomissionamento do legado, com atualização
  planejada do frontend — ou imediatamente, se houver vazamento.
  **MFA do superadmin (checklist):** [ ] TOTP cadastrado na criação
  da conta; [ ] códigos de recuperação guardados fora da VPS/repo/
  chat; [ ] login com MFA testado antes da liberação. Sem MFA
  testado, não liberar.
- **R5 — Superadmin órfão, sessões e histórico de migrations.** Em
  rollback, a conta superadmin nova continua no Auth sem perfil no
  legado (órfã): **desativar/banir** no painel Auth (e excluir se o
  rollback for definitivo), nunca deixá-la ativa esquecida; registrar
  a decisão. As senhas novas dos usuários legados continuam valendo
  (o backup lógico não tem hashes) e o Naldo é avisado. Revogar
  sessões no congelamento e de novo no rollback:

  ```sql
  delete from auth.sessions where user_id = '<uuid-do-usuario>';
  delete from auth.refresh_tokens where user_id = '<uuid-do-usuario>';
  -- conferir 0 linhas restantes; JWT já emitido vale até expirar
  -- (≤1h): manter manutenção/congelamento até lá
  ```

  Histórico das 77 (só registro; `repair` não aplica nem desfaz
  schema — Rev10 §5.4: nunca usar o histórico como substituto da
  validação estrutural do banco; o registro precisa corresponder
  exatamente às migrations efetivamente aplicadas). Gerar a lista
  dos arquivos, conferir 73, aplicar pós-virada e reverter no
  rollback:

  ```bash
  versions=$(ls supabase/migrations/*.sql \
    | sed -E 's#.*/([0-9]+)_.*#\1#' | tr '\n' ' ')
  echo "$versions" | wc -w   # exatamente 77
  # pós-virada:
  npx supabase migration repair --status applied $versions \
    --project-ref ynmigmkgvcdlzwhcoejn
  # rollback ao legado:
  npx supabase migration repair --status reverted $versions \
    --project-ref ynmigmkgvcdlzwhcoejn
  npx supabase migration list --project-ref ynmigmkgvcdlzwhcoejn
  ```

## 7. Checklist de implantação (Auditoria Revisão 4 §10)

### A — Validações finais

- [x] Confirmar o Run #125 e o commit aprovado no GitHub —
      confirmado em 16/12/2026 via API pública: run #125,
      commit `294d9c4`, `completed/success`, 4 jobs verdes
      (qualidade, banco/RLS/concorrência, Playwright, aprovação
      comercial manual).
- [x] Testar permissões com sessões autenticadas reais —
      `src/test/audit-rev4-authenticated-role.test.ts` com
      `SET ROLE authenticated` (superadmin, revogação, cross-tenant,
      licença suspensa, Essencial sem pagamentos divididos,
      operações legítimas).
- [x] Validar que vendas e itens não podem ser gravados
      indevidamente fora do motor comercial — migration
      `202612160001_audit_rev4_direct_sales_write` + mesma suíte
      (inserção direta, itens em venda existente, histórico,
      suspensa, reconciliação offline legítima, reenvio sem duplicar).
- [x] Revisar os administradores autorizados em `platform_staff` —
      dev conferido em 16/12/2026 (somente leitura): um único
      registro ativo, o superadmin do responsável; nenhum indevido.
      No oficial, repetir a conferência no inventário (§4.1).
- [x] Corrigir os nomes das Edge Functions no roteiro de publicação —
      este documento (§2).

### B — Supabase oficial (operacional, pendente)

- [x] Confirmar o identificador do projeto oficial — `ynmigmkgvcdlzwhcoejn` (inventário somente leitura 16/12/2026)
- [x] Confirmar que a integração automática com GitHub está desativada — confirmado pelo responsável no painel em 16/12/2026 (a API não expõe o interruptor)
- [x] Conferir o histórico de migrations da produção — 0 aplicadas; integração falhou sem aplicar
- [x] Exportar o esquema oficial — catálogo completo no backup lógico (fora do git)
- [x] Realizar backup verdadeiro — lógico somente leitura 16/12/2026 com manifesto/checksums; repetir imediatamente antes da janela (sistema em uso) e sem hashes de senha
- [x] Restaurar o backup em ambiente isolado — cópia descartável local (PGlite), contagens/somas conferidas
- [x] Comparar os esquemas antigo e atualizado — legado 7 tabelas × 77 migrations
- [x] Preparar migração incremental — `supabase/implantacao-oficial/` (Relatório Final v1.20: legado preservado isolado 7–14 dias, empresas de teste não importadas e exclusão só posterior com lista de UUIDs conferida; rollback funcional completo testado na cópia; backup sem contagens hardcoded; empresa real por UUID confirmado; Bar do Naldo no Essencial R$ 100/mês)
- [x] Testar a migração sobre os dados isolados — harness da cópia verde, idempotente, rollback provado
- [x] Reconciliar vendas, estoque, usuários e caixa — diferenças zero na cópia; repetir na janela com backup novo
- [x] UUIDs conferidos contra o oficial somente leitura em 16/12/2026 — empresa real e 8 de teste batem com o arquivo privado fora do git (nenhum UUID no repo); reconferir contra o backup final do congelamento no sábado
- [x] Auth oficial corrigido em 16/12/2026 (autorizado pelo responsável) — `site_url=https://nexapdv.tech`, redirects `https://nexapdv.tech/**` e `https://www.nexapdv.tech/**`, confirmado por releitura; antes era `http://localhost:3000` com allow-list vazia ("esqueci a senha" quebrado)
- [x] Backup do painel/PITR — **decisão de Miguel em 16/12/2026: não contratar o PITR** (add-on a partir de US$ 100/mês por 7 dias; nenhum backup diário listado no painel e PITR desligado). **RPO aceito**: até o último backup lógico válido — na janela, o backup final do congelamento; pós-virada, até 6h com o backup próprio especificado em `docs/BACKUP-AUTOMATICO-POS-VIRADA.md` (check-in terça 22/12/2026). **Gatilhos de reavaliação do PITR**: segundo cliente pagante, receita recorrente que cubra o add-on sem apertar o caixa, exigência contratual/compliance de cliente, incidente com perda de dados, ou volume de vendas/dia em que perder até 6h seja inaceitável. Reavaliar nesses gatilhos, não por calendário vago.

#### Recuperação sem PITR — cenários (7.1/7.4, PDF de consolidação)

**Backup lógico ≠ cópia integral do projeto.** O backup lógico
(exportação somente leitura + manifesto/checksums) cobre esquema e
dados das tabelas exportadas; **não** contém hashes de senha do Auth,
binários do Storage, segredos/variáveis, Edge Functions publicadas,
agendamentos Cron, configurações do painel nem DNS. Cada cenário
abaixo diz o que volta, o que não volta e o RPO real — sem prometer
restauração que o backup não sustenta.

| Cenário | Fonte de recuperação | O que volta | O que NÃO volta / ação manual | RPO aceito |
|---|---|---|---|---|
| Falha na janela antes de novas operações | Legado isolado + snapshot do passo 10 (rollback 90) | Tabelas, funções, trigger de cadastro, políticas/grants/RLS legados | Edge/Cron/proxy interno voltam pelo roteiro de rollback (abaixo; DNS nunca muda); senhas novas já trocadas continuam valendo | Zero (congelado) |
| Falha após novas vendas no sistema novo | Reconciliação das transações novas + legado isolado | Legado + vendas novas preservadas/reconciliadas | Nunca restaurar backup por cima apagando operação legítima | Zero para o reconciliado |
| Corrupção/exclusão acidental de dados pós-virada | Último backup lógico válido (próprio, 6h) restaurado em ambiente isolado e reconciliado | Dados até o backup | Operações entre o backup e o incidente: reconciliar por comprovantes/caixa, não inventar | Até 6h |
| Perda do projeto Supabase oficial | Backup lógico fora do projeto + repo (migrations/Edge) + cofre de segredos | Esquema/dados exportados em projeto novo | Hashes de senha (redefinir senhas), Storage (só o inventariado/copiado), segredos (repor do cofre), Cron/Edge (republicar), DNS/Auth URLs (reconfigurar) | Até 6h (dados); maior para o manual |
| Perda da VPS/Hostinger | Snapshot da VPS (sexta) + artefato com hash + config do Nginx/unit versionados | Frontend novo em VPS nova | Só nesse desastre o DNS seria reapontado para a VPS nova (fora da janela normal, Rev10 §5.2); banco Supabase não é afetado | Zero (banco fora da VPS) |
| Segredo vazado/credencial comprometida | Troca de credenciais + revogação de sessões | Acesso com credenciais novas | Sessões antigas revogadas; investigar `saas_system_logs` | — |

- **Storage**: inventariar buckets/objetos na **sexta** e de novo no
  **congelamento de sábado** (contagem e tamanho por bucket, sem
  baixar binário para o git). Se houver objetos (logos, comprovantes,
  certificados), copiar para fora do projeto antes da virada e
  registrar hashes; bucket vazio também se registra como fato. O
  backup lógico de tabelas não substitui essa cópia.
- **Rollback Cron/Outbox/Edge**: seguir o §6 (fonte única R1–R5):
  desagendar **os dois** jobs (`nexapdv-outbox-processor` e
  `nexapdv-release-expired-reservations`) conferindo 0 linhas,
  despublicar as 4 Edge Functions + `secrets unset` + Vault (não há
  "versão anterior" no oficial) e drenar a outbox sem apagar
  pendência sem registro.
- **Histórico de migrations do oficial**: hoje 0 registradas
  (integração GitHub falhou sem aplicar). Pós-virada, registrar as
  **77 migrations como aplicadas** no histórico do projeto
  (`supabase_migrations.schema_migrations`, via CLI `migration repair`
  ou registro equivalente conferido no painel) para nenhuma
  ferramenta tentar reaplicá-las; a aplicação em si continua sendo
  pelo runner do §4.10, nunca `db push` sobre o legado. Comandos
  exatos de `migration repair` applied/reverted com a lista das 77
  gerada dos arquivos: §6 (R5).
- **Auth no rollback**: senhas novas trocadas na janela **continuam
  valendo** (rollback de banco não restaura hashes antigos — o backup
  lógico nem os contém); comunicar ao Naldo que o login novo segue o
  mesmo. No congelamento, **revogar sessões** ativas e repetir no
  rollback — comandos e o limite do JWT já emitido: §6 (R5).
- **Liberação (sem troca de DNS — Rev10 §5.2)**: o domínio já
  aponta para esta VPS e o certificado atual é reaproveitado; não
  há espera de propagação/TTL. Só liberar para o Naldo no ponto de
  decisão verde: desligar a manutenção do Nginx (include live,
  proxy interno `127.0.0.1:3001`, `nginx -t` + reload) e conferir
  HTTPS válido, `www` → apex e `/api/health` 200 pelo domínio.
  Do T0 (congelamento efetivo) até a liberação, o Nginx serve
  **manutenção 503** para o tráfego do cliente (o atalho do Naldo
  não pode cair em sistema meio-migrado).

### C — Hostinger e distribuição (operacional, pendente)

Preparação documental feita em 16/12/2026 (roteiros escritos; nada
executado na Hostinger/oficial, nenhuma homologação física):

- [x] Roteiro Hostinger passo a passo —
      `docs/IMPLANTACAO-4-HOSTINGER.md` (plano Node/Nitro, variáveis
      oficiais por nome, `release:check`, build oficial, Edge
      Functions reais + segredos por nome, domínio `nexapdv.tech`,
      rollback preservando transações novas).
- [x] Roteiro do instalador Windows —
      `docs/IMPLANTACAO-5-INSTALADOR-WINDOWS.md`; conferido que
      `docs/ci/desktop-windows.yml` e
      `.github/workflows/desktop-windows.yml` estão idênticos
      (workflow já copiado, manual/tag, artifact sem publicar,
      auto-update desabilitado, assinatura pendente).
- [x] Roteiro da janela do Bar do Naldo —
      `docs/IMPLANTACAO-6-JANELA-BAR-DO-NALDO.md` (minuto a minuto,
      validação pós, rollback, textos ao cliente).

Pendente do responsável:

- [ ] Confirmar compatibilidade da Hostinger com Node.js e Nitro
- [ ] Configurar variáveis oficiais de produção
- [ ] Executar `release:check`
- [ ] Gerar o build oficial
- [ ] Preparar as Edge Functions e segredos
- [ ] Homologar o instalador Windows antes da sua distribuição
- [ ] Testar impressoras e leitores quando aplicável
- [ ] Preparar recuperação e rollback

### D — Entrada em operação (operacional, pendente)

Decisões de Miguel em 16/12/2026 (decididas, não pendentes):

- [x] Empresas de teste do oficial **não são importadas** ao modelo
      novo e o legado fica isolado/protegido por 7–14 dias após a
      estabilidade; exclusão definitiva só depois, com lista exata de
      UUIDs conferida (passo 50 com travas) — **não no sábado**.
- [x] Plano do Bar do Naldo: Essencial, R$ 100/mês, provisionado
      exatamente no Essencial na migração (sem Dashboard/relatórios/
      financeiro/CRM/compras/integrações).

Pendente do responsável:

- [ ] Obter autorização do estabelecimento
- [ ] Definir janela de atualização
- [ ] Criar a conta superadmin oficial nova e trocar todas as
      credenciais na subida
- [ ] Aplicar somente as migrations homologadas
- [ ] Publicar a aplicação na Hostinger
- [ ] Validar o funcionamento do PDV
- [ ] Conferir estoque e histórico financeiro
- [ ] Manter módulos experimentais bloqueados
- [ ] Monitorar a operação inicial

### Registro de homologação e implantação

| Campo | Preenchimento |
|---|---|
| Versão / commit | v1.20.0 / (preencher na publicação) |
| Responsável | |
| Data de homologação | |
| Janela de publicação | |
| Resultado e observações | |

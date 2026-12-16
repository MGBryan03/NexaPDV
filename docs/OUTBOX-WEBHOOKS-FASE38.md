# Outbox de Webhooks — Fase 38.12 (ativação e operação)

A fila Outbox (`integration_outbox_events`) já recebia os eventos na mesma
transação da operação. A unidade 8 da Fase 38 completou o outro lado:
**processador versionado com claim, resultado por destinatário, retry com
backoff, monitoramento e reprocessamento** — mas o **agendamento automático
depende de infraestrutura que só o Miguel habilita** (extensões e segredos do
projeto Supabase). Até ativar, nada roda sozinho: os eventos ficam visíveis na
tela de Integrações → Webhooks → "Saúde da fila de entregas" (pendentes
crescendo = processador parado), e o dispatch manual continua existindo via
`POST /v1/outbox/dispatch` (API key com escopo `webhooks:manage`, só a empresa
da chave, agora pelo mesmo caminho seguro).

## Como funciona

1. Operação confirmada grava o evento na Outbox na mesma transação
   (`sale.created/cancelled/returned/refunded`, `order.*`, `product.*`,
   `stock.updated`, `price.updated`, `webhook.test`).
2. O processador (`supabase/functions/nexapdv-outbox-processor`) a cada ciclo:
   libera reservas de estoque expiradas
   (`release_expired_stock_reservations`), materializa as entregas por
   destinatário e reivindica as vencidas de **todas** as empresas com claim
   atômico (`claim_outbox_deliveries`: `FOR UPDATE SKIP LOCKED` + lease de
   180s — dois workers nunca entregam a mesma entrega ao mesmo tempo; lease
   vencido volta para a fila).
3. Entrega HTTP POST assinada: `X-Nexa-Signature: sha256=<HMAC-SHA256 de
"timestamp.body">` com o segredo do endpoint (que só existe no servidor —
   a coluna `secret` é revogada para o frontend), `X-Nexa-Timestamp`,
   `X-Nexa-Event`, `X-Nexa-Event-Id` e `Idempotency-Key` com o id do evento
   (retries mantêm o mesmo id: o receptor deduplica por ele), envelope com
   `sequence` e `aggregate` para detectar fora de ordem.
4. Resultado **por destinatário** (`integration_outbox_deliveries`): quem
   confirmou (2xx) nunca recebe de novo por falha de outro endpoint. Falha
   agenda retry com backoff (30s, 60s, 120s, 240s… teto 1h) até
   `max_attempts` (padrão 5); HTTP 410, destino bloqueado por SSRF e payload
   acima do limite do endpoint são falha permanente imediata
   (`dead_letter`, visível na tela, com reprocessamento manual).
5. **Evento sem destinatário** vira `no_subscriber` — nunca `delivered`. É
   reavaliado a cada ciclo por 7 dias (endpoint cadastrado depois recebe o
   que ainda vale); depois disso permanece visível como "sem destinatário" e
   o botão **Reprocessar** força a reavaliação sem limite de idade.
6. **Ordenação por agregado**: para um mesmo endpoint, um evento só é
   entregue quando os anteriores do mesmo agregado (ex.: mesma venda) já
   estão terminais para ele. `dead_letter` não trava a fila para sempre.
7. Monitoramento: tela de Integrações → Webhooks (saúde da fila, idade do
   evento aguardando há mais tempo, eventos recentes com resultado por
   destinatário, reprocessar) e RPCs `outbox_queue_health` /
   `outbox_recent_events` / `reprocess_outbox_event` (só quem configura a
   empresa).

## Ativação (infra do Miguel — nada disso foi feito automaticamente)

Pré-requisito: aplicar a migration
`202612130008_phase38_8_outbox_automatica.sql` e fazer deploy das edge
functions `nexapdv-outbox-processor` (nova) e `nexapdv-api` (dispatch
atualizado). O `supabase/config.toml` já declara `verify_jwt = false` para o
processador (autenticação por token próprio, abaixo).

### 1. Secret da edge function

Gerar um token forte (ex.: `openssl rand -hex 32`) e cadastrar como secret da
edge function — **não** colocar no repositório nem no frontend:

```bash
supabase secrets set OUTBOX_PROCESSOR_TOKEN=<token-gerado>
```

Sem esse secret, o processador só aceita chamada com a service role key no
`Authorization: Bearer` (o agendamento por pg_cron usa o token).

### 2. Opção A — pg_cron + pg_net no Supabase (recomendada)

1. Habilitar as extensões `pg_cron` e `pg_net` no projeto
   (Dashboard → Database → Extensions, ou `create extension`).
2. Guardar no **Vault** os dois segredos que o job lê em tempo de execução
   (o token é o mesmo do passo 1; a URL é a da edge function).
   **Idempotência:** `create_secret` repetido com o mesmo nome não
   atualiza — conferir antes com `select name from vault.secrets
   where name in ('nexapdv_outbox_processor_url',
   'nexapdv_outbox_processor_token');`; se o nome já existir, usar
   `select vault.update_secret(id, '<novo-valor>') from vault.secrets
   where name = '<nome>';` e só criar o que não existir. Pré-checagem
   somente leitura de extensões/`cron.job` na sexta da janela:
   DEPLOYMENT §6 (R3).

   ```sql
   select vault.create_secret(
     'https://<project-ref>.supabase.co/functions/v1/nexapdv-outbox-processor',
     'nexapdv_outbox_processor_url');
   select vault.create_secret('<token-gerado>', 'nexapdv_outbox_processor_token');
   ```

3. Rodar o agendamento versionado (idempotente; pode rodar de novo):

   ```sql
   select public.schedule_outbox_processor();
   ```

   Retorno esperado: `{"ok": true, "scheduled":
["nexapdv-release-expired-reservations", "nexapdv-outbox-processor"],
"missing": []}`. Se algo faltar, o campo `missing` diz exatamente o quê
   (extensão ou segredo ausente) — a função não finge sucesso. Com só o
   `pg_cron` habilitado, ela já agenda a liberação de reservas expiradas
   (SQL puro, sem credencial) e reporta o resto como pendente.

   Jobs criados (a cada minuto): `nexapdv-outbox-processor` (chama a edge
   function via `net.http_post` com o token lido do Vault) e
   `nexapdv-release-expired-reservations`. Para pausar/rollback,
   desagendar **os dois** jobs e conferir 0 linhas (DEPLOYMENT §6 R2).

### 3. Opção B — worker/cron externo

Qualquer agendador (cron de servidor, GitHub Actions, etc.) chamando a cada
minuto:

```bash
curl -X POST 'https://<project-ref>.supabase.co/functions/v1/nexapdv-outbox-processor' \
  -H 'Content-Type: application/json' \
  -H 'x-outbox-processor-token: <token-gerado>' \
  -d '{"source":"worker-externo"}'
```

Dois workers simultâneos são seguros (claim com `SKIP LOCKED`), mas um só a
cada minuto basta: cada ciclo processa até 8 lotes de 25 entregas.

### 4. Conferir que está rodando

- Resposta do processador: `ok`, `claimed/delivered/failed/dead_letter`,
  `released_expired_reservations` e `queue_health`.
- Tela Integrações → Webhooks: pendentes zerando e "última entrega"
  avançando; botão **Testar pela fila** enfileira `webhook.test` e o
  resultado aparece por destinatário.
- `select * from cron.job;` e `cron.job_run_details` para o histórico do
  agendamento (opção A).

## Contrato do receptor

- Responder 2xx rápido (timeout por endpoint, padrão 8s); processar depois.
- Deduplicar por `Idempotency-Key`/`X-Nexa-Event-Id` (entrega é
  _at-least-once_: retry após timeout pode repetir um evento já recebido).
- Conferir `X-Nexa-Signature` = `sha256=` + HMAC-SHA256 de
  `"<X-Nexa-Timestamp>.<corpo bruto>"` com o segredo exibido na criação do
  endpoint (ele não é exibido de novo; perdeu, cadastre outro endpoint).
- 410 = "não existo mais" (para de tentar na hora); 5xx/429 = tente de novo.

## Pendências conhecidas (decisão do Miguel)

- **Ativação do agendamento** (acima): extensões, Vault e secret são infra
  do projeto; sem eles o processador não roda sozinho.
- **Retenção**: eventos `delivered`/`no_subscriber` antigos e o histórico
  `webhook_deliveries` crescem sem limpeza automática; definir janela de
  retenção antes de criar rotina de expurgo (nada é apagado em silêncio).
- `pix.paid` continua sem produtor (confirmação Pix é a 38.13); endpoints
  antigos assinando só isso ficam `no_subscriber` para esse tipo — a tela não
  oferece mais esse evento.

# Fase 39 — Unidade 5: atualizações (39.17), CI (39.18) e monitoramento (39.19)

Data: 14/12/2026. Base: `main` 6d3e54c (Unidade 4). Instalação reproduzível
(39.2) em `docs/INSTALACAO-REPRODUZIVEL.md`; checklists físicos (39.15/39.16)
em `docs/FASE39-CHECKLISTS-FISICOS-WINDOWS-PERIFERICOS.md`; relatório final
(39.20) em `docs/FASE39-RELATORIO-EVIDENCIAS.md`.

## 39.17 — Mecanismo de atualização (electron-updater)

### Como é (revisado no código)

- `electron-updater@6.8.11`, provider **generic** HTTPS:
  `<base>/<stable|beta>` com `channel: latest` (`latest.yml` +
  instalador + `.blockmap`). Base padrão `https://nexapdv.tech`,
  sobrescrevível por `NEXAPDV_UPDATE_BASE_URL`.
- **Canais**: `stable` (produção) e `beta` (piloto), escolhidos por
  terminal na tela da estação (`desktop:setReleaseChannel`, persistido
  em `station-config.json`). Qualquer valor fora disso vira `stable`.
- **Integridade**: o electron-updater confere o **sha512** do instalador
  contra o `latest.yml` baixado via HTTPS antes de considerar o update
  baixado. **Assinatura de código: não há** — `forceCodeSigning: false`
  e `verifyUpdateCodeSignature: false` no `electron-builder.yml`
  (Unidade 1): o Windows não valida o publicador e o SmartScreen pode
  avisar. Integridade do arquivo ≠ autenticidade do publicador.
- **Não interromper operação crítica**: instalar é manual (botão na tela
  da estação, só aparece com update baixado); `autoInstallOnAppQuit:
  false`, `allowDowngrade: false`.
- **Preservar dados locais**: backup preventivo em `userData/backups`
  antes de instalar; NSIS `deleteAppDataOnUninstall: false`.

### Bugs reais encontrados e corrigidos nesta unidade

1. **Update nunca baixava**: `autoDownload: false` e **nenhum**
   `downloadUpdate()` no código — o app anunciava a versão nova, mas o
   download nunca começava e o botão "Instalar agora" nunca aparecia.
   Agora, em `update-available`, o download começa em segundo plano
   (não interrompe a operação); instalar continua manual.
2. **Guarda de operação crítica nunca acionada**: o IPC
   `desktop:setCriticalOperation` existia e `installUpdateNow` o
   respeitava, mas **nenhuma tela o chamava** — a proteção era fictícia.
   O PDV agora avisa o processo principal enquanto há carrinho,
   pagamento aberto ou envio em andamento (e limpa ao sair).
3. **Instalar sem download / sem backup**: `installUpdateNow` chamava
   `quitAndInstall()` mesmo sem update baixado e ignorava falha do
   backup preventivo. Agora recusa nos dois casos, com mensagem clara.
4. **Backup incompleto**: copiava só `.db/.sqlite/.json` da raiz do
   `userData` — o banco offline real vive em
   `nexapdv-offline/nexapdv_local.sqlite` e **ficava fora**. Backup
   agora é recursivo (exceto `backups/` e `logs/`).
5. **Base de update sem validação**: `NEXAPDV_UPDATE_BASE_URL` aceitava
   qualquer URL, inclusive HTTP. Agora só HTTPS (HTTP apenas em
   loopback p/ homologação); valor inválido cai no domínio oficial.

### O que exige certificado/infra (não é código)

- **Certificado de assinatura de código** (OV/EV) + `CSC_LINK`/
  `CSC_KEY_PASSWORD` no build e `verifyUpdateCodeSignature: true` —
  decisão e custo do Miguel; sem isso, SmartScreen e ausência de
  autenticidade do publicador permanecem (documentado, não escondido).
- **Hospedagem do feed**: publicar `latest.yml` + instalador +
  `.blockmap` em `https://nexapdv.tech/stable/` (e `/beta/`) a cada
  release homologada. Hoje não há evidência de feed publicado — o
  mecanismo está pronto no cliente, a distribuição é pendência de infra.
- Rollback: `allowDowngrade: false` por design; voltar versão = instalar
  manualmente o instalador anterior (dados locais preservados pelo NSIS).

## 39.18 — CI completo (patch em docs/, não aplicado)

A integração do GitHub não tem permissão `workflows` (403, Unidades 1–4),
então **`.github/workflows/` não foi tocado**. Entregue para o Miguel
aplicar com a conta dele:

- `docs/ci/ci-quality-gate.yml` — substitui o gate atual (Node 20 →
  **22**): jobs `quality` (install `npm ci`, typecheck, lint, vitest+
  cobertura, build, ordenação de migrations, `npm audit --audit-level=high`,
  artifact de cobertura), `database` (banco isolado: migrations reais +
  RLS + integração no PGlite; concorrência em PostgreSQL real descartável,
  70 cenários) e `e2e` (Playwright Chromium; fluxo autenticado só com os
  secrets de homologação `E2E_USER_EMAIL`/`E2E_USER_PASSWORD`, senão
  skipped com motivo; artifact do relatório).
- `docs/ci/desktop-windows.yml` — instalador Windows como job **separado
  e manual** (`workflow_dispatch`/tag, `windows-latest`, typecheck+testes
  antes de empacotar, `.exe`+`latest.yml` como artifact, **sem publicar**).

Para "falha crítica bloqueia": após copiar os arquivos, marcar os três
jobs do gate como *required status checks* da `main` (Settings >
Branches) — instrução no cabeçalho do arquivo. YAML validado localmente
(parse OK); execução real só após o Miguel aplicar.

## 39.19 — Monitoramento

### O que já existia (inventário)

| Camada | Existe | Limite |
| --- | --- | --- |
| Banco/auditoria | `audit_logs`, `api_audit_logs`, trilha imutável (37.14), `offline_sync_logs`, `payment_state_history`, `fiscal_document_events` | consulta manual via SQL/superadmin |
| Outbox/integrações | `integration_outbox_events/deliveries` com status, backoff e `next_retry_at`; processador via pg_cron+pg_net (Fase 38) | sem alerta quando uma entrega esgota retries |
| Edge functions | logs da plataforma Supabase; auth própria por função | sem agregação/alerta configurados no repo |
| Desktop | `userData/logs/desktop.log` sanitizado (CPF/CNPJ/e-mail/token), diagnóstico da estação, exportação sanitizada, marcador de crash | local ao terminal; ninguém vê sem o operador exportar |
| Frontend | `src/lib/observability.ts` (eventos estruturados + health snapshot) | **não era chamado em nenhum lugar**; buffer só em memória |
| Servidor web | `error-capture` + `console.error` no `server.ts` | depende do log da hospedagem |

### Implementado nesta unidade (mínimo seguro)

- **`GET /api/health`** (`src/routes/api.health.ts` + `src/lib/health.ts`,
  com testes): `{status, version, environment, timestamp, checks}` —
  **sem** URL, chave, empresa ou dado de negócio; `200 ok` / `503
  degraded` (config ausente/placeholder) e `cache-control: no-store`.
  É o alvo para um monitor de uptime externo.
- **Diagnóstico desktop honesto**: `internetOnline` e `dbOk` eram
  **fixos em `true`**; agora são medidos (`net.isOnline()`, motor
  offline + filas legíveis) e o diagnóstico inclui `queuePending`
  (operações offline não sincronizadas), operação crítica ativa e
  versão de update baixada.

### Alertas só para intervenção real (recomendação, não implementado)

Alertar apenas quando alguém precisa agir: `/api/health` 503/fora do ar
por >5 min; entrega de outbox em falha definitiva ou fila crescendo sem
drenar; edge function com erro 5xx recorrente; terminal com fila offline
pendente há >24h (exige o terminal reportar — hoje não reporta).
Não alertar: retry de outbox dentro do backoff, update disponível,
offline curto de terminal.

### Depende de serviço externo / decisão do Miguel

Monitor de uptime (ex.: UptimeRobot/Better Stack) apontando para
`/api/health`; agregação de erros (ex.: Sentry) no frontend/edge;
consulta agendada de saúde da outbox com canal de alerta (e-mail/
WhatsApp); telemetria de terminais (fila pendente/versão) — cada um
exige conta, segredo e decisão de privacidade (LGPD) fora do repo.

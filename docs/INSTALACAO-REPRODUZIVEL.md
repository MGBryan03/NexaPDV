# Instalação reproduzível (Fase 39.2)

Objetivo: uma pessoa com acesso **só ao repositório** consegue instalar,
configurar homologação, testar, compilar e gerar o instalador Windows
seguindo este documento. Todos os comandos abaixo existem nos `scripts`
do `package.json` (conferido em 14/12/2026) ou são ferramentas padrão
(`git`, `npm`, Supabase CLI).

## 1. Pré-requisitos

| Item | Versão | Por quê |
| --- | --- | --- |
| Node.js | **≥ 22.12.0** (`.nvmrc` = `22`; `engines` no package.json) | `@tanstack/react-start` e Electron 44 exigem |
| npm | o que acompanha o Node 22 | `npm ci` usa o `package-lock.json` |
| Git | qualquer recente | clone |
| Supabase CLI | recente (só para banco/edge functions de homologação) | migrations e secrets |
| Windows 10/11 x64 | só para `desktop:dist` e homologação física | instalador NSIS |

Confira: `node --version` (≥ v22.12.0) e `npm --version`.

## 2. Clone e instalação

```bash
git clone <URL_DO_REPOSITORIO_AUTORIZADO>
cd NexaPDV
npm ci
```

`npm ci` (não `npm install`) instala exatamente o `package-lock.json` —
é a instalação reproduzível. Se o lock e o `package.json` divergirem,
o `npm ci` falha de propósito.

## 3. Variáveis de ambiente

```bash
cp .env.example .env.local   # Windows PowerShell: Copy-Item .env.example .env.local
```

Preencha `.env.local` com o projeto Supabase **de homologação** (nunca
produção em desenvolvimento). O `.env.example` documenta **todas** as
variáveis lidas pelo código, com exemplo sem segredo:

- **Frontend (`VITE_*`)**: `VITE_APP_ENV`, `VITE_APP_VERSION`,
  `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (anon é pública; a
  segurança é a RLS), `VITE_PAYMENT_GATEWAY_MODE`,
  `VITE_FISCAL_DEFAULT_ENV`, `VITE_NOTIFICATIONS_MODE`,
  `VITE_NOTIFICATIONS_TEST_SINK`. Trava em `src/config/environment.ts`:
  modos `live`/`producao` só têm efeito com `VITE_APP_ENV=production`.
- **E2E (opcionais)**: `E2E_BASE_URL`, `E2E_USER_EMAIL`,
  `E2E_USER_PASSWORD` — sem a credencial, o fluxo autenticado do
  Playwright é *skipped* com motivo explícito.
- **Scripts/banco (nunca no frontend)**: `DATABASE_URL`,
  `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`,
  `DEV_SERVICE_ROLE_KEY`.
- **Desktop (opcional)**: `NEXAPDV_UPDATE_BASE_URL` (HTTPS; HTTP só em
  loopback — ver 39.17).
- **Release Windows**: `CSC_LINK`/`CSC_KEY_PASSWORD` (assinatura, ainda
  sem certificado — ver 39.17).
- **Edge Functions**: segredos no Supabase (`supabase secrets set`),
  nunca neste arquivo: `ALLOWED_ORIGINS`, `OUTBOX_PROCESSOR_TOKEN`,
  `SAAS_BILLING_WEBHOOK_SECRET`, `ALLOW_INSECURE_WEBHOOK_HTTP`
  (+ `SUPABASE_*` injetadas pela plataforma).

Variáveis removidas do exemplo na Fase 39 por não serem lidas em nenhum
lugar do código: `VITE_PROD_SUPABASE_PROJECT_REF`, `VITE_DEBUG_LOGS`.

Sem `.env.local`, o app sobe com placeholders (`src/lib/env.ts`) e a
tela de login renderiza, mas **nenhuma operação real funciona** — e o
`GET /api/health` responde `503 degraded` (39.19).

## 4. Banco de homologação

Duas vias, nenhuma toca produção:

**a) Testes de integração sem banco externo (recomendado p/ dev):**
`npm test` já aplica as 52 migrations reais num Postgres embarcado
(PGlite/WASM) e prova RLS, RPCs e idempotência (Unidade 3).

**b) Projeto Supabase de homologação próprio:**

```bash
supabase link --project-ref <ref-do-seu-projeto-de-homologacao>
supabase db push            # aplica supabase/migrations/ em ordem
supabase functions deploy   # nexapdv-api, nexapdv-fiscal,
                            # nexapdv-offline-auth, nexapdv-outbox-processor
supabase secrets set ALLOWED_ORIGINS=https://seu-dominio-exemplo.com \
  OUTBOX_PROCESSOR_TOKEN=<segredo> SAAS_BILLING_WEBHOOK_SECRET=<segredo>
```

Depois aponte `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` para esse
projeto e crie o usuário/empresa de homologação pelo fluxo de cadastro
(`/auth?mode=up`). Esse mesmo usuário serve de credencial E2E.

## 5. Rodar, testar e compilar

```bash
npm run dev            # Vite em http://localhost:8181 (porta única, 39.14)
npm run typecheck      # tsc --noEmit
npm run lint           # eslint (0 erros; warnings exhaustive-deps conhecidos)
npm test               # vitest completo (unitário + integração PGlite)
npm run test:coverage  # vitest com cobertura
npm run build          # build de produção (Vite/Nitro -> .output)
npm run preview        # serve o build na porta 8181
npm run audit:deps     # npm audit --audit-level=high
```

E2E (uma vez por máquina baixa o Chromium):

```bash
npm run test:e2e:install
npm run test:e2e       # sobe o dev server sozinho; ver E2E_* acima
```

Concorrência em PostgreSQL real (opcional, fora do CI atual):

```bash
npm install --no-save embedded-postgres pg
node scripts/phase39-real-pg-concurrency.mjs   # usuário comum, não root
```

## 6. Desktop Windows

```bash
npm run desktop:dev    # Vite 8181 + Electron (desenvolvimento)
npm run desktop:dist   # vite build + electron-builder NSIS x64
```

`desktop:dist` gera `release-hostinger/NexaPDV-Setup-<versão>.exe`
(config única em `electron-builder.yml`, appId `tech.nexapdv.desktop`).
Requisitos e limites honestos:

- Rodar **no Windows** para o instalador final e a homologação física
  (checklists 39.15/39.16 em
  `docs/FASE39-CHECKLISTS-FISICOS-WINDOWS-PERIFERICOS.md`).
- Sem certificado de assinatura, o instalador sai **sem assinatura** e
  o SmartScreen pode avisar (39.17).
- `npm run desktop:publish` publica no feed de updates — só após
  homologação e aprovação da versão; nunca como passo de rotina.

## 7. Problemas comuns

| Sintoma | Causa provável |
| --- | --- |
| `npm ci` falha por lock divergente | lock desatualizado; não use `npm install` para "consertar" sem revisar o diff |
| Electron abre tela de erro pedindo reinstalação | bundle local ausente (`.output`/`dist`); rode `npm run build` antes / reinstale — por design não cai para o site hospedado (39.14) |
| Playwright falha ao lançar browser | faltou `npm run test:e2e:install` |
| `/api/health` 503 | `VITE_SUPABASE_*` ausentes/placeholder |
| Login não funciona em dev | `.env.local` apontando para projeto errado ou usuário inexistente na homologação |

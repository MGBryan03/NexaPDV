# Fase 39 — Unidade 1: Dependências (39.1), Electron/porta (39.14) e Playwright

Data: 14/12/2026. Base: `main` em `b2c6050`, CI verde.

## 1. Auditoria de dependências (39.1)

Método: varredura de imports reais (`from`/`import`/`require`/`@import`) em
`src/`, `electron/`, `scripts/`, `e2e/`, `drizzle/`, `supabase/` e configs;
análise do `package-lock.json` (951 entradas, lockfile v3).

### Ferramentas dos scripts sem declaração (corrigido)

| Script | Ferramenta | Antes | Agora |
| --- | --- | --- | --- |
| `test:e2e` | `playwright` | ausente (script quebrado) | `@playwright/test@^1.66.0` em devDependencies |
| `env:verify-staging` | `tsx` | só transitivo (via drizzle-kit) | `tsx@^4.23.15` em devDependencies |

Os demais scripts (vite, tsc, eslint, prettier, vitest, electron,
electron-builder, concurrently, wait-on) já tinham a ferramenta declarada.

### Removidas (prova de não-uso: zero imports no repo)

- `@hookform/resolvers` — nenhum import; `react-hook-form` só é usado pelo
  componente `ui/form.tsx`.
- `date-fns` (declaração direta) — nenhum import direto; continua no lock
  como dependência transitiva do `react-day-picker`.
- `@tanstack/router-plugin` (declaração direta) — nenhum import direto;
  continua no lock, na mesma versão exata (1.168.42), via
  `@tanstack/start-plugin-core`.
- `postgres` (dev) — nenhum import; os scripts usam `psql` via Docker.

### Mantidas apesar de sem import direto (justificativa)

- `eslint-config-prettier` — peerDependency obrigatória do
  `eslint-plugin-prettier`.
- `drizzle-orm` — par do `drizzle-kit`; `drizzle/schema.ts` está vazio hoje,
  mas remover quebraria o fluxo de schema/migração local.
- `@testing-library/react` — infraestrutura de teste (o `jest-dom` já é
  usado em `src/test/setup.ts`); mantida para testes de componente.
- `react-dom` — runtime do React/TanStack Start, mesmo sem import direto.
- Componentes `ui/*` (Radix, cmdk, vaul, recharts etc.) — cada dependência é
  importada pelo seu componente shadcn; vários componentes ainda não são
  usados pelas rotas, mas são tree-shaken no build. Remover exigiria apagar
  componentes — fora do escopo desta unidade.
- `qrcode` + `qrcode.react` — ambos usados, em telas diferentes.

### Reclassificadas para devDependencies (só build, inflam o instalador)

`tailwindcss`, `@tailwindcss/vite`, `vite-tsconfig-paths` estavam em
`dependencies` e iam parar no `node_modules` do pacote Electron. São
ferramentas de build; o runtime empacotado usa o bundle `.output`.

### Bug encontrado: animações sem CSS

`tw-animate-css` estava declarado mas nunca importado, enquanto as classes
`animate-in`/`animate-out` aparecem ~45 vezes nos componentes. Adicionado
`@import "tw-animate-css";` em `src/styles.css` (confirmado no CSS do build).

### Compatibilidade Node/Vite/TanStack/Electron

Versões instaladas: Node local 24.22.1, Vite 8.1.6, TanStack Start 1.168.60,
Router 1.170.41, Electron 44.12.2, React 19.3.0, TypeScript 5.9.3,
Vitest 4.1.11, Nitro 3.0.260603-beta.

- `@tanstack/react-start` e `electron` exigem **Node ≥ 22.12.0**, mas o CI
  rodava Node 20 (passava porque `engines` não é imposto). Corrigido:
  `engines.node >=22.12.0` no `package.json`, `.nvmrc` com `22` e CI em
  Node 22 — **pendente de aplicação manual**: a integração do GitHub não
  tem permissão `workflows` e recusou (403) o push do arquivo de CI; a
  mudança é só `node-version: "20"` → `"22"` em
  `.github/workflows/ci-quality-gate.yml` (patch salvo fora do repo).
  Até lá o CI segue em Node 20, que funciona porque `engines` não é imposto.
- Nenhuma atualização de versão foi feita nesta unidade além das adições
  acima — atualizações ficam para unidade própria, com teste após cada uma.

### Duplicadas (transitivas)

92 nomes aparecem em mais de uma versão no lock, quase todos transitivos e
esperados: binários por plataforma (`@esbuild/*` em 3 versões via
drizzle-kit/vite/nitro, `lightningcss-*` em 2), `semver` (6 versões),
`fs-extra` (6), `minimatch` (4), `brace-expansion` (4), `react-is` (3, via
recharts), `undici` (2) etc. Nenhuma duplicação é de dependência direta;
resolver exigiria `overrides` agressivos com risco de quebra — não feito.
Já existem overrides de `rolldown` (1.2.1) e `tar` (^8.0.2) da auditoria
anterior.

### Licenças (resumo do lock, 951 pacotes)

MIT 762 · ISC 70 · Apache-2.0 32 · BSD-3-Clause 28 · MPL-2.0 24 ·
BSD-2-Clause 18 · BlueOak-1.0.0 6 · demais (Unlicense, 0BSD, CC-BY-4.0,
Python-2.0, WTFPL) 9. Nenhuma licença copyleft forte (GPL/AGPL) na árvore.

### Lock sincronizado

`package-lock.json` regenerado e conferido contra o `package.json`
(raiz do lock reflete adições/remoções/engines). `npm audit` local é
bloqueado pelo registry deste ambiente; o gate de auditoria roda no CI.

## 2. Electron e porta (39.14, parte de código)

### Porta unificada em 8181

- Antes: Vite em 8181 (`vite.config.mts`), mas `desktop:dev` esperava
  `http://localhost:5173` — o Electron nunca subia pelo script.
- Agora: `desktop:dev` espera `http://localhost:8181`; `vite preview`
  também fixado em 8181.
- Em dev, o Electron **sempre** usa o Vite: antes, se existisse um
  `.output` antigo, ele servia o build velho por cima do dev server.
- `desktop:dist` agora roda `vite build` antes do electron-builder
  (antes empacotava o `.output` que estivesse no disco, ou nenhum).

### Runtime local sem depender do site hospedado

- Antes: app empacotado sem bundle local caía para `https://nexapdv.tech`
  (`HOSTED_APP_URL`) — o PDV "desktop" virava o site.
- Agora: sem `.output`/`dist` local, mostra a tela local de erro (data:)
  pedindo reinstalação. O domínio hospedado segue usado só para
  updates/changelog. Navegação interna para o site hospedado também saiu
  da allowlist (abre no navegador externo).

### Segurança das janelas

| Item | Antes | Agora |
| --- | --- | --- |
| Janela principal `sandbox` | `false` | `true` |
| `contextIsolation` / `nodeIntegration` | `true` / `false` | mantidos |
| Janela de impressão | sem `sandbox` explícito | `sandbox: true` |
| Janela da gaveta (RJ11) | sem `webPreferences` | explícitas + `sandbox: true` |
| IPC | allowlist no preload + validação de origem no main | mantido; handlers `desktop:getLogs` e `desktop:openLogsFolder`, que a UI já chamava mas **não existiam**, foram implementados |
| `electron/desktop-runtime.cjs` | `require` no main, exports nunca chamados, canais kebab-case nunca registrados | require removido; arquivo marcado como legado candidato a exclusão pós-homologação |

O preload só usa `contextBridge`/`ipcRenderer`, compatível com sandbox.

### electron-builder: fonte única e assinatura

- Antes: duas configs divergentes — `package.json` (`appId`
  `com.nexapdv.desktop`, `files` sem `.output`) e `electron-builder.yml`
  (`appId` `tech.nexapdv.desktop`). Bloco `build` do `package.json`
  removido; vale só o yml, appId oficial **`tech.nexapdv.desktop`**.
- `files` do yml: removidos `main.cjs`/`preload.cjs` da raiz (inexistentes),
  adicionado `public/favicon.ico`.
- **Assinatura de código desabilitada** e documentada no yml
  (`forceCodeSigning: false`, `verifyUpdateCodeSignature: false`): sem
  certificado, o instalador sai sem assinatura e o SmartScreen pode avisar.
  Para assinar: definir `CSC_LINK`/`CSC_KEY_PASSWORD` no build.

### Pendências físicas (Windows do Miguel)

1. `npm run desktop:dev` — conferir que o Electron abre no Vite 8181.
2. `npm run desktop:dist` — gerar o instalador e instalar; conferir que
   abre offline (sem rede) a partir do bundle local.
3. Impressão silenciosa e gaveta RJ11 com `sandbox: true`.
4. Botões de logs da tela da estação (handlers novos).
5. Decidir exclusão de `electron/desktop-runtime.cjs`.
6. Certificado de assinatura, se quiser tirar o aviso do SmartScreen.

## 3. Playwright (setup)

- `playwright.config.ts` novo: `testDir: e2e/`, baseURL
  `E2E_BASE_URL || http://localhost:8181`, sobe `npm run dev` via
  `webServer` (reusa servidor local fora de CI), projeto Chromium,
  trace/screenshot em falha, `test-results/` e `playwright-report/` no
  `.gitignore`. `tsconfig.json` passou a incluir config + `e2e/`.
- Spec existente corrigido: apontava para `/login` (404 — a rota real é
  `/auth`) e rotas inexistentes (`/pedidos`, `/equipe` → `/pedidos-online`,
  `/usuarios`); URLs agora relativas ao `baseURL`.
- Novo script `test:e2e:install` (`playwright install chromium`) — rodar
  uma vez por máquina. Neste ambiente o Chromium headless shell foi
  baixado e o smoke rodou de verdade.
- Resultado local: **1 passed** (tela de login `/auth` com campos
  visíveis), **1 skipped** (fluxo autenticado, requer `E2E_USER_EMAIL` /
  `E2E_USER_PASSWORD`).
- CI ainda não roda e2e (exigiria baixar o browser no job) — decisão
  pendente, não incluída nesta unidade.

## 4. Verificação executada

- `npm run typecheck` — 0 erros (inclui `playwright.config.ts` e `e2e/`).
- `npm run lint` — 0 erros, 14 warnings pré-existentes (exhaustive-deps).
- `npm test` — 191/191 testes em 16 arquivos.
- `npm run build` — OK; CSS gerado contém `animate-in`.
- `npm run test:e2e` — 1 passed, 1 skipped (ver acima).
- `node --check electron/main.cjs` — sintaxe OK.

# Implantação controlada v1.20.0 — Item 4: Hostinger (roteiro)

> Preparação documental de 16/12/2026. **Nada aqui foi executado**:
> nenhum acesso à Hostinger ou ao Supabase oficial foi feito nesta
> preparação. Complementa `docs/DEPLOYMENT.md` (§0–§7) e substitui, em
> caso de divergência, o roteiro antigo
> `docs/ROTEIRO_PUBLICACAO_HOSTINGER_V1_20.md` (que ainda cita
> `supabase db push`/migrations genéricas no oficial — **proibido**,
> ver DEPLOYMENT §0/§4). Pré-requisito: itens de backup/cópia/migração
> incremental testada (DEPLOYMENT §4, frente separada) concluídos e
> aprovados antes do passo 6.

## 0. Regras que não mudam

- Oficial = `ynmigmkgvcdlzwhcoejn` (Bar do Naldo/Hostinger).
  Desenvolvimento = `egfnckltqroptiefzacz`. Homologação =
  `pyplgpbrohdmnbtffwba`. Nunca rotular dev como produção.
- Nunca `supabase db push` no oficial; só os scripts incrementais
  homologados sobre cópia isolada (DEPLOYMENT §4).
- Integração automática GitHub → Supabase **desativada** no oficial
  antes de qualquer push (confirmar no painel do projeto oficial).
- Segredos só por nome neste documento; valores vivem no painel da
  Hostinger/Supabase, nunca no repo, chat ou print.
- Fiscal real, Pix automático e offline comercial: **bloqueados**
  (não vender, não prometer, não ativar) até homologação própria.

## 1. Confirmar o plano Hostinger (Node/Nitro)

A aplicação é TanStack Start + Nitro/SSR: `npm run build` gera
`.output/` com runtime Node (`.output/server/index.mjs`, inclui
`/api/health`) + assets em `.output/public/`. **Não é SPA estática.**

- [ ] No hPanel, confirmar que o plano contratado para
      `nexapdv.tech` suporta aplicação **Node.js** (processo
      persistente), não só hospedagem estática/PHP.
- [ ] Confirmar versão do Node disponível ≥ 22 (mesma do CI) e como
      definir comando de start, porta e variáveis de ambiente.
- [ ] Confirmar como o plano expõe o processo no domínio (proxy
      reverso/SSL) e se há reinício automático em caso de queda.
- [ ] Se o plano atual for só estático: **parar** e decidir upgrade
      de plano ou provedor Node — não converter o app para SPA
      estática para caber na hospedagem.
- [ ] Registrar: plano, versão Node, comando de start
      (`node .output/server/index.mjs`), pasta da aplicação e onde
      ficam os logs.

## 2. Variáveis oficiais (somente nomes)

Frontend/build (vão para o bundle; definir na Hostinger e/ou no
ambiente de build oficial):

| Nome | Observação |
|---|---|
| `VITE_APP_ENV` | `production` |
| `VITE_APP_VERSION` | versão publicada (ex.: `1.20.0`) |
| `VITE_SUPABASE_URL` | URL do projeto **oficial** |
| `VITE_SUPABASE_PROJECT_REF` | ref do oficial; deve conferir com a URL |
| `VITE_SUPABASE_ANON_KEY` | chave pública (anon/publishable) do oficial |
| `VITE_PAYMENT_GATEWAY_MODE` | **`sandbox`** (exato; nunca `live` enquanto Pix automático bloqueado) |
| `VITE_FISCAL_DEFAULT_ENV` | **`homologacao`** (exato; nunca `producao` enquanto fiscal bloqueado) |
| `VITE_NOTIFICATIONS_MODE` | **`disabled`** (exato) até decisão contrária |
| `VITE_NOTIFICATIONS_TEST_SINK` | só se notificações forem ligadas em teste |

Nunca no frontend/Hostinger web: `SUPABASE_SERVICE_ROLE_KEY`,
`DATABASE_URL`, `DEV_SERVICE_ROLE_KEY` (scripts locais apenas).

- [ ] Conferir nome a nome no painel, sem colar valores em documento.
- [ ] Confirmar que nenhuma variável aponta para dev/homologação.

Carregamento no build (P2, fonte única): arquivo fora do repo,
permissão `600`, um shell por ambiente — nunca oficial e homologação
no mesmo shell:

```bash
set -a; . "$HOME/.config/nexapdv/oficial.env"; set +a
npm run release:check
```

## 3. `release:check` (obrigatório antes do build oficial)

Com as variáveis oficiais carregadas no ambiente de build:

```bash
npm run release:check
```

É `node scripts/check-env.mjs --publication --probe`: valida o
ambiente e faz GET somente leitura em `<url>/rest/v1/` exigindo
HTTP 200 (comprova que a chave pública pertence ao projeto
declarado). Se falhar: **parar**, corrigir variável/projeto — nunca
contornar a trava nem trocar para dev/homologação.

- [ ] Saída do `release:check` registrada (data/hora, commit) sem
      valores de segredos.

## 4. Build oficial

A partir do commit aprovado da v1.20.0 (CI verde, DEPLOYMENT §1):

```bash
npm ci
npm run typecheck
npm test
npm run lint
npm run release:check
npm run build
```

- [ ] Artefato é `.output/` (server + public). Registrar commit,
      data/hora e SHA-256 de `.output/server/index.mjs` (ou do
      pacote enviado).
- [ ] Guardar o deployment anterior intacto e identificável para
      rollback (passo 7) — não sobrescrever sem cópia.

## 5. Edge Functions reais + segredos (nomes)

Únicas funções (`supabase/functions/`, DEPLOYMENT §2), todas com
autenticação própria (`verify_jwt = false`):

```bash
npx supabase functions deploy nexapdv-api nexapdv-fiscal nexapdv-offline-auth nexapdv-outbox-processor --project-ref ynmigmkgvcdlzwhcoejn
```

Segredos a configurar **no projeto oficial** (`supabase secrets set
NOME=...`, valores fora do repo/chat):

| Nome | Uso |
|---|---|
| `SUPABASE_URL` / `SUPABASE_ANON_KEY` / `SUPABASE_SERVICE_ROLE_KEY` | injetadas pelo Supabase; conferir presença |
| `ALLOWED_ORIGINS` | **exato:** `https://nexapdv.tech,https://www.nexapdv.tech` — sem barra no fim, sem `localhost`, sem curinga |
| `OUTBOX_PROCESSOR_TOKEN` | token server-to-server do `nexapdv-outbox-processor` |
| `SAAS_BILLING_WEBHOOK_SECRET` | webhook de billing SaaS |
| `ALLOW_INSECURE_WEBHOOK_HTTP` | manter desligado em produção |

- [ ] **Segredos Pix/fiscal ausentes de propósito (P3):**
      `PIX_VERIFY_URL_*`, `PIX_VERIFY_TOKEN_*`,
      `PIX_WEBHOOK_SECRET_*` e qualquer segredo de provedor fiscal
      **não** são configurados nesta virada — a ausência mantém Pix
      automático e fiscal bloqueados/não verificados. Não inventar
      valor para "completar a lista"; configurar só na homologação
      própria de cada um.
- [ ] Deploy das 4 funções no oficial só dentro da janela
      (item 6), depois da migração incremental homologada.
- [ ] Agendamento da outbox (pg_cron + pg_net + Vault) reconfigurado
      no oficial com o token novo; conferir chamadas HTTP 200.
- [ ] `nexapdv-fiscal` publicada ≠ fiscal liberado: continua
      bloqueado para cliente até provedor homologado.

## 6. Domínio `nexapdv.tech`

- [ ] DNS apontando para a aplicação Node da Hostinger (não para
      pasta estática antiga).
- [ ] HTTPS válido no domínio e em `www` (se usado), com
      redirecionamento para a forma canônica escolhida.
- [ ] `/api/health` respondendo 200 pelo domínio público.
- [ ] `/site`, `/auth` e `/download` carregando; login sem banner de
      homologação.
- [ ] `ALLOWED_ORIGINS` exatamente
      `https://nexapdv.tech,https://www.nexapdv.tech` (sem barra
      final — origem de navegador não tem barra; com barra, o CORS
      nunca casa).

## 7. Rollback preservando transações novas

Se a validação pós-publicação falhar (item 6):

1. **Frontend:** voltar imediatamente ao deployment anterior na
   Hostinger (artefato guardado no passo 4). Isso não apaga dados.
2. **Banco:** corrigir com script corretivo homologado sobre cópia
   isolada. **Nunca** restaurar o backup pré-publicação por cima do
   oficial: vendas, caixas e movimentações criados depois da virada
   são legítimos e devem ser preservados e reconciliados
   (DEPLOYMENT §4.11/§6).
3. **Edge Functions/Cron/secrets/Vault:** despublicar as 4,
   `secrets unset`, apagar segredos do Vault e desagendar os dois
   cron jobs — comandos em DEPLOYMENT §6 (R1/R2). Não existe versão
   anterior no oficial para republicar.
4. Registrar horário do rollback, motivo, transações do período e
   reconciliação feita; comunicar o cliente (texto no item 6).

Restore de dump completo só em desastre, com reconciliação posterior
das operações do período — decisão do responsável, nunca automática.

## Pendente do responsável (Miguel)

Confirmar plano Node/Nitro da Hostinger; fornecer/configurar os
valores das variáveis e segredos oficiais (por painel, nunca chat);
desativar integração GitHub→Supabase no oficial; aprovar commit/build;
executar os passos 3–7 dentro da janela do item 6. Credenciais:
lista, decisão de **não rotacionar as chaves de API na janela**
(preserva o rollback legado) e checklist de MFA do superadmin em
DEPLOYMENT §6 (R4).

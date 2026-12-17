# Implantação v1.20.0 — Roteiro VPS Hostinger (janela de sábado)

> Preparação de 16/12/2026 para a janela combinada: **sábado
> 19/12/2026 cedo**, bar fechado; testes sábado/domingo com o acesso
> do Bar do Naldo; uso real na segunda. Complementa
> `docs/IMPLANTACAO-4-HOSTINGER.md` (regras/variáveis/rollback),
> `docs/IMPLANTACAO-6-JANELA-BAR-DO-NALDO.md` (minuto a minuto da
> virada) e `docs/DEPLOYMENT.md`. **Nada aqui foi executado**: nenhum
> acesso à VPS ou ao Supabase oficial nesta preparação.
>
> Fatos confirmados por Miguel: VPS Hostinger **KVM1**, **Ubuntu
> 24.04 LTS**; o "aplicativo" do Naldo é um atalho `.exe` para a
> página web `nexapdv.tech` (sem instalação desktop na virada —
> atualizou o site, o atalho abre o sistema novo); plano do Naldo =
> **Essencial, R$ 100/mês**; empresas de teste não são importadas e
> o legado fica isolado/protegido por 7–14 dias (sem exclusão no
> sábado; passo 50 posterior com travas e lista de UUIDs).
>
> Placeholders entre `<...>` são valores que só Miguel tem (IP,
> segredos). **Nunca** colar valor real de segredo neste arquivo, no
> git ou no chat.

## Arquitetura que vai para a VPS (conferida no repo)

- TanStack Start + Nitro/SSR (`vite.config.mts`, plugin `nitro()`).
  `npm run build` gera `.output/`; o servidor é
  `.output/server/index.mjs` (Node, escuta na porta da variável
  `PORT`, padrão Nitro 3000) e os assets ficam em `.output/public/`.
  **Não é SPA estática** — precisa do processo Node persistente.
- Node exigido: `engines.node >= 22.12.0` (mesma linha do CI,
  Node 22). Instalar Node **22 LTS** na VPS.
- `npm run build` já roda `check-env --publication` antes do Vite;
  `npm run release:check` = `check-env --publication --probe`
  (valida ambiente + GET somente leitura no Supabase declarado).
- Variáveis de build (somente nomes; valores oficiais só no
  ambiente de build): `VITE_APP_ENV=production`,
  `VITE_APP_VERSION`, `VITE_SUPABASE_URL`,
  `VITE_SUPABASE_PROJECT_REF` (oficial `ynmigmkgvcdlzwhcoejn`),
  `VITE_SUPABASE_ANON_KEY`, `VITE_PAYMENT_GATEWAY_MODE` (fora de
  `live`), `VITE_FISCAL_DEFAULT_ENV` (fora de `producao`),
  `VITE_NOTIFICATIONS_MODE=disabled`. Detalhe em
  IMPLANTACAO-4 §2. **Nunca** `SUPABASE_SERVICE_ROLE_KEY` no
  frontend nem na VPS web.
- **Faixa de ambiente (fail-safe, 16/12/2026)**: a faixa amarela
  "AMBIENTE DE DESENVOLVIMENTO — Dados isolados de produção" só
  aparece com sinal positivo de dev (`VITE_APP_ENV=development` +
  URL do projeto dev `egfnckltqroptiefzacz`) ou de homologação
  declarada. Em produção o valor esperado no build é exatamente
  **`VITE_APP_ENV=production`** (com `VITE_SUPABASE_PROJECT_REF`
  oficial `ynmigmkgvcdlzwhcoejn`); ausência/erro da variável
  **nunca** exibe a faixa — dúvida = sem faixa. Conferir no ensaio
  de sexta e no smoke de sábado: **faixa ausente em
  `nexapdv.tech`** (se aparecer, o build não é o de produção:
  parar e rebuildar com as variáveis oficiais).
- A VPS serve **só o frontend/SSR**. Banco e Edge Functions vivem
  no Supabase oficial; a VPS não guarda dado do cliente.

## Decisões deste roteiro

- **Proxy reverso: Nginx existente (Rev9 §6.3).** O legado já roda
  nesta VPS atrás do Nginx com certificado válido e o DNS já aponta
  para cá — **manter o Nginx no sábado**, sem trocar DNS nem proxy
  na janela. Sexta ensaia: server block novo (proxy para
  `127.0.0.1:3000`) e modo manutenção 503, ambos com `nginx -t` +
  reload e conferência por `curl --resolve`/túnel, sem afetar o
  legado. Caddy só como contingência documentada se o Nginx falhar
  no ensaio de sexta — nunca troca improvisada no sábado.
- **Build fora da VPS, artefato enviado.** KVM1 é pequena (1 vCPU);
  `npm ci` + build Vite/Nitro é o momento mais pesado e pode
  estourar memória/tempo na janela. Critério: se `free -h` mostrar
  **< 4 GiB de RAM** ou o build de ensaio (sexta) passar de
  **15 min**, build no computador do Miguel e envio só do `.output/`
  por `rsync`/`scp`. Com ≥ 4 GiB e build de ensaio rápido, pode
  buildar na VPS com swap (passo 2.6) — mas o padrão recomendado
  continua sendo artefato pronto: a janela de sábado não é hora de
  descobrir que o build não cabe.
- **Usuário de serviço `nexapdv` sem root** roda o Node; root só
  para instalar pacote e editar `/etc`.
- **systemd** mantém o processo (restart automático, logs no
  journal). Nada de `nohup`/screen.

---

## 1. Pré-janela — sexta-feira (18/12) · ~60–90 min

Objetivo: sábado ser só execução, nenhuma descoberta.

- [ ] **Acesso SSH** funcionando do computador do Miguel:
      `ssh <usuario>@<IP_DA_VPS>` entra sem erro; chave SSH
      configurada (preferido) ou senha guardada fora do chat.
- [ ] **Snapshot NOVO da VPS na sexta (Rev9 §7)** criado no painel
      Hostinger (hPanel → VPS → Snapshots): o snapshot anterior
      **expira em 18/12** e não cobre a janela. Criar o novo na
      sexta, conferir no painel a **validade cobrindo sábado/domingo
      da janela** (anotar data/hora de criação e expiração fora do
      git) e só então instalar/alterar qualquer coisa. Snapshot é
      rede de desastre da VPS, não substitui backup do banco.
- [ ] **DNS — já aponta para esta VPS (legado nela); NÃO trocar
      (Rev9 §6.3).** Conferência de Miguel:
      registrar onde `nexapdv.tech` e `www.nexapdv.tech` apontam
      **hoje** (tipo/valor/TTL atuais, via `dig nexapdv.tech` e
      `dig www.nexapdv.tech`; anotar fora do git se preferir) — é o
      destino do rollback de DNS. Na sexta só **baixar o TTL para
      300s** e deixar o registro novo (apex + `www` → IP da VPS)
      preparado, **sem publicar**. O apontamento só acontece no
      **T+40 de sábado**, depois da migração (T+15–T+38): apontar na
      sexta faria o atalho do Naldo abrir o app novo contra o banco
      ainda legado, com login/fluxo quebrados em plena operação.
      Até o T0 de sábado o domínio continua servindo o sistema antigo.
- [ ] **Pré-check de portas/serviços (P4), antes de mexer no Nginx/UFW**:
      `sudo ss -tlnp` registrado e cada listener de 22/80/443/3000
      identificado (processo/serviço). **Se o legado roda nesta mesma
      VPS**, registrar serviço, docroot, portas e comandos de
      parar/religar dele — e **não** ativar UFW nem trocar o server block do legado na
      sexta fora do ensaio controlado (§4, com volta ao legado ao
      fim): a ativação definitiva do server block novo acontece no
      sábado com a manutenção 503 ligada desde o T0 (§4/§5). Porta 3000 ocupada por outro
      processo = resolver na sexta, não no sábado.
- [ ] **DNS completo (P4)**: além de A/`www`, conferir
      `dig +short AAAA nexapdv.tech`, `dig +short AAAA
      www.nexapdv.tech` e `dig +short CAA nexapdv.tech`. AAAA
      apontando para destino antigo = remover/corrigir antes de
      sábado (não publicar AAAA da VPS sem IPv6 testado + firewall);
      CAA, se existir, precisa permitir `letsencrypt.org`, senão o
      certificado do T+40 falha.
- [ ] **Recursos**: `free -h`, `df -h`, `nproc` registrados;
      decisão build fora/dentro da VPS tomada pelo critério acima.
- [ ] **Integração GitHub → Supabase oficial desativada** no painel
      do projeto oficial (confirmar visualmente; a API não expõe o
      interruptor). Sem isso, **não** fazer push no sábado.
- [ ] **Backup do frontend legado atual** (antes de instalar ou
      sobrescrever qualquer coisa): copiar os arquivos e a
      configuração do site atual da Hostinger — onde quer que ele
      esteja hoje, mesma VPS ou hospedagem atual (arquivos,
      regras/`.htaccess` se houver, configuração do painel e nomes
      das variáveis, versão/commit se existir) — para pasta com
      timestamp no computador do Miguel e cópia em
      `/srv/nexapdv/shared/legado-<AAAA-MM-DD-HHMM>/`; registrar
      SHA-256 e o passo a passo de republicação. É esse artefato,
      e não o snapshot da VPS (que só guarda o estado da VPS antes
      da instalação), que permite voltar ao sistema antigo (§6).
      Nenhum segredo real no git/chat.
- [ ] **Build de ensaio oficial** com variáveis oficiais:
      `release:check` verde + `npm run build` gerando `.output/`;
      registrar commit, tempo de build e SHA-256 do artefato
      nomeado `nexapdv-output-oficial-<commit>.tgz`.
- [ ] **Deploy de ensaio oficial na VPS** (passos 2–4), acessado
      **sem DNS público, pelo túnel SSH** (método padrão): no
      computador do Miguel, `ssh -L 3000:127.0.0.1:3000
      <usuario>@<IP_DA_VPS>` e, com o túnel aberto, abrir
      `http://127.0.0.1:3000` no navegador e conferir
      `curl -s http://127.0.0.1:3000/api/health` (200) e `/auth`
      carregando. A porta 3000 continua só em loopback, sem abrir
      no firewall. Alternativas apenas se Miguel tiver controle de
      DNS e quiser: `curl --resolve nexapdv.tech:80:<IP_DA_VPS>
      http://nexapdv.tech/api/health` (prova o Nginx; o certificado já válido do domínio é reaproveitado) ou
      subdomínio de homologação apontado para a VPS (fica público:
      restringir o acesso e remover depois). Nenhuma substitui o
      túnel como prova padrão. O sistema antigo do Naldo continua
      no ar intocado até o T+40.
- [ ] **Faixa de desenvolvimento ausente** nesse ensaio oficial
      (`VITE_APP_ENV=production`), vista pelo túnel: sem faixa
      amarela de ambiente. Faixa presente = build errado, não
      seguir para sábado com ele.
- [ ] **O que o ensaio oficial de sexta prova / não prova.** Prova:
      systemd sobe e reinicia, `/api/health` 200, `/auth` e assets
      carregam, faixa ausente, hash do artefato oficial. **Não**
      prova login nem fluxo: o banco oficial ainda está no schema
      legado pré-migração, então login no ensaio oficial deve
      falhar — é o esperado, não é defeito do build. Não tentar a
      credencial do Naldo nem criar usuário no oficial na sexta.
      Também não prova HTTPS/domínio (só no T+40).
- [ ] **Ensaio autenticado de sexta, separado, contra
      homologação/dev isolado** (nunca o oficial legado): build
      próprio com as variáveis do projeto de homologação/dev,
      rodando no computador do Miguel (padrão, fora da VPS), login
      com usuário de teste desse projeto e fluxo básico conferido
      (login, menu do plano, caixa/venda de teste/cancelamento com
      dados de teste). Nesse build a faixa de dev/homologação
      presente é o esperado. Variáveis, pasta e artefato
      (`nexapdv-output-homologacao-<commit>.tgz`, hash próprio)
      totalmente separados dos oficiais: **proibido** renomear,
      reaproveitar ou subir o artefato de homologação como oficial
      — sábado usa só o artefato oficial de hash conferido (ou
      rebuild oficial se o commit mudar, repetindo os ensaios).
- [ ] **Backup do oficial** mais recente validado (já feito na
      preparação) e plano do backup final do sábado (T+5 do item 6).
- [ ] **Naldo avisado**: sábado cedo, sistema indisponível ~1h20,
      testes no fim de semana, uso normal na segunda. Contato dele
      em mãos para a validação.
- [ ] Credenciais novas preparadas para a virada: conta superadmin
      oficial nova + troca de credenciais (valores só com Miguel).

## 2. Instalação na VPS (sexta, no ensaio) · ~30–45 min

Como root ou sudo, na ordem:

```bash
# 2.1 Atualização de segurança do Ubuntu
sudo apt update && sudo apt upgrade -y
sudo apt install -y curl git ufw fail2ban

# 2.2 Node 22 LTS (NodeSource)
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
node --version   # precisa ser v22.x (>= 22.12.0)
npm --version

# 2.3 Usuário de serviço sem login e diretórios
sudo useradd --system --home /srv/nexapdv --shell /usr/sbin/nologin nexapdv
sudo mkdir -p /srv/nexapdv/releases /srv/nexapdv/shared
sudo chown -R nexapdv:nexapdv /srv/nexapdv

# 2.4 Nginx EXISTENTE (Rev9 §6.3): não instalar outro proxy.
# Conferir o que já serve o legado e preparar (sem ativar no sábado
# sem ensaio) o server block novo + manutenção — detalhe no §4.
sudo nginx -t
sudo ss -tlnp | grep -E ':80|:443|:3000'
ls /etc/nginx/sites-enabled/ /etc/nginx/conf.d/ 2>/dev/null
# Certificado atual do domínio (validade conferida na sexta):
# sudo certbot certificates   # se certbot for o emissor atual

# 2.5 Firewall: só SSH, HTTP e HTTPS
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
sudo ufw status
```

```bash
# 2.6 Swap (só se for buildar na VPS ou RAM < 4 GiB)
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile
sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

- [ ] `node --version` em v22.x registrado.
- [ ] Snapshot pré-instalação existe (passo 1) antes do `apt upgrade`.

## 3. Deploy do artefato · ~10–20 min por deploy

Build **fora** da VPS (padrão recomendado), no computador do Miguel,
a partir do commit aprovado:

```bash
# No computador (repo NexaPDV, commit aprovado). Carregar as variáveis
# oficiais de arquivo FORA do repo, permissão 600, shell novo (P2):
set -a; . "$HOME/.config/nexapdv/oficial.env"; set +a
# homologação usa arquivo próprio (homologacao.env) em OUTRO shell;
# nunca carregar os dois no mesmo shell. Valores exatos: IMPLANTACAO-4 §2.
npm ci
npm run release:check        # obrigatório; se falhar, parar
npm run build                # gera .output/
tar -czf nexapdv-output-oficial-<commit>.tgz .output
sha256sum nexapdv-output-oficial-<commit>.tgz # registrar o hash
```

Envio e ativação na VPS (releases numeradas = rollback rápido):

```bash
# No computador
scp nexapdv-output-oficial-<commit>.tgz <usuario>@<IP_DA_VPS>:/tmp/

# Na VPS
sudo mkdir -p /srv/nexapdv/releases/<AAAA-MM-DD-HHMM>
sudo tar -xzf /tmp/nexapdv-output-oficial-<commit>.tgz -C /srv/nexapdv/releases/<AAAA-MM-DD-HHMM>
sudo chown -R nexapdv:nexapdv /srv/nexapdv/releases/<AAAA-MM-DD-HHMM>
sudo ln -sfn /srv/nexapdv/releases/<AAAA-MM-DD-HHMM> /srv/nexapdv/current
ls /srv/nexapdv/current/.output/server/index.mjs   # precisa existir
```

- [ ] Release anterior **nunca** apagada na janela (rollback entre
      releases novas, §6 — não volta ao sistema antigo).
- [ ] Hash do artefato **oficial** enviado confere com o registrado
      no build oficial; artefato de homologação nunca entra aqui.

## 4. Serviço systemd + Nginx existente · ~15 min (uma vez, ensaio sexta)

`/etc/systemd/system/nexapdv.service`:

```ini
[Unit]
Description=NexaPDV (Nitro SSR)
After=network.target

[Service]
Type=simple
User=nexapdv
WorkingDirectory=/srv/nexapdv/current
Environment=NODE_ENV=production
Environment=PORT=3000
Environment=HOST=127.0.0.1
ExecStart=/usr/bin/node .output/server/index.mjs
Restart=always
RestartSec=3
# Limites suaves para a KVM1 não morrer por vazamento
MemoryMax=1536M

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now nexapdv
systemctl status nexapdv
curl -s http://127.0.0.1:3000/api/health   # esperado: 200
journalctl -u nexapdv -n 50 --no-pager     # logs do serviço
```

Server block do **Nginx existente** (Rev9 §6.3): o legado continua
servindo até o T0 de sábado; na sexta preparar e **ensaiar** os dois
modos sem publicar — arquivo novo em `sites-available`, teste com
`nginx -t`, ativação ensaiada via `curl --resolve` (sem trocar DNS,
que já aponta para esta VPS) e volta ao legado ao fim do ensaio.
Apex canônico; `www` redireciona. Reaproveitar os caminhos do
certificado já válido do domínio (conferir na sexta, fora do git):

```nginx
# /etc/nginx/sites-available/nexapdv-novo  (ensaio sexta; ativa sábado)
server {
    listen 80;
    server_name www.nexapdv.tech;
    return 301 https://nexapdv.tech$request_uri;
}
server {
    listen 443 ssl;
    server_name nexapdv.tech;
    # ssl_certificate / ssl_certificate_key: MESMOS do server block
    # atual do legado (certificado já válido) — copiar os caminhos
    # conferidos na sexta, nunca gerar certificado novo na janela.
    include /etc/nginx/nexapdv-mode.conf;
}
```

**Manutenção 503 (fonte única).** Dois includes prontos na sexta,
manutenção como padrão da janela:

```nginx
# /etc/nginx/nexapdv-mode-manutencao.conf
location / {
    add_header Retry-After 600 always;
    return 503 "Manutencao programada do NexaPDV. Voltamos em breve.\n";
}
# /etc/nginx/nexapdv-mode-live.conf
location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

Liga/desliga (sempre `nginx -t` antes do reload; falhou, não recarrega):

```bash
# LIGAR manutenção (T0 de sábado, ANTES de backup/migrações; e 1º
# passo de qualquer rollback):
sudo cp /etc/nginx/nexapdv-mode-manutencao.conf /etc/nginx/nexapdv-mode.conf
sudo nginx -t && sudo systemctl reload nginx
curl -sI https://nexapdv.tech/api/health   # esperado: 503
# DESLIGAR (só no ponto de decisão verde, §5):
sudo cp /etc/nginx/nexapdv-mode-live.conf /etc/nginx/nexapdv-mode.conf
sudo nginx -t && sudo systemctl reload nginx
curl -sI https://nexapdv.tech/api/health   # esperado: 200
curl -sI https://www.nexapdv.tech/         # esperado: 301 -> apex
```

**Ensaio de sexta (obrigatório, Rev9 §6.3):** ativar o server block
novo em manutenção, conferir 503 por `curl --resolve` e pelo túnel
SSH o app em `127.0.0.1:3000` (200), trocar para live só via
`--resolve` conferindo o proxy, voltar para manutenção e por fim
reativar o server block do legado — o Naldo não percebe o ensaio.
Caddy só entra como contingência se este ensaio falhar na sexta,
com decisão registrada antes do sábado.

Backup versionado da configuração (sexta e antes de qualquer
alteração): copiar server blocks/includes do Nginx e
`nexapdv.service` para `/srv/nexapdv/shared/config/<AAAA-MM-DD-HHMM>/`
e para o computador do Miguel, com SHA-256 (sem segredos; voltar =
copiar de volta + `nginx -t` + reload).

Limite do journal na KVM1 (`/etc/systemd/journald.conf.d/nexapdv.conf`,
depois `sudo systemctl restart systemd-journald` e conferir
`journalctl --disk-usage`):

```ini
[Journal]
SystemMaxUse=500M
MaxRetentionSec=14day
```

- [ ] Node escuta **só** em `127.0.0.1:3000` (não exposto direto).
- [ ] `systemctl restart nexapdv` volta sozinho e `/api/health`
      responde — testar no ensaio de sexta, não no sábado.
- [ ] Certificado HTTPS válido no domínio (cadeado no navegador) —
      conferido na sexta no ensaio do Nginx (`nginx -t`, 503/live via
      `--resolve`) e de novo no sábado após desligar a manutenção.

## 5. Sequência da janela — sábado 19/12 cedo

Segue o minuto a minuto do item 6; aqui só o encaixe da VPS.
T0 = início combinado com o bar fechado. Janela total ~120 min (Rev9 §8: restore isolado do backup definitivo incluído; tempos realistas, deslizam sem comprimir conferência).

| Quando | Passo |
|---|---|
| T−60 | Pré-requisitos conferidos (item 6). Qualquer falha = adiar e avisar o Naldo. |
| T−30 | Avisar o Naldo: começa em 30 min, sistema indisponível na janela. |
| T0 | **Manutenção 503 do Nginx ligada + congelamento total** (Rev9 §8): registrar `T_CUTOVER`; ninguém vende; congelar também gravações diretas no Supabase (sessões abertas encerradas/revogadas, integrações/agendamentos que escrevem pausados e conferidos). |
| T+10 | **Backup definitivo em duas execuções** (inventário → `--final`, IMPLANTACAO-6 §Backup) + hash + cópia externa criptografada. |
| T+25 | **Restauração isolada do backup definitivo de sábado** (Rev9 §8): restaurar em cópia descartável, contagens/somas conferidas contra o inventário do congelamento. Só com restore provado segue para o destrutivo. |
| T+45 | Passo 10 + 69 migrations pelo runner (DEPLOYMENT §4.10) + passos 20/30/40. Nunca `db push`. Erro = parar, não improvisar. |
| T+60 | Bar do Naldo provisionado no **Essencial**; superadmin oficial novo criado (MFA testado); credenciais trocadas (chaves de API não rotacionam — DEPLOYMENT §6 R4); `platform_staff` conferido. |
| T+70 | Edge Functions oficiais publicadas + segredos por nome (IMPLANTACAO-4 §5); os **dois** cron jobs agendados e HTTP 200 conferido. |
| T+75 | Preservar o **legado isolado e revogado** (4.1); empresas de teste fora do modelo novo. **Não** excluir nada nem rodar o passo 50 no sábado. |
| T+80 | **Deploy na VPS, manutenção 503 já ligada desde o T0**: artefato oficial final (passo 3), `systemctl restart nexapdv`, server block novo do Nginx ativo em manutenção (§4). **Sem troca de DNS** (já aponta para esta VPS) e sem trocar proxy. Público recebe 503 até a liberação. |
| T+85 | **Smoke pelo túnel SSH** (P5): `ssh -L 3000:127.0.0.1:3000 <usuario>@<IP_DA_VPS>`, login superadmin e do Naldo em `http://127.0.0.1:3000`, menu só Essencial, faixa de desenvolvimento ausente. Conferência do Nginx: `curl --resolve nexapdv.tech:443:<IP_DA_VPS> https://nexapdv.tech/api/health` deve dar **503** (manutenção) — nunca desligar a manutenção para "testar". |
| T+95 | Checklist de validação do item 6 (caixa, venda de teste, cancelamento, estoque, histórico preservado). |
| T+115 | **Decisão + liberação**: tudo verde → desligar a manutenção (§4, include live + `nginx -t` + reload), smoke público `https://nexapdv.tech/api/health` 200 + `www` → apex, e só então avisar o Naldo. Falha crítica → rollback (§6). |
| T+120 | Comunicar o Naldo; registrar commit, `T_CUTOVER`, resultado. |
| Sáb–dom | Testes com o acesso dele (atalho `.exe` abre o site novo); acompanhar logs `journalctl -u nexapdv` e erros de login. |
| Segunda | Uso real; acompanhar abertura de caixa do primeiro turno. |

## 6. Rollback (critérios e como voltar)

Dispara rollback: login do estabelecimento impossível, venda não
fecha, estoque/histórico divergente, `/api/health` fora do ar sem
correção rápida, ou qualquer perda de dado detectada.

1. **Frontend novo → release nova anterior** (minutos): apontar o
   symlink para a release anterior e reiniciar —
   `sudo ln -sfn /srv/nexapdv/releases/<ANTERIOR> /srv/nexapdv/current && sudo systemctl restart nexapdv`.
   O symlink só alterna **entre releases novas**; ele **não** volta
   ao sistema antigo, que não vive em `releases/`.
2. **Voltar ao sistema antigo** exige o par junto, com a operação
   congelada e o Naldo avisado: (a) banco legado restaurado
   funcionalmente pelo rollback homologado (`90-rollback-copia.sql`;
   cenário A antes de novas operações = legado integral, cenário B
   após novas vendas = preservar/reconciliar as transações novas
   antes — **nunca** restaurar o backup pré-virada por cima do
   oficial); (b) frontend legado republicado a partir do artefato/
   configuração preservados na sexta (§1), com o DNS de volta ao
   destino registrado na sexta, se ele tiver mudado. Nunca liberar
   frontend legado contra banco novo nem frontend novo contra banco
   legado restaurado: troca-se o par e só então libera, conferindo
   login e uma operação no sistema antigo.
3. **Snapshot da VPS** só para desastre da VPS inteira: restaurar
   apaga releases/configuração posteriores ao snapshot e **não**
   substitui o backup do frontend legado nem o rollback do banco.
4. **Edge Functions/Cron/secrets/Vault**: despublicar as 4,
   `secrets unset`, Vault e os dois cron jobs — DEPLOYMENT §6
   (R1/R2); não há versão anterior no oficial. Primeiro passo do
   rollback é religar a manutenção 503 (§4).
5. Registrar horário, motivo, transações do período e
   reconciliação; comunicar o Naldo (textos no item 6).

## 7. Checklist final marcável

Checklist canônico da janela: as **46 verificações** (sexta 11,
sábado 20, domingo 8, segunda 7) com campos de registro estão em
`docs/IMPLANTACAO-6-JANELA-BAR-DO-NALDO.md` §Cronograma — usar aquele,
sem duplicar aqui. Resumo VPS abaixo.

**Sexta**
- [ ] SSH, snapshot da VPS, recursos registrados; DNS atual
      registrado e TTL em 300s, **sem apontar para a VPS**
- [ ] Backup do frontend/configuração legados preservado + hash
- [ ] Integração GitHub→oficial desativada (painel)
- [ ] Node 22 + limite do journal; Nginx existente ensaiado
      (proxy + manutenção 503, §4); backup versionado dos server
      blocks/includes/unit guardado
- [ ] Ensaio oficial pelo túnel SSH: health 200, `/auth`, faixa
      ausente (não prova login contra o banco legado)
- [ ] Ensaio autenticado separado em homologação/dev isolado;
      artefatos oficial × homologação sem mistura, hashes próprios
- [ ] Naldo avisado da janela de sábado

**Sábado**
- [ ] T0 registrado, operação congelada
- [ ] Backup final do oficial conferido
- [ ] Migração incremental aplicada sem erro; reconciliação conferida
- [ ] Essencial provisionado; superadmin novo; credenciais trocadas
- [ ] Edge Functions + segredos; outbox HTTP 200
- [ ] Legado isolado/revogado preservado (nada excluído no sábado)
- [ ] Deploy VPS; manutenção 503 ligada; DNS só no T+40; smoke
      pelo túnel verde; liberação só após resolução externa +
      ≥ 2× TTL, manutenção desligada e smoke público 200
- [ ] Checklist de validação verde
- [ ] Naldo comunicado; monitoramento sábado/domingo combinado

## Registro da preparação antecipada — 17/12/2026

Executado com acesso SSH autorizado por Miguel (chave pública;
IP/usuário fora do git). **Legado roda nesta mesma VPS**: nginx
(80/443, certificado Let's Encrypt existente) → PM2
`nexapdv-nuvem` → Node em `127.0.0.1:3000`
(`/var/www/NexaPDV`). Pelo pré-check P4, **Caddy e UFW não foram
ativados** — a troca do proxy acontece só no T+40 de sábado
(avaliar manter o nginx existente, com certificado já válido,
em vez de trocar para Caddy na janela). DNS não foi alterado.

- Inventário: Ubuntu 24.04.5, 1 vCPU, 3,8 GiB RAM, 48 GiB disco
  (41 GiB livres). Build continua **fora** da VPS (< 4 GiB).
- **Node 22 já existe em `/usr/local/bin/node` (v22.23.3)**;
  `/usr/bin/node` é v18.19.1 — units systemd usam
  `ExecStart=/usr/local/bin/node` (com o v18 o SSR quebra:
  `native WebSocket not found`).
- Usuário de serviço `nexapdv`, `/srv/nexapdv/{releases,shared}`,
  swap de 2 GiB e limite de journal criados.
- Backup do frontend legado em
  `/srv/nexapdv/shared/legado-<timestamp>/` (tarball sem
  `node_modules`, config nginx, dump PM2, `SHA256SUMS`, permissão
  restrita; contém `.env` legado — nunca copiar para o git/chat).
- Ensaio placeholder (build production com chave placeholder,
  **nunca oficial**) em `releases/ensaio-placeholder-2026-12-17`,
  serviço `nexapdv-ensaio` só em `127.0.0.1:3001`: health 200,
  `/auth` 200, faixa de desenvolvimento ausente, restart ok,
  legado intacto em 3000. Hash do artefato conferido no envio.
- Configs finais preparadas em `/srv/nexapdv/shared/config/`
  (unit porta 3000, server block Nginx + modos manutenção/live) — nada
  ativado em 80/443.
- Pendente de Miguel: **snapshot da VPS no painel Hostinger**
  antes de `apt upgrade`/instalações; valores oficiais só na
  janela. Rev9 §6.3: manter Nginx no sábado (decisão registrada);
  snapshot novo sexta com validade cobrindo a janela (§7).

## O que Miguel precisa ter em mãos

- Acesso ao painel Hostinger (snapshot, DNS) e SSH da VPS
  (`<IP_DA_VPS>`, usuário/chave) — valores fora do git/chat.
- Acesso à hospedagem atual para o backup do frontend legado e
  registro de onde o domínio aponta hoje (rollback de DNS).
- Usuário de teste do projeto de homologação/dev para o ensaio
  autenticado de sexta (nunca credencial do oficial legado).
- Valores das variáveis oficiais e segredos das Edge Functions
  (só nomes neste roteiro; valores direto no ambiente/painel).
- Contato do Naldo e janela confirmada; credencial nova dele para
  entregar na validação.
- Computador com o repo no commit aprovado para o build final.

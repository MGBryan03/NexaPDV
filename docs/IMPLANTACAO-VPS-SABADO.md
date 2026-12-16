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

- **Proxy reverso: Caddy.** Motivo: HTTPS automático via Let's
  Encrypt com um `Caddyfile` de 3 linhas, sem certbot/cron de
  renovação para manter. Nginx só se o Caddy não instalar.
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
- [ ] **Snapshot da VPS** criado no painel Hostinger (hPanel → VPS →
      Snapshots) **antes** de qualquer instalação. Anotar data/hora.
- [ ] **DNS** conferido: `nexapdv.tech` (e `www`, se usado)
      apontando para o IP da VPS ou pronto para apontar no sábado;
      TTL baixo (300s) já na sexta para a troca propagar rápido.
      Conferir com `dig +short nexapdv.tech`.
- [ ] **Recursos**: `free -h`, `df -h`, `nproc` registrados;
      decisão build fora/dentro da VPS tomada pelo critério acima.
- [ ] **Integração GitHub → Supabase oficial desativada** no painel
      do projeto oficial (confirmar visualmente; a API não expõe o
      interruptor). Sem isso, **não** fazer push no sábado.
- [ ] **Build de ensaio** com variáveis oficiais: `release:check`
      verde + `npm run build` gerando `.output/`; registrar commit,
      SHA-256 do artefato e tempo de build.
- [ ] **Faixa de desenvolvimento ausente** no build de ensaio com
      variáveis oficiais (`VITE_APP_ENV=production`): abrir o ensaio
      e confirmar que não há faixa amarela de ambiente. Faixa
      presente = build errado, não seguir para sábado com ele.
- [ ] **Deploy de ensaio na VPS** (passos 2–4) com o site ainda
      **não** apontado para o público (acesso por IP/hosts local):
      `/api/health` 200 e `/auth` carregando. O sistema antigo do
      Naldo continua no ar intocado até o T0.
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

# 2.4 Caddy (proxy reverso + HTTPS automático)
sudo apt install -y debian-keyring debian-archive-keyring apt-transport-https
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' \
  | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' \
  | sudo tee /etc/apt/sources.list.d/caddy-stable.list
sudo apt update && sudo apt install -y caddy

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
# No computador (repo NexaPDV, commit aprovado, variáveis oficiais carregadas)
npm ci
npm run release:check        # obrigatório; se falhar, parar
npm run build                # gera .output/
tar -czf nexapdv-output.tgz .output
sha256sum nexapdv-output.tgz # registrar o hash
```

Envio e ativação na VPS (releases numeradas = rollback rápido):

```bash
# No computador
scp nexapdv-output.tgz <usuario>@<IP_DA_VPS>:/tmp/

# Na VPS
sudo mkdir -p /srv/nexapdv/releases/<AAAA-MM-DD-HHMM>
sudo tar -xzf /tmp/nexapdv-output.tgz -C /srv/nexapdv/releases/<AAAA-MM-DD-HHMM>
sudo chown -R nexapdv:nexapdv /srv/nexapdv/releases/<AAAA-MM-DD-HHMM>
sudo ln -sfn /srv/nexapdv/releases/<AAAA-MM-DD-HHMM> /srv/nexapdv/current
ls /srv/nexapdv/current/.output/server/index.mjs   # precisa existir
```

- [ ] Release anterior **nunca** apagada na janela (é o rollback).
- [ ] Hash do artefato enviado confere com o registrado no build.

## 4. Serviço systemd + Caddy · ~15 min (uma vez)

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

`/etc/caddy/Caddyfile` (HTTPS automático via Let's Encrypt —
exige DNS já apontando para a VPS e portas 80/443 abertas):

```
nexapdv.tech, www.nexapdv.tech {
    reverse_proxy 127.0.0.1:3000
    encode gzip
}
```

```bash
sudo systemctl reload caddy
curl -sI https://nexapdv.tech/api/health   # esperado: 200
```

- [ ] Node escuta **só** em `127.0.0.1:3000` (não exposto direto).
- [ ] `systemctl restart nexapdv` volta sozinho e `/api/health`
      responde — testar no ensaio de sexta, não no sábado.
- [ ] Certificado HTTPS válido no domínio (cadeado no navegador).

## 5. Sequência da janela — sábado 19/12 cedo

Segue o minuto a minuto do item 6; aqui só o encaixe da VPS.
T0 = início combinado com o bar fechado. Janela total ~80 min.

| Quando | Passo |
|---|---|
| T−60 | Pré-requisitos conferidos (item 6). Qualquer falha = adiar e avisar o Naldo. |
| T−30 | Avisar o Naldo: começa em 30 min, sistema indisponível na janela. |
| T0 | Congelar operação; registrar `T_CUTOVER`. Ninguém vende até liberar. |
| T+5 | **Backup final do oficial** (além do validado) + conferência de integridade. |
| T+10 | Migração incremental homologada no oficial (`supabase/implantacao-oficial/`, na ordem do README dela). Nunca `db push`. Erro = parar, não improvisar. |
| T+20 | Bar do Naldo provisionado no **Essencial**; superadmin oficial novo criado; credenciais trocadas; `platform_staff` conferido (só autorizados). |
| T+30 | Edge Functions oficiais publicadas (`nexapdv-api`, `nexapdv-fiscal`, `nexapdv-offline-auth`, `nexapdv-outbox-processor`) + segredos por nome (IMPLANTACAO-4 §5); outbox agendada e HTTP 200 conferido. |
| T+35 | Preservar o **legado isolado e revogado** (4.1); empresas de teste fora do modelo novo. **Não** excluir nada nem rodar o passo 50 no sábado. |
| T+40 | **Deploy na VPS**: artefato final (passo 3), `systemctl restart nexapdv`, DNS já apontado, `https://nexapdv.tech/api/health` 200. |
| T+45 | Smoke do responsável: login superadmin, login do Naldo, menu só Essencial (sem Dashboard/financeiro/CRM/compras/integrações/fiscal) e **faixa de desenvolvimento ausente em `nexapdv.tech`** (build com `VITE_APP_ENV=production`). |
| T+55 | Checklist de validação do item 6 (caixa, venda de teste, cancelamento, estoque, histórico preservado). |
| T+75 | **Decisão**: verde → liberar e monitorar; falha crítica → rollback (passo 6). |
| T+80 | Comunicar o Naldo; registrar commit, `T_CUTOVER`, resultado. |
| Sáb–dom | Testes com o acesso dele (atalho `.exe` abre o site novo); acompanhar logs `journalctl -u nexapdv` e erros de login. |
| Segunda | Uso real; acompanhar abertura de caixa do primeiro turno. |

## 6. Rollback (critérios e como voltar)

Dispara rollback: login do estabelecimento impossível, venda não
fecha, estoque/histórico divergente, `/api/health` fora do ar sem
correção rápida, ou qualquer perda de dado detectada.

1. **Frontend/VPS** (minutos): apontar o symlink para a release
   anterior e reiniciar —
   `sudo ln -sfn /srv/nexapdv/releases/<ANTERIOR> /srv/nexapdv/current && sudo systemctl restart nexapdv`.
   Se o problema for a VPS inteira, restaurar o snapshot do painel
   Hostinger (passo 1) — por isso ele é pré-requisito.
2. **Banco**: rollback funcional completo homologado na cópia
   (`90-rollback-copia.sql`). Cenário A (antes de novas operações):
   restaurar o legado integral. Cenário B (após novas vendas):
   preservar/reconciliar as transações novas antes de recuperar —
   **nunca** restaurar o backup pré-virada por cima do oficial.
3. **Edge Functions**: republicar a versão anterior das afetadas.
4. Registrar horário, motivo, transações do período e
   reconciliação; comunicar o Naldo (textos no item 6).

## 7. Checklist final marcável

Checklist canônico da janela: as **46 verificações** (sexta 11,
sábado 20, domingo 8, segunda 7) com campos de registro estão em
`docs/IMPLANTACAO-6-JANELA-BAR-DO-NALDO.md` §Cronograma — usar aquele,
sem duplicar aqui. Resumo VPS abaixo.

**Sexta**
- [ ] SSH, snapshot da VPS, DNS/TTL, recursos registrados
- [ ] Integração GitHub→oficial desativada (painel)
- [ ] Node 22 + Caddy + firewall instalados; serviço no ar no ensaio
- [ ] Build de ensaio + `release:check` verdes; hash registrado;
      faixa de desenvolvimento ausente no ensaio (produção)
- [ ] Naldo avisado da janela de sábado

**Sábado**
- [ ] T0 registrado, operação congelada
- [ ] Backup final do oficial conferido
- [ ] Migração incremental aplicada sem erro; reconciliação conferida
- [ ] Essencial provisionado; superadmin novo; credenciais trocadas
- [ ] Edge Functions + segredos; outbox HTTP 200
- [ ] Legado isolado/revogado preservado (nada excluído no sábado)
- [ ] Deploy VPS + HTTPS + `/api/health` 200; faixa de
      desenvolvimento ausente em `nexapdv.tech`
- [ ] Smoke + checklist de validação verdes
- [ ] Naldo comunicado; monitoramento sábado/domingo combinado

## O que Miguel precisa ter em mãos

- Acesso ao painel Hostinger (snapshot, DNS) e SSH da VPS
  (`<IP_DA_VPS>`, usuário/chave) — valores fora do git/chat.
- Valores das variáveis oficiais e segredos das Edge Functions
  (só nomes neste roteiro; valores direto no ambiente/painel).
- Contato do Naldo e janela confirmada; credencial nova dele para
  entregar na validação.
- Computador com o repo no commit aprovado para o build final.

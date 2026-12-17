# Auditoria Revisão 9 — Resposta item a item (17/12/2026)

> **Errata Rev10 (17/12/2026):** onde esta resposta diz proxy/app
> novo em `127.0.0.1:3000`, vale a decisão definitiva da Revisão 10
> §5.3 — legado PM2 na 3000, **novo systemd na 3001** (unit,
> proxy, túnel e smoke). DNS preservado sem baixar TTL (§5.2) e
> tolerância do workflow com prazo + gate no `release:check`
> (§5.1). Procedimento vigente: `docs/AUDITORIA_REV10_RESPOSTA.md`.

Escopo congelado v1.20.0: só segurança, bloqueio e preparação da
janela. Migration nova aplicada **somente no desenvolvimento**
(69/69); oficial intocado. Nenhum segredo/UUID/IP novo no git.

## 5.1 CI de cobrança só em comentário — CORRIGIDO (pende cópia sexta)

`docs/ci/ci-quality-gate.yml` ganhou o job executável
**`billing-database`**: service PostgreSQL 16 descartável próprio,
`node scripts/billing-rev8-real-pg.mjs | tee billing-rev8-report.txt`
com `set -o pipefail`, env `BILLING_PG_*` do service, artifact
`billing-database-report` e `commercial-approval` dependendo dele.
Teste corrigido: verifica o **corpo não-comentário** (job, run, env,
artifact, needs) — comentário sozinho reprova. O teste de igualdade
docs/ci × workflow ativo aceita **só** a divergência documentada
(job billing + needs/echo) até a cópia; após a cópia exige igualdade
total. **Pendente Miguel, sexta antes do freeze:** copiar o corpo
YAML de `docs/ci/ci-quality-gate.yml` para
`.github/workflows/ci-quality-gate.yml` (integração sem permissão
`workflows`), commitar e aprovar só a CI do commit congelado. Sem a
cópia, a cobrança em PostgreSQL real não roda no CI.

## 5.2 Papéis não idempotentes nos scripts PG — CORRIGIDO E PROVADO

`scripts/billing-rev8-real-pg.mjs` e
`scripts/phase39-real-pg-concurrency.mjs`: papéis
(anon/authenticated/service_role/supabase_admin/authenticator) só
são criados se ausentes em `pg_roles`; schemas com `IF NOT EXISTS`.
Teste estático garante. Job próprio no CI resolve estruturalmente a
colisão de instância. Prova local em PostgreSQL real descartável:
cobrança 65/65, concorrência Fase 39 sem falhas, 69 migrations.

## 5.3 `get_company_license_state` sem vínculo — CORRIGIDO E PROVADO

Migration 69 (`202612170001_audit_rev9_license_state_link`), só dev.
Sessão autenticada só consulta a empresa do **perfil ativo** (qualquer
cargo — caixa/gerente mantêm o PDV) ou sendo **superadmin Nexa**
(platform_staff nexa_admin ativo). `anon` sem execute e bloqueado na
função. Contextos internos sem `auth.uid()` (service_role das Edge
Functions, postgres de implantação, triggers) e provisionamento
(GUCs existentes) preservados; assinatura/retorno inalterados.
Provado em PostgreSQL real descartável (caixa/gerente própria
permite; outra empresa bloqueia; superadmin permite; service_role
permite; anon bloqueia sem grant) e no dev com claims reais (funcionário
própria empresa permitiu, outra recebeu estado negado sem plano/limites, superadmin permitiu;
grants: anon=false, authenticated/service_role=true).

## 5.4 Licença do Bar do Naldo — VERIFICAÇÃO REFORÇADA

Harness da cópia agora prova: **exatamente 1 assinatura Essencial
R$ 100/mês ativa** (mensal), concessão de personalização de
comprovantes ativa só nesta empresa e **zero faturas fictícias**
(43 PASS no ensaio com o backup existente). **Vencimento continua
decisão do Miguel na janela** — nada inventado. Empresa sem
assinatura assumindo Essencial ativo (legado): risco conhecido,
tratado pela verificação obrigatória acima no harness e na validação
pós-virada; fail-safe genérico fora do escopo congelado porque
quebraria empresas legadas sem registro (documentado no roteiro).

## 6.3 Nginx no sábado — ROTEIROS ATUALIZADOS

`docs/IMPLANTACAO-VPS-SABADO.md` e
`docs/IMPLANTACAO-6-JANELA-BAR-DO-NALDO.md`: manter o **Nginx
existente** (legado na mesma VPS, certificado válido, DNS já
apontando — **sem trocar DNS**), server block novo com proxy para
`127.0.0.1:3000` e manutenção 503 por include, **ensaiados na
sexta** (`nginx -t`, reload, `curl --resolve`, volta ao legado).
Caddy só contingência se o ensaio de sexta falhar, com decisão
registrada antes do sábado. Nenhum acesso à VPS nesta tarefa.

## 7 Snapshot expira 18/12 — DOCUMENTADO

Roteiros exigem **snapshot novo na sexta** no painel Hostinger, com
validade conferida cobrindo sábado/domingo da janela, antes de
instalar/alterar qualquer coisa. Ação Miguel/Dexter na sexta.

## 8 Backup definitivo + congelamento no início — ROTEIROS ATUALIZADOS

Sequência 01–08: 01 manutenção 503 + congelamento total no **início**
(operação, sessões e gravações diretas no Supabase/integrações);
02 inventário; 03 backup definitivo; 04 hash + cópia externa;
05 **restauração isolada do backup definitivo de sábado** antes de
qualquer passo destrutivo; 06 passo 10 + 69 migrations + 20/30/40;
07 validação com manutenção ligada; 08 decisão/liberação. Janela
realista ~120 min, deslizando sem comprimir conferência. O restore
de sexta continua como ensaio, sem substituir o de sábado.

## 9 Anomalias históricas — PRESERVADAS

Venda histórica com troco anômalo e sessão de caixa antiga aberta
migram como estão, **sem correção automática**; decisão posterior do
Miguel, registrada. Confirmado nos roteiros.

## Checklist consolidado (30 itens)

Sexta 18/12: 1 copiar corpo docs/ci → .github/workflows (Miguel);
2 commit congelado registrado; 3 CI verde só desse commit (com
billing-database); 4 snapshot novo com validade cobrindo a janela;
5 harness completo às 69 com backup recente; 6 pré-voo somente
leitura do oficial; 7 ensaio Nginx proxy+manutenção 503 com volta
ao legado; 8 build oficial do commit congelado + hash; 9 ensaio
pelo túnel (health, faixa ausente); 10 superadmin oficial novo e
credenciais preparados fora de chat/git; 11 vencimento da licença
do Naldo decidido por Miguel; 12 Naldo avisado da janela.

Sábado 19/12: 13 T0 manutenção 503 ligada; 14 congelamento total
incl. gravações diretas Supabase; 15 inventário do congelamento;
16 backup definitivo; 17 hash + cópia externa criptografada;
18 restauração isolada do backup definitivo provada; 19 UUID real
reconferido; 20 passo 10 (legado isolado); 21 69 migrations pelo
runner; 22 passos 20/30/40 com reconciliação zero; 23 licença:
1 Essencial R$100 ativa + concessão comprovantes + sem faturas
fictícias + vencimento definido; 24 anomalias históricas
preservadas sem correção; 25 Edge Functions + cron conferidos;
26 deploy VPS sem troca de DNS/proxy; 27 smoke túnel superadmin e
Naldo (só Essencial, fiscal invisível); 28 caixa/venda/cancelamento
de teste; 29 decisão liberar × rollback registrada; 30 manutenção
desligada só no verde + smoke público + Naldo comunicado.

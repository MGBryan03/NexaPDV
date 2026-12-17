# Auditoria Revisão 10 — Resposta item a item (17/12/2026)

Escopo congelado v1.20.0: **nenhuma migration nova, nenhuma
funcionalidade nova** — só configuração, roteiros e controles de
execução. Supabase oficial intocado. Nenhum segredo/UUID/IP no git.
Veredito da auditoria: aprovado para os preparativos finais da
implantação controlada, condicionado às verificações de sexta/sábado
(checklist §8 abaixo).

## 5.1 Workflow financeiro — CONTROLE REFORÇADO (cópia sexta, Miguel)

Estado conferido: `docs/ci/ci-quality-gate.yml` tem o job executável
`billing-database` e `commercial-approval` dependendo dele; a cópia
ativa em `.github/workflows/` ainda não tem (integração do agente sem
permissão `workflows` — não tentamos escrever lá).

**Instrução executável, sexta 18/12 antes do freeze (Miguel):**

1. Copiar o corpo YAML (linhas não-comentário) de
   `docs/ci/ci-quality-gate.yml` para
   `.github/workflows/ci-quality-gate.yml`, substituindo o corpo
   atual e mantendo o cabeçalho da cópia ativa.
2. Conferir no arquivo ativo: job `billing-database:` presente e
   `commercial-approval` com
   `needs: [quality, database, billing-database, e2e]`.
3. Commit + push (esse é o commit do freeze).
4. Executar a CI completa e aprovar somente a CI desse commit.
5. Registrar commit, número da execução (run) e aprovação humana no
   registro da janela (`docs/IMPLANTACAO-6-JANELA-BAR-DO-NALDO.md`).

**Aviso:** a CI de hoje pode ficar verde mesmo sem o job financeiro
(tolerância temporária). **Aprovação anterior à cópia NÃO autoriza
publicar.**

Reforços feitos hoje (escolha documentada):

- **Tolerância com prazo** no teste de igualdade
  (`src/test/residual-prepilot-u3-ci-env.test.ts`): a divergência
  única documentada só é aceita até o fim da sexta 18/12/2026
  (freeze). Depois disso, divergência persistente **reprova** a
  suíte; após a cópia, igualdade total docs/ci × ativo é obrigatória.
  Não apertamos para reprovar já hoje: isso deixaria a CI vermelha
  até a cópia de sexta sem ganho — o prazo + o gate abaixo cobrem o
  risco sem ruído.
- **`release:check` bloqueia sem billing no ativo**: existe
  (`npm run release:check` = `check-env --publication --probe`) e
  agora o procedimento final de release reprova se o workflow ativo
  não tiver `billing-database` ou se `commercial-approval` não
  depender dele (`scripts/check-env.mjs`, só em `--publication
  --probe`; build comum não é afetado). Na prática: sexta, copiar o
  workflow **antes** de rodar `release:check`/gerar o artefato
  oficial.

## 5.2 DNS — INSTRUÇÕES CONFLITANTES ELIMINADAS

Varredura em todos os docs operativos (`IMPLANTACAO-VPS-SABADO`,
`IMPLANTACAO-6`, `DEPLOYMENT` e correlatos): removidas as instruções
de baixar TTL, preparar novo apontamento, apontar no meio da janela
e aguardar propagação. Regra única e definitiva: **DNS preservado,
sem baixar TTL, sem novo certificado — muda só o destino interno do
proxy Nginx.** Mantido apenas o registro somente leitura do DNS
atual (sexta) como contingência, sem instrução de troca. A única
menção restante a reapontar DNS é o cenário de desastre "perda da
VPS inteira" no DEPLOYMENT, fora da janela normal.

## 5.3 Portas — LEGADO 3000 × NOVO 3001 DEFINITIVO

Porta do novo é **3001 definitiva** (não só ensaio): unit systemd
`PORT=3001`, `proxy_pass http://127.0.0.1:3001`, túnel e smoke em
3001, tabela de momentos sexta/sábado/rollback nos roteiros
(`IMPLANTACAO-VPS-SABADO` §Decisões/§4/§5, `IMPLANTACAO-6` T+80/T+85
e itens 6/26). Template da unit corrigido também para
`ExecStart=/usr/local/bin/node` (Node 22 da VPS).

Ensaio de sexta corrigido: **só listener privado/túnel**. Registrado
que `curl --resolve` altera a resolução só da requisição de teste e
**não** torna privada uma alteração no server block público — na
sexta o bloco público do legado não é tocado; manutenção/live são
ensaiados num listener só em loopback e removidos ao fim.

**VPS (17/12, acesso autorizado):** config preparada inativa
ajustada para 3001 (unit `PORT=3001` e proxy de contingência
`127.0.0.1:3001` em `/srv/nexapdv/shared/config/`); nada ativado —
proxy público e firewall intocados, legado não tocado. Conferido:
ensaio respondendo health 200 na 3001 e legado respondendo 200 na
3000, Nginx público ativo e íntegro, UFW inativo. Server block Nginx
novo ainda não existe na VPS: preparar inativo na sexta e ensaiar
em listener privado.

## 5.4 Histórico de migrations — 69 EM TODO O PROCEDIMENTO

`DEPLOYMENT` §6 R5 corrigido de 67 para **69** (texto e
`wc -w # exatamente 69`), com o aviso de que `repair` não aplica nem
desfaz schema e o histórico não substitui a validação estrutural.
Varredura de contagens obsoletas nos docs operativos: runner do
§4.10 também estava em 68 → 69; rollback do `IMPLANTACAO-6`
(lista corrigida para 69). Referências históricas datadas (ex.: harness às
68 em 16/12) permanecem como histórico identificado.

## 5.5 Hashes — CADA ARQUIVO CONTRA O SEU MANIFESTO

Item 21a do `IMPLANTACAO-6` reescrito: artefato da aplicação × hash
da release definitiva; backup de sexta × manifesto de sexta; backup
definitivo de sábado × manifesto do próprio backup de sábado
(hashes sexta ≠ sábado é normal, pode haver mais vendas); Nginx
anterior × hash da configuração anterior preservada; Nginx novo ×
hash da configuração nova aprovada. Nunca conferir o backup de
sábado contra valores de sexta.

## 6 Congelamento e backup definitivo — SEQUÊNCIA 01–08 GARANTIDA

Roteiros (`IMPLANTACAO-6` §Backup e minuto a minuto;
`IMPLANTACAO-VPS-SABADO` §5) com a sequência 01 manutenção → 02
congelar → 03 inventário/backup definitivo → 04 hash/cópia externa
→ 05 **restore isolado do backup definitivo antes de qualquer passo
destrutivo** → 06 migração (69) → 07 reconciliar/testar com
manutenção ativa → 08 decidir liberar ou recuperar. **T0 =
congelamento efetivo**: manutenção + operadores parados + sessões
revogadas considerando a validade dos JWTs já emitidos (revogar
refresh não invalida JWT na hora; aguardar expiração ou proteção de
escrita homologada) + integrações e cron que escrevem pausados +
admin restrito à equipe de implantação. ~120 min é **referência,
não prazo**: não pular etapa para cumprir o relógio. Sem PITR
(decisão mantida); backup automático próprio pós-virada continua
pendente (check-in 22/12; manual domingo/segunda até lá).

## 7 Snapshot da Hostinger — NOVO NA SEXTA

Roteiros registram: snapshot anterior expira 18/12; criar **novo na
sexta** no painel (Miguel; Dexter pelo navegador se ele pedir) e
confirmar validade cobrindo a janela e eventual recuperação, antes
de instalar/alterar qualquer coisa. **Snapshot da VPS ≠ backup do
Supabase**: proteções diferentes e complementares.

## 8 Checklist definitivo — 30 itens (dono / data / status)

Status em 17/12/2026. "Feito hoje" = concluído nesta revisão;
restante é execução de sexta/sábado/domingo/segunda.

### A — Sexta 18/12: homologação e congelamento do código (0/7)

| # | Item | Dono | Data | Status |
|---|---|---|---|---|
| A1 | Ativar o job `billing-database` no workflow oficial (cópia manual) | Miguel | 18/12 | Pendente sexta (§5.1) |
| A2 | Confirmar `commercial-approval` dependendo do billing | Miguel | 18/12 | Pendente sexta |
| A3 | Registrar o commit definitivo e executar CI completa | Miguel+Dexter | 18/12 | Pendente sexta (após A1) |
| A4 | Confirmar aprovação humana e artifacts financeiros | Miguel | 18/12 | Pendente sexta |
| A5 | Harness das 69 migrations com backup recente | Dexter | 18/12 | Pendente sexta |
| A6 | Reconciliação zero e rollback funcional confirmados | Dexter | 18/12 | Pendente sexta (no harness) |
| A7 | Pré-voo somente leitura do Supabase oficial | Dexter | 18/12 | Pendente sexta |

### B — Sexta 18/12: infraestrutura (0/7)

| # | Item | Dono | Data | Status |
|---|---|---|---|---|
| B1 | Criar snapshot novo da VPS e conferir validade cobrindo a janela | Miguel (painel) | 18/12 | Pendente sexta (§7) |
| B2 | Preservar frontend legado e configurações do Nginx | Dexter | 17–18/12 | Backup legado feito 17/12; server block novo inativo a preparar sexta |
| B3 | Eliminar instruções conflitantes de DNS | Dexter | 17/12 | **Feito hoje** (§5.2) |
| B4 | Portas independentes: legado 3000 × novo 3001 definitivo | Dexter | 17–18/12 | **Definido e config inativa ajustada hoje**; ensaio privado sexta |
| B5 | Ensaiar manutenção e proxy sem expor o novo aos clientes (listener privado/túnel) | Dexter+Miguel | 18/12 | Pendente sexta |
| B6 | `release:check` verde e artefato oficial com SHA-256 | Dexter+Miguel | 18/12 | Pendente sexta (após A1; gate novo bloqueia sem billing) |
| B7 | Definir vencimento da assinatura do Naldo e comunicar a janela | Miguel | 18/12 | Pendente sexta (decisão do Miguel) |

### C — Sábado 19/12: migração e recuperação (0/10)

| # | Item | Dono | Data | Status |
|---|---|---|---|---|
| C1 | Manutenção 503 + congelamento efetivo de todas as gravações (T0) | Dexter+Miguel | 19/12 | Pendente sábado |
| C2 | Inventário atualizado e backup definitivo (duas execuções) | Dexter | 19/12 | Pendente sábado |
| C3 | Hashes próprios validados + cópia externa criptografada | Dexter | 19/12 | Pendente sábado (§5.5) |
| C4 | Restaurar e validar o backup definitivo em ambiente isolado | Dexter | 19/12 | Pendente sábado (antes do destrutivo) |
| C5 | Reconferir UUID do Bar do Naldo contra o backup final | Miguel+Dexter | 19/12 | Pendente sábado |
| C6 | Isolar e preservar o schema legado (sem excluir) | Dexter | 19/12 | Pendente sábado |
| C7 | Aplicar as 69 migrations e registrar o histórico correspondente | Dexter | 19/12 | Pendente sábado |
| C8 | Importação e reconciliação integral (diferenças zero) | Dexter | 19/12 | Pendente sábado |
| C9 | Essencial R$ 100, vencimento e concessão de comprovantes confirmados | Dexter+Miguel | 19/12 | Pendente sábado |
| C10 | Super Admin novo, MFA, Edge Functions e segredos configurados | Miguel+Dexter | 19/12 | Pendente sábado |

### D — Publicação e acompanhamento (0/6)

| # | Item | Dono | Data | Status |
|---|---|---|---|---|
| D1 | Publicar artefato aprovado com a manutenção ainda ativa | Dexter | 19/12 | Pendente sábado |
| D2 | Testar login, PDV, caixa, estoque, comprovantes e cancelamentos | Dexter+Miguel | 19/12 | Pendente sábado |
| D3 | Confirmar preservação histórica e bloqueio de módulos experimentais (fiscal/Pix/offline) | Dexter | 19/12 | Pendente sábado |
| D4 | Registrar decisão de liberar ou executar rollback | Miguel | 19/12 | Pendente sábado |
| D5 | Desligar manutenção só após aprovação e comunicar o Naldo | Miguel+Dexter | 19/12 | Pendente sábado |
| D6 | Homologar no domingo (20/12) e acompanhar a operação de segunda (21/12) | Miguel+Dexter | 20–21/12 | Pendente |

## 11 Decisões da implantação (registradas)

| Decisão | Recomendação Rev10 | Estado |
|---|---|---|
| Criar novas fases | Não | Acatado |
| Desenvolver novos módulos | Não | Acatado |
| Criar uma 70ª migration | Não, salvo falha crítica demonstrada | Acatado (69) |
| Congelar a v1.20.0 | Sim | Sexta, após A1–A4 |
| Contratar PITR | Não | Decisão de Miguel mantida |
| Manter Nginx | Sim | Roteiros atualizados |
| Alterar DNS | Não, se o atual estiver correto | DNS preservado (§5.2) |
| Utilizar portas independentes | Recomendado | Adotado definitivo 3000/3001 (§5.3) |
| Criar novo snapshot | Sim | Sexta, painel (B1) |
| Manter implantação de sábado | Sim, condicionada às verificações | Checklist §8 |
| Excluir banco legado | Não | Preservado isolado 7–14 dias |
| Ativar Pix automático | Não | Bloqueado |
| Ativar emissão fiscal real | Não | Bloqueado |
| Distribuir Electron | Adiar | Sem distribuição na virada |
| Backup automático próprio | Após a virada | Pendente, check-in 22/12 |

## Aprovações/ações que restam do Miguel

1. **Sexta:** copiar o workflow (A1/A2) e aprovar a CI do commit
   congelado (A3/A4) — aprovação anterior à cópia não vale.
2. **Sexta:** criar o snapshot novo no painel Hostinger (B1).
3. **Sexta:** definir o vencimento da assinatura do Naldo (B7/C9).
4. **Sábado:** decisão de liberar ou rollback (D4).

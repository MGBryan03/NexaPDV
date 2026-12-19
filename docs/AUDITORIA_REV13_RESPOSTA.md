# Auditoria Revisão 13 — resposta (18/12/2026, véspera da virada)

Base: `82a7b1f` (72 migrations, CI run #155 com Database e E2E
reprovados). Oficial **intocado**; workflow ativo ainda sem
`billing-database` (cópia é do Miguel). Sem funcionalidade nova.
A única mudança de backend é a **73ª migration**, pela exceção da
própria auditoria ("salvo falha impeditiva demonstrada"): o teste
legítimo do §4.1 revelou uma corrida real (abaixo).

## §4.1 Cancelamento concorrente — teste corrigido + corrida real corrigida

O cenário antigo mandava dois operadores com a sessão de caixa do
primeiro; desde a migration 70 isso é bloqueado ("Sessão de caixa
pertence a outro operador"), 65/70 no run #155, estoque íntegro.
`scripts/phase39-real-pg-concurrency.mjs` agora prova, 10 repetições
cada, em PostgreSQL real descartável:

| Cenário | Esperado | Resultado local |
|---|---|---|
| Outro operador com sessão alheia | Bloqueado, sem efeito | 10/10 |
| Mesmo operador, 2 conexões, mesma chave | 2 respostas, 1 cancelamento | 10/10 |
| Operadores autorizados, chaves diferentes | 1 reversão efetiva | 10/10 |

Nos três: estoque volta uma única vez, exatamente 1 registro em
`sale_refunds` e 1 movimentação de estorno em `cash_movements`.
Suíte de concorrência completa: **80/80** (8 cenários × 10).

**Achado real:** na primeira execução do cenário legítimo, uma das
conexões do mesmo operador morreu com
`duplicate key value violates unique constraint "rate_limits_pkey"` —
corrida no `check_rate_limit` (SELECT FOR UPDATE sem linha não trava;
dois INSERTs colidem). Correção cirúrgica na migration
`202612180002_audit_rev13_rate_limit_race`: lock consultivo
transacional por (usuário, ação); semântica/limites/mensagens
inalterados, nenhuma proteção enfraquecida. Aplicada só no dev
(**73/73** confirmado); oficial recebe na janela pelo runner.
Contagens operativas atualizadas 72 → 73 (harness, PG financeiro,
DEPLOYMENT, janela, VPS, README implantação, cabeçalho do YAML —
incl. a referência antiga a 69 apontada no §2.3).

## §4.2 Playwright /download — teste atualizado

`e2e/fase39-rotas-publicas.spec.ts` não exige mais "Baixar Instalador
Windows". Prova o comportamento aprovado: página carrega, homologação
visível, "Sem instalador público", acesso à versão web presente,
nenhum link de instalador, sem estouro horizontal. Instalador não
foi reintroduzido.

## §4.3 Workflow financeiro — continua do Miguel

Preparado em `docs/ci/ci-quality-gate.yml` com `billing-database`
executável e `needs` completo; `release:check` bloqueia sem ele no
ativo. Cópia para `.github/workflows/`, reviewers do environment
`commercial-approval`, CI completa e aprovação do commit congelado
são do Miguel — publicação segue não autorizada até lá.

## §2.2 Caixa antigo — registrado

O fechamento no ensaio (esperado R$ 1.263,00 no backup de 16/12) prova
o fluxo, não o dinheiro físico. Valor contado real: decisão
Miguel/Naldo na janela. Nada registrado automaticamente.

## §5 Desempenho e dependências — registrados, pós-virada

Relatório mensal p95 8,91 s com 50 mil produtos (Naldo: 225) e
vulnerabilidades moderadas em ferramentas de dev ficam para
manutenção posterior, sem atualização forçada na release congelada.

## §6 Checklist Go/No-Go (22) — estado após esta resposta

### A — Últimas correções de homologação (4/4 no código; prova final na CI)
- [x] A1 Cenário de cancelamento corrigido sem enfraquecer permissões
- [x] A2 Idempotência com duas conexões autorizadas (10/10 local)
- [x] A3 Bloqueio de caixa de outro operador explícito (10/10 local)
- [x] A4 Playwright /download atualizado

### B — Aprovação definitiva (0/6, Miguel)
- [ ] B1 Ativar o workflow billing-database (copiar docs/ci)
- [ ] B2 Confirmar revisores obrigatórios no GitHub
- [ ] B3 Executar e aprovar os quatro jobs técnicos
- [ ] B4 Conferir relatórios, sem testes obrigatórios ignorados
- [ ] B5 Registrar e congelar o commit aprovado
- [ ] B6 release:check e artefato oficial

### C — Infraestrutura e recuperação (0/6)
- [ ] C1 Snapshot válido da VPS cobrindo a janela
- [ ] C2 Manutenção 503 e proxy privado homologados
- [ ] C3 Frontend e configurações antigas preservados
- [ ] C4 Congelar gravações comerciais
- [ ] C5 Backup definitivo com inventário atualizado
- [ ] C6 Restaurar backup definitivo e harness das 73 migrations

### D — Implantação comercial (0/6)
- [ ] D1 Procedimento de migração homologado aplicado
- [ ] D2 Reconciliação integral confirmada
- [ ] D3 Schema legado preservado (7–14 dias, não excluir sábado)
- [ ] D4 Login, caixa, venda, comprovante e cancelamento homologados
- [ ] D5 Módulos não homologados bloqueados confirmados
- [ ] D6 Liberação ou rollback autorizado pelo Miguel

Decisões do Miguel que seguem abertas: vencimento da assinatura do
Naldo, janela comunicada ao cliente e anomalias históricas
(troco R$ 8.019, caixa antigo aberto, estoque −55).

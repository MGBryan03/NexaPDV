# Implantação controlada v1.20.0 — Item 6: Janela de virada Bar do Naldo

> Preparação documental de 16/12/2026. **Nada foi publicado** e
> nenhum acesso à Hostinger/Supabase oficial foi feito nesta
> preparação. Pré-requisitos (frentes separadas, não duplicar aqui):
> inventário, backup verdadeiro + restore isolado e migração
> incremental testada sobre cópia (DEPLOYMENT §4.1–§4.6); roteiro
> Hostinger pronto (`docs/IMPLANTACAO-4-HOSTINGER.md`); autorização
> do estabelecimento e janela combinada.

## Decisões já tomadas (Miguel, 16/12/2026)

- **Empresas de teste + legado (4.1)**: **não excluir no sábado**.
  As empresas de teste simplesmente não são importadas ao modelo novo;
  o schema legado fica isolado/protegido por **7–14 dias após a
  estabilidade** e a exclusão definitiva (passo 50, com travas) é
  passo posterior explícito, com a lista exata de UUIDs conferida
  individualmente (4.5). Sem lista conferindo, nada é excluído.
- **UUID exato (4.5)**: empresa real pelo UUID confirmado manualmente
  fora do git (`confirmacao-uuids.md` privado); nome+volume são só
  verificação adicional. **Backup (4.3)**: final só com operações
  congeladas (incl. integrações que escrevem), pasta nova com
  timestamp, contagens contra o inventário do congelamento — nada
  hardcoded. **Rollback (4.2)**: funcional completo e testado na
  cópia; antes de novas operações restaura o legado integral, após
  novas vendas preserva/reconcilia as transações novas primeiro.
- **Plano do Bar do Naldo**: **Essencial, R$ 100/mês**, provisionado
  exatamente no Essencial na migração — nem acima, nem abaixo. Pelos
  cards dos planos (fonte da verdade): Essencial **sem** Dashboard,
  relatórios, financeiro, CRM/fiado, compras, integrações, cargos
  personalizados, pagamentos divididos e e-commerce. **Exceção
  combinada (16/12/2026)**: personalização de comprovantes (Pro+)
  fica mantida **só para o Bar do Naldo** via concessão individual
  documentada (`company_feature_concessions`, passo 30 com
  `implantacao.empresa_real_uuid` confirmado — sem o parâmetro o
  passo aborta), sem mudar o plano e sem liberar para todo
  Essencial. A validação pós-virada confere que o Naldo acessa só o
  Essencial + essa concessão.

## Anomalias históricas e licença (Rev9 §5.4/§9)

- **Anomalias históricas preservadas, sem correção automática**:
  venda histórica com troco anômalo e sessão de caixa antiga aberta
  (registradas no inventário) migram como estão; nenhuma correção,
  exclusão ou ajuste silencioso na janela. Decisão sobre elas é do
  Miguel, posterior e registrada — divergência na reconciliação por
  causa delas se explica, não se "conserta" no passo 20/40.
- **Licença do Bar do Naldo**: exatamente **1 assinatura Essencial
  R$ 100/mês ativa**, concessão de personalização de comprovantes
  ativa só para esta empresa e **nenhuma fatura fictícia** —
  conferido no harness da cópia (Rev9 §5.4) e de novo na validação
  pós-virada. **Vencimento = decisão do Miguel na janela**, nunca
  inventado em script. Empresa sem assinatura assumindo Essencial
  ativo (legado) é risco conhecido: a verificação obrigatória acima
  é a trava desta virada; fail-safe genérico fica fora do escopo
  congelado por quebrar empresas legadas sem registro.

## Backup do sábado em duas execuções (B1–B4, fonte única)

**Sequência Rev9 §8 + Rev10 §6 (01–08, fonte única):** 01
manutenção 503 do Nginx ligada e congelamento total no **início**
(T0); 02 inventário do congelamento; 03 backup **definitivo**; 04
hash + cópia externa criptografada; 05 **restauração isolada do
backup definitivo de sábado** em cópia descartável, contagens/somas
contra o inventário — só com restore provado segue para qualquer
passo destrutivo; 06 passo 10 + 75 migrations + passos 20/30/40;
07 validação/smoke com manutenção ligada; 08 decisão, desligar
manutenção e comunicar. O restore de sexta (backup recente +
harness) continua obrigatório como ensaio, mas **não substitui** o
restore do backup definitivo no sábado. Janela ~120 min é
**referência, não prazo máximo** (Rev10 §6): estouro desliza os T+
seguintes igualmente — nunca pular etapa nem comprimir conferência
para cumprir o relógio. Sem PITR (decisão mantida, Rev10 §6.2):
backup lógico + legado preservado + rollback funcional; o backup
automático próprio é pós-virada e continua **pendente** (check-in
22/12, B4 abaixo) — não é proteção já disponível.

**T0 = congelamento efetivo (Rev10 §6.1)**, não só a página de
manutenção no ar. Antes do backup definitivo, garantir que nenhuma
origem ainda grava: aplicação pública em manutenção; operadores do
PDV parados; sessões autenticadas revogadas **considerando a
validade dos JWTs já emitidos** (revogar sessões/refresh tokens não
invalida JWT na hora — se precisar aguardar a expiração, ajustar a
janela ou usar proteção de escrita efetivamente homologada);
integrações externas pausadas; tarefas agendadas que escrevem
pausadas; acesso administrativo restrito à equipe de implantação.
Registrar `T_CUTOVER` só quando tudo isso estiver efetivo.

Com manutenção ligada e operação congelada (T0), na ordem exata:

```bash
# 1ª execução — INVENTÁRIO do congelamento (NÃO é o backup final)
python3 supabase/implantacao-oficial/01-export-backup.py
#   cria ~/workspace/nexapdv-migracao-oficial/backup-<timestamp>/
#   com inventario-congelamento.json (contagens do congelamento)

# 2ª execução — BACKUP FINAL, validado contra esse inventário
python3 supabase/implantacao-oficial/01-export-backup.py \
  --final --operacoes-congeladas \
  --expected-file ~/workspace/nexapdv-migracao-oficial/backup-<ts-inventario>/inventario-congelamento.json
#   cria OUTRA pasta backup-<timestamp>/ — ESTA é a pasta final
export NEXA_BACKUP_DIR=~/workspace/nexapdv-migracao-oficial/backup-<ts-final>
```

- A pasta final é a da **2ª execução**, com `manifest.json`
  `"final": true` e `"all_counts_match_inventory": true`;
  `NEXA_BACKUP_DIR` aponta para ela (harness/referências seguintes).
  A pasta da 1ª execução serve só de inventário. Contagem divergente
  = o script falha: há escrita vazando do congelamento — parar,
  achar a fonte e refazer as duas execuções, nunca usar backup
  divergente.
- **Hash (B3)**, antes do passo 10, dentro da pasta final:

  ```bash
  cd "$NEXA_BACKUP_DIR"
  jq -r '.files | to_entries[] | "\(.value.sha256)  \(.key)"' manifest.json \
    | sha256sum -c -          # tudo OK; qualquer FAILED = parar
  sha256sum manifest.json     # registrar fora da pasta (registro da janela)
  ```

- **Segunda cópia externa criptografada (B3)**, ainda antes do passo
  10: copiar a pasta final para outro dispositivo/local (nunca só a
  mesma máquina, nunca a VPS, nunca o git — contém UUIDs/e-mails),
  criptografada em repouso (ex.: `tar -czf - -C ... backup-<ts-final>
  | age -r <chave-publica> > backup-final-<ts>.tar.gz.age`), com a
  chave/senha fora do mesmo lugar da cópia; conferir que descriptografa
  e que o hash do manifesto bate.
- **Backup manual interino (B4):** o `01-export-backup.py` é do
  schema legado e não serve pós-virada. Até o backup automático ser
  decidido/ativado no check-in de **22/12**, fazer backup manual do
  **schema novo** no **domingo** (após os testes) e na **segunda**
  (após o fechamento; e antes de qualquer corretivo):
  `pg_dump --format=custom --no-owner -f nexapdv-pos-virada-<data>.dump
  "$DATABASE_URL"` (conexão do painel, fora do git), `pg_restore
  --list` conferido, SHA-256 registrado, cópia externa criptografada
  como acima. Se o automático atrasar, o manual diário continua; o
  RPO interino é o último manual válido (especificação em
  `docs/BACKUP-AUTOMATICO-POS-VIRADA.md`).

## Bloqueios comerciais (valem antes, durante e depois)

- **Fiscal real bloqueado**: sem provedor homologado, módulo fiscal
  invisível para o cliente, só superadmin Nexa; não prometer NFC-e.
- **Pix automático bloqueado**: sem PSP homologado; Pix apenas
  estático/manual conforme já existente, sem promessa de baixa
  automática.
- **Offline comercial bloqueado**: só piloto autorizado; não vender
  nem ativar offline irrestrito para o cliente nesta virada.

## Roteiro minuto a minuto (janela sugerida: loja fechada)

Horários relativos a **T0** = início da janela combinada (ex.:
22:30). Ajustar os relógios ao combinar; a ordem e os pontos de
decisão não mudam. Responsável único executa; cliente só valida no
passo indicado.

| Quando              | Passo                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T−60                | Conferir pré-requisitos: backup validado + restore isolado OK, scripts incrementais homologados, build oficial gerado, `release:check` aprovado, artefato/configuração do frontend legado preservados (sexta), lista das 8 empresas de teste conferida. Qualquer item falho = **adiar a janela**, avisar o cliente.                                                                                                               |
| T−30                | Avisar o estabelecimento (texto §Comunicação): início em 30 min, sistema indisponível durante a janela, nada a fazer do lado deles.                                                                                                                                                                                                                                                                                               |
| T−10                | Última conferência: ninguém operando o PDV, caixa do dia fechado/conferido pelo cliente, anotações de saldos (estoque de itens-chave, caixa) para reconciliação.                                                                                                                                                                                                                                                                  |
| **T0**              | **01 Manutenção 503 do Nginx ligada + congelamento efetivo total** (Rev10 §6): ninguém vende; sessões revogadas com a validade dos JWTs considerada; integrações/agendamentos que escrevem pausados; admin restrito à equipe. Registrar `T_CUTOVER` só com o congelamento efetivo, antes de qualquer backup/migração. |
| T+10                | 02–04 Backup definitivo em duas execuções (§Backup): 1ª inventário do congelamento, 2ª `--final --operacoes-congeladas --expected-file <inventário>`; hash do manifesto + segunda cópia externa criptografada. |
| T+25                | 05 **Restauração isolada do backup definitivo** em cópia descartável: contagens/somas contra o inventário do congelamento. Restore não provado = parar aqui, nada destrutivo. |
| T+45                | 06 Passo 10 + **75 migrations pelo runner** (DEPLOYMENT §4.10) + passos 20/30/40. Nunca `db push`. Parar em qualquer erro: não improvisar script na hora.                                                                                                                                                                                                                                                                                  |
| T+60                | Provisionar o Bar do Naldo exatamente no plano **Essencial (R$ 100/mês)** (passo 30 com `implantacao.empresa_real_uuid` confirmado na mesma sessão: confere módulos do Essencial e registra a concessão de personalização de comprovantes só desta empresa) e criar a **conta superadmin oficial nova**; trocar todas as credenciais (decisão pendente de execução, ver abaixo). Conferir `platform_staff`: só UUIDs autorizados. |
| T+70                | Publicar as 4 Edge Functions reais no oficial e configurar segredos por nome (item 4, §5); reconfigurar agendamento da outbox e conferir HTTP 200.                                                                                                                                                                                                                                                                                |
| T+75                | **Preservar o legado isolado** (4.1): conferir `legado_oficial` revogado de anon/authenticated/service_role e empresas de teste fora do modelo novo. **Não** rodar o passo 50 nem excluir nada no sábado.                                                                                                                                                                                                                         |
| T+80                | Publicar o build oficial na VPS (**novo na porta 3001**, legado intacto na 3000 — Rev10 §5.3); server block novo do **Nginx existente** ativo com a manutenção 503 ligada desde o T0 (roteiro VPS §4). **DNS preservado** (sem baixar TTL, sem novo certificado — Rev10 §5.2): muda só o destino interno do proxy para `127.0.0.1:3001`; Caddy só contingência decidida na sexta. |
| T+85                | Smoke do responsável **pelo túnel SSH** (`127.0.0.1:3001`, sem depender de DNS/manutenção — roteiro VPS §5): login superadmin, login do estabelecimento, plano Essencial conferido, fiscal invisível ao cliente.                                                                                                                                                                                                                  |
| T+95                | Checklist de validação pós-virada completo (abaixo), com venda de teste controlada.                                                                                                                                                                                                                                                                                                                                               |
| T+115               | 08 **Ponto de decisão**: tudo verde → desligar a manutenção do Nginx (include live + `nginx -t` + reload), smoke público e liberar. Falha crítica → rollback (abaixo), manutenção religada primeiro. |
| T+120               | Comunicar o cliente (texto de conclusão ou de rollback) e registrar versão/commit, `T_CUTOVER`, resultado e observações no DEPLOYMENT §7.                                                                                                                                                                                                                                                                                         |
| T+120 → dia seguinte | Monitorar logs (`saas_system_logs`), erros de autenticação e a primeira operação real; acompanhar abertura de caixa do próximo turno.                                                                                                                                                                                                                                                                                             |

## Checklist de validação pós-virada

Com usuário real do estabelecimento (não só superadmin):

- [ ] **Login**: entra com a credencial nova; sem banner de
      homologação; menu mostra só o Essencial (sem Dashboard,
      relatórios, financeiro, CRM, compras, integrações, fiscal).
- [ ] **Abertura de caixa**: abre com saldo inicial, terminal correto.
- [ ] **Venda**: venda completa no PDV (item, pagamento, baixa de
      estoque) com produto real de teste controlado.
- [ ] **Cancelamento**: cancela a venda de teste (ou item) com a
      permissão/PIN exigidos e confere estorno de estoque/caixa.
- [ ] **Estoque**: saldos conferem com as anotações de T−10,
      considerando a venda/cancelamento de teste.
- [ ] **Comprovante personalizado**: login do Naldo abre Dados do
      Cupom & Impressora com largura/rodapé/código de barras
      editáveis (concessão combinada) e salva; nenhuma outra função
      fora do Essencial aparece (sem fiado/pagamento parcial no
      fechamento, sem matriz de permissões, sem preço online no
      produto, roteiro de implantação sem instalação de terminais).
- [ ] **Impressão**: comprovante imprime no equipamento do cliente
      (se o terminal já estiver homologado — item 5; sem homologação
      física, registrar como pendente, não como aprovado).
- [ ] **Relatórios**: como o Essencial não inclui relatórios,
      conferir que estão **ausentes/bloqueados** para o Naldo e que
      o superadmin Nexa enxerga o necessário para suporte.
- [ ] **Histórico preservado**: vendas, caixas e movimentações
      anteriores à virada presentes e íntegros (amostra conferida).
- [ ] **Empresas de teste/legado**: testes não aparecem no modelo
      novo, legado isolado e revogado preservado para a retenção de
      7–14 dias (exclusão só posterior, passo 50 com travas).
- [ ] **Bloqueios**: fiscal invisível ao cliente, Pix sem promessa
      automática, offline comercial não ativado.

## Rollback

Critério: falha crítica de login, caixa, venda, estoque ou dados
históricos sem correção homologada dentro da janela.

1. Frontend: o symlink de releases só alterna **entre releases
   novas**. Voltar ao sistema antigo exige o par junto, operação
   congelada: banco legado restaurado funcionalmente (item 4
   abaixo) **e** frontend legado republicado do artefato/
   configuração preservados na sexta — o DNS nunca mudou (Rev10
   §5.2), o rollback é só o destino interno do proxy de volta ao
   legado (3000) — nunca frontend legado contra
   banco novo nem frontend novo contra banco legado (item 4, §7;
   roteiro VPS §6).
2. Banco: script corretivo homologado sobre cópia isolada,
   **preservando transações novas** criadas após a virada — nunca
   restaurar o backup pré-virada por cima apagando operação
   legítima; reconciliar o período.
3. Edge Functions/Cron/secrets/Vault: **despublicar** as 4, `secrets
   unset`, apagar segredos do Vault e desagendar **os dois** jobs —
   comandos exatos em DEPLOYMENT §6 (R1/R2); não existe "versão
   anterior" no oficial.
4. O legado isolado é a fonte do rollback funcional completo
   (tabelas, funções, trigger de cadastro, políticas/grants/RLS —
   `90-rollback-copia.sql`). Cenário A (antes de novas operações):
   restaurar o legado integral. Cenário B (após novas vendas):
   preservar/reconciliar as transações novas antes de recuperar;
   nunca restaurar backup por cima.
5. **Cron/Outbox/Edge/Auth/histórico no rollback**: seguir
   DEPLOYMENT §6 (fonte única R1–R5) — os dois cron jobs
   desagendados e conferidos, Edge despublicadas, superadmin órfão
   desativado, sessões revogadas, `migration repair --status
   reverted` com a lista das 75; as senhas novas continuam valendo
   e o Naldo é avisado disso.
6. Comunicar o cliente com o texto de rollback, registrar motivo,
   horários e reconciliação; nova janela só após causa corrigida e
   re-homologada sobre cópia.

## Comunicação ao cliente (textos sugeridos)

**Aviso prévio (véspera):**

> Olá! Amanhã, [data], a partir das [hora], faremos a atualização
> programada do NexaPDV do Bar do Naldo para a nova versão. Durante
> a janela (estimativa de [X]h, com a loja fechada) o sistema fica
> indisponível. Seus produtos, estoque e histórico de vendas serão
> preservados. Ao final, avisamos aqui e pedimos só uma conferência
> rápida de login e caixa. Qualquer dúvida, é só chamar.

**Conclusão:**

> Atualização concluída ✅ O NexaPDV já está na nova versão, no seu
> plano Essencial (R$ 100/mês). Pode entrar com o login novo que te
> passei e conferir a abertura de caixa. Produtos, estoque e
> histórico foram preservados. Nas primeiras horas estarei de olho
> no sistema; se notar qualquer coisa diferente, me chama na hora.

**Rollback (se necessário):**

> Precisamos voltar temporariamente à versão anterior para corrigir
> um ponto que apareceu na atualização. O sistema já está de volta
> como estava, seus dados e vendas estão preservados e nada muda no
> seu plano. Combinamos uma nova janela assim que a correção estiver
> testada. Desculpe o transtorno e obrigado pela paciência.

## Decisões pendentes do responsável (Miguel)

- [ ] Data/hora da janela e autorização do estabelecimento.
- [ ] Criar a conta **superadmin oficial nova** (e-mail/credencial
      definidos por ele, fora de chat/repo) e **trocar todas as
      credenciais** na subida — contas atuais são de teste.
- [ ] Confirmar manualmente, no arquivo privado fora do git, o UUID
      da empresa real e a lista exata de UUIDs de teste (regerar/
      conferir com o backup final do congelamento).
- [ ] Confirmar forma de cobrança do Essencial R$ 100/mês
      (vencimento/forma de pagamento) — o plano já está decidido.
- [ ] Decidir se o terminal/impressora do cliente entra nesta janela
      ou só após a homologação física do item 5.

Decidido e **não** pendente: legado preservado isolado por 7–14 dias
(sem exclusão no sábado; passo 50 posterior com travas e lista de
UUIDs); plano Essencial R$ 100/mês provisionado exatamente no
Essencial; fiscal/Pix/offline comercial bloqueados.

## Cronograma de verificações — 46 itens (seção 6 do Relatório Final)

Fonte única do checklist da janela (o roteiro VPS aponta para cá, sem
duplicar). Avisos que valem para todos os dias: **não excluir o
legado** na janela inicial; **preservar transações novas** em caso de
falha; **CI verde do commit definitivo** antes de buildar; **UUID
confirmado** manualmente; **rollback funcional testado** na cópia.

### Registro da janela (preencher durante a execução)

| Campo                                  | Valor |
| -------------------------------------- | ----- |
| Commit aprovado (CI verde)             |       |
| Backup final (pasta com timestamp)     |       |
| Inventário do congelamento             |       |
| Responsável / horários (T0, liberação) |       |
| Resultado da reconciliação (passo 40)  |       |
| Cenário de rollback, se houver (A/B)   |       |
| Decisão final e comunicação ao Naldo   |       |

### Sexta 18/12/2026 — preparação (11 + 11a–11e)

- [ ] 1. Commit definitivo registrado e CI verde desse commit.
- [ ] 2. UUID da empresa real confirmado manualmente (arquivo privado
      fora do git) e lista de UUIDs de teste conferida.
- [ ] 3. Integração GitHub → Supabase oficial desativada no painel.
- [ ] 4. SSH da VPS funcionando e **snapshot NOVO criado na sexta**
      no painel Hostinger (Rev10 §7: o anterior expira 18/12;
      criação sexta por Miguel, com o Dexter pelo navegador se ele
      pedir); validade cobre sábado/domingo da janela e eventual
      recuperação, anotada fora do git. Snapshot da VPS **não é** o
      backup do Supabase — proteções diferentes e complementares.
- [ ] 5. DNS de `nexapdv.tech`/`www` registrado somente leitura:
      **preservado — sem troca, sem baixar TTL, sem novo
      certificado** (Rev10 §5.2); só muda o destino interno do
      proxy no sábado. Backup do artefato/configuração do frontend
      legado preservado.
- [ ] 6. Node 22 + systemd (novo na **3001**, legado na 3000 —
      Rev10 §5.3) + **ensaio do Nginx existente só em listener
      privado/túnel**: arquivos novos inativos, manutenção 503 e
      live (proxy `127.0.0.1:3001`) ensaiados no listener privado
      com `nginx -t`/reload, server block público do legado
      intocado (`curl --resolve` não torna privado um bloco
      público); túnel SSH 3001 health 200, `/auth`, faixa de dev
      ausente — não prova login contra o banco oficial ainda legado.
- [ ] 7. Build oficial de ensaio com `release:check` verde e hash
      registrado + ensaio autenticado separado contra homologação/
      dev isolado (nunca o oficial legado), com variáveis/artefatos
      separados e proibição de misturar os dois.
- [ ] 8. Backup recente + **restore de prova completo** + harness da
      cópia às 73 (incl. primeira venda pós-migração Rev11 §5.3 e rollback funcional, DEPLOYMENT §4.10)
      verdes na sexta; sábado repete o restore sobre o backup
      **definitivo** antes do destrutivo (Rev9 §8).
- [ ] 9. Superadmin oficial novo e troca de credenciais preparados;
      variáveis/segredos oficiais em mãos (fora de git/chat).
- [ ] 10. Naldo avisado: sábado cedo, testes no fim de semana, uso
      real na segunda; contato confirmado.
- [ ] 11. Plano de congelamento definido, incluindo integrações que
      escrevem; responsáveis e horários registrados.
- [ ] 11a. **Auth (sexta)**: `site_url`/redirects oficiais conferidos
      no painel, plano de revogação de sessões no congelamento e
      senhas novas preparadas fora de chat/git; lembrar que, em
      rollback, as senhas novas continuam valendo (DEPLOYMENT §7B).
- [ ] 11b. **Storage (sexta)**: inventário de buckets/objetos do
      oficial (contagem e tamanho por bucket; vazio também se
      registra) e cópia externa do que existir, com hashes — o
      backup lógico de tabelas não contém binários.
- [ ] 11c. **Homologação às 75 migrations**: harness da cópia verde
      com o total de arquivos = 73 homologadas (incl. caso sintético
      de saldo histórico 7.3 e primeira venda nova Rev11 §5.3) **antes** de fechar o commit da CI
      definitiva; migration nova depois disso reabre a homologação.
      Evidência 16/12 (Revisão 8 §5.1): harness completo às 68 verde
      (42 PASS, diferenças zero, concessão de comprovantes ativa,
      rollback íntegro) sobre o backup de 16/12; repetir na sexta
      com o backup recente e registrar no commit congelado.
- [ ] 11d. **CI definitiva (sexta)**: CI verde do commit definitivo
      registrada (run + commit no registro da janela); build oficial
      só desse commit, hash do artefato anotado.
- [ ] 11f. **Workflow financeiro ativo (sexta, antes do freeze —
      Rev10 §5.1, Miguel)**: copiar o corpo de
      `docs/ci/ci-quality-gate.yml` para
      `.github/workflows/ci-quality-gate.yml`, conferir job
      `billing-database` presente e `commercial-approval`
      dependendo dele, commit + push, CI completa desse commit
      aprovada e **commit/run/aprovação registrados** no registro
      da janela. Aprovação de CI anterior à cópia **não** autoriza
      publicar; `release:check` bloqueia sem o job no ativo.
- [ ] 11e. **Pré-voo de saldo (sexta, somente leitura)**: consulta do
      README de `supabase/implantacao-oficial/` executada —
      `payment_method` distintos, vendas com `amount_paid < total` e
      saldo pendente, ausência de `status`/`remaining_amount` no
      legado; resultado registrado sem UUIDs.

### Sábado 19/12/2026 — virada, bar fechado (20 + 21a–21d)

- [ ] 12. T0 registrado; **manutenção 503 do Nginx ligada** e
      congelamento total (operação, sessões e gravações diretas no
      Supabase/integrações) antes de backup/migrações (Rev9 §8).
- [ ] 13. 1ª execução do `01-export-backup.py` = inventário do
      congelamento (§Backup B1).
- [ ] 14. 2ª execução `--final --operacoes-congeladas
      --expected-file <inventário>`: pasta final identificada,
      `NEXA_BACKUP_DIR` nela, contagens batendo.
- [ ] 15. Manifesto/contagens/hash conferidos (`sha256sum -c`) +
      segunda cópia externa criptografada + **restauração isolada do
      backup definitivo** com contagens/somas contra o inventário,
      antes de qualquer passo destrutivo (Rev9 §8).
- [ ] 16. UUID real reconferido contra o backup final.
- [ ] 17. Passo 10 com UUID confirmado (legado isolado + snapshot
      de rollback gravado).
- [ ] 18. **75 migrations em ordem, como postgres**, sobre o `public` vazio (nunca `db push` sobre o legado); contagem conferida arquivo a arquivo.
- [ ] 19. Passo 20: dados do Bar do Naldo no Essencial.
- [ ] 20. Passo 30: superadmin oficial novo; `platform_staff` único.
- [ ] 21. Passo 40: reconciliação com diferenças zero — incluindo
      `amount_paid_soma`, `saldo_pendente_soma` e `vendas_com_saldo`
      (7.3) — registrada; saldo divergente = não liberar.
- [ ] 21a. **Hashes explícitos, cada arquivo contra o seu próprio
      manifesto (Rev10 §5.5)**: artefato da aplicação × hash da
      release definitiva; backup de sexta × manifesto do backup de
      sexta; **backup definitivo de sábado × manifesto do próprio
      backup de sábado** (hash diferente do de sexta é normal — pode
      ter mais vendas; nunca conferir o backup de sábado contra
      valores de sexta); configuração Nginx anterior × hash da
      configuração anterior preservada; configuração Nginx nova ×
      hash da configuração nova aprovada. Anotar no registro da
      janela; divergência dentro do par = parar.
- [ ] 21b. **Storage no congelamento**: inventário repetido e
      conferido contra o de sexta; objetos novos copiados com hash.
- [ ] 21c. **Auth no congelamento**: sessões ativas revogadas antes
      da troca; login novo do Naldo e do superadmin testados só na
      validação pós-virada.
- [ ] 21d. **Histórico de migrations**: pós-virada, registrar as 75
      como aplicadas no histórico do oficial (nenhuma ferramenta pode
      tentar reaplicar); em rollback, limpar o registro (voltar a 0).
- [ ] 22. Legado preservado e revogado; passo 50 **não** executado;
      empresas de teste fora do modelo novo, nada excluído.
- [ ] 23. Edge Functions publicadas; segredos oficiais por nome.
- [ ] 24. Extensões/Vault conferidos na sexta (DEPLOYMENT §6 R3,
      create × update sem duplicar); os **dois** cron jobs agendados
      (`nexapdv-outbox-processor` +
      `nexapdv-release-expired-reservations`) e HTTP 200 conferido.
- [ ] 25. Deploy na VPS com o artefato **oficial** de hash
      conferido (nunca o de homologação); restart OK.
- [ ] 26. **DNS preservado** (sem TTL novo, sem certificado novo —
      Rev10 §5.2): manutenção 503 do Nginx ligada desde o T0 até a
      decisão; na liberação, include live (proxy `127.0.0.1:3001`)
      + `nginx -t` + reload, HTTPS no domínio, `www` → apex,
      `/api/health` 200 público conferido.
- [ ] 27. Smoke login superadmin.
- [ ] 28. Login do Naldo: menu só Essencial, fiscal invisível.
- [ ] 29. Abertura de caixa + venda de teste controlada +
      cancelamento e estoque conferidos.
- [ ] 30. Histórico preservado (amostra) e saldos conferem.
- [ ] 31. Decisão liberar × rollback (cenário A/B) registrada e
      Naldo comunicado.

### Domingo 20/12/2026 — testes com o acesso do Naldo (8)

- [ ] 32. Logs da VPS e do Supabase sem erros de autenticação.
- [ ] 33. Atalho do Naldo abre o sistema novo; login dele funciona.
- [ ] 34. Abertura de caixa com o acesso dele.
- [ ] 35. Venda de teste com o acesso dele.
- [ ] 36. Estoque e histórico conferidos por ele.
- [ ] 37. Impressão/terminal conferidos ou pendência registrada.
- [ ] 38. Fiscal/Pix automático/offline comercial seguem bloqueados;
      plano continua exatamente o Essencial.
- [ ] 39. **Decisão de domingo (P7)**, registrada com horário e
      responsável: verde = login do Naldo, caixa/venda/cancelamento,
      estoque/histórico conferidos, logs sem erro de auth/5xx
      recorrente, outbox sem pendência crescente e backup manual de
      domingo feito (B4) → uso real na segunda. Falha crítica
      (login/caixa/venda/estoque divergente/perda de dado) =
      **rollback cenário B** no domingo mesmo (congelar, preservar/
      reconciliar transações novas, DEPLOYMENT §6) — não esperar a
      segunda. Defeito não crítico = corretivo registrado, sem
      rollback. Naldo comunicado da decisão.

### Segunda 21/12/2026 — uso real acompanhado (7)

- [ ] 40. Abertura de caixa do primeiro turno acompanhada.
- [ ] 41. Primeira venda real conferida.
- [ ] 42. Baixa de estoque da venda real confere.
- [ ] 43. Movimentações/fechamento de caixa conferidos.
- [ ] 44. **Acompanhamento de segunda (P7)**: logs/erros conferidos
      na abertura, no meio do dia e no fechamento; canal direto com
      o Naldo aberto; backup manual pós-fechamento feito (B4).
      Falha crítica na segunda segue o mesmo critério do domingo:
      rollback B preservando as vendas do dia, ou corretivo
      homologado — nunca restaurar backup por cima.
- [ ] 45. Cobrança do Essencial (R$ 100/mês) com vencimento definido.
- [ ] 46. Registro final da janela e revisão de 7–14 dias agendada
      para decidir o passo 50 (não executar ainda).

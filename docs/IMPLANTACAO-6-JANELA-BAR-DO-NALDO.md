# Implantação controlada v1.20.0 — Item 6: Janela de virada Bar do Naldo

> Preparação documental de 16/12/2026. **Nada foi publicado** e
> nenhum acesso à Hostinger/Supabase oficial foi feito nesta
> preparação. Pré-requisitos (frentes separadas, não duplicar aqui):
> inventário, backup verdadeiro + restore isolado e migração
> incremental testada sobre cópia (DEPLOYMENT §4.1–§4.6); roteiro
> Hostinger pronto (`docs/IMPLANTACAO-4-HOSTINGER.md`); autorização
> do estabelecimento e janela combinada.

## Decisões já tomadas (Miguel, 16/12/2026)

- **8 empresas de teste do oficial**: serão **excluídas na virada**,
  somente **após backup validado** (backup + restore isolado
  comprovados). Não excluir agora, não excluir sem o backup
  validado em mãos; a exclusão entra como passo da janela (T+35),
  com lista das 8 conferida contra o inventário antes de apagar.
- **Plano do Bar do Naldo**: **Essencial, R$ 100/mês**, provisionado
  exatamente no Essencial na migração — nem acima, nem abaixo. Pelos
  cards dos planos (fonte da verdade): Essencial **sem** Dashboard,
  relatórios, financeiro, CRM, compras e integrações. A validação
  pós-virada confere que o Naldo acessa só o que o Essencial libera.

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

| Quando | Passo |
|---|---|
| T−60 | Conferir pré-requisitos: backup validado + restore isolado OK, scripts incrementais homologados, build oficial gerado, `release:check` aprovado, deployment anterior guardado, lista das 8 empresas de teste conferida. Qualquer item falho = **adiar a janela**, avisar o cliente. |
| T−30 | Avisar o estabelecimento (texto §Comunicação): início em 30 min, sistema indisponível durante a janela, nada a fazer do lado deles. |
| T−10 | Última conferência: ninguém operando o PDV, caixa do dia fechado/conferido pelo cliente, anotações de saldos (estoque de itens-chave, caixa) para reconciliação. |
| **T0** | Início. Registrar horário exato (`T_CUTOVER`) e congelar operação: ninguém vende no sistema até a liberação. |
| T+5 | Backup final pré-virada do oficial (além do já validado) e conferência de tamanho/integridade. |
| T+10 | Aplicar **somente os scripts incrementais homologados** no oficial. Nunca `db push`. Parar em qualquer erro: não improvisar script na hora. |
| T+20 | Provisionar o Bar do Naldo exatamente no plano **Essencial (R$ 100/mês)** e criar a **conta superadmin oficial nova**; trocar todas as credenciais (decisão pendente de execução, ver abaixo). Conferir `platform_staff`: só UUIDs autorizados. |
| T+30 | Publicar as 4 Edge Functions reais no oficial e configurar segredos por nome (item 4, §5); reconfigurar agendamento da outbox e conferir HTTP 200. |
| T+35 | **Excluir as 8 empresas de teste** do oficial (decisão de 16/12), conferindo a lista contra o inventário, uma a uma, sem tocar na empresa do Bar do Naldo. Registrar o que foi excluído. |
| T+40 | Publicar o build oficial na Hostinger (Node/Nitro), domínio `nexapdv.tech`, HTTPS e `/api/health` 200 (item 4, §6). |
| T+45 | Smoke test do responsável: login superadmin, login do estabelecimento, plano Essencial conferido (sem Dashboard/relatórios/financeiro/CRM/compras/integrações), fiscal invisível ao cliente. |
| T+55 | Checklist de validação pós-virada completo (abaixo), com venda de teste controlada. |
| T+75 | **Ponto de decisão**: tudo verde → liberar para o cliente e monitorar. Falha crítica sem correção homologada → rollback (abaixo), sem insistir na janela. |
| T+80 | Comunicar o cliente (texto de conclusão ou de rollback) e registrar versão/commit, `T_CUTOVER`, resultado e observações no DEPLOYMENT §7. |
| T+80 → dia seguinte | Monitorar logs (`saas_system_logs`), erros de autenticação e a primeira operação real; acompanhar abertura de caixa do próximo turno. |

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
- [ ] **Impressão**: comprovante imprime no equipamento do cliente
      (se o terminal já estiver homologado — item 5; sem homologação
      física, registrar como pendente, não como aprovado).
- [ ] **Relatórios**: como o Essencial não inclui relatórios,
      conferir que estão **ausentes/bloqueados** para o Naldo e que
      o superadmin Nexa enxerga o necessário para suporte.
- [ ] **Histórico preservado**: vendas, caixas e movimentações
      anteriores à virada presentes e íntegros (amostra conferida).
- [ ] **Empresas de teste**: as 8 excluídas não aparecem mais;
      nenhuma outra empresa foi afetada.
- [ ] **Bloqueios**: fiscal invisível ao cliente, Pix sem promessa
      automática, offline comercial não ativado.

## Rollback

Critério: falha crítica de login, caixa, venda, estoque ou dados
históricos sem correção homologada dentro da janela.

1. Voltar o frontend ao deployment anterior na Hostinger
   imediatamente (item 4, §7).
2. Banco: script corretivo homologado sobre cópia isolada,
   **preservando transações novas** criadas após a virada — nunca
   restaurar o backup pré-virada por cima apagando operação
   legítima; reconciliar o período.
3. Edge Functions: republicar versão anterior se forem a causa.
4. Se as 8 empresas de teste já tiverem sido excluídas, elas **não**
   são restauradas no rollback (eram teste; o backup validado as
   contém, se um dia forem necessárias).
5. Comunicar o cliente com o texto de rollback, registrar motivo,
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
- [ ] Confirmar a lista exata das 8 empresas de teste no inventário
      (a exclusão em si já está decidida; falta a lista conferida).
- [ ] Confirmar forma de cobrança do Essencial R$ 100/mês
      (vencimento/forma de pagamento) — o plano já está decidido.
- [ ] Decidir se o terminal/impressora do cliente entra nesta janela
      ou só após a homologação física do item 5.

Decidido e **não** pendente: exclusão das 8 empresas de teste na
virada após backup validado; plano Essencial R$ 100/mês provisionado
exatamente no Essencial; fiscal/Pix/offline comercial bloqueados.

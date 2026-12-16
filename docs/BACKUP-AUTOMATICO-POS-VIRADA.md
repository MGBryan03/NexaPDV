# Backup automático próprio pós-virada — especificação (sem PITR)

> **Especificação, não implementação.** Nenhum timer/cron foi criado
> por este documento. Decisão de Miguel em 16/12/2026: **não contratar
> o PITR** do Supabase (add-on a partir de US$ 100/mês por 7 dias;
> nenhum backup diário listado no painel). Em troca, a Nexa mantém
> backup lógico próprio do projeto oficial após a virada do Bar do
> Naldo. **Check-in: terça-feira 22/12/2026** para decidir a
> implementação (destino externo e custo) e agendar a ativação.
> Cenários de recuperação e RPO aceito: `docs/DEPLOYMENT.md` §7B.

## Política

| Item | Especificação |
|---|---|
| Frequência | A cada 6 horas: **00h, 06h, 12h e 18h** (America/Sao_Paulo) |
| RPO resultante | **Até 6 horas** de dados do banco oficial |
| Conteúdo | Dump lógico do banco oficial (esquema + dados), incluindo o inventário de Storage do momento (contagem/tamanho por bucket) e, se houver objetos, cópia dos binários |
| Retenção | **7 dias** de todos os backups de 6h; **30 dias** de 1 por dia; **12 meses** de 1 por mês |
| Compressão | Sim (formato custom do `pg_dump -Fc` ou equivalente) |
| Criptografia | Sim, antes de sair da VPS; **chave fora da VPS** (cofre do responsável — backup e chave nunca no mesmo lugar) |
| Integridade | **SHA-256** de cada arquivo, gravado em manifesto junto ao backup e conferido em todo restore |
| Cópia externa | Obrigatória fora da VPS e fora do projeto Supabase; **destino e custo a decidir no check-in de 22/12** (ex.: storage S3-compatível barato) — até decidir, nenhum backup conta como externo |
| Alerta de falha | Falha, atraso ou arquivo menor que o esperado gera alerta ao responsável no mesmo ciclo; silêncio não é sucesso — registrar sucesso/falha de cada execução |
| Restore de prova | **Mensal**, em ambiente isolado descartável, com conferência de contagens/somas e do SHA-256; backup não restaurado não conta como backup |
| Pré-update | Backup extra **antes de qualquer migration/update** em produção, fora do ciclo de 6h, retido até a validação pós-update |

## Limites honestos

- Backup lógico **≠ cópia integral do projeto**: não contém hashes de
  senha do Auth (restore exige redefinir senhas), segredos/variáveis
  (cofre), Edge Functions (repo), agendamentos Cron (recriar) nem
  configurações do painel/DNS.
- Não substitui o legado isolado dos 7–14 dias pós-virada nem o
  backup final do congelamento, que seguem retidos pelo roteiro da
  janela.
- Gatilhos para reavaliar contratar PITR/backup do provedor:
  segundo cliente pagante, receita que cubra o add-on, exigência
  contratual, incidente com perda, ou volume em que perder até 6h
  seja inaceitável (DEPLOYMENT §7B).

## Interino manual até a ativação (B4)

Entre a virada (19/12) e a ativação do automático, vale o backup
manual do schema novo de domingo e segunda (e antes de qualquer
corretivo), com hash e cópia externa criptografada — procedimento em
`docs/IMPLANTACAO-6-JANELA-BAR-DO-NALDO.md` §Backup (B4). Se a
ativação atrasar além de 22/12, o manual passa a diário até lá; o
RPO interino é o último manual válido.

## Ativação (depois do check-in de 22/12/2026)

1. Decidir destino externo e custo; criar credencial só de escrita
   para o backup, fora do git/chat.
2. Gerar a chave de criptografia e guardar **fora da VPS**; testar
   descriptografar antes do primeiro backup valer.
3. Implementar o job (timer na VPS ou equivalente) com lock contra
   execução sobreposta, manifesto + SHA-256 e alerta de falha.
4. Primeiro backup manual supervisionado + restore de prova isolado
   no mesmo dia; só então considerar a política vigente e atualizar
   `docs/BACKUP-RESTORE.md`/`docs/BACKUP_AND_DR_RUNBOOK.md` de
   "política futura" para "estado real", com a data.

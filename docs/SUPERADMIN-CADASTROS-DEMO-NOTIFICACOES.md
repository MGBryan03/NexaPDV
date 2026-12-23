# Superadmin — cadastros, demo e notificações (23/12/2026)

- Aba **Cadastros** no Superadmin: fila de empresas `pending`, com origem,
  plano desejado, contato, implantação/mensalidade pagas ou não e faturas.
  Aprovar ativa empresa, assinatura do plano desejado e dono; recusar
  registra motivo. Toda decisão exige justificativa e gera auditoria.
- E-mail é só aviso: aprovação exige login superadmin. Notificações ficam
  em `admin_email_notifications` (dedupe por evento) para: novo cadastro,
  Pix aguardando aprovação, vencimento em até 3 dias, inadimplente e
  decisão ao cliente.
- Envio: Edge Function `nexapdv-admin-notifications` via Resend. Secrets
  necessários (cofre, nunca chat/git): `RESEND_API_KEY`, `EMAIL_FROM`
  (remetente de domínio verificado) e `ADMIN_NOTIFICATIONS_TOKEN`.
  Sem provedor, a função responde 503 e a fila permanece pendente.
  Agendar chamada POST periódica (pg_cron/pg_net ou cron externo) com o
  header `x-admin-notifications-token`.
- **NexaPDV Demonstração**: empresa fictícia Enterprise do superadmin,
  fora das métricas, sem cobrança. Botões entrar/resetar na aba Cadastros.
  Roteiro de 5 min: venda, fiado, caixa, estoque acabando, upgrade.
- **Ver como cliente**: snapshot somente leitura auditado, sem senha e
  sem impersonação das rotas operacionais.

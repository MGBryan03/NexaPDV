# Documentação Operacional, Técnica e API — NexaPDV / NexaERP (v1.20.0)

---

## 1. Manual do Operador de Caixa
1. **Abertura de Turno (`/caixa`):** Informe o fundo de troco inicial e confirme a abertura do caixa. Nenhuma venda pode ser finalizada com caixa fechado.
2. **Registro de Venda (`/pdv`):**
   - Bipe o código de barras EAN-13 (ou etiqueta pesável `2CCCCPPPPPPD`) ou busque por nome/SKU (`F2`).
   - Ajuste quantidade ou desconto respeitando o limite permitido pelo seu perfil.
   - Pressione **Finalizar Venda (`F12`)**, selecione uma ou mais formas de pagamento (Dinheiro, PIX, Débito, Crédito, Crediário) e confirme.
3. **Sangria e Suprimento:** Use **Registrar Movimentação** em `/caixa` para retirada de numerário (sangria) ou reforço de troco (suprimento), sempre com justificativa.
4. **Fechamento de Caixa:** Conte os valores físicos por meio de pagamento, lance na conferência e emita o relatório de fechamento. Divergências ficam registradas para auditoria do proprietário.

---

## 2. Manual do Proprietário & Gestor
- **Dashboard (`/dashboard`):** Acompanhe faturamento do dia, ticket médio, margem estimada, alertas de estoque mínimo e contas a vencer.
- **Relatórios (`/relatorios`):** Exporte vendas por período, operador, forma de pagamento, curva ABC de produtos e lucratividade em CSV ou PDF.
- **Assinatura (`/minha-assinatura`):** Consulte o plano contratado, limites de terminais/usuários, histórico de faturas e renovação.

---

## 3. Manual Administrativo (Usuários, Permissões & Super Admin)
- **Cargos e Permissões (`/usuarios`):** Crie perfis customizados (ex.: *Caixa*, *Estoquista*, *Gerente*) definindo exatamente quem pode conceder descontos, cancelar vendas, abrir gaveta ou visualizar DRE.
- **Super Admin SaaS (`/superadmin`):** Exclusivo da equipe Nexa para gerenciar licenças multiempresa, aprovar pagamentos PIX, publicar comunicados, responder chamados e auditar ações com justificativa obrigatória.

---

## 4. Manual de Estoque, Compras & Fornecedores
- **Cadastro & Importação (`/produtos` e `/onboarding`):** Cadastre produtos manualmente ou importe via CSV padronizado (`nome;codigo_barras;preco_venda;preco_custo;estoque`).
- **Compras & Fornecedores (`/compras`):** Registre pedidos de compra vinculados ao fornecedor e dê entrada para atualizar saldo e custo médio automaticamente.
- **Devoluções (`/vendas`):** Realize estorno total ou parcial devolvendo o item ao estoque e gerando registro financeiro de estorno.

---

## 5. Manual Financeiro (ERP)
- **Contas a Pagar e Receber (`/financeiro`):** Lance despesas fixas/variáveis, títulos de fornecedores e parcelas de vendas a prazo.
- **Crediário / Fiado (`/clientes`):** Defina limite de crédito por cliente, registre vendas no crediário e baixe pagamentos parciais ou totais no extrato do cliente.
- **Fluxo de Caixa e DRE:** Acompanhe o saldo consolidado e o demonstrativo gerencial de receitas, custos e despesas.

---

## 6. Manual de Instalação & Impressão (Desktop Windows)
1. **Instalação:** Execute `NexaPDV-Setup-1.20.0.exe` (não exige privilégio de administrador). Escolha a pasta e conclua. Os dados locais ficam protegidos em `%APPDATA%\NexaPDV`.
2. **Impressão Térmica (`58mm` e `80mm`):** Acesse **Integrações -> Estação Desktop Windows**, selecione a impressora térmica instalada no Windows, marque **Impressão silenciosa**, escolha a largura da bobina (`80mm` ou `58mm`) e clique em **Imprimir Cupom Teste**.
3. **Gaveta RJ11:** Conecte o cabo RJ11 da gaveta na traseira da impressora térmica, habilite o pulso de abertura no driver Windows da impressora e clique em **Testar Gaveta**.

---

## 7. Manual de Integrações & Documentação da API
- **Configuração (`/integracoes`):** Configure credenciais de pagamento, webhook e parâmetros fiscais (Certificado Digital A1 e CSC SEFAZ).
- **Contratos de Integração (REST / RPC Supabase):**
  - Autenticação via JWT Bearer (`Authorization: Bearer <access_token>`) com isolamento obrigatório por `company_id`.
  - **Idempotência de Vendas:** Toda transação enviada pelo PDV ou integrador externo deve conter `client_operation_id` (UUID v4) único para impedir duplicidade em retentativas de rede.
  - **Webhooks de Pagamento:** Eventos suportados `payment.approved`, `payment.overdue`, `payment.refunded` validados pelo identificador único `gateway_event_id`.

---

## 8. Guia de Operação Offline & Procedimento de Recuperação
- **Operação Sem Internet:** O indicador no topo alterna para **Modo Offline**. O operador continua registrando vendas e movimentações normalmente no armazenamento local (`SQLite / IndexedDB`).
- **Sincronização Automática:** Ao restabelecer a conexão, a fila pendente é enviada em ordem cronológica com chave idempotente (`client_operation_id`).
- **Recuperação de Falhas:** Em caso de queda de energia, reabra o `NexaPDV.exe`. Se houver necessidade de restaurar backup pré-atualização, copie o arquivo mais recente de `%APPDATA%\NexaPDV\backups\` para `%APPDATA%\NexaPDV\` com o sistema fechado.

---

## 9. Política de Suporte & Changelog
- **Canais de Atendimento:** Módulo interno **Suporte (`/suporte`)** com abertura de chamados por categoria e acompanhamento de resposta do administrador, além de WhatsApp comercial para urgências de frente de caixa.
- **Exportação de Diagnóstico:** Em caso de suporte técnico desktop, utilize o botão **Exportar Relatório** em `DesktopStationPanel` (gera JSON sanitizado sem senhas, tokens ou dados pessoais).
- **Changelog:** Histórico público de versões publicado em `https://nexapdv.tech`.

# Política de Privacidade e Tratamento de Dados Pessoais (LGPD) — NexaERP / NexaPDV
> **AVISO IMPORTANTE:** Documento operacional alinhado aos controles técnicos implementados na `v1.20.0`. Sujeito à revisão jurídica especializada antes da publicação comercial definitiva.

---

## 1. Papéis no Tratamento de Dados (Lei nº 13.709/2018 — LGPD)
- **Controlador:** O **Estabelecimento Contratante**, que decide quais dados de seus clientes, fornecedores e funcionários insere no sistema para sua operação comercial.
- **Operador:** O **NexaERP / NexaPDV**, que processa e armazena esses dados exclusivamente para executar as funcionalidades contratadas, sob instruções do Controlador.

## 2. Dados Tratados e Finalidade
- **Dados cadastrais da empresa e usuários:** Nome, e-mail de acesso, cargo e registros de auditoria operacional (abertura/fechamento de caixa, vendas, cancelamentos) para segurança e rastreabilidade.
- **Dados inseridos pelo estabelecimento:** Cadastro de clientes (nome, telefone, CPF/CNPJ quando informado para crediário/entrega), fornecedores, produtos e movimentações financeiras.

## 3. Controles Técnicos Implementados (Sem Declaração Vazia)
- **Isolamento multiempresa (RLS):** Políticas de segurança no banco de dados impedem que uma empresa visualize ou altere registros de outra empresa.
- **Minimização de dados pessoais nos logs:** Erros técnicos e logs de monitoramento aplicam sanitização automática para não expor senhas, tokens ou dados sensíveis de clientes finais.
- **Acesso administrativo auditado:** Sessões de suporte exigem autorização e registram trilha imutável de auditoria.
- **Portabilidade e exportação:** O estabelecimento dispõe de exportação direta de catálogos, relatórios e registros financeiros em CSV/Excel.

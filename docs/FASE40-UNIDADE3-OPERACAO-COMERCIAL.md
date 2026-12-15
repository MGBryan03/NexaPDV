# Fase 40 — Unidade 3: operação comercial (40.9–40.10, 40.12–40.14)

## 40.9 Super Admin comercial

Estado verificado no código (`src/services/superadmin.service.ts`,
`src/routes/_authenticated/superadmin.tsx`): visão geral, assinaturas
(ativar/alterar plano/status), planos, comunicados, logs do sistema,
inspeção de empresa com auditoria, faturas pendentes e aprovação de
pagamento, sessões de acesso de suporte com revogação e MFA/TOTP do
admin. Operações sensíveis são autorizadas e auditadas (Fase 37).

Checklist de homologação comercial (executar com empresa fictícia):
cadastrar estabelecimento, ativar licença, alterar plano, habilitar
módulos, assinatura e vencimento, inadimplência (past_due/suspensão),
terminais, revogar acessos, ver erros, chamados, comunicados e histórico
administrativo — sem SQL manual rotineiro. Pendente: executar o checklist
com o Miguel e registrar evidência.

## 40.10 Implantação padronizada

Outra pessoa consegue repetir seguindo esta ordem:

1. Levantamento comercial (segmento, terminais, impressoras, catálogo).
2. Contratação (plano, implantação, mensalidade, suporte).
3. Cadastro da empresa no Super Admin + licença.
4. Importação de produtos com prévia validada (40.11).
5. Usuários e permissões por cargo (matriz Equipe e Permissões).
6. Instalação de terminais e impressoras (checklist físico 39.15/39.16).
7. Treinamento por perfil (manuais abaixo).
8. Homologação com o cliente: venda, cancelamento, fechamento de caixa,
   impressão e relatórios.
9. Entrada em operação somente após aprovação registrada.
10. Acompanhamento inicial (piloto 40.16) e suporte.

## 40.12 Documentação do usuário

Manuais em linguagem simples (imagens da interface real a capturar na
homologação visual): Primeiros passos (proprietário); Operação de caixa
(operadores); Produtos e estoque (estoquistas); Compras e fornecedores
(administração); Financeiro (proprietário/financeiro); Relatórios
(gestores); Usuários e permissões (administradores); Impressoras
(operadores/suporte); Offline (somente habilitados em piloto); White
Label (administradores/integradores); Recuperação de falhas (suporte).
Base existente: central de ajuda `/suporte` e docs técnicos em `docs/`.
Pendência honesta: capturar imagens reais e revisar cada manual com um
usuário não técnico antes de declarar publicado.

## 40.13 Política de suporte (realista)

- Incluso na mensalidade: uso do sistema, dúvidas de operação, correção
  de defeitos, atualizações de segurança e estabilidade.
- Cobrado à parte: implantação adicional, treinamento extra, visitas
  presenciais, desenvolvimento personalizado, equipamentos e serviços
  de terceiros.
- Canais e horários definidos em contrato; sem promessa de 24/7 sem
  capacidade. Primeira resposta não é prazo de resolução.
- Prioridades: P1 não consegue vender (crítica); P2 estoque/financeiro
  inconsistente (alta); P3 funcionalidade secundária fora (média);
  P4 dúvida de utilização (normal); P5 nova funcionalidade (planejamento).

## 40.14 Comercial, jurídico e privacidade (minutas)

Documentos a preparar como **minuta para revisão jurídica/contábil** —
não declarar conformidade sem processo implementado: contrato de
implantação; licenciamento de uso; mensalidades e renovação; suporte;
desenvolvimento personalizado; privacidade/LGPD (controlador/operador,
retenção e exportação de dados); cancelamento; responsabilidades por
equipamentos e serviços externos; disponibilidade e recuperação;
propriedade intelectual; licenças de terceiros (inventário em
`THIRD_PARTY_NOTICES.md`). O acordo vigente do cliente atual
(R$ 400 + R$ 100/mês) permanece até renegociação autorizada.

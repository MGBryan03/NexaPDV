# Arquitetura de Infraestrutura e Ambientes — NexaPDV v1.20.0

## 1. Matriz de Ambientes

| Ambiente | Identificador (`VITE_APP_ENV`) | Banco Supabase | Finalidade | Dados de Produção |
|---|---|---|---|---|
| **Desenvolvimento** | `development` | Projeto Dev dedicado | Implementação, testes locais e depuração | Proibido (dados fictícios) |
| **Homologação** | `staging` | Projeto Staging dedicado | Validação pré-release, QA e homologação fiscal | Proibido (dados de teste) |
| **Produção** | `production` | Projeto Produção dedicado | Operação comercial real dos clientes | Isolados e protegidos |

## 2. Regras de Isolamento e Segurança
- **Bloqueio de cruzamento:** Nenhum ambiente de `development` ou `staging` pode apontar para a URL ou `anon_key` de produção.
- **Sinalização visual:** Em `development` e `staging`, a aplicação exibe um banner persistente no topo alertando que o ambiente está isolado de produção.
- **Segredos de Servidor:** Chaves privilegiadas (`SUPABASE_SERVICE_ROLE_KEY`, tokens fiscais, segredos de webhook e credenciais de gateway) residem **exclusivamente** nos Secrets das Edge Functions do Supabase e nunca no código-fonte ou no bundle `VITE_*`.
- **Artefatos Desktop (Electron):** Builds locais ou de homologação devem gerar instaladores separados dos builds assinados de produção (`npm run desktop:dist`).
# Integrações & API — NexaPDV

## Comunicação com Supabase
- Toda leitura e escrita autenticada utiliza o cliente Supabase JS com token JWT do usuário logado.
- Operações sensíveis utilizam PostgreSQL RPCs com `SECURITY DEFINER` (ex: `set_manager_pin`, validação de estornos e consultas de isolamento `current_company_id()`).

## Chaves de API por Empresa (`api_keys`)
- Disponível a partir do plano **NexaPDV Enterprise** na rota `/integracoes` para conexão com e-commerce, ERPs externos e webhooks de pedidos.

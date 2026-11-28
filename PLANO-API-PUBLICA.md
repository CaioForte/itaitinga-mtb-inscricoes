# Contrato planejado da API pública

Prefixo: `/api`

| Método | Rota | Finalidade |
|---|---|---|
| GET | `/public/event` | Dados públicos do evento |
| GET | `/public/categories?event=MTB2026` | Categorias ativas e documentos exigidos |
| GET | `/public/current-batch?event=MTB2026` | Lote vigente e valor atual |
| POST | `/public/registrations` | Criar inscrição pendente e iniciar checkout |
| GET | `/public/registrations/lookup?cpf=...&event=...` | Consultar inscrição por CPF |
| GET | `/public/payments/lookup?order_nsu=...` | Consultar situação do pedido/pagamento |
| POST | `/webhooks/infinitepay` | Receber e validar notificação de pagamento |

## Regras obrigatórias

1. O servidor valida CPF, categoria ativa, lote vigente, valor calculado no banco e duplicidade. Nunca confiar no valor enviado pelo navegador.
2. Inscrição paga inicia como `PENDENTE` até confirmação válida do provedor. A criação do checkout ou o retorno do navegador não confirma pagamento.
3. O webhook valida os dados disponíveis da transação, relaciona o `order_nsu`, confere valor e evento, e processa notificações repetidas sem duplicar efeitos.
4. A página de retorno consulta o Worker/D1. Se o webhook ainda não chegou, exibe “Pagamento em processamento” e permite nova consulta.
5. Endpoints públicos devem aplicar limites de tamanho, validação de entrada, CORS restrito ao domínio do site e proteção contra abuso.
6. Documentos devem ser validados por tipo e tamanho e enviados ao armazenamento por fluxo seguro, sem expor credenciais no navegador.

Este documento é o contrato de implementação, não uma afirmação de que as rotas já existem no Worker.

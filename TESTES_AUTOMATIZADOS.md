# Testes automatizados — Itaitinga MTB Race

## Executar localmente

Requisito: Node.js 20 ou superior.

```bash
npm install
npx playwright install chromium
npm run test:syntax
npm test
npm run test:e2e
```

## Cobertura

### Testes de código
- Configuração da API e desativação de dados simulados.
- Presença das etapas e campos essenciais do formulário.
- Referências aos endpoints públicos.
- Envio e mapeamento da inscrição usando `fetch` simulado.
- Tratamento de respostas de erro.

### Testes em navegador (Playwright)
- Abertura do portal e carregamento das categorias.
- Bloqueio de avanço sem categoria/dados obrigatórios.
- Fluxo de inscrição individual: preenchimento, validação de CPF, revisão, aceite do regulamento e confirmação.
- Conferência do protocolo, valor e botão de pagamento apresentado.

## Isolamento e segurança

O Playwright abre uma cópia local do portal. As chamadas à API do Worker e ao IBGE são interceptadas e respondidas com dados fictícios. Os testes não acessam o Worker publicado, não conectam ao D1 de produção, não criam inscrições reais e não abrem o checkout da InfinitePay.

A etapa do checkout é apenas verificada visualmente; nenhum pagamento é iniciado.

## Limites atuais

A primeira versão do E2E cobre o fluxo individual. O fluxo de dupla, anexos documentais, consulta por CPF e regras completas de pagamento serão adicionados em etapas seguintes.

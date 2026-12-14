# Testes automatizados — Portal de Inscrições

## Como executar localmente

Requisito: Node.js 20 ou superior.

```bash
npm run test:syntax
npm test
```

## Execução no GitHub

O workflow `.github/workflows/automated-tests.yml` executa em push para `main`, Pull Requests direcionados à `main` e também pode ser iniciado manualmente pela aba Actions.

## Cobertura inicial

- Configuração da API e desativação de dados simulados.
- Presença das etapas, campos e elementos essenciais do formulário.
- Referências aos endpoints públicos de evento, percursos, categorias, inscrição e consulta.
- Envio de inscrição com `fetch` simulado em memória.
- Mapeamento da resposta de inscrição.
- Tratamento de resposta de erro.
- Estrutura da consulta por CPF.

## Segurança

Os testes usam respostas simuladas em memória. Não acessam o Worker publicado, não conectam ao D1 de produção, não criam inscrições reais e não iniciam cobranças na InfinitePay.

Esta etapa ainda não é um teste de navegação real em navegador. A próxima evolução será adicionar testes de interface com Playwright e, depois, integração com um banco isolado.

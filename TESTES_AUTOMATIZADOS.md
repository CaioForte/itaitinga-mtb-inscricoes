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
- Falha HTTP e resposta JSON inválida ao carregar categorias.
- Falha HTTP 500 e indisponibilidade de rede durante o envio da inscrição.
- Verificação de que a tela permanece na etapa correta e permite nova tentativa após falhas no envio.

### Testes em navegador (Playwright)
- Exibição do aviso e opção de tentar novamente quando a API de categorias retorna erro HTTP ou JSON inválido.
- Tratamento de erro HTTP 500 e falha de rede no envio, sem avançar para a confirmação e reabilitando o botão de envio.
- Abertura do portal e carregamento das categorias.
- Bloqueio de novas inscrições antes da abertura e após o encerramento do período.
- Bloqueio de avanço sem categoria/dados obrigatórios.
- Fluxos de inscrição individual e em dupla: preenchimento, validação de CPF, revisão, aceite do regulamento e confirmação.
- Validação de documentos obrigatórios, formatos permitidos (PDF/JPG/PNG/WEBP), limite de 5 MB e envio do arquivo.
- Conferência do protocolo, valor e botão de pagamento apresentado.\n- Bloqueio de checkout com domínio falso, protocolo HTTP, credenciais embutidas, porta alternativa ou domínio com ponto final.
- Consulta de inscrição por CPF, incluindo exibição dos atletas de uma dupla.
- Mensagens amigáveis para resposta JSON inválida e falha de conexão na consulta por CPF, com possibilidade de tentar novamente.
- Proteção contra envio duplicado da inscrição por clique repetido.
- Layout responsivo em telas de 320 px, 390 px e desktop.
- Gerador de avatar: estado inicial, carregamento de foto local em proporções verticais, horizontais e quadradas sem distorção, zoom e seus limites, arraste para enquadramento, atualização da arte ao alterar nome/equipe/categoria, reinicialização do zoom ao substituir a foto, rejeição de formatos não permitidos, limite de 15 MB, imagem corrompida e exportação JPEG 1080 × 1920 com nome seguro, verificação dos bytes do arquivo baixado (assinatura e marcador final JPEG, integridade básica e dimensões reais), normalização de acentos/caracteres especiais e nome padrão quando o campo está vazio.

## Isolamento e segurança

O Playwright abre uma cópia local do portal. As chamadas à API do Worker e ao IBGE são interceptadas e respondidas com dados fictícios. Os testes não acessam o Worker publicado, não conectam ao D1 de produção, não criam inscrições reais e não abrem o checkout da InfinitePay.

A etapa do checkout é apenas verificada visualmente; nenhum pagamento é iniciado.

## Limites atuais

Os testes simulam os fluxos de inscrição e consulta, mas não substituem uma validação manual de ponta a ponta em ambiente de homologação. O checkout da InfinitePay não é aberto e o pagamento não é realizado. Regras específicas de negócio e integrações externas devem continuar recebendo cenários adicionais conforme forem evoluindo.

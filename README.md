# itaitinga-mtb-inscricoes

Projeto independente do site público de inscrições do Itaitinga MTB Race.

## Objetivo

Separar o site público do painel administrativo. Este repositório contém somente o frontend público e os arquivos necessários para a experiência de inscrição. O ADM atual não é alterado por este projeto.

## Estrutura

- `index.html`: página pública, informações do evento, consulta e formulário.
- `pagamento.html`: página de retorno/consulta do pagamento.
- `css/`: estilos responsivos.
- `js/`: scripts do frontend e configuração.
- `assets/`: identidade visual e imagens.
- `data/evento.json`: configuração de conteúdo do evento (precisa ser conferida antes de publicar).
- `foto-atleta/`: ferramenta pública de foto do atleta que já existia no site-base.

## Infraestrutura planejada

- Cloudflare Pages: hospedagem do site.
- Cloudflare Worker: API pública e integração com InfinitePay.
- Cloudflare D1: inscrições, categorias, lotes e situação dos pagamentos.
- Google Drive: armazenamento de documentos, enquanto essa integração for necessária.

## Estado desta primeira etapa

- [x] Criar estrutura independente `itaitinga-mtb-inscricoes`.
- [x] Copiar o frontend público e os recursos visuais para o novo projeto.
- [x] Remover os fontes do Google Apps Script deste pacote público.
- [x] Substituir a URL fixa do Apps Script por uma configuração de API do projeto.
- [ ] Criar as rotas públicas no Worker para categorias, lote, cadastro, consulta por CPF e consulta por pedido.
- [ ] Implementar checkout InfinitePay no Worker.
- [ ] Implementar confirmação de pagamento por webhook validado e idempotente.
- [ ] Fazer a página de retorno consultar o status no D1; o redirecionamento do navegador nunca confirma pagamento.
- [ ] Validar dados oficiais do evento, categorias, lotes e regulamento.
- [ ] Testar em ambiente separado antes de qualquer publicação.

## Importante

O frontend foi separado do projeto antigo, mas ainda **não está pronto para receber inscrições reais**. A API `/api` é uma configuração-base; as rotas públicas do Worker precisam ser implementadas e testadas. O formulário não deve ser liberado em produção antes disso.

O arquivo `data/evento.json` herdado do projeto anterior contém informações divergentes entre edições (inclusive ano, modalidade, data e percurso). Não considerar esses dados oficiais sem conferência.

## Desenvolvimento local

Como é um site estático, pode ser servido por qualquer servidor HTTP local. Para integração com o Worker, configurar o Wrangler e o proxy `/api` no ambiente de desenvolvimento.

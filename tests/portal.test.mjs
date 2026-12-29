import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const read = path => readFile(new URL(path, import.meta.url), "utf8");

test("configuração aponta para a API compartilhada e não usa dados simulados", async () => {
  const config = await read("../js/config.js");
  assert.match(config, /USE_MOCK_API:\s*false/);
  assert.match(config, /LOAD_CATEGORIES_FROM_API:\s*true/);
  assert.match(config, /API_BASE_URL:/);
  assert.match(config, /EVENT_ID:/);
});

test("portal informa vagas disponíveis e impede seleção de categorias esgotadas", async () => {
  const app = await read("../js/app.js");
  assert.match(app, /eventCapacityFull/);
  assert.match(app, /availableSlots/);
  assert.match(app, /cat\.full/);
  assert.match(app, /vagasNecessarias = cat\.isTeam[\s\S]*?\? 2 : 1/);
  assert.match(app, /eventAvailableSlots != null && eventAvailableSlots < vagasNecessarias/);
  assert.match(app, /cat\.availableSlots != null && Number\(cat\.availableSlots\) < vagasNecessarias/);
  assert.match(app, /const vagasInsuficientes =/);
  assert.match(app, /SEM VAGAS/);
  assert.match(app, /VAGAS ESGOTADAS/);
  assert.match(app, /Todas as vagas deste evento foram preenchidas/);
});

test("página pública contém as etapas e campos essenciais da inscrição", async () => {
  const html = await read("../index.html");
  for (const id of [
    "registrationForm", "categorySelect", "a1Nome", "a1Cpf",
    "btnToStep2", "step2", "acceptTerms", "acceptPrivacyPolicy",
    "btnConfirmRegistration", "step3", "btnProceedInfinitePay", "lookupForm", "lookupInput"
  ]) {
    assert.ok(html.includes(`id="${id}"`), `Elemento ausente: ${id}`);
  }
  assert.match(html, /\.\/js\/config\.js/);
  assert.match(html, /\.\/js\/storage\.js/);
  assert.match(html, /\.\/js\/app\.js/);
  assert.match(html, /\.\/privacidade\.html/);
});

test("portal usa endpoints públicos para dados, inscrição e consulta", async () => {
  const app = await read("../js/app.js");
  const storage = await read("../js/storage.js");
  for (const endpoint of [
    "/public/event", "/public/routes", "/public/categories",
    "/public/registration-check", "/public/registration-lookup"
  ]) {
    assert.ok(app.includes(endpoint), `Endpoint não encontrado: ${endpoint}`);
  }
  assert.ok(storage.includes("/public/registrations"), "Endpoint de criação de inscrição não encontrado");
  assert.ok(app.includes("checkoutInfinitePayValido"), "Validação centralizada do checkout não encontrada");
  assert.ok(app.includes('url.hostname.toLowerCase() === "checkout.infinitepay.io"'), "Restrição de domínio exato da InfinitePay não encontrada");
  assert.ok(app.includes('url.protocol === "https:"'), "Validação de HTTPS do checkout não encontrada");
});

test("storage envia inscrição somente pelo endpoint público, sem Turnstile, e mapeia a resposta", async () => {
  const source = await read("../js/storage.js");
  const calls = [];
  const context = {
    AbortController,
    setTimeout,
    clearTimeout,
    performance: { now: () => 100 },
    console: { info: () => {} },
    window: {
      MTB_CONFIG: { API_BASE_URL: "https://api-teste.example/" },
    },
    fetch: async (url, options) => {
      calls.push({ url, options });
      return {
        ok: true,
        status: 200,
        headers: { get: () => "" },
        json: async () => ({
          sucesso: true,
          dados: {
            numeroInscricao: "TESTE-001",
            categoria: "Elite",
            valor: 120,
            statusInscricao: "PENDENTE",
            checkoutUrl: "https://checkout.infinitepay.io/teste",
            orderNsu: "ORDER-TESTE",
            atletas: [{ nome: "Atleta Teste", codigoAcesso: "a".repeat(64) }]
          }
        })
      };
    }
  };
  vm.runInNewContext(source, context);
  const payload = { evento: "TESTE", nome: "Atleta Teste", categoria: "Elite" };
  const result = await context.window.MTBStorage.createRegistration(payload);

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://api-teste.example/public/registrations");
  assert.equal(calls[0].options.method, "POST");
  assert.deepEqual(JSON.parse(calls[0].options.body), payload);
  assert.equal(result.protocol, "TESTE-001");
  assert.equal(result.amount, 120);
  assert.equal(result.status, "PENDENTE");
  assert.equal(result.checkoutUrl, "https://checkout.infinitepay.io/teste");
  assert.equal(result.raw.atletas[0].codigoAcesso, "a".repeat(64));
});

test("storage rejeita respostas de erro sem considerar a inscrição criada", async () => {
  const source = await read("../js/storage.js");
  const context = {
    AbortController,
    setTimeout,
    clearTimeout,
    performance: { now: () => 100 },
    console: { info: () => {} },
    window: {
      MTB_CONFIG: { API_BASE_URL: "https://api-teste.example" },
    },
    fetch: async () => ({
      ok: false,
      status: 400,
      headers: { get: () => "" },
      json: async () => ({ sucesso: false, mensagem: "Falha simulada" })
    })
  };
  vm.runInNewContext(source, context);
  await assert.rejects(
    context.window.MTBStorage.createRegistration({ nome: "Teste" }),
    /Falha simulada/
  );
});

test("consulta e ações da inscrição exigem o código individual sem depender do Turnstile", async () => {
  const app = await read("../js/app.js");
  const html = await read("../index.html");
  assert.match(app, /registration-lookup/);
  assert.match(app, /body:JSON\.stringify\(\{evento:cfg\.EVENT_ID,cpf\}\)/);
  assert.match(app, /body:JSON\.stringify\(\{evento:cfg\.EVENT_ID,cpf,codigoAcesso,opcao:option\}\)/);
  assert.match(app, /registration-payment-option/);
  assert.match(app, /registration-complete/);
  assert.match(app, /codigoAcesso/);
  assert.match(html, /id="lookupAccessCode"/);
  assert.doesNotMatch(app, /MTBProtection|turnstileToken/i);
});

test("mapa GPX usa o endpoint público e mantém o botão de download", async () => {
  const app = await read("../js/app.js");
  const page = await read("../percurso.html");
  const script = await read("../js/percurso.js");
  assert.ok(app.includes("./percurso.html?id="), "Link para o mapa do percurso não encontrado");
  assert.ok(app.includes("Baixar arquivo GPX ↓"), "Botão original de download não encontrado");
  assert.ok(page.includes("./js/percurso.js"), "Script do mapa não está carregado na página");
  assert.ok(script.includes("/public/routes/"), "Consulta dos percursos não encontrada");
  assert.ok(script.includes('"/gpx?evento="'), "Leitura do GPX pelo endpoint público não encontrada");
  assert.ok(script.includes("DOMParser"), "Leitura XML do GPX não encontrada");
  assert.ok(script.includes("L.polyline"), "Desenho da rota no mapa não encontrado");
});

test("política exige ciência separada do regulamento e registra a versão vigente", async () => {
  const app = await read("../js/app.js");
  assert.match(app, /acceptPrivacyPolicy/);
  assert.match(app, /PRIVACY_POLICY_VERSION = "2026-12-17-v1"/);
  assert.match(app, /privacyPolicyAccepted:true,privacyPolicyVersion:PRIVACY_POLICY_VERSION/);
  assert.match(app, /privacyPolicyAccepted/);
});



test("timeout interrompe requisições lentas e as chamadas do IBGE usam 10 segundos", async () => {
  const app = await read("../js/app.js");
  const helperStart = app.indexOf("  async function fetchWithTimeout(");
  const helperEnd = app.indexOf("\n  }\n  const PRIVACY_POLICY_VERSION", helperStart);
  assert.notEqual(helperStart, -1, "Helper fetchWithTimeout não encontrado");
  assert.notEqual(helperEnd, -1, "Fim do helper fetchWithTimeout não encontrado");
  const helperSource = app.slice(helperStart + 2, helperEnd + 4);
  const context = {
    AbortController,
    setTimeout,
    clearTimeout,
    fetch: (_url, options) => new Promise((_resolve, reject) => {
      options.signal.addEventListener("abort", () => {
        const error = new Error("Aborted");
        error.name = "AbortError";
        reject(error);
      }, { once: true });
    })
  };
  const fetchWithTimeout = vm.runInNewContext("(" + helperSource + ")", context);
  await assert.rejects(fetchWithTimeout("https://slow.example", {}, 5), /O serviço demorou para responder/);
  assert.ok(app.includes('fetchWithTimeout("https://servicodados.ibge.gov.br/api/v1/localidades/estados", {}, 10000)'), "Estados do IBGE devem usar 10 segundos");
  assert.ok(app.includes('fetchWithTimeout("https://servicodados.ibge.gov.br/api/v1/localidades/estados/"+encodeURIComponent(uf)+"/municipios", {}, 10000)'), "Municípios do IBGE devem usar 10 segundos");
});

test("acessibilidade do avatar e do modal do regulamento", async () => {
  const avatar = await read("../avatar.html");
  const index = await read("../index.html");
  const app = await read("../js/app.js");
  assert.match(avatar, /label[^>]+for="avatarName"/);
  assert.match(avatar, /label[^>]+for="avatarTeam"/);
  assert.match(avatar, /label[^>]+for="avatarCategory"/);
  assert.match(avatar, /aria-label="Selecionar foto do atleta"/);
  assert.match(index, /id="regModal"[^>]*aria-modal="true"/);
  assert.match(index, /class="stepper" role="group" aria-label="Etapas da inscrição"/);
  assert.match(index, /data-step="1" aria-current="step"/);
  assert.match(app, /setAttribute\("aria-current","step"\)/);
  assert.match(app, /removeAttribute\("aria-current"\)/);
  assert.match(app, /modalClose\.focus\(\)/);
  assert.match(app, /event\.key==="Escape"/);
  assert.match(app, /event\.key!=="Tab"/);
  assert.match(app, /modalOpener\.focus\(\)/);
});

test("foco visível consistente e texto auxiliar com contraste reforçado", async () => {
  const styles = await read("../css/styles.css");
  assert.match(styles, /:where\(a, button, input, select, textarea, iframe, \[tabindex\]\):focus-visible/);
  assert.match(styles, /outline: 3px solid #d7ff83/);
  assert.match(styles, /\.field input:focus-visible,[\s\S]*?\.category-select-input:focus-visible/);
  assert.match(styles, /--text-muted: #a0aa98/);
});

test("estilos respeitam a preferência por movimento reduzido", async () => {
  const styles = await read("../css/styles.css");
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(styles, /animation-duration: 0\.01ms/);
  assert.match(styles, /transition-duration: 0\.01ms/);
  // GIFs não respeitam animation-duration; o banner precisa ser ocultado.
  assert.match(styles, /\.hero-media img\s*\{\s*display: none;\s*\}/);
  assert.match(styles, /\.hero-media\s*\{\s*background: linear-gradient/);
});


test("validação da inscrição e da conclusão da dupla apresenta mensagens específicas por campo", async () => {
  const app = await read("../js/app.js");
  const css = await read("../css/styles.css");
  for (const message of [
    "Informe o nome completo do atleta",
    "O e-mail do atleta",
    "O telefone do atleta",
    "Anexe o documento obrigatório",
    "Preencha o nome completo do Atleta 2",
    "Informe um e-mail válido para o Atleta 2",
    "Anexe o documento obrigatório "
  ]) {
    assert.ok(app.includes(message), `Mensagem de validação ausente: ${message}`);
  }
  assert.match(app, /function mostrarErroCampo/);
  assert.match(app, /aria-describedby/);
  assert.match(app, /target\.closest\("\.field, \.registration-document-item, \.checkbox-agree"\)/);
  assert.match(css, /\.field-error-message/);
  assert.match(app, /file\.size>5\*1024\*1024/);
  assert.match(app, /data-complete-document=.*aria-describedby="\$\{helpId\}"/);
  assert.match(app, /Arquivo obrigatório\. PDF, JPG, PNG ou WEBP — até 5 MB\./);
});


test("conclusão da dupla associa o aceite da privacidade ao erro e foca falhas do envio", async () => {
  const app = await read("../js/app.js");
  assert.match(app, /privacyPolicyAccepted/);
  assert.match(app, /mostrarErroCampo\(target,message\)/);
  assert.match(app, /focarResumoErro\(errorBox\)/);
});

test("cadastro do Atleta 2 direciona foco ao resumo se cidades estão indisponíveis", async () => {
  const app = await read("../js/app.js");
  assert.match(app, /if\(name==="cidade" && target\?\.disabled\)\{\s*const waiting=target\.getAttribute\("aria-busy"\)==="true";/);
  assert.match(app, /Aguarde o carregamento das cidades do estado selecionado antes de concluir o cadastro/);
  assert.match(app, /Não foi possível carregar as cidades\. Selecione novamente o estado para tentar carregar a lista/);
  assert.match(app, /focarResumoErro\(errorBox\);\s*return;/);
});


test("cadastro do Atleta 2 bloqueia edição durante o envio e restaura estados", async () => {
  const app = await read("../js/app.js");
  assert.match(app, /const completionControls=Array\.from\(completionForm\.querySelectorAll\("input,select,textarea,button"\)\);/);
  assert.match(app, /const previousDisabledStates=completionControls\.map\(control=>\[control,control\.disabled\]\);/);
  assert.match(app, /completionControls\.forEach\(control=>\{control\.disabled=true;\}\);/);
  assert.match(app, /previousDisabledStates\.forEach\(\(\[control,wasDisabled\]\)=>\{control\.disabled=wasDisabled;\}\);/);
  assert.match(app, /completionForm\.setAttribute\("aria-busy","true"\)/);
  assert.match(app, /completionForm\.setAttribute\("aria-busy","false"\)/);
});


test("resumo de erro do Atleta 2 só desaparece ao corrigir o campo inválido", async () => {
  const app = await read("../js/app.js");
  assert.match(app, /const clearPairCompletionFieldError=target=>\{\s*if\(!target\.matches\("input,select"\)\)return;\s*const hadFieldError=target\.classList\.contains\("is-invalid"\);\s*limparErroCampo\(target\);\s*if\(hadFieldError\)completionForm\.querySelector\("#pairCompletionError"\)\.textContent="";\s*\};/);
  assert.match(app, /addEventListener\("input",ev=>clearPairCompletionFieldError\(ev\.target\)\)/);
  assert.match(app, /addEventListener\("change",ev=>clearPairCompletionFieldError\(ev\.target\)\)/);
});


test("resumo de erro da inscrição não desaparece ao editar outro campo", async () => {
  const app = await read("../js/app.js");
  assert.match(app, /const hadFieldError=el\.classList\.contains\("is-invalid"\);\s*limparErroCampo\(el\);\s*if \(hadFieldError\) \$\("step1Error"\)\.textContent="";/);
  assert.match(app, /const hadFieldError=e\.target\.classList\.contains\("is-invalid"\);\s*limparErroCampo\(e\.target\);\s*if \(hadFieldError\) \$\("step1Error"\)\.textContent="";/);
  assert.match(app, /\$\("a1Estado"\)\.addEventListener\("change",e => \{\s*\$\("step1Error"\)\.textContent="";/);
  assert.match(app, /\$\("a2Estado"\)\.addEventListener\("change",e => \{\s*\$\("step1Error"\)\.textContent="";/);
});


test("erros do formulário preservam descrições e recebem foco acessível", async () => {
  const app = await read("../js/app.js");
  const html = await read("../index.html");
  assert.match(app, /function focarResumoErro\(box\)/);
  assert.match(app, /requestAnimationFrame\(\(\) => box\.focus\(\{preventScroll:true\}\)\)/);
  assert.match(app, /\.filter\(id => id && id !== hintId\)/);
  assert.match(app, /describedBy\.push\(hint\.id\)/);
  assert.match(app, /focarResumoErro\(errorBox\)/);
  assert.match(app, /focarResumoErro\(error\)/);
  assert.match(html, /id="step1Error" role="alert" tabindex="-1"/);
  assert.match(html, /id="step2Error" role="alert" tabindex="-1"/);
});

test("todas as páginas principais oferecem atalho para o conteúdo principal", async () => {
  for (const page of ["index.html", "assistente.html", "pagamento.html", "avatar.html", "percurso.html", "privacidade.html"]) {
    const html = await read(`../${page}`);
    assert.match(html, /class="skip-link" href="#main-content"/, `Atalho de teclado ausente em ${page}`);
    assert.match(html, /id="main-content" tabindex="-1"/, `Destino focável do atalho ausente em ${page}`);
  }
  const css = await read("../css/styles.css");
  assert.match(css, /\.skip-link:focus\s*\{/);
});


test("hierarquia dos títulos e controle do menu são acessíveis", async () => {
  const html = await read("../index.html");
  assert.match(html, /id="menuToggle"[^>]*aria-controls="navLinks"/);
  assert.match(html, /id="navLinks"/);
  const firstHeading = html.search(/<h[1-6]\b/i);
  const firstH1 = html.search(/<h1\b/i);
  assert.ok(firstH1 >= 0 && firstHeading === firstH1, "O primeiro título da página deve ser o H1 principal");
  assert.doesNotMatch(html, /<h2>XCM/);
  const css = await read("../css/styles.css");
  assert.match(css, /\.xcm-highlight \.xcm-highlight-title/);
});

test("mudanças de etapa transferem o foco para o início da etapa ativa", async () => {
  const app = await read("../js/app.js");
  const html = await read("../index.html");
  assert.match(app, /const focusTarget = step === 1[\s\S]*?athlete1Legend[\s\S]*?#step2 \.step-title[\s\S]*?#step3 \.payment-title/);
  assert.match(app, /requestAnimationFrame\(\(\) => focusTarget\?\.focus\(\{preventScroll:true\}\)\)/);
  assert.match(html, /id="athlete1Legend" tabindex="-1"/);
  assert.match(html, /class="step-title" tabindex="-1"/);
  assert.match(html, /class="payment-title" tabindex="-1"/);
  assert.match(app, /\$\("acceptTerms"\)\.focus\(\)/);
  assert.match(app, /\$\("acceptPrivacyPolicy"\)\.focus\(\)/);
});


test("chat flutuante mantém foco no diálogo e permite fechar pelo teclado", async () => {
  const assistant = await read("../js/assistant.js");
  assert.match(assistant, /role="log" aria-live="polite" aria-relevant="additions"/);
  assert.match(assistant, /backdrop\.addEventListener\("keydown"/);
  assert.match(assistant, /event\.key === "Escape"/);
  assert.match(assistant, /event\.shiftKey && document\.activeElement === first/);
  assert.match(assistant, /!event\.shiftKey && document\.activeElement === last/);
  assert.match(assistant, /button\.focus\(\)/);
  assert.match(assistant, /setAttribute\("aria-expanded", "false"\)/);
});


test("editor de avatar oferece ajuste de enquadramento pelo teclado", async () => {
  const html = await read("../avatar.html");
  const script = await read("../js/avatar.js");
  assert.match(html, /role="group" tabindex="0" aria-label="Ajuste do enquadramento da foto do avatar"/);
  assert.doesNotMatch(html, /avatarCanvasHelp|Após inserir uma foto, use as setas do teclado|Segure Shift para mover mais rápido|Também é possível arrastar a foto com o mouse ou toque/);
  assert.match(script, /canvas\.addEventListener\("keydown"/);
  assert.match(script, /event\.key === "ArrowLeft"/);
  assert.match(script, /event\.key === "ArrowRight"/);
  assert.match(script, /event\.key === "ArrowUp"/);
  assert.match(script, /event\.key === "ArrowDown"/);
});

test("perfil de elevação possui resumo textual acessível", async () => {
  const html = await read("../percurso.html");
  const script = await read("../js/percurso.js");
  assert.match(html, /id="elevationSummary"[^>]*aria-live="polite"/);
  assert.match(script, /Perfil de elevação: altitude mínima de/);
});

test("percurso oferece descrição textual baseada nos dados GPX", async () => {
  const html = await read("../percurso.html");
  const script = await read("../js/percurso.js");
  assert.match(html, /id="routeTextHeading"/);
  assert.match(html, /id="routeTextSummary"[^>]*aria-live="polite"/);
  assert.match(html, /id="routeMap" role="region" tabindex="0"[^>]*aria-describedby="routeTextSummary"/);
  assert.match(script, /function updateRouteTextSummary\(segments, stats\)/);
  assert.match(script, /Início do traçado: latitude e longitude/);
  assert.match(script, /Fim do traçado: latitude e longitude/);
  assert.match(script, /stats\.pointCount/);
});


test("consulta possui rótulo visível e anuncia conclusão do Atleta 2", async () => {
  const html = await read("../index.html");
  const app = await read("../js/app.js");
  const css = await read("../css/styles.css");
  assert.ok(html.includes('label class="lookup-label" for="lookupInput">CPF do atleta'));
  assert.ok(html.includes('id="lookupInput"'));
  assert.ok(html.includes('aria-describedby="lookupHint"'));
  assert.ok(html.includes('id="lookupResult" class="lookup-result" role="region" aria-label="Resultado da consulta de inscrição" aria-live="polite" aria-busy="false"'));
  assert.doesNotMatch(html, /id="lookupStatus"/);
  assert.ok(app.includes('class="result-card">${escapeHTML(completionMessage)} Atualizando a consulta...'));
  assert.doesNotMatch(app, /role="status">Buscando inscrição|role="status"><strong>Pagamento selecionado|role="status">\$\{escapeHTML\(completionMessage\)/);
});


test("consulta e conclusão anunciam estados de carregamento acessíveis", async () => {
  const app = await read("../js/app.js");
  const html = await read("../index.html");
  assert.match(html, /id="lookupResult" class="lookup-result" role="region" aria-label="Resultado da consulta de inscrição" aria-live="polite" aria-busy="false"/);
  assert.match(app, /box\.setAttribute\("aria-busy","true"\)/);
  assert.match(app, /box\.setAttribute\("aria-busy","false"\)/);
  assert.match(app, /completionForm\.setAttribute\("aria-busy","true"\)/);
  assert.match(app, /completionForm\.setAttribute\("aria-busy","false"\)/);
  assert.match(app, /button\.textContent="Consultando\.\.\."/);
  assert.match(app, /button\.disabled=true;\s*input\.disabled=true;\s*form\.setAttribute\("aria-busy","true"\);\s*box\.setAttribute\("aria-busy","true"\)/);
  assert.match(app, /button\.disabled=false;\s*input\.disabled=false;\s*form\.setAttribute\("aria-busy","false"\)/);
  assert.match(app, /submit\.textContent="ENVIANDO CADASTRO\.\.\."/);
  assert.match(app, /button\.textContent="Gerando pagamento\.\.\."/);
  assert.match(app, /area\.setAttribute\("aria-busy","true"\)/);
  assert.match(app, /area\.setAttribute\("aria-busy","false"\)/);
  assert.match(app, /feedback\.setAttribute\("role","alert"\)/);
  assert.match(app, /<div><strong>Pagamento selecionado/);
  assert.ok(app.includes('class="pair-completion-form" aria-labelledby="pairCompletionTitle" aria-describedby="pairCompletionDescription" aria-busy="false"'));
  assert.match(app, /name="estado" autocomplete="address-level1" required aria-busy="true"/);
  assert.match(app, /estadoSelect\.setAttribute\("aria-busy","false"\)/);
  assert.match(app, /cidadeSelect\.setAttribute\("aria-busy",uf\?"true":"false"\)/);
  assert.match(app, /cidadeSelect\.setAttribute\("aria-busy","false"\)/);
  assert.match(app, /id="lookupError" role="alert">Informe um CPF válido para consultar a inscrição/);
  assert.match(app, /input\.setAttribute\("aria-invalid","true"\)/);
  assert.match(app, /input\.setAttribute\("aria-describedby","lookupError lookupHint"\)/);
  assert.match(app, /input\.setAttribute\("aria-describedby","lookupHint"\)/);
  assert.match(app, /querySelector\("#lookupError"\)\?\.remove\(\)/);
  assert.match(app, /input\.focus\(\)/);
  assert.match(app, /result-card">Buscando inscrição/);
  assert.match(app, /class="result-card" role="alert">\$\{escapeHTML\(message\)\}/);
  assert.match(app, /routes-loading" role="status">Os percursos serão divulgados em breve/);
  assert.match(app, /const errorBox=document.getElementById\("categoryLoadError"\);[\s\S]*?errorBox.hidden=false/);
  assert.match(app, /routes-loading" role="status">Não foi possível carregar os percursos/);
  assert.match(html, /id="categoriesGrid" aria-live="polite" aria-relevant="additions text"/);
  assert.match(html, /id="routesGrid" class="routes-grid" aria-live="polite" aria-relevant="additions text"/);
  assert.match(html, /routes-loading" role="status">Carregando percursos/);
  assert.match(app, /routes-loading" role="status">Nenhuma categoria disponível/);
  assert.match(app, /select\.setAttribute\("aria-busy","true"\);[\s\S]*?select\.innerHTML = '<option value="">Carregando cidades/);
  assert.match(app, /select\.setAttribute\("aria-busy","false"\);[\s\S]*?return;/);
  assert.match(html, /id="a1Estado"[^>]*aria-busy="true"/);
  assert.match(html, /id="a2Estado"[^>]*aria-busy="true"/);
  assert.match(html, /id="a1Cidade"[^>]*aria-busy="false"/);
  assert.match(html, /id="a2Cidade"[^>]*aria-busy="false"/);
});

test("banner principal decorativo não gera anúncio redundante em leitores de tela", async () => {
  const html = await read("../index.html");
  assert.match(html, /src="\.\/assets\/docs\/banner-mtb\.gif"\s+alt=""/);
});

test("imagens dos percursos têm texto alternativo direto e descritivo", async () => {
  const app = await read("../js/app.js");
  assert.match(app, /class="route-card-image"[^>]*alt="Percurso '\s*\+ escapeHTML\(p\.nome\) \+ '" loading="lazy"/);
  assert.doesNotMatch(app, /class="route-card-image"[^>]*alt=""[^>]*role="img"/);
});

test("documentos obrigatórios têm rótulos e instruções acessíveis", async () => {
  const app = await read("../js/app.js");
  const html = await read("../index.html");
  assert.match(app, /role="group" aria-labelledby="registration-documents-title-\$\{athlete\}"/);
  assert.match(app, /label for="\$\{inputId\}"/);
  assert.match(app, /id="\$\{inputId\}" type="file"[\s\S]*?aria-describedby="\$\{helpId\}"/);
  assert.match(app, /id="\$\{helpId\}" class="registration-document-help"/);
  assert.match(app, /Arquivo obrigatório\. PDF, JPG, PNG ou WEBP — até 5 MB\./);
  assert.match(html, /id="registrationDocuments" class="registration-documents" aria-live="polite" aria-relevant="additions text" hidden/);
  assert.match(app, /el\.required = dupla && reservado/);
  assert.match(app, /el\.disabled = !dupla \|\| !reservado/);
});

test("trocar categoria remove mensagens e estados de erro anteriores", async () => {
  const app = await read("../js/app.js");
  assert.match(app, /function handleCategoryChange\(id\) \{[\s\S]*?limparErrosValidacao\(\);[\s\S]*?\$\("step1Error"\)\.textContent = ""/);
  assert.match(app, /function limparErrosValidacao\(\) \{[\s\S]*?querySelectorAll\("#step1 \.is-invalid"\)\.forEach\(limparErroCampo\)/);
});

test("instruções do Atleta 2 são associadas ao grupo de identificação", async () => {
  const html = await read("../index.html");
  assert.match(html, /id="athlete2Fieldset" aria-describedby="athlete2Hint"/);
  assert.match(html, /id="athlete2Hint" class="pair-athlete-hint hidden"/);
  assert.match(html, /<label for="a2Nome">Nome Completo \*<\/label>/);
  assert.match(html, /<label for="a2Cpf">CPF \*<\/label>/);
  for (const label of ["a2Nascimento", "a2Sexo", "a2Telefone", "a2Email", "a2Estado", "a2Cidade", "a2Pcd"]) {
    assert.match(html, new RegExp(`<label for="${label}">[^<]*<\\/label>`));
    assert.doesNotMatch(html, new RegExp(`<label for="${label}">[^<]*\\*</label>`));
  }
});

test("erros de consentimento permanecem associados até as duas confirmações serem marcadas", async () => {
  const html = await read("../index.html");
  const app = await read("../js/app.js");
  assert.match(html, /id="reviewContent" role="region" aria-label="Resumo da inscrição" aria-live="polite" aria-atomic="true"/);
  assert.match(html, /id="acceptTerms" aria-describedby="step2Error"/);
  assert.match(html, /id="acceptPrivacyPolicy" aria-describedby="step2Error"/);
  assert.match(app, /let consentValidationAttempted=false/);
  assert.match(app, /if \(terms\.checked\) terms\.removeAttribute\("aria-invalid"\);[\s\S]*?terms\.setAttribute\("aria-invalid","true"\)/);
  assert.match(app, /if \(privacy\.checked\) privacy\.removeAttribute\("aria-invalid"\);[\s\S]*?privacy\.setAttribute\("aria-invalid","true"\)/);
  assert.match(app, /if \(!terms\.checked\)[\s\S]*?Regulamento Oficial/);
  assert.match(app, /else if \(!privacy\.checked\)[\s\S]*?Política de Privacidade/);
  assert.match(app, /consentValidationAttempted=true/);
});

test("envio e escolha de pagamento expõem estados de processamento acessíveis", async () => {
  const html = await read("../index.html");
  const app = await read("../js/app.js");
  assert.match(html, /id="registrationForm" novalidate aria-busy="false"/);
  assert.match(html, /id="paymentSummary" role="region" aria-label="Resumo do pagamento" aria-live="polite" aria-atomic="true"/);
  assert.match(html, /id="paymentActionsArea" aria-live="polite" aria-busy="false"/);
  assert.match(app, /\$\("registrationForm"\)\.setAttribute\("aria-busy","true"\)/);
  assert.match(app, /\$\("registrationForm"\)\.setAttribute\("aria-busy","false"\)/);
  assert.match(app, /area\.setAttribute\("aria-busy","true"\)/);
  assert.match(app, /area\.setAttribute\("aria-busy","false"\)/);
  assert.match(app, /feedback\.setAttribute\("role","status"\)/);
  assert.match(app, /feedback\.setAttribute\("role","alert"\)/);
});


test("cadastro do Atleta 2 anuncia carregamento de estados e cidades", async () => {
  const app = await read("../js/app.js");
  assert.match(app, /id="pairStateStatus"[^>]*role="status" aria-live="polite"/);
  assert.match(app, /id="pairCityStatus"[^>]*role="status" aria-live="polite"/);
  assert.match(app, /Lista de estados disponível\. Selecione o estado\./);
  assert.match(app, /Carregando cidades de /);
  assert.match(app, /cidades\.length\+" cidades carregadas\. Selecione a cidade\."/);
  assert.match(app, /Não foi possível carregar as cidades\. Tente selecionar o estado novamente\./);
});

test("formulário de conclusão do Atleta 2 possui nome e descrição acessíveis", async () => {
  const app = await read("../js/app.js");
  assert.ok(app.includes('id="completePairAthleteForm" class="pair-completion-form" aria-labelledby="pairCompletionTitle" aria-describedby="pairCompletionDescription"'));
  assert.ok(app.includes('<h4 id="pairCompletionTitle" class="lookup-section-title">Complete seu cadastro — Atleta 2</h4>'));
  assert.ok(app.includes('<p id="pairCompletionDescription">O Atleta 1 já realizou o cadastro inicial.'));
  assert.ok(app.includes('<label class="field"><span>PCD *</span><select name="pcd" required>'));
});


test("resumo de erro da conclusão do Atleta 2 pode receber foco", async () => {
  const app = await read("../js/app.js");
  assert.ok(app.includes('<div class="form-error" id="pairCompletionError" role="alert" tabindex="-1"></div>'));
});


test("chat anuncia o estado de envio enquanto aguarda a resposta", async () => {
  const assistant = await read("../js/assistant.js");
  assert.match(assistant, /form\.setAttribute\("aria-busy", "true"\)/);
  assert.match(assistant, /form\.setAttribute\("aria-busy", "false"\)/);
  assert.match(assistant, /role="log" aria-live="polite"/);
});


test("mapa do percurso anuncia o carregamento dos dados GPX", async () => {
  const html = await read("../percurso.html");
  const route = await read("../js/percurso.js");
  assert.match(html, /id="routeMap" role="region" tabindex="0" aria-busy="true"/);
  assert.match(route, /const routeMap = \$\("routeMap"\);[\s\S]*?routeMap\.setAttribute\("aria-busy", "true"\)/);
  assert.match(route, /renderMap\(segments\);[\s\S]*?routeMap\.setAttribute\("aria-busy", "false"\)/);
  assert.match(route, /showError\(error\.message[\s\S]*?routeMap\.setAttribute\("aria-busy", "false"\)/);
});


test("botão de nova consulta na confirmação tem alvo de toque confortável", async () => {
  const css = await read("../css/payment.css");
  assert.match(css, /#paymentRetryButton \{[\s\S]*?width: 100%;[\s\S]*?min-height: 48px;/);
  assert.match(css, /#paymentRetryButton\[hidden\] \{\s*display: none;/);
});

test("confirmação oculta nova tentativa quando o evento não pode ser identificado", async () => {
  const payment = await read("../js/payment.js");
  assert.ok(payment.includes('retryButton.hidden = true;'));
  assert.ok(payment.includes('Não foi possível identificar o evento desta inscrição.'));
});

test("confirmação anuncia detalhes da inscrição e carregamento do pagamento", async () => {
  const html = await read("../pagamento.html");
  const payment = await read("../js/payment.js");
  assert.match(html, /id="paymentDetails" class="payment-details" role="region" aria-label="Detalhes da inscrição" aria-live="polite" aria-atomic="true" aria-busy="false" hidden/);
  assert.match(payment, /details\.setAttribute\("aria-busy", "true"\)/);
  assert.match(payment, /details\.setAttribute\("aria-busy", "false"\)/);
  assert.match(payment, /details\.hidden = false;[\s\S]*?details\.setAttribute\("aria-busy", "false"\)/);
});


test("erros da consulta de pagamento são anunciados com prioridade assertiva", async () => {
  const payment = await read("../js/payment.js");
  assert.match(payment, /const isError = type === "is-error"/);
  assert.match(payment, /feedback\.setAttribute\("role", isError \? "alert" : "status"\)/);
  assert.match(payment, /feedback\.setAttribute\("aria-live", isError \? "assertive" : "polite"\)/);
  assert.match(payment, /feedback\.setAttribute\("aria-atomic", "true"\)/);
});

test("nova consulta de pagamento preserva o foco no botão e anuncia processamento", async () => {
  const payment = await read("../js/payment.js");
  assert.match(payment, /const retryWasVisible = !retryButton\.hidden/);
  assert.match(payment, /if \(retryWasVisible\) \{[\s\S]*?retryButton\.textContent = "CONSULTANDO\.\.\."/);
  assert.match(payment, /retryButton\.setAttribute\("aria-busy", "true"\)/);
  assert.match(payment, /retryButton\.textContent = "CONSULTAR NOVAMENTE"/);
  assert.match(payment, /retryButton\.removeAttribute\("aria-busy"\)/);
});


test("consulta concluída transfere o foco antes de ocultar o botão de nova tentativa", async () => {
  const payment = await read("../js/payment.js");
  assert.match(payment, /function finishWithoutRetry\(retryWasVisible\) \{[\s\S]*?retryButton\.hidden = true;[\s\S]*?if \(retryWasVisible\) \{[\s\S]*?feedback\.setAttribute\("tabindex", "-1"\);[\s\S]*?feedback\.focus\(\);/);
  assert.equal((payment.match(/finishWithoutRetry\(retryWasVisible\);/g) || []).length, 3);
  assert.doesNotMatch(payment, /retryButton\.remove\(\)/);
});


test("resumo de pagamento distingue o atleta consultado do total da dupla", async () => {
  const payment = await read("../js/payment.js");
  assert.match(payment, /<strong>Pagamento deste atleta<\/strong>/);
  assert.match(payment, /<strong>Pagamento total da dupla<\/strong>/);
  assert.match(payment, /<strong>Cadastro da dupla<\/strong>/);
  assert.match(payment, /escapeHTML\(paidIndividual \? "PAGO" : "PENDENTE"\)/);
  assert.match(payment, /escapeHTML\(paidPair \? "PAGO" : "PENDENTE"\)/);
  assert.match(payment, /escapeHTML\(confirmedPair \? "CONFIRMADO" : "PENDENTE"\)/);
});

test("detalhes da confirmação permitem quebra de textos longos em telas estreitas", async () => {
  const css = await read("../css/payment.css");
  assert.match(css, /\.payment-athlete span \{[\s\S]*?white-space: normal;[\s\S]*?overflow-wrap: anywhere;/);
});


test("chat associa o aviso de privacidade ao campo de mensagem", async () => {
  const html = await read("../assistente.html");
  const assistant = await read("../js/assistant.js");
  assert.match(html, /data-assistant-input[^>]*aria-describedby="assistantPrivacyNote"/);
  assert.match(html, /id="assistantPrivacyNote"/);
  assert.match(html, /data-assistant-form aria-busy="false"/);
  assert.match(assistant, /data-assistant-input[^>]*aria-describedby="assistantPrivacyHint"/);
  assert.match(assistant, /id="assistantPrivacyHint">Não informe dados pessoais\.<\/span>/);
  assert.match(assistant, /data-assistant-form aria-busy="false"/);
});


test("prévia do avatar anuncia quando a foto está carregada e relaciona o controle de zoom", async () => {
  const html = await read("../avatar.html");
  const script = await read("../js/avatar.js");
  assert.match(html, /id="avatarZoom" type="range" aria-controls="avatarCanvas"/);
  assert.match(html, /id="btnCreateAvatar" aria-controls="avatarPhoto"/);
  assert.match(script, /canvas\.setAttribute\("aria-label", photo[\s\S]*?foto carregada/);
  assert.match(script, /Prévia do avatar vazia/);
});

test("perfil de elevação usa a distância total mesmo quando faltam altitudes no fim do GPX", async () => {
  const script = await read("../js/percurso.js");
  assert.match(script, /function drawElevation\(totalDistanceKm\)/);
  assert.match(script, /const sampledDistance = elevationSamples\[elevationSamples\.length - 1\]\.distanceKm/);
  assert.match(script, /Number\(totalDistanceKm\) \|\| sampledDistance/);
  assert.match(script, /Há dados de altitude registrados até/);
  assert.match(script, /drawElevation\(stats\.distanceKm\)/);
});

test("mapa e gráfico identificam o percurso e anunciam os valores do perfil", async () => {
  const script = await read("../js/percurso.js");
  assert.match(script, /Mapa interativo do percurso " \+ \(route\.nome/);
  assert.match(script, /canvas\.setAttribute\("aria-label", "Gráfico do perfil de elevação: mínimo de "/);
  assert.match(script, /distância de " \+ formatNumber\(maxDistance, 2\)/);
});


test("controle de zoom do avatar anuncia percentual e possui instrução associada", async () => {
  const html = await read("../avatar.html");
  const script = await read("../js/avatar.js");
  assert.match(html, /id="avatarZoom"[^>]*aria-describedby="avatarZoomHelp"[^>]*aria-valuetext="100% de zoom"/);
  assert.match(html, /id="avatarZoomHelp">Ajuste entre 50% e 150%/);
  assert.match(script, /function updateZoomValue\(\)/);
  assert.match(script, /setAttribute\("aria-valuetext", percent \+ "% de zoom"\)/);
  assert.match(script, /zoom=Number\(zoomInput\.value\);updateZoomValue\(\);/);
});


test("contagem regressiva não interrompe leitores de tela a cada segundo", async () => {
  const html = await read("../index.html");
  assert.match(html, /id="registrationCountdown"/);
  assert.doesNotMatch(html, /id="registrationCountdown"[^>]*aria-live=/);
});


test("campos pessoais oferecem tokens de preenchimento automático adequados", async () => {
  const html = await read("../index.html");
  const app = await read("../js/app.js");
  for (const token of [
    'autocomplete="name"',
    'autocomplete="bday"',
    'autocomplete="tel"',
    'autocomplete="email"',
    'autocomplete="address-level1"',
    'autocomplete="address-level2"',
    'autocomplete="section-atleta2 name"',
    'autocomplete="section-atleta2 bday"',
    'autocomplete="section-atleta2 tel"',
    'autocomplete="section-atleta2 email"',
    'autocomplete="section-atleta2 address-level1"',
    'autocomplete="section-atleta2 address-level2"'
  ]) assert.ok(html.includes(token), `Token ausente no formulário: ${token}`);
  for (const token of ['autocomplete="name"', 'autocomplete="bday"', 'autocomplete="tel"', 'autocomplete="email"', 'autocomplete="address-level1"', 'autocomplete="address-level2"']) {
    assert.ok(app.includes(token), `Token ausente na conclusão da dupla: ${token}`);
  }
});

test("modal do regulamento identifica o diálogo e mantém o foco acessível", async () => {
  const html = await read("../index.html");
  const app = await read("../js/app.js");
  assert.match(html, /id="regModal"[^>]*role="dialog" aria-modal="true" aria-labelledby="modalTitle"/);
  assert.match(html, /id="modalTitle">Regulamento Oficial/);
  assert.match(app, /modal\.setAttribute\("aria-hidden","false"\)/);
  assert.match(app, /modalClose\.focus\(\)/);
  assert.match(app, /event\.key==="Escape"[\s\S]*?closeRegModal\(\)/);
  assert.match(app, /event\.shiftKey && \(document\.activeElement===first \|\| !modal\.contains\(document\.activeElement\)\)/);
  assert.match(app, /modalOpener\.focus\(\)/);
});

test("opções de pagamento da dupla são identificadas como um grupo", async () => {
  const app = await read("../js/app.js");
  assert.match(app, /class="pair-payment-options" role="group" aria-label="Opções de pagamento da dupla"/);
  assert.match(app, /class="lookup-payment-box lookup-payment-options" role="group" aria-label="Opções de pagamento da dupla"/);
  assert.match(app, /data-payment-option="INTEGRAL"/);
  assert.match(app, /data-payment-option="PARTE"/);
});


test("navegação mobile mantém alvos de toque, rolagem e foco visível", async () => {
  const css = await read("../css/styles.css");
  assert.match(css, /@media \(max-width: 680px\)[\s\S]*?\.menu-toggle[\s\S]*?width: 44px;[\s\S]*?height: 44px;/);
  assert.match(css, /\.nav-links \{[\s\S]*?max-height: calc\(100dvh - 68px\);[\s\S]*?overflow-y: auto;/);
  assert.match(css, /\.nav-links a:not\(\.btn\) \{[\s\S]*?min-height: 48px;/);
  assert.match(css, /\.nav-links \.btn \{[\s\S]*?min-height: 50px;/);
  assert.match(css, /\.menu-toggle:focus-visible,[\s\S]*?\.nav-links a:focus-visible \{[\s\S]*?outline: 2px solid var\(--accent\);/);
  assert.match(css, /:where\(a, button, input, select, textarea, iframe, \[tabindex\]\):focus-visible \{[\s\S]*?outline: 3px solid #d7ff83;/);
});


test("paleta principal mantém contraste mínimo para textos sobre fundos escuros", async () => {
  const css = await read("../css/styles.css");
  const paletteStart = css.indexOf("/* Identidade visual Itaitinga MTB Race */");
  const root = css.slice(paletteStart).match(/:root\s*\{[^}]*--bg-primary:\s*(#[0-9a-f]{6})[^}]*--bg-card:\s*(#[0-9a-f]{6})[^}]*--text-primary:\s*(#[0-9a-f]{6})[^}]*--text-secondary:\s*(#[0-9a-f]{6})[^}]*--text-muted:\s*(#[0-9a-f]{6})[^}]*--accent:\s*(#[0-9a-f]{6})/i);
  assert.ok(root, "Tokens principais de cor não encontrados");
  const [, bgPrimary, bgCard, ...foregrounds] = root;
  const hexToLuminance = hex => {
    const channels = hex.slice(1).match(/../g).map(value => parseInt(value, 16) / 255);
    const linear = channels.map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
    return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
  };
  const ratio = (a, b) => {
    const values = [hexToLuminance(a), hexToLuminance(b)].sort((x, y) => y - x);
    return (values[0] + 0.05) / (values[1] + 0.05);
  };
  for (const foreground of foregrounds) {
    for (const background of [bgPrimary, bgCard]) {
      assert.ok(ratio(foreground, background) >= 4.5,
        `Contraste insuficiente: ${foreground} sobre ${background}`);
    }
  }
});


test("rolagens do portal respeitam a preferência por movimento reduzido", async () => {
  const app = await read("../js/app.js");
  assert.match(app, /const scrollBehavior = \(\) => window\.matchMedia\("\(prefers-reduced-motion: reduce\)"\)\.matches \? "auto" : "smooth"/);
  assert.match(app, /scrollIntoView\(\{behavior:scrollBehavior\(\)/);
  assert.match(app, /scrollTo\(\{top:Math\.max\(0,top\),behavior:scrollBehavior\(\)\}\)/);
  assert.doesNotMatch(app, /behavior:"smooth"/);
});


test("ajustes do avatar anunciam direção e posição para leitores de tela", async () => {
  const html = await read("../avatar.html");
  const script = await read("../js/avatar.js");
  assert.match(html, /id="avatarMessage"[^>]*role="status" aria-live="polite" aria-atomic="true"/);
  assert.match(script, /const direction = \{ ArrowLeft: "para a esquerda", ArrowRight: "para a direita", ArrowUp: "para cima", ArrowDown: "para baixo" \}\[event\.key\]/);
  assert.match(script, /Posição atual: horizontal " \+ Math\.round\(offsetX\) \+ " pixels e vertical " \+ Math\.round\(offsetY\)/);
  assert.doesNotMatch(script, /Enquadramento ajustado pelo teclado\. Use as setas/);
});


test("controles do assistente mantêm alvos de toque confortáveis em celulares", async () => {
  const css = await read("../css/styles.css");
  assert.match(css, /\.assistant-widget-close \{[^}]*width: 44px; height: 44px;/);
  assert.match(css, /\.assistant-form button \{ min-height: 44px;/);
  assert.match(css, /\.assistant-widget-foot a \{ display: inline-flex; align-items: center; min-height: 44px;/);
  assert.match(css, /@media \(max-width: 680px\) \{\s*\.assistant-widget-backdrop \{ padding: 12px; \}\s*\.assistant-widget \{ height: min\(620px, calc\(100dvh - 24px\)\); \}/);
});


test("campos de formulário usam fonte de 16px no celular para evitar zoom automático", async () => {
  const css = await read("../css/styles.css");
  assert.match(css, /@media \(max-width: 680px\) \{\s*\.field input,\s*\.field select,\s*\.lookup-form input,\s*\.lookup-form select,\s*\.lookup-form textarea \{\s*font-size: 16px;/);
});


test("instruções e avisos dos documentos usam cor de texto com contraste adequado", async () => {
  const css = await read("../css/styles.css");
  assert.match(css, /\.registration-document-help\s*\{[^}]*color:\s*var\(--text-secondary, #a1a1aa\)/);
});

test("mensagens de erro dos campos têm tamanho e espaçamento legíveis", async () => {
  const css = await read("../css/styles.css");
  assert.match(css, /\.field-error-message \{[^}]*margin-top: \.25rem;[^}]*font-size: \.9rem;[^}]*line-height: 1\.5;/);
});

test("leitura de documentos informa quando o navegador cancela a operação", async () => {
  const app = await read("../js/app.js");
  assert.match(app, /reader\.onabort = \(\) => reject\(new Error\("A leitura de um dos documentos foi cancelada\. Selecione o arquivo novamente\."\)\)/);
});

test("seleção da forma de pagamento da dupla move o foco para o checkout gerado", async () => {
  const app = await read("../js/app.js");
  const successBlock = app.slice(app.indexOf("Pagamento selecionado"), app.indexOf("catch(error)", app.indexOf("Pagamento selecionado")));
  assert.match(successBlock, /area\.querySelector\("a\.lookup-pay-button"\)\?\.focus\(\)/);
});


test("avatar anuncia carregamento e preserva foto anterior se a nova falhar", async () => {
  const avatar = await read("../js/avatar.js");
  const html = await read("../avatar.html");
  assert.match(avatar, /status\("Carregando a foto selecionada\.\.\."\)/);
  const changeHandler = avatar.slice(avatar.indexOf('photoInput.addEventListener("change"'), avatar.indexOf('["avatarName","avatarTeam","avatarCategory"]'));
  assert.match(changeHandler, /img\.onload=\(\)=>\{[\s\S]*?photo=img;[\s\S]*?zoom=1;/);
  assert.doesNotMatch(changeHandler.slice(0, changeHandler.indexOf("img.onload")), /photo=null|zoomInput\.disabled=true|downloadButton\.disabled=true/);
  assert.match(changeHandler, /img\.onerror=\(\)=>\{[\s\S]*?A foto anterior foi preservada\./);
  assert.match(html, /id="avatarMessage" class="avatar-message" role="status" aria-live="polite" aria-atomic="true"/);
});

test("leitura de documentos rejeita resultado vazio ou sem data URL", async () => {
  const app = await read("../js/app.js");
  assert.match(app, /typeof reader\.result === "string" \? reader\.result : ""/);
  assert.match(app, /!result\.startsWith\("data:"\) \|\| !base64/);
  assert.match(app, /Não foi possível preparar um dos documentos\. Selecione o arquivo novamente\./);
});


test("avatar ignora o resultado de uma foto antiga se outra seleção já começou", async () => {
  const avatar = await read("../js/avatar.js");
  assert.match(avatar, /const nextObjectUrl=URL\.createObjectURL\(file\);\s*objectUrl=nextObjectUrl;/);
  assert.match(avatar, /img\.onload=\(\)=>\{\s*if\(objectUrl!==nextObjectUrl\)return;\s*photo=img;/);
  assert.match(avatar, /img\.onerror=\(\)=>\{\s*if\(objectUrl!==nextObjectUrl\)return;\s*URL\.revokeObjectURL\(nextObjectUrl\);/);
  assert.match(avatar, /img\.src=nextObjectUrl;/);
});


test("campos estáticos das páginas têm nome acessível associado", async () => {
  const pages = ["../index.html", "../assistente.html", "../avatar.html"];
  for (const path of pages) {
    const html = await read(path);
    const controls = [...html.matchAll(/<(input|select|textarea)\b([^>]*)>/gi)];
    for (const match of controls) {
      const attrs = match[2];
      if (/\btype=["']hidden["']/i.test(attrs)) continue;
      const id = (attrs.match(/\bid=["']([^"']+)["']/i) || [])[1];
      const hasAriaName = /\baria-label=["'][^"']+["']/i.test(attrs) || /\baria-labelledby=["'][^"']+["']/i.test(attrs);
      const hasExplicitLabel = Boolean(id && (html.includes('for="'+id+'"') || html.includes("for='"+id+"'")));
      const openLabel = html.lastIndexOf("<label", match.index);
      const closeLabel = html.lastIndexOf("</label>", match.index);
      const hasWrappingLabel = openLabel > closeLabel && html.indexOf(">", openLabel) < match.index;
      assert.ok(hasAriaName || hasExplicitLabel || hasWrappingLabel, "Campo sem nome acessível em " + path + ": " + match[0]);
    }
  }
});

test("foco permanece visível em ambientes de alto contraste", async () => {
  const css = await read("../css/styles.css");
  assert.match(css, /@media\s*\(forced-colors:\s*active\)/);
  assert.match(css, /outline:\s*2px solid Highlight/);
  assert.match(css, /\.payment-lookup-form input:focus-visible/);
});

test("textos auxiliares da confirmação de pagamento mantêm contraste legível", async () => {
  const css = await read("../css/payment.css");
  assert.match(css, /\.protocol-box span\s*\{[^}]*color:\s*var\(--text-secondary\)/);
  assert.match(css, /\.payment-note\s*\{[^}]*color:\s*var\(--text-secondary\)/);
});

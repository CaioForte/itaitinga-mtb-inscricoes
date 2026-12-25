import { test, expect } from "@playwright/test";

const API = "https://itaitinga-mtb-api.itaitingamtbrace.workers.dev";
const cpfValido = "529.982.247-25";

async function mockApi(page, options = {}) {
  const registrations = [];
  await page.route(API + "/**", async route => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (path === "/public/event") {
      return route.fulfill({ json: { sucesso: true, dados: { evento: {
        ...(options.event || {
          event_date: "2027-11-21",
          start_date: "2020-01-01 00:00",
          registration_end_date: "2099-12-31 23:59"
        })
      } } } });
    }
    if (path === "/public/routes") {
      return route.fulfill({ json: { sucesso: true, dados: { percursos: [] } } });
    }
    if (path === "/public/categories") {
      const categories = options.categories || [{
        id: "categoria-teste",
        name: "Categoria Individual Teste",
        price: 120,
        isTeam: false,
        composition: "LIVRE",
        requiredDocuments: []
      }];
      return route.fulfill({ json: { sucesso: true, dados: { eventDate: options.event?.event_date || "2027-11-21", categorias: categories } } });
    }
    if (path === "/public/registration-check") {
      const cpfs = route.request().postDataJSON()?.cpfs || [];
      const resultados = cpfs.map(cpf => ({
        cpf,
        jaCadastrado: (options.registeredCpfs || []).includes(cpf)
      }));
      return route.fulfill({ json: { sucesso: true, dados: {
        jaCadastrado: resultados.some(item => item.jaCadastrado),
        resultados
      } } });
    }
    if (path === "/public/registration-lookup" && route.request().method() === "POST") {
      if (options.lookupData) {
        const dados = { ...options.lookupData };
        if (dados.dupla && dados.precisaCompletarCadastro && typeof dados.isAtleta2 !== "boolean") dados.isAtleta2 = true;
        if (dados.dupla && Array.isArray(dados.atletas)) {
          const sufixo = dados.isAtleta2 ? "-2" : "-1";
          const atletaAtual = dados.atletas.find(item => String(item.numeroInscricao || "").endsWith(sufixo));
          dados.atletas = atletaAtual ? [atletaAtual] : dados.atletas.slice(0, 1);
        }
        delete dados.atletaConsultadoId;
        return route.fulfill({ json: { sucesso: true, dados } });
      }
      return route.fulfill({ status: 404, json: { sucesso: false, mensagem: "Inscrição não encontrada." } });
    }
    if (path === "/public/registrations" && route.request().method() === "POST") {
      const payload = route.request().postDataJSON();
      registrations.push(payload);
      if (options.registrationNetworkError) return route.abort("failed");
      if (options.registrationFailure) {
        return route.fulfill({
          status: options.registrationFailure.status || 500,
          json: { sucesso: false, mensagem: options.registrationFailure.message || "Serviço temporariamente indisponível." }
        });
      }
      const responseData = options.registrationResponse || {
        numeroInscricao: "TESTE-0001",
        categoria: payload.categoria,
        valor: 120,
        statusInscricao: "PENDENTE",
        checkoutUrl: "https://checkout.infinitepay.io/teste-nao-real",
        orderNsu: "ORDER-TESTE-0001",
        atletas: payload.atletas
          ? payload.atletas.map((atleta, index) => ({ ...atleta, codigoAcesso: index === 0 ? "a".repeat(64) : "b".repeat(64) }))
          : [{ nome: payload.nome || "Atleta de Teste", cpf: payload.cpf, codigoAcesso: "a".repeat(64) }],
        dupla: Boolean(payload.atletas)
      };
      return route.fulfill({ json: { sucesso: true, dados: responseData } });
    }
    return route.fulfill({ status: 404, json: { sucesso: false, mensagem: "Endpoint não previsto no teste." } });
  });

  await page.route("https://servicodados.ibge.gov.br/**", async route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/estados")) {
      return route.fulfill({ json: [{ sigla: "CE", nome: "Ceará" }] });
    }
    if (url.pathname.endsWith("/municipios")) {
      return route.fulfill({ json: [{ nome: "Itaitinga" }] });
    }
    return route.fulfill({ status: 404, body: "" });
  });

  await page.route("https://fonts.googleapis.com/**", route => route.abort());
  await page.route("https://fonts.gstatic.com/**", route => route.abort());
  return registrations;
}

async function preencherDadosDemograficosAtleta1(page, nascimento = "1990-05-15", sexo = "Masculino") {
  await page.locator("#a1Nascimento").fill(nascimento);
  await page.locator("#a1Sexo").selectOption(sexo);
}

async function preencherAtletaIndividual(page, categoryId = "categoria-teste") {
  await preencherDadosDemograficosAtleta1(page);
  await expect(page.locator(`#categorySelect option[value="${categoryId}"]`)).toHaveCount(1);
  await expect(page.locator("#categorySelect")).toBeEnabled();
  await page.locator("#categorySelect").selectOption(categoryId);
  await page.locator("#a1Nome").fill("Atleta Teste Automatizado");
  await page.locator("#a1Cpf").fill(cpfValido);
  await page.locator("#a1Telefone").fill("(85) 99999-1111");
  await page.locator("#a1Email").fill("teste@example.com");
  await page.locator("#a1Estado").selectOption("CE");
  await expect(page.locator("#a1Cidade")).toBeEnabled();
  await page.locator("#a1Cidade").selectOption("Itaitinga");
}

test("mantém o erro de consentimento até regulamento e privacidade serem aceitos", async ({ page }) => {
  await mockApi(page);
  await page.goto("/");
  await preencherAtletaIndividual(page);
  await page.locator("#btnToStep2").click();
  await expect(page.locator("#step2")).toHaveClass(/active/);

  await page.locator("#btnConfirmRegistration").click();
  await expect(page.locator("#step2Error")).toContainText("Você precisa concordar com o Regulamento Oficial.");
  await expect(page.locator("#acceptTerms")).toHaveAttribute("aria-invalid", "true");

  await page.locator("#acceptTerms").check();
  await expect(page.locator("#step2Error")).toContainText("Leia a Política de Privacidade");
  await expect(page.locator("#acceptTerms")).not.toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#acceptPrivacyPolicy")).toHaveAttribute("aria-invalid", "true");

  await page.locator("#acceptPrivacyPolicy").check();
  await expect(page.locator("#step2Error")).toBeEmpty();
  await expect(page.locator("#acceptTerms")).not.toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#acceptPrivacyPolicy")).not.toHaveAttribute("aria-invalid", "true");
});

test("layout mobile mantém navegação funcional e sem rolagem horizontal", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockApi(page);
  await page.goto("/");

  await expect(page.locator("#menuToggle")).toBeVisible();
  await expect(page.locator("#menuToggle")).toHaveAttribute("aria-expanded", "false");
  await page.locator("#menuToggle").click();
  await expect(page.locator("#menuToggle")).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator("#navLinks a[href='#consulta']")).toBeVisible();

  const widths = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    document: document.documentElement.scrollWidth
  }));
  expect(widths.document).toBeLessThanOrEqual(widths.viewport);

  await page.locator("#navLinks a[href='#consulta']").click();
  await expect(page.locator("#menuToggle")).toHaveAttribute("aria-expanded", "false");
});

test("layout desktop exibe navegação principal sem menu mobile", async ({ page }) => {
  await page.setViewportSize({ width: 1365, height: 900 });
  await mockApi(page);
  await page.goto("/");

  await expect(page.locator("#menuToggle")).toBeHidden();
  await expect(page.locator("#navLinks a[href='#consulta']")).toBeVisible();

  const widths = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    document: document.documentElement.scrollWidth
  }));
  expect(widths.document).toBeLessThanOrEqual(widths.viewport);
});

test("layout em celular estreito mantém formulário e consulta dentro da tela", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await mockApi(page);
  await page.goto("/");

  await expect(page.locator("#menuToggle")).toBeVisible();
  await page.locator("#menuToggle").click();
  await expect(page.locator("#navLinks a[href='#inscricao']")).toBeVisible();

  await page.locator("#inscricao").scrollIntoViewIfNeeded();
  await expect(page.locator(".form-card")).toBeVisible();
  await expect(page.locator("#categorySelect")).toBeVisible();

  const layout = await page.evaluate(() => {
    const selectors = [".form-card", ".stepper", "#categorySelect", "#lookupForm"];
    return selectors.map(selector => {
      const element = document.querySelector(selector);
      const rect = element.getBoundingClientRect();
      return { selector, left: rect.left, right: rect.right, visible: rect.width > 0 && rect.height > 0 };
    });
  });

  for (const element of layout) {
    expect(element.visible, element.selector + " deve estar visível").toBe(true);
    expect(element.left, element.selector + " não deve ultrapassar a margem esquerda").toBeGreaterThanOrEqual(0);
    expect(element.right, element.selector + " não deve ultrapassar a margem direita").toBeLessThanOrEqual(320);
  }

  const widths = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    document: document.documentElement.scrollWidth,
    offenders: [...document.querySelectorAll("body *")].map(element => {
      const rect = element.getBoundingClientRect();
      return { tag: element.tagName, id: element.id, className: typeof element.className === "string" ? element.className : "", right: Math.round(rect.right * 100) / 100, width: Math.round(rect.width * 100) / 100 };
    }).filter(item => item.width > 0 && item.right > document.documentElement.clientWidth + 0.5).sort((a,b) => b.right-a.right).slice(0,10)
  }));
  expect(widths.document, JSON.stringify(widths)).toBeLessThanOrEqual(widths.viewport);
});

test("exibe erro e mantém inscrição bloqueada quando a API de categorias retorna erro", async ({ page }) => {
  await mockApi(page);
  await page.route(API + "/public/categories**", route => route.fulfill({
    status: 503,
    json: { sucesso: false, mensagem: "Serviço temporariamente indisponível." }
  }));
  await page.goto("/");

  await expect(page.locator("#categoryLoadError")).toBeVisible();
  await expect(page.locator("#categorySelect")).toBeDisabled();
  await expect(page.locator("#categoryLoadError")).toContainText("Tentar novamente");
});

test("trata resposta inválida da API de categorias sem travar o formulário", async ({ page }) => {
  await mockApi(page);
  await page.route(API + "/public/categories**", route => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: "{ resposta inválida"
  }));
  await page.goto("/");

  await expect(page.locator("#categoryLoadError")).toBeVisible();
  await expect(page.locator("#categorySelect")).toBeDisabled();
  await expect(page.locator("#btnRetryCategories")).toBeEnabled();
});

test("informa falha ao enviar inscrição e não avança para pagamento", async ({ page }) => {
  const registrations = await mockApi(page, {
    registrationFailure: { status: 500, message: "Não foi possível concluir a inscrição agora." }
  });
  await page.goto("/");
  await preencherAtletaIndividual(page);
  await page.locator("#btnToStep2").click();
  await expect(page.locator("#step2")).toHaveClass(/active/);
  await page.locator("#acceptTerms").check();
   await page.locator("#acceptPrivacyPolicy").check();
  await page.locator("#btnConfirmRegistration").click();

  await expect(page.locator("#step2Error")).toContainText("Não foi possível concluir a inscrição agora.");
  await expect(page.locator("#step2")).toHaveClass(/active/);
  await expect(page.locator("#step3")).not.toHaveClass(/active/);
  await expect(page.locator("#btnConfirmRegistration")).toBeEnabled();
  expect(registrations).toHaveLength(1);
});

test("ignora cliques repetidos durante o envio e cria apenas uma inscrição", async ({ page }) => {
  const registrations = await mockApi(page);
  await page.goto("/");
  await preencherAtletaIndividual(page);
  await page.locator("#btnToStep2").click();
  await expect(page.locator("#step2")).toHaveClass(/active/);
  await page.locator("#acceptTerms").check();
   await page.locator("#acceptPrivacyPolicy").check();

  await page.locator("#btnConfirmRegistration").evaluate(button => {
    button.click();
    button.click();
  });

  await expect(page.locator("#step3")).toHaveClass(/active/);
  expect(registrations).toHaveLength(1);
});

test("trata indisponibilidade de rede no envio e permite tentar novamente", async ({ page }) => {
  const registrations = await mockApi(page, { registrationNetworkError: true });
  await page.goto("/");
  await preencherAtletaIndividual(page);
  await page.locator("#btnToStep2").click();
  await expect(page.locator("#step2")).toHaveClass(/active/);
  await page.locator("#acceptTerms").check();
   await page.locator("#acceptPrivacyPolicy").check();
  await page.locator("#btnConfirmRegistration").click();

  await expect(page.locator("#step2Error")).not.toBeEmpty();
  await expect(page.locator("#step3")).not.toHaveClass(/active/);
  await expect(page.locator("#btnConfirmRegistration")).toBeEnabled();
  expect(registrations).toHaveLength(1);
});

test("cards exibem todas as categorias, mas o seletor exige nascimento e sexo", async ({ page }) => {
  await mockApi(page, { categories: [
    { id: "categoria-teste", name: "Categoria Teste", price: 120, isTeam: false, composition: "LIVRE", minAge: 18, maxAge: 35, requiredDocuments: [] },
    { id: "categoria-incompativel", name: "Categoria Incompatível", price: 130, isTeam: false, composition: "LIVRE", minAge: 40, maxAge: 50, requiredDocuments: [] }
  ] });
  await page.goto("/");
  await expect(page.locator("#categorySelect")).toBeDisabled();
  await expect(page.locator("#categorySelect option[value='categoria-teste']")).toHaveCount(0);
  await expect(page.locator("#categoriesGrid")).toBeVisible();
  await expect(page.locator("#categoriesGrid")).toContainText("Categoria Teste");
  await expect(page.locator("#categoriesGrid")).toContainText("Categoria Incompatível");
  await expect(page.locator("#categoriesGrid")).toContainText("Idade mínima:");
  await expect(page.locator("#categoriesGrid")).toContainText("Idade máxima:");
  await expect(page.locator("#categoriesGrid button")).toHaveCount(0);
  await preencherDadosDemograficosAtleta1(page, "2000-05-15", "Masculino");
  await expect(page.locator("#categorySelect option[value='categoria-teste']")).toHaveCount(1);
  await expect(page.locator("#categorySelect option[value='categoria-incompativel']")).toHaveCount(0);
  await expect(page.locator("#categorySelect")).toBeEnabled();
  await expect(page.locator("#categoriesGrid")).toContainText("Categoria Incompatível");
  await expect(page.locator("#categoryLoadError")).toBeHidden();
  await expect(page.locator("#countdownHeading")).toContainText("INSCRIÇÕES");
});


test("filtra idade mínima e máxima usando a data do evento", async ({ page }) => {
  await mockApi(page, { categories: [
    { id: "idade-compativel", name: "Faixa compatível", price: 120, isTeam: false, composition: "LIVRE", minAge: 18, maxAge: 35, requiredDocuments: [] },
    { id: "idade-minima-alta", name: "Mínima acima da idade", price: 120, isTeam: false, composition: "LIVRE", minAge: 30, maxAge: 50, requiredDocuments: [] },
    { id: "idade-maxima-baixa", name: "Máxima abaixo da idade", price: 120, isTeam: false, composition: "LIVRE", maxAge: 25, requiredDocuments: [] }
  ] });
  await page.goto("/");
  await preencherDadosDemograficosAtleta1(page, "2000-01-01", "Masculino");
  await expect(page.locator('#categorySelect option[value="idade-compativel"]')).toHaveCount(1);
  await expect(page.locator('#categorySelect option[value="idade-minima-alta"]')).toHaveCount(0);
  await expect(page.locator('#categorySelect option[value="idade-maxima-baixa"]')).toHaveCount(0);
  await expect(page.locator("#categoriesGrid")).toContainText("Faixa compatível");
  await expect(page.locator("#categoriesGrid")).toContainText("Mínima acima da idade");
  await expect(page.locator("#categoriesGrid")).toContainText("Máxima abaixo da idade");
});

test("considera o aniversário exatamente na data do evento", async ({ page }) => {
  await mockApi(page, { categories: [{
    id: "maioridade-evento", name: "18 anos no evento", price: 120, isTeam: false,
    composition: "LIVRE", minAge: 18, requiredDocuments: []
  }] });
  await page.goto("/");
  await preencherDadosDemograficosAtleta1(page, "2009-11-22", "Masculino");
  await expect(page.locator('#categorySelect option[value="maioridade-evento"]')).toHaveCount(0);
  await preencherDadosDemograficosAtleta1(page, "2009-11-21", "Masculino");
  await expect(page.locator('#categorySelect option[value="maioridade-evento"]')).toHaveCount(1);
});
test("bloqueia inscrições antes da abertura configurada", async ({ page }) => {
  await mockApi(page, { event: {
    event_date: "2099-11-21",
    start_date: "2099-01-01 00:00",
    registration_end_date: "2099-12-31 23:59"
  }});
  await page.goto("/");
  await preencherDadosDemograficosAtleta1(page);
  await expect(page.locator("#categorySelect option[value='categoria-teste']")).toHaveCount(1);
  await expect(page.locator("#countdownHeading")).toContainText("INSCRIÇÕES COMEÇAM EM");
  await expect(page.locator("#categorySelect")).toBeDisabled();
  await expect(page.locator("#btnToStep2")).toBeDisabled();
  await expect(page.locator("#categoriesGrid")).toBeVisible();
  await expect(page.locator("#categoriesGrid button, #categoriesGrid [data-select-cat]")).toHaveCount(0);
});

test("bloqueia novas inscrições após o encerramento configurado", async ({ page }) => {
  await mockApi(page, { event: {
    event_date: "2027-11-21",
    start_date: "2020-01-01 00:00",
    registration_end_date: "2020-12-31 23:59"
  }});
  await page.goto("/");
  await preencherDadosDemograficosAtleta1(page);
  await expect(page.locator("#categorySelect option[value='categoria-teste']")).toHaveCount(1);
  await expect(page.locator("#countdownHeading")).toContainText("INSCRIÇÕES ENCERRADAS");
  await expect(page.locator("#categorySelect")).toBeDisabled();
  await expect(page.locator("#btnToStep2")).toBeDisabled();
  await expect(page.locator("#categoriesGrid")).toBeVisible();
  await expect(page.locator("#categoriesGrid button, #categoriesGrid [data-select-cat]")).toHaveCount(0);
});

test("formulário impede avançar sem categoria e dados obrigatórios", async ({ page }) => {
  await mockApi(page);
  await page.goto("/");
  await page.locator("#btnToStep2").click();
  await expect(page.locator("#step1Error")).toContainText("Selecione uma categoria");
  await expect(page.locator("#step2")).not.toHaveClass(/active/);
});

test("impede avançar quando o CPF do atleta é inválido", async ({ page }) => {
  const registrations = await mockApi(page);
  await page.goto("/");
  await preencherAtletaIndividual(page);
  await page.locator("#a1Cpf").fill("111.111.111-11");

  await page.locator("#btnToStep2").click();

  await expect(page.locator("#step1Error")).toContainText("CPF do atleta 1 é inválido");
  await expect(page.locator("#step2")).not.toHaveClass(/active/);
  expect(registrations).toHaveLength(0);
});

test("exige aceite do regulamento antes de confirmar a inscrição", async ({ page }) => {
  const registrations = await mockApi(page);
  await page.goto("/");
  await preencherAtletaIndividual(page);
  await page.locator("#btnToStep2").click();
  await expect(page.locator("#step2")).toHaveClass(/active/);

  await page.locator("#btnConfirmRegistration").click();

  await expect(page.locator("#step2Error")).toContainText("Você precisa concordar com o Regulamento Oficial");
  await expect(page.locator("#step3")).not.toHaveClass(/active/);
  expect(registrations).toHaveLength(0);
});

test("inscrição individual percorre revisão e confirmação com API simulada", async ({ page }) => {
  const registrations = await mockApi(page);
  await page.goto("/");
  await preencherAtletaIndividual(page);

  await page.locator("#btnToStep2").click();
  await expect(page.locator("#step2")).toHaveClass(/active/);
  await expect(page.locator("#reviewContent")).toContainText("Atleta Teste Automatizado");

  await page.locator("#acceptTerms").check();
   await page.locator("#acceptPrivacyPolicy").check();
  await page.locator("#btnConfirmRegistration").click();

  await expect(page.locator("#step3")).toHaveClass(/active/);
  await expect(page.locator("#regProtocol")).toHaveText("TESTE-0001");
  await expect(page.locator("#paymentSummary")).toContainText("R$ 120,00");
  await expect(page.locator("#btnProceedInfinitePay")).toBeVisible();

  expect(registrations).toHaveLength(1);
  expect(registrations[0].evento).toBe("MTB2026");
  expect(registrations[0].nome).toBe("Atleta Teste Automatizado");
  expect(registrations[0].cpf.replace(/\D/g, "")).toBe("52998224725");
});


test("bloqueia checkout individual que não utiliza HTTPS", async ({ page }) => {
  await mockApi(page, {
    registrationResponse: {
      numeroInscricao: "TESTE-CHECKOUT-HTTP",
      categoria: "Categoria Individual Teste",
      valor: 120,
      statusInscricao: "PENDENTE",
      checkoutUrl: "http://checkout.infinitepay.io/pagamento-inseguro",
      orderNsu: "ORDER-CHECKOUT-HTTP",
      atletas: [{ nome: "Atleta Teste Automatizado" }],
      dupla: false
    }
  });
  await page.goto("/");
  await preencherAtletaIndividual(page);

  await page.locator("#btnToStep2").click();
  await expect(page.locator("#step2")).toHaveClass(/active/);
  await page.locator("#acceptTerms").check();
   await page.locator("#acceptPrivacyPolicy").check();
  await page.locator("#btnConfirmRegistration").click();

  await expect(page.locator("#step3")).toHaveClass(/active/);
  await expect(page.locator("#paymentActionsArea")).toContainText("checkout ainda não está disponível");
  await expect(page.locator("#btnProceedInfinitePay")).toHaveCount(0);
});


test("permite tentar novamente a inscrição individual após falha temporária da API", async ({ page }) => {
  await mockApi(page);
  let attempts = 0;
  await page.route(API + "/public/registrations", async route => {
    attempts++;
    if (attempts === 1) {
      return route.fulfill({
        status: 503,
        json: { sucesso: false, mensagem: "Serviço temporariamente indisponível." }
      });
    }
    return route.fulfill({ json: { sucesso: true, dados: {
      numeroInscricao: "TESTE-RETRY-0001",
      categoria: "Categoria Individual Teste",
      valor: 120,
      statusInscricao: "PENDENTE",
      checkoutUrl: "https://checkout.infinitepay.io/teste-retry",
      orderNsu: "ORDER-RETRY-0001",
      atletas: [{ nome: "Atleta Teste Automatizado" }]
    } } });
  });

  await page.goto("/");
  await preencherAtletaIndividual(page);
  await page.locator("#btnToStep2").click();
  await expect(page.locator("#step2")).toHaveClass(/active/);
  await page.locator("#acceptTerms").check();
   await page.locator("#acceptPrivacyPolicy").check();

  await page.locator("#btnConfirmRegistration").click();
  await expect(page.locator("#step2Error")).toContainText("Serviço temporariamente indisponível.");
  await expect(page.locator("#btnConfirmRegistration")).toBeEnabled();
  await expect(page.locator("#step3")).not.toHaveClass(/active/);

  await page.locator("#btnConfirmRegistration").click();
  await expect(page.locator("#step3")).toHaveClass(/active/);
  await expect(page.locator("#regProtocol")).toHaveText("TESTE-RETRY-0001");
  expect(attempts).toBe(2);
});


test("trata resposta JSON inválida no envio e mantém a opção de tentar novamente", async ({ page }) => {
  await mockApi(page);
  let attempts = 0;
  await page.route(API + "/public/registrations", async route => {
    attempts++;
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: "{ resposta inválida"
    });
  });

  await page.goto("/");
  await preencherAtletaIndividual(page);
  await page.locator("#btnToStep2").click();
  await expect(page.locator("#step2")).toHaveClass(/active/);
  await page.locator("#acceptTerms").check();
   await page.locator("#acceptPrivacyPolicy").check();
  await page.locator("#btnConfirmRegistration").click();

  await expect(page.locator("#step2Error")).toContainText("Não foi possível registrar a inscrição.");
  await expect(page.locator("#btnConfirmRegistration")).toBeEnabled();
  await expect(page.locator("#step3")).not.toHaveClass(/active/);
  expect(attempts).toBe(1);
});

test("inscrição em dupla valida os dois CPFs e envia os dois atletas", async ({ page }) => {
  const duoCategory = {
    id: "categoria-dupla-teste",
    name: "Dupla Teste",
    price: 240,
    isTeam: true,
    composition: "LIVRE",
    requiredDocuments: []
  };
  const registrations = await mockApi(page, {
    categories: [duoCategory],
    registrationResponse: {
      numeroInscricao: "TESTE-DUPLA-0001",
      categoria: "Dupla Teste",
      valor: 240,
      statusInscricao: "PENDENTE",
      checkoutUrl: "https://checkout.infinitepay.io/teste-dupla-nao-real",
      orderNsu: "ORDER-DUPLA-TESTE",
      atletas: [{ nome: "Atleta Responsável", cpf: cpfValido, codigoAcesso: "a".repeat(64) }, { nome: "Atleta Parceiro", codigoAcesso: "b".repeat(64) }],
      dupla: true
    }
  });
  await page.goto("/");
  await expect(page.locator("#a1Estado option[value=\"CE\"]")).toHaveCount(1);
  await preencherDadosDemograficosAtleta1(page);
  await page.locator("#categorySelect").selectOption("categoria-dupla-teste");
  await expect(page.locator("#athlete2Fieldset")).not.toHaveClass(/hidden/);
  await page.locator("#a1Nome").fill("Atleta Responsável");
  await page.locator("#a1Cpf").fill(cpfValido);
  await page.locator("#a1Telefone").fill("(85) 99999-1111");
  await page.locator("#a1Email").fill("responsavel@example.com");
  await page.locator("#a1Estado").selectOption("CE");
  await expect(page.locator("#a1Cidade")).toBeEnabled();
  await page.locator("#a1Cidade").selectOption("Itaitinga");
  await page.locator("#a2Nome").fill("Atleta Parceiro");
  await page.locator("#a2Cpf").fill("111.444.777-35");

  await page.locator("#btnToStep2").click();
  await expect(page.locator("#step2")).toHaveClass(/active/);
  await expect(page.locator("#reviewContent")).toContainText("Atleta Responsável");
  await expect(page.locator("#reviewContent")).toContainText("Atleta Parceiro");

  await page.locator("#acceptTerms").check();
   await page.locator("#acceptPrivacyPolicy").check();
  await page.locator("#btnConfirmRegistration").click();
  await expect(page.locator("#step3")).toHaveClass(/active/);
  expect(registrations).toHaveLength(1);
  expect(registrations[0].atletas).toHaveLength(2);
  expect(registrations[0].atletas[0].nome).toBe("Atleta Responsável");
  expect(registrations[0].atletas[1].nome).toBe("Atleta Parceiro");
  expect(registrations[0].atletas[1].cpf.replace(/\D/g, "")).toBe("11144477735");
});


async function concluirInscricaoDupla(page) {
  await page.goto("/");
  await preencherDadosDemograficosAtleta1(page);
  await expect(page.locator('#categorySelect option[value="categoria-dupla-pagamento"]')).toHaveCount(1);
  await expect(page.locator("#categorySelect")).toBeEnabled();
  await page.locator("#categorySelect").selectOption("categoria-dupla-pagamento");
  await expect(page.locator("#a2Nome")).toBeVisible();
  await page.locator("#a1Nome").fill("Atleta Responsável");
  await page.locator("#a1Cpf").fill(cpfValido);
  await page.locator("#a1Telefone").fill("(85) 99999-1111");
  await page.locator("#a1Email").fill("responsavel@example.com");
  await page.locator("#a1Estado").selectOption("CE");
  await expect(page.locator("#a1Cidade")).toBeEnabled();
  await page.locator("#a1Cidade").selectOption("Itaitinga");
  await page.locator("#a2Nome").fill("Atleta Parceiro");
  await page.locator("#a2Cpf").fill("111.444.777-35");
  await page.locator("#btnToStep2").click();
  await expect(page.locator("#step2")).toHaveClass(/active/);
  await page.locator("#acceptTerms").check();
   await page.locator("#acceptPrivacyPolicy").check();
  await page.locator("#btnConfirmRegistration").click();
  await expect(page.locator("#step3")).toHaveClass(/active/);
  await expect(page.locator('[data-payment-option="INTEGRAL"]')).toBeVisible();
  await expect(page.locator('[data-payment-option="PARTE"]')).toBeVisible();
}

const categoriaDuplaPagamento = {
  id: "categoria-dupla-pagamento",
  name: "Dupla Teste",
  price: 240,
  isTeam: true,
  composition: "LIVRE",
  requiredDocuments: []
};

test("pagamento integral da dupla gera checkout e informa o valor", async ({ page }) => {
  const registrations = await mockApi(page, {
    categories: [categoriaDuplaPagamento],
    registrationResponse: {
      id: 9876,
      numeroInscricao: "TESTE-DUPLA-PAGAMENTO",
      categoria: "Dupla Teste",
      valor: 240,
      statusInscricao: "PENDENTE",
      orderNsu: "ORDER-DUPLA-PAGAMENTO",
      atletas: [{ nome: "Atleta Responsável", cpf: cpfValido, codigoAcesso: "a".repeat(64) }, { nome: "Atleta Parceiro", codigoAcesso: "b".repeat(64) }],
      dupla: true
    }
  });
  const paymentRequests = [];
  await page.route(API + "/public/registration-payment-option", async route => {
    paymentRequests.push(route.request().postDataJSON());
    return route.fulfill({ json: { sucesso: true, dados: {
      checkoutUrl: "https://checkout.infinitepay.io/dupla-integral-teste",
      valor: 240
    } } });
  });
  await concluirInscricaoDupla(page);
  await page.locator('[data-payment-option="INTEGRAL"]').click();
  await expect(page.locator("#paymentActionsArea")).toContainText("Pagamento integral selecionado");
  await expect(page.locator("#btnProceedInfinitePay")).toContainText("Pagar a dupla integralmente");
  await expect(page.locator("#btnProceedInfinitePay")).toContainText("R$ 240,00");
  expect(registrations).toHaveLength(1);
  expect(paymentRequests).toHaveLength(1);
  expect(paymentRequests[0].opcao).toBe("INTEGRAL");
  expect(paymentRequests[0].cpf).toBeTruthy();
  expect(paymentRequests[0].codigoAcesso).toBe("a".repeat(64));
});

test("impede solicitações duplicadas no pagamento da dupla após o cadastro", async ({ page }) => {
  await mockApi(page, {
    categories: [categoriaDuplaPagamento],
    registrationResponse: {
      id: 9876,
      numeroInscricao: "TESTE-DUPLA-SEM-DUPLICIDADE",
      categoria: "Dupla Teste",
      valor: 240,
      statusInscricao: "PENDENTE",
      orderNsu: "ORDER-DUPLA-SEM-DUPLICIDADE",
      atletas: [{ nome: "Atleta Responsável", cpf: cpfValido, codigoAcesso: "a".repeat(64) }, { nome: "Atleta Parceiro", codigoAcesso: "b".repeat(64) }],
      dupla: true
    }
  });
  const paymentRequests = [];
  let releasePayment;
  const pendingPayment = new Promise(resolve => { releasePayment = resolve; });
  await page.route(API + "/public/registration-payment-option", async route => {
    paymentRequests.push(route.request().postDataJSON());
    await pendingPayment;
    return route.fulfill({ json: { sucesso: true, dados: {
      checkoutUrl: "https://checkout.infinitepay.io/dupla-sem-requisicao-duplicada",
      valor: 240
    } } });
  });

  await concluirInscricaoDupla(page);
  const integralButton = page.locator('[data-payment-option="INTEGRAL"]');
  await integralButton.click();
  await expect(page.locator("#paymentActionsArea")).toContainText("Gerando seu link de pagamento");
  await integralButton.dispatchEvent("click");
  await integralButton.dispatchEvent("click");
  expect(paymentRequests).toHaveLength(1);
  expect(paymentRequests[0].opcao).toBe("INTEGRAL");

  releasePayment();
  await expect(page.locator("#btnProceedInfinitePay")).toBeVisible();
  await expect(page.locator("#btnProceedInfinitePay")).toContainText("Pagar a dupla integralmente");
});

test("pagamento dividido da dupla permite tentar novamente após falha no checkout", async ({ page }) => {
  await mockApi(page, {
    categories: [categoriaDuplaPagamento],
    registrationResponse: {
      numeroInscricao: "TESTE-DUPLA-PARTE",
      categoria: "Dupla Teste",
      valor: 240,
      statusInscricao: "PENDENTE",
      orderNsu: "ORDER-DUPLA-PARTE",
      atletas: [{ nome: "Atleta Responsável", cpf: cpfValido, codigoAcesso: "a".repeat(64) }, { nome: "Atleta Parceiro", codigoAcesso: "b".repeat(64) }],
      dupla: true
    }
  });
  let attempts = 0;
  const paymentRequests = [];
  await page.route(API + "/public/registration-payment-option", async route => {
    attempts++;
    paymentRequests.push(route.request().postDataJSON());
    if (attempts === 1) {
      return route.fulfill({ status: 503, json: { sucesso: false, mensagem: "Checkout temporariamente indisponível." } });
    }
    return route.fulfill({ json: { sucesso: true, dados: {
      checkoutUrl: "https://checkout.infinitepay.io/dupla-parte-teste",
      valor: 120
    } } });
  });
  await concluirInscricaoDupla(page);
  await page.locator('[data-payment-option="PARTE"]').click();
  await expect(page.locator("#paymentActionsArea")).toContainText("Checkout temporariamente indisponível.");
  await expect(page.locator('[data-payment-option="PARTE"]')).toBeEnabled();
  await page.locator('[data-payment-option="PARTE"]').click();
  await expect(page.locator("#paymentActionsArea")).toContainText("Sua parte foi selecionada");
  await expect(page.locator("#btnProceedInfinitePay")).toContainText("Pagar minha parte");
  await expect(page.locator("#btnProceedInfinitePay")).toContainText("R$ 120,00");
  expect(paymentRequests).toHaveLength(2);
  expect(paymentRequests.every(request => request.opcao === "PARTE")).toBe(true);
});

test("bloqueia checkout externo retornado ao escolher pagamento da dupla", async ({ page }) => {
  await mockApi(page, {
    categories: [categoriaDuplaPagamento],
    registrationResponse: {
      numeroInscricao: "TESTE-DUPLA-CHECKOUT-INVALIDO",
      categoria: "Dupla Teste",
      valor: 240,
      statusInscricao: "PENDENTE",
      atletas: [{ nome: "Atleta Responsável", cpf: cpfValido, codigoAcesso: "a".repeat(64) }, { nome: "Atleta Parceiro", codigoAcesso: "b".repeat(64) }],
      dupla: true
    }
  });
  await page.route(API + "/public/registration-payment-option", async route => {
    return route.fulfill({ json: { sucesso: true, dados: {
      checkoutUrl: "https://checkout.infinitepay.io.evil.example/pagina-falsa",
      valor: 240
    } } });
  });

  await concluirInscricaoDupla(page);
  await page.locator('[data-payment-option="INTEGRAL"]').click();

  await expect(page.locator("#paymentActionsArea")).toContainText("link de pagamento inválido");
  await expect(page.locator('[data-payment-option="INTEGRAL"]')).toBeEnabled();
  await expect(page.locator('[data-payment-option="PARTE"]')).toBeEnabled();
  await expect(page.locator("#btnProceedInfinitePay")).toHaveCount(0);
});

test("impede inscrição em dupla quando os dois atletas informam o mesmo CPF", async ({ page }) => {
  const registrations = await mockApi(page, {
    categories: [{
      id: "categoria-dupla-cpf",
      name: "Dupla Teste",
      price: 240,
      isTeam: true,
      composition: "LIVRE",
      requiredDocuments: []
    }]
  });
  await page.goto("/");
  await preencherDadosDemograficosAtleta1(page);
  await expect(page.locator('#categorySelect option[value="categoria-dupla-cpf"]')).toHaveCount(1);
  await expect(page.locator("#categorySelect")).toBeEnabled();
  await page.locator("#categorySelect").selectOption("categoria-dupla-cpf");
  await page.locator("#a1Nome").fill("Atleta Responsável");
  await page.locator("#a1Cpf").fill(cpfValido);
  await page.locator("#a1Telefone").fill("(85) 99999-1111");
  await page.locator("#a1Email").fill("responsavel@example.com");
  await page.locator("#a1Estado").selectOption("CE");
  await expect(page.locator("#a1Cidade")).toBeEnabled();
  await page.locator("#a1Cidade").selectOption("Itaitinga");
  await page.locator("#a2Nome").fill("Atleta Parceiro");
  await page.locator("#a2Cpf").fill(cpfValido);

  await page.locator("#btnToStep2").click();

  await expect(page.locator("#step1Error")).toContainText("Os dois atletas precisam ter CPFs diferentes");
  await expect(page.locator("#step2")).not.toHaveClass(/active/);
  expect(registrations).toHaveLength(0);
});

test("oculta categorias cuja composição não corresponde ao sexo informado", async ({ page }) => {
  const registrations = await mockApi(page, {
    categories: [{
      id: "categoria-feminina",
      name: "Categoria Feminina",
      price: 120,
      isTeam: false,
      composition: "FEMININA",
      requiredDocuments: []
    }]
  });
  await page.goto("/");
  await preencherDadosDemograficosAtleta1(page, "1990-05-15", "Masculino");
  await expect(page.locator('#categorySelect option[value="categoria-feminina"]')).toHaveCount(0);
  await expect(page.locator("#categoriesGrid")).toContainText("Categoria Feminina");
  expect(registrations).toHaveLength(0);
});

test("consulta da dupla exibe somente os dados do atleta autenticado", async ({ page }) => {
  await mockApi(page, {
    lookupData: {
      categoria: "Dupla Teste",
      pagamento: "PENDENTE",
      statusInscricao: "PENDENTE",
      dupla: true,
      atletas: [
        { nome: "Atleta Responsável", numeroInscricao: "100-1", numeroPlaca: "501" },
        { nome: "Atleta Parceiro", numeroInscricao: "100-2", numeroPlaca: "502" }
      ],
      documentosObrigatorios: []
    }
  });
  await page.goto("/");
  await page.locator("#lookupInput").fill(cpfValido);
  await page.locator("#lookupAccessCode").evaluate((el, value) => { el.value = value; }, "a".repeat(64));
  await page.locator("#lookupForm button[type='submit']").click();
  await expect(page.locator("#lookupResult")).toContainText("Inscrição localizada");
  await expect(page.locator("#lookupResult")).toContainText("ATLETA RESPONSÁVEL");
  await expect(page.locator("#lookupResult")).not.toContainText("ATLETA PARCEIRO");
  await expect(page.locator("#lookupResult")).not.toContainText("100-2");
});

test("bloqueia checkout inválido retornado na consulta da inscrição", async ({ page }) => {
  await mockApi(page, {
    lookupData: {
      categoria: "Categoria Teste",
      pagamento: "PENDENTE",
      statusInscricao: "PENDENTE",
      periodoInscricaoAberto: true,
      dupla: false,
      checkoutUrl: "https://checkout.infinitepay.io.falso.example/pagamento",
      atletas: [{ nome: "Atleta de Teste", numeroInscricao: "300-1", numeroPlaca: "701" }],
      documentosObrigatorios: []
    }
  });
  await page.goto("/");
  await page.locator("#lookupInput").fill(cpfValido);
  await page.locator("#lookupAccessCode").evaluate((el, value) => { el.value = value; }, "a".repeat(64));
  await page.locator("#lookupForm button[type='submit']").click();

  const result = page.locator("#lookupResult");
  await expect(result).toContainText("Inscrição localizada");
  await expect(result).toContainText("Aguardando pagamento");
  await expect(result.locator('a[href*="infinitepay"]')).toHaveCount(0);
  await expect(result.getByRole("link", { name: /pagar inscrição/i })).toHaveCount(0);
  await expect(result).toContainText("Não foi possível gerar o checkout agora");
});

test("não exibe checkout individual na consulta após o encerramento das inscrições", async ({ page }) => {
  await mockApi(page, {
    lookupData: {
      categoria: "Categoria Teste",
      pagamento: "PENDENTE",
      statusInscricao: "PENDENTE",
      periodoInscricaoAberto: false,
      inscricoesEncerradas: true,
      dupla: false,
      checkoutUrl: "https://checkout.infinitepay.io/pagamento-teste",
      atletas: [{ nome: "Atleta de Teste", numeroInscricao: "250-1", numeroPlaca: "650" }],
      documentosObrigatorios: []
    }
  });
  await page.goto("/");
  await page.locator("#lookupInput").fill(cpfValido);
  await page.locator("#lookupAccessCode").evaluate((el, value) => { el.value = value; }, "a".repeat(64));
  await page.locator("#lookupForm button[type='submit']").click();

  const result = page.locator("#lookupResult");
  await expect(result).toContainText("Inscrição localizada");
  await expect(result).toContainText("O período de inscrições foi encerrado. O pagamento não está mais disponível pelo portal.");
  await expect(result.locator('a[href*="checkout.infinitepay.io"]')).toHaveCount(0);
  await expect(result.getByRole("link", { name: /pagar inscrição/i })).toHaveCount(0);
});

test("bloqueia checkout externo ao escolher pagamento da dupla pela consulta", async ({ page }) => {
  await mockApi(page, {
    lookupData: {
      categoria: "Dupla Teste",
      pagamento: "PENDENTE",
      statusInscricao: "PENDENTE",
      periodoInscricaoAberto: true,
      dupla: true,
      atletaConsultadoId: 9876,
      valorTotalDupla: 240,
      atletas: [
        { nome: "Atleta Responsável", numeroInscricao: "400-1", numeroPlaca: "801" },
        { nome: "Atleta Parceiro", numeroInscricao: "400-2", numeroPlaca: "802" }
      ],
      documentosObrigatorios: []
    }
  });
  await page.route(API + "/public/registration-payment-option", async route => {
    return route.fulfill({ json: { sucesso: true, dados: {
      checkoutUrl: "https://checkout.infinitepay.io.evil.example/pagina-falsa",
      valor: 240
    } } });
  });

  await page.goto("/");
  await page.locator("#lookupInput").fill(cpfValido);
  await page.locator("#lookupAccessCode").evaluate((el, value) => { el.value = value; }, "a".repeat(64));
  await page.locator("#lookupForm button[type='submit']").click();

  const result = page.locator("#lookupResult");
  await expect(result.locator('[data-lookup-payment-option="INTEGRAL"]')).toBeVisible();
  await result.locator('[data-lookup-payment-option="INTEGRAL"]').click();

  await expect(result).toContainText("link de pagamento inválido");
  await expect(result.locator('[data-lookup-payment-option="INTEGRAL"]')).toBeEnabled();
  await expect(result.locator('[data-lookup-payment-option="PARTE"]')).toBeEnabled();
  await expect(result.locator('a[href*="infinitepay"]')).toHaveCount(0);
});

test("consulta por CPF informa erro HTTP e permite tentar novamente", async ({ page }) => {
  let lookupRequests = 0;
  await mockApi(page);
  await page.route(API + "/public/registration-lookup", async route => {
    lookupRequests += 1;
    if (lookupRequests === 1) {
      return route.fulfill({ status: 503, json: { sucesso: false, mensagem: "Consulta temporariamente indisponível." } });
    }
    return route.fulfill({ json: { sucesso: true, dados: {
      categoria: "Categoria Teste",
      pagamento: "PENDENTE",
      statusInscricao: "PENDENTE",
      dupla: false,
      atletas: [{ nome: "Atleta de Teste", numeroInscricao: "200-1", numeroPlaca: "601" }],
      documentosObrigatorios: []
    } } });
  });
  await page.goto("/");
  await page.locator("#lookupInput").fill(cpfValido);
  await page.locator("#lookupAccessCode").evaluate((el, value) => { el.value = value; }, "a".repeat(64));
  await page.locator("#lookupForm button[type='submit']").click();

  await expect(page.locator("#lookupResult")).toContainText("Consulta temporariamente indisponível.");
  await expect(page.locator("#lookupForm button[type='submit']")).toBeEnabled();
  await page.locator("#lookupForm button[type='submit']").click();
  await expect(page.locator("#lookupResult")).toContainText("Inscrição localizada");
  expect(lookupRequests).toBe(2);
});

test("consulta por CPF trata resposta JSON inválida e libera nova tentativa", async ({ page }) => {
  let lookupRequests = 0;
  await mockApi(page);
  await page.route(API + "/public/registration-lookup", async route => {
    lookupRequests += 1;
    if (lookupRequests === 1) {
      return route.fulfill({ status: 200, contentType: "application/json", body: "{ resposta inválida" });
    }
    return route.fulfill({ json: { sucesso: true, dados: {
      categoria: "Categoria Teste",
      pagamento: "PENDENTE",
      statusInscricao: "PENDENTE",
      dupla: false,
      atletas: [{ nome: "Atleta de Teste", numeroInscricao: "201-1", numeroPlaca: "602" }],
      documentosObrigatorios: []
    } } });
  });
  await page.goto("/");
  await page.locator("#lookupInput").fill(cpfValido);
  await page.locator("#lookupAccessCode").evaluate((el, value) => { el.value = value; }, "a".repeat(64));
  await page.locator("#lookupForm button[type='submit']").click();

  await expect(page.locator("#lookupResult")).toContainText("O servidor retornou uma resposta inválida. Tente novamente.");
  await expect(page.locator("#lookupForm button[type='submit']")).toBeEnabled();
  await page.locator("#lookupForm button[type='submit']").click();
  await expect(page.locator("#lookupResult")).toContainText("Inscrição localizada");
  expect(lookupRequests).toBe(2);
});

test("consulta por CPF trata falha de rede e permite nova tentativa", async ({ page }) => {
  let lookupRequests = 0;
  await mockApi(page);
  await page.route(API + "/public/registration-lookup", async route => {
    lookupRequests += 1;
    if (lookupRequests === 1) return route.abort("failed");
    return route.fulfill({ json: { sucesso: true, dados: {
      categoria: "Categoria Teste",
      pagamento: "PENDENTE",
      statusInscricao: "PENDENTE",
      dupla: false,
      atletas: [{ nome: "Atleta de Teste", numeroInscricao: "202-1", numeroPlaca: "603" }],
      documentosObrigatorios: []
    } } });
  });
  await page.goto("/");
  await page.locator("#lookupInput").fill(cpfValido);
  await page.locator("#lookupAccessCode").evaluate((el, value) => { el.value = value; }, "a".repeat(64));
  await page.locator("#lookupForm button[type='submit']").click();

  await expect(page.locator("#lookupResult")).toContainText("Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente.");
  await expect(page.locator("#lookupForm button[type='submit']")).toBeEnabled();
  await page.locator("#lookupForm button[type='submit']").click();
  await expect(page.locator("#lookupResult")).toContainText("Inscrição localizada");
  expect(lookupRequests).toBe(2);
});

test("consulta por CPF inválido não chama a API", async ({ page }) => {
  let lookupRequests = 0;
  await mockApi(page);
  await page.route(API + "/public/registration-lookup", async route => {
    lookupRequests += 1;
    return route.fulfill({ json: { sucesso: true, dados: {} } });
  });
  await page.goto("/");
  await page.locator("#lookupInput").fill("111.111.111-11");
  await page.locator("#lookupAccessCode").evaluate((el, value) => { el.value = value; }, "a".repeat(64));
  await page.locator("#lookupForm button[type='submit']").click();
  await expect(page.locator("#lookupResult")).toContainText("CPF válido");
  expect(lookupRequests).toBe(0);
});

test("bloqueia inscrição quando o CPF já está cadastrado no evento", async ({ page }) => {
  const registrations = await mockApi(page, { registeredCpfs: ["52998224725"] });
  await page.goto("/");
  await preencherAtletaIndividual(page);

  await page.locator("#btnToStep2").click();

  await expect(page.locator("#step1Error")).toContainText("já possui cadastro neste evento");
  await expect(page.locator("#step2")).not.toHaveClass(/active/);
  expect(registrations).toHaveLength(0);
});


test("bloqueia avanço quando a consulta de CPF falha e permite tentar novamente", async ({ page }) => {
  const registrations = await mockApi(page);
  let checks = 0;
  await page.route(API + "/public/registration-check", async route => {
    checks++;
    if (checks === 1) {
      return route.fulfill({
        status: 503,
        json: { sucesso: false, mensagem: "Consulta de CPF temporariamente indisponível." }
      });
    }
    return route.fulfill({ json: { sucesso: true, dados: { jaCadastrado: false, resultados: (route.request().postDataJSON()?.cpfs || []).map(cpf => ({ cpf, jaCadastrado: false })) } } });
  });

  await page.goto("/");
  await preencherAtletaIndividual(page);
  await page.locator("#btnToStep2").click();

  await expect(page.locator("#step1Error")).toContainText("Consulta de CPF temporariamente indisponível.");
  await expect(page.locator("#step1")).toHaveClass(/active/);
  await expect(page.locator("#step2")).not.toHaveClass(/active/);
  await expect(page.locator("#btnToStep2")).toBeEnabled();
  expect(registrations).toHaveLength(0);

  await page.locator("#btnToStep2").click();
  await expect(page.locator("#step2")).toHaveClass(/active/);
  expect(checks).toBe(2);
  expect(registrations).toHaveLength(0);
});

test("rejeita documento com formato não permitido", async ({ page }) => {
  const registrations = await mockApi(page, {
    categories: [{
      id: "categoria-documento-formato",
      name: "Categoria com documento",
      price: 120,
      isTeam: false,
      composition: "LIVRE",
      requiredDocuments: ["RG"]
    }]
  });
  await page.goto("/");
  await preencherAtletaIndividual(page, "categoria-documento-formato");
  await page.locator('input[data-document-type="RG"][data-athlete="1"]').setInputFiles({
    name: "documento-invalido.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("arquivo de teste")
  });
  await page.locator("#btnToStep2").click();

  await expect(page.locator("#step1Error")).toContainText("deve ser PDF, JPG, PNG ou WEBP");
  await expect(page.locator("#step2")).not.toHaveClass(/active/);
  await expect(page.locator("#step3")).not.toHaveClass(/active/);
  expect(registrations).toHaveLength(0);
});

test("permite corrigir o documento após rejeitar formato inválido", async ({ page }) => {
  const registrations = await mockApi(page, {
    categories: [{
      id: "categoria-documento-correcao",
      name: "Categoria com documento",
      price: 120,
      isTeam: false,
      composition: "LIVRE",
      requiredDocuments: ["RG"]
    }]
  });

  await page.goto("/");
  await preencherAtletaIndividual(page, "categoria-documento-correcao");
  const documentInput = page.locator('input[data-document-type="RG"][data-athlete="1"]');
  await documentInput.setInputFiles({
    name: "documento-invalido.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("arquivo inválido")
  });
  await page.locator("#btnToStep2").click();

  await expect(page.locator("#step1Error")).toContainText("deve ser PDF, JPG, PNG ou WEBP");
  await expect(page.locator("#step2")).not.toHaveClass(/active/);
  expect(registrations).toHaveLength(0);

  await documentInput.setInputFiles({
    name: "rg-corrigido.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4\\nDocumento válido para teste\\n%%EOF")
  });
  await page.locator("#btnToStep2").click();

  await expect(page.locator("#step2")).toHaveClass(/active/);
  await expect(page.locator("#step1Error")).toBeEmpty();
  await page.locator("#acceptTerms").check();
   await page.locator("#acceptPrivacyPolicy").check();
  await page.locator("#btnConfirmRegistration").click();

  await expect(page.locator("#step3")).toHaveClass(/active/);
  expect(registrations).toHaveLength(1);
  expect(registrations[0].documentos[0].nome).toBe("rg-corrigido.pdf");
});

test("rejeita documento maior que 5 MB", async ({ page }) => {
  const registrations = await mockApi(page, {
    categories: [{
      id: "categoria-documento-tamanho",
      name: "Categoria com documento",
      price: 120,
      isTeam: false,
      composition: "LIVRE",
      requiredDocuments: ["RG"]
    }]
  });
  await page.goto("/");
  await preencherAtletaIndividual(page, "categoria-documento-tamanho");
  await page.locator('input[data-document-type="RG"][data-athlete="1"]').setInputFiles({
    name: "documento-grande.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.alloc(5 * 1024 * 1024 + 1, 65)
  });
  await page.locator("#btnToStep2").click();

  await expect(page.locator("#step1Error")).toContainText("ter até 5 MB");
  await expect(page.locator("#step2")).not.toHaveClass(/active/);
  await expect(page.locator("#step3")).not.toHaveClass(/active/);
  expect(registrations).toHaveLength(0);
});

test("aceita documento exatamente no limite de 5 MB", async ({ page }) => {
  const registrations = await mockApi(page, {
    categories: [{
      id: "categoria-documento-limite",
      name: "Categoria com documento",
      price: 120,
      isTeam: false,
      composition: "LIVRE",
      requiredDocuments: ["RG"]
    }]
  });
  await page.goto("/");
  await preencherAtletaIndividual(page, "categoria-documento-limite");
  await page.locator('input[data-document-type="RG"][data-athlete="1"]').setInputFiles({
    name: "documento-limite.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.alloc(5 * 1024 * 1024, 65)
  });
  await page.locator("#btnToStep2").click();

  await expect(page.locator("#step2")).toHaveClass(/active/);
  await expect(page.locator("#step1Error")).toBeEmpty();
  expect(registrations).toHaveLength(0);
});

test("exige documento obrigatório e envia o arquivo após anexá-lo", async ({ page }) => {
  const registrations = await mockApi(page, {
    categories: [{
      id: "categoria-com-documento",
      name: "Categoria com RG",
      price: 120,
      isTeam: false,
      composition: "LIVRE",
      requiredDocuments: ["RG"]
    }]
  });
  await page.goto("/");
  await preencherAtletaIndividual(page, "categoria-com-documento");
  await expect(page.locator('#categorySelect option[value="categoria-com-documento"]')).toHaveCount(1);

  await expect(page.locator('input[data-document-type="RG"][data-athlete="1"]')).toBeVisible();
  await page.locator("#btnToStep2").click();
  await expect(page.locator("#step1Error")).toContainText("Anexe o documento obrigatório RG");
  await expect(page.locator("#step2")).not.toHaveClass(/active/);
  expect(registrations).toHaveLength(0);

  await page.locator('input[data-document-type="RG"][data-athlete="1"]').setInputFiles({
    name: "rg-teste.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4\nDocumento fictício para teste automatizado\n%%EOF")
  });
  await page.locator("#btnToStep2").click();
  await expect(page.locator("#step2")).toHaveClass(/active/);
  await page.locator("#acceptTerms").check();
   await page.locator("#acceptPrivacyPolicy").check();
  await page.locator("#btnConfirmRegistration").click();

  await expect(page.locator("#step3")).toHaveClass(/active/);
  expect(registrations).toHaveLength(1);
  expect(registrations[0].documentos).toHaveLength(1);
  expect(registrations[0].documentos[0].tipo).toBe("RG");
  expect(registrations[0].documentos[0].nome).toBe("rg-teste.pdf");
  expect(registrations[0].documentos[0].arquivoBase64).toBeTruthy();
});


test("rejeita checkout externo ou com domínio parecido com o da InfinitePay", async ({ page }) => {
  await mockApi(page, {
    categories: [categoriaDuplaPagamento],
    registrationResponse: {
      id: 9876,
      numeroInscricao: "TESTE-DUPLA-CHECKOUT-INVALIDO",
      categoria: "Dupla Teste",
      valor: 240,
      statusInscricao: "PENDENTE",
      orderNsu: "ORDER-DUPLA-CHECKOUT-INVALIDO",
      atletas: [{ nome: "Atleta Responsável", cpf: cpfValido, codigoAcesso: "a".repeat(64) }, { nome: "Atleta Parceiro", codigoAcesso: "b".repeat(64) }],
      dupla: true
    }
  });
  await page.route(API + "/public/registration-payment-option", route => route.fulfill({
    json: { sucesso: true, dados: {
      checkoutUrl: "https://checkout.infinitepay.io.evil.example/pagina-falsa",
      valor: 240
    } }
  }));

  await concluirInscricaoDupla(page);
  await page.locator('[data-payment-option="INTEGRAL"]').click();

  await expect(page.locator("#paymentActionsArea")).toContainText("link de pagamento inválido");
  await expect(page.locator("#btnProceedInfinitePay")).toHaveCount(0);
  await expect(page.locator('[data-payment-option="INTEGRAL"]')).toBeEnabled();
});

 
test("rejeita checkout HTTP mesmo quando o domínio é da InfinitePay", async ({ page }) => {
  await mockApi(page, {
    categories: [categoriaDuplaPagamento],
    registrationResponse: {
      id: 9877,
      numeroInscricao: "TESTE-CHECKOUT-HTTP",
      categoria: "Dupla Teste",
      valor: 240,
      statusInscricao: "PENDENTE",
      orderNsu: "ORDER-CHECKOUT-HTTP",
      atletas: [{ nome: "Atleta Responsável", cpf: cpfValido, codigoAcesso: "a".repeat(64) }, { nome: "Atleta Parceiro", codigoAcesso: "b".repeat(64) }],
      dupla: true
    }
  });
  await page.route(API + "/public/registration-payment-option", route => route.fulfill({
    json: { sucesso: true, dados: {
      checkoutUrl: "http://checkout.infinitepay.io/pagamento-inseguro",
      valor: 240
    } }
  }));

  await concluirInscricaoDupla(page);
  await page.locator('[data-payment-option="INTEGRAL"]').click();

  await expect(page.locator("#paymentActionsArea")).toContainText("link de pagamento inválido");
  await expect(page.locator("#btnProceedInfinitePay")).toHaveCount(0);
  await expect(page.locator('[data-payment-option="INTEGRAL"]')).toBeEnabled();
});


test("escapa dados maliciosos retornados pela API de categorias", async ({ page }) => {
  const category = {
    id: 'categoria"><img src=x onerror=alert(1)>',
    name: '<img src=x onerror=alert(1)>',
    description: '<svg onload=alert(1)>Descrição</svg>',
    price: 150,
    isTeam: false,
    composition: "LIVRE",
    requiredDocuments: [],
    routeName: '<script>alert(1)</script>',
    routeDistanceKm: 50
  };
  await mockApi(page, { categories: [category] });
  await page.goto("/");
  await preencherDadosDemograficosAtleta1(page);

  const grid = page.locator("#categoriesGrid");
  await expect(grid).toContainText(category.name);
  await expect(grid).toContainText("Descrição");
  await expect(grid.locator("img, script, svg")).toHaveCount(0);
  await expect(grid.locator("[onerror], [onload]")).toHaveCount(0);

  const option = page.locator("#categorySelect option").nth(1);
  await expect(option).toHaveAttribute("value", category.id);
  await expect(option).toContainText(category.name);
  await expect(grid.locator("button")).toHaveCount(0);
});

test("bloqueia URLs perigosas nos links e imagens dos percursos e preserva textos escapados", async ({ page }) => {
  await mockApi(page);
  await page.route(API + "/public/routes**", route => route.fulfill({
    json: { sucesso: true, dados: { percursos: [{
      id: "rota-segura",
      nome: "<img src=x onerror=alert(1)>",
      descricao: "Descrição <script>alert(1)</script>",
      distanciaKm: 50,
      imagemUrl: "javascript:alert(1)",
      mapaUrl: "javascript:alert(1)"
    }] } }
  }));
  await page.goto("/");

  const card = page.locator(".route-card");
  await expect(card).toBeVisible();
  await expect(card.locator("h3")).toContainText("<img src=x onerror=alert(1)>");
  await expect(card.locator("h3 img")).toHaveCount(0);
  await expect(card.locator("script")).toHaveCount(0);
  await expect(card.locator("img.route-card-image")).toHaveCount(0);
  await expect(card.locator('a[href^="javascript:"]')).toHaveCount(0);
  await expect(card.getByText("Ver mapa do percurso")).toHaveCount(0);
});

test("bloqueia URLs perigosas nos links do mapa e grupo de WhatsApp do evento", async ({ page }) => {
  await mockApi(page, { event: {
    event_date: "2027-11-21",
    start_date: "2020-01-01 00:00",
    registration_end_date: "2099-12-31 23:59",
    maps_url: "javascript:alert(1)",
    whatsapp_group_url: "data:text/html,<script>alert(1)</script>"
  } });
  await page.goto("/");

  const mapsLink = page.locator("#eventMapsLink");
  const whatsappLink = page.locator("#eventWhatsappGroupLink");
  await expect(mapsLink).toBeHidden();
  await expect(mapsLink).not.toHaveAttribute("href");
  await expect(whatsappLink).toBeHidden();
  await expect(whatsappLink).not.toHaveAttribute("href");
});

test("mantém links HTTPS válidos do mapa e grupo de WhatsApp do evento", async ({ page }) => {
  await mockApi(page, { event: {
    event_date: "2027-11-21",
    start_date: "2020-01-01 00:00",
    registration_end_date: "2099-12-31 23:59",
    maps_url: "https://maps.google.com/?q=Itaitinga",
    whatsapp_group_url: "https://chat.whatsapp.com/grupo-teste"
  } });
  await page.goto("/");

  await expect(page.locator("#eventMapsLink")).toBeVisible();
  await expect(page.locator("#eventMapsLink")).toHaveAttribute("href", "https://maps.google.com/?q=Itaitinga");
  await expect(page.locator("#eventWhatsappGroupLink")).toBeVisible();
  await expect(page.locator("#eventWhatsappGroupLink")).toHaveAttribute("href", "https://chat.whatsapp.com/grupo-teste");
});

test("informa falha ao carregar cidades no complemento do cadastro da dupla", async ({ page }) => {
  const pageErrors = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  await mockApi(page, {
    lookupData: {
      categoria: "Dupla Teste",
      pagamento: "PENDENTE",
      statusInscricao: "PENDENTE",
      dupla: true,
      precisaCompletarCadastro: true,
      aguardandoPagamentoAtleta1: false,
      atletas: [{ nome: "Atleta Responsável", numeroInscricao: "500-1" }, { nome: "Atleta Parceiro", numeroInscricao: "500-2" }],
      documentosObrigatorios: []
    }
  });
  await page.route("https://servicodados.ibge.gov.br/api/v1/localidades/estados/CE/municipios", route => route.abort());
  await page.goto("/");
  await page.locator("#lookupInput").fill(cpfValido);
  await page.locator("#lookupAccessCode").evaluate((el, value) => { el.value = value; }, "a".repeat(64));
  await page.locator("#lookupForm button[type='submit']").click();

  const completionForm = page.locator("#completePairAthleteForm");
  await expect(completionForm).toBeVisible();
  await completionForm.locator('[name="estado"]').selectOption("CE");
  await expect(completionForm.locator('[name="cidade"]')).toContainText("Não foi possível carregar as cidades");
  await expect(completionForm.locator('[name="cidade"]')).toBeDisabled();
  expect(pageErrors).toEqual([]);
});
test("ignora resposta antiga do IBGE quando o estado é limpo durante o carregamento", async ({ page }) => {
  await mockApi(page);
  let liberarResposta;
  await page.route("https://servicodados.ibge.gov.br/api/v1/localidades/estados/CE/municipios", async route => {
    await new Promise(resolve => { liberarResposta = resolve; });
    await route.fulfill({ json: [{ nome: "Itaitinga" }] });
  });
  await page.goto("/");
  const estado = page.locator("#a1Estado");
  const cidade = page.locator("#a1Cidade");
  await estado.selectOption("CE");
  await expect.poll(() => Boolean(liberarResposta)).toBe(true);
  await estado.selectOption("");
  liberarResposta();
  await expect(cidade).toContainText("Selecione primeiro o estado");
  await expect(cidade).toBeDisabled();
  await expect(cidade.locator("option")).toHaveCount(1);
});

test("exibe erro quando o IBGE falha ao carregar cidades no cadastro inicial", async ({ page }) => {
  await mockApi(page);
  await page.route("https://servicodados.ibge.gov.br/api/v1/localidades/estados/CE/municipios", route => route.abort());
  await page.goto("/");

  await page.locator("#a1Estado").selectOption("CE");
  await expect(page.locator("#a1Cidade")).toContainText("Não foi possível carregar as cidades");
  await expect(page.locator("#a1Cidade")).toBeDisabled();
  await expect(page.locator("#step1Error")).toContainText("Não foi possível carregar as cidades");
});


test("rejeita documento inválido no complemento do cadastro da dupla", async ({ page }) => {
  await mockApi(page, {
    lookupData: {
      categoria: "Dupla Teste",
      pagamento: "PENDENTE",
      statusInscricao: "PENDENTE",
      dupla: true,
      precisaCompletarCadastro: true,
      aguardandoPagamentoAtleta1: false,
      atletas: [{ nome: "Atleta Responsável", numeroInscricao: "700-1" }, { nome: "Atleta Parceiro", numeroInscricao: "700-2" }],
      documentosObrigatorios: ["RG"]
    }
  });

  let completionRequests = 0;
  await page.route(API + "/public/registration-complete", async route => {
    completionRequests += 1;
    return route.fulfill({ json: { sucesso: true, mensagem: "Cadastro concluído." } });
  });

  await page.goto("/");
  await page.locator("#lookupInput").fill(cpfValido);
  await page.locator("#lookupAccessCode").evaluate((el, value) => { el.value = value; }, "a".repeat(64));
  await page.locator("#lookupForm button[type='submit']").click();

  const form = page.locator("#completePairAthleteForm");
  await expect(form).toBeVisible();
  await form.locator('[name="privacyPolicyAccepted"]').check();
  await form.locator('[name="dataNascimento"]').fill("1995-04-20");
  await form.locator('[name="sexo"]').selectOption("Masculino");
  await form.locator('[name="telefone"]').fill("(85) 99999-1111");
  await form.locator('[name="email"]').fill("atleta2@example.com");
  await form.locator('[name="estado"]').selectOption("CE");
  await form.locator('[name="cidade"]').selectOption("Itaitinga");
  await form.locator('[data-complete-document="RG"]').setInputFiles({
    name: "documento-invalido.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("arquivo inválido")
  });
  await form.locator('button[type="submit"]').click();

  await expect(form.locator("#pairCompletionError")).toContainText("O documento RG deve ser PDF, JPG, PNG ou WEBP e ter até 5 MB.");
  expect(completionRequests).toBe(0);
});

test("permite corrigir documento inválido no complemento do cadastro da dupla", async ({ page }) => {
  await mockApi(page, {
    lookupData: {
      categoria: "Dupla Teste",
      pagamento: "PENDENTE",
      statusInscricao: "PENDENTE",
      dupla: true,
      precisaCompletarCadastro: true,
      aguardandoPagamentoAtleta1: false,
      atletas: [{ nome: "Atleta Responsável", numeroInscricao: "950-1" }, { nome: "Atleta Parceiro", numeroInscricao: "950-2" }],
      documentosObrigatorios: ["RG"]
    }
  });

  const completionPayloads = [];
  await page.route(API + "/public/registration-complete", async route => {
    completionPayloads.push(route.request().postDataJSON());
    return route.fulfill({ json: { sucesso: true, mensagem: "Cadastro concluído." } });
  });

  await page.goto("/");
  await page.locator("#lookupInput").fill(cpfValido);
  await page.locator("#lookupAccessCode").evaluate((el, value) => { el.value = value; }, "a".repeat(64));
  await page.locator("#lookupForm button[type='submit']").click();

  const form = page.locator("#completePairAthleteForm");
  await expect(form).toBeVisible();
  await form.locator('[name="privacyPolicyAccepted"]').check();
  await form.locator('[name="nome"]').fill("Atleta Parceiro");
  await form.locator('[name="dataNascimento"]').fill("1995-04-20");
  await form.locator('[name="sexo"]').selectOption("Masculino");
  await form.locator('[name="telefone"]').fill("(85) 99999-1111");
  await form.locator('[name="email"]').fill("atleta2@example.com");
  await form.locator('[name="estado"]').selectOption("CE");
  await form.locator('[name="cidade"]').selectOption("Itaitinga");

  const documentInput = form.locator('[data-complete-document="RG"]');
  await documentInput.setInputFiles({
    name: "documento-invalido.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("arquivo inválido")
  });
  const submit = form.locator('button[type="submit"]');
  await submit.click();
  await expect(form.locator("#pairCompletionError")).toContainText("O documento RG deve ser PDF, JPG, PNG ou WEBP e ter até 5 MB.");
  expect(completionPayloads).toHaveLength(0);
  await expect(submit).toBeEnabled();

  await documentInput.setInputFiles({
    name: "rg-corrigido.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4\\nDocumento válido para teste\\n%%EOF")
  });
  await submit.click();

  await expect.poll(() => completionPayloads.length).toBe(1);
  expect(completionPayloads[0].atleta.documentos[0].nome).toBe("rg-corrigido.pdf");
  expect(completionPayloads[0].atleta.documentos[0].arquivoBase64).toBeTruthy();
});

test("ignora resposta antiga do IBGE ao limpar estado no complemento do cadastro da dupla", async ({ page }) => {
  await mockApi(page, {
    lookupData: {
      categoria: "Dupla Teste",
      pagamento: "PENDENTE",
      statusInscricao: "PENDENTE",
      dupla: true,
      precisaCompletarCadastro: true,
      aguardandoPagamentoAtleta1: false,
      atletas: [{ nome: "Atleta Responsável", numeroInscricao: "500-1" }, { nome: "Atleta Parceiro", numeroInscricao: "500-2" }],
      documentosObrigatorios: []
    }
  });

  let liberarResposta;
  await page.route("https://servicodados.ibge.gov.br/api/v1/localidades/estados/CE/municipios", async route => {
    await new Promise(resolve => { liberarResposta = resolve; });
    await route.fulfill({ json: [{ nome: "Itaitinga" }] });
  });

  await page.goto("/");
  await page.locator("#lookupInput").fill(cpfValido);
  await page.locator("#lookupAccessCode").evaluate((el, value) => { el.value = value; }, "a".repeat(64));
  await page.locator("#lookupForm button[type='submit']").click();

  const completionForm = page.locator("#completePairAthleteForm");
  await expect(completionForm).toBeVisible();
  const estado = completionForm.locator('[name="estado"]');
  const cidade = completionForm.locator('[name="cidade"]');
  await estado.selectOption("CE");
  await expect.poll(() => Boolean(liberarResposta)).toBe(true);
  await estado.selectOption("");
  liberarResposta();

  await expect(cidade).toContainText("Selecione primeiro o estado");
  await expect(cidade).toBeDisabled();
  await expect(cidade.locator("option")).toHaveCount(1);
});

test("rejeita documento maior que 5 MB no complemento do cadastro da dupla", async ({ page }) => {
  await mockApi(page, {
    lookupData: {
      categoria: "Dupla Teste",
      pagamento: "PENDENTE",
      statusInscricao: "PENDENTE",
      dupla: true,
      precisaCompletarCadastro: true,
      aguardandoPagamentoAtleta1: false,
      atletas: [{ nome: "Atleta Responsável", numeroInscricao: "800-1" }, { nome: "Atleta Parceiro", numeroInscricao: "800-2" }],
      documentosObrigatorios: ["RG"]
    }
  });

  let completionRequests = 0;
  await page.route(API + "/public/registration-complete", async route => {
    completionRequests += 1;
    return route.fulfill({ json: { sucesso: true, mensagem: "Cadastro concluído." } });
  });

  await page.goto("/");
  await page.locator("#lookupInput").fill(cpfValido);
  await page.locator("#lookupAccessCode").evaluate((el, value) => { el.value = value; }, "a".repeat(64));
  await page.locator("#lookupForm button[type='submit']").click();

  const form = page.locator("#completePairAthleteForm");
  await expect(form).toBeVisible();
  await form.locator('[name="privacyPolicyAccepted"]').check();
  await form.locator('[name="dataNascimento"]').fill("1995-04-20");
  await form.locator('[name="sexo"]').selectOption("Masculino");
  await form.locator('[name="telefone"]').fill("(85) 99999-1111");
  await form.locator('[name="email"]').fill("atleta2@example.com");
  await form.locator('[name="estado"]').selectOption("CE");
  await form.locator('[name="cidade"]').selectOption("Itaitinga");
  await form.locator('[data-complete-document="RG"]').setInputFiles({
    name: "documento-grande.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.alloc(5 * 1024 * 1024 + 1, 65)
  });
  await form.locator('button[type="submit"]').click();

  await expect(form.locator("#pairCompletionError")).toContainText("O documento RG deve ser PDF, JPG, PNG ou WEBP e ter até 5 MB.");
  expect(completionRequests).toBe(0);
});

test("aceita documento exatamente no limite de 5 MB no complemento da dupla", async ({ page }) => {
  await mockApi(page, {
    lookupData: {
      categoria: "Dupla Teste",
      pagamento: "PENDENTE",
      statusInscricao: "PENDENTE",
      dupla: true,
      precisaCompletarCadastro: true,
      aguardandoPagamentoAtleta1: false,
      atletas: [{ nome: "Atleta Responsável", numeroInscricao: "975-1" }, { nome: "Atleta Parceiro", numeroInscricao: "975-2" }],
      documentosObrigatorios: ["RG"]
    }
  });

  const completionPayloads = [];
  await page.route(API + "/public/registration-complete", async route => {
    completionPayloads.push(route.request().postDataJSON());
    return route.fulfill({ json: { sucesso: true, mensagem: "Cadastro concluído." } });
  });

  await page.goto("/");
  await page.locator("#lookupInput").fill(cpfValido);
  await page.locator("#lookupAccessCode").evaluate((el, value) => { el.value = value; }, "a".repeat(64));
  await page.locator("#lookupForm button[type='submit']").click();

  const form = page.locator("#completePairAthleteForm");
  await expect(form).toBeVisible();
  await form.locator('[name="privacyPolicyAccepted"]').check();
  await form.locator('[name="nome"]').fill("Atleta Parceiro");
  await form.locator('[name="dataNascimento"]').fill("1995-04-20");
  await form.locator('[name="sexo"]').selectOption("Masculino");
  await form.locator('[name="telefone"]').fill("(85) 99999-1111");
  await form.locator('[name="email"]').fill("atleta2@example.com");
  await form.locator('[name="estado"]').selectOption("CE");
  await form.locator('[name="cidade"]').selectOption("Itaitinga");
  await form.locator('[data-complete-document="RG"]').setInputFiles({
    name: "rg-limite.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.alloc(5 * 1024 * 1024, 65)
  });
  await form.locator('button[type="submit"]').click();

  await expect.poll(() => completionPayloads.length).toBe(1);
  expect(completionPayloads[0].atleta.documentos[0].nome).toBe("rg-limite.pdf");
  expect(completionPayloads[0].atleta.documentos[0].arquivoBase64).toBeTruthy();
  expect(completionPayloads[0].atleta.documentos[0].mimeType).toBe("application/pdf");
});

test("permite tentar novamente ao falhar a conclusão do cadastro da dupla", async ({ page }) => {
  await mockApi(page, {
    lookupData: {
      categoria: "Dupla Teste",
      pagamento: "PENDENTE",
      statusInscricao: "PENDENTE",
      dupla: true,
      precisaCompletarCadastro: true,
      aguardandoPagamentoAtleta1: false,
      atletas: [{ nome: "Atleta Responsável", numeroInscricao: "900-1" }, { nome: "Atleta Parceiro", numeroInscricao: "900-2" }],
      documentosObrigatorios: []
    }
  });

  let completionRequests = 0;
  await page.route(API + "/public/registration-complete", async route => {
    completionRequests += 1;
    if (completionRequests === 1) {
      return route.fulfill({
        status: 503,
        json: { sucesso: false, mensagem: "Serviço temporariamente indisponível. Tente novamente." }
      });
    }
    return route.fulfill({ json: { sucesso: true, mensagem: "Cadastro concluído." } });
  });

  await page.goto("/");
  await page.locator("#lookupInput").fill(cpfValido);
  await page.locator("#lookupAccessCode").evaluate((el, value) => { el.value = value; }, "a".repeat(64));
  await page.locator("#lookupForm button[type='submit']").click();

  const form = page.locator("#completePairAthleteForm");
  await expect(form).toBeVisible();
  await form.locator('[name="privacyPolicyAccepted"]').check();
  await form.locator('[name="nome"]').fill("Atleta Parceiro");
  await form.locator('[name="dataNascimento"]').fill("1995-04-20");
  await form.locator('[name="sexo"]').selectOption("Masculino");
  await form.locator('[name="telefone"]').fill("(85) 99999-1111");
  await form.locator('[name="email"]').fill("atleta2@example.com");
  await form.locator('[name="estado"]').selectOption("CE");
  await form.locator('[name="cidade"]').selectOption("Itaitinga");

  const submit = form.locator('button[type="submit"]');
  await submit.click();
  await expect(form.locator("#pairCompletionError")).toContainText("Serviço temporariamente indisponível");
  await expect(submit).toBeEnabled();

  await submit.click();
  await expect.poll(() => completionRequests).toBe(2);
  await expect(page.locator("#lookupResult #completePairAthleteForm")).toBeVisible();
});

test("impede concluir o cadastro da dupla sem anexar documento obrigatório", async ({ page }) => {
  await mockApi(page, {
    lookupData: {
      categoria: "Dupla Teste",
      pagamento: "PENDENTE",
      statusInscricao: "PENDENTE",
      dupla: true,
      precisaCompletarCadastro: true,
      aguardandoPagamentoAtleta1: false,
      atletas: [{ nome: "Atleta Responsável", numeroInscricao: "990-1" }, { nome: "Atleta Parceiro", numeroInscricao: "990-2" }],
      documentosObrigatorios: ["RG"]
    }
  });

  let completionRequests = 0;
  await page.route(API + "/public/registration-complete", async route => {
    completionRequests += 1;
    return route.fulfill({ json: { sucesso: true, mensagem: "Cadastro concluído." } });
  });

  await page.goto("/");
  await page.locator("#lookupInput").fill(cpfValido);
  await page.locator("#lookupAccessCode").evaluate((el, value) => { el.value = value; }, "a".repeat(64));
  await page.locator("#lookupForm button[type='submit']").click();

  const form = page.locator("#completePairAthleteForm");
  await expect(form).toBeVisible();
  await form.locator('[name="privacyPolicyAccepted"]').check();
  await form.locator('[name="nome"]').fill("Atleta Parceiro");
  await form.locator('[name="dataNascimento"]').fill("1995-04-20");
  await form.locator('[name="sexo"]').selectOption("Masculino");
  await form.locator('[name="telefone"]').fill("(85) 99999-1111");
  await form.locator('[name="email"]').fill("atleta2@example.com");
  await form.locator('[name="estado"]').selectOption("CE");
  await form.locator('[name="cidade"]').selectOption("Itaitinga");

  const documentInput = form.locator('[data-complete-document="RG"]');
  await expect(documentInput).toHaveAttribute("required", "");
  await form.locator('button[type="submit"]').click();

  await expect(documentInput).toBeFocused();
  expect(completionRequests).toBe(0);
});

test("atualiza a consulta após concluir com sucesso o cadastro da dupla", async ({ page }) => {
  const initialLookup = {
    categoria: "Dupla Teste",
    pagamento: "PENDENTE",
    statusInscricao: "PENDENTE",
    dupla: true,
    precisaCompletarCadastro: true,
    aguardandoPagamentoAtleta1: false,
    atletas: [{ nome: "Atleta Responsável", numeroInscricao: "991-1" }, { nome: "Atleta Parceiro", numeroInscricao: "991-2" }],
    documentosObrigatorios: []
  };
  const completedLookup = {
    ...initialLookup,
    precisaCompletarCadastro: false,
    duplaCompleta: true,
    atletas: [
      { nome: "Atleta Responsável", numeroInscricao: "991-1" },
      { nome: "Atleta Parceiro", numeroInscricao: "991-2" }
    ]
  };
  await mockApi(page, { lookupData: initialLookup });

  let lookupRequests = 0;
  await page.route(API + "/public/registration-lookup", async route => {
    lookupRequests += 1;
    return route.fulfill({ json: { sucesso: true, dados: lookupRequests === 1 ? initialLookup : completedLookup } });
  });
  let completionRequests = 0;
  await page.route(API + "/public/registration-complete", async route => {
    completionRequests += 1;
    return route.fulfill({ json: { sucesso: true, mensagem: "Cadastro concluído com sucesso." } });
  });

  await page.goto("/");
  await page.locator("#lookupInput").fill(cpfValido);
  await page.locator("#lookupAccessCode").evaluate((el, value) => { el.value = value; }, "a".repeat(64));
  await page.locator("#lookupForm button[type='submit']").click();

  const form = page.locator("#completePairAthleteForm");
  await expect(form).toBeVisible();
  await form.locator('[name="privacyPolicyAccepted"]').check();
  await form.locator('[name="nome"]').fill("Atleta Parceiro");
  await form.locator('[name="dataNascimento"]').fill("1995-04-20");
  await form.locator('[name="sexo"]').selectOption("Masculino");
  await form.locator('[name="telefone"]').fill("(85) 99999-1111");
  await form.locator('[name="email"]').fill("atleta2@example.com");
  await form.locator('[name="estado"]').selectOption("CE");
  await form.locator('[name="cidade"]').selectOption("Itaitinga");
  await form.locator('button[type="submit"]').click();

  await expect.poll(() => completionRequests).toBe(1);
  await expect.poll(() => lookupRequests).toBe(2);
  await expect(page.locator("#completePairAthleteForm")).toHaveCount(0);
  await expect(page.locator("#lookupResult")).toContainText("Inscrição localizada");
  await expect(page.locator("#lookupResult")).toContainText(/Atleta Parceiro/i);
});


test("trata resposta JSON inválida ao escolher pagamento da dupla pela consulta e permite tentar novamente", async ({ page }) => {
  await mockApi(page, {
    lookupData: {
      categoria: "Dupla Teste",
      pagamento: "PENDENTE",
      statusInscricao: "PENDENTE",
      periodoInscricaoAberto: true,
      dupla: true,
      atletaConsultadoId: 9877,
      valorTotalDupla: 240,
      atletas: [
        { nome: "Atleta Responsável", numeroInscricao: "401-1", numeroPlaca: "803" },
        { nome: "Atleta Parceiro", numeroInscricao: "401-2", numeroPlaca: "804" }
      ],
      documentosObrigatorios: []
    }
  });

  let paymentRequests = 0;
  await page.route(API + "/public/registration-payment-option", async route => {
    paymentRequests += 1;
    if (paymentRequests === 1) {
      return route.fulfill({ status: 200, contentType: "application/json", body: "{ resposta inválida" });
    }
    return route.fulfill({ json: { sucesso: true, dados: {
      checkoutUrl: "https://checkout.infinitepay.io/itaitinga-teste",
      valor: 240
    } } });
  });

  await page.goto("/");
  await page.locator("#lookupInput").fill(cpfValido);
  await page.locator("#lookupAccessCode").evaluate((el, value) => { el.value = value; }, "a".repeat(64));
  await page.locator("#lookupForm button[type='submit']").click();

  const result = page.locator("#lookupResult");
  const integral = result.locator('[data-lookup-payment-option="INTEGRAL"]');
  await expect(integral).toBeVisible();
  await integral.click();

  await expect(result).toContainText("Não foi possível gerar o link de pagamento.");
  await expect(integral).toBeEnabled();
  await expect(result.locator('[data-lookup-payment-option="PARTE"]')).toBeEnabled();
  await expect(result.locator('a[href*="infinitepay"]')).toHaveCount(0);

  await integral.click();
  await expect.poll(() => paymentRequests).toBe(2);
  await expect(result.locator('a[href="https://checkout.infinitepay.io/itaitinga-teste"]')).toBeVisible();
});


test("permite tentar novamente o pagamento da dupla pela consulta após erro HTTP", async ({ page }) => {
  await mockApi(page, {
    lookupData: {
      categoria: "Dupla Teste",
      pagamento: "PENDENTE",
      statusInscricao: "PENDENTE",
      periodoInscricaoAberto: true,
      dupla: true,
      atletaConsultadoId: 9878,
      valorTotalDupla: 240,
      atletas: [
        { nome: "Atleta Responsável", numeroInscricao: "402-1", numeroPlaca: "805" },
        { nome: "Atleta Parceiro", numeroInscricao: "402-2", numeroPlaca: "806" }
      ],
      documentosObrigatorios: []
    }
  });

  let paymentRequests = 0;
  await page.route(API + "/public/registration-payment-option", async route => {
    paymentRequests += 1;
    if (paymentRequests === 1) {
      return route.fulfill({
        status: 503,
        json: { sucesso: false, mensagem: "Checkout temporariamente indisponível. Tente novamente." }
      });
    }
    return route.fulfill({ json: { sucesso: true, dados: {
      checkoutUrl: "https://checkout.infinitepay.io/dupla-consulta-teste",
      valor: 240
    } } });
  });

  await page.goto("/");
  await page.locator("#lookupInput").fill(cpfValido);
  await page.locator("#lookupAccessCode").evaluate((el, value) => { el.value = value; }, "a".repeat(64));
  await page.locator("#lookupForm button[type='submit']").click();

  const result = page.locator("#lookupResult");
  const integral = result.locator('[data-lookup-payment-option="INTEGRAL"]');
  await expect(integral).toBeVisible();
  await integral.click();

  await expect(result).toContainText("Checkout temporariamente indisponível");
  await expect(integral).toBeEnabled();
  await expect(result.locator('[data-lookup-payment-option="PARTE"]')).toBeEnabled();
  await expect(result.locator('a[href*="infinitepay"]')).toHaveCount(0);

  await integral.click();
  await expect.poll(() => paymentRequests).toBe(2);
  await expect(result.locator('a[href="https://checkout.infinitepay.io/dupla-consulta-teste"]')).toBeVisible();
});


test("permite tentar novamente o pagamento da dupla pela consulta após falha de rede", async ({ page }) => {
  await mockApi(page, {
    lookupData: {
      categoria: "Dupla Teste",
      pagamento: "PENDENTE",
      statusInscricao: "PENDENTE",
      periodoInscricaoAberto: true,
      dupla: true,
      atletaConsultadoId: 9879,
      valorTotalDupla: 240,
      atletas: [
        { nome: "Atleta Responsável", numeroInscricao: "403-1", numeroPlaca: "807" },
        { nome: "Atleta Parceiro", numeroInscricao: "403-2", numeroPlaca: "808" }
      ],
      documentosObrigatorios: []
    }
  });

  let paymentRequests = 0;
  await page.route(API + "/public/registration-payment-option", async route => {
    paymentRequests += 1;
    if (paymentRequests === 1) return route.abort("failed");
    return route.fulfill({ json: { sucesso: true, dados: {
      checkoutUrl: "https://checkout.infinitepay.io/dupla-rede-teste",
      valor: 240
    } } });
  });

  await page.goto("/");
  await page.locator("#lookupInput").fill(cpfValido);
  await page.locator("#lookupAccessCode").evaluate((el, value) => { el.value = value; }, "a".repeat(64));
  await page.locator("#lookupForm button[type='submit']").click();

  const result = page.locator("#lookupResult");
  const integral = result.locator('[data-lookup-payment-option="INTEGRAL"]');
  await expect(integral).toBeVisible();
  await integral.click();

  await expect(result).toContainText("Não foi possível conectar ao serviço de pagamento");
  await expect(integral).toBeEnabled();
  await expect(result.locator('[data-lookup-payment-option="PARTE"]')).toBeEnabled();
  await expect(result.locator('a[href*="infinitepay"]')).toHaveCount(0);

  await integral.click();
  await expect.poll(() => paymentRequests).toBe(2);
  await expect(result.locator('a[href="https://checkout.infinitepay.io/dupla-rede-teste"]')).toBeVisible();
});


test("bloqueia solicitações duplicadas ao gerar o pagamento da dupla", async ({ page }) => {
  await mockApi(page, {
    lookupData: {
      categoria: "Dupla Teste",
      pagamento: "PENDENTE",
      statusInscricao: "PENDENTE",
      periodoInscricaoAberto: true,
      dupla: true,
      atletaConsultadoId: 9880,
      valorTotalDupla: 240,
      atletas: [
        { nome: "Atleta Responsável", numeroInscricao: "404-1", numeroPlaca: "809" },
        { nome: "Atleta Parceiro", numeroInscricao: "404-2", numeroPlaca: "810" }
      ],
      documentosObrigatorios: []
    }
  });

  let paymentRequests = 0;
  await page.route(API + "/public/registration-payment-option", async route => {
    paymentRequests += 1;
    await new Promise(resolve => setTimeout(resolve, 500));
    return route.fulfill({ json: { sucesso: true, dados: {
      checkoutUrl: "https://checkout.infinitepay.io/dupla-sem-duplicidade",
      valor: 240
    } } });
  });

  await page.goto("/");
  await page.locator("#lookupInput").fill(cpfValido);
  await page.locator("#lookupAccessCode").evaluate((el, value) => { el.value = value; }, "a".repeat(64));
  await page.locator("#lookupForm button[type='submit']").click();

  const result = page.locator("#lookupResult");
  const integral = result.locator('[data-lookup-payment-option="INTEGRAL"]');
  const parte = result.locator('[data-lookup-payment-option="PARTE"]');
  await expect(integral).toBeVisible();
  await integral.click();

  await expect(integral).toBeDisabled();
  await expect(parte).toBeDisabled();
  await expect.poll(() => paymentRequests).toBe(1);
  await expect(result.locator('a[href="https://checkout.infinitepay.io/dupla-sem-duplicidade"]')).toBeVisible();
  expect(paymentRequests).toBe(1);
});


for (const [description, checkoutUrl] of [
  ["com credenciais embutidas", "https://usuario:senha@checkout.infinitepay.io/pagamento"],
  ["com porta alternativa", "https://checkout.infinitepay.io:8443/pagamento"]
]) {
  test(`bloqueia checkout InfinitePay ${description}`, async ({ page }) => {
    await mockApi(page, {
      registrationResponse: {
        numeroInscricao: "TESTE-CHECKOUT-RESTRITO",
        categoria: "Categoria Individual Teste",
        valor: 120,
        statusInscricao: "PENDENTE",
        checkoutUrl,
        orderNsu: "ORDER-CHECKOUT-RESTRITO",
        atletas: [{ nome: "Atleta Teste Automatizado" }],
        dupla: false
      }
    });
    await page.goto("/");
    await preencherAtletaIndividual(page);
    await page.locator("#btnToStep2").click();
    await expect(page.locator("#step2")).toHaveClass(/active/);
    await page.locator("#acceptTerms").check();
   await page.locator("#acceptPrivacyPolicy").check();
    await page.locator("#btnConfirmRegistration").click();

    await expect(page.locator("#step3")).toHaveClass(/active/);
    await expect(page.locator("#paymentActionsArea")).toContainText("checkout ainda não está disponível");
    await expect(page.locator("#btnProceedInfinitePay")).toHaveCount(0);
  });
}


for (const [description, checkoutUrl] of [
  ["com credenciais embutidas", "https://usuario:senha@checkout.infinitepay.io/pagamento"],
  ["com porta alternativa", "https://checkout.infinitepay.io:8443/pagamento"]
]) {
  test(`não exibe checkout salvo na consulta ${description}`, async ({ page }) => {
    await mockApi(page, {
      lookupData: {
        categoria: "Categoria Teste",
        pagamento: "PENDENTE",
        statusInscricao: "PENDENTE",
        periodoInscricaoAberto: true,
        dupla: false,
        checkoutUrl,
        atletas: [{ nome: "Atleta de Teste", numeroInscricao: "305-1", numeroPlaca: "706" }],
        documentosObrigatorios: []
      }
    });
    await page.goto("/");
    await page.locator("#lookupInput").fill(cpfValido);
  await page.locator("#lookupAccessCode").evaluate((el, value) => { el.value = value; }, "a".repeat(64));
    await page.locator("#lookupForm button[type='submit']").click();

    const result = page.locator("#lookupResult");
    await expect(result).toContainText("Inscrição localizada");
    await expect(result).toContainText("Aguardando pagamento");
    await expect(result.locator('a[href*="infinitepay"]')).toHaveCount(0);
    await expect(result.getByRole("link", { name: /pagar inscrição/i })).toHaveCount(0);
    await expect(result).toContainText("Não foi possível gerar o checkout agora");
  });
}


test("bloqueia checkout cujo domínio possui ponto final", async ({ page }) => {
  await mockApi(page, {
    registrationResponse: {
      numeroInscricao: "TESTE-CHECKOUT-PONTO-FINAL",
      categoria: "Categoria Individual Teste",
      valor: 120,
      statusInscricao: "PENDENTE",
      checkoutUrl: "https://checkout.infinitepay.io./pagamento",
      orderNsu: "ORDER-CHECKOUT-PONTO-FINAL",
      atletas: [{ nome: "Atleta Teste Automatizado" }],
      dupla: false
    }
  });
  await page.goto("/");
  await preencherAtletaIndividual(page);
  await page.locator("#btnToStep2").click();
  await expect(page.locator("#step2")).toHaveClass(/active/);
  await page.locator("#acceptTerms").check();
   await page.locator("#acceptPrivacyPolicy").check();
  await page.locator("#btnConfirmRegistration").click();

  await expect(page.locator("#step3")).toHaveClass(/active/);
  await expect(page.locator("#paymentActionsArea")).toContainText("checkout ainda não está disponível");
  await expect(page.locator("#btnProceedInfinitePay")).toHaveCount(0);
});

test("remove o acesso ao checkout quando o prazo de inscrição termina", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-16T11:00:00-03:00") });
  const registrations = await mockApi(page, { event: {
    event_date: "2027-11-21",
    start_date: "2020-01-01 00:00",
    registration_end_date: "2026-12-16 12:00"
  }});
  await page.goto("/");
  await preencherAtletaIndividual(page);
  await page.locator("#btnToStep2").click();
  await expect(page.locator("#step2")).toHaveClass(/active/);
  await page.locator("#acceptTerms").check();
   await page.locator("#acceptPrivacyPolicy").check();
  await page.locator("#btnConfirmRegistration").click();

  await expect(page.locator("#step3")).toHaveClass(/active/);
  await expect(page.locator("#btnProceedInfinitePay")).toBeVisible();
  expect(registrations).toHaveLength(1);

  await page.clock.fastForward("01:01:00");

  await expect(page.locator("#btnProceedInfinitePay")).toHaveCount(0);
  await expect(page.locator("#paymentActionsArea")).toContainText("O período de inscrições foi encerrado");
  await expect(page.locator("#countdownHeading")).toContainText("INSCRIÇÕES ENCERRADAS");
});

test("não exibe pagamento da parte do Atleta 2 após o encerramento das inscrições", async ({ page }) => {
  await mockApi(page, {
    lookupData: {
      categoria: "Dupla Teste",
      pagamento: "PENDENTE",
      statusInscricao: "PENDENTE",
      periodoInscricaoAberto: false,
      inscricoesEncerradas: true,
      dupla: true,
      isAtleta2: true,
      pagamentoIndividual: true,
      checkoutUrl: "https://checkout.infinitepay.io/parte-atleta2-teste",
      atletas: [
        { nome: "Atleta Responsável", numeroInscricao: "501-1", numeroPlaca: "901" },
        { nome: "Atleta Parceiro", numeroInscricao: "501-2", numeroPlaca: "902" }
      ],
      documentosObrigatorios: []
    }
  });

  await page.goto("/");
  await page.locator("#lookupInput").fill(cpfValido);
  await page.locator("#lookupAccessCode").evaluate((el, value) => { el.value = value; }, "a".repeat(64));
  await page.locator("#lookupForm button[type='submit']").click();

  const result = page.locator("#lookupResult");
  await expect(result).toContainText("Inscrição localizada");
  await expect(result).toContainText("O período de inscrições foi encerrado.");
  await expect(result.getByRole("link", { name: /pagar minha parte/i })).toHaveCount(0);
  await expect(result.locator('a[href*="infinitepay"]')).toHaveCount(0);
});

test("informa que a dupla aguarda concluir o cadastro do Atleta 2 após pagamento integral confirmado", async ({ page }) => {
  await mockApi(page, {
    lookupData: {
      categoria: "Dupla Teste",
      pagamento: "PAGO",
      statusInscricao: "PENDENTE",
      dupla: true,
      isAtleta2: false,
      duplaCompleta: false,
      opcaoPagamentoSelecionada: "INTEGRAL",
      valorTotalDupla: 240,
      atletas: [
        { nome: "Atleta Responsável", numeroInscricao: "601-1", numeroPlaca: "1001" },
        { nome: "Atleta Parceiro", numeroInscricao: "601-2", numeroPlaca: "1002" }
      ],
      documentosObrigatorios: []
    }
  });

  await page.goto("/");
  await page.locator("#lookupInput").fill(cpfValido);
  await page.locator("#lookupAccessCode").evaluate((el, value) => { el.value = value; }, "a".repeat(64));
  await page.locator("#lookupForm button[type='submit']").click();

  const result = page.locator("#lookupResult");
  await expect(result).toContainText("Inscrição localizada");
  await expect(result).toContainText("Pagamento confirmado");
  await expect(result).toContainText("Pagamento integral confirmado. A dupla ficará totalmente confirmada assim que o Atleta 2 concluir o cadastro e enviar os documentos.");
  await expect(result.locator('a[href*="infinitepay"]')).toHaveCount(0);
  await expect(result.getByRole("link", { name: /pagar/i })).toHaveCount(0);
  await expect(result.locator('[data-lookup-payment-option]')).toHaveCount(0);
});

test("Atleta 2 não recebe novo pedido de pagamento quando a dupla já foi paga integralmente", async ({ page }) => {
  await mockApi(page, {
    lookupData: {
      categoria: "Dupla Teste",
      pagamento: "PAGO",
      statusInscricao: "PENDENTE",
      dupla: true,
      isAtleta2: true,
      duplaCompleta: false,
      pagamentoIndividual: false,
      opcaoPagamentoSelecionada: "INTEGRAL",
      checkoutUrl: "https://checkout.infinitepay.io/nao-deve-pagar-novamente",
      atletas: [
        { nome: "Atleta Responsável", numeroInscricao: "701-1", numeroPlaca: "1101" },
        { nome: "Atleta Parceiro", numeroInscricao: "701-2", numeroPlaca: "1102" }
      ],
      documentosObrigatorios: []
    }
  });

  await page.goto("/");
  await page.locator("#lookupInput").fill(cpfValido);
  await page.locator("#lookupAccessCode").evaluate((el, value) => { el.value = value; }, "a".repeat(64));
  await page.locator("#lookupForm button[type='submit']").click();

  const result = page.locator("#lookupResult");
  await expect(result).toContainText("Inscrição localizada");
  await expect(result).toContainText("Pagamento confirmado");
  await expect(result).toContainText("O pagamento integral da dupla já foi confirmado pelo Atleta 1. Você não precisa pagar novamente.");
  await expect(result.locator('a[href*="infinitepay"]')).toHaveCount(0);
  await expect(result.getByRole("link", { name: /pagar/i })).toHaveCount(0);
  await expect(result.locator('[data-lookup-payment-option]')).toHaveCount(0);
});



test("Atleta 2 não recebe nova cobrança quando sua parte da dupla já foi paga", async ({ page }) => {
  await mockApi(page, {
    lookupData: {
      categoria: "Dupla Teste",
      pagamento: "PAGO",
      statusInscricao: "PENDENTE",
      dupla: true,
      isAtleta2: true,
      duplaCompleta: false,
      pagamentoIndividual: true,
      opcaoPagamentoSelecionada: "PARTE",
      checkoutUrl: "https://checkout.infinitepay.io/parte-ja-paga",
      atletas: [
        { nome: "Atleta Responsável", numeroInscricao: "801-1", numeroPlaca: "1201" },
        { nome: "Atleta Parceiro", numeroInscricao: "801-2", numeroPlaca: "1202" }
      ],
      documentosObrigatorios: []
    }
  });

  await page.goto("/");
  await page.locator("#lookupInput").fill(cpfValido);
  await page.locator("#lookupAccessCode").evaluate((el, value) => { el.value = value; }, "a".repeat(64));
  await page.locator("#lookupForm button[type='submit']").click();

  const result = page.locator("#lookupResult");
  await expect(result).toContainText("Inscrição localizada");
  await expect(result).toContainText("Pagamento confirmado");
  await expect(result).toContainText("Sua parte do pagamento está confirmada. Obrigado!");
  await expect(result.locator('a[href*="infinitepay"]')).toHaveCount(0);
  await expect(result.getByRole("link", { name: /pagar/i })).toHaveCount(0);
  await expect(result.locator('[data-lookup-payment-option]')).toHaveCount(0);
});


test("Atleta 1 não recebe nova cobrança quando sua parte da dupla já foi paga", async ({ page }) => {
  await mockApi(page, {
    lookupData: {
      categoria: "Dupla Teste",
      pagamento: "PAGO",
      statusInscricao: "PENDENTE",
      dupla: true,
      isAtleta2: false,
      duplaCompleta: false,
      pagamentoIndividual: true,
      opcaoPagamentoSelecionada: "PARTE",
      checkoutUrl: "https://checkout.infinitepay.io/parte-atleta1-ja-paga",
      atletas: [
        { nome: "Atleta Responsável", numeroInscricao: "901-1", numeroPlaca: "1301" },
        { nome: "Atleta Parceiro", numeroInscricao: "901-2", numeroPlaca: "1302" }
      ],
      documentosObrigatorios: []
    }
  });

  await page.goto("/");
  await page.locator("#lookupInput").fill(cpfValido);
  await page.locator("#lookupAccessCode").evaluate((el, value) => { el.value = value; }, "a".repeat(64));
  await page.locator("#lookupForm button[type='submit']").click();

  const result = page.locator("#lookupResult");
  await expect(result).toContainText("Inscrição localizada");
  await expect(result).toContainText("Pagamento confirmado");
  await expect(result).toContainText("Sua parte está paga. A confirmação da dupla depende do pagamento e da conclusão do cadastro do Atleta 2.");
  await expect(result.locator('a[href*="infinitepay"]')).toHaveCount(0);
  await expect(result.getByRole("link", { name: /pagar/i })).toHaveCount(0);
  await expect(result.locator("[data-lookup-payment-option]")).toHaveCount(0);
});



test("Atleta 2 continua podendo pagar sua parte após o Atleta 1 pagar individualmente", async ({ page }) => {
  await mockApi(page, {
    lookupData: {
      categoria: "Dupla Teste",
      pagamento: "PENDENTE",
      statusInscricao: "PENDENTE",
      dupla: true,
      isAtleta2: true,
      duplaCompleta: false,
      pagamentoIndividual: true,
      opcaoPagamentoSelecionada: "PARTE",
      checkoutUrl: "https://checkout.infinitepay.io/parte-atleta2-pendente",
      atletas: [
        { nome: "Atleta Responsável", numeroInscricao: "1101-1", numeroPlaca: "1501" },
        { nome: "Atleta Parceiro", numeroInscricao: "1101-2", numeroPlaca: "1502" }
      ],
      documentosObrigatorios: []
    }
  });

  await page.goto("/");
  await page.locator("#lookupInput").fill(cpfValido);
  await page.locator("#lookupAccessCode").evaluate((el, value) => { el.value = value; }, "a".repeat(64));
  await page.locator("#lookupForm button[type='submit']").click();

  const result = page.locator("#lookupResult");
  await expect(result).toContainText("Inscrição localizada");
  await expect(result).toContainText("Aguardando pagamento");
  await expect(result).toContainText("O Atleta 1 pagou apenas a própria parte. Realize o pagamento da sua parte para concluir a inscrição da dupla.");
  await expect(result.getByRole("link", { name: /pagar minha parte/i })).toHaveAttribute("href", "https://checkout.infinitepay.io/parte-atleta2-pendente");
  await expect(result).not.toContainText("Pagamento confirmado");
});


test("Atleta 1 continua podendo pagar sua parte quando o pagamento da dupla é dividido", async ({ page }) => {
  await mockApi(page, {
    lookupData: {
      categoria: "Dupla Teste",
      pagamento: "PENDENTE",
      statusInscricao: "PENDENTE",
      dupla: true,
      isAtleta2: false,
      duplaCompleta: false,
      pagamentoIndividual: true,
      opcaoPagamentoSelecionada: "PARTE",
      checkoutUrl: "https://checkout.infinitepay.io/parte-atleta1-pendente",
      atletas: [
        { nome: "Atleta Responsável", numeroInscricao: "1001-1", numeroPlaca: "1401" },
        { nome: "Atleta Parceiro", numeroInscricao: "1001-2", numeroPlaca: "1402" }
      ],
      documentosObrigatorios: []
    }
  });

  await page.goto("/");
  await page.locator("#lookupInput").fill(cpfValido);
  await page.locator("#lookupAccessCode").evaluate((el, value) => { el.value = value; }, "a".repeat(64));
  await page.locator("#lookupForm button[type='submit']").click();

  const result = page.locator("#lookupResult");
  await expect(result).toContainText("Inscrição localizada");
  await expect(result).toContainText("Aguardando pagamento");
  await expect(result).toContainText("Finalize o pagamento conforme a opção escolhida para a dupla.");
  await expect(result.getByRole("link", { name: /pagar minha parte/i })).toHaveAttribute("href", "https://checkout.infinitepay.io/parte-atleta1-pendente");
  await expect(result).not.toContainText("Pagamento confirmado");
});

test("formulário dinâmico do Atleta 2 se adapta a telas estreitas sem rolagem horizontal", async ({ page }) => {
  await mockApi(page, {
    lookupData: {
      categoria: "Dupla Teste",
      pagamento: "PENDENTE",
      statusInscricao: "PENDENTE",
      dupla: true,
      precisaCompletarCadastro: true,
      aguardandoPagamentoAtleta1: false,
      isAtleta2: true,
      atletas: [{ nome: "Atleta Responsável", numeroInscricao: "500-1" }],
      documentosObrigatorios: []
    }
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");
  await page.locator("#lookupInput").fill(cpfValido);
  await page.locator("#lookupAccessCode").evaluate((el, value) => { el.value = value; }, "a".repeat(64));
  await page.locator("#lookupForm button[type='submit']").click();

  const form = page.locator("#completePairAthleteForm");
  await expect(form).toBeVisible();
  await expect.poll(() => form.locator(".fields-grid").evaluate(el =>
    getComputedStyle(el).gridTemplateColumns.trim().split(/\s+/).length
  )).toBe(1);
  const formBox = await form.boundingBox();
  expect(formBox).not.toBeNull();
  expect(formBox.x).toBeGreaterThanOrEqual(0);
  expect(formBox.x + formBox.width).toBeLessThanOrEqual(360);
  const overflowingFields = await form.locator("input, select, button").evaluateAll(elements =>
    elements.filter(el => {
      const rect = el.getBoundingClientRect();
      return rect.left < 0 || rect.right > window.innerWidth;
    }).map(el => el.outerHTML)
  );
  expect(overflowingFields).toEqual([]);
});

test("indicador de foco continua visível no modo de alto contraste", async ({ page }) => {
  await mockApi(page);
  await page.emulateMedia({ forcedColors: "active" });
  await page.goto("/");
  const input = page.locator("#lookupInput");
  await input.focus();
  await expect.poll(() => input.evaluate(el => {
    const style = getComputedStyle(el);
    return {
      forcedColors: matchMedia("(forced-colors: active)").matches,
      outlineStyle: style.outlineStyle,
      outlineWidth: Number.parseFloat(style.outlineWidth)
    };
  })).toMatchObject({
    forcedColors: true,
    outlineStyle: "solid"
  });
  await expect.poll(() => input.evaluate(el => Number.parseFloat(getComputedStyle(el).outlineWidth))).toBeGreaterThanOrEqual(2);
});

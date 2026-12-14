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
        event_date: "2027-11-21",
        start_date: "2026-01-01 00:00",
        registration_end_date: "2027-11-20 23:59"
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
      return route.fulfill({ json: { sucesso: true, dados: { categorias: categories } } });
    }
    if (path === "/public/registration-check") {
      return route.fulfill({ json: { sucesso: true, dados: { jaCadastrado: false } } });
    }
    if (path === "/public/registrations" && route.request().method() === "POST") {
      const payload = route.request().postDataJSON();
      registrations.push(payload);
      return route.fulfill({ json: { sucesso: true, dados: {
        numeroInscricao: "TESTE-0001",
        categoria: payload.categoria,
        valor: 120,
        statusInscricao: "PENDENTE",
        checkoutUrl: "https://checkout.infinitepay.io/teste-nao-real",
        orderNsu: "ORDER-TESTE-0001",
        atletas: [{ nome: payload.nome || payload.atletas?.[0]?.nome || "Atleta de Teste" }],
        dupla: false
      } } });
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

async function preencherAtletaIndividual(page) {
  await page.locator("#categorySelect").selectOption("categoria-teste");
  await page.locator("#a1Nome").fill("Atleta Teste Automatizado");
  await page.locator("#a1Cpf").fill(cpfValido);
  await page.locator("#a1Nascimento").fill("1990-05-15");
  await page.locator("#a1Sexo").selectOption("Masculino");
  await page.locator("#a1Telefone").fill("(85) 99999-1111");
  await page.locator("#a1Email").fill("teste@example.com");
  await page.locator("#a1Estado").selectOption("CE");
  await expect(page.locator("#a1Cidade")).toBeEnabled();
  await page.locator("#a1Cidade").selectOption("Itaitinga");
}

test("site abre e carrega categorias usando somente API simulada", async ({ page }) => {
  await mockApi(page);
  await page.goto("/");
  await expect(page.locator("#categorySelect option[value='categoria-teste']")).toHaveCount(1);
  await expect(page.locator("#categoryLoadError")).toBeHidden();
  await expect(page.locator("#countdownHeading")).toContainText("INSCRIÇÕES");
});

test("formulário impede avançar sem categoria e dados obrigatórios", async ({ page }) => {
  await mockApi(page);
  await page.goto("/");
  await page.locator("#btnToStep2").click();
  await expect(page.locator("#step1Error")).toContainText("Selecione uma categoria");
  await expect(page.locator("#step2")).not.toHaveClass(/active/);
});

test("inscrição individual percorre revisão e confirmação com API simulada", async ({ page }) => {
  const registrations = await mockApi(page);
  await page.goto("/");
  await preencherAtletaIndividual(page);

  await page.locator("#btnToStep2").click();
  await expect(page.locator("#step2")).toHaveClass(/active/);
  await expect(page.locator("#reviewContent")).toContainText("Atleta Teste Automatizado");

  await page.locator("#acceptTerms").check();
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

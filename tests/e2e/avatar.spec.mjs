import { test, expect } from "@playwright/test";

async function prepareAvatar(page) {
  await page.route("**/public/categories**", route => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({
      sucesso: true,
      dados: { categorias: [{ name: "Sport Masculino" }, { name: "Sport Feminino" }] }
    })
  }));
  await page.goto("/avatar.html");
  await expect(page.locator("#avatarCategory")).toContainText("Sport Masculino");
  await expect(page.locator("#avatarCanvas")).toHaveJSProperty("width", 1080);
  await expect(page.locator("#avatarCanvas")).toHaveJSProperty("height", 1920);
}

async function createPhotoFile(page) {
  const dataUrl = await page.evaluate(() => {
    const source = document.createElement("canvas");
    source.width = 600;
    source.height = 400;
    const context = source.getContext("2d");
    const gradient = context.createLinearGradient(0, 0, 600, 400);
    gradient.addColorStop(0, "#f00");
    gradient.addColorStop(0.5, "#0f0");
    gradient.addColorStop(1, "#00f");
    context.fillStyle = gradient;
    context.fillRect(0, 0, 600, 400);
    context.fillStyle = "#fff";
    context.fillRect(40, 40, 120, 120);
    context.fillStyle = "#000";
    context.fillRect(420, 220, 140, 140);
    return source.toDataURL("image/png");
  });
  return {
    name: "foto-teste.png",
    mimeType: "image/png",
    buffer: Buffer.from(dataUrl.split(",")[1], "base64")
  };
}

test("avatar inicia sem foto, com zoom e download desabilitados", async ({ page }) => {
  await prepareAvatar(page);
  await expect(page.locator("#avatarZoom")).toBeDisabled();
  await expect(page.locator("#btnDownloadAvatar")).toBeDisabled();
  await expect(page.locator("#avatarEmpty")).toBeVisible();
  await expect(page.locator("#avatarCategory")).toContainText("Sport Feminino");
});

test("carrega foto local e a barra de zoom atualiza a prévia", async ({ page }) => {
  await prepareAvatar(page);
  await page.locator("#avatarName").fill("Caio Teste");
  await page.locator("#avatarCategory").selectOption({ label: "Sport Masculino" });
  await page.locator("#avatarPhoto").setInputFiles(await createPhotoFile(page));

  const zoom = page.locator("#avatarZoom");
  await expect(zoom).toBeEnabled();
  await expect(page.locator("#btnDownloadAvatar")).toBeEnabled();
  await expect(page.locator("#avatarEmpty")).toBeHidden();
  await expect(page.locator("#avatarMessage")).toContainText("Foto carregada");

  const before = await page.locator("#avatarCanvas").evaluate(canvas => canvas.toDataURL("image/png"));
  await zoom.evaluate(element => {
    element.value = "1.4";
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(zoom).toHaveValue("1.4");
  const after = await page.locator("#avatarCanvas").evaluate(canvas => canvas.toDataURL("image/png"));
  expect(after).not.toBe(before);
});

test("barra de zoom respeita os limites configurados", async ({ page }) => {
  await prepareAvatar(page);
  await page.locator("#avatarPhoto").setInputFiles(await createPhotoFile(page));
  const zoom = page.locator("#avatarZoom");
  await expect(zoom).toBeEnabled();
  await expect(zoom).toHaveAttribute("min", "0.5");
  await expect(zoom).toHaveAttribute("max", "1.5");
  await expect(zoom).toHaveAttribute("step", "0.01");
});

test("gera o arquivo JPEG do avatar com nome seguro", async ({ page }) => {
  await prepareAvatar(page);
  await page.locator("#avatarName").fill("Caio Teste");
  await page.locator("#avatarPhoto").setInputFiles(await createPhotoFile(page));
  const downloadPromise = page.waitForEvent("download");
  await page.locator("#btnDownloadAvatar").click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("itaitinga-mtb-avatar-caio-teste.jpg");
  await expect(page.locator("#avatarMessage")).toContainText("1080 × 1920");
});

test("rejeita formato de arquivo não permitido sem habilitar o zoom", async ({ page }) => {
  await prepareAvatar(page);
  await page.locator("#avatarPhoto").setInputFiles({
    name: "arquivo.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("não é uma imagem")
  });
  await expect(page.locator("#avatarMessage")).toContainText("Escolha uma imagem JPG, PNG ou WEBP");
  await expect(page.locator("#avatarZoom")).toBeDisabled();
  await expect(page.locator("#btnDownloadAvatar")).toBeDisabled();
});


test("arrastar a foto altera o enquadramento da prévia", async ({ page }) => {
  await prepareAvatar(page);
  await page.locator("#avatarPhoto").setInputFiles(await createPhotoFile(page));
  await expect(page.locator("#avatarZoom")).toBeEnabled();

  const canvas = page.locator("#avatarCanvas");
  const before = await canvas.evaluate(element => element.toDataURL("image/png"));
  const bounds = await canvas.boundingBox();
  const startX = bounds.x + bounds.width / 2;
  const startY = bounds.y + bounds.height / 2;

  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX + 45, startY + 25, { steps: 4 });
  await page.mouse.up();

  const after = await canvas.evaluate(element => element.toDataURL("image/png"));
  expect(after).not.toBe(before);
});

test("rejeita foto acima do limite de 15 MB", async ({ page }) => {
  await prepareAvatar(page);
  await page.locator("#avatarPhoto").setInputFiles({
    name: "foto-grande.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.alloc(15 * 1024 * 1024 + 1)
  });
  await expect(page.locator("#avatarMessage")).toContainText("no máximo 15 MB");
  await expect(page.locator("#avatarZoom")).toBeDisabled();
  await expect(page.locator("#btnDownloadAvatar")).toBeDisabled();
});

test("informa quando não consegue abrir uma imagem corrompida", async ({ page }) => {
  await prepareAvatar(page);
  await page.locator("#avatarPhoto").setInputFiles({
    name: "foto-corrompida.png",
    mimeType: "image/png",
    buffer: Buffer.from("arquivo PNG inválido")
  });
  await expect(page.locator("#avatarMessage")).toContainText("Não foi possível abrir essa imagem.");
  await expect(page.locator("#avatarZoom")).toBeDisabled();
  await expect(page.locator("#btnDownloadAvatar")).toBeDisabled();
});

test("atualiza a arte quando nome, equipe e categoria são alterados", async ({ page }) => {
  await prepareAvatar(page);
  await page.locator("#avatarPhoto").setInputFiles(await createPhotoFile(page));

  const canvas = page.locator("#avatarCanvas");
  const initial = await canvas.evaluate(element => element.toDataURL("image/png"));

  await page.locator("#avatarName").fill("Atleta de Teste");
  const withName = await canvas.evaluate(element => element.toDataURL("image/png"));
  expect(withName).not.toBe(initial);

  await page.locator("#avatarTeam").fill("Equipe MTB");
  const withTeam = await canvas.evaluate(element => element.toDataURL("image/png"));
  expect(withTeam).not.toBe(withName);

  await page.locator("#avatarCategory").selectOption({ label: "Sport Feminino" });
  const withCategory = await canvas.evaluate(element => element.toDataURL("image/png"));
  expect(withCategory).not.toBe(withTeam);
});

test("substituir a foto reinicia zoom e enquadramento", async ({ page }) => {
  await prepareAvatar(page);
  const photoInput = page.locator("#avatarPhoto");
  await photoInput.setInputFiles(await createPhotoFile(page));

  const zoom = page.locator("#avatarZoom");
  await expect(zoom).toBeEnabled();
  await zoom.evaluate(element => {
    element.value = "1.4";
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(zoom).toHaveValue("1.4");

  const canvas = page.locator("#avatarCanvas");
  const beforeReplacement = await canvas.evaluate(element => element.toDataURL("image/png"));
  await photoInput.setInputFiles({
    name: "segunda-foto.png",
    mimeType: "image/png",
    buffer: await createPhotoFile(page).then(file => file.buffer)
  });

  await expect(zoom).toHaveValue("1");
  await expect(page.locator("#avatarMessage")).toContainText("Foto carregada");
  const afterReplacement = await canvas.evaluate(element => element.toDataURL("image/png"));
  expect(afterReplacement).not.toBe(beforeReplacement);
});

test("exporta com nome acentuado e caracteres especiais convertido para nome seguro", async ({ page }) => {
  await prepareAvatar(page);
  await page.locator("#avatarName").fill("João da Silva #27");
  await page.locator("#avatarPhoto").setInputFiles(await createPhotoFile(page));

  const downloadPromise = page.waitForEvent("download");
  await page.locator("#btnDownloadAvatar").click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("itaitinga-mtb-avatar-joao-da-silva-27.jpg");
});

test("usa nome padrão quando o campo do atleta está vazio", async ({ page }) => {
  await prepareAvatar(page);
  await page.locator("#avatarPhoto").setInputFiles(await createPhotoFile(page));

  const downloadPromise = page.waitForEvent("download");
  await page.locator("#btnDownloadAvatar").click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("itaitinga-mtb-avatar-atleta.jpg");
});

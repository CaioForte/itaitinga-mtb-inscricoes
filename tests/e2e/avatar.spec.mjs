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

async function createPhotoFile(page, width = 600, height = 400) {
  const dataUrl = await page.evaluate(({ width, height }) => {
    const source = document.createElement("canvas");
    source.width = width;
    source.height = height;
    const context = source.getContext("2d");
    const gradient = context.createLinearGradient(0, 0, width, height);
    gradient.addColorStop(0, "#f00");
    gradient.addColorStop(0.5, "#0f0");
    gradient.addColorStop(1, "#00f");
    context.fillStyle = gradient;
    context.fillRect(0, 0, width, height);
    context.fillStyle = "#fff";
    context.fillRect(40, 40, 120, 120);
    context.fillStyle = "#000";
    context.fillRect(420, 220, 140, 140);
    return source.toDataURL("image/png");
  }, { width, height });
  return {
    name: "foto-teste.png",
    mimeType: "image/png",
    buffer: Buffer.from(dataUrl.split(",")[1], "base64")
  };
}

async function readDownload(download) {
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks);
}

function readJpegDimensions(bytes) {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    throw new Error("O arquivo exportado não possui assinatura JPEG.");
  }

  const startOfFrameMarkers = new Set([
    0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7,
    0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf
  ]);

  let offset = 2;
  while (offset < bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset++;
      continue;
    }
    while (bytes[offset] === 0xff) offset++;
    const marker = bytes[offset++];

    if (marker === 0xd9 || marker === 0xda) break;
    if (offset + 1 >= bytes.length) break;

    const segmentLength = bytes.readUInt16BE(offset);
    if (startOfFrameMarkers.has(marker)) {
      return {
        height: bytes.readUInt16BE(offset + 3),
        width: bytes.readUInt16BE(offset + 5)
      };
    }
    if (segmentLength < 2) break;
    offset += segmentLength;
  }

  throw new Error("Não foi possível localizar as dimensões no JPEG exportado.");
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

test("mantém o enquadramento sem distorção em fotos verticais, horizontais e quadradas", async ({ page }) => {
  await prepareAvatar(page);
  const photoInput = page.locator("#avatarPhoto");
  const canvas = page.locator("#avatarCanvas");
  const previews = [];

  for (const [width, height] of [[400, 800], [1200, 600], [600, 600]]) {
    await photoInput.setInputFiles(await createPhotoFile(page, width, height));
    await expect(page.locator("#avatarMessage")).toContainText("Foto carregada");
    await expect(page.locator("#avatarZoom")).toHaveValue("1");
    await expect(page.locator("#btnDownloadAvatar")).toBeEnabled();

    const dimensions = await canvas.evaluate(element => ({
      width: element.width,
      height: element.height
    }));
    expect(dimensions).toEqual({ width: 1080, height: 1920 });
    previews.push(await canvas.evaluate(element => element.toDataURL("image/png")));
  }

  expect(new Set(previews).size).toBe(3);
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

test("arquivo baixado é um JPEG íntegro de 1080 × 1920", async ({ page }) => {
  await prepareAvatar(page);
  await page.locator("#avatarPhoto").setInputFiles(await createPhotoFile(page));

  const downloadPromise = page.waitForEvent("download");
  await page.locator("#btnDownloadAvatar").click();
  const download = await downloadPromise;
  const bytes = await readDownload(download);

  expect(bytes.length).toBeGreaterThan(1000);
  expect(bytes[0]).toBe(0xff);
  expect(bytes[1]).toBe(0xd8);
  expect(bytes.at(-2)).toBe(0xff);
  expect(bytes.at(-1)).toBe(0xd9);
  expect(readJpegDimensions(bytes)).toEqual({ width: 1080, height: 1920 });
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

test("interromper o arraste cancela o movimento da foto", async ({ page }) => {
  await prepareAvatar(page);
  await page.locator("#avatarPhoto").setInputFiles(await createPhotoFile(page));

  const canvas = page.locator("#avatarCanvas");
  const bounds = await canvas.boundingBox();
  const startX = bounds.x + bounds.width / 2;
  const startY = bounds.y + bounds.height / 2;

  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX + 35, startY + 20, { steps: 3 });

  await canvas.dispatchEvent("pointercancel", {
    pointerId: 1,
    pointerType: "mouse",
    isPrimary: true
  });

  const afterCancel = await canvas.evaluate(element => element.toDataURL("image/png"));
  await page.mouse.move(startX + 110, startY + 90, { steps: 3 });
  const afterFurtherMovement = await canvas.evaluate(element => element.toDataURL("image/png"));

  expect(afterFurtherMovement).toBe(afterCancel);
  await page.mouse.up();
});

test("arquivo inválido não apaga o avatar já carregado", async ({ page }) => {
  await prepareAvatar(page);
  const photoInput = page.locator("#avatarPhoto");
  await photoInput.setInputFiles(await createPhotoFile(page));

  const canvas = page.locator("#avatarCanvas");
  const before = await canvas.evaluate(element => element.toDataURL("image/png"));
  await photoInput.setInputFiles({
    name: "substituicao.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("arquivo inválido")
  });

  await expect(page.locator("#avatarMessage")).toContainText("Escolha uma imagem JPG, PNG ou WEBP");
  await expect(page.locator("#avatarZoom")).toBeEnabled();
  await expect(page.locator("#btnDownloadAvatar")).toBeEnabled();
  const after = await canvas.evaluate(element => element.toDataURL("image/png"));
  expect(after).toBe(before);
});

test("imagem corrompida não substitui a foto válida já carregada", async ({ page }) => {
  await prepareAvatar(page);
  const photoInput = page.locator("#avatarPhoto");
  await photoInput.setInputFiles(await createPhotoFile(page));

  const canvas = page.locator("#avatarCanvas");
  const before = await canvas.evaluate(element => element.toDataURL("image/png"));
  await photoInput.setInputFiles({
    name: "substituicao-corrompida.png",
    mimeType: "image/png",
    buffer: Buffer.from("conteúdo que não é uma imagem PNG")
  });

  await expect(page.locator("#avatarMessage")).toContainText("Não foi possível abrir essa imagem.");
  await expect(page.locator("#avatarZoom")).toBeEnabled();
  await expect(page.locator("#btnDownloadAvatar")).toBeEnabled();
  const after = await canvas.evaluate(element => element.toDataURL("image/png"));
  expect(after).toBe(before);
});

test("arquivo acima de 15 MB não apaga o avatar já carregado", async ({ page }) => {
  await prepareAvatar(page);
  const photoInput = page.locator("#avatarPhoto");
  await photoInput.setInputFiles(await createPhotoFile(page));

  const canvas = page.locator("#avatarCanvas");
  const before = await canvas.evaluate(element => element.toDataURL("image/png"));
  await photoInput.setInputFiles({
    name: "substituicao-grande.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.alloc(15 * 1024 * 1024 + 1)
  });

  await expect(page.locator("#avatarMessage")).toContainText("no máximo 15 MB");
  await expect(page.locator("#avatarZoom")).toBeEnabled();
  await expect(page.locator("#btnDownloadAvatar")).toBeEnabled();
  const after = await canvas.evaluate(element => element.toDataURL("image/png"));
  expect(after).toBe(before);
});

test("aceita imagem WEBP e habilita os controles do avatar", async ({ page }) => {
  await prepareAvatar(page);
  const dataUrl = await page.evaluate(() => {
    const source = document.createElement("canvas");
    source.width = 600;
    source.height = 400;
    const context = source.getContext("2d");
    context.fillStyle = "#3478c8";
    context.fillRect(0, 0, source.width, source.height);
    return source.toDataURL("image/webp");
  });
  expect(dataUrl.startsWith("data:image/webp")).toBeTruthy();

  await page.locator("#avatarPhoto").setInputFiles({
    name: "foto-teste.webp",
    mimeType: "image/webp",
    buffer: Buffer.from(dataUrl.split(",")[1], "base64")
  });

  await expect(page.locator("#avatarMessage")).toContainText("Foto carregada");
  await expect(page.locator("#avatarZoom")).toBeEnabled();
  await expect(page.locator("#btnDownloadAvatar")).toBeEnabled();
  await expect(page.locator("#avatarEmpty")).toBeHidden();
});

test("permite carregar uma foto válida após rejeitar formato inválido", async ({ page }) => {
  await prepareAvatar(page);
  const photoInput = page.locator("#avatarPhoto");

  await photoInput.setInputFiles({
    name: "arquivo-invalido.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("não é uma imagem")
  });
  await expect(page.locator("#avatarMessage")).toContainText("Escolha uma imagem JPG, PNG ou WEBP");
  await expect(page.locator("#avatarZoom")).toBeDisabled();

  await photoInput.setInputFiles(await createPhotoFile(page));
  await expect(page.locator("#avatarMessage")).toContainText("Foto carregada");
  await expect(page.locator("#avatarZoom")).toBeEnabled();
  await expect(page.locator("#btnDownloadAvatar")).toBeEnabled();
  await expect(page.locator("#avatarEmpty")).toBeHidden();
});

test("zoom mínimo e máximo alteram a prévia dentro da faixa permitida", async ({ page }) => {
  await prepareAvatar(page);
  await page.locator("#avatarPhoto").setInputFiles(await createPhotoFile(page));

  const zoom = page.locator("#avatarZoom");
  const canvas = page.locator("#avatarCanvas");
  await expect(zoom).toBeEnabled();

  await zoom.evaluate(element => {
    element.value = element.min;
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(zoom).toHaveValue("0.5");
  const minimumPreview = await canvas.evaluate(element => element.toDataURL("image/png"));

  await zoom.evaluate(element => {
    element.value = element.max;
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(zoom).toHaveValue("1.5");
  const maximumPreview = await canvas.evaluate(element => element.toDataURL("image/png"));

  expect(maximumPreview).not.toBe(minimumPreview);
});

test("permite baixar o avatar após recuperar de um arquivo inválido", async ({ page }) => {
  await prepareAvatar(page);
  const photoInput = page.locator("#avatarPhoto");

  await photoInput.setInputFiles({
    name: "arquivo-invalido.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("não é uma imagem")
  });
  await expect(page.locator("#avatarMessage")).toContainText("Escolha uma imagem JPG, PNG ou WEBP");

  await photoInput.setInputFiles(await createPhotoFile(page));
  await expect(page.locator("#avatarMessage")).toContainText("Foto carregada");
  await expect(page.locator("#btnDownloadAvatar")).toBeEnabled();

  const downloadPromise = page.waitForEvent("download");
  await page.locator("#btnDownloadAvatar").click();
  const download = await downloadPromise;
  const bytes = await readDownload(download);

  expect(download.suggestedFilename()).toBe("itaitinga-mtb-avatar-atleta.jpg");
  expect(bytes[0]).toBe(0xff);
  expect(bytes[1]).toBe(0xd8);
  expect(readJpegDimensions(bytes)).toEqual({ width: 1080, height: 1920 });
});

test("alterar o zoom após recuperar de upload inválido atualiza a prévia", async ({ page }) => {
  await prepareAvatar(page);
  const photoInput = page.locator("#avatarPhoto");

  await photoInput.setInputFiles({
    name: "arquivo-invalido.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("não é uma imagem")
  });
  await expect(page.locator("#avatarMessage")).toContainText("Escolha uma imagem JPG, PNG ou WEBP");

  await photoInput.setInputFiles(await createPhotoFile(page));
  await expect(page.locator("#avatarMessage")).toContainText("Foto carregada");

  const zoom = page.locator("#avatarZoom");
  const canvas = page.locator("#avatarCanvas");
  await expect(zoom).toBeEnabled();
  const before = await canvas.evaluate(element => element.toDataURL("image/png"));

  await zoom.evaluate(element => {
    element.value = "1.25";
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });

  await expect(zoom).toHaveValue("1.25");
  const after = await canvas.evaluate(element => element.toDataURL("image/png"));
  expect(after).not.toBe(before);
  await expect(page.locator("#btnDownloadAvatar")).toBeEnabled();
});

test("mantém o avatar disponível para download após alterar o zoom mínimo e máximo", async ({ page }) => {
  await prepareAvatar(page);
  await page.locator("#avatarPhoto").setInputFiles(await createPhotoFile(page));

  const zoom = page.locator("#avatarZoom");
  await expect(zoom).toBeEnabled();

  for (const value of ["0.5", "1.5"]) {
    await zoom.evaluate((element, nextValue) => {
      element.value = nextValue;
      element.dispatchEvent(new Event("input", { bubbles: true }));
    }, value);
    await expect(zoom).toHaveValue(value);
    await expect(page.locator("#btnDownloadAvatar")).toBeEnabled();
  }

  const downloadPromise = page.waitForEvent("download");
  await page.locator("#btnDownloadAvatar").click();
  const download = await downloadPromise;
  const bytes = await readDownload(download);

  expect(bytes.length).toBeGreaterThan(1000);
  expect(bytes[0]).toBe(0xff);
  expect(bytes[1]).toBe(0xd8);
  expect(readJpegDimensions(bytes)).toEqual({ width: 1080, height: 1920 });
});

test("novo upload redefine zoom após exportação nos extremos", async ({ page }) => {
  await prepareAvatar(page);
  const photoInput = page.locator("#avatarPhoto");
  const zoom = page.locator("#avatarZoom");

  await photoInput.setInputFiles(await createPhotoFile(page));
  await expect(zoom).toBeEnabled();
  await zoom.evaluate(element => {
    element.value = "1.5";
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(zoom).toHaveValue("1.5");

  const downloadPromise = page.waitForEvent("download");
  await page.locator("#btnDownloadAvatar").click();
  await downloadPromise;

  await photoInput.setInputFiles({
    name: "segunda-foto.png",
    mimeType: "image/png",
    buffer: await createPhotoFile(page, 800, 500).then(file => file.buffer)
  });

  await expect(page.locator("#avatarMessage")).toContainText("Foto carregada");
  await expect(zoom).toHaveValue("1");
  await expect(page.locator("#btnDownloadAvatar")).toBeEnabled();
});


test("usa nome padrão no download quando o nome preenchido é apagado", async ({ page }) => {
  await prepareAvatar(page);
  const name = page.locator("#avatarName");
  await name.fill("Atleta Temporário");
  await name.fill("");
  await page.locator("#avatarPhoto").setInputFiles(await createPhotoFile(page));

  const downloadPromise = page.waitForEvent("download");
  await page.locator("#btnDownloadAvatar").click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("itaitinga-mtb-avatar-atleta.jpg");
});


test("mantém o zoom e a foto atuais ao alterar nome e equipe antes do download", async ({ page }) => {
  await prepareAvatar(page);
  await page.locator("#avatarPhoto").setInputFiles(await createPhotoFile(page));

  const zoom = page.locator("#avatarZoom");
  const canvas = page.locator("#avatarCanvas");
  await zoom.evaluate(element => {
    element.value = "1.3";
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(zoom).toHaveValue("1.3");

  const beforeTextChanges = await canvas.evaluate(element => element.toDataURL("image/png"));
  await page.locator("#avatarName").fill("Atleta Atualizado");
  await page.locator("#avatarTeam").fill("Equipe de Teste");
  await expect(zoom).toHaveValue("1.3");
  const afterTextChanges = await canvas.evaluate(element => element.toDataURL("image/png"));
  expect(afterTextChanges).not.toBe(beforeTextChanges);

  const downloadPromise = page.waitForEvent("download");
  await page.locator("#btnDownloadAvatar").click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("itaitinga-mtb-avatar-atleta-atualizado.jpg");
  const bytes = await readDownload(download);
  expect(readJpegDimensions(bytes)).toEqual({ width: 1080, height: 1920 });
});


test("mantém foto, zoom e download ao alternar entre categorias", async ({ page }) => {
  await prepareAvatar(page);
  await page.locator("#avatarPhoto").setInputFiles(await createPhotoFile(page));

  const zoom = page.locator("#avatarZoom");
  const canvas = page.locator("#avatarCanvas");
  await zoom.evaluate(element => {
    element.value = "1.2";
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(zoom).toHaveValue("1.2");

  const before = await canvas.evaluate(element => element.toDataURL("image/png"));
  await page.locator("#avatarCategory").selectOption({ label: "Sport Feminino" });
  await expect(zoom).toHaveValue("1.2");
  await expect(page.locator("#btnDownloadAvatar")).toBeEnabled();
  const after = await canvas.evaluate(element => element.toDataURL("image/png"));
  expect(after).not.toBe(before);

  const downloadPromise = page.waitForEvent("download");
  await page.locator("#btnDownloadAvatar").click();
  const download = await downloadPromise;
  const bytes = await readDownload(download);
  expect(download.suggestedFilename()).toBe("itaitinga-mtb-avatar-atleta.jpg");
  expect(readJpegDimensions(bytes)).toEqual({ width: 1080, height: 1920 });
});


test("preserva foto e zoom ao editar o nome do atleta repetidamente", async ({ page }) => {
  await prepareAvatar(page);
  await page.locator("#avatarPhoto").setInputFiles(await createPhotoFile(page));

  const zoom = page.locator("#avatarZoom");
  const canvas = page.locator("#avatarCanvas");
  await zoom.evaluate(element => {
    element.value = "1.35";
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(zoom).toHaveValue("1.35");

  const previews = [];
  for (const athleteName of ["Atleta Um", "Atleta Dois", "Atleta Final"]) {
    await page.locator("#avatarName").fill(athleteName);
    await expect(zoom).toHaveValue("1.35");
    await expect(page.locator("#btnDownloadAvatar")).toBeEnabled();
    previews.push(await canvas.evaluate(element => element.toDataURL("image/png")));
  }

  expect(new Set(previews).size).toBe(3);
  const downloadPromise = page.waitForEvent("download");
  await page.locator("#btnDownloadAvatar").click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("itaitinga-mtb-avatar-atleta-final.jpg");
  expect(readJpegDimensions(await readDownload(download))).toEqual({ width: 1080, height: 1920 });
});

test("preserva foto e zoom ao editar o nome da equipe repetidamente", async ({ page }) => {
  await prepareAvatar(page);
  await page.locator("#avatarPhoto").setInputFiles(await createPhotoFile(page));

  const zoom = page.locator("#avatarZoom");
  const canvas = page.locator("#avatarCanvas");
  await zoom.evaluate(element => {
    element.value = "1.25";
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(zoom).toHaveValue("1.25");

  const previews = [];
  for (const teamName of ["Equipe Azul", "Equipe Verde", "Equipe Final"]) {
    await page.locator("#avatarTeam").fill(teamName);
    await expect(zoom).toHaveValue("1.25");
    await expect(page.locator("#btnDownloadAvatar")).toBeEnabled();
    previews.push(await canvas.evaluate(element => element.toDataURL("image/png")));
  }

  expect(new Set(previews).size).toBe(3);
  const downloadPromise = page.waitForEvent("download");
  await page.locator("#btnDownloadAvatar").click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("itaitinga-mtb-avatar-atleta.jpg");
  expect(readJpegDimensions(await readDownload(download))).toEqual({ width: 1080, height: 1920 });
});

test("preserva foto e zoom ao alternar entre nome e equipe", async ({ page }) => {
  await prepareAvatar(page);
  await page.locator("#avatarPhoto").setInputFiles(await createPhotoFile(page));

  const zoom = page.locator("#avatarZoom");
  const canvas = page.locator("#avatarCanvas");
  await zoom.evaluate(element => {
    element.value = "1.15";
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(zoom).toHaveValue("1.15");

  const initial = await canvas.evaluate(element => element.toDataURL("image/png"));
  await page.locator("#avatarName").fill("Atleta Alternado");
  const afterName = await canvas.evaluate(element => element.toDataURL("image/png"));
  await page.locator("#avatarTeam").fill("Equipe Alternada");
  const afterTeam = await canvas.evaluate(element => element.toDataURL("image/png"));
  await page.locator("#avatarName").fill("Atleta Final");
  const afterFinalName = await canvas.evaluate(element => element.toDataURL("image/png"));

  expect(afterName).not.toBe(initial);
  expect(afterTeam).not.toBe(afterName);
  expect(afterFinalName).not.toBe(afterTeam);
  await expect(zoom).toHaveValue("1.15");
  await expect(page.locator("#btnDownloadAvatar")).toBeEnabled();

  const downloadPromise = page.waitForEvent("download");
  await page.locator("#btnDownloadAvatar").click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("itaitinga-mtb-avatar-atleta-final.jpg");
  expect(readJpegDimensions(await readDownload(download))).toEqual({ width: 1080, height: 1920 });
});

test("permite apagar o nome da equipe sem perder foto, nome do atleta ou zoom", async ({ page }) => {
  await prepareAvatar(page);
  await page.locator("#avatarName").fill("Atleta Preservado");
  await page.locator("#avatarTeam").fill("Equipe Temporária");
  await page.locator("#avatarPhoto").setInputFiles(await createPhotoFile(page));

  const zoom = page.locator("#avatarZoom");
  const canvas = page.locator("#avatarCanvas");
  await zoom.evaluate(element => {
    element.value = "1.2";
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(zoom).toHaveValue("1.2");

  const withTeam = await canvas.evaluate(element => element.toDataURL("image/png"));
  await page.locator("#avatarTeam").fill("");
  const withoutTeam = await canvas.evaluate(element => element.toDataURL("image/png"));

  expect(withoutTeam).not.toBe(withTeam);
  await expect(page.locator("#avatarName")).toHaveValue("Atleta Preservado");
  await expect(zoom).toHaveValue("1.2");
  await expect(page.locator("#btnDownloadAvatar")).toBeEnabled();

  const downloadPromise = page.waitForEvent("download");
  await page.locator("#btnDownloadAvatar").click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("itaitinga-mtb-avatar-atleta-preservado.jpg");
  expect(readJpegDimensions(await readDownload(download))).toEqual({ width: 1080, height: 1920 });
});


test("permite apagar o nome do atleta sem perder equipe, foto ou zoom", async ({ page }) => {
  await prepareAvatar(page);
  await page.locator("#avatarName").fill("Atleta Temporário");
  await page.locator("#avatarTeam").fill("Equipe Preservada");
  await page.locator("#avatarPhoto").setInputFiles(await createPhotoFile(page));

  const zoom = page.locator("#avatarZoom");
  const canvas = page.locator("#avatarCanvas");
  await zoom.evaluate(element => {
    element.value = "1.3";
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(zoom).toHaveValue("1.3");

  const withName = await canvas.evaluate(element => element.toDataURL("image/png"));
  await page.locator("#avatarName").fill("");
  const withoutName = await canvas.evaluate(element => element.toDataURL("image/png"));

  expect(withoutName).not.toBe(withName);
  await expect(page.locator("#avatarTeam")).toHaveValue("Equipe Preservada");
  await expect(zoom).toHaveValue("1.3");
  await expect(page.locator("#btnDownloadAvatar")).toBeEnabled();

  const downloadPromise = page.waitForEvent("download");
  await page.locator("#btnDownloadAvatar").click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("itaitinga-mtb-avatar-atleta.jpg");
  expect(readJpegDimensions(await readDownload(download))).toEqual({ width: 1080, height: 1920 });
});


test("permite exportar avatar com nome de equipe no limite de caracteres", async ({ page }) => {
  await prepareAvatar(page);
  await page.locator("#avatarName").fill("Atleta Equipe Longa");
  await page.locator("#avatarPhoto").setInputFiles(await createPhotoFile(page));

  const zoom = page.locator("#avatarZoom");
  const canvas = page.locator("#avatarCanvas");
  await zoom.evaluate(element => {
    element.value = "1.2";
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(zoom).toHaveValue("1.2");

  const beforeTeam = await canvas.evaluate(element => element.toDataURL("image/png"));
  const longTeamName = "Equipe de Mountain Bike Itaitinga 2026";
  await expect(page.locator("#avatarTeam")).toHaveAttribute("maxlength", "38");
  await page.locator("#avatarTeam").fill(longTeamName);
  await expect(page.locator("#avatarTeam")).toHaveValue(longTeamName);
  const afterTeam = await canvas.evaluate(element => element.toDataURL("image/png"));

  expect(afterTeam).not.toBe(beforeTeam);
  await expect(zoom).toHaveValue("1.2");
  await expect(page.locator("#btnDownloadAvatar")).toBeEnabled();

  const downloadPromise = page.waitForEvent("download");
  await page.locator("#btnDownloadAvatar").click();
  const download = await downloadPromise;
  const bytes = await readDownload(download);
  expect(download.suggestedFilename()).toBe("itaitinga-mtb-avatar-atleta-equipe-longa.jpg");
  expect(readJpegDimensions(bytes)).toEqual({ width: 1080, height: 1920 });
  expect(bytes.length).toBeGreaterThan(1000);
});

test("permite exportar avatar com nome do atleta no limite de caracteres", async ({ page }) => {
  await prepareAvatar(page);
  const maxName = "Atleta de Mountain Bike Itaitinga 2027";
  await expect(page.locator("#avatarName")).toHaveAttribute("maxlength", "42");
  await page.locator("#avatarName").fill(maxName);
  await expect(page.locator("#avatarName")).toHaveValue(maxName);
  await page.locator("#avatarPhoto").setInputFiles(await createPhotoFile(page));

  const zoom = page.locator("#avatarZoom");
  await zoom.evaluate(element => {
    element.value = "1.1";
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(zoom).toHaveValue("1.1");
  await expect(page.locator("#btnDownloadAvatar")).toBeEnabled();

  const downloadPromise = page.waitForEvent("download");
  await page.locator("#btnDownloadAvatar").click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("itaitinga-mtb-avatar-atleta-de-mountain-bike-itaitinga-2027.jpg");
  expect(readJpegDimensions(await readDownload(download))).toEqual({ width: 1080, height: 1920 });
});

test("respeita o limite de 42 caracteres ao preencher o nome do atleta", async ({ page }) => {
  await prepareAvatar(page);
  const nameInput = page.locator("#avatarName");
  await expect(nameInput).toHaveAttribute("maxlength", "42");

  const overLimitName = "Atleta de Mountain Bike Itaitinga 2027 com complemento";
  await nameInput.fill(overLimitName);
  const acceptedName = overLimitName.slice(0, 42);
  await expect(nameInput).toHaveValue(acceptedName);
  expect(await nameInput.inputValue()).toHaveLength(42);

  await page.locator("#avatarPhoto").setInputFiles(await createPhotoFile(page));
  const downloadPromise = page.waitForEvent("download");
  await page.locator("#btnDownloadAvatar").click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("itaitinga-mtb-avatar-atleta-de-mountain-bike-itaitinga-2027-com.jpg");
  expect(readJpegDimensions(await readDownload(download))).toEqual({ width: 1080, height: 1920 });
});

test("respeita o limite de 38 caracteres ao preencher o nome da equipe", async ({ page }) => {
  await prepareAvatar(page);
  await page.locator("#avatarName").fill("Atleta da Equipe");
  const teamInput = page.locator("#avatarTeam");
  await expect(teamInput).toHaveAttribute("maxlength", "38");

  const overLimitTeam = "Associação Esportiva de Mountain Bike Itaitinga";
  await teamInput.fill(overLimitTeam);
  const acceptedTeam = overLimitTeam.slice(0, 38);
  await expect(teamInput).toHaveValue(acceptedTeam);
  expect(await teamInput.inputValue()).toHaveLength(38);

  await page.locator("#avatarPhoto").setInputFiles(await createPhotoFile(page));
  const zoom = page.locator("#avatarZoom");
  await zoom.evaluate(element => {
    element.value = "1.2";
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(zoom).toHaveValue("1.2");

  const downloadPromise = page.waitForEvent("download");
  await page.locator("#btnDownloadAvatar").click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("itaitinga-mtb-avatar-atleta-da-equipe.jpg");
  expect(readJpegDimensions(await readDownload(download))).toEqual({ width: 1080, height: 1920 });
});

test("substituir a foto preserva nome, equipe e categoria e reinicia o zoom", async ({ page }) => {
  await prepareAvatar(page);
  await page.locator("#avatarName").fill("Atleta Persistente");
  await page.locator("#avatarTeam").fill("Equipe Itaitinga");
  await page.locator("#avatarCategory").selectOption({ label: "Sport Feminino" });
  const photoInput = page.locator("#avatarPhoto");
  await photoInput.setInputFiles(await createPhotoFile(page, 600, 400));

  const zoom = page.locator("#avatarZoom");
  await zoom.evaluate(element => {
    element.value = "1.4";
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(zoom).toHaveValue("1.4");

  await photoInput.setInputFiles(await createPhotoFile(page, 900, 500));

  await expect(page.locator("#avatarMessage")).toContainText("Foto carregada");
  await expect(page.locator("#avatarName")).toHaveValue("Atleta Persistente");
  await expect(page.locator("#avatarTeam")).toHaveValue("Equipe Itaitinga");
  await expect(page.locator("#avatarCategory")).toHaveValue(/.+/);
  await expect(page.locator("#avatarCategory")).toHaveValue(
    await page.locator("#avatarCategory option").filter({ hasText: "Sport Feminino" }).getAttribute("value")
  );
  await expect(zoom).toHaveValue("1");
  await expect(page.locator("#btnDownloadAvatar")).toBeEnabled();

  const downloadPromise = page.waitForEvent("download");
  await page.locator("#btnDownloadAvatar").click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("itaitinga-mtb-avatar-atleta-persistente.jpg");
  expect(readJpegDimensions(await readDownload(download))).toEqual({ width: 1080, height: 1920 });
});

test("arquivo grande rejeitado preserva zoom e dados do avatar existente", async ({ page }) => {
  await prepareAvatar(page);
  await page.locator("#avatarName").fill("Atleta Sem Perda");
  await page.locator("#avatarTeam").fill("Equipe Resistente");
  await page.locator("#avatarCategory").selectOption({ label: "Sport Feminino" });
  const photoInput = page.locator("#avatarPhoto");
  await photoInput.setInputFiles(await createPhotoFile(page));

  const zoom = page.locator("#avatarZoom");
  await zoom.evaluate(element => {
    element.value = "1.35";
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(zoom).toHaveValue("1.35");
  const canvas = page.locator("#avatarCanvas");
  const before = await canvas.evaluate(element => element.toDataURL("image/png"));

  await photoInput.setInputFiles({
    name: "foto-excessiva.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.alloc(15 * 1024 * 1024 + 1)
  });

  await expect(page.locator("#avatarMessage")).toContainText("no máximo 15 MB");
  await expect(page.locator("#avatarName")).toHaveValue("Atleta Sem Perda");
  await expect(page.locator("#avatarTeam")).toHaveValue("Equipe Resistente");
  await expect(page.locator("#avatarCategory")).toHaveValue(
    await page.locator("#avatarCategory option").filter({ hasText: "Sport Feminino" }).getAttribute("value")
  );
  await expect(zoom).toHaveValue("1.35");
  await expect(page.locator("#btnDownloadAvatar")).toBeEnabled();
  expect(await canvas.evaluate(element => element.toDataURL("image/png"))).toBe(before);

  const downloadPromise = page.waitForEvent("download");
  await page.locator("#btnDownloadAvatar").click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("itaitinga-mtb-avatar-atleta-sem-perda.jpg");
  expect(readJpegDimensions(await readDownload(download))).toEqual({ width: 1080, height: 1920 });
});

test("imagem corrompida rejeitada preserva zoom e dados do avatar existente", async ({ page }) => {
  await prepareAvatar(page);
  await page.locator("#avatarName").fill("Atleta Protegido");
  await page.locator("#avatarTeam").fill("Equipe Segura");
  await page.locator("#avatarCategory").selectOption({ label: "Sport Feminino" });
  const photoInput = page.locator("#avatarPhoto");
  await photoInput.setInputFiles(await createPhotoFile(page));

  const zoom = page.locator("#avatarZoom");
  await zoom.evaluate(element => {
    element.value = "1.3";
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(zoom).toHaveValue("1.3");
  const canvas = page.locator("#avatarCanvas");
  const before = await canvas.evaluate(element => element.toDataURL("image/png"));

  await photoInput.setInputFiles({
    name: "foto-corrompida.png",
    mimeType: "image/png",
    buffer: Buffer.from("conteúdo PNG inválido para teste")
  });

  await expect(page.locator("#avatarMessage")).toContainText("Não foi possível abrir essa imagem.");
  await expect(page.locator("#avatarName")).toHaveValue("Atleta Protegido");
  await expect(page.locator("#avatarTeam")).toHaveValue("Equipe Segura");
  await expect(page.locator("#avatarCategory")).toHaveValue(
    await page.locator("#avatarCategory option").filter({ hasText: "Sport Feminino" }).getAttribute("value")
  );
  await expect(zoom).toHaveValue("1.3");
  await expect(page.locator("#btnDownloadAvatar")).toBeEnabled();
  expect(await canvas.evaluate(element => element.toDataURL("image/png"))).toBe(before);

  const downloadPromise = page.waitForEvent("download");
  await page.locator("#btnDownloadAvatar").click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("itaitinga-mtb-avatar-atleta-protegido.jpg");
  expect(readJpegDimensions(await readDownload(download))).toEqual({ width: 1080, height: 1920 });
});


test("formato inválido rejeitado preserva zoom e dados do avatar existente", async ({ page }) => {
  await prepareAvatar(page);
  await page.locator("#avatarName").fill("Atleta Consistente");
  await page.locator("#avatarTeam").fill("Equipe Persistente");
  await page.locator("#avatarCategory").selectOption({ label: "Sport Feminino" });
  const photoInput = page.locator("#avatarPhoto");
  await photoInput.setInputFiles(await createPhotoFile(page));

  const zoom = page.locator("#avatarZoom");
  await zoom.evaluate(element => {
    element.value = "1.25";
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(zoom).toHaveValue("1.25");
  const canvas = page.locator("#avatarCanvas");
  const before = await canvas.evaluate(element => element.toDataURL("image/png"));

  await photoInput.setInputFiles({
    name: "arquivo-invalido.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("este arquivo não é uma imagem")
  });

  await expect(page.locator("#avatarMessage")).toContainText("Escolha uma imagem JPG, PNG ou WEBP");
  await expect(page.locator("#avatarName")).toHaveValue("Atleta Consistente");
  await expect(page.locator("#avatarTeam")).toHaveValue("Equipe Persistente");
  await expect(page.locator("#avatarCategory")).toHaveValue(
    await page.locator("#avatarCategory option").filter({ hasText: "Sport Feminino" }).getAttribute("value")
  );
  await expect(zoom).toHaveValue("1.25");
  await expect(page.locator("#btnDownloadAvatar")).toBeEnabled();
  expect(await canvas.evaluate(element => element.toDataURL("image/png"))).toBe(before);

  const downloadPromise = page.waitForEvent("download");
  await page.locator("#btnDownloadAvatar").click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("itaitinga-mtb-avatar-atleta-consistente.jpg");
  expect(readJpegDimensions(await readDownload(download))).toEqual({ width: 1080, height: 1920 });
});


test("permite carregar e exportar foto válida após rejeitar imagem corrompida", async ({ page }) => {
  await prepareAvatar(page);
  const photoInput = page.locator("#avatarPhoto");

  await photoInput.setInputFiles({
    name: "imagem-danificada.png",
    mimeType: "image/png",
    buffer: Buffer.from("conteúdo inválido que não pode ser decodificado")
  });
  await expect(page.locator("#avatarMessage")).toContainText("Não foi possível abrir essa imagem.");
  await expect(page.locator("#avatarZoom")).toBeDisabled();
  await expect(page.locator("#btnDownloadAvatar")).toBeDisabled();

  await photoInput.setInputFiles(await createPhotoFile(page));
  await expect(page.locator("#avatarMessage")).toContainText("Foto carregada");
  await expect(page.locator("#avatarZoom")).toBeEnabled();
  await expect(page.locator("#avatarZoom")).toHaveValue("1");
  await expect(page.locator("#btnDownloadAvatar")).toBeEnabled();
  await expect(page.locator("#avatarEmpty")).toBeHidden();

  const downloadPromise = page.waitForEvent("download");
  await page.locator("#btnDownloadAvatar").click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("itaitinga-mtb-avatar-atleta.jpg");
  expect(readJpegDimensions(await readDownload(download))).toEqual({ width: 1080, height: 1920 });
});


test("permite carregar e exportar foto válida após rejeitar arquivo acima de 15 MB", async ({ page }) => {
  await prepareAvatar(page);
  const photoInput = page.locator("#avatarPhoto");

  await photoInput.setInputFiles({
    name: "imagem-excessiva.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.alloc(15 * 1024 * 1024 + 1)
  });
  await expect(page.locator("#avatarMessage")).toContainText("no máximo 15 MB");
  await expect(page.locator("#avatarZoom")).toBeDisabled();
  await expect(page.locator("#btnDownloadAvatar")).toBeDisabled();

  await photoInput.setInputFiles(await createPhotoFile(page));
  await expect(page.locator("#avatarMessage")).toContainText("Foto carregada");
  await expect(page.locator("#avatarZoom")).toBeEnabled();
  await expect(page.locator("#avatarZoom")).toHaveValue("1");
  await expect(page.locator("#btnDownloadAvatar")).toBeEnabled();
  await expect(page.locator("#avatarEmpty")).toBeHidden();

  const downloadPromise = page.waitForEvent("download");
  await page.locator("#btnDownloadAvatar").click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("itaitinga-mtb-avatar-atleta.jpg");
  expect(readJpegDimensions(await readDownload(download))).toEqual({ width: 1080, height: 1920 });
});

test("seleção vazia de arquivo mantém o avatar já carregado", async ({ page }) => {
  await prepareAvatar(page);
  const photoInput = page.locator("#avatarPhoto");
  await photoInput.setInputFiles(await createPhotoFile(page));

  const zoom = page.locator("#avatarZoom");
  await zoom.evaluate(element => {
    element.value = "1.2";
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(zoom).toHaveValue("1.2");

  const canvas = page.locator("#avatarCanvas");
  const before = await canvas.evaluate(element => element.toDataURL("image/png"));

  await photoInput.setInputFiles([]);

  await expect(zoom).toBeEnabled();
  await expect(zoom).toHaveValue("1.2");
  await expect(page.locator("#btnDownloadAvatar")).toBeEnabled();
  await expect(page.locator("#avatarEmpty")).toBeHidden();
  expect(await canvas.evaluate(element => element.toDataURL("image/png"))).toBe(before);

  const downloadPromise = page.waitForEvent("download");
  await page.locator("#btnDownloadAvatar").click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("itaitinga-mtb-avatar-atleta.jpg");
  expect(readJpegDimensions(await readDownload(download))).toEqual({ width: 1080, height: 1920 });
});

test("cancelar a seleção de foto sem arquivo mantém o estado inicial do avatar", async ({ page }) => {
  await prepareAvatar(page);
  const photoInput = page.locator("#avatarPhoto");

  await photoInput.setInputFiles([]);

  await expect(page.locator("#avatarZoom")).toBeDisabled();
  await expect(page.locator("#btnDownloadAvatar")).toBeDisabled();
  await expect(page.locator("#avatarEmpty")).toBeVisible();
  await expect(page.locator("#avatarCanvas")).toHaveJSProperty("width", 1080);
  await expect(page.locator("#avatarCanvas")).toHaveJSProperty("height", 1920);
});

test("aceita imagem JPEG e permite exportar o avatar", async ({ page }) => {
  await prepareAvatar(page);
  const dataUrl = await page.evaluate(() => {
    const source = document.createElement("canvas");
    source.width = 640;
    source.height = 480;
    const context = source.getContext("2d");
    context.fillStyle = "#2874a6";
    context.fillRect(0, 0, source.width, source.height);
    context.fillStyle = "#f1c40f";
    context.fillRect(120, 80, 300, 260);
    return source.toDataURL("image/jpeg", 0.9);
  });
  expect(dataUrl.startsWith("data:image/jpeg")).toBeTruthy();

  await page.locator("#avatarPhoto").setInputFiles({
    name: "foto-teste.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from(dataUrl.split(",")[1], "base64")
  });

  await expect(page.locator("#avatarMessage")).toContainText("Foto carregada");
  await expect(page.locator("#avatarZoom")).toBeEnabled();
  await expect(page.locator("#avatarZoom")).toHaveValue("1");
  await expect(page.locator("#btnDownloadAvatar")).toBeEnabled();
  await expect(page.locator("#avatarEmpty")).toBeHidden();

  const downloadPromise = page.waitForEvent("download");
  await page.locator("#btnDownloadAvatar").click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("itaitinga-mtb-avatar-atleta.jpg");
  expect(readJpegDimensions(await readDownload(download))).toEqual({ width: 1080, height: 1920 });
});

test("botão inserir foto abre seletor com os formatos de imagem permitidos", async ({ page }) => {
  await prepareAvatar(page);

  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.locator("#btnCreateAvatar").click()
  ]);

  expect(chooser.isMultiple()).toBe(false);
  await expect(page.locator("#avatarPhoto")).toHaveAttribute("accept", "image/jpeg,image/png,image/webp");
});

test("mantém o gerador de avatar utilizável quando as categorias não podem ser carregadas", async ({ page }) => {
  await page.route("**/public/categories**", route => route.fulfill({
    status: 503,
    contentType: "application/json",
    body: JSON.stringify({ sucesso: false, mensagem: "Falha simulada ao consultar categorias." })
  }));

  await page.goto("/avatar.html");
  await expect(page.locator("#avatarCanvas")).toHaveJSProperty("width", 1080);
  await expect(page.locator("#avatarCanvas")).toHaveJSProperty("height", 1920);
  await expect(page.locator("#avatarCategory")).toContainText("Categorias indisponíveis");
  await expect(page.locator("#avatarCategoryStatus")).toContainText(
    "Não foi possível consultar as categorias no momento."
  );
  await expect(page.locator("#avatarMessage")).toContainText(
    "Falha simulada ao consultar categorias."
  );

  await page.locator("#avatarName").fill("Atleta Offline");
  await page.locator("#avatarPhoto").setInputFiles(await createPhotoFile(page));
  await expect(page.locator("#avatarMessage")).toContainText("Foto carregada");
  await expect(page.locator("#avatarZoom")).toBeEnabled();
  await expect(page.locator("#btnDownloadAvatar")).toBeEnabled();

  const downloadPromise = page.waitForEvent("download");
  await page.locator("#btnDownloadAvatar").click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("itaitinga-mtb-avatar-atleta-offline.jpg");
  expect(readJpegDimensions(await readDownload(download))).toEqual({ width: 1080, height: 1920 });
});

test("permite ajustar o zoom pelo teclado e atualiza a prévia", async ({ page }) => {
  await prepareAvatar(page);
  await page.locator("#avatarPhoto").setInputFiles(await createPhotoFile(page));

  const zoom = page.locator("#avatarZoom");
  const canvas = page.locator("#avatarCanvas");
  await expect(zoom).toBeEnabled();
  await zoom.focus();

  const before = await canvas.evaluate(element => element.toDataURL("image/png"));
  await page.keyboard.press("ArrowRight");

  await expect(zoom).toHaveValue("1.01");
  const afterIncrease = await canvas.evaluate(element => element.toDataURL("image/png"));
  expect(afterIncrease).not.toBe(before);

  await page.keyboard.press("ArrowLeft");
  await expect(zoom).toHaveValue("1");
  const afterDecrease = await canvas.evaluate(element => element.toDataURL("image/png"));
  expect(afterDecrease).toBe(before);
});

test("botão inserir foto pode ser acionado pelo teclado", async ({ page }) => {
  await prepareAvatar(page);

  const button = page.getByRole("button", { name: "INSERIR FOTO" });
  await expect(button).toBeVisible();
  await button.focus();

  const [enterChooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.keyboard.press("Enter")
  ]);
  expect(enterChooser.isMultiple()).toBe(false);

  const [spaceChooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.keyboard.press("Space")
  ]);
  expect(spaceChooser.isMultiple()).toBe(false);
  await expect(page.locator("#avatarPhoto")).toHaveAttribute(
    "accept",
    "image/jpeg,image/png,image/webp"
  );
});

test("controles do avatar possuem rótulos acessíveis", async ({ page }) => {
  await prepareAvatar(page);

  await expect(page.getByLabel("Ajustar zoom")).toHaveAttribute("id", "avatarZoom");
  await expect(page.getByRole("button", { name: "INSERIR FOTO" })).toBeVisible();
  await expect(page.getByRole("button", { name: "BAIXAR AVATAR" })).toBeDisabled();
  await expect(page.getByRole("status")).toContainText("Escolha uma foto para começar.");
  await expect(page.locator("#avatarCanvas")).toHaveAttribute(
    "role",
    "group"
  );
  await expect(page.locator("#avatarCanvas")).toHaveAttribute(
    "aria-label",
    "Prévia do avatar vazia. Insira uma foto para começar a edição."
  );
  await expect(page.locator("#avatarCanvas")).toHaveAttribute(
    "aria-describedby",
    "avatarCanvasHelp"
  );
});


test("processa a foto localmente sem enviar o arquivo para o servidor", async ({ page }) => {
  await prepareAvatar(page);

  const requests = [];
  page.on("request", request => requests.push({
    method: request.method(),
    url: request.url()
  }));

  await page.locator("#avatarName").fill("Atleta Local");
  await page.locator("#avatarPhoto").setInputFiles(await createPhotoFile(page));
  await expect(page.locator("#avatarMessage")).toContainText("Foto carregada");
  await expect(page.locator("#avatarZoom")).toBeEnabled();

  await page.locator("#avatarZoom").evaluate(element => {
    element.value = "1.2";
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(page.locator("#avatarZoom")).toHaveValue("1.2");

  const downloadPromise = page.waitForEvent("download");
  await page.locator("#btnDownloadAvatar").click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("itaitinga-mtb-avatar-atleta-local.jpg");
  expect(readJpegDimensions(await readDownload(download))).toEqual({ width: 1080, height: 1920 });

  // Fontes externas podem ser requisitadas pelo navegador; o foco é impedir
  // qualquer envio de dados da foto por métodos que alterem o servidor.
  expect(requests.filter(request => request.method !== "GET")).toEqual([]);
});

test("editar nome, equipe e categoria mantém o zoom e permite exportar o avatar", async ({ page }) => {
  await prepareAvatar(page);
  await page.locator("#avatarName").fill("Atleta Antes");
  await page.locator("#avatarTeam").fill("Equipe Antes");
  const photoInput = page.locator("#avatarPhoto");
  await photoInput.setInputFiles(await createPhotoFile(page));

  const zoom = page.locator("#avatarZoom");
  await zoom.evaluate(element => {
    element.value = "1.3";
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(zoom).toHaveValue("1.3");

  const canvas = page.locator("#avatarCanvas");
  const beforeEdits = await canvas.evaluate(element => element.toDataURL("image/png"));

  await page.locator("#avatarName").fill("Atleta Depois");
  await page.locator("#avatarTeam").fill("Equipe Depois");
  await page.locator("#avatarCategory").selectOption({ label: "Sport Feminino" });

  await expect(zoom).toHaveValue("1.3");
  const afterEdits = await canvas.evaluate(element => element.toDataURL("image/png"));
  expect(afterEdits).not.toBe(beforeEdits);

  const downloadPromise = page.waitForEvent("download");
  await page.locator("#btnDownloadAvatar").click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("itaitinga-mtb-avatar-atleta-depois.jpg");
  expect(readJpegDimensions(await readDownload(download))).toEqual({ width: 1080, height: 1920 });
});

test("teclado não ultrapassa os limites mínimo e máximo do zoom", async ({ page }) => {
  await prepareAvatar(page);
  await page.locator("#avatarPhoto").setInputFiles(await createPhotoFile(page));

  const zoom = page.locator("#avatarZoom");
  await expect(zoom).toBeEnabled();
  await zoom.focus();

  await zoom.evaluate(element => {
    element.value = element.min;
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(zoom).toHaveValue("0.5");
  await page.keyboard.press("ArrowLeft");
  await expect(zoom).toHaveValue("0.5");

  await zoom.evaluate(element => {
    element.value = element.max;
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(zoom).toHaveValue("1.5");
  await page.keyboard.press("ArrowRight");
  await expect(zoom).toHaveValue("1.5");
});

test("trata nomes de categorias recebidos da API como texto, sem interpretar HTML", async ({ page }) => {
  const categoryName = 'Sport <img src=x onerror="alert(1)">';
  await page.route("**/public/categories**", route => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({
      sucesso: true,
      dados: { categorias: [{ name: categoryName }] }
    })
  }));

  await page.goto("/avatar.html");
  const category = page.locator("#avatarCategory");
  await expect(category.locator("option")).toHaveCount(2);
  await expect(category.locator("option").nth(1)).toHaveText(categoryName);
  await expect(page.locator("#avatarCategory img")).toHaveCount(0);
  await expect(page.locator("#avatarCategoryStatus")).toContainText("1 categoria(s) carregada(s)");

  await category.selectOption({ label: categoryName });
  await expect(category).toHaveValue(categoryName);
  await expect(page.locator("#avatarCanvas")).toHaveJSProperty("width", 1080);
  await expect(page.locator("#avatarCanvas")).toHaveJSProperty("height", 1920);
});

test("trata resposta malformada da API de categorias sem bloquear a criação do avatar", async ({ page }) => {
  await page.route("**/public/categories**", route => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({
      sucesso: true,
      dados: { categorias: { name: "Categoria inválida" } }
    })
  }));

  await page.goto("/avatar.html");
  await expect(page.locator("#avatarCategory")).toContainText("Categorias indisponíveis");
  await expect(page.locator("#avatarCategoryStatus")).toContainText(
    "Não foi possível consultar as categorias no momento."
  );
  await expect(page.locator("#avatarMessage")).toContainText(
    "Não foi possível carregar as categorias."
  );

  await page.locator("#avatarName").fill("Atleta com API indisponível");
  await page.locator("#avatarPhoto").setInputFiles(await createPhotoFile(page));
  await expect(page.locator("#avatarMessage")).toContainText("Foto carregada");
  await expect(page.locator("#avatarZoom")).toBeEnabled();
  await expect(page.locator("#btnDownloadAvatar")).toBeEnabled();

  const downloadPromise = page.waitForEvent("download");
  await page.locator("#btnDownloadAvatar").click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe(
    "itaitinga-mtb-avatar-atleta-com-api-indisponivel.jpg"
  );
  expect(readJpegDimensions(await readDownload(download))).toEqual({
    width: 1080,
    height: 1920
  });
});

test("permite criar e exportar avatar quando a API retorna lista vazia de categorias", async ({ page }) => {
  await page.route("**/public/categories**", route => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({
      sucesso: true,
      dados: { categorias: [] }
    })
  }));

  await page.goto("/avatar.html");
  const category = page.locator("#avatarCategory");
  await expect(category.locator("option")).toHaveCount(1);
  await expect(category.locator("option").first()).toHaveText(
    "Selecione sua categoria..."
  );
  await expect(page.locator("#avatarCategoryStatus")).toContainText(
    "0 categoria(s) carregada(s) do cadastro do evento."
  );

  await page.locator("#avatarName").fill("Atleta sem categoria");
  await page.locator("#avatarPhoto").setInputFiles(await createPhotoFile(page));
  await expect(page.locator("#avatarMessage")).toContainText("Foto carregada");
  await expect(page.locator("#btnDownloadAvatar")).toBeEnabled();

  const downloadPromise = page.waitForEvent("download");
  await page.locator("#btnDownloadAvatar").click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe(
    "itaitinga-mtb-avatar-atleta-sem-categoria.jpg"
  );
  expect(readJpegDimensions(await readDownload(download))).toEqual({
    width: 1080,
    height: 1920
  });
});

test("recupera de resposta JSON inválida da API e mantém a exportação do avatar disponível", async ({ page }) => {
  await page.route("**/public/categories**", route => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: "{ resposta inválida"
  }));

  await page.goto("/avatar.html");
  await expect(page.locator("#avatarCategory")).toContainText(
    "Categorias indisponíveis"
  );
  await expect(page.locator("#avatarCategoryStatus")).toContainText(
    "Não foi possível consultar as categorias no momento."
  );

  await page.locator("#avatarName").fill("Atleta resposta inválida");
  await page.locator("#avatarPhoto").setInputFiles(await createPhotoFile(page));
  await expect(page.locator("#avatarMessage")).toContainText("Foto carregada");
  await expect(page.locator("#avatarZoom")).toBeEnabled();
  await expect(page.locator("#btnDownloadAvatar")).toBeEnabled();

  const downloadPromise = page.waitForEvent("download");
  await page.locator("#btnDownloadAvatar").click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe(
    "itaitinga-mtb-avatar-atleta-resposta-invalida.jpg"
  );
  expect(readJpegDimensions(await readDownload(download))).toEqual({
    width: 1080,
    height: 1920
  });
});

test("trata item inválido dentro da lista de categorias sem bloquear o avatar", async ({ page }) => {
  await page.route("**/public/categories**", route => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({
      sucesso: true,
      dados: { categorias: [{ name: "Sport Masculino" }, null] }
    })
  }));

  await page.goto("/avatar.html");
  await expect(page.locator("#avatarCategory")).toContainText(
    "Categorias indisponíveis"
  );
  await expect(page.locator("#avatarCategoryStatus")).toContainText(
    "Não foi possível consultar as categorias no momento."
  );

  await page.locator("#avatarName").fill("Atleta categoria inválida");
  await page.locator("#avatarPhoto").setInputFiles(await createPhotoFile(page));
  await expect(page.locator("#avatarMessage")).toContainText("Foto carregada");
  await expect(page.locator("#btnDownloadAvatar")).toBeEnabled();

  const downloadPromise = page.waitForEvent("download");
  await page.locator("#btnDownloadAvatar").click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe(
    "itaitinga-mtb-avatar-atleta-categoria-invalida.jpg"
  );
  expect(readJpegDimensions(await readDownload(download))).toEqual({
    width: 1080,
    height: 1920
  });
});

test("escapa aspas no nome da categoria sem criar atributos HTML", async ({ page }) => {
  const categoryName = 'Sport" onclick="alert(1)';
  await page.route("**/public/categories**", route => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({
      sucesso: true,
      dados: { categorias: [{ name: categoryName }] }
    })
  }));

  await page.goto("/avatar.html");
  const category = page.locator("#avatarCategory");
  const option = category.locator("option").nth(1);

  await expect(category.locator("option")).toHaveCount(2);
  await expect(option).toHaveText(categoryName);
  await expect(option).toHaveAttribute("value", categoryName);
  await expect(option).not.toHaveAttribute("onclick", /.+/);
  await expect(page.locator("#avatarCategoryStatus")).toContainText(
    "1 categoria(s) carregada(s)"
  );

  await category.selectOption({ label: categoryName });
  await expect(category).toHaveValue(categoryName);
  await expect(page.locator("#avatarCanvas")).toHaveJSProperty("width", 1080);
  await expect(page.locator("#avatarCanvas")).toHaveJSProperty("height", 1920);
});

test("escapa caracteres de entidade HTML no valor e texto das categorias", async ({ page }) => {
  const categoryName = "Sport &amp; MTB <Elite>";
  await page.route("**/public/categories**", route => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({
      sucesso: true,
      dados: { categorias: [{ name: categoryName }] }
    })
  }));

  await page.goto("/avatar.html");
  const category = page.locator("#avatarCategory");
  const option = category.locator("option").nth(1);

  await expect(category.locator("option")).toHaveCount(2);
  await expect(option).toHaveText(categoryName);
  await expect(option).toHaveAttribute("value", categoryName);
  await expect(page.locator("#avatarCategory b, #avatarCategory img")).toHaveCount(0);
  await expect(page.locator("#avatarCategoryStatus")).toContainText(
    "1 categoria(s) carregada(s)"
  );

  await category.selectOption({ label: categoryName });
  await expect(category).toHaveValue(categoryName);
  await expect(page.locator("#avatarCanvas")).toHaveJSProperty("width", 1080);
  await expect(page.locator("#avatarCanvas")).toHaveJSProperty("height", 1920);
});

/**
 * Controlador principal da interface Itaitinga MTB Race.
 * Fluxo com lista de seleção de categorias integrada diretamente ao formulário.
 */
(async function () {
  let CATEGORIES = [...window.MTB_CONFIG.CATEGORIES];
  let selectedCategory = null;
  let currentStep = 1;
  let lastCreatedRecord = null;

  const categoriesGrid = document.getElementById("categoriesGrid");
  const categorySelect = document.getElementById("categorySelect");
  const categoryHint = document.getElementById("categoryHint");
  const athlete2Fieldset = document.getElementById("athlete2Fieldset");
  const athlete1Legend = document.getElementById("athlete1Legend");

  function maskCPF(value) {
    return value
      .replace(/\D/g, "")
      .slice(0, 11)
      .replace(/(\d{3})(\d)/, "$1.$2")
      .replace(/(\d{3})(\d)/, "$1.$2")
      .replace(/(\d{3})(\d{1,2})$/, "$1-$2");
  }

  function maskPhone(value) {
    return value
      .replace(/\D/g, "")
      .slice(0, 11)
      .replace(/^(\d{2})(\d)/g, "($1) $2")
      .replace(/(\d)(\d{4})$/, "$1-$2");
  }

  function escapeHTML(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  async function carregarCategoriasPublicas() {
    const cfg = window.MTB_CONFIG;
    if (!cfg.LOAD_CATEGORIES_FROM_API || !cfg.API_BASE_URL) return;
    try {
      const url = cfg.API_BASE_URL.replace(/\/$/, "") + "/public/categories?evento=" + encodeURIComponent(cfg.EVENT_ID || "MTB2026");
      const response = await fetch(url, { headers: { "Accept": "application/json" } });
      const result = await response.json();
      if (!response.ok || !result.sucesso || !Array.isArray(result.dados?.categorias)) {
        throw new Error(result.mensagem || "Não foi possível carregar as categorias.");
      }
      CATEGORIES = result.dados.categorias;
    } catch (error) {
      console.error("Falha ao carregar categorias do evento; mantendo categorias locais:", error);
    }
  }

  // Renderiza vitrine de categorias e popula o <select> em lista no formulário
  function renderCategories() {
    categoriesGrid.innerHTML = CATEGORIES.map(
      (cat) => `
      <article class="cat-card">
        <div>
          <span class="cat-type">${escapeHTML(cat.type)}</span>
          <h3 class="cat-name">${escapeHTML(cat.name)}</h3>
          <p class="cat-meta">${escapeHTML(cat.description)}</p>
          ${Number.isFinite(Number(cat.price)) && Number(cat.price) > 0 ? `
            <div class="cat-price">
              <span class="cat-price-label">Valor da inscrição</span>
              <strong>${Number(cat.price).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</strong>
            </div>
          ` : ""}
        </div>
        <button type="button" class="btn btn-secondary btn-sm" data-select-cat="${cat.id}">
          Inscrever nesta categoria
        </button>
      </article>
    `
    ).join("");

    const optionsHtml = CATEGORIES.map(
      (cat) => `<option value="${cat.id}">${escapeHTML(cat.name)} — ${escapeHTML(cat.type)}</option>`
    ).join("");

    categorySelect.innerHTML = `<option value="">Selecione a categoria...</option>` + optionsHtml;
  }

  // Atualiza dinamicamente os campos do formulário conforme a categoria escolhida na lista
  function handleCategoryChange(catId) {
    selectedCategory = CATEGORIES.find((c) => c.id === catId) || null;
    categorySelect.value = selectedCategory ? selectedCategory.id : "";
    document.getElementById("step1Error").textContent = "";

    if (!selectedCategory) {
      categoryHint.textContent = "Escolha sua categoria na lista acima.";
      categoryHint.classList.remove("is-team");
      athlete1Legend.textContent = "Dados do Atleta";
      athlete2Fieldset.classList.add("hidden");
      ["a2Nome", "a2Cpf", "a2Nascimento", "a2Sexo", "a2Telefone", "a2Email", "a2Cidade"].forEach((id) => {
        const field = document.getElementById(id);
        if (field) field.required = false;
      });
      return;
    }

    if (selectedCategory.isTeam) {
      categoryHint.textContent = `Modalidade em dupla (${selectedCategory.name}): preencha os dados dos dois integrantes abaixo.`;
      categoryHint.classList.add("is-team");
      athlete1Legend.textContent = "Dados do Atleta 1 (Responsável)";
      athlete2Fieldset.classList.remove("hidden");
      ["a2Nome", "a2Cpf", "a2Nascimento", "a2Sexo", "a2Telefone", "a2Email", "a2Cidade"].forEach((id) => {
        const field = document.getElementById(id);
        if (field) field.required = true;
      });
    } else {
      categoryHint.textContent = `Modalidade individual (${selectedCategory.name}) • Percurso 50 km.`;
      categoryHint.classList.remove("is-team");
      athlete1Legend.textContent = "Dados do Atleta";
      athlete2Fieldset.classList.add("hidden");
      ["a2Nome", "a2Cpf", "a2Nascimento", "a2Sexo", "a2Telefone", "a2Email", "a2Cidade"].forEach((id) => {
        const field = document.getElementById(id);
        if (field) field.required = false;
      });
    }
  }

  function goToStep(step) {
    currentStep = step;
    document.querySelectorAll(".form-step").forEach((el, idx) => {
      el.classList.toggle("active", idx + 1 === step);
    });
    document.querySelectorAll(".stepper .step").forEach((el) => {
      const s = Number(el.dataset.step);
      el.classList.toggle("active", s === step);
      el.classList.toggle("completed", s < step);
    });
  }

  function collectFormData() {
    const athlete1 = {
      nome: document.getElementById("a1Nome").value.trim(),
      cpf: document.getElementById("a1Cpf").value.trim(),
      nascimento: document.getElementById("a1Nascimento").value,
      sexo: document.getElementById("a1Sexo").value,
      telefone: document.getElementById("a1Telefone").value.trim(),
      email: document.getElementById("a1Email").value.trim(),
      cidade: document.getElementById("a1Cidade").value.trim(),
      equipe: document.getElementById("a1Equipe").value.trim() || "Independente"
    };

    let athlete2 = null;
    if (selectedCategory && selectedCategory.isTeam) {
      athlete2 = {
        nome: document.getElementById("a2Nome").value.trim(),
        cpf: document.getElementById("a2Cpf").value.trim(),
        nascimento: document.getElementById("a2Nascimento").value,
        sexo: document.getElementById("a2Sexo").value,
        telefone: document.getElementById("a2Telefone").value.trim(),
        email: document.getElementById("a2Email").value.trim(),
        cidade: document.getElementById("a2Cidade").value.trim()
      };
    }

    return {
      categoryId: selectedCategory ? selectedCategory.id : "",
      categoryName: selectedCategory ? selectedCategory.name : "",
      isTeam: selectedCategory ? selectedCategory.isTeam : false,
      athlete1,
      athlete2
    };
  }

  function validateStep1(data) {
    if (!selectedCategory) {
      return "Selecione uma categoria na lista antes de continuar.";
    }

    const a1 = data.athlete1;
    if (!a1.nome || a1.cpf.replace(/\D/g, "").length !== 11 || !a1.nascimento || !a1.sexo || !a1.telefone || !a1.email || !a1.cidade) {
      return "Preencha todos os campos obrigatórios do Atleta 1 corretamente (incluindo CPF com 11 dígitos).";
    }
    if (!a1.email.includes("@")) {
      return "Informe um e-mail válido para o Atleta 1.";
    }

    if (!data.isTeam) {
      const composicaoIndividual = String(selectedCategory.composition || "LIVRE").toUpperCase();
      if (composicaoIndividual === "MASCULINA" && a1.sexo !== "Masculino") {
        return "Esta categoria é exclusiva para atletas do sexo masculino.";
      }
      if (composicaoIndividual === "FEMININA" && a1.sexo !== "Feminino") {
        return "Esta categoria é exclusiva para atletas do sexo feminino.";
      }
    }

    if (data.isTeam && data.athlete2) {
      const a2 = data.athlete2;
      if (!a2.nome || a2.cpf.replace(/\D/g, "").length !== 11 || !a2.nascimento || !a2.sexo || !a2.telefone || !a2.email || !a2.cidade) {
        return "Preencha todos os campos obrigatórios do Atleta 2 (Parceiro de Dupla).";
      }
      if (a1.cpf.replace(/\D/g, "") === a2.cpf.replace(/\D/g, "")) {
        return "Os CPFs dos dois integrantes da dupla não podem ser iguais.";
      }
      const composicao = String(selectedCategory.composition || "LIVRE").toUpperCase();
      if (composicao === "MISTA" && a1.sexo === a2.sexo) {
        return "Na categoria Dupla Mista, os integrantes devem ser um do sexo masculino e outro do sexo feminino.";
      }
      if (composicao === "MASCULINA" && (a1.sexo !== "Masculino" || a2.sexo !== "Masculino")) {
        return "Nesta categoria, ambos os atletas devem ser do sexo masculino.";
      }
      if (composicao === "FEMININA" && (a1.sexo !== "Feminino" || a2.sexo !== "Feminino")) {
        return "Nesta categoria, ambas as atletas devem ser do sexo feminino.";
      }
    }
    return null;
  }

  function renderReview(data) {
    const reviewContent = document.getElementById("reviewContent");
    let html = `
      <div class="review-group">
        <h4>Categoria Escolhida</h4>
        <div><strong>${escapeHTML(data.categoryName)}</strong> • Percurso 50 km</div>
      </div>
      <div class="review-group">
        <h4>${data.isTeam ? "Atleta 1" : "Dados do Atleta"}</h4>
        <div class="review-grid">
          <div><span>Nome:</span> ${escapeHTML(data.athlete1.nome)}</div>
          <div><span>CPF:</span> ${escapeHTML(data.athlete1.cpf)}</div>
          <div><span>Nascimento:</span> ${escapeHTML(data.athlete1.nascimento)}</div>
          <div><span>Sexo:</span> ${escapeHTML(data.athlete1.sexo)}</div>
          <div><span>Telefone:</span> ${escapeHTML(data.athlete1.telefone)}</div>
          <div><span>E-mail:</span> ${escapeHTML(data.athlete1.email)}</div>
          <div><span>Cidade:</span> ${escapeHTML(data.athlete1.cidade)}</div>
          <div><span>Equipe:</span> ${escapeHTML(data.athlete1.equipe)}</div>
        </div>
      </div>
    `;

    if (data.isTeam && data.athlete2) {
      html += `
        <div class="review-group">
          <h4>Atleta 2 (Parceiro de Dupla)</h4>
          <div class="review-grid">
            <div><span>Nome:</span> ${escapeHTML(data.athlete2.nome)}</div>
            <div><span>CPF:</span> ${escapeHTML(data.athlete2.cpf)}</div>
            <div><span>Nascimento:</span> ${escapeHTML(data.athlete2.nascimento)}</div>
            <div><span>Sexo:</span> ${escapeHTML(data.athlete2.sexo)}</div>
            <div><span>Telefone:</span> ${escapeHTML(data.athlete2.telefone)}</div>
            <div><span>E-mail:</span> ${escapeHTML(data.athlete2.email)}</div>
            <div><span>Cidade:</span> ${escapeHTML(data.athlete2.cidade)}</div>
          </div>
        </div>
      `;
    }

    reviewContent.innerHTML = html;
  }

  function renderPaymentStep(record) {
    lastCreatedRecord = record;
    const badge = document.getElementById("regStatusBadge");
    const protocolEl = document.getElementById("regProtocol");
    const summaryEl = document.getElementById("paymentSummary");
    const actionsEl = document.getElementById("paymentActionsArea");

    protocolEl.textContent = record.protocol;

    if (record.status === "CONFIRMADA") {
      badge.className = "status-pill status-paid";
      badge.textContent = "INSCRIÇÃO CONFIRMADA";
      actionsEl.innerHTML = `<p style="color: var(--success); font-weight: 600;">Pagamento validado com sucesso. Sua inscrição está garantida!</p>`;
    } else {
      badge.className = "status-pill status-pending";
      badge.textContent = "AGUARDANDO PAGAMENTO";
    }

    summaryEl.innerHTML = `
      <div><strong>Protocolo:</strong> ${escapeHTML(record.protocol)}</div>
      <div><strong>Categoria:</strong> ${escapeHTML(record.categoryName)}</div>
      <div><strong>Atleta 1:</strong> ${escapeHTML(record.athlete1.nome)} (${escapeHTML(record.athlete1.cpfFormatted)})</div>
      ${record.athlete2 ? `<div><strong>Atleta 2:</strong> ${escapeHTML(record.athlete2.nome)} (${escapeHTML(record.athlete2.cpfFormatted)})</div>` : ""}
      <div><strong>Situação:</strong> ${record.status === "CONFIRMADA" ? "Pagamento Confirmado" : "Pendente de confirmação via InfinitePay"}</div>
    `;
  }

  // Inicialização: busca as categorias configuradas no ADM antes de montar o formulário.
  await carregarCategoriasPublicas();
  renderCategories();

  // Menu mobile
  const menuToggle = document.getElementById("menuToggle");
  const navLinks = document.getElementById("navLinks");
  menuToggle.addEventListener("click", () => {
    const isOpen = navLinks.classList.toggle("open");
    menuToggle.setAttribute("aria-expanded", String(isOpen));
  });
  navLinks.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", () => navLinks.classList.remove("open"));
  });

  // Alteração na lista <select> de categorias dentro do formulário
  categorySelect.addEventListener("change", (e) => {
    handleCategoryChange(e.target.value);
  });

  // Atalho nos cards de categoria: pré-seleciona na lista e rola para o formulário
  categoriesGrid.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-select-cat]");
    if (!btn) return;
    goToStep(1);
    handleCategoryChange(btn.dataset.selectCat);
    document.getElementById("inscricao").scrollIntoView({ behavior: "smooth" });
    setTimeout(() => document.getElementById("a1Nome").focus(), 400);
  });

  // Máscaras nos inputs
  ["a1Cpf", "a2Cpf"].forEach((id) => {
    document.getElementById(id).addEventListener("input", (e) => {
      e.target.value = maskCPF(e.target.value);
    });
  });

  ["a1Telefone", "a2Telefone"].forEach((id) => {
    document.getElementById(id).addEventListener("input", (e) => {
      e.target.value = maskPhone(e.target.value);
    });
  });

  // Etapa 1 -> Etapa 2 (Revisão)
  document.getElementById("btnToStep2").addEventListener("click", () => {
    const data = collectFormData();
    const err = validateStep1(data);
    const errEl = document.getElementById("step1Error");
    if (err) {
      errEl.textContent = err;
      return;
    }
    errEl.textContent = "";
    renderReview(data);
    goToStep(2);
  });

  // Etapa 2 -> Voltar para Etapa 1
  document.getElementById("btnBackToStep1").addEventListener("click", () => goToStep(1));

  // Submissão da inscrição (Etapa 2 -> Etapa 3)
  document.getElementById("registrationForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const errEl = document.getElementById("step2Error");
    if (!document.getElementById("acceptTerms").checked) {
      errEl.textContent = "Você precisa concordar com o Regulamento Oficial para confirmar.";
      return;
    }
    errEl.textContent = "";

    try {
      const payload = collectFormData();
      const record = await window.MTBStorage.createRegistration(payload);
      renderPaymentStep(record);
      goToStep(3);
    } catch (error) {
      errEl.textContent = error.message;
    }
  });

  // Ações de Pagamento (InfinitePay / Simulação)
  document.getElementById("btnProceedInfinitePay").addEventListener("click", () => {
    alert(
      "Integração InfinitePay: na etapa final de backend (Cloudflare Workers), este botão redirecionará o atleta para o link de checkout oficial vinculado ao protocolo " +
        (lastCreatedRecord ? lastCreatedRecord.protocol : "") +
        "."
    );
  });

  document.getElementById("btnSimulateWebhook").addEventListener("click", async () => {
    if (!lastCreatedRecord) return;
    const updated = await window.MTBStorage.confirmPaymentMock(lastCreatedRecord.protocol);
    if (updated) renderPaymentStep(updated);
  });

  document.getElementById("btnNewRegistration").addEventListener("click", () => {
    document.getElementById("registrationForm").reset();
    handleCategoryChange("");
    goToStep(1);
  });

  // Consulta de inscrição
  document.getElementById("lookupForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const query = document.getElementById("lookupInput").value;
    const resultBox = document.getElementById("lookupResult");
    resultBox.innerHTML = "";

    try {
      const record = await window.MTBStorage.findRegistration(query);
      if (!record) {
        resultBox.innerHTML = `<div class="result-card"><p style="color: var(--text-secondary);">Nenhuma inscrição encontrada para os dados informados.</p></div>`;
        return;
      }

      const isPaid = record.status === "CONFIRMADA";
      resultBox.innerHTML = `
        <div class="result-card">
          <div class="result-header">
            <div>
              <span style="font-size: 0.78rem; color: var(--text-muted); display: block;">PROTOCOLO</span>
              <strong style="font-size: 1.25rem;">${escapeHTML(record.protocol)}</strong>
            </div>
            <span class="status-pill ${isPaid ? "status-paid" : "status-pending"}" style="margin-bottom: 0;">
              ${isPaid ? "INSCRIÇÃO CONFIRMADA" : "PAGAMENTO PENDENTE"}
            </span>
          </div>
          <div class="review-grid">
            <div><span>Categoria:</span> <strong>${escapeHTML(record.categoryName)}</strong></div>
            <div><span>Percurso:</span> 50 km • Itaitinga – CE</div>
            <div><span>Atleta 1:</span> ${escapeHTML(record.athlete1.nome)}</div>
            <div><span>CPF Atleta 1:</span> ${escapeHTML(record.athlete1.cpfFormatted)}</div>
            ${
              record.athlete2
                ? `<div><span>Atleta 2:</span> ${escapeHTML(record.athlete2.nome)}</div>
                   <div><span>CPF Atleta 2:</span> ${escapeHTML(record.athlete2.cpfFormatted)}</div>`
                : ""
            }
          </div>
        </div>
      `;
    } catch (err) {
      resultBox.innerHTML = `<div class="result-card"><p style="color: var(--danger);">${escapeHTML(err.message)}</p></div>`;
    }
  });

  // Modal Regulamento
  const regModal = document.getElementById("regModal");
  document.getElementById("btnViewReg").addEventListener("click", () => {
    regModal.classList.add("open");
    regModal.setAttribute("aria-hidden", "false");
  });
  document.getElementById("btnCloseModal").addEventListener("click", () => {
    regModal.classList.remove("open");
    regModal.setAttribute("aria-hidden", "true");
  });
  regModal.addEventListener("click", (e) => {
    if (e.target === regModal) {
      regModal.classList.remove("open");
      regModal.setAttribute("aria-hidden", "true");
    }
  });
})();

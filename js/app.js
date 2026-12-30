/**
 * Portal público Itaitinga MTB Race.
 * Consome as categorias e regras do ADM pela API compartilhada.
 */
(async function () {
  const cfg = window.MTB_CONFIG;

  async function fetchWithTimeout(url, options = {}, timeoutMs = 15000) {
    const controller = new AbortController();
    let timedOut = false;
    const timeoutId = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    try {
      return await fetch(url, { ...options, signal: controller.signal });
    } catch (error) {
      if (timedOut) {
        throw new Error("O serviço demorou para responder. Verifique sua conexão e tente novamente.");
      }
      throw error;
    } finally {
      clearTimeout(timeoutId);
    }
  }
  const PRIVACY_POLICY_VERSION = "2026-12-17-v1";

  const heroYear = document.getElementById("heroYear");
  const footerYear = document.getElementById("footerYear");
  let registrationOpensAt = null;
  let registrationClosesAt = null;
  let eventAvailabilityVerified = false;
  let registrationPeriodOpen = false;
  let eventCapacityFull = false;
  let eventAvailableSlots = null;
  const formatarData = value => {
    if (!value) return "";
    const parts = String(value).slice(0,10).split("-");
    if (parts.length !== 3 || parts[0].length !== 4) return "";
    return new Date(Number(parts[0]), Number(parts[1])-1, Number(parts[2])).toLocaleDateString("pt-BR", {day:"2-digit", month:"long", year:"numeric"});
  };
  const checkoutInfinitePayValido = value => {
    try {
      const url = new URL(String(value || ""));
      return url.protocol === "https:" && url.hostname.toLowerCase() === "checkout.infinitepay.io" && !url.username && !url.password && !url.port;
    } catch {
      return false;
    }
  };
  const safeHttpUrl = value => {
    try {
      const url = new URL(String(value || ""), document.baseURI);
      return (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password
        ? url.href
        : "";
    } catch {
      return "";
    }
  };
  const parseDataHoraEvento = (value, incluirMinutoFinal = false) => {
    const raw = String(value || "").trim().replace(" ", "T");
    if (!raw) return null;
    const normalized = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw) ? raw : raw + "-03:00";
    const timestamp = Date.parse(normalized);
    if (!Number.isFinite(timestamp)) return null;
    return incluirMinutoFinal && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(raw) ? timestamp + 59999 : timestamp;
  };
  const countdown = {
    days: document.getElementById("countdownDays"),
    hours: document.getElementById("countdownHours"),
    minutes: document.getElementById("countdownMinutes"),
    seconds: document.getElementById("countdownSeconds"),
    heading: document.getElementById("countdownHeading"),
    units: document.getElementById("countdownUnits"),
    date: document.getElementById("countdownDate")
  };
  function aplicarDisponibilidadeInscricao() {
    const disabled = !registrationPeriodOpen || eventCapacityFull;
    if (eventCapacityFull) {
      if (countdown.heading) countdown.heading.textContent = "VAGAS ESGOTADAS";
      if (countdown.units) countdown.units.hidden = true;
      if (countdown.date) countdown.date.textContent = "LIMITE DE INSCRIÇÕES ATINGIDO";
    }
    const select = document.getElementById("categorySelect");
    const next = document.getElementById("btnToStep2");
    if (select) select.disabled = disabled || !document.getElementById("a1Nascimento")?.value || !document.getElementById("a1Sexo")?.value || select.options.length <= 1;
    if (next) next.disabled = disabled || Boolean(select && select.options.length <= 1);
    document.querySelectorAll("[data-select-cat]").forEach(button => { button.disabled = disabled; });
    const paymentArea = document.getElementById("paymentActionsArea");
    if (disabled && paymentArea?.querySelector("#btnProceedInfinitePay")) {
      paymentArea.innerHTML = '<p class="form-error">O período de inscrições foi encerrado. O pagamento não está mais disponível pelo portal.</p>';
    }
    const formError = document.getElementById("step1Error");
    if (disabled && formError) {
      formError.textContent = eventCapacityFull
        ? "Todas as vagas deste evento foram preenchidas."
        : !eventAvailabilityVerified
          ? "Não foi possível confirmar a disponibilidade das inscrições. Tente novamente em instantes."
          : registrationOpensAt && Date.now() < registrationOpensAt
            ? "As inscrições ainda não foram abertas."
            : "O período de inscrições foi encerrado.";
    }
  }
  function updateRegistrationCountdown() {
    if (!eventAvailabilityVerified) {
      registrationPeriodOpen = false;
      aplicarDisponibilidadeInscricao();
      if (countdown.heading) countdown.heading.textContent = "DISPONIBILIDADE INDISPONÍVEL";
      if (countdown.units) countdown.units.hidden = true;
      if (countdown.date) countdown.date.textContent = "Não foi possível consultar o evento.";
      return false;
    }
    const now = Date.now();
    const aguardandoAbertura = registrationOpensAt !== null && now < registrationOpensAt;
    const encerrado = registrationClosesAt !== null && now > registrationClosesAt;
    registrationPeriodOpen = !aguardandoAbertura && !encerrado;
    aplicarDisponibilidadeInscricao();
    if (eventCapacityFull) return false;

    if (encerrado) {
      countdown.heading.textContent = "INSCRIÇÕES ENCERRADAS";
      countdown.units.hidden = true;
      countdown.date.textContent = "PRAZO DE INSCRIÇÃO ENCERRADO";
      return false;
    }

    const destino = aguardandoAbertura ? registrationOpensAt : registrationClosesAt;
    if (destino === null) {
      countdown.heading.textContent = "INSCRIÇÕES ABERTAS";
      countdown.units.hidden = true;
      countdown.date.textContent = "";
      return false;
    }

    countdown.heading.textContent = aguardandoAbertura ? "INSCRIÇÕES COMEÇAM EM" : "INSCRIÇÕES ENCERRAM EM";
    countdown.units.hidden = false;
    countdown.date.textContent = (aguardandoAbertura
      ? formatarData(eventData.start_date)
      : formatarData(eventData.registration_end_date)).toLocaleUpperCase("pt-BR");
    const remaining = Math.max(0, destino - now);
    const totalSeconds = Math.floor(remaining / 1000);
    countdown.days.textContent = String(Math.floor(totalSeconds / 86400)).padStart(3, "0");
    countdown.hours.textContent = String(Math.floor((totalSeconds % 86400) / 3600)).padStart(2, "0");
    countdown.minutes.textContent = String(Math.floor((totalSeconds % 3600) / 60)).padStart(2, "0");
    countdown.seconds.textContent = String(totalSeconds % 60).padStart(2, "0");
    return true;
  }

  let eventData = {};
  try {
    const eventUrl = cfg.API_BASE_URL.replace(/\/$/,"") + "/public/event?evento=" + encodeURIComponent(cfg.EVENT_ID);
    const eventResponse = await fetchWithTimeout(eventUrl, {headers:{Accept:"application/json"}});
    const eventResult = await eventResponse.json();
    if (!eventResponse.ok || !eventResult.sucesso || !eventResult.dados?.evento) {
      throw new Error(eventResult.mensagem || "Não foi possível carregar os dados do evento.");
    }
    eventData = eventResult.dados.evento;
    eventAvailabilityVerified = true;
    const eventDate = formatarData(eventData.event_date);
    const eventYear = eventData.event_date ? String(eventData.event_date).slice(0,4) : "";
    if (heroYear) heroYear.textContent = eventYear;
    if (footerYear) footerYear.textContent = eventYear;
    const xcmEventYear = document.getElementById("xcmEventYear");
    if (xcmEventYear) xcmEventYear.textContent = eventYear;
    const eventTitle = eventYear ? `Itaitinga MTB Race ${eventYear}` : "Itaitinga MTB Race";
    document.title = `${eventTitle} — Inscrições Oficiais`;
    const metaDescription = `Portal oficial de inscrições do ${eventTitle}. Consulte categorias, percursos e informações do evento.`;
    document.querySelector('meta[name="description"]')?.setAttribute("content", metaDescription);
    document.querySelector('meta[property="og:title"]')?.setAttribute("content", `${eventTitle} — Inscrições Oficiais`);
    document.querySelector('meta[property="og:description"]')?.setAttribute("content", metaDescription);
    document.querySelector('meta[name="twitter:title"]')?.setAttribute("content", `${eventTitle} — Inscrições Oficiais`);
    document.querySelector('meta[name="twitter:description"]')?.setAttribute("content", metaDescription);
    const eventDateValue = document.getElementById("eventDateValue");
    if (eventDateValue) eventDateValue.textContent = eventDate || "A definir";
    const xcmEventDate = document.getElementById("xcmEventDate");
    if (xcmEventDate) xcmEventDate.textContent = eventDate || "DATA A DEFINIR";
    const mapsLink = document.getElementById("eventMapsLink");
    const mapsUrl = safeHttpUrl(eventData.maps_url);
    if (mapsLink && mapsUrl) {
      mapsLink.href = mapsUrl;
      mapsLink.hidden = false;
    } else if (mapsLink) {
      mapsLink.hidden = true;
      mapsLink.removeAttribute("href");
    }
    const whatsappGroupLink = document.getElementById("eventWhatsappGroupLink");
    const whatsappUrl = safeHttpUrl(eventData.whatsapp_group_url);
    if (whatsappGroupLink && whatsappUrl.startsWith("https://")) {
      whatsappGroupLink.href = whatsappUrl;
      whatsappGroupLink.hidden = false;
    } else if (whatsappGroupLink) {
      whatsappGroupLink.hidden = true;
      whatsappGroupLink.removeAttribute("href");
    }
    registrationOpensAt = parseDataHoraEvento(eventData.start_date);
    registrationClosesAt = parseDataHoraEvento(eventData.registration_end_date, true);
  } catch (eventError) {
    console.error("Falha ao carregar dados do evento:", eventError);
    eventAvailabilityVerified = false;
    registrationPeriodOpen = false;
    if (heroYear) heroYear.textContent = "";
    const eventDateValue = document.getElementById("eventDateValue");
    if (eventDateValue) eventDateValue.textContent = "Indisponível";
    const retryBox = document.getElementById("categoryLoadError");
    if (retryBox) {
      retryBox.hidden = false;
      retryBox.querySelector("strong")?.replaceChildren("Não foi possível confirmar a disponibilidade do evento.");
      const paragraph = retryBox.querySelector("p");
      if (paragraph) paragraph.textContent = "As inscrições foram bloqueadas por segurança. Verifique sua conexão e tente novamente.";
    }
    if (countdown.heading) countdown.heading.textContent = "DISPONIBILIDADE INDISPONÍVEL";
    if (countdown.units) countdown.units.hidden = true;
    if (countdown.date) countdown.date.textContent = "Tente novamente para consultar o evento.";
  }

  if (countdown.heading) {
    updateRegistrationCountdown();
    if ((registrationOpensAt !== null && Date.now() < registrationOpensAt) ||
        (registrationClosesAt !== null && Date.now() <= registrationClosesAt)) {
      const countdownTimer = setInterval(() => {
        if (!updateRegistrationCountdown()) clearInterval(countdownTimer);
      }, 1000);
    }
  }

  let categories = [];
  let eventDate = null;
  let routeOrder = new Map();
  let selectedCategory = null;
  let lastCreatedRecord = null;
  let lookupAccessCode = "";

  const $ = id => document.getElementById(id);
  const scrollBehavior = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
  const escapeHTML = value => String(value ?? "").replace(/[&<>"']/g, ch => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"
  }[ch]));

  function maskCPF(value) {
    const d = String(value || "").replace(/\D/g, "").slice(0, 11);
    return d.replace(/^(\d{3})(\d)/, "$1.$2")
      .replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
      .replace(/^(\d{3})\.(\d{3})\.(\d{3})(\d{1,2})$/, "$1.$2.$3-$4");
  }
  function maskPhone(value) {
    const d = String(value || "").replace(/\D/g, "").slice(0, 11);
    if (d.length < 3) return d;
    if (d.length <= 10) return d.replace(/^(\d{2})(\d{0,4})(\d{0,4})$/, "($1) $2-$3").replace(/-$/, "");
    return d.replace(/^(\d{2})(\d{5})(\d{0,4})$/, "($1) $2-$3");
  }
  function validarCPF(value) {
    const cpf = String(value || "").replace(/\D/g, "");
    if (!/^\d{11}$/.test(cpf) || /^(\d)\1{10}$/.test(cpf)) return false;
    let sum = 0;
    for (let i=0;i<9;i++) sum += Number(cpf[i]) * (10-i);
    let r = sum % 11, d1 = r < 2 ? 0 : 11-r;
    if (d1 !== Number(cpf[9])) return false;
    sum = 0;
    for (let i=0;i<10;i++) sum += Number(cpf[i]) * (11-i);
    r = sum % 11;
    return (r < 2 ? 0 : 11-r) === Number(cpf[10]);
  }
  function dinheiro(value) {
    return Number(value) > 0
      ? Number(value).toLocaleString("pt-BR",{style:"currency",currency:"BRL"})
      : "Valor indisponível";
  }

  async function carregarPercursos() {
    const box = document.getElementById("routesGrid");
    if (!box) return;
    if (!box.dataset.routeImageErrorHandler) {
      box.addEventListener("error", event => {
        if (event.target.matches(".route-card-image")) event.target.hidden = true;
      }, true);
      box.dataset.routeImageErrorHandler = "true";
    }
    try {
      const url = cfg.API_BASE_URL.replace(/\/$/,"") + "/public/routes?evento=" + encodeURIComponent(cfg.EVENT_ID);
      const response = await fetchWithTimeout(url, {headers:{Accept:"application/json"}});
      const result = await response.json();
      if (!response.ok || !result.sucesso || !Array.isArray(result.dados?.percursos)) {
        throw new Error(result.mensagem || "Não foi possível carregar os percursos.");
      }
      const percursos = result.dados.percursos;
      routeOrder = new Map(percursos.map((percurso, index) => [String(percurso.id), index]));
      if (!percursos.length) {
        box.innerHTML = '<p class="routes-loading" role="status">Os percursos serão divulgados em breve.</p>';
        return;
      }
      box.innerHTML = percursos.map(p => {
        const imagemUrl = safeHttpUrl(p.imagemUrl);
        const mapaUrl = p.mapaUrl && String(p.mapaUrl).trim() ? safeHttpUrl(p.mapaUrl) : "";
        return `
        <article class="route-card">
          ${imagemUrl ? '<img class="route-card-image" src="' + escapeHTML(imagemUrl) + '" alt="Percurso ' + escapeHTML(p.nome) + '" loading="lazy">' : ''}
          <div class="route-card-content">
            <span class="route-card-label">PERCURSO OFICIAL</span>
            <h3>${escapeHTML(p.nome)}</h3>
            <div class="route-card-stats">
              ${p.distanciaKm != null ? '<div><strong>' + Number(p.distanciaKm).toLocaleString("pt-BR") + ' km</strong><span>DISTÂNCIA</span></div>' : ''}
              ${p.altimetriaM != null ? '<div class="route-altimetry"><strong>' + Number(p.altimetriaM).toLocaleString("pt-BR") + ' m+</strong><span>ALTIMETRIA</span></div>' : ''}
            </div>
            ${p.descricao ? '<p>' + escapeHTML(p.descricao) + '</p>' : ''}
            ${mapaUrl ? '<a class="btn btn-secondary btn-sm" href="' + escapeHTML(mapaUrl) + '" target="_blank" rel="noopener noreferrer">Ver mapa do percurso ↗</a>' : ''}
            ${p.possuiGpx ? '<a class="btn btn-secondary btn-sm" href="./percurso.html?id=' + encodeURIComponent(p.id) + '">Ver percurso no mapa ↗</a>' : ''}
            ${p.possuiGpx ? '<a class="btn btn-primary btn-sm" href="' + escapeHTML(cfg.API_BASE_URL.replace(/\/$/,"") + "/public/routes/" + encodeURIComponent(p.id) + "/gpx?evento=" + encodeURIComponent(cfg.EVENT_ID)) + '">Baixar arquivo GPX ↓</a>' : ''}
          </div>
        </article>`;
      }).join("");
    } catch (error) {
      console.error("Falha ao carregar percursos:", error);
      box.innerHTML = '<p class="routes-loading" role="status">Não foi possível carregar os percursos no momento.</p>';
    }
  }

  async function carregarCategorias() {
    const url = cfg.API_BASE_URL.replace(/\/$/,"") + "/public/categories?evento=" + encodeURIComponent(cfg.EVENT_ID);
    const response = await fetchWithTimeout(url, {headers:{Accept:"application/json"}});
    const result = await response.json();
    if (!response.ok || !result.sucesso || !Array.isArray(result.dados?.categorias)) {
      throw new Error(result.mensagem || "Não foi possível carregar as categorias.");
    }
    categories = result.dados.categorias;
    eventCapacityFull = Boolean(result.dados.full) || (categories.length > 0 && categories.every(cat => Boolean(cat.full)));
    eventAvailableSlots = result.dados.availableSlots == null ? null : Number(result.dados.availableSlots);
    eventDate = String(result.dados.eventDate || "").slice(0,10) || null;
    categories.sort((a, b) => {
      const aOrder = routeOrder.has(String(a.routeId || "")) ? routeOrder.get(String(a.routeId)) : Number.MAX_SAFE_INTEGER;
      const bOrder = routeOrder.has(String(b.routeId || "")) ? routeOrder.get(String(b.routeId)) : Number.MAX_SAFE_INTEGER;
      if (aOrder !== bOrder) return aOrder - bOrder;
      return String(a.name || "").localeCompare(String(b.name || ""), "pt-BR");
    });
  }

  function categoriasCompativeisComAtleta1() {
    const nascimento = $("a1Nascimento")?.value || "";
    const sexo = $("a1Sexo")?.value || "";
    if (!nascimento || !sexo) return [];
    const idade = calcularIdade(nascimento, eventDate);
    if (idade === null) return [];
    return categories.filter(cat => {
      const vagasNecessarias = cat.isTeam || String(cat.participationType || "").toUpperCase() === "DUPLA" ? 2 : 1;
      if (eventCapacityFull || cat.full) return false;
      if (eventAvailableSlots != null && eventAvailableSlots < vagasNecessarias) return false;
      if (cat.availableSlots != null && Number(cat.availableSlots) < vagasNecessarias) return false;
      const min = cat.minAge == null ? null : Number(cat.minAge);
      const max = cat.maxAge == null ? null : Number(cat.maxAge);
      if (min !== null && idade < min) return false;
      if (max !== null && idade > max) return false;
      const composition = String(cat.composition || "LIVRE").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase();
      if (composition.includes("MASCULINA") && sexo !== "Masculino") return false;
      if (composition.includes("FEMININA") && sexo !== "Feminino") return false;
      return true;
    });
  }

  function renderCategories() {
    const dadosAtletaPreenchidos = Boolean($("a1Nascimento")?.value && $("a1Sexo")?.value && calcularIdade($("a1Nascimento").value, eventDate) !== null);
    const disponiveis = categoriasCompativeisComAtleta1();
    // Mantém a ordem oficial dos percursos recebida em /public/routes.
    // O sort anterior por displayOrder/order ignorava o percurso e podia
    // misturar categorias de percursos diferentes.
    const catalogo = [...categories].sort((a, b) => {
      const aOrder = routeOrder.has(String(a.routeId || ""))
        ? routeOrder.get(String(a.routeId))
        : Number.MAX_SAFE_INTEGER;
      const bOrder = routeOrder.has(String(b.routeId || ""))
        ? routeOrder.get(String(b.routeId))
        : Number.MAX_SAFE_INTEGER;
      return aOrder - bOrder ||
        String(a.name || "").localeCompare(String(b.name || ""), "pt-BR");
    });
    $("categoriesGrid").hidden = false;
    $("categoriesGrid").innerHTML = catalogo.length ? catalogo.map(cat => {
      const percurso = [
        cat.routeName || "Percurso não informado",
        cat.routeDistanceKm != null ? Number(cat.routeDistanceKm).toLocaleString("pt-BR") + " km" : ""
      ].filter(Boolean).join(" • ");
      const descricao = String(cat.description || "").split(" • Percurso:")[0].trim();
      const idadeMinima = cat.minAge == null || cat.minAge === "" ? "Não definida" : `${Number(cat.minAge)} anos`;
      const idadeMaxima = cat.maxAge == null || cat.maxAge === "" ? "Não definida" : `${Number(cat.maxAge)} anos`;
      const vagasNecessarias = cat.isTeam || String(cat.participationType || "").toUpperCase() === "DUPLA" ? 2 : 1;
      const vagasInsuficientes = (eventAvailableSlots != null && eventAvailableSlots < vagasNecessarias) ||
        (cat.availableSlots != null && Number(cat.availableSlots) < vagasNecessarias);
      const semVagas = Boolean(eventCapacityFull || cat.full || vagasInsuficientes);
      const disponibilidade = semVagas ? "SEM VAGAS" :
        cat.availableSlots != null ? `Restam ${Number(cat.availableSlots)} vaga(s)` : "";
      return `
      <article class="cat-card${semVagas ? " cat-card--full" : ""}"${semVagas ? ' aria-label="Categoria ' + escapeHTML(cat.name) + ', sem vagas disponíveis"' : ""}>
        <div>
          <div class="cat-card-heading">
            <span class="cat-type">${escapeHTML(percurso)}</span>
            ${semVagas ? '<span class="cat-availability cat-availability--full" role="status">SEM VAGAS</span>' : ""}
          </div>
          <h3 class="cat-name">${escapeHTML(cat.name)}</h3>
          <p class="cat-meta">${escapeHTML(descricao)}</p>
          <div class="cat-age-range" aria-label="Faixa etária da categoria">
            <span><strong>Idade mínima:</strong> ${escapeHTML(idadeMinima)}</span>
            <span><strong>Idade máxima:</strong> ${escapeHTML(idadeMaxima)}</span>
          </div>
          <div class="cat-price"><span class="cat-price-label">Valor da inscrição</span>
            <strong>${escapeHTML(dinheiro(cat.price))}</strong></div>
          ${!semVagas && disponibilidade ? `<p class="cat-meta cat-availability-open" aria-label="Disponibilidade de vagas">${escapeHTML(disponibilidade)}</p>` : ""}
        </div>
      </article>`;
    }).join("") : '<p class="routes-loading" role="status">Nenhuma categoria disponível no momento.</p>';

    $("categorySelect").innerHTML = '<option value="">'+ (dadosAtletaPreenchidos ? 'Selecione a categoria...' : 'Informe nascimento e sexo para ver as categorias') + '</option>' +
      disponiveis.map(cat => `<option value="${escapeHTML(cat.id)}">${escapeHTML(cat.name)}${cat.routeName ? " - " + escapeHTML(cat.routeName) : ""} (${escapeHTML(dinheiro(cat.price))})</option>`).join("");
    if (selectedCategory && !disponiveis.some(cat => String(cat.id) === String(selectedCategory.id))) handleCategoryChange("");
    $("categorySelect").disabled = !dadosAtletaPreenchidos || !registrationPeriodOpen;
    aplicarDisponibilidadeInscricao();
  }

  async function carregarEstados() {
    const fallback = ["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"].map(sigla => ({sigla,nome:sigla}));
    let estados;
    try {
      const response = await fetchWithTimeout("https://servicodados.ibge.gov.br/api/v1/localidades/estados", {}, 10000);
      if (!response.ok) throw new Error("Não foi possível carregar os estados.");
      estados = await response.json();
    } catch (error) {
      console.warn("IBGE indisponível; usando lista local de UFs.",error);
      estados = fallback;
    }
    estados.sort((a,b) => a.nome.localeCompare(b.nome,"pt-BR"));
    ["a1Estado","a2Estado"].forEach(id => {
      const select = $(id);
      select.innerHTML = '<option value="">Selecione o estado</option>' +
        estados.map(e => `<option value="${escapeHTML(e.sigla)}">${escapeHTML(e.sigla)} - ${escapeHTML(e.nome)}</option>`).join("");
      select.setAttribute("aria-busy","false");
    });
  }

  const cityRequestSequence = [0,0,0];

  async function carregarCidades(atleta, uf) {
    const select = $("a"+atleta+"Cidade");
    const requestId = ++cityRequestSequence[atleta];
    select.disabled = true;
    select.setAttribute("aria-busy","true");
    select.innerHTML = '<option value="">Carregando cidades...</option>';
    if (!uf) {
      select.innerHTML = '<option value="">Selecione primeiro o estado</option>';
      select.setAttribute("aria-busy","false");
      return;
    }
    try {
      const r = await fetchWithTimeout("https://servicodados.ibge.gov.br/api/v1/localidades/estados/"+encodeURIComponent(uf)+"/municipios", {}, 10000);
      if (!r.ok) throw new Error("Falha ao consultar cidades.");
      const cities = await r.json();
      if (requestId !== cityRequestSequence[atleta]) return;
      cities.sort((a,b) => a.nome.localeCompare(b.nome,"pt-BR"));
      select.innerHTML = '<option value="">Selecione a cidade</option>' +
        cities.map(c => `<option value="${escapeHTML(c.nome)}">${escapeHTML(c.nome)}</option>`).join("");
      select.disabled = false;
      select.setAttribute("aria-busy","false");
    } catch (e) {
      if (requestId !== cityRequestSequence[atleta]) return;
      select.innerHTML = '<option value="">Não foi possível carregar as cidades</option>';
      select.disabled = true;
      select.setAttribute("aria-busy","false");
      throw e;
    }
  }

  function documentosCategoria() {
    const docs = Array.isArray(selectedCategory?.requiredDocuments) ? [...selectedCategory.requiredDocuments] : [];
    if (selectedCategory?.isLocal && !docs.includes("COMPROVANTE_RESIDENCIA")) docs.push("COMPROVANTE_RESIDENCIA");
    return docs;
  }
  const docLabels = {
    RG:"RG", CPF:"CPF", CERTIDAO:"Certidão", COMPROVANTE_RESIDENCIA:"Comprovante de residência"
  };
  function renderDocumentos() {
    const area = $("registrationDocuments");
    const docs = documentosCategoria();
    if (!selectedCategory || !docs.length) {
      area.hidden = true;
      area.innerHTML = "";
      return;
    }
    const dupla = Boolean(selectedCategory.isTeam);
    const group = (athlete,title) => `
      <div class="registration-documents-box" role="group" aria-labelledby="registration-documents-title-${athlete}">
        <h3 id="registration-documents-title-${athlete}">${title}</h3>
        ${docs.map((type,index) => {
          const inputId = `registration-document-${athlete}-${index+1}`;
          const helpId = `registration-document-help-${athlete}-${index+1}`;
          return `
          <div class="registration-document-item">
            <label for="${inputId}"><small>${escapeHTML(docLabels[type] || type)} *</small></label>
            <input id="${inputId}" type="file" data-document-type="${escapeHTML(type)}" data-athlete="${athlete}"
              aria-describedby="${helpId}" accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp" required>
            <span id="${helpId}" class="registration-document-help">Arquivo obrigatório. PDF, JPG, PNG ou WEBP — até 5 MB.</span>
          </div>`;
        }).join("")}
      </div>`;
    area.innerHTML = group(1,dupla ? "DOCUMENTOS DO ATLETA 1" : "DOCUMENTOS OBRIGATÓRIOS");
    area.hidden = false;
  }

  function handleCategoryChange(id) {
    if (!registrationPeriodOpen) { aplicarDisponibilidadeInscricao(); return; }
    limparErrosValidacao();
    selectedCategory = categories.find(c => String(c.id) === String(id)) || null;
    $("categorySelect").value = selectedCategory?.id || "";
    $("step1Error").textContent = "";
    const dupla = Boolean(selectedCategory?.isTeam);
    $("athlete2Fieldset").classList.toggle("hidden",!dupla);
    $("athlete2Fieldset").querySelector("legend").textContent = dupla ? "Identificação do Atleta 2 (Nome e CPF)" : "Dados do Atleta 2 (Parceiro de Dupla)";
    $("athlete2Hint")?.classList.toggle("hidden",!dupla);
    $("athlete1Legend").textContent = dupla ? "Dados do Atleta 1 (Responsável)" : "Dados do Atleta";
    ["a2Nome","a2Cpf","a2Nascimento","a2Sexo","a2Telefone","a2Email","a2Estado","a2Cidade","a2Pcd","a2Equipe"].forEach(id => {
      const el = $(id);
      const reservado = id === "a2Nome" || id === "a2Cpf";
      el.required = dupla && reservado;
      el.disabled = !dupla || !reservado;
      el.closest(".field")?.classList.toggle("hidden",dupla && !reservado);
      if (!dupla || !reservado) {
        if (el.tagName === "SELECT") el.selectedIndex = 0;
        else el.value = "";
      }
    });
    renderDocumentos();
  }

  function lerArquivo(file) {
    return new Promise((resolve,reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Não foi possível ler um dos documentos."));
      reader.onabort = () => reject(new Error("A leitura de um dos documentos foi cancelada. Selecione o arquivo novamente."));
      reader.onload = () => {
        const result = typeof reader.result === "string" ? reader.result : "";
        const separator = result.indexOf(",");
        const base64 = separator >= 0 ? result.slice(separator + 1) : "";
        if (!result.startsWith("data:") || !base64) {
          reject(new Error("Não foi possível preparar um dos documentos. Selecione o arquivo novamente."));
          return;
        }
        resolve(base64);
      };
      reader.readAsDataURL(file);
    });
  }

  async function coletarDocumentos(athlete) {
    const inputs = Array.from(document.querySelectorAll(`input[data-document-type][data-athlete="${athlete}"]`));
    return Promise.all(inputs.map(async input => {
      const file = input.files?.[0];
      if (!file) throw new Error(`Anexe o documento obrigatório ${input.dataset.documentType} do atleta ${athlete}.`);
      const allowed = ["application/pdf","image/jpeg","image/png","image/webp"];
      if (file.size > 5*1024*1024 || !allowed.includes(file.type)) {
        throw new Error(`O documento ${input.dataset.documentType} deve ser PDF, JPG, PNG ou WEBP e ter até 5 MB.`);
      }
      return {
        tipo:input.dataset.documentType,
        nome:file.name,
        mimeType:file.type,
        arquivoBase64:await lerArquivo(file)
      };
    }));
  }

  function atleta(prefix) {
    return {
      nome:$(prefix+"Nome").value.trim(),
      cpf:$(prefix+"Cpf").value.trim(),
      dataNascimento:$(prefix+"Nascimento").value,
      sexo:$(prefix+"Sexo").value,
      telefone:$(prefix+"Telefone").value.trim(),
      email:$(prefix+"Email").value.trim(),
      estado:$(prefix+"Estado").value,
      cidade:$(prefix+"Cidade").value,
      pcd:$(prefix+"Pcd").value || "NAO",
      equipe:$(prefix+"Equipe") ? ($(prefix+"Equipe").value.trim() || (prefix === "a1" ? "Independente" : "")) : ""
    };
  }

  function calcularIdade(dataNascimento, dataReferencia = eventDate) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dataNascimento || "") || !/^\d{4}-\d{2}-\d{2}$/.test(dataReferencia || "")) return null;
    const [ano,mes,dia] = dataNascimento.split("-").map(Number);
    const [anoRef,mesRef,diaRef] = dataReferencia.split("-").map(Number);
    const nascimento = new Date(Date.UTC(ano,mes-1,dia));
    const referencia = new Date(Date.UTC(anoRef,mesRef-1,diaRef));
    if (nascimento.getUTCFullYear() !== ano || nascimento.getUTCMonth() !== mes-1 || nascimento.getUTCDate() !== dia ||
        referencia.getUTCFullYear() !== anoRef || referencia.getUTCMonth() !== mesRef-1 || referencia.getUTCDate() !== diaRef || nascimento > referencia) return null;
    let idade = anoRef - ano;
    if (mesRef < mes || (mesRef === mes && diaRef < dia)) idade--;
    return idade;
  }

  function limparErroCampo(target) {
    if (!target) return;
    const field = target.closest(".field, .registration-document-item, .checkbox-agree");
    const hint = field?.querySelector(":scope > .field-error-message");
    const hintId = hint?.id;
    hint?.remove();
    target.classList.remove("is-invalid");
    target.removeAttribute("aria-invalid");
    if (hintId) {
      const describedBy = (target.getAttribute("aria-describedby") || "")
        .split(/\s+/).filter(id => id && id !== hintId);
      if (describedBy.length) target.setAttribute("aria-describedby", describedBy.join(" "));
      else target.removeAttribute("aria-describedby");
    }
  }

  function mostrarErroCampo(target, message) {
    if (!target) return;
    limparErroCampo(target);
    const field = target.closest(".field, .registration-document-item, .checkbox-agree");
    if (!field) return;
    const hint = document.createElement("small");
    hint.className = "field-error-message";
    hint.textContent = message;
    hint.id = (target.id || target.name || "campo") + "-error";
    field.appendChild(hint);
    target.classList.add("is-invalid");
    target.setAttribute("aria-invalid", "true");
    const describedBy = (target.getAttribute("aria-describedby") || "")
      .split(/\s+/).filter(Boolean);
    if (!describedBy.includes(hint.id)) describedBy.push(hint.id);
    target.setAttribute("aria-describedby", describedBy.join(" "));
  }

  function focarResumoErro(box) {
    if (!box) return;
    box.scrollIntoView({behavior:scrollBehavior(),block:"center"});
    requestAnimationFrame(() => box.focus({preventScroll:true}));
  }

  function validarAtleta(a,n) {
    const prefix = "a" + n;
    const checks = [
      ["Nome", a.nome, `Informe o nome completo do atleta ${n}.`],
      ["Cpf", a.cpf, `Informe o CPF do atleta ${n}.`],
      ["Nascimento", a.dataNascimento, `Informe a data de nascimento do atleta ${n}.`],
      ["Sexo", a.sexo, `Selecione o sexo do atleta ${n}.`],
      ["Telefone", a.telefone, `Informe o telefone do atleta ${n}.`],
      ["Email", a.email, `Informe o e-mail do atleta ${n}.`],
      ["Estado", a.estado, `Selecione o estado do atleta ${n}.`],
      ["Cidade", a.cidade, `Selecione a cidade do atleta ${n}.`]
    ];
    for (const [suffix,value,message] of checks) {
      if (!String(value || "").trim()) return {message,fieldId:prefix+suffix};
    }
    if (!validarCPF(a.cpf)) return {message:`O CPF do atleta ${n} é inválido. Confira os números digitados.`,fieldId:prefix+"Cpf"};
    if (calcularIdade(a.dataNascimento) === null) return {message:`A data de nascimento do atleta ${n} é inválida.`,fieldId:prefix+"Nascimento"};
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a.email)) return {message:`O e-mail do atleta ${n} está em formato inválido.`,fieldId:prefix+"Email"};
    if (a.telefone.replace(/\D/g,"").length < 10) return {message:`O telefone do atleta ${n} está incompleto. Informe o DDD e o número.`,fieldId:prefix+"Telefone"};
    return null;
  }

  function coletarFormData() {
    const a1 = atleta("a1");
    const a2 = selectedCategory?.isTeam ? atleta("a2") : null;
    return {categoryId:selectedCategory?.id,categoryName:selectedCategory?.name,isTeam:Boolean(selectedCategory?.isTeam),athlete1:a1,athlete2:a2};
  }

  function validarFormulario(data) {
    if (!selectedCategory) return {message:"Selecione uma categoria para continuar.",fieldId:"categorySelect"};
    let error = validarAtleta(data.athlete1,1);
    if (error) return error;
    const idadeMinima = selectedCategory.minAge == null ? null : Number(selectedCategory.minAge);
    const idadeMaxima = selectedCategory.maxAge == null ? null : Number(selectedCategory.maxAge);
    const idadeAtleta1 = calcularIdade(data.athlete1.dataNascimento, eventDate);
    if (idadeAtleta1 === null) return {message:"A data de nascimento do atleta não é válida para a data do evento.",fieldId:"a1Nascimento"};
    if (idadeMinima !== null && idadeAtleta1 < idadeMinima) return {message:`O atleta terá ${idadeAtleta1} anos na data do evento e precisa ter pelo menos ${idadeMinima} anos.`,fieldId:"a1Nascimento"};
    if (idadeMaxima !== null && idadeAtleta1 > idadeMaxima) return {message:`O atleta terá ${idadeAtleta1} anos na data do evento e não pode ultrapassar ${idadeMaxima} anos.`,fieldId:"a1Nascimento"};
    const composition = String(selectedCategory.composition || "LIVRE").toUpperCase();
    if (!data.isTeam && ((composition === "MASCULINA" && data.athlete1.sexo !== "Masculino") ||
      (composition === "FEMININA" && data.athlete1.sexo !== "Feminino"))) {
      return {message:"O sexo selecionado não corresponde à composição desta categoria.",fieldId:"a1Sexo"};
    }
    if (data.isTeam) {
      if (!String(data.athlete2.nome || "").trim()) return {message:"Informe o nome completo do Atleta 2.",fieldId:"a2Nome"};
      if (!validarCPF(data.athlete2.cpf)) return {message:"Informe um CPF válido para o Atleta 2.",fieldId:"a2Cpf"};
      if (data.athlete1.cpf.replace(/\D/g,"") === data.athlete2.cpf.replace(/\D/g,"")) {
        return {message:"Os dois atletas precisam ter CPFs diferentes.",fieldId:"a2Cpf"};
      }
    }
    const docs = documentosCategoria();
    for (const n of [1]) {
      for (const type of docs) {
        const input = document.querySelector(`input[data-document-type="${type}"][data-athlete="${n}"]`);
        if (!input?.files?.[0]) return {message:`Anexe o documento obrigatório ${docLabels[type] || type} do atleta ${n}.`,fieldId:null,element:input};
        const file=input.files[0];
        const allowed=["application/pdf","image/jpeg","image/png","image/webp"];
        if (file.size>5*1024*1024 || !allowed.includes(file.type)) {
          return {message:`O documento ${docLabels[type] || type} do atleta ${n} deve ser PDF, JPG, PNG ou WEBP e ter até 5 MB.`,fieldId:null,element:input};
        }
      }
    }
    return null;
  }

  function limparErrosValidacao() {
    document.querySelectorAll("#step1 .is-invalid").forEach(limparErroCampo);
  }

  function mostrarErroValidacao(error) {
    limparErrosValidacao();
    const box=$("step1Error");
    box.textContent=error.message;
    const target=error.fieldId ? $(error.fieldId) : error.element;
    if (target) {
      mostrarErroCampo(target,error.message);
      target.scrollIntoView({behavior:scrollBehavior(),block:"center"});
      setTimeout(()=>target.focus({preventScroll:true}),250);
    } else {
      focarResumoErro(box);
    }
  }

  function goToStep(step) {
    document.querySelectorAll(".form-step").forEach((el,i) => el.classList.toggle("active",i+1===step));
    document.querySelectorAll(".stepper .step").forEach(el => {
      const n=Number(el.dataset.step);
      el.classList.toggle("active",n===step);
      el.classList.toggle("completed",n<step);
      if (n===step) el.setAttribute("aria-current","step");
      else el.removeAttribute("aria-current");
    });
    const focusTarget = step === 1
      ? $("athlete1Legend")
      : step === 2
        ? document.querySelector("#step2 .step-title")
        : document.querySelector("#step3 .payment-title");
    requestAnimationFrame(() => focusTarget?.focus({preventScroll:true}));
  }

  function scrollToRegistration() {
    const section=$("inscricao");
    const navbar=document.querySelector(".navbar");
    const offset=navbar ? navbar.getBoundingClientRect().height : 0;
    const top=section.getBoundingClientRect().top + window.scrollY - offset - 12;
    window.scrollTo({top:Math.max(0,top),behavior:scrollBehavior()});
  }

  function renderReview(data) {
    const one = data.athlete1;
    const two = data.athlete2;
    const card = (a,title) => `
      <div class="review-group"><h4>${title}</h4><div class="review-grid">
        <div><span>Nome:</span> ${escapeHTML(a.nome)}</div><div><span>CPF:</span> ${escapeHTML(a.cpf)}</div>
        <div><span>Nascimento:</span> ${escapeHTML(a.dataNascimento)}</div><div><span>Sexo:</span> ${escapeHTML(a.sexo)}</div>
        <div><span>Telefone:</span> ${escapeHTML(a.telefone)}</div><div><span>E-mail:</span> ${escapeHTML(a.email)}</div>
        <div><span>Estado:</span> ${escapeHTML(a.estado)}</div><div><span>Cidade:</span> ${escapeHTML(a.cidade)}</div>
        <div><span>PCD:</span> ${a.pcd === "SIM" ? "Sim" : "Não"}</div>
        ${a.equipe ? `<div><span>Equipe:</span> ${escapeHTML(a.equipe)}</div>` : ""}
      </div></div>`;
    $("reviewContent").innerHTML = `
      <div class="review-group"><h4>Categoria escolhida</h4><div><strong>${escapeHTML(data.categoryName)}</strong>${selectedCategory.routeName ? " — Percurso: " + escapeHTML(selectedCategory.routeName) : ""} — ${escapeHTML(dinheiro(selectedCategory.price))}</div></div>
      ${card(one,data.isTeam ? "Atleta 1" : "Dados do atleta")}
${two ? `<div class="review-group"><h4>Atleta 2</h4><div><strong>${escapeHTML(two.nome)}</strong> — CPF ${escapeHTML(two.cpf)}</div><p>O Atleta 2 completará os demais dados e enviará seus documentos após o cadastro inicial.</p></div>` : ""}`;
  }

  async function selecionarPagamentoDupla(opcao) {
    const area=$("paymentActionsArea");
    if (!registrationPeriodOpen) { aplicarDisponibilidadeInscricao(); return; }
    const buttons=Array.from(area.querySelectorAll("[data-payment-option]"));
    if (buttons.some(button=>button.disabled)) return;
    buttons.forEach(button=>button.disabled=true);
    area.setAttribute("aria-busy","true");
    area.querySelector("[data-payment-feedback]")?.remove();
    const feedback=document.createElement("p");
    feedback.className="form-error";
    feedback.dataset.paymentFeedback="true";
    feedback.setAttribute("role","status");
    feedback.textContent="Gerando seu link de pagamento...";
    area.appendChild(feedback);
    try {
      const response=await fetchWithTimeout(cfg.API_BASE_URL.replace(/\/$/,"")+"/public/registration-payment-option",{
        method:"POST",
        headers:{"Content-Type":"application/json","Accept":"application/json"},
        body:JSON.stringify({evento:cfg.EVENT_ID,cpf:lastCreatedRecord?.raw?.atletas?.[0]?.cpf,codigoAcesso:lastCreatedRecord?.raw?.atletas?.[0]?.codigoAcesso,opcao})
      });
      const result=await response.json().catch(()=>({}));
      if(!response.ok||!result.sucesso||!result.dados?.checkoutUrl) throw new Error(result.mensagem||"Não foi possível gerar o link de pagamento.");
      const checkoutUrl=result.dados.checkoutUrl;
      if (!checkoutInfinitePayValido(checkoutUrl)) throw new Error("A API retornou um link de pagamento inválido. Tente novamente ou entre em contato com a organização.");
      const individual=opcao==="PARTE";
      area.innerHTML=`
        <p class="lookup-payment-notice">${individual
          ? "Sua parte foi selecionada. Compartilhe com o Atleta 2 o código individual dele exibido após a inscrição, para que possa consultar e concluir o cadastro."
          : "Pagamento integral selecionado. O Atleta 2 não precisará realizar outro pagamento."}</p>
        <button type="button" class="btn btn-primary btn-lg" id="btnProceedInfinitePay">${individual?"Pagar minha parte":"Pagar a dupla integralmente"} — ${escapeHTML(dinheiro(result.dados.valor))}</button>`;
      area.setAttribute("aria-busy","false");
      $("btnProceedInfinitePay").addEventListener("click",()=>{
        if (!registrationPeriodOpen) { aplicarDisponibilidadeInscricao(); return; }
        window.location.assign(checkoutUrl);
      });
    } catch(error) {
      area.setAttribute("aria-busy","false");
      feedback.setAttribute("role","alert");
      feedback.textContent=error.message||"Não foi possível gerar o link. Tente novamente.";
      buttons.forEach(button=>button.disabled=false);
    }
  }

  function renderPaymentStep(record) {
    lastCreatedRecord = record;
    $("regProtocol").textContent = record.protocol || "—";
    $("regStatusBadge").className = "status-pill status-pending";
    $("regStatusBadge").textContent = "AGUARDANDO PAGAMENTO";
    const isPair=Boolean(record.raw?.dupla);
    const half=Math.floor(Math.round(Number(record.amount||0)*100)/2)/100;

    $("paymentSummary").innerHTML = `
      <div><strong>Protocolo:</strong> ${escapeHTML(record.protocol)}</div>
      <div><strong>Categoria:</strong> ${escapeHTML(record.categoryName)}</div>
      ${selectedCategory?.routeName ? `<div><strong>Percurso:</strong> ${escapeHTML(selectedCategory.routeName)}</div>` : ""}
      <div><strong>Valor total:</strong> ${escapeHTML(dinheiro(record.amount))}</div>
      <div><strong>Atleta 1:</strong> ${escapeHTML(record.athlete1Name)}</div>
      ${record.athlete2Name ? `<div><strong>Atleta 2:</strong> ${escapeHTML(record.athlete2Name)}</div>` : ""}
      <div><strong>Situação:</strong> ${isPair ? "Escolha como deseja realizar o pagamento da dupla." : "Aguardando pagamento via InfinitePay"}</div>`;
    if(isPair){
      $("paymentActionsArea").innerHTML=`
        <div class="pair-payment-options" role="group" aria-label="Opções de pagamento da dupla">
          <p>Selecione uma opção para o pagamento da dupla:</p>
          <button type="button" class="btn btn-primary btn-lg" data-payment-option="INTEGRAL">Pagar valor integral da dupla — ${escapeHTML(dinheiro(record.amount))}</button>
          <button type="button" class="btn btn-secondary btn-lg" data-payment-option="PARTE">Pagar apenas minha parte — ${escapeHTML(dinheiro(half))}</button>
        </div>`;
      $("paymentActionsArea").querySelectorAll("[data-payment-option]").forEach(button=>{
        button.addEventListener("click",()=>selecionarPagamentoDupla(button.dataset.paymentOption));
      });
      return;
    }
    const checkoutUrl = checkoutInfinitePayValido(record.checkoutUrl) ? record.checkoutUrl : "";
    $("paymentActionsArea").innerHTML = checkoutUrl
      ? '<button type="button" class="btn btn-primary btn-lg" id="btnProceedInfinitePay">Prosseguir para pagamento (InfinitePay)</button>'
      : '<p class="form-error">Inscrição registrada, mas o checkout ainda não está disponível. Consulte seu CPF na opção Consultar Inscrição para tentar recuperar o link. Se continuar indisponível, entre em contato com a organização informando seu protocolo.</p>';
    $("btnProceedInfinitePay")?.addEventListener("click",() => {
      if (!registrationPeriodOpen) { aplicarDisponibilidadeInscricao(); return; }
      window.location.assign(checkoutUrl);
    });
  }

  const categorySelect = $("categorySelect");
  const categoryLoadError = $("categoryLoadError");
  const retryCategoriesButton = $("btnRetryCategories");

  async function tentarCarregarCategorias() {
    if (!eventAvailabilityVerified) {
      window.location.reload();
      return;
    }
    retryCategoriesButton.disabled = true;
    retryCategoriesButton.textContent = "Carregando...";
    categoryLoadError.hidden = true;
    categorySelect.disabled = true;
    try {
      await carregarCategorias();
      renderCategories();
      categorySelect.disabled = !registrationPeriodOpen || !$("a1Nascimento")?.value || !$("a1Sexo")?.value;
      categoryLoadError.hidden = true;
    } catch (error) {
      categories = [];
      categorySelect.disabled = true;
      categoryLoadError.hidden = false;
      console.error("Falha ao carregar categorias:", error);
    } finally {
      retryCategoriesButton.disabled = false;
      retryCategoriesButton.textContent = "Tentar novamente";
    }
  }

  retryCategoriesButton.addEventListener("click", tentarCarregarCategorias);
  const percursosProntos = carregarPercursos();
  carregarEstados();
  percursosProntos.then(() => tentarCarregarCategorias());

  $("a1Estado").addEventListener("change",e => {
    $("step1Error").textContent="";
    carregarCidades(1,e.target.value).catch(error => {
      $("step1Error").textContent="Não foi possível carregar as cidades. Tente selecionar o estado novamente.";
    });
  });
  $("a2Estado").addEventListener("change",e => {
    $("step1Error").textContent="";
    carregarCidades(2,e.target.value).catch(error => {
      $("step1Error").textContent="Não foi possível carregar as cidades do segundo atleta. Tente novamente.";
    });
  });
  $("registrationForm").querySelectorAll("#step1 input, #step1 select").forEach(el => {
    const clear=() => {
      const hadFieldError=el.classList.contains("is-invalid");
      limparErroCampo(el);
      if (hadFieldError) $("step1Error").textContent="";
    };
    el.addEventListener("input",clear);
    el.addEventListener("change",clear);
  });
  $("registrationDocuments").addEventListener("change",e => {
    if (e.target.matches('input[type="file"]')) {
      const hadFieldError=e.target.classList.contains("is-invalid");
      limparErroCampo(e.target);
      if (hadFieldError) $("step1Error").textContent="";
    }
  });
  ["a1Cpf","a2Cpf"].forEach(id => $(id).addEventListener("input",e => e.target.value=maskCPF(e.target.value)));
  ["a1Telefone","a2Telefone"].forEach(id => $(id).addEventListener("input",e => e.target.value=maskPhone(e.target.value)));
  $("categorySelect").addEventListener("change",e => handleCategoryChange(e.target.value));
  ["a1Nascimento","a1Sexo"].forEach(id => $(id).addEventListener("change", () => {
    handleCategoryChange("");
    renderCategories();
  }));
  $("categoriesGrid").addEventListener("click",e => {
    const btn=e.target.closest("[data-select-cat]");
    if (!btn || !registrationPeriodOpen) { aplicarDisponibilidadeInscricao(); return; }
    handleCategoryChange(btn.dataset.selectCat);
    $("inscricao").scrollIntoView({behavior:scrollBehavior()});
    setTimeout(()=>$("a1Nome").focus(),350);
  });
  async function verificarCpfsCadastrados(cpfs) {
    const inicio = performance.now();
    let tokenMs = 0, fetchMs = 0, parseMs = 0, status = "erro", serverTiming = "";
    try {
      let etapa = performance.now();
      const response = await fetchWithTimeout(cfg.API_BASE_URL.replace(/\/$/,"")+"/public/registration-check", {
        method:"POST",
        headers:{"Content-Type":"application/json","Accept":"application/json"},
        body:JSON.stringify({
          evento:cfg.EVENT_ID,
          cpfs:cpfs.map(cpf=>String(cpf).replace(/\D/g,"")),
        })
      });
      fetchMs = performance.now() - etapa;
      etapa = performance.now();
      const result = await response.json().catch(()=>({}));
      parseMs = performance.now() - etapa;
      status = String(response.status);
      serverTiming = response.headers.get("Server-Timing") || "";
      if (!response.ok || !result.sucesso || !Array.isArray(result.dados?.resultados)) {
        throw new Error(result.mensagem || "Não foi possível verificar os CPFs.");
      }
      return result.dados.resultados;
    } finally {
      console.info("[MTB diagnóstico] validação de CPF", {
        api_fetch_ms:Number(fetchMs.toFixed(1)),
        json_ms:Number(parseMs.toFixed(1)),
        total_ms:Number((performance.now()-inicio).toFixed(1)),
        http_status:status,
        server_timing:serverTiming
      });
    }
  }

  function informarCpfJaCadastrado(cpf, atletaNumero) {
    const cpfFormatado = maskCPF(cpf);
    const mensagem = atletaNumero
      ? `O CPF ${cpfFormatado} do atleta ${atletaNumero} já possui cadastro neste evento. Utilize a opção "Consultar Inscrição" para verificar a situação.`
      : `O CPF ${cpfFormatado} já possui cadastro neste evento. Utilize a opção "Consultar Inscrição" para verificar a situação.`;
    const errorBox = $("step1Error");
    errorBox.textContent = mensagem;
    focarResumoErro(errorBox);
  }

  $("btnToStep2").addEventListener("click",async () => {
    if (!registrationPeriodOpen) { aplicarDisponibilidadeInscricao(); return; }
    const button=$("btnToStep2");
    const errorBox=$("step1Error");
    const data=coletarFormData(), error=validarFormulario(data);
    errorBox.textContent="";
    if (error) { mostrarErroValidacao(error); return; }
    limparErrosValidacao();
    scrollToRegistration();
    button.disabled=true;
    const original=button.innerHTML;
    button.textContent="VERIFICANDO DADOS...";
    try {
      const atletas = data.isTeam
        ? [{dados:data.athlete1,numero:1},{dados:data.athlete2,numero:2}]
        : [{dados:data.athlete1,numero:1}];
      const verificacoes = await verificarCpfsCadastrados(atletas.map(item=>item.dados.cpf));
      const indiceDuplicado = verificacoes.findIndex(item=>item.jaCadastrado);
      if (indiceDuplicado >= 0) {
        informarCpfJaCadastrado(atletas[indiceDuplicado].dados.cpf,atletas[indiceDuplicado].numero);
        return;
      }
      renderReview(data);
      goToStep(2);
      requestAnimationFrame(() => scrollToRegistration());
    } catch(err) {
      errorBox.textContent=err.message || "Não foi possível validar os dados. Tente novamente.";
      focarResumoErro(errorBox);
    } finally {
      button.disabled=false;
      button.innerHTML=original;
    }
  });
  $("btnBackToStep1").addEventListener("click",()=>goToStep(1));
  let consentValidationAttempted=false;
  function atualizarErrosConsentimento() {
    if (!consentValidationAttempted) return;
    const terms=$("acceptTerms"), privacy=$("acceptPrivacyPolicy"), error=$("step2Error");
    if (terms.checked) terms.removeAttribute("aria-invalid");
    else terms.setAttribute("aria-invalid","true");
    if (privacy.checked) privacy.removeAttribute("aria-invalid");
    else privacy.setAttribute("aria-invalid","true");
    if (!terms.checked) {
      error.textContent="Você precisa concordar com o Regulamento Oficial.";
    } else if (!privacy.checked) {
      error.textContent="Leia a Política de Privacidade e confirme sua ciência para continuar.";
    } else {
      error.textContent="";
    }
  }
  ["acceptTerms","acceptPrivacyPolicy"].forEach(id => $(id).addEventListener("change",atualizarErrosConsentimento));
  $("registrationForm").addEventListener("submit",async e => {
    e.preventDefault();
    if (!registrationPeriodOpen) { aplicarDisponibilidadeInscricao(); return; }
    consentValidationAttempted=true;
    const error=$("step2Error");
    $("acceptTerms").removeAttribute("aria-invalid");
    $("acceptPrivacyPolicy").removeAttribute("aria-invalid");
    if (!$("acceptTerms").checked) {
      $("acceptTerms").setAttribute("aria-invalid","true");
      error.textContent="Você precisa concordar com o Regulamento Oficial.";
      $("acceptTerms").focus();
      return;
    }
    if (!$("acceptPrivacyPolicy").checked) {
      $("acceptPrivacyPolicy").setAttribute("aria-invalid","true");
      error.textContent="Leia a Política de Privacidade e confirme sua ciência para continuar.";
      $("acceptPrivacyPolicy").focus();
      return;
    }
    scrollToRegistration();
    error.textContent="";
    const button=$("btnConfirmRegistration");
    $("registrationForm").setAttribute("aria-busy","true");
    button.disabled=true;
    button.textContent="ENVIANDO INSCRIÇÃO...";
    try {
      const data=coletarFormData();
      const first={...data.athlete1,documentos:await coletarDocumentos(1)};
      let payload;
      if (data.isTeam) {
        const second={...data.athlete2,documentos:[]};
        payload={evento:cfg.EVENT_ID,categoria:data.categoryName,atletas:[first,second],privacyPolicyAccepted:true,privacyPolicyVersion:PRIVACY_POLICY_VERSION};
      } else {
        payload={evento:cfg.EVENT_ID,categoria:data.categoryName,...first,privacyPolicyAccepted:true,privacyPolicyVersion:PRIVACY_POLICY_VERSION};
      }
      const record=await window.MTBStorage.createRegistration(payload);
      renderPaymentStep(record);
      goToStep(3);
    } catch (err) {
      const mensagem = String(err?.message || "");
      const falhaDeConexao = err instanceof TypeError || /demorou para responder|demorou para responder|Failed to fetch|NetworkError/i.test(mensagem);
      error.textContent = falhaDeConexao
        ? "Não foi possível confirmar se a inscrição foi concluída. Antes de tentar novamente, consulte seu CPF na opção Consultar Inscrição. Se não localizar o cadastro, aguarde alguns instantes e tente novamente."
        : mensagem || "Não foi possível registrar a inscrição.";
      focarResumoErro(error);
    } finally {
      $("registrationForm").setAttribute("aria-busy","false");
      button.disabled=false;
      button.textContent="Confirmar Inscrição";
    }
  });
  $("btnNewRegistration").addEventListener("click",() => {
    $("registrationForm").reset();
    selectedCategory=null;
    handleCategoryChange("");
    $("registrationDocuments").hidden=true;
    goToStep(1);
  });

  $("lookupInput").addEventListener("input", event => {
    event.target.value = maskCPF(event.target.value);
    event.target.removeAttribute("aria-invalid");
    event.target.setAttribute("aria-describedby","lookupHint");
    $("lookupResult").querySelector("#lookupError")?.remove();
    lookupAccessCode = "";
  });

  function conectarReenvioDocumentos(box, cpfConsulta) {
    box.querySelectorAll(".document-resubmit-form").forEach(reviewForm=>{
      reviewForm.addEventListener("submit",async ev=>{
        ev.preventDefault();
        const fileInput=reviewForm.querySelector("[data-review-file]");
        const errorBox=reviewForm.querySelector("[data-review-error]");
        const submit=reviewForm.querySelector('button[type="submit"]');
        const file=fileInput?.files?.[0];
        errorBox.textContent="";
        if(!file){errorBox.textContent="Selecione o documento corrigido.";return;}
        const allowed=["application/pdf","image/jpeg","image/png","image/webp"];
        if(file.size>5*1024*1024||!allowed.includes(file.type)){errorBox.textContent="O arquivo deve ser PDF, JPG, PNG ou WEBP e ter até 5 MB.";return;}
        submit.disabled=true;submit.textContent="ENVIANDO DOCUMENTO...";
        try{
          const response=await fetchWithTimeout(cfg.API_BASE_URL.replace(/\/$/,"")+"/public/registration-document-resubmit",{
            method:"POST",headers:{"Content-Type":"application/json","Accept":"application/json"},
            body:JSON.stringify({evento:cfg.EVENT_ID,cpf:cpfConsulta,reviewId:reviewForm.dataset.reviewId,nome:file.name,mimeType:file.type,arquivoBase64:await lerArquivo(file)})
          },30000);
          const result=await response.json().catch(()=>({}));
          if(!response.ok||!result.sucesso)throw new Error(result.mensagem||"Não foi possível reenviar o documento.");
          reviewForm.innerHTML='<p class="lookup-payment-notice" role="status">Documento reenviado com sucesso. Ele voltou para a fila de análise.</p>';
          $("lookupForm").requestSubmit();
        }catch(error){
          errorBox.textContent=error.message||"Não foi possível reenviar o documento.";
          submit.disabled=false;submit.textContent="Enviar novo documento";
        }
      });
    });
  }

  function renderDocumentosRevisaoPublica(documentos) {
    if(!Array.isArray(documentos)||!documentos.length)return "";
    return '<section class="lookup-documents-review lookup-payment-box" aria-labelledby="lookupDocumentsReviewTitle">'+
      '<h4 id="lookupDocumentsReviewTitle" class="lookup-section-title">Situação dos documentos</h4>'+
      documentos.map(doc=>{
        const status=String(doc.status||"PENDENTE").toUpperCase();
        const label=status==="APROVADO"?"Aprovado":status==="RECUSADO"?"Precisa de correção":"Em análise";
        const hojeParts=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Fortaleza",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
        const hoje={};hojeParts.forEach(part=>{hoje[part.type]=part.value;});
        const hojeISO=hoje.year+"-"+hoje.month+"-"+hoje.day;
        const prazo=String(doc.prazo||"").slice(0,10);
        const expirado=Boolean(prazo&&prazo.length===10&&prazo<hojeISO);
        let detalhe="";
        if(status==="RECUSADO"){
          detalhe='<p style="margin:8px 0;color:#8a3b26"><strong>Motivo:</strong> '+escapeHTML(doc.motivo||"Documento recusado pela organização.")+'</p>'+
            '<p class="lookup-hint" style="margin:5px 0 10px"><strong>Prazo para reenvio:</strong> '+escapeHTML(formatarData(doc.prazo)||doc.prazo||"Não informado")+'</p>';
          detalhe+=expirado
            ? '<p class="lookup-payment-notice" role="alert">O prazo para reenvio terminou. Entre em contato com a organização.</p>'
            : '<form class="document-resubmit-form" data-review-id="'+escapeHTML(doc.reviewId)+'" style="display:grid;gap:8px">'+
              '<label class="field field-full"><span>Enviar documento corrigido</span><input type="file" data-review-file accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp" required></label>'+
              '<button type="submit" class="lookup-pay-button">Enviar novo documento</button>'+
              '<small class="registration-document-help">PDF, JPG, PNG ou WEBP — até 5 MB. O documento anterior será mantido no histórico.</small>'+
              '<p class="form-error" data-review-error role="alert"></p></form>';
        }else if(status==="PENDENTE"){
          detalhe='<p class="lookup-hint" style="margin:7px 0 0">Recebemos o arquivo e ele está aguardando análise da organização.</p>';
        }else{
          detalhe='<p class="lookup-hint" style="margin:7px 0 0">Este documento foi validado pela organização.</p>';
        }
        return '<div style="padding:12px 0;border-top:1px solid #e2e8e3"><div style="display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap"><strong>'+escapeHTML(docLabels[doc.tipo]||doc.tipo)+'</strong><span class="status-pill '+(status==="APROVADO"?"status-paid":status==="RECUSADO"?"status-waiting":"status-other")+'">'+label+'</span></div>'+detalhe+'</div>';
      }).join("")+'</section>';
  }

  $("lookupForm").addEventListener("submit",async e => {
    e.preventDefault();
    const form=$("lookupForm");
    const input=$("lookupInput");
    const box=$("lookupResult");
    const button=form.querySelector('button[type="submit"]');
    const cpf=String(input.value || "").replace(/\D/g,"");
    const codigoAcesso="";
    lookupAccessCode="";

    box.innerHTML="";
    if (!validarCPF(cpf)) {
      box.innerHTML='<div class="result-card" id="lookupError" role="alert">Informe um CPF válido para consultar a inscrição.</div>';
      input.setAttribute("aria-invalid","true");
      input.setAttribute("aria-describedby","lookupError lookupHint");
      input.focus();
      return;
    }
    input.removeAttribute("aria-invalid");
    input.setAttribute("aria-describedby","lookupHint");
    button.disabled=true;
    input.disabled=true;
    form.setAttribute("aria-busy","true");
    box.setAttribute("aria-busy","true");
    const originalText=button.textContent;
    button.textContent="Consultando...";
    box.innerHTML='<div class="result-card">Buscando inscrição...</div>';

    try {
      const inicioDiagnostico = performance.now();
      let etapaDiagnostico = inicioDiagnostico;
      const response=await fetchWithTimeout(cfg.API_BASE_URL.replace(/\/$/,"")+"/public/registration-lookup",{
        method:"POST",
        headers:{"Content-Type":"application/json","Accept":"application/json"},
        body:JSON.stringify({evento:cfg.EVENT_ID,cpf})
      });
      const apiConsultaMs = performance.now() - etapaDiagnostico;
      etapaDiagnostico = performance.now();
      const result=await response.json();
      console.info("[MTB diagnóstico] consulta de inscrição", {
        api_fetch_ms:Number(apiConsultaMs.toFixed(1)),
        json_ms:Number((performance.now()-etapaDiagnostico).toFixed(1)),
        total_ms:Number((performance.now()-inicioDiagnostico).toFixed(1)),
        http_status:String(response.status),
        server_timing:response.headers.get("Server-Timing") || ""
      });
      if (!response.ok || !result.sucesso || !result.dados) {
        throw new Error(result.mensagem || "Não foi possível localizar a inscrição.");
      }

      const data=result.dados;
      const pagamentoDisponivel = data.periodoInscricaoAberto !== false && data.inscricoesEncerradas !== true && data.vagasEsgotadas !== true;
      if(data.autenticacaoNecessaria){
        const pagamentoResumo=String(data.pagamento||"").toUpperCase()==="PAGO"?"Pagamento confirmado":String(data.pagamento||"").toUpperCase()==="PENDENTE"?"Aguardando pagamento":(data.pagamento||"Não informado");
        const checkoutBasico=String(data.pagamento||"").toUpperCase()==="PENDENTE" && pagamentoDisponivel && checkoutInfinitePayValido(data.checkoutUrl) ? data.checkoutUrl : "";
        box.innerHTML=`<article class="result-card lookup-card">
          <div class="result-header lookup-result-header"><div><span class="lookup-eyebrow">ITAITINGA MTB RACE</span><strong class="lookup-title">Inscrição localizada</strong><div class="lookup-category-highlight">${escapeHTML(data.categoria||"Categoria não informada")}</div>${data.percurso ? `<div class="lookup-hint"><strong>Percurso:</strong> ${escapeHTML(data.percurso)}</div>` : ""}</div></div>
          <p><strong>${escapeHTML(pagamentoResumo)}</strong></p>
          <p><strong>Placa:</strong> ${escapeHTML(data.numeroPlaca||"A definir")}</p>
          ${checkoutBasico ? `<div class="lookup-payment-box"><div><strong>Pagamento pendente</strong><span>Finalize o pagamento pelo checkout seguro da InfinitePay.</span></div><a class="lookup-pay-button" href="${escapeHTML(checkoutBasico)}" target="_blank" rel="noopener noreferrer">Pagar inscrição <span aria-hidden="true">↗</span></a></div>` : !data.dupla && String(data.pagamento||"").toUpperCase()==="PENDENTE" && data.vagasEsgotadas ? `<p class="lookup-payment-notice">As vagas deste evento ou categoria foram preenchidas. O pagamento não está mais disponível.</p>` : !data.dupla && String(data.pagamento||"").toUpperCase()==="PENDENTE" && pagamentoDisponivel ? `<p class="lookup-payment-notice">O link de pagamento ainda não está disponível. Consulte novamente em alguns instantes para tentar recuperar o checkout.</p>` : ""}
          ${renderDocumentosRevisaoPublica(data.documentosRevisao)}
          <p class="lookup-hint">Consulta realizada pelo CPF.</p>
        </article>`;
        conectarReenvioDocumentos(box,cpf);
        return;
      }
      const statusPagamento=String(data.pagamento || "").toUpperCase();
      const pagamentoLabel=statusPagamento==="PAGO" ? "Pagamento confirmado" :
        statusPagamento==="PENDENTE" ? "Aguardando pagamento" : (data.pagamento || "Não informado");
      const checkoutUrl=statusPagamento==="PENDENTE" && pagamentoDisponivel && checkoutInfinitePayValido(data.checkoutUrl) ? data.checkoutUrl : "";
      const atleta2=data.dupla&&data.isAtleta2?(data.atletas||[])[0]:null;
      const docsHtml=(data.documentosObrigatorios||[]).map((type,index)=>{
        const helpId=`complete-document-help-${index+1}`;
        return `
        <label class="field field-full">
          <span>${escapeHTML(docLabels[type]||type)} *</span>
          <input id="complete-document-${index+1}" type="file" data-complete-document="${escapeHTML(type)}" aria-describedby="${helpId}" accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp" required>
          <small id="${helpId}" class="registration-document-help">Arquivo obrigatório. PDF, JPG, PNG ou WEBP — até 5 MB.</small>
        </label>`;
      }).join("");
      box.innerHTML=`
        <article class="result-card lookup-card">
          <div class="result-header lookup-result-header">
            <div>
              <span class="lookup-eyebrow">ITAITINGA MTB RACE</span>
              <strong class="lookup-title">Inscrição localizada</strong>
              <div class="lookup-category-highlight">${escapeHTML(data.categoria || "Categoria não informada")}</div>${data.percurso ? `<div class="lookup-hint"><strong>Percurso:</strong> ${escapeHTML(data.percurso)}</div>` : ""}
            </div>
            <span class="status-pill ${statusPagamento==="PAGO" ? "status-paid" : statusPagamento==="PENDENTE" ? "status-waiting" : "status-other"}">
              <span class="status-dot"></span>${escapeHTML(pagamentoLabel)}
            </span>
          </div>
          <h4 class="lookup-section-title">${data.dupla ? "Dados do atleta consultado" : "Dados do atleta"}</h4>
          <div class="lookup-athletes">
            ${(data.atletas || []).map((atleta,index)=>`
              <div class="lookup-athlete">
                <div class="lookup-athlete-heading">
                  <span class="lookup-athlete-index">${data.dupla ? "ATLETA "+(data.isAtleta2?2:1) : "PARTICIPANTE"}</span>
                  <strong>${escapeHTML(atleta.nome).toLocaleUpperCase("pt-BR")}</strong>
                </div>
                <div class="lookup-athlete-meta">
                  <span><small>INSCRIÇÃO</small><b>${escapeHTML(atleta.numeroInscricao || "—")}</b></span>
                  <span><small>PLACA</small><b>${escapeHTML(atleta.numeroPlaca || "—")}</b></span>
                </div>
              </div>
            `).join("")}
          </div>
          ${(data.documentosRevisao||[]).length ? `
            <section class="lookup-documents-review" aria-labelledby="lookupDocumentsReviewTitle" style="margin-top:18px;padding:15px;border:1px solid #dce5df;border-radius:12px;background:#f8faf8">
              <h4 id="lookupDocumentsReviewTitle" class="lookup-section-title">Situação dos documentos</h4>
              ${data.documentosRevisao.map(doc=>{
                const status=String(doc.status||"PENDENTE").toUpperCase();
                const label=status==="APROVADO"?"Aprovado":status==="RECUSADO"?"Precisa de correção":"Em análise";
                const hojePartes=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Fortaleza",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
                const hojeObj={};hojePartes.forEach(p=>{hojeObj[p.type]=p.value;});
                const hojeISO=hojeObj.year+"-"+hojeObj.month+"-"+hojeObj.day;
                const prazoISO=String(doc.prazo||"").slice(0,10);
                const expired=Boolean(prazoISO && prazoISO.length===10 && prazoISO < hojeISO);
                let detail="";
                if(status==="RECUSADO"){
                  detail='<p style="margin:8px 0;color:#8a3b26"><strong>Motivo:</strong> '+escapeHTML(doc.motivo||"Documento recusado pela organização.")+'</p>'+
                    '<p class="lookup-hint" style="margin:5px 0 10px"><strong>Prazo para reenvio:</strong> '+escapeHTML(formatarData(doc.prazo)||doc.prazo||"Não informado")+'</p>';
                  detail+=expired
                    ? '<p class="lookup-payment-notice" role="alert">O prazo para reenvio terminou. Entre em contato com a organização.</p>'
                    : '<form class="document-resubmit-form" data-review-id="'+escapeHTML(doc.reviewId)+'" style="display:grid;gap:8px">'+
                      '<label class="field field-full"><span>Enviar documento corrigido</span><input type="file" data-review-file accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp" required></label>'+
                      '<button type="submit" class="lookup-pay-button">Enviar novo documento</button>'+
                      '<small class="registration-document-help">PDF, JPG, PNG ou WEBP — até 5 MB. O documento anterior será mantido no histórico.</small>'+
                      '<p class="form-error" data-review-error role="alert"></p></form>';
                } else if(status==="PENDENTE") detail='<p class="lookup-hint" style="margin:7px 0 0">Recebemos o arquivo e ele está aguardando análise da organização.</p>';
                else detail='<p class="lookup-hint" style="margin:7px 0 0">Este documento foi validado pela organização.</p>';
                return '<div style="padding:12px 0;border-top:1px solid #e2e8e3">'+
                  '<div style="display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap">'+
                  '<strong>'+escapeHTML(docLabels[doc.tipo]||doc.tipo)+'</strong>'+
                  '<span class="status-pill '+(status==="APROVADO"?"status-paid":status==="RECUSADO"?"status-waiting":"status-other")+'">'+label+'</span></div>'+detail+'</div>';
              }).join("")}
            </section>` : ""}
          ${data.aguardandoPagamentoAtleta1 ? `
            <div class="lookup-payment-notice" role="alert"><strong>Atenção!</strong> O Atleta 1 ainda não realizou o primeiro pagamento. Ele precisa efetuar o pagamento para definir se será integral ou dividido. Após a confirmação, você poderá concluir seu cadastro e, se o pagamento for dividido, pagar sua parte.</div>` : ""}
          ${data.precisaCompletarCadastro && !data.aguardandoPagamentoAtleta1 && String(data.statusInscricaoAtleta||"").toUpperCase()!=="CONFIRMADO" ? `
            <form id="completePairAthleteForm" class="pair-completion-form" aria-labelledby="pairCompletionTitle" aria-describedby="pairCompletionDescription" aria-busy="false">
              <h4 id="pairCompletionTitle" class="lookup-section-title">Complete seu cadastro — Atleta 2</h4>
              <p id="pairCompletionDescription">O Atleta 1 já realizou o cadastro inicial. Informe seus dados e envie seus documentos para concluir sua participação na dupla.</p>
              <div class="fields-grid">
                <label class="field field-full"><span>Nome completo *</span><input name="nome" value="${escapeHTML(atleta2?.nome||"")}" autocomplete="name" required></label>
                <label class="field"><span>Data de nascimento *</span><input name="dataNascimento" type="date" autocomplete="bday" required></label>
                <label class="field"><span>Sexo *</span><select name="sexo" required><option value="">Selecione</option><option value="Masculino">Masculino</option><option value="Feminino">Feminino</option></select></label>
                <label class="field"><span>Telefone / WhatsApp *</span><input name="telefone" type="tel" autocomplete="tel" required></label>
                <label class="field"><span>E-mail *</span><input name="email" type="email" autocomplete="email" required></label>
                <label class="field"><span>Estado (UF) *</span><select name="estado" autocomplete="address-level1" required aria-busy="true"><option value="">Carregando estados...</option></select><small id="pairStateStatus" class="registration-document-help" role="status" aria-live="polite" aria-atomic="true">Carregando lista de estados.</small></label>
                <label class="field"><span>Cidade *</span><select name="cidade" autocomplete="address-level2" required disabled aria-busy="false"><option value="">Selecione primeiro o estado</option></select><small id="pairCityStatus" class="registration-document-help" role="status" aria-live="polite" aria-atomic="true">Selecione primeiro o estado.</small></label>
                <label class="field"><span>PCD *</span><select name="pcd" required><option value="NAO">Não</option><option value="SIM">Sim</option></select></label>
                <label class="field field-full"><span>Equipe / Assessoria</span><input name="equipe"></label>
                ${docsHtml}
              </div>
              <label class="checkbox-agree privacy-agree">
                <input type="checkbox" name="privacyPolicyAccepted" required>
                <span>Li e estou ciente da <a href="./privacidade.html" target="_blank" rel="noopener noreferrer">Política de Privacidade</a> e de como meus dados serão tratados.</span>
              </label>
              <div class="form-error" id="pairCompletionError" role="alert" tabindex="-1"></div>
              <button type="submit" class="btn btn-primary">Concluir meu cadastro</button>
            </form>` : ""}
          ${data.dupla && data.isAtleta2 ? (data.aguardandoPagamentoAtleta1 ? "" : statusPagamento==="PAGO" ?
            `<div class="lookup-payment-notice">${data.pagamentoIndividual ? "Sua parte do pagamento está confirmada. Obrigado!" : "O pagamento integral da dupla já foi confirmado pelo Atleta 1. Você não precisa pagar novamente."}</div>` :
            data.vagasEsgotadas ? `<div class="lookup-payment-notice">As vagas deste evento ou categoria foram preenchidas. O pagamento não está mais disponível.</div>` :
            data.inscricoesEncerradas || data.periodoInscricaoAberto === false ? `<div class="lookup-payment-notice">O período de inscrições foi encerrado. O pagamento não está mais disponível pelo portal.</div>` :
            data.pagamentoIndividual && checkoutUrl ?
              `<div class="lookup-payment-box"><div><strong>Pagamento do Atleta 2</strong><span>O Atleta 1 pagou apenas a própria parte. Realize o pagamento da sua parte para concluir a inscrição da dupla.</span></div><a class="lookup-pay-button" href="${escapeHTML(checkoutUrl)}" target="_blank" rel="noopener noreferrer">Pagar minha parte <span aria-hidden="true">↗</span></a></div>` :
            data.pagamentoIndividual && pagamentoDisponivel ?
              `<div class="lookup-payment-notice">O pagamento foi dividido, mas o link da sua parte ainda não está disponível. Tente consultar novamente em instantes.</div>` :
              `<div class="lookup-payment-notice">${data.inscricoesEncerradas ? "O período de inscrições foi encerrado." : data.opcaoPagamentoSelecionada ? "O pagamento integral da dupla será realizado pelo Atleta 1. Você não precisa efetuar outro pagamento." : "Aguardando o Atleta 1 escolher a forma de pagamento da dupla."}</div>`) :
            data.dupla && statusPagamento==="PAGO" && !data.duplaCompleta ?
              `<div class="lookup-payment-notice">${data.pagamentoIndividual ? "Sua parte está paga. A confirmação da dupla depende do pagamento e da conclusão do cadastro do Atleta 2." : "Pagamento integral confirmado. A dupla ficará totalmente confirmada assim que o Atleta 2 concluir o cadastro e enviar os documentos."}</div>` :
            data.dupla && !data.isAtleta2 && statusPagamento==="PENDENTE" && (!checkoutUrl || data.opcaoPagamentoAlteravel) && pagamentoDisponivel ?
              `<div class="lookup-payment-box lookup-payment-options" role="group" aria-label="Opções de pagamento da dupla"><div><strong>Escolha como pagar a dupla</strong><span>Atleta 1: selecione pagar o valor integral ou somente sua parte.</span></div><button type="button" class="lookup-pay-button" data-lookup-payment-option="INTEGRAL">Pagar dupla integralmente — ${escapeHTML(dinheiro(data.valorTotalDupla))}</button><button type="button" class="lookup-pay-button" data-lookup-payment-option="PARTE">Pagar apenas minha parte — ${escapeHTML(dinheiro(Math.floor(Math.round(Number(data.valorTotalDupla||0)*100)/2)/100))}</button></div>` :
            statusPagamento==="PENDENTE" ? (data.vagasEsgotadas ?
              `<div class="lookup-payment-notice">As vagas deste evento ou categoria foram preenchidas. O pagamento não está mais disponível.</div>` : data.inscricoesEncerradas || data.periodoInscricaoAberto === false ?
              `<div class="lookup-payment-notice">O período de inscrições foi encerrado. O pagamento não está mais disponível pelo portal.</div>` : checkoutUrl ?
              `<div class="lookup-payment-box"><div><strong>${data.dupla ? "Pagamento da dupla" : "Pagamento da inscrição"}</strong><span>${data.dupla ? "Finalize o pagamento conforme a opção escolhida para a dupla." : "Finalize o pagamento pelo checkout seguro da InfinitePay."}</span></div><a class="lookup-pay-button" href="${escapeHTML(checkoutUrl)}" target="_blank" rel="noopener noreferrer">${data.dupla ? (data.pagamentoIndividual ? "Pagar minha parte" : "Pagar dupla integralmente") : "Pagar inscrição"} <span aria-hidden="true">↗</span></a></div>` :
              `<div class="lookup-payment-notice">Não foi possível gerar o checkout agora. Consulte novamente em alguns instantes. Se o problema continuar, entre em contato com a organização.</div>`) : ""}
        </article>`;
      conectarReenvioDocumentos(box,cpf);
      box.querySelectorAll("[data-lookup-payment-option]").forEach(button=>{
        button.addEventListener("click",async()=>{
          const optionButtons=Array.from(box.querySelectorAll("[data-lookup-payment-option]"));
          if(optionButtons.some(item=>item.disabled))return;
          const area=box.querySelector(".lookup-payment-options");
          const originalLabel=button.textContent;
          optionButtons.forEach(item=>item.disabled=true);
          button.textContent="Gerando pagamento...";
          area.setAttribute("aria-busy","true");
          const option=button.dataset.lookupPaymentOption;
          try{
            const response=await fetchWithTimeout(cfg.API_BASE_URL.replace(/\/$/,"")+"/public/registration-payment-option",{
              method:"POST",headers:{"Content-Type":"application/json","Accept":"application/json"},
              body:JSON.stringify({evento:cfg.EVENT_ID,cpf,codigoAcesso,opcao:option})
            });
            const result=await response.json().catch(()=>({}));
            if(!response.ok||!result.sucesso||!result.dados?.checkoutUrl)throw new Error(result.mensagem||"Não foi possível gerar o link de pagamento.");
            if(!checkoutInfinitePayValido(result.dados.checkoutUrl))throw new Error("A API retornou um link de pagamento inválido. Tente novamente ou entre em contato com a organização.");
            area.innerHTML=`<div><strong>Pagamento selecionado</strong><span>${option==="PARTE"?"O Atleta 2 deverá pagar a própria parte pela consulta do CPF.":"O pagamento integral cobre os dois atletas."}</span></div><a class="lookup-pay-button" href="${escapeHTML(result.dados.checkoutUrl)}" target="_blank" rel="noopener noreferrer">${option==="PARTE"?"Pagar minha parte":"Pagar dupla integralmente"} <span aria-hidden="true">↗</span></a>`;
            area.setAttribute("aria-busy","false");
            area.querySelector("a.lookup-pay-button")?.focus();
          }catch(error){
            const feedback=document.createElement("p");
            feedback.className="lookup-payment-notice";
            feedback.setAttribute("role","alert");
            feedback.textContent=error instanceof TypeError
              ? "Não foi possível conectar ao serviço de pagamento. Verifique sua conexão e tente novamente."
              : error.message||"Não foi possível gerar o pagamento.";
            area.appendChild(feedback);
            area.setAttribute("aria-busy","false");
            optionButtons.forEach(item=>{item.disabled=false;item.textContent=item===button?originalLabel:item.textContent;});
          }
        });
      });
      const completionForm=box.querySelector("#completePairAthleteForm");
      if(completionForm){
        const estadoSelect=completionForm.querySelector('[name="estado"]');
        const cidadeSelect=completionForm.querySelector('[name="cidade"]');
        const fallbackEstados=["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"].map(sigla=>({sigla,nome:sigla}));
        try{
          const response=await fetchWithTimeout("https://servicodados.ibge.gov.br/api/v1/localidades/estados", {}, 10000);
          if(!response.ok)throw new Error("Falha ao carregar estados");
          const estados=await response.json();
          estados.sort((a,b)=>a.nome.localeCompare(b.nome,"pt-BR"));
          estadoSelect.innerHTML='<option value="">Selecione o estado</option>'+estados.map(e=>'<option value="'+escapeHTML(e.sigla)+'">'+escapeHTML(e.sigla)+' - '+escapeHTML(e.nome)+'</option>').join("");
        }catch(error){
          estadoSelect.innerHTML='<option value="">Selecione o estado</option>'+fallbackEstados.map(e=>'<option value="'+e.sigla+'">'+e.sigla+'</option>').join("");
        }
        estadoSelect.setAttribute("aria-busy","false");
        completionForm.querySelector("#pairStateStatus").textContent="Lista de estados disponível. Selecione o estado.";
        let pairCityRequestId=0;
        estadoSelect.addEventListener("change",async()=>{
          const uf=estadoSelect.value;
          const requestId=++pairCityRequestId;
          cidadeSelect.disabled=true;
          cidadeSelect.setAttribute("aria-busy",uf?"true":"false");
          cidadeSelect.innerHTML=uf?'<option value="">Carregando cidades...</option>':'<option value="">Selecione primeiro o estado</option>';
          completionForm.querySelector("#pairCityStatus").textContent=uf?"Carregando cidades de "+uf+".":"Selecione primeiro o estado.";
          if(!uf)return;
          try{
            const response=await fetchWithTimeout("https://servicodados.ibge.gov.br/api/v1/localidades/estados/"+encodeURIComponent(uf)+"/municipios", {}, 10000);
            if(!response.ok)throw new Error("Falha ao carregar cidades");
            const cidades=await response.json();
            if(requestId!==pairCityRequestId)return;
            cidades.sort((a,b)=>a.nome.localeCompare(b.nome,"pt-BR"));
            cidadeSelect.innerHTML='<option value="">Selecione a cidade</option>'+cidades.map(c=>'<option value="'+escapeHTML(c.nome)+'">'+escapeHTML(c.nome)+'</option>').join("");
            cidadeSelect.disabled=false;
            cidadeSelect.setAttribute("aria-busy","false");
            completionForm.querySelector("#pairCityStatus").textContent=cidades.length+" cidades carregadas. Selecione a cidade.";
          }catch(error){
            if(requestId!==pairCityRequestId)return;
            cidadeSelect.innerHTML='<option value="">Não foi possível carregar as cidades. Tente selecionar o estado novamente.</option>';
            cidadeSelect.disabled=true;
            cidadeSelect.setAttribute("aria-busy","false");
            completionForm.querySelector("#pairCityStatus").textContent="Não foi possível carregar as cidades. Tente selecionar o estado novamente.";
          }
        });
      }
      completionForm?.addEventListener("submit",async ev=>{
        ev.preventDefault();
        const submit=completionForm.querySelector('button[type="submit"]'),errorBox=completionForm.querySelector("#pairCompletionError");
        const fd=new FormData(completionForm),docs=[];
        errorBox.textContent="";
        completionForm.querySelectorAll(".is-invalid").forEach(limparErroCampo);
        const requiredFields=[
          ["nome","Preencha o nome completo do Atleta 2."],
          ["dataNascimento","Informe a data de nascimento do Atleta 2."],
          ["sexo","Selecione o sexo do Atleta 2."],
          ["telefone","Informe o telefone/WhatsApp do Atleta 2."],
          ["email","Informe o e-mail do Atleta 2."],
          ["estado","Selecione o estado do Atleta 2."],
          ["cidade","Selecione a cidade do Atleta 2."]
        ];
        for(const [name,message] of requiredFields){
          const target=completionForm.elements.namedItem(name);
          if(!String(fd.get(name)||"").trim()){
            if(name==="cidade" && target?.disabled){
              const waiting=target.getAttribute("aria-busy")==="true";
              errorBox.textContent=waiting
                ? "Aguarde o carregamento das cidades do estado selecionado antes de concluir o cadastro."
                : "Não foi possível carregar as cidades. Selecione novamente o estado para tentar carregar a lista.";
              focarResumoErro(errorBox);
              return;
            }
            errorBox.textContent=message;mostrarErroCampo(target,message);
            target?.scrollIntoView({behavior:scrollBehavior(),block:"center"});target?.focus({preventScroll:true});return;
          }
        }
        const email=String(fd.get("email")||"").trim();
        if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){
          const target=completionForm.elements.namedItem("email"),message="Informe um e-mail válido para o Atleta 2.";
          errorBox.textContent=message;mostrarErroCampo(target,message);target.focus();return;
        }
        const telefone=String(fd.get("telefone")||"").replace(/\D/g,"");
        if(telefone.length<10){
          const target=completionForm.elements.namedItem("telefone"),message="O telefone está incompleto. Informe o DDD e o número.";
          errorBox.textContent=message;mostrarErroCampo(target,message);target.focus();return;
        }
        const nascimento=String(fd.get("dataNascimento")||"");
        if(!/^\d{4}-\d{2}-\d{2}$/.test(nascimento)||calcularIdade(nascimento)===null){
          const target=completionForm.elements.namedItem("dataNascimento"),message="Informe uma data de nascimento válida.";
          errorBox.textContent=message;mostrarErroCampo(target,message);target.focus();return;
        }
        if(!fd.get("privacyPolicyAccepted")){
          const target=completionForm.querySelector('[name="privacyPolicyAccepted"]');
          const message="Leia a Política de Privacidade e confirme sua ciência para concluir seu cadastro.";
          errorBox.textContent=message;mostrarErroCampo(target,message);
          target?.scrollIntoView({behavior:scrollBehavior(),block:"center"});target?.focus({preventScroll:true});return;
        }
        for(const input of completionForm.querySelectorAll("[data-complete-document]")){
          const file=input.files?.[0];
          if(!file){
            const message="Anexe o documento obrigatório "+(docLabels[input.dataset.completeDocument]||input.dataset.completeDocument)+" do Atleta 2.";
            errorBox.textContent=message;mostrarErroCampo(input,message);input.scrollIntoView({behavior:scrollBehavior(),block:"center"});input.focus();return;
          }
          const allowed=["application/pdf","image/jpeg","image/png","image/webp"];
          if(file.size>5*1024*1024||!allowed.includes(file.type)){
            const message="O documento "+(docLabels[input.dataset.completeDocument]||input.dataset.completeDocument)+" deve ser PDF, JPG, PNG ou WEBP e ter até 5 MB.";
            errorBox.textContent=message;mostrarErroCampo(input,message);input.scrollIntoView({behavior:scrollBehavior(),block:"center"});input.focus();return;
          }
        }
        const completionControls=Array.from(completionForm.querySelectorAll("input,select,textarea,button"));
        const previousDisabledStates=completionControls.map(control=>[control,control.disabled]);
        completionControls.forEach(control=>{control.disabled=true;});
        completionForm.setAttribute("aria-busy","true");
        submit.textContent="ENVIANDO CADASTRO...";
        try{
          for(const input of completionForm.querySelectorAll("[data-complete-document]")){
            const file=input.files[0];
            docs.push({tipo:input.dataset.completeDocument,nome:file.name,mimeType:file.type,arquivoBase64:await lerArquivo(file)});
          }
          const atleta={nome:fd.get("nome"),dataNascimento:fd.get("dataNascimento"),sexo:fd.get("sexo"),telefone:fd.get("telefone"),email:fd.get("email"),estado:fd.get("estado"),cidade:fd.get("cidade"),pcd:fd.get("pcd"),equipe:fd.get("equipe"),documentos:docs};
          const resp=await fetchWithTimeout(cfg.API_BASE_URL.replace(/\/$/,"")+"/public/registration-complete",{method:"POST",headers:{"Content-Type":"application/json","Accept":"application/json"},body:JSON.stringify({evento:cfg.EVENT_ID,cpf,atleta,privacyPolicyAccepted:true,privacyPolicyVersion:PRIVACY_POLICY_VERSION})},30000);
          const json=await resp.json().catch(()=>({}));
          if(!resp.ok||!json.sucesso)throw new Error(json.mensagem||"Não foi possível concluir o cadastro.");
          const completionMessage=json.mensagem||"Cadastro concluído com sucesso.";
          box.innerHTML=`<div class="result-card">${escapeHTML(completionMessage)} Atualizando a consulta...</div>`;
          $("lookupForm").requestSubmit();
        }catch(err){
          errorBox.textContent=err.message||"Não foi possível concluir o cadastro.";
          focarResumoErro(errorBox);
        }
        finally{
          previousDisabledStates.forEach(([control,wasDisabled])=>{control.disabled=wasDisabled;});
          completionForm.setAttribute("aria-busy","false");
          submit.textContent="Concluir meu cadastro";
        }
      });
      const clearPairCompletionFieldError=target=>{
        if(!target.matches("input,select"))return;
        const hadFieldError=target.classList.contains("is-invalid");
        limparErroCampo(target);
        if(hadFieldError)completionForm.querySelector("#pairCompletionError").textContent="";
      };
      completionForm?.addEventListener("input",ev=>clearPairCompletionFieldError(ev.target));
      completionForm?.addEventListener("change",ev=>clearPairCompletionFieldError(ev.target));
    } catch (error) {
      const message=error instanceof SyntaxError
        ? "O servidor retornou uma resposta inválida. Tente novamente."
        : error instanceof TypeError
          ? "Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente."
          : error.message || "Não foi possível consultar a inscrição. Tente novamente."; 
      box.innerHTML=`<div class="result-card" role="alert">${escapeHTML(message)}</div>`;
    } finally {
      button.disabled=false;
      input.disabled=false;
      form.setAttribute("aria-busy","false");
      button.textContent=originalText;
      box.setAttribute("aria-busy","false");
    }
  });
  const menuToggle=$("menuToggle");
  const navLinks=$("navLinks");
  function fecharMenuMobile() {
    if (!menuToggle || !navLinks) return;
    navLinks.classList.remove("open");
    menuToggle.setAttribute("aria-expanded","false");
    menuToggle.setAttribute("aria-label","Abrir menu");
  }
  menuToggle?.addEventListener("click",() => {
    const open=navLinks.classList.toggle("open");
    menuToggle.setAttribute("aria-expanded",String(open));
    menuToggle.setAttribute("aria-label",open?"Fechar menu":"Abrir menu");
  });
  navLinks?.querySelectorAll("a").forEach(a=>a.addEventListener("click",fecharMenuMobile));
  document.addEventListener("click",event => {
    if (!navLinks?.classList.contains("open")) return;
    if (navLinks.contains(event.target) || menuToggle?.contains(event.target)) return;
    fecharMenuMobile();
  });
  document.addEventListener("keydown",event => {
    if (event.key==="Escape" && navLinks?.classList.contains("open")) {
      fecharMenuMobile();
      menuToggle?.focus();
    }
  });
  window.matchMedia("(min-width: 681px)").addEventListener("change",event => {
    if (event.matches) fecharMenuMobile();
  });
  const modal=$("regModal");
  const modalClose=$("btnCloseModal");
  let modalOpener=null;
  const modalFocusableSelector='a[href],button:not([disabled]),iframe,[tabindex]:not([tabindex="-1"])';
  function closeRegModal() {
    if (!modal.classList.contains("open")) return;
    modal.classList.remove("open");
    modal.setAttribute("aria-hidden","true");
    if (modalOpener && typeof modalOpener.focus === "function") modalOpener.focus();
  }
  $("btnViewReg").addEventListener("click",()=>{
    // Em celulares, abrir o PDF diretamente para usar o visualizador nativo do navegador.
    if (window.matchMedia("(max-width: 680px)").matches) {
      const pdfUrl = new URL("./assets/docs/regulamento-oficial.pdf", window.location.href).href;
      window.open(pdfUrl, "_blank", "noopener,noreferrer");
      return;
    }
    modalOpener=document.activeElement;
    modal.classList.add("open");
    modal.setAttribute("aria-hidden","false");
    modalClose.focus();
  });
  modalClose.addEventListener("click",closeRegModal);
  modal.addEventListener("click",event=>{if(event.target===modal) closeRegModal();});
  document.addEventListener("keydown",event=>{
    if (!modal.classList.contains("open")) return;
    if (event.key==="Escape") {
      event.preventDefault();
      closeRegModal();
      return;
    }
    if (event.key!=="Tab") return;
    const focusable=[...modal.querySelectorAll(modalFocusableSelector)].filter(element=>element.getClientRects().length>0);
    if (!focusable.length) {
      event.preventDefault();
      modalClose.focus();
      return;
    }
    const first=focusable[0], last=focusable[focusable.length-1];
    if (event.shiftKey && (document.activeElement===first || !modal.contains(document.activeElement))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (document.activeElement===last || !modal.contains(document.activeElement))) {
      event.preventDefault();
      first.focus();
    }
  });
})().catch(error => {
  console.error("Falha ao inicializar o portal público:",error);
  const errorBox=document.getElementById("categoryLoadError");
  if (errorBox) {
    errorBox.hidden=false;
    const heading=errorBox.querySelector("strong");
    const paragraph=errorBox.querySelector("p");
    if (heading) heading.textContent="Não foi possível inicializar o formulário.";
    if (paragraph) paragraph.textContent="Atualize a página. Se o problema continuar, tente novamente mais tarde.";
  }
});

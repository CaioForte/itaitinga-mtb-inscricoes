(() => {
  "use strict";
  const cfg = window.MTB_CONFIG || {};
  const apiBase = String(cfg.API_BASE_URL || "").replace(/\/$/, "");
  const eventId = String(cfg.EVENT_ID || "MTB2026");
  const history = [];

  async function fetchWithTimeout(url, options = {}, timeoutMs = 30000) {
    const controller = new AbortController();
    let timedOut = false;
    const timeoutId = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    try {
      return await fetch(url, { ...options, signal: controller.signal });
    } catch (error) {
      if (timedOut) throw new Error("A assistente demorou para responder. Tente novamente em instantes.");
      throw error;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  function appendFormattedText(container, value) {
    // A IA pode devolver Markdown com parênteses e dois-pontos escapados.
    // Normaliza apenas esses caracteres antes de procurar links HTTPS.
    const text = String(value || "")
      .replace(/\\\(/g, "(")
      .replace(/\\\)/g, ")")
      .replace(/\\:/g, ":")
      .replace(/\\\r?\n/g, "\n");
    const linkPattern = /\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g;
    let lastIndex = 0;
    let match;
    while ((match = linkPattern.exec(text)) !== null) {
      container.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
      try {
        const url = new URL(match[2]);
        if (url.protocol !== "https:") throw new Error("Protocolo não permitido");
        const link = document.createElement("a");
        link.href = url.href;
        link.textContent = match[1];
        link.target = "_self";
        link.rel = "noopener noreferrer";
        container.appendChild(link);
      } catch {
        container.appendChild(document.createTextNode(match[0]));
      }
      lastIndex = linkPattern.lastIndex;
    }
    container.appendChild(document.createTextNode(text.slice(lastIndex)));
  }

  function addMessage(list, role, text, lookupLink) {
    const item = document.createElement("div");
    item.className = "assistant-message " + (role === "user" ? "assistant-message-user" : "assistant-message-bot");
    const p = document.createElement("p");
    appendFormattedText(p, text);
    item.appendChild(p);
    if (lookupLink) {
      const link = document.createElement("a");
      link.href = "./index.html#consulta";
      link.textContent = "Abrir consulta de inscrição";
      item.appendChild(link);
    }
    list.appendChild(item);
    list.scrollTop = list.scrollHeight;
    return item;
  }

  function needsLookup(text) {
    const value = String(text || "");
    // CPF informado ou pedido explícito de consulta individual.
    // Dúvidas gerais sobre regras ("minha inscrição", "depois que me inscrevi")
    // devem seguir para a IA, sem bloqueio antecipado no navegador.
    return /(?:\b\d{11}\b|\b\d{3}[.\s]?\d{3}[.\s]?\d{3}[-\s]?\d{2}\b)/.test(value) ||
      /\b(?:consultar|consulta|verificar|acompanhar|acompanhamento)\b.{0,45}\b(?:minha|minhas|meu|meus)\b.{0,25}\b(inscri[cç][aã]o|pagamento|cadastro|protocolo)\b/i.test(value) ||
      /\b(?:status|situa[cç][aã]o|andamento)\b.{0,25}\b(?:da\s+|do\s+)?(?:minha|minhas|meu|meus)\b.{0,25}\b(inscri[cç][aã]o|pagamento|cadastro|protocolo)\b/i.test(value) ||
      /\b(?:minha|minhas|meu|meus)\b.{0,30}\b(inscri[cç][aã]o|pagamento|cadastro|protocolo)\b.{0,35}\b(?:est[aá]|foi|est[aá]o|est[aá]ria|confirmad[oa]|aprovad[oa]|pag[oa]|recebid[oa]|baixad[oa]|n[uú]mero|quando)\b/i.test(value);
  }

  function makeChat(root) {
    const list = root.querySelector("[data-assistant-messages]");
    const form = root.querySelector("[data-assistant-form]");
    const input = root.querySelector("[data-assistant-input]");
    if (!list || !form || !input) return;
    addMessage(list, "assistant", "Olá! Sou a assistente virtual do Itaitinga MTB Race. Posso ajudar com inscrição, categorias, percursos, pagamentos, privacidade e dúvidas gerais do evento. O que você precisa saber?");
    form.addEventListener("submit", async event => {
      event.preventDefault();
      const message = input.value.trim();
      if (!message) return;
      input.value = "";
      addMessage(list, "user", message);
      if (needsLookup(message)) {
        const reply = "Para proteger seus dados, a consulta individual não é feita pelo chat. Acesse o formulário oficial e consulte sua inscrição com o CPF. Não envie CPF, documentos ou dados bancários nesta conversa.";
        addMessage(list, "assistant", reply, true);
        history.push({ papel: "user", conteudo: "[pedido de consulta individual]" }, { papel: "assistant", conteudo: reply });
        return;
      }
      if (/(?:\b\d{8,}\b|[\w.+-]+@[\w.-]+\.[a-z]{2,})/i.test(message)) {
        addMessage(list, "assistant", "Por segurança, não envie números de documentos, telefones, e-mails ou outros dados pessoais por aqui. Reformule sua dúvida sem esses dados.");
        return;
      }
      const button = form.querySelector("button[type=submit]");
      const oldText = button.textContent;
      button.disabled = true;
      form.setAttribute("aria-busy", "true");
      button.textContent = "Enviando...";
      try {
        const response = await fetchWithTimeout(apiBase + "/public/assistant", {
          method: "POST",
          headers: { "Content-Type": "application/json", "Accept": "application/json" },
          body: JSON.stringify({
            evento: eventId,
            mensagem: message,
            historico: history.slice(-4),
          })
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok || !result.sucesso || !result.resposta) {
          throw new Error(result.mensagem || "Não foi possível obter uma resposta agora.");
        }
        addMessage(list, "assistant", result.resposta);
        history.push({ papel: "user", conteudo: message }, { papel: "assistant", conteudo: result.resposta });
      } catch (error) {
        addMessage(list, "assistant", error?.message || "O atendimento está temporariamente indisponível. Tente novamente.");
      } finally {
        button.disabled = false;
        form.setAttribute("aria-busy", "false");
        button.textContent = oldText;
        input.focus();
      }
    });
  }

  function createFloatingWidget() {
    if (document.querySelector(".assistant-fab")) return;
    const button = document.createElement("button");
    button.className = "assistant-fab";
    button.type = "button";
    button.setAttribute("aria-label", "Abrir assistente virtual");
    button.setAttribute("aria-expanded", "false");
    button.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8A8.5 8.5 0 0 1 8.7 3.9a8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5Z"/></svg>';
    const backdrop = document.createElement("div");
    backdrop.className = "assistant-widget-backdrop";
    backdrop.hidden = true;
    backdrop.innerHTML = '<section class="assistant-widget" role="dialog" aria-modal="true" aria-label="Assistente Itaitinga MTB Race"><header class="assistant-widget-head"><div><strong>Assistente Itaitinga MTB</strong><small>Atendimento virtual</small></div><button type="button" class="assistant-widget-close" aria-label="Fechar atendimento">×</button></header><div class="assistant-widget-body"><div class="assistant-messages" data-assistant-messages role="log" aria-live="polite" aria-relevant="additions"></div><form class="assistant-form" data-assistant-form aria-busy="false"><input data-assistant-input type="text" maxlength="1600" placeholder="Digite sua dúvida..." aria-label="Sua dúvida" aria-describedby="assistantPrivacyHint" required><button type="submit">Enviar</button></form></div><footer class="assistant-widget-foot"><span id="assistantPrivacyHint">Não informe dados pessoais.</span><a href="./assistente.html">Abrir página completa</a></footer></section>';
    document.body.append(button, backdrop);
    makeChat(backdrop);
    const close = () => {
      backdrop.hidden = true;
      button.hidden = false;
      button.setAttribute("aria-expanded", "false");
      button.focus();
    };
    button.addEventListener("click", () => {
      backdrop.hidden = false;
      button.hidden = true;
      button.setAttribute("aria-expanded", "true");
      backdrop.querySelector("[data-assistant-input]")?.focus();
    });
    backdrop.querySelector(".assistant-widget-close").addEventListener("click", close);
    backdrop.addEventListener("click", event => { if (event.target === backdrop) close(); });
    backdrop.addEventListener("keydown", event => {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = Array.from(backdrop.querySelectorAll(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )).filter(element => !element.hidden && element.getAttribute("aria-hidden") !== "true");
      if (!focusable.length) {
        event.preventDefault();
        backdrop.querySelector(".assistant-widget-close")?.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    if (!eventId) return;
    const full = document.getElementById("assistantFullChat");
    if (full) makeChat(full);
    else createFloatingWidget();
  });
})();
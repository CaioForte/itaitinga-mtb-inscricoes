(function () {
  const config = window.MTB_CONFIG || {};
  const API_BASE_URL = config.API_BASE_URL || "https://itaitinga-mtb-api.caio-ti.workers.dev";
  const EVENT_ID = config.EVENT_ID || "";
  const params = new URLSearchParams(window.location.search);
  const registrationNumber = String(params.get("inscricao") || "").trim();
  const reference = String(params.get("ref") || "").trim();
  const numberElement = document.getElementById("registrationNumber");
  const retryButton = document.getElementById("paymentRetryButton");
  const feedback = document.getElementById("paymentFeedback");
  const details = document.getElementById("paymentDetails");
  const MAX_ATTEMPTS = 4;
  const WAIT_BETWEEN_ATTEMPTS = 2500;

  numberElement.textContent = registrationNumber || "Não informado";

  if (!EVENT_ID) {
    showFeedback("Não foi possível identificar o evento desta inscrição. Entre em contato com a organização.", "is-error");
    retryButton.hidden = false;
    retryButton.disabled = true;
    return;
  }

  function showFeedback(message, type) {
    feedback.textContent = message;
    feedback.className = "payment-feedback " + type;
    feedback.hidden = false;
  }

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, ch => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
    }[ch]));
  }

  function wait(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  async function consultarPagamento() {
    retryButton.hidden = true;
    retryButton.disabled = true;
    details.hidden = true;

    if (!reference) {
      showFeedback(
        "Não foi possível identificar a referência segura desta inscrição. Se você acabou de realizar o pagamento, entre em contato com a organização para confirmar.",
        "is-error"
      );
      retryButton.hidden = false;
      retryButton.disabled = false;
      return;
    }

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      showFeedback(
        attempt === 1
          ? "Consultando seu pagamento..."
          : "Aguardando a confirmação da InfinitePay... (" + attempt + "/" + MAX_ATTEMPTS + ")",
        "is-pending"
      );

      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 10000);
        let response;
        try {
          response = await fetch(API_BASE_URL.replace(/\/$/, "") + "/public/registration-status", {
            method: "POST",
            headers: { "Content-Type": "application/json", "Accept": "application/json" },
            body: JSON.stringify({ evento: EVENT_ID, ref: reference }),
            signal: controller.signal
          });
        } finally {
          clearTimeout(timeout);
        }

        const result = await response.json().catch(() => ({}));
        if (!response.ok || !result.sucesso || !result.dados) {
          throw new Error(result.mensagem || "Não foi possível localizar sua inscrição.");
        }

        const data = result.dados;
        const athletes = Array.isArray(data.atletas) ? data.atletas : [];
        const paid = String(data.pagamento || "").trim().toUpperCase() === "PAGO";
        const confirmed = String(data.statusInscricao || "").trim().toUpperCase() === "CONFIRMADO";

        details.innerHTML = `
          <h2>Dados da inscrição</h2>
          ${athletes.map(item => `
            <div class="payment-athlete">
              <strong>${escapeHTML(item.nome)}</strong>
              <span>Inscrição: ${escapeHTML(item.numeroInscricao)} • ${escapeHTML(item.pagamento || "PENDENTE")}</span>
            </div>
          `).join("")}
          <div class="payment-athlete">
            <strong>Categoria</strong>
            <span>${escapeHTML(data.categoria || "—")}</span>
          </div>
        `;
        details.hidden = false;

        if (paid && confirmed) {
          showFeedback(
            "PAGAMENTO CONFIRMADO! Sua inscrição está confirmada no Itaitinga MTB Race. Nos vemos na linha de largada!",
            "is-success"
          );
          retryButton.remove();
          return;
        }

        if (attempt < MAX_ATTEMPTS) {
          await wait(WAIT_BETWEEN_ATTEMPTS);
          continue;
        }

        showFeedback(
          "Ainda não identificamos a confirmação do pagamento. Se você já pagou, aguarde alguns instantes e consulte novamente.",
          "is-pending"
        );
        retryButton.hidden = false;
        retryButton.disabled = false;
        return;
      } catch (error) {
        if (attempt < MAX_ATTEMPTS) {
          await wait(WAIT_BETWEEN_ATTEMPTS);
          continue;
        }

        showFeedback(
          error.name === "AbortError"
            ? "A consulta está demorando mais que o esperado. Verifique sua conexão e tente novamente."
            : (error.message || "Não foi possível consultar o pagamento. Tente novamente."),
          "is-error"
        );
        retryButton.hidden = false;
        retryButton.disabled = false;
        return;
      }
    }
  }

  retryButton.addEventListener("click", consultarPagamento);
  consultarPagamento();
})();

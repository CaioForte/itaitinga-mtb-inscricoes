(function () {
  const config = window.MTB_CONFIG || {};
  const API_BASE_URL = config.API_BASE_URL || "https://itaitinga-mtb-api.itaitingamtbrace.workers.dev";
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
    retryButton.hidden = true;
    retryButton.disabled = true;
    return;
  }

  function showFeedback(message, type) {
    const isError = type === "is-error";
    feedback.setAttribute("role", isError ? "alert" : "status");
    feedback.setAttribute("aria-live", isError ? "assertive" : "polite");
    feedback.setAttribute("aria-atomic", "true");
    feedback.textContent = message;
    feedback.className = "payment-feedback " + type;
    feedback.hidden = false;
  }

  function finishWithoutRetry(retryWasVisible) {
    retryButton.hidden = true;
    retryButton.disabled = true;
    retryButton.removeAttribute("aria-busy");
    if (retryWasVisible) {
      feedback.setAttribute("tabindex", "-1");
      feedback.focus();
    }
  }

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, ch => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
    }[ch]));
  }

  function wait(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  async function fetchWithTimeout(url, options = {}, timeoutMs = 10000) {
    const controller = new AbortController();
    let timedOut = false;
    const timeoutId = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    try {
      return await fetch(url, { ...options, signal: controller.signal });
    } catch (error) {
      if (timedOut) throw new Error("O registro do retorno do pagamento demorou para responder.");
      throw error;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  async function registrarRetornoCheckout() {
    const orderNsu = String(params.get("order_nsu") || "").trim();
    const transactionNsu = String(params.get("transaction_nsu") || "").trim();
    const slug = String(params.get("slug") || "").trim();
    if (!reference || !orderNsu || !transactionNsu || !slug) return;

    try {
      await fetchWithTimeout(API_BASE_URL.replace(/\/$/, "") + "/public/registration-payment-return", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify({
          evento: EVENT_ID,
          ref: reference,
          order_nsu: orderNsu,
          transaction_nsu: transactionNsu,
          invoice_slug: slug,
          receipt_url: String(params.get("receipt_url") || ""),
          capture_method: String(params.get("capture_method") || "")
        })
      });
    } catch (error) {
      // O webhook continua sendo a confirmação principal; a consulta de status abaixo tenta novamente.
      console.warn("Não foi possível registrar o retorno do checkout:", error);
    }
  }

  async function consultarPagamento() {
    const retryWasVisible = !retryButton.hidden;
    retryButton.disabled = true;
    if (retryWasVisible) {
      retryButton.textContent = "CONSULTANDO...";
      retryButton.setAttribute("aria-busy", "true");
    }
    details.hidden = true;
    details.setAttribute("aria-busy", "true");

    if (!reference) {
      details.setAttribute("aria-busy", "false");
      showFeedback(
        "Não foi possível identificar a referência segura desta inscrição. Se você acabou de realizar o pagamento, entre em contato com a organização para confirmar.",
        "is-error"
      );
      retryButton.hidden = false;
      retryButton.disabled = false;
      retryButton.textContent = "CONSULTAR NOVAMENTE";
      retryButton.removeAttribute("aria-busy");
      return;
    }

    await registrarRetornoCheckout();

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
        const isPair = Boolean(data.dupla);
        const paidIndividual = String(data.pagamentoAtleta ?? data.pagamento ?? "").trim().toUpperCase() === "PAGO";
        const confirmedIndividual = String(data.statusInscricaoAtleta ?? data.statusInscricao ?? "").trim().toUpperCase() === "CONFIRMADO";
        const paidPair = String(data.pagamentoDupla ?? data.pagamento ?? "").trim().toUpperCase() === "PAGO";
        const confirmedPair = String(data.statusInscricaoDupla ?? data.statusInscricao ?? "").trim().toUpperCase() === "CONFIRMADO";

        details.innerHTML = `
          <h2>Situação da inscrição</h2>
          <div class="payment-athlete">
            <strong>Número da inscrição</strong>
            <span>${escapeHTML(registrationNumber || "—")}</span>
          </div>
          <div class="payment-athlete">
            <strong>Categoria</strong>
            <span>${escapeHTML(data.categoria || "—")}</span>
          </div>
          <div class="payment-athlete">
            <strong>Percurso</strong>
            <span>${escapeHTML(data.percurso || "Não informado")}</span>
          </div>
          <div class="payment-athlete">
            <strong>Pagamento deste atleta</strong>
            <span>${escapeHTML(paidIndividual ? "PAGO" : "PENDENTE")}</span>
          </div>
          ${isPair ? `
            <div class="payment-athlete">
              <strong>Pagamento total da dupla</strong>
              <span>${escapeHTML(paidPair ? "PAGO" : "PENDENTE")}</span>
            </div>
            <div class="payment-athlete">
              <strong>Cadastro da dupla</strong>
              <span>${escapeHTML(confirmedPair ? "CONFIRMADO" : "PENDENTE")}</span>
            </div>
          ` : ""}
        `;
        details.hidden = false;
        details.setAttribute("aria-busy", "false");

        if (isPair && paidIndividual) {
          if (paidPair && confirmedPair) {
            showFeedback(
              "PAGAMENTO CONFIRMADO! Os pagamentos e os cadastros dos dois atletas estão confirmados no Itaitinga MTB Race. Nos vemos na linha de largada!",
              "is-success"
            );
            finishWithoutRetry(retryWasVisible);
            return;
          }

          if (!confirmedIndividual) {
            showFeedback(
              "PAGAMENTO RECEBIDO! Sua parte foi paga, mas seu cadastro ainda está pendente de validação. A situação geral da dupla será atualizada após a conclusão dos cadastros.",
              "is-pending"
            );
          } else if (!paidPair) {
            showFeedback(
              "SUA PARTE DO PAGAMENTO FOI CONFIRMADA! A inscrição da dupla ainda aguarda o pagamento do Atleta 2.",
              "is-success"
            );
          } else {
            showFeedback(
              "PAGAMENTO CONFIRMADO! Os pagamentos da dupla foram identificados. Falta o Atleta 2 concluir o cadastro e os documentos para confirmar a inscrição.",
              "is-success"
            );
          }
          finishWithoutRetry(retryWasVisible);
          return;
        }

        if (!isPair && paidIndividual && confirmedIndividual) {
          showFeedback(
            "PAGAMENTO CONFIRMADO! Sua inscrição está confirmada no Itaitinga MTB Race. Nos vemos na linha de largada!",
            "is-success"
          );
          finishWithoutRetry(retryWasVisible);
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
        retryButton.textContent = "CONSULTAR NOVAMENTE";
        retryButton.removeAttribute("aria-busy");
        return;
      } catch (error) {
        if (attempt < MAX_ATTEMPTS) {
          await wait(WAIT_BETWEEN_ATTEMPTS);
          continue;
        }

        details.setAttribute("aria-busy", "false");
        showFeedback(
          error.name === "AbortError"
            ? "A consulta está demorando mais que o esperado. Verifique sua conexão e tente novamente."
            : (error.message || "Não foi possível consultar o pagamento. Tente novamente."),
          "is-error"
        );
        retryButton.hidden = false;
        retryButton.disabled = false;
        retryButton.textContent = "CONSULTAR NOVAMENTE";
        retryButton.removeAttribute("aria-busy");
        return;
      }
    }
  }

  retryButton.addEventListener("click", consultarPagamento);
  consultarPagamento();
})();

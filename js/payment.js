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

  let turnstilePaymentWidget = null;
  let turnstilePaymentPending = null;

  function obterTokenTurnstile() {
    if (!window.turnstile) {
      return Promise.reject(new Error("A verificação de segurança não carregou. Atualize a página e tente novamente."));
    }

    return new Promise((resolve, reject) => {
      turnstilePaymentPending = { resolve, reject };
      const container = document.getElementById("turnstilePayment");

      try {
        if (turnstilePaymentWidget === null) {
          turnstilePaymentWidget = window.turnstile.render(container, {
            sitekey: "0x4AAAAAAG0r0t1Deg7bPoxH",
            action: "public_api",
            execution: "execute",
            appearance: "interaction-only",
            callback(token) {
              if (!turnstilePaymentPending) return;
              const pending = turnstilePaymentPending;
              turnstilePaymentPending = null;
              pending.resolve(token);
            },
            "error-callback"() {
              if (!turnstilePaymentPending) return;
              const pending = turnstilePaymentPending;
              turnstilePaymentPending = null;
              pending.reject(new Error("Não foi possível concluir a verificação de segurança. Tente novamente."));
            },
            "expired-callback"() {
              if (!turnstilePaymentPending) return;
              const pending = turnstilePaymentPending;
              turnstilePaymentPending = null;
              pending.reject(new Error("A verificação de segurança expirou. Tente novamente."));
            }
          });
        } else {
          window.turnstile.reset(turnstilePaymentWidget);
        }
        window.turnstile.execute(turnstilePaymentWidget);
      } catch (error) {
        turnstilePaymentPending = null;
        reject(new Error("Não foi possível iniciar a verificação de segurança."));
      }
    });
  }

  async function registrarRetornoCheckout() {
    const orderNsu = String(params.get("order_nsu") || "").trim();
    const transactionNsu = String(params.get("transaction_nsu") || "").trim();
    const slug = String(params.get("slug") || "").trim();
    if (!reference || !orderNsu || !transactionNsu || !slug) return;

    try {
      await fetch(API_BASE_URL.replace(/\/$/, "") + "/public/registration-payment-return", {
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
            body: JSON.stringify({ evento: EVENT_ID, ref: reference, turnstileToken: await obterTokenTurnstile() }),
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
        const isPair = Boolean(data.dupla);
        const paidIndividual = String(data.pagamentoAtleta ?? data.pagamento ?? "").trim().toUpperCase() === "PAGO";
        const confirmedIndividual = String(data.statusInscricaoAtleta ?? data.statusInscricao ?? "").trim().toUpperCase() === "CONFIRMADO";
        const paidPair = String(data.pagamentoDupla ?? data.pagamento ?? "").trim().toUpperCase() === "PAGO";
        const confirmedPair = String(data.statusInscricaoDupla ?? data.statusInscricao ?? "").trim().toUpperCase() === "CONFIRMADO";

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
          ${isPair ? `
            <div class="payment-athlete">
              <strong>Situação da dupla</strong>
              <span>Pagamento: ${escapeHTML(paidPair ? "PAGO" : "PENDENTE")} • Inscrição: ${escapeHTML(confirmedPair ? "CONFIRMADA" : "PENDENTE")}</span>
            </div>
          ` : ""}
        `;
        details.hidden = false;

        if (isPair && paidIndividual) {
          if (paidPair && confirmedPair) {
            showFeedback(
              "PAGAMENTO CONFIRMADO! Os pagamentos e os cadastros dos dois atletas estão confirmados no Itaitinga MTB Race. Nos vemos na linha de largada!",
              "is-success"
            );
            retryButton.remove();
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
          retryButton.remove();
          return;
        }

        if (!isPair && paidIndividual && confirmedIndividual) {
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

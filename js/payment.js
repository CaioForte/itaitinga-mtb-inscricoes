(function () {
  const API_BASE_URL = "https://itaitinga-mtb-api.caio-ti.workers.dev";
  const EVENT_ID = "MTB2026";
  const params = new URLSearchParams(window.location.search);
  const registrationNumber = String(params.get("inscricao") || "").trim();
  const numberElement = document.getElementById("registrationNumber");
  const form = document.getElementById("paymentLookupForm");
  const cpfInput = document.getElementById("paymentCpf");
  const button = document.getElementById("paymentLookupButton");
  const feedback = document.getElementById("paymentFeedback");
  const details = document.getElementById("paymentDetails");

  numberElement.textContent = registrationNumber || "Não informado";

  function maskCPF(value) {
    const digits = String(value || "").replace(/\D/g, "").slice(0, 11);
    return digits
      .replace(/^(\d{3})(\d)/, "$1.$2")
      .replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
      .replace(/^(\d{3})\.(\d{3})\.(\d{3})(\d{1,2})$/, "$1.$2.$3-$4");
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

  cpfInput.addEventListener("input", () => {
    cpfInput.value = maskCPF(cpfInput.value);
  });

  form.addEventListener("submit", async event => {
    event.preventDefault();
    feedback.hidden = true;
    details.hidden = true;

    if (!registrationNumber) {
      showFeedback("Não identificamos o número da inscrição no retorno do checkout. Acesse a consulta pelo site do evento.", "is-error");
      return;
    }

    const cpf = cpfInput.value.replace(/\D/g, "");
    if (cpf.length !== 11) {
      showFeedback("Informe o CPF completo utilizado no cadastro da inscrição.", "is-error");
      return;
    }

    button.disabled = true;
    button.textContent = "CONSULTANDO...";

    try {
      const response = await fetch(API_BASE_URL.replace(/\/$/, "") + "/public/registration-lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify({ evento: EVENT_ID, cpf })
      });
      const result = await response.json().catch(() => ({}));

      if (!response.ok || !result.sucesso || !result.dados) {
        throw new Error(result.mensagem || "Não foi possível consultar sua inscrição.");
      }

      const data = result.dados;
      const athletes = Array.isArray(data.atletas) ? data.atletas : [];
      const matched = athletes.find(item => String(item.numeroInscricao || "").trim() === registrationNumber);

      if (!matched) {
        throw new Error("O CPF informado não corresponde ao número de inscrição recebido no checkout. Confira os dados e tente novamente.");
      }

      const paid = String(matched.pagamento || data.pagamento || "").trim().toUpperCase() === "PAGO";
      const confirmed = String(matched.statusInscricao || data.statusInscricao || "").trim().toUpperCase() === "CONFIRMADO";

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
        showFeedback("PAGAMENTO CONFIRMADO! Sua inscrição está confirmada no Itaitinga MTB Race. Nos vemos na linha de largada!", "is-success");
      } else {
        showFeedback("INSCRIÇÃO RECEBIDA — PAGAMENTO AINDA PENDENTE. Se você já realizou o pagamento, aguarde a atualização da InfinitePay e consulte novamente.", "is-pending");
        if (data.checkoutUrl) {
          const link = document.createElement("a");
          link.className = "btn btn-primary payment-checkout";
          link.href = data.checkoutUrl;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          link.textContent = "CONTINUAR PARA O PAGAMENTO";
          details.appendChild(link);
        }
      }
    } catch (error) {
      showFeedback(error.message || "Ocorreu um erro ao consultar a inscrição. Tente novamente.", "is-error");
    } finally {
      button.disabled = false;
      button.textContent = "CONSULTAR PAGAMENTO";
    }
  });
})();

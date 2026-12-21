/**
 * Persistência do portal público via API compartilhada do ADM.
 * Nenhuma inscrição real é criada em LocalStorage.
 */
(function () {
  const cfg = window.MTB_CONFIG;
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
      if (timedOut) throw new Error("O envio demorou para responder. Verifique sua conexão e tente novamente.");
      throw error;
    } finally {
      clearTimeout(timeoutId);
    }
  }
  window.MTBStorage = {
    async createRegistration(payload) {
      const inicio = performance.now();
      let fetchMs = 0, parseMs = 0, status = "erro";
      let response, result;
      try {
        let etapa = performance.now();
        response = await fetchWithTimeout(cfg.API_BASE_URL.replace(/\/$/,"") + "/public/registrations", {
          method:"POST",
          headers:{"Content-Type":"application/json","Accept":"application/json"},
          body:JSON.stringify(payload)
        });
        fetchMs = performance.now() - etapa;
        etapa = performance.now();
        result = await response.json().catch(()=>({}));
        parseMs = performance.now() - etapa;
        status = String(response.status);
      } finally {
        console.info("[MTB diagnóstico] criação da inscrição", {
          api_fetch_ms:Number(fetchMs.toFixed(1)),
          json_ms:Number(parseMs.toFixed(1)),
          total_ms:Number((performance.now()-inicio).toFixed(1)),
          http_status:status,
          server_timing:response?.headers.get("Server-Timing") || ""
        });
      }
      if (!response.ok || !result.sucesso || !result.dados) {
        throw new Error(result.mensagem || "Não foi possível registrar a inscrição.");
      }
      const data=result.dados;
      return {
        protocol:String(data.numeroInscricao || ""),
        categoryName:data.categoria || payload.categoria || "",
        amount:Number(data.valor || 0),
        status:data.statusInscricao || "PENDENTE",
        checkoutUrl:data.checkoutUrl || "",
        orderNsu:data.orderNsu || "",
        athlete1Name:data.atletas?.[0]?.nome || payload.nome || payload.atletas?.[0]?.nome || "",
        athlete2Name:data.atletas?.[1]?.nome || "",
        raw:data
      };
    },
    async findRegistration(query) {
      throw new Error("A consulta pública ainda está sendo integrada à API.");
    }
  };
})();

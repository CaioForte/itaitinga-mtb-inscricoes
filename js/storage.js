/**
 * Persistência do portal público via API compartilhada do ADM.
 * Nenhuma inscrição real é criada em LocalStorage.
 */
(function () {
  const cfg = window.MTB_CONFIG;
  window.MTBStorage = {
    async createRegistration(payload) {
      const response = await fetch(cfg.API_BASE_URL.replace(/\/$/,"") + "/public/registrations", {
        method:"POST",
        headers:{"Content-Type":"application/json","Accept":"application/json"},
        body:JSON.stringify({...payload,turnstileToken:await window.MTBProtection.getToken("turnstileRegistration")})
      });
      const result = await response.json().catch(()=>({}));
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

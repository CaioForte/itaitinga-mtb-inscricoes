/**
 * Camada de persistência desacoplada.
 * Opera em modo local (LocalStorage) durante o desenvolvimento do frontend
 * e comunica com Cloudflare Workers + D1 quando USE_MOCK_API = false.
 */
(function () {
  const STORAGE_KEY = "itaitinga_mtb_registrations_v1";

  function onlyDigits(val) {
    return (val || "").replace(/\D/g, "");
  }

  function seedDemoData() {
    const existing = localStorage.getItem(STORAGE_KEY);
    if (!existing) {
      const demo = [
        {
          protocol: "MTB-2026-0001",
          categoryId: "elite-masculino",
          categoryName: "Elite Masculino",
          isTeam: false,
          status: "PENDENTE",
          createdAt: new Date().toISOString(),
          athlete1: {
            nome: "Atleta Demonstração",
            cpf: "00000000000",
            cpfFormatted: "000.000.000-00",
            nascimento: "1995-05-15",
            sexo: "Masculino",
            telefone: "(85) 99999-0000",
            email: "demo@itaitingamtbrace.com.br",
            cidade: "Itaitinga - CE",
            equipe: "Independente"
          },
          athlete2: null
        }
      ];
      localStorage.setItem(STORAGE_KEY, JSON.stringify(demo));
    }
  }

  function getLocalAll() {
    seedDemoData();
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
    } catch {
      return [];
    }
  }

  function saveLocalAll(list) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  }

  window.MTBStorage = {
    async createRegistration(payload) {
      if (!window.MTB_CONFIG.USE_MOCK_API) {
        const res = await fetch(`${window.MTB_CONFIG.API_BASE_URL}/api/registrations`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Erro ao registrar inscrição.");
        return data;
      }

      const list = getLocalAll();
      const cpf1 = onlyDigits(payload.athlete1.cpf);
      const cpf2 = payload.athlete2 ? onlyDigits(payload.athlete2.cpf) : null;

      const duplicate = list.find((item) => {
        const c1 = onlyDigits(item.athlete1.cpf);
        const c2 = item.athlete2 ? onlyDigits(item.athlete2.cpf) : null;
        return c1 === cpf1 || (c2 && c2 === cpf1) || (cpf2 && (c1 === cpf2 || c2 === cpf2));
      });

      if (duplicate) {
        throw new Error(
          `Já existe uma inscrição registrada para um dos CPFs informados (Protocolo: ${duplicate.protocol}).`
        );
      }

      const randomNum = Math.floor(1000 + Math.random() * 9000);
      const record = {
        protocol: `MTB-2026-${randomNum}`,
        categoryId: payload.categoryId,
        categoryName: payload.categoryName,
        isTeam: payload.isTeam,
        status: "PENDENTE",
        createdAt: new Date().toISOString(),
        athlete1: {
          ...payload.athlete1,
          cpf: cpf1,
          cpfFormatted: payload.athlete1.cpf
        },
        athlete2: payload.athlete2
          ? {
              ...payload.athlete2,
              cpf: cpf2,
              cpfFormatted: payload.athlete2.cpf
            }
          : null
      };

      list.push(record);
      saveLocalAll(list);
      return record;
    },

    async confirmPaymentMock(protocol) {
      if (!window.MTB_CONFIG.USE_MOCK_API) return null;
      const list = getLocalAll();
      const idx = list.findIndex((r) => r.protocol === protocol);
      if (idx === -1) throw new Error("Protocolo não encontrado.");
      list[idx].status = "CONFIRMADA";
      list[idx].paidAt = new Date().toISOString();
      saveLocalAll(list);
      return list[idx];
    },

    async findRegistration(query) {
      const clean = query.trim();
      if (!window.MTB_CONFIG.USE_MOCK_API) {
        const res = await fetch(
          `${window.MTB_CONFIG.API_BASE_URL}/api/registrations/lookup?q=${encodeURIComponent(clean)}`
        );
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Inscrição não encontrada.");
        return data;
      }

      const list = getLocalAll();
      const digits = onlyDigits(clean);
      const upper = clean.toUpperCase();

      return (
        list.find((item) => {
          if (item.protocol.toUpperCase() === upper) return true;
          if (digits.length === 11) {
            const c1 = onlyDigits(item.athlete1.cpf);
            const c2 = item.athlete2 ? onlyDigits(item.athlete2.cpf) : "";
            return c1 === digits || c2 === digits;
          }
          return false;
        }) || null
      );
    }
  };
})();

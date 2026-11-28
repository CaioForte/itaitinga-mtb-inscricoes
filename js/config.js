/**
 * Configurações gerais do portal Itaitinga MTB Race.
 * Na etapa final, altere USE_MOCK_API para false e informe a URL do Cloudflare Worker.
 */
window.MTB_CONFIG = {
  EVENT_NAME: "Itaitinga MTB Race",
  DISTANCE: "50 km",
  LOCATION: "Itaitinga – CE",
  USE_MOCK_API: true,
  LOAD_CATEGORIES_FROM_API: true,
  EVENT_ID: "MTB2026",
  API_BASE_URL: "https://itaitinga-mtb-api.caio-ti.workers.dev",
  CATEGORIES: [
    {
      id: "elite-masculino",
      name: "Elite Masculino",
      type: "Individual",
      isTeam: false,
      participationType: "INDIVIDUAL",
      composition: "MASCULINA",
      description: "Categoria individual masculina • Percurso 50 km"
    },
    {
      id: "elite-feminino",
      name: "Elite Feminino",
      type: "Individual",
      isTeam: false,
      participationType: "INDIVIDUAL",
      composition: "FEMININA",
      description: "Categoria individual feminina • Percurso 50 km"
    },
    {
      id: "master-masculino",
      name: "Master Masculino",
      type: "Individual",
      isTeam: false,
      participationType: "INDIVIDUAL",
      composition: "MASCULINA",
      description: "Categoria individual master masculina • Percurso 50 km"
    },
    {
      id: "master-feminino",
      name: "Master Feminino",
      type: "Individual",
      isTeam: false,
      participationType: "INDIVIDUAL",
      composition: "FEMININA",
      description: "Categoria individual master feminina • Percurso 50 km"
    },
    {
      id: "dupla-masculina",
      name: "Dupla Masculina",
      type: "Dupla (2 Atletas)",
      isTeam: true,
      participationType: "DUPLA",
      composition: "MASCULINA",
      description: "Inscrição conjunta para dois atletas masculinos • Percurso 50 km"
    },
    {
      id: "dupla-mista",
      name: "Dupla Mista",
      type: "Dupla (2 Atletas)",
      isTeam: true,
      participationType: "DUPLA",
      composition: "MISTA",
      description: "Inscrição conjunta para dupla mista (masculino e feminino) • Percurso 50 km"
    },
    {
      id: "dupla-feminina",
      name: "Dupla Feminina",
      type: "Dupla (2 Atletas)",
      isTeam: true,
      participationType: "DUPLA",
      composition: "FEMININA",
      description: "Inscrição conjunta para duas atletas femininas • Percurso 50 km"
    }
  ]
};

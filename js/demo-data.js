/* Dados de demonstração — usados apenas quando data/*.json ainda não existe
   (ex.: antes da primeira atualização do GitHub Actions). */
window.DADOS_DEMO = {
  noticias: {
    atualizado_em: new Date().toISOString(),
    estatisticas: { critico: 1, alto: 1, medio: 1, baixo: 0 },
    itens: [
      { titulo: "Exemplo: acidente na BR-116 causa lentidão no trecho", link: "#", fonte: "Demonstração", publicado_em: new Date().toISOString(), resumo: "Este é um item de demonstração. Os dados reais vêm de data/noticias.json, atualizados a cada 10 minutos.", severidade: "alto", eixos: ["BR-116"] },
      { titulo: "Exemplo: bloqueio na BR-277 por tombo de carga", link: "#", fonte: "Demonstração", publicado_em: new Date().toISOString(), resumo: "Item de demonstração — será substituído pelos dados reais.", severidade: "critico", eixos: ["BR-277"] },
      { titulo: "Exemplo: obras com pare e siga na PR-423", link: "#", fonte: "Demonstração", publicado_em: new Date().toISOString(), resumo: "Item de demonstração.", severidade: "medio", eixos: ["PR-423"] }
    ]
  },
  clima: {
    atualizado_em: new Date().toISOString(),
    cidades: [
      { cidade: "Araucária", uf: "PR", temp: 19, condicao: "Chuva", icone: "🌧️", vento_kmh: 12, prob_chuva: 80, alerta: "Chuva forte prevista — pista escorregadia, aumente a distância" },
      { cidade: "Curitiba", uf: "PR", temp: 18, condicao: "Encoberto", icone: "☁️", vento_kmh: 10, prob_chuva: 60, alerta: null },
      { cidade: "Paranaguá", uf: "PR", temp: 22, condicao: "Chuvisco fraco", icone: "🌦️", vento_kmh: 14, prob_chuva: 70, alerta: null },
      { cidade: "São José dos Campos", uf: "SP", temp: 26, condicao: "Parcialmente nublado", icone: "⛅", vento_kmh: 8, prob_chuva: 20, alerta: null }
    ]
  },
  rotas: {
    eixos: [
      { id: "BR-116", nome: "BR-116", descricao: "Régis Bittencourt / Dutra — Curitiba ↔ São José dos Campos e Sul", operadores: ["PRF", "EPR Litoral Pioneiro"] },
      { id: "BR-277", nome: "BR-277", descricao: "Serra do Mar e interior do PR — Curitiba ↔ Paranaguá ↔ Lapa", operadores: ["PRF", "EPR Litoral Pioneiro", "Via Araucária"] }
    ],
    rotas: [
      { nome: "Via Dupla x Rhodoss (rota A)", origem: "Araucária/PR", destino: "Região Metropolitana de Curitiba/PR", corredor: "RM Curitiba", eixos: ["BR-116"] },
      { nome: "Agrovieira x Cargil", origem: "Contenda/PR", destino: "Paranaguá/PR", corredor: "Litoral / Paranaguá", eixos: ["BR-277"] }
    ],
    fontes: [
      { nome: "PRF — Paraná", tipo: "Órgão fiscalizador", jurisdicao: "BRs federais no Paraná", url: "https://www.prf.gov.br/" }
    ],
    contatos: {
      emergencia: [{ nome: "PRF", numero: "191" }],
      empresa: [{ nome: "Recepção", numero: "(41) 3643-1171" }],
      endereco: "PR 423, nº 2850 — Estação, Araucária/PR — CEP 83705-000",
      site: "https://viadupla.com",
      instagram: "https://www.instagram.com/viadupla.transportes/",
      linkedin: "https://www.linkedin.com/company/viadupla"
    }
  },
  meta: { atualizado_em: new Date().toISOString(), proxima_atualizacao_em: null, intervalo_minutos: 10, fontes: ["demonstração"] }
};
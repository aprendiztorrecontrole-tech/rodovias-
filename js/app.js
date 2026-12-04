/* ============================================================
   Segurança na Rota — Via Dupla Transportes
   Painel que lê data/*.json atualizados pelo GitHub Actions
   a cada 10 minutos e renova a tela automaticamente.
   ============================================================ */

"use strict";

const CICLO_MINUTOS = 10;
const RELOAD_MS = 60_000; // reconsulta os JSONs a cada 60 s

const estado = {
  noticias: null,
  clima: null,
  rotas: null,
  rotasGeo: null,
  meta: null,
  filtro: "todos",
  eixoFiltro: null,
  busca: "",
  ultimaCarga: null,
  erro: false,
};

/* ------------------------- utilidades ------------------------- */

const $ = (id) => document.getElementById(id);

function escapar(texto) {
  return String(texto ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function tempoRelativo(iso) {
  if (!iso) return "";
  const alvo = new Date(iso);
  if (Number.isNaN(alvo.getTime())) return "";
  const seg = Math.max(0, (Date.now() - alvo.getTime()) / 1000);
  if (seg < 60) return "agora há pouco";
  const min = Math.floor(seg / 60);
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.floor(h / 24);
  return `há ${d} dia${d > 1 ? "s" : ""}`;
}

function dataCurta(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function textoSeveridade(sev) {
  return { critico: "CRÍTICO", alto: "ALTO", medio: "MÉDIO", baixo: "INFO" }[sev] || "INFO";
}

/* ------------------------- carregamento ------------------------- */

async function buscarJson(caminho) {
  const resp = await fetch(`${caminho}?t=${Date.now()}`, { cache: "no-store" });
  if (!resp.ok) throw new Error(`${caminho}: HTTP ${resp.status}`);
  return resp.json();
}

async function carregarTudo() {
  // cada arquivo é carregado de forma independente:
  // se um ainda não existe (ex.: antes da 1ª coleta), os demais continuam aparecendo
  const resultados = await Promise.allSettled([
    buscarJson("data/noticias.json"),
    buscarJson("data/clima.json"),
    buscarJson("data/rotas.json"),
    buscarJson("data/meta.json"),
    estado.rotasGeo ? Promise.resolve(estado.rotasGeo) : buscarJson("data/rotas-geo.json"),
  ]);
  const [noticias, clima, rotas, meta, rotasGeo] = resultados;
  if (noticias.status === "fulfilled") estado.noticias = noticias.value;
  if (clima.status === "fulfilled") estado.clima = clima.value;
  if (rotas.status === "fulfilled") estado.rotas = rotas.value;
  if (meta.status === "fulfilled") estado.meta = meta.value;
  if (rotasGeo.status === "fulfilled") estado.rotasGeo = rotasGeo.value;
  estado.erro = resultados.every((r) => r.status === "rejected");
  estado.ultimaCarga = new Date();
  renderizar();
}

/* ------------------------- renderização ------------------------- */

function renderizar() {
  renderizarStatus();
  renderizarKPIs();
  renderizarAlertaCritico();
  renderizarFeed();
  renderizarClima();
  renderizarEixos();
  renderizarMapaRotas();
  renderizarRotas();
  renderizarMapas();
  renderizarFontes();
  renderizarRodape();
}

function renderizarStatus() {
  const alvo = $("texto-atualizacao");
  if (estado.erro) {
    alvo.textContent = "⚠ não foi possível carregar os dados";
    return;
  }
  if (!estado.meta?.atualizado_em) {
    alvo.textContent = "aguardando a primeira coleta do robô (roda a cada 10 min)…";
    return;
  }
  alvo.textContent =
    `atualização automática a cada ${CICLO_MINUTOS} min · dados de ` +
    `${tempoRelativo(estado.meta.atualizado_em)}`;
}

function renderizarBarraCiclo() {
  const barra = $("barra-ciclo");
  if (!barra) return;
  const meta = estado.meta?.atualizado_em ? new Date(estado.meta.atualizado_em) : null;
  if (!meta) {
    barra.style.width = "100%";
    return;
  }
  const decorrido = (Date.now() - meta.getTime()) / 1000;
  const ciclo = CICLO_MINUTOS * 60;
  const pct = Math.min(100, Math.max(0, (decorrido / ciclo) * 100));
  barra.style.width = `${pct}%`;
}

function renderizarKPIs() {
  const est = estado.noticias?.estatisticas ?? {};
  const total = estado.noticias?.itens?.length ?? 0;
  const climaCidades = estado.clima?.cidades ?? [];
  const comAlerta = climaCidades.filter((c) => c.alerta).length;

  $("kpi-total").textContent = total;
  $("kpi-criticas").textContent = est.critico ?? 0;
  $("kpi-eixos").textContent = estado.rotas?.eixos?.length ?? "–";
  $("kpi-rotas").textContent = estado.rotas?.rotas?.length ?? "–";
  $("kpi-clima").textContent = comAlerta;
}

function renderizarAlertaCritico() {
  const faixa = $("alerta-critico");
  const criticas = (estado.noticias?.itens ?? []).filter((i) => i.severidade === "critico");
  const alertasClima = (estado.clima?.cidades ?? []).filter((c) => c.alerta).length;
  if (criticas.length === 0 && alertasClima === 0) {
    faixa.classList.add("hidden");
    return;
  }
  faixa.classList.remove("hidden");
  const partes = [];
  if (criticas.length) {
    partes.push(
      `${criticas.length} ocorrência${criticas.length > 1 ? "s" : ""} crítica${
        criticas.length > 1 ? "s" : ""
      } nas últimas notícias — revise o feed antes de planejar a viagem.`
    );
  }
  if (alertasClima) {
    partes.push(
      `${alertasClima} cidade${alertasClima > 1 ? "s" : ""} com alerta de clima nas rotas.`
    );
  }
  $("alerta-critico-texto").textContent = partes.join(" ");
}

function renderizarFeed() {
  const feed = $("feed");
  if (!estado.noticias) {
    feed.innerHTML = `<div class="sem-resultado">Aguardando a primeira coleta do robô de notícias.<br>
      Rode o workflow <b>“Atualizar dados das rotas”</b> (aba Actions do GitHub)
      ou execute <b>python scripts/update_all.py</b> no terminal.</div>`;
    return;
  }
  renderizarChipEixo();
  const itens = (estado.noticias.itens ?? []).filter(
    (i) =>
      (estado.filtro === "todos" || i.severidade === estado.filtro) &&
      (!estado.eixoFiltro || (i.eixos ?? []).includes(estado.eixoFiltro))
  );
  if (!itens.length) {
    const alvo = estado.eixoFiltro ? ` na ${escapar(estado.eixoFiltro)}` : "";
    feed.innerHTML = `<div class="sem-resultado">Nenhuma ocorrência${alvo} para este filtro.</div>`;
    return;
  }
  feed.innerHTML = itens
    .map((i, indice) => {
      const eixos = (i.eixos ?? [])
        .map((e) => `<span class="chip-eixo">${escapar(e)}</span>`)
        .join("");
      const eixoPrincipal = i.eixos?.[0] ?? "";
      const mapaUrl =
        "https://www.google.com/maps/search/" +
        encodeURIComponent(`${eixoPrincipal} rodovia`);
      return `
      <article class="item-noticia sev-${escapar(i.severidade)}">
        <span class="selotipo sev-${escapar(i.severidade)}">${textoSeveridade(i.severidade)}</span>
        <div class="item-corpo">
          <button type="button" class="item-titulo" data-expandir="${indice}">${escapar(i.titulo)}</button>
          ${i.resumo ? `<p class="item-resumo">${escapar(i.resumo)}</p>` : ""}
          <div class="item-meta">
            <span>📰 ${escapar(i.fonte)}</span>
            <span>🕐 ${tempoRelativo(i.publicado_em)}</span>
            ${eixos}
          </div>
          <div class="item-detalhe hidden" data-detalhe="${indice}">
            ${i.resumo ? `<p class="detalhe-resumo">${escapar(i.resumo)}</p>` : ""}
            <div class="detalhe-info">
              <span>🛣️ <b>Eixo:</b> ${escapar(eixoPrincipal || "abrangência geral")}</span>
              <span>🏷️ <b>Severidade:</b> ${textoSeveridade(i.severidade)}</span>
              <span>🏛️ <b>Fonte:</b> ${escapar(i.fonte)}</span>
              <span>📅 <b>Publicado:</b> ${dataCurta(i.publicado_em)}</span>
            </div>
            <div class="detalhe-botoes">
              <a class="btn-detalhe btn-fonte" href="${escapar(i.link)}" target="_blank" rel="noopener">Ver notícia completa ↗</a>
              ${eixoPrincipal ? `<a class="btn-detalhe btn-mapa-detalhe" href="${escapar(mapaUrl)}" target="_blank" rel="noopener">📍 Ver ${escapar(eixoPrincipal)} no mapa</a>` : ""}
            </div>
          </div>
        </div>
      </article>`;
    })
    .join("");

  // clique no título abre/fecha o painel de detalhes da notícia
  feed.querySelectorAll("[data-expandir]").forEach((botao) => {
    botao.addEventListener("click", () => {
      const alvo = feed.querySelector(`[data-detalhe="${botao.dataset.expandir}"]`);
      alvo?.classList.toggle("hidden");
      botao.classList.toggle("aberto");
    });
  });
}

function renderizarChipEixo() {
  const caixa = $("filtro-eixo-ativo");
  if (!caixa) return;
  if (!estado.eixoFiltro) {
    caixa.innerHTML = "";
    caixa.hidden = true;
    return;
  }
  caixa.hidden = false;
  caixa.innerHTML = `<span class="chip-filtro-eixo">
      Mostrando só <b>${escapar(estado.eixoFiltro)}</b>
      <button type="button" class="chip-fechar" id="limpar-eixo" title="Ver todas as rodovias">✕</button>
    </span>`;
  $("limpar-eixo").addEventListener("click", () => selecionarEixo(null));
}

function selecionarEixo(id) {
  estado.eixoFiltro = estado.eixoFiltro === id ? null : id;
  renderizarFeed();
  renderizarEixos();
  if (estado.eixoFiltro) {
    document.getElementById("feed")
      ?.closest(".painel")
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

function renderizarClima() {
  const lista = $("clima-lista");
  const cidades = estado.clima?.cidades ?? [];
  if (!cidades.length) {
    lista.innerHTML = `<div class="sem-resultado">Sem dados de clima ainda — aguardando a primeira coleta do robô.</div>`;
    return;
  }
  // cidades com alerta primeiro
  const ordenadas = [...cidades].sort(
    (a, b) => (b.alerta ? 1 : 0) - (a.alerta ? 1 : 0) || a.cidade.localeCompare(b.cidade)
  );
  lista.innerHTML = ordenadas
    .map((c) => {
      const vento = c.vento_kmh != null ? `${Math.round(c.vento_kmh)} km/h` : "–";
      const chuva = c.prob_chuva != null ? `${c.prob_chuva}%` : "–";
      return `
      <div class="clima-item ${c.alerta ? "com-alerta" : ""}">
        <span class="clima-icone">${c.icone || "🌡️"}</span>
        <div>
          <div class="clima-cidade">${escapar(c.cidade)}/${escapar(c.uf)}</div>
          <div class="clima-detalhe">${escapar(c.condicao)} · vento ${vento} · chuva ${chuva}</div>
        </div>
        <div class="clima-temp">${c.temp != null ? Math.round(c.temp) + "°" : "–"}</div>
        ${c.alerta ? `<div class="clima-alerta">⚠ ${escapar(c.alerta)}</div>` : ""}
      </div>`;
    })
    .join("");
}

function renderizarEixos() {
  const grade = $("eixos-grade");
  const eixos = estado.rotas?.eixos ?? [];
  const itens = estado.noticias?.itens ?? [];
  grade.innerHTML = eixos
    .map((e) => {
      const relacionados = itens.filter((i) => (i.eixos ?? []).includes(e.id));
      const criticos = relacionados.filter((i) => i.severidade === "critico").length;
      const altos = relacionados.filter((i) => i.severidade === "alto").length;
      let classe = "";
      let texto = `${relacionados.length} notícia${relacionados.length === 1 ? "" : "s"}`;
      if (criticos) {
        classe = "tem-critico";
        texto += ` · ${criticos} crítica${criticos > 1 ? "s" : ""}`;
      } else if (altos) {
        classe = "tem-alto";
        texto += ` · ${altos} alta${altos > 1 ? "s" : ""}`;
      }
      const operadores = (e.operadores ?? [])
        .map((o) => `<span class="chip-eixo borda-neutra">${escapar(o)}</span>`)
        .join("");
      const ativo = estado.eixoFiltro === e.id ? " ativo" : "";
      return `
      <div class="eixo-card${ativo}" data-eixo="${escapar(e.id)}" role="button" tabindex="0"
           title="Clique para ver só as ocorrências da ${escapar(e.nome)}">
        <div class="eixo-nome">${escapar(e.nome)}</div>
        <p class="eixo-desc">${escapar(e.descricao)}</p>
        <div class="eixo-operadores">${operadores}</div>
        <div class="eixo-rodape">
          <span class="eixo-contagem ${classe}">${texto}</span>
          <span>${criticos || altos ? "🔴 atenção" : "🟢 normal"}</span>
        </div>
        <div class="eixo-acao">${ativo ? "✕ limpar filtro" : "ver ocorrências ↑"}</div>
      </div>`;
    })
    .join("");
}

/* ------------------------- mapa das rotas (Leaflet) ------------------------- */

let mapaRotas = null;

function renderizarMapaRotas() {
  const secao = $("mapa-rotas-secao");
  const area = $("mapa-rotas");
  if (!secao || !area) return;
  const rotasGeo = estado.rotasGeo?.rotas ?? [];
  if (typeof L === "undefined" || !rotasGeo.length) {
    // sem biblioteca do mapa (sem internet) ou sem o data/rotas-geo.json ainda
    secao.hidden = true;
    return;
  }
  secao.hidden = false;
  const contagem = $("mapa-rotas-contagem");
  if (contagem) {
    contagem.textContent =
      `${rotasGeo.length} rotas no traçado das estradas · clique numa rota para ver detalhes`;
  }
  if (mapaRotas) return; // já desenhado — o conteúdo das rotas é estático

  mapaRotas = L.map(area, { scrollWheelZoom: false });
  L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png", {
    subdomains: "abcd",
    maxZoom: 18,
    attribution: "&copy; OpenStreetMap &copy; CARTO",
  }).addTo(mapaRotas);

  const camadas = [];
  rotasGeo.forEach((r) => {
    const linha = L.polyline(r.coords, {
      color: "#F6CC00",
      weight: 4,
      opacity: 0.9,
    }).addTo(mapaRotas);
    linha.bindTooltip(r.nome, { sticky: true, direction: "top" });
    const mapaUrl =
      "https://www.google.com/maps/dir/?api=1&origin=" +
      encodeURIComponent(r.origem) +
      "&destination=" +
      encodeURIComponent(r.destino);
    const eixos = (r.eixos ?? [])
      .map((e) => `<span class="chip-eixo">${escapar(e)}</span>`)
      .join("");
    linha.bindPopup(`
      <div class="popup-rota">
        <div class="popup-nome">${escapar(r.nome)}</div>
        <div class="popup-trajeto"><b>${escapar(r.origem)}</b> → <b>${escapar(r.destino)}</b></div>
        <div class="rota-chips">
          ${r.corredor ? `<span class="chip-corredor">${escapar(r.corredor)}</span>` : ""}
          ${eixos}
        </div>
        <a class="btn-mapa" href="${escapar(mapaUrl)}" target="_blank" rel="noopener">📍 Abrir rota</a>
      </div>`);
    linha.on("mouseover", () => linha.setStyle({ weight: 6, opacity: 1 }));
    linha.on("mouseout", () => linha.setStyle({ weight: 4, opacity: 0.9 }));
    camadas.push(linha);
  });
  mapaRotas.fitBounds(L.featureGroup(camadas).getBounds().pad(0.08));
}

function renderizarRotas() {
  const lista = $("rotas-lista");
  const rotas = estado.rotas?.rotas ?? [];
  const termo = estado.busca.trim().toLowerCase();
  const filtradas = rotas.filter((r) => {
    if (!termo) return true;
    const alvo = `${r.nome} ${r.origem} ${r.destino} ${r.corredor ?? ""} ${(r.eixos ?? []).join(" ")}`.toLowerCase();
    return alvo.includes(termo);
  });
  if (!filtradas.length) {
    lista.innerHTML = `<div class="sem-resultado">Nenhuma rota encontrada para “${escapar(estado.busca)}”.</div>`;
    return;
  }
  lista.innerHTML = filtradas
    .map((r) => {
      const mapaUrl =
        "https://www.google.com/maps/dir/?api=1&origin=" +
        encodeURIComponent(r.origem) +
        "&destination=" +
        encodeURIComponent(r.destino);
      const eixos = (r.eixos ?? [])
        .map((e) => `<span class="chip-eixo">${escapar(e)}</span>`)
        .join("");
      return `
      <div class="rota-item">
        <div>
          <div class="rota-nome">${escapar(r.nome)}</div>
          <div class="rota-trajeto"><b>${escapar(r.origem)}</b> → <b>${escapar(r.destino)}</b></div>
          <div class="rota-chips">
            ${r.corredor ? `<span class="chip-corredor">${escapar(r.corredor)}</span>` : ""}
            ${eixos}
          </div>
        </div>
        <a class="btn-mapa" href="${escapar(mapaUrl)}" target="_blank" rel="noopener">📍 Abrir rota</a>
      </div>`;
    })
    .join("");
}

function montarEmbedMyMaps(url) {
  // se já for link de incorporação, usa do jeito que veio
  if (url.includes("embed") && url.includes("mid=")) return url;
  // senão, converte o link compartilhado no formato embutível
  const m = url.match(/mid=([\w-]+)/);
  return m ? `https://www.google.com/maps/d/embed?mid=${m[1]}` : url;
}

function renderizarMapas() {
  const secao = $("mapas");
  const area = $("my-maps-area");
  if (!secao || !area) return;
  const url = (estado.rotas?.my_maps ?? "").trim();
  if (!url) {
    secao.hidden = true;
    return;
  }
  secao.hidden = false;
  const embed = montarEmbedMyMaps(url);
  area.innerHTML = `
    <div class="my-maps-botoes">
      <a class="btn-mapa" href="${escapar(url)}" target="_blank" rel="noopener">🗺️ Abrir no Google My Maps</a>
    </div>
    <div class="my-maps-frame">
      <iframe src="${escapar(embed)}" loading="lazy" allowfullscreen
        title="Paradas e apoio da frota — Google My Maps"></iframe>
    </div>`;
}

function renderizarFontes() {
  const grade = $("fontes-grade");
  const fontes = estado.rotas?.fontes ?? [];
  grade.innerHTML = fontes
    .map(
      (f) => `
    <div class="fonte-card">
      <span class="fonte-tipo">${escapar(f.tipo)}</span>
      <span class="fonte-nome">${escapar(f.nome)}</span>
      <span class="fonte-jurisdicao">${escapar(f.jurisdicao)}</span>
      <a class="fonte-link" href="${escapar(f.url)}" target="_blank" rel="noopener">Acessar canal oficial →</a>
    </div>`
    )
    .join("");
}

function renderizarRodape() {
  const contatos = estado.rotas?.contatos;
  if (!contatos) return;
  $("rodape-endereco").textContent = contatos.endereco ?? "";
  $("rodape-contatos").innerHTML = (contatos.empresa ?? [])
    .map(
      (c) => `
    <div class="contato-linha">
      <b>${escapar(c.nome)}</b>
      <a href="tel:${escapar(c.numero.replace(/\D/g, ""))}">${escapar(c.numero)}</a>
    </div>`
    )
    .join("");
  $("rodape-redes").innerHTML = `
    <a href="${escapar(contatos.site)}" target="_blank" rel="noopener">viadupla.com</a>
    <a href="${escapar(contatos.instagram)}" target="_blank" rel="noopener">Instagram</a>
    <a href="${escapar(contatos.linkedin)}" target="_blank" rel="noopener">LinkedIn</a>`;
  $("ano").textContent = new Date().getFullYear();
}

/* ------------------------- eventos ------------------------- */

$("filtros-severidade").addEventListener("click", (evento) => {
  const botao = evento.target.closest(".filtro");
  if (!botao) return;
  document.querySelectorAll(".filtro").forEach((b) => b.classList.remove("ativo"));
  botao.classList.add("ativo");
  estado.filtro = botao.dataset.filtro;
  renderizarFeed();
});

$("eixos-grade").addEventListener("click", (evento) => {
  const card = evento.target.closest(".eixo-card");
  if (card) selecionarEixo(card.dataset.eixo);
});
$("eixos-grade").addEventListener("keydown", (evento) => {
  if (evento.key !== "Enter" && evento.key !== " ") return;
  const card = evento.target.closest(".eixo-card");
  if (card) { evento.preventDefault(); selecionarEixo(card.dataset.eixo); }
});

$("busca-rota").addEventListener("input", (evento) => {
  estado.busca = evento.target.value;
  renderizarRotas();
});

$("btn-recarregar").addEventListener("click", () => {
  const botao = $("btn-recarregar");
  botao.disabled = true;
  botao.textContent = "⟳ atualizando…";
  carregarTudo().finally(() => {
    botao.disabled = false;
    botao.textContent = "⟳ Atualizar";
  });
});

/* ------------------------- ciclo de vida ------------------------- */

carregarTudo();
setInterval(carregarTudo, RELOAD_MS);
setInterval(renderizarBarraCiclo, 1000);

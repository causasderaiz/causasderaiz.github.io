/**
 * mapa.js
 *
 * Lógica do mapa interativo (Leaflet), lista e painel de detalhe. Adaptado
 * do JavaScript original do index.html, mas agora lê os dados injetados
 * pelo build (window.CAUSAS_DATA / FICHAS_URL / TAXONOMIAS / UI / IDIOMA)
 * em vez de carregar dados.js/fichas.js como <script> separados. A filtragem
 * continua toda no browser, tal como no site original.
 */
(function () {
  "use strict";
  var LUTAS = window.CAUSAS_DATA || [];
  // Mapa incorporado (?embed=1, BRAVA): o clique num ponto abre a ficha no causasderaiz.org, num separador novo (Sílvia, 30 dez. 2026).
  var EMBED = document.documentElement.classList.contains("embed");
  function irPara(u) { window.open(u + (window.IDIOMA === "en" ? "-en" : "") + ".html", "_blank", "noopener"); }
  // As fichas (texto, fontes) vêm à parte, de /fichas-mapa.json, depois de a página abrir:
  // dentro da página eram 830 KB que prendiam o telemóvel ao carregar (Core Web Vitals, INP; 20 nov. 2026).
  var FICHAS = window.FICHAS_DATA || null;
  var fichasPedido = null;
  function carregarFichas() {
    if (FICHAS) return Promise.resolve(FICHAS);
    if (!fichasPedido) {
      fichasPedido = fetch(window.FICHAS_URL || "/fichas-mapa.json")
        .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
        .then(function (d) {
          FICHAS = d;
          PESQ = null; // o índice passa a incluir o texto das fichas
          if (st.q) pesquisar(st.q);
          return d;
        })
        .catch(function () { fichasPedido = null; return {}; });
    }
    return fichasPedido;
  }
  var TAX = window.TAXONOMIAS;
  var UI = window.UI;
  var IDIOMA = window.IDIOMA || "pt";

  var ESTICON = { ativo: "⚡", consulta: "🗳", tribunal: "⚖", vitoria: "✓", acompanhamento: "◐", latente: "◌", vigilancia: "🚩" };
  var ESTLBL = TAX.estados[IDIOMA];
  var CATLBL = TAX.categorias[IDIOMA];
  // categoria principal ou uma das secundárias (cat2 é uma lista)
  function temCat(c, k) { return c.cat === k || (c.cat2 || []).indexOf(k) !== -1; }
  var st = { q: "", reg: "", est: "todas", cats: new Set(), ord: "prazo", sel: null, desc: false, porNum: false, aba: "conflitos" };
  // pesquisa (#q): ver pesquisa-mapa.js e src/_data/sinonimos.json
  // o índice da pesquisa só se constrói quando alguém escreve (não pesa no arranque)
  var PESQ = null;
  function indicePesquisa() {
    if (!PESQ && window.PesquisaMapa) PESQ = window.PesquisaMapa.criarIndice(LUTAS, FICHAS || {}, window.SINONIMOS || []);
    return PESQ;
  }
  var resPesq = null;
  function escHtml(s) { return String(s).replace(/[&<>"]/g, function (ch) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]; }); }
  // Pesquisa pelo número da ficha (Sílvia, 17 dez. 2026): "74", "nº 74", "#74" ou "conflito 74"
  // mostram só esse conflito e abrem a ficha (os posts do Facebook dão o número em vez do link).
  var tNum = null;
  function pesquisar(q) {
    st.q = q;
    clearTimeout(tNum);
    var m = /^\s*(?:conflit[oa]s?\s*|n\.?\s*[ºo°]?\s*)?#?\s*0*(\d{1,4})\s*$/i.exec(q);
    // Número sozinho: aparece só essa ficha, mais nada (sem PIN nem projetos futuros).
    st.porNum = !!m;
    if (m) {
      var porN = LUTAS.find(function (c) { return c.num === Number(m[1]); });
      resPesq = { ids: {}, total: porN ? 1 : 0, sugestoes: [] };
      if (porN) resPesq.ids[porN.id] = true;
      render();
      if (porN) tNum = setTimeout(function () { openCausa(porN.id); }, 700);
      return;
    }
    var P = q.trim() ? indicePesquisa() : null;
    resPesq = P ? P.procurar(q) : null;
    render();
  }
  var $ = function (s) { return document.querySelector(s); };

  function dfmt(iso) {
    var p = iso.split("-");
    return p[2] + "/" + p[1] + "/" + p[0];
  }

  function imgTagAttrs(c) {
    if (!c.imagem) return { src: "/img-static/img-placeholder.svg", srcset: "" };
    var srcset = Object.keys(c.imagem.jpeg)
      .map(function (w) { return c.imagem.jpeg[w] + " " + w + "w"; })
      .join(", ");
    return { src: c.imagem.fallback, srcset: srcset };
  }

  function acaoTipo(c) {
    if (!c.pet) return "";
    var l = (c.petLabel || "").toLowerCase();
    if (l.indexOf("participa") !== -1 || l.indexOf("consulta") !== -1 || l.indexOf("consultation") !== -1 || l.indexOf("take part") !== -1) return "consulta";
    if (l.indexOf("member") !== -1 || l.indexOf("socio") !== -1 || l.indexOf("sócio") !== -1 || l.indexOf("support") !== -1) return "apoio";
    return "peticao";
  }
  function estadoBadge(c) {
    if (c.est === "ativo") {
      return c.pet
        ? { k: "ativo", i: "⚡", l: UI.estados.peticaoAtiva }
        : { k: "situacao", i: "⚡", l: UI.estados.situacaoAtiva };
    }
    return { k: c.est, i: ESTICON[c.est] || "", l: ESTLBL[c.est] || c.est };
  }

  // ---------- filtros (searchbar) ----------
  $("#reg").insertAdjacentHTML(
    "beforeend",
    TAX.regioes.ordem.map(function (slug) { return '<option value="' + slug + '">' + TAX.regioes.labels[slug][IDIOMA] + "</option>"; }).join("")
  );
  // os botões vêm no HTML (filtros-chips.njk); só se gera aqui se faltarem
  if (!$("#estado").querySelector("button")) {
    $("#estado").innerHTML =
      '<button data-est="todas" aria-pressed="true">' + UI.estados.todas + "</button>" +
      [
        ["peticao", UI.estados.peticao],
        ["consulta", UI.estados.consulta],
        ["tribunal", UI.estados.tribunal],
        ["vitoria", UI.estados.vitoria],
        ["situacao", UI.estados.situacao],
        ["acompanhamento", UI.estados.acompanhamento],
        ["latente", UI.estados.latente],
      ]
        .map(function (kl) { return '<button data-est="' + kl[0] + '" aria-pressed="false">' + kl[1] + "</button>"; })
        .join("");
    $("#estado").insertAdjacentHTML(
      "beforebegin",
      TAX.categorias.ordem
        .map(function (k) {
          var n = LUTAS.filter(function (c) { return temCat(c, k); }).length;
          return '<button class="chip' + (n ? "" : " chip--vazio") + '" data-cat="' + k + '" aria-pressed="false">' + CATLBL[k] + " <i>" + n + "</i></button>";
        })
        .join("")
    );
    // chip dos PIN logo a seguir ao dos data centers, no mesmo estilo (sublinhado castanho)
    var chipDc = $("#chips").querySelector('.chip[data-cat="datacenter"]');
    var chipPinHtml = '<button class="chip chip--pin" data-pin="1" aria-pressed="false">' + (IDIOMA === "en" ? "PIN projects" : "Projetos PIN") + " <i>" + ((window.PINS_DATA || { lista: [] }).lista.length) + "</i></button>";
    if (chipDc) chipDc.insertAdjacentHTML("afterend", chipPinHtml); else $("#estado").insertAdjacentHTML("beforebegin", chipPinHtml);
  }
  $("#estado").querySelectorAll("button").forEach(function (b) {
    b.onclick = function () {
      st.est = b.dataset.est;
      $("#estado").querySelectorAll("button").forEach(function (x) { x.setAttribute("aria-pressed", x === b); });
      render();
    };
  });
  $("#chips").querySelectorAll(".chip[data-pin]").forEach(function (b) {
    b.onclick = function () {
      st.soPins = !st.soPins;
      b.setAttribute("aria-pressed", String(st.soPins));
      if (st.soPins && typeof camadaPins !== "undefined" && !map.hasLayer(camadaPins)) { camadaPins.addTo(map); }
      render();
    };
  });
  $("#chips").querySelectorAll(".chip[data-cat]").forEach(function (b) {
    b.onclick = function () {
      var k = b.dataset.cat;
      st.cats.has(k) ? st.cats.delete(k) : st.cats.add(k);
      b.setAttribute("aria-pressed", st.cats.has(k));
      render();
    };
  });
  $("#q").oninput = function (ev) { pesquisar(ev.target.value); };
  $("#q").addEventListener("focus", carregarFichas);
  $("#reg").onchange = function (ev) { st.reg = ev.target.value; render(); };
  $("#ord").onchange = function (ev) { st.ord = ev.target.value; st.porNum = false; render(); };
  // Cada separador com a sua ordem (Sílvia, 2 dez. 2026: "cada um com o seu scroll ascendente e descendente")
  $("#dir").onclick = function () { if (st.aba === "futuros") st.descFut = !st.descFut; else { st.desc = !st.desc; st.porNum = true; } render(); };
  $("#go").onclick = function () { window.scrollTo({ top: $("#mapa").offsetTop - 64, behavior: "smooth" }); };
  $("#reset").onclick = function () {
    st.q = ""; resPesq = null; st.reg = ""; st.est = "todas"; st.cats.clear(); st.ord = "prazo"; st.desc = false; st.descFut = false; st.porNum = false;
    $("#q").value = ""; $("#reg").value = ""; $("#ord").value = "prazo";
    st.soPins = false;
    $("#chips").querySelectorAll(".chip").forEach(function (b) { b.setAttribute("aria-pressed", "false"); });
    $("#estado").querySelectorAll("button").forEach(function (b, i) { b.setAttribute("aria-pressed", i === 0); });
    render();
  };

  // ---------- mapa Leaflet ----------
  var map = L.map("map", { scrollWheelZoom: true, zoomControl: false, zoomSnap: 0.25, zoomDelta: 0.5 }).setView([39.5, -8.2], 6);
  L.control.zoom({ position: "topright" }).addTo(map);
  var osm = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: "© OpenStreetMap contributors" });

  // compara links ignorando http/https, www, barra final, âncoras e parâmetros de rastreio
  var normUrl = function (u) { return String(u || "").trim().replace(/^https?:\/\/(www\.)?/i, "").replace(/#.*$/, "").replace(/[?&](utm_[a-z]+|fbclid|t)=[^&]*/gi, "").replace(/\?$/, "").replace(/\/+$/, "").toLowerCase(); };
  var googleEarthUrl = function (c) { return c.ll ? "https://earth.google.com/web/@" + c.ll[0] + "," + c.ll[1] + ",0a,900d,0y,0h,0t,0r" : ""; };
  function googleEarthAreaUrl() {
    var ct = map.getCenter(), z = map.getZoom();
    var groundRes = (156543.03392 * Math.cos((ct.lat * Math.PI) / 180)) / Math.pow(2, z);
    var dist = Math.max(300, Math.round(groundRes * map.getSize().y));
    return "https://earth.google.com/web/@" + ct.lat.toFixed(6) + "," + ct.lng.toFixed(6) + ",0a," + dist + "d,0y,0h,0t,0r";
  }
  var markers = {};
  var camadaPontos = map; // cada ponto com o seu número, sem agrupar (decisão da Sílvia, 7 out. 2026)
  var icone = function (c, i) {
    var isDatacenter = temCat(c, "datacenter");
    return L.divIcon({
      className: "", iconSize: [34, 34], iconAnchor: [17, 17],
      html: '<span class="pin ' + estadoBadge(c).k + (c.prazo ? " prazo" : "") + (isDatacenter ? " datacenter" : "") + (c.redFlag || c.est === "vigilancia" ? " redflag" : "") + '">' + String(c.num || i + 1).padStart(2, "0") + "</span>",
    });
  };
  var VISTAS = {};
  VISTAS[UI.busca.todoPais] = [[36.5, -9.6], [42.2, -6.1]];
  TAX.regioes.ordem.forEach(function (slug) {
    var bboxes = {
      norte: [[40.8, -8.9], [42.2, -6.6]], centro: [[39.3, -9.1], [41.0, -6.9]],
      "lisboa-vale-tejo": [[38.3, -9.6], [39.7, -8.3]], alentejo: [[37.4, -9.0], [38.8, -7.0]],
      algarve: [[36.9, -9.0], [37.6, -7.4]], madeira: [[32.6, -17.3], [32.9, -16.6]],
      acores: [[36.9, -31.3], [39.8, -25.0]], nacional: [[36.5, -9.6], [42.2, -6.1]],
    };
    if (bboxes[slug]) VISTAS[TAX.regioes.labels[slug][IDIOMA]] = bboxes[slug];
  });
  LUTAS.forEach(function (c, i) {
    if (!c.ll) return;
    var m = L.marker(c.ll, { icon: icone(c, i), title: c.t, riseOnHover: true }).addTo(camadaPontos);
    m.bindTooltip("<b>" + c.t + "</b><br>" + c.loc + "<br><i>" + c.status + "</i>", { direction: "top", offset: [0, -18] });
    m.on("click", function () { if (EMBED) return irPara("/" + c.id); openCausa(c.id); });
    markers[c.id] = m;
  });


  var SATELITE_MIN_ZOOM = 4; // permite afastar até ver Madeira e Açores
  var satelite = L.tileLayer("https://services.arcgisonline.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
    minZoom: 3, maxZoom: 19,
    attribution: "© Esri, Maxar, Earthstar Geographics",
  }).addTo(map);
  // O mapa não sai da Península Ibérica, Madeira e Açores (Sílvia, 2 dez. 2026: "o mapa não anda pelo mundo")
  var LIMITES = L.latLngBounds([29.8, -32.5], [44.6, 4.6]);
  // no telemóvel (ecrã estreito e alto) o mínimo é a Península; as ilhas ficam a um arrasto ou em "Regiões"
  var PENINSULA = L.latLngBounds([35.8, -10.2], [43.9, 3.4]);
  function zoomMinimo() { if (!map.getSize().x) return 4; return Math.max(3, Math.floor(map.getBoundsZoom(map.getSize().x < 700 ? PENINSULA : LIMITES, false) * 4) / 4); }
  SATELITE_MIN_ZOOM = zoomMinimo();
  map.setMaxBounds(LIMITES.pad(0.05));
  map.options.maxBoundsViscosity = 1;
  map.setMinZoom(SATELITE_MIN_ZOOM);
  window.addEventListener("resize", function () { SATELITE_MIN_ZOOM = zoomMinimo(); map.setMinZoom(SATELITE_MIN_ZOOM); });
  // Ortofotos oficiais da DGT (WMS geo.dgterritorio.gov.pt, CC BY 4.0), Portugal continental (Sílvia, 20 nov. 2026).
  // Crédito obrigatório pela licença: "Informação geográfica cedida pela Direção-Geral do Território".
  // Por baixo fica o satélite Esri (ilhas e fora do continente). Se a DGT não responder, volta sozinho ao satélite.
  var ORTOS = [
    ["2025", "ortos2025", "Ortos2025-RGB"],
    ["2023", "ortosat2023", "ortoSat2023-CorVerdadeira", ["satélite", "satellite"]],
    ["2021", "ortos2021", "Ortos2021-RGB", ["só Norte", "north only"]],
    ["2018", "ortos2018", "Ortos2018-RGB"],
    ["2015", "ortos2015", "Ortos2015-RGB"],
    ["2012", "ortos2012", "Ortos2012-RGB"],
    ["2010", "ortos2010", "Ortos2010-RGB"]
  ];
  var ORTO_CREDITO = 'Ortofotos <a href="https://www.dgterritorio.gov.pt/" target="_blank" rel="noopener">DGT</a> {ano}: Informação geográfica cedida pela Direção-Geral do Território (<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>)';
  var orto = null, ortoAno = 0, ortoAnel = null;
  // Mosaicos dentro do continente em JPEG (leves); na costa e na fronteira em PNG transparente, para não tapar o mar e Espanha a branco.
  // Contorno: CAOP 2025, 400 m para dentro (src/img-static/orto/continente.json).
  function dentroAnel(lat, lng) {
    var a = ortoAnel, d = false;
    for (var i = 0, j = a.length - 1; i < a.length; j = i++) {
      if ((a[i][1] > lat) !== (a[j][1] > lat) && lng < (a[j][0] - a[i][0]) * (lat - a[i][1]) / (a[j][1] - a[i][1]) + a[i][0]) d = !d;
    }
    return d;
  }
  var OrtoWMS = L.TileLayer.WMS.extend({
    getTileUrl: function (coords) {
      var u = L.TileLayer.WMS.prototype.getTileUrl.call(this, coords), b = this._tileCoordsToBounds(coords);
      var dentro = ortoAnel && [b.getNorthWest(), b.getNorthEast(), b.getSouthWest(), b.getSouthEast(), b.getCenter()].every(function (p) { return dentroAnel(p.lat, p.lng); });
      return dentro ? u : u.replace(/format=image%2Fjpeg/i, "format=image%2Fpng").replace(/transparent=false/i, "transparent=true");
    }
  });
  function ortoMostrar(i) {
    function por() {
      if (orto && map.hasLayer(orto)) map.removeLayer(orto);
      if ($("#camadas").querySelector('[data-camada="orto"]').getAttribute("aria-pressed") !== "true") return;
      orto = ortoCamada(i); orto.addTo(map);
    }
    if (ortoAnel) return por();
    fetch("/img-static/orto/continente.json").then(function (r) { return r.json(); }).then(function (j) { ortoAnel = j.anel; }).catch(function () {}).then(por);
  }
  function ortoCamada(i) {
    var o = ORTOS[i];
    var l = new OrtoWMS("https://geo.dgterritorio.gov.pt/wms/" + o[1] + "?", {
      layers: o[2], styles: "", format: "image/jpeg", transparent: false, version: "1.3.0",
      bounds: L.latLngBounds([36.9, -9.6], [42.2, -6.1]), minZoom: 6, maxZoom: 20,
      updateWhenIdle: true, keepBuffer: 1, attribution: ORTO_CREDITO.replace("{ano}", o[0])
    });
    var ok = 0, erros = 0;
    l.on("tileload", function () { ok++; });
    l.on("tileerror", function () { erros++; if (!ok && erros >= 4) ortoFalhou(l); });
    setTimeout(function () { if (map.hasLayer(l) && !ok && map.getZoom() >= 6 && map.getBounds().intersects(l.options.bounds)) ortoFalhou(l); }, 10000);
    return l;
  }
  function ortoFalhou(l) {
    if (l !== orto || !map.hasLayer(l)) return;
    var b = $("#camadas").querySelector('[data-camada="satelite"]');
    if (b) b.click();
  }
  $("#jumps").innerHTML =
    '<button class="jump regioes-toggle" type="button" aria-expanded="false">' + (IDIOMA === "en" ? "Regions" : "Regiões") + ' ▾</button>' +
    '<span class="regioes-lista">' + Object.keys(VISTAS).map(function (k) { return '<button class="jump" data-k="' + k + '">' + k + "</button>"; }).join("") + "</span>" +
    '<span class="camadas" id="camadas" role="group" aria-label="Estilo do mapa"><button type="button" data-camada="mapa" aria-pressed="false">Mapa</button><button type="button" data-camada="satelite" aria-pressed="true">Satélite</button><button type="button" data-camada="orto" aria-pressed="false">' + (IDIOMA === "en" ? "Orthophoto" : "Ortofoto") + '</button><select class="orto-ano" id="ortoAno" aria-label="' + (IDIOMA === "en" ? "Orthophoto year" : "Ano da ortofoto") + '" hidden>' + ORTOS.map(function (o, i) { return '<option value="' + i + '">' + o[0] + (o[3] ? " (" + o[3][IDIOMA === "en" ? 1 : 0] + ")" : "") + "</option>"; }).join("") + '</select></span>' +
    // Zonas de aceleração de renováveis aprovadas (RCM 172-A/2026), camadas opcionais (Sílvia, 4 e 12 nov. 2026).
    // Só há a imagem oficial da DGT: reprojetada para o mapa, localização aproximada (~0,5 km).
    '<button class="jump zaer-toggle" type="button" aria-expanded="false">' + (IDIOMA === "en" ? "Acceleration zones" : "Zonas de aceleração") + ' ▾</button><span class="zaer-lista">' +
    '<button class="jump jump--zaer" data-zaer="solar" type="button" aria-pressed="false">' + (IDIOMA === "en" ? '<span class="zaer-longo">Acceleration zones: solar</span><span class="zaer-curto">Solar zones</span>' : '<span class="zaer-longo">Zonas de aceleração: solar</span><span class="zaer-curto">Zonas solares</span>') + '</button>' +
    '<button class="jump jump--zaer" data-zaer="eolica" type="button" aria-pressed="false">' + (IDIOMA === "en" ? '<span class="zaer-longo">Acceleration zones: wind</span><span class="zaer-curto">Wind zones</span>' : '<span class="zaer-longo">Zonas de aceleração: eólica</span><span class="zaer-curto">Zonas eólicas</span>') + '</button>' + '</span>';
  $("#jumps").querySelectorAll(".jump[data-k]").forEach(function (b) {
    b.onclick = function () {
      $("#jumps").querySelectorAll(".jump[data-k]").forEach(function (x) { x.setAttribute("aria-pressed", x === b); });
      map.flyToBounds(VISTAS[b.dataset.k], { padding: [36, 36], duration: 0.8 });
    };
  });
  var ZAER_FONTE = IDIOMA === "en"
    ? 'Acceleration zones: <a href="https://ssaigt.dgterritorio.pt/" target="_blank" rel="noopener">official map (RCM 172-A/2026)</a>, approximate location'
    : 'Zonas de aceleração: <a href="https://ssaigt.dgterritorio.pt/" target="_blank" rel="noopener">mapa oficial (RCM 172-A/2026)</a>, localização aproximada';
  // Polígonos vetoriais (lisos em qualquer zoom; contorno visível mesmo com o mapa afastado). Sílvia, 12 nov. 2026.
  var ZAER_COR = { solar: ["#dea550", "#6b430a"], eolica: ["#d58fb8", "#5e2450"] };
  map.createPane("zaer"); map.getPane("zaer").style.zIndex = 450; map.getPane("zaer").style.pointerEvents = "none";
  var zaer = {}, zaerDados = null;
  function zaerCamada(k) {
    if (!zaer[k]) {
      var fc = { type: "FeatureCollection", features: (zaerDados[k] || []).map(function (r) { return { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: r } }; }) };
      // rebordo escuro largo por baixo + traço da cor por cima: zonas pequenas continuam visíveis com o país inteiro no ecrã
      zaer[k] = L.layerGroup([
        L.geoJSON(fc, { pane: "zaer", interactive: false, attribution: ZAER_FONTE, style: { color: ZAER_COR[k][1], weight: 5, opacity: 0.9, lineJoin: "round", fill: false }, smoothFactor: 0 }),
        L.geoJSON(fc, { pane: "zaer", interactive: false, style: { color: ZAER_COR[k][0], weight: 2.5, opacity: 1, lineJoin: "round", fillColor: ZAER_COR[k][0], fillOpacity: 0.9 }, smoothFactor: 0 })
      ]);
    }
    return zaer[k];
  }
  $("#jumps").querySelectorAll("button[data-zaer]").forEach(function (b) {
    b.addEventListener("click", function () {
      var liga = b.getAttribute("aria-pressed") !== "true";
      b.setAttribute("aria-pressed", liga ? "true" : "false");
      function aplica() { var c = zaerCamada(b.dataset.zaer); if (liga) c.addTo(map); else map.removeLayer(c); }
      if (zaerDados) return aplica();
      fetch("/img-static/zaer/zaer.json?v=1").then(function (r) { return r.json(); }).then(function (d) { zaerDados = d; aplica(); });
    });
  });
  $("#jumps").querySelector(".zaer-toggle").addEventListener("click", function () {
    var ab = $("#jumps").classList.toggle("zaer-aberto");
    this.setAttribute("aria-expanded", ab ? "true" : "false");
  });
  map.on("click", function () { $("#jumps").classList.remove("aberto"); $("#jumps").querySelector(".regioes-toggle").setAttribute("aria-expanded", "false"); });
  $("#jumps").querySelector(".regioes-toggle").addEventListener("click", function () {
    var ab = $("#jumps").classList.toggle("aberto");
    this.setAttribute("aria-expanded", ab ? "true" : "false");
  });
  $("#jumps").querySelectorAll(".regioes-lista .jump").forEach(function (b) {
    b.addEventListener("click", function () { $("#jumps").classList.remove("aberto"); $("#jumps").querySelector(".regioes-toggle").setAttribute("aria-expanded", "false"); });
  });
  $("#camadas").addEventListener("click", function (e) {
    var b = e.target.closest("button[data-camada]");
    if (!b) return;
    var querOrto = b.dataset.camada === "orto";
    var querSatelite = b.dataset.camada === "satelite" || querOrto;
    $("#camadas").querySelectorAll("button").forEach(function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); });
    $("#ortoAno").hidden = !querOrto;
    if (orto && map.hasLayer(orto)) map.removeLayer(orto);
    if (querOrto) {
      ortoMostrar(ortoAno);
      if (map.getZoom() < 7) map.setView([39.6, -8.1], 7);
    }
    if (querSatelite) {
      if (map.getZoom() < SATELITE_MIN_ZOOM) map.setZoom(SATELITE_MIN_ZOOM);
      map.setMinZoom(SATELITE_MIN_ZOOM);
      if (map.hasLayer(osm)) map.removeLayer(osm);
      if (!map.hasLayer(satelite)) satelite.addTo(map);
    } else {
      map.setMinZoom(SATELITE_MIN_ZOOM);
      if (map.hasLayer(satelite)) map.removeLayer(satelite);
      if (!map.hasLayer(osm)) osm.addTo(map);
    }
    document.getElementById("map").classList.toggle("tema-classico", !querSatelite);
    if (!LIMITES.contains(map.getCenter())) map.fitBounds(VISTAS[UI.busca.todoPais], { padding: [28, 28] });
  });
  $("#ortoAno").addEventListener("change", function () {
    ortoAno = +this.value;
    ortoMostrar(ortoAno);
  });
  map.fitBounds(VISTAS[UI.busca.todoPais], { padding: [28, 28] });

  var PESO = { ativo: 0, consulta: 1, tribunal: 2, acompanhamento: 3, latente: 4, vitoria: 5, vigilancia: 6 };
  function match(c) {
    if (st.soPins) return false;
    if (st.est !== "todas") {
      var tp = acaoTipo(c);
      if (st.est === "peticao" && tp !== "peticao") return false;
      if (st.est === "consulta" && tp !== "consulta") return false;
      if (st.est === "tribunal" && c.est !== "tribunal") return false;
      if (st.est === "vitoria" && c.est !== "vitoria") return false;
      if (st.est === "vigilancia" && c.est !== "vigilancia") return false;
      if (st.est === "situacao" && !(c.est === "ativo" && !c.pet)) return false;
      if (st.est === "acompanhamento" && c.est !== "acompanhamento") return false;
      if (st.est === "latente" && c.est !== "latente") return false;
    }
    if (st.reg && c.reg !== st.reg) return false;
    if (st.cats.size && !st.cats.has(c.cat) && !(c.cat2 || []).some(function (k) { return st.cats.has(k); })) return false;
    if (resPesq && resPesq.ids) return !!resPesq.ids[c.id];
    if (st.q && !window.PesquisaMapa) {
      var hay = (c.t + " " + c.loc + " " + c.catLabel + " " + c.cat + " " + c.res + " " + c.regLabel + " " + c.quem.join(" ") + " " + c.status + " " + (c.kw || []).join(" ")).toLowerCase();
      if (hay.indexOf(st.q.toLowerCase()) === -1) return false;
    }
    return true;
  }
  function sorted(list) {
    var s = list.slice();
    // com o filtro de estado em "Todas", a lista vai sempre por número do caso (01, 02, 03…);
    // nos outros filtros vale a ordem escolhida em "Ordenar", como antes
    // seta "01 ↓ / N ↑" (Sílvia, 16 nov. 2026): começar no 01 ou no último; depois de carregada vale em todos os filtros
    // prioridade é agir (Sílvia, 20 nov. 2026): primeiro petições, depois consultas públicas, depois o resto;
    // a seta "01 ↓ / N ↑" continua a ordenar só por número
    function prio(c) { var t = acaoTipo(c); if (t === "peticao" && c.est !== "vitoria") return 0; if (c.est === "consulta" || t === "consulta") return 1; return 2; }
    function porNum(a, b) { return st.desc ? (b.num || 0) - (a.num || 0) : (a.num || 0) - (b.num || 0); }
    if (st.porNum) s.sort(porNum);
    else if (st.est === "todas") s.sort(function (a, b) { return prio(a) - prio(b) || porNum(a, b); });
    else if (st.ord === "az") s.sort(function (a, b) { return a.t.localeCompare(b.t, IDIOMA); });
    else if (st.ord === "verif") s.sort(function (a, b) { return b.verif.localeCompare(a.verif); });
    else s.sort(function (a, b) { return prio(a) - prio(b) || (b.prazo ? 1 : 0) - (a.prazo ? 1 : 0) || PESO[a.est] - PESO[b.est] || a.t.localeCompare(b.t, IDIOMA); });
    // com pesquisa ativa: primeiro os casos com as próprias palavras, depois os encontrados por sinónimo,
    // mantendo dentro de cada grupo a ordenação escolhida
    if (resPesq && resPesq.ids) {
      var pos = {};
      s.forEach(function (c, i) { pos[c.id] = i; });
      s.sort(function (a, b) { return (resPesq.ids[b.id] || 0) - (resPesq.ids[a.id] || 0) || pos[a.id] - pos[b.id]; });
    }
    return s;
  }
  function render() {
    var vis = sorted(LUTAS.filter(match));
    var PL = (window.PINS_DATA || { lista: [] }).lista;
    var maxNum = LUTAS.reduce(function (m, c) { return Math.max(m, c.num || 0); }, 0);
    $("#dir").textContent = st.desc ? maxNum + " ↑" : "01 ↓";
    $("#dir").style.display = st.soPins ? "none" : "";
    // Projetos futuros também na lista e no contador, a seguir aos conflitos (Sílvia, 2 dez. 2026:
    // "coloca no contador do mapa os casos do futuro para aparecerem no scroll como os outros")
    var FL = FUT || [];
    // Dois separadores na lista: "Conflitos hoje" e "Projetos futuros" (Sílvia, 2 dez. 2026: "para que se distingam e não seja muito longo o scroll")
    var futVis = !st.soPins
      ? FL.filter(function (p) {
          if (st.porNum) return false;
          if (!st.q.trim()) return true;
          var hay = [p.nome, p.local, p.tipo, p.promotor, p.processo, "P" + String(p.num).padStart(2, "0"), FUT_TIPO[p.camada] ? FUT_TIPO[p.camada].join(" ") : "", EN ? "future project" : "projeto futuro"].join(" ").toLowerCase();
          return st.q.toLowerCase().trim().split(/\s+/).every(function (w) { return hay.indexOf(w) !== -1; });
        }).sort(function (a, b) { return st.descFut ? b.num - a.num : a.num - b.num; })
      : [];
    // Total = conflitos + projetos futuros (Sílvia, 2 dez. 2026: "soma os 35 aos 190")
    if ($("#aba-n-conf")) $("#aba-n-conf").textContent = vis.length;
    if ($("#aba-n-fut")) $("#aba-n-fut").textContent = futVis.length;
    if ($("#abas")) {
      $("#abas").style.display = st.soPins ? "none" : "";
      $("#abas").querySelectorAll(".aba").forEach(function (b) { b.setAttribute("aria-selected", String(b.dataset.aba === st.aba)); });
    }
    var naFut = st.aba === "futuros";
    $("#count").textContent = st.soPins ? PL.length + " PIN" : naFut ? futVis.length + " / " + FL.length : vis.length + " / " + LUTAS.length;
    $("#dir").style.display = st.soPins ? "none" : "";
    if (naFut) {
      var maxFut = FL.reduce(function (m, p) { return Math.max(m, p.num || 0); }, 0);
      $("#dir").textContent = st.descFut ? "P" + String(maxFut).padStart(2, "0") + " ↑" : "P01 ↓";
    }
    if (naFut) vis = []; else futVis = [];
    $("#list").innerHTML = st.soPins
      ? PL.map(function (p) {
          return '<button class="card card--pin" data-pin-id="' + p.id + '"><div>' +
            '<div class="row"><span class="pinpin' + (p.hist ? " hist" : "") + '">PIN</span>' + (p.codigo ? '<span class="mono" style="color:var(--ink-soft)">' + p.codigo + "</span>" : "") +
            '<span class="mono" style="color:var(--ink-soft)">' + p.tipo[IDIOMA === "en" ? 1 : 0] + "</span></div>" +
            "<h3>" + escHtml(p.nome) + "</h3>" +
            '<div class="loc">' + escHtml(p.concelho) + "</div>" +
            '<div class="who-min">' + p.estado[IDIOMA === "en" ? 1 : 0] + "</div></div></button>";
        }).join("")
      : vis.length || futVis.length
      ? (function (cs, fs) {
          // Projetos futuros logo a seguir às petições e consultas abertas, no meio dos outros, não no fim
          // (Sílvia, 2 dez. 2026: "onde estão no scroll de lado?")
          var corte = (st.porNum || st.est !== "todas") ? (st.desc ? 0 : cs.length)
            : vis.filter(function (c) { var t = acaoTipo(c); return (t === "peticao" && c.est !== "vitoria") || c.est === "consulta" || t === "consulta"; }).length;
          return cs.slice(0, corte).join("") + fs.join("") + cs.slice(corte).join("");
        })(vis
          .map(function (c, i) {
            var img = imgTagAttrs(c);
            var badge = estadoBadge(c);
            return (
              '<button class="card ' + (st.sel === c.id ? "sel" : "") + '" data-id="' + c.id + '">' +
              '<img class="thumb" src="' + img.src + '" srcset="' + img.srcset + '" sizes="120px"' + (c.imagem && c.imagem.pos ? ' style="object-position:' + c.imagem.pos + '"' : "") + ' alt="' + c.loc + '" loading="lazy">' +
              "<div>" +
              '<div class="row">' +
              '<span class="mono" style="color:var(--ink-soft)">' + String(c.num || i + 1).padStart(2, "0") + "</span>" +
              '<span class="tag ' + badge.k + '">' + badge.i + " " + badge.l + "</span>" +
              '<span class="mono" style="color:var(--ink-soft)">' + c.catLabel + "</span>" +
              "</div>" +
              "<h3>" + c.t + "</h3>" +
              '<div class="loc">' + c.loc + "</div>" +
              '<div class="who-min">' + c.quem.join(" · ") + "</div>" +
              "</div></button>"
            );
          }),
        futVis.map(function (p) {
          var n = "P" + String(p.num).padStart(2, "0");
          return '<button class="card card--futuro" data-fut="' + p.num + '">' +
            (p.foto ? '<img class="thumb" src="' + p.foto.replace(/\.jpg$/, "-800.jpg") + '" alt="' + escHtml(p.local) + '" loading="lazy">' : '<span class="thumb thumb--futuro"></span>') +
            '<div><div class="row"><span class="mono" style="color:var(--ink-soft)">' + n + "</span>" +
            '<span class="tag tag--futuro">' + (EN ? "Future project" : "Projeto futuro") + "</span>" +
            '<span class="mono" style="color:var(--ink-soft)">' + (FUT_TIPO[p.camada] ? FUT_TIPO[p.camada][EN ? 1 : 0] : "") + "</span></div>" +
            "<h3>" + escHtml(p.nome) + "</h3>" +
            '<div class="loc">' + escHtml(p.local) + "</div>" +
            (p.promotor ? '<div class="who-min">' + escHtml(p.promotor) + "</div>" : "") +
            "</div></button>";
        }))
      : resPesq && resPesq.ids && !resPesq.total
      ? '<div class="empty"><p class="disp" style="font-size:28px">' + UI.lista.nadaTitulo + "</p>" +
        "<p>" + escHtml(UI.lista.semCasosCom.replace("{q}", st.q.trim())) + "</p>" +
        (resPesq.sugestoes.length
          ? "<p>" + UI.lista.talvez + " " + resPesq.sugestoes.map(function (w) { return '<a href="#" data-sug="' + escHtml(w) + '">' + escHtml(w) + "</a>"; }).join(" · ") + "</p>"
          : "") +
        '<p><a href="/enviar-caso' + (IDIOMA === "en" ? "-en" : "") + '.html">' + UI.lista.enviarCaso + "</a></p></div>"
      : '<div class="empty"><p class="disp" style="font-size:28px">' + UI.lista.nadaTitulo + '</p><p>' + UI.lista.nadaTexto + "</p></div>";
    $("#list").querySelectorAll("a[data-sug]").forEach(function (a) {
      a.onclick = function (ev) { ev.preventDefault(); $("#q").value = a.dataset.sug; pesquisar(a.dataset.sug); };
    });
    $("#list").querySelectorAll(".card[data-pin-id]").forEach(function (b) {
      b.onclick = function () { var p = PL.find(function (x) { return x.id === b.dataset.pinId; }); if (p) openPin(p); };
    });
    $("#list").querySelectorAll(".card[data-fut]").forEach(function (b) {
      b.onclick = function () { var p = FL.find(function (x) { return x.num === Number(b.dataset.fut); }); if (p) openFuturo(p); };
    });
    $("#list").querySelectorAll(".card[data-id]").forEach(function (b) {
      b.onclick = function () { openCausa(b.dataset.id); };
      b.onmouseenter = function () { hi(b.dataset.id, true); };
      b.onmouseleave = function () { hi(b.dataset.id, false); };
    });
    var ids = {};
    vis.forEach(function (c, i) {
      ids[c.id] = true;
      if (markers[c.id]) markers[c.id].setIcon(icone(c, i));
    });
    LUTAS.forEach(function (c) {
      var m = markers[c.id];
      if (!m) return;
      var has = camadaPontos.hasLayer(m);
      if (ids[c.id] && !has) camadaPontos.addLayer(m);
      if (!ids[c.id] && has) camadaPontos.removeLayer(m);
    });
    $("#s-urg").textContent = LUTAS.filter(function (c) { return acaoTipo(c) === "peticao"; }).length;
    $("#s-sb").textContent = LUTAS.filter(function (c) { return acaoTipo(c) === "consulta"; }).length;
    if ($("#h-pet")) $("#h-pet").textContent = $("#s-urg").textContent;
    if ($("#h-con")) $("#h-con").textContent = $("#s-sb").textContent;
    // Linha do topo: total de casos e singular/plural (Sílvia, 24 out. 2026: "1 consultas" não)
    if ($("#h-tot")) $("#h-tot").textContent = LUTAS.length + (FUT ? FUT.length : 0);
    if ($("#h-fut") && FUT) $("#h-fut").textContent = FUT.length;
    if ($("#h-conf")) $("#h-conf").textContent = LUTAS.length;
    var en = IDIOMA === "en";
    if ($("#h-pet-l")) $("#h-pet-l").textContent = $("#s-urg").textContent === "1" ? (en ? "open petition" : "petição aberta") : (en ? "open petitions" : "petições abertas");
    if ($("#h-con-l")) $("#h-con-l").textContent = $("#s-sb").textContent === "1" ? (en ? "open consultation" : "consulta aberta") : (en ? "open consultations" : "consultas abertas");
    $("#n-tot").textContent = LUTAS.length;
    $("#n-org").textContent = new Set(LUTAS.flatMap(function (c) { return c.quem || []; }).map(function (q) { return q.trim(); }).filter(Boolean)).size;
    $("#n-reg").textContent = new Set(LUTAS.map(function (c) { return c.reg; })).size;
    if (typeof filtrarPins === "function" && marcadoresPins) filtrarPins();
    if (typeof filtrarFuturos === "function") filtrarFuturos();
  }
  if ($("#abas")) $("#abas").querySelectorAll(".aba").forEach(function (b) {
    // Cada separador guarda o sítio onde se estava na lista
    b.onclick = function () {
      if (b.dataset.aba === st.aba) return;
      st.scrollAba = st.scrollAba || {};
      st.scrollAba[st.aba] = $("#list").scrollTop;
      st.aba = b.dataset.aba; render();
      $("#list").scrollTop = st.scrollAba[st.aba] || 0;
    };
  });
  function hi(id, on) {
    var m = markers[id];
    if (!m) return;
    var el = m.getElement();
    if (el) el.querySelector(".pin").classList.toggle("on", on);
  }
  function openCausa(id, jaPedidas) {
    if (st.aba !== "conflitos" && !st.soPins) { st.aba = "conflitos"; render(); }
    if (!FICHAS && !jaPedidas) { carregarFichas().then(function () { openCausa(id, true); }); return; }
    var c = LUTAS.find(function (x) { return x.id === id; });
    if (!c) return;
    st.sel = id;
    marcarEndereco("#" + id);
    if (c.ll) map.flyTo(c.ll, c.reg === "madeira" || c.reg === "acores" ? 9 : 10, { duration: 0.9 });
    var F = (FICHAS || {})[c.id] || { corpo: "", fontes: [], stat: "", link: "", linkL: "" };
    var img = imgTagAttrs(c);
    var acaoLabel = c.petLabel ? c.petLabel.replace(/^[^A-Za-zÀ-ú]+/, "").replace(/\s*→\s*$/, "") : "";
    var acao = c.pet ? '<a class="btn btn--ink" href="' + c.pet + '" target="_blank" rel="noopener">' + acaoLabel + "</a>" : "";
    var badge = estadoBadge(c);
    $(".panel-top .mono").textContent = UI.painel.fichaDoCaso;
    $("#pbody").innerHTML =
      '<img class="panel-hero" src="' + img.src + '" srcset="' + img.srcset + '" sizes="480px"' + (c.imagem && c.imagem.pos ? ' style="object-position:' + c.imagem.pos + '"' : "") + ' alt="' + c.loc + '">' +
      '<div class="pad">' +
      '<div class="row" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">' +
      '<span class="numcaso">Nº ' + String(c.num || "").padStart(2, "0") + "</span>" +
      '<span class="tag ' + badge.k + '">' + badge.i + " " + badge.l + "</span>" +
      '<span class="mono">' + c.catLabel + "</span>" +
      "</div>" +
      // estado e petição/consulta logo no topo, sem scroll no telemóvel (Sílvia, 27 out. 2026)
      '<p class="mono" style="color:var(--red-dark);margin-top:12px">' + c.status + "</p>" +
      (acao ? '<div class="actions acao-topo">' + acao + "</div>" : "") +
      "<h2>" + c.t + "</h2>" +
      '<div class="loc">' + c.loc + " · " + c.regLabel + "</div>" +
      (F.stat ? '<p class="mono" style="color:var(--ink-soft);margin-top:6px">' + F.stat + "</p>" : "") +
      '<p style="font-size:17px"><b>' + c.res + "</b></p>" +
      '<div class="actions">' +
      (c.ll ? '<a class="btn btn--sm" href="' + googleEarthUrl(c) + '" target="_blank" rel="noopener">' + UI.painel.googleEarth + "</a>" : "") +
      '<button class="btn btn--sm" id="sharelink">' + UI.painel.copiarLink + "</button>" +
      '<a class="btn btn--sm btn--green" href="/' + c.id + (IDIOMA === "en" ? "-en" : "") + '.html"' + novoSeparador() + '>' + UI.painel.verFichaCompleta + "</a>" +
      "</div>" +
      (!c.pet ? '<div class="note">' + UI.painel.semAcaoImediata + "</div>" : "") +
      '<div class="section-lbl"><span class="mono">' + UI.painel.oQueEstaAcontecer + "</span></div>" +
      '<div class="corpo">' + F.corpo + "</div>" +
      '<div class="section-lbl"><span class="mono">' + UI.painel.quemEnvolvido + "</span></div>" +
      '<div class="who">' + c.quem.map(function (q) { return "<span>" + q + "</span>"; }).join("") + "</div>" +
      '<div class="section-lbl"><span class="mono">' + UI.painel.fontes + "</span></div>" +
      '<ol class="fontes">' +
      F.fontes.filter(function (f) { return !c.pet || normUrl(f[1]) !== normUrl(c.pet); }).map(function (f) { return '<li><a href="' + f[1] + '" target="_blank" rel="noopener">' + f[0] + "</a></li>"; }).join("") +
      (F.link && !(c.pet && normUrl(c.pet) === normUrl(F.link)) && !F.fontes.some(function (f) { return normUrl(f[1]) === normUrl(F.link); }) ? '<li><a href="' + F.link + '" target="_blank" rel="noopener">' + (F.linkL || "Saber mais") + "</a></li>" : "") +
      "</ol></div>";
    $("#sharelink").onclick = function () {
      var url = location.origin + "/" + id + (IDIOMA === "en" ? "-en" : "") + ".html";
      (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(function () { toast(UI.painel.linkCopiado); }).catch(function () { window.prompt("Link:", url); });
    };
    $("#panel").classList.add("open"); $("#panel").setAttribute("aria-hidden", "false");
    $("#scrim").classList.add("on");
    render();
  }
  // Projetos PIN (Potencial Interesse Nacional): camada própria, sem número, sem agrupar.
  // Só marcamos onde estão; a ficha diz que ainda não temos informação (pedido da Sílvia, 9 out. 2026).
  var PINS = window.PINS_DATA || { lista: [] };
  var EN = IDIOMA === "en";
  var camadaPins = L.layerGroup().addTo(map);
  var marcadoresPins = [];
  PINS.lista.forEach(function (p) {
    var m = L.marker(p.ll, { icon: L.divIcon({ className: "", iconSize: [34, 22], iconAnchor: [17, 11], html: '<span class="pinpin' + (p.hist ? " hist" : "") + '">PIN</span>' }), title: p.nome, zIndexOffset: -500 }).addTo(camadaPins);
    m.bindTooltip("<b>" + (p.codigo ? p.codigo + " · " : "") + p.nome + "</b><br>" + p.concelho + " · " + p.tipo[EN ? 1 : 0] + "<br><i>" + p.estado[EN ? 1 : 0] + "</i>", { direction: "top", offset: [0, -12] });
    m.on("click", function () { if (EMBED && p.caso) return irPara("/" + p.caso); openPin(p); });
    marcadoresPins.push({ p: p, m: m });
  });
  // Os PIN obedecem aos filtros e à pesquisa como os casos (pedido da Sílvia, 24 out. 2026):
  // sem filtros aparecem todos; com o filtro de estado (petições, consultas, tribunal...) saem,
  // porque não têm estado de luta; com região, tema ou pesquisa ficam só os que correspondem.
  function normPin(s) {
    return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  }
  function pinVisivel(p) {
    if (st.porNum) return false;
    if (st.soPins) return true;
    if (st.est !== "todas") return false;
    if (st.reg && p.reg !== st.reg) return false;
    if (st.cats.size && !st.cats.has(p.cat)) return false;
    var q = normPin(st.q);
    if (q) {
      var hay = " " + normPin([p.codigo, p.nome, p.concelho, p.tipo.join(" "), (p.risco || []).join(" "), (p.desc || []).join(" ")].join(" ")) + " ";
      return q.split(" ").filter(function (w) { return w.length > 2; }).every(function (w) { return hay.indexOf(" " + w) !== -1; });
    }
    return true;
  }
  function filtrarPins() {
    marcadoresPins.forEach(function (x) {
      var v = pinVisivel(x.p), tem = camadaPins.hasLayer(x.m);
      if (v && !tem) camadaPins.addLayer(x.m);
      if (!v && tem) camadaPins.removeLayer(x.m);
    });
  }
  function openPin(p) {
    map.flyTo(p.ll, 11, { duration: 0.9 });
    var L2 = EN ? 1 : 0;
    var caso = p.caso ? LUTAS.find(function (x) { return x.id === p.caso; }) : null;
    var linha = function (rot, val) { return '<div><span class="mono">' + rot + "</span><span>" + val + "</span></div>"; };
    $(".panel-top .mono").textContent = EN ? "PIN record" : "Ficha PIN";
    $("#pbody").innerHTML =
      '<div class="pad">' +
      '<div class="row" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><span class="pinpin' + (p.hist ? " hist" : "") + '">PIN</span>' + (p.codigo ? '<span class="numcaso">' + p.codigo + "</span>" : "") + '<span class="mono">' + (EN ? "Project of Potential National Interest" : "Projeto de Potencial Interesse Nacional") + "</span></div>" +
      "<h2>" + escHtml(p.nome) + "</h2>" +
      '<div class="loc">' + escHtml(p.concelho) + "</div>" +
      '<p class="mono" style="color:var(--ink-soft);margin-top:6px">' + (EN ? "Approximate location: the point marks the municipality, not the site." : "Localização aproximada: o ponto marca o concelho, não o terreno.") + "</p>" +
      '<div class="facts" style="margin-top:14px">' +
      linha(EN ? "Type" : "Tipo", p.tipo[L2]) +
      linha(EN ? "PIN status" : "Estado do PIN", p.estado[L2]) +
      (p.risco ? linha(EN ? "To check" : "A verificar", p.risco[L2]) : "") +
      linha(EN ? "Diário da República" : "Diário da República", p.dr ? p.dr[L2] + p.fontes.filter(function (f) { return /diariodarepublica\.pt/.test(f.url); }).map(function (f) { return '<br><a href="' + f.url + '" target="_blank" rel="noopener">' + f[IDIOMA].replace(/^Diário da República:\s*/, "") + " ↗</a>"; }).join("") : (EN ? "No act found yet" : "Ainda sem ato encontrado")) +
      "</div>" +
      (p.desc ? '<p style="font-size:17px;margin-top:16px"><b>' + p.desc[L2] + "</b></p>" : "") +
      '<p style="margin-top:14px">' + (EN
        ? "PIN status is granted by the Permanent Investor Support Committee (CPAI), which follows the administrative processing of these projects. It is for investments of at least 25 million euros that create at least 50 direct jobs."
        : "O estatuto PIN é atribuído pela Comissão Permanente de Apoio ao Investidor (CPAI), que acompanha a tramitação administrativa destes projetos. Destina-se a investimentos de pelo menos 25 milhões de euros que criem pelo menos 50 postos de trabalho diretos.") + "</p>" +
      '<div class="note">' + (p.desc ? (EN
        ? "Do you know more about this project, its impacts or any opposition? Write to us with a link or document: "
        : "Sabes mais sobre este projeto, os seus impactos ou contestação? Escreve-nos com um link ou documento: ") : (EN
        ? "We do not yet have information on this project's impacts or on any opposition. Do you know something? Write to us with a link or document: "
        : "Ainda não temos informação sobre os impactos deste projeto nem sobre contestação. Sabes alguma coisa? Escreve-nos com um link ou documento: ")) + '<a href="mailto:geral@causasderaiz.org">geral@causasderaiz.org</a></div>' +
      (caso ? '<div class="actions"><a class="btn btn--sm btn--green" href="/' + caso.id + (EN ? "-en" : "") + '.html"' + novoSeparador() + '>' + (EN ? "See the related case" : "Ver o caso relacionado") + ": " + escHtml(caso.t) + "</a></div>" : "") +
      '<div class="section-lbl"><span class="mono">' + UI.painel.fontes + "</span></div>" +
      '<ol class="fontes">' + p.fontes.map(function (f) { return '<li><a href="' + f.url + '" target="_blank" rel="noopener">' + f[IDIOMA] + "</a></li>"; }).join("") + "</ol></div>";
    $("#panel").classList.add("open"); $("#panel").setAttribute("aria-hidden", "false");
    $("#scrim").classList.add("on");
  }
  // Futuro do território (Sílvia, 2 dez. 2026): projetos futuros de energia, data centers e hidrogénio, mesmo sem
  // contestação. Camada própria, separada dos conflitos: círculo cinzento transparente com rebordo tracejado, sem número.
  // Dados: src/_data/futuros.json (scripts/geo/gerar-futuros.py, a partir do Excel "Em observação").
  var FUT = (window.FUTUROS_DATA || { lista: [] }).lista;
  var FUT_TIPO = { solar: ["Solar", "Solar"], eolica: ["Eólica", "Wind"], hibrido: ["Híbrido", "Hybrid"], datacenter: ["Data center", "Data centre"], hidrogenio: ["Hidrogénio", "Hydrogen"] };
  var camadaFuturos = L.layerGroup().addTo(map);
  if (EN) FUT.forEach(function (p) { if (p.en) Object.keys(p.en).forEach(function (k) { p[k] = p.en[k]; }); });
  var marcadoresFuturos = FUT.map(function (p) {
    var m = L.marker(p.ll, { icon: L.divIcon({ className: "", iconSize: [34, 34], iconAnchor: [17, 17], html: '<span class="futuro">P' + String(p.num).padStart(2, "0") + "</span>" }), title: p.nome, zIndexOffset: -300 }).addTo(camadaFuturos);
    m.bindTooltip("<b>P" + String(p.num).padStart(2, "0") + " · " + escHtml(p.nome) + "</b><br>" + escHtml(p.local) + "<br><i>" + (EN ? "Future project" : "Projeto futuro") + " · " + FUT_TIPO[p.camada][EN ? 1 : 0] + "</i>", { direction: "top", offset: [0, -18] });
    m.on("click", function () { if (EMBED) return irPara("/P" + String(p.num).padStart(2, "0")); openFuturo(p); });
    return { p: p, m: m };
  });
  function filtrarFuturos() {
    if (!camadaFuturos) return;
    var mostra = st.futuros !== false && !st.soPins && !st.porNum && st.est === "todas" && !st.cats.size && !st.reg;
    if (mostra && !map.hasLayer(camadaFuturos)) camadaFuturos.addTo(map);
    if (!mostra && map.hasLayer(camadaFuturos)) map.removeLayer(camadaFuturos);
  }
  var futBtn = document.getElementById("futBtn");
  if (futBtn) futBtn.onclick = function () { st.futuros = st.futuros === false; futBtn.setAttribute("aria-pressed", String(st.futuros)); render(); };
  function openFuturo(p) {
    if (st.aba !== "futuros") { st.aba = "futuros"; render(); }
    marcarEndereco("#P" + String(p.num).padStart(2, "0"));
    map.flyTo(p.ll, 11, { duration: 0.9 });
    var linha = function (rot, val) { return val ? '<div><span class="mono">' + rot + "</span><span>" + escHtml(val) + "</span></div>" : ""; };
    $(".panel-top .mono").textContent = (EN ? "Future project" : "Projeto futuro") + " P" + String(p.num).padStart(2, "0");
    $("#pbody").innerHTML =
      (p.foto ? '<img class="panel-hero" src="' + p.foto.replace(/\.jpg$/, "-800.jpg") + '" srcset="' + p.foto.replace(/\.jpg$/, "-800.jpg") + " 800w, " + p.foto + ' 1600w" sizes="480px" alt="' + escHtml(p.local) + '">' +
        (p.credito ? '<p class="foto-credito-fut">' + (p.pagina ? '<a href="' + escHtml(p.pagina) + '" target="_blank" rel="noopener">' + escHtml(p.credito) + "</a>" : escHtml(p.credito)) + "</p>" : "") : "") +
      '<div class="pad">' +
      '<div class="row" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><span class="futuro">P' + String(p.num).padStart(2, "0") + '</span><span class="mono">' + (EN ? "Future project · " : "Projeto futuro · ") + FUT_TIPO[p.camada][EN ? 1 : 0] + "</span></div>" +
      "<h2>" + escHtml(p.nome) + "</h2>" +
      '<div class="loc">' + escHtml(p.local) + "</div>" +
      (p.prec === "exata" ? "" : '<p class="mono" style="color:var(--ink-soft);margin-top:6px">' + ({
        parque: EN ? "Approximate location: the point marks the existing power plant that the project changes or sits next to." : "Localização aproximada: o ponto marca a central existente que o projeto muda ou ao lado da qual se instala.",
        freguesia: EN ? "Approximate location: the point marks the parish (or parishes) named in the process, not the site." : "Localização aproximada: o ponto marca a freguesia (ou freguesias) indicada no processo, não o terreno.",
        concelho: EN ? "Approximate location: the point marks the municipality, not the site." : "Localização aproximada: o ponto marca o concelho, não o terreno."
      })[p.prec] + "</p>") +
      '<div class="facts" style="margin-top:14px">' +
      linha(EN ? "Type" : "Tipo", p.tipo) + linha(EN ? "Developer" : "Promotor", p.promotor) + linha(EN ? "Process" : "Processo", p.processo) +
      "</div>" +
      (p.sabe ? '<p style="margin-top:16px">' + escHtml(p.sabe) + "</p>" : "") +
      '<p style="margin-top:16px"><a class="btn btn--green" href="/P' + String(p.num).padStart(2, "0") + (EN ? "-en" : "") + '.html">' + (EN ? "Open the full page" : "Abrir a ficha") + "</a></p>" +
      '<div class="note">' + (EN
        ? "Do you know more about this project, its impacts or the opposition to it? Write to us with a link or document: "
        : "Sabes mais sobre este projeto, os seus impactos ou a contestação? Escreve-nos com um link ou documento: ") + '<a href="mailto:geral@causasderaiz.org">geral@causasderaiz.org</a></div>' +
      (p.link ? '<div class="section-lbl"><span class="mono">' + UI.painel.fontes + '</span></div><ol class="fontes"><li><a href="' + escHtml(p.link) + '" target="_blank" rel="noopener">' + escHtml(p.link.replace(/^https?:\/\/(www\.)?/, "").split("/")[0]) + "</a></li></ol>" : "") +
      "</div>";
    $("#panel").classList.add("open"); $("#panel").setAttribute("aria-hidden", "false");
    $("#scrim").classList.add("on");
  }
  // Link direto para um projeto futuro: causasderaiz.org/#P15 abre a ficha (Sílvia, 2 dez. 2026: "onde está o link deste conflito?").
  // Ficha completa: separador novo só no computador; no telemóvel abre no mesmo, para o botão voltar funcionar (Sílvia, 4 dez. 2026).
  function novoSeparador() { return window.matchMedia && window.matchMedia("(min-width: 900px)").matches ? ' target="_blank" rel="noopener"' : ""; }
  // A ficha aberta fica no endereço (#id ou #Pnn): ao refrescar a página, a ficha volta a abrir (Sílvia, 4 dez. 2026).
  function marcarEndereco(h) {
    if (location.hash === h || !window.history || !history.replaceState) return;
    history.replaceState(null, "", location.pathname + location.search + h);
  }
  function abrirFuturoDoLink() {
    var h = decodeURIComponent((location.hash || "").slice(1));
    if (!h) return;
    var m = /^P(\d+)$/i.exec(h);
    if (m) {
      var p = FUT.find(function (x) { return x.num === Number(m[1]); });
      if (p) setTimeout(function () { openFuturo(p); }, 400);
      return;
    }
    if (st.sel !== h && LUTAS.some(function (x) { return x.id === h; })) setTimeout(function () { openCausa(h); }, 150);
  }
  abrirFuturoDoLink();
  window.addEventListener("hashchange", abrirFuturoDoLink);
  function closePanel() {
    $("#panel").classList.remove("open"); $("#panel").setAttribute("aria-hidden", "true");
    $("#scrim").classList.remove("on"); st.sel = null;
    if (location.hash && window.history && history.replaceState) history.replaceState(null, "", location.pathname + location.search);
    render();
  }
  $("#close").onclick = closePanel;
  $("#scrim").onclick = closePanel;
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") closePanel(); });
  var tt;
  function toast(msg) {
    var el = $("#toast");
    el.textContent = msg;
    el.classList.add("on");
    clearTimeout(tt);
    tt = setTimeout(function () { el.classList.remove("on"); }, 2600);
  }

  // Caixas dos números clicáveis (Sílvia, 2 dez. 2026): 226 abre o mapa; 191 e 35 abrem o separador; petições e consultas filtram
  document.querySelectorAll(".faixa-num [data-ir]").forEach(function (b) {
    b.addEventListener("click", function () {
      var k = b.dataset.ir;
      $("#reset").click();
      st.aba = k === "fut" ? "futuros" : "conflitos";
      // 191: a lista toda por número (01, 02, 03…), não com as petições primeiro (Sílvia, 2 dez. 2026)
      if (k === "conf" || k === "tot") { st.porNum = true; st.desc = false; }
      if (k === "pet" || k === "con") { var e = $("#estado").querySelector('[data-est="' + (k === "pet" ? "peticao" : "consulta") + '"]'); if (e) e.click(); }
      render();
      $("#list").scrollTop = 0;
      var tel = window.innerWidth <= 760;
      var alvo = (k === "tot" || !tel) ? $("#mapa") : $("aside.side");
      window.scrollTo({ top: alvo.getBoundingClientRect().top + window.scrollY - 64, behavior: "smooth" });
    });
  });

  // telemóvel: filtros recolhidos atrás do botão "Filtrar"
  (function () {
    var b = $("#filtrar"), box = $("#busca");
    if (!b || !box) return;
    b.addEventListener("click", function () {
      var aberto = box.classList.toggle("aberto");
      b.setAttribute("aria-expanded", aberto ? "true" : "false");
    });
  })();

  // barra de alertas: grandes conflitos em destaque (src/_data/alertas.json), um de cada vez
  (function () {
    var itens = document.querySelectorAll("#alerta-prazo .alerta-item");
    if (itens.length < 2) return;
    var i = 0, parado = false;
    var barra = $("#alerta-prazo");
    barra.addEventListener("mouseenter", function () { parado = true; });
    barra.addEventListener("mouseleave", function () { parado = false; });
    setInterval(function () {
      if (parado) return;
      itens[i].hidden = true;
      i = (i + 1) % itens.length;
      itens[i].hidden = false;
    }, 8000);
  })();

  if ($("#deadlines")) {
    $("#deadlines").innerHTML =
      LUTAS.filter(function (c) { return c.prazo; })
        .map(function (c) { return '<li style="border:3px solid var(--cream);padding:14px 16px"><span class="mono" style="color:var(--green-bright-text)">' + c.status + "</span><br><b>" + c.t + "</b><br><span style=\"opacity:.7\">" + c.loc + "</span></li>"; })
        .join("") +
      LUTAS.filter(function (c) { return acaoTipo(c) === "peticao" && !c.prazo; })
        .slice(0, 5)
        .map(function (c) { return '<li style="border-bottom:2px dotted rgba(251,246,234,.35);padding:10px 0"><span class="mono" style="opacity:.6">' + (IDIOMA === "en" ? "open petition" : "petição aberta") + "</span><br><b>" + c.t + "</b></li>"; })
        .join("");
  }

  // dados estruturados (JSON-LD) para a lista completa
  (function () {
    var ld = document.createElement("script");
    ld.type = "application/ld+json";
    ld.textContent = JSON.stringify({
      "@context": "https://schema.org", "@type": "ItemList",
      name: IDIOMA === "en" ? "Environmental conflicts in Portugal, Madeira and the Azores" : "Conflitos ambientais em Portugal Continental, Madeira e Açores",
      numberOfItems: LUTAS.length,
      itemListElement: LUTAS.map(function (c, i) {
        return {
          "@type": "ListItem", position: i + 1,
          item: {
            "@type": "Article", headline: c.t, about: c.catLabel, abstract: c.res,
            url: location.origin + "/" + c.id + (IDIOMA === "en" ? "-en" : "") + ".html",
            dateModified: c.verif,
            publisher: { "@type": "Organization", name: "Causas de Raiz" },
          },
        };
      }),
    });
    document.head.appendChild(ld);
  })();

  render();

  // fichas: pedidas logo que a página acaba de abrir, quando o browser está livre
  window.addEventListener("load", function () {
    (window.requestIdleCallback || function (f) { setTimeout(f, 200); })(carregarFichas);
  });
})();

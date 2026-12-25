(() => {
  "use strict";
  const cfg = window.MTB_CONFIG || {};
  const apiBase = String(cfg.API_BASE_URL || "").replace(/\/$/, "");
  const eventId = String(cfg.EVENT_ID || "").trim();
  const params = new URLSearchParams(window.location.search);
  const routeId = String(params.get("id") || "").trim();
  const $ = id => document.getElementById(id);
  let map;
  let elevationSamples = [];

  function formatNumber(value, digits = 1) {
    return Number(value).toLocaleString("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  }
  function showError(message) {
    const box = $("routeError");
    box.textContent = message;
    box.hidden = false;
  }
  async function fetchWithTimeout(url, timeoutMs = 20000) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { signal: controller.signal, headers: { Accept: "application/gpx+xml, application/xml, text/xml, application/json" } });
    } catch (error) {
      if (error.name === "AbortError") throw new Error("A consulta do percurso demorou mais que o esperado. Tente novamente.");
      throw error;
    } finally {
      window.clearTimeout(timer);
    }
  }
  function localNameElements(parent, name) {
    return Array.from(parent.getElementsByTagNameNS("*", name));
  }
  function readPoint(element) {
    const lat = Number(element.getAttribute("lat"));
    const lon = Number(element.getAttribute("lon"));
    const elevationNode = localNameElements(element, "ele")[0];
    const elevation = elevationNode ? Number(elevationNode.textContent) : null;
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
    return { lat, lon, ele: Number.isFinite(elevation) ? elevation : null };
  }
  function parseGpx(xmlText) {
    const xml = new DOMParser().parseFromString(xmlText, "application/xml");
    if (xml.querySelector("parsererror") || !localNameElements(xml, "gpx").length) {
      throw new Error("O arquivo recebido não contém um GPX válido.");
    }
    let segments = localNameElements(xml, "trkseg").map(segment => localNameElements(segment, "trkpt").map(readPoint).filter(Boolean)).filter(segment => segment.length);
    if (!segments.length) {
      const trackPoints = localNameElements(xml, "trkpt").map(readPoint).filter(Boolean);
      const routePoints = trackPoints.length ? [] : localNameElements(xml, "rtept").map(readPoint).filter(Boolean);
      const points = trackPoints.length ? trackPoints : routePoints;
      if (points.length) segments = [points];
    }
    if (!segments.length || segments.reduce((sum, segment) => sum + segment.length, 0) < 2) {
      throw new Error("O GPX não possui pontos suficientes para desenhar uma rota.");
    }
    return segments;
  }
  function haversine(a, b) {
    const rad = Math.PI / 180;
    const dLat = (b.lat - a.lat) * rad;
    const dLon = (b.lon - a.lon) * rad;
    const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
    return 6371000 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
  }
  function calculateStats(segments) {
    let distance = 0, ascent = 0, descent = 0, min = Infinity, max = -Infinity, count = 0;
    elevationSamples = [];
    for (const segment of segments) {
      let segmentDistance = 0;
      segment.forEach((point, index) => {
        count++;
        if (point.ele !== null) {
          min = Math.min(min, point.ele);
          max = Math.max(max, point.ele);
          if (index > 0 && segment[index - 1].ele !== null) {
            const delta = point.ele - segment[index - 1].ele;
            if (delta > 0) ascent += delta;
            else descent += Math.abs(delta);
          }
        }
        if (index > 0) segmentDistance += haversine(segment[index - 1], point);
        if (point.ele !== null) elevationSamples.push({ distanceKm: (distance + segmentDistance) / 1000, elevation: point.ele });
      });
      distance += segmentDistance;
    }
    return { distanceKm: distance / 1000, ascentM: ascent, descentM: descent, minEle: Number.isFinite(min) ? min : null, maxEle: Number.isFinite(max) ? max : null, pointCount: count };
  }
  function updateRouteTextSummary(segments, stats) {
    const summary = $("routeTextSummary");
    if (!summary) return;
    const start = segments[0][0];
    const finalSegment = segments[segments.length - 1];
    const finish = finalSegment[finalSegment.length - 1];
    const coordinate = point => point.lat.toLocaleString("pt-BR", { minimumFractionDigits: 5, maximumFractionDigits: 5 }) +
      "°, " + point.lon.toLocaleString("pt-BR", { minimumFractionDigits: 5, maximumFractionDigits: 5 }) + "°";
    const parts = [
      "O arquivo GPX contém " + segments.length.toLocaleString("pt-BR") + (segments.length === 1 ? " trecho" : " trechos") +
      " e " + stats.pointCount.toLocaleString("pt-BR") + " pontos registrados.",
      "A distância calculada é de " + formatNumber(stats.distanceKm, 2) + " quilômetros.",
      "Início do traçado: latitude e longitude " + coordinate(start) + ".",
      "Fim do traçado: latitude e longitude " + coordinate(finish) + "."
    ];
    if (stats.minEle !== null && stats.maxEle !== null) {
      parts.push("As altitudes registradas variam de " + Math.round(stats.minEle).toLocaleString("pt-BR") +
        " a " + Math.round(stats.maxEle).toLocaleString("pt-BR") + " metros.");
    } else {
      parts.push("O arquivo GPX não contém dados de altitude suficientes para resumir a elevação.");
    }
    summary.textContent = parts.join(" ");
  }
  function drawElevation(totalDistanceKm) {
    const canvas = $("elevationCanvas");
    if (!canvas || elevationSamples.length < 2) return;
    const width = Math.max(300, canvas.clientWidth - 32);
    const height = 160;
    const ratio = Math.max(1, window.devicePixelRatio || 1);
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    const ctx = canvas.getContext("2d");
    ctx.scale(ratio, ratio);
    const pad = { left: 42, right: 12, top: 12, bottom: 25 };
    let min = Infinity, max = -Infinity;
    for (const point of elevationSamples) {
      if (point.elevation < min) min = point.elevation;
      if (point.elevation > max) max = point.elevation;
    }
    if (max - min < 1) { min -= 1; max += 1; }
    const sampledDistance = elevationSamples[elevationSamples.length - 1].distanceKm;
    const maxDistance = Math.max(.1, Number(totalDistanceKm) || sampledDistance);
    const x = d => pad.left + (d / maxDistance) * (width - pad.left - pad.right);
    const y = e => pad.top + ((max - e) / (max - min)) * (height - pad.top - pad.bottom);
    ctx.font = "11px Arial";
    ctx.fillStyle = "#aeb8b0";
    ctx.strokeStyle = "rgba(255,255,255,.15)";
    ctx.lineWidth = 1;
    for (let i = 0; i <= 2; i++) {
      const value = min + (max - min) * i / 2;
      const yy = y(value);
      ctx.beginPath(); ctx.moveTo(pad.left, yy); ctx.lineTo(width - pad.right, yy); ctx.stroke();
      ctx.fillText(Math.round(max - (max - min) * i / 2) + " m", 3, yy + 4);
    }
    ctx.beginPath();
    elevationSamples.forEach((point, index) => {
      const px = x(point.distanceKm), py = y(point.elevation);
      if (index === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    });
    ctx.strokeStyle = "#b8e477"; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.lineTo(x(elevationSamples[elevationSamples.length - 1].distanceKm), height - pad.bottom);
    ctx.lineTo(x(elevationSamples[0].distanceKm), height - pad.bottom);
    ctx.closePath(); ctx.fillStyle = "rgba(184,228,119,.13)"; ctx.fill();
    ctx.fillStyle = "#aeb8b0"; ctx.fillText("0 km", pad.left, height - 5);
    ctx.fillText(formatNumber(maxDistance, 1) + " km", Math.max(pad.left, width - 62), height - 5);
    const summary = $("elevationSummary");
    if (summary) summary.textContent = "Perfil de elevação: altitude mínima de " + Math.round(min).toLocaleString("pt-BR") + " metros, máxima de " + Math.round(max).toLocaleString("pt-BR") + " metros, em um percurso de " + formatNumber(maxDistance, 2) + " quilômetros." + (sampledDistance + 0.01 < maxDistance ? " Há dados de altitude registrados até " + formatNumber(sampledDistance, 2) + " quilômetros." : "");
    canvas.setAttribute("aria-label", "Gráfico do perfil de elevação: mínimo de " + Math.round(min).toLocaleString("pt-BR") + " metros, máximo de " + Math.round(max).toLocaleString("pt-BR") + " metros, distância de " + formatNumber(maxDistance, 2) + " quilômetros.");
  }
  function renderMap(segments) {
    if (!window.L) throw new Error("Não foi possível carregar a biblioteca do mapa. Verifique sua conexão.");
    map = L.map("routeMap", { scrollWheelZoom: false });
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>'
    }).addTo(map);
    const layers = [];
    segments.forEach((segment, index) => {
      const line = L.polyline(segment.map(point => [point.lat, point.lon]), { color: "#9bd64e", weight: 5, opacity: .92, lineJoin: "round" }).addTo(map);
      layers.push(line);
      if (index === 0) L.circleMarker([segment[0].lat, segment[0].lon], { radius: 8, color: "#fff", weight: 2, fillColor: "#249b56", fillOpacity: 1 }).addTo(map).bindTooltip("Largada");
      const last = segment[segment.length - 1];
      if (index === segments.length - 1) L.circleMarker([last.lat, last.lon], { radius: 8, color: "#fff", weight: 2, fillColor: "#dc594b", fillOpacity: 1 }).addTo(map).bindTooltip("Chegada");
    });
    const group = L.featureGroup(layers);
    map.fitBounds(group.getBounds(), { padding: [24, 24] });
  }
  async function init() {
    const routeMap = $("routeMap");
    if (routeMap) routeMap.setAttribute("aria-busy", "true");
    if (!apiBase || !eventId || !routeId) {
      if (routeMap) routeMap.setAttribute("aria-busy", "false");
      showError("Não foi possível identificar o percurso. Volte à página do evento e selecione um percurso válido.");
      $("routeName").textContent = "Percurso indisponível";
      return;
    }
    try {
      const routesUrl = apiBase + "/public/routes?evento=" + encodeURIComponent(eventId);
      const routesResponse = await fetchWithTimeout(routesUrl);
      const routesResult = await routesResponse.json();
      if (!routesResponse.ok || !routesResult.sucesso) throw new Error(routesResult.mensagem || "Não foi possível consultar os percursos.");
      const route = (routesResult.dados?.percursos || []).find(item => String(item.id) === routeId);
      if (!route || !route.possuiGpx) throw new Error("Este percurso ainda não possui um arquivo GPX disponível.");
      $("routeName").textContent = route.nome || "Percurso oficial";
      $("routeMap").setAttribute("aria-label", "Mapa interativo do percurso " + (route.nome || "oficial") + ". Consulte também a descrição textual do trajeto.");
      $("routeDescription").textContent = route.descricao || "Explore o trajeto e confira os dados calculados a partir do arquivo GPX.";
      document.title = (route.nome || "Percurso") + " | Itaitinga MTB Race";
      const gpxUrl = apiBase + "/public/routes/" + encodeURIComponent(routeId) + "/gpx?evento=" + encodeURIComponent(eventId);
      $("downloadGpx").href = gpxUrl;
      $("downloadGpx").hidden = false;
      const gpxResponse = await fetchWithTimeout(gpxUrl, 30000);
      if (!gpxResponse.ok) {
        const error = await gpxResponse.json().catch(() => ({}));
        throw new Error(error.mensagem || "Não foi possível carregar o arquivo GPX.");
      }
      const segments = parseGpx(await gpxResponse.text());
      const stats = calculateStats(segments);
      updateRouteTextSummary(segments, stats);
      $("distanceValue").textContent = formatNumber(stats.distanceKm, 2) + " km";
      $("ascentValue").textContent = stats.ascentM > 0 ? Math.round(stats.ascentM).toLocaleString("pt-BR") + " m+" : "—";
      $("maxElevationValue").textContent = stats.maxEle !== null ? Math.round(stats.maxEle).toLocaleString("pt-BR") + " m" : "—";
      $("pointCountValue").textContent = stats.pointCount.toLocaleString("pt-BR");
      if (elevationSamples.length >= 2) {
        $("elevationPanel").hidden = false;
        drawElevation(stats.distanceKm);
        window.addEventListener("resize", () => drawElevation(stats.distanceKm), { passive: true });
      }
      renderMap(segments);
      if (routeMap) routeMap.setAttribute("aria-busy", "false");
    } catch (error) {
      console.error("Falha ao montar mapa GPX:", error);
      showError(error.message || "Não foi possível montar o mapa deste percurso.");
      $("routeName").textContent = "Não foi possível carregar o percurso";
      if (routeMap) routeMap.setAttribute("aria-busy", "false");
    }
  }
  init();
})();

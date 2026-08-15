const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => document.querySelectorAll(selector);
const escapeHtml = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        char
      ],
  );
const percent = (value) =>
  value == null ? "—" : `${Number(value).toFixed(0)}%`;
const number = (value) =>
  value == null ? "—" : Math.round(value).toLocaleString();
const bytes = (value) => {
  if (value == null) return "—";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value.toFixed(unit > 1 ? 1 : 0)} ${units[unit]}`;
};
const duration = (seconds) => {
  const days = Math.floor(seconds / 86400),
    hours = Math.floor((seconds % 86400) / 3600),
    minutes = Math.floor((seconds % 3600) / 60);
  return days ? `${days}d ${hours}h` : `${hours}h ${minutes}m`;
};
async function api(path, options) {
  const response = await fetch(path, options);
  if (!response.ok) throw new Error(await response.text());
  return response.json();
}
const bar = (value) =>
  `<div class="bar"><i style="width:${Math.min(100, Math.max(0, value || 0))}%"></i></div>`;
function renderSystem(sample) {
  $("#cpu").textContent = percent(sample.cpu.percent);
  $("#cpuDetail").textContent =
    `${sample.cpu.speedGHz ?? "—"} GHz · ${sample.cpu.temperatureC ?? "—"} °C`;
  $("#memory").textContent = percent(sample.memory.percent);
  $("#memoryDetail").textContent =
    `${bytes(sample.memory.usedBytes)} / ${bytes(sample.memory.totalBytes)}`;
  $("#llama").textContent = sample.llama.healthy
    ? "ONLINE"
    : sample.llama.reachable
      ? "DEGRADADO"
      : sample.llama.processRunning
        ? "SIN API"
        : "OFFLINE";
  $("#llama").style.color = sample.llama.healthy
    ? "var(--green)"
    : sample.llama.reachable
      ? "var(--amber)"
      : "var(--red)";
  $("#llamaDetail").textContent = sample.llama.reachable
    ? `HTTP ${sample.llama.healthStatus} · ${sample.llama.healthLatencyMs} ms`
    : sample.llama.processRunning
      ? `Proceso PID ${sample.llama.processPids.join(", ")} · revise el endpoint`
      : "Servidor no disponible";
  $("#uptime").textContent = duration(sample.host.uptimeSeconds);
  $("#hostname").textContent = sample.host.name;
  $("#gpuCount").textContent = `${sample.gpus.length} GPU detectadas`;
  $("#gpus").innerHTML = sample.gpus.length
    ? sample.gpus
        .map((gpu) => {
          const memory = gpu.memoryTotalMiB
            ? (gpu.memoryUsedMiB / gpu.memoryTotalMiB) * 100
            : 0;
          return `<article class="gpu"><div class="card-head"><b>GPU ${gpu.index}</b><span>${escapeHtml(gpu.pstate)}</span></div><div class="temp">${gpu.temperatureC ?? "—"}°</div><div class="kv"><span>CORE</span><b>${percent(gpu.utilizationPercent)}</b></div>${bar(gpu.utilizationPercent)}<div class="kv"><span>VRAM</span><b>${number(gpu.memoryUsedMiB)} / ${number(gpu.memoryTotalMiB)} MiB</b></div>${bar(memory)}<div class="kv"><span>POWER</span><b>${gpu.powerDrawW ?? "—"} W</b></div><div class="kv"><span>FAN</span><b>${percent(gpu.fanPercent)}</b></div><div class="kv"><span>PCIE</span><b>Gen${gpu.pcieGeneration ?? "—"} ×${gpu.pcieWidth ?? "—"}</b></div></article>`;
        })
        .join("")
    : '<article class="panel">No se detectó nvidia-smi.</article>';
  $("#disks").innerHTML = sample.disks
    .map(
      (disk) =>
        `<div class="data-row"><b>${escapeHtml(disk.mount)}</b><span>${percent(disk.percent)}</span><span>${bytes(disk.availableBytes)} libres</span></div>`,
    )
    .join("");
  $("#processes").innerHTML = sample.processes
    .map(
      (process) =>
        `<div class="data-row" title="${escapeHtml(process.command)}"><b>${escapeHtml(process.name)}</b><span>CPU ${percent(process.cpuPercent)}</span><span>RAM ${percent(process.memoryPercent)}</span></div>`,
    )
    .join("");
}
function renderInference(llama) {
  $("#generated").textContent = number(llama.generatedTokensTotal);
  $("#generationSpeed").textContent =
    llama.generatedTokensPerSecond == null
      ? "—"
      : llama.generatedTokensPerSecond.toFixed(1);
  $("#promptTokens").textContent = number(llama.promptTokensTotal);
  $("#promptSpeed").textContent =
    llama.promptTokensPerSecond == null
      ? "Sin velocidad"
      : `${llama.promptTokensPerSecond.toFixed(1)} tokens/s`;
  $("#requests").textContent =
    llama.requestsProcessing ??
    llama.slots.filter((slot) => slot.processing).length;
  $("#queue").textContent = `${llama.requestsDeferred ?? 0} en cola`;
  $("#model").textContent = llama.modelAlias || llama.modelPath || "Sin modelo";
  $("#build").textContent = llama.buildInfo || "";
  $("#llamaEndpoint").textContent = llama.baseUrl || "Endpoint desconocido";
  $("#slotSummary").textContent =
    `${llama.slots.filter((slot) => slot.processing).length} activos / ${llama.totalSlots ?? llama.slots.length} totales`;
  $("#slots").innerHTML = llama.slots.length
    ? llama.slots
        .map((slot) => {
          const total = slot.contextSize || llama.contextSize || 0,
            known = slot.contextUsed != null,
            used = slot.contextUsed ?? 0,
            fill = known && total ? (used / total) * 100 : 0;
          return `<article class="slot ${slot.processing ? "busy" : ""}"><div class="card-head"><b>SLOT ${slot.id ?? "—"}</b><span>${slot.processing ? "PROCESANDO" : "LIBRE"}</span></div><div class="context">${known ? number(used) : "—"} / ${number(total)}</div><div class="kv"><span>CONTEXTO</span><b>${known ? `${fill.toFixed(1)}%` : "NO EXPUESTO"}</b></div>${bar(fill)}<div class="kv"><span>DECODIFICADOS</span><b>${number(slot.decodedTokens)}</b></div><div class="kv"><span>GENERACIÓN</span><b>${slot.generatedTokensPerSecond == null ? "—" : `${slot.generatedTokensPerSecond.toFixed(1)} tok/s`}</b></div><div class="kv"><span>TEMPERATURA</span><b>${slot.temperature ?? "—"}</b></div><div class="kv"><span>MAX TOKENS</span><b>${slot.maxTokens ?? "—"}</b></div></article>`;
        })
        .join("")
    : '<article class="panel">El endpoint /slots no está disponible.</article>';
  $("#parameters").className = "parameters";
  $("#parameters").innerHTML =
    Object.entries(llama.defaults)
      .map(
        ([key, value]) =>
          `<span class="parameter">${escapeHtml(key)}: <b>${escapeHtml(value)}</b></span>`,
      )
      .join("") || "Sin datos de /props";
}
async function refresh() {
  try {
    const { sample } = await api("/api/status");
    if (sample) {
      renderSystem(sample);
      renderInference(sample.llama);
    }
    $("#connection").className = "connection online";
    $("#connection span").textContent = "En línea";
  } catch {
    $("#connection").className = "connection offline";
    $("#connection span").textContent = "Sin conexión";
  }
}
async function loadEvents() {
  const events = await api("/api/events");
  $("#eventList").innerHTML = events.length
    ? events
        .map(
          (event) =>
            `<article class="feed-item"><span class="time">${new Date(event.recorded_at).toLocaleString()}</span><span class="badge ${event.severity}">${escapeHtml(event.severity)}</span><div><b>${escapeHtml(event.message)}</b><p>${escapeHtml(event.source)} · ${escapeHtml(event.code)}</p></div></article>`,
        )
        .join("")
    : '<article class="panel">No hay eventos.</article>';
}
async function loadIncidents() {
  const incidents = await api("/api/incidents");
  $("#incidentList").innerHTML = incidents.length
    ? incidents
        .map((item) => {
          const outage = item.title.startsWith("Apagado o reinicio")
            ? ` · Sin telemetría durante ${elapsed(item.started_at, item.created_at)}`
            : "";
          return `<article class="feed-item"><span class="time">${new Date(item.started_at).toLocaleString()}</span><span class="badge ${item.severity}">${escapeHtml(item.status)}</span><div><b>${escapeHtml(item.title)}</b><p>Causa: ${escapeHtml(item.reason || "Sin determinar")} · Resolución: ${escapeHtml(item.resolution || "Pendiente")}${outage}</p></div><div class="actions"><button data-snapshot="${item.id}">Analizar estado previo</button>${item.status !== "resolved" ? `<button data-resolve="${item.id}">Resolver</button>` : ""}</div></article>`;
        })
        .join("")
    : '<article class="panel">No hay incidentes.</article>';
  $$("[data-resolve]").forEach(
    (button) =>
      (button.onclick = () => resolveIncident(button.dataset.resolve)),
  );
  $$("[data-snapshot]").forEach(
    (button) =>
      (button.onclick = () => {
        const item = incidents.find(
          (candidate) => String(candidate.id) === button.dataset.snapshot,
        );
        if (item) showSnapshot(item.id, item.title);
      }),
  );
}

function elapsed(from, to) {
  const seconds = Math.max(0, (Date.parse(to) - Date.parse(from)) / 1000);
  if (seconds < 60) return `${Math.round(seconds)} s`;
  if (seconds < 3600) return `${Math.round(seconds / 60)} min`;
  return `${(seconds / 3600).toFixed(1)} h`;
}

async function showSnapshot(id, title = "Estado guardado") {
  const evidence = await api(`/api/incidents/${id}/evidence`);
  const sample = evidence.latest;
  if (!sample?.recordedAt) {
    alert("Este incidente no tiene un estado previo guardado.");
    return;
  }
  $("#snapshotTitle").textContent = title;
  $("#snapshotTime").textContent = new Date(sample.recordedAt).toLocaleString();
  const maxGpuTemp = sample.gpus
    .map((gpu) => gpu.temperatureC)
    .filter((value) => value != null)
    .reduce((max, value) => Math.max(max, value), 0);
  const maxDisk = sample.disks.reduce(
    (max, disk) => Math.max(max, disk.percent),
    0,
  );
  $("#snapshotSummary").innerHTML = [
    [
      "CPU",
      percent(sample.cpu.percent),
      `${sample.cpu.temperatureC ?? "—"} °C`,
    ],
    [
      "RAM",
      percent(sample.memory.percent),
      bytes(sample.memory.availableBytes) + " libres",
    ],
    [
      "GPU máx.",
      maxGpuTemp ? `${maxGpuTemp} °C` : "—",
      `${sample.gpus.length} detectadas`,
    ],
    [
      "Disco máx.",
      percent(maxDisk),
      `${sample.processes.length} procesos guardados`,
    ],
  ]
    .map(
      ([label, value, detail]) =>
        `<article><label>${label}</label><strong>${value}</strong><small>${detail}</small></article>`,
    )
    .join("");
  $("#snapshotTimeline").innerHTML = evidence.timeline
    .map((point) => {
      const gpuTemp = point.gpus
        .map((gpu) => gpu.temperatureC)
        .filter((value) => value != null)
        .reduce((max, value) => Math.max(max, value), 0);
      const disk = point.disks.reduce(
        (max, item) => Math.max(max, item.percent),
        0,
      );
      return `<tr><td>${new Date(point.recordedAt).toLocaleTimeString()}</td><td>${percent(point.cpu.percent)}</td><td>${point.cpu.temperatureC ?? "—"} °C</td><td>${percent(point.memory.percent)}</td><td>${gpuTemp || "—"} °C</td><td>${percent(disk)}</td></tr>`;
    })
    .join("");
  $("#snapshotCount").textContent =
    `${evidence.timeline.length} muestras previas conservadas permanentemente`;
  $("#snapshotBody").textContent = JSON.stringify(sample, null, 2);
  $("#snapshotDialog").showModal();
}
async function resolveIncident(id) {
  const resolution = prompt("Resolución aplicada:");
  if (resolution == null) return;
  await api(`/api/incidents/${id}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      status: "resolved",
      endedAt: new Date().toISOString(),
      resolution,
    }),
  });
  await loadIncidents();
}
async function loadLogs() {
  const data = await api("/api/llama-log?lines=600");
  $("#logBox").textContent = data.lines.length
    ? data.lines.join("\n")
    : `No hay log disponible. Ruta: ${data.path || "ninguna"}`;
  $("#logBox").scrollTop = $("#logBox").scrollHeight;
}
$$(".tab").forEach(
  (button) =>
    (button.onclick = () => {
      $$(".tab,.view").forEach((element) => element.classList.remove("active"));
      button.classList.add("active");
      $(`#${button.dataset.view}`).classList.add("active");
      if (button.dataset.view === "events") loadEvents();
      if (button.dataset.view === "incidents") loadIncidents();
      if (button.dataset.view === "logs") loadLogs();
    }),
);
const dialog = $("#incidentDialog");
$("#newIncident").onclick = () => dialog.showModal();
$("[data-close]").onclick = () => dialog.close();
$("[data-close-snapshot]").onclick = () => $("#snapshotDialog").close();
$("#refreshEvents").onclick = loadEvents;
$("#refreshLogs").onclick = loadLogs;
$("#incidentForm").onsubmit = async (event) => {
  event.preventDefault();
  const payload = Object.fromEntries(new FormData(event.currentTarget));
  await api("/api/incidents", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  event.currentTarget.reset();
  dialog.close();
  await loadIncidents();
};
refresh();
setInterval(refresh, 5000);

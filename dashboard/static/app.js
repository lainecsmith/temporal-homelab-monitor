// The only file that touches the DOM, the network, and timers. All HTML comes from render.js.
import { renderBanner, renderFleet, renderHost, renderNotFound, islandLayout, mapHeight } from "./render.js";
import { DEFAULT_CHARACTERS, resolveCharacters, poseIndex } from "./characters.js";

const POLL_MS = 10_000;          // how often the page re-reads the API (the API polls Temporal on its own schedule)
const SETTLE_MS = 4_000;         // after a signal, give the host time to collect before asking for fresh data
const NOTICE_MS = 10_000;
const HISTORY_LIMIT = 36;

const root = document.getElementById("app");
const state = {
  fleet: null,          // /api/hosts payload
  detail: undefined,    // host payload; undefined = loading, null = unknown host
  controlPlane: null,   // /api/health, for the detail view's banner
  filter: "all",
  apiError: null,       // set when the dashboard service itself can't be reached
  notice: null,
  busy: [],
  expandPackages: false,
  expandContainers: {},
  html: "",
  characters: resolveCharacters(DEFAULT_CHARACTERS),
  history: {},          // host -> [{cpu, mem, disk}] from real snapshots this session
};

const motion = {
  a: { t: 0.08, dir: 1, wait: 0 },
  b: { t: 0.62, dir: -1, wait: 40 },
};

async function loadCharacterSet() {
  try {
    const cfg = await api("/api/characters");
    state.characters = resolveCharacters(cfg);
  } catch {
    state.characters = resolveCharacters(DEFAULT_CHARACTERS);
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function api(path, options) {
  let res;
  try {
    res = await fetch(path, options);
  } catch {
    throw new Error("The dashboard service didn't respond.");
  }
  if (!res.ok) {
    let message = `Request failed (${res.status}).`;
    try { message = String((await res.json()).detail || message); } catch { /* keep the generic message */ }
    throw Object.assign(new Error(message), { status: res.status });
  }
  return res.json();
}

function route() {
  const m = /^#\/host\/(.+)$/.exec(location.hash);
  if (!m) return { view: "fleet" };
  try { return { view: "host", name: decodeURIComponent(m[1]) }; } catch { return { view: "host", name: m[1] }; }
}

function rememberMetrics(host) {
  const m = host && host.metrics;
  if (!host || !m) return;
  const list = state.history[host.host] || [];
  const last = list[list.length - 1];
  const sample = { cpu: m.cpu_pct, mem: m.mem_pct, disk: m.disk_used_pct };
  if (!last || last.cpu !== sample.cpu || last.mem !== sample.mem || last.disk !== sample.disk) {
    list.push(sample);
    if (list.length > HISTORY_LIMIT) list.shift();
    state.history[host.host] = list;
  }
}

// ---------------------------------------------------------------- render

function currentHtml() {
  const r = route(), now = Date.now();
  const common = {
    now, apiError: state.apiError, notice: state.notice, busy: state.busy,
    expandPackages: state.expandPackages, expandContainers: state.expandContainers,
    characters: state.characters,
  };
  if (r.view === "fleet") {
    if (state.fleet) return renderFleet(state.fleet, { ...common, filter: state.filter });
    return state.apiError ? renderBanner(null, { apiError: state.apiError }) : `<p class="muted">Loading…</p>`;
  }
  if (state.detail) {
    return renderHost(state.detail, { ...common, controlPlane: state.controlPlane, history: state.history[state.detail.host] });
  }
  if (state.detail === null) return renderNotFound(r.name);
  return `<a class="back" href="#/">Back to overworld</a>` +
    (state.apiError ? renderBanner(null, { apiError: state.apiError }) : `<p class="muted">Loading…</p>`);
}

function render() {
  const html = currentHtml();
  if (html === state.html) {
    paintActors();
    return;
  }
  const a = document.activeElement && document.activeElement.dataset;
  root.innerHTML = html;
  state.html = html;
  if (a && a.action && root.querySelector) {
    const same = [...root.querySelectorAll("[data-action]")].find(
      (el) => el.dataset.action === a.action && el.dataset.host === a.host && el.dataset.value === a.value);
    if (same) same.focus();
  }
  paintActors();
}

// ---------------------------------------------------------------- overworld animation

function pathPoints() {
  if (!state.fleet || !state.fleet.hosts.length) return [{ x: 20, y: 70 }, { x: 80, y: 70 }];
  const layout = islandLayout(state.fleet.hosts.length);
  return layout.map((p) => ({ x: p.x, y: p.y }));
}

function pointOnPath(points, t) {
  if (points.length === 1) return points[0];
  const clamped = Math.max(0, Math.min(0.999, t));
  const seg = clamped * (points.length - 1);
  const i = Math.floor(seg);
  const f = seg - i;
  const a = points[i], b = points[Math.min(points.length - 1, i + 1)];
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
}

function setPose(el, pose) {
  if (!el) return;
  const sprite = el.classList && el.classList.contains("sprite") ? el : el.querySelector(".sprite");
  if (!sprite) return;
  const chars = state.characters;
  const idx = poseIndex(chars, pose);
  const cols = chars.sheet.columns || 3;
  sprite.dataset.pose = pose;
  sprite.style.setProperty("--col", String(idx % cols));
  sprite.style.setProperty("--row", String(Math.floor(idx / cols)));
}

function paintActors() {
  const mobile = typeof window.matchMedia === "function" && window.matchMedia("(max-width: 720px)").matches;
  const reduced = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const points = pathPoints();
  for (const who of ["a", "b"]) {
    const el = root.querySelector && root.querySelector(`.actor[data-actor="${who}"]`);
    if (!el) continue;
    const m = motion[who];
    if (mobile || reduced) {
      el.style.left = who === "a" ? "28%" : "62%";
      el.style.top = "auto";
      el.style.bottom = "8px";
      setPose(el, "idle");
      continue;
    }
    const p = pointOnPath(points, m.t);
    el.style.left = `${p.x}%`;
    el.style.top = `${p.y}%`;
    el.style.bottom = "auto";
    const walking = m.wait <= 0;
    const pose = walking ? ((Math.floor(m.t * 40) % 2) ? "walk1" : "walk2") : (m.wait > 20 ? "idle" : "jump");
    setPose(el, pose);
    el.classList.toggle("flip", m.dir < 0);
  }
}

function tickActors() {
  const mobile = typeof window.matchMedia === "function" && window.matchMedia("(max-width: 720px)").matches;
  if (!mobile) {
    for (const who of ["a", "b"]) {
      const m = motion[who];
      if (m.wait > 0) { m.wait -= 1; continue; }
      m.t += 0.004 * m.dir;
      if (m.t >= 1) { m.t = 1; m.dir = -1; m.wait = 50; }
      if (m.t <= 0) { m.t = 0; m.dir = 1; m.wait = 50; }
    }
  }
  paintActors();
  if (typeof requestAnimationFrame === "function") requestAnimationFrame(tickActors);
}

// ---------------------------------------------------------------- data

async function load() {
  const r = route();
  try {
    if (r.view === "fleet") {
      state.fleet = await api("/api/hosts");
      for (const h of state.fleet.hosts || []) rememberMetrics(h);
    } else {
      const [detail, health] = await Promise.all([
        api(`/api/hosts/${encodeURIComponent(r.name)}`).catch((e) => { if (e.status === 404) return null; throw e; }),
        api("/api/health"),
      ]);
      state.detail = detail;
      state.controlPlane = health;
      if (detail) rememberMetrics(detail);
    }
    state.apiError = null;
  } catch (e) {
    state.apiError = e.message;
  }
  render();
}

function setNotice(notice) {
  state.notice = notice;
  render();
  setTimeout(() => { if (state.notice === notice) { state.notice = null; render(); } }, NOTICE_MS);
}

async function retry() {
  try { await api("/api/poll", { method: "POST" }); } catch { /* load() reports the problem */ }
  await load();
}

async function signalHosts(names, kind) {
  const path = kind === "refresh" ? "refresh" : "check-updates";
  const keys = [...names.map((n) => `${n}:${kind}`), ...(names.length > 1 ? [`all:${kind}`] : [])];
  state.busy.push(...keys);
  render();
  let queued = false;
  const failures = [];
  await Promise.all(names.map(async (n) => {
    try {
      const res = await api(`/api/hosts/${encodeURIComponent(n)}/${path}`, { method: "POST" });
      queued = queued || res.queued;
    } catch (e) {
      failures.push(`${n}: ${e.message}`);
    }
  }));
  if (failures.length) {
    setNotice({ tone: "warn", text: `Couldn't send the request. ${failures.join(" ")}` });
  } else if (queued) {
    setNotice({ tone: "warn", text: "The controller is down. Your request is queued and will run when it's back." });
  } else {
    setNotice({ tone: "", text: kind === "refresh" ? "Refresh requested." : "Update check started. It can take a few minutes." });
    await sleep(SETTLE_MS);
    try { await api("/api/poll", { method: "POST" }); } catch { /* the next regular load will show the state */ }
  }
  state.busy = state.busy.filter((k) => !keys.includes(k));
  await load();
}

// ---------------------------------------------------------------- events

root.addEventListener("click", (event) => {
  const el = event.target.closest("[data-action]");
  if (!el) return;
  const { action, host, value } = el.dataset;
  const name = host ? decodeURIComponent(host) : null;
  const allHosts = () => (state.fleet ? state.fleet.hosts.map((h) => h.host) : []);
  if (action === "filter") { state.filter = value; render(); }
  else if (action === "toggle-packages") { state.expandPackages = !state.expandPackages; render(); }
  else if (action === "toggle-container") {
    state.expandContainers = { ...state.expandContainers, [value]: !state.expandContainers[value] };
    render();
  }
  else if (action === "retry") retry();
  else if (action === "refresh" && name) signalHosts([name], "refresh");
  else if (action === "check-updates" && name) signalHosts([name], "check");
  else if (action === "refresh-all") signalHosts(allHosts(), "refresh");
  else if (action === "check-all") signalHosts(allHosts(), "check");
});

window.addEventListener("hashchange", () => {
  state.detail = undefined;
  state.notice = null;
  state.expandPackages = false;
  state.expandContainers = {};
  window.scrollTo(0, 0);
  render();
  load();
});
document.addEventListener("visibilitychange", () => { if (!document.hidden) load(); });
setInterval(() => { if (!document.hidden) load(); }, POLL_MS);

if (typeof requestAnimationFrame === "function") requestAnimationFrame(tickActors);
loadCharacterSet().then(() => load());

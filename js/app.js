// Logique principale du dashboard. Suppose config.js / pkce.js / auth.js
// deja charges, ainsi que le client Supabase UMD (variable globale `supabase`).

const sb = supabase.createClient(EVE_CONFIG.SUPABASE_URL, EVE_CONFIG.SUPABASE_ANON_KEY);
const TABLE = "blueprint_reservations";

let state = {
  session: null,
  blueprints: [],
  materials: {}, // type_id -> quantity possedee
  jobs: [], // jobs ESI actifs (avec end_date)
  reservations: {}, // blueprint id -> { status, reserved_by_name, reserved_by_id, updated_at }
};

function toast(message) {
  const el = document.getElementById("toast");
  el.textContent = message;
  el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 3000);
}

function formatDuration(totalSeconds) {
  if (totalSeconds <= 0) return "termine";
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

const STATUS_LABEL = { libre: "Libre", en_cours: "Reserve", termine: "Termine" };

// ---------------------------------------------------------------- data load

async function loadJson(path) {
  try {
    const resp = await fetch(path, { cache: "no-store" });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    return await resp.json();
  } catch (err) {
    console.warn(`Impossible de charger ${path} :`, err.message);
    return null;
  }
}

async function loadStaticData() {
  const [blueprints, materials, jobs] = await Promise.all([
    loadJson("data/blueprints.json"),
    loadJson("data/materials.json"),
    loadJson("data/jobs.json"),
  ]);

  state.blueprints = (blueprints && blueprints.items) || [];

  const materialItems = (materials && materials.items) || [];
  state.materials = Object.fromEntries(materialItems.map((m) => [m.type_id, m.quantity]));

  state.jobs = (jobs && jobs.jobs) || [];
}

async function loadReservations() {
  const { data, error } = await sb.from(TABLE).select("*");
  if (error) {
    console.warn("Lecture Supabase impossible :", error.message);
    state.reservations = {};
    return;
  }
  state.reservations = Object.fromEntries((data || []).map((r) => [r.id, r]));
}

async function upsertReservation(id, patch) {
  const row = { id, updated_at: new Date().toISOString(), ...patch };
  const { error } = await sb.from(TABLE).upsert(row);
  if (error) {
    toast(`Erreur : ${error.message}`);
    return false;
  }
  state.reservations[id] = { ...state.reservations[id], ...row };
  return true;
}

// -------------------------------------------------------------- interactions

async function reserveJob(id) {
  const s = state.session;
  if (!s) return;
  const ok = await upsertReservation(id, {
    status: "en_cours",
    reserved_by_name: s.characterName,
    reserved_by_id: s.characterId,
  });
  if (ok) { toast("Blueprint reserve."); renderAll(); }
}

async function releaseJob(id) {
  const ok = await upsertReservation(id, { status: "libre", reserved_by_name: null, reserved_by_id: null });
  if (ok) { toast("Blueprint libere."); renderAll(); }
}

async function finishJob(id) {
  const s = state.session;
  const ok = await upsertReservation(id, {
    status: "termine",
    reserved_by_name: s.characterName,
    reserved_by_id: s.characterId,
  });
  if (ok) { toast("Marque comme termine."); renderAll(); }
}

// -------------------------------------------------------------------- render

function renderNav() {
  const el = document.getElementById("nav-session");
  const s = state.session;
  if (s) {
    el.innerHTML = `
      <span class="char-name">${s.characterName}</span>
      <span class="corp-tag">corp #${s.corporationId}</span>
      <button class="secondary" id="logout-btn">Deconnexion</button>
    `;
    document.getElementById("logout-btn").addEventListener("click", EveAuth.logout);
  } else {
    el.innerHTML = `<button id="login-btn">Se connecter</button>`;
    document.getElementById("login-btn").addEventListener("click", () => EveAuth.login("member"));
  }
}

function findActiveJobFor(blueprint) {
  return state.jobs.find((j) => j.type_id === blueprint.type_id && j.status === "active");
}

function renderQueue() {
  const container = document.getElementById("queue");
  container.innerHTML = "";

  state.blueprints.forEach((bp) => {
    const reservation = state.reservations[bp.id] || { status: "libre" };
    const status = reservation.status || "libre";
    const isMine = state.session && reservation.reserved_by_id === state.session.characterId;
    const activeJob = findActiveJobFor(bp);

    const card = document.createElement("div");
    card.className = "job-card";
    card.dataset.status = status;

    let timerHtml;
    if (activeJob) {
      const remaining = (new Date(activeJob.end_date).getTime() - Date.now()) / 1000;
      timerHtml = `<div class="timer">Fin dans ${formatDuration(remaining)} (job ESI actif)</div>`;
    } else {
      timerHtml = `<div class="timer">Duree estimee : ${formatDuration(bp.build_time_seconds)}</div>`;
    }

    const materialsHtml = bp.materials
      .map((m) => {
        const owned = state.materials[m.type_id] || 0;
        const missing = owned < m.qty;
        return `<li class="${missing ? "missing" : ""}"><span>${m.name}</span><span class="qty">x${m.qty.toLocaleString("fr-FR")}</span></li>`;
      })
      .join("");

    let actionsHtml = "";
    if (!state.session) {
      actionsHtml = `<div class="job-meta">Connecte-toi pour interagir.</div>`;
    } else if (status === "libre") {
      actionsHtml = `<div class="job-actions"><button data-action="reserve">Reserver</button></div>`;
    } else if (status === "en_cours" && isMine) {
      actionsHtml = `<div class="job-actions"><button data-action="finish">Marquer termine</button><button class="secondary" data-action="release">Liberer</button></div>`;
    } else if (status === "en_cours") {
      actionsHtml = `<div class="job-meta">Reserve par ${reservation.reserved_by_name}</div>`;
    } else if (status === "termine") {
      actionsHtml = `<div class="job-actions"><button class="secondary" data-action="release">Reouvrir</button></div>
        <div class="job-meta">Termine par ${reservation.reserved_by_name || "?"}</div>`;
    }

    card.innerHTML = `
      <div class="job-head">
        <span class="job-name">${bp.name}</span>
        <div class="job-head-right">
          <span class="status-badge ${status}"><span class="dot"></span>${STATUS_LABEL[status]}</span>
          <span class="chevron">&#9660;</span>
        </div>
      </div>
      <div class="job-body">
        <ul class="material-list">${materialsHtml}</ul>
        ${timerHtml}
        ${actionsHtml}
      </div>
    `;

    card.querySelector(".job-head").addEventListener("click", () => card.classList.toggle("open"));

    const reserveBtn = card.querySelector('[data-action="reserve"]');
    if (reserveBtn) reserveBtn.addEventListener("click", (e) => { e.stopPropagation(); reserveJob(bp.id); });
    const finishBtn = card.querySelector('[data-action="finish"]');
    if (finishBtn) finishBtn.addEventListener("click", (e) => { e.stopPropagation(); finishJob(bp.id); });
    const releaseBtn = card.querySelector('[data-action="release"]');
    if (releaseBtn) releaseBtn.addEventListener("click", (e) => { e.stopPropagation(); releaseJob(bp.id); });

    container.appendChild(card);
  });

  if (state.blueprints.length === 0) {
    container.innerHTML = `<div class="empty-note">Aucun blueprint dans data/blueprints.json.</div>`;
  }
}

function renderMaterials() {
  const required = {}; // type_id -> { name, qty }
  state.blueprints
    .filter((bp) => (state.reservations[bp.id]?.status || "libre") !== "termine")
    .forEach((bp) => {
      bp.materials.forEach((m) => {
        if (!required[m.type_id]) required[m.type_id] = { name: m.name, qty: 0 };
        required[m.type_id].qty += m.qty;
      });
    });

  const ownedRows = [];
  const missingRows = [];

  Object.entries(required).forEach(([typeId, info]) => {
    const owned = state.materials[typeId] || 0;
    ownedRows.push(`<div class="mat-row"><span>${info.name}</span><span>${owned.toLocaleString("fr-FR")}</span></div>`);
    const missing = info.qty - owned;
    if (missing > 0) {
      missingRows.push(`<div class="mat-row"><span>${info.name}</span><span>${missing.toLocaleString("fr-FR")}</span></div>`);
    }
  });

  document.getElementById("owned-list").innerHTML = ownedRows.join("") || `<div class="empty-note">Rien a afficher.</div>`;
  document.getElementById("missing-list").innerHTML = missingRows.join("") || `<div class="empty-note">Rien ne manque.</div>`;
}

function renderFinished() {
  const rows = Object.entries(state.reservations)
    .filter(([, r]) => r.status === "termine")
    .map(([id, r]) => {
      const bp = state.blueprints.find((b) => b.id === id);
      const date = r.updated_at ? new Date(r.updated_at).toLocaleString("fr-FR") : "";
      return `<div class="finished-row"><span class="name">${bp ? bp.name : id}</span><span class="meta">${r.reserved_by_name || "?"} — ${date}</span></div>`;
    });

  document.getElementById("finished-list").innerHTML = rows.join("") || `<div class="empty-note">Aucun produit fini pour l'instant.</div>`;
}

function renderAll() {
  renderNav();
  renderQueue();
  renderMaterials();
  renderFinished();
}

// ------------------------------------------------------------------- boot

async function boot() {
  state.session = EveAuth.getSession();
  renderNav();

  const gate = document.getElementById("gate");
  const layout = document.getElementById("layout");

  if (!state.session) {
    gate.style.display = "block";
    layout.style.display = "none";
    document.getElementById("gate-login").addEventListener("click", () => EveAuth.login("member"));
    return;
  }

  gate.style.display = "none";
  layout.style.display = "grid";

  await Promise.all([loadStaticData(), loadReservations()]);
  renderAll();
}

boot();

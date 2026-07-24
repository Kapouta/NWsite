// Script de synchro ESI -> data/materials.json + data/jobs.json
// Execute par .github/workflows/sync-eve-data.yml (Node 20, fetch natif).
//
// Variables d'environnement attendues :
//   EVE_CLIENT_ID      client_id de l'appli SSO (PKCE, pas de secret)
//   EVE_REFRESH_TOKEN  refresh token du personnage "sync" (secret repo)
//   CORP_ID            id de la corporation (variable repo, non sensible)

import { writeFile, readFile } from "node:fs/promises";

const CLIENT_ID = process.env.EVE_CLIENT_ID;
const REFRESH_TOKEN = process.env.EVE_REFRESH_TOKEN;
const CORP_ID = process.env.CORP_ID;

if (!CLIENT_ID || !REFRESH_TOKEN || !CORP_ID) {
  console.error("Variables d'environnement manquantes (EVE_CLIENT_ID / EVE_REFRESH_TOKEN / CORP_ID).");
  process.exit(1);
}

function decodeJwtPayload(jwt) {
  const payload = jwt.split(".")[1];
  const json = Buffer.from(payload, "base64url").toString("utf8");
  return JSON.parse(json);
}

async function getAccessToken() {
  const resp = await fetch("https://login.eveonline.com/v2/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: REFRESH_TOKEN,
      client_id: CLIENT_ID,
    }),
  });
  if (!resp.ok) throw new Error(`Refresh token invalide ou expire (HTTP ${resp.status}). Regenere-le via admin.html.`);
  const data = await resp.json();
  return data.access_token;
}

async function esiGetAllPages(path, token) {
  const first = await fetch(`https://esi.evetech.net/latest${path}${path.includes("?") ? "&" : "?"}datasource=tranquility`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!first.ok) throw new Error(`ESI ${path} -> HTTP ${first.status}`);
  const pages = parseInt(first.headers.get("x-pages") || "1", 10);
  let results = await first.json();

  for (let page = 2; page <= pages; page++) {
    const resp = await fetch(`https://esi.evetech.net/latest${path}${path.includes("?") ? "&" : "?"}datasource=tranquility&page=${page}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!resp.ok) throw new Error(`ESI ${path} page ${page} -> HTTP ${resp.status}`);
    results = results.concat(await resp.json());
  }
  return results;
}

async function resolveTypeNames(typeIds) {
  const names = {};
  const chunks = [];
  for (let i = 0; i < typeIds.length; i += 1000) chunks.push(typeIds.slice(i, i + 1000));

  for (const chunk of chunks) {
    const resp = await fetch("https://esi.evetech.net/latest/universe/names/?datasource=tranquility", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(chunk),
    });
    if (!resp.ok) throw new Error(`universe/names -> HTTP ${resp.status}`);
    const data = await resp.json();
    data.forEach((entry) => { names[entry.id] = entry.name; });
  }
  return names;
}

async function main() {
  const token = await getAccessToken();
  const { sub } = decodeJwtPayload(token);
  console.log(`Authentifie en tant que ${sub}`);

  // ---- Assets (materiaux possedes) ----
  const assets = await esiGetAllPages(`/corporations/${CORP_ID}/assets/`, token);
  const totals = {};
  for (const asset of assets) {
    totals[asset.type_id] = (totals[asset.type_id] || 0) + (asset.quantity || 1);
  }
  const typeIds = Object.keys(totals).map(Number);
  const names = await resolveTypeNames(typeIds);

  const materials = {
    generated_at: new Date().toISOString(),
    items: typeIds
      .map((id) => ({ type_id: id, name: names[id] || `Type #${id}`, quantity: totals[id] }))
      .sort((a, b) => b.quantity - a.quantity),
  };

  // ---- Jobs industriels actifs (pour les timers) ----
  const rawJobs = await esiGetAllPages(`/corporations/${CORP_ID}/industry/jobs/?include_completed=false`, token);
  const jobs = {
    generated_at: new Date().toISOString(),
    jobs: rawJobs.map((j) => ({
      job_id: j.job_id,
      type_id: j.product_type_id || j.blueprint_type_id,
      activity_id: j.activity_id,
      end_date: j.end_date,
      status: j.status,
    })),
  };

  await writeFile(new URL("../data/materials.json", import.meta.url), JSON.stringify(materials, null, 2));
  await writeFile(new URL("../data/jobs.json", import.meta.url), JSON.stringify(jobs, null, 2));

  console.log(`OK : ${materials.items.length} types de materiaux, ${jobs.jobs.length} jobs actifs.`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});

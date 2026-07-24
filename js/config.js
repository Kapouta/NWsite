// ==========================================================================
// A REMPLIR AVANT DE DEPLOYER — voir README.md pour le detail de chaque etape
// ==========================================================================
window.EVE_CONFIG = {
  // Client ID de ton appli EVE SSO (developers.eveonline.com), type "PKCE" / SPA
  CLIENT_ID: "b857a90dcbe24a8d8b4180d61001d800",

  // URL EXACTE de callback.html une fois deploye sur GitHub Pages
  // ex: https://tonpseudo.github.io/eve-industry-site/callback.html
  REDIRECT_URI: "https://Kapouta.github.io/NWsite/callback.html",

  // ID de la corporation autorisee a se connecter et interagir
  CORP_ID: 98817697,

  // Scopes demandes lors du login d'un membre normal (login d'identite seule,
  // aucun scope sensible requis puisque la lecture des assets/blueprints se
  // fait via le compte "sync" cote GitHub Actions, pas via chaque membre)
  MEMBER_SCOPES: "",

  // Scopes demandes lors du login "admin" (voir admin.html) pour generer le
  // refresh token utilise par le workflow de synchronisation ESI
  ADMIN_SCOPES: [
    "esi-assets.read_corporation_assets.v1",
    "esi-industry.read_corporation_jobs.v1",
    "esi-corporations.read_blueprints.v1",
  ].join(" "),

  // Projet Supabase (gratuit) utilise pour stocker les reservations de BP
  // partagees entre membres. Voir sql/schema.sql pour creer la table.
  SUPABASE_URL: "https://iykllgjaxyrtqwtiutiv.supabase.co",
  SUPABASE_ANON_KEY: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Iml5a2xsZ2pheHlydHF3dGl1dGl2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODQ4OTc5MDQsImV4cCI6MjEwMDQ3MzkwNH0.B1_p4xDyqBMGB_CUYDAIMspCw_Mb1V3DrIGay0TCxJM",
};

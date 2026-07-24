// Gestion de la session EVE SSO (login membre, verification de la corpo).
// N'importe quel Capsuleer peut lancer le flow OAuth ; seuls les membres de
// EVE_CONFIG.CORP_ID sont ensuite acceptes par l'app (verifie via l'endpoint
// public ESI /characters/{id}/, aucun scope requis pour ca).

const EveAuth = (() => {
  const SESSION_KEY = "eve_industry_session";
  const OAUTH_STATE_KEY = "eve_industry_oauth_state";
  const OAUTH_VERIFIER_KEY = "eve_industry_oauth_verifier";
  const OAUTH_MODE_KEY = "eve_industry_oauth_mode"; // "member" ou "admin"

  const AUTHORIZE_URL = "https://login.eveonline.com/v2/oauth/authorize";
  const TOKEN_URL = "https://login.eveonline.com/v2/oauth/token";

  function getSession() {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    try {
      const session = JSON.parse(raw);
      if (session.expires_at && Date.now() > session.expires_at) {
        clearSession();
        return null;
      }
      return session;
    } catch {
      return null;
    }
  }

  function setSession(session) {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  }

  function clearSession() {
    sessionStorage.removeItem(SESSION_KEY);
  }

  // Lance la redirection vers EVE SSO. mode = "member" (scopes minimaux) ou
  // "admin" (scopes elargis, utilise seulement par admin.html pour generer
  // le refresh token du workflow de synchro).
  async function login(mode = "member") {
    const { verifier, challenge } = await createPkcePair();
    const state = randomString(24);

    sessionStorage.setItem(OAUTH_VERIFIER_KEY, verifier);
    sessionStorage.setItem(OAUTH_STATE_KEY, state);
    sessionStorage.setItem(OAUTH_MODE_KEY, mode);

    const scopes = mode === "admin" ? EVE_CONFIG.ADMIN_SCOPES : EVE_CONFIG.MEMBER_SCOPES;

    const params = new URLSearchParams({
      response_type: "code",
      redirect_uri: EVE_CONFIG.REDIRECT_URI,
      client_id: EVE_CONFIG.CLIENT_ID,
      scope: scopes,
      state,
      code_challenge: challenge,
      code_challenge_method: "S256",
    });

    window.location.href = `${AUTHORIZE_URL}?${params.toString()}`;
  }

  function logout() {
    clearSession();
    window.location.href = "index.html";
  }

  // Appele depuis callback.html une fois revenu d'EVE SSO avec ?code=&state=
  async function handleCallback() {
    const url = new URL(window.location.href);
    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state");
    const error = url.searchParams.get("error");

    const expectedState = sessionStorage.getItem(OAUTH_STATE_KEY);
    const verifier = sessionStorage.getItem(OAUTH_VERIFIER_KEY);
    const mode = sessionStorage.getItem(OAUTH_MODE_KEY) || "member";

    if (error) throw new Error(`EVE SSO a renvoye une erreur : ${error}`);
    if (!code || !state) throw new Error("Reponse EVE SSO incomplete (code/state manquant).");
    if (state !== expectedState) throw new Error("Le parametre state ne correspond pas (anti-CSRF). Relance le login.");

    const body = new URLSearchParams({
      grant_type: "authorization_code",
      code,
      client_id: EVE_CONFIG.CLIENT_ID,
      code_verifier: verifier,
    });

    const resp = await fetch(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });

    if (!resp.ok) throw new Error(`Echec de l'echange de token EVE SSO (HTTP ${resp.status}).`);
    const tokenData = await resp.json();

    const payload = decodeJwtPayload(tokenData.access_token);
    const characterId = characterIdFromSub(payload.sub);
    const characterName = payload.name;

    if (mode === "admin") {
      return { mode, characterId, characterName, refreshToken: tokenData.refresh_token };
    }

    // Verification de la corpo via l'endpoint public ESI (pas de scope requis)
    const charResp = await fetch(`https://esi.evetech.net/latest/characters/${characterId}/?datasource=tranquility`);
    if (!charResp.ok) throw new Error("Impossible de verifier la corporation du personnage aupres d'ESI.");
    const charInfo = await charResp.json();

    if (charInfo.corporation_id !== EVE_CONFIG.CORP_ID) {
      throw new Error(`${characterName} n'appartient pas a la corporation autorisee.`);
    }

    setSession({
      characterId,
      characterName,
      corporationId: charInfo.corporation_id,
      expires_at: Date.now() + (tokenData.expires_in - 30) * 1000,
    });

    return { mode, characterId, characterName };
  }

  return { getSession, login, logout, handleCallback };
})();

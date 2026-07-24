// Utilitaires PKCE (Proof Key for Code Exchange) + decodage JWT.
// Aucune dependance externe : tout repose sur les Web Crypto API du navigateur.

function base64UrlEncode(buffer) {
  let bytes;
  if (buffer instanceof ArrayBuffer) {
    bytes = new Uint8Array(buffer);
  } else {
    bytes = buffer; // deja un Uint8Array
  }
  let str = "";
  for (let i = 0; i < bytes.byteLength; i++) str += String.fromCharCode(bytes[i]);
  return btoa(str).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function randomString(length = 64) {
  const arr = new Uint8Array(length);
  crypto.getRandomValues(arr);
  return base64UrlEncode(arr);
}

async function sha256(plain) {
  const encoder = new TextEncoder();
  const data = encoder.encode(plain);
  return await crypto.subtle.digest("SHA-256", data);
}

async function createPkcePair() {
  const verifier = randomString(64);
  const challenge = base64UrlEncode(await sha256(verifier));
  return { verifier, challenge };
}

// Decode (sans verification de signature) le payload d'un JWT.
// Suffisant ici car le token vient directement d'un echange TLS avec
// login.eveonline.com — on ne fait pas confiance a un JWT fourni par un tiers.
function decodeJwtPayload(jwt) {
  const payload = jwt.split(".")[1];
  const json = atob(payload.replace(/-/g, "+").replace(/_/g, "/"));
  return JSON.parse(decodeURIComponent(escape(json)));
}

// Le "sub" d'un token EVE SSO est au format "CHARACTER:EVE:123456789"
function characterIdFromSub(sub) {
  const parts = sub.split(":");
  return parseInt(parts[parts.length - 1], 10);
}

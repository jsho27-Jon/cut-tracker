/* FitCo sign-in broker — a Cloudflare Worker (free plan).
 *
 * Why it exists: a static GitHub Pages app can only get 1-hour Google access tokens, and silent
 * renewal in the browser needs a pop-up that phones block outside a tap. This Worker does Google's
 * "web server" sign-in once, keeps the long-lived refresh token (encrypted, never sent to the
 * phone), and hands the apps a fresh 1-hour access token whenever they ask.
 *
 * Routes
 *   GET  /login?return=<app url>   → redirects to Google's consent screen. Writes nothing: what it needs later travels in the
 *                                    encrypted `state`, so strangers opening this address cannot use up the free daily writes
 *   GET  /callback                 → Google sends the user back here; stores the refresh token,
 *                                    then returns to the app with a one-time #fitco_code=…
 *   POST /exchange { code, verifier } → { session, access_token, expires_in }. Only the browser that started the
 *                                    sign-in has the verifier, so a link opened on another device is useless.
 *   POST /token   (Authorization: Bearer <session>) → { access_token, expires_in }
 *   POST /logout  (Authorization: Bearer <session>) → revokes and forgets the refresh token
 *   GET  /health                   → "ok" when the storage and both secrets are in place, else 503. The app asks this first and
 *                                    uses the Google window when it does not get an "ok"
 *
 * Bindings (wrangler.toml): SESSIONS (KV), vars GOOGLE_CLIENT_ID, ALLOWED_ORIGIN, SCOPES
 * Secrets (wrangler secret put): GOOGLE_CLIENT_SECRET, ENC_KEY (32 random bytes, base64)
 */
const GOOGLE_AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN = 'https://oauth2.googleapis.com/token';
const GOOGLE_REVOKE = 'https://oauth2.googleapis.com/revoke';
const GOOGLE_TIMEOUT_MS = 10000;
const STATE = 600;   // seconds to finish signing in at Google
const DAY = 86400, IDLE = 45 * DAY, LONGEST = 180 * DAY;   // seconds: forget unused sessions, and never keep one longer than this

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    try {
      if (req.method === 'OPTIONS') return cors(env, req, new Response(null, { status: 204 }));
      if (url.pathname === '/health') return cors(env, req, setUp(env) ? new Response('ok') : new Response('not set up', { status: 503 }));
      if (url.pathname === '/login' && req.method === 'GET') return await login(req, env, url);
      if (url.pathname === '/callback' && req.method === 'GET') return await callback(req, env, url);
      if (url.pathname === '/exchange' && req.method === 'POST') return cors(env, req, await exchange(req, env));
      if (url.pathname === '/token' && req.method === 'POST') return cors(env, req, await token(req, env));
      if (url.pathname === '/logout' && req.method === 'POST') return cors(env, req, await logout(req, env));
      return new Response('Not found', { status: 404 });
    } catch (e) {
      return cors(env, req, json({ error: 'server' }, 500));
    }
  }
};

/* ---------- routes ---------- */
async function login(req, env, url) {
  const ret = url.searchParams.get('return') || '';
  if (!allowedReturn(env, ret)) return page('Sign-in link is not valid', 'This sign-in can only return to the FitCo apps.', 400);
  const challenge = url.searchParams.get('challenge') || '';
  if (!/^[A-Za-z0-9_-]{43}$/.test(challenge)) return page('Update the app', 'Close The Fit Company, open it again, and tap Sign in.', 400);
  const state = await encrypt(env, JSON.stringify({ for: 'login', ret, challenge, exp: Date.now() + STATE * 1000 }));
  const p = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: url.origin + '/callback',
    response_type: 'code',
    scope: env.SCOPES,
    access_type: 'offline',          // ask for a refresh token
    prompt: 'consent',               // Google only returns a refresh token on a consent screen
    include_granted_scopes: 'true',
    state
  });
  const hint = url.searchParams.get('hint') || '';                // the account this browser already uses, if any
  if (/^[^\s@]{1,64}@[^\s@]{1,190}$/.test(hint)) p.set('login_hint', hint);
  return Response.redirect(GOOGLE_AUTH + '?' + p.toString(), 302);
}

async function callback(req, env, url) {
  const state = url.searchParams.get('state') || '';
  let saved = null;
  try { saved = JSON.parse(await decrypt(env, state)); } catch (e) { /* not ours, or changed on the way */ }
  if (!saved || saved.for !== 'login' || !(Date.now() < saved.exp) || !allowedReturn(env, saved.ret)) return page('Sign-in expired', 'That sign-in took too long. Go back to the app and tap Sign in again.', 400);
  const back = (frag) => Response.redirect(saved.ret.split('#')[0] + '#' + new URLSearchParams(frag).toString(), 302);
  const gErr = url.searchParams.get('error');
  if (gErr) return back({ fitco_auth_error: gErr });

  const ask = () => fetch(GOOGLE_TOKEN, {
    method: 'POST', signal: AbortSignal.timeout(GOOGLE_TIMEOUT_MS), headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code: url.searchParams.get('code') || '', client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, redirect_uri: url.origin + '/callback', grant_type: 'authorization_code' })
  });
  let r, t;
  try { r = await ask(); t = await r.json(); }                    // no answer, or not Google's usual answer: back to the app, never a dead end
  catch (e) { return back({ fitco_auth_error: 'google_unreachable' }); }
  if (!record(t)) return back({ fitco_auth_error: 'google_unreachable' });
  if (!r.ok) return back({ fitco_auth_error: providerError(t.error) });
  if (!nonempty(t.refresh_token)) return back({ fitco_auth_error: 'no_refresh_token' });
  if (!validAccess(t)) return back({ fitco_auth_error: 'google_unreachable' });

  const code = b64url(crypto.getRandomValues(new Uint8Array(32)));
  try { await env.SESSIONS.put('c:' + await sha256(code), JSON.stringify({ rt: await encrypt(env, t.refresh_token), at: await encrypt(env, t.access_token), exp: Date.now() + (Number(t.expires_in) || 3600) * 1000, scope: t.scope || '', challenge: saved.challenge }), { expirationTtl: 300 }); }
  catch (e) { return back({ fitco_auth_error: 'server' }); }      // storage full for today: the app uses the Google window
  return back({ fitco_code: code });
}

async function exchange(req, env) {
  if (req.headers.get('Origin') !== env.ALLOWED_ORIGIN) return json({ error: 'origin' }, 403);
  const b = await req.json().catch(() => null), ok = (v) => typeof v === 'string' && /^[A-Za-z0-9_-]{43}$/.test(v);
  if (!record(b) || !ok(b.code) || !ok(b.verifier)) return json({ error: 'reauth' }, 401);
  const key = 'c:' + await sha256(b.code), rec = await env.SESSIONS.get(key, 'json');
  if (!rec) return json({ error: 'reauth' }, 401);
  await env.SESSIONS.delete(key);                                 // one try, right or wrong
  if (await sha256(b.verifier) !== rec.challenge) return json({ error: 'reauth' }, 401);
  const sid = b64url(crypto.getRandomValues(new Uint8Array(32)));
  await env.SESSIONS.put('s:' + await sha256(sid), JSON.stringify({ rt: rec.rt, created: Date.now(), used: Date.now(), scope: rec.scope }), { expirationTtl: IDLE });
  return json({ session: sid, access_token: await decrypt(env, rec.at), expires_in: Math.max(60, Math.round((rec.exp - Date.now()) / 1000)) });
}

async function token(req, env) {
  if (!originOk(env, req)) return json({ error: 'origin' }, 403);
  const rec = await session(req, env);
  if (!rec) return json({ error: 'reauth' }, 401);
  if (Date.now() - (rec.data.created || 0) > LONGEST * 1000) { await env.SESSIONS.delete(rec.key); return json({ error: 'reauth' }, 401); }
  const r = await fetch(GOOGLE_TOKEN, {
    method: 'POST', signal: AbortSignal.timeout(GOOGLE_TIMEOUT_MS), headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, refresh_token: await decrypt(env, rec.data.rt), grant_type: 'refresh_token' })
  });
  const t = await r.json();
  if (!record(t)) return json({ error: 'google' }, 502);
  if (r.status === 400 && t.error === 'invalid_grant') {   // expired (7 days in Testing) or revoked
    await env.SESSIONS.delete(rec.key);
    return json({ error: 'reauth' }, 401);
  }
  if (!r.ok) return json({ error: permanentProviderError(t.error) ? providerError(t.error) : 'google', status: r.status }, 502);
  if (!validAccess(t)) return json({ error: 'google' }, 502);
  // A logout during the provider request must not recreate a deleted KV record.
  // This check narrows the race; KV is not an atomic compare-and-set store.
  if (!await env.SESSIONS.get(rec.key)) return json({ error: 'reauth' }, 401);
  /* Keep active sessions alive with about one write a week. Sessions saved before this version get an end date too. */
  if (Date.now() - (rec.data.used || 0) > 7 * DAY * 1000) await env.SESSIONS.put(rec.key, JSON.stringify({ ...rec.data, used: Date.now() }), { expirationTtl: IDLE }).catch(() => {});
  return json({ access_token: t.access_token, expires_in: t.expires_in, scope: t.scope });
}

async function logout(req, env) {
  if (!originOk(env, req)) return json({ error: 'origin' }, 403);
  const rec = await session(req, env);
  if (rec) {
    try { await fetch(GOOGLE_REVOKE + '?token=' + encodeURIComponent(await decrypt(env, rec.data.rt)), { method: 'POST', signal: AbortSignal.timeout(GOOGLE_TIMEOUT_MS) }); } catch (e) { /* best effort */ }
    await env.SESSIONS.delete(rec.key);
  }
  return json({ ok: true });
}

/* ---------- helpers ---------- */
function record(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
function nonempty(v) { return typeof v === 'string' && v.trim().length > 0; }
function validAccess(v) { return record(v) && nonempty(v.access_token) && (typeof v.expires_in === 'number' || typeof v.expires_in === 'string') && Number.isFinite(Number(v.expires_in)) && Number(v.expires_in) > 0; }
function permanentProviderError(v) { return ['invalid_client', 'unauthorized_client', 'redirect_uri_mismatch', 'invalid_scope'].includes(v); }
function providerError(v) { return permanentProviderError(v) || ['invalid_grant', 'access_denied'].includes(v) ? v : 'google_unreachable'; }
function setUp(env) { return !!(env.SESSIONS && env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.ENC_KEY && env.ALLOWED_ORIGIN); }
async function session(req, env) {
  const m = (req.headers.get('Authorization') || '').match(/^Bearer\s+([A-Za-z0-9_-]{20,})$/);
  if (!m) return null;
  const key = 's:' + await sha256(m[1]);
  const data = await env.SESSIONS.get(key, 'json');
  return data ? { key, data } : null;
}
function allowedReturn(env, ret) {
  try { const u = new URL(ret); return u.origin === env.ALLOWED_ORIGIN && u.protocol === 'https:'; } catch (e) { return false; }
}
function originOk(env, req) { const o = req.headers.get('Origin'); return !o || o === env.ALLOWED_ORIGIN; }
function cors(env, req, res) {
  const h = new Headers(res.headers);
  h.set('Access-Control-Allow-Origin', env.ALLOWED_ORIGIN);
  h.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  h.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  h.set('Access-Control-Max-Age', '86400');
  h.set('Cache-Control', 'no-store');
  h.set('Vary', 'Origin');
  return new Response(res.body, { status: res.status, headers: h });
}
function json(obj, status = 200) { return new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json' } }); }
function page(title, msg, status) {
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  return new Response(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><body style="font:17px system-ui;padding:24px;max-width:520px;margin:auto"><h2>${esc(title)}</h2><p>${esc(msg)}</p></body>`, { status, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
function b64url(bytes) { let s = ''; for (const b of bytes) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function b64dec(s) { const bin = atob(s); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
async function sha256(s) { return b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))); }
async function aesKey(env) { return crypto.subtle.importKey('raw', b64dec(env.ENC_KEY), 'AES-GCM', false, ['encrypt', 'decrypt']); }
async function encrypt(env, text) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(env), new TextEncoder().encode(text)));
  const out = new Uint8Array(iv.length + ct.length); out.set(iv); out.set(ct, iv.length);
  let s = ''; for (const b of out) s += String.fromCharCode(b); return btoa(s);
}
async function decrypt(env, b64) {
  const all = b64dec(b64);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(0, 12) }, await aesKey(env), all.slice(12));
  return new TextDecoder().decode(pt);
}

/* FitCo sign-in broker — a Cloudflare Worker (free plan).
 *
 * Why it exists: a static GitHub Pages app can only get 1-hour Google access tokens, and silent
 * renewal in the browser needs a pop-up that phones block outside a tap. This Worker does Google's
 * "web server" sign-in once, keeps the long-lived refresh token (encrypted, never sent to the
 * phone), and hands the apps a fresh 1-hour access token whenever they ask.
 *
 * Routes
 *   GET  /login?return=<app url>   → redirects to Google's consent screen
 *   GET  /callback                 → Google sends the user back here; stores the refresh token,
 *                                    then returns to the app with #fitco_session=…&fitco_token=…&fitco_exp=…
 *   POST /token   (Authorization: Bearer <session>) → { access_token, expires_in }
 *   POST /logout  (Authorization: Bearer <session>) → revokes and forgets the refresh token
 *   GET  /health                   → "ok"
 *
 * Bindings (wrangler.toml): SESSIONS (KV), vars GOOGLE_CLIENT_ID, ALLOWED_ORIGIN, SCOPES, LOGIN_HINT
 * Secrets (wrangler secret put): GOOGLE_CLIENT_SECRET, ENC_KEY (32 random bytes, base64)
 */
const GOOGLE_AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN = 'https://oauth2.googleapis.com/token';
const GOOGLE_REVOKE = 'https://oauth2.googleapis.com/revoke';

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    try {
      if (req.method === 'OPTIONS') return cors(env, req, new Response(null, { status: 204 }));
      if (url.pathname === '/health') return new Response('ok');
      if (url.pathname === '/login' && req.method === 'GET') return login(req, env, url);
      if (url.pathname === '/callback' && req.method === 'GET') return callback(req, env, url);
      if (url.pathname === '/token' && req.method === 'POST') return cors(env, req, await token(req, env));
      if (url.pathname === '/logout' && req.method === 'POST') return cors(env, req, await logout(req, env));
      return new Response('Not found', { status: 404 });
    } catch (e) {
      return cors(env, req, json({ error: 'server', message: String(e && e.message || e) }, 500));
    }
  }
};

/* ---------- routes ---------- */
async function login(req, env, url) {
  const ret = url.searchParams.get('return') || '';
  if (!allowedReturn(env, ret)) return page('Sign-in link is not valid', 'This sign-in can only return to the FitCo apps.', 400);
  const state = b64url(crypto.getRandomValues(new Uint8Array(24)));
  await env.SESSIONS.put('st:' + state, JSON.stringify({ ret }), { expirationTtl: 600 });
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
  if (env.LOGIN_HINT) p.set('login_hint', env.LOGIN_HINT);
  return Response.redirect(GOOGLE_AUTH + '?' + p.toString(), 302);
}

async function callback(req, env, url) {
  const state = url.searchParams.get('state') || '';
  const saved = state && await env.SESSIONS.get('st:' + state, 'json');
  if (!saved) return page('Sign-in expired', 'That sign-in took too long or was already used. Go back to the app and tap Sign in again.', 400);
  await env.SESSIONS.delete('st:' + state);
  const back = (frag) => Response.redirect(saved.ret.split('#')[0] + '#' + new URLSearchParams(frag).toString(), 302);
  const gErr = url.searchParams.get('error');
  if (gErr) return back({ fitco_auth_error: gErr });

  const r = await fetch(GOOGLE_TOKEN, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code: url.searchParams.get('code') || '', client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, redirect_uri: url.origin + '/callback', grant_type: 'authorization_code' })
  });
  const t = await r.json();
  if (!r.ok || !t.refresh_token) return back({ fitco_auth_error: t.error || 'no_refresh_token' });

  const sid = b64url(crypto.getRandomValues(new Uint8Array(32)));
  await env.SESSIONS.put('s:' + await sha256(sid), JSON.stringify({ rt: await encrypt(env, t.refresh_token), created: Date.now(), scope: t.scope || '' }));
  return back({ fitco_session: sid, fitco_token: t.access_token, fitco_exp: String(Date.now() + (Number(t.expires_in) || 3600) * 1000) });
}

async function token(req, env) {
  if (!originOk(env, req)) return json({ error: 'origin' }, 403);
  const rec = await session(req, env);
  if (!rec) return json({ error: 'reauth' }, 401);
  const r = await fetch(GOOGLE_TOKEN, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, refresh_token: await decrypt(env, rec.data.rt), grant_type: 'refresh_token' })
  });
  const t = await r.json();
  if (r.status === 400 && t.error === 'invalid_grant') {   // expired (7 days in Testing) or revoked
    await env.SESSIONS.delete(rec.key);
    return json({ error: 'reauth' }, 401);
  }
  if (!r.ok) return json({ error: 'google', status: r.status }, 502);
  return json({ access_token: t.access_token, expires_in: t.expires_in, scope: t.scope });
}

async function logout(req, env) {
  if (!originOk(env, req)) return json({ error: 'origin' }, 403);
  const rec = await session(req, env);
  if (rec) {
    try { await fetch(GOOGLE_REVOKE + '?token=' + encodeURIComponent(await decrypt(env, rec.data.rt)), { method: 'POST' }); } catch (e) { /* best effort */ }
    await env.SESSIONS.delete(rec.key);
  }
  return json({ ok: true });
}

/* ---------- helpers ---------- */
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
  h.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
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

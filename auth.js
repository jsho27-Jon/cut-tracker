/* FitCo shared sign-in – the SAME file ships in both repos (cut-tracker and tfc-app).
 *
 * Both apps live on https://jsho27-jon.github.io, so they share this browser storage: signing in
 * once signs in both apps.
 *
 * Broker mode (window.FITCO_AUTH.broker set): sign-in goes through the FitCo Cloudflare Worker,
 * which keeps Google's refresh token. The phone keeps only
 *   - fitco_auth_session : a random session key the Worker recognises (not a Google token)
 *   - fitco_auth_token   : the current 1-hour Google access token + its expiry
 * A new access token is fetched with a plain request – no pop-up, no tap needed – on open, on
 * return from the background, and ~5 minutes before expiry. So refresh, reopen and background
 * never ask him to sign in. Sign-in is asked again only when Google ends the refresh token
 * (every 7 days while the Google app is in Testing).
 *
 * GIS mode (no broker configured): the Round 1 behaviour, kept as a fallback so the apps still
 * work if the Worker is not deployed yet. The token is cached for its hour, so a refresh within
 * the hour no longer signs him out; after that a tap is needed.
 */
(function () {
  'use strict';
  const C = window.FITCO_AUTH || {};
  const K_SESSION = 'fitco_auth_session', K_TOKEN = 'fitco_auth_token', K_HINT = 'fitco_auth_consented';
  const SKEW = 2 * 60 * 1000;
  const broker = () => (C.broker ? String(C.broker).replace(/\/$/, '') : '');
  const get = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const set = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const listeners = new Set();
  const emit = () => listeners.forEach((f) => { try { f(); } catch (e) {} });
  const err = (code, msg) => { const e = new Error(msg || code); e.code = code; return e; };
  let inflight = null, timer = null, lastError = null;

  /* Coming back from the sign-in page: #fitco_session=…&fitco_token=…&fitco_exp=… */
  (function readReturn() {
    if(!broker()||window.FITCO_SANDBOX)return;
    const h = location.hash || '';
    if (!/fitco_(session|auth_error)=/.test(h)) return;
    const p = new URLSearchParams(h.slice(1));
    if (p.get('fitco_session')) { set(K_SESSION, p.get('fitco_session')); set(K_HINT, 1); }
    if (p.get('fitco_token')) set(K_TOKEN, { t: p.get('fitco_token'), exp: Number(p.get('fitco_exp')) || Date.now() + 55 * 60 * 1000 });
    if (p.get('fitco_auth_error')) lastError = p.get('fitco_auth_error');
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
  })();

  function token() { const v = get(K_TOKEN); return v && v.t && Date.now() < v.exp - SKEW ? v.t : null; }
  function expiresAt() { const v = get(K_TOKEN); return (v && v.exp) || 0; }
  /** True while a sign-in exists that can renew itself without asking (broker) or was given before (GIS). */
  function hasSession() { return broker() ? !!get(K_SESSION) : !!token(); }

  async function refreshViaBroker() {
    const sid = get(K_SESSION);
    if (!sid) throw err('signin', 'Sign in needed');
    if (!navigator.onLine) throw err('offline', 'Offline');
    const ctrl = new AbortController();
    const to = setTimeout(() => ctrl.abort(), 15000);
    let res;
    try { res = await fetch(broker() + '/token', { method: 'POST', headers: { Authorization: 'Bearer ' + sid }, signal: ctrl.signal, cache: 'no-store' }); }
    catch (e) { throw err('network', e.name === 'AbortError' ? 'Sign-in server timed out' : 'Could not reach the sign-in server'); }
    finally { clearTimeout(to); }
    if (res.status === 401) { set(K_SESSION, null); set(K_TOKEN, null); lastError = 'expired'; emit(); throw err('signin', 'Google ended the sign-in – sign in again'); }
    if (!res.ok) throw err('server', 'Sign-in server error ' + res.status);
    const j = await res.json();
    set(K_TOKEN, { t: j.access_token, exp: Date.now() + (Number(j.expires_in) || 3600) * 1000 });
    lastError = null; schedule(); emit();
    return j.access_token;
  }
  /** A valid access token, renewed if needed. Never opens a window, never needs a tap. */
  function ensure() {
    const t = token();
    if (t) return Promise.resolve(t);
    if (!broker()) return Promise.reject(err('signin', 'Sign in needed'));
    if (!inflight) inflight = refreshViaBroker().finally(() => { inflight = null; });
    return inflight;
  }
  function schedule() {
    clearTimeout(timer);
    if (!broker() || !get(K_SESSION)) return;
    const ms = Math.max(30000, expiresAt() - Date.now() - 5 * 60 * 1000);
    timer = setTimeout(() => { if (document.visibilityState === 'visible') ensure().catch(() => {}); else schedule(); }, ms);
  }
  /** Broker: leaves the page and comes back signed in (no pop-up). GIS: must run inside a tap. */
  // This is a chooser hint, never proof of identity. The shell still verifies
  // Google Drive identity and linked Sheet ownership after every sign-in.
  function preferredEmail() {
    if (broker() || !window.FitcoFlags?.on('preferredLogin') || !get(K_HINT) || get('fitco-invite')) return '';
    const email = window.FitcoGuard?.owner()?.email;
    return email && email === window.FitcoFlags.me()?.email && email === get('fitco-flags-owner') ? email : '';
  }
  function signIn({chooseAccount = false} = {}) {
    if(window.FITCO_EMBED)return parent.FitcoShell.authenticate();
    if (broker()) {
      location.assign(broker() + '/login?return=' + encodeURIComponent(location.href.split('#')[0]));
      return new Promise(() => {});
    }
    const hint = chooseAccount ? '' : preferredEmail();
    const saved = token();
    if (hint && saved) return Promise.resolve(saved);
    return new Promise((resolve, reject) => {
      if (!window.google?.accounts?.oauth2 || !C.clientId || window.FITCO_SANDBOX) {
        loadGis();
        return reject(err('loading', 'Google sign-in is still loading – tap again in a moment'));
      }
      // login_hint is an initialization parameter. Build a client for this tap
      // so that hints cannot persist across sign-out or invitation changes.
      const client = google.accounts.oauth2.initTokenClient({
        client_id: C.clientId, scope: C.scopes,
        ...(hint ? {login_hint: hint} : {}),
        callback: (r) => {
          if (r.error || !r.access_token) return reject(err(r.error || 'signin'));
          set(K_TOKEN, { t: r.access_token, exp: Date.now() + (Number(r.expires_in) || 3600) * 1000 });
          set(K_HINT, 1); emit(); resolve(r.access_token);
        },
        error_callback: (e) => reject(err((e && e.type) || 'signin'))
      });
      client.requestAccessToken({ prompt: chooseAccount ? 'select_account' : get(K_HINT) ? '' : 'consent' });
    });
  }
  async function signOut() {
    const sid = get(K_SESSION), t = token();
    set(K_SESSION, null); set(K_TOKEN, null); set(K_HINT, null); emit();
    if (broker() && sid) { try { await fetch(broker() + '/logout', { method: 'POST', headers: { Authorization: 'Bearer ' + sid } }); } catch (e) {} }
    else if (t && window.google && google.accounts) google.accounts.oauth2.revoke(t, () => {});
  }
  /** Call when Google answered 401: drop the stored access token (the session stays). */
  function invalidate() { set(K_TOKEN, null); emit(); }

  function loadGis() {
    if(window.FITCO_EMBED||window.FITCO_SANDBOX)return;
    if (broker() || !C.clientId || window.google?.accounts?.oauth2) return;
    if (document.querySelector('script[data-fitco-gis]')) return;
    const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.dataset.fitcoGis = '1';
    document.head.appendChild(s);
  }

  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && broker() && get(K_SESSION) && !token()) ensure().catch(() => {}); });
  window.addEventListener('online', () => { if (broker() && get(K_SESSION) && !token()) ensure().catch(() => {}); });
  window.addEventListener('storage', (e) => { if (e.key === K_TOKEN || e.key === K_SESSION) { schedule(); emit(); } }); // the other app renewed

  window.FitcoAuth = {
    mode: broker() ? 'broker' : 'gis',
    token, ensure, hasSession, preferredEmail, signIn, signOut, invalidate, expiresAt,
    lastError: () => lastError,
    onChange: (f) => { listeners.add(f); return () => listeners.delete(f); }
  };
  loadGis();
  if (broker() && get(K_SESSION)) { if (token()) schedule(); else ensure().catch(() => {}); }
})();

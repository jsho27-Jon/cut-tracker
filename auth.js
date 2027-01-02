/* Google sign-in for the whole app. The outer page owns it; the food and workout pages inside ask the outer page.
 *
 * Two ways to sign in:
 *   - Google window (everyone): Google gives the phone a key for one hour. After that a tap is needed.
 *   - Stay signed in (flag: staySignedIn, off unless turned on for a person): sign-in goes through our own small server
 *     (fitco-auth-worker). It keeps Google's long key, encrypted. The phone keeps only
 *       fitco_auth_session : a random key our server recognises (not a Google key)
 *       fitco_auth_token   : the current one-hour Google key and when it ends
 *     A new hour is fetched with a plain request: no window, no tap. Google ends the long key after 7 days while the
 *     Google app is in Testing, and then the person signs in again.
 *
 * Each sign-in is tied to the browser that started it: the app keeps a secret, sends only its fingerprint, and trades the
 * returned one-time code plus the secret for a session.
 *
 * If our server does not answer, the app uses the Google window for a while, so our server can never lock anyone out.
 */
(function () {
  'use strict';
  const C = window.FITCO_AUTH || {};
  const K_SESSION = 'fitco_auth_session', K_TOKEN = 'fitco_auth_token', K_HINT = 'fitco_auth_consented', K_PROOF = 'fitco_auth_proof', K_DOWN = 'fitco_auth_down', K_SINCE = 'fitco_auth_since', K_EPOCH = 'fitco_auth_epoch';
  const SKEW = 2 * 60 * 1000, REST = 15 * 60 * 1000, CONFIG_REST = 6 * 60 * 60 * 1000;
  const outer = window.FITCO_EMBED ? parent.FitcoAuth : null;   // one page renews for all three
  const server = () => (C.broker ? String(C.broker).replace(/\/$/, '') : '');
  const get = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const resting = () => Date.now() < (get(K_DOWN) || 0);
  /* Our server, or '' when this account uses the Google window (not turned on for them, or the server is not answering). */
  const broker = () => (server() && window.FitcoFlags?.on('staySignedIn') && !resting() ? server() : '');
  const set = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const listeners = new Set();
  const emit = () => listeners.forEach((f) => { try { f(); } catch (e) {} });
  const err = (code, msg) => { const e = new Error(msg || code); e.code = code; return e; };
  let inflight = null, generation = 0, timer = null, lastError = null, misses = 0;
  /* Back off 15 minutes for outages, or 6 hours for known configuration faults. */
  function rest(code = '') { misses = 0; set(K_DOWN, Date.now() + (permanent(code) ? CONFIG_REST : REST)); loadGis(); emit(); }
  /* Our server, or only a weak signal? If our own site answers, it is our server. */
  const signal = () => fetch('version.js', { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(6000) }).then((r) => r.ok, () => false);

  const permanent = code => ['invalid_client', 'unauthorized_client', 'redirect_uri_mismatch', 'invalid_scope'].includes(code);
  const nonempty = v => typeof v === 'string' && v.trim().length > 0;
  const validAccess = j => j && nonempty(j.access_token) && (typeof j.expires_in === 'number' || typeof j.expires_in === 'string') && Number.isFinite(Number(j.expires_in)) && Number(j.expires_in) > 0;
  // Local generation fences callbacks in this page; a shared opaque marker fences
  // other tabs and the redirect round trip. No account data or credentials in it.
  const stamp = () => ({ generation, epoch: get(K_EPOCH) });
  const current = s => generation === s.generation && get(K_EPOCH) === s.epoch;
  function check(s) { if (!current(s)) throw err('signin', 'Sign-in changed. Try again.'); }
  function advance() {
    generation++; inflight = null; clearTimeout(timer); set(K_PROOF, null);
    const epoch = b64(crypto.getRandomValues(new Uint8Array(16)));
    set(K_EPOCH, epoch);
    return { generation, epoch };
  }
  const b64 = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  /* Coming back from the sign-in page: #fitco_code=… */
  let arriving = Promise.resolve();
  (function readReturn() {
    if(!server()||window.FITCO_SANDBOX||outer)return;
    const h = location.hash || '';
    if (!/fitco_(code|auth_error)=/.test(h)) return;
    const p = new URLSearchParams(h.slice(1)), proof = get(K_PROOF); set(K_PROOF, null);
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
    if (p.get('fitco_auth_error')) { lastError = p.get('fitco_auth_error'); if (lastError !== 'access_denied') set(K_DOWN, Date.now() + (permanent(lastError) ? CONFIG_REST : REST)); return; }
    if (!proof?.v || proof.epoch !== get(K_EPOCH) || Date.now() - proof.at > 15 * 60 * 1000) { lastError = 'This sign-in was started on another device. Tap Sign in here.'; return; }
    const attempt = stamp();
    arriving = (async () => {
      const res = await fetch(server() + '/exchange', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: p.get('fitco_code'), verifier: proof.v }), cache: 'no-store', signal: AbortSignal.timeout(20000) });
      if (!res.ok) throw err('signin', 'Sign-in did not finish. Tap Sign in again.');
      const j = await res.json();
      check(attempt);
      if (!validAccess(j) || !nonempty(j.session)) throw err('signin', 'Sign-in did not finish. Tap Sign in again.');
      set(K_SESSION, j.session); set(K_SINCE, Date.now()); set(K_HINT, 1);
      set(K_TOKEN, { t: j.access_token, exp: Date.now() + (Number(j.expires_in) || 3600) * 1000 });
      lastError = null; schedule(); emit();
    })().catch((e) => { if (current(attempt)) lastError = 'Sign-in did not finish. Tap Sign in again.'; });
  })();

  function token() { const v = get(K_TOKEN); return v && v.t && Date.now() < v.exp - SKEW ? v.t : null; }
  function expiresAt() { const v = get(K_TOKEN); return (v && v.exp) || 0; }
  /** True while a sign-in exists that can renew itself without asking (broker) or was given before (GIS). */
  function hasSession() { return broker() ? !!get(K_SESSION) : !!token(); }
  /** Tell our server to forget a session. Works even after the switch is turned off. */
  const forget = (sid) => server() && sid ? fetch(server() + '/logout', { method: 'POST', headers: { Authorization: 'Bearer ' + sid }, keepalive: true }).catch(() => {}) : Promise.resolve();

  async function refreshViaBroker() {
    const sid = get(K_SESSION), attempt = stamp(), before = get(K_TOKEN)?.t;
    const still = () => { check(attempt); if (get(K_SESSION) !== sid || get(K_TOKEN)?.t !== before) throw err('signin', 'Sign-in changed. Try again.'); };
    if (!sid) throw err('signin', 'Sign in needed');
    if (!navigator.onLine) throw err('offline', 'Offline');
    const ctrl = new AbortController();
    const to = setTimeout(() => ctrl.abort(), 15000);
    let res, j;
    try {
      res = await fetch(server() + '/token', { method: 'POST', headers: { Authorization: 'Bearer ' + sid }, signal: ctrl.signal, cache: 'no-store' });
      j = await res.json().catch(() => null);
    }
    catch (e) {
      still();
      if (++misses > 1 && await signal()) { still(); rest(); }
      throw err('network', e.name === 'AbortError' ? 'Sign-in server timed out' : 'Could not reach the sign-in server');
    }
    finally { clearTimeout(to); }
    still();
    if (res.status === 401 && j?.error === 'reauth') { advance(); set(K_SESSION, null); set(K_TOKEN, null); lastError = 'expired'; emit(); throw err('signin', 'Google ended the sign-in – sign in again'); }
    if (!res.ok || !validAccess(j)) {
      if (permanent(j?.error)) { lastError = j.error; rest(j.error); }
      else if (++misses > 1) rest();
      throw err('server', 'Sign-in server error ' + res.status);
    }
    set(K_TOKEN, { t: j.access_token, exp: Date.now() + Number(j.expires_in) * 1000 });
    lastError = null; misses = 0; schedule(); emit();
    return j.access_token;
  }
  /** A valid access token, renewed if needed. Never opens a window, never needs a tap. */
  function ensure() {
    if (outer) return outer.ensure();
    const t = token();
    if (t) return Promise.resolve(t);
    if (!broker()) return Promise.reject(err('signin', 'Sign in needed'));
    if (!inflight) { const request = refreshViaBroker(); inflight = request; request.finally(() => { if (inflight === request) inflight = null; }).catch(() => {}); }
    return inflight;
  }
  function schedule(minimum = 30000) {
    clearTimeout(timer);
    if (outer || !broker() || !get(K_SESSION) || document.visibilityState !== 'visible') return;
    // Renew at the same boundary as token(); an earlier timer can see a valid key.
    const ms = Math.max(minimum, expiresAt() - Date.now() - SKEW);
    timer = setTimeout(() => { renew(); }, ms);
  }
  /** With our server: leaves the page and comes back signed in. With the Google window: must run inside a tap. */
  // This is a chooser hint, never proof of identity. The shell still verifies
  // Google Drive identity and linked Sheet ownership after every sign-in.
  function preferredEmail() {
    if (!get(K_HINT) || get('fitco-invite')) return '';
    const email = window.FitcoGuard?.owner()?.email;
    return email && email === window.FitcoFlags.me()?.email && email === get('fitco-flags-owner') ? email : '';
  }
  /* To Google and back. First make sure our server answers, so nobody lands on an error page. */
  async function leave(chooseAccount, attempt) {
    const well = await fetch(server() + '/health', { cache: 'no-store', signal: AbortSignal.timeout(6000) }).then((r) => r.ok, () => false);
    check(attempt);
    if (!well) {
      if (!await signal()) throw err('offline', 'No connection right now. Try again when the signal is better.');
      check(attempt);
      rest(); throw err('server', 'The sign-in server is not answering. Tap Sign in again to use the Google window.');
    }
    const v = b64(crypto.getRandomValues(new Uint8Array(32))), hint = chooseAccount ? '' : preferredEmail();
    set(K_PROOF, { v, at: Date.now(), epoch: attempt.epoch });
    const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v));
    check(attempt);
    window.dispatchEvent(new Event('fitco-leaving'));   // the app saves its place and skips the "Leave site?" question
    location.assign(server() + '/login?' + new URLSearchParams({ return: location.href.split('#')[0], challenge: b64(new Uint8Array(d)), ...(hint ? { hint } : {}) }));
    return new Promise(() => {});
  }
  function signIn({chooseAccount = false} = {}) {
    if(window.FITCO_EMBED)return parent.FitcoShell.authenticate();
    if (broker()) return leave(chooseAccount, advance());
    const hint = chooseAccount ? '' : preferredEmail();
    const saved = token();
    if (hint && saved) return Promise.resolve(saved);
    const attempt = advance();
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
          if (!current(attempt)) return reject(err('signin', 'Sign-in changed. Try again.'));
          if (!validAccess(r) || r.error) return reject(err(r?.error || 'signin'));
          set(K_TOKEN, { t: r.access_token, exp: Date.now() + (Number(r.expires_in) || 3600) * 1000 });
          set(K_HINT, 1); lastError = null; emit(); resolve(r.access_token);
        },
        error_callback: (e) => reject(err((e && e.type) || 'signin'))
      });
      client.requestAccessToken({ prompt: chooseAccount ? 'select_account' : get(K_HINT) ? '' : 'consent' });
    });
  }
  async function signOut() {
    const sid = get(K_SESSION), t = token();
    advance(); set(K_SESSION, null); set(K_TOKEN, null); set(K_HINT, null); emit();
    if (sid) await forget(sid);
    else if (t && window.google && google.accounts) google.accounts.oauth2.revoke(t, () => {});
  }
  /** A different Google account came back: drop it here and on our server. */
  function dropAccount() { const sid = get(K_SESSION); advance(); set(K_SESSION, null); set(K_TOKEN, null); emit(); forget(sid); }
  /** Call when Google answered 401: drop the stored access token (the session stays). */
  function invalidate() { advance(); set(K_TOKEN, null); emit(); }

  function loadGis() {
    if(window.FITCO_EMBED||window.FITCO_SANDBOX)return;
    if (broker() || !C.clientId || window.google?.accounts?.oauth2) return;
    if (document.querySelector('script[data-fitco-gis]')) return;
    const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.dataset.fitcoGis = '1';
    document.head.appendChild(s);
  }

  const renew = () => {
    if (document.visibilityState !== 'visible' || !broker() || !get(K_SESSION)) return;
    if (token()) { schedule(); return; }
    const attempt = stamp();
    ensure().catch(() => { if (current(attempt) && navigator.onLine) schedule(120000); });
  };
  if (!outer) { document.addEventListener('visibilitychange', renew); window.addEventListener('online', renew); }
  window.addEventListener('storage', (e) => { if (e.key === K_TOKEN || e.key === K_SESSION) { schedule(); emit(); } });   // another page renewed

  window.FitcoAuth = {
    get mode() { return broker() ? 'broker' : 'gis'; },
    token, ensure, hasSession, preferredEmail, signIn, signOut, dropAccount, invalidate, expiresAt,
    since: () => broker() && get(K_SESSION) ? get(K_SINCE) : null,
    lastError: () => outer ? outer.lastError() : lastError,
    ready: () => arriving,          // finishes a sign-in that just returned from Google
    onChange: (f) => { listeners.add(f); return () => listeners.delete(f); }
  };
  loadGis();
  if (!outer) renew();
})();

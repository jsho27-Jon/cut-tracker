/* FitCo flags.js (1.5.9). Shared by both apps; same file in cut-tracker and tfc-app.
   1. Who is signed in: asked from Google Drive with the app's own sign-in (no new permission needed).
   2. Admin: Jonathan's accounts. Admin-only parts of the page carry class "admin-only" and are hidden
      for everyone else. This only hides screens; anything that matters is checked again by the Worker.
   3. Feature flags, per person, set by an admin from the "People & features" card. Stored in the
      fitco-push Worker; each phone keeps a copy so the app works offline.
      def:false = unfinished: only admins (and people an admin switches on) see it.
   4. Coach sharing: setup shares a new person's Sheet with the coach account, view only.
   To add a flag: add a line to FEATURES, then hide the feature with data-flag="key" on its element or
   FitcoFlags.on('key') in code, and add a Run checks check for it. */
(function () {
  const ADMINS = ['jsho27@gmail.com', 'fitco.jbs@gmail.com'];
  const COACH = 'fitco.jbs@gmail.com';
  const FEATURES = [
    { key: 'photoRead', app: 'tracker', label: 'Read photos with AI (labels and meals)', def: true },
    { key: 'smartTargets', app: 'tracker', label: 'Smart target suggestions', def: true },
    { key: 'reminders', app: 'tracker', label: 'Phone reminders', def: true },
    { key: 'swipeDays', app: 'tracker', label: 'Swipe left/right between days', def: true },
    { key: 'restTimer', app: 'fitness', label: 'Rest timer', def: true },
    { key: 'specialization', app: 'fitness', label: 'Specialization (extra sets)', def: true }
  ];
  const K_ME = 'fitco-me', K_FL = 'fitco-flags', K_SH = 'fitco-coach-shared';
  const worker = () => ((window.CT_CONFIG && window.CT_CONFIG.PUSH_URL) || 'https://fitco-push.jsho27.workers.dev').replace(/\/$/, '');
  const get = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
  const set = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const me = () => get(K_ME);
  const isAdmin = () => { const m = me(); return !!(m && m.email && ADMINS.includes(String(m.email).toLowerCase())); };
  const feature = (key) => FEATURES.find((f) => f.key === key);
  function on(key) {
    const f = feature(key); if (!f) return true;
    const o = (get(K_FL) || {})[key];
    return typeof o === 'boolean' ? o : (isAdmin() ? true : f.def);
  }
  /* 1.6.1: who reads this person's food photos: 'gemini' (Gemini only), 'muse' (saved for Muse; Muse only
     reaches Jonathan's Sheet) or 'both' (Gemini first, Muse if it fails). Default 'both'. */
  const AI_MODES = [['both', 'Gemini first, Muse if it fails'], ['gemini', 'Gemini only'], ['muse', 'Muse only']];
  function aiMode() { const v = (get(K_FL) || {}).aiMode; return ['gemini', 'muse', 'both'].includes(v) ? v : 'both'; }
  function apply() {
    const root = document.documentElement;
    if (isAdmin()) root.dataset.admin = '1'; else delete root.dataset.admin;
    let st = document.getElementById('fc-flag-css');
    if (!st) { st = document.createElement('style'); st.id = 'fc-flag-css'; (document.head || root).appendChild(st); }
    st.textContent = 'html:not([data-admin]) .admin-only{display:none!important}html[data-admin] .user-only{display:none!important}' +
      FEATURES.filter((f) => !on(f.key)).map((f) => `[data-flag="${f.key}"]{display:none!important}`).join('');
    window.dispatchEvent(new Event('fitco-flags'));
  }
  async function whoAmI(token) {
    const r = await fetch('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress,displayName)', { headers: { Authorization: 'Bearer ' + token } });
    if (!r.ok) throw new Error('Google said ' + r.status);
    const u = ((await r.json()) || {}).user || {};
    return { email: String(u.emailAddress || '').toLowerCase(), name: u.displayName || '' };
  }
  const post = async (path, body) => {
    const r = await fetch(worker() + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || ('Error ' + r.status)); return j;
  };
  /* After sign-in and when the app opens: who am I, and my flags. Never throws. */
  let busy = null;
  function refresh(token, opt = {}) {
    if (!token || window.FITCO_QA) return Promise.resolve(me());
    if (busy) return busy;
    busy = (async () => {
      try { const w = await whoAmI(token); if (w.email) set(K_ME, w); } catch (e) {}
      apply();
      try { const j = await post('/me', { token, app: opt.app, sheet: opt.sheet }); set(K_FL, j.flags || {}); apply(); } catch (e) {}
      return me();
    })().finally(() => { busy = null; });
    return busy;
  }
  function signedOut() { set(K_ME, null); set(K_FL, null); apply(); }

  /* Share a Sheet with the coach, view only. 'ok' | 'self' (you are the coach) | 'noaccess' | 'error' */
  async function shareWithCoach(token, sheetId) {
    const m = me(); if (m && ADMINS.includes(m.email)) return 'self';
    if (!token || !sheetId) return 'error';
    try {
      const r = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(sheetId)}/permissions?sendNotificationEmail=true&fields=id`, {
        method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify({ role: 'reader', type: 'user', emailAddress: COACH }) });
      if (r.ok) { set(K_SH, sheetId); return 'ok'; }
      return r.status === 403 || r.status === 404 ? 'noaccess' : 'error';
    } catch (e) { return 'error'; }
  }
  const sharedWithCoach = (sheetId) => !!sheetId && get(K_SH) === sheetId;
  const shareHelp = `In Google Sheets, open your FitCo Sheet, tap Share, add ${COACH} as a Viewer.`;

  /* The "People & features" card (admins only). host: an element; getToken: () => token | Promise<token> */
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const when = (t) => t ? new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '';
  async function renderPeople(host, getToken) {
    if (!host) return;
    if (!document.getElementById('fc-ppl-css')) {
      const st = document.createElement('style'); st.id = 'fc-ppl-css';
      st.textContent = `.fc-ppl .who{padding:10px 0;border-top:1px solid rgba(127,140,160,.25)}.fc-ppl .who:first-child{border-top:0}
.fc-ppl .nm{font-weight:700}.fc-ppl .sm{font-size:13px;opacity:.75}.fc-ppl a{color:inherit}
.fc-ppl .fl{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:6px 0;font-size:14px}
.fc-ppl select{font:inherit;font-size:14px;padding:6px 8px;border-radius:10px;background:transparent;color:inherit;border:1px solid rgba(127,140,160,.45)}
.fc-ppl select option{color:#000}.fc-ppl .app{font-size:12px;opacity:.6;text-transform:uppercase;letter-spacing:.04em;margin-top:6px}`;
      document.head.appendChild(st);
    }
    host.classList.add('fc-ppl'); host.innerHTML = '<p class="sm">Loading people…</p>';
    let users;
    try { const token = await getToken(); users = (await post('/admin/users', { token })).users || []; }
    catch (e) { host.innerHTML = `<p class="sm">Couldn't load people: ${esc(e.message)}. Sign in, then try again.</p>`; return; }
    if (!users.length) { host.innerHTML = '<p class="sm">Nobody has signed in yet.</p>'; return; }
    const opt = (u, f) => { const v = u.flags[f.key]; const d = f.def ? 'On' : 'Off (unfinished)';
      return `<select data-fc-email="${esc(u.email)}" data-fc-key="${f.key}" aria-label="${esc(f.label)} for ${esc(u.name || u.email)}"><option value=""${typeof v !== 'boolean' ? ' selected' : ''}>Default: ${d}</option><option value="1"${v === true ? ' selected' : ''}>On</option><option value="0"${v === false ? ' selected' : ''}>Off</option></select>`; };
    host.innerHTML = users.map((u) => `<details class="who"><summary><span class="nm">${esc(u.name || u.email)}</span>${u.admin ? ' · admin' : ''}<div class="sm">${esc(u.email)} · last seen ${when(u.last)}${u.sheet ? ` · <a href="${esc(u.sheet)}" target="_blank" rel="noopener">their Sheet</a>` : ''}</div></summary>
      ${['tracker', 'fitness'].map((a) => `<div class="app">${a === 'tracker' ? 'FitCo. Tracker' : 'FitCo. Fitness'}</div>` + (a === 'tracker' ? `<div class="fl"><span>Food photos read by</span><select data-fc-email="${esc(u.email)}" data-fc-key="aiMode" aria-label="Food photos read by, for ${esc(u.name || u.email)}">${AI_MODES.map(([v, l]) => `<option value="${v}"${(u.flags.aiMode || 'both') === v ? ' selected' : ''}>${l}</option>`).join('')}</select></div>` : '') + FEATURES.filter((f) => f.app === a).map((f) => `<div class="fl"><span>${esc(f.label)}</span>${opt(u, f)}</div>`).join('')).join('')}
      <p class="sm fc-msg" aria-live="polite"></p></details>`).join('');
    host.onchange = async (ev) => {
      const s = ev.target.closest('select[data-fc-key]'); if (!s) return;
      const msg = s.closest('.who').querySelector('.fc-msg'); msg.textContent = 'Saving…';
      const isAi = s.dataset.fcKey === 'aiMode';
      try { const token = await getToken(); await post('/admin/flag', isAi ? { token, email: s.dataset.fcEmail, key: 'aiMode', value: s.value } : { token, email: s.dataset.fcEmail, key: s.dataset.fcKey, on: s.value === '' ? null : s.value === '1' });
        msg.textContent = 'Saved. It takes effect next time they open the app.';
        const m = me(); if (m && m.email === s.dataset.fcEmail) { const f = get(K_FL) || {}; if (isAi) f.aiMode = s.value; else if (s.value === '') delete f[s.dataset.fcKey]; else f[s.dataset.fcKey] = s.value === '1'; set(K_FL, f); apply(); }
      } catch (e) { msg.textContent = "Couldn't save: " + e.message; }
    };
  }

  window.FitcoFlags = { aiMode, AI_MODES, FEATURES, ADMINS, COACH, me, isAdmin, on, apply, refresh, signedOut, shareWithCoach, sharedWithCoach, shareHelp, renderPeople, worker };
  apply();
})();

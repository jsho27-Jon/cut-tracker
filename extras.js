/* FitCo extras.js (1.6.1). Shared by both apps; the same file is in cut-tracker and tfc-app.
   Everything here is for people using the apps day to day, and for Jonathan looking after them:
   - Error log (automatic) and activity log, sent to the fitco-push Worker; "Report a problem".
   - Help & FAQ, a 3-screen welcome tour, a "What's new" note after updates, "Delete my data".
   - Invites: an admin makes a personal link; the link opens a welcome page that walks them through
     adding the apps to their Home Screen, signing in and setting up.
   Each app calls FitcoExtras.init({ app, version, ... }) once. Nothing here touches the Sheet. */
(function () {
  const APPS = {
    tracker: { name: 'FitCo. Tracker', url: 'https://jsho27-jon.github.io/cut-tracker/' },
    fitness: { name: 'FitCo. Fitness', url: 'https://jsho27-jon.github.io/tfc-app/' }
  };
  const TEST_USERS_URL = 'https://console.cloud.google.com/auth/audience';
  let C = { app: 'tracker', version: '', whatsNew: {}, tour: [], help: [], onSetup: null, sheetId: () => '', beforeLeave: null, existing: () => false };
  let wasExisting = false;
  const worker = () => ((window.CT_CONFIG && window.CT_CONFIG.PUSH_URL) || 'https://fitco-push.jsho27.workers.dev').replace(/\/$/, '');
  const token = () => { try { return (window.FitcoAuth && window.FitcoAuth.token && window.FitcoAuth.token()) || ''; } catch (e) { return ''; } };
  const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ---------- logging ---------- */
  let sentThisSession = 0;
  function send(kind, msg, detail, extra) {
    if (window.FITCO_QA) return Promise.resolve(false);
    if (kind === 'error' && ++sentThisSession > 25) return Promise.resolve(false);   // a broken loop can't flood the log
    const body = { token: token() || undefined, kind, app: C.app, version: C.version, msg: String(msg || '').slice(0, 300), detail: String(detail || '').slice(0, 2000), ua: navigator.userAgent.slice(0, 160), ...(extra || {}) };
    return fetch(worker() + '/log', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), keepalive: true }).then((r) => r.ok).catch(() => false);
  }
  function error(msg, detail) {
    const list = lsGet('fitco-log', []); list.unshift({ t: Date.now(), app: C.app, v: C.version, msg: String(msg || '').slice(0, 300), detail: String(detail || '').slice(0, 600) });
    lsSet('fitco-log', list.slice(0, 30)); return send('error', msg, detail);
  }
  const activity = (msg, extra) => send('activity', msg, '', extra);
  window.addEventListener('error', (e) => { if (e && e.message) error(e.message, `${e.filename || ''}:${e.lineno || ''}:${e.colno || ''}\n${(e.error && e.error.stack) || ''}`); });
  window.addEventListener('unhandledrejection', (e) => { const r = e && e.reason; if (r) error('Unhandled: ' + (r.message || String(r)), r.stack || ''); });

  /* ---------- the overlay all screens share ---------- */
  function css() {
    if (document.getElementById('fx-css')) return;
    const st = document.createElement('style'); st.id = 'fx-css';
    st.textContent = `.fx{position:fixed;inset:0;z-index:180;background:rgba(3,10,24,.72);display:flex;align-items:flex-end;justify-content:center;-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px)}
.fx-card{width:min(560px,100%);max-height:92vh;overflow:auto;background:#0f2340;color:#eef3fb;border:1px solid rgba(255,255,255,.14);border-radius:22px 22px 0 0;padding:20px 18px calc(18px + env(safe-area-inset-bottom));box-shadow:0 -10px 40px rgba(0,0,0,.4);font-size:16px;line-height:1.45}
html[data-theme=light] .fx-card{background:#f4f7fb;color:#13233d;border-color:rgba(0,0,0,.1)}[data-amoled] .fx-card{background:#0b0b0b}
.fx-card h2{margin:0 0 8px;font-size:22px}.fx-card p{margin:8px 0}.fx-card .fx-m{opacity:.72;font-size:14px}
.fx-card label{display:block;font-size:14px;font-weight:600;margin:12px 0 6px;opacity:.85}
.fx-card input,.fx-card textarea{display:block;width:100%;box-sizing:border-box;font:inherit;font-size:16px;padding:12px 14px;border-radius:14px;border:1px solid rgba(127,140,160,.45);background:rgba(127,140,160,.12);color:inherit}
.fx-card textarea{min-height:110px;resize:vertical}
.fx-b{display:flex;align-items:center;justify-content:center;width:100%;min-height:50px;margin-top:12px;border-radius:999px;border:1px solid rgba(127,140,160,.45);background:rgba(127,140,160,.14);color:inherit;font-family:inherit;font-weight:700;font-size:16px;line-height:1;cursor:pointer;text-decoration:none;box-sizing:border-box;padding:0 16px}
.fx-b.pri{background:linear-gradient(#ffb066,#f07c1e);color:#111;border-color:transparent}
.fx-x{float:right;min-width:44px;min-height:44px;border-radius:999px;border:1px solid rgba(127,140,160,.45);background:transparent;color:inherit;font-size:20px;cursor:pointer}
.fx-dots{display:flex;gap:6px;justify-content:center;margin:12px 0 0}.fx-dots i{width:8px;height:8px;border-radius:50%;background:rgba(127,140,160,.5)}.fx-dots i.on{background:#a9c25a}
.fx-step{display:flex;gap:12px;align-items:flex-start;margin:12px 0}.fx-step b.n{flex:0 0 30px;height:30px;border-radius:50%;background:#a9c25a;color:#10203a;display:flex;align-items:center;justify-content:center}
.fx-faq details{border-top:1px solid rgba(127,140,160,.25);padding:10px 0}.fx-faq summary{font-weight:700;cursor:pointer;min-height:32px}
.fx-log{font-size:13px;border-top:1px solid rgba(127,140,160,.25);padding:8px 0}.fx-log b{font-size:14px}.fx-log pre{white-space:pre-wrap;word-break:break-word;margin:4px 0 0;opacity:.75;font-size:12px}
.fx-tag{display:inline-block;font-size:11px;font-weight:700;border-radius:999px;padding:1px 8px;margin-right:6px;background:rgba(127,140,160,.25)}.fx-tag.error{background:#7a2330;color:#fff}.fx-tag.report{background:#a9c25a;color:#10203a}`;
    document.head.appendChild(st);
  }
  function open(html, opts = {}) {
    css(); close();
    const o = document.createElement('div'); o.className = 'fx'; o.id = 'fx'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true');
    o.innerHTML = `<div class="fx-card">${opts.noX ? '' : '<button class="fx-x" type="button" aria-label="Close">✕</button>'}${html}</div>`;
    document.body.appendChild(o);
    o.addEventListener('click', (e) => { if (e.target === o && !opts.noX) close(); if (e.target.closest('.fx-x')) close(); });
    return o.querySelector('.fx-card');
  }
  function close() { const o = document.getElementById('fx'); if (o) o.remove(); }

  /* ---------- Report a problem ---------- */
  function report() {
    const c = open(`<h2>Report a problem</h2><p class="fx-m">Tell us what happened and what you expected. Your coach gets this with the app version and the last few errors on this phone. No food, weight or workout data is sent.</p>
      <label for="fx-note">What happened?</label><textarea id="fx-note" maxlength="1000" placeholder="e.g. I tapped Save weigh-in and nothing happened"></textarea>
      <button class="fx-b pri" type="button" id="fx-send">Send</button><p class="fx-m" id="fx-msg" aria-live="polite"></p>`);
    c.querySelector('#fx-send').addEventListener('click', async () => {
      const note = c.querySelector('#fx-note').value.trim(), m = c.querySelector('#fx-msg'); if (!note) { m.textContent = 'Write a few words first.'; return; }
      m.textContent = 'Sending…'; const recent = lsGet('fitco-log', []).slice(0, 8).map((x) => `${new Date(x.t).toLocaleString()} ${x.app} ${x.v}: ${x.msg}`).join('\n');
      const ok = await send('report', note.slice(0, 120), recent, { note });
      if (ok) { m.textContent = 'Sent ✓ Thanks. Your coach will take a look.'; setTimeout(close, 1400); } else m.textContent = "Couldn't send right now (no signal?). Try again in a moment.";
    });
  }

  /* ---------- Help & FAQ ---------- */
  const COMMON_FAQ = [
    ['Where is my data kept?', 'In your own Google Sheet, in your Google Drive. The app keeps a copy on this phone so it works without signal. Your coach can view your Sheet (view only) if it was shared during setup.'],
    ['What does "Synced" mean?', 'Everything you saved is in your Sheet. If it says changes are waiting, they are saved on this phone and upload as soon as you have signal and are signed in.'],
    ['Can I use it without signal?', 'Yes. Log as usual; it uploads later. Photo reading needs signal.'],
    ['How do I install it?', 'Android (Chrome): tap ⋮ then "Add to Home screen". iPhone (Safari): tap Share then "Add to Home Screen". Open it from the new icon from then on.'],
    ['How do I get the latest version?', 'Pull down on the page to refresh. Updates also arrive on their own when you reopen the app.'],
    ['Something looks wrong', 'Use Report a problem (Admin › Help). It sends your note and the app version to your coach.'],
    ['How do I stop using the apps?', 'Admin › Help › Delete my data from this phone. It clears this phone, turns off reminders and stops sharing with your coach. Your Google Sheet stays yours.']
  ];
  function help() {
    const items = [...(C.help || []), ...COMMON_FAQ];
    open(`<h2>Help & FAQ</h2><div class="fx-faq">${items.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}</div>
      <button class="fx-b" type="button" id="fx-rp">Report a problem</button>`).querySelector('#fx-rp').addEventListener('click', report);
  }

  /* ---------- Welcome tour (once per app) and What's new (once per version) ---------- */
  function tour(force) {
    const key = 'fitco-tour-' + C.app; if (!force && lsGet(key, 0)) return false;
    const pages = C.tour || []; if (!pages.length) return false;
    let i = 0;
    const show = () => { const [h, p] = pages[i]; const last = i === pages.length - 1;
      const c = open(`<h2>${esc(h)}</h2><p>${esc(p)}</p><div class="fx-dots">${pages.map((_, j) => `<i class="${j === i ? 'on' : ''}"></i>`).join('')}</div>
        <button class="fx-b pri" type="button" id="fx-next">${last ? 'Get started' : 'Next'}</button>${last ? '' : '<button class="fx-b" type="button" id="fx-skip">Skip</button>'}`, { noX: true });
      c.querySelector('#fx-next').addEventListener('click', () => { if (last) { lsSet(key, 1); close(); } else { i++; show(); } });
      const sk = c.querySelector('#fx-skip'); if (sk) sk.addEventListener('click', () => { lsSet(key, 1); close(); }); };
    show(); return true;
  }
  function whatsNew(force) {
    const key = 'fitco-seen-' + C.app, seen = lsGet(key, ''), notes = (C.whatsNew || {})[C.version];
    if (!force) { lsSet(key, C.version); if ((!seen && !wasExisting) || seen === C.version || !notes) return false; }   // brand-new people get the tour instead
    if (!notes) { open(`<h2>What's new</h2><p>You're on ${esc(C.version)}.</p>`); return true; }
    open(`<h2>What's new in ${esc(C.version)}</h2><ul>${notes.map((n) => `<li style="margin:6px 0">${esc(n)}</li>`).join('')}</ul><button class="fx-b pri" type="button" id="fx-ok">Got it</button>`).querySelector('#fx-ok').addEventListener('click', close);
    return true;
  }

  /* ---------- Delete my data / leave ---------- */
  async function unshareCoach(sheetId) {
    const t = token(), coach = (window.FitcoFlags && window.FitcoFlags.COACH) || 'fitco.jbs@gmail.com'; if (!t || !sheetId) return false;
    try {
      const r = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(sheetId)}/permissions?fields=permissions(id,emailAddress)`, { headers: { Authorization: 'Bearer ' + t } });
      if (!r.ok) return false; const p = ((await r.json()).permissions || []).find((x) => String(x.emailAddress || '').toLowerCase() === coach); if (!p) return true;
      const d = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(sheetId)}/permissions/${p.id}`, { method: 'DELETE', headers: { Authorization: 'Bearer ' + t } });
      return d.ok;
    } catch (e) { return false; }
  }
  function leave() {
    const c = open(`<h2>Delete my data from this phone</h2><p>This will:</p><ul><li>clear both FitCo apps on this phone</li><li>turn off reminders</li><li>stop sharing your Sheet with your coach</li><li>sign you out</li></ul>
      <p>Your Google Sheet stays in your Google Drive and stays yours. You can delete it there if you want.</p><p class="fx-m">Anything not uploaded yet will be lost.</p>
      <button class="fx-b pri" type="button" id="fx-del">Delete from this phone</button><button class="fx-b" type="button" id="fx-cancel">Cancel</button><p class="fx-m" id="fx-msg" aria-live="polite"></p>`);
    c.querySelector('#fx-cancel').addEventListener('click', close);
    c.querySelector('#fx-del').addEventListener('click', async () => {
      const m = c.querySelector('#fx-msg'); m.textContent = 'Working…';
      const unshared = await unshareCoach(C.sheetId && C.sheetId());
      try { if (C.beforeLeave) await C.beforeLeave(); } catch (e) {}
      try { const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration(); const sub = reg && reg.pushManager && await reg.pushManager.getSubscription(); if (sub) await sub.unsubscribe(); } catch (e) {}
      await activity('Left: deleted data from phone' + (unshared ? '' : ' (coach sharing not removed)'));
      try { window.FitcoAuth && window.FitcoAuth.signOut && await window.FitcoAuth.signOut(); } catch (e) {}
      try { localStorage.clear(); sessionStorage.clear(); } catch (e) {}
      m.textContent = unshared ? 'Done. Restarting…' : `Done. Couldn't stop sharing automatically; in Google Sheets, remove ${'fitco.jbs@gmail.com'} under Share. Restarting…`;
      setTimeout(() => location.replace(location.pathname), unshared ? 900 : 4000);
    });
  }

  /* ---------- Invites ---------- */
  const inviteLink = (code, app) => (APPS[app || 'tracker'].url) + '?invite=' + encodeURIComponent(code);
  function inviteForm() {
    const c = open(`<h2>Invite someone</h2><p class="fx-m">They get a personal link that walks them through installing both apps, signing in and setting up. The link works for 30 days.</p>
      <label for="fx-in">First name</label><input id="fx-in" maxlength="40" autocomplete="off">
      <label for="fx-ie">Their Gmail (the Google account they'll sign in with)</label><input id="fx-ie" type="email" inputmode="email" autocomplete="off" placeholder="name@gmail.com">
      <button class="fx-b pri" type="button" id="fx-go">Make invite link</button><div id="fx-out" aria-live="polite"></div>`);
    c.querySelector('#fx-go').addEventListener('click', async () => {
      const name = c.querySelector('#fx-in').value.trim(), email = c.querySelector('#fx-ie').value.trim(), out = c.querySelector('#fx-out');
      if (!name) { out.innerHTML = '<p>Enter their first name.</p>'; return; }
      out.innerHTML = '<p>Making the link…</p>';
      try {
        const r = await fetch(worker() + '/admin/invite', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: token(), name, email }) });
        const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Error ' + r.status);
        const link = inviteLink(j.code), text = `Hi ${name}! Here's your invite to The Fit Company apps. Open this link on your phone and follow the steps: ${link}`;
        out.innerHTML = `<p><b>Step 1, before they sign in:</b> add ${esc(email || 'their Gmail')} as a Test user in Google Cloud (Google blocks their sign-in until you do).</p>
          <a class="fx-b" href="${TEST_USERS_URL}" target="_blank" rel="noopener">Open Google Cloud test users</a>
          <p><b>Step 2:</b> send them the link.</p><button class="fx-b pri" type="button" id="fx-share">Send invite…</button><p class="fx-m" style="word-break:break-all">${esc(link)}</p>`;
        out.querySelector('#fx-share').addEventListener('click', async () => {
          try { if (navigator.share) await navigator.share({ title: 'The Fit Company', text, url: link }); else { await navigator.clipboard.writeText(text); out.querySelector('#fx-share').textContent = 'Copied. Paste it into a text or email.'; } } catch (e) {}
        });
      } catch (e) { out.innerHTML = `<p>Couldn't make the link: ${esc(e.message)}. Sign in, then try again.</p>`; }
    });
  }
  /* The person opens the link: welcome page with the steps. */
  let installEvt = null; window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; });
  async function welcome(code) {
    lsSet('fitco-invite', code);
    let name = ''; try { const r = await fetch(worker() + '/invite?c=' + encodeURIComponent(code)); const j = await r.json(); name = j.name || ''; if (!r.ok) throw new Error(j.error); }
    catch (e) { if (!navigator.onLine) return; lsSet('fitco-invite', ''); open(`<h2>Welcome</h2><p>${esc(e.message || "This invite link didn't work.")}</p>`); return; }
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent), other = C.app === 'tracker' ? 'fitness' : 'tracker';
    const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    const c = open(`<h2>Welcome${name ? ', ' + esc(name) : ''}!</h2><p>Jonathan invited you to The Fit Company apps. Three quick steps:</p>
      <div class="fx-step"><b class="n">1</b><div><b>Add ${esc(APPS[C.app].name)} to your Home Screen</b><br>${standalone ? 'Done ✓' : installEvt ? '<button class="fx-b" type="button" id="fx-inst">Install</button>' : ios ? 'In Safari tap Share, then "Add to Home Screen".' : 'In Chrome tap ⋮, then "Add to Home screen".'}</div></div>
      <div class="fx-step"><b class="n">2</b><div><b>Add ${esc(APPS[other].name)} too</b><br><a class="fx-b" href="${inviteLink(code, other)}" target="_blank" rel="noopener">Open ${esc(APPS[other].name)}</a></div></div>
      <div class="fx-step"><b class="n">3</b><div><b>Sign in with Google and set up</b><br>Use the Google account you gave Jonathan. You'll get your own private Sheet; Jonathan can view it to coach you.</div></div>
      <button class="fx-b pri" type="button" id="fx-setup">Sign in and set up</button><button class="fx-b" type="button" id="fx-later">Later</button>`, { noX: true });
    const inst = c.querySelector('#fx-inst'); if (inst) inst.addEventListener('click', async () => { try { installEvt.prompt(); await installEvt.userChoice; } catch (e) {} inst.textContent = 'Done ✓'; });
    c.querySelector('#fx-later').addEventListener('click', close);
    c.querySelector('#fx-setup').addEventListener('click', () => { close(); if (C.onSetup) C.onSetup(name); });
  }
  /* Called by the app when setup finishes: marks the invite accepted for the admin's list. */
  function setupDone() { const code = lsGet('fitco-invite', ''); activity('Set up', code ? { invite: code } : undefined); if (code) lsSet('fitco-invite', ''); }

  /* ---------- Admin: logs and invites ---------- */
  async function renderLogs(host) {
    if (!host) return; css(); host.innerHTML = '<p class="fx-m">Loading…</p>';
    try {
      const r = await fetch(worker() + '/admin/logs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: token() }) });
      const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Error ' + r.status);
      const when = (t) => new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
      const inv = (j.invites || []).map((v) => `<div class="fx-log"><b>${esc(v.name)}</b> ${esc(v.email || '')} · invited ${when(v.t)} · ${v.accepted ? 'set up ✓ ' + esc(v.accepted.email) : 'not set up yet'}</div>`).join('');
      const logs = (j.logs || []).slice(0, 150).map((e) => `<div class="fx-log"><span class="fx-tag ${e.kind}">${e.kind}</span><b>${esc(e.msg || e.note)}</b><div>${when(e.t)} · ${esc(e.email)} · ${esc(e.app)} ${esc(e.version)}</div>${e.note && e.note !== e.msg ? `<pre>${esc(e.note)}</pre>` : ''}${e.detail ? `<details><summary>Details</summary><pre>${esc(e.detail)}</pre></details>` : ''}</div>`).join('');
      host.innerHTML = `<h3 style="margin:12px 0 4px">Invites</h3>${inv || '<p class="fx-m">None yet.</p>'}<h3 style="margin:16px 0 4px">Log (last 30 days)</h3>${logs || '<p class="fx-m">Nothing logged yet.</p>'}`;
    } catch (e) { host.innerHTML = `<p class="fx-m">Couldn't load the log: ${esc(e.message)}. Sign in, then try again.</p>`; }
  }

  function init(opts) {
    C = { ...C, ...opts };
    try { wasExisting = !!C.existing(); } catch (e) {}
    if (wasExisting && !lsGet('fitco-tour-' + C.app, 0)) lsSet('fitco-tour-' + C.app, 1);   // people already using the app skip the tour
    try { const prev = lsGet('fitco-ver-' + C.app, ''); if (prev !== C.version) { lsSet('fitco-ver-' + C.app, C.version); if (prev) setTimeout(() => activity(`Updated ${prev} → ${C.version}`), 4000); } } catch (e) {}
    /* An invite link: remember the code at once (the first visit can reload the page while the app installs
       itself), and keep showing the welcome steps on each open until they finish setup. */
    const urlCode = new URLSearchParams(location.search).get('invite');
    if (urlCode) { lsSet('fitco-invite', urlCode); try { history.replaceState(null, '', location.pathname); } catch (e) {} }
    const code = lsGet('fitco-invite', '');
    if (code && !window.FITCO_QA) { setTimeout(() => welcome(code), 3300); return; }   // after the opening screen
    setTimeout(() => { if (!window.FITCO_QA && !tour(false)) whatsNew(false); }, 3300);
  }
  window.FitcoExtras = { init, error, activity, report, help, tour, whatsNew, leave, inviteForm, welcome, setupDone, renderLogs, close, open, inviteLink };
})();

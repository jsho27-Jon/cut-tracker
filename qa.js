/* FitCo QA (1.5.8): Admin › Run checks, the same runner in both apps.
   Each app registers checks with FitcoQA.add(feature, sinceVersion, name, fn); new features add new
   checks, so the list grows into a full regression test release by release.
   Safety: before the checks run, everything the apps keep on this phone is copied aside, and every call
   to Google, Cloudflare or any other site is blocked, so nothing reaches your Sheet, Drive or reminders.
   When you tap Finish, the copy is put back exactly and the app restarts. If the app is closed in the
   middle, the copy is put back the next time it opens. */
(function () {
  const BK = 'fitco-qa-backup';
  // an interrupted run: put the real data back first
  try { const b = sessionStorage.getItem(BK) || localStorage.getItem('__' + BK); if (b) restore(JSON.parse(b)); } catch (e) {}
  const tests = [];
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  function assert(cond, msg) { if (!cond) throw new Error(msg || 'check failed'); }
  function eq(a, b, msg) { const A = JSON.stringify(a), B = JSON.stringify(b); if (A !== B) throw new Error((msg ? msg + ': ' : '') + `expected ${B}, got ${A}`); }
  function near(a, b, tol, msg) { if (!(Math.abs(a - b) <= (tol ?? 0.01))) throw new Error((msg ? msg + ': ' : '') + `expected ≈${b}, got ${a}`); }

  /* 1.6.1: the panel sits above everything, and the app behind it is hidden while checks run, so the
     safe copy the checks change (like a test exercise at Sets 4) never shows through a modal. */
  const css = `html.fc-qa-running body>*:not(#fc-qa){visibility:hidden!important}#fc-qa{position:fixed;inset:0;z-index:2147483000;background:#0b1d3a;color:#f2f5f5;overflow:auto;font:15px/1.4 system-ui,sans-serif;padding:calc(16px + env(safe-area-inset-top)) 16px calc(24px + env(safe-area-inset-bottom))}
#fc-qa h2{margin:0 0 4px;font:800 26px system-ui,sans-serif}#fc-qa .sub{margin:0 0 14px;color:#b3bcc6;font-size:13px}
#fc-qa .sum{display:flex;gap:10px;margin:0 0 14px;flex-wrap:wrap}#fc-qa .sum b{padding:6px 12px;border-radius:999px;background:rgba(255,255,255,.1)}
#fc-qa .sum .ok{color:#d3f48a}#fc-qa .sum .bad{color:#ff8a80}
#fc-qa h3{margin:16px 0 6px;font:700 15px system-ui,sans-serif;color:#a9c25a}
#fc-qa .t{display:grid;grid-template-columns:22px 1fr;gap:8px;padding:6px 0;border-top:1px solid rgba(255,255,255,.08)}
#fc-qa .t .why{grid-column:2;color:#ff8a80;font-size:13px}#fc-qa .t small{color:#8f99a5}
#fc-qa .fin{position:sticky;bottom:0;margin-top:18px;width:100%;min-height:52px;border:0;border-radius:16px;background:#ff8a2a;color:#000;font:800 17px system-ui,sans-serif}
#fc-qa .fin:disabled{opacity:.5}`;

  async function run(appName, version) {
    if (document.getElementById('fc-qa')) return;
    // 1. copy everything aside (kept in two places in case the app is closed mid-run)
    const snap = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k !== '__' + BK) snap[k] = localStorage.getItem(k); }
    try { const j = JSON.stringify(snap); sessionStorage.setItem(BK, j); localStorage.setItem('__' + BK, j); } catch (e) {}
    // 2. no network to anything but this app's own files
    window.FITCO_QA = true;
    const realFetch = window.fetch;
    window.fetch = (u, o) => { const url = String(u && u.url || u); if (new URL(url, location.href).origin !== location.origin) return Promise.reject(new Error('blocked during checks')); return realFetch(u, o); };
    // 3. the results screen
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    const box = document.createElement('div'); box.id = 'fc-qa'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Checks');
    box.innerHTML = `<h2>Checks · ${appName} ${version}</h2><p class="sub">Running on a safe copy. Your real data and Sheet aren't touched.</p><div class="sum" id="qa-sum"><b>Running…</b></div><div id="qa-list"></div><button class="fin" id="qa-fin" disabled>Finish and restart the app</button>`;
    document.body.appendChild(box); document.documentElement.classList.add('fc-qa-running');
    const list = box.querySelector('#qa-list'); let pass = 0, fail = 0, lastFeat = '';
    const byFeat = [...tests].sort((a, b) => a.feature.localeCompare(b.feature));
    for (const t of byFeat) {
      if (t.feature !== lastFeat) { lastFeat = t.feature; list.insertAdjacentHTML('beforeend', `<h3>${esc(t.feature)}</h3>`); }
      const row = document.createElement('div'); row.className = 't'; row.innerHTML = `<span>…</span><span>${esc(t.name)} <small>(since ${esc(t.since)})</small></span>`; list.appendChild(row);
      try { await Promise.race([Promise.resolve().then(() => t.fn({ assert, eq, near, sleep })), sleep(8000).then(() => { throw new Error('timed out'); })]); row.firstChild.textContent = '✅'; pass++; t.result = 'pass'; }
      catch (e) { row.firstChild.textContent = '❌'; row.insertAdjacentHTML('beforeend', `<span class="why">${esc(e && e.message || e)}</span>`); fail++; t.result = 'fail'; t.error = String(e && e.message || e); }
      document.querySelectorAll('.sheet-wrap, .fc-menu').forEach((n) => n.remove());   // close anything a check left open
      box.querySelector('#qa-sum').innerHTML = `<b class="ok">${pass} passed</b>${fail ? `<b class="bad">${fail} failed</b>` : ''}<b>${tests.length} checks</b>`;
    }
    const fin = box.querySelector('#qa-fin'); fin.disabled = false; fin.focus();
    window.__fitcoQaResult = { pass, fail, tests: tests.map((t) => ({ feature: t.feature, since: t.since, name: t.name, result: t.result, error: t.error })) };
    fin.addEventListener('click', () => { restore(snap); location.reload(); });
    return window.__fitcoQaResult;
  }
  function restore(snap) {
    try { localStorage.clear(); Object.entries(snap).forEach(([k, v]) => localStorage.setItem(k, v)); sessionStorage.removeItem(BK); localStorage.removeItem('__' + BK); } catch (e) {}
  }
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  window.FitcoQA = { add: (feature, since, name, fn) => tests.push({ feature, since, name, fn }), run, tests };
})();

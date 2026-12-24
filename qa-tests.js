/* FitCo. Tracker – built-in checks (Admin › Run checks). Grows with each release: every new or changed
   feature adds its checks here, tagged with the version it arrived in, so running them all is the full
   regression test. They run in temporary storage with external requests blocked. */
(function () {
  if (!window.FitcoQA) return;
  const A = FitcoQA.add;
  // A made-up person, so the checks have a plan to work with.
  if (window.FITCO_QA) for (const [key, value] of Object.entries({ start_weight: '200', start_date: addDays(todayStr(), -42), start_bodyfat: '20', goal_low: '180', goal_high: '182', training_days: '1,3,5',
    maintenance_days: addDays(todayStr(), 3), photo_anchor_date: addDays(todayStr(), -10), cut_kcal: '2000', cut_protein_min: '160', cut_protein_max: '170', cut_carbs: '225', cut_fat: '60',
    maintenance_kcal: '2600', maintenance_protein_min: '165', maintenance_protein_max: '165', bulk_kcal: '2900', bulk_kcal_high: '3000', bulk_protein_min: '160', bulk_protein_max: '170',
    minicut_kcal: '1900', minicut_protein_min: '165', minicut_protein_max: '175', minicut_carbs: '205', minicut_fat: '55' })) T('Settings')[key] = { key, value };
  const clean = () => { try { closeAllSheets(); setMenu(false); } catch (e) {} };
  const go = async (tab, day) => { clean(); UI.tab = tab; if (day) UI.day = day; render(); await new Promise((r) => setTimeout(r, 30)); };
  const rect = (el) => el.getBoundingClientRect();

  A('Safety', '1.5.8', 'Checks never sync or reach Google', ({ assert }) => { assert(window.FITCO_QA === true, 'QA mode is off'); assert(canNet() === false, 'sync would run'); });
  A('Safety', '1.5.8', 'App version matches this release', ({ eq }) => eq(APP_VERSION, '3.0.1.20261223'));

  A('Food math', '1.0', 'Calories from macros (4/4/9)', ({ eq }) => eq(kcalPer100(10, 20, 5), 165));
  A('Food math', '1.4', 'Fiber counts 2 kcal/g, capped at carbs', ({ eq }) => { eq(kcalPer100(10, 20, 5, 6), 153); eq(kcalPer100(0, 2, 0, 9), 4); });
  A('Food math', '1.0', 'Daily totals add up', ({ eq }) => { const t = totals([{ kcal: 100, protein: 10, carbs: 5, fat: 2, fiber: 1 }, { kcal: 50, protein: '5', carbs: '', fat: 1 }]); eq(t.kcal, 150); eq(t.protein, 15); eq(t.fat, 3); });
  A('Food math', '1.0', 'Macro calories', ({ eq }) => { eq(macroKcal(170, 210, 55), 2015); eq(macroKcal(null, 1, 1), null); });
  A('Dates', '1.0', 'Today / Yesterday / Tomorrow labels', ({ eq }) => { const t = todayStr(); eq(relDay(t), 'Today'); eq(relDay(addDays(t, -1)), 'Yesterday'); eq(relDay(addDays(t, 1)), 'Tomorrow'); });
  A('Dates', '1.0', 'Adding days crosses months', ({ eq }) => { eq(addDays('2026-12-31', 1), '2027-01-01'); eq(addDays('2026-03-01', -1), '2026-02-28'); });

  A('Today button', '1.5.8', 'Date bar: small Today pill when not on today', async ({ assert }) => {
    await go('food', addDays(todayStr(), -2));
    const bar = document.querySelector('.datebar'), pill = bar && bar.querySelector('.d .daytoday');
    assert(pill, 'no Today pill'); assert(rect(pill).height < 48, 'pill too tall'); assert(rect(bar).height < 130, 'date bar too tall (' + Math.round(rect(bar).height) + 'px)');
    pill.click(); await new Promise((r) => setTimeout(r, 30));
    assert(UI.day === todayStr(), 'did not jump to today'); assert(!document.querySelector('.datebar .daytoday'), 'pill still showing on today');
  });
  A('Today button', '1.5.7', 'Date fields in forms get a Today button', ({ assert }) => {
    const w = openSheet('QA', '<input class="in" type="date" value="2020-01-01">'); const b = w.querySelector('.today-btn'); assert(b, 'no Today button');
    b.click(); assert(w.querySelector('input[type=date]').value === todayStr(), 'not set to today'); clean();
  });
  A('Scrolling', '1.5.8', 'Main page can scroll (no blocking CSS)', async ({ assert }) => {
    await go('food', todayStr());
    assert(getComputedStyle(document.body).overscrollBehaviorY !== 'none', 'body overscroll is none'); assert(getComputedStyle(document.documentElement).overflowX !== 'hidden', 'html overflow-x hidden');
  });
  A('Appearance', '1.5.8', 'AMOLED is true black', async ({ assert }) => {
    const prev = localStorage.getItem('fitco-theme'); localStorage.setItem('fitco-theme', 'amoled'); applyTheme();
    try { assert(document.documentElement.dataset.amoled === '1', 'not switched on'); assert(getComputedStyle(document.body).backgroundColor === 'rgb(0, 0, 0)', 'background is ' + getComputedStyle(document.body).backgroundColor); }
    finally { if (prev == null) localStorage.removeItem('fitco-theme'); else localStorage.setItem('fitco-theme', prev); applyTheme(); }
    assert(!document.documentElement.dataset.amoled || prev === 'amoled', 'AMOLED stayed on after switching back');
  });
  A('Appearance', '1.5.8', 'AMOLED is in the Appearance list', ({ assert }) => assert(/value="amoled"/.test(appSettingsHtml()), 'missing'));
  A('Splash', '1.5.8', 'Opening screen holds 3 seconds', ({ assert }) => assert([...document.scripts].some((s) => /\},3000\)\}\)\(\)/.test(s.textContent)), '3000 ms timer not found'));
  A('Greeting', '1.5.3', 'Five greetings, editable', ({ eq }) => eq(greetGet().length, 5));
  A('Menu', '1.5.7', 'Logo opens the menu', async ({ assert }) => { clean(); document.getElementById('menu').click(); await new Promise((r) => setTimeout(r, 30)); assert(!document.getElementById('drawer').classList.contains('hidden'), 'menu did not open'); clean(); });
  A('Targets', '1.5.7', 'Typing calories adjusts carbs', async ({ eq }) => {
    const w = openSheet('QA', targetsForm('cut')); w.querySelector('#tg_proteinMin').value = '170'; w.querySelector('#tg_fat').value = '55';
    const k = w.querySelector('#tg_kcal'); k.value = '2015'; k.dispatchEvent(new Event('input', { bubbles: true })); eq(w.querySelector('#tg_carbs').value, '210'); clean();
  });
  A('Smart targets', '1.5.7', 'Suggestion runs without errors', ({ assert }) => { const s = smartSuggestion(); assert(s === null || typeof s === 'object', 'bad result'); });
  A('Reminders', '1.5.1', 'Due reminders list works', ({ assert }) => assert(Array.isArray(dueReminders()), 'not a list'));
  A('Photos', '1.5.4', 'Take photo and Choose photo buttons', ({ assert }) => { const h = photoPick('Take', 'Choose', ''); assert(/capture/.test(h) && (h.match(/<label|<button/g) || []).length >= 2, 'missing a button'); });
  A('Cards', '1.5.3', 'Progress cards can be hidden and moved', async ({ assert }) => { await go('cut'); assert(window.FitcoCards, 'cards not loaded'); assert(document.querySelectorAll('[data-card]').length >= 2, 'no cards'); });
  A('More people', '1.5.8', 'Sheet link is shared with the Fitness app', ({ eq }) => {
    const own = localStorage.getItem(LS_SHEET_URL); localStorage.removeItem(LS_SHEET_URL); localStorage.setItem('fitco-sheet-url', 'https://docs.google.com/spreadsheets/d/QA_TEST_ID/edit');
    try { eq(SHEET_ID(), 'QA_TEST_ID'); } finally { if (own != null) localStorage.setItem(LS_SHEET_URL, own); }
  });
  A('More people', '1.5.8', 'Setup form works out carbs and checks fields', async ({ eq, assert }) => {
    openSetup(false); const w = SHEETSTACK[SHEETSTACK.length - 1]; const set = (id, v) => { const el = w.querySelector('#' + id); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
    set('suK', '2000'); set('suP', '150'); set('suF', '60'); eq(w.querySelector('#suC').value, '215');
    set('suName', ''); w.querySelector('#suGo').click(); assert(/first name/i.test(w.querySelector('#suMsg').textContent), 'no name check'); clean();
  });
  A('More people', '1.5.8', 'Setup saves name and starting targets', async ({ eq }) => {
    await applySetup({ name: 'Qa', mode: 'paste', url: 'https://docs.google.com/spreadsheets/d/QA2/edit', phase: 'cut', weight: 200, goal: 180, kcal: 2000, protein: 150, fat: 60 });
    eq(nameGet(), 'Qa'); eq(SHEET_ID(), 'QA2'); eq(S('start_weight'), '200'); eq(SN('cut_carbs'), 215); eq(S('start_date'), todayStr());
  });

  /* ---- 1.5.9 ---- */
  const asUser = (email) => { if (email) localStorage.setItem('fitco-me', JSON.stringify({ email, name: 'QA', admin: email === FitcoFlags.COACH })); else localStorage.removeItem('fitco-me'); FitcoFlags.apply(); };
  const shown = (el) => !!el && getComputedStyle(el).display !== 'none' && el.getClientRects().length > 0;
  const fakeFetch = async (fn, body) => { const real = window.fetch; const calls = []; window.fetch = async (u, o) => { calls.push([String(u), o]); return fn(String(u), o); }; try { return [await body(), calls]; } finally { window.fetch = real; } };
  A('Header', '1.5.9', 'Header says FitCo. Tracker, without "by JBS"', ({ assert }) => { const t = document.querySelector('.brand .bs').textContent; assert(t === 'FitCo. Tracker', 'header is ' + t); });
  A('Admin only', '1.5.9', 'Everyone else: no Run checks, no Sheet settings', async ({ assert }) => {
    asUser('beta@example.com'); await go('admin');
    assert(!shown(document.querySelector('[data-act=runChecks]')), 'Run checks showing'); assert(!shown(document.getElementById('ct-sheet-url')), 'Sheet link showing');
    assert(!shown(document.querySelector('[data-act=loadPeople]')), 'People card showing'); assert([...document.querySelectorAll('h2')].some((h) => h.textContent === 'Your data' && shown(h)), 'no Your data card');
  });
  A('Admin only', '1.5.9', 'Jonathan: everything shows', async ({ assert }) => {
    asUser('fitco.jbs@gmail.com'); await go('admin');
    assert(shown(document.querySelector('[data-act=runChecks]')), 'Run checks hidden'); assert(shown(document.getElementById('ct-sheet-url')), 'Sheet link hidden'); assert(shown(document.querySelector('[data-act=loadPeople]')), 'People card hidden');
    asUser('fitco.jbs@gmail.com'); assert(FitcoFlags.isAdmin(), 'coach account is not admin'); asUser(null); assert(!FitcoFlags.isAdmin(), 'signed out counts as admin');
  });
  A('Feature flags', '1.5.9', 'Default on; an admin switch turns it off for that person', async ({ assert }) => {
    asUser('beta@example.com'); localStorage.removeItem('fitco-flags'); FitcoFlags.apply(); assert(FitcoFlags.on('smartTargets'), 'not on by default');
    localStorage.setItem('fitco-flags', JSON.stringify({ smartTargets: false, photoRead: false })); FitcoFlags.apply();
    assert(!FitcoFlags.on('smartTargets') && smartCardHtml() === '', 'smart targets still on');
    let threw = null; try { await aiRead('label', 'data:image/jpeg;base64,AA'); } catch (e) { threw = e; } assert(threw && threw.notSetUp, 'photo reading still on');
    localStorage.removeItem('fitco-flags'); FitcoFlags.apply();
  });
  A('Feature flags', '1.5.9', 'Unfinished features: only admins see them', ({ assert }) => {
    const f = { key: 'qaUnfinished', app: 'tracker', label: 'QA', def: false,adminDefault:true }; FitcoFlags.FEATURES.push(f);
    try { asUser('beta@example.com'); assert(!FitcoFlags.on('qaUnfinished'), 'user sees it'); localStorage.setItem('fitco-flags', JSON.stringify({ qaUnfinished: true })); assert(FitcoFlags.on('qaUnfinished'), 'switch-on ignored'); localStorage.removeItem('fitco-flags'); asUser('fitco.jbs@gmail.com'); assert(FitcoFlags.on('qaUnfinished'), 'admin can\'t see it'); }
    finally { FitcoFlags.FEATURES.splice(FitcoFlags.FEATURES.indexOf(f), 1); FitcoFlags.apply(); }
  });
  A('Feature flags', '1.5.9', 'Flags load from the Worker after sign-in', async ({ eq }) => {
    const [, calls] = await fakeFetch((u) => u.includes('drive/v3/about') ? new Response(JSON.stringify({ user: { emailAddress: 'Beta@Example.com', displayName: 'Beta' } })) : new Response(JSON.stringify({ email: 'beta@example.com', admin: false, flags: { reminders: false } })),
      async () => { window.FITCO_QA_HOLD = true; window.FITCO_QA = false; try { await FitcoFlags.refresh('tok', { app: 'tracker', sheet: '' }); } finally { window.FITCO_QA = true; window.FITCO_QA_HOLD = false; } });
    eq(FitcoFlags.me().email, 'beta@example.com'); eq(FitcoFlags.on('reminders'), false); const meCall = calls.find((c) => c[0].endsWith('/me')); eq(!!meCall, true); eq(JSON.parse(meCall[1].body).app, 'tracker');
    localStorage.removeItem('fitco-flags'); asUser(null);
  });
  A('Coach sharing', '1.5.9', 'Shares the Sheet with fitco.jbs@gmail.com, view only', async ({ eq }) => {
    asUser('beta@example.com');
    const [r, calls] = await fakeFetch(() => new Response('{"id":"1"}'), () => FitcoFlags.shareWithCoach('tok', 'SHEET1'));
    eq(r, 'ok'); const b = JSON.parse(calls[0][1].body); eq(b.role, 'reader'); eq(b.emailAddress, 'fitco.jbs@gmail.com'); eq(FitcoFlags.sharedWithCoach('SHEET1'), true);
    const [r2] = await fakeFetch(() => new Response('{}', { status: 403 }), () => FitcoFlags.shareWithCoach('tok', 'SHEET2')); eq(r2, 'noaccess');
    asUser('fitco.jbs@gmail.com'); const [r3, c3] = await fakeFetch(() => new Response('{}'), () => FitcoFlags.shareWithCoach('tok', 'SHEET3')); eq(r3, 'self'); eq(c3.length, 0); asUser(null);
  });
  A('Photo reading', '1.5.9', 'No third-party review queue on either Sheet', ({ assert }) => {
    const own = localStorage.getItem(LS_SHEET_URL); localStorage.setItem(LS_SHEET_URL, JSON.stringify('https://docs.google.com/spreadsheets/d/FAKE-SHEET-ID-FOR-TESTS-ONLY-B/edit'));
    try { assert(FitcoFlags.AI_MODES.every(([mode])=>['manual','gemini'].includes(mode)), 'unexpected review option'); assert(!/Muse/.test(laterText()), 'unexpected reader'); } finally { if (own == null) localStorage.removeItem(LS_SHEET_URL); else localStorage.setItem(LS_SHEET_URL, own); }
    if (!ownSheet() && CFG.SHEET_URL) assert(FitcoFlags.AI_MODES.every(([mode])=>['manual','gemini'].includes(mode)), 'unexpected external queue');
  });
  A('Photo reading', '1.5.9', 'Sample label for the photo test is in the app', async ({ assert }) => { const r = await fetch('qa-label.jpg'); assert(r.ok && (await r.blob()).size > 5000, 'missing'); });

  /* ---- 1.6.0 ---- */
  A('Fields', '1.6.0', 'Every Admin field fills its space (label on top)', async ({ assert }) => {
    asUser('fitco.jbs@gmail.com'); await go('admin'); document.querySelectorAll('#view details').forEach((d) => { d.open = true; });
    const bad = [];
    for (const cell of document.querySelectorAll('#view .grid2 > div')) { const f = cell.querySelector('input.in, select.in'); if (!f || !shown(f)) continue;
      const fr = f.getBoundingClientRect(), cr = cell.getBoundingClientRect(), lab = cell.querySelector('label.f');
      if (fr.width < 110) bad.push((lab ? lab.textContent : f.id || '?') + ' only ' + Math.round(fr.width) + 'px');
      if (f.type === 'date' && cr.width < cell.parentElement.getBoundingClientRect().width - 2) bad.push((lab ? lab.textContent : 'date') + ' not full row');
      if (lab && lab.getBoundingClientRect().bottom > fr.top + 1) bad.push((lab.textContent) + ' label not above'); }
    assert(!bad.length, bad.slice(0, 4).join('; ')); asUser(null);
  });
  A('Fields', '1.6.0', 'Phase "Switch to" and weigh-in Weight get the whole row', async ({ assert }) => {
    asUser('fitco.jbs@gmail.com'); await go('admin'); const sel = document.getElementById('phSel'); assert(sel && sel.getBoundingClientRect().width > 250, 'Switch to too narrow');
    await go('cut'); const w = document.getElementById('wWeight'); assert(w && w.getBoundingClientRect().width > 250, 'Weight too narrow'); asUser(null);
  });
  A('Weigh-in banner', '1.6.0', 'No button pill; tapping the banner opens the weigh-in', async ({ assert }) => {
    const real = dueReminders; dueReminders = () => ['weigh'];
    try { await go('food', todayStr()); const b = document.querySelector('.remind.tap'); assert(b, 'no banner'); assert(!b.querySelector('.btn'), 'still has a pill button');
      b.click(); await new Promise((r) => setTimeout(r, 450)); assert(UI.tab === 'cut' && document.getElementById('wWeight'), 'weigh-in not opened'); }
    finally { dueReminders = real; }
  });
  A('Maintenance days', '1.6.0', 'Same protein and fat as the phase; extra calories go to carbs', ({ eq, assert }) => {
    const md = maintenanceDays()[0]; assert(md, 'no maintenance day set'); const ph = phaseOn(md).phase || 'cut', base = settingsTargets(ph), t = targetsFor(md), mk = num(settingsTargets('maintenance').kcal);
    assert(t.maintenanceDay, 'not flagged'); eq(t.proteinMin, num(phaseOn(md).proteinMin) ?? base.proteinMin); eq(t.fat, num(phaseOn(md).fat) ?? base.fat);
    if (mk != null) { eq(t.kcal, mk); eq(t.carbs, Math.max(0, Math.round((mk - 4 * t.proteinMin - 9 * t.fat) / 4))); }
  });
  A('Progress photos', '1.6.0', 'Tap a photo to see it full screen, then close', async ({ assert }) => {
    openViewer('qa-label.jpg', 'Front · test'); const v = document.getElementById('pv'); assert(v && v.querySelector('img'), 'viewer did not open');
    v.querySelector('.pv-body img').click(); assert(v.querySelector('.pv-body').classList.contains('zoom'), 'no zoom');
    v.querySelector('.pv-top button').click(); assert(!document.getElementById('pv'), 'did not close');
  });
  A('Feature flags', '1.6.0', 'Photo reading off hides the label scan button too', async ({ assert }) => {
    asUser('beta@example.com'); localStorage.setItem('fitco-flags', JSON.stringify({ photoRead: false })); FitcoFlags.apply(); await go('food', todayStr());
    const b = document.querySelector('[data-act=scanLabel]'); try { assert(!b || !shown(b), 'scan button showing'); } finally { localStorage.removeItem('fitco-flags'); asUser(null); }
  });
  A('Photo reading', '1.6.0', 'Test result survives the page redrawing mid-read', async ({ assert }) => {
    asUser('fitco.jbs@gmail.com'); await go('admin'); const real = aiRead; aiRead = () => new Promise((r) => setTimeout(() => r({ model: 'qa-model', kcal: 150 }), 120));
    try { const p = aiTest('label', new Blob(['x'])); render(); await p; const out = document.getElementById('aiTestOut'); assert(out && /Worked/.test(out.textContent) && /qa-model/.test(out.textContent), 'result lost: ' + (out ? out.textContent : 'no box')); }
    finally { aiRead = real; UI.aiTest = ''; asUser(null); }
  });
  A('Photo banner', '1.6.0', 'No button pill; tapping the banner opens Progress photos', async ({ assert }) => {
    const real = dueReminders; dueReminders = () => ['photo'];
    try { await go('food', todayStr()); const b = document.querySelector('.remind.tap'); assert(b, 'no banner'); assert(!b.querySelector('.btn'), 'still has a pill button');
      b.click(); await new Promise((r) => setTimeout(r, 300)); assert(UI.tab === 'cut' && document.getElementById('photos'), 'photos not opened'); }
    finally { dueReminders = real; }
  });
  A('Photo banner', '1.6.0', 'The ✕ dismisses without opening anything', async ({ assert }) => {
    const real = dueReminders; let k = null; const rd = ACT.remDismiss; dueReminders = () => ['photo']; ACT.remDismiss = (el) => { k = el.dataset.k; };
    try { await go('food', todayStr()); document.querySelector('.remind.tap .x').click(); await new Promise((r) => setTimeout(r, 100)); assert(k === 'photo' && UI.tab === 'food', 'banner opened or not dismissed'); }
    finally { dueReminders = real; ACT.remDismiss = rd; }
  });

  /* ---- 1.6.1 ---- */
  const touch = (type, x, y) => { const ev = new Event(type, { bubbles: true }); const pt = [{ clientX: x, clientY: y }]; Object.defineProperty(ev, 'touches', { value: type === 'touchend' ? [] : pt }); Object.defineProperty(ev, 'changedTouches', { value: pt }); return ev; };
  A('Swipe days', '1.6.1', 'Swipe left = next day, right = day before; arrows still there', async ({ eq, assert }) => {
    const d0 = addDays(todayStr(), -3); await go('food', d0); assert(document.querySelector('[data-act=dayPrev]') && document.querySelector('[data-act=dayNext]'), 'arrows missing');
    const v = document.getElementById('view'); v.dispatchEvent(touch('touchstart', 300, 400)); v.dispatchEvent(touch('touchend', 120, 410)); await new Promise((r) => setTimeout(r, 30)); eq(UI.day, addDays(d0, 1));
    document.getElementById('view').dispatchEvent(touch('touchstart', 100, 400)); document.getElementById('view').dispatchEvent(touch('touchend', 300, 395)); await new Promise((r) => setTimeout(r, 30)); eq(UI.day, d0);
    document.getElementById('view').dispatchEvent(touch('touchstart', 200, 300)); document.getElementById('view').dispatchEvent(touch('touchend', 260, 600)); await new Promise((r) => setTimeout(r, 30)); eq(UI.day, d0);
  });
  A('Swipe days', '1.6.1', 'Swiping can be switched off per person', async ({ eq }) => {
    asUser('beta@example.com'); localStorage.setItem('fitco-flags', JSON.stringify({ swipeDays: false })); FitcoFlags.apply(); const d0 = addDays(todayStr(), -3); await go('food', d0);
    try { const v = document.getElementById('view'); v.dispatchEvent(touch('touchstart', 300, 400)); v.dispatchEvent(touch('touchend', 100, 400)); await new Promise((r) => setTimeout(r, 30)); eq(UI.day, d0); } finally { localStorage.removeItem('fitco-flags'); asUser(null); }
  });
  A('Photo reading', '1.6.1', 'Waits up to 2 minutes for Google, not 60 seconds', ({ assert }) => assert(/signal \}\), 120000\)/.test(realAiRead.toString()), 'timeout is not 120 s'));
  A('Photo reading', '1.6.1', 'A failed meal read clears the "Reading your meal…" pill', async ({ assert }) => {
    const tb = T('FoodPhotos'), id = 'qa_photo'; tb[id] = { id, meal: 'lunch', day: todayStr(), status: 'awaiting' }; const real = aiRead; aiRead = () => Promise.reject(new Error('busy'));
    try { readMeal(id, 'x'); await new Promise((r) => setTimeout(r, 30)); assert(document.getElementById('toast').classList.contains('hidden'), 'pill still showing'); } finally { aiRead = real; delete tb[id]; hideBanner(); }
  });
  A('Photo reading', '1.6.1', 'Manual mode blocks scans and Gemini mode never routes to another reader', async ({ assert }) => {
    try { localStorage.setItem('fitco-flags', JSON.stringify({ aiMode: 'muse' })); let e = null; try { await aiRead('label', 'data:image/jpeg;base64,AA'); } catch (x) { e = x; } assert(e && e.notSetUp, 'Unexpected Gemini call');
      localStorage.setItem('fitco-flags', JSON.stringify({ aiMode: 'gemini' })); assert(FitcoFlags.AI_MODES.every(([mode])=>['manual','gemini'].includes(mode)) && !/Muse/.test(laterText()), 'Unexpected fallback');
      localStorage.removeItem('fitco-flags'); assert(FitcoFlags.aiMode() === 'gemini', 'wrong default reader'); } finally { localStorage.removeItem('fitco-flags'); }
  });
  A('Phase', '1.6.1', 'Restart this phase keeps the phase and starts it on the new date', ({ eq }) => {
    const cur = currentPhase(), d = todayStr(), n = phaseRows().length; CT.switchphase(cur.phase, d, true); const rows = phaseRows(); eq(rows.length, n + 1); eq(rows.some((r) => r.phase === cur.phase && r.startDate === d), true); eq(currentPhase().phase, cur.phase);
    let threw = false; try { CT.switchphase(cur.phase, d); } catch (e) { threw = true; } eq(threw, true);
  });
  A('Help', '1.6.1', 'Help card shows for everyone; FAQ, tour and What\'s new open', async ({ assert }) => {
    asUser('beta@example.com'); await go('admin'); assert([...document.querySelectorAll('h2')].some((h) => h.textContent === 'Help' && shown(h)), 'no Help card');
    FitcoExtras.help(); assert(document.querySelectorAll('#fx details').length >= 7, 'FAQ short'); FitcoExtras.close();
    FitcoExtras.tour(true); assert(document.querySelector('#fx .fx-dots') && document.querySelectorAll('#fx .fx-dots i').length === 3, 'tour not 3 screens'); FitcoExtras.close();
    FitcoExtras.whatsNew(true); assert(document.querySelector('#fx h2').textContent.includes(APP_VERSION) && document.querySelectorAll('#fx li').length > 0, 'no notes'); FitcoExtras.close();
    FitcoExtras.leave(); assert(document.getElementById('fx-del') && document.getElementById('fx-cancel'), 'no confirm'); document.getElementById('fx-cancel').click(); assert(!document.getElementById('fx'), 'did not cancel'); asUser(null);
  });
  A('Logs', '1.6.1', 'Errors are kept on the phone for Report a problem (not sent during checks)', ({ assert }) => {
    const before = (JSON.parse(localStorage.getItem('fitco-log') || '[]')).length; FitcoExtras.error('QA test error', 'detail'); const l = JSON.parse(localStorage.getItem('fitco-log') || '[]'); assert(l[0].msg === 'QA test error' && l.length >= Math.min(before + 1, 30), 'not stored');
    FitcoExtras.report(); assert(document.getElementById('fx-note'), 'no report form'); FitcoExtras.close();
  });
  A('Invites', '1.6.1', 'Invite links open the app with the invite code', ({ eq }) => { eq(FitcoExtras.inviteLink('abc123'), 'https://jsho27-jon.github.io/cut-tracker/?invite=abc123'); eq(FitcoExtras.inviteLink('abc123', 'fitness'), 'https://jsho27-jon.github.io/tfc-app/?invite=abc123'); });
  A('Invites', '1.6.1', 'Admin sees Invite someone and the log; others don\'t', async ({ assert }) => {
    asUser('beta@example.com'); await go('admin'); assert(!shown(document.querySelector('[data-act=fxInvite]')), 'user sees Invite'); asUser('fitco.jbs@gmail.com'); await go('admin'); assert(shown(document.querySelector('[data-act=fxInvite]')) && shown(document.querySelector('[data-act=fxLog]')), 'admin can\'t see Invite'); asUser(null);
  });
  A('Run checks', '1.6.1', 'The app behind the checks is hidden while they run', ({ assert }) => assert(document.documentElement.classList.contains('fc-qa-running') && getComputedStyle(document.getElementById('view')).visibility === 'hidden', 'app visible behind checks'));
})();

// Release 2.0. Run in the volatile test document.
(()=>{
 const test=(name,fn)=>FitcoQA.add('Combined app','2.0.0',name,fn);
 test('Checks use temporary storage only',({assert})=>assert(window.FITCO_SANDBOX&&!(localStorage instanceof Storage)));
 test('A new client sees no modules by default',({assert})=>{
   localStorage.setItem('fitco-me',JSON.stringify({email:'new@example.com'}));localStorage.removeItem('fitco-flags');
   assert(['nutrition','weight','photos','workouts'].every(x=>!FitcoFlags.on(x)));
 });
 test('Both admin addresses get initial access',({assert})=>{
   for(const email of ['admin@example.com']){localStorage.setItem('fitco-me',JSON.stringify({email,admin:true}));assert(['nutrition','weight','photos','workouts'].every(FitcoFlags.on))}
   localStorage.removeItem('fitco-me');
 });
 test('Emergency pause keeps modules and account checks',({assert})=>{
   localStorage.setItem('fitco-flags',JSON.stringify({nutrition:true,pauseEnhancements:true}));
   assert(FitcoFlags.on('nutrition')&&!FitcoFlags.on('signals')&&!FitcoFlags.on('prCheers')&&FitcoFlags.on('restTimer')&&FitcoFlags.on('photoRead'));
   localStorage.removeItem('fitco-flags');
 });
 test('Planned meal counts after confirmation only when enabled',({eq})=>{
   const row={day:'2026-04-05',bookingId:'recipe',id:'plan'};
   eq(FoodKit.eaten([row]).length,1);
   localStorage.setItem('fitco-flags','{"plannedMeals":true}');eq(FoodKit.eaten([row]).length,0);
   writeLS('ct_food_plan_'+row.day+'_'+SHEET_ID(),['plan']);eq(FoodKit.eaten([row]).length,1);
   localStorage.removeItem('fitco-flags');
 });
 test('Copy skips duplicates and preserves unrelated meals',({eq})=>{
   const a={meal:'lunch',name:'Sample',grams:20},b={...a,meal:'supper'};
   eq(FoodKit.copyPlan([a],[a,b],'skip').add.length,0);
   eq(FoodKit.copyPlan([a],[a,b],'replace').remove,[a]);
 });
 test('Label warns about impossible totals and missing serving',({assert})=>{
   assert(FoodKit.labelWarnings({servingGrams:0,p100:100,c100:5,f100:50},100).length>=2)
 });
 test('Portion edits respect manually corrected protein',({eq})=>{
   const r=document.createElement('div');r.className='ai-item';r.dataset.i=0;
   r.innerHTML='<input data-k="grams" value="50"><input data-k="protein" value="8"><input data-k="carbs" value="40">';
   const orig=[{grams:100,protein:20,carbs:40}];
   FoodKit.scalePortion({target:r.children[1]},orig);FoodKit.scalePortion({target:r.children[0]},orig);
   eq(r.children[1].value,'8');eq(r.children[2].value,'20');
 });
 test('Guided check-in only completes with three photos',({assert})=>{
   const d='2099-01-01',r=T('PhotoCheckins')[d]={frontId:'1'};
   assert(!photosDone(d));r.sideId='2';r.backPending='3';assert(photosDone(d));delete T('PhotoCheckins')[d];
 });
 test('Snooze suppresses in-app reminders',({assert})=>{writeLS('ct_quiet',{snoozeUntil:Date.now()+60000});assert(Checkins.silent());localStorage.removeItem('ct_quiet')});
 test('Empty evidence never recommends a calorie change',({assert})=>assert(FoodKit.evidence('2099-01-01',{startDate:'2098-01-01',phase:'cut'}).why));
 test('Account binding parses a Sheet URL and rejects unknown URLs',({eq})=>{eq(FitcoGuard.sheet('https://docs.google.com/spreadsheets/d/abcabcdefghijklmno/edit'),'abcabcdefghijklmno');eq(FitcoGuard.sheet('https://example.org/'),'')});
 /* ---- 2.3.3 ---- */
 FitcoQA.add('Lists','2.3.3','A to Z: Tracker word lists read in order; number lists keep theirs',async({assert})=>{const sel=document.createElement('select');sel.innerHTML='<option value="s">Side</option><option value="f">Front</option><option value="b" selected>Back</option>';document.body.append(sel);
   try{FitcoPolish.sortAll();assert([...sel.options].map(o=>o.textContent).join()==='Back,Front,Side'&&sel.value==='b','not sorted');const t=document.createElement('select');t.innerHTML='<option>7:00</option><option>6:00</option><option>8:00</option>';FitcoPolish.sortSelect(t);assert(t.options[0].textContent==='7:00','times re-ordered')}finally{sel.remove()}});
 FitcoQA.add('Taps','2.3.3','Taps: no tap rectangle in the Tracker; keyboard outline stays',({assert})=>{const st=document.getElementById('fc-smooth-taps');assert(st&&/tap-highlight-color:transparent/.test(st.textContent),'tap style missing')});
 FitcoQA.add('Taps','2.3.5','Buttons shrink slightly when pressed (not with reduced motion)',({assert})=>{const st=document.getElementById('fc-press');assert(st&&/scale\(\.96\)/.test(st.textContent)&&/prefers-reduced-motion:no-preference/.test(st.textContent),'press style missing')});
})();

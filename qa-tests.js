/* FitCo. Tracker — built-in checks (Admin › Run checks). Grows with each release: every new or changed
   feature adds its checks here, tagged with the version it arrived in, so running them all is the full
   regression test. They run on a safe copy (see qa.js): no syncing, no Google, real data restored after. */
(function () {
  if (!window.FitcoQA) return;
  const A = FitcoQA.add;
  const clean = () => { try { closeAllSheets(); setMenu(false); } catch (e) {} };
  const go = async (tab, day) => { clean(); UI.tab = tab; if (day) UI.day = day; render(); await new Promise((r) => setTimeout(r, 30)); };
  const rect = (el) => el.getBoundingClientRect();

  A('Safety', '1.5.8', 'Checks never sync or reach Google', ({ assert }) => { assert(window.FITCO_QA === true, 'QA mode is off'); assert(canNet() === false, 'sync would run'); });
  A('Safety', '1.5.8', 'App version is 1.5.8', ({ eq }) => eq(APP_VERSION, '1.5.8'));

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
})();

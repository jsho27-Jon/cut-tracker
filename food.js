/* Nutrition actions. Uses the Tracker's existing mutation APIs and no new Sheet fields. */
window.FoodKit = (() => {
  'use strict';
  const on = key => FitcoFlags.on(key);
  const scoped = key => 'ct_food_' + key + '_' + SHEET_ID();
  const meals = () => MEALS.map(([k, n]) => '<option value="' + esc(k) + '">' + esc(n) + '</option>').join('');
  const count = list => list.length + (list.length === 1 ? ' item' : ' items');
  const button = (cmd, label) => '<button class="btn soft sm" data-food="' + cmd + '">' + esc(label) + '</button>';
  function confirmed(e) {
    if (window.FutureFood && (FutureFood.pending(e.id) || (FutureFood.enabled() && (e.bookingId ? e.day>todayStr() : FutureFood.held(e))))) return false;
    return !e.bookingId || (loadJSON(scoped('plan_' + e.day)) || []).includes(e.id);
  }
  function eaten(list) {
    if (on('plannedMeals')) return list.filter(confirmed);
    return window.FutureFood ? list.filter(e=>!FutureFood.pending(e.id) && (!FutureFood.enabled() || (e.bookingId ? e.day<=todayStr() : confirmed(e)))) : list;
  }
  function planTag(e) {
    if (FutureFood.get(e.id)) return ' · planned on this phone';
    if (FutureFood.held(e)) return ' · review existing entry';
    return !e.bookingId ? '' : !on('plannedMeals') ? ' · booked' : confirmed(e) ? ' · confirmed' : ' · planned';
  }
  function plan(day, selected) {
    const key = scoped('plan_' + day), all = entriesFor(day).filter(x => x.bookingId);
    if (day > todayStr()) return;
    writeLS(key, all.filter(e => selected.includes(e.id)).map(e => e.id));
    render();
  }
  function managePlan() {
    const day = UI.day, booked = entriesFor(day).filter(e => e.bookingId);
    const w = openSheet('Confirm your plan', '<p>Select what you ate. Other bookings stay planned. Confirmations are saved on this phone.</p>' +
      booked.map((e, i) => '<label class="fk-choice"><input type="checkbox" value="' + i + '" ' + (confirmed(e) ? 'checked' : '') + '>' + esc(MEAL_NAME[e.meal] + ' · ' + e.name + ' · ' + amountText(e)) + '</label>').join('') +
      '<button class="btn big mt" id="fkApply">Save selected</button>');
    $('#fkApply', w).onclick = () => { plan(day, $$('input:checked', w).map(inp => booked[inp.value].id)); closeSheet(); };
  }
  function evidence(ci, phase) {
    const from = addDays(ci, -13), ws = weights();
    const a = avg7(ci, ws), b = avg7(addDays(ci, -7), ws);
    let logged = 0, regular = 0;
    const exceptions = new Set(maintenanceDays());
    for (let day = from; day <= ci; day = addDays(day, 1)) {
      const list = entriesFor(day).filter(confirmed);
      if (new Set(list.map(e => e.meal)).size < 2 || totals(list).kcal <= 0) continue;
      logged++; if (!exceptions.has(day)) regular++;
    }
    let why = '';
    if (phase.startDate > from) why = 'Wait for 14 days in the current phase.';
    else if (logged < 10) why = 'Need 10 days with food in at least two meals. Unconfirmed bookings do not count.';
    else if (regular < 7 && phase.phase !== 'maintenance') why = 'Too many maintenance days to judge this phase yet.';
    else if (!a || !b || Math.min(a.n, b.n) < 4) why = 'Need four weigh-ins in each of the two weeks.';
    return { logged, why, loss: a && b ? b.avg - a.avg : null };
  }

  // Undo only the rows changed by this action. Never restore an entire database over newer edits.
  const tables = ['FoodEntries', 'Bookings', 'FoodPhotos'];
  const stamp = row => row && JSON.stringify(Object.keys(row).sort().map(k => [k, String(row[k] ?? '')]));
  function withUndo(fn) {
    return fn();
  }
  function quick(meal) {
    
    const usage = new Map();
    const rows = Object.values(T('FoodEntries')).filter(e => e.meal === meal && e.day <= todayStr() &&
      e.day >= addDays(todayStr(), -60) && confirmed(e) && e.grams > 0 && T('Foods')[e.foodId]);
    rows.sort((a,b) => b.day.localeCompare(a.day) || String(b.createdAt).localeCompare(String(a.createdAt)));
    for (const e of rows) {
      const u = usage.get(e.foodId) || { last:e, n:0 };
      u.n++; usage.set(e.foodId,u);
    }
    const suggestions = [...usage.values()].sort((a,b) => b.n-a.n).slice(0,4);
    if (!suggestions.length) return '';
    return '<div class="res-sec">Repeat your last portions</div>' + suggestions.map(({last:e}) =>
      '<div class="fk-pair"><button class="btn soft sm" data-food="adjust" data-id="' + esc(e.id) + '">' +
      esc(e.name + ' · ' + r1(e.grams) + ' g') + '</button><button class="btn sm" data-food="repeat" data-id="' +
      esc(e.id) + '">Log</button></div>').join('');
  }
  function repeat(el, adjust) {
    const e = T('FoodEntries')[el.dataset.id], f = e && T('Foods')[e.foodId];
    if (!e || !f) return showBanner('This food changed. Reopen the food list.', null,true);
    const p = {day:UI.day, meal:sheetMeal(el), grams:num(e.grams), unit:'g', food:f, clientRequestId:uid('quick')};
    if (adjust) return openAmount(f,p);
    tapAuth(); run('Logging…', () => withUndo(() => CT.addentry(p)), () => closeAllSheets());
  }

  function signature(e) { return JSON.stringify([e.meal,e.foodId || e.name,brandOf(e),r1(e.grams)]); }
  function destination(day) {
    const list = entriesFor(day);
    for (const b of Object.values(T('Bookings'))) {
      const id = 'bk_' + b.id + '_' + day;
      if (bookingApplies(b,day) && !T('FoodEntries')[id]) list.push({...b, id, day, bookingId:b.id});
    }
    return list;
  }
  function copyPlan(src, dest, mode) {
    const selected = new Set(src.map(e=>e.meal)), seen = new Set(dest.map(signature));
    const remove = mode === 'replace' ? dest.filter(e=>selected.has(e.meal)) : [];
    const add = src.filter(e => {
      if (mode !== 'skip') return true;
      const key = signature(e); if (seen.has(key)) return false;
      seen.add(key); return true;
    });
    return {add, remove};
  }
  function copyTo(meal) {
    const day = UI.day, src = entriesFor(day, meal), owner=FutureFood.scope(), opened=todayStr();
    if (!src.length) return toast('No foods to copy', 'ok');
    const w = openSheet('Copy foods from ' + shortDate(day),
      '<label class="f">Destination date</label><input type="date" id="fkDate" class="in" value="' + addDays(todayStr(),1) + '">' +
      '<label class="f">If the meal already has food</label><select class="in" id="fkMode"><option value="skip">Add and skip duplicates</option>' +
      '<option value="append">Append everything</option><option value="replace">Replace affected meals</option></select>' +
      src.map((e,i) => '<label class="fk-choice"><input type="checkbox" checked value="' + i + '">' + esc(MEAL_NAME[e.meal]+' · '+e.name+' · '+amountText(e)) + '</label>').join('') +
      '<div class="preview" aria-live="polite" id="fkPlan"></div><button class="btn big" id="fkCopy">Copy</button>');
    const go = $('#fkCopy',w);
    function preview() {
      const to = $('#fkDate',w).value, mode = $('#fkMode',w).value, out = $('#fkPlan',w);
      go.disabled = true;
      if (!to || to === day) { out.textContent = 'Pick a different date.'; return; }
      const pick = $$('input[type=checkbox]:checked', w).map(el => src[el.value]);
      const {add, remove} = copyPlan(pick, destination(to), mode);
      out.textContent = longDate(to) + ' · ' + count(add) + ' to add · ' + (pick.length-add.length) + ' skipped' +
        (remove.length ? ' · Remove ' + remove.map(e=>e.name+(e.bookingId?' (booked)':'')).join(', ') : '');
      go.textContent = remove.length ? 'Replace ' + count(remove) + ' and copy' : 'Copy ' + count(add);
      go.disabled = !add.length;
      return {add,remove,to,mode};
    }
    let current;
    const update = () => { current = preview(); };
    w.addEventListener('change',update); w.addEventListener('input',update); update();
    go.onclick = async () => {
      const plan = current; if (!plan) return;
      if (plan.remove.length && !await confirmBox('Replace these foods?', 'This also skips any replaced bookings on ' + longDate(plan.to) + '.', 'Replace',true)) return;
      const {add,remove,to} = plan;
      tapAuth();run('Copying…', () => {
        if (opened!==todayStr() || owner!==FutureFood.scope() || JSON.stringify(entriesFor(day,meal))!==JSON.stringify(src)) throw Error('Reopen the source meal.');
        if (JSON.stringify(preview()) !== JSON.stringify(plan)) throw new Error('The destination changed. Review the new preview.');
        materializeBookings(to);
        return withUndo(() => {
          remove.forEach(e => CT.deleteentry(e.id));
          add.forEach(e => copyEntry(e,to));
          return {message:'Copied ' + count(add) + ' to ' + longDate(to)};
        });
      }, closeAllSheets);
    };
  }

  function ideas(d) {
    const budget = d.remaining.kcal;
    if (!(budget > 0)) return [];
    const foods = Object.values(T('Foods')).filter(f => f.name && num(f.p100)>=0 && num(f.c100)>=0 && num(f.f100)>=0 &&
      [f.p100,f.c100,f.f100].every(x => num(x)!=null)).sort((a,b)=>bool(b.favorite)-bool(a.favorite)||String(b.lastUsed).localeCompare(String(a.lastUsed))).slice(0,60);
    const portions = [], ranked = [], need = Math.max(0,d.remaining.proteinToFloor), fiber = Math.max(0, SN('fiber_g')-d.totals.fiber);
    for (const food of foods) {
      const g = num(food.servingGrams) || 100;
      for (const factor of [0.5,1,1.5,2]) {
        const grams = r1(g*factor), stats = recompute({...food,grams});
        if (grams > 0 && stats.kcal > 0 && stats.kcal <= budget) portions.push({food,grams,stats});
      }
    }
    function offer(items) {
      const t = totals(items.map(x=>x.stats)); if (t.kcal > budget) return;
      const over = k => d.remaining[k] == null ? 0 : Math.max(0,t[k]-Math.max(0,d.remaining[k]));
      const score = Math.min(need,t.protein)*8 + Math.min(fiber,t.fiber)*4 - over('fat')*5 - over('carbs')*2 - Math.abs(budget-t.kcal)*0.15;
      ranked.push({score,t,items});
    }
    portions.forEach((p,i) => {
      offer([p]); return;
    });
    const distinct = new Set();
    return ranked.sort((a,b)=>b.score-a.score).filter(p => {
      const k = p.items.map(i=>i.food.id).join('/'); if (distinct.has(k)) return false; distinct.add(k); return true;
    }).slice(0,3);
  }
  function openIdeas() {
    const day = UI.day, d = CT.getday(day), list = ideas(d);
    const w = openSheet('What can I still eat?', !list.length ? '<p>No matching portions. Check your remaining calories or add foods to your library.</p>' :
      '<p>From your foods, based on what’s left for ' + shortDate(day) + '.</p><label class="f">Log to</label><select class="in" id="fkMeal">' + meals() + '</select>' +
      list.map(({items,t},i) => {
        const after = totals([d.totals,t]);
        return '<section class="card glass" data-pick="'+i+'" '+(i?'hidden':'')+'><b>' + items.map(p=>esc(p.food.name)+' · '+p.grams+' g').join('<br>') + '</b><p>' +
          fmt(t.kcal)+' kcal · P '+fmt(t.protein)+' · C '+fmt(t.carbs)+' · F '+fmt(t.fat)+' · Fiber '+fmt(t.fiber)+'</p><p class="muted small">Day after adding · ' +
          fmt(after.kcal)+' kcal · P '+fmt(after.protein)+' · C '+fmt(after.carbs)+' · F '+fmt(after.fat)+' · Fiber '+fmt(after.fiber)+'</p>' +
          '<button class="btn big" data-idea="' + i + '">Log this option</button></section>';
      }).join('')+(list.length>1?'<button class="btn big soft" id="nextIdea">Another idea</button>':''));
    let index=0;
    if($('#nextIdea',w))$('#nextIdea',w).onclick=()=>{
      index=(index+1)%list.length;w.querySelectorAll('[data-pick]').forEach(el=>el.hidden=+el.dataset.pick!==index);
    };
    w.addEventListener('click', e => {
      const b = e.target.closest('[data-idea]'); if (!b) return;
      if (JSON.stringify(CT.getday(day).totals) !== JSON.stringify(d.totals)) { closeSheet();openIdeas();return; }
      const entries = list[b.dataset.idea].items.map(x => ({day,meal:$('#fkMeal',w).value,food:x.food,grams:x.grams,unit:'g',clientRequestId:uid('choice')}));
      tapAuth(); run('Logging…', () => withUndo(() => { entries.forEach(x=>CT.addentry(x)); return {message:(FutureFood.enabled() && day>todayStr()?'Planned on this phone · ':'Logged ') + count(entries)}; }), closeAllSheets);
    });
  }

  // Keep source amounts stable across repeated edits. Each manually edited nutrient stays fixed.
  function scalePortion(e, items) {
    const input = e.target, row = input.closest('.ai-item');
    if (!row) return;
    const original = items[row.dataset.i];
    if (!original) return;
    if (input.dataset.k !== 'grams') { input.dataset.manual = '1'; return; }
    if (!(original.grams > 0 && num(input.value) > 0)) return;
    for (const k of ['protein','carbs','fat','fiber']) {
      const field = $('[data-k="' + k + '"]', row);
      if (field && !field.dataset.manual && num(original[k]) != null) field.value = r1(num(original[k])*num(input.value)/original.grams);
    }
  }
  function validMeal(w) {
    
    for (const row of $$('.ai-item',w)) {
      for (const field of $$('input[data-k]',row)) {
        if (field.dataset.k === 'name') continue;
        const v = field.value.trim(), grams = field.dataset.k === 'grams';
        if (!v && (field.dataset.k === 'fiber' || grams)) continue;
        if (!v || !Number.isFinite(Number(v)) || Number(v) < 0 || (grams && Number(v) === 0)) {
          showBanner('Check the highlighted value. Enter each main nutrient, using 0 for none.', null,true);
          field.focus(); return false;
        }
      }
    }
    return true;
  }
  function labelWarnings(food, printed) {
    const grams = num(food.servingGrams), errors = [];
    if (!(grams > 0)) errors.push('Enter the weight of one serving in grams.');
    if ([food.p100,food.c100,food.f100].some(k => k == null || k < 0)) errors.push('Check missing or negative nutrient values.');
    if (num(food.fib100) > num(food.c100)) errors.push('Fiber exceeds total carbs.');
    if (num(food.fib100) < 0) errors.push('Fiber cannot be negative.');
    if (food.p100 + food.c100 + food.f100 > 105) errors.push('Nutrients exceed the serving weight.');
    const cals = kcalPer100(food.p100,food.c100,food.f100,food.fib100)*grams/100;   // macros only, to check the printed number
    if (grams && num(printed) != null && Math.abs(cals-printed)>Math.max(10,printed*.1)) {
      errors.push('Printed ' + fmt(printed) + ' kcal, calculated ' + fmt(cals) + '. Verify serving size and macros.');
    }
    return errors;
  }
  function labelPreview(w, f, read) {
    if (!on('photoRead')) return;
    const img = document.createElement('img');
    img.alt = 'Nutrition label. Tap to enlarge.'; img.className = 'fk-label'; img.src = f.original;
    const b = document.createElement('button'); b.className = 'fk-image'; b.appendChild(img);
    b.onclick = () => openViewer(f.original,'Nutrition label');
    const note = document.createElement('div'); note.setAttribute('aria-live','polite');
    note.className = 'fk-warnings';
    $('.sheet-body',w).prepend(b,note);
    const refresh = () => {
      note.textContent = labelWarnings(read(),f.printed).join(' ');
      for (const k of ['csg','cp','cc','cf']) {
        const field = $('#'+k,w);
        field.classList.toggle('fk-missing',!field.value.trim() || !(Number(field.value) >= (k==='csg' ? 0.001 : 0)));
      }
    };
    w.addEventListener('input',refresh); w.addEventListener('click',refresh); refresh();
  }

  // Keep local-only work separate from uploads. Failed label reads never silently create a custom food.
  const active = new Set();
  let otherReads = 0;
  window.FoodBusy = () => !!(active.size || otherReads);
  async function track(fn) { otherReads++; try { return await fn(); } finally { otherReads--; } }
  const jobKey = () => scoped('jobs');
  const jobs = () => loadJSON(jobKey()) || {};
  function setJob(id, value) {
    const all = jobs();
    if (value) all[id] = value; else delete all[id];
    if(!writeLS(jobKey(), all))throw Error('Could not save the review on this phone.');
    refreshStatus();
  }
  function pending() {
    const all = jobs(), rows = CT.listpendingfoodphotos();
    for (const j of Object.values(all)) if (j.local) rows.push(j);
    return rows.map(row => {
      const job = all[row.id], state = active.has(row.id) ? 'Reading…' : job?.result ? 'Review' : job?.error ? 'Retry' : job?.stage==='queued'?'Queued on this phone':job?.stage==='sending'?'Interrupted':'Waiting';
      return { row, job, state };
    }).sort((a,b)=>String(b.row.createdAt).localeCompare(String(a.row.createdAt)));
  }
  const background = () => on('backgroundReads');
  const canRead = () => on('scanBudget') && on('photoRead') && FitcoFlags.aiMode() === 'gemini' && aiBase();
  function inboxLabel() {
    const rows = pending(), n = rows.filter(x=>x.state === 'Review').length;
    return 'Photo inbox · ' + (n ? n + ' ready' : rows.length);
  }
  function inboxRows() {
    const rows = pending();
    return rows.length ? rows.map(({row,job,state}) => '<div class="fk-job"><b>' + esc(photoTitle(row)) + '</b>' +
      '<span class="muted small">' + esc(shortDate(row.day)) + ' · ' + esc(state) + (row.local ? ' · On this phone' : '') + '</span>' +
      (Number.isInteger(job?.result?.remaining)?'<p class="muted small">At the last read · up to '+job.result.remaining+' more scans that UTC day</p>':'') +
      (job?.error && !active.has(row.id) ? '<p class="muted small">' + esc(job.error) + '</p>' : '') +
      '<div class="row wrap mt" data-job="' + esc(row.id) + '">' +
      (job?.result && canRead() ? button('review','Review') : '') +
      ((row.local||job?.image||job&&row.image)&&!active.has(row.id)&&canRead()&&!job?.result?button('retry','Retry scan'):'') +
      (row.local && !active.has(row.id) ? button('manual','Enter manually') : '') +
      (!row.local ? (!active.has(row.id)?button('open',isLabel(row)?'View label':'View meal'):'') : button('view','See label')) +
      (row.local && !active.has(row.id) ? button('discard','Delete') : '') +
      '</div></div>').join('') : '<p>Your meal and label photos will appear here when they need review.</p>';
  }
  function refreshStatus() {
    const b = $('[data-food=inbox]'); if (b) b.textContent = inboxLabel();
    const box = $('#fkJobs'); if (box) box.innerHTML = inboxRows();
  }
  function inbox() {
    
    openSheet('Photo inbox','<div id="fkJobs">' + inboxRows() + '</div><p class="muted small">'+(on('resumeScans')?'Unsent scans resume when connected with this app open. Interrupted reads need a manual retry.':'Keep the app open during a scan.')+' Nothing is logged until you save.</p>');
  }
  function openLabelResult(x, name, brand, original, id, day) {
    const grams = num(x.servingGrams), ml = num(x.servingMl);
    const per = ml && !grams ? 'The label shows ' + ml + ' mL. Weigh that serving in grams before saving.' : (!grams ? 'Enter a serving weight in grams.' : '');
    openCustom(null,{ name:name || x.name || '',brand:brand || x.brand || '',
      servingLabel:x.servingLabel || (ml ? ml+' mL' : '1 serving'), servingGrams:grams || '',basis:'serving',
      p100:num(x.protein) ?? '', c100:num(x.carbs) ?? '', f100:num(x.fat) ?? '', fib100:num(x.fiber) ?? '',
      original, photoKey:id, printed:x.kcal, day,
      note:'Per serving' + (num(x.kcal) != null ? ' · Label says ' + fmt(num(x.kcal)) + ' kcal' : '') + '. Check the numbers. ' + per });
  }
  function review(id) {
    const j = jobs()[id], p = j?.local ? j : T('FoodPhotos')[id];
    if (!j?.result || !p || p.status === 'estimated' || !canRead()) return showBanner('This photo is no longer awaiting review.',null,true);
    closeAllSheets();
    if (isLabel(p)) openLabelResult(j.result,j.name,j.brand,j.image || p.image,id,p.day);
    else openMealReview(id,j.result);
  }
  function canResume(){
    if(window.FITCO_QA||window.FITCO_QA_HOLD||!navigator.onLine||document.visibilityState!=='visible'||!on('resumeScans')||!on('nutrition')||!background()||!canRead()||!FA.token())return false;
    const owner=FitcoGuard.owner();
    return !!(owner?.email&&owner.email===FitcoFlags.me()?.email&&owner.id&&owner.id===SHEET_ID());
  }
  // Only queued jobs are safe to send. An interrupted request may already count.
  let draining=false;
  async function resume(){
    if(draining||!canResume())return;
    draining=true;
    try{
      const key=jobKey(),token=FA.token();
      await TrackerSetupFlow.verify(token,SHEET_ID());
      for(const id of Object.keys(jobs())){
        if(!canResume()||key!==jobKey()||token!==FA.token())break;
        const job=jobs()[id],row=T('FoodPhotos')[id];
        if(!job||job.owner!==FitcoFlags.me()?.email||job.result||job.error||active.has(id))continue;
        if(job.stage==='sending'){
          setJob(id,{...job,stage:'review',error:'Scan interrupted. Check the photo before retrying. A previous attempt may count.'});continue;
        }
        if(job.stage!=='queued'||(!job.local&&(!row||row.status==='estimated')))continue;
        const image=job.image||row?.image;
        if(!image)continue;
        await start(job,image,true);
        if(jobs()[id]?.error)break;
      }
    }catch(e){if(!window.FITCO_QA)console.warn('Photo recovery paused. Check access and sync.')}
    finally{draining=false}
  }
  function wake(){if(!window.FITCO_QA&&on('resumeScans'))setTimeout(resume,500)}
  addEventListener('online',wake);addEventListener('pageshow',wake);
  document.addEventListener('visibilitychange',wake);
  async function start(job, file, resumed=false) {
    const {id} = job, key = jobKey();
    if (active.has(id)||job.owner&&job.owner!==FitcoFlags.me()?.email) return;
    const label = isLabel(job);
    active.add(id);
    try {
      const recover=on('resumeScans');
      if(recover){
        if(!on('nutrition')||!FitcoFlags.me()?.email||job.owner&&job.owner!==FitcoFlags.me().email)throw Error('Verify the account before scanning.');
        job={...job,owner:FitcoFlags.me()?.email,stage:'queued',error:''};
        setJob(id,job);
        if(!navigator.onLine||!FA.token()||FitcoGuard.owner()?.id!==SHEET_ID()){
          if(!resumed){closeAllSheets();inbox()}return;
        }
        job={...job,stage:'sending'};
      }
      setJob(id,job);
      if (label&&!resumed) {closeAllSheets();inbox()}
      if(!resumed&&!label)toast('Reading in the background. See Photo inbox.', 'ok');
      const x = await aiRead(label?'label':'meal',file,label ? [job.name,job.brand].filter(Boolean).join(' · ') : MEAL_NAME[job.meal]);
      if (key !== jobKey() || !jobs()[id]) return;
      if (!job.local && (!T('FoodPhotos')[id] || T('FoodPhotos')[id].status === 'estimated')) { setJob(id,null);return; }
      if (label && !x.readable) throw new Error('Label unclear. Try a new photo in good light.');
      if (!label && !x.items?.length) throw new Error('No food identified. Retry or enter an estimate.');
      setJob(id,{...job,stage:'review',result:x});
      if (!window.FITCO_QA) toast('Estimate ready in Photo inbox', 'ok');
    } catch (error) {
      toastClear();
      if (key !== jobKey()) return;
      if (jobs()[id]) {
        try { setJob(id,{...job,stage:'review',error:String(error.message || 'Read interrupted').slice(0,180)}); } catch (_) {}
        if(!$('#fkJobs'))showBanner('Photo saved. Open Photo inbox to retry or enter it manually.',null);
      } else showBanner('Could not save a review on this phone. Free space and try again.',null);
    } finally { active.delete(id);refreshStatus(); }
  }
  async function label(file, name, brand, id) {
    const day = (id&&T('FoodPhotos')[id]?.day)||UI.day;
    if (!background() || !canRead()) return false;
    let local = !id || !!jobs()[id]?.local;
    const image = typeof file === 'string' ? file : await resizeToDataUrl(file,1100,0.8,100000);
    if(!id){
      // Keep a sharp local copy for retries. The existing Sheet stores only a thumbnail.
      const rec=(await uploadLabelPhoto(typeof file==='string'?dataUrlToBlob(file):file,name,brand,day)).photo;
      id=rec.id;local=false;
    }
    await start({id:id || uid('label'),day,meal:'label',name,brand,image,local,note:[name,brand].filter(Boolean).join(' | '),createdAt:nowIso()}, file);
    return true;
  }
  function meal(p,file) {
    if (!background() || !canRead()) return false;
    start({id:p.id,day:p.day,meal:p.meal},file);
    return true;
  }
  function finishLabel(f, food) {
    const id = f.photoKey;
    if (!id) return;
    const existing = T('FoodPhotos')[id];
    if (existing && existing.status !== 'estimated') putRec('FoodPhotos',{...existing, status:'estimated'});
  }
  function forget(id) {
    if (id && jobs()[id]) {
      try { setJob(id,null); } catch (_) { showBanner('Saved, but could not clear the local review.',null); }
    }
  }
  async function jobAction(id, cmd) {
    
    const j = jobs()[id];
    if (cmd === 'open') { closeSheet(); openPhoto(id);return; }
    if (cmd === 'review') return review(id);
    const image=j?.image||T('FoodPhotos')[id]?.image;
    if(cmd==='retry'&&canRead()&&j&&image&&!active.has(id))return start({...j,error:''},image);
    if (!j?.local) return;
    if (cmd === 'view') return openViewer(j.image,'Nutrition label');
    if (cmd === 'discard' && await confirmBox('Delete this label?', 'This removes the saved photo from this phone.', 'Delete', true)) forget(id);

    if(cmd==='manual'&&!active.has(id)){closeAllSheets();manualLabel(j)}
  }
  function manualLabel(j){
    const [name,brand]=String(j.note||'').split(' | ');
    openCustom(null,{photoKey:j.id,original:j.image,basis:'serving',name:j.name||name||'',brand:j.brand||brand||'',day:j.day});
  }

  // Round each displayed operand once. Keep raw totals for all calculations outside the UI.
  function balance(t, k, value) {
    const protein = k === 'protein';
    const low = protein ? t.proteinMin : t[k];
    const high = protein ? t.proteinMax : k === 'kcal' ? t.kcalHigh : null;
    if (low == null) return {over:false, left:'—', note:''};
    const range = high != null && high > low;
    const used = Math.round(value);
    const delta = Math.round(range ? high : low) - used;
    const over = (!protein || range) && delta < 0;
    const left = over ? fmt(-delta)+' over' : fmt(protein ? Math.max(0,Math.round(low)-used) : delta);
    const note = over ? left : protein ? used >= Math.round(low) ? 'minimum met ✓' : left+' g to go' :
      left + (range ? ' to upper limit' : ' left');
    return {over,left,note};
  }
  function recovery() {
    if (!on('foodCleanup') || !on('nutrition')) return '';
    let undo = '';
    const key = historyKey();
    try {
      if (key && JSON.parse(localStorage.getItem(key))?.mode === 'done')
        undo = button('past','Undo past confirmations');
    } catch { /* Main screen retains the storage warning. */ }
    return '<section class="card glass"><h2>Food recovery</h2><div class="row wrap">'+undo+button('inbox',inboxLabel())+(window.FutureFood?.recoveryTools?.()||'')+'</div></section>';
  }
  function planSummary(all, targets, dayTotals, dayPlannedTotals) {
    const clean = on('foodCleanup');
    const planned = clean && dayPlannedTotals ? dayPlannedTotals : totals(all), ate = clean && dayTotals ? dayTotals : totals(eaten(all));
    const rows = [['kcal','Calories'],['protein','Protein · g'],['carbs','Carbs · g'],['fat','Fat · g']];
    return '<section class="card glass"><table style="width:100%;text-align:right;font-size:13px;font-variant-numeric:tabular-nums;border-spacing:0 7px"><thead><tr><th></th><th>Planned</th><th>Eaten</th><th>Left'+(clean?' to plan':'')+'</th></tr></thead><tbody>' +
      rows.map(([k,label]) => {
        if (clean) {
          const plan = balance(targets,k,planned[k]), actual = balance(targets,k,ate[k]);
          const cell = (v,red) => '<td'+(red?' class="food-over"':'')+'>'+v+'</td>';
          return '<tr><th style="text-align:left">'+label+'</th>'+cell(fmt(planned[k]),plan.over)+
            cell(fmt(ate[k])+(actual.over?'<br><small>'+actual.left+'</small>':''),actual.over)+cell(plan.left,plan.over)+'</tr>';
        }
        const target = k==='protein' ? targets.proteinMin : targets[k];
        const delta = target == null ? null : Math.round(target-planned[k]);
        const left = delta == null ? '—' : k==='protein' ? fmt(Math.max(0,delta)) :
          delta < 0 ? fmt(-delta)+' over' : fmt(delta);
        return '<tr><th style="text-align:left">'+label+'</th><td>'+fmt(planned[k])+'</td><td>'+fmt(ate[k])+'</td><td>'+left+'</td></tr>';
      }).join('')+'</tbody></table><div class="small muted">Left after all planned food · protein to minimum</div></section>';
  }

  // Save the exact additions before touching any day. A missing completion marker
  // leaves a replayable operation even when storage fills on the last write.
  function historyKey() {
    if (!on('plannedMeals') || !on('pastBookings') || !on('nutrition')) return '';
    const owner = FitcoGuard.owner(), email = FitcoFlags.me()?.email, id = SHEET_ID();
    return email && id && owner?.email===email && owner.id===id &&
      loadJSON('fitco-flags-owner')===email ? scoped('history_v1') : '';
  }
  function check(ok) {
    if (!ok) throw Error('Review the account, saved data and phone storage before retrying.');
  }
  function historyState() {
    const key = historyKey(), today = todayStr();
    check(key && !DB.lost);
    const raw = localStorage.getItem(key), journal = raw===null ? null : JSON.parse(raw);
    const valid = day => typeof day==='string' && /^\d{4}-\d\d-\d\d$/.test(day) &&
      Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0,10)===day;
    const ids = a => Array.isArray(a) && a.every(x=>typeof x==='string' && x.length);
    if (raw!==null) check(journal && ['apply','done','undo'].includes(journal.mode) &&
      valid(journal.cut) && journal.cut<=today && Array.isArray(journal.rows));
    const cut = journal?.cut || today, groups = new Map();
    for (const [id,e] of Object.entries(T('FoodEntries'))) {
      if (!e.bookingId) continue;
      check(valid(e.day) && id===e.id && id);
      if (e.day>=cut) continue;
      if (!groups.has(e.day)) groups.set(e.day,new Set());
      groups.get(e.day).add(id);
    }
    const rows = journal ? journal.rows : [...groups.keys()].sort().map(day=>[day,[...groups.get(day)].sort()]);
    const changes = [], additions = [];
    for (const [day,list] of rows) {
      check(valid(day) && day<cut && ids(list));
      const k = scoped('plan_'+day), before = localStorage.getItem(k);
      const old = before===null ? [] : JSON.parse(before);
      check(ids(old));
      const selected = new Set(list), existing = new Set(old);
      const add = [...selected].filter(id=>groups.get(day)?.has(id) && !existing.has(id));
      if (!journal && add.length) additions.push([day,add]);
      const remove = old.filter(id=>selected.has(id));
      changes.push({day,k,before,old,add,remove});
    }
    return {key,raw,cut,today,mode:journal?.mode||'apply',rows:journal?.rows||additions,changes};
  }
  function applyHistory(snapshot, undo) {
    const s = historyState();
    check(JSON.stringify(s)===snapshot && (undo ? s.raw!==null : s.mode==='apply'));
    const save = (key,value) => {
      check(historyKey()===s.key && todayStr()===s.today);
      const raw = JSON.stringify(value);
      localStorage.setItem(key,raw);
      check(localStorage.getItem(key)===raw);
    };
    const mark = mode => save(s.key,{mode,cut:s.cut,rows:s.rows});
    if (!s.raw || (undo && s.mode!=='undo')) mark(undo?'undo':'apply');
    for (const c of s.changes) {
      if (!(undo ? c.remove : c.add).length) continue;
      check(localStorage.getItem(c.k)===c.before);
      save(c.k,undo ? c.old.filter(id=>!c.remove.includes(id)) : c.old.concat(c.add));
    }
    if (!undo) mark('done');
    else {
      check(historyKey()===s.key);
      localStorage.removeItem(s.key);
      check(localStorage.getItem(s.key)===null);
    }
  }
  function previewHistory(undo=false) {
    let s;
    try { s = historyState(); }
    catch { return showBanner('Cannot verify history. Check your account, sync and phone storage. Reopen Food to retry.',null); }
    const snapshot = JSON.stringify(s);
    undo = undo || s.mode!=='apply';
    const dates = s.changes.filter(c=>(undo?c.remove:c.add).length);
    const n = c => (undo?c.remove:c.add).length;
    const label = undo ? 'Undo past confirmations' : 'Confirm past booked meals';
    const w = openSheet(label,
      '<p><b>'+dates.reduce((t,c)=>t+n(c),0)+' foods · '+dates.length+' dates</b></p>'+
      '<p>On this phone only. '+(undo?'Remove confirmations added by this batch, including any selected again.':'Count these saved bookings as eaten through '+esc(longDate(addDays(s.cut,-1)))+'. Sync first for complete history. Deleted, unsynced from other phones and schedule-only meals are excluded.')+'</p>'+
      '<div style="max-height:32vh;overflow:auto">'+dates.map(c=>'<p>'+esc(longDate(c.day))+' · '+n(c)+'</p>').join('')+'</div>'+
      (dates.length || s.raw ? '<button class="btn big mt" id="pastApply">'+(undo?label:'Confirm as eaten')+'</button>':'')+
      (!undo && s.raw ? '<button class="btn soft mt" id="pastUndo">Undo partial confirmation</button>':''));
    const back = $('#pastUndo',w);
    if (back) back.onclick = () => { closeSheet(); previewHistory(true); };
    const run = $('#pastApply',w);
    if (run) run.onclick = () => {
      if (!w.isConnected || SHEETSTACK.at(-1)!==w || run.disabled) return;
      run.disabled=true;
      let ok=false;
      try { applyHistory(snapshot,undo); ok=true; }
      catch { /* Reload the durable journal below, never assume a failed day was written. */ }
      closeSheet(); render();
      if (!ok) showBanner('Stopped. Check account, data and free space. Reopen past meals to review, resume or undo. Keep this app’s storage.',null);
      else toast(undo?'Past confirmations undone':'Past meals confirmed on this phone');
    };
  }

  function tools(d) {
    const all = Object.values(d.meals).flat(), booked = all.filter(e=>e.bookingId), left = booked.filter(e=>!confirmed(e));
    const remaining = d.remaining;
    const kcal = remaining.kcal == null ? fmt(d.totals.kcal)+' kcal' : fmt(Math.abs(remaining.kcal))+' kcal '+(remaining.kcal<0?'over':'left');
    const p = remaining.proteinToFloor == null ? fmt(d.totals.protein)+' g protein' : fmt(Math.max(0,remaining.proteinToFloor))+' g protein left';
    let html = on('compactMacros') ? '<div class="fk-compact glass"><b>' + kcal + '</b><b>' + p + '</b></div>' : '';
    if (html && on('foodCleanup')) {
      const c = balance(d.targets,'kcal',d.totals.kcal), protein = balance(d.targets,'protein',d.totals.protein);
      const summary = (b,v,unit) => '<b class="'+(b.over?'food-over':'')+'">'+fmt(v)+' '+unit+(b.note?' · '+b.note:'')+'</b>';
      html = '<div class="fk-compact glass">'+summary(c,d.totals.kcal,'kcal')+summary(protein,d.totals.protein,'g protein')+'</div>';
    }
    if (on('plannedMeals')) {
      html = planSummary(all,d.targets,d.totals,d.plannedTotals);
      if (historyKey()) {
        let completed = false, label = 'Confirm past booked meals';
        try {
          const saved = JSON.parse(localStorage.getItem(historyKey()));
          completed = saved?.mode === 'done';
          if (saved) label = saved.mode==='done' ? 'Undo past confirmations' : saved.mode==='undo' ? 'Resume undo' : 'Resume or undo past meals';
        } catch { label = 'Check past meal storage'; }
        if (!on('foodCleanup') || !completed) html += button('past',label);
      }
    }
    if (FutureFood.enabled() && !on('plannedMeals') && all.some(e=>FutureFood.get(e.id) || FutureFood.held(e) || e.day>todayStr()))
      html=planSummary(all,d.targets);
    html += FutureFood.panel(UI.day);
    if (on('foodCleanup') && on('essentialMode')) html += button('recovery','Food settings');
    const buttons = [on('foodIdeas') ? button('ideas','What can I eat?') : '',on('foodCleanup') ? '' : button('inbox',inboxLabel())].join('');
    if (buttons) html += '<div class="fk-pair mt">' + buttons + '</div>';
    if (on('plannedMeals') && booked.length) {
      const current = UI.day <= todayStr();
      html += '<section class="card glass"><b>' + left.length + ' planned · ' + fmt(totals(left).kcal) + ' kcal not counted</b>' +
        (current ? '<div class="row wrap mt">' + (left.length ? button('confirm',all.some(e=>FutureFood.pending(e.id)) ? 'Confirm bookings' : UI.day === todayStr() ? "Confirm today's plan" : 'Confirm this plan') : '') +
        button('plan','Review plan') + '</div>' : '') + '</section>';
    }
    return html;
  }
  document.addEventListener('click',ev=>{
    const el = ev.target.closest('[data-food]'); if (!el) return;
    const cmd = el.dataset.food, job = el.closest('[data-job]');
    if (job) { jobAction(job.dataset.job, cmd).catch(e=>showBanner(e.message,null)); return; }
    if (cmd === 'copy') { UI.openMenu = null;copyTo(el.dataset.meal); }
    if (cmd === 'ideas' && on('foodIdeas')) openIdeas();
    if (cmd === 'recovery' && on('essentialMode')) openSheet('Food settings',recovery());
    if (cmd === 'inbox') inbox();
    if (cmd === 'past' && historyKey()) previewHistory();
    if (cmd === 'plan' && on('plannedMeals')) managePlan();
    if (cmd === 'confirm' && on('plannedMeals')) plan(UI.day, entriesFor(UI.day).map(e=>e.id));
    if (cmd === 'adjust' || cmd === 'repeat') repeat(el,cmd === 'adjust');
  });
  return { resume,balance,recovery,wake,tools, eaten, confirmed, planTag, withUndo, quick, evidence, copyPlan, ideas,
    validMeal, scalePortion, labelPreview, labelWarnings, inbox, track, manualLabel, label, meal, finishLabel, forget, openLabelResult,
    reviewImage:id=>jobs()[id]?.image,working:id=>active.has(id), background, canRead };
})();

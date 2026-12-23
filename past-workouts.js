/* Fix, delete or add a past workout. Flag: editHistory. It uses the saving code of fitness.html, which passes itself in as A.
   A corrected workout is saved as a new version with its own ID. The Sheet gets the new rows first and loses the old
   ones second, so a lost connection can leave both for a moment, but never neither.
   Next targets change only when the workout was the lift's latest one, and only if they still are what it produced. */
window.FitPast = A => {
const {fitOpt,workoutAccess,progress,is531,isWave,managedLift,modelLift,modelOf,modelTargets,answersOf,feedbackProposal,newBudget,exOf,mySessions,undoneRows,pidOf,advance,clone,commitWork,addOperation,sessionRows,notifyWorkout,renderAll,flush,fmt,esc,$,openModal,closeModal,ymd,setsFor,isEasy,showTab} = A;
const pastOn = () => fitOpt('editHistory') && workoutAccess();
const pastSame = (a,b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const mainLifts = s => [...new Set((s?.sets || []).filter(x => x.k === 'm').map(x => x.ex))];

/* Everything the app could have set for a lift after this workout: the normal rule, the check-in, or a plain repeat. */
function pastOutcomes(s,e) {
  const keep = [A.state,A.view,A.sessions], day = A.PG.findIndex(d => d.key === s.day);if (day < 0) return [];
  try {
    const was = {...A.state.targets};
    for (const [id,[old]] of Object.entries(s.prev?.change?.targets || {})) if (old == null) delete was[id];else was[id] = old;
    A.sessions = A.sessions.filter(x => x.ts < s.ts);A.state = {...A.state,block:s.block || 1,cycle:s.cycle,week:s.week,targets:was};A.view = day;
    if (is531(e) && !s.prev?.change && A.state.week === 3) return [];                       // the old training max is no longer known
    const p = progress(A.state,s.sets), last = p.last[e.id], rows = s.sets.filter(x => x.ex === e.id && x.k === 'm'), a = answersOf(s)[e.id], plan = a && feedbackProposal(e,s.sets,a,newBudget());
    return [{t:p.targets[e.id],last},{t:plan || null,last},{t:{w:rows.map(x => x.w),note:'No automatic increase. Repeat logged weight.'},last}];
  } finally {[A.state,A.view,A.sessions] = keep}
}
/* old: the workout as it was. next: as it is now. Either can be missing. Returns the new targets, and what a later
   workout's Undo should put back. */
function pastTargets(old,next,moving = false) {
  const s = next || old, targets = {...A.state.targets}, last = {...A.state.last}, changed = [], kept = [], undo = new Map();
  if (pidOf(s) !== A.PROGS.active) return {targets,last,changed,kept,ids:[],undo};
  const others = mySessions().filter(x => x !== old), ids = [], has = (x,id) => mainLifts(x).includes(id);
  for (const id of new Set([...mainLifts(old),...mainLifts(next)])) {
    const e = exOf(id);
    if (!e || modelLift(e)) {                                                            // a progression model plans from the log itself: only the note of what was lifted last changes
      const text = x => {const rows = x?.sets.filter(y => y.ex === id && y.k === 'm') || [];return rows.length ? rows.map(y => fmt(y.w)+'×'+y.r).join(', ') : null};
      if (modelOf() && !others.some(x => x.ts > s.ts && has(x,id)) && (!old || pastSame(text(old),last[id] ?? null))) {const now = text(next) ?? text(others.find(x => x.ts < s.ts && has(x,id)));if (now) last[id] = now;else delete last[id];ids.push(id)}
      continue;
    }
    const later = others.filter(x => x.ts > s.ts && has(x,id)), after = later[later.length-1], c = after?.prev?.change;
    /* This workout reached the Sheet late and left its own target behind, over a newer one. Go back to the newest workout's. */
    if (after && has(old,id) && !managedLift(e) && !is531(e)) {
      const cur = targets[id] ?? null, fits = x => pastOutcomes(x,e).some(r => r.t && pastSame(r.t,cur));
      if (cur && fits(old) && !later.some(fits)) {const m = pastOutcomes(later[0],e)[0];if (m?.t) {targets[id] = m.t;if (m.last) last[id] = m.last;ids.push(id);changed.push({name:e.name,t:m.t})}}
    }
    if (after && !c) continue;
    /* The target this workout led to: the current one, or the one the next workout of this lift started from. */
    const led = kind => after ? (id in c[kind] ? c[kind][id][0] : A.state[kind][id]) ?? null : (kind === 'targets' ? targets : last)[id] ?? null, now = led('targets');
    const before = has(old,id) ? pastOutcomes(old,e) : null, keep = () => {if (!after) kept.push(e.name)};
    let at = 0, made;
    if (before) {at = before.findIndex(r => r.t && pastSame(r.t,now));if (at < 0) {if (!pastSame(old.sets.filter(x => x.ex === id),next?.sets.filter(x => x.ex === id) ?? [])) keep();continue}}
    else if (is531(e) && !moving) {keep();continue}
    else if (managedLift(e)) {if (now) {keep();continue}at = 2}
    if (has(next,id)) made = pastOutcomes(next,e)[at];
    else {
      const earlier = others.find(x => x.ts < s.ts && has(x,id));if (is531(e) || isWave(e)) {keep();continue}
      made = earlier ? pastOutcomes(earlier,e)[managedLift(e) ? 2 : 0] : {t:null,last:null};
    }
    if (!made || (made.t === null && has(next,id))) {keep();continue}
    if (after) {if (!undo.has(after)) undo.set(after,{});undo.get(after)[id] = made;continue}
    if (pastSame(made.t,now) && pastSame(made.last,last[id])) continue;
    ids.push(id);if (!pastSame(made.t,now)) changed.push({name:e.name,t:made.t});
    if (made.t) targets[id] = made.t;else delete targets[id];
    if (made.last) last[id] = made.last;else delete last[id];
  }
  return {targets,last,changed,kept,ids,undo};
}
const byNewest = list => list.sort((a,b) => b.ts-a.ts);
/* One place that changes history. move: the program goes on to the workout after this one. */
function changePast(old,next,move = false) {
  if (A.saving || !workoutAccess()) throw Error('Finish what is being saved first.');
  const active = pidOf(next || old) === A.PROGS.active, now = clone(A.state);let made = pastTargets(old,next,move), after = {...A.state,targets:made.targets,last:made.last};
  /* A later workout's Undo must now lead back to the corrected numbers. */
  const later = s => {
    const fix = made.undo.get(s);if (!fix) return s;const c = clone(s.prev.change);
    for (const [id,x] of Object.entries(fix)) for (const [kind,v] of [['targets',x.t],['last',x.last]]) c[kind][id] = [v ?? null,id in c[kind] ? c[kind][id][1] : A.state[kind][id] ?? null];
    return {...s,prev:{...s.prev,change:c}};
  };
  const history = byNewest([...(next ? [next] : []),...A.sessions.filter(s => s !== old).map(later)]);
  if (move && active) after = advance(after,A.PG.findIndex(d => d.key === next.day));
  if (active && modelOf()) after.targets = {...after.targets,...modelTargets(history.filter(x => pidOf(x) === A.PROGS.active),after)};
  /* Undo on this workout still has to know what it changed. */
  if (old && next?.prev?.change) {
    const c = clone(next.prev.change), fix = (kind,from,to) => {for (const id of new Set([...Object.keys(from),...Object.keys(to)])) if (!pastSame(from[id],to[id])) c[kind][id] = [c[kind][id]?.[0] ?? (c[kind][id] ? null : from[id] ?? null),to[id] ?? null]};
    fix('targets',now.targets,after.targets);fix('last',now.last,after.last);next.prev = {...next.prev,change:c};
  }
  let jobs = A.queue;
  if (next) jobs = addOperation(jobs,{t:'append',rows:sessionRows(next)});
  if (old) jobs = addOperation(jobs,{t:'unlog',id:old.id,...(next ? {v:1} : {})});
  const ids = [...new Set([...made.ids,...Object.keys(after.targets).filter(id => !pastSame(after.targets[id],now.targets[id]))])];
  /* A lift that lost its last workout here may have one on another device. The same rules as Undo then keep that target. */
  const cleared = next ? ids.filter(id => !(id in after.targets)) : ids, marks = cleared.length && active ? undoneRows(FitcoMerge.root(old.id),after) : null;
  const undone = marks && {undone:{ids:next ? [] : marks.ids,tg:Object.fromEntries(Object.entries(marks.tg).filter(([k]) => cleared.includes(k.split('|')[0]))),progs:{},program:A.PROGS.active,seen:A.sessions.slice(0,200).map(x => x.id),old:A.sessions[199]?.ts || 0}};
  commitWork({'cpb-sessions':history,'cpb-state':after},move ? ['set','tg','sum','progs'] : ['tg','sum'],true,jobs,{...undone,
    ...(move ? {logged:[{id:next.id,program:A.PROGS.active,lifts:ids,to:[after.block,after.cycle,after.week,after.dayIdx]}]} : next ? {past:ids.filter(id => !cleared.includes(id))} : {})});
  A.sessions = history;A.state = after;if (move) A.view = A.state.dayIdx;
  notifyWorkout();renderAll();flush();return made;
}
function pastReport(made,first) {
  const w = t => t.tm ? 'training max '+fmt(t.tm)+' lb' : t.w?.length ? fmt(t.w[0])+' lb' : 'updated';
  const more = [made.changed.length && 'Next targets changed: '+made.changed.map(x => x.name+(x.t ? ' '+w(x.t) : ' cleared')).join(', ')+'.',made.kept.length && 'Targets not changed: '+made.kept.join(', ')+'.'].filter(Boolean).join(' ');
  return (first+' '+more).trim();
}
function tellPast(text) {const host = $('#hist');$('#past-note')?.remove();host.insertAdjacentHTML('beforebegin','<p id="past-note" class="fx-note" role="status">'+esc(text)+'</p>');$('#s-msg').textContent = text}

/* ---- the form ---- */
let pastForm = null;
function pastRows() {
  return pastForm.lifts.map((l,i) => {
    const row = (kind,x,n) => {const what = l.name+(kind === 'd' ? ' drop set ' : ' set ')+(n+1);
      return '<div class="pw-row"><span>'+(kind === 'd' ? 'Drop ' : 'Set ')+(n+1)+'</span><input inputmode="decimal" autocomplete="off" data-pw="'+i+':'+kind+':'+n+':w" value="'+esc(x.w ?? '')+'" aria-label="'+esc(what+(l.bw ? ' added weight' : ' weight')+' in pounds')+'" placeholder="'+(l.bw ? '+ lb' : 'lb')+'"><input inputmode="numeric" autocomplete="off" data-pw="'+i+':'+kind+':'+n+':r" value="'+esc(x.r ?? '')+'" aria-label="'+esc(what+' reps')+'" placeholder="reps"><button type="button" class="btn" data-pw-drop="'+i+':'+kind+':'+n+'" aria-label="Remove '+esc(what)+'">✕</button></div>'};
    return '<section class="pw-lift"><h3>'+esc(l.name)+'</h3>'+l.m.map((x,n) => row('m',x,n)).join('')+l.d.map((x,n) => row('d',x,n)).join('')+'<button type="button" class="btn" data-pw-add="'+i+'">Add a set</button></section>';
  }).join('');
}
function readPast() {for (const el of document.querySelectorAll('#pw-rows [data-pw]')) {const [i,k,n,f] = el.dataset.pw.split(':');pastForm.lifts[i][k][n][f] = el.value.trim()}}
function pastLifts(s) {
  const out = [];
  for (const x of s.sets) {let l = out.find(o => o.ex === x.ex);if (!l) out.push(l = {ex:x.ex,name:x.name,muscle:x.m,bw:x.bw,m:[],d:[]});l[x.k].push({w:fmt(x.w),r:String(x.r)})}
  return out;
}
const planLifts = d => d.ex.map(e => ({ex:e.id,name:e.name,muscle:(e.m || [])[0] || '',bw:e.bw ? 1 : 0,m:Array.from({length:setsFor(e)},() => ({w:'',r:''})),d:Array.from({length:e.drops || 0},() => ({w:'',r:''}))}));
/* Turns the form into sets, or says what to fix. */
function pastSets() {
  const sets = [];
  for (const l of pastForm.lifts) for (const k of ['m','d']) {
    let i = 0;
    for (const x of l[k]) {
      const w = String(x.w ?? '').replace(',','.'), r = String(x.r ?? '');if (r === '' && (w === '' || pastForm.fresh)) continue;
      const num = w === '' && l.bw ? 0 : Number(w), reps = Number(r);
      if (!Number.isInteger(reps) || reps < 1 || reps > 200) return {error:l.name+': enter whole reps from 1 to 200, or remove the set.'};
      if ((w === '' && !l.bw) || !Number.isFinite(num) || num < 0 || num > 2500) return {error:l.name+': enter a weight in pounds.'};
      sets.push({ex:l.ex,name:l.name,m:l.muscle,k,i:i++,w:Math.round(num*100)/100,r:reps,bw:l.bw ? 1 : 0});
    }
  }
  return sets.length ? {sets} : {error:'Enter at least one set.'};
}
function openPast(title,head,save) {
  openModal(title,head+'<div id="pw-rows">'+pastRows()+'</div><p id="pw-error" role="alert"></p>',[{id:'cancel',label:'Cancel'},{id:'pwsave',label:save,cls:'pri'}],{type:'past'});
  const redraw = () => {$('#pw-rows').innerHTML = pastRows()}, body = $('#m-body');
  body.onclick = ev => {
    const add = ev.target.closest('[data-pw-add]'), drop = ev.target.closest('[data-pw-drop]');if (!add && !drop) return;
    readPast();
    if (add) {const l = pastForm.lifts[add.dataset.pwAdd];l.m.push({w:l.m[l.m.length-1]?.w ?? '',r:''});redraw();$('#pw-rows').querySelector('[data-pw="'+add.dataset.pwAdd+':m:'+(l.m.length-1)+':'+(l.m[l.m.length-1].w ? 'r' : 'w')+'"]')?.focus()}
    else {const [i,k,n] = drop.dataset.pwDrop.split(':');pastForm.lifts[i][k].splice(+n,1);redraw();$('#pw-rows').querySelector('[data-pw-add="'+i+'"]')?.focus()}
  };
  document.activeElement?.blur();$('#ovl .modal').scrollTop = 0;body.scrollTop = 0;$('#m-title').tabIndex = -1;$('#m-title').focus({preventScroll:true});
}
function editPast(id) {
  const s = A.sessions.find(x => x.id === id);if (!s || !pastOn()) return;
  pastForm = {lifts:pastLifts(s),fresh:false};
  openPast('Fix this workout','<p>'+esc(s.dayName)+' · '+esc(s.date)+'</p>','Save changes');
  $('#m-act [data-act="pwsave"]').onclick = () => {
    readPast();const {sets,error} = pastSets();if (error) {$('#pw-error').textContent = error;return}
    const now = A.sessions.find(x => x.id === id);if (!now) {$('#pw-error').textContent = 'This workout changed on another device. Close this and open it again.';return}
    if (pastSame(sets,now.sets)) {closeModal();return}
    const first = new Set(sets.filter(x => x.k === 'm').map(x => x.ex)), only = o => o && Object.fromEntries(Object.entries(o).filter(([ex]) => first.has(ex))), muscles = new Set(sets.filter(x => x.k === 'm').map(x => x.m));
    const next = {...now,id:FitcoMerge.version(now.id,Date.now()),sets,notes:only(now.notes) || {},...(now.answers ? {answers:only(now.answers)} : {}),...(now.checkin ? {checkin:Object.fromEntries(Object.entries(now.checkin).filter(([m]) => muscles.has(m)))} : {})};
    for (const k of ['answers','checkin']) if (next[k] && !Object.keys(next[k]).length) delete next[k];
    try {const made = changePast(now,next);closeModal();tellPast(pastReport(made,'Workout corrected.'))} catch (e) {$('#pw-error').textContent = e.message || 'Could not save. Try again.'}
  };
}
function deletePast(id) {
  const s = A.sessions.find(x => x.id === id);if (!s || !pastOn()) return;
  openModal('Delete this workout?','<p>'+esc(s.dayName)+' · '+esc(s.date)+' · '+s.sets.length+(s.sets.length === 1 ? ' set' : ' sets')+'</p><p>It leaves your history, records and reports, and your Google Sheet. Your next workout stays the same. You cannot undo this.</p><p id="pw-error" role="alert"></p>',[{id:'cancel',label:'Keep it'},{id:'pwsave',label:'Delete workout',cls:'warn'}],{type:'past'});
  $('#m-act [data-act="pwsave"]').onclick = () => {
    const now = A.sessions.find(x => x.id === id);if (!now) return closeModal();
    try {const made = changePast(now,null);closeModal();tellPast(pastReport(made,'Workout deleted.'))} catch (e) {$('#pw-error').textContent = e.message || 'Could not delete. Try again.'}
  };
}
function pastDate(day,given) {                                                           // noon, or just after that day's last workout
  const [y,m,d] = day.split('-').map(Number), noon = new Date(y,m-1,d,12,0,0).getTime(), same = A.sessions.filter(s => ymd(s.ts) === day).map(s => +s.ts);
  let ts = same.length ? Math.max(noon,Math.max(...same)+60000) : noon;const end = new Date(y,m-1,d,23,59,0).getTime();if (ts > end) ts = end;
  while (A.sessions.some(s => +s.ts === ts)) ts--;
  return ts;
}
function addPast(day = '') {
  if (!pastOn() || !A.PG.some(d => d.ex.length)) return;
  const yesterday = (() => {const d = new Date();d.setDate(d.getDate()-1);return ymd(d.getTime())})(), start = A.PG[A.state.dayIdx]?.ex.length ? A.state.dayIdx : A.PG.findIndex(d => d.ex.length);
  pastForm = {lifts:planLifts(A.PG[start]),fresh:true};
  openPast('Add a missed workout','<div class="grid4"><label class="fld full">Date<input type="date" id="pw-day" max="'+yesterday+'" min="2000-01-01" value="'+esc(day && day <= yesterday ? day : yesterday)+'"></label><label class="fld full">Workout<select id="pw-which" data-noaz>'+A.PG.map((d,i) => d.ex.length ? '<option value="'+i+'"'+(i === start ? ' selected' : '')+'>'+esc(d.name)+'</option>' : '').join('')+'</select></label></div><p>Fill in the sets you did. Blank sets are skipped.</p>','Next');
  $('#pw-which').onchange = ev => {pastForm.lifts = planLifts(A.PG[+ev.target.value]);$('#pw-rows').innerHTML = pastRows()};
  $('#m-act [data-act="pwsave"]').onclick = () => {
    readPast();const {sets,error} = pastSets(), when = $('#pw-day').value, di = +$('#pw-which').value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(when) || when > yesterday || when < '2000-01-01') {$('#pw-error').textContent = 'Choose yesterday or an earlier day. To log today, open Workout.';return}
    if (error) {$('#pw-error').textContent = error;return}
    const d = A.PG[di], after = A.PG[(di+1)%A.PG.length], label = new Date(pastDate(when)).toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'});
    const save = move => {
      const ts = pastDate(when), before = move ? null : mySessions().find(s => s.ts < ts), at = before || A.state;
      const next = {id:'s'+Date.now(),ts,date:label,program:A.PROGS.active,block:at.block || 1,cycle:at.cycle,week:at.week,easy:before ? !!before.easy : isEasy(),day:d.key,dayName:d.name,sets,notes:{}};
      try {const made = changePast(null,next,move);closeModal();showTab('history');tellPast(pastReport(made,'Added '+d.name+' for '+label+'.'))} catch (e) {$('#pw-error').textContent = e.message || 'Could not save. Try again.'}
    };
    openModal('Move your program on?','<p>'+esc(d.name)+' · '+esc(label)+' · '+sets.length+(sets.length === 1 ? ' set' : ' sets')+'</p><p>Your next workout is <b>'+esc(A.PG[A.state.dayIdx].name)+'</b>. After this one it could be <b>'+esc(after.name)+'</b>.</p><p id="pw-error" role="alert"></p>',
      [{id:'pwstay',label:'Keep '+A.PG[A.state.dayIdx].name+' next'},{id:'pwmove',label:'Move on to '+after.name,cls:'pri'},{id:'cancel',label:'Cancel'}],{type:'past'});
    $('#m-act [data-act="pwstay"]').onclick = () => save(false);$('#m-act [data-act="pwmove"]').onclick = () => save(true);
  };
}
document.addEventListener('click',ev => {
  const b = ev.target.closest('[data-past]');if (!b || !pastOn()) return;
  const [what,...rest] = b.dataset.past.split(':'), id = rest.join(':');
  if (A.saving || A.modal) return;
  setTimeout(() => {({edit:editPast,delete:deletePast,add:addPast})[what]?.(id)},0);                     // after the page has finished handling this tap
});
return {pastTargets,changePast,pastSets,editPast,deletePast,addPast,set form(f) {pastForm = f}};
};

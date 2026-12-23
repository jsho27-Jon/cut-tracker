/* Safe saving when a person uses more than one device. Pure functions, no network or storage.
   Before writing, the app reads the Sheet and passes it here with two sets of fingerprints from the last sync:
   what this device had (l) and what the Sheet had (r). Only rows this device changed are written.
   Everything else in the Sheet stays as it is. */
window.FitcoMerge = (() => {
  const cell = v => String(v ?? '').trim();
  const full = r => !!r && r.some(c => cell(c) !== '');
  const text = r => {const a = r.map(cell);while (a.length && a[a.length-1] === '') a.pop();return a.join('\u0001')};
  const same = (a,b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  function hash(s) {                                              // cyrb53: short, fast, not for security
    let a = 0xdeadbeef, b = 0x41c6ce57;
    for (let i = 0; i < s.length; i++) {const c = s.charCodeAt(i);a = Math.imul(a^c,2654435761);b = Math.imul(b^c,1597334677)}
    a = Math.imul(a^(a>>>16),2246822507)^Math.imul(b^(b>>>13),3266489909);b = Math.imul(b^(b>>>16),2246822507)^Math.imul(a^(a>>>13),3266489909);
    return (4294967296*(2097151&b)+(a>>>0)).toString(36);
  }
  const program = v => cell(v) || 'cpb';
  /* What counts as one item in each tab. A program's exercise list is one item, because its order matters. */
  const KEY = {tg:r => cell(r[0])+'|'+program(r[5]), notes:r => cell(r[0]), set:r => cell(r[0]), progs:r => cell(r[0]), prog:r => program(r[18])};
  const PLACE = {set:['block','cycle','week','nextDay'], progs:[4,7,8,9]};           // where someone is in their program
  const tabs = Object.keys(KEY);

  function items(tab,rows) {
    const map = new Map();
    for (const r of (rows || []).slice(1)) {if (!full(r)) continue;const k = KEY[tab](r);if (!k || (tab !== 'prog' && !cell(r[0]))) continue;if (!map.has(k)) map.set(k,[]);map.get(k).push(r)}
    return map;
  }
  const print = (tab,rows) => tab === 'progs' ? Array.from({length:14}, (_,i) => hash(cell(rows[0][i]))) : hash(rows.map(text).join('\u0002'));
  const mark = (tab,rows) => Object.fromEntries([...items(tab,rows)].map(([k,v]) => [k,print(tab,v)]));
  const later = (a,b) => {for (let i = 0; i < a.length; i++) if ((+a[i]||0) !== (+b[i]||0)) return (+a[i]||0) > (+b[i]||0);return true};

  /* Two devices changed one program's settings: keep one side's settings and both sides' check-in decisions. */
  function settle(own,theirs,known,undone,keepTheirs) {
    try {
      const a = JSON.parse(own), b = JSON.parse(theirs), keep = keepTheirs ? b : a, all = new Map();
      /* known: what both had at the last sync. One that is now missing on either side was removed on purpose. */
      const A = new Set((a.vp?.decisions || []).map(d => d?.id)), B = new Set((b.vp?.decisions || []).map(d => d?.id));
      for (const d of [...(b.vp?.decisions || []),...(a.vp?.decisions || [])])
        if (d?.id && !undone.includes(d.id) && ((A.has(d.id) && B.has(d.id)) || !known.includes(d.id))) all.set(d.id,d);
      if (!a.vp?.decisions && !b.vp?.decisions) return keepTheirs ? theirs : own;
      const list = [...all.values()].sort((x,y) => (+y.ts||0)-(+x.ts||0)).slice(0,12);keep.vp = {...keep.vp,decisions:list};
      while (list.length && JSON.stringify(keep).length > 32000) list.pop();
      return JSON.stringify(keep);
    } catch {return own}
  }
  const checkins = rows => Object.fromEntries((rows || []).slice(1).filter(full).map(r => {let d = [];try {d = JSON.parse(cell(r[12])).vp?.decisions || []} catch {}return [cell(r[0]),d.map(x => x?.id)]}));
  const known = (a,b) => {const x = checkins(a), y = checkins(b);return Object.fromEntries(Object.keys(x).map(k => [k,x[k].filter(id => y[k]?.includes(id))]))};
  /* Returns the rows the tab should hold, and whether another device changed it since our last sync.
     how.undone: what waiting Undos put back, and which of those lifts other workouts trained too.
     how.logged: what the workouts saved here since the last upload trained, and the day each one led to.
     how.dropped: programs deleted on this device.
     keep.n: what the Sheet has from another device that this device has not loaded yet.
     keep.o: what another device had when a save here replaced it. Undoing that save puts it back. */
  function merge(tab,remote,local,base,how = {}) {
    const head = local[0];
    if (!(remote || []).some(full)) return {rows:local, moved:false};                // new or emptied tab
    const R = items(tab,remote), L = items(tab,local), l = base?.l, r = base?.r;
    const now = k => L.has(k) ? print(tab,L.get(k)) : null, n = base?.n || {}, o = {...base?.o}, fresh = {};
    const logged = how.logged || {lifts:[],places:[]}, trainedHere = k => tab === 'tg' && L.has(k) && logged.lifts.includes(k.split('|')[0]);
    const mine = k => !l || !same(l[k],print(tab,L.get(k))) || trainedHere(k), theirs = k => !!r && !same(r[k],R.has(k) ? print(tab,R.get(k)) : undefined);
    const newer = k => theirs(k) || !!n[k];                                              // another device changed it, and this one has not loaded that
    let moved = !!r && [...new Set([...R.keys(),...Object.keys(r)])].some(newer);const out = [];
    const dropped = how.dropped || [], ofDropped = (k,v) => tab === 'tg' ? dropped.includes(program(v[0][5])) : tab === 'notes' ? dropped.some(p => k.startsWith(p+'_')) : dropped.includes(k);
    const undoing = !!how.undone?.ids?.length, undone = k => !!how.undone?.[tab] && k in how.undone[tab] && same(how.undone[tab][k],now(k));
    if (tab === 'set' && l && R.has('program') && L.has('program') && !mine('program') && cell(R.get('program')[0][1]) !== cell(L.get('program')[0][1]))
      return {rows:[head,...[...R.values()].flat()], moved:true, keep:{n:{place:1},o}};    // another device switched programs
    const keepTheirs = (k,v) => {out.push([k,v]);if (newer(k) || !(l && k in l)) fresh[k] = tab === 'progs' ? {p:1,s:1} : 1};
    const putBack = k => {out.push([k,[o[k].row]]);fresh[k] = 1;delete o[k];moved = true};
    for (const [k,v] of R) {
      if (tab === 'tg' && theirs(k)) delete o[k];
      if (tab === 'tg' && undone(k) && !ofDropped(k,v)) {
        /* An Undo left this lift as it was before the workout. Three things can stand in the way: */
        const id = k.split('|')[0], others = how.undone.kept ? how.undone.kept.includes(id) : !!o[k], fits = o[k] && !o[k].mine.includes(now(k));
        if (newer(k) && !same(l?.[k],print(tab,v))) {keepTheirs(k,v);continue}          // another device changed it since
        if (others && fits) {putBack(k);continue}                                        // the workout had replaced another device's row
        if (others && !o[k]) {keepTheirs(k,v);fresh[k] = 1;continue}                     // another device logged the very same numbers
        if (fits) delete o[k];                                                          // an earlier workout here still needs it otherwise
        if (L.has(k)) out.push([k,L.get(k)]);continue;
      }
      if (!L.has(k)) {
        if (!(l && k in l) || (newer(k) && !ofDropped(k,v))) keepTheirs(k,v);             // new from elsewhere, or removed here but changed there since
        continue;
      }
      if (!mine(k) && !(tab === 'progs' && (undoing || k === logged.program))) {keepTheirs(k,v);continue}
      const own = L.get(k);
      /* A corrected old workout moved this target here, but another device has trained the lift since. Theirs is newer. */
      if (tab === 'tg' && how.past?.includes(k.split('|')[0]) && !trainedHere(k) && l && newer(k) && !same(now(k),print(tab,v))) {keepTheirs(k,v);continue}
      if (tab === 'tg') {
        if (l && newer(k) && !same(now(k),print(tab,v))) o[k] = {row:v[0].slice(0,6), mine:[]};
        if (o[k]) o[k] = {...o[k], mine:[...o[k].mine.filter(x => x !== now(k)),now(k)].slice(-6)};
        out.push([k,own]);
      } else if (tab === 'notes' && newer(k) && cell(own[0][2]) !== cell(v[0][2])) {
        const a = cell(v[0][2]), b = cell(own[0][2]);
        out.push([k,[[own[0][0],own[0][1],a.includes(b) ? a : b.includes(a) ? b : a+'\n'+b]]]);
      } else if (tab === 'progs') {
        const was = l?.[k] || [], saw = r?.[k] || [], row = Array.from({length:14}, (_,i) => was[i] === hash(cell(own[0][i])) ? v[0][i] ?? '' : own[0][i] ?? '');
        const at = PLACE.progs, vals = x => at.map(i => x[i]), my = at.some(i => was[i] !== hash(cell(own[0][i]))), their = !r || n[k]?.p || at.some(i => saw[i] !== hash(cell(v[0][i])));
        const pick = where(my,their,vals(v[0]),vals(own[0]),k === how.undone?.program ? how.undone : null,k === logged.program ? logged.places : []);
        at.forEach((i,j) => row[i] = pick[j] ?? '');
        const ours = was[12] !== hash(cell(own[0][12])), changed = r?.[k] && (n[k]?.s || saw[12] !== hash(cell(v[0][12])));
        if (ours && changed) row[12] = settle(cell(own[0][12]),cell(v[0][12]),base?.d?.[k] || [],how.undone?.ids || [],undone(k));
        const ahead = pick.some((x,i) => cell(x) !== cell(vals(own[0])[i]));if (r?.[k] && (ahead || changed)) fresh[k] = {...(ahead ? {p:1} : {}),...(changed ? {s:1} : {})};
        out.push([k,[row]]);
      } else out.push([k,own]);
    }
    for (const [k,v] of L) if (!R.has(k) && (!l || !(k in l) || mine(k))) out.push([k,v]);
    if (tab === 'set') {
      const at = PLACE.set, by = new Map(out), vals = m => at.map(k => m.get(k)?.[0]?.[1]);
      const my = at.some(k => L.has(k) && mine(k)), their = !r || !!n.place || at.some(theirs), pick = where(my,their,vals(R),vals(L),how.undone,logged.places);
      at.forEach((k,i) => {const row = by.get(k)?.[0];if (row) by.set(k,[[row[0],pick[i] ?? row[1],...row.slice(2)]])});
      for (const k of at) delete fresh[k];if (pick.some((x,i) => cell(x) !== cell(vals(L)[i]))) fresh.place = 1;
      return {rows:[head,...[...by.values()].flat()], moved:moved || !!fresh.place, keep:{n:fresh,o}};
    }
    return {rows:[head,...out.flatMap(([,v]) => v)], moved:moved || Object.keys(fresh).length > 0, keep:{n:fresh,o}};
  }
  /* The place in a program after two devices moved it: the one further along wins.
     After an Undo: step back from where the undone workouts led, but not behind the day after a workout
     another device logged meanwhile. If someone has moved on since, leave it alone. */
  function where(my,their,R,L,undo,places) {
    const eq = (a,b) => a.every((x,i) => (+x||0) === (+b[i]||0)), saved = places.some(x => eq(x,L)), floor = undo?.place;
    my = my || saved;                                                                  // a workout saved here led to this day, even if it was this day before
    const ahead = at => floor && !later(at,floor) ? floor : at;
    if (undo?.left && undo.steps.every(s => s.to) && eq(L,undo.left)) {
      const own = undo.bare || L, moved = my || !eq(own,L);                            // own: this device's own step back, before it looked at other workouts
      let at = moved ? own : R;
      if (their) {                                                                     // the Sheet has moved: step back from there
        const again = s => places.some(x => later(x,s.to));                             // logged again here since
        at = R;for (const s of [...undo.steps].reverse()) if (eq(at,s.to) && !again(s)) at = s.from;
        if (moved && !later(at,own)) at = own;                                         // earlier workouts here that are still waiting to upload
      }
      return ahead(at);
    }
    const at = !my || (their && later(R,L)) ? R : L;
    return saved ? ahead(at) : at;
  }
  /* Only the rows that differ, so two devices saving at the same moment rarely touch the same cells. */
  function patch(remote,rows,width = 26) {
    const pad = r => {const o = (r || []).map(c => c ?? '');while (o.length < width) o.push('');return o}, data = [];
    rows.forEach((r,i) => {
      if (i < (remote || []).length && text(remote[i] || []) === text(r)) return;
      const open = data[data.length-1];
      if (open && open.row+open.values.length === i+1) open.values.push(pad(r));else data.push({row:i+1,values:[pad(r)]});
    });
    return {data, clearFrom:(remote || []).length > rows.length ? rows.length+1 : 0};
  }

  /* Where each row goes. A row that is already in the Sheet keeps its row number, a removed one is emptied in place,
     and a new one is added at the end. So a save never lands on a row this device did not change, even if another
     device saves at the same moment. The word in the emptied row keeps the table in one piece. */
  const GONE = ['','(removed)'];
  function arrange(tab,remote,rows) {
    if (tab === 'prog' || !(remote || []).some(full)) return {...patch(remote,rows), add:[]};
    const want = items(tab,rows), used = new Map(), out = remote.map(r => r || []);out[0] = rows[0];
    remote.forEach((r,i) => {
      if (!i || !full(r) || !cell(r[0])) return;
      const k = KEY[tab](r), n = used.get(k) || 0, row = want.get(k)?.[n];used.set(k,n+1);out[i] = row || GONE;
    });
    return {data:patch(remote,out).data, clearFrom:0, add:[...want].flatMap(([k,v]) => v.slice(used.get(k) || 0))};
  }
  /* After saving, look again. again: something this device wrote is not there. lost: rows of others that went missing. */
  function check(tab,before,wanted,after) {
    const B = items(tab,before), W = items(tab,wanted), A = items(tab,after), p = (m,k) => m.has(k) ? print(tab,m.get(k)) : undefined;
    const ours = [...new Set([...B.keys(),...W.keys()])].filter(k => !same(p(B,k),p(W,k)));
    const emptied = k => {const i = (before || []).findIndex((r,n) => n && full(r) && KEY[tab](r) === k);return cell(after?.[i]?.[1]) === GONE[1] && !cell(after[i][0])};
    return {again:ours.some(k => !same(p(A,k),p(W,k)) && same(p(A,k),p(B,k))), lost:[...W].filter(([k]) => !ours.includes(k) && !A.has(k) && !(tab !== 'prog' && emptied(k))).flatMap(([,v]) => v)};
  }

  /* Undo: remember only what a workout changed, and put back only what nobody has changed since. */
  const place = s => ({block:s.block,cycle:s.cycle,week:s.week,dayIdx:s.dayIdx});
  function change(before,after) {
    const diff = (a = {},b = {}) => Object.fromEntries([...new Set([...Object.keys(a),...Object.keys(b)])].filter(k => !same(a[k],b[k])).map(k => [k,[a[k] ?? null,b[k] ?? null]]));
    return {from:place(before), to:place(after), targets:diff(before.targets,after.targets), last:diff(before.last,after.last)};
  }
  function unwind(now,c) {
    const back = (cur,d) => {const o = {...cur};for (const [k,[was,made]] of Object.entries(d || {})) if (same(o[k],made)) {if (was == null) delete o[k];else o[k] = was}return o};
    return {...now, ...(same(place(now),c.to) ? c.from : {}), targets:back(now.targets,c.targets), last:back(now.last,c.last)};
  }
  /* Sets of other workouts that went missing while one was being removed. */
  function lost(before,after,gone) {
    const id = r => [r[0],r[9],r[12],r[13]].map(cell).join('|'), left = new Map();
    after.filter(full).forEach(r => left.set(id(r),(left.get(id(r)) || 0)+1));
    return before.slice(1).filter(r => {if (!full(r) || gone(r)) return false;const n = left.get(id(r)) || 0;if (n) left.set(id(r),n-1);return !n});
  }
  /* Which of them to put back. If none of our own sets are left, the removal hit the right rows, and anything else
     that is missing is another device's own Undo. If some are left, the rows had moved up, so ours hit rows further
     down, by as many as they moved. A workout that lost only some of its sets gets them back too. */
  function hit(before,after,gone) {
    const at = rows => rows.map((r,i) => i && gone(r) ? i : 0).filter(Boolean), own = at(before), stayed = at(after), reach = new Set();
    if (!stayed.length || !own.length) return [];
    const moved = Math.max(stayed.length,own[0]-stayed[0]);
    for (const n of own) for (let x = 1; x <= moved; x++) reach.add(n+x);
    const left = new Set(after.slice(1).map(r => cell(r[0])));
    return lost(before,after,gone).filter(r => reach.has(before.indexOf(r)) || left.has(cell(r[0])));
  }
  /* A corrected workout keeps its first ID and adds a version: s123, then s123~k9x2. The latest version wins. */
  const root = id => String(id ?? '').split('~')[0], stamp = id => {const v = String(id ?? '').split('~')[1];return v ? parseInt(v,36) || 0 : 0};
  const version = (id,now) => root(id)+'~'+Math.max(now,stamp(id)+1).toString(36);
  function latest(list) {
    const best = new Map(), stale = [];
    for (const s of list) {const k = root(s.id), was = best.get(k);if (!was) best.set(k,s);else if (stamp(s.id) > stamp(was.id)) {stale.push(was.id);best.set(k,s)} else if (s.id !== was.id) stale.push(s.id)}
    return {list:list.filter(s => best.get(root(s.id)) === s), stale};
  }
  return {tabs,mark,known,later,merge,patch,arrange,check,change,unwind,lost,hit,program,root,version,latest};
})();

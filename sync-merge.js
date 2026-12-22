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
  function settle(own,theirs,undone,keepTheirs) {
    try {
      const a = JSON.parse(own), b = JSON.parse(theirs), keep = keepTheirs ? b : a, all = new Map();
      for (const d of [...(b.vp?.decisions || []),...(a.vp?.decisions || [])]) if (d?.id && !undone.includes(d.id)) all.set(d.id,d);
      if (!a.vp?.decisions && !b.vp?.decisions) return keepTheirs ? theirs : own;
      const list = [...all.values()].sort((x,y) => (+y.ts||0)-(+x.ts||0)).slice(0,12);keep.vp = {...keep.vp,decisions:list};
      while (list.length && JSON.stringify(keep).length > 32000) list.pop();
      return JSON.stringify(keep);
    } catch {return own}
  }
  /* Returns the rows the tab should hold, and whether another device changed it since our last sync.
     how.undone: rows an Undo put back, so they never replace something newer from another device.
     how.dropped: programs deleted on this device. */
  function merge(tab,remote,local,base,how = {}) {
    const head = local[0];
    if (!(remote || []).some(full)) return {rows:local, moved:false};                // new or emptied tab
    const R = items(tab,remote), L = items(tab,local), l = base?.l, r = base?.r;
    const mine = k => !l || !same(l[k],print(tab,L.get(k))), theirs = k => !!r && !same(r[k],R.has(k) ? print(tab,R.get(k)) : undefined);
    const moved = !!r && [...new Set([...R.keys(),...Object.keys(r)])].some(theirs), out = [];
    const dropped = how.dropped || [], ofDropped = (k,v) => tab === 'tg' ? dropped.includes(program(v[0][5])) : tab === 'notes' ? dropped.some(p => k.startsWith(p+'_')) : dropped.includes(k);
    const undone = k => how.undone?.[tab] && k in how.undone[tab] && L.has(k) && same(how.undone[tab][k],print(tab,L.get(k)));
    if (tab === 'set' && l && R.has('program') && L.has('program') && !mine('program') && cell(R.get('program')[0][1]) !== cell(L.get('program')[0][1]))
      return {rows:[head,...[...R.values()].flat()], moved:true};                      // another device switched programs
    for (const [k,v] of R) {
      if (!L.has(k)) {if (!(l && k in l) || (theirs(k) && !ofDropped(k,v))) out.push([k,v]);continue}   // new from elsewhere, or removed here but changed there since
      if (!mine(k) || (tab !== 'progs' && undone(k) && theirs(k))) {out.push([k,v]);continue}
      const own = L.get(k);
      if (tab === 'notes' && theirs(k) && cell(own[0][2]) !== cell(v[0][2])) {
        const a = cell(v[0][2]), b = cell(own[0][2]);
        out.push([k,[[own[0][0],own[0][1],a.includes(b) ? a : b.includes(a) ? b : a+'\n'+b]]]);
      } else if (tab === 'progs') {
        const was = l?.[k] || [], saw = r?.[k] || [], row = Array.from({length:14}, (_,i) => was[i] === hash(cell(own[0][i])) ? v[0][i] ?? '' : own[0][i] ?? '');
        const at = PLACE.progs, my = at.some(i => was[i] !== hash(cell(own[0][i]))), their = !r || at.some(i => saw[i] !== hash(cell(v[0][i])));
        const pick = !my || (their && later(at.map(i => v[0][i]),at.map(i => own[0][i]))) ? v[0] : own[0];
        at.forEach(i => row[i] = pick[i] ?? '');
        if (was[12] !== hash(cell(own[0][12])) && r?.[k] && saw[12] !== hash(cell(v[0][12]))) row[12] = settle(cell(own[0][12]),cell(v[0][12]),how.undone?.ids || [],undone(k));
        out.push([k,[row]]);
      } else out.push([k,own]);
    }
    for (const [k,v] of L) if (!R.has(k) && (!l || !(k in l) || mine(k))) out.push([k,v]);
    if (tab === 'set') {
      const at = PLACE.set, by = new Map(out), val = m => at.map(k => m.get(k)?.[0]?.[1]);
      const my = at.some(k => L.has(k) && mine(k)), their = !r || at.some(theirs);
      const from = !my || (their && later(val(R),val(L))) ? R : L;
      at.forEach(k => {if (from.has(k) && by.has(k)) by.set(k,from.get(k))});
      return {rows:[head,...[...by.values()].flat()], moved};
    }
    return {rows:[head,...out.flatMap(([,v]) => v)], moved};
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
  /* Rows of other workouts that went missing while one was being removed. */
  function lost(before,after,gone) {
    const id = r => [r[0],r[9],r[12],r[13]].map(cell).join('|'), left = new Map();
    after.filter(full).forEach(r => left.set(id(r),(left.get(id(r)) || 0)+1));
    return before.slice(1).filter(r => {if (!full(r) || gone(r)) return false;const n = left.get(id(r)) || 0;if (n) left.set(id(r),n-1);return !n});
  }
  return {tabs,mark,merge,patch,arrange,check,change,unwind,lost,program};
})();

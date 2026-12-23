/* Keeps years of history in the small space a browser gives an app (about 5 million characters).
   Recent days stay as they always were. Older ones are packed: repeated names and numbers are written once.
   Every packed item is unpacked and compared before it is used. Anything that does not match is kept as it was, in full. */
window.FitOlder = (() => {
  const same = (a,b) => {
    if (a === b) return true;
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
    const x = Object.keys(a), y = Object.keys(b);return x.length === y.length && x.every(k => Object.hasOwn(b,k) && same(a[k],b[k]));
  };
  function table() {                                                  // each different value once, then its number
    const list = [], at = new Map();
    return {list, put(v) {const k = JSON.stringify(v);let i = at.get(k);if (i === undefined) {i = list.length;list.push(v);at.set(k,i)}return i}};
  }
  /* ---- workouts ---- */
  const HEAD = ['program','block','cycle','week','easy','day','dayName'], EXTRA = ['notes','checkin','answers'];
  const dates = new Intl.DateTimeFormat(undefined,{weekday:'short',month:'short',day:'numeric'}), dateText = ts => dates.format(new Date(ts));   // the same text the app shows
  function rowOfWorkout(s,heads,lifts) {
    const runs = [];let run = null;
    for (const x of s.sets) {
      const lift = lifts.put([x.ex,x.name,x.m,x.k,x.bw]);
      if (!run || run[0] !== lift || run[1]+(run.length-2)/2 !== x.i) runs.push(run = [lift,x.i]);
      run.push(x.w,x.r);
    }
    const extra = EXTRA.map(k => s[k] ?? 0);while (extra.length && extra[extra.length-1] === 0) extra.pop();
    return [s.id,s.ts,heads.put(HEAD.map(k => s[k])),runs,...extra];
  }
  function workoutOf(row,heads,lifts) {
    const [id,ts,h,runs,...extra] = row, s = {id,ts,date:dateText(ts)};
    HEAD.forEach((k,i) => {s[k] = heads[h][i]});s.sets = [];
    for (const [lift,start,...n] of runs) {const [ex,name,m,k,bw] = lifts[lift];for (let i = 0; i < n.length; i += 2) s.sets.push({ex,name,m,k,i:start+i/2,w:n[i],r:n[i+1],bw})}
    s.notes = {};EXTRA.forEach((k,i) => {if (extra[i]) s[k] = extra[i]});return s;
  }
  function packWorkouts(list) {
    const heads = table(), lifts = table(), rows = [];
    for (const s of list) {
      let row = null;
      try {row = rowOfWorkout(s,heads,lifts);if (!same(JSON.parse(JSON.stringify(workoutOf(JSON.parse(JSON.stringify(row)),heads.list,lifts.list))),JSON.parse(JSON.stringify({...s,date:dateText(s.ts)})))) row = null} catch {row = null}
      rows.push(row || {x:s});
    }
    return {v:1, heads:heads.list, lifts:lifts.list, rows};
  }
  const unpackWorkouts = p => p?.v === 1 ? p.rows.map(r => Array.isArray(r) ? workoutOf(r,p.heads,p.lifts) : r.x) : [];

  /* ---- foods ---- */
  const FOOD = ['foodId','name','brand','unit','servingLabel','servingGrams','p100','c100','f100','fib100','kcal100','canned'];
  const PORTION = ['grams','servings','kcal','protein','carbs','fat','fiber'];
  const KNOWN = new Set([...FOOD,...PORTION,'id','day','meal','photoId','bookingId','clientRequestId','createdAt','updatedAt']);
  const LINKS = ['photoId','bookingId'];
  const squeeze = v => {if (typeof v !== 'string') return v === undefined ? 0 : [v];const t = Date.parse(v);return Number.isFinite(t) && new Date(t).toISOString() === v ? t.toString(36) : [v]};
  const expand = v => v === 0 ? undefined : Array.isArray(v) ? v[0] : new Date(parseInt(v,36)).toISOString();
  const val = v => v === undefined ? null : v;
  function rowOfFood(e,foods,portions,days,meals) {
    if (Object.keys(e).some(k => !KNOWN.has(k) || e[k] === null)) return null;
    const links = LINKS.map(k => e[k] === undefined ? 0 : e[k] === '' ? 1 : [e[k]]), made = squeeze(e.createdAt), changed = e.updatedAt === e.createdAt ? 1 : squeeze(e.updatedAt);
    const request = e.clientRequestId === undefined ? 0 : 'e_'+e.clientRequestId === e.id ? 1 : [e.clientRequestId];
    return [e.id,days.put(val(e.day)),meals.put(val(e.meal)),portions.put([foods.put(FOOD.map(k => val(e[k]))),...PORTION.map(k => val(e[k]))]),request,links[0],links[1],made,changed];
  }
  function foodOf(row,p) {
    const [id,day,meal,at,request,photo,booking,made,changed] = row, [food,...n] = p.portions[at], e = {id};
    const set = (k,v) => {if (v !== null && v !== undefined) e[k] = v};
    set('day',p.days[day]);set('meal',p.meals[meal]);FOOD.forEach((k,i) => set(k,p.foods[food][i]));PORTION.forEach((k,i) => set(k,n[i]));
    set('clientRequestId',request === 1 ? id.slice(2) : request === 0 ? undefined : request[0]);
    [photo,booking].forEach((v,i) => set(LINKS[i],v === 0 ? undefined : v === 1 ? '' : v[0]));
    set('createdAt',expand(made));set('updatedAt',changed === 1 ? e.createdAt : expand(changed));return e;
  }
  function packFoods(list) {
    const foods = table(), portions = table(), days = table(), meals = table(), rows = [], view = {foods:foods.list, portions:portions.list, days:days.list, meals:meals.list};
    for (const e of list) {let row = null;try {row = rowOfFood(e,foods,portions,days,meals);if (row && !same(foodOf(row,view),e)) row = null} catch {row = null}rows.push(row || {x:e})}
    return {v:1, ...view, rows};
  }
  const unpackFoods = p => p?.v === 1 ? p.rows.map(r => Array.isArray(r) ? foodOf(r,p) : r.x) : [];
  return {packWorkouts, unpackWorkouts, packFoods, unpackFoods, same};
})();

/* Smart Meal Planner: pure draft model. No food log, network, or storage access. */
(function(root){
  'use strict';
  const MAX={recipes:100,entries:300,ingredients:30,bytes:450000};
  const units={lb:['weight',453.59237],oz:['weight',28.349523125],g:['weight',1],kg:['weight',1000],cup:['volume',48],tbsp:['volume',3],tsp:['volume',1],'fl oz':['volume',6],each:['count',1]};
  const meals=['preworkout','breakfast','lunch','snack','supper','bedtime'];
  const fail=m=>{throw Error(m)};
  const check=(b,m)=>{if(!b)fail(m)};
  const text=(v,n,optional=false)=>{check(typeof v==='string' && v.length<=n && (optional||v.trim()),'Enter valid text (up to '+n+' characters).');return v.trim()};
  const number=(v,min,max)=>{check(typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max,'Enter a number between '+min+' and '+max+'.');return v};
  const int=(v,min,max)=>{number(v,min,max);check(Number.isInteger(v),'Enter a whole number.');return v};
  const id=v=>{check(typeof v==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(v),'Invalid planner ID.');return v};
  const unit=v=>{check(Object.hasOwn(units,v),'Choose a supported unit.');return v};
  const day=v=>{check(typeof v==='string'&&/^\d{4}-\d\d-\d\d$/.test(v),'Choose a valid date.');const d=new Date(v+'T00:00:00Z');check(!isNaN(d)&&d.toISOString().slice(0,10)===v,'Choose a valid date.');return v};
  function shift(d,n){day(d);return new Date(Date.parse(d+'T00:00:00Z')+n*86400000).toISOString().slice(0,10)}
  const distinct=(xs,what)=>{check(new Set(xs.map(x=>x.id)).size===xs.length,'Duplicate '+what+' ID.');return xs};
  const norm=n=>n.trim().replace(/\s+/g,' ').toLowerCase();
  const key=(name,u)=>JSON.stringify([norm(name),units[u][0]]);
  function ingredient(v){
    check(v&&typeof v==='object','Invalid ingredient.');
    return {name:text(v.name,100),amount:number(v.amount,0.001,100000),unit:unit(v.unit),
      pack:v.pack==null?null:number(v.pack,0.001,100000)};
  }
  function nutrition(v){
    if(v==null)return null;
    check(v&&typeof v==='object','Invalid nutrition.');
    const n={kcal:number(v.kcal,0,3000),protein:number(v.protein,0,500),carbs:number(v.carbs,0,500),fat:number(v.fat,0,500),
      weightOz:v.weightOz==null?null:number(v.weightOz,0.1,100)};
    check(n.kcal>0||n.protein+n.carbs+n.fat===0,'Calories must be specified.');
    const grams=n.weightOz==null?100:n.weightOz*units.oz[1];
    check(n.kcal*100/grams<=900,'Enter the actual cooked portion weight for this nutrition.');
    return n;
  }
  function recipe(r){
    check(r&&typeof r==='object'&&Array.isArray(r.ingredients)&&r.ingredients.length<=MAX.ingredients,'Invalid recipe ingredients.');
    check(meals.includes(r.meal),'Choose a meal type.');
    const result={id:id(r.id),name:text(r.name,100),meal:r.meal,yield:int(r.yield,1,30),rating:int(r.rating??3,1,5),
      notes:text(r.notes??'',1500,true),tuna:r.tuna===true,ingredients:r.ingredients.map(ingredient),nutrition:nutrition(r.nutrition)};
    // Explicit tag plus ingredient/name detection; don't require exact capitalization.
    result.tuna ||= /\btuna\b/i.test([result.name,...result.ingredients.map(i=>i.name)].join(' '));
    return result;
  }
  function entry(e){
    check(e&&typeof e==='object'&&meals.includes(e.meal),'Invalid planned meal.');
    check(['planned','logged','skipped','grocery-only'].includes(e.status),'Invalid meal state.');
    const r=recipe(e.recipe);
    return {id:id(e.id),day:day(e.day),meal:e.meal,portions:number(e.portions,0.25,10),status:e.status,recipe:r};
  }
  const blank=()=>({version:1,revision:0,stamp:'initial',windowStart:null,recipes:[],entries:[],stock:[],notes:''});
  function normalize(s){
    check(s&&s.version===1&&Array.isArray(s.recipes)&&Array.isArray(s.entries)&&Array.isArray(s.stock),'Unsupported meal planner format.');
    check(s.recipes.length<=MAX.recipes&&s.entries.length<=MAX.entries&&s.stock.length<=MAX.recipes*MAX.ingredients,'Meal planner is too large. Archive older weeks.');
    const recipes=distinct(s.recipes.map(recipe),'recipe'),entries=distinct(s.entries.map(entry),'meal');
    const stock=s.stock.map(v=>({name:text(v.name,100),unit:unit(v.unit),amount:number(v.amount,0,100000),week:day(v.week)}));
    check(new Set(stock.map(v=>JSON.stringify([v.week,key(v.name,v.unit)]))).size===stock.length,'Duplicate pantry amount.');
    const out={version:1,revision:int(s.revision,0,Number.MAX_SAFE_INTEGER-1),stamp:id(s.stamp),windowStart:s.windowStart==null?null:day(s.windowStart),recipes,entries,stock,notes:text(s.notes??'',3000,true)};
    // Only earlier weeks are stored here; the active note remains in the v1 fields.
    // The archive is local to this phone and is not included in shared coach handoffs.
    if(s.weekNotes!=null){
      check(s.weekNotes&&typeof s.weekNotes==='object'&&!Array.isArray(s.weekNotes),'Invalid weekly notes.');
      const entries=Object.entries(s.weekNotes);
      check(entries.length<=300,'Too many saved weekly notes.');
      const prior={};for(const [week,note] of entries.sort(([a],[b])=>a.localeCompare(b))){
        day(week);check(week!==out.windowStart,'Duplicate current weekly note.');
        const v=text(note,3000,true);if(v)prior[week]=v;
      }
      if(Object.keys(prior).length)out.weekNotes=prior;
    }
    check(JSON.stringify(out).length<=MAX.bytes,'Planner is too large. Archive older weeks.');
    return out;
  }
  function notesForWeek(s,week){
    day(week);return s.windowStart==null||s.windowStart===week?s.notes:(s.weekNotes?.[week]||'');
  }
  function selectWeek(s,week){
    const n=normalize(s);day(week);if(n.windowStart===week)return n;
    const notes=notesForWeek(n,week),prior={...n.weekNotes};
    if(n.windowStart&&n.notes)prior[n.windowStart]=n.notes;
    delete prior[week];
    return normalize({...n,windowStart:week,notes,weekNotes:prior});
  }
  function setWeekNotes(s,week,notes){
    const n=selectWeek(s,week);return normalize({...n,notes});
  }
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const sorted=s=>s.entries.slice().sort((a,b)=>a.day.localeCompare(b.day)||meals.indexOf(a.meal)-meals.indexOf(b.meal)||a.id.localeCompare(b.id));
  const inWeek=(s,start)=>sorted(s).filter(e=>e.day>=start&&e.day<=shift(start,6));
  function validateTuna(s){
    const dates=[...new Set(s.entries.filter(e=>e.status!=='skipped'&&e.recipe.tuna).map(e=>e.day))].sort();
    for(let i=1;i<dates.length;i++) check(shift(dates[i-1],1)!==dates[i],'Tuna cannot be planned on consecutive days.');
    return s;
  }
  function schedule(s,r,from,days,meal,portions,ids){
    check(days===ids.length&&int(days,1,14),'Select 1–14 days.');
    const next=normalize(s),snap=recipe(r);
    for(let i=0;i<days;i++){
      const e=entry({id:ids[i],day:shift(from,i),meal,portions,status:'planned',recipe:snap});
      check(!next.entries.some(x=>x.id===e.id),'Meal is already in this plan.');
      next.entries.push(e);
    }
    return validateTuna(normalize(next));
  }
  function upsertRecipe(s,r){const n=normalize(s),x=recipe(r),i=n.recipes.findIndex(o=>o.id===x.id);if(i<0)n.recipes.push(x);else n.recipes[i]=x;return normalize(n)}
  function modify(s,idValue,fn){const n=normalize(s),i=n.entries.findIndex(e=>e.id===idValue);check(i>=0&&n.entries[i].status==='planned','This meal is no longer planned.');const e=fn(n.entries[i]);if(e)n.entries[i]=entry(e);else n.entries.splice(i,1);return validateTuna(normalize(n))}
  function weeklyStock(s,week,name,u,amount){
    const n=normalize(s),k=key(name,u);
    n.stock=n.stock.filter(x=>x.week!==week||key(x.name,x.unit)!==k);
    if(amount>0)n.stock.push({week,name,unit:u,amount});return normalize(n);
  }
  // Consolidate only like dimensions. Never convert cups to ounces of weight.
  function groceries(s,week){
    const rows=new Map();
    for(const e of inWeek(s,week).filter(e=>e.status!=='skipped'))for(const i of e.recipe.ingredients){
      const k=key(i.name,i.unit),base=units[i.unit][1];
      let row=rows.get(k);
      if(!row){row={key:k,name:i.name,unit:i.unit,needed:0,packs:[],sources:new Set()};rows.set(k,row)}
      row.needed+=i.amount*base*e.portions/e.recipe.yield;row.sources.add(e.recipe.name);
      if(i.pack!=null)row.packs.push(i.pack*base);
    }
    return [...rows.values()].map(r=>{
      const v=units[r.unit][1],have=s.stock.find(x=>x.week===week&&key(x.name,x.unit)===r.key);
      const stock=have?have.amount*units[have.unit][1]:0,need=Math.max(0,r.needed-stock);
      const conflict=r.packs.some(p=>Math.abs(p-r.packs[0])>1e-7),size=!conflict&&r.packs.length?r.packs[0]:null;
      const packs=size?Math.ceil(Math.max(0,need-1e-8)/size):null,bought=size?packs*size:need;
      return {key:r.key,name:r.name,unit:r.unit,needed:r.needed/v,have:stock/v,buy:need/v,pack:size==null?null:size/v,packs,conflict,
        purchase:bought/v,surplus:Math.max(0,(stock+bought-r.needed)/v),sources:[...r.sources]};
    }).sort((a,b)=>a.name.localeCompare(b.name)||a.unit.localeCompare(b.unit));
  }
  // Presentation only: retain original ingredient and nutrition values, convert
  // metric weight to US ounces/pounds after exact consolidation and pack rounding.
  // Weight must never be presented as a cup or fluid ounce without a known density.
  function householdUnit(u,amount){
    if(u!=='g'&&u!=='kg')return u;
    return amount*units[u][1]>=units.lb[1]?'lb':'oz';
  }
  function householdIngredient(i){
    const u=householdUnit(i.unit,i.amount),scale=units[i.unit][1]/units[u][1];
    return {...i,unit:u,amount:i.amount*scale,pack:i.pack==null?null:i.pack*scale};
  }
  function shoppingRows(s,week){
    return groceries(s,week).map(r=>{
      if(r.unit!=='g'&&r.unit!=='kg')return r;
      const unit=householdUnit(r.unit,r.pack??r.needed);
      const scale=units[r.unit][1]/units[unit][1];
      const display={...r,unit};
      for(const k of ['needed','have','buy','pack','purchase','surplus'])if(r[k]!=null)display[k]=r[k]*scale;
      return display;
    });
  }
  function daily(s,date){
    const items=s.entries.filter(e=>e.day===date&&e.status==='planned'),total={kcal:0,protein:0,carbs:0,fat:0,unknown:0};
    for(const e of items){const n=e.recipe.nutrition;if(!n){total.unknown++;continue}for(const k of ['kcal','protein','carbs','fat'])total[k]+=n[k]*e.portions;}
    return total;
  }
  function suggest(s,meal,from,availableKcal=null){
    const candidates=s.recipes.filter(r=>r.meal===meal).filter(r=>!r.tuna||!s.entries.some(e=>e.status!=='skipped'&&e.recipe.tuna&&(e.day===shift(from,-1)||e.day===shift(from,1))));
    const last=r=>s.entries.filter(e=>e.recipe.id===r.id&&e.status!=='skipped'&&e.day<from).map(e=>e.day).sort().at(-1)||'';
    const fit=r=>Number.isFinite(availableKcal)&&availableKcal>0&&r.nutrition&&r.nutrition.kcal<=availableKcal?1:0;
    return candidates.sort((a,b)=>fit(b)-fit(a)||last(a).localeCompare(last(b))||b.rating-a.rating||a.name.localeCompare(b.name));
  }
  // Handoff contains no account, Sheet ID, token or log. Incoming revision must match the
  // exact local revision, and terminal meals are immutable. The import itself never logs.
  function exportDraft(s){const n=normalize(s);delete n.weekNotes;return JSON.stringify({format:'fitco-meal-plan-v1',baseRevision:n.revision,baseStamp:n.stamp,plan:n})}
  function previewImport(raw,current){
    check(typeof raw==='string'&&raw.length<=MAX.bytes*2,'Meal plan is too large.');
    let incoming;try{incoming=JSON.parse(raw)}catch{fail('Invalid JSON meal plan.')}
    check(incoming?.format==='fitco-meal-plan-v1'&&incoming.baseRevision===current.revision&&incoming.baseStamp===current.stamp&&incoming.plan?.revision===current.revision&&incoming.plan?.stamp===current.stamp,'Draft revision changed. Export the current plan and ask your coach to update it.');
    // A coach draft may only replace its active week's note, never the phone's
    // private archive. Old v1 drafts have no weekNotes and require no migration.
    const input={...incoming.plan};delete input.weekNotes;
    let n=validateTuna(normalize(input));const old=normalize(current);
    const prior=n.windowStart?selectWeek(old,n.windowStart).weekNotes:{...old.weekNotes,...(old.windowStart&&old.notes?{[old.windowStart]:old.notes}:{})};
    n=normalize({...n,weekNotes:prior});
    for(const e of old.entries.filter(e=>e.status!=='planned'))check(same(e,n.entries.find(x=>x.id===e.id)),'A confirmed, skipped or grocery-only meal cannot be changed by a draft.');
    for(const e of n.entries.filter(e=>e.status==='logged'||e.status==='skipped'))check(same(e,old.entries.find(x=>x.id===e.id)),'A draft cannot mark meals as eaten or skipped.');
    return n;
  }
  // The user explicitly chooses shopping-only for new or changed planned cards.
  // Unchanged true planned cards and all terminal cards retain their status.
  // Older model versions reject this explicit status rather than allow logging.
  function previewGroceriesOnly(raw,current){
    const old=normalize(current),n=previewImport(raw,old);
    n.entries=n.entries.map(e=>e.status==='planned'&&!same(e,old.entries.find(x=>x.id===e.id))
      ?{...e,status:'grocery-only'}:e);
    return validateTuna(normalize(n));
  }
  function removeGrocery(s,idValue){
    const n=normalize(s),e=n.entries.find(x=>x.id===idValue);
    check(e?.status==='grocery-only','This is not a grocery-only card.');
    return normalize({...n,entries:n.entries.filter(x=>x.id!==idValue)});
  }
  function confirmPayload(e){
    check(e.status==='planned'&&e.recipe.nutrition,'Add verified portion nutrition before logging.');
    const n=e.recipe.nutrition,g=n.weightOz==null?100:Math.round(n.weightOz*units.oz[1]*10)/10;
    const scale=100/g;
    return {clientRequestId:'smartmeal_'+e.id,id:'e_smartmeal_'+e.id,day:e.day,meal:e.meal,grams:Math.round(g*e.portions*10)/10,unit:'portion',
      food:{name:e.recipe.name,p100:n.protein*scale,c100:n.carbs*scale,f100:n.fat*scale,kcal100:n.kcal*scale,servingGrams:g,servingLabel:'1 portion'}};
  }
  root.FitMealPlanner={blank,normalize,recipe,entry,shift,meals,units,key,validateTuna,upsertRecipe,schedule,modify,weeklyStock,groceries,shoppingRows,householdIngredient,daily,suggest,inWeek,exportDraft,previewImport,previewGroceriesOnly,removeGrocery,confirmPayload,notesForWeek,selectWeek,setWeekNotes};
})(typeof window==='undefined'?globalThis:window);

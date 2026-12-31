const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const read=f=>fs.readFileSync(f,'utf8'),html=read('tracker.html');
function part(from,to){
  const i=html.indexOf(from),j=html.indexOf(to,i);
  a.ok(i>=0 && j>i,from);
  return html.slice(i,j);
}
const app=['tracker-store.js','future-food.js','food.js','burn.js'].map(read).join('\n')+
  part('function toCell(', 'const keyText =')+part('function persist()', 'function pruneLocalImages()')+part('function isSynced(', '/* A plan nobody')+
  part('function putRec(', '/* Reconcile legacy')+part('function kcalPer100(', '/* Household units.')+
  part('function entriesFor(', 'function saveFoodToLibrary(')+part('function copyEntry(', 'function ensurePhaseRow(')+
  part('function readDay(', 'const CT = {')+'globalThis.CT={'+part('  addentry(p) {','  clearmeal(day, meal)')+'};'+
  'TrackerStore.restore();DB=TrackerStore.open();QUEUE=loadJSON(LS_Q)||[];META=loadJSON(LS_META)||{synced:{}};';
const today='2026-12-31',tomorrow='2027-01-01';
let serial=0;
function phone(disk=new Map()){
  const c={shortDate:x=>x,PHASE_NAME:{},markUsed(){},reminderOnly:false,disk,day:today,email:'synthetic',sheet:'one',owner:{email:'synthetic',id:'one'},
    flags:{nutrition:true,futureFoodPlan:true,plannedMeals:true},LS_DB:'db',LS_META:'meta',LS_Q:'q',
    SCHEMA:{FoodEntries:{key:'id',cols:JSON.parse(html.match(/FoodEntries: \{ key: 'id', cols: (\[[^\]]+\])/)[1].replaceAll("'",'"'))},FoodPhotos:{key:'id'},Bookings:{key:'id'},Foods:{key:'id'}},
    DATE_KEYED:new Set(),CONFIGURED:true,MEALS:[['lunch','Lunch'],['supper','Supper']],MEAL_NAME:{lunch:'Lunch',supper:'Supper'},
    document:{addEventListener(){}},addEventListener(){},showBanner(){},renderPill(){},brandOf:()=>'',bool:Boolean,
    bookingEntries:()=>[],targetsFor:()=>({kcal:2000,proteinMin:150}),weights:()=>[],avg7:()=>null,maintenanceDays:()=>[],
    nowIso:()=>new Date(++serial*1000).toISOString(),uid:p=>p+'_'+(++serial),todayStr:()=>c.day,
    addDays:(day,n)=>new Date(Date.parse(day)+n*86400000).toISOString().slice(0,10),num:v=>v===''||v==null?null:+v,r1:v=>Math.round(v*10)/10,
    FitcoFlags:{on:k=>!!c.flags[k],me:()=>({email:c.email})},FitcoGuard:{owner:()=>c.owner},SHEET_ID:()=>c.sheet,
    loadJSON:k=>k==='fitco-flags-owner'?c.flagOwner||'synthetic':JSON.parse(disk.get(k)||'null'),
    localStorage:{getItem:k=>disk.get(k)??null,removeItem:k=>disk.delete(k),setItem(k,v){
      if(k===c.fault){c.fault=null;if(c.silent)return;throw Error('quota')}
      disk.set(k,v);
    }}};
  c.window=c;
  vm.runInNewContext(app,c);
  c.add=(id='x',meal='lunch',day=tomorrow)=>c.CT.addentry({day,meal,grams:100,clientRequestId:id,food:{name:id,id,p100:15,c100:10,f100:0}}).entry;
  c.batch=fn=>c.TrackerStore.batch(fn);
  c.burn=()=>c.FitBurn.read({entries:Object.values(c.T('FoodEntries')),confirmed:c.FoodKit.confirmed}).food;
  c.smart=()=>c.FoodKit.evidence(c.day,{startDate:'2020-01-01'}).logged;
  return c;
}
test('future manual and copy meal/day survive restart, stay out of uploads and export tables',()=>{
  for (const method of ['copymealtotomorrow','copydaytotomorrow']){
    const w=phone();w.add('source','lunch',today);
    w.batch(()=>w.CT[method](today,...(method==='copymealtotomorrow'?['lunch']:[]),false));
    const x=w.add('x','supper');a.equal(w.add('x','supper').id,x.id);
    a.equal(w.QUEUE.length,1);
    const b=phone(w.disk);b.day=tomorrow;
    a.equal(b.FutureFood.list().length,2);a.equal(b.readDay(tomorrow).totals.kcal,0);
    a.equal(b.totals(b.entriesFor(tomorrow)).kcal,200);
    a.equal(Object.keys(b.DB.tables.FoodEntries).length,1);
    a.equal(b.burn().length,1);
  }
});
test('midnight, partial, retrospective, clock reversal, Burn, Smart Targets and repeat',()=>{
  let w=phone(); const x=w.add(),y=w.add('y','supper');
  a.throws(()=>w.FutureFood.confirm([x]));a.equal(w.QUEUE.length,0);
  w=phone(w.disk);w.day=tomorrow;a.equal(w.smart(),0);a.equal(w.burn().length,0);
  w.FutureFood.confirm([x]);a.equal(w.burn()[0].kcal,100);a.equal(w.smart(),0);
  a.throws(()=>w.FutureFood.confirm([x]));a.equal(w.QUEUE.length,1);
  w.day='2027-01-02';w.FutureFood.confirm([y]);a.equal(w.burn()[0].kcal,200);a.equal(w.smart(),1);
  a.equal(w.QUEUE.length,2);a.equal(w.FutureFood.list().length,0);
  w.day=today;a.equal(w.readDay(tomorrow).totals.kcal,0);
  w.day=tomorrow;a.equal(w.readDay(tomorrow).totals.kcal,200);
  a.equal(w.T('FoodEntries')[x.id].clientRequestId,'x');
});
for(const silent of [false,true])for(const fault of ['ct_commit_v2','q','meta','db']){
  test('atomic confirmation and retry '+fault+' '+(silent?'silent':'quota'),()=>{
    const w=phone(),x=w.add(),y=w.add('y');w.day=tomorrow;
    w.fault=fault;w.silent=silent;
    // Ensure every targeted write changes bytes, including the otherwise unchanged META.
    w.META.lastError='test';
    a.throws(()=>w.FutureFood.confirm([x,y]));
    const b=phone(w.disk);b.day=tomorrow;
    a.equal(b.FutureFood.list().length,2);a.equal(b.QUEUE.length,0);a.equal(b.burn().length,0);
    b.FutureFood.confirm([x,y]);
    const c=phone(b.disk);a.equal(c.QUEUE.length,2);a.equal(c.FutureFood.list().length,0);
  });
}
test('quota on staging and stale window reject without losing prior plans',()=>{
  const w=phone(); w.add();const b=phone(w.disk);w.fault='db';a.throws(()=>w.add('bad'));
  a.equal(w.FutureFood.list().length,1);w.add('new');a.throws(()=>b.add('stale'));
  a.equal(phone(w.disk).FutureFood.list().length,2);
});
test('recovery reverts a torn queue before DB commit and retains an already committed queue',()=>{
  const w=phone(),x=w.add();const old=w.disk.get('q');
  w.disk.set('ct_commit_v2',JSON.stringify({id:'torn',q:old,meta:w.disk.get('meta')}));
  w.disk.set('q','[{"key":"stray"}]');
  const b=phone(w.disk);a.equal(b.QUEUE.length,0);b.day=tomorrow;b.FutureFood.confirm([x]);
  b.disk.set('ct_commit_v2',JSON.stringify({id:b.DB.commit,q:old}));
  const c=phone(b.disk);a.equal(c.QUEUE.length,1);a.equal(c.FutureFood.list().length,0);
});
test('owner, selected Sheet, flag identity, access removal, emergency pause and opt-out',()=>{
  const w=phone(),x=w.add();
  for(const patch of [{email:'other'},{sheet:'two'},{flagOwner:'other'},{owner:null},{owner:{email:'synthetic',id:'two'}},{flags:{}}]){
    const b=Object.assign(phone(w.disk),patch);b.day=tomorrow;
    a.equal(b.FutureFood.list().length,0);a.throws(()=>b.FutureFood.confirm([x]));
  }
  w.flags.futureFoodPlan=false;w.flags.plannedMeals=false;
  const y=w.add('other');a.equal(w.T('FoodEntries')[y.id].id,y.id);a.throws(()=>w.CT.deleteentry(x.id));w.day=tomorrow;
  a.equal(w.readDay(tomorrow).totals.kcal,100);a.throws(()=>w.FutureFood.confirm([x]));
  a.equal(w.FutureFood.list().length,1);w.FutureFood.confirm([x],true);
  a.equal(w.readDay(tomorrow).totals.kcal,200);
});
test('edits, swap, delete, exact undo and confirmation undo do not change unrelated rows',()=>{
  const w=phone(),x=w.add(),history=w.add('old','supper',today);
  w.CT.updateentry(x.id,{grams:150});const r=w.FutureFood.get(x.id);
  w.FutureFood.swap(r,{name:'Milk',id:'milk',p100:5,c100:5,f100:0});
  a.equal(w.FutureFood.get(x.id).kcal,60);
  w.CT.deleteentry(x.id);w.FutureFood.undo(w.FutureFood.state().undo);
  a.equal(w.FutureFood.get(x.id).name,'Milk');w.day=tomorrow;
  a.throws(()=>w.FutureFood.confirm([x]));
  w.FutureFood.confirm(w.FutureFood.list());const u=w.FutureFood.state().undo;
  w.FutureFood.undo(u);a.equal(w.FutureFood.list().length,1);a.equal(JSON.stringify(w.T('FoodEntries')[history.id]),JSON.stringify(history));
  w.FutureFood.confirm(w.FutureFood.list());w.CT.updateentry(x.id,{grams:200});
  a.throws(()=>w.FutureFood.undo(w.FutureFood.state().undo));
});
test('legacy requires explicit local review, no history rewrite or duplicated upload, recurring stays separate',()=>{
  const w=phone(),old=w.add('past','supper',today);
  const legacy={...old,id:'legacy',day:tomorrow};
  w.T('FoodEntries').legacy=legacy;w.FutureFood.observe();
  const b=phone(w.disk);b.day=tomorrow;
  a.equal(b.readDay(tomorrow).totals.kcal,0);a.equal(b.readDay(today).totals.kcal,100);
  a.throws(()=>b.CT.deleteentry('legacy'));const before=JSON.stringify(b.DB.tables),queue=JSON.stringify(b.QUEUE);
  b.FutureFood.accept(legacy);a.equal(b.readDay(tomorrow).totals.kcal,100);
  a.equal(JSON.stringify(b.DB.tables),before);a.equal(JSON.stringify(b.QUEUE),queue);
  const booking={...legacy,bookingId:'recipe',id:'bk_recipe'};
  a.equal(b.FoodKit.confirmed(booking),false);b.disk.set('ct_food_plan_'+tomorrow+'_one','["bk_recipe"]');
  a.equal(b.FoodKit.confirmed(booking),true);
});
function fakeWire(w){
  const sheet={rows:[],calls:0};
  w.NetError=class extends Error{constructor(m,k){super(m);this.kind=k}};
  w.SHEETMETA={FoodEntries:{headers:w.SCHEMA.FoodEntries.cols}};
  w.lastCol=()=> 'AA';
  w.keyCells=async()=>sheet.rows.map(r=>r.id);
  w.readRanges=async()=>[sheet.rows.map(r=>w.rowFor('FoodEntries',r))];
  w.sheetUpsert=async(t,r)=>{sheet.calls++;if(!sheet.drop)sheet.rows.push({...r});if(sheet.lost)throw Error('lost reply')};
  w.sheetDelete=async()=>{sheet.rows=[]};
  return sheet;
}
test('readback requires exact contents, lost acknowledgement retries by stable ID without appending',async()=>{
  const w=phone(),x=w.add();w.day=tomorrow;w.FutureFood.confirm([x]);
  const sheet=fakeWire(w), op=w.QUEUE[0];
  a.ok(op.solo);sheet.drop=true;
  await a.rejects(w.FutureFood.send(op),e=>e.kind==='guard');
  a.equal(w.isSynced('FoodEntries',x.id),false);
  sheet.drop=false;sheet.lost=true;
  await a.rejects(w.FutureFood.send(op),/lost reply/);
  a.equal(sheet.rows.length,1);
  const b=phone(w.disk),retry=fakeWire(b);retry.rows=sheet.rows;
  await b.FutureFood.send(b.QUEUE[0]);a.equal(retry.calls,0);a.equal(b.isSynced('FoodEntries',x.id),true);
  retry.rows[0].grams=333;
  await a.rejects(b.FutureFood.send(op),e=>e.kind==='guard');a.equal(retry.calls,0);
  retry.rows.push({...retry.rows[0]});await a.rejects(b.FutureFood.send(op));
});
test('owner changes during lookup abort, paused confirmed uploads still drain for the correct owner',async()=>{
  const w=phone(),x=w.add();w.day=tomorrow;w.FutureFood.confirm([x]);
  const sheet=fakeWire(w), op=w.QUEUE[0];w.keyCells=async()=>{w.sheet='two';return []};
  await a.rejects(w.FutureFood.send(op));a.equal(sheet.calls,0);
  w.sheet='one';w.flags.futureFoodPlan=false;
  const second=fakeWire(w);await w.FutureFood.send(op);a.equal(second.calls,1);
});
test('Undo after normalized readback matches only original row and checks again before Sheet deletion',async()=>{
  const w=phone(),x=w.add();w.day=tomorrow;w.FutureFood.confirm([x]);
  const sheet=fakeWire(w);await w.FutureFood.send(w.QUEUE.shift());
  const normalized=Object.fromEntries(w.SCHEMA.FoodEntries.cols.map(k=>[k,w.toCell(sheet.rows[0][k])]));
  w.T('FoodEntries')[x.id]=normalized;
  w.FutureFood.undo(w.FutureFood.state().undo);a.equal(w.FutureFood.list().length,1);
  sheet.rows[0].name='another edit';await a.rejects(w.FutureFood.send(w.QUEUE[0]));
  a.equal(sheet.rows.length,1);sheet.rows[0].name='x';await w.FutureFood.send(w.QUEUE[0]);a.equal(sheet.rows.length,0);
});
test('mixed replacement rollback preserves all existing plans when a legacy destination is held',()=>{
  const w=phone();w.add('source','lunch',today);const r=w.add('pending');
  w.T('FoodEntries').legacy={...r,id:'legacy',clientRequestId:'legacy'};w.FutureFood.observe();
  const before=JSON.stringify(w.DB);
  a.throws(()=>w.batch(()=>w.CT.copydaytotomorrow(today,true)));
  a.equal(JSON.stringify(w.DB),before);
});

test('retired feature: actual future logs and copied meals use the old wire format, pending plans remain recoverable',()=>{
  a.ok(!read('features.js').includes('futureFoodPlan'));
  const w=phone(),pending=w.add('legacyPending'),old=w.add('today','lunch',today);
  w.flags.futureFoodPlan=false;
  const booked=w.add('newNormal','supper',tomorrow);
  a.equal(w.T('FoodEntries')[booked.id].id,booked.id);
  w.batch(()=>w.CT.copymealtotomorrow(today,'lunch',false));
  a.equal(w.entriesFor(tomorrow).length,2);
  a.equal(w.readDay(tomorrow).totals.kcal,200);
  a.equal(w.FutureFood.list().length,1);
  a.ok(!w.FutureFood.held(booked));
  a.equal(w.DB.futureFood.pending[pending.id].id,pending.id);
  const b=phone(w.disk);b.flags.futureFoodPlan=false;
  a.equal(b.readDay(tomorrow).totals.kcal,200);
  a.equal(b.FutureFood.list().length,1);
  b.FutureFood.confirm([pending],true);
  a.equal(b.readDay(tomorrow).totals.kcal,300);
  a.equal(b.FutureFood.list().length,0);
  a.equal(b.QUEUE.filter(q=>q.key===pending.id).length,1);
  a.ok(b.QUEUE.find(q=>q.key===pending.id).planScope);
  a.throws(()=>b.FutureFood.confirm([pending],true));
  a.equal(b.T('FoodEntries')[old.id].id,old.id);
  b.FutureFood.undo(b.FutureFood.state().undo,true);
  a.equal(b.FutureFood.list().length,1);
  a.equal(b.readDay(tomorrow).totals.kcal,200);
  a.equal(b.T('FoodEntries')[old.id].id,old.id);
});

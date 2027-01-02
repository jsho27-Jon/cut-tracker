// Single-phone causal order: an old failed deletion must not erase a replacement.
// The actual tracker storage journal, queue, row writers and sync entry point run on fake Sheets.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),{test}=require('node:test');
const src=fs.readFileSync('tracker.html','utf8');
const cut=(a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i);assert.ok(i>=0&&j>i,a);return src.slice(i,j)};
const code=cut('function persist()','/* ---------- 4. Google')+
  cut('function toCell(','// All FoodPhotos writes')+
  cut('/* ---- changing rows safely ----','async function sheetReadAll(light)')+
  cut('const SYNC =','/* ---------- 7. domain math')+
  'const CT={'+cut('  upsertdaily(date, d) {','  /* Existing read-only training history.')+'};'+
  'const TrackerBridge={'+cut(' sync:(quiet=false)=>',' busy:()=>')+'};';
const clone=x=>JSON.parse(JSON.stringify(x)),D='2030-01-01',OTHER='2030-01-02',C=['date','weight','waist','bodyFat','updatedAt'];
const cols={Daily:C,FoodEntries:['id','day','name','grams','updatedAt']};
class Sheet {
  constructor(){this.rows={Daily:[C.slice(),[D,'160'],[OTHER,'170']],FoodEntries:[cols.FoodEntries.slice()]};this.failDelete=null;this.failWrites=false;this.hold=null;this.writeLog=[];this.requests=[];this.rejectRow=null;this.afterWrite=null}
  range(a){const x=/([^!]+)!([A-Z])(\d+)(?::([A-Z])(\d*))?$/.exec(a);assert.ok(x,a);const c=v=>v.charCodeAt(0)-65;return {tab:x[1],start:+x[3]-1,end:x[4]?(x[5]?+x[5]:Infinity):+x[3],c0:c(x[2]),c1:c(x[4]||x[2])}}
  get(a){let {tab,start,end,c0,c1}=this.range(a),v=this.rows[tab].slice(start,end===Infinity?undefined:end).map(r=>r.slice(c0,c1+1));while(v.length&&!v.at(-1).some(Boolean))v.pop();return v}
  put(a,values){let {tab,start,c0}=this.range(a);for(const [i,v] of values.entries()){const rows=this.rows[tab],n=start+i;while(rows.length<=n)rows.push([]);v.forEach((x,j)=>{if(x!=null)rows[n][c0+j]=x});this.writeLog.push([tab,...v])}}
  data(tab){return this.rows[tab].slice(1).filter(r=>r[0])}
  async request(url,opts={}){
    const u=decodeURIComponent(url),body=opts.body&&JSON.parse(opts.body);this.requests.push({u,method:opts.method||'GET'});
    if(u.includes(':append')){let {tab}=this.range(u.split('/values/')[1].split(':append')[0]);if(this.failWrites)throw Object.assign(Error('fixture network failure'),{kind:'network'});if(this.rejectRow&&body.values.some(this.rejectRow))throw Object.assign(Error('fixture rejects one record'),{kind:'client',status:400});this.rows[tab].push(...clone(body.values));for(const row of body.values)this.writeLog.push([tab,...row]);this.afterWrite?.();return {}}
    if(u.includes('values:batchUpdate')){
      const deleting=body.data.some(x=>x.values.some(r=>!r[0]&&r.includes('(removed)')));
      if(deleting&&this.hold){const h=this.hold;this.hold=null;h.started();await h.wait;if(h.error)throw h.error}
      if(deleting&&this.failDelete)throw this.failDelete;
      if(this.failWrites)throw Object.assign(Error('fixture network failure'),{kind:'network'});
      if(this.rejectRow&&body.data.some(d=>d.values.some(this.rejectRow)))throw Object.assign(Error('fixture rejects one record'),{kind:'client',status:400});
      this.beforeWrite?.();
      for(const d of body.data)this.put(d.range,d.values);this.afterWrite?.();return {}
    }
    if(u.includes(':batchGet'))return {valueRanges:u.split('ranges=').slice(1).map(x=>({values:this.get(x.replace(/&$/,''))}))};
    return {values:this.get(u.split('/values/')[1])};
  }
}
function start(sheet,store=new Map(),opts={}){
  const read=k=>store.has(k)?JSON.parse(store.get(k)):null,SCHEMA=Object.fromEntries(Object.entries(cols).map(([t,c])=>[t,{key:c[0],cols:c}]));
  if(!store.has('db')){store.set('db',JSON.stringify({tables:{Daily:{[D]:{date:D,weight:160},[OTHER]:{date:OTHER,weight:170}},FoodEntries:{}}}));store.set('meta',JSON.stringify({synced:{Daily:{[D]:1,[OTHER]:1}},lastSync:'synthetic'}));store.set('q','[]')}
  let next=0,mutate=false;
  const c=vm.createContext({window:{},document:{visibilityState:'visible'},navigator:{onLine:true},SCHEMA,DATE_KEYED:new Set(['Daily']),CONFIGURED:true,LS_DB:'db',LS_Q:'q',LS_META:'meta',LS_SHEET_URL:'url',
    reminderOnly:false,loadJSON:read,localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>{if(mutate&&k==='db'){mutate=false;throw Error('fixture write failed')}store.set(k,v)},removeItem:k=>store.delete(k)},
    FitOlder:{same:()=>true},todayStr:()=>D,addDays:()=>D,normDate:x=>x,num:Number,shortDate:x=>x,uid:kind=>kind+'-'+String(opts.prefix||'a')+'-'+(++next),nowIso:()=>new Date(0).toISOString(),r1:Math.round,neat:()=>false,renderPill(){},showBanner(){},
    NetError:class extends Error{constructor(m,kind,status){super(m);this.kind=kind;this.status=status}},FitcoGuard:{owner:()=>({email:opts.owner||'synthetic@example.invalid'})},SHEETS:'fixture/',SHEET_ID:()=>opts.sheet||'X',SHEETMETA:Object.fromEntries(Object.entries(cols).map(([t,c])=>[t,{headers:c}])),
    q:t=>t,colL:i=>String.fromCharCode(65+i),gfetch:(...a)=>sheet.request(...a),sheetRow:async(tab,rec)=>cols[tab].map(k=>String(rec[k]??'')),ensureSetup:async()=>{},sleep:async()=>{},signedIn:()=>true,scheduleDayHint(){},flagsRefresh(){},FitcoExtras:{error(){}},TrackerSetupFlow:{verify:async()=>{},module:()=>false,pending:()=>false,synced(){}},FA:{token:()=> 'synthetic-token'},FoodKit:{wake(){}},pushState:()=> 'off',CoachAlerts:{tellSoon(){}},softRender(){},
    sheetReadAll:async()=>Object.fromEntries(Object.keys(cols).map(tab=>[tab,Object.fromEntries(sheet.data(tab).map(row=>[row[0],Object.fromEntries(cols[tab].map((k,i)=>[k,k==='weight'?Number(row[i]):row[i]??'']))]))]))});
  vm.runInContext(fs.readFileSync('tracker-store.js','utf8'),c);c.TrackerStore=c.window.TrackerStore;
  vm.runInContext('TrackerStore.restore();',c);
  c.DB=c.TrackerStore.open();c.QUEUE=read('q')||[];c.META=read('meta')||{synced:{}};
  vm.runInContext(code,c);
  return {c,store,read,failCommit(){mutate=true},run:s=>vm.runInContext(s,c),
    remove:()=>vm.runInContext(`CT.deletedaily('${D}')`,c),save:w=>vm.runInContext(`CT.upsertdaily('${D}',{weight:${w}})`,c),sync:quiet=>vm.runInContext(`TrackerBridge.sync(${quiet})`,c)};
}
const reject=()=>Object.assign(Error('fixture rejects the deletion'),{kind:'client'});
async function park(p,s){p.remove();s.failDelete=reject();assert.equal(await p.sync(true),false);const q=p.read('q');assert.equal(q.length,1);assert.equal(q[0].kind,'delete');assert.equal(q[0].failed,true);assert.equal(q[0].tries,4)}
function final(p,s,w){const got=s.data('Daily');assert.equal(got.filter(r=>r[0]===D).length,1);assert.equal(Number(got.find(r=>r[0]===D)[1]),w);assert.equal(Number(got.find(r=>r[0]===OTHER)[1]),170);assert.equal(p.read('db').tables.Daily[D].weight,w);assert.equal(p.read('q').length,0);assert.equal(p.read('meta').lastError,null)}
test('SYNC-01 parked delete, same-date replacement, reopen and manual retry: never erase latest row',async()=>{
 const s=new Sheet(),p=start(s);await park(p,s);s.failDelete=null;p.save(165);
 const replacementSynced=await p.sync(true);assert.equal(Number(s.data('Daily').find(r=>r[0]===D)[1]),165);
 const q=start(s,p.store,{prefix:'reload'});const checkpoint=s.writeLog.length;assert.equal(await q.sync(false),true);
 final(q,s,165);assert.equal(replacementSynced,true,'no obsolete failed delete remains');assert.equal(s.writeLog.slice(checkpoint).filter(r=>!r[1]).length,0,'Retry sent no stale delete');
});
test('legacy persisted failed delete left behind after replacement already confirmed: repair before Retry',async()=>{
 const s=new Sheet(),p=start(s);await park(p,s);s.failDelete=null;
 // Fixture captures exact old-build failure state: old parked delete, newer replacement already on Sheet.
 const db=p.read('db');db.tables.Daily[D]={date:D,weight:165};p.store.set('db',JSON.stringify(db));
 const meta=p.read('meta');meta.synced.Daily[D]=1;p.store.set('meta',JSON.stringify(meta));s.rows.Daily[1]=[D,'165'];
 const q=start(s,p.store,{prefix:'legacy'});assert.equal(await q.sync(false),true);final(q,s,165);assert.equal(s.writeLog.filter(r=>!r[1]).length,0);
});
test('a deletion already in flight is never removed before response; after failure only newer upsert drains',async()=>{
 const s=new Sheet(),p=start(s);p.remove();let started,finish;const seen=new Promise(r=>started=r),wait=new Promise(r=>finish=r);
 s.hold={started,wait,error:reject()};const draining=p.sync(true);await seen;p.save(165);assert.equal(p.c.QUEUE[0].inFlight,true);assert.equal(p.read('q').length,2);
 finish();assert.equal(await draining,true);final(p,s,165);assert.equal(s.writeLog.filter(r=>!r[1]).length,0);
});
test('ordinary delete, replacement and delete-after-replacement honor latest intent',async()=>{
 const s=new Sheet(),p=start(s);p.remove();assert.equal(await p.sync(true),true);assert.equal(s.data('Daily').find(r=>r[0]===D),undefined);
 p.save(165);assert.equal(await p.sync(true),true);final(p,s,165);
 p.remove();p.save(166);p.remove();assert.equal(await p.sync(false),true);
 assert.equal(s.data('Daily').find(r=>r[0]===D),undefined);assert.equal(p.read('db').tables.Daily[D],undefined);assert.equal(p.read('q').length,0);
});
test('local atomic save failure retains parked deletion; unrelated date uploads without losing queued replacement',async()=>{
 const s=new Sheet(),p=start(s);await park(p,s);p.failCommit();assert.throws(()=>p.save(165),/Could not save/);assert.equal(p.read('db').tables.Daily[D],undefined);assert.equal(p.read('q')[0].kind,'delete');
 p.save(165);p.run(`CT.upsertdaily('${OTHER}',{weight:171})`);s.failDelete=null;s.failWrites=true;
 assert.equal(await p.sync(true),false,'not falsely synced with failed writes');assert.ok(p.read('q').length);
 s.failWrites=false;const q=start(s,p.store,{prefix:'reload'});assert.equal(await q.sync(false),true);
 assert.equal(Number(s.data('Daily').find(r=>r[0]===D)[1]),165);assert.equal(Number(s.data('Daily').find(r=>r[0]===OTHER)[1]),171);assert.equal(q.read('q').length,0);
});
test('reopen an old-format queue with both parked delete and unsent replacement; unrelated jobs stay',async()=>{
 const s=new Sheet(),p=start(s);await park(p,s);s.failDelete=null;
 // Old build queue before reconnect, with the later upsert recorded atomically.
 const db=p.read('db');db.tables.Daily[D]={date:D,weight:165};db.tables.Daily[OTHER].weight=171;p.store.set('db',JSON.stringify(db));
 const jobs=p.read('q');jobs.push({opId:'old-u',kind:'upsert',tab:'Daily',key:D,tries:0},{opId:'other-u',kind:'upsert',tab:'Daily',key:OTHER,tries:0});p.store.set('q',JSON.stringify(jobs));
 const q=start(s,p.store,{prefix:'legacy'});assert.equal(await q.sync(false),true);assert.equal(Number(s.data('Daily').find(r=>r[0]===D)[1]),165);assert.equal(Number(s.data('Daily').find(r=>r[0]===OTHER)[1]),171);assert.equal(q.read('q').length,0);assert.equal(s.writeLog.filter(r=>!r[1]).length,0);
});
test('confirmed in-flight deletion then replacement: preserve order without resurrecting a third record',async()=>{
 const s=new Sheet(),p=start(s);p.remove();let started,finish;const seen=new Promise(r=>started=r),wait=new Promise(r=>finish=r);
 s.hold={started,wait};const draining=p.sync(true);await seen;p.save(165);assert.equal(p.c.QUEUE[0].inFlight,true);
 finish();assert.equal(await draining,true);final(p,s,165);assert.equal(s.writeLog.filter(r=>!r[1]).length,1,'original in-flight operation did finish');
});
test('manual retry UI does not call pending network work uploaded',async()=>{
 const s=new Sheet(),p=start(s);p.save(165);s.failWrites=true;
 const toasts=[];p.c.tapAuth=()=>{};p.c.toast=(text,kind)=>toasts.push([text,kind]);p.c.render=()=>{};
 p.run('const ACT={'+cut('  retryFailed: () =>','  showFailed: () =>')+'}; ACT.retryFailed();');await new Promise(setImmediate);
 assert.ok(p.read('q').length);assert.ok(!toasts.some(([text])=>text==='Uploaded ✓'));assert.equal(toasts.at(-1)[1],'warn');
 s.failWrites=false;p.run('ACT.retryFailed()');await new Promise(setImmediate);
 assert.equal(toasts.at(-1)[0],'Uploaded ✓');final(p,s,165);
});
test('SYNC-04 rejected batch isolates actual bad member; healthy date syncs and corrected entry retries automatically',async()=>{
 const s=new Sheet(),p=start(s);p.save(165);p.run(`CT.upsertdaily('${OTHER}',{weight:171})`);
 s.rejectRow=r=>r[0]===OTHER&&Number(r[1])===171;
 assert.equal(await p.sync(true),false,'bad row still awaiting upload');const pending=p.read('q');
 assert.equal(Number(s.data('Daily').find(r=>r[0]===D)[1]),165,'healthy row uploaded alone');
 assert.equal(Number(s.data('Daily').find(r=>r[0]===OTHER)[1]),170);assert.equal(pending.length,1);assert.equal(pending[0].key,OTHER);assert.equal(pending[0].failed,true);assert.equal(pending[0].tries,4);
 const resumed=start(s,p.store,{prefix:'reload'});resumed.run(`CT.upsertdaily('${OTHER}',{weight:172})`);
 assert.equal(await resumed.sync(true),true,'edited failed operation eligible without tapping Retry');
 assert.equal(Number(s.data('Daily').find(r=>r[0]===OTHER)[1]),172);assert.equal(s.data('Daily').length,2);assert.equal(resumed.read('q').length,0);
});
test('SYNC-04 global network failure leaves every record queued without blaming or isolating a row',async()=>{
 const s=new Sheet(),p=start(s);p.save(165);p.run(`CT.upsertdaily('${OTHER}',{weight:171})`);s.failWrites=true;
 assert.equal(await p.sync(true),false);assert.equal(p.read('q').length,2);assert.equal(p.read('q').filter(q=>q.failed||q.solo).length,0);
 s.failWrites=false;assert.equal(await p.sync(false),true);assert.equal(s.data('Daily').length,2);assert.equal(Number(s.data('Daily').find(r=>r[0]===OTHER)[1]),171);
});
test('SYNC-03 ambiguous committed append persists unknown intent and re-reads keys on reopen, no duplicate row',async()=>{
 const s=new Sheet(),p=start(s),date='2030-01-03';p.run(`CT.upsertdaily('${date}',{weight:168})`);
 s.afterWrite=()=>{s.afterWrite=null;p.c.navigator.onLine=false;throw Object.assign(Error('fixture committed but response timed out'),{kind:'timeout',unknownOutcome:true})};
 assert.equal(await p.sync(true),false);const pending=p.read('q');assert.equal(pending.length,1);assert.equal(pending[0].unknownOutcome,true);assert.equal(s.data('Daily').filter(r=>r[0]===date).length,1);
 const n=s.requests.length,q=start(s,p.store,{prefix:'reload'});assert.equal(await q.sync(true),true);
 assert.ok(s.requests.slice(n)[0].u.includes('/values/Daily!A2:A'));assert.equal(s.requests.slice(n).filter(r=>r.u.includes(':append')).length,0);
 assert.equal(s.data('Daily').filter(r=>r[0]===date).length,1);assert.equal(q.read('q').length,0);
});

const frow=(id,name='Original name',grams=100)=>[id,D,name,String(grams),'original-time'];
const fdata=(s,id)=>s.data('FoodEntries').find(r=>r[0]===id);
const editFood=(p,id,patch)=>p.run(`putRec('FoodEntries',{...T('FoodEntries')[${JSON.stringify(id)}],...${JSON.stringify(patch)}})`);
async function foodPhones(){
 const s=new Sheet();s.rows.FoodEntries.push(frow('food'),frow('other','Other',200));
 const a=start(s,new Map(),{prefix:'a'}),b=start(s,new Map(),{prefix:'b'});
 assert.equal(await a.sync(true),true);assert.equal(await b.sync(true),true);return {s,a,b};
}
test('DS-06 two stale copies editing distinct fields of one row: present conflict, retain both versions, sync another row',async()=>{
 const {s,a,b}=await foodPhones();
 editFood(a,'food',{name:'Updated name'});editFood(b,'food',{grams:150});
 editFood(b,'other',{grams:225});
 assert.equal(await a.sync(true),true);
 assert.equal(await b.sync(true),false);
 assert.deepEqual(fdata(s,'food'),frow('food','Updated name',100));
 assert.deepEqual(fdata(s,'other'),frow('other','Other',225));
 const q=b.read('q');assert.equal(q.length,1);assert.equal(q[0].failed,true);assert.equal(q[0].foodEdit.conflict,true);
 assert.equal(q[0].foodEdit.base.name,'Original name');assert.equal(q[0].foodEdit.desired.grams,150);
 assert.equal(b.read('db').tables.FoodEntries.food.grams,150);
 assert.match(q[0].lastError,/changed in the Sheet/);
 const postCount=s.writeLog.length,restarted=start(s,b.store,{prefix:'reopened'});
 assert.equal(await restarted.sync(false),false);assert.equal(s.writeLog.length,postCount);
 assert.throws(()=>editFood(restarted,'food',{grams:175}),/paused edit/);
 assert.throws(()=>restarted.run("delRec('FoodEntries','food')"),/paused edit/);
 assert.equal(restarted.read('q').length,1);
});
test('DS-06 same field conflicting edit pauses; equal exact intended state acknowledges without another write',async()=>{
 for(const equal of [true,false]){
  const {s,a,b}=await foodPhones();editFood(a,'food',{grams:150});editFood(b,'food',{grams:equal?150:200});
  assert.equal(await a.sync(true),true);const writes=s.writeLog.length;
  assert.equal(await b.sync(true),equal);assert.equal(s.writeLog.length,writes);
  assert.equal(fdata(s,'food')[3],'150');assert.equal(b.read('q').length,equal?0:1);
 }
});
test('DS-06 one phone coalesces unsent edits against original row and sequences newer edit during dispatch',async()=>{
 const {s,a}=await foodPhones();
 editFood(a,'food',{name:'First'});editFood(a,'food',{grams:150});
 let q=a.read('q');assert.equal(q.length,1);assert.equal(q[0].foodEdit.base.name,'Original name');assert.equal(q[0].foodEdit.desired.name,'First');assert.equal(q[0].foodEdit.desired.grams,150);
 s.afterWrite=()=>{s.afterWrite=null;editFood(a,'food',{grams:175});const jobs=a.read('q');assert.equal(jobs.length,2);assert.equal(jobs[0].foodEdit.attempted,true);assert.equal(jobs[0].foodEdit.desired.grams,150);assert.equal(jobs[1].foodEdit.base.grams,150);assert.equal(jobs[1].foodEdit.desired.grams,175)};
 assert.equal(await a.sync(true),true);
 assert.deepEqual(fdata(s,'food'),frow('food','First',175));assert.equal(a.read('q').length,0);
 assert.deepEqual(s.writeLog.filter(r=>r[0]==='FoodEntries'&&r[1]==='food').map(r=>r[4]),['150','175']);
});
test('DS-06 committed lost response exact readback after reopen dequeues without second upload',async()=>{
 const {s,a}=await foodPhones();editFood(a,'food',{grams:155});
 s.afterWrite=()=>{s.afterWrite=null;a.c.navigator.onLine=false;throw Object.assign(Error('committed but reply lost'),{kind:'timeout',unknownOutcome:true})};
 assert.equal(await a.sync(true),false);
 assert.equal(a.read('q')[0].foodEdit.attempted,true);assert.equal(fdata(s,'food')[3],'155');const writes=s.writeLog.length;
 const reopened=start(s,a.store,{prefix:'resume'});
 assert.equal(await reopened.sync(true),true);assert.equal(s.writeLog.length,writes);assert.equal(reopened.read('q').length,0);
});
test('DS-06 ambiguous attempted write not yet visible refuses a blind retry even on manual retry',async()=>{
 const {s,a}=await foodPhones();editFood(a,'food',{grams:155});
 s.failWrites=true;
 // The fixture rejects transport without proving whether a write reached the service.
 assert.equal(await a.sync(true),false);assert.equal(a.read('q')[0].foodEdit.attempted,true);assert.equal(fdata(s,'food')[3],'100');
 s.failWrites=false;const reopened=start(s,a.store,{prefix:'resume'}),writes=s.writeLog.length;
 assert.equal(await reopened.sync(false),false);assert.equal(s.writeLog.length,writes);assert.equal(reopened.read('q')[0].foodEdit.conflict,true);
 assert.equal(reopened.read('db').tables.FoodEntries.food.grams,155);
});
test('DS-06 deleted or duplicate remote row must not be appended or cleared by an old edit',async()=>{
 for(const duplicate of [true,false]){
  const {s,a}=await foodPhones();editFood(a,'food',{grams:155});
  if(duplicate)s.rows.FoodEntries.push(frow('food','Another version',120));else s.rows.FoodEntries.splice(1,1);
  const before=clone(s.rows.FoodEntries),writes=s.writeLog.length;
  assert.equal(await a.sync(true),false);assert.equal(s.writeLog.length,writes);assert.deepEqual(s.rows.FoodEntries,before);
  assert.equal(a.read('q')[0].foodEdit.conflict,true);
 }
});
test('DS-06 successful HTTP but changed exact readback retains the queued version without a second overwrite',async()=>{
 const {s,a}=await foodPhones();editFood(a,'food',{grams:155});
 s.afterWrite=()=>{s.afterWrite=null;s.rows.FoodEntries[1][2]='Later Sheet edit'};
 assert.equal(await a.sync(true),false);assert.equal(a.read('q')[0].foodEdit.conflict,true);
 assert.match(a.read('q')[0].lastError,/before upload confirmation/);assert.equal(fdata(s,'food')[2],'Later Sheet edit');assert.equal(a.read('db').tables.FoodEntries.food.grams,155);
 const writes=s.writeLog.length;assert.equal(await a.sync(false),false);assert.equal(s.writeLog.length,writes);
});
test('DS-06 legacy pending edit with no base cannot be promoted to a guessed guarded overwrite; owner scope mismatch also pauses',async()=>{
 const {s,a}=await foodPhones();
 a.c.DB.tables.FoodEntries.food={...a.c.DB.tables.FoodEntries.food,grams:120};
 a.c.QUEUE.push({kind:'upsert',tab:'FoodEntries',key:'food',opId:'legacy',tries:0});a.c.TrackerStore.save();
 editFood(a,'food',{grams:155});
 assert.equal(a.read('q')[0].foodEdit.base,null);
 assert.equal(await a.sync(true),false);assert.equal(fdata(s,'food')[3],'100');
 const {s:t,a:original}=await foodPhones();editFood(original,'food',{grams:155});
 const reopened=start(t,original.store,{owner:'foreign@example.invalid'});
 const writes=t.writeLog.length;assert.equal(await reopened.sync(true),false);assert.equal(t.writeLog.length,writes);assert.match(reopened.read('q')[0].lastError,/different or unverifiable/);
});
test('DS-06 guarded edit still recovers third food during confirmed old-device first-row deletion (REL-03)',async()=>{
 for(const moment of ['before','after']){
  const s=new Sheet();s.rows.FoodEntries.push(frow('first','First',80),frow('second','Second',90),frow('food'),frow('last','Last',200));
  const a=start(s,new Map());assert.equal(await a.sync(true),true);
  editFood(a,'food',{grams:155});
  const move=()=>{s.beforeWrite=null;s.afterWrite=null;s.rows.FoodEntries.splice(1,1)};
  if(moment==='before')s.beforeWrite=move;else s.afterWrite=move;
  assert.equal(await a.sync(true),true,moment);
  assert.deepEqual(fdata(s,'food'),frow('food','Original name',155));
  assert.deepEqual(fdata(s,'second'),frow('second','Second',90));assert.deepEqual(fdata(s,'last'),frow('last','Last',200));
  const ids=s.data('FoodEntries').map(r=>r[0]);assert.equal(new Set(ids).size,ids.length);
 }
});
test('DS-06 local attempt marker failure dispatches no food overwrite',async()=>{
 const {s,a}=await foodPhones();editFood(a,'food',{grams:155});
 const set=a.c.localStorage.setItem;
 a.c.localStorage.setItem=(k,v)=>{if(k==='q'&&JSON.parse(v).some(o=>o.foodEdit?.attempted))throw Error('attempt marker quota');return set(k,v)};
 const writes=s.writeLog.length;assert.equal(await a.sync(true),false);
 assert.equal(s.writeLog.length,writes);assert.equal(fdata(s,'food')[3],'100');assert.equal(a.read('db').tables.FoodEntries.food.grams,155);
 assert.equal(a.read('q').length,1);
 a.c.localStorage.setItem=set;
 s.beforeWrite=()=>assert.equal(a.read('q')[0].foodEdit.attempted,true);
 assert.equal(await a.sync(true),true);assert.equal(fdata(s,'food')[3],'155');
});
test('DS-06 paused edit details display actual conflict values, no discard, and stale form guard rejects fresh pull',async()=>{
 const {s,a,b}=await foodPhones();editFood(a,'food',{name:'Updated name'});editFood(b,'food',{grams:150});
 await a.sync(true);await b.sync(true);
 let html='';b.c.esc=v=>String(v).replaceAll('<','&lt;');b.c.openSheet=(title,body)=>{html=body};b.run('const ACT={'+cut('  showFailed: () =>','  exportJson: () =>')+'};ACT.showFailed()');
 assert.match(html,/Review both versions/);assert.match(html,/Phone: 150 · Sheet: 100/);assert.match(html,/Phone: Original name · Sheet: Updated name/);assert.ok(!html.includes('data-discard'));
 // Evaluate the actual modal guard slice with the original editor snapshot.
 const modal=src.slice(src.indexOf('  const editorRow=r=>'),src.indexOf('  const was = !e'));
 const c=vm.createContext({SCHEMA:{FoodEntries:{cols:['id','meal','grams']}},toCell:String,e:{id:'old',meal:'lunch',grams:100},isEdit:true,wasPlan:false,futureDate:false,T:()=>({old:{id:'old',meal:'snack',grams:100}})});
 assert.throws(()=>vm.runInContext(modal+'\ncheckPlan()',c),/changed while you were editing/);
});

async function pausedFood(local={grams:150},remote={name:'Updated name'}){
 const {s,a,b}=await foodPhones();editFood(a,'food',remote);editFood(b,'food',local);
 assert.equal(await a.sync(true),true);assert.equal(await b.sync(true),false);
 return {s,a,b,id:b.read('q')[0].opId};
}
const openReview=(p,id)=>p.run('foodReviewOpen('+JSON.stringify(id)+')');
const saveReview=(p,r,sel)=>{p.c.review=r;p.c.selected=sel;return p.run('foodReviewCommit(review,selected)')};
test('DS-06 resolution: independent name and amount edit preserves both, exact re-read before upload',async()=>{
 const {s,b,id}=await pausedFood();const r=await openReview(b,id);
 assert.equal(r.groups.length,1);assert.equal(r.groups[0].collision,false);
 const before=s.writeLog.length;await saveReview(b,r,r.groups.map(g=>g.id));
 assert.equal(s.writeLog.length,before,'review commit itself sends no POST');
 assert.equal(b.read('db').foodEditReviews.length,1);
 assert.equal(b.read('db').foodEditReviews[0].phone.name,'Original name');
 assert.equal(b.read('db').foodEditReviews[0].sheet.name,'Updated name');
 assert.equal(b.read('q').length,1);assert.equal(b.read('q')[0].foodEdit.base.name,'Updated name');
 const reopened=start(s,b.store,{prefix:'reopen'});assert.equal(await reopened.sync(true),true);
 assert.deepEqual(fdata(s,'food').slice(0,4),frow('food','Updated name',150).slice(0,4));
 assert.equal(reopened.read('db').foodEditReviews.length,1);
 assert.equal(reopened.read('q').length,0);
});
test('DS-06 resolution: same group collision needs explicit selected local, Keep Sheet retains original audit and unrelated queue',async()=>{
 const {s,b,id}=await pausedFood({grams:150},{grams:175});
 editFood(b,'other',{grams:225});
 const r=await openReview(b,id);assert.equal(r.groups[0].collision,true);
 const before=s.writeLog.length;await saveReview(b,r,[]);
 assert.equal(s.writeLog.length,before);assert.equal(b.read('q').length,1);assert.equal(b.read('q')[0].key,'other');
 assert.equal(String(b.read('db').tables.FoodEntries.food.grams),'175');
 const audit=b.read('db').foodEditReviews[0];assert.equal(audit.phone.grams,150);assert.equal(audit.sheet.grams,'175');
 assert.equal(await b.sync(true),true);assert.equal(fdata(s,'food')[3],'175');assert.equal(fdata(s,'other')[3],'225');
 const c=await pausedFood({grams:150},{grams:175});const review=await openReview(c.b,c.id);
 await saveReview(c.b,review,[review.groups[0].id]);assert.equal(await c.b.sync(true),true);assert.equal(fdata(c.s,'food')[3],'150');
});
test('DS-06 resolution: fresh Sheet changes after opening or local revision changes invalidate review',async()=>{
 const {s,a,b,id}=await pausedFood();let r=await openReview(b,id);
 editFood(a,'food',{name:'Changed again'});assert.equal(await a.sync(true),true);
 const saved=JSON.stringify(b.read('q')),writes=s.writeLog.length;
 await assert.rejects(saveReview(b,r,r.groups.map(g=>g.id)),/Sheet or review changed/);
 assert.equal(JSON.stringify(b.read('q')),saved);assert.equal(s.writeLog.length,writes);
 r=await openReview(b,id);editFood(b,'other',{grams:225});
 await assert.rejects(saveReview(b,r,[]),/local edit changed/);assert.equal(b.read('db').foodEditReviews,undefined);
});
test('DS-06 resolution: stale owner, closed panel, bad choice and quota failure preserve original queue and no POST',async()=>{
 const {s,b,id}=await pausedFood(),r=await openReview(b,id);
 const original=JSON.stringify(b.read('q')),count=s.writeLog.length;
 const old=b.c.FitcoGuard.owner;b.c.FitcoGuard.owner=()=>({email:'different@example.invalid'});
 await assert.rejects(saveReview(b,r,[]),/account changed/);b.c.FitcoGuard.owner=old;
 b.c.review=r;await assert.rejects(b.run('foodReviewCommit(review,[],()=>false)'),/Review closed/);
 await assert.rejects(saveReview(b,r,['not-a-choice']),/available choices/);
 b.failCommit();await assert.rejects(saveReview(b,r,[]),/Could not save/);
 assert.equal(JSON.stringify(b.read('q')),original);assert.equal(s.writeLog.length,count);
 assert.equal(b.read('db').foodEditReviews,undefined);
 await saveReview(b,await openReview(b,id),[]);assert.equal(b.read('q').length,0);assert.equal(b.read('db').foodEditReviews.length,1);
 b.c.FitcoGuard.owner=()=>({email:'different@example.invalid'});assert.equal(b.run('foodReviewHistory().length'),0);
});
test('DS-06 resolution: second remote change after review save pauses again; recovery record survives',async()=>{
 const {s,a,b,id}=await pausedFood(),r=await openReview(b,id);
 await saveReview(b,r,r.groups.map(g=>g.id));
 editFood(a,'food',{name:'Third name'});assert.equal(await a.sync(true),true);
 assert.equal(await b.sync(true),false);assert.equal(fdata(s,'food')[2],'Third name');assert.equal(fdata(s,'food')[3],'100');
 assert.equal(b.read('db').foodEditReviews.length,1);assert.equal(b.read('q')[0].foodEdit.conflict,true);
});
test('DS-06 resolution: ambiguous committed replacement reply is acknowledged only by exact readback',async()=>{
 const {s,b,id}=await pausedFood(),r=await openReview(b,id);await saveReview(b,r,r.groups.map(g=>g.id));
 s.afterWrite=()=>{s.afterWrite=null;b.c.navigator.onLine=false;throw Object.assign(Error('lost reply'),{kind:'timeout',unknownOutcome:true})};
 assert.equal(await b.sync(true),false);assert.equal(fdata(s,'food')[3],'150');
 const writes=s.writeLog.length,reopened=start(s,b.store,{prefix:'resolved'});
 assert.equal(await reopened.sync(true),true);assert.equal(s.writeLog.length,writes);assert.equal(reopened.read('db').foodEditReviews.length,1);
});
test('DS-06 resolution: missing or duplicate remote row cannot be guessed or acknowledged',async()=>{
 const {s,b,id}=await pausedFood();const row=s.rows.FoodEntries[1];s.rows.FoodEntries.splice(1,1);
 await assert.rejects(openReview(b,id),/missing or duplicated/);s.rows.FoodEntries.push(row,row.slice());
 await assert.rejects(openReview(b,id),/missing or duplicated/);assert.equal(b.read('q').length,1);
});
test('DS-06 resolution: queued successor is included in review and archived, no older intent replays',async()=>{
 const {s,a}=await foodPhones();editFood(a,'food',{grams:155});
 s.afterWrite=()=>{s.afterWrite=null;editFood(a,'food',{grams:180});s.rows.FoodEntries[1][2]='Later Sheet edit'};
 assert.equal(await a.sync(true),false);const jobs=a.read('q');assert.equal(jobs.length,2);
 const r=await openReview(a,jobs[0].opId);assert.equal(r.desired.grams,180);assert.equal(r.jobs.length,2);assert.equal(r.uncertain,true);
 await saveReview(a,r,[]);assert.equal(a.read('q').length,0);
 const history=a.read('db').foodEditReviews[0];assert.equal(history.intents.length,2);assert.equal(history.phone.grams,180);
 assert.equal(fdata(s,'food')[2],'Later Sheet edit');assert.equal(fdata(s,'food')[3],'155');
 assert.equal(await a.sync(true),true);
});
test('DS-06 resolution: legacy unknown preimage permits explicit Keep Sheet only, with both values recoverable',async()=>{
 const {s,a}=await foodPhones();
 a.c.DB.tables.FoodEntries.food={...a.c.DB.tables.FoodEntries.food,grams:120};
 a.c.QUEUE.push({kind:'upsert',tab:'FoodEntries',key:'food',opId:'legacy',tries:0});a.c.TrackerStore.save();
 editFood(a,'food',{grams:155});assert.equal(await a.sync(true),false);
 const r=await openReview(a,'legacy');assert.equal(r.groups.length,0);
 await assert.rejects(saveReview(a,r,['0']),/available choices/);
 await saveReview(a,r,[]);assert.equal(a.read('q').length,0);assert.equal(a.read('db').foodEditReviews[0].phone.grams,155);
 assert.equal(fdata(s,'food')[3],'100');
});

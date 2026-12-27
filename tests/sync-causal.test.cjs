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
const cols={Daily:C,FoodEntries:['id','day','name']};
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
    SHEETS:'fixture/',SHEET_ID:()=>'X',SHEETMETA:Object.fromEntries(Object.entries(cols).map(([t,c])=>[t,{headers:c}])),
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

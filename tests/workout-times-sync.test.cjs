const assert=require('node:assert/strict'), {test}=require('node:test'), fs=require('node:fs'), vm=require('node:vm');
const T=require('../workout-times.js'), S=require('../workout-times-sync.js');
const scope='owner-A/sheet-A', scopeB='owner-B/sheet-B';
const uuid=n=>'10000000-0000-4000-8000-'+String(n).padStart(12,'0');
const session={id:'s123-'+uuid(1),program:'cpb',ts:123};
const timing={start:'2026-12-31T05:00:00.000Z',end:'2026-12-31T06:00:00.000Z',elapsed:3000000};
const row=(s=session)=>[s.id,s.ts,'2026-12-31',1,1,1,'No','slot','Workout','lift','Lift','chest','Set',1,50,8,'No','','','',''];
function fake(){
  const disk=new Map(),sheets=new Map([[scope,{id:null,times:null,log:[['Session ID'],row()]}],[scopeB,{id:null,times:null,log:[['Session ID']]}]]);
  const trace=[];let owner=scope,gen=1,fault='',posts=0,creates=0,n=20,now=1000;
  const P={raw:k=>disk.get(k)??null,store:fields=>{
    if(fault==='checkpoint-quota'&&fields[S.OUT]?.[0]?.attempted!=null)throw Error('quota');
    if(fault==='complete-quota'&&Array.isArray(fields[S.OUT])&&fields[S.OUT].length===0)throw Error('quota');
    for(const [k,v] of Object.entries(fields))disk.set(k,JSON.stringify(v));
  },current:(s,g)=>owner===s&&gen===g,now:()=>now,newTabId:()=>1234,fetch:async(s,path,opt={})=>{
    assert.equal(s,owner,'foreign request');const sh=sheets.get(s);const decoded=decodeURIComponent(path);trace.push([s,decoded,opt.method||'GET',opt.body||'']);
    if(decoded.startsWith('?fields='))return {sheets:[{properties:{sheetId:1,title:'TFC Log'}},...(sh.id===null?[]:[{properties:{sheetId:sh.id,title:T.TAB}}])]};
    if(decoded.includes("'TFC Log'!"))return {values:sh.log};
    if(decoded.startsWith(':batchUpdate')&&JSON.parse(opt.body).requests[0].appendCells){
      posts++;const j=JSON.parse(disk.get(S.OUT))[0],a=JSON.parse(opt.body).requests[0].appendCells;
      assert.equal(j.scope,s);assert.equal(j.dispatchSent,true);assert.equal(a.sheetId,sh.id);
      const values=a.rows.map(r=>r.values.map(v=>v.userEnteredValue.numberValue??v.userEnteredValue.stringValue));
      assert.deepEqual(values,[T.row(j.event)]);
      if(fault!=='fake-200')sh.times.push(...values);
      if(fault==='lost-append')throw Error('lost append');
      if(fault==='switch-after-append')owner=scopeB;
      return {};
    }
    if(decoded.startsWith(':batchUpdate')){
      creates++;const req=JSON.parse(opt.body).requests,props=req[0].addSheet.properties;
      assert.equal(props.title,T.TAB);assert.equal(req[1].updateCells.start.sheetId,props.sheetId);
      assert.deepEqual(req[1].updateCells.rows[0].values.map(x=>x.userEnteredValue.stringValue),[...T.HEAD]);
      assert.equal(sh.id,null);assert.equal(JSON.parse(disk.get(S.CREATE))[s].id,props.sheetId);
      if(fault==='lost-create-not-landed')throw Error('lost create reply, no commit');
      sh.id=props.sheetId;sh.times=[[...T.HEAD]];
      if(fault==='lost-create')throw Error('lost create reply');
      return {};
    }
    if(decoded.includes(T.TAB)){assert.notEqual(sh.id,null);return {values:sh.times};}
    throw Error('unexpected '+path);
  }};
  return {P,trace,sheets,disk,stage:(s=session,t=timing)=>P.store(S.stageRecord(P,scope,s,t,[row(s)],uuid(++n))),
    drain:()=>S.drain(P,scope,gen),pull:()=>S.pull(P,scope,gen),scope:s=>{owner=s},fault:f=>{fault=f},time:v=>{now=v},review:fn=>S.review(P,scope,gen,fn),posts:()=>posts,creates:()=>creates,
    erase:()=>{sheets.get(scope).log=[['Session ID']]},jobs:()=>S.out(P)};
}
test('real adapter sends no write for absent tab read, then exact append after log proof and private atomic tab creation',async()=>{
  const f=fake();
  await f.pull();assert.equal(f.creates(),0);assert.equal(f.posts(),0);
  f.stage();assert.equal(f.jobs().length,1);assert.equal(f.disk.has('tfc-queue'),false);
  await f.drain();assert.equal(f.creates(),1);assert.equal(f.posts(),1);assert.equal(f.jobs().length,0);
  assert.ok(f.trace.findIndex(x=>x[1].includes("'TFC Log'!"))<f.trace.findIndex(x=>x[3].includes('appendCells')));
  const e=S.displayed(f.P,scope,session,[session]);assert.equal(e.elapsed,timing.elapsed);
  assert.equal(S.displayed(f.P,scopeB,session,[session]),null);
});
test('lost append reply and failed readback dequeue retry exact row once; old-client queue untouched',async()=>{
  for(const fault of ['lost-append','complete-quota']){
    const f=fake(),legacy=JSON.stringify([{t:'append',rows:[['old']]}]);f.disk.set('tfc-queue',legacy);
    f.stage();f.fault(fault);await assert.rejects(f.drain());assert.equal(f.posts(),1);assert.equal(f.jobs().length,1);
    assert.equal(f.disk.get('tfc-queue'),legacy);f.fault('');await f.drain();
    assert.equal(f.posts(),1);assert.equal(f.jobs().length,0);assert.equal(f.disk.get('tfc-queue'),legacy);
  }
});
test('fake HTTP 200 without row is not synced; unresolved retry never blindly appends',async()=>{
  const f=fake();f.stage();f.fault('fake-200');await assert.rejects(f.drain());
  assert.equal(f.posts(),1);f.fault('');await assert.rejects(f.drain());assert.equal(f.posts(),1);assert.equal(f.jobs().length,1);
});
test('missed log, failed checkpoint and foreign scope never dispatch; wrong payload not treated as logged',async()=>{
  for(const fault of ['missing','wrong','checkpoint-quota','foreign']){
    const f=fake();f.stage();if(fault==='missing')f.erase();
    if(fault==='wrong')f.sheets.get(scope).log[1][15]=99;
    if(fault==='checkpoint-quota')f.fault(fault);
    if(fault==='foreign')f.scope(scopeB);
    await assert.rejects(f.drain());assert.equal(f.posts(),0);assert.equal(f.creates(),0);assert.equal(f.jobs().length,1);
  }
});
test('lost tab create is never repeated; confirmed tab plus never-dispatched marker recovers one append',async()=>{
  const f=fake();f.stage();f.fault('lost-create');await assert.rejects(f.drain());
  assert.equal(f.creates(),1);assert.equal(f.posts(),0);
  f.fault('');await f.drain();assert.equal(f.creates(),1);assert.equal(f.posts(),1);
  assert.equal(f.jobs().length,0);
});
test('wrong same-title header or unexpected tab replacement cannot write',async()=>{
  const f=fake(),sh=f.sheets.get(scope);sh.id=4;sh.times=[['wrong header']];f.stage();
  await assert.rejects(f.drain());assert.equal(f.creates(),0);assert.equal(f.posts(),0);
  sh.times=[T.HEAD];await f.drain();
  sh.id=5;await assert.rejects(f.pull());assert.equal(f.posts(),1);
});
test('Undo drops only never-sent suffix; synced Undo creates a private tombstone after proven removed root',async()=>{
  const f=fake();f.stage();
  f.P.store(S.stageDelete(f.P,scope,[session],()=>uuid(5)));
  assert.equal(f.jobs().length,0);assert.equal(f.posts(),0);
  f.stage();await f.drain();
  f.P.store(S.stageDelete(f.P,scope,[session],()=>uuid(6)));
  assert.equal(f.jobs()[0].event.state,'tombstone');await assert.rejects(f.drain());
  assert.equal(f.posts(),1);f.erase();await f.drain();
  assert.equal(f.posts(),2);assert.equal(S.displayed(f.P,scope,session,[session]),null);
  assert.equal(f.sheets.get(scope).times.length,3,'old timing retained in private ledger');
  const old={...session,id:session.id+'~z'};assert.equal(S.displayed(f.P,scope,old,[old]),null);
});
test('Undo of attempted/lost reply retains predecessor then tombstones in correct order',async()=>{
  const f=fake();f.stage();f.fault('lost-append');await assert.rejects(f.drain());
  f.P.store(S.stageDelete(f.P,scope,[session],()=>uuid(7)));assert.equal(f.jobs().length,2);
  f.erase();f.fault('');await f.drain();assert.equal(f.posts(),2);assert.equal(f.jobs().length,0);
});
test('cross-device read-only pull joins exact corrected root, never same-date unrelated session',async()=>{
  const f=fake();f.stage();await f.drain();
  f.disk.delete(S.CACHE);await f.pull();
  const corrected={...session,id:session.id+'~a'};assert.equal(S.displayed(f.P,scope,corrected,[corrected]).elapsed,timing.elapsed);
  const wrong={...session,id:'different'};assert.equal(S.displayed(f.P,scope,wrong,[wrong]),null);
  assert.equal(f.posts(),1);assert.equal(f.creates(),1);
});
test('same-scope account epoch change after append leaves original job and cannot touch foreign Sheet',async()=>{
  const f=fake();f.stage();f.fault('switch-after-append');await assert.rejects(f.drain());
  assert.equal(f.posts(),1);assert.equal(f.jobs().length,1);assert.ok(f.trace.every(x=>x[0]===scope));assert.equal(f.sheets.get(scopeB).id,null);
});
test('older app workout roots permit UUID suffix, existing merge/packing and correction logic preserve IDs',()=>{
  const old=vm.createContext({window:{}});vm.runInContext(fs.readFileSync('sync-merge.js','utf8'),old);
  const M=old.window.FitcoMerge;const version=M.version(session.id,1000);
  assert.equal(M.root(version),session.id);assert.equal(M.latest([session,{...session,id:version}]).list[0].id,version);
  vm.runInContext(fs.readFileSync('older.js','utf8'),old);
  const oldPack=old.window.FitOlder;
  const workouts=[{...session,sets:[{ex:'lift',k:'m',i:0,w:50,r:8}]}];
  const unpacked=oldPack.unpackWorkouts(oldPack.packWorkouts(workouts));assert.equal(unpacked[0].id,session.id);
});

test('explicit post-settle review resends one identical operation only; stale Yes does not send',async()=>{
  const f=fake();f.stage();f.fault('fake-200');await assert.rejects(f.drain());
  assert.equal(f.posts(),1);await assert.rejects(f.review(()=>true));assert.equal(f.posts(),1);
  f.time(300000);f.fault('');assert.equal(await f.review(()=>false),false);assert.equal(f.posts(),1);
  assert.equal(await f.review(()=>true),true);assert.equal(f.posts(),2);assert.equal(f.jobs().length,0);
  const stale=fake();stale.stage();stale.fault('fake-200');await assert.rejects(stale.drain());
  stale.time(300000);stale.fault('');assert.equal(await stale.review(()=>{stale.scope(scopeB);return true}),false);assert.equal(stale.posts(),1);
});
test('offline correction updates exact log proof but keeps immutable timing operation and original root',async()=>{
  const f=fake();f.stage();const event=f.jobs()[0].event;
  const corrected={...session,id:session.id+'~z'};
  f.P.store(S.stageCorrection(f.P,scope,[session],[corrected],s=>[row(s)]));
  assert.deepEqual(f.jobs()[0].event,event);assert.equal(f.jobs()[0].logRows[0][0],corrected.id);
  f.sheets.get(scope).log=[['Session ID'],row(corrected)];await f.drain();
  assert.equal(f.posts(),1);assert.equal(S.displayed(f.P,scope,corrected,[corrected]).elapsed,timing.elapsed);
});
test('explicit same-root redo coalesces unattempted tombstone and keeps original UTC start/anchor',async()=>{
  const f=fake();f.stage();await f.drain();
  f.P.store(S.stageDelete(f.P,scope,[session],()=>uuid(199)));
  const redo={...session,id:session.id+'~redo'},extended={...timing,end:'2026-12-31T07:00:00.000Z',elapsed:3500000};
  f.P.store(S.stageRecord(f.P,scope,redo,extended,[row(redo)],uuid(200),true));
  assert.equal(f.jobs().length,1);assert.equal(f.jobs()[0].event.rev,2);
  f.sheets.get(scope).log=[['Session ID'],row(redo)];await f.drain();
  assert.equal(S.displayed(f.P,scope,redo,[redo]).elapsed,3500000);
  assert.equal(f.sheets.get(scope).times.length,3);
});
test('redo after verified tombstone keeps original root, parent, revision and observed time',async()=>{
  const f=fake();f.stage();await f.drain();f.P.store(S.stageDelete(f.P,scope,[session],()=>uuid(200)));f.erase();await f.drain();
  const redo={...session,id:session.id+'~redo'};
  assert.throws(()=>S.stageRecord(f.P,scope,redo,timing,[row(redo)],uuid(202)),/explicit/);
  f.P.store(S.stageRecord(f.P,scope,redo,timing,[row(redo)],uuid(202),true));
  assert.equal(f.jobs()[0].event.rev,3);assert.equal(f.jobs()[0].event.parent,uuid(200));
  f.sheets.get(scope).log=[['Session ID'],row(redo)];await f.drain();
  assert.equal(S.displayed(f.P,scope,redo,[redo]).elapsed,timing.elapsed);
});
test('import retains only unchanged proven timed identity, blocks collision and queues reviewed removed root tombstone',async()=>{
  const f=fake();f.stage();assert.throws(()=>S.stageImport(f.P,scope,[session],[],s=>[row(s)],()=>uuid(3)),/queued/);
  await f.drain();assert.deepEqual(S.stageImport(f.P,scope,[session],[{...session}],s=>[row(s)],()=>uuid(3)),{});
  assert.throws(()=>S.stageImport(f.P,scope,[session],[{...session,ts:99}],s=>[row(s)],()=>uuid(3)),/collides/);
  f.P.store(S.stageImport(f.P,scope,[session],[],s=>[row(s)],()=>uuid(3)));
  assert.equal(f.jobs()[0].event.state,'tombstone');f.erase();await f.drain();assert.equal(f.posts(),2);
});
test('actual Finish stages strong stable root, original workout and timing outbox atomically; failed transaction keeps both unsaved',async()=>{
  const f=fake(),at=Date.parse(timing.start),now=at+60000,slot='slot',w={FitcoWorkoutTimes:T,FitcoTimesSync:S,FitcoFlags:{on:()=>true},crypto:{randomUUID:(()=>{let n=99;return ()=>uuid(++n)})()},performance:{now:()=>mono}};
  let mono=10;
  vm.runInNewContext(fs.readFileSync('workout-clock.js','utf8'),{window:w});
  const C=w.FitcoWorkoutClock,started=C.start({saved:{}},slot,'2026-12-31',at);mono=60010;
  const mergeWindow={};vm.runInNewContext(fs.readFileSync('sync-merge.js','utf8'),{window:mergeWindow});
  const src=fs.readFileSync('fitness.html','utf8'),b={window:w,Date:{now:()=>now},
    fitDates:{browsing:()=>false},collect:()=>({sets:[{k:'m',ex:'a'}],errs:[]}),saving:false,workoutAccess:()=>true,$:()=>({}),
    PG:[{key:'day',label:'Day',name:'Day'}],view:0,clone:x=>x,state:{},notes:{},dayExercises:()=>[],today:()=> '2026-12-31',PROGS:{active:'cpb'},
    isEasy:()=>false,advance:()=>({}),progress:()=>({}),effortText:()=>'',weekStop:()=>null,easyHalf:()=>false,prTimeline:()=>({best:{}}),
    mySessions:()=>[],clockAllowed:()=>true,clockScope:()=>scope,clockBook:()=>({[scope]:started}),clockRead:(b,k)=>b[k],clockTarget:()=>slot,
    clockDay:()=> '2026-12-31',clock:C,orderLifts:()=>[],e1:()=>0,sessions:[],draft:{},dkey:()=> 'day',
    addOperation:(q,op)=>[...q,op],queue:[],FitcoMerge:mergeWindow.FitcoMerge,modelOf:()=>'',sessionRows:s=>[row(s)],CLOCK_KEY:'clock',
    clearTimeout(){},draftTimer:0,noteTimer:0,draftDirty:true,noteDirty:true,rest:null,updateCount(){},notifyWorkout(){},renderAll(){},scrollTo(){},flush(){},
    timingEnabled:()=>true,timingPort:()=>f.P,storeGroup:fields=>{if(b.fail)throw Error('quota');f.P.store(fields)},fail:true};
  vm.createContext(b);vm.runInContext(src.slice(src.indexOf('function timingFinish('),src.indexOf('function clockSaved(')).split('// Called only')[0],b);
  vm.runInContext(src.slice(src.indexOf('function commitWork('),src.indexOf('function safeRemote()')),b);
  vm.runInContext(src.slice(src.indexOf('async function save('),src.indexOf('async function undo(')),b);
  await b.save();assert.equal(f.jobs().length,0);assert.equal(b.queue.length,0);assert.equal(b.sessions.length,0);
  b.fail=false;b.state={dayIdx:0};b.advance=()=>({dayIdx:0});await b.save();
  assert.equal(b.sessions.length,1);assert.equal(f.jobs().length,1);assert.equal(b.queue.length,2);
  const saved=b.sessions[0],event=f.jobs()[0].event;
  assert.ok(saved.id.startsWith('s'+now+'-'));assert.equal(event.root,saved.id);assert.equal(event.logTs,now);assert.equal(event.elapsed,60000);
  assert.equal(JSON.parse(f.disk.get('tfc-queue'))[0].rows[0][0],saved.id);assert.equal(JSON.parse(f.disk.get('clock'))[scope].saved[saved.id],60000);
  assert.ok(b.queue.every(j=>['append','write'].includes(j.t)),'old flush sees only supported operations');
});
test('T2 flag independent, OFF for ordinary and admin accounts, emergency pause and T1 required',()=>{
  const x={window:{}};vm.runInNewContext(fs.readFileSync('features.js','utf8'),x);
  const f=x.window.FITCO_FEATURES.find(f=>f.key==='workoutTimesSync');assert.equal(f.def,false);assert.equal(f.adminDefault,false);
  const flags=fs.readFileSync('flags.js','utf8');
  assert.ok(flags.match(/const canPause = new Set\(`([^`]+)`/)[1].split(/\s+/).includes('workoutTimesSync'));
  assert.match(flags,/workoutTimesSync:'workoutClock'/);
});

test('a reviewed resend is consumed permanently: second 210s review cannot dispatch, exact late readback still recovers',async()=>{
  const f=fake();f.stage();f.fault('fake-200');await assert.rejects(f.drain());
  f.time(300000);let asks=0;
  await assert.rejects(f.review(()=>{asks++;return true}));assert.equal(asks,1);
  assert.equal(f.posts(),2);assert.equal(f.jobs()[0].reviewed.consumed,true);
  f.time(600000);let denied;
  try{await f.review(()=>{asks++;return true})}catch(e){denied=e}
  assert.equal(asks,1,'no second confirmation');assert.equal(f.posts(),2,'no second reviewed dispatch');
  assert.match(denied?.message||'',/already been used/);
  // The original/one reviewed attempt can arrive late. Readback still clears
  // the exact operation without asking or dispatching again.
  f.sheets.get(scope).times.push(T.row(f.jobs()[0].event));f.fault('');
  await f.drain();assert.equal(f.posts(),2);assert.equal(f.jobs().length,0);
});
test('whole used-tab read rejects schema extension beyond Z instead of appending into a custom tab',async()=>{
  const f=fake(),sh=f.sheets.get(scope);sh.id=999;const extra=[...T.HEAD];while(extra.length<30)extra.push('');extra.push('foreign column');sh.times=[extra];
  f.stage();await assert.rejects(f.drain());assert.equal(f.posts(),0);
  assert.ok(f.trace.some(x=>x[1].startsWith("/values/'TFC Workout Times'?")),f.trace);
});

test('unknown tab creation that never landed cannot silently create a second tab',async()=>{
  const f=fake();f.stage();f.fault('lost-create-not-landed');await assert.rejects(f.drain());
  assert.equal(f.creates(),1);assert.equal(f.posts(),0);assert.equal(f.sheets.get(scope).id,null);
  f.fault('');await assert.rejects(f.drain(),/creation outcome unknown/);
  assert.equal(f.creates(),1);assert.equal(f.posts(),0);assert.ok(JSON.parse(f.disk.get(S.CREATE))[scope]);
});
test('actual gfetch timing preflight refuses stale same-email Sheet, view epoch and legacy queue after auth await',async()=>{
  const src=fs.readFileSync('fitness.html','utf8'),a=src.indexOf('async function gfetch('),b=src.indexOf('const enc=encodeURIComponent;',a);
  for(const scenario of ['scope','generation','queue']){
    let release,called=0,current=scope,epoch=4;
    const ctx={sheetId:()=> 'SHEET',syncCfg:{url:'sheet'},FA:{token:()=> 'test-token'},safeRemote(){},window:{FitcoGuard:{check:()=>new Promise(r=>{release=r})}},
      clockScope:()=>current,clockEpoch:epoch,queue:[],navigator:{connection:null},AbortController,setTimeout,clearTimeout,
      fetch:async()=>{called++;return {ok:true,json:async()=>({fake:true})}},API:'fake://'};
    vm.createContext(ctx);vm.runInContext(src.slice(a,b),ctx);
    const pending=ctx.gfetch('/timing',{method:'POST'},{scope,generation:epoch});
    if(scenario==='scope')current='owner-A/sheet-other';
    if(scenario==='generation')ctx.clockEpoch++;
    if(scenario==='queue')ctx.queue.push({t:'append'});
    release();await assert.rejects(pending,e=>e.code==='paused'&&e.notDispatched===true);
    assert.equal(called,0,scenario);
  }
});
test('enabled fresh-client deletion fails closed until full ledger pull, then exact tombstone hides absent/restored log',async()=>{
  const f=fake();f.stage();await f.drain();f.disk.delete(S.CACHE);
  assert.throws(()=>S.stageDelete(f.P,scope,[session],()=>uuid(50),true),/Check Sync/);
  assert.equal(f.jobs().length,0);assert.equal(f.posts(),1);
  await f.pull();assert.equal(S.displayed(f.P,scope,session,[session]).elapsed,timing.elapsed);
  f.P.store(S.stageDelete(f.P,scope,[session],()=>uuid(50),true));f.erase();await f.drain();
  assert.equal(S.displayed(f.P,scope,session,[]),null);
  assert.equal(S.displayed(f.P,scope,session,[session]),null,'even stale log restoration cannot resurrect tombstoned duration');
});
test('own never-dispatched first timing can be undone offline before initial pull; old OFF deletion unchanged',()=>{
  const f=fake();f.stage();
  f.P.store(S.stageDelete(f.P,scope,[session],()=>uuid(50),true));
  assert.equal(f.jobs().length,0);assert.equal(f.posts(),0);assert.equal(f.creates(),0);
  assert.deepEqual(S.stageDelete(f.P,scope,[session],()=>uuid(51),false),{});
  assert.throws(()=>S.stageDelete(f.P,'',[session],()=>uuid(52),true),/Reconnect/);
});
test('verified absent timing tab provides local proof, no Sheet writes; later genuine tab can be adopted',async()=>{
  const f=fake();const proof=await S.prove(f.P,scope,1);
  assert.deepEqual(proof,{scope,cache:{tabId:null,heads:[],conflicts:[],duplicates:[]}});
  assert.equal(f.disk.has(S.CACHE),false,'proof read itself is nonmutating');
  assert.throws(()=>S.stageImport(f.P,scope,[session],[],s=>[row(s)],()=>uuid(60),null,true),/Verify your current/);
  assert.throws(()=>S.stageImport(f.P,scope,[session],[],s=>[row(s)],()=>uuid(60),{...proof,scope:scopeB},true),/Verify your current/);
  f.P.store(S.stageImport(f.P,scope,[session],[session],s=>[row(s)],()=>uuid(60),proof,true));
  assert.equal(JSON.parse(f.disk.get(S.CACHE))[scope].tabId,null);assert.equal(f.creates(),0);assert.equal(f.posts(),0);
  assert.deepEqual(S.stageDelete(f.P,scope,[session],()=>uuid(61),true),{});
  const remote=f.sheets.get(scope);remote.id=99;
  const event=T.newEvent({root:session.id,program:session.program,logTs:session.ts,version:session.id},uuid(62),null,timing);
  remote.times=[T.HEAD,T.row(event)];await f.pull();
  assert.equal(JSON.parse(f.disk.get(S.CACHE))[scope].tabId,99);
  assert.equal(S.displayed(f.P,scope,session,[session]).elapsed,timing.elapsed);
});
test('enabled import fresh proof sees remote timing even if stale or absent local cache; conflicting root rejected',async()=>{
  const f=fake();await f.pull(); // cached absence, then another phone creates valid tab
  const remote=f.sheets.get(scope);remote.id=19;const e=T.newEvent({root:session.id,program:session.program,logTs:session.ts,version:session.id},uuid(49),null,timing);
  remote.times=[T.HEAD,T.row(e)];
  const fresh=await S.prove(f.P,scope,1);
  assert.equal(fresh.cache.heads.length,1);
  assert.throws(()=>S.stageImport(f.P,scope,[],[session],s=>[row(s)],()=>uuid(72),fresh,true),/collides/);
  assert.equal(JSON.parse(f.disk.get(S.CACHE))[scope].tabId,null,'rejected import does not overwrite previous cache');
  assert.equal(f.posts(),0);
});
test('actual enabled import confirmation refuses delayed proof when revision, account, epoch, modal, flag, draft or request changes',async()=>{
  const src=fs.readFileSync('fitness.html','utf8'),a=src.indexOf('let timingImportFlight=null;'),b=src.indexOf('function timingBusy()',a);
  for(const change of ['revision','scope','epoch','modal','flag','draft','request','valid']){
    const d={program:{days:[]}},origin={},proof={scope,cache:{tabId:null,heads:[],conflicts:[],duplicates:[]}};
    let release,called=0,current=scope,enabled=true,ready=true;
    const c={window:{FitcoTimesSync:{prove:()=>new Promise(r=>{release=r})}},navigator:{onLine:true},signedIn:()=>true,
      timingEnabled:()=>enabled,clockScope:()=>current,clockEpoch:4,revision:'before',modal:origin,importData:d,
      timingPort:()=>({current:()=>true}),importReady:()=>ready,importWait(){},warn(){},applyImport:(data,p)=>{called++;assert.equal(data,d);assert.equal(p.scope,scope);assert.equal(p.rev,'before');assert.equal(p.proof,proof)}};
    vm.createContext(c);vm.runInContext(src.slice(a,b),c);
    const result=c.timingCheckedImport(d);
    if(change==='revision')c.revision='changed';
    if(change==='scope')current=scopeB;
    if(change==='epoch')c.clockEpoch++;
    if(change==='modal')c.modal={};
    if(change==='flag')enabled=false;
    if(change==='draft')ready=false;
    if(change==='request')c.importData={};
    release(proof);await result;assert.equal(called,change==='valid'?1:0,change);
  }
});
test('actual Save extra time commits clock and sidecar before exactly one guarded flush; canceled/failed/OFF do not flush',()=>{
  const src=fs.readFileSync('fitness.html','utf8'),clockSrc=fs.readFileSync('workout-clock.js','utf8');
  const w={};vm.runInNewContext(clockSrc,{window:w});
  const C=w.FitcoWorkoutClock,scope='owner/sheet',id='s123',target='session:'+id,day='2026-12-31',now=2000;
  const old=C.start({saved:{[id]:500}},target,day,1000,500);
  for(const scenario of ['success','failed','OFF','cancel']){
    let committed=null,flushed=0;
    const b={clockAllowed:()=>true,saving:false,clockBook:()=>({[scope]:old}),clockScope:()=>scope,
      clockRead:(o,k)=>o[k],clockDay:()=>day,Date:{now:()=>now},clock:C,mySessions:()=>[{id,ts:now}],
      FitcoMerge:{root:x=>x.split('~')[0]},ymd:()=>day,clockEpoch:0,window:{},CLOCK_KEY:'clock',
      timingExtraFields:()=>scenario==='OFF'?{}:{'tfc-workout-times-outbox-v1':[{synthetic:'exact job'}]},
      storeGroup:fields=>{if(scenario==='failed')throw Error('quota');committed=fields},
      flush:()=>{flushed++;assert.ok(committed,'flush follows atomic local commit');assert.deepEqual(Object.keys(committed).sort(),['clock','tfc-workout-times-outbox-v1']);assert.equal(committed.clock[scope].saved[id],1500)},
      tab:'history',renderSessions(){},paintWorkoutClock(){},showCompleted(){},document:{querySelectorAll:()=>[]}};
    vm.createContext(b);
    vm.runInContext(src.slice(src.indexOf('function clockWrite('),src.indexOf('function clockSavedPanel(')),b);
    vm.runInContext(src.slice(src.indexOf('function workoutClockAction('),src.indexOf('function latestSession(')),b);
    b.workoutClockAction({dataset:{clockSession:id},hasAttribute:k=>scenario==='cancel'&&k==='data-clock-cancel'},true);
    assert.equal(flushed,scenario==='success'?1:0,scenario);
    if(scenario==='failed')assert.equal(committed,null);else assert.ok(committed);
    if(scenario==='cancel')assert.equal(committed.clock[scope].saved[id],500);
  }
});

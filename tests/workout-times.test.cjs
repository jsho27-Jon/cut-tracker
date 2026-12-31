const assert=require('node:assert/strict'), {test}=require('node:test'), fs=require('node:fs'), vm=require('node:vm');
const T=require('../workout-times.js');
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const a={root:'s123',program:'cpb',logTs:123,version:'s123'};
const timing={start:'2026-12-31T05:59:00.000Z',end:'2026-12-31T06:01:00.000Z',elapsed:60000};
const e=T.newEvent(a,uuid(1),null,timing), dead=T.newEvent(a,uuid(2),e,null);
const project=(...events)=>T.project([T.HEAD,...events.map(T.row)]);
const sample=(wall,mono,epoch='epoch1')=>({wall,mono,epoch});
const at=Date.parse(timing.start);
test('canonical ledger records and trailing-blank tombstones round-trip; no formulas, loose numbers or extra fields',()=>{
  assert.deepEqual(T.parse(T.row(e)),e);assert.deepEqual(T.parse(T.row(dead).slice(0,8)),dead);
  for(const [i,v] of [[0,'=foo'],[1,''],[2,'123'],[3,'unrelated'],[4,0],[5,'not-uuid'],[6,uuid(0)],[7,'other'],[8,'2026-02-30T00:00:00.000Z'],[9,'2026-12-31T05:58:00.000Z'],[10,120001],[10,'60000']]){
    const r=T.row(e);r[i]=v;assert.equal(T.parse(r),null,String(i));
  }
  assert.equal(T.parse([...T.row(e),'unexpected']),null);
  assert.equal(T.project([['wrong header']]).ok,false);
});
test('duplicate physical rows project one logical head but remain a review anomaly',()=>{
  const p=project(e,e);assert.equal(p.heads.get(a.root).elapsed,60000);assert.ok(p.duplicates.has(a.root));
  assert.equal(T.inspect({event:e,scope:'A',attempted:10},p,'A',true),'review-conflict');
});
test('same operation with different payload, sibling forks, missing parent and anchor changes quarantine',()=>{
  const changed={...e,elapsed:1};
  assert.ok(project(e,changed).conflicts.has(a.root));
  const sibling=T.newEvent(a,uuid(3),e,{...timing,end:'2026-12-31T06:02:00.000Z',elapsed:120000});
  const sibling2={...sibling,op:uuid(4)};
  for(const p of [project(e,sibling,sibling2),project(sibling),project(e,{...sibling,program:'foreign'}),project(e,{...sibling,parent:uuid(9)})]){
    assert.ok(p.conflicts.has(a.root));assert.equal(p.heads.has(a.root),false);
  }
});
test('tombstone hides a timed workout, even when original event arrives late',()=>{
  const live={id:a.root,program:a.program,ts:a.logTs};
  assert.equal(T.visible(project(e),live,[live]).elapsed,60000);
  assert.equal(T.visible(project(dead,e,e),live,[live]),null);
  assert.equal(T.visible(project(e),live,[]),null);
  assert.equal(T.visible(project(e),live,[live,{...live}]),null);
  const corrected={...live,id:'s123~z'};assert.equal(T.visible(project(e),corrected,[corrected]).elapsed,60000);
  const collision={...live,ts:456};assert.equal(T.visible(project(e),collision,[collision]),null);
});
test('only explicit first recording can begin chain and continuations cannot shorten or change start',()=>{
  assert.equal(T.newEvent(a,uuid(1),null,null),null);
  assert.equal(T.newEvent(a,uuid(2),e,{...timing,elapsed:1}),null);
  assert.equal(T.newEvent({...a,program:'x'},uuid(2),e,timing),null);
  assert.equal(T.newEvent(a,uuid(2),dead,null),null);
});
test('lost reply performs readback before resend; exact duplicate, wrong scope, dependency, stale parent fail closed',()=>{
  const job={scope:'ownerA/sheetA',event:e};
  const empty=project();
  assert.equal(T.inspect(job,empty,'ownerB/sheetB',true),'scope-or-job');
  assert.equal(T.inspect(job,empty,job.scope,false),'waiting-log');
  assert.equal(T.inspect(job,empty,job.scope,true),'checkpoint-before-send');
  const tried=T.checkpoint(job,0);assert.equal(T.checkpoint(tried,10),null);
  assert.equal(T.inspect(tried,empty,job.scope,true),'review-ambiguous');
  assert.equal(T.inspect(tried,project(e),job.scope,true),'readback-confirmed');
  assert.equal(T.inspect(tried,project({...e,elapsed:1}),job.scope,true),'review-conflict');
  assert.equal(T.inspect({scope:job.scope,event:dead},empty,job.scope,true),'review-parent');
});
test('observed pause and resume use actual active time, not wall span; cross midnight',()=>{
  const o=T.begin('slot',sample(at,1));
  const paused=T.pause(o,'slot',sample(at+60000,60001));
  const resumed=T.resume(paused,'slot',sample(at+180000,1,'new-document'));
  const snap=T.snapshot(resumed,'slot',sample(at+270000,90001,'new-document'));
  assert.equal(snap.elapsed,150000);assert.equal(snap.start,timing.start);
  assert.equal(snap.end,new Date(at+270000).toISOString());
});
test('no fabricated endpoints after running reload, backward clock, time jump or legacy state',()=>{
  const o=T.begin('slot',sample(at,1));
  for(const s of [sample(at+1000,1001,'other'),sample(at-1,2),sample(at+50000,101),sample(at+1000,0)])
    assert.equal(T.snapshot(o,'slot',s),null);
  assert.equal(T.snapshot(null,'slot',sample(at,1)),null);
});

const src=fs.readFileSync('fitness.html','utf8');
const clockSrc=fs.readFileSync('workout-clock.js','utf8');
function context(enable){
  const clockWindow={FitcoWorkoutTimes:T,FitcoFlags:{on:k=>enable&&k==='workoutTimesSync'},crypto:{randomUUID:()=>uuid(8)}};
  let now=at,mono=1;
  clockWindow.performance={now:()=>mono};
  const c=vm.createContext({window:clockWindow});vm.runInContext(clockSrc,c);
  return {C:clockWindow.FitcoWorkoutClock,time:(n,m)=>{now=n;mono=m},Date:{now:()=>now}};
}
test('runtime first valid set stores measured state alongside draft, never before successful journal',()=>{
  const {C,time,Date}=context(true),draft={d:{x:{m0:{r:'8',w:'100'}}}},writes=[];
  let fail=true;
  const b={dd:()=>draft.d,draft,clock:C,clockAutoAllowed:()=>true,saving:false,tab:'workout',fitDates:{browsing:()=>false},
    targetW:()=>null,clockScope:()=> 'owner:sheet',clockTarget:()=> 'slot',clockDay:()=> '2026-12-30',Date,
    clockBook:()=>b.book,book:{'owner:sheet':{run:null,saved:{}},other:{run:null,saved:{unrelated:10}}},
    clockRead:(book,scope)=>book[scope],CLOCK_KEY:'clock',storeGroup:f=>{if(fail)throw Error('quota');writes.push(f);b.book=f.clock},
    draftTimer:0,draftDirty:true,clearTimeout(){},paintWorkoutClock(){},saveDraft:()=>true};
  vm.createContext(b);vm.runInContext(src.slice(src.indexOf('function persistExplicitSet('),src.indexOf('function clockSaved(')),b);
  const commit=()=>b.persistExplicitSet({id:'x'},'m',0,()=>{});
  assert.equal(commit(),false);assert.equal(writes.length,0);assert.equal(b.book['owner:sheet'].run,null);
  fail=false;assert.equal(commit(),true);assert.equal(writes.length,1);
  const saved=b.book['owner:sheet'];assert.equal(saved.observationV2.active.start,at);assert.equal(b.book.other.saved.unrelated,10);
  time(at+60000,60001);
  const done=C.finish(saved,'slot',at+60000,'s123');assert.equal(done.observationV2.saved.s123.elapsed,60000);
  assert.equal(saved.observationV2.saved.s123,undefined);
});
test('runtime capture never changes an OFF account, old duration-only resume stays unobserved',()=>{
  const off=context(false), start=off.C.start({saved:{}},'slot','2026-12-31',at);
  assert.equal(start.observationV2,undefined);
  assert.equal(off.C.finish(start,'slot',at+1,'s').observationV2,undefined);
  const on=context(true), legacy=on.C.start({saved:{s:100}},'session:s','2026-12-31',at,100);
  on.time(at+1000,1001);const done=on.C.finish(legacy,'session:s',at+1000,'s');
  assert.equal(done.observationV2.saved.s,undefined);assert.equal(done.saved.s,1100);
});
test('runtime Undo removes only the captured record and does not carry endpoints into unrelated redo',()=>{
  const {C,time}=context(true);
  const start=C.start({saved:{}},'slot','2026-12-31',at);time(at+1000,1001);
  const done=C.finish(start,'slot',at+1000,'s');assert.ok(done.observationV2.saved.s);
  const undone=C.undo(done,'s','slot',at+2000);assert.equal(undone.observationV2.saved.s,undefined);
  const redo=C.finish(undone,'slot',at+3000,'other');assert.equal(redo.observationV2.saved.other,undefined);assert.equal(redo.saved.other,1000);
});
function fakePort(){
  let pending={scope:'ownerA/sheetA',event:e}, scope=pending.scope, ledger=[T.HEAD], sent=0, fail='', step=0;
  const port={
    current:j=>scope===j.scope&&pending&&JSON.stringify(pending)===JSON.stringify(j),
    now:()=>123,
    read:async()=>{if(fail==='scope-read')scope='B';return T.project(ledger)},
    logProof:async()=>{if(fail==='scope-proof')scope='B';return fail!=='no-proof'},
    checkpoint:async(old,next)=>{assert.ok(port.current(old));if(fail==='quota')throw Error('quota');pending=next;if(fail==='scope-checkpoint')scope='B';},
    append:async(r,attempted)=>{assert.ok(port.current(attempted));sent++;if(fail!=='fake-200')ledger.push(r);if(fail==='lost-reply')throw Error('reply lost');if(fail==='scope-append')scope='B';},
    complete:async(j,p)=>{assert.ok(port.current(j));assert.ok(p.ops.has(j.event.op));if(fail==='dequeue-quota')throw Error('quota');pending=null}
  };
  return {port,run:()=>T.drainOne(pending,port),setFail:f=>{fail=f},pending:()=>pending,count:()=>sent,ledger:()=>ledger};
}
test('orchestration lost append reply and failed dequeue recover exact operation without a second append',async()=>{
  for(const fault of ['lost-reply','dequeue-quota']){
    const f=fakePort();f.setFail(fault);await assert.rejects(f.run());
    assert.equal(f.count(),1);assert.equal(f.pending().attempted,123);assert.equal(f.ledger().length,2);
    f.setFail('');assert.deepEqual(await f.run(),{status:'confirmed'});
    assert.equal(f.count(),1);assert.equal(f.pending(),null);
  }
});
test('orchestration quota, absent log dependency, and account changes before dispatch never write',async()=>{
  for(const fault of ['quota','no-proof','scope-read','scope-proof','scope-checkpoint']){
    const f=fakePort();f.setFail(fault);
    if(fault==='quota')await assert.rejects(f.run());
    else await f.run();
    assert.equal(f.count(),0,fault);assert.ok(f.pending());
  }
});
test('orchestration HTTP 200 absent row is not completion and ambiguity does not automatically replay',async()=>{
  const f=fakePort();f.setFail('fake-200');assert.equal((await f.run()).status,'review-ambiguous');
  assert.equal(f.count(),1);f.setFail('');assert.equal((await f.run()).status,'review-ambiguous');
  assert.equal(f.count(),1);assert.ok(f.pending());
});
test('orchestration scope switch after remote append never acknowledges the foreign callback',async()=>{
  const f=fakePort();f.setFail('scope-append');assert.equal((await f.run()).status,'scope-changed');
  assert.equal(f.count(),1);assert.ok(f.pending());assert.equal(f.ledger().length,2);
});
test('actual Finish persists measured UTC endpoints in same commit as log rows and T1 duration',async()=>{
  const {C,time,Date}=context(true),day='2026-12-31';
  const started=C.start({saved:{}},'slot',day,at);
  time(at+60000,60001);
  const mergeWindow={};vm.runInNewContext(fs.readFileSync('sync-merge.js','utf8'),{window:mergeWindow});
  const b={writes:[],failed:true,window:{},Date,fitDates:{browsing:()=>false},collect:()=>({sets:[{k:'m',ex:'a'}],errs:[]}),
    saving:false,workoutAccess:()=>true,$:()=>({}),PG:[{key:'day',label:'Day',name:'Day'}],view:0,clone:x=>x,
    state:{},notes:{},dayExercises:()=>[],today:()=>day,PROGS:{active:'cpb'},isEasy:()=>false,advance:()=>({}),progress:()=>({}),
    effortText:()=>'',weekStop:()=>null,easyHalf:()=>false,prTimeline:()=>({best:{}}),mySessions:()=>[],
    clockAllowed:()=>true,clockScope:()=> 'account-sheet',clockBook:()=>({'account-sheet':started}),clockRead:(b,k)=>b[k],
    clockTarget:()=> 'slot',clockDay:()=>day,clock:C,orderLifts:()=>[],e1:()=>0,sessions:[],draft:{},dkey:()=> 'day',
    addOperation:(_q,op)=>[op],queue:[],FitcoMerge:mergeWindow.FitcoMerge,modelOf:()=>'',sessionRows:s=>[['synthetic',s.id]],
    commitWork:(...args)=>{if(b.failed)throw Error('quota');b.writes.push(args)},CLOCK_KEY:'clock',clearTimeout(){},draftTimer:0,
    noteTimer:0,draftDirty:true,noteDirty:true,rest:null,updateCount(){},notifyWorkout(){},renderAll(){},scrollTo(){},flush(){}};
  vm.createContext(b);vm.runInContext(src.slice(src.indexOf('async function save('),src.indexOf('async function undo(')),b);
  await b.save();assert.equal(b.writes.length,0);assert.equal(b.sessions.length,0);
  b.failed=false;b.state={dayIdx:0};b.advance=()=>({dayIdx:0});await b.save();
  const [fields,,,jobs]=b.writes[0],id='s'+(at+60000),captured=fields.clock['account-sheet'].observationV2.saved[id];
  assert.equal(captured.elapsed,60000);assert.equal(captured.start,at);assert.equal(captured.end,at+60000);
  assert.equal(fields.clock['account-sheet'].saved[id],60000);assert.equal(fields['cpb-sessions'][0].id,id);
  assert.deepEqual(jobs[0].rows,[['synthetic',id]]);
});

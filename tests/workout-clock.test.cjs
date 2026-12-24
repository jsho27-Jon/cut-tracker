const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {test} = require('node:test');
const src = fs.readFileSync('fitness.html','utf8');
const sandbox = {window:{}};
vm.runInNewContext(fs.readFileSync('workout-clock.js','utf8'),sandbox);
const C = sandbox.window.FitcoWorkoutClock, day='2026-12-21';
vm.runInNewContext(fs.readFileSync('sync-merge.js','utf8'),sandbox);const FitcoMerge=sandbox.window.FitcoMerge;
test('optional timer never creates a record without Start',()=>{
  assert.equal(C.finish({run:null,saved:{}},'a',10000,'s'),null);
});
test('started time survives JSON storage and saves only against matching workout',()=>{
  const state = JSON.parse(JSON.stringify(C.start({run:null,saved:{}},'a',day,1000)));
  assert.equal(C.start(state,'b',day,1500),null);
  assert.equal(C.finish(state,'b',11000,'s'),null);
  const done = C.finish(state,'a',11000,'s');
  assert.equal(done.saved.s,10000);
  assert.equal(done.run,null);
  assert.equal(state.run.at,1000); // no mutation until caller commits
});
test('resume adds only the second live segment, not time away',()=>{
  const previous={run:null,saved:{s:10000,other:5000}};
  const running=C.start(previous,'session:s',day,600000,previous.saved.s);
  const next=C.finish(running,'session:s',605000,'s');
  assert.equal(next.saved.s,15000);
  assert.equal(next.saved.other,5000);
  assert.equal(previous.saved.s,10000);
  assert.equal(C.label(3661000),'1:01:01');
});
test('elapsed cannot go negative if the device clock moves backwards',()=>{
  const r=C.start({saved:{}},'a',day,1000,3000);
  assert.equal(C.elapsed(r.run,1),3000);
});
test('duration joins the existing atomic commit, not Sheets rows',async()=>{
  const saveSource=src.slice(src.indexOf('async function save('),src.indexOf('async function undo('));
  const b={writes:[], failed:true, window:{},Date:{now:()=>11000},fitDates:{browsing:()=>false},
    collect:()=>({sets:[{k:'m',ex:'a'}],errs:[]}),saving:false,workoutAccess:()=>true,$:()=>({}),PG:[{key:'day',label:'Day',name:'Day'}],view:0,
    clone:x=>x,state:{},notes:{}, dayExercises:()=>[],today:()=>day,PROGS:{active:'cpb'},isEasy:()=>false,advance:()=>({}),progress:()=>({}),
    effortText:()=>'',weekStop:()=>null,easyHalf:()=>false,prTimeline:()=>({best:{}}),mySessions:()=>[],clockAllowed:()=>true,clockScope:()=> 'owner',clockBook:()=>({owner:C.start({saved:{}},'a',day,1000)}),
    clockRead:(book,scope)=>book[scope],clockTarget:()=> 'a',clockDay:()=> '2026-12-22',clock:C,orderLifts:()=>[],e1:()=>0,sessions:[],draft:{},dkey:()=> 'day',addOperation:(_q,op)=>[op],queue:[],
    FitcoMerge,modelOf:()=>'',sessionRows:s=>[['synthetic',s.id]],commitWork:(...args)=>{if(b.failed)throw Error('fixture storage failure');b.writes.push(args)},
    CLOCK_KEY:'clock',clearTimeout(){},draftTimer:0,noteTimer:0,draftDirty:true,noteDirty:true,rest:null,
    updateCount(){},notifyWorkout(){},renderAll(){},scrollTo(){},flush(){}};
  vm.createContext(b);
  vm.runInContext(saveSource,b);
  await vm.runInContext('save()',b);
  assert.equal(b.writes.length,0);
  assert.equal(b.sessions.length,0);
  b.failed=false;b.state={dayIdx:0};b.advance=()=>({dayIdx:0});
  await vm.runInContext('save()',b);
  assert.equal(b.writes.length,1);
  const [fields,,,ops]=b.writes[0];
  assert.equal(fields.clock.owner.saved.s11000,10000);
  assert.equal(fields.clock.owner.run,null);
  assert.equal(fields['cpb-sessions'].length,1);
  assert.deepEqual(ops[0].rows,[['synthetic','s11000']]);
});
test('cross-midnight workout saves the full 70 minutes',()=>{
  const start=Date.parse('2026-12-21T23:30:00-06:00'), end=Date.parse('2026-12-22T00:40:00-06:00');
  const state=C.start({saved:{}},'a',day,start);
  assert.equal(C.finish(state,'a',end,'overnight').saved.overnight,70*60*1000);
});
test('Undo pauses prior time and redo excludes the gap',()=>{
  const done=C.finish(C.start({saved:{}},'a',day,1000),'a',11000,'s');
  const redraft=C.undo(done,'s','a',25000);
  assert.equal(redraft.saved.s,undefined);
  assert.equal(redraft.paused.a,10000);
  assert.equal(redraft.run,null);
  assert.equal(C.finish(redraft,'a',40000,'redo').saved.redo,10000);
  const resumed=C.start(redraft,'a',day,40000);
  assert.equal(C.finish(resumed,'a',45000,'redo').saved.redo,15000);
});
test('Undo of an active resume clears only its timer; unrelated timers are retained',()=>{
  const before={saved:{s:10000,other:3000}};
  const active=C.start(before,'session:s',day,20000,10000);
  const undone=C.undo(active,'s','a',25000);
  assert.equal(undone.run,null);
  assert.equal(undone.paused.a,15000);
  assert.equal(undone.saved.s,undefined);
  assert.equal(undone.saved.other,3000);
  const other=C.start(before,'other-slot',day,19000);
  assert.equal(C.undo(other,'s','a',26000).run.target,'other-slot');
});
test('actual history button cancels a resume without saving it and guards long time',async()=>{
  const action=src.slice(src.indexOf('function workoutClockAction('),src.indexOf('function latestSession('));
  const state={saved:{s:10000}};
  const active=C.start(state,'session:s',day,1000,10000);
  let wrote=null, confirmations=0, accept=false;
  const ctx={clockAllowed:()=>true,saving:false,clockBook:()=>({owner:active}),clockRead:(b,k)=>b[k],clockScope:()=> 'owner',
    clockDay:()=>day,Date:{now:()=>8*3600000},mySessions:()=>[{id:'s',ts:1000}],ymd:()=>day,clock:C,
    window:{},FitcoExtras:{ask:async()=>{confirmations++;return accept}},clockWrite:(_b,_k,n)=>{wrote=n},tab:'history',renderSessions(){},paintWorkoutClock(){},
    document:{querySelectorAll:()=>[]}};
  vm.createContext(ctx);vm.runInContext(action,ctx);
  const click=async cancel=>{ctx.workoutClockAction({dataset:{clockSession:'s'},hasAttribute:k=>cancel&&k==='data-clock-cancel'});await new Promise(setImmediate)};
  await click(false);assert.equal(confirmations,1);assert.equal(wrote,null);
  await click(true);assert.equal(confirmations,1);assert.equal(wrote.saved.s,10000);assert.equal(wrote.run,null);
  accept=true;await click(false);assert.equal(confirmations,2);assert.ok(wrote.saved.s>8*3600000);
});
test('actual Undo commits timer cleanup alongside the existing history rollback',async()=>{
  const action=src.slice(src.indexOf('function undoneFrom('),src.indexOf('/* ---------- Analytics'));
  const done={id:'s',day:'day',prev:{block:1},program:'cpb'};
  const timer=C.start({saved:{s:10000}},'session:s',day,1000,10000);
  const ctx={sessions:[done],pidOf:s=>s.program,PROGS:{active:'cpb'},defState:()=>({dayIdx:0}),decisionLog:()=>[],
    clockScope:()=> 'owner',clockBook:()=>({owner:timer}),clockRead:(b,k)=>b[k],clock:C,clockSlot:()=> 'a',Date:{now:()=>2000},
    CLOCK_KEY:'timer',FitcoMerge,queue:[],addOperation:(q,op)=>[...q,op],writes:[],commitWork:(...a)=>ctx.writes.push(a),rowsFor:()=>[],settings:{},state:{},notifyWorkout(){},flush(){},undoArm:true,view:0,renderAll(){},renderSessions(){}};
  vm.createContext(ctx);vm.runInContext(action,ctx);await ctx.undo();
  assert.equal(ctx.writes.length,1);
  const fields=ctx.writes[0][0];assert.equal(fields['cpb-sessions'].length,0);
  assert.equal(fields.timer.owner.saved.s,undefined);assert.equal(fields.timer.owner.run,null);assert.equal(fields.timer.owner.paused.a,11000);
});
test('inline JavaScript and offline asset manifest are valid',()=>{
  for(const [,code] of src.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g))new vm.Script(code);
  const files=JSON.parse(fs.readFileSync('sw.js','utf8').match(/const files=(\{[\s\S]*?\});/)[1]);
  assert.ok(files['workout-clock.js']);
  for(const [file,want] of Object.entries(files)) assert.equal(require('node:crypto').createHash('sha256').update(fs.readFileSync(file)).digest('hex'),want,file);
});

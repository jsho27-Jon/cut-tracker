const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {test} = require('node:test');
const src = fs.readFileSync('fitness.html','utf8');
const sandbox = {window:{}};
vm.runInNewContext(fs.readFileSync('workout-clock.js','utf8'),sandbox);
const C = sandbox.window.FitcoWorkoutClock, day='2026-12-21';
test('optional timer never creates a record without Start',()=>{
  assert.equal(C.finish({run:null,saved:{}},'a',day,10000,'s'),null);
});
test('started time survives JSON storage and saves only against matching workout/day',()=>{
  const state = JSON.parse(JSON.stringify(C.start({run:null,saved:{}},'a',day,1000)));
  assert.equal(C.start(state,'b',day,1500),null);
  assert.equal(C.finish(state,'b',day,11000,'s'),null);
  assert.equal(C.finish(state,'a','2026-12-22',11000,'s'),null);
  const done = C.finish(state,'a',day,11000,'s');
  assert.equal(done.saved.s,10000);
  assert.equal(done.run,null);
  assert.equal(state.run.at,1000); // no mutation until caller commits
});
test('resume adds only the second live segment, not time away',()=>{
  const previous={run:null,saved:{s:10000,other:5000}};
  const running=C.start(previous,'session:s',day,600000,previous.saved.s);
  const next=C.finish(running,'session:s',day,605000,'s');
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
    prTimeline:()=>({best:{}}),mySessions:()=>[],clockAllowed:()=>true,clockScope:()=> 'owner',clockBook:()=>({owner:C.start({saved:{}},'a',day,1000)}),
    clockRead:(book,scope)=>book[scope],clockTarget:()=> 'a',clockDay:()=>day,clock:C,orderLifts:()=>[],e1:()=>0,sessions:[],draft:{},dkey:()=> 'day',addOperation:(_q,op)=>[op],queue:[],
    sessionRows:s=>[['synthetic',s.id]],commitWork:(...args)=>{if(b.failed)throw Error('fixture storage failure');b.writes.push(args)},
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
test('inline JavaScript and offline asset manifest are valid',()=>{
  for(const [,code] of src.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g))new vm.Script(code);
  const files=JSON.parse(fs.readFileSync('sw.js','utf8').match(/const files=(\{[\s\S]*?\});/)[1]);
  assert.ok(files['workout-clock.js']);
  for(const [file,want] of Object.entries(files)) assert.equal(require('node:crypto').createHash('sha256').update(fs.readFileSync(file)).digest('hex'),want,file);
});

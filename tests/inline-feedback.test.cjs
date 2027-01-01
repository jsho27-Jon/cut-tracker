const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const {test}=require('node:test');
const src=fs.readFileSync('fitness.html','utf8');
const fields=()=>['Reps left on last set (RIR)','Pump','Workload','Recovery before today'];
function harness({on=true,auto=true,complete=true,write=true,drops=1,compact=true}={}){
 const e={id:'qa',name:'QA Press',mg:'Chest',m:['Chest'],drops};
 const day={qa:{m0:{w:'45',r:'10',checked:true},m1:{w:'45',r:'9'},d0:{w:'35',r:'12'}},_readiness:{qa:0}};
 const sets=[{ex:'qa',k:'m',i:0,w:45,r:10},...(complete?[{ex:'qa',k:'m',i:1,w:45,r:9}]:[]),{ex:'qa',k:'d',i:0,w:35,r:12}];
 const buttons=[0,1,2].map(i=>({dataset:{inlineFeedback:'0',feedbackField:String(i),feedbackValue:'0'},setAttribute(k,v){this[k]=v}}));
 const counter={}, panel={dataset:{inlinePanel:'0'},querySelector(){return counter},querySelectorAll(){return buttons},hidden:true};
 const undoHost={closest:()=>({addEventListener(){}}),append(b){this.button=b}};
 const fallback={append(b){this.button=b},closest:undoHost.closest};
 const control={closest:()=>({querySelector:()=>compact?undoHost:null}),parentNode:fallback};
 const list={innerHTML:'',classList:{toggle(){}}};
 const flags={inlineExerciseFeedback:on,compactExerciseCards:compact,clearExercise:true,liftHistory:true,targetGuide:true};
 const c={dd:()=>day,dayExercises:()=>[e],collect:()=>({sets}),feedbackLift:()=>true,setsFor:()=>2,saving:false,
   automatic:()=>auto,fitOpt:k=>!!flags[k],FitcoFlags:{on:k=>!!flags[k]},esc:s=>String(s??'').replace(/</g,'&lt;'),saveDraft(){c.writes++;return write},writes:0,
   document:{querySelectorAll(sel){return sel.includes('data-inline-panel')?[panel]:[]},querySelector:()=>control,createElement:()=>({focus(){},remove(){}})},setTimeout(){},
   $:()=>list,clone:x=>JSON.parse(JSON.stringify(x)),updateCount(){},showWorkTools(){},targetW:()=>45,checksOn:()=>true,
   repLo:()=>8,repHi:()=>12,fmt:String,isTop:()=>false,is531:()=>false,isEasy:()=>false,isWave:()=>false,suggestReps:()=>10,modelLift:()=>null,modelCheckin:()=>'',feedbackTarget:()=>false,
   effortText:()=>'',weekStop:()=>null,easyHalf:()=>false,prTimeline:()=>({best:{}}),mySessions:()=>[],lastLiftSlots:()=>new Map(),notes:{qa:'QA notes'},specAdd:()=>0,state:{targets:{},last:{}}};
 vm.createContext(c);
 c.settings={vp:{}};
 vm.runInContext(src.slice(src.indexOf('const planEffort='),src.indexOf('function planEffortBand(')),c);
 vm.runInContext(src.slice(src.indexOf('function firstTimeEffort('),src.indexOf('const hasEffort=')),c);
 vm.runInContext(src.slice(src.indexOf('function feedbackMain('),src.indexOf('function feedbackProposal(')),c);
 vm.runInContext(src.slice(src.indexOf('function recoveryField('),src.indexOf('// Check-ins live inside')),c);
 vm.runInContext(src.slice(src.indexOf('function rowHTML('),src.indexOf('function fillWeights(')),c);
 return {c,e,day,sets,buttons,panel,counter,list,undoHost,fallback,flags};
}
test('only eligible same-load complete main sets expose the optional after-exercise check-in; no question required',()=>{
 const a=harness({complete:false});a.c.updateInlineFeedback();assert.equal(a.panel.hidden,true);
 const b=harness();b.c.updateInlineFeedback();assert.equal(b.panel.hidden,false);assert.equal(b.counter.textContent,'0/3');
 b.sets[1].w=50;b.c.updateInlineFeedback();assert.equal(b.panel.hidden,true);
});
test('compact and legacy: exactly one recovery before sets, optional after panel after rows',()=>{
 for(const compact of [false,true]){
  const h=harness({compact,auto:false});h.c.renderList();const html=h.list.innerHTML;
  assert.equal((html.match(/data-recovery=/g)||[]).length,1);
  assert.ok(html.indexOf('data-recovery=')<html.indexOf('class="rows"'));
  assert.ok(html.indexOf('data-inline-panel=')>html.indexOf('class="rows"'));
  assert.equal((html.match(/<legend>/g)||[]).length,3);
  assert.match(html,/After-exercise check-in/);
 }
 const h=harness({on:false});h.c.renderList();assert.doesNotMatch(h.list.innerHTML,/data-inline-panel=/);
});
test('three exact feedback inputs persist, can be toggled off, no fourth duplicate recovery or target/sheet write',()=>{
 const h=harness();const {c,day,buttons,panel,counter,e}=h;
 for(const b of buttons)c.setInlineFeedback(b);
 assert.deepEqual(JSON.parse(JSON.stringify(day._feedback.qa)),[0,0,0]);
 assert.equal(day._readiness.qa,0);assert.equal(c.writes,3);assert.equal(counter.textContent,'3/3');
 assert.ok(buttons.every(b=>b['aria-pressed']==='true'));
 const persisted=JSON.parse(JSON.stringify(day));assert.deepEqual(JSON.parse(JSON.stringify(c.inlineAnswers(e))),[0,0,0,0]);
 assert.deepEqual(persisted._feedback.qa,[0,0,0]);
 c.setInlineFeedback(buttons[1]);assert.equal(day._feedback.qa[1],null);assert.equal(counter.textContent,'2/3');
 const n=c.writes;c.setInlineFeedback({dataset:{inlineFeedback:'0',feedbackField:'3',feedbackValue:'1'}});
 assert.equal(c.writes,n); assert.equal(day._readiness.qa,0);
});
test('failed storage write reverts answer, unavailable or disabled panel cannot change draft',()=>{
 const h=harness({write:false});h.c.setInlineFeedback(h.buttons[0]);assert.equal(h.day._feedback,undefined);
 const incomplete=harness({complete:false});incomplete.c.setInlineFeedback(incomplete.buttons[0]);assert.equal(incomplete.c.writes,0);
 const off=harness({on:false});off.c.setInlineFeedback(off.buttons[0]);assert.equal(off.c.writes,0);
});
test('explicit clear removes stale post-set answers, keeps recovery and notes; Undo restores answers and rows',()=>{
 const h=harness();h.c.setInlineFeedback(h.buttons[0]);const rows=JSON.stringify(h.day.qa);
 h.c.clearExercise(0);assert.equal(h.day.qa,undefined);assert.equal(h.day._feedback.qa,undefined);assert.equal(h.day._readiness.qa,0);
 h.undoHost.button.onclick();assert.equal(JSON.stringify(h.day.qa),rows);assert.deepEqual(JSON.parse(JSON.stringify(h.day._feedback.qa)),[0,null,null]);
});
test('Finish shows recorded answers once and only missing questions as controls; full check-in uses four values; kill switch original prompts',()=>{
 const h=harness();const {c,e,day}=h;
 day._feedback={qa:[2,1,null]};let html=c.feedbackMarkup(0,e);
 assert.match(html,/3\/4 answered/);assert.match(html,/RIR\) · <b>2/);assert.match(html,/Pump · <b>Good/);assert.match(html,/Recovery before today · <b>Fully recovered/);
 assert.equal((html.match(/<span hidden><select>/g)||[]).length,3);
 assert.equal((html.match(/<label class="fld full">/g)||[]).length,1);assert.match(html,/<label class="fld full">Workload<select>/);
 day._feedback.qa[2]=1;html=c.feedbackMarkup(0,e);assert.match(html,/Check-in recorded · review suggestion/);assert.equal((html.match(/<span hidden><select>/g)||[]).length,4);
 assert.equal((html.match(/<label class="fld full">/g)||[]).length,0);
 h.flags.inlineExerciseFeedback=false;html=c.feedbackMarkup(0,e);assert.match(html,/Automatic · skip to hold/);assert.equal((html.match(/<label class="fld full">/g)||[]).length,4);
});
test('Finish auto applies complete inline answers using existing proposal map; assisted requires explicit approval; incomplete holds',()=>{
 for(const [auto,values,wanted] of [[true,[2,1,1,0],true],[false,[2,1,1,0],false],[true,[2,1,null,0],false]]){
  const h=harness({auto});const {e,c,day,sets}=h;day._feedback={qa:values.slice(0,3)};
  const selects=values.map(v=>({value:v==null?'':String(v)})),toggle={hidden:true},p={},accept={checked:false,closest:()=>toggle};
  const box={dataset:{feedback:'0'},querySelector(sel){return sel==='input'?accept:p},querySelectorAll(){return selects}};
  c.document.querySelectorAll=()=>[box];c.newBudget=()=>({});c.orderLifts=x=>x;
  c.feedbackProposal=(_e,_s,a)=>a.every(Number.isInteger)?{w:[45],note:'QA'}:null;
  vm.runInContext(src.match(/const goodAnswers=.*;/)[0]+src.slice(src.indexOf('function watchFeedback('),src.indexOf('function reviewFinish(')),c);
  const approved=c.watchFeedback([e],sets);assert.equal(approved.has(e.id),wanted);
  if(wanted)assert.deepEqual(JSON.parse(JSON.stringify(approved.get(e.id))),values);
  if(!auto){accept.checked=true;box.onchange({target:accept});assert.equal(approved.has(e.id),true);}
 }
});
test('exercise check-ins are on by default and can be paused; SW verifies every file and cache digest',()=>{
 const flags=fs.readFileSync('flags.js','utf8'),sw=fs.readFileSync('sw.js','utf8');
 const list=(()=>{const w={};vm.runInNewContext(fs.readFileSync('features.js','utf8'),{window:w});return Object.fromEntries(w.FITCO_FEATURES.map(f=>[f.key,f]))})();assert.equal(list.inlineExerciseFeedback.def,true);
 assert.match(flags,/const canPause = new Set\(`[^`]*\binlineExerciseFeedback\b/);
 // The modular scene cache is part of the versioned identity, including checked on-demand assets.
 const parts=['later','sceneMedia','files'].map(k=>sw.match(new RegExp('const '+k+'=(\\{[\\s\\S]*?\\});'))[1]),crypto=require('crypto');
 for(const raw of parts)for(const [file,want] of Object.entries(JSON.parse(raw)))assert.equal(crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'),want,file);
 assert.equal(crypto.createHash('sha256').update(parts.join('')).digest('hex').slice(0,12),sw.match(/self\.APP_VERSION\+'-([0-9a-f]+)'/)[1]);
});

test('two switches are on by default; one off and emergency pause preserve independent settings',()=>{
 const storage=new Map(),env={window:null,localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},document:{documentElement:{dataset:{}},head:{appendChild(){}},getElementById(){return null},createElement(){return {}}},Event:class{},dispatchEvent(){},addEventListener(){}};
 env.window=env;vm.createContext(env);vm.runInContext(fs.readFileSync('features.js','utf8'),env);vm.runInContext(fs.readFileSync('flags.js','utf8'),env);
 const F=env.FitcoFlags;
 assert.equal(F.on('inlineExerciseFeedback'),true);assert.equal(F.on('focusMode'),true);
 storage.set('fitco-flags',JSON.stringify({inlineExerciseFeedback:false}));assert.equal(F.on('inlineExerciseFeedback'),false);assert.equal(F.on('focusMode'),true);
 storage.set('fitco-flags',JSON.stringify({focusMode:false}));assert.equal(F.on('inlineExerciseFeedback'),true);assert.equal(F.on('focusMode'),false);
 storage.set('fitco-flags',JSON.stringify({pauseEnhancements:true}));assert.equal(F.on('inlineExerciseFeedback'),false);assert.equal(F.on('focusMode'),false);
});

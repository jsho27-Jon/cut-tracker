const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const {test}=require('node:test');
const src=fs.readFileSync('fitness.html','utf8');
function context({compact=true,drops=0,clear=true,tap=true,saveOkay=true}={}){
 const e={id:'curl',name:'Cable Curl',mg:'Biceps',drops};
 const before={m0:{w:'35',r:'12',checked:true},d0:{w:'25',r:'10',checked:true}};
 const draft={curl:JSON.parse(JSON.stringify(before)),_readiness:{curl:2}};
 const list={innerHTML:'',classList:{toggle(){}}},flag={compactExerciseCards:compact,clearExercise:clear,liftHistory:true,targetGuide:true,daySwap:true,fillEmpty:true};
 const undoHost={closest:()=>({addEventListener(){}}),append(b){this.button=b}};
 const fallback={append(b){this.button=b},closest:undoHost.closest};
 const control={closest:()=>({querySelector:()=>compact?undoHost:null}),parentNode:fallback};
 const ctx={$:()=>list,document:{querySelector:()=>control,createElement:()=>({focus(){this.focused=true},remove(){this.removed=true}})},setTimeout:(fn,ms)=>{ctx.expire=fn;ctx.delay=ms;},
   fitOpt:k=>!!flag[k],FitcoFlags:{on:k=>!!flag[k]},dd:()=>draft,targetW:()=>35,checksOn:()=>tap,repLo:()=>10,repHi:()=>15,
   fmt:String,esc:s=>String(s??'').replace(/</g,'&lt;'),isTop:()=>false,is531:()=>false,isEasy:()=>false,isWave:()=>false,
   modelLift:()=>null,modelCheckin:()=>'',feedbackTarget:()=>false,suggestReps:()=>10,effortText:()=>'',weekStop:()=>null,easyHalf:()=>false,prTimeline:()=>({best:{curl:{w:35,r:15}}}),mySessions:()=>[],
   lastLiftSlots:()=>new Map([['curl',{rows:{m0:{w:35,r:15},m1:{w:35,r:12},m2:{w:35,r:10},d0:{w:25,r:9}}}]]),
   dayExercises:()=>[e],state:{targets:{},last:{}},notes:{curl:'Keep elbows still.'},specAdd:()=>0,setsFor:()=>3,automatic:()=>true,feedbackLift:()=>true,
   showWorkTools(){},saving:false,clone:x=>JSON.parse(JSON.stringify(x)),saveDraft:()=>saveOkay,updateCount(){}};
 vm.createContext(ctx);
 vm.runInContext(src.slice(src.indexOf('function rowHTML('),src.indexOf('function fillWeights(')),ctx);
 vm.runInContext(src.slice(src.indexOf('function recoveryField('),src.indexOf('function feedbackMarkup(')),ctx);
 return {ctx,list,draft,before,undoHost,fallback};
}
test('flag off preserves full cards, old recovery label and inline history',()=>{
 const {ctx,list}=context({compact:false});ctx.renderList();const h=list.innerHTML;
 assert.ok(!h.includes('compact-ex'));assert.match(h,/Recovery before training/);assert.match(h,/Check in now or at finish/);
 assert.equal((h.match(/class="last-set"/g)||[]).length,3);assert.match(h,/>Clear all<\/button>/);
});
test('regular card shows Target and Last once with accessible overflow and Note cue',()=>{
 const {ctx,list}=context();ctx.renderList();const h=list.innerHTML;
 assert.match(h,/class="ex compact-ex"/);
 assert.equal((h.match(/Target:/g)||[]).length,1);assert.equal((h.match(/Last:/g)||[]).length,1);
 assert.match(h,/Last: 35 lb × 15 \/ 12 \/ 10/);
 assert.ok(!h.includes('class="last-set"'));assert.match(h,/data-card-menu-toggle aria-expanded="false"/);
 assert.match(h,/PR · 35 × 15/);assert.match(h,/data-note-dot aria-label="Note present">/);assert.ok(!h.includes('compact-drops'));
});
test('drop card keeps exact input and check hooks and adds a single divider',()=>{
 const {ctx,list}=context({drops:2});ctx.renderList();const h=list.innerHTML;
 assert.equal((h.match(/class="compact-drops"/g)||[]).length,1);
 assert.equal((h.match(/data-f="w"/g)||[]).length,5);
 assert.equal((h.match(/data-f="r"/g)||[]).length,5);
 assert.equal((h.match(/data-done="curl"/g)||[]).length,5);
 assert.match(h,/data-k="d" data-i="1" data-f="w"/);
 assert.match(h,/data-kind="d" data-slot="0" aria-pressed="true"/);
});
test('clear and undo preserve notes, targets, and recovery, including drop entries',()=>{
 const {ctx,draft,before,undoHost}=context({drops:2});
 ctx.clearExercise(0);assert.equal(draft.curl,undefined);assert.equal(draft._readiness.curl,2);
 assert.equal(ctx.notes.curl,'Keep elbows still.');assert.equal(undoHost.button.textContent,'Undo clear');assert.equal(undoHost.button.focused,true);
 assert.equal(ctx.delay,15000);undoHost.button.onclick();assert.deepEqual(draft.curl,before);
});
test('clear does not discard inputs if saving fails; disabled clear still uses the original Fill action',()=>{
 const bad=context({saveOkay:false});bad.ctx.clearExercise(0);assert.deepEqual(bad.draft.curl,bad.before);
 const off=context({clear:false,tap:false});off.ctx.renderList();assert.doesNotMatch(off.list.innerHTML,/data-clear-ex=/);
 assert.match(off.list.innerHTML,/data-fill="curl"/);assert.match(off.list.innerHTML,/data-dot="curl-m0"/);
});
test('compact Recovery carries the original values and Skip for now clears instead of picking a value',()=>{
 const {ctx,draft}=context();const first=ctx.recoveryField({id:'curl'},0,true);
 assert.match(first,/name|data-recovery="0"/);assert.match(first,/<option value="">Skip for now<\/option>/);assert.match(first,/value="2" selected>Still sore/);
 // Check the actual live change handler for setting and clearing the shared draft value.
 const start=src.indexOf("  if(t.dataset.recovery!=null&&automatic())");
 const block=src.slice(start,src.indexOf("  if(t.id==='prog-sel')",start));
 ctx.saveDraft=()=>true;
 vm.runInContext('const onRecovery=t=>{'+block+'};onRecovery({dataset:{recovery:0},value:"0"});',ctx);
 assert.equal(draft._readiness.curl,0);
 vm.runInContext('onRecovery({dataset:{recovery:0},value:""});',ctx);
 assert.equal(draft._readiness.curl,undefined);
 assert.match(src,/accept=box.querySelector\('input'\),ready=dd\(\)._readiness\?\.\[e.id\]/);
});
test('inline scripts parse, flag defaults on, and cache matches every shipped asset',()=>{
 for(const [,js] of src.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g))new vm.Script(js);
 assert.match(fs.readFileSync('features.js','utf8'),/compactExerciseCards Compact workout cards',\{def:true\}/);
 const files=JSON.parse(fs.readFileSync('sw.js','utf8').match(/const files=(\{[\s\S]*?\});/)[1]);
 for(const [file,want] of Object.entries(files))assert.equal(require('node:crypto').createHash('sha256').update(fs.readFileSync(file)).digest('hex'),want,file);
});

test('actual flag policy defaults on, honors per-account off and emergency pause',()=>{
 const storage=new Map();
 const env={window:null,localStorage:{getItem:k=>storage.has(k)?storage.get(k):null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
  document:{documentElement:{dataset:{}},head:{appendChild(){}},getElementById(){return null},createElement(){return {}}},Event:class{},dispatchEvent(){},addEventListener(){}};
 env.window=env;vm.createContext(env);vm.runInContext(fs.readFileSync('features.js','utf8'),env);vm.runInContext(fs.readFileSync('flags.js','utf8'),env);
 assert.equal(env.FitcoFlags.on('compactExerciseCards'),true);
 storage.set('fitco-flags',JSON.stringify({compactExerciseCards:false}));assert.equal(env.FitcoFlags.on('compactExerciseCards'),false);
 storage.set('fitco-flags',JSON.stringify({compactExerciseCards:true,pauseEnhancements:true}));assert.equal(env.FitcoFlags.on('compactExerciseCards'),false);
 storage.set('fitco-flags',JSON.stringify({compactExerciseCards:true}));assert.equal(env.FitcoFlags.on('compactExerciseCards'),true);
});

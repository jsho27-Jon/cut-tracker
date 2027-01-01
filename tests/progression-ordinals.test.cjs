/* The actual workout progression function, tested without a DOM or provider. */
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{test}=require('node:test');
const src=fs.readFileSync('fitness.html','utf8');
const cut=(a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i);assert.ok(i>=0&&j>i,a);return src.slice(i,j)};
const J=x=>JSON.parse(JSON.stringify(x));
const run=(kind,old,rows,week=1,easy=false)=>{
  const e={id:'zz',p:kind,lo:8,hi:10,inc:5,sets:3},s={week,targets:{zz:old},last:{}};
  if(kind==='top'){e.lo=6;e.hi=8}
  const input=rows.map(([i,w,r])=>({ex:'zz',k:'m',...(i==null?{}:{i}),w,r}));
  const ctx=vm.createContext({PG:[{ex:[e]}],view:0,setsFor:()=>3,modelLift:()=>null,isEasy:()=>easy,mySessions:()=>[],
    fmt:n=>String(n),rnd:(w,d)=>Math.max(0,Math.round(w/d)*d),s,input});
  vm.runInContext(cut('const WAVE=','const DEF_PROGS=')+cut('function progress(','function notifyWorkout('),ctx);
  const before=JSON.stringify([s,input]),out=J(vm.runInContext('progress(s,input)',ctx));
  assert.equal(JSON.stringify([s,input]),before,'source state and logs unchanged');
  return out.targets.zz;
};
test('MATH-01 actual week-three last set controls training max, not array length',()=>{
  const old={tm:200,w:[]};
  for(const rows of [[[0,150,5]],[[0,150,5],[1,170,3]],[[0,150,5],[2,190,0]],[[0,150,5],[2,undefined,2]]]){
    const t=run('531',old,rows,3);assert.equal(t.tm,200);assert.match(t.note,/held/);
  }
  for(const rows of [[[2,190,2]],[[2,190,2],[0,150,5],[1,170,3]]])assert.equal(run('531',old,rows,3).tm,205);
  assert.deepEqual(run('531',old,[[2,190,2]],3,true),old);
});
test('MATH-01 initial max uses the actual highest numbered set percentage',()=>{
  for(const rows of [[[2,170,5]],[[1,150,5],[2,170,5]],[[0,130,5],[1,150,5],[2,170,5]],[[2,170,5],[1,150,5]]])assert.equal(run('531',{},rows,1).tm,200);
});
test('MATH-01 actual top set only, with a legacy ordinal fallback',()=>{
  const t=run('top',{w:[100]},[[1,85,10]]);assert.deepEqual(t.w,[100]);assert.doesNotMatch(t.note,/Up/);
  assert.deepEqual(run('top',{},[[1,85,10]]).w,[]);
  assert.deepEqual(run('top',{w:[100]},[[1,85,10],[0,100,8],[2,85,10]]).w,[105]);
  assert.deepEqual(run('top',{w:[100]},[[null,100,8],[null,85,10]]).w,[105]);
  assert.deepEqual(run('top',{w:[100]},[[0,100,8]],1,true).w,[100]);
});
test('MATH-01 mixed standard weights maintain their set positions; old uniform behavior stays',()=>{
  const old={w:[100,95,90]};
  for(const [prev,rows,expected] of [
    [old,[[1,95,9],[2,90,9]],[100,95,90]],
    [old,[[0,100,9],[2,90,9]],[100,95,90]],
    [old,[[2,90,9]],[100,95,90]],
    [old,[[1,105,9],[2,105,9]],[100,105,105]],
    [{},[[1,95,9],[2,90,9]],[95,95,90]],
    [old,[[0,100,9],[1,95,9]],[100,95,95]],
    [{w:[100,100,100]},[[1,105,9],[2,105,9]],[105,105,105]],
    [old,[[0,100,10],[1,100,10],[2,100,10]],[105,105,105]]
  ])assert.deepEqual(run('',prev,rows).w,expected);
});
test('PROG-HELPER display strips only the obsolete suffix and never rewrites the note',()=>{
  const ctx=vm.createContext({settings:{vp:{}}});vm.runInContext(cut('const planEffort=','function planEffortBand(')+cut('function savedProgressNote(','function renderList('),ctx);
  const f=ctx.savedProgressNote;
  for(const [note,expected] of [
    ['Repeat 100 lb; build toward 20 on every set.','Repeat 100 lb.'],
    ['Repeat a 100 lb top set; build toward 8 reps.','Repeat a 100 lb top set.'],
    ['Heavy day: repeat 100 lb next time; build toward 6.','Heavy day: repeat 100 lb next time.'],
    ['Top set hit 10. Up 5 lb; back-offs follow at 85%.','Top set hit 10. Up 5 lb; back-offs follow at 85%.'],
    ['Feedback · 3 sets × 10 reps. Hold weight.','Feedback · 3 sets × 10 reps. Hold weight.']
  ]){
    const t={w:[100],note};assert.equal(f(t),'After your last workout: '+expected);assert.deepEqual(t,{w:[100],note});
  }
  assert.equal(f({}), '');
  assert.match(cut('function renderList(','function fillState('),/m\?m\.note.*savedProgressNote\(t\)/s);
  assert.match(cut('function showGuide(','function daySwap('),/if\(m\).*esc\(m\.note\).*savedProgressNote/s);
});
test('MATH-02 model input derives creation time only for timestamp exercise IDs',()=>{
  const when=Date.UTC(2026,11,27,12),id='x'+when.toString(36)+'abc';
  const ctx=vm.createContext({modelOf:()=> 'climb',PG:[{ex:[{id},{id:'bp'},{id:'p9_xxx'}]}],state:{week:3},mySessions:()=>[],WEEKS:()=>5,DELOAD:()=>5,draft:{},dkey:()=> 'a',view:0,settings:{goal:{max:12}}});
  vm.runInContext(cut('function liftAddedAt(','function modelPlan('),ctx);
  const frozen=JSON.stringify(ctx.PG),days=J(vm.runInContext('modelInput().days',ctx));
  assert.deepEqual(days[0].ex.map(e=>e.addedAt),[when,0,0]);assert.equal(JSON.stringify(ctx.PG),frozen);
});

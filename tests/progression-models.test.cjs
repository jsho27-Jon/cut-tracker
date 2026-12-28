/* node --test progression-models.test.cjs
   In the repo: tests/progression-models.test.cjs. Finds the source next to it or one folder up. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{test}=require('node:test');
const find=n=>[path.join(__dirname,n),path.join(__dirname,'..',n)].find(fs.existsSync);
const box={window:{}};vm.runInNewContext(fs.readFileSync(find('progression-models.js'),'utf8'),box);
const M=box.window.FitcoModels, J=x=>JSON.parse(JSON.stringify(x));
const ex=(id,m,sets,lo,hi,inc,o={})=>({id,name:id,m:[].concat(m),ind:o.ind||[],sets,lo,hi,inc,drops:0,alts:o.alts||[],...(o.bw?{bw:1}:{}),...(o.p?{p:o.p}:{})});
let clock=0;
const log=(day,week,lifts,o={})=>{const ts=++clock*864e5;return {id:'s'+ts,ts,block:1,cycle:1,week,easy:false,day,...o,
  sets:Object.entries(lifts).flatMap(([e,[w,...r]])=>r.map((n,i)=>({ex:e,k:'m',i,w,r:n})))}};
/* One muscle, one lift, one day: the clearest view of each rule. */
const A={days:[{key:'a',mins:90,ex:[ex('bp','Chest',3,6,10,5)]}],weeks:5,easyWeek:5,model:'climb'};
const next=(sessions,week,o={})=>J(M.plan({...A,sessions,week,...o}).lifts.bp);

test('Volume Climb: effort target tightens through the block',()=>{
  assert.deepEqual([1,2,3,4].map(w=>M.stopFor('climb',w,4,{})),[3,2,2,1]);
  assert.deepEqual([1,2,3].map(w=>M.stopFor('climb',w,3,{})),[3,2,1]);
  assert.deepEqual([1,2,3,4,5].map(w=>M.stopFor('climb',w,5,{})),[3,3,2,2,1]);
});
test('Volume Climb: first time asks for a weight instead of guessing',()=>{
  const p=next([],1);assert.equal(p.w,null);assert.equal(p.sets,3);assert.match(p.note,/6 to 10 times with 3 left/);
});
test('Volume Climb: a small weight step is taken and reps hold as effort rises',()=>{
  const p=next([log('a',1,{bp:[200,8,8,7]})],2);assert.equal(p.w,205);assert.deepEqual(p.reps,[8,8,7]);assert.equal(p.stop,2);
});
test('Volume Climb: a big jump adds a rep instead, until the top of the range',()=>{
  const days=[{key:'a',mins:90,ex:[ex('bp','Chest',3,8,12,5)]}];
  const p=next([log('a',1,{bp:[40,9,9,8]})],2,{days});assert.equal(p.w,40);assert.deepEqual(p.reps,[10,10,9]);
  const q=next([log('a',1,{bp:[40,12,12,12]})],2,{days});assert.equal(q.w,45);assert.ok(q.reps.every(r=>r>=8&&r<12));
});
/* Recovery x performance. Performance is read from the log, never asked. */
const grid=(rec,reps2,focus)=>next([log('a',1,{bp:[200,8,8,8]}),log('a',2,{bp:[205,...reps2]})],3,{checkin:{Chest:rec},focus:focus?['Chest']:[]}).sets;
test('Volume Climb: set changes follow recovery and performance',()=>{
  const beat=[10,10,10],hit=[8,8,8],miss=[7,7,7],drop=[5,5,5];
  assert.deepEqual([1,2,3,4].map(r=>[beat,hit,miss,drop].map(x=>grid(r,x,true))),[[5,4,3,3],[4,4,3,3],[3,3,3,3],[2,2,2,2]]);
  assert.deepEqual([1,2,3,4].map(r=>[beat,hit,miss,drop].map(x=>grid(r,x,false))),[[4,4,3,3],[3,3,3,3],[3,3,3,3],[2,2,2,2]]);
});
test('Volume Climb: skipping the check-in keeps sets the same',()=>{
  assert.equal(next([log('a',1,{bp:[200,8,8,8]})],2,{focus:['Chest']}).sets,3);
});
test('Volume Climb: only asks when the answer can change something',()=>{
  const ask=(s,week,o={})=>J(M.plan({...A,sessions:s,week,...o}).ask),one=[log('a',1,{bp:[200,8,8,8]})];
  assert.deepEqual(ask([],1),{});assert.deepEqual(ask(one,2),{Chest:'a'});assert.deepEqual(ask(one,5),{});assert.deepEqual(ask(one,1,{cycle:2}),{});
});
test('Volume Climb: an unfinished lift never earns more work',()=>{
  assert.equal(next([log('a',1,{bp:[200,8,8,8]}),log('a',2,{bp:[205,12]})],3,{checkin:{Chest:1},focus:['Chest']}).sets,3);
});
test('Volume Climb: a check-in applies to the workout it describes, not the one it was given in',()=>{
  const days=[{key:'a',mins:90,ex:[ex('bp','Chest',3,6,10,5)]},{key:'b',mins:90,ex:[ex('ip','Chest',3,6,10,5)]}];
  const s=[log('a',1,{bp:[200,8,8,8]}),log('b',1,{ip:[150,8,8,8]},{checkin:{Chest:4}})];
  const p=J(M.plan({...A,days,sessions:s,week:2,checkin:{Chest:1},focus:['Chest']}).lifts);
  assert.equal(p.bp.sets,2);   // sore after day a
  assert.equal(p.ip.sets,4);   // fine after day b
});
test('Volume Climb: one bad day repeats, two in a row give a light day, then a reset',()=>{
  const one=[log('a',1,{bp:[200,8,8,8]}),log('a',2,{bp:[205,5,5,5]})];
  const p=next(one,3,{checkin:{Chest:2}});assert.equal(p.w,200);assert.equal(p.sets,3);
  const two=[log('a',1,{bp:[200,10,10,10]}),log('a',2,{bp:[205,8,8,8]}),log('a',3,{bp:[205,6,6,6]},{checkin:{Chest:2}})];
  const q=next(two,4,{checkin:{Chest:2}});assert.equal(q.sets,2);assert.ok(q.w<205&&q.w>=180);assert.equal(q.stop,4);assert.match(q.note,/light day/);
  const r=next([...two,log('a',4,{bp:[q.w,8,8]},{checkin:{Chest:2}})],4,{checkin:{Chest:2}});assert.equal(r.sets,3);assert.match(r.note,/starting sets/);
});
test('Volume Climb: easy week halves sets, lightens weight and does not count as progress',()=>{
  const s=[1,2,3,4].map(w=>log('a',w,{bp:[200+w*5,8,8,8]},{checkin:{Chest:1}}));
  const p=next(s,5,{focus:['Chest']});assert.equal(p.sets,2);assert.ok(p.w<=220*.85&&p.w>=220*.8);assert.equal(p.stop,4);
  const q=next([...s,log('a',5,{bp:[p.w,6,6]},{easy:true})],1,{cycle:2,focus:['Chest']});
  assert.equal(q.sets,3);assert.equal(q.w,220);assert.deepEqual(q.reps,[6,6,6]);assert.equal(q.stop,3);
});
test('Volume Climb: a rough last week still eases off in the next cycle',()=>{
  const s=[1,2,3].map(w=>log('a',w,{bp:[200+w*5,9,9,9]})).concat(log('a',4,{bp:[220,8,7,7]}));
  const p=next(s,1,{cycle:2});assert.equal(p.stop,3);assert.ok(p.w<220&&p.w>=205);assert.ok(p.reps.every(r=>r>=6&&r<=8));
});
test('Volume Climb: limits hold per lift, per muscle, per week and by time',()=>{
  const run=(days,o={})=>{const s=[];let p;for(let w=1;w<=9;w++){p=J(M.plan({...A,weeks:12,easyWeek:12,days,sessions:s,week:w,checkin:{Chest:1},focus:['Chest'],...o}).lifts);
    for(const d of days)s.push(log(d.key,w,Object.fromEntries(d.ex.map(e=>[e.id,[p[e.id].w||200,...p[e.id].reps.map(r=>r+2)]])),{checkin:{Chest:1}}))}return p};
  assert.equal(run([{key:'a',mins:200,ex:[ex('bp','Chest',3,6,10,5)]}]).bp.sets,6);
  const two=run([{key:'a',mins:200,ex:[ex('x','Chest',3,6,10,5),ex('y','Chest',3,6,10,5)]}]);assert.equal(two.x.sets+two.y.sets,8);
  const wk=run([1,2,3].map(n=>({key:'d'+n,mins:200,ex:[ex('w'+n,'Chest',4,6,10,5)]})),{weeklyMax:14});assert.equal(wk.w1.sets+wk.w2.sets+wk.w3.sets,14);
  assert.equal(run([{key:'a',mins:5,ex:[ex('bp','Chest',3,6,10,5)]}]).bp.sets,4);   // 8 + 4 x 3 = 20 minutes, the limit
});
test('Bodyweight lifts progress by reps, then by one step of added weight',()=>{
  const days=[{key:'a',mins:90,ex:[ex('bp','Back',3,6,10,5,{bw:1})]}];
  assert.deepEqual(next([log('a',1,{bp:[0,8,7,6]})],2,{days}).reps,[9,8,7]);
  const p=next([log('a',1,{bp:[0,10,10,10]})],2,{days});assert.equal(p.w,5);assert.deepEqual(p.reps,[6,6,6]);
});

const P={model:'power',weeks:7,easyWeek:7,days:[
  {key:'h',mins:90,ex:[ex('p1_sq','Quads',3,3,5,5,{p:'power',ind:['Glutes'],alts:['Front Squat']}),ex('p1_lp','Quads',3,6,10,10,{ind:['Glutes']}),ex('p1_lx','Quads',3,12,20,5)]},
  {key:'z',mins:90,ex:[ex('p1_ss','Quads',6,3,3,5,{p:'speed:sq'})]}]};
const ps=(sessions,week,o={})=>J(M.plan({...P,sessions,week,...o}).lifts);
test('Power + Size: weight goes up only when every set reaches the top',()=>{
  assert.equal(ps([log('h',3,{p1_sq:[300,5,5,5]})],3).p1_sq.w,305);
  const p=ps([log('h',3,{p1_sq:[300,5,5,4]})],3).p1_sq;assert.equal(p.w,300);assert.deepEqual(p.reps,[5,5,5]);
  assert.equal(ps([log('h',3,{p1_sq:[300,5,5]})],3).p1_sq.w,300);
});
test('Power + Size: one miss repeats, two in a row drop 10%, a good day clears the count',()=>{
  const m=()=>log('h',3,{p1_sq:[300,3,2,2]}),g=()=>log('h',3,{p1_sq:[300,4,4,3]});
  assert.equal(ps([m()],3).p1_sq.w,300);assert.equal(ps([m(),m()],3).p1_sq.w,270);assert.equal(ps([m(),g(),m()],3).p1_sq.w,300);
});
test('Power + Size: speed weight is 65 to 70% of the heavy day and never above it',()=>{
  const a=ps([log('h',1,{p1_sq:[300,5,5,5]})],1).p1_ss;assert.equal(a.w,195);assert.equal(a.sets,6);assert.equal(a.rest,90);
  const b=ps([log('h',4,{'p1_sq~2':[300,4,4,4]})],4).p1_ss;assert.equal(b.w,210);assert.equal(b.name,'Speed Front Squat');
  const c=ps([],1).p1_ss;assert.equal(c.w,null);assert.match(c.note,/heavy day/);
});
test('Power + Size: main lifts swap in weeks 4 to 6 with their own weights',()=>{
  const s=[log('h',3,{p1_sq:[300,5,5,5]}),log('h',4,{'p1_sq~2':[225,5,5,5]})];
  assert.equal(ps(s,3).p1_sq.id,'p1_sq');const v=ps(s,5).p1_sq;assert.equal(v.id,'p1_sq~2');assert.equal(v.name,'Front Squat');assert.equal(v.w,230);
  assert.equal(ps(s,1,{cycle:2}).p1_sq.w,305);assert.equal(ps(s,5,{rotate:false}).p1_sq.id,'p1_sq');
});
test('Power + Size: easing in, effort targets and the easy week',()=>{
  assert.equal(ps([],1).p1_lp.sets,2);assert.equal(ps([],3).p1_lp.sets,3);assert.equal(ps([],1,{cycle:2}).p1_lp.sets,3);assert.equal(ps([],1).p1_sq.sets,3);
  const w5=ps([],5);assert.equal(w5.p1_lx.lastStop,0);assert.equal(w5.p1_lp.lastStop,1);assert.equal(w5.p1_sq.stop,1);assert.equal(ps([],3).p1_lx.lastStop,2);
  const e=ps([log('h',6,{p1_lp:[400,10,10,10]})],7).p1_lp;assert.equal(e.w,260);assert.equal(e.stop,4);
});

test('Power + Size: a new cycle eases off instead of asking for more reps',()=>{
  const p=ps([log('h',6,{p1_lp:[400,8,8,8],p1_lx:[100,13,12,12]})],1,{cycle:2});
  assert.deepEqual(p.p1_lp.reps,[7,7,7]);assert.equal(p.p1_lp.w,400);assert.equal(p.p1_lx.w,95);assert.deepEqual(p.p1_lx.reps,[12,12,12]);assert.match(p.p1_lp.note,/New cycle/);
});
test('Other lift models keep their own rules',()=>{
  const days=[{key:'a',mins:60,ex:[ex('m','Chest',3,1,5,5,{p:'531'}),ex('t','Chest',3,4,6,5,{p:'top:85'}),ex('v','Chest',3,4,6,5,{p:'wave'})]}];
  for(const model of ['climb','power'])assert.deepEqual(J(M.plan({model,days,sessions:[],week:1}).lifts),{});
  assert.equal(M.plan({model:'standard',days,sessions:[]}),null);
});
/* Random histories, good and bad. Seeded, so a failure can be repeated. */
test('10,000 random histories stay inside the limits and always give the same answer',()=>{
  let seed=7;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647,int=(a,b)=>a+Math.floor(rnd()*(b-a+1)),pick=a=>a[int(0,a.length-1)];
  const G=['Chest','Back','Quads'];
  for(let k=0;k<10000;k++){
    const model=pick(['climb','power']),days=Array.from({length:int(1,4)},(_,d)=>({key:'d'+d,mins:int(30,90),ex:Array.from({length:int(1,5)},(_,i)=>{const lo=int(3,12);
      return ex(`d${d}e${i}`,pick(G),int(1,5),lo,lo+int(0,8),pick([2.5,5,10]),{bw:rnd()<.1,p:rnd()<.1?'power':'',ind:rnd()<.5?['Arms']:[],alts:rnd()<.3?['Alt']:[]})})}));
    const base={model,days,weeks:5,easyWeek:5,focus:rnd()<.5?[pick(G)]:[],weeklyMax:int(8,22)},s=[];let week=1,cycle=1;
    for(let n=int(0,14);n>0;n--){const d=pick(days);
      s.push({...log(d.key,week,{}),cycle,easy:week===5,checkin:rnd()<.7?{[pick(G)]:int(1,4)}:undefined,sets:d.ex.filter(()=>rnd()<.9).flatMap(e=>{const w=e.bw?int(-2,6)*5:int(4,80)*5;return Array.from({length:int(1,6)},(_,i)=>({ex:e.id+(rnd()<.05?'~2':''),k:rnd()<.05?'d':'m',i,w,r:int(1,22)}))})});
      if(rnd()<.4&&++week>5){week=1;cycle++}}
    const o={...base,sessions:s,week,cycle,checkin:rnd()<.7?{[pick(G)]:int(1,4)}:{}},frozen=JSON.stringify(o),a=JSON.stringify(M.plan(o).lifts);
    assert.equal(JSON.stringify(o),frozen);                                                                    // inputs untouched
    assert.equal(JSON.stringify(M.plan({...o,sessions:[...s].reverse().concat(s.slice(0,2))}).lifts),a);       // any order, with duplicates
    assert.equal(JSON.stringify(M.plan(J(o)).lifts),a);                                                        // survives saving and syncing
    const L=JSON.parse(a);
    for(const d of days){const per={},base0={};for(const e of d.ex){const p=L[e.id],prev=[...s].sort((x,y)=>y.ts-x.ts).flatMap(x=>x.sets).filter(x=>x.ex===p.id&&x.k==='m').map(x=>x.w);
      assert.ok(Number.isInteger(p.sets)&&p.sets>=1&&p.sets<=Math.max(6,e.sets),`sets ${p.sets}`);
      assert.equal(p.reps.length,p.sets);assert.ok(p.reps.every(r=>Number.isInteger(r)&&r>=1&&r<=Math.max(e.hi,3)),`reps ${p.reps}`);
      assert.ok(p.w===null||Number.isFinite(p.w)&&(e.bw||p.w>=0));
      if(prev.length&&p.w!=null)assert.ok(p.w<=Math.max(...prev)+e.inc+1e-9,'never more than one step above a logged weight');
      assert.ok(p.note&&!/undefined|NaN|null/.test(p.note),p.note);
      per[p.muscle]=(per[p.muscle]||0)+p.sets;base0[p.muscle]=(base0[p.muscle]||0)+e.sets}
      if(model==='climb')for(const g in per)assert.ok(per[g]<=Math.max(8,base0[g]),`${g} ${per[g]}`)}
  }
});

/* MATH-02: all planned lifts for a muscle must be complete before it earns sets. */
const MC={model:'climb',days:[{key:'a',mins:120,ex:[ex('press','Chest',3,8,12,5),ex('fly','Chest',3,8,12,5)]}],weeks:5,easyWeek:5,focus:['Chest'],checkin:{Chest:1}};
const mc=(s,week=2,o={})=>J(M.plan({...MC,sessions:s,week,...o}).lifts);
const rr=(id,n,w=100,r=10,m='Chest')=>Array.from({length:n},(_,i)=>({ex:id,k:'m',i,w,r,m}));
const ss=(n,rows,o={})=>({id:'mc'+n,ts:n,day:'a',week:n,cycle:1,block:1,sets:rows,...o});
const counts=p=>[p.press.sets,p.fly.sets];
test('MATH-02 first session incomplete holds sets and its own weight; full session positive control',()=>{
  const one={days:[{...MC.days[0],ex:MC.days[0].ex.slice(0,1)}]};
  const partial=mc([ss(1,rr('press',1))],2,one).press;
  assert.deepEqual([partial.sets,partial.w],[3,100]);assert.match(partial.note,/not finished/);
  const full=mc([ss(1,rr('press',3))],2,one).press;
  assert.deepEqual([full.sets,full.w],[4,105]);
  assert.deepEqual(counts(mc([ss(1,[...rr('press',3),...rr('fly',3,40)])])),[4,3]);
});
test('MATH-02 missing/partial other lift cannot earn extra sets even with extra or duplicate sets on press',()=>{
  for(const rows of [rr('press',3),[...rr('press',3),...rr('fly',1,40)],rr('press',6),[...rr('press',3),...rr('press',3)]]){
    const p=mc([ss(1,rows)]);assert.deepEqual(counts(p),[3,3]);assert.equal(p.press.w,105);assert.match(p.press.note,/not finished/);
  }
});
test('MATH-02 later partial/omitted lifts hold sets but a finished lift may add weight',()=>{
  const first=ss(1,[...rr('press',3),...rr('fly',3,40)]);
  const second=(rows)=>ss(2,rows);
  const prev=mc([first],2,{checkin:{}});
  const beat=(id,n)=>rr(id,n,prev[id].w).map((x,i)=>({...x,r:(prev[id].reps[i]??prev[id].reps.at(-1))+2}));
  assert.deepEqual(counts(mc([first,second([...beat('press',3),...beat('fly',3)])],3)),[4,4]);
  for(const rows of [beat('press',3),[...beat('press',3),...beat('fly',1)]]){
    const p=mc([first,second(rows)],3);assert.deepEqual(counts(p),[3,3]);assert.equal(p.press.w,110);
    assert.deepEqual(counts(mc([first,second(rows)],3,{checkin:{Chest:4}})),[2,3]);
  }
  const full=second([...beat('press',3),...beat('fly',3)]);
  assert.deepEqual(mc([full,first,full],3),mc([first,full],3),'duplicate/reordered sessions');
  assert.deepEqual(mc([first,full].slice(0,-1),2),mc([first],2),'Undo removes the workout contribution');
});
test('MATH-02 actual temporary swap provenance counts once without borrowing from a different lift',()=>{
  const press=rr('press',3);
  const swap=rr('p1_alt_fly_0_ab',3,50);
  const same=mc([ss(1,[...press,...swap])]);assert.deepEqual(counts(same),[4,3]);assert.equal(same.fly.w,null);
  const wrong=mc([ss(1,[...press,...rr('p1_alt_press_0_ab',3,50)])]);assert.deepEqual(counts(wrong),[3,3]);
  const partial=mc([ss(1,[...press,...rr('p1_alt_fly_0_ab',1,50),...rr('p1_alt_fly_0_ab',1,50)])]);assert.deepEqual(counts(partial),[3,3]);
  const old=mc([ss(1,[...press,...rr('swap',3,50)])]);assert.deepEqual(counts(old),[4,3],'legacy same-muscle replacement');
});
test('MATH-02 a newly added lift shares earned sets without being retrospectively skipped',()=>{
  const first=ss(1,rr('press',3)),second=ss(2,rr('press',4,105,12),{checkin:{Chest:1}});
  const one={days:[{...MC.days[0],ex:MC.days[0].ex.slice(0,1)}]};
  assert.equal(mc([first,second],3,one).press.sets,6);
  const d={...MC.days[0],ex:[MC.days[0].ex[0],{...MC.days[0].ex[1],addedAt:3}]};
  assert.deepEqual(counts(mc([first,second],3,{days:[d]})),[4,4]);
  const p=mc([first,second,ss(3,rr('press',4,110,12),{checkin:{Chest:1}})],4,{days:[d]});
  assert.deepEqual(counts(p),[4,4],'once created, the new lift is required');
  const imported=mc([ss(1,[...rr('press',3),...rr('fly',3,40)])],2,{days:[d]});
  assert.equal(imported.fly.w,40,'a recorded historical set remains authoritative even when the program ID was generated later');
});

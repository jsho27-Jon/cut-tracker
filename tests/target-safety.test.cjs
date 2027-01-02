'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const T=fs.readFileSync('tracker.html','utf8'), targetCode=fs.readFileSync('targets.js','utf8');
const window={};vm.runInNewContext(targetCode,{window});const FitTargets=window.FitTargets;
const cut=(src,start,end)=>{const i=src.indexOf(start),j=src.indexOf(end,i);a.ok(i>=0&&j>i,start);return src.slice(i,j)};
const plain=x=>JSON.parse(JSON.stringify(x));
const fields={kcal:'kcal',kcalHigh:'kcal_high',proteinMin:'protein_min',proteinMax:'protein_max',carbs:'carbs',fat:'fat'};
const F4={kcal:2000,kcalHigh:null,proteinMin:160,proteinMax:null,carbs:205,fat:60};
const day='2026-12-01', addDays=(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+n*864e5).toISOString().slice(0,10);
const num=v=>v==null||v===''?null:Number.isFinite(parseFloat(String(v).replace(/,/g,'')))?parseFloat(String(v).replace(/,/g,'')):null;
const code=cut(T,'function phaseRows() {','/* Weight math')+
 cut(T,'const MIN_KCAL =','function settingsForm(')+cut(T,'function maintenanceWarningHtml(tg)','function viewFood()')+cut(T,'function planSummary()','function sessionsHtml()')+
 `const CT={${cut(T,'  updatetargets(phase, t','  switchphase(')}};const ACT={${cut(T,'  smartApply:','  smartSkip:')}${cut(T,'  saveTargets: async (el) =>','  saveSettings: () =>')}};`;
function world({defaults=F4,phase={},loss=0,maintenance=null,maintenanceDay=maintenance!=null,activePhase='cut'}={}){
  const settings={fiber_g:'30',stall_slow_lb_wk:.5,stall_fast_lb_wk:1.5,phase:activePhase,start_date:'2026-10-01'};
  for(const [k,v]of Object.entries(defaults))settings[activePhase+'_'+fields[k]]=v??'';
  settings.maintenance_days=maintenanceDay?day:'';settings.maintenance_kcal=maintenance??'';
  const phases={p1:{id:'p1',phase:activePhase,startDate:'2026-10-01',...phase}},writes=[],errors=[],nodes={};
  let currentDay=day,depth=0,fail=false;
  // Synthetic transaction recorder: asserts writes take place inside the same batch; not a browser/storage substitute.
  const batch=fn=>{if(depth)return fn();const prev=plain({settings,phases});const idx=writes.length;depth++;
    try{return fn()}catch(e){for(const obj of [settings,phases])for(const k of Object.keys(obj))delete obj[k];Object.assign(settings,prev.settings);Object.assign(phases,prev.phases);writes.length=idx;throw e}finally{depth--}};
  const ctx=vm.createContext({FitTargets,T:n=>n==='Phases'?phases:{},S:k=>String(settings[k]??''),SN:k=>num(settings[k]),num,normDate:s=>s,CFG:{MIN_KCAL:1200,WARN_KCAL:1500},fmt:String,r1:x=>Math.round(x*10)/10,PHASE_NAME:{cut:'Cut',bulk:'Bulk',minicut:'Mini cut',maintenance:'Maintenance'},todayStr:()=>currentDay,lastCheckin:()=>day,addDays,shortDate:String,longDate:String,esc:String,FitcoFlags:{on:()=>true,isAdmin:()=>false},FoodKit:{confirmed:e=>!e.pending&&!e.bookingId,evidence:()=>({logged:14,loss})},computeStats:()=>({phase:phases.p1,anchor:day,lastDate:day,fresh:true,w1:loss,w2:loss}),entriesFor:()=>[{}],upcomingPhases:()=>Object.values(phases).filter(p=>p.startDate>currentDay).map(p=>p.startDate),TrackerStore:{batch},tapAuth(){},render(){},toast(){},showBanner:x=>errors.push(x),FitcoExtras:{ask:async()=>true},$:k=>nodes[k],document:{createElement:()=>({style:{},setAttribute(){}})},run:(_,fn)=>batch(fn),
    putRec:(tab,r)=>{a.ok(depth>0,'target write must be in the batch');writes.push({tab,r:plain(r)});if(fail&&tab==='Phases')throw Error('synthetic storage failure');if(tab==='Phases')phases[r.id]=plain(r);if(tab==='Settings')settings[r.key]=r.value}});
  vm.runInContext(code,ctx);
  const js=expr=>vm.runInContext(expr,ctx),snapshot=()=>plain(js("targetEditorState('cut')"));
  function open(){
    const snap=snapshot(),mk=v=>({value:String(v??''),dataset:{},setAttribute(){},after(){},focus(){}});
    for(const k of Object.keys(fields))nodes['#tg_'+k]=mk(snap.values[k]);
    nodes['#fiberT']=mk(snap.fiber);
    nodes['[data-act=saveTargets]']={dataset:{phase:'cut',targetSnapshot:JSON.stringify(snap)}};
    return nodes;
  }
  const save=()=>js("ACT.saveTargets($('[data-act=saveTargets]'))");
  const smart=()=>plain(js('smartSuggestion()'));
  const apply=sg=>{ctx.el={dataset:{suggestion:JSON.stringify(sg)}};return js('ACT.smartApply(el)')};
  return {settings,phases,writes,errors,nodes,js,snapshot,open,save,smart,apply,setDay:d=>currentDay=d,fail:()=>fail=true};
}
test('MATH04 actual phase values, unchanged save, explicit changed save',async()=>{
  const w=world({defaults:{...F4,kcal:1980,proteinMin:140,carbs:220},phase:{kcal:2400,proteinMin:170,carbs:250,fat:80}});
  w.open();a.equal(w.nodes['#tg_kcal'].value,'2400');a.match(w.js("targetsForm('cut')"),/saved defaults.*differ/);await w.save();a.equal(w.writes.length,0);a.equal(w.phases.p1.kcal,2400);
  w.nodes['#tg_fat'].value='65';await w.save();a.equal(w.phases.p1.kcal,2265);a.equal(w.settings.cut_kcal,'2265');a.equal(w.phases.p1.proteinMin,170);a.equal(w.settings.cut_fat,'65');
});
test('MATH04 Smart Apply actual active phase; keep distinct defaults and update matching defaults',()=>{
  const w=world({defaults:{...F4,kcal:1980,proteinMin:140,carbs:220},phase:{kcal:2400,proteinMin:170,carbs:250,fat:80}});
  const sg=w.smart();a.equal(sg.kcal,2400);a.equal(sg.newKcal,2260);a.equal(sg.change,-140);w.apply(sg);
  a.equal(w.phases.p1.kcal,2260);a.equal(w.settings.cut_kcal,1980);a.equal(w.settings.smart_done,day);
  const m=world();m.apply(m.smart());a.equal(m.settings.cut_kcal,'1860');a.equal(m.phases.p1.carbs,170);
});
test('MATH04 stale Save and stale Apply never write (including midnight)',async()=>{
  const w=world();w.open();w.nodes['#tg_carbs'].value='215';w.phases.p1.carbs=300;w.phases.p1.kcal=2380;
  await w.save();a.equal(w.writes.length,0);a.equal(w.nodes['#tg_carbs'].value,'215');a.match(w.errors[0],/changed/);
  const old=w.smart();w.phases.p1.carbs=310;w.phases.p1.kcal=2420;w.apply(old);a.equal(w.writes.length,0);
  w.open();w.setDay('2026-12-02');await w.save();a.equal(w.writes.length,0);
});
test('MATH06 strict target entry, not legacy parsing; keep zero, blanks, decimals and grouping',()=>{
  for(const x of ['6O','abc','62,5','60 g','1e9','0x10','Infinity','--5','５0','-10'])a.ok(Number.isNaN(FitTargets.targetNumber(x)),x);
  for(const [raw,v]of [['1,980',1980],['62.5',62.5],['  62.5  ',62.5],['0',0],['',null]])a.equal(FitTargets.targetNumber(raw),v);
  for(const raw of [{kcal:2000,kcalHigh:1999},{proteinMin:150,proteinMax:149},{kcal:8001},{proteinMin:401},{fat:301}])a.ok(Object.keys(FitTargets.validateTargets(raw).errors).length,JSON.stringify(raw));
  for(const raw of [{kcal:2000,kcalHigh:2000},{proteinMin:150,proteinMax:150},{kcal:8000},{proteinMin:400},{fat:300},{carbs:0},{kcal:null}])a.equal(Object.keys(FitTargets.validateTargets(raw).errors).length,0,JSON.stringify(raw));
});
test('MATH06 invalid form and direct CT calls refuse before any writes, no guessed total',async()=>{
  for(const [field,value]of [['fat','6O'],['carbs','abc'],['fat','62,5'],['fat','-10']]){
    const w=world();w.open();w.nodes['#tg_'+field].value=value;await w.save();a.equal(w.writes.length,0);a.equal(w.nodes['#tg_'+field].value,value);a.ok(w.errors.length);
  }
  const w=world();a.throws(()=>w.js("CT.updatetargets('cut',{fat:'6O'})"),/valid/);a.throws(()=>w.js("CT.updatetargets('cut',{kcalHigh:1999})"),/lower/);a.equal(w.writes.length,0);
});
test('MATH06 fiber, settings and phase in one transaction; stale future and failed writes keep old values',async()=>{
  const w=world();w.open();w.nodes['#tg_carbs'].value='215';w.nodes['#fiberT'].value='40';w.fail();await a.rejects(w.save(),/synthetic storage failure/);a.equal(w.settings.fiber_g,'30');a.equal(w.settings.cut_carbs,205);a.equal(w.writes.length,0);
  const m=world();m.open();m.nodes['#fiberT'].value='151';await m.save();a.equal(m.writes.length,0);
  const f=world();f.phases.p2={id:'p2',phase:'cut',startDate:'2026-12-02'};f.open();f.nodes['#tgFuture']={checked:true,dataset:{date:'2026-12-02'}};f.nodes['#fiberT'].value='40';delete f.phases.p2;await f.save();a.equal(f.writes.length,0);
});
test('DS07 exact setup floor, review/configure round trip, 74,686 arithmetic cases',()=>{
  const v=FitTargets.review({kcal:1200,protein:60,fat:23});
  a.equal(v.kcal,1203);a.equal(v.carbs,189);a.equal(FitTargets.review({kcal:v.kcal,protein:v.protein,fat:v.fat}).kcal,1203);
  let checked=0;
  for(let kcal=1200;kcal<=1260;kcal++)for(let protein=60;protein<=180;protein+=5)for(let fat=20;fat<=70;fat++)if(4*protein+9*fat<=kcal){
    const r=FitTargets.review({kcal,protein,fat});a.equal(r.error,'');a.ok(r.kcal>=1200);a.equal(r.kcal,4*r.protein+4*r.carbs+9*r.fat);if(kcal===1200)a.ok(r.kcal<=1203);checked++;
  }
  a.equal(checked,74686);a.equal(FitTargets.review({kcal:2000,protein:160,fat:63}).kcal,1999);
  for(const n of [1198,1199])a.ok(FitTargets.validateTargets({kcal:n}).errors.kcal);
  a.equal(Object.keys(FitTargets.validateTargets({kcal:1200}).errors).length,0);
});
test('DS07 Smart cut cannot suggest 1498; warning tolerance preserved',()=>{
  const w=world({defaults:{...F4,kcal:1638,proteinMin:150,carbs:120,fat:62}});
  a.equal(w.smart().change,0);a.equal(w.smart().newKcal,1638);
  const control=world({defaults:{...F4,kcal:1640,proteinMin:150,carbs:125,fat:60}});
  a.equal(control.smart().newKcal,1500);
  a.equal(FitTargets.review({kcal:1499,protein:100,fat:39}).low,false);
});
test('MATH03 finite direction, exact actual change and both range endpoints',()=>{
  for(const carbs of [0,30,50,52,55,80,90,120,200,203])for(const loss of [0,0.8,3]){
    const kcal=1620+4*carbs,w=world({defaults:{...F4,kcal,proteinMin:180,carbs,fat:100},loss}),sg=w.smart();
    if(loss===0)a.ok(sg.newKcal<=kcal);if(loss===0.8)a.equal(sg.newKcal,kcal);if(loss===3)a.ok(sg.newKcal>=kcal);
    a.equal(sg.change,sg.newKcal-kcal);if(loss===0&&carbs<=50)a.equal(sg.change,0);
  }
  for(const [loss,lo,hi]of [[0,1860,1960],[3,2160,2260]]){
    const w=world({defaults:{...F4,kcalHigh:2100},loss}),sg=w.smart();a.equal(sg.newKcal,lo);a.equal(sg.newKcalHigh,hi);w.apply(sg);a.equal(w.phases.p1.kcal,lo);a.equal(w.phases.p1.kcalHigh,hi);a.equal(w.settings.cut_kcal_high,String(hi));
  }
  const w=world({defaults:{...F4,proteinMin:180,carbs:30,fat:100,kcal:1740}});a.doesNotMatch(w.js('smartCardHtml()'),/data-act="smartApply"/);w.apply(w.smart());a.equal(w.writes.length,0);
});
test('MATH05 retains exact maintenance overlay and ignores it in suggestions',()=>{
  const w=world({maintenance:2500});const t=plain(w.js('targetsFor(todayStr())'));a.equal(t.kcal,2500);a.equal(t.carbs,330);a.equal(t.phaseKcal,2000);a.equal(w.smart().newKcal,1860);a.equal(t.maintenanceWarning,undefined);
  for(const [proteinMin,fat,carbs]of [[200,100,0],[120,50,143]]){
    const m=world({defaults:{...F4,proteinMin,fat},maintenance:1500});const r=plain(m.js('targetsFor(todayStr())'));a.equal(r.kcal,1500);a.equal(r.carbs,carbs);
    if(proteinMin===200)a.match(r.maintenanceWarning,/1,700 vs 1,500/);else a.equal(r.maintenanceWarning,undefined);
  }
});
test('MATH05 all phases warn on impossible floor, keep exact stored targets and other days',()=>{
 for(const activePhase of ['cut','minicut','bulk','maintenance']){
   const w=world({defaults:{...F4},phase:{kcal:2500,kcalHigh:2600,proteinMin:200,proteinMax:225,carbs:200,fat:100},activePhase,maintenance:1500});
   const prior=plain({settings:w.settings,phases:w.phases});const t=plain(w.js('targetsFor(todayStr())'));
   a.deepEqual({...t,maintenanceWarning:undefined},{phase:activePhase,kcal:1500,kcalHigh:null,proteinMin:200,proteinMax:225,carbs:0,fat:100,maintenanceDay:true,phaseKcal:2500,maintenanceWarning:undefined});
   a.match(t.maintenanceWarning,/protein floor and fat target alone exceed the maintenance allowance/);
   const note=w.js('dayNote(targetsFor(todayStr()))');a.match(note,/data-maintenance-warning/);a.doesNotMatch(note,/all as carbs/);
   a.match(w.js('planSummary()'),/data-maintenance-warning/);a.equal(w.js("targetsFor(addDays(todayStr(),1)).maintenanceWarning"),undefined);
   w.js("FitcoFlags.on=()=>false");a.equal(w.js('targetsFor(todayStr()).maintenanceWarning'),t.maintenanceWarning);
   a.deepEqual(plain({settings:w.settings,phases:w.phases}),prior);a.equal(w.writes.length,0);
 }
});
test('MATH05 ±2 kcal normal rounding, exact floor, protein top, low preset and incomplete values',()=>{
 for(const [p,f,kcal] of [[120,50,1500],[100,100,1300],[150,50,1201],[120.5,50.5,1450],[100,100,1302]]){
   const w=world({defaults:{...F4,proteinMin:p,proteinMax:p+15,fat:f},maintenance:kcal}),t=plain(w.js('targetsFor(todayStr())'));
   a.equal(t.maintenanceWarning,undefined);a.ok(Math.abs(kcal-4*t.proteinMin-9*t.fat-4*t.carbs)<=2+1e-8);a.equal(t.proteinMax,p+15);
 }
 const low=world({defaults:{...F4,proteinMin:100,fat:30},maintenance:1000});a.match(low.js('targetsFor(todayStr()).maintenanceWarning'),/below the supported minimum/);
 for(const [p,f,kcal] of [[null,60,1500],[120,null,1500],[null,null,1500],[150,60,null],[-1,60,1500]]){
   const w=world({defaults:{...F4,proteinMin:p,fat:f},maintenance:kcal,maintenanceDay:true});
   const t=plain(w.js('targetsFor(todayStr())'));a.ok(t.maintenanceWarning);a.doesNotMatch(w.js('dayNote(targetsFor(todayStr()))'),/all as carbs/);
   const base=kcal==null?2000:kcal;a.equal(t.kcal,base);a.equal(t.proteinMin,p);a.equal(t.fat,f);a.equal(w.writes.length,0);
 }
 const partial=world({defaults:{...F4,proteinMin:400,fat:null},maintenance:1500});a.match(partial.js('targetsFor(todayStr()).maintenanceWarning'),/1,600 vs 1,500/);
 const tiny=world({defaults:{...F4,proteinMin:200.1,fat:100},maintenance:1700});a.match(tiny.js('targetsFor(todayStr()).maintenanceWarning'),/exceed/);
});
test('MATH05 Today renders escaped warning, no warning on normal target list',()=>{
 const w=world({defaults:{...F4,proteinMin:200,fat:100},maintenance:1500});
 const dayRow={targets:plain(w.js('targetsFor(todayStr())')),totals:{kcal:0,protein:0,carbs:0,fat:0}};
 const c=vm.createContext({dayRow,read:()=>({lastSync:day}),esc:s=>String(s).replaceAll('<','&lt;'),FitMacros:require('../macro-rings.js')});
 vm.runInContext(cut(fs.readFileSync('shell.js','utf8'),'function targets(day,ringDots=false){','function schedule()'),c);
 a.match(vm.runInContext('targets(dayRow)',c),/data-maintenance-warning.*1,700 vs 1,500/);
 dayRow.targets.maintenanceWarning='<script>';a.match(vm.runInContext('targets(dayRow,true)',c),/&lt;script>/);
 delete dayRow.targets.maintenanceWarning;a.doesNotMatch(vm.runInContext('targets(dayRow)',c),/data-maintenance-warning/);
});

// Real TrackerStore journal, real target handlers, synthetic storage only.
// No provider calls, no account, no browser required.
const storeCode=fs.readFileSync('tracker-store.js','utf8');
function makeStorage(initial,fault=null){
  const data=new Map(initial);let calls=0,stopped=false;
  const check=()=>{if(stopped)throw Error('phone stopped')};
  return {data, count:()=>calls, getItem(k){check();return data.get(k)??null},
    removeItem(k){check();data.delete(k)},
    setItem(k,v){
      check();calls++;const hit=fault?.n===calls;
      if(hit&&fault.mode==='lost')return;
      if(hit&&fault.mode==='full')throw Error('full');
      if(hit&&fault.mode==='before'){stopped=true;throw Error('stopped before')}
      data.set(k,String(v));
      if(hit&&fault.mode==='after'){stopped=true;throw Error('stopped after')}
    }};
}
function storedWorld(storage){
  const nodes={},errors=[];let id=0;
  const c=vm.createContext({window:{},localStorage:storage,LS_DB:'db',LS_Q:'q',LS_META:'meta',SCHEMA:{Settings:{},Phases:{},FoodEntries:{}},
    loadJSON:k=>{try{return JSON.parse(storage.getItem(k))}catch(_){return null}},uid:()=>`new-${++id}`,todayStr:()=>day,addDays,showBanner:x=>errors.push(x),
    FitTargets,num,normDate:s=>s,CFG:{MIN_KCAL:1200,WARN_KCAL:1500},fmt:String,r1:x=>Math.round(x*10)/10,PHASE_NAME:{cut:'Cut'},lastCheckin:()=>day,shortDate:String,longDate:String,esc:String,
    FitcoFlags:{on:()=>true,isAdmin:()=>false},FoodKit:{confirmed:e=>!e.pending&&!e.bookingId,evidence:()=>({logged:14,loss:0})},entriesFor:()=>[{}],
    tapAuth(){},render(){},toast(){},FitcoExtras:{ask:async()=>true},$:k=>nodes[k],document:{createElement:()=>({style:{},setAttribute(){}})}});
  const js=expr=>vm.runInContext(expr,c);
  vm.runInContext(storeCode,c);
  js("const TrackerStore=window.TrackerStore; TrackerStore.restore(); var DB=TrackerStore.open(), QUEUE=loadJSON(LS_Q)||[], META=loadJSON(LS_META)||{};");
  Object.assign(c,{
    T:n=>c.DB.tables[n],S:k=>String(c.DB.tables.Settings[k]?.value??''),SN:k=>num(c.DB.tables.Settings[k]?.value),
    computeStats:()=>({phase:c.DB.tables.Phases.p1,anchor:day,lastDate:day,fresh:true,w1:0,w2:0}),
    upcomingPhases:()=>Object.values(c.DB.tables.Phases).filter(p=>p.startDate>day).map(p=>p.startDate),
    run:(_,fn,_done,opts)=>c.window.TrackerStore.batch(fn,opts),
    putRec:(tab,r)=>{
      const key=tab==='Settings'?r.key:r.id;
      c.DB.tables[tab][key]=plain(r);
      c.QUEUE.push({tab,key,record:plain(r)});
      c.window.TrackerStore.save();
    }
  });
  vm.runInContext(code,c);
  function open(){
    const snap=plain(js("targetEditorState('cut')")),mk=v=>({value:String(v??''),dataset:{},setAttribute(){},after(){},focus(){}});
    for(const k of Object.keys(fields))nodes['#tg_'+k]=mk(snap.values[k]);nodes['#fiberT']=mk(snap.fiber);
    nodes['[data-act=saveTargets]']={dataset:{phase:'cut',targetSnapshot:JSON.stringify(snap)}};
  }
  async function save(kind){
    if(kind==='smart'){
      c.el={dataset:{suggestion:JSON.stringify(js('smartSuggestion()'))}};return js('ACT.smartApply(el)');
    }
    open();nodes['#tg_carbs'].value='215';nodes['#fiberT'].value='40';
    if(kind==='future')nodes['#tgFuture']={checked:true,dataset:{date:'2026-12-03'}};
    return js("ACT.saveTargets($('[data-act=saveTargets]'))");
  }
  return {save,read:()=>plain(js("({settings:T('Settings'),phases:T('Phases'),queue:QUEUE,meta:META})"))};
}
test('R1 actual journal all-old/all-new after every write interruption and reopening',async()=>{
  const settings={phase:{key:'phase',value:'cut'},fiber_g:{key:'fiber_g',value:'30'},stall_slow_lb_wk:{key:'stall_slow_lb_wk',value:'.5'},stall_fast_lb_wk:{key:'stall_fast_lb_wk',value:'1.5'}};
  for(const [k,v]of Object.entries(F4)){const key='cut_'+fields[k];settings[key]={key,value:String(v??'')}}
  const phases={p1:{id:'p1',phase:'cut',startDate:'2026-10-01',...F4},p2:{id:'p2',phase:'cut',startDate:'2026-12-03',...F4}};
  const base=[['db',JSON.stringify({commit:'old',tables:{Settings:settings,Phases:phases,FoodEntries:{}}})],['q',JSON.stringify([{tab:'FoodEntries',key:'unrelated'}])],['meta',JSON.stringify({synced:{}})]];
  let cases=0;
  for(const kind of ['save','smart','future']){
    const original=storedWorld(makeStorage(base)).read();
    const success=makeStorage(base),w=storedWorld(success);await w.save(kind);const count=success.count();a.equal(count,4);
    const updated=storedWorld(makeStorage(success.data)).read();a.notDeepEqual(original,updated);
    for(const mode of ['full','lost','before','after'])for(let n=1;n<=count;n++){
      const storage=makeStorage(base,{mode,n}),test=storedWorld(storage);
      // Metadata is byte-identical here; a no-op write drop is indistinguishable from success.
      if(mode==='lost'&&n===3)await test.save(kind);
      else await a.rejects(test.save(kind),/could not be saved|Could not save/,`${kind} ${mode} ${n}`);
      const reopened=storedWorld(makeStorage(storage.data)).read();
      if(JSON.stringify(reopened)!==JSON.stringify(original))a.deepEqual(reopened,updated,`${kind} ${mode} ${n}`);
      a.deepEqual(reopened.queue[0],{tab:'FoodEntries',key:'unrelated'});cases++;
    }
  }
  a.equal(cases,48);
});

test('M3-10/11/12/14 range blank, hold, invalid high and distinct defaults',()=>{
  const absent=world();absent.apply(absent.smart());a.equal(absent.phases.p1.kcalHigh,'');a.equal(absent.settings.cut_kcal_high,'');
  const hold=world({defaults:{...F4,kcalHigh:2100},loss:.8});a.equal(hold.smart().change,0);a.equal(hold.smart().newKcalHigh,2100);a.doesNotMatch(hold.js('smartCardHtml()'),/data-act="smartApply"/);a.equal(hold.writes.length,0);
  const invalid=world({defaults:{...F4,kcalHigh:1900}});a.equal(invalid.smart().change,0);a.match(invalid.smart().why,/review.*targets/i);a.doesNotMatch(invalid.js('smartCardHtml()'),/data-act="smartApply"/);a.equal(invalid.writes.length,0);
  const distinct=world({defaults:{...F4,kcal:1980,kcalHigh:2200,proteinMin:140,carbs:220},phase:{...F4,kcalHigh:2100}});
  const before=plain(distinct.settings);distinct.apply(distinct.smart());
  a.equal(distinct.phases.p1.kcal,1860);a.equal(distinct.phases.p1.kcalHigh,1960);
  const {smart_done,...after}=distinct.settings;a.deepEqual(after,before);
});
test('M3-13 adjusted calorie range is consumed by Today and Smart Drift (no send)',()=>{
  const w=world({defaults:{...F4,kcalHigh:2100}});w.apply(w.smart());
  const target=plain(w.js('targetsFor(todayStr())')),dayRow={targets:target,totals:{kcal:2000,protein:160,carbs:250,fat:60}};
  const c=vm.createContext({dayRow,read:()=>({lastSync:day}),FitMacros:require('../macro-rings.js')});
  vm.runInContext(cut(fs.readFileSync('shell.js','utf8'),'function targets(day,ringDots=false){','function schedule()'),c);
  a.match(vm.runInContext('targets(dayRow)',c),/<div class="over"><small>Calories ↑<\/small><strong>2,000 \/ 1,860–1,960 kcal<\/strong>/);
  const d=vm.createContext({todayStr:()=>day,META:{lastSync:day},settled:()=>true,ymd:()=>day,readDay:()=>dayRow,CT:{getday:()=>{throw Error('Drift must not materialize food')}},FoodKit:{eaten:()=>[]},entriesFor:()=>[],FitcoFlags:{on:()=>false},S:()=>''});
  vm.runInContext(cut(fs.readFileSync('tracker-alerts.js','utf8'),' function today(w){',' let timer=0'),d);
  const result=plain(vm.runInContext('today(null)',d));a.equal(result.kcalGoal,1960);a.equal(result.kcal,2000);
});
test('fallback target suggestion ignores days with only pending plans and unconfirmed bookings',()=>{
  const w=world();
  w.js("FitcoFlags.on=()=>false; entriesFor=()=>[{pending:true},{bookingId:'b'}]");
  a.equal(w.smart().logged,0);
  a.equal(w.smart().change,0);
  w.js("entriesFor=()=>[{pending:true},{bookingId:'b'},{}]");
  a.equal(w.smart().logged,14);
});

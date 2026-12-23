/* REL-01 and REL-02: any mix of workouts, Undos, waiting uploads and stale phones.
   Runs the app's real saving, merging and Undo code against a pretend Sheet, then checks that the Sheet holds
   exactly what the remaining workouts say. */
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{test}=require('node:test');
const page=fs.readFileSync('fitness.html','utf8'),mergeCode=fs.readFileSync('sync-merge.js','utf8'),cut=(a,b)=>{const i=page.indexOf(a),j=page.indexOf(b,i);assert.ok(i>0&&j>i,a);return page.slice(i,j)};
const code=cut('function advance(','function progress(')+cut('function undoneFrom(','/* ---------- Analytics')+cut('function addOperation(','function safeRemote(')+cut("let syncBase=ls.get('tfc-base')",'/* ---- upload queue ---- */')+
  "\n;({undo,commitWork,addOperation,writeTabs,removeRows,appendRows,saveBase,advance,wantsPull:()=>needPull,pulled(){needPull=false;needSum=false}})";
const merging=new vm.Script(mergeCode),saving=new vm.Script(code);
const seeded=n=>()=>{n=n+0x6D2B79F5|0;let t=Math.imul(n^n>>>15,1|n);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296},clone=x=>JSON.parse(JSON.stringify(x));
const T={log:'TFC Log',tg:'TFC Targets',set:'TFC Settings',progs:'TFC Programs',sum:'TFC Summary'},HEAD={log:['Session ID'],tg:['Exercise ID'],set:['Setting'],progs:['Program ID'],sum:['Summary']},DAYS=4;
class Sheet{
  constructor(){this.tabs=Object.fromEntries(Object.entries(T).map(([k,t])=>[t,[HEAD[k].slice()]]))}
  read(t){const g=this.tabs[t].map(r=>{r=r.slice();while(r.length&&(r.at(-1)??'')==='')r.pop();return r});while(g.length&&!g.at(-1).length)g.pop();return clone(g)}
  add(t,v){const g=this.tabs[t],gap=g.findIndex((r,i)=>i&&!r.some(c=>(c??'')!==''));g.splice(gap<0?g.length:gap,0,...clone(v))}
  async call(url,opts={}){await this.pause?.();const u=decodeURIComponent(url),b=opts.body&&JSON.parse(opts.body),tab=x=>/'([^']+)'/.exec(x)[1];
    if(u.startsWith('?fields'))return{sheets:Object.keys(this.tabs).map((title,i)=>({properties:{title,sheetId:i}}))};
    if(u.includes(':append')){this.add(tab(u),b.values);return{}}
    if(u.includes('values:batchUpdate')){for(const d of b.data){const g=this.tabs[tab(d.range)],n=+/!A(\d+)/.exec(d.range)[1]-1;d.values.forEach((r,i)=>{while(g.length<=n+i)g.push([]);g[n+i]=clone(r)})}return{}}
    if(u.includes('batchClear')){b.ranges.forEach(r=>{const g=this.tabs[tab(r)];g.length=Math.min(g.length,+/!A(\d+)/.exec(r)[1]-1)});return{}}
    if(u===':batchUpdate'){for(const{deleteDimension:{range:d}}of b.requests)Object.values(this.tabs)[d.sheetId].splice(d.startIndex,d.endIndex-d.startIndex);return{}}
    if(u.includes('batchGet'))return{valueRanges:u.split('ranges=').slice(1).map(x=>({values:this.read(tab(x))}))};
    return{values:this.read(tab(u))}}
}
let clock=0;
function phone(sheet,name,random,plain){
  const store=new Map(),start={block:1,cycle:1,week:1,dayIdx:0,targets:{},last:{}};
  const c={window:{},T,HEAD,JSON,Map,Set,Object,String,Promise,Date:{now:()=>clock},Math:Object.assign(Object.create(Math),{random}),setTimeout:f=>setImmediate(f),enc:encodeURIComponent,q:t=>"'"+t+"'",
    state:start,settings:{vp:{decisions:[]}},sessions:[],queue:[],activeUpload:null,PROGS:{active:'p1',list:{p1:{}}},syncCfg:{url:'x'},sheetId:()=>'X',CLOCK_KEY:'clock',undoArm:false,view:0,
    ls:{get:k=>store.has(k)?JSON.parse(store.get(k)):null,set:(k,v)=>store.set(k,JSON.stringify(v))},localStorage:{setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},storeGroup:x=>Object.entries(x).forEach(([k,v])=>store.set(k,JSON.stringify(v))),
    PG:Array.from({length:DAYS},(_,i)=>({key:'d'+i})),WEEKS:()=>5,num:(v,d)=>{const n=parseFloat(v);return isNaN(n)?d:n},pidOf:()=>'p1',pidCol:v=>v||'cpb',body:r=>r.slice(1),tabTitles:async()=>Object.values(T),addTabs:async()=>{},gfetch:(...a)=>sheet.call(...a),clockScope:()=>'',clockBook:()=>null,notifyWorkout(){},renderAll(){},renderSessions(){},
    $:()=>({insertAdjacentHTML(){throw Error('Undo failed')}}),decisionLog:()=>c.settings.vp.decisions,withDecisions:list=>({...c.settings,vp:{...c.settings.vp,decisions:list.slice(0,12)}}),flush(){},
    rowsFor(k){const s=c.state;if(k==='tg')return[HEAD.tg,...[...new Set([...Object.keys(s.targets),...Object.keys(s.last)])].map(id=>[id,'Lift '+id,(s.targets[id]?.w||[]).join(', '),'',s.last[id]||'','p1'])];
      if(k==='set')return[HEAD.set,['block',s.block,''],['cycle',s.cycle,''],['week',s.week,''],['nextDay',s.dayIdx,''],['program','p1','']];
      if(k==='progs')return[HEAD.progs,['p1','Mine','ul','Yes',s.block,3,'2026-12-01',s.cycle,s.week,s.dayIdx,5,5,JSON.stringify(c.settings),'']];return[HEAD[k]]}};
  vm.createContext(c);merging.runInContext(c);c.FitcoMerge=c.window.FitcoMerge;const app=saving.runInContext(c),me={name,c,app,online:true};
  me.log=()=>{const s=c.state,id=name+(++clock),v=plain?String(100+5*Math.floor(random()*2)):id,before=clone(s),next=clone(app.advance(s,s.dayIdx));for(let i=0;i<3;i++){const k='d'+s.dayIdx+'x'+i;next.targets[k]={w:[v]};next.last[k]='did '+v}
    const doc={id,v,ts:clock,saw:new Set(c.sessions.map(x=>x.id)),at:s.dayIdx,block:s.block,cycle:s.cycle,week:s.week,day:'d'+s.dayIdx,to:[next.block,next.cycle,next.week,next.dayIdx],prev:{...before,targets:undefined,last:undefined,seen:c.sessions.slice(0,30).map(x=>x.id),old:c.sessions[29]?.ts||0,change:c.FitcoMerge.change(before,next)}};
    const jobs=app.addOperation(c.queue,{t:'append',rows:[0,1,2].map(i=>[id,clock,'',s.block,s.cycle,s.week,'No','d'+s.dayIdx,'','d'+s.dayIdx+'x'+i,'','','Set',1,100,8,'No','','p1'])}),updated=c.withDecisions([{id,ts:clock,rows:[]},...c.decisionLog()]);
    app.commitWork({},['set','tg','progs'],true,jobs,{logged:[{id,program:'p1',lifts:[0,1,2].map(i=>'d'+s.dayIdx+'x'+i),to:doc.to}]});c.settings=updated;c.sessions=[doc,...c.sessions.slice(0,2),...c.sessions.slice(2).map(({prev,...x})=>x)];c.state=next;return doc};
  me.undo=async()=>{const s=c.sessions[0];if(!s?.prev)return null;await app.undo();assert.notEqual(c.sessions[0]?.id,s.id);return s.id};
  me.flush=async()=>{if(!me.online)return;while(c.queue.length){const op=c.queue[0];c.activeUpload=op;if(op.t==='append')await app.appendRows(op.rows);else if(op.t==='write')await app.writeTabs(op.tabs,op);else await app.removeRows(op);c.queue=c.queue.slice(1);c.activeUpload=null}};
  me.pull=async()=>{if(!me.online||c.queue.length)return;const v={};for(const k of ['set','tg','progs','log'])v[k]=sheet.read(T[k]);const get=k=>+v.set.find(r=>r[0]===k)?.[1],s={block:get('block')||1,cycle:get('cycle')||1,week:get('week')||1,dayIdx:get('nextDay')||0,targets:{},last:{}};
    for(const r of v.tg.slice(1))if(r[0]){if(r[2])s.targets[r[0]]={w:r[2].split(', ')};if(r[4])s.last[r[0]]=r[4]}
    const old=new Map(c.sessions.map(x=>[x.id,x])),seen=new Map();for(const r of v.log.slice(1))if(r[0])seen.set(r[0],old.get(r[0])||{id:r[0],ts:r[1],block:r[3],cycle:r[4],week:r[5],day:r[7]});c.sessions=[...seen.values()].sort((a,b)=>b.ts-a.ts);c.state=s;
    const p=v.progs.find(r=>r[0]==='p1');if(p)c.settings=JSON.parse(p[12]);app.saveBase(['set','tg','progs'],Object.fromEntries(['set','tg','progs'].map(k=>[k,c.rowsFor(k)])),v);app.pulled()};
  return me;
}
async function story(run,count,plain){
  const random=seeded(run),pick=n=>Math.floor(random()*n),sheet=new Sheet(),phones=Array.from({length:count},(_,i)=>phone(sheet,'ABC'[i],random,plain)),done=new Map(),steps=[],all=new Map(),undone=[];
  await phones[0].app.writeTabs(['set','tg','progs']);for(const p of phones)await p.pull();
  for(let n=4+pick(14);n--;){
    const p=phones[pick(count)],x=random();if(random()<.15)p.online=!p.online;
    if(x<.5){const d=p.log();done.set(d.id,d);all.set(d.id,d);steps.push(p.name+' logs day '+d.at+' as '+d.id)}
    else if(x<.8){const id=await p.undo();if(id){done.delete(id);undone.push(id);steps.push(p.name+' undoes '+id)}}
    else if(p.online){await p.flush();await p.pull();steps.push(p.name+' syncs')}
    if(random()<.75){await p.flush();if(p.online)steps.push(p.name+' uploads');if(p.app.wantsPull()&&random()<.7){await p.pull();if(p.online)steps.push(p.name+' loads')}}
  }
  for(let i=0;i<2;i++)for(const p of phones){p.online=true;await p.flush();await p.pull()}
  return{sheet,phones,done,steps,all,undone};
}
async function check(run,count,plain){
  const{sheet,phones,done,steps,all,undone}=await story(run,count,plain),why='run '+run+': '+steps.join(', ')+'. ',rows=sheet.read(T.tg).slice(1).filter(r=>r[0]),log=sheet.read(T.log).slice(1).filter(r=>r[0]);
  assert.deepEqual([...new Set(log.map(r=>r[0]))].sort(),[...done.keys()].sort(),why+'Workouts');assert.equal(log.length,done.size*3,why+'Sets');
  const want=new Map();for(const d of done.values())for(let i=0;i<3;i++){const k='d'+d.at+'x'+i;want.set(k,[...(want.get(k)||[]),d.v])}
  /* A target never disappears. When two phones each undo a workout with the same lift, one of those may be left behind. */
  const both=day=>new Set(undone.filter(id=>all.get(id).at===day).map(id=>id[0])).size>1,lifts=rows.map(r=>r[0]);
  assert.equal(new Set(lifts).size,lifts.length,why+'A lift is there twice');for(const k of want.keys())assert.ok(lifts.includes(k),why+k+' lost its target');
  for(const k of lifts)assert.ok(want.has(k)||both(+k[1]),why+k+' has a target, but no workout trained it');
  for(const r of rows){if(plain||both(+r[0][1])||!want.has(r[0]))continue;assert.ok(want.get(r[0]).includes(r[2]),why+r[0]+' has a target from '+r[2]+', not from a remaining workout: '+want.get(r[0]));assert.equal(r[4],'did '+r[2],why)}
  const s=sheet.read(T.set),place=['block','cycle','week','nextDay'].map(k=>+(s.find(r=>r[0]===k)[1]||0)),far=[...done.values()].map(d=>d.to).sort((a,b)=>b[1]-a[1]||b[2]-a[2]||b[3]-a[3])[0]||[1,1,1,0];
  /* Never behind a remaining workout. It can be ahead only when one phone built on a workout that another then undid. */
  const ahead=[...all.values()].some(d=>undone.some(id=>id[0]!==d.id[0]&&d.saw.has(id)));
  if(ahead)assert.ok(place[2]*DAYS+place[3]>=far[2]*DAYS+far[3],why+'Next day went back too far');else assert.deepEqual(place,far,why+'Next day');const p=sheet.read(T.progs).find(r=>r[0]==='p1');assert.deepEqual([+p[4],+p[7],+p[8],+(p[9]||0)],place,why+'Next day in the program list');
  assert.deepEqual(JSON.parse(p[12]).vp.decisions.map(d=>d.id).filter(id=>!done.has(id)),[],why+'Check-ins of undone workouts');
  for(const x of phones.slice(1))assert.deepEqual(clone(x.c.state),clone(phones[0].c.state),why+'Phones disagree');
}
test('the same workout logged on both phones by mistake: undoing one changes nothing else',async()=>{
  for(const [first,second] of [[0,1],[1,0]])for(const load of [false,true]){
    const sheet=new Sheet(),phones=[0,1].map(i=>phone(sheet,'AB'[i],()=>0,true));await phones[0].app.writeTabs(['set','tg','progs']);for(const p of phones)await p.pull();
    for(const p of phones){p.log();await p.flush()}                                    // same day, same numbers
    if(load)for(const p of phones)await p.pull();
    const before=sheet.read(T.tg),mine=phones[load?1:second];assert.ok(await mine.undo());await mine.flush();for(const p of phones)await p.pull();
    assert.deepEqual(sheet.read(T.tg),before);assert.equal(+sheet.read(T.set).find(r=>r[0]==='nextDay')[1],1);assert.equal(new Set(sheet.read(T.log).slice(1).map(r=>r[0])).size,1);for(const p of phones)assert.equal(p.c.state.dayIdx,1);
  }
});
test('two phones undo at the same moment, or one does while an old app removes a set: other workouts keep every set',async()=>{
  for(let run=0;run<(+process.env.UNDOS||1500);run++){
    const random=seeded(run+3e6),pick=n=>Math.floor(random()*n),sheet=new Sheet(),phones=['A','B'].map(n=>phone(sheet,n,random)),row=(id,i)=>[id,1,'',1,1,1,'No','d0','','x'+i,'','','Set',i+1,100,8,'No','','p1'];
    const ids=['s1','s2','s3','s4','s5','s6','s7'],gone=[...ids].sort(()=>random()-.5).slice(0,run%3?2:1);sheet.add(T.log,ids.flatMap((id,n)=>Array.from({length:2+(n*run)%4},(_,i)=>row(id,i))));
    const want=sheet.read(T.log).slice(1).filter(r=>!gone.includes(r[0])).map(r=>r[0]+r[9]).sort();let old=run%3?0:1;
    sheet.pause=async()=>{for(let i=pick(5);i--;)await null;if(old&&random()<.2){old=0;const g=sheet.tabs[T.log],i=1+g.slice(1).findIndex(r=>!gone.includes(r[0])&&r[0]);const id=g[i][0];if(g.filter(r=>r[0]===id).length>1){want.splice(want.indexOf(id+g[i][9]),1);g.splice(i,1)}}};
    await Promise.all(gone.map(async(id,n)=>{for(let t=0;t<8;t++)try{return await phones[n].app.removeRows({t:'unlog',id})}catch(e){if(e.code!=='net')throw e}throw Error('never finished')}));
    const got=sheet.read(T.log).slice(1).filter(r=>r[0]).map(r=>r[0]+r[9]).sort();for(const x of want)assert.ok(got.includes(x),'run '+run+' lost '+x+' while removing '+gone);
    assert.equal(new Set(got).size,got.length,'run '+run+': a set is there twice');assert.ok(!got.some(x=>gone.some(id=>x.startsWith(id))),'run '+run+': an undone workout came back '+gone+' '+got);
  }
});
test('the app closes in the middle of an Undo that hit another workout: the next try puts it back',async()=>{
  const sheet=new Sheet(),p=phone(sheet,'A',()=>0),row=(id,i)=>[id,1,'',1,1,1,'No','d0','','x'+i,'','','Set',i+1,100,8,'No','','p1'];sheet.add(T.log,['s1','s2','s3','s4'].flatMap(id=>[0,1,2].map(i=>row(id,i))));
  const ids=()=>sheet.read(T.log).slice(1).map(r=>r[0]+r[9]).sort(),call=sheet.call.bind(sheet);let closed=false;
  sheet.call=async(url,opts)=>{if(closed)throw Error('closed');if(url===':batchUpdate'){sheet.tabs[T.log].splice(1,3);await call(url,opts);closed=true;throw Error('closed')}return call(url,opts)};   // an old app removes s1 first, so the rows move
  await assert.rejects(p.app.removeRows({t:'unlog',id:'s2'}));assert.ok(!ids().includes('s3x0')||!ids().includes('s4x0'),'the test did not hit another workout');
  sheet.call=call;for(let t=0;t<3;t++)try{await p.app.removeRows({t:'unlog',id:'s2'});break}catch(e){assert.equal(e.code,'net')}
  assert.deepEqual(ids(),['s3x0','s3x1','s3x2','s4x0','s4x1','s4x2']);assert.equal(p.c.ls.get('tfc-rescue'),null);
});
const RUNS=+process.env.RUNS||300,FROM=+process.env.FROM||0;
test('two phones: any mix of workouts, Undos and stale uploads',async()=>{for(let run=0;run<RUNS;run++)await check(run+FROM,2)});
test('three phones: any mix of workouts, Undos and stale uploads',async()=>{for(let run=0;run<RUNS;run++)await check(run+FROM+5e6,3)});
test('two phones that log the same numbers, as people do',async()=>{for(let run=0;run<RUNS;run++)await check(run+FROM+9e6,2,true)});

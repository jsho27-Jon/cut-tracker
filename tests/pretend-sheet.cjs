/* A pretend Google Sheet and phones that run the app's real saving, merging, Undo and correction code. */
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const page=fs.readFileSync('fitness.html','utf8'),mergeCode=fs.readFileSync('sync-merge.js','utf8'),cut=(a,b)=>{const i=page.indexOf(a),j=page.indexOf(b,i);assert.ok(i>0&&j>i,a);return page.slice(i,j)};
const code=cut('function advance(','function progress(')+cut('function undoneFrom(','/* ---------- Analytics')+cut('function addOperation(','function safeRemote(')+cut("let syncBase=ls.get('tfc-base')",'/* ---- upload queue ---- */')+
  "\n;({undo,commitWork,addOperation,writeTabs,removeRows,appendRows,saveBase,advance,undoneRows,wantsPull:()=>needPull,pulled(){needPull=false;needSum=false}})";
const merging=new vm.Script(mergeCode),fixing=new vm.Script(fs.readFileSync('past-workouts.js','utf8')),saving=new vm.Script(code);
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
const rowsOf=s=>s.sets.map(x=>[s.id,s.ts,'',s.block,s.cycle,s.week,'No',s.day,'',x.ex,'','','Set',1,x.w,x.r,'No','','p1']);
function phone(sheet,name,random,plain){
  const store=new Map(),start={block:1,cycle:1,week:1,dayIdx:0,targets:{},last:{}};
  const c={window:{},T,HEAD,JSON,Map,Set,Object,String,Promise,Date:{now:()=>clock},Math:Object.assign(Object.create(Math),{random}),setTimeout:f=>setImmediate(f),enc:encodeURIComponent,q:t=>"'"+t+"'",
    state:start,settings:{vp:{decisions:[]}},sessions:[],queue:[],activeUpload:null,PROGS:{active:'p1',list:{p1:{}}},syncCfg:{url:'x'},sheetId:()=>'X',CLOCK_KEY:'clock',undoArm:false,view:0,
    ls:{get:k=>store.has(k)?JSON.parse(store.get(k)):null,set:(k,v)=>store.set(k,JSON.stringify(v))},localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},storeGroup:x=>Object.entries(x).forEach(([k,v])=>store.set(k,JSON.stringify(v))),
    PG:Array.from({length:DAYS},(_,i)=>({key:'d'+i})),WEEKS:()=>5,num:(v,d)=>{const n=parseFloat(v);return isNaN(n)?d:n},pidOf:()=>'p1',pidCol:v=>v||'cpb',body:r=>r.slice(1),tabTitles:async()=>Object.values(T),addTabs:async()=>{},gfetch:(...a)=>sheet.call(...a),clockScope:()=>'',clockBook:()=>null,notifyWorkout(){},renderAll(){},renderSessions(){},
    $:()=>({insertAdjacentHTML(){throw Error('Undo failed')}}),decisionLog:()=>c.settings.vp.decisions,withDecisions:list=>({...c.settings,vp:{...c.settings.vp,decisions:list.slice(0,12)}}),flush(){},
    rowsFor(k){const s=c.state;if(k==='tg')return[HEAD.tg,...[...new Set([...Object.keys(s.targets),...Object.keys(s.last)])].map(id=>[id,'Lift '+id,(s.targets[id]?.w||[]).join(', '),'',s.last[id]||'','p1'])];
      if(k==='set')return[HEAD.set,['block',s.block,''],['cycle',s.cycle,''],['week',s.week,''],['nextDay',s.dayIdx,''],['program','p1','']];
      if(k==='progs')return[HEAD.progs,['p1','Mine','ul','Yes',s.block,3,'2026-12-01',s.cycle,s.week,s.dayIdx,5,5,JSON.stringify(c.settings),'']];return[HEAD[k]]}};
  c.FitcoFlags={me:()=>({email:'fixture@example.invalid'})};c.window.FitcoGuard={owner:()=>({email:'fixture@example.invalid',id:'X'})};c.window.FitcoCore={digest:async value=>require('node:crypto').createHash('sha256').update(value).digest('hex')};c.FitcoExtras={ask:async()=>false};
  c.document={addEventListener(){},activeElement:null};vm.createContext(c);merging.runInContext(c);c.FitcoMerge=c.window.FitcoMerge;const app=saving.runInContext(c),me={name,c,app,online:true};
  me.log=()=>{const s=c.state,id=name+(++clock),v=plain?String(100+5*Math.floor(random()*2)):String(1000+clock),before=clone(s),next=clone(app.advance(s,s.dayIdx));for(let i=0;i<3;i++){const k='d'+s.dayIdx+'x'+i;next.targets[k]={w:[v]};next.last[k]='did '+v}
    const doc={id,v,ts:clock,date:'',sets:[0,1,2].map(i=>({ex:'d'+s.dayIdx+'x'+i,name:'',m:'',k:'m',i:0,w:+v,r:8,bw:0})),notes:{},saw:new Set(c.sessions.map(x=>x.id)),at:s.dayIdx,block:s.block,cycle:s.cycle,week:s.week,day:'d'+s.dayIdx,to:[next.block,next.cycle,next.week,next.dayIdx],prev:{...before,targets:undefined,last:undefined,seen:c.sessions.slice(0,30).map(x=>x.id),old:c.sessions[29]?.ts||0,change:c.FitcoMerge.change(before,next)}};
    const jobs=app.addOperation(c.queue,{t:'append',rows:rowsOf({id,ts:clock,block:s.block,cycle:s.cycle,week:s.week,day:'d'+s.dayIdx,sets:[0,1,2].map(i=>({ex:'d'+s.dayIdx+'x'+i,w:+v,r:8}))})}),updated=c.withDecisions([{id,ts:clock,rows:[]},...c.decisionLog()]);
    app.commitWork({},['set','tg','progs'],true,jobs,{logged:[{id,program:'p1',lifts:[0,1,2].map(i=>'d'+s.dayIdx+'x'+i),to:doc.to}]});c.settings=updated;c.sessions=[doc,...c.sessions.slice(0,2),...c.sessions.slice(2).map(({prev,...x})=>x)];c.state=next;return doc};
  me.undo=async()=>{const s=c.sessions[0];if(!s?.prev)return null;await app.undo();assert.notEqual(c.sessions[0]?.id,s.id);return s.id};
  me.flush=async(review=false)=>{if(!me.online)return;const reviewed=review?c.queue[0]:null;while(c.queue.length){const op=c.queue[0];c.activeUpload=op;if(op.t==='append')await app.appendRows(op.rows,reviewed===op);else if(op.t==='write')await app.writeTabs(op.tabs,op);else await app.removeRows(op);const remaining=c.queue.slice(1);c.storeGroup({'tfc-queue':remaining});c.queue=remaining;c.activeUpload=null}};
  me.pull=async()=>{if(!me.online||c.queue.length)return;const v={};for(const k of ['set','tg','progs','log'])v[k]=sheet.read(T[k]);const get=k=>+v.set.find(r=>r[0]===k)?.[1],s={block:get('block')||1,cycle:get('cycle')||1,week:get('week')||1,dayIdx:get('nextDay')||0,targets:{},last:{}};
    for(const r of v.tg.slice(1))if(r[0]){if(r[2])s.targets[r[0]]={w:r[2].split(', ')};if(r[4])s.last[r[0]]=r[4]}
    const old=new Map(c.sessions.map(x=>[x.id,x])),seen=new Map();for(const r of v.log.slice(1))if(r[0]){if(!seen.has(r[0]))seen.set(r[0],{...(old.get(r[0])||{id:r[0],ts:r[1],date:'',block:r[3],cycle:r[4],week:r[5],day:r[7],notes:{}}),sets:[]});seen.get(r[0]).sets.push({ex:r[9],name:'',m:'',k:'m',i:0,w:r[14],r:r[15],bw:0})}
    const {list,stale}=c.FitcoMerge.latest([...seen.values()].sort((a,b)=>b.ts-a.ts));c.sessions=list;c.state=s;
    const p=v.progs.find(r=>r[0]==='p1');if(p)c.settings=JSON.parse(p[12]);app.saveBase(['set','tg','progs'],Object.fromEntries(['set','tg','progs'].map(k=>[k,c.rowsFor(k)])),v);app.pulled();for(const id of stale)c.queue=app.addOperation(c.queue,{t:'unlog',id,v:1})};
  /* Fix or delete a past workout with the app's real code. */
  c.window.FitPast=null;fixing.runInContext(c);
  const past=c.window.FitPast({fitOpt:()=>true,workoutAccess:()=>true,progress:(s,sets)=>{const t={...s.targets},l={...s.last};for(const x of sets){t[x.ex]={w:[String(x.w)]};l[x.ex]='did '+x.w}return{...s,targets:t,last:l}},
    is531:()=>false,isWave:()=>false,managedLift:()=>false,modelLift:()=>null,modelOf:()=>'',modelTargets:()=>({}),answersOf:()=>({}),feedbackProposal:()=>null,newBudget:()=>({}),exOf:id=>({id,name:id}),mySessions:()=>c.sessions,undoneRows:app.undoneRows,pidOf:()=>'p1',
    advance:app.advance,clone,commitWork:app.commitWork,addOperation:app.addOperation,sessionRows:rowsOf,notifyWorkout(){},renderAll(){},flush(){},fmt:String,esc:String,$:()=>null,openModal(){},closeModal(){},ymd:String,setsFor:()=>1,isEasy:()=>false,showTab(){},
    get state(){return c.state},set state(x){c.state=x},get view(){return c.view},set view(x){c.view=x},get sessions(){return c.sessions},set sessions(x){c.sessions=x},get PG(){return c.PG},get PROGS(){return c.PROGS},saving:false,modal:null,get queue(){return c.queue}});
  me.fix=()=>{const s=c.sessions[Math.floor(random()*c.sessions.length)];if(!s)return null;const v=1000+(++clock),next={...s,id:c.FitcoMerge.version(s.id,clock),sets:s.sets.map(x=>({...x,w:v}))};past.changePast(s,next);return{id:c.FitcoMerge.root(s.id),v:String(v)}};
  me.remove=()=>{const s=c.sessions[Math.floor(random()*c.sessions.length)];if(!s)return null;past.changePast(s,null);return c.FitcoMerge.root(s.id)};
  return me;
}
module.exports={T,HEAD,Sheet,phone,seeded,clone,DAYS,tick:()=>++clock};

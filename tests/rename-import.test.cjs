const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict'),{test}=require('node:test');
const page=fs.readFileSync('fitness.html','utf8'),cut=(a,b)=>{const i=page.indexOf(a),j=page.indexOf(b,i);assert.ok(i>=0&&j>i,a);return page.slice(i,j)};
const clone=x=>JSON.parse(JSON.stringify(x)),plain=x=>JSON.parse(JSON.stringify(x));
function fixture(fault={},disk=null){
 const w={disk:disk||new Map(),step:0,dead:false,flushes:0,render:0,opened:0,warnings:[]};
 const state0={dayIdx:0},pg0=[{key:'old',ex:[]}],progs0={active:'p1',list:{p1:{id:'p1',name:'Original'}}},sessions0=[{id:'old'}];
 const storage={getItem:k=>w.disk.get(k)??null,setItem:(k,v)=>point(()=>w.disk.set(k,String(v))),removeItem:k=>point(()=>w.disk.delete(k))};
 function point(act){if(w.dead)throw Error('closed');const n=++w.step;if(n===fault.step){if(fault.mode==='stop before'){w.dead=true;throw Error('closed')}if(fault.mode==='stop after'){act();w.dead=true;throw Error('closed')}if(fault.mode==='full')throw Error('full');if(fault.mode==='drop')return}act()}
 if(!disk)for(const [k,v] of Object.entries({'cpb-state':state0,'cpb-prog3':pg0,'cpb-notes':{},'cpb-settings':{},'cpb-sessions':sessions0,'tfc-programs':progs0,'tfc-queue':[]}))w.disk.set(k,JSON.stringify(v));
 const c=vm.createContext({window:{},localStorage:storage,clone,workoutAccess:()=>true,setTimeout(){},warn(t){w.warnings.push(t)},say(t){w.warnings.push(t)},signedIn:()=>true,sheetId:()=> 'X',syncCfg:{url:'fake'},activeUpload:null,loading:false,settingUp:false,saving:false,syncing:false,flushing:false,draftDirty:false,noteDirty:false,lastFailure:'',conflict:false,tab:'workout',fitOn:()=>true,defState:()=>({dayIdx:0}),normSettings:clone,splitHistory:f=>f,flush(){w.flushes++;w.flushName=c.PROGS.list.p1.name},renderAll(){w.render++},renderAdmin(){},closeModal(){c.modal=null},openModal(){w.opened++;c.modal={type:'import'}},$:()=>({value:'Renamed'}),modal:{id:'p1',type:'rename'},importData:{program:{days:[{key:'new',ex:[]}]},state:{dayIdx:0},settings:{},notes:{},sessions:[{id:'imported'}]},FileReader:class{readAsText(){this.result=JSON.stringify(c.importData);this.onload()}}});
 vm.runInContext(cut("const JOURNAL=","const ls={get(k)")+';this.faulted=()=>storageFault',c);
 const get=k=>JSON.parse(storage.getItem(k));Object.assign(c,{state:get('cpb-state'),PG:get('cpb-prog3'),notes:get('cpb-notes'),settings:get('cpb-settings'),sessions:get('cpb-sessions'),PROGS:get('tfc-programs'),queue:get('tfc-queue'),view:0,ls:{get,set:(k,v)=>{try{storage.setItem(k,JSON.stringify(v));return true}catch{return false}}}});
 vm.runInContext(cut('function addOperation(','function safeRemote(')+cut('function enqueue(','window.FitcoBeforeReload=')+cut(page.includes('function importReady(')?'function importReady(':'function readImport(','function buildRows()'),c);
 if(page.includes('function persistLocal('))vm.runInContext(cut('function persistLocal(','\n'),c);
 if(page.includes('function saveProgs('))vm.runInContext(cut('function saveProgs(','\n'),c);
 if(!page.includes('function renameProgram('))vm.runInContext("function renameProgram(){"+cut("if(a==='dorename'){","\n    if(a==='doresetcards'").slice("if(a==='dorename'){".length,-1)+"}",c);
 else vm.runInContext(cut('function renameProgram(','function progList('),c);
 return Object.assign(w,{c,get,rename(){return c.renameProgram()},import(){return c.doImport()},snapshot:()=>JSON.stringify([...w.disk].sort())});
}
test('ARCH02 rename storage failure keeps program name and upload together and modal open',()=>{
 const w=fixture({mode:'full',step:1});try{w.rename()}catch{}assert.equal(w.c.PROGS.list.p1.name,'Original');assert.equal(w.get('tfc-programs').list.p1.name,'Original');assert.equal(w.get('tfc-queue').length,0);assert.ok(w.c.modal);
});
test('SYNC02 import cannot replace pending workout queue while uploading',()=>{
 const w=fixture();const q=[{t:'append',rows:[['old']],sheet:'X'}];w.c.queue=q;w.c.flushing=true;w.disk.set('tfc-queue',JSON.stringify(q));const before=w.snapshot();try{w.import()}catch{}assert.equal(w.snapshot(),before);assert.equal(w.c.sessions[0].id,'old');assert.equal(w.c.queue,q);
});
test('ARCH02 same/blank names are no writes; rename flush reads committed memory and keeps history',()=>{
 for(const v of ['Original','   ']){const w=fixture();w.c.$=()=>({value:v});const before=w.snapshot();w.rename();assert.equal(w.snapshot(),before);assert.equal(w.flushes,0);assert.equal(w.c.modal,null)}
 const w=fixture();const old=w.get('cpb-sessions');w.rename();assert.equal(w.get('tfc-programs').list.p1.name,'Renamed');assert.equal(w.c.PROGS.list.p1.name,'Renamed');assert.equal(w.flushName,'Renamed');assert.equal(w.c.PROGS.active,'p1');assert.deepEqual(w.get('cpb-sessions'),old);assert.deepEqual(w.get('tfc-queue')[0].tabs,['progs','sum']);
});
test('ARCH02 rename queues after in-flight write without replacing its identity',()=>{
 const w=fixture(),op={t:'write',tabs:['progs'],sheet:'X'};w.c.queue=[op];w.c.activeUpload=op;w.c.flushing=true;w.disk.set('tfc-queue',JSON.stringify([op]));w.rename();assert.equal(w.c.queue[0],op);assert.equal(w.c.queue.length,2);assert.equal(w.get('tfc-queue').length,2);assert.equal(w.flushName,'Renamed');
});
test('SYNC02 both import entry points refuse busy/dirty/recovery; idle offline queues exactly one bound replace',()=>{
 for(const flag of ['flushing','activeUpload','loading','saving','syncing','settingUp','draftDirty','noteDirty']){
  const w=fixture();w.c[flag]=true;const before=w.snapshot();w.c.readImport({});w.import();assert.equal(w.opened,0,flag);assert.equal(w.snapshot(),before,flag);assert.equal(w.flushes,0,flag);
 }
 for(const key of ['tfc-rescue','tfc-pending-url','tfc-append-doubt','tfc-pending-write']){
  const w=fixture();w.disk.set(key,'{"unfinished":true}');const before=w.snapshot();w.c.readImport({});w.import();assert.equal(w.opened,0,key);assert.equal(w.snapshot(),before,key);
 }
 const w=fixture();w.c.readImport({});assert.equal(w.opened,1);w.c.queue=[{t:'append',rows:[['old']]}];const before=w.snapshot();w.import();assert.equal(w.snapshot(),before);assert.equal(w.c.sessions[0].id,'old');
 const x=fixture();x.disk.set('tfc-rescue','null');x.c.signedIn=()=>false;x.import();assert.deepEqual(x.get('cpb-sessions'),[{id:'imported'}]);assert.equal(x.c.sessions[0].id,'imported');assert.equal(x.get('tfc-queue').length,1);assert.equal(x.get('tfc-queue')[0].sheet,'X');assert.equal(x.get('tfc-queue')[0].replace,true);assert.equal(x.disk.has('tfc-rescue'),false,'actual deletion, not serialized null');assert.equal(x.flushes,0);assert.ok(x.warnings.some(t=>t.includes('Imported on this phone')));
});
test('ARCH02 and SYNC02 stop at every journal write; reload is wholly old or new, never orphaned changes',()=>{
 for(const action of ['rename','import']){
  const setup=(fault={})=>{const x=fixture(fault);if(action==='import')x.disk.set('tfc-rescue','null');return x};
  const clean=setup();clean[action]();const n=clean.step;assert.ok(n>=5);
  for(const mode of ['stop before','stop after','full','drop'])for(let step=1;step<=n;step++){
    const w=setup({mode,step});try{w[action]()}catch{}
    const after=fixture({},w.disk),q=after.get('tfc-queue'),name=after.get('tfc-programs').list.p1.name,session=after.get('cpb-sessions')[0].id;
    if(action==='rename'){assert.equal(name==='Renamed',q.length===1,mode+step);assert.equal(session,'old');}
    else {assert.equal(session==='imported',q.length===1,mode+step);assert.equal(after.disk.has('tfc-rescue'),session==='old',mode+step);assert.equal(after.get('cpb-prog3')[0].key,session==='old'?'old':'new',mode+step);}
    assert.equal(after.disk.has('tfc-pending-write'),false,mode+step);
  }
 }
});
test('SYNC02 changed queue head is never dequeued after an in-flight request completes',async()=>{
 const w=fixture(),old={t:'write',tabs:['progs'],sheet:'X'},newer={t:'write',tabs:['log'],sheet:'X'};w.c.queue=[old];w.disk.set('tfc-queue',JSON.stringify([old]));
 Object.assign(w.c,{window:{},navigator:{onLine:true},pill(){},safeRemote(){},knownSheet:()=>true,FitcoExtras:{},retryN:0,clearTimeout(){},retryTimer:null,hideWarn(){},needPull:false,scheduleRetry(){throw Error('must not retry')},handleErr(e){w.error=e},writeTabs:async()=>{w.c.queue=[newer];w.disk.set('tfc-queue',JSON.stringify([newer]))}});
 vm.runInContext(cut('async function flush(','function handleErr('),w.c);await w.c.flush();assert.equal(w.c.queue[0],newer);assert.deepEqual(w.get('tfc-queue'),[newer]);assert.equal(w.error.code,'paused');
});
test('SYNC02 fake Sheet: real writeTabs replaces only after idle import and later real removeRows succeeds',async()=>{
 const {Sheet,phone,T}=require('./pretend-sheet.cjs'),sheet=new Sheet(),p=phone(sheet,'fixture',()=>.5),c=p.c;
 const w=fixture();Object.assign(c,{clone,localStorage:w.c.localStorage,ls:w.c.ls,PROGS:w.c.PROGS,state:w.c.state,PG:w.c.PG,settings:w.c.settings,notes:{},sessions:w.c.sessions,view:0,queue:[],T:{...T,prog:'TFC Program',notes:'TFC Notes'},HEAD:{...c.HEAD,prog:['Day'],notes:['Exercise ID']},workoutAccess:()=>true,splitHistory:f=>f,loading:false,settingUp:false,saving:false,syncing:false,flushing:false,draftDirty:false,noteDirty:false,conflict:false,signedIn:()=>true,defState:()=>({dayIdx:0}),normSettings:clone,say(){},warn(){},closeModal(){},importData:w.c.importData});
 sheet.tabs[c.T.prog]=[c.HEAD.prog];sheet.tabs[c.T.notes]=[c.HEAD.notes];
 const row=(id)=>[id,1,'2026-12-27',1,1,1,'No','d0','Day','lift','Lift','Chest','Set',1,100,8,'No','','p1','',''];
 sheet.add(T.log,[row('old')]);c.tabTitles=async()=>Object.values(c.T);
 c.rowsFor=k=>k==='log'?[c.HEAD.log,...c.sessions.map(x=>row(x.id))]:k==='progs'?[c.HEAD.progs,['p1',c.PROGS.list.p1.name]]:k==='prog'?[c.HEAD.prog,['d0']]:[c.HEAD[k]];
 vm.runInContext(cut("const JOURNAL=","const ls={get(k)")+cut('function importReady(','function buildRows()'),c);
 c.localStorage.setItem('tfc-rescue','null');c.doImport();assert.equal(c.localStorage.getItem('tfc-rescue'),null);
 await p.flush();assert.deepEqual(sheet.read(T.log).slice(1).map(x=>x[0]),['imported']);
 sheet.add(T.log,[row('later')]);const op={t:'unlog',id:'later',sheet:'X'};c.queue=[op];c.storeGroup({'tfc-queue':c.queue});await p.flush();assert.deepEqual(sheet.read(T.log).slice(1).map(x=>x[0]),['imported']);assert.equal(c.localStorage.getItem('tfc-rescue'),null);
});

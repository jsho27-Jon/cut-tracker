/* What happens when Google finishes a request after the app stopped waiting, when a release is rolled back and forward,
   and when the app stops at any moment. Real removal, upload, queue and storage code; pretend Sheet; made-up rows. */
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {Sheet,phone,T}=require('./pretend-sheet.cjs'),page=fs.readFileSync('fitness.html','utf8'),MIN=60000,KEY='tfc-rescue';
const between=(a,b,from=0)=>{const i=page.indexOf(a,from),j=page.indexOf(b,i);assert.ok(i>0&&j>i,'not found: '+a);return page.slice(i,j)};
const row=(id,i,w=100)=>[id,1,'2026-12-26',1,1,1,'No','d0','Day','lift','Lift','Chest','Set',i,w,8,'No','','p1','',''];
const two=id=>[row(id,1),row(id,2)],seed=(...ids)=>{const s=new Sheet();s.add(T.log,ids.flatMap(two));return s};
const left=s=>s.read(T.log).slice(1).map(r=>r[0]+r[13]).join(' ');
function open(s,at,old,queue){const p=phone(s,'A',()=>.5),raw=old?.c.localStorage.getItem(KEY);p.c.Date={now:()=>at.now};if(raw!=null)p.c.localStorage.setItem(KEY,raw);const q=queue||old?.c.queue;p.c.queue=q;p.c.storeGroup({'tfc-queue':q});return p}
/* The first matching request gets no answer. late() is Google finishing it. */
function unanswered(s,match){const real=s.call.bind(s),x={sent:0,late:null};s.call=async(u,o)=>{if(match(decodeURIComponent(u))){x.sent++;if(x.sent===1){x.late=()=>real(u,o);throw {code:'net',message:'reply lost',unknownOutcome:true}}}return real(u,o)};return x}
const removing=u=>u===':batchUpdate',adding=u=>u.includes(':append'),gone={t:'unlog',id:'b',sheet:'X'};

test('a removal with no answer is not sent again while Google may still be finishing it, so no other workout is taken',async()=>{
  const s=seed('a','b','c','d'),at={now:1e12},x=unanswered(s,removing);let p=open(s,at,null,[gone]);await assert.rejects(p.flush());
  for(const wait of [0,2000,15000,MIN,MIN]){at.now+=wait;p=open(s,at,p);await assert.rejects(p.flush(),e=>e.code==='net');assert.equal(x.sent,1,'sent again too soon');assert.equal(p.c.queue.length,1)}
  await x.late();p=open(s,at,p);await p.flush();assert.equal(left(s),'a1 a2 c1 c2 d1 d2');assert.equal(x.sent,1);assert.equal(p.c.localStorage.getItem(KEY),null);
});
test('a removal that never reached Google is sent again after the wait',async()=>{
  const s=seed('a','b','c'),at={now:1e12},x=unanswered(s,removing);let p=open(s,at,null,[gone]);await assert.rejects(p.flush());
  at.now+=4*MIN;p=open(s,at,p);await p.flush();assert.equal(x.sent,2);assert.equal(left(s),'a1 a2 c1 c2');
});
test('a recovery record from Batch 3, or a phone clock that moved back, starts the wait instead of skipping it or waiting forever',async()=>{
  for(const sent of [undefined,1e12+1e9]){
    const s=seed('a','b','c'),at={now:1e12};let p=open(s,at,null,[gone]);p.c.localStorage.setItem(KEY,JSON.stringify({sheet:'X',id:'b',target:{kind:'session',id:'b',exact:false},rows:s.read(T.log),sent}));
    await assert.rejects(p.flush(),e=>e.code==='net');assert.equal(left(s),'a1 a2 b1 b2 c1 c2');at.now+=4*MIN;p=open(s,at,p);await p.flush();assert.equal(left(s),'a1 a2 c1 c2');
  }
});
test('an undone or corrected workout whose upload is uncertain is never sent, and does not hold up later workouts',async()=>{
  for(const [name,behind,want] of [['undone',[{t:'unlog',id:'w',sheet:'X'}],'n1 n2'],['corrected',[{t:'append',rows:two('w~k1'),sheet:'X',appendAttempted:false},{t:'unlog',id:'w',v:1,sheet:'X'}],'w~k11 w~k12 n1 n2'],['program deleted',[{t:'unlog',program:'p1',sheet:'X'}],'n1 n2']]){
    for(const arrives of [false,true]){
      const s=new Sheet(),at={now:1e12},x=unanswered(s,adding);let p=open(s,at,null,[{t:'append',rows:two('w'),sheet:'X',appendAttempted:false},...behind,{t:'append',rows:two('n'),sheet:'X',appendAttempted:false}]);
      await assert.rejects(p.flush());at.now+=20000;await assert.rejects(p.flush(),e=>e.code==='net');assert.equal(x.sent,1);if(arrives)await x.late();
      at.now+=4*MIN;await p.flush();assert.equal(p.c.queue.length,0,name);assert.equal(left(s),want,name+(arrives?', arrived late':', never arrived'));
    }
  }
});
test('an uncertain upload nobody undid still waits for the person',async()=>{
  const s=new Sheet(),at={now:1e12},x=unanswered(s,adding),p=open(s,at,null,[{t:'append',rows:two('w'),sheet:'X',appendAttempted:false},{t:'unlog',id:'other',sheet:'X'}]);
  await assert.rejects(p.flush());at.now+=10*MIN;await assert.rejects(p.flush(),e=>e.code==='paused'&&e.reviewAppend===true);assert.equal(x.sent,1);
});
test('after an older version has run, "not sent yet" is not believed',()=>{
  const shell=fs.readFileSync('shell.js','utf8'),i=shell.indexOf('/* Before 3.2.6'),j=shell.indexOf("save('fitco-start-version',APP_VERSION);",i);assert.ok(i>0&&j>i,'the shell must look before it writes its own version');
  const start=between("let queue=ls.get('tfc-queue')||[],flushing=false;",'let activeUpload=null');
  const boot=(ran,full)=>{
    const store=new Map([['fitco-start-version',ran],['tfc-queue',[{t:'append',rows:[1],appendAttempted:false},{t:'append',rows:[2],appendAttempted:true},{t:'write',tabs:[]}]]]);
    vm.runInNewContext(shell.slice(i,j),{read:k=>store.get(k),save:(k,v)=>store.set(k,v),APP_VERSION:'x',String,Number});
    const run=()=>JSON.parse(vm.runInNewContext(start+';JSON.stringify(queue)',{ls:{get:k=>store.get(k)??null},storeGroup:x=>{if(full)throw Error('full');for(const k in x)store.set(k,x[k])},localStorage:{removeItem:k=>store.delete(k)}}));
    return{first:run(),store,again:()=>{full=false;return run()}}};
  for(const ran of ['3.2.5.261227','3.2.4.261225','3.1.0.261223'])assert.deepEqual(boot(ran).first.map(x=>x.appendAttempted),[undefined,true,undefined],ran);
  for(const ran of ['3.2.6.261227','3.2.7.261227','3.3.0.270101','4.0.0.1'])assert.deepEqual(boot(ran).first.map(x=>x.appendAttempted),[false,true,undefined],ran);
  const b=boot('3.2.5.261227',true);assert.equal(b.first[0].appendAttempted,undefined,'held in memory when it cannot be saved');assert.ok(b.store.get('tfc-append-doubt'));
  assert.equal(b.again()[0].appendAttempted,undefined);assert.ok(!b.store.has('tfc-append-doubt'));assert.equal(b.store.get('tfc-queue')[0].appendAttempted,undefined);
});
test('an import leaves no unfinished Undo behind to block every later one',async()=>{
  const s=seed('a','b'),p=phone(s,'A',()=>.5),c=p.c;
  Object.assign(c,{clone:x=>JSON.parse(JSON.stringify(x)),workoutAccess:()=>true,splitHistory:f=>f,loading:false,settingUp:false,saving:false,syncing:false,flushing:false,draftDirty:false,noteDirty:false,conflict:false,signedIn:()=>false,defState:()=>({dayIdx:0}),normSettings:x=>x||{},say(){},warn(){},closeModal(){},notes:{},importData:{program:{days:[{key:'imported',ex:[]}]},sessions:[]}});
  vm.runInContext(between('const JOURNAL=','const ls={get(k)')+between('function importReady(','function buildRows()'),c);
  c.localStorage.setItem(KEY,'null');
  c.doImport();
  assert.equal(c.localStorage.getItem(KEY),null,'true journaled deletion, not JSON null');
  assert.equal(c.queue.length,1,'import committed with its pending replace');
  // Independent positive control: a new removal can execute, without the obsolete marker refusing it.
  c.queue=[gone];c.storeGroup({'tfc-queue':c.queue});await p.flush();assert.equal(left(s),'a1 a2');
});

/* Stops the app before and after every single step, fails or silently drops every save, and loses or delays every answer. */
const store=between('function restoreWrite(','try{\n  const pending')+between('function storeGroup(','const ls={get(k)');
class Closed extends Error{}
const QUEUE=()=>[{t:'append',rows:two('w'),sheet:'X',appendAttempted:false},{t:'append',rows:two('b~k1'),sheet:'X',appendAttempted:false},{t:'unlog',id:'b',v:1,sheet:'X'},{t:'unlog',id:'a',sheet:'X'},{t:'append',rows:two('z'),sheet:'X',appendAttempted:false}];
const WANT='b~k11 b~k12 c1 c2 d1 d2 w1 w2 z1 z2';
async function live(fault){
  const w={s:seed('a','b','c','d'),disk:new Map([['tfc-queue',JSON.stringify(QUEUE())]]),now:1.7e12,step:0,late:[],reviews:0},b=(o)=>JSON.parse(o.body);
  const answer=(u,o={})=>{if(u.startsWith('?fields'))return{sheets:Object.keys(w.s.tabs).map((title,i)=>({properties:{title,sheetId:i}}))};
    if(u.includes(':append'))w.s.add(T.log,b(o).values);else if(u===':batchUpdate')for(const{deleteDimension:{range:d}}of b(o).requests)Object.values(w.s.tabs)[d.sheetId].splice(d.startIndex,d.endIndex-d.startIndex);else return{values:w.s.read(T.log)};return{}};
  const boot=()=>{let dead=false;const p=phone(w.s,'A',()=>.5),c=p.c;
    const point=(kind,act)=>{if(dead)throw new Closed();const n=++w.step;w.now+=1000;w.late=w.late.filter(l=>w.now<l.at||(l.run(),false));
      if(n===fault?.n){w.kind=kind;const h=fault.how,send=kind==='send',lost=()=>{throw {code:'net',message:'reply lost',unknownOutcome:true}};
        if(h==='stop before'){dead=true;throw new Closed()}if(h==='stop after'){act();dead=true;throw new Closed()}
        if(kind==='save'&&h==='storage full')throw Error('full');if(kind==='save'&&h==='save dropped')return;
        if(send&&h==='answer lost'){act();lost()}if(send&&h.startsWith('late')){w.late.push({at:w.now+fault.wait,run:act});if(h==='late, app closed'){dead=true;throw new Closed()}lost()}}
      return act()};
    c.localStorage={getItem:k=>w.disk.get(k)??null,setItem:(k,v)=>point('save',()=>w.disk.set(k,String(v))),removeItem:k=>point('clear',()=>w.disk.delete(k))};
    c.ls={get:k=>JSON.parse(c.localStorage.getItem(k)),set:(k,v)=>c.localStorage.setItem(k,JSON.stringify(v))};c.Date={now:()=>w.now};c.FitcoExtras={ask:async()=>{w.reviews++;return true}};
    c.gfetch=async(u,o)=>point(o?.method==='POST'?'send':'read',()=>JSON.parse(JSON.stringify(answer(decodeURIComponent(u),o))));
    c.storeGroup=vm.runInContext("(function(localStorage){let revision=null,storageFault=false;const JOURNAL='tfc-pending-write',REV='tfc-revision',stopStorage=()=>{storageFault=true},writable=()=>{if(storageFault)throw{code:'paused'}},warn=()=>{},splitHistory=f=>f;"+store+";const j=localStorage.getItem(JOURNAL);if(j)restoreWrite(JSON.parse(j));revision=localStorage.getItem(REV);return storeGroup})",c)(c.localStorage);
    c.queue=c.ls.get('tfc-queue')||[];c.sessions=['a','b','c','d','w','b~k1','z'].map(id=>({id}));return p};
  for(let i=0;i<14&&!w.done;i++){let p;try{p=boot()}catch(e){if(e instanceof Closed)continue;throw e}
    for(let t=0,review=false;t<5&&!w.done;t++){try{await p.flush(review);w.done=!p.c.queue.length}catch(e){w.end=e;if(e instanceof Closed)break;review=!!e.reviewAppend}w.now+=15000*2**t}}
  w.now+=10*MIN;w.late.forEach(l=>l.run());w.left=left(w.s).split(' ').sort().join(' ');return w}
test('stop, full storage, lost answer or late answer at every step: no workout is ever lost, and none is there twice without a review',async()=>{
  const clean=await live();assert.equal(clean.left,WANT);assert.ok(clean.done);let cases=0,twice=0;
  for(const how of ['stop before','stop after','storage full','save dropped','answer lost','late','late, app closed'])for(let n=1;n<=clean.step;n++)for(const wait of how.startsWith('late')?[2,4,6,9,20,60,120,170].map(x=>x*1000):[0]){
    const w=await live({n,how,wait}),at=how+' at step '+n+(wait?' after '+wait/1000+' s':'');if(/save|storage/.test(how)&&w.kind!=='save'||/answer|late/.test(how)&&w.kind!=='send')continue;cases++;
    const have=w.left.split(' ');for(const set of WANT.split(' '))assert.ok(have.includes(set)||w.disk.get('tfc-queue').includes(set.slice(0,-1)),at+': lost '+set);
    if(w.done)assert.ok(!have.some(x=>/^[ab]\d/.test(x)),at+': a removed workout is back');   // otherwise the removal is still waiting behind a paused upload
    if(new Set(have).size!==have.length){twice++;assert.ok(how.startsWith('late')&&w.reviews,at+': there twice without a review')}else if(!how.startsWith('late'))assert.ok(w.done&&w.left===WANT,at+': '+(w.end?.message||w.left));
  }
  assert.ok(cases>200,'only '+cases+' cases');if(process.env.SHOW)console.log(cases+' cases, '+twice+' there twice after a person approved a second upload too early');
});

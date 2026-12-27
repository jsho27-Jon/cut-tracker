/* SYNC-03: full request decoding is inside the deadline, even if the body ignores abort.
   Execute the production transport helper against a no-network controlled response. */
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),{test}=require('node:test');
const tracker=fs.readFileSync('tracker.html','utf8'),fitness=fs.readFileSync('fitness.html','utf8');
const cut=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i);assert(i>=0&&j>i,a);return s.slice(i,j)};
const code={tracker:cut(tracker,'function withTimeout(','const sleep =')+cut(tracker,'class NetError','async function ensureSetup('),fitness:cut(fitness,'async function gfetch(path','const enc=')};
const later=()=>{let go;const p=new Promise(r=>go=r);return {p,go}};
function phone(engine,{pause='body',status=200,type='application/json',decodeError=false}={}){
  let signal,timers=new Map(),n=0,read=false,invalidated=false,settled=false;
  const block=later(),payload={fixture:'ok'},response={status,ok:status>=200&&status<300,headers:{get:()=>type},
    async json(){read=true;if(pause==='body')await block.p;if(decodeError)throw SyntaxError('fixture malformed body');return payload},
    async blob(){read=true;if(pause==='body')await block.p;return new Blob(['fixture'])}};
  const c=vm.createContext({window:{FitcoGuard:{check:async()=>true}},navigator:{},FA:{token:()=> 'fixture',invalidate:()=>invalidated=true},TrackerSetupFlow:{verify:async()=>{}},sheetId:()=> 'fixture-sheet',syncCfg:{url:'fixture'},SHEET_ID:()=> 'fixture-sheet',SHEETS:'fixture://',API:'fixture://',safeRemote(){},netFactor:()=>1,AbortController,Blob,
    fetch:async(_url,opts)=>{signal=opts.signal;if(pause==='headers')await block.p;return response},
    setTimeout:(fn,ms)=>{let id=++n;timers.set(id,{fn,ms});return id},clearTimeout:id=>timers.delete(id)});
  vm.runInContext(code[engine],c);
  const request=(write=false,blob=false)=>{c.opts=write?{method:'POST'}:{};return vm.runInContext(engine==='tracker'?`gfetch('fixture://fixture-sheet',opts,15000,${blob?"'blob'":"'json'"})`:"gfetch('/fixture',opts)",c).then(x=>{settled=true;return {x}},e=>{settled=true;return {e}})};
  return {request,block,timers,read:()=>read,signal:()=>signal,settled:()=>settled,invalidated:()=>invalidated};
}
const tick=()=>new Promise(setImmediate);
for(const engine of ['tracker','fitness']){
  for(const pause of ['headers','body']){
    for(const write of [false,true]){
      test(`${engine}: ${write?'write':'read'} stalled ${pause} rejects at original full deadline`,async()=>{
        const p=phone(engine,{pause}),pending=p.request(write);await tick();
        try{
          assert.equal(p.settled(),false);assert.equal(p.read(),pause==='body');
          assert.equal(p.timers.size,1,'deadline must still be armed');const job=[...p.timers.values()][0];job.fn();await tick();
          assert.equal(p.signal().aborted,true);assert.equal(p.settled(),true,'a stalled body cannot keep sync busy');
          const {e}=await pending;assert.ok(e);assert.equal(e.unknownOutcome===true,write,'only attempted write has unknown outcome');
          assert.match(e.message,/timed out|too long|deadline/i);assert.equal(p.timers.size,0);
        }finally{p.block.go();await pending}
      });
    }
  }
  test(`${engine}: complete JSON and definite HTTP rejection retain normal semantics`,async()=>{
    let p=phone(engine,{pause:null}),{x}=await p.request();assert.equal(x.fixture,'ok');assert.equal(p.timers.size,0);
    p=phone(engine,{pause:null,status:400});let {e}=await p.request(true);assert.equal(e.status,400);assert.notEqual(e.unknownOutcome,true);assert.equal(p.timers.size,0);
    p=phone(engine,{pause:null,status:401});({e}=await p.request(true));assert.equal(p.invalidated(),true);assert.notEqual(e.unknownOutcome,true);
  });
  test(`${engine}: malformed successful write response is unknown, not confirmed`,async()=>{
    const p=phone(engine,{pause:null,decodeError:true}),{e}=await p.request(true);assert.ok(e);assert.equal(e.unknownOutcome,true);assert.equal(p.timers.size,0);
  });
}
test('tracker: binary Drive photo bytes stay inside deadline (no unbounded downstream blob read)',async()=>{
 const p=phone('tracker',{pause:'body',type:'image/jpeg'}),pending=p.request(false,true);await tick();
 try{assert.equal(p.read(),true);assert.equal(p.timers.size,1);[...p.timers.values()][0].fn();await tick();assert.equal(p.settled(),true);assert.ok((await pending).e);assert.equal(p.timers.size,0)}
 finally{p.block.go();await pending}
 const ready=phone('tracker',{pause:null,type:'image/jpeg'});assert.equal(await (await ready.request(false,true)).x.text(),'fixture');
});
test('fitness: rejected preflight proves no Sheets dispatch; after-fetch errors do not claim that',async()=>{
 const p=phone('fitness',{pause:null}); // explicit no-sheet preflight: use same prod code in a minimal context
 const c=vm.createContext({syncCfg:{url:''},sheetId:()=>null,fetch:()=>{throw Error('must not fetch')}});
 vm.runInContext(code.fitness,c);
 const e=await vm.runInContext("gfetch('/fixture',{method:'POST'})",c).catch(e=>e);
 assert.equal(e.code,'nosheet');assert.equal(e.notDispatched,true);
 const q=phone('fitness',{pause:null,status:400});const {e:after}=await q.request(true);assert.notEqual(after.notDispatched,true);
});
test('fitness queue keeps unknown write intent durable after an ambiguous response',async()=>{
 const op={t:'write',tabs:['tg'],sheet:'fixture'},saved=[],warnings=[];let calls=0;
 const c=vm.createContext({window:{},workoutAccess:()=>true,loading:false,settingUp:false,flushing:false,queue:[op],activeUpload:null,navigator:{onLine:true},signedIn:()=>true,sheetId:()=> 'fixture',syncCfg:{url:'fixture'},lastFailure:'',FitcoExtras:{},ls:{set(){}},retryN:0,clearTimeout(){},retryTimer:0,hideWarn(){},needPull:false,pill(){},tab:'workout',safeRemote(){},knownSheet:()=>true,storeGroup(d){saved.push(JSON.parse(JSON.stringify(d)))},scheduleRetry(){},handleErr(e){warnings.push(e.message)},writeTabs:async()=>{if(++calls===1)throw {code:'net',message:'fixture uncertain',unknownOutcome:true}}});
 vm.runInContext(cut(fitness,'async function flush(prefix,reviewedOp=null)','function handleErr('),c);
 await vm.runInContext('flush()',c);
 assert.equal(c.flushing,false);assert.equal(c.queue.length,1);assert.equal(c.queue[0].unknownOutcome,true);assert.equal(saved.at(-1)['tfc-queue'][0].unknownOutcome,true);assert.equal(warnings.length,1);
 await vm.runInContext('flush()',c);assert.equal(c.queue.length,0);assert.equal(saved.at(-1)['tfc-queue'].length,0);
});
for(const engine of ['tracker','fitness'])test(`${engine}: stalled HTTP error body cannot hold queue or falsely confirm write`,async()=>{
 const p=phone(engine,{status:503}),pending=p.request(true);await tick();
 try{assert.equal(p.read(),true);assert.equal(p.timers.size,1);[...p.timers.values()][0].fn();await tick();assert.ok(p.settled());const {e}=await pending;assert.equal(e.unknownOutcome,true)}
 finally{p.block.go();await pending}
});
test('tracker accepts empty successful DELETE response without JSON decode',async()=>{
 const p=phone('tracker',{pause:null,status:204});const {x}=await p.request(true);assert.equal(x,null);assert.equal(p.read(),false);assert.equal(p.timers.size,0);
});

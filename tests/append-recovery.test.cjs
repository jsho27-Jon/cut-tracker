/* Rare legacy/ambiguous workout recovery. Actual append flow, fake Sheets/account and modal. */
const {test}=require('node:test'),assert=require('node:assert/strict'),{Sheet,phone,T}=require('./pretend-sheet.cjs');
const row=(id,i=1,w=100)=>[id,1,'2026-12-26',1,1,1,'No','d0','Synthetic day','lift','Synthetic lift','Chest','Set',i,w,8,'No','note','p1',2,'Reps left 2, pump 1, workload 1, recovery 0'];
const clone=x=>JSON.parse(JSON.stringify(x));
function fixture(){
 const s=new Sheet(),p=phone(s,'A',()=>0),wanted=[row('legacy',1),row('legacy',2,105)],original=s.call.bind(s),events=[],prompts=[];
 s.add(T.log,[row('unrelated'),row('previous')]);
 const old={t:'append',rows:wanted,sheet:'X'};
 p.c.queue=[old,{t:'unlog',id:'previous',v:1,sheet:'X'}];p.c.storeGroup({'tfc-queue':p.c.queue});
 s.call=async(u,o)=>{if(u.includes(':append'))events.push('POST');else if(u.includes('!A:Z')||decodeURIComponent(u).includes('!A:Z'))events.push('READ');return original(u,o)};
 p.c.FitcoExtras.ask=async(title,text,button)=>{events.push('CONFIRM');prompts.push({title,text,button});return true};
 return {s,p,old,wanted,original,events,prompts,rows:()=>s.read(T.log).slice(1).map(r=>[r[0],r[13],r[14]])};
}
test('review only after repeated complete absence; explicit consent + final read; exact operation succeeds and clears queue',async()=>{
 const f=fixture(),{p,events,prompts}=f;
 await assert.rejects(p.flush(),e=>e.code==='paused');assert.equal(prompts.length,0);assert.ok(!events.includes('POST'));assert.equal(p.c.queue.length,2);
 events.length=0;await p.flush(true);assert.deepEqual(events.slice(0,5),['READ','READ','CONFIRM','READ','POST']);assert.equal(events.filter(x=>x==='POST').length,1);
 assert.match(prompts[0].text,/duplicate/i);assert.match(prompts[0].text,/Synthetic lift/);assert.match(prompts[0].text,/105/);
 assert.equal(p.c.queue.length,0);assert.deepEqual(f.rows(),[['unrelated',1,100],['legacy',1,100],['legacy',2,105]]);
});
test('cancel keeps exact legacy queue and predecessor; next automatic retry never prompts or sends',async()=>{
 const f=fixture(),before=clone(f.p.c.queue);f.p.c.FitcoExtras.ask=async()=>{f.events.push('CONFIRM');return false};
 await assert.rejects(f.p.flush(true),e=>e.code==='paused');assert.equal(f.events.filter(x=>x==='CONFIRM').length,1);
 await assert.rejects(f.p.flush(),e=>e.code==='paused');assert.ok(!f.events.includes('POST'));assert.deepEqual(clone(f.p.c.queue),before);assert.deepEqual(f.rows(),[['unrelated',1,100],['previous',1,100]]);
});
test('rows that appear during review are acknowledged without reupload; partial/conflict stays pending',async()=>{
 for(const mode of ['complete','partial','conflict']){
  const f=fixture();f.p.c.FitcoExtras.ask=async()=>{f.s.add(T.log,mode==='complete'?f.wanted:mode==='partial'?[f.wanted[0]]:[row('legacy',1,999)]);return true};
  if(mode==='complete'){await f.p.flush(true);assert.equal(f.p.c.queue.length,0)}
  else{await assert.rejects(f.p.flush(true),e=>e.code==='paused');assert.equal(f.p.c.queue.length,2);assert.ok(f.rows().some(r=>r[0]==='previous'))}
  assert.ok(!f.events.includes('POST'));
 }
});
test('change account, Sheet or reviewed payload while dialog open invalidates consent',async()=>{
 for(const change of ['account','sheet','rows']){
  const f=fixture();f.p.c.FitcoExtras.ask=async()=>{if(change==='account')f.p.c.FitcoFlags.me=()=>({email:'other@example.invalid'});if(change==='sheet')f.p.c.window.FitcoGuard.owner=()=>({email:'fixture@example.invalid',id:'Y'});if(change==='rows')f.p.c.queue[0].rows[0][14]=999;return true};
  await assert.rejects(f.p.flush(true),e=>e.code==='paused');assert.ok(!f.events.includes('POST'));assert.equal(f.p.c.queue.length,2);assert.ok(f.rows().some(r=>r[0]==='previous'));
 }
});
test('explicit consent persisted as consumed before dispatch; ambiguous retry/reopen never blindly replays',async()=>{
 const f=fixture();let posts=0;f.s.call=async(u,o)=>{if(u.includes(':append')){posts++;const saved=f.p.c.ls.get('tfc-queue')[0];assert.equal(saved.appendAttempted,true);assert.equal(saved.appendRecovery.consumed,true);assert.equal(saved.appendRecovery.account,'fixture@example.invalid');assert.equal(saved.appendRecovery.sheet,'X');assert.match(saved.appendRecovery.digest,/^[a-f0-9]{64}$/);throw Error('lost reply')}return f.original(u,o)};
 await assert.rejects(f.p.flush(true));assert.equal(posts,1);
 const reopen=phone(f.s,'A',()=>0);reopen.c.queue=f.p.c.ls.get('tfc-queue');await assert.rejects(reopen.flush(),e=>e.code==='paused');assert.equal(posts,1);
});
test('recovery pre-dispatch failure does not clear prior uncertainty; another deliberate review is needed',async()=>{
 const f=fixture();f.s.call=async(u,o)=>{if(u.includes(':append'))throw {code:'auth',notDispatched:true};return f.original(u,o)};
 await assert.rejects(f.p.flush(true),e=>e.notDispatched===true);assert.equal(f.p.c.ls.get('tfc-queue')[0].appendAttempted,true);
 await assert.rejects(f.p.flush(),e=>e.code==='paused');assert.equal(f.prompts.length,1)
});
test('storage failure persisting approved recovery sends nothing; local queued workout remains',async()=>{
 const f=fixture(),store=f.p.c.storeGroup;f.p.c.storeGroup=x=>{if(x['tfc-queue']?.[0]?.appendRecovery)throw {code:'quota_exceeded'};return store(x)};
 await assert.rejects(f.p.flush(true),e=>e.code==='quota_exceeded');assert.ok(!f.events.includes('POST'));assert.equal(f.p.c.queue.length,2);
});
test('actual flush consumes one reviewed op reference; repeated click cannot spawn concurrent review or authorize next job',async()=>{
 const fs=require('node:fs'),vm=require('node:vm'),src=fs.readFileSync('fitness.html','utf8'),a=src.indexOf('async function flush(prefix,reviewedOp=null)'),b=src.indexOf('function handleErr(',a);assert.ok(a>=0&&b>a);
 const first={t:'append',rows:[row('first')],sheet:'X'},second={t:'append',rows:[row('second')],sheet:'X'},calls=[],warnings=[];let release;
 const ready=new Promise(r=>{release=r});
 const c=vm.createContext({window:{},workoutAccess:()=>true,loading:false,settingUp:false,flushing:false,queue:[first,second],activeUpload:null,navigator:{onLine:true},signedIn:()=>true,sheetId:()=> 'X',syncCfg:{url:'X'},lastFailure:'',FitcoExtras:{},ls:{set(){}},retryN:0,clearTimeout(){},retryTimer:0,hideWarn(){},needPull:false,pill(){},tab:'workout',safeRemote(){},knownSheet:()=>true,storeGroup(){},scheduleRetry(){},handleErr(e){warnings.push(e)},$:()=>({textContent:''}),appendRows:async(rows,review)=>{calls.push([rows[0][0],review]);if(rows===first.rows)await ready;else throw {code:'paused'}}});
 vm.runInContext(src.slice(a,b),c);
 const one=c.flush('Review',first);await c.flush('Review',first);assert.deepEqual(calls,[['first',true]]);release();await one;
 assert.deepEqual(calls,[['first',true],['second',false]]);assert.equal(c.queue.length,1);assert.equal(c.queue[0],second);assert.equal(warnings.length,1);
});

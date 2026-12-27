/* DS-03 + DS-04: real setup/write functions, isolated fake Drive/Sheets. */
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{webcrypto}=require('node:crypto'),{Sheet,phone,T}=require('./pretend-sheet.cjs');
function driveFixture(){
 let now=1700000000000,posts=0,visible=false,fail='lost',storageFail=false,created=false;
 const map=new Map(),id='synthetic-sheet-id-0000000001',requests=[];
 const start=()=>{
  const w={FitcoGuard:{identity:async()=> 'fixture@example.invalid',owner:()=>({email:'fixture@example.invalid'})},FitcoAuth:{token:()=> 'fixture-token'}};
  return vm.runInNewContext(fs.readFileSync('core.js','utf8').split('/* 2.3.3')[0]+'\nwindow.FitcoCore',{window:w,FitcoFlags:{me:()=>({email:'fixture@example.invalid',linked:false})},navigator:{},URLSearchParams,TextEncoder,crypto:webcrypto,AbortSignal,Date:{now:()=>now},localStorage:{getItem:k=>map.get(k)||null,setItem:(k,v)=>{if(storageFail)throw Error('storage full');map.set(k,v)},removeItem:k=>map.delete(k)},fetch:async(u,o)=>{
   requests.push(o.method||'GET');if(o.method==='POST'){posts++;
    if(fail==='lost'){created=true;throw Error('reply lost after commit')}
    if(fail==='http')return {ok:false,status:408};
    created=true;return {ok:true,json:async()=>({id})};
   }return {ok:true,json:async()=>({files:visible&&created?[{id,ownedByMe:true}]:[]})};
  }})
 };
 return {start,map,requests,id,posts:()=>posts,advance:ms=>now+=ms,visible:v=>visible=v,fail:v=>fail=v,storageFail:v=>storageFail=v};
}
test('DS-03 lost reply + delayed empty listings never authorize a second POST, including restart',async()=>{
 const f=driveFixture();await assert.rejects(f.start().createSheet('fixture-token','Synthetic'));assert.equal(f.posts(),1);
 f.advance(119000);await assert.rejects(f.start().createSheet('fixture-token','Synthetic'));assert.equal(f.posts(),1);
 f.advance(2000);f.fail('none');await assert.rejects(f.start().createSheet('fixture-token','Synthetic'));assert.equal(f.posts(),1);
 f.advance(30*86400000);await assert.rejects(f.start().createSheet('fixture-token','Synthetic'));assert.equal(f.posts(),1);
 f.visible(true);assert.match(await f.start().createSheet('fixture-token','Synthetic'),new RegExp(f.id));assert.equal(f.posts(),1);
});
test('DS-03 ambiguous HTTP failure is not evidence of absence; no elapsed-time retry',async()=>{
 const f=driveFixture();f.fail('http');await assert.rejects(f.start().createSheet('fixture-token','Synthetic'));f.advance(121000);f.fail('none');await assert.rejects(f.start().createSheet('fixture-token','Synthetic'));assert.equal(f.posts(),1)
});
test('DS-03 storage failure issues no POST, successful setup and discovery remain available',async()=>{
 const f=driveFixture();f.storageFail(true);await assert.rejects(f.start().createSheet('fixture-token','Synthetic'));assert.equal(f.posts(),0);
 f.storageFail(false);f.fail('none');assert.match(await f.start().createSheet('fixture-token','Synthetic'),new RegExp(f.id));assert.equal(f.posts(),1);
 f.visible(true);assert.match(await f.start().findSheet('fixture-token'),new RegExp(f.id));assert.equal(f.posts(),1);
});
const row=(id,i,kind='Set',weight=100)=>[id,1,'2026-12-26',1,1,1,'No','d0','Day','lift','Synthetic lift','Chest',kind,i,weight,8,'No','','p1','',''];
const mk=()=>{const s=new Sheet(),p=phone(s,'A',()=>0),before=row('unrelated',1);s.add(T.log,[before]);const calls=[],original=s.call.bind(s);s.call=async(u,o)=>{calls.push(o?.method||'GET');return original(u,o)};return {s,p,before,calls,original}};
async function append(p,rows){
 if(!p.c.queue.length){p.c.queue=p.app.addOperation(p.c.queue,{t:'append',rows});p.c.storeGroup({'tfc-queue':p.c.queue})}
 return p.flush();
}
const values=s=>s.read(T.log).slice(1).map(r=>[r[0],r[12],r[13],r[14]]);
test('DS-04 partial pre-existing version is not mistaken for complete or overwritten',async()=>{
 const {s,p,calls}=mk();s.add(T.log,[row('s',1)]);
 await assert.rejects(append(p,[row('s',1),row('s',2),row('s',3)]),e=>e.code==='paused');assert.ok(!calls.includes('POST'));assert.deepEqual(values(s),[['unrelated','Set',1,100],['s','Set',1,100]]);
});
test('DS-04 fresh append verifies all rows afterwards; exact retry has zero writes',async()=>{
 const {s,p,calls}=mk(),rows=[row('s',1),row('s',2),row('s',1,'Drop',80)];
 await append(p,rows);assert.equal(calls.filter(x=>x==='POST').length,1);assert.equal(calls.at(-1),'GET');assert.equal(values(s).length,4);
 calls.length=0;await append(p,rows);assert.ok(!calls.includes('POST'));assert.equal(values(s).length,4);
});
test('DS-04 conflicting, duplicate, extra rows or duplicate expected identity never acknowledge',async()=>{
 for(const actual of [[row('s',1,'Set',99)],[row('s',1),row('s',1)],[row('s',1),row('s',2)]]){
  const {s,p,calls}=mk();s.add(T.log,actual);await assert.rejects(append(p,[row('s',1)]),e=>e.code==='paused');assert.ok(!calls.includes('POST'));assert.equal(values(s).length,1+actual.length);
 }
 const {p,calls}=mk();await assert.rejects(append(p,[row('s',1),row('s',1)]),e=>e.code==='paused');assert.ok(!calls.includes('POST'));
});
test('DS-04 truncated acknowledged append cannot release correction predecessor; complete replay does not duplicate',async()=>{
 const {s,p,original}=mk(),wanted=[row('corrected',1),row('corrected',2)];
 s.add(T.log,[row('previous',1)]);let posts=0;s.call=async(u,o)=>{if(o?.method==='POST'){posts++;s.add(T.log,[wanted[0]]);return {}}return original(u,o)};
 p.c.queue=[{t:'append',rows:wanted,appendAttempted:false},{t:'unlog',id:'previous',v:1}];
 await assert.rejects(p.flush(),e=>e.code==='paused');assert.equal(p.c.queue.length,2);assert.ok(values(s).some(r=>r[0]==='previous'));assert.equal(posts,1);
 await assert.rejects(p.flush(),e=>e.code==='paused');assert.equal(posts,1);assert.equal(p.c.queue.length,2);
 s.add(T.log,[wanted[1]]);s.call=original;await p.flush();assert.equal(p.c.queue.length,0);assert.deepEqual(values(s),[['unrelated','Set',1,100],['corrected','Set',1,100],['corrected','Set',2,100]]);
});
test('DS-04 committed append lost reply is acknowledged only by complete replay, not another POST',async()=>{
 const {s,p,original}=mk(),wanted=[row('s',1),row('s',2)];let posts=0;s.call=async(u,o)=>{if(o?.method==='POST'){posts++;await original(u,o);throw Error('lost response')}return original(u,o)};
 await assert.rejects(append(p,wanted));s.call=async(u,o)=>{if(o?.method==='POST')posts++;return original(u,o)};
 await append(p,wanted);assert.equal(posts,1);assert.equal(values(s).length,3)
});
test('DS-03 legacy pending and known-ID markers never authorize create when listing is empty',async()=>{
 for(const marker of ['pending','pending:1','synthetic-old-sheet-id-00001']){
  const f=driveFixture();await f.start().findSheet('fixture-token');const key='fitco-create-'+await f.start().digest('fitco-setup-v1:fixture@example.invalid');f.map.set(key,marker);
  f.fail('none');await assert.rejects(f.start().createSheet('fixture-token','Synthetic'));assert.equal(f.posts(),0);assert.equal(f.map.get(key),marker);
 }
});
test('DS-04 failed authoritative readback leaves queued correction predecessor intact; reread succeeds without POST',async()=>{
 const {s,p,original}=mk(),wanted=[row('next',1),row('next',2)];s.add(T.log,[row('previous',1)]);let posts=0,fail=false;
 s.call=async(u,o)=>{if(u.includes(':append')){posts++;const r=await original(u,o);fail=true;return r}if(fail)throw Error('readback reply lost');return original(u,o)};
 p.c.queue=[{t:'append',rows:wanted,appendAttempted:false},{t:'unlog',id:'previous',v:1}];await assert.rejects(p.flush());assert.equal(p.c.queue.length,2);assert.ok(values(s).some(r=>r[0]==='previous'));
 fail=false;await p.flush();assert.equal(posts,1);assert.equal(p.c.queue.length,0);assert.deepEqual(values(s),[['unrelated','Set',1,100],['next','Set',1,100],['next','Set',2,100]]);
});
test('DS-04 checks full owned fields; order independent and missing trailing blank cells equivalent',async()=>{
 const {s,p,calls}=mk(),a=row('s',1),b=row('s',2);a[17]='note with exact spaces ';a[19]=2;a[20]='Reps left 3, pump 1, workload 1, recovery 0';s.add(T.log,[b,a]);
 await append(p,[a,b]);assert.ok(!calls.includes('POST'));
 a[17]='changed note';await assert.rejects(append(p,[a,b]),e=>e.code==='paused');assert.ok(!calls.includes('POST'));assert.equal(s.read(T.log).find(r=>r[0]==='s'&&r[13]===1)[17],'note with exact spaces ');
});
test('DS-04 ambiguous committed append but delayed all-absent read cannot dispatch twice, even after reopen',async()=>{
 const {s,p,original}=mk(),wanted=[row('s',1),row('s',2)];let posts=0,hidden=true;
 s.call=async(u,o)=>{if(u.includes(':append')){posts++;await original(u,o);throw Error('ambiguous committed response')}const r=await original(u,o);if(hidden&&r.values)r.values=r.values.filter(x=>x[0]!=='s');return r};
 await assert.rejects(append(p,wanted));assert.equal(posts,1);
 const stored=p.c.ls.get('tfc-queue');assert.equal(stored[0].appendAttempted,true);const reopened=phone(s,'A',()=>0);reopened.c.queue=stored;
 await assert.rejects(reopened.flush(),e=>e.code==='paused'&&/No second upload/.test(e.message));assert.equal(posts,1);assert.equal(reopened.c.queue.length,1);
 hidden=false;await reopened.flush();assert.equal(posts,1);assert.equal(reopened.c.queue.length,0);assert.equal(values(s).length,3)
});
test('DS-04 definitely not dispatched may retry; offline new job is marked unattempted and uploads eventually',async()=>{
 const {s,p,original}=mk(),wanted=[row('s',1),row('s',2)];let posts=0,preflight=true;
 p.c.queue=p.app.addOperation([],{t:'append',rows:wanted});p.c.storeGroup({'tfc-queue':p.c.queue});
 p.online=false;await p.flush();assert.equal(p.c.ls.get('tfc-queue')[0].appendAttempted,false);
 s.call=async(u,o)=>{if(u.includes(':append')){if(preflight)throw {code:'auth',notDispatched:true};posts++}return original(u,o)};
 p.online=true;await assert.rejects(p.flush(),e=>e.notDispatched===true);assert.equal(posts,0);assert.equal(p.c.ls.get('tfc-queue')[0].appendAttempted,false);
 preflight=false;await p.flush();assert.equal(posts,1);assert.equal(values(s).length,3);assert.equal(p.c.queue.length,0)
});
test('DS-04 legacy unsent workout and correction remain locally queued when all absent; complete legacy readback can finish',async()=>{
 const {s,p,original}=mk(),wanted=[row('old-unsent',1),row('old-unsent',2)];s.add(T.log,[row('previous',1)]);
 const legacy=[{t:'append',rows:wanted,sheet:'X'},{t:'unlog',id:'previous',v:1,sheet:'X'}];p.c.queue=legacy;p.c.storeGroup({'tfc-queue':legacy});
 let posts=0;s.call=async(u,o)=>{if(u.includes(':append'))posts++;return original(u,o)};
 await assert.rejects(p.flush(),e=>e.code==='paused'&&/older app/.test(e.message));assert.equal(posts,0);assert.deepEqual(JSON.parse(JSON.stringify(p.c.ls.get('tfc-queue'))),legacy);assert.ok(values(s).some(r=>r[0]==='previous'));
 s.add(T.log,wanted);await p.flush();assert.equal(posts,0);assert.equal(p.c.queue.length,0);assert.equal(values(s).length,3)
});
test('DS-04 storage failure while persisting attempt marker emits no append; queued rows survive',async()=>{
 const {p,calls}=mk(),wanted=[row('s',1)];const store=p.c.storeGroup;p.c.storeGroup=x=>{if(x['tfc-queue']?.[0]?.appendAttempted===true)throw {code:'quota_exceeded'};return store(x)};
 await assert.rejects(append(p,wanted),e=>e.code==='quota_exceeded');assert.ok(!calls.includes('POST'));assert.equal(p.c.queue.length,1);assert.equal(p.c.ls.get('tfc-queue')[0].appendAttempted,false)
});
test('DS-04 empty append cannot falsely acknowledge a correction and delete its predecessor',async()=>{
 const {s,p,calls}=mk();s.add(T.log,[row('previous',1)]);p.c.queue=[{t:'append',rows:[],appendAttempted:false},{t:'unlog',id:'previous',v:1}];
 await assert.rejects(p.flush(),e=>e.code==='paused');assert.equal(p.c.queue.length,2);assert.equal(calls.length,0);assert.ok(values(s).some(r=>r[0]==='previous'))
});

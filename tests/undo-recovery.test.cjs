/* DS-01: exercise the production removeRows and FitcoMerge against a fake Sheet and actual recovery key shape. */
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {Sheet,phone,T}=require('./pretend-sheet.cjs'),KEY='tfc-rescue';
const row=(id,i,program='p1')=>[id,1,'',1,1,1,'No','d0','','x'+i,'','','Set',i+1,100,8,'No','',program];
const log=s=>s.read(T.log).slice(1).map(r=>r[0]+':'+r[9]);
const seed=(ids=['a','b','c','d'])=>{const s=new Sheet();s.add(T.log,ids.flatMap(id=>[row(id,0),row(id,1)]));return s};
const target={t:'unlog',id:'b'};
const reopen=(s,p)=>{const q=phone(s,'A',()=>0),raw=p.c.localStorage.getItem(KEY);if(raw!=null)q.c.localStorage.setItem(KEY,raw);return q};
function interruption(s){
 const call=s.call.bind(s);let writes=0,closed=false;
 s.call=async(u,o)=>{if(closed)throw Error('phone closed');if(u===':batchUpdate'){writes++;s.tabs[T.log].splice(1,2);await call(u,o);closed=true;throw Error('reply lost')};return call(u,o)};
 return {restore:()=>{s.call=call},writes:()=>writes};
}
test('failed checkpoint write: compound stale-row/closed-app fixture emits zero deletes',async()=>{
 const s=seed(),p=phone(s,'A',()=>0),before=log(s),int=interruption(s);
 const set=p.c.localStorage.setItem;p.c.localStorage.setItem=(k,v)=>{if(k===KEY)throw Error('fixture quota exceeded');return set(k,v)};
 let err;try{await p.app.removeRows(target)}catch(e){err=e}finally{int.restore()}
 assert.equal(int.writes(),0,'remote delete is forbidden until checkpoint is durable');
 assert.equal(err?.code,'quota_exceeded');assert.deepEqual(log(s),before);
 const q=reopen(s,p);await q.app.removeRows(target);assert.deepEqual(log(s),['a:x0','a:x1','c:x0','c:x1','d:x0','d:x1']);
});
test('silent checkpoint write failure also emits zero deletes',async()=>{
 const s=seed(),p=phone(s,'A',()=>0),before=log(s),set=p.c.localStorage.setItem;let writes=0,call=s.call.bind(s);
 p.c.localStorage.setItem=(k,v)=>{if(k!==KEY)set(k,v)};
 s.call=async(u,o)=>{if(u===':batchUpdate')writes++;return call(u,o)};
 await assert.rejects(p.app.removeRows(target),e=>e.code==='quota_exceeded');assert.equal(writes,0);assert.deepEqual(log(s),before);
});
test('lost delete reply, reload from durable checkpoint and recover unrelated sets without duplication',async()=>{
 const s=seed(),p=phone(s,'A',()=>0),int=interruption(s);
 await assert.rejects(p.app.removeRows(target));assert.equal(int.writes(),1);assert.ok(p.c.localStorage.getItem(KEY));assert.deepEqual(log(s),['b:x0','b:x1','d:x0','d:x1']);
 int.restore();const q=reopen(s,p);await q.app.removeRows(target);
 assert.deepEqual(log(s).sort(),['c:x0','c:x1','d:x0','d:x1']);assert.equal(q.c.localStorage.getItem(KEY),null);
 await q.app.removeRows(target);assert.deepEqual(log(s).sort(),['c:x0','c:x1','d:x0','d:x1']);
});
test('recovery append acknowledgement without actual restored rows must not clear checkpoint',async()=>{
 const s=seed(),p=phone(s,'A',()=>0),int=interruption(s);await assert.rejects(p.app.removeRows(target));int.restore();
 const q=reopen(s,p),call=s.call.bind(s);let delayed=0;
 s.call=async(u,o)=>{if(u.includes(':append')){delayed++;return{fixture:'response but no restored row'}}return call(u,o)};
 await assert.rejects(q.app.removeRows(target),e=>e.code==='net');assert.equal(delayed,1);assert.ok(q.c.localStorage.getItem(KEY));assert.ok(log(s).includes('b:x0'),'predecessor/target retained until rescue is verified');
 s.call=call;const r=reopen(s,q);await r.app.removeRows(target);assert.deepEqual(log(s).sort(),['c:x0','c:x1','d:x0','d:x1']);assert.equal(r.c.localStorage.getItem(KEY),null);
});
test('mismatched/corrupt recovery record is preserved; no different Undo may destroy recovery evidence',async()=>{
 for(const raw of ['{broken',JSON.stringify({sheet:'different',id:'b',rows:[]}),JSON.stringify({sheet:'X',id:'c',rows:[]})]){
  const s=seed(),p=phone(s,'A',()=>0),before=log(s);p.c.localStorage.setItem(KEY,raw);
  await assert.rejects(p.app.removeRows(target),e=>e.code==='paused');assert.equal(p.c.localStorage.getItem(KEY),raw);assert.deepEqual(log(s),before);
 }
});
test('correction removes only the explicitly identified predecessor version',async()=>{
 const s=seed(['a','s~1','s~2','d']),p=phone(s,'A',()=>0);
 await p.app.removeRows({t:'unlog',id:'s~1',v:1});assert.deepEqual(log(s),['a:x0','a:x1','s~2:x0','s~2:x1','d:x0','d:x1']);assert.equal(p.c.localStorage.getItem(KEY),null);
});
test('large history recovery record still includes every pre-write row, not a narrow window',async()=>{
 const s=seed(Array.from({length:230},(_,i)=>'work'+i)),p=phone(s,'A',()=>0);let checkpoint,call=s.call.bind(s);
 s.call=async(u,o)=>{if(u===':batchUpdate')checkpoint=JSON.parse(p.c.localStorage.getItem(KEY));return call(u,o)};
 const before=s.read(T.log);await p.app.removeRows({t:'unlog',id:'work115'});assert.deepEqual(checkpoint.rows,before);assert.equal(log(s).length,458);
});
test('actual flush leaves the Undo job waiting and does not retry a quota-failed checkpoint automatically',async()=>{
 const s=seed(),p=phone(s,'A',()=>0),before=log(s);p.c.localStorage.setItem=(k,v)=>{if(k===KEY)throw Error('fixture quota')};
 const src=fs.readFileSync('fitness.html','utf8'),start=src.indexOf('async function flush('),end=src.indexOf('function handleErr(',start);
 assert.ok(start>=0&&end>start,'production flush extraction must find the complete function');const code=src.slice(start,end);
 let writes=0,timers=0,handled;const call=s.call.bind(s);s.call=async(u,o)=>{if(u===':batchUpdate')writes++;return call(u,o)};
 const c=vm.createContext({window:{},workoutAccess:()=>true,loading:false,settingUp:false,flushing:false,queue:[target],activeUpload:null,navigator:{onLine:true},signedIn:()=>true,sheetId:()=> 'X',syncCfg:{url:'fixture'},lastFailure:'',FitcoExtras:{},ls:{set(){}},retryN:0,clearTimeout(){},retryTimer:0,hideWarn(){},needPull:false,pill(){},tab:'workout',safeRemote(){},knownSheet:()=>true,storeGroup(){throw Error('must not dequeue')},scheduleRetry(){timers++},handleErr(e){handled=e},removeRows:op=>p.app.removeRows(op)});
 vm.runInContext(code,c);await vm.runInContext('flush()',c);
 assert.equal(c.flushing,false);assert.equal(handled.code,'quota_exceeded');assert.equal(c.queue.length,1);assert.equal(timers,0);assert.equal(writes,0);assert.deepEqual(log(s),before);
});

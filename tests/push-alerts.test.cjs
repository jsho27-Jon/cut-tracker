/* What the phone shows when a push arrives: the words inside it (Coaches Nudge, Smart Drift), or the fixed reminder it asks the server for. */
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function phone({next={title:'Weigh-in',body:'Time to weigh in.',tag:'weigh',url:'./#remind=weigh'},later}={}){
 const on={},shown=[],asked=[],opened=[],store=new Map([['push-cfg',{json:async()=>({url:'https://push.example'})}]]),kept=new Map();
 const self={addEventListener:(k,f)=>{on[k]=f},importScripts(){},registration:{scope:'https://app.example/',showNotification:async(t,o)=>shown.push([t,o]),pushManager:{getSubscription:async()=>({endpoint:'https://p.example/1'})}},clients:{matchAll:async()=>[],openWindow:async u=>opened.push(u)}};
 const box={self,importScripts(){},URL,Response:class{static error(){return {ok:false,type:'error'}}},crypto,Uint8Array,Array,console,encodeURIComponent,
  caches:{open:async n=>({match:async k=>n==='fitco-push-cfg'?store.get(k):kept.get(k),put:async(k,v)=>kept.set(k,v)}),keys:async()=>[],match:async k=>kept.get(k)},
  fetch:async u=>{u=String(u.url||u);asked.push(u);if(later&&u.includes('gym'))return later();return {ok:true,json:async()=>next}}};
 vm.runInNewContext(fs.readFileSync('sw.js','utf8'),box);
 const push=async data=>{let done;on.push({data:data===undefined?null:{json:()=>JSON.parse(data)},waitUntil:p=>{done=p}});await done;return shown.at(-1)};
 return {push,shown,asked,opened,kept,on};
}
test('a nudge shows its own name and words, and asks nobody',async()=>{const p=phone(),[t,o]=await p.push(JSON.stringify({own:true,title:'Weigh In Tomorrow',body:'Get the scale out.',url:'./',tag:'nudge-a-2026-12-24'}));assert.deepEqual([t,o.body,o.tag,o.data.url],['Weigh In Tomorrow','Get the scale out.','nudge-a-2026-12-24','./']);assert.deepEqual(p.asked,[])});
test('two at the same minute stay two, a repeat of one replaces itself',async()=>{const p=phone(),one={own:true,title:'A',body:'',tag:'nudge-a-1'};await p.push(JSON.stringify(one));await p.push(JSON.stringify({...one,title:'B',tag:'nudge-b-1'}));await p.push(JSON.stringify(one));assert.deepEqual(new Set(p.shown.map(x=>x[1].tag)).size,2)});
test('the fixed reminders work as before: an empty push asks the server',async()=>{const p=phone(),[t,o]=await p.push();assert.deepEqual([t,o.body,o.tag,o.data.url],['The Fit Company','Weigh-in · Time to weigh in.','weigh','./#remind=weigh']);assert.equal(p.asked.length,1)});
test('words that cannot be read fall back to the usual reminder, and an address outside the app is never opened',async()=>{let p=phone();assert.equal((await p.push('not json'))[0],'The Fit Company');p=phone();assert.equal((await p.push('{"title":"x"}'))[0],'The Fit Company');p=phone();assert.equal((await p.push(JSON.stringify({own:true,title:'x',url:'https://evil.example/'})))[1].data.url,'./')});
test('a tap on an alert opens Food or Workout',async()=>{const p=phone();for(const go of ['food','workout']){let done;p.on.notificationclick({notification:{close(){},data:{url:'./#remind='+go}},waitUntil:x=>{done=x}});await done}assert.deepEqual(p.opened,['https://app.example/#remind=food','https://app.example/#remind=workout'])});
test('the gym picture is checked before it is shown, then kept',async()=>{
 const bytes=fs.readFileSync('gym.webp'),answer=b=>()=>{const r={ok:true,clone:()=>r,arrayBuffer:async()=>b.buffer.slice(b.byteOffset,b.byteOffset+b.length)};return r};
 const get=async p=>{let r;p.on.fetch({request:{method:'GET',url:'https://app.example/gym.webp'},respondWith:x=>{r=x}});return r};
 let p=phone({later:answer(bytes)});assert.equal((await get(p)).ok,true);assert.ok(p.kept.has('gym.webp'));await get(p);assert.equal(p.asked.length,1,'the second time it comes from the phone');
 p=phone({later:answer(Buffer.from('something else'))});assert.equal((await get(p)).ok,false);assert.equal(p.kept.size,0);
});
test('an update keeps a picked picture, and downloads none for anybody else',async()=>{
 const file=b=>{const r={ok:true,clone:()=>r,arrayBuffer:async()=>b.buffer.slice(b.byteOffset,b.byteOffset+b.length)};return r};
 const install=async old=>{
  const on={},fresh=new Map(),asked=[];const self={APP_VERSION:'9.9.9',addEventListener:(k,f)=>{on[k]=f},registration:{scope:'https://app.example/'}};
  vm.runInNewContext(fs.readFileSync('sw.js','utf8'),{self,importScripts(){},URL,crypto,Uint8Array,Array,Error,caches:{open:async()=>({match:async k=>fresh.get(k),put:async(k,v)=>fresh.set(k,v)}),match:async k=>old.get(k)},fetch:async p=>{asked.push(p);return file(fs.readFileSync(p))}});
  let done;on.install({waitUntil:p=>{done=p}});await done;return {fresh,asked};
 };
 let r=await install(new Map());assert.equal(r.fresh.has('gym.webp'),false);assert.ok(!r.asked.includes('gym.webp'));assert.ok(r.fresh.has('index.html')&&r.fresh.has('tracker-alerts.js'));
 r=await install(new Map([['gym.webp',file(fs.readFileSync('gym.webp'))]]));assert.equal(r.fresh.has('gym.webp'),true);assert.ok(!r.asked.includes('gym.webp'),'taken from the phone');
 r=await install(new Map([['gym.webp',file(Buffer.from('an older picture'))]]));assert.equal(r.fresh.has('gym.webp'),false,'a different picture is not carried over');
});

const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),{test}=require('node:test');
const source=fs.readFileSync('shell.js','utf8');
const start=source.indexOf('function opening(firstPage,words)'),end=source.indexOf('const withName=',start);
assert.ok(start>=0&&end>start);
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(calm=false){
 const timers=[],attrs=new Map(),states=[];
 const hello={hidden:false,className:'',classList:{add:k=>states.push(k)},setAttribute:(k,v)=>attrs.set(k,v)};
 const root={classList:{remove:k=>states.push('remove:'+k)}},line={textContent:'',classList:{toggle(){} }};
 const w={hello,root,$:()=>line,FG:{paint:(el,m)=>{el.textContent=m.text},fit:()=>{},spoken:m=>m.text.replace(m.emoji,'').trim()},matchMedia:()=>({matches:calm}),setTimeout:(fn,ms)=>{timers.push({fn,ms});},reveal:()=>{hello.hidden=true;}};
 vm.createContext(w);vm.runInContext(source.slice(start,end)+'\nthis.open=opening;',w);
 return {w,timers,hello,states,attrs,line};
}
test('visible workout greeting holds 2500 ms (3000 with reduced motion), then fades',async()=>{
 for(const calm of [false,true]){
  const x=fixture(calm);x.w.open(Promise.resolve(),'Lift time');
  assert.equal(x.timers[0].ms,calm?3000:2500);
  assert.equal(x.line.textContent,'Lift time');assert.equal(x.hello.hidden,false);
  await tick();assert.deepEqual(x.states,[]);
  x.timers[0].fn();await tick();assert.deepEqual(x.states,['remove:boot','gone']);
  assert.equal(x.timers[1].ms,calm?0:280);x.timers[1].fn();assert.equal(x.hello.hidden,true);
 }
});
test('skip by tap or keyboard never reveals before the first page is ready',async()=>{
 for(const key of [null,'Enter',' ','Escape']){
  const x=fixture();let pageReady;const page=new Promise(r=>{pageReady=r;});x.w.open(page,'Lift time');
  if(key===null)x.hello.onclick({target:{closest:()=>null}});
  else x.hello.onkeydown({key,preventDefault(){}});
  await tick();assert.deepEqual(x.states,[]);assert.equal(x.hello.hidden,false);
  pageReady();await tick();assert.deepEqual(x.states,['remove:boot','gone']);x.timers.at(-1).fn();assert.equal(x.hello.hidden,true);
 }
});
test('disabled greeting has no words and no deliberate hold',async()=>{
 const x=fixture();x.w.open(Promise.resolve(),'');assert.equal(x.timers[0].ms,0);assert.equal(x.line.textContent,'');assert.equal(x.attrs.has('role'),false);
 x.timers[0].fn();await tick();x.timers.at(-1).fn();assert.equal(x.hello.hidden,true);
});

test('fresh contextual splash keeps the approved hold and accessible skip label',async()=>{
 for(const calm of [false,true]) {
  const x=fixture(calm);x.w.open(Promise.resolve(),{text:'Happy holidays 🎄',emoji:'🎄'});
  assert.equal(x.line.textContent,'Happy holidays 🎄');assert.equal(x.attrs.get('aria-label'),'Happy holidays. Skip welcome');
  assert.equal(x.timers[0].ms,calm?3000:2500);await tick();assert.deepEqual(x.states,[]);
  x.timers[0].fn();await tick();assert.deepEqual(x.states,['remove:boot','gone']);
  assert.equal(x.timers[1].ms,calm?0:280);x.timers[1].fn();assert.equal(x.hello.hidden,true);
 }
});

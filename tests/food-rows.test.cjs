/* REL-03: a food save never costs another entry, whatever other devices do at the same moment.
   Runs the real saving code against a pretend Sheet, with random actions between every request. */
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{test}=require('node:test');
const page=fs.readFileSync('tracker.html','utf8'),from=page.indexOf('const keyText = (tab, v)'),to=page.indexOf('async function sheetReadAll(light)');
const photos=[page.indexOf('// All FoodPhotos writes'),page.indexOf('/* ---- changing rows safely')];assert.ok(from>0&&to>from&&photos[0]>from);
const code=page.slice(from,photos[0])+page.slice(photos[1],to)+'\n;({changeRows,sheetDelete,finishRescue,LS_RESCUE})';
const seeded=n=>()=>{n=n+0x6D2B79F5|0;let t=Math.imul(n^n>>>15,1|n);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
const cols=['id','day','name','grams'];
class Sheet{
  constructor(rows){this.rows=[cols.slice(),...rows];this.between=()=>{};this.fail=()=>false;this.requests=0}
  range(a){const m=/!([A-Z])(\d+)(?::([A-Z])(\d*))?$/.exec(a),c=x=>x.charCodeAt(0)-65;return{r0:+m[2]-1,r1:m[3]?(m[4]?+m[4]-1:Infinity):+m[2]-1,c0:c(m[1]),c1:c(m[3]||m[1])}}
  get(a){const x=this.range(a),out=this.rows.slice(x.r0,x.r1===Infinity?undefined:x.r1+1).map(r=>r.slice(x.c0,x.c1+1));while(out.length&&!out.at(-1).some(v=>v))out.pop();return out}
  put(a,v){const x=this.range(a);v.forEach((row,i)=>{const n=x.r0+i;while(this.rows.length<=n)this.rows.push(['','','','']);row.forEach((c,j)=>{if(c!=null)this.rows[n][x.c0+j]=c})})}
  add(v){const gap=this.rows.findIndex((r,i)=>i&&!r.some(c=>c));this.rows.splice(gap<0?this.rows.length:gap,0,...v.map(r=>r.slice()))}
  live(){return this.rows.slice(1).filter(r=>r[0])}
}
function phone(sheet,random,wait=async()=>{}){
  const store=new Map(),box={SHEETS:'s/',SHEET_ID:()=>'X',CFG:{},DATE_KEYED:new Set(),SCHEMA:{F:{key:'id',cols}},SHEETMETA:{F:{headers:cols}},colL:n=>String.fromCharCode(65+n),q:t=>t,Map,Set,Math:Object.assign(Object.create(Math),{random}),JSON,String,Promise,encodeURIComponent,Error,
    NetError:class extends Error{},sleep:async()=>{},sheetRow:async(t,rec)=>cols.map(c=>String(rec[c]??'')),loadJSON:k=>store.has(k)?JSON.parse(store.get(k)):null,localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},
    gfetch:async(url,opts={})=>{
      await wait();sheet.between();sheet.requests++;const u=decodeURIComponent(url),b=opts.body&&JSON.parse(opts.body);
      if(sheet.fail(u,b,'before'))throw Error('closed');let out={};
      if(u.includes(':append'))sheet.add(b.values);else if(u.includes('values:batchUpdate'))b.data.forEach(d=>sheet.put(d.range,d.values));
      else if(u.includes('batchGet'))out={valueRanges:u.split('ranges=').slice(1).map(x=>({values:sheet.get(x.replace(/&$/,''))}))};else out={values:sheet.get(u)};
      if(sheet.fail(u,b,'after'))throw Error('closed');return JSON.parse(JSON.stringify(out));
    }};
  return {...vm.runInNewContext(code,box),store};
}
const food=(n,g='100')=>['e'+n,'2026-12-22','Food '+n,g],record=(id,g)=>({id,day:'2026-12-22',name:'Food '+id.slice(1),grams:g});
test('an old app version removes a row at any moment of a save, a delete or a batch: nothing else is lost',async()=>{
  let shifted=0,back=0;const run0=+process.env.RUNS||3000;
  for(let run=0;run<run0;run++){
    const random=seeded(run),pick=n=>Math.floor(random()*n),size=3+pick(8),sheet=new Sheet(Array.from({length:size},(_,i)=>food(i))),p=phone(sheet,random);
    const ids=sheet.live().map(r=>r[0]),mine=new Map(),removed=new Set();let left=1+pick(2),at=pick(5),step=0;
    while(mine.size<1+pick(3)){const id=ids[pick(size)];mine.set(id,random()<.3?null:record(id,'250'))}
    sheet.between=()=>{if(step++<at||!left||random()<.3)return;const rows=sheet.live();if(!rows.length)return;left--;shifted++;const gone=rows[pick(rows.length)];removed.add(gone[0]);sheet.rows.splice(sheet.rows.indexOf(gone),1)};
    await p.changeRows('F',mine);const now=new Map(sheet.live().map(r=>[r[0],r]));
    assert.equal(now.size,sheet.live().length,'run '+run+': an entry is there twice');
    for(const id of ids){
      if(mine.has(id)){if(mine.get(id)&&removed.has(id))continue;if(mine.get(id))assert.equal(now.get(id)?.[3],'250','run '+run+': the change is missing');else assert.ok(!now.has(id),'run '+run+': the delete is missing')}
      else if(!removed.has(id))assert.deepEqual(now.get(id),food(id.slice(1)),'run '+run+': lost '+id);
      else if(now.has(id))back++;
    }
  }
  assert.ok(shifted>run0*.7);/* When it is impossible to tell, the entry is kept. Seeing a deleted food again is better than losing one. */
  assert.ok(back<shifted*.25,'removed entries that came back: '+back+' of '+shifted);
});
test('three current phones save, add and delete at the same moment: every change is kept',async()=>{
  for(let run=0;run<1500;run++){
    const random=seeded(run+9e5),pick=n=>Math.floor(random()*n),sheet=new Sheet(Array.from({length:9},(_,i)=>food(i))),wait=async()=>{for(let i=pick(6);i--;)await null};
    await Promise.all([0,1,2].map(async n=>{const p=phone(sheet,random,wait);await p.changeRows('F',new Map([['e'+n*3,record('e'+n*3,'25'+n)],['e'+(n*3+1),null],['new'+n,{...record('e0','9'),id:'new'+n}]]))}));
    const now=new Map(sheet.live().map(r=>[r[0],r[3]]));assert.equal(sheet.live().length,9);
    for(const n of [0,1,2]){assert.equal(now.get('e'+n*3),'25'+n);assert.ok(!now.has('e'+(n*3+1)));assert.equal(now.get('e'+(n*3+2)),'100');assert.equal(now.get('new'+n),'9')}
  }
});
test('the app closes halfway through a save that hit another entry: the next save puts it back',async()=>{
  const sheet=new Sheet([0,1,2,3].map(n=>food(n))),random=seeded(1),p=phone(sheet,random);let hit=false;
  sheet.between=()=>{if(!hit&&p.store.has(p.LS_RESCUE)){hit=true;sheet.rows.splice(1,1)}};sheet.fail=(u,b,when)=>when==='after'&&u.includes('values:batchUpdate');
  await assert.rejects(p.changeRows('F',new Map([['e1',record('e1','250')]])));assert.ok(!sheet.live().some(r=>r[0]==='e2'),'the test did not hit another entry');
  sheet.fail=()=>false;await p.changeRows('F',new Map([['e1',record('e1','250')]]));
  assert.deepEqual(sheet.live().map(r=>r[0]+r[3]).sort(),['e1250','e2100','e3100']);assert.equal(p.store.size,0);
});
test('a row that was emptied keeps its place, and a quiet save takes few requests',async()=>{
  const sheet=new Sheet([0,1,2].map(n=>food(n))),p=phone(sheet,seeded(2));assert.equal(await p.sheetDelete('F','e1'),'deleted');
  assert.deepEqual(sheet.rows[2],['','(removed)','','']);assert.equal(await p.sheetDelete('F','e1'),'already-gone');
  sheet.requests=0;await p.changeRows('F',new Map([['e9',record('e9','1')]]));assert.equal(sheet.requests,2);assert.equal(sheet.live().length,3);
  sheet.requests=0;await p.changeRows('F',new Map([['e0',record('e0','2')]]));assert.equal(sheet.requests,4);
});
test('DS-01 food checkpoint quota: no positional overwrite or unrelated row loss',async()=>{
 const sheet=new Sheet([0,1,2,3].map(n=>food(n))),p=phone(sheet,seeded(1));let writes=0;const before=sheet.live().map(r=>r.slice()),set=p.store.set.bind(p.store);
 p.store.set=(k,v)=>{if(k===p.LS_RESCUE)throw Error('fixture quota exceeded');return set(k,v)};
 sheet.fail=(u,b,when)=>{if(u.includes('values:batchUpdate')&&when==='before'){writes++;sheet.rows.splice(1,1)}return u.includes('values:batchUpdate')&&when==='after'};
 await assert.rejects(p.changeRows('F',new Map([['e1',record('e1','250')]])));
 assert.equal(writes,0,'destructive write must not dispatch after checkpoint failure');assert.deepEqual(sheet.live(),before);
 p.store.set=set;sheet.fail=()=>false;await p.changeRows('F',new Map([['e1',record('e1','250')]]));assert.deepEqual(sheet.live().map(r=>r[0]+r[3]),['e0100','e1250','e2100','e3100']);
});
test('DS-01 food checkpoint silent storage loss is not permission to overwrite a row',async()=>{
 const sheet=new Sheet([0,1,2].map(n=>food(n))),p=phone(sheet,seeded(1)),before=sheet.live().map(r=>r.slice()),set=p.store.set.bind(p.store);let writes=0;
 p.store.set=(k,v)=>{if(k!==p.LS_RESCUE)return set(k,v)};
 sheet.fail=(u,b,when)=>{if(u.includes('values:batchUpdate')&&when==='before')writes++;return false};
 await assert.rejects(p.changeRows('F',new Map([['e1',record('e1','250')]])),/recovery record/i);assert.equal(writes,0);assert.deepEqual(sheet.live(),before);
});
test('DS-01 food rescue append not actually visible: keep durable evidence until readback',async()=>{
 const sheet=new Sheet([0,1,2,3].map(n=>food(n))),p=phone(sheet,seeded(1));let hit=false;
 sheet.between=()=>{if(!hit&&p.store.has(p.LS_RESCUE)){hit=true;sheet.rows.splice(1,1)}};
 sheet.fail=(u,b,when)=>when==='after'&&u.includes('values:batchUpdate');
 await assert.rejects(p.changeRows('F',new Map([['e1',record('e1','250')]])));assert.ok(!sheet.live().some(r=>r[0]==='e2'));assert.ok(p.store.has(p.LS_RESCUE));
 sheet.fail=()=>false;const add=sheet.add.bind(sheet);sheet.add=()=>{};
 await assert.rejects(p.changeRows('F',new Map([['e1',record('e1','250')]])),/recovery is not confirmed/i);assert.ok(p.store.has(p.LS_RESCUE));
 // Reopen with the same durable checkpoint, complete repair and update.
 sheet.add=add;const q=phone(sheet,seeded(2));q.store.set(p.LS_RESCUE,p.store.get(p.LS_RESCUE));await q.changeRows('F',new Map([['e1',record('e1','250')]]));
 assert.deepEqual(sheet.live().map(r=>r[0]+r[3]).sort(),['e1250','e2100','e3100']);assert.equal(q.store.has(p.LS_RESCUE),false);
});
test('DS-01 invalid or wrong-Sheet food recovery is preserved, no overwrite',async()=>{
 for(const raw of ['{broken',JSON.stringify({sheet:'different',tab:'F',near:[],wrote:[]})]){
  const sheet=new Sheet([0,1,2].map(n=>food(n))),p=phone(sheet,seeded(1)),before=sheet.live().map(r=>r.slice());p.store.set(p.LS_RESCUE,raw);
  await assert.rejects(p.changeRows('F',new Map([['e1',record('e1','250')]])),/recovery record/i);
  assert.equal(p.store.get(p.LS_RESCUE),raw);assert.deepEqual(sheet.live(),before);
 }
});

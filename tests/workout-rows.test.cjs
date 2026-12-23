/* REL-02: saving workouts from several devices at the same moment keeps every device's targets and notes.
   Runs the real saving code against a pretend Sheet. */
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{test}=require('node:test');
const page=fs.readFileSync('fitness.html','utf8'),from=page.indexOf("let syncBase=ls.get('tfc-base')"),to=page.indexOf('/* ---- remove one workout (Undo)');assert.ok(from>0&&to>from);
const code=page.slice(from,to)+'\n;({writeTabs,saveBase})',mergeCode=fs.readFileSync('sync-merge.js','utf8');
const seeded=n=>()=>{n=n+0x6D2B79F5|0;let t=Math.imul(n^n>>>15,1|n);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
const T={tg:'TFC Targets',notes:'TFC Notes'},HEAD={tg:['Exercise ID','Exercise','Target','Note','Last','Program ID'],notes:['Exercise ID','Exercise','Note']};
class Sheet{
  constructor(){this.tabs={'TFC Targets':[],'TFC Notes':[]};this.between=()=>{}}
  read(t){const g=this.tabs[t].map(r=>r.slice());while(g.length&&!g.at(-1).some(c=>c))g.pop();return g}
  put(t,row,v){const g=this.tabs[t];v.forEach((r,i)=>{while(g.length<row+i)g.push([]);g[row+i-1]=r.slice()})}
  add(t,v){const g=this.tabs[t],gap=g.findIndex((r,i)=>i&&!r.some(c=>c));g.splice(gap<0?g.length:gap,0,...v.map(r=>r.slice()))}
  ids(t){return this.read(t).slice(1).filter(r=>r[0]).map(r=>r[0]+'='+r[2]).sort()}
}
function phone(sheet,data,random,wait=async()=>{}){
  const box={window:{},T,PROGS:{list:{p1:{}}},ls:{get:()=>null},syncCfg:{url:'x'},queue:[],sheetId:()=>'X',storeGroup(){},tabTitles:async()=>Object.values(T),addTabs:async()=>{},q:t=>"'"+t+"'",enc:encodeURIComponent,HEAD,body:r=>r.slice(1),JSON,Map,Set,Object,String,Promise,Math:Object.assign(Object.create(Math),{random}),setTimeout:(f)=>setImmediate(f),
    rowsFor:k=>[HEAD[k],...Object.entries(data[k]).map(([id,v])=>k==='tg'?[id,id,v,'','','p1']:[id,id,v])],
    gfetch:async(url,opts={})=>{await wait();sheet.between();const u=decodeURIComponent(url),b=opts.body&&JSON.parse(opts.body),tab=x=>/'([^']+)'/.exec(x)[1];
      if(u.includes(':append'))sheet.add(tab(u),b.values);else if(u.includes('values:batchUpdate'))b.data.forEach(d=>sheet.put(tab(d.range),+/!A(\d+)/.exec(d.range)[1],d.values));
      else if(u.includes('batchClear'))b.ranges.forEach(r=>{sheet.tabs[tab(r)].length=Math.min(sheet.tabs[tab(r)].length,+/!A(\d+)/.exec(r)[1]-1)});
      else return JSON.parse(JSON.stringify({valueRanges:u.split('ranges=').slice(1).map(x=>({values:sheet.read(tab(x))}))}));return{}}};
  vm.createContext(box);vm.runInContext(mergeCode,box);box.FitcoMerge=box.window.FitcoMerge;const app=vm.runInContext(code,box);
  const synced=()=>{const rows=Object.fromEntries(Object.keys(T).map(k=>[k,box.rowsFor(k)]));app.saveBase(Object.keys(T),rows,rows)};return{...app,synced};
}
const start=()=>({tg:Object.fromEntries(['a','b','c','d','e','f'].map(k=>[k,'100'])),notes:{a:'Seat 4',b:'Wide'}}),clone=x=>JSON.parse(JSON.stringify(x));
function setup(random,n,wait){const sheet=new Sheet(),data=Array.from({length:n},start),phones=data.map(d=>phone(sheet,d,random,wait));for(const k of Object.keys(T))sheet.tabs[T[k]]=[HEAD[k],...Object.entries(data[0][k]).map(([id,v])=>k==='tg'?[id,id,v,'','','p1']:[id,id,v])];phones.forEach(p=>p.synced());return{sheet,data,phones}}
test('three phones change, add and remove different lifts at the same moment: every change is kept',async()=>{
  for(let run=0;run<1500;run++){
    const random=seeded(run),wait=async()=>{for(let i=Math.floor(random()*6);i--;)await null},{sheet,data,phones}=setup(random,3,wait);
    data.forEach((d,n)=>{d.tg['abc'[n]]='11'+n;delete d.tg['def'[n]];d.tg['new'+n]='5'+n;d.notes['note'+n]='N'+n});
    await Promise.all(phones.map(p=>p.writeTabs(['tg','notes'])));
    assert.deepEqual(sheet.ids(T.tg),['a=110','b=111','c=112','new0=50','new1=51','new2=52'],'run '+run);
    assert.deepEqual(sheet.ids(T.notes),['a=Seat 4','b=Wide','note0=N0','note1=N1','note2=N2'],'run '+run);
  }
});
test('an old app version rewrites the whole tab in the middle of a save: both survive',async()=>{
  for(let run=0;run<1500;run++){
    const random=seeded(run+7e5),{sheet,data,phones}=setup(random,1),old=clone(sheet.tabs);let step=0;const at=1+Math.floor(random()*2);
    data[0].tg.a='110';data[0].tg.g='60';old[T.tg][2][2]='105';old[T.tg].splice(4,1);
    sheet.between=()=>{if(++step===at+1){sheet.tabs[T.tg]=clone(old[T.tg])}};
    await phones[0].writeTabs(['tg','notes']);const now=sheet.ids(T.tg);
    for(const x of ['a=110','b=105','c=100','e=100','f=100','g=60'])assert.ok(now.includes(x),'run '+run+' at '+at+': '+x+' missing from '+now);
  }
});

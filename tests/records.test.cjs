/* PRG-02: the workout screen and Reports must agree on what a personal record is. */
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');const {test}=require('node:test');
const src=fs.readFileSync('fitness.html','utf8');
const c={};vm.createContext(c);
vm.runInContext(src.match(/const e1=.*\n/)[0]+src.slice(src.indexOf('function prTimeline('),src.indexOf('const DAY=864e5;'))+';globalThis.T=prTimeline',c);
const w={window:{}};vm.createContext(w);vm.runInContext(fs.readFileSync('analytics.js','utf8'),w);
const day=n=>new Date(Date.UTC(2026,0,1)+n*864e5).toISOString().slice(0,10);
function both(list){
 const mine=c.T(list).events.map(e=>[day(e.ts),e.ex,e.w,e.r]).sort();
 const d=w.window.FitAnalysis.dataset({canFit:true,sessions:list.map(s=>({date:day(s.ts),programId:'p',program:'P',sets:s.sets.map(x=>({id:x.ex,name:x.ex,w:x.w,r:x.r,bw:!!x.bw,drop:x.k==='d'}))}))},day(999));
 return [JSON.parse(JSON.stringify(mine)),JSON.parse(JSON.stringify(d.records.filter(r=>r.type==='PR').map(r=>[r.date,r.id,r.w,r.r]).sort()))];
}
const S=(ts,...sets)=>({ts,sets:sets.map(([ex,w,r,k='m',bw])=>({ex,w,r,k,bw}))});
test('a lighter set with many more reps is a record in both places',()=>{
 const [a,b]=both([S(1,['bench',200,5]),S(2,['bench',185,12])]);assert.deepEqual(a,[[day(2),'bench',185,12]]);assert.deepEqual(b,a);
});
test('a heavier single that is easier overall is a record in neither place',()=>{
 const [a,b]=both([S(1,['bench',185,12]),S(2,['bench',200,5])]);assert.deepEqual(a,[]);assert.deepEqual(b,[]);
});
test('at most one record per exercise per workout, none in the first workout, and drop sets never count',()=>{
 const [a,b]=both([S(1,['row',100,8],['row',100,9]),S(2,['row',105,8],['row',110,8],['row',200,20,'d'])]);assert.deepEqual(a,[[day(2),'row',110,8]]);assert.deepEqual(b,a);
});
test('3,000 random histories give the same records in both places',()=>{
 let seed=7,rnd=n=>(seed=(seed*1103515245+12345)%2147483648)%n,total=0;
 for(let i=0;i<3000;i++){
  const list=[...Array(2+rnd(8))].map((_,n)=>S(n,...[...Array(1+rnd(5))].map(()=>{const bw=rnd(4)===0;return [bw?'pullup':['a','b'][rnd(2)],bw?rnd(3)*5:50+rnd(12)*5,1+rnd(15),rnd(5)?'m':'d',bw?1:0]})));
  const [a,b]=both(list);assert.deepEqual(b,a);total+=a.length;
 }
 assert.ok(total>1000);
});

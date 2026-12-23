/* REL-04: packed history must come back exactly, whatever is in it. */
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');const {test}=require('node:test');
const c={window:{}};vm.createContext(c);vm.runInContext(fs.readFileSync('older.js','utf8'),c);const F=c.window.FitOlder,json=x=>JSON.parse(JSON.stringify(x));
const seeded=s=>n=>(s=(s*1103515245+12345)%2147483648)%n,day=ts=>new Date(ts).toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'});
function workout(R,n){
 const ts=1.7e12+n*1e8+R(1e6),sets=[];
 for(let e=0;e<1+R(8);e++)for(const k of ['m','d'])for(let i=0,at=R(9)?0:2;i<R(5);i++)sets.push({ex:'p_x'+R(12),name:['Bench "Press"','Row · 45°','Prénom','='][R(4)],m:['Chest','','Side delts'][R(3)],k,i:at+i,w:R(5)?R(400)/2:0,r:1+R(20),bw:R(4)?0:1});
 return {id:'s'+ts+(R(6)?'':'~k9x2'),ts,date:day(ts),program:['cpb','p1'][R(2)],block:1+R(3),cycle:1+R(4),week:1+R(5),easy:!R(5),day:'d'+R(4),dayName:'Upper A',sets,notes:R(3)?{}:{p_x1:'Seat 4\\n"wide"'},...(R(4)?{}:{checkin:{Chest:2}}),...(R(4)?{}:{answers:{p_x1:[3,1,1,0]}}),...(R(30)?{}:{surprise:{a:[1,null]}})};
}
const same=(a,b)=>{assert.equal(b.length,a.length);a.forEach((x,i)=>{if(!F.same(x,b[i]))assert.deepEqual(b[i],x)})};
const V=(R,...a)=>a[R(a.length)];
function food(R,n){
 const iso=new Date(1.7e12+n*1e7+R(1e6)).toISOString(),cr='cr_'+n.toString(36)+R(1e6),e={id:R(9)?'e_'+cr:'bk_'+n,day:iso.slice(0,10),meal:V(R,'breakfast','lunch','snack'),foodId:'f'+R(40),name:V(R,'Oats','Crème brûlée','2% "milk"','=SUM(1)'),brand:V(R,'','Acme'),grams:V(R,100,'100',33.3),unit:V(R,'g','cup',''),servingLabel:'1 cup (30 g)',servingGrams:V(R,30,'30',''),p100:R(30),c100:R(60),f100:R(20),fib100:V(R,'',2),kcal:V(R,120,'120'),protein:R(20),carbs:R(40),fat:R(10),fiber:'',servings:1.5,canned:V(R,'','1',true),photoId:V(R,'','','ph_1'),bookingId:'',clientRequestId:R(7)?cr:'',createdAt:R(8)?iso:'yesterday',updatedAt:V(R,iso,new Date(Date.parse(iso)+5000).toISOString(),'')};
 for(const k of ['kcal100','photoId','clientRequestId','updatedAt','brand'])if(!R(6))delete e[k];if(!R(5))e.kcal100=R(900);if(!R(40))e.odd=[1,{b:null}];if(!R(40))e.grams=null;return e;
}
test('5,000 random workouts, including odd ones, come back exactly',()=>{const R=seeded(3),list=Array.from({length:5000},(_,n)=>workout(R,n)),back=F.unpackWorkouts(json(F.packWorkouts(list)));same(json(list),json(back))});
test('5,000 random foods, including odd ones, come back exactly',()=>{const R=seeded(4),list=Array.from({length:5000},(_,n)=>food(R,n)),back=F.unpackFoods(json(F.packFoods(list)));same(json(list),json(back))});
test('a year of normal use packs to a fraction of its size, and nothing or nonsense unpacks to nothing',()=>{
 const R=seeded(5),list=Array.from({length:200},(_,n)=>({...workout(R,n),surprise:undefined}));assert.ok(JSON.stringify(F.packWorkouts(json(list))).length<JSON.stringify(list).length*.5);
 for(const x of [null,undefined,{},{v:2},[]]){assert.equal(F.unpackWorkouts(x).length,0);assert.equal(F.unpackFoods(x).length,0)}
});

'use strict';
/* New PR gear: the picture must never disagree with the number. Pixels are checked in tests/browser/run.py (PRL-). */
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('fs'),vm=require('vm'),{plates,liftKind}=require('../pr-moment.js');
function world(){
 const words=[],gl=new Proxy({},{get:(t,k)=>typeof k==='string'&&/^[A-Z_0-9]+$/.test(k)?1:()=>({})});let now='';
 const w={performance,OffscreenCanvas:class{getContext(){return new Proxy({},{get:(t,k)=>k==='stroke'?p=>words.at(-1).push(p.d):()=>{},set:()=>true})}},Path2D:class{constructor(d){a.ok(d,'every character has a shape');this.d=d}},postMessage(){}};
 vm.createContext(w);vm.runInContext(fs.readFileSync('lift-gl.js','utf8')+'\n;globalThis.X={gear,PLATE,NUM,END,LAND,use:g=>gl=g,stage:()=>stage}',w);w.X.use(gl);
 return (name,weight)=>{words.length=0;const kind=liftKind(name),d={kind,weight,plates:plates(weight,kind==='curlbar'?25:kind==='plates'?0:45),width:359,height:360};
  const before=words.length;w.OffscreenCanvas=class{constructor(){words.push([])}getContext(){return new Proxy({},{get:(t,k)=>k==='stroke'?p=>words.at(-1).push(p.d):()=>{},set:()=>true})}};
  w.X.gear(d);const of=Object.fromEntries(Object.entries(w.X.NUM).map(([k,v])=>[v,k]));return {d,X:w.X,items:t=>w.X.stage().items(t),text:words.slice(before).map(x=>x.map(p=>of[p]).join(''))}};
}
const show=world();
test('PRL-10 bars and the loading post carry exactly the plates that were worked out, the same on both ends',()=>{
 for(const [name,ends,loads] of [['Barbell Bench Press',2,[40,45,47.5,95,132.5,275,900]],['EZ-Bar Curl',2,[25,45,95,205]],['Leg Press',1,[2,50,540,765]]])for(const load of loads){
  const {d,X,items}=show(name,load),on=[...items(1300)].filter(i=>/^p\d/.test(i.m)),right=on.filter(i=>i.p[0]>0);
  a.equal(on.length,d.plates.length*ends,name+load);a.deepEqual(right.map(i=>+i.m.slice(1)),[...d.plates]);
  if(ends===2)a.deepEqual(on.filter(i=>i.p[0]<0).map(i=>-i.p[0]),right.map(i=>i.p[0]));
  for(let i=1;i<right.length;i++){const wide=k=>X.PLATE[d.plates[k]][1];a.ok(right[i].p[0]-right[i-1].p[0]>=(wide(i)+wide(i-1))/2+1.9,'in order, never inside each other')};
 }
});
test('PRL-11 the number shown is the logged weight, once, and plates show their own',()=>{
 for(const [name,load,want] of [['DB Curl',100,'100'],['DB Curl',2.5,'2.5'],['Leg Extension',187.5,'187.5'],['Leg Extension',73,'73'],['Rope Pressdown',69,'69'],['Rope Pressdown',40.8,'40.8']])a.deepEqual(show(name,load).text,[want]);
 a.deepEqual(show('Barbell Bench Press',275).text,['2525']);a.deepEqual(show('Barbell Bench Press',45).text,[]);a.deepEqual(show('Leg Press',5).text,['2.52.5']);
});
test('PRL-12 everything is at rest when the moment is over, and nothing jumps before it',()=>{
 for(const [name,load] of [['Barbell Bench Press',275],['DB Curl',100],['Rope Pressdown',70],['Leg Press',765]]){
  const {X,items}=show(name,load),key=t=>JSON.stringify(items(t));a.equal(key(X.END),key(X.END+500));a.ok(items(X.END).every(i=>(i.dark||i.a===1)&&!/null|NaN/.test(JSON.stringify(i))));
  for(let t=20;t<=X.END;t+=20)for(const i of items(t))a.ok(i.a>=0&&i.a<=1);
 }
});

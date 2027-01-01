// Plate loader: the arithmetic is exact, unknown lifts get no button, and nothing but the person's own gear is saved.
const test=require('node:test'),a=require('node:assert'),fs=require('fs'),vm=require('vm');const P=require('../plates.js'),src=fs.readFileSync('plates.js','utf8');
const total=(r,o)=>o.bar+o.sides*r.each.reduce((x,y)=>x+y,0);
test('every weight from the bar to 700 lb is either exactly right or offers the closest two that can be loaded',()=>{
 for(const o of [{bar:45,sides:2,plates:P.PLATES},{bar:25,sides:2,plates:P.PLATES},{bar:0,sides:1,plates:[45,25,10]},{bar:0,sides:2,plates:[35,25]},{bar:15,sides:2,plates:[45,35,25,10,5,2.5,1.25]}]){
  const can=new Set();for(let w=o.bar;w<=760;w+=.5)if(P.load(w,o).exact)can.add(w);
  for(let w=o.bar;w<=700;w+=.5){const r=P.load(w,o);
   if(r.exact){a.equal(total(r,o),w);a.deepEqual([...r.each].sort((x,y)=>y-x),r.each);a.ok(r.each.every(p=>o.plates.includes(p)));continue}
   const under=[...can].filter(x=>x<w).at(-1),over=[...can].find(x=>x>w);
   a.equal(r.below?.total,under,'below '+w);if(r.above)a.equal(r.above.total,over,'above '+w);else a.ok(over-w>120)}
 }
});
test('fewest plates, and the everyday ones',()=>{
 for(const [w,each] of [[45,[]],[95,[25]],[135,[45]],[185,[45,25]],[225,[45,45]],[315,[45,45,45]],[150,[45,5,2.5]]])a.deepEqual(P.load(w).each,each,w);
 a.deepEqual(P.load(100,{bar:0,sides:2,plates:[35,25]}).each,[25,25],'not 35 first');a.equal(P.say([45,45,10,2.5]),'45 × 2, 10, 2.5');
});
test('bad input never throws: lighter than the bar, blank, negative, huge',()=>{a.equal(P.load(40).error,'bar');for(const w of [NaN,-5,Infinity,99999,undefined])a.ok(P.load(w).error)});
test('which lifts get the button',()=>{
 for(const [n,k] of [['Barbell Bench Press','barbell'],['Romanian Deadlift','barbell'],['Overhead Press','barbell'],['Smith Flat Press','smith'],['EZ-Bar Curl','ez'],['45° Leg Press','machine'],['Hack Squat','machine'],['Chest-Supported T-Bar Row','tbar'],
  ['DB Romanian Deadlift',null],['EZ-Bar Cable Curl',null],['Straight-Bar Pressdown',null],['Machine Chest Press',null],['Pull-Up (weighted or assisted)',null],['Leg Extension',null],['Something new',null],['',null]])a.equal(P.kind(n),k,n);
});
test('on for everyone, can be turned off, saves only its own key, never the workout',()=>{
 const w={};vm.runInNewContext(fs.readFileSync('features.js','utf8'),{window:w});const f=w.FITCO_FEATURES.find(f=>f.key==='plateLoader');a.equal(f.def,true);a.equal(f.app,'fitness');
 a.deepEqual([...src.matchAll(/localStorage\.(\w+)\(([^,)]+)/g)].map(m=>m[1]+' '+m[2]),['getItem KEY','setItem KEY']);a.match(src,/KEY='tfc-plates-v1'/);a.doesNotMatch(src,/fetch\(|XMLHttp|sendBeacon/);
 const h=fs.readFileSync('fitness.html','utf8'),fn=h.slice(h.indexOf('function showPlates'),h.indexOf('let filledAt=0'));a.ok(fn.length>200);a.doesNotMatch(fn,/saveDraft|commitWork|ls\.set|state\.|dd\(\)\[[^\]]+\]\s*=[^=]/);
});

const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const source = require('node:fs').readFileSync('food.js','utf8');
function setup(){
  const data = new Map(), flags={plannedMeals:true,pastBookings:true,nutrition:true};
  const owner={email:'tester',id:'one'}, rows={}, day='2026-12-30';
  const rec=(id,d,bookingId='b')=>rows[id]={day:d,id,bookingId};
  rec('a','2025-01-01'); rec('b','2026-12-29'); rec('c','2026-12-29');
  rec('d',day); rec('e','2026-12-31'); rec('direct','2025-01-01','');
  const key=d=>'ct_food_plan_'+d+'_one', first=key(rows.a.day), last=key(rows.b.day);
  data.set(last,'["b","b","unrelated"]');
  const storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
  const ctx={addEventListener(){},window:{},document:{addEventListener(){}},FitcoFlags:{me:()=>({email:'tester'}),on:k=>flags[k]},
    FitcoGuard:{owner:()=>owner},localStorage:storage,loadJSON:k=>k==='fitco-flags-owner'?'tester':JSON.parse(storage.getItem(k)),
    todayStr:()=>day,SHEET_ID:()=> 'one',T:()=>rows,DB:{},fmt:v=>String(v),totals:list=>Object.fromEntries(['kcal','protein','carbs','fat'].map(k=>[k,list.reduce((n,e)=>n+(Number(e[k])||0),0)]))};
  vm.runInNewContext(source.replace('return { resume,','return { historyState,applyHistory,planSummary, resume,'),ctx);
  const api=ctx.window.FoodKit, preview=()=>JSON.stringify(api.historyState());
  const run=(undo=false,s=preview())=>api.applyHistory(s,undo);
  return {preview,run,data,flags,owner,rows,first,last,storage,api,ctx};
}
test('past only, duplicate confirmations, frozen preview, direct logs, rollback',()=>{
  const w=setup(), before=w.preview();
  assert.equal(w.data.size,1);
  w.run(); assert.throws(()=>w.run(false,before)); assert.throws(()=>w.run());
  assert.equal(w.data.size,3);
  assert.deepEqual(Object.values(w.rows).map(w.api.confirmed),[true,true,true,false,false,true]);
  assert.equal(w.data.get(w.last),'["b","b","unrelated","c"]');
  w.run(true); assert.equal(w.data.get(w.last),'["b","b","unrelated"]');
  assert.equal(w.api.confirmed(w.rows.a),false);
});
test('deny mismatched account or Sheet, disabled controls, lost archive and stale date',()=>{
  for(const change of [w=>w.owner.email='other',w=>w.owner.id='two',w=>w.flags.pastBookings=false,
    w=>w.flags.plannedMeals=false,w=>w.flags.nutrition=false,w=>w.ctx.DB.lost=true,w=>w.ctx.todayStr=()=> '2026-12-31',
    w=>delete w.rows.c,w=>w.data.set(w.last,'broken')]){
    const w=setup(), s=w.preview();change(w);assert.throws(()=>w.run(false,s));assert.equal(w.data.size,1);
  }
});
for(const stop of [1,2,3,4])test('quota at write '+stop+' is recoverable without duplicates',()=>{
  const w=setup(),save=w.storage.setItem;let i=0;
  w.storage.setItem=(k,v)=>{if(++i===stop)throw Error('quota');save(k,v)};
  assert.throws(()=>w.run(),/quota/);w.run();
  assert.equal(w.data.get(w.first),'["a"]');assert.equal(w.data.get(w.last),'["b","b","unrelated","c"]');
});
test('partial undo resumes and leaves later, unrelated confirmations alone',()=>{
  const w=setup();w.run();w.data.set(w.first,'["a","other"]');
  const save=w.storage.setItem;w.storage.setItem=(k,v)=>{if(k===w.last)throw Error('quota');save(k,v)};
  assert.throws(()=>w.run(true),/quota/);w.storage.setItem=save;w.run(true);
  assert.equal(w.data.get(w.first),'["other"]');assert.equal(w.data.get(w.last),'["b","b","unrelated"]');
});
test('deleted booking and substituted direct entry never added on resume',()=>{
  const w=setup(),save=w.storage.setItem;
  w.storage.setItem=(k,v)=>{if(k===w.first)throw Error('quota');save(k,v)};
  assert.throws(()=>w.run(),/quota/);delete w.rows.a;w.rows.c.bookingId='';w.storage.setItem=save;w.run();
  assert.equal(w.data.has(w.first),false);assert.equal(w.data.get(w.last),'["b","b","unrelated"]');
});
test('disabled uses original all-food selection, enabled filters only bookings',()=>{
  const w=setup(), all=Object.values(w.rows);
  w.flags.plannedMeals=false;assert.equal(w.api.eaten(all),all);
  w.flags.plannedMeals=true;assert.deepEqual(w.api.eaten(all).map(e=>e.id),['b','direct']);
});
test('resume after midnight cannot silently expand original cutoff',()=>{
  const w=setup(),save=w.storage.setItem;
  w.storage.setItem=(k,v)=>{if(k===w.first)throw Error('quota');save(k,v)};
  assert.throws(()=>w.run(),/quota/);w.storage.setItem=save;
  w.ctx.todayStr=()=> '2026-12-31';w.run();
  assert.equal(w.api.confirmed(w.rows.d),false);
});

test('planned/eaten summary counts each row once, missing targets and protein minimum are honest',()=>{
  const w=setup();
  const all=[{...w.rows.b,kcal:150,protein:20,carbs:15,fat:5},
    {...w.rows.c,kcal:300,protein:40,carbs:35,fat:8},
    {...w.rows.direct,kcal:50,protein:5,carbs:5,fat:2}];
  const h=w.api.planSummary(all,{kcal:400,proteinMin:60,carbs:null,fat:20});
  assert.match(h,/<th[^>]*>Calories<\/th><td>500<\/td><td>200<\/td><td>100 over<\/td>/);
  assert.match(h,/<th[^>]*>Protein · g<\/th><td>65<\/td><td>25<\/td><td>0<\/td>/);
  assert.match(h,/<th[^>]*>Carbs · g<\/th><td>55<\/td><td>20<\/td><td>—<\/td>/);
  assert.match(h,/<th[^>]*>Fat · g<\/th><td>15<\/td><td>7<\/td><td>5<\/td>/);
});

test('Food displayed operands, range ceilings, floors, neutral targets and exact boundaries',()=>{
  const {balance}=setup().api;
  for(const k of ['kcal','carbs','fat']){
    assert.equal(balance({[k]:100},k,98.5).left,'1');
    assert.equal(balance({[k]:100},k,100.49).over,false);
    assert.equal(balance({[k]:100},k,100.5).left,'1 over');
    assert.equal(balance({},k,500).note,'');
  }
  assert.equal(balance({kcal:100,kcalHigh:120},'kcal',110).left,'10');
  assert.equal(balance({proteinMin:120},'protein',300).over,false);
  assert.equal(balance({proteinMin:120,proteinMax:120},'protein',300).over,false);
  assert.equal(balance({proteinMin:120,proteinMax:150},'protein',150).over,false);
  assert.equal(balance({proteinMin:120,proteinMax:150},'protein',151).over,true);
});

test('Food summary reuses the exact headline eaten totals at a decimal tie',()=> {
  const w=setup();w.flags.foodCleanup=true;w.ctx.fmt=v=>String(Math.round(v));
  const rows=[{...w.rows.direct,kcal:1256.3},{...w.rows.direct,id:'small1',kcal:.1},{...w.rows.direct,id:'small2',kcal:.1}];
  // Meal-group order sums to 1256.49999999999977, raw day order to 1256.5.
  const dayTotals=w.ctx.totals([rows[1],rows[2],rows[0]]);
  assert.equal(Math.round(w.ctx.totals(rows).kcal),1256);
  assert.equal(Math.round(dayTotals.kcal),1257);
  const h=w.api.planSummary(rows,{kcal:1735,proteinMin:170,carbs:140,fat:55},dayTotals,dayTotals);
  assert.match(h,/<th[^>]*>Calories<\/th><td>1257<\/td><td>1257<\/td><td>478<\/td>/);
});

const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
require('../meal-planner.js');const P=globalThis.FitMealPlanner;
const monday='2027-01-04';
const chicken={id:'chicken',name:'Chicken bowls',meal:'lunch',yield:6,rating:4,tuna:false,notes:'Prep',nutrition:{kcal:400,protein:35,carbs:40,fat:10,weightOz:12},ingredients:[{name:'Ground chicken',amount:2,unit:'lb',pack:2},{name:'Rice',amount:3,unit:'cup',pack:5}]};
const tuna={...chicken,id:'tuna',name:'Tuna',yield:1,ingredients:[{name:'Tuna',amount:1,unit:'each',pack:1}]};
const plan=(r=chicken,n=6)=>P.schedule(P.upsertRecipe(P.blank(),r),r,monday,n,'lunch',1,Array.from({length:n},(_,i)=>'x'+i));
test('six lunches use exactly two pounds of chicken; no five day cap',()=>{
 const s=plan(),g=P.groceries(s,monday);a.equal(s.entries.length,6);a.ok(Math.abs(g[0].needed-2)<1e-10);a.equal(g[0].packs,1);a.equal(g[0].surplus,0);a.equal(P.daily(s,monday).kcal,400);a.equal(P.daily(s,'2027-01-10').kcal,0);
});
test('buy rounding, carryover, stock and skipped meals',()=>{
 let s=plan(chicken,5);let r=P.groceries(s,monday)[0];a.equal(r.packs,1);a.ok(Math.abs(r.surplus-1/3)<1e-9);
 s=P.weeklyStock(s,monday,'Ground chicken','oz',32);r=P.groceries(s,monday)[0];a.equal(r.buy,0);a.equal(r.packs,0);
 r=P.groceries(s,'2027-01-05')[0];a.ok(r.buy>0,'stock is scoped to shopping window');
 s=P.modify(s,'x0',e=>({...e,status:'skipped'}));a.equal(P.daily(s,monday).kcal,0);
});
test('fractional quantities, weight/volume safely separate, conflicting packages flagged',()=>{
 let s=plan(chicken,1);let r={...chicken,id:'alt',name:'Mixed bowl',yield:1,ingredients:[{name:'Ground chicken',amount:4,unit:'oz',pack:16},{name:'Rice',amount:2,unit:'oz',pack:12},{name:'RICE',amount:3,unit:'tbsp',pack:48}]};
 s=P.schedule(s,r,monday,1,'supper',1,['alt1']);let g=P.groceries(s,monday);
 a.equal(g.length,3);a.equal(g[0].conflict,true);a.equal(g[0].packs,null);a.ok(Math.abs(g[0].needed-(1/3+1/4))<1e-9);
 a.equal(g.filter(x=>x.name.toLowerCase()==='rice').length,2);
});
test('snapshot survives recipe edits and removal; repeated recipe is optional',()=>{
 let s=plan();s=P.upsertRecipe(s,{...chicken,name:'New name',yield:4});a.equal(s.entries[0].recipe.name,'Chicken bowls');a.equal(s.entries[0].recipe.yield,6);
 s.recipes=[];a.equal(P.groceries(s,monday)[0].packs,1);
});
test('tuna restriction across week boundaries and restore',()=>{
 let s=plan(tuna,1);a.throws(()=>P.schedule(s,tuna,'2027-01-05',1,'lunch',1,['t2']),/consecutive/);
 a.throws(()=>P.schedule(s,tuna,'2027-01-03',1,'lunch',1,['t2']),/consecutive/);
 s=P.schedule(s,tuna,'2027-01-06',1,'lunch',1,['t2']);a.equal(s.entries.length,2);
 s=P.modify(s,'x0',e=>({...e,status:'skipped'}));s=P.schedule(s,tuna,'2027-01-03',1,'lunch',1,['t3']);a.equal(s.entries.length,3);
 s.entries[0].status='planned';a.throws(()=>P.validateTuna(s),/consecutive/);
});
test('portable draft revision, explicit review, no fabricated log status or destructive terminal edit',()=>{
 const s=plan();s.revision=7;
 let payload=JSON.parse(P.exportDraft(s));payload.plan.notes='New family dinner';const preview=P.previewImport(JSON.stringify(payload),s);a.equal(preview.notes,'New family dinner');a.equal(s.notes,'');
 payload.baseRevision=6;a.throws(()=>P.previewImport(JSON.stringify(payload),s),/revision/);payload.baseRevision=7;payload.baseStamp='stale';a.throws(()=>P.previewImport(JSON.stringify(payload),s),/revision/);payload.baseStamp=s.stamp;
 payload.plan.entries[0].status='logged';a.throws(()=>P.previewImport(JSON.stringify(payload),s),/cannot mark/);
 s.entries[0].status='logged';payload=JSON.parse(P.exportDraft(s));payload.plan.entries.shift();a.throws(()=>P.previewImport(JSON.stringify(payload),s),/cannot be changed/);
 a.throws(()=>P.previewImport('not JSON',s),/Invalid JSON/);
});
test('reject malformed dates, IDs, sizes, negative quantities, unknown units; unknown nutrition cannot log',()=>{
 a.throws(()=>P.shift('2027-02-30',0),/date/);
 a.throws(()=>P.recipe({...chicken,id:'<script>'}),/ID/);
 a.throws(()=>P.recipe({...chicken,yield:0}),/number/);
 a.throws(()=>P.recipe({...chicken,ingredients:[{name:'Chicken',amount:-1,unit:'lb'}]}),/number/);
 a.throws(()=>P.recipe({...chicken,ingredients:[{name:'Chicken',amount:1,unit:'scoops'}]}),/unit/);
 a.throws(()=>P.confirmPayload(plan({...chicken,nutrition:null},1).entries[0]),/verified/);
 const s=plan();s.entries.push(s.entries[0]);a.throws(()=>P.normalize(s),/Duplicate/);
});
test('confirm payload uses stable request ID, portion weight and label values',()=>{
 const e=plan().entries[0],p=P.confirmPayload(e);a.equal(p.clientRequestId,'smartmeal_x0');a.equal(p.id,'e_smartmeal_x0');a.equal(p.unit,'portion');
 a.ok(Math.abs(p.food.kcal100*p.grams/100-400)<0.01);a.ok(Math.abs(p.food.p100*p.grams/100-35)<0.01);
 const q=P.confirmPayload({...e,portions:2});a.equal(q.grams,p.grams*2);a.equal(q.id,p.id);
});
test('feature default OFF; explicit ON requires nutrition and emergency pause disables it',()=>{
 function flags(overrides,admin=false){
  const store=new Map([['fitco-me',JSON.stringify({email:'test@example.test',admin})],['fitco-flags-owner',JSON.stringify('test@example.test')],['fitco-flags',JSON.stringify(overrides)]]);
  const c={document:{documentElement:{dataset:{}},head:{appendChild(){}},getElementById:()=>null,createElement:()=>({})},Event:class{},localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},addEventListener(){},dispatchEvent(){},setTimeout(){},clearTimeout(){}};c.window=c;vm.createContext(c);
  for(const f of ['features.js','flags.js'])vm.runInContext(fs.readFileSync(f,'utf8'),c);return c.FitcoFlags;
 }
 for(const admin of [false,true]){
  a.equal(flags({nutrition:true},admin).on('smartMealPlanner'),false);
  a.equal(flags({nutrition:true,smartMealPlanner:true},admin).on('smartMealPlanner'),true);
  a.equal(flags({nutrition:false,smartMealPlanner:true},admin).on('smartMealPlanner'),false);
  a.equal(flags({nutrition:true,smartMealPlanner:true,pauseEnhancements:true},admin).on('smartMealPlanner'),false);
 }
});

// Run the actual handoff controller with a synthetic Sheet and storage boundary.
// Browser acceptance exercises real TrackerStore and UI separately.
function handoffWorld(){
 const {webcrypto}=require('node:crypto');let ownerEmail='test@example.test',sheet='sheet-1',remote='',writes=0,mode='';
 const context={window:null,FitcoFlags:{on:()=>true,me:()=>({email:ownerEmail})},FitcoGuard:{owner:()=>({email:ownerEmail,id:sheet})},SHEET_ID:()=>sheet,
   reminderOnly:false,loadJSON:k=>k==='fitco-flags-owner'?'test@example.test':null,localStorage:{getItem:()=>null},DB:{},TrackerStore:{batch:fn=>fn(),locked:()=>false},persist:()=>{},
   document:{addEventListener(){}},crypto:webcrypto,TextEncoder,SHEETS:'https://sheets.googleapis.com/v4/spreadsheets/',
   gfetch:async(url,opts={})=>{
     a.ok(url.includes('sheet-1'));a.ok(decodeURIComponent(url).includes('CT_MealPlannerCurrent'));
     if(opts.method==='PUT'){writes++;remote=JSON.parse(opts.body).values.map(x=>x[0]).join('');if(mode==='lost')throw Error('lost response');if(mode==='badReadback')remote='wrong';return {}}
     return {values:remote?[[remote]]:[]};
   }
 };context.window=context;vm.createContext(context);for(const f of ['meal-planner.js','meal-planner-view.js'])vm.runInContext(fs.readFileSync(f,'utf8'),context);
 return {c:context,p:context.SmartMeals,remote:()=>remote,writes:()=>writes,setRemote:x=>{remote=x},setMode:x=>{mode=x},changeOwner:()=>{ownerEmail='other@example.test'}};
}
test('shared publisher exact readback; lost committed response retries without another write; conflicting content refused',async()=>{
 const w=handoffWorld(),p=w.p,o=p.scope();p.mutate(o,0,s=>({...s,notes:'First'}));let n=p.state();w.setMode('lost');
 await a.rejects(p.publish(o,n.revision),/lost response/);a.equal(w.writes(),1);a.equal(w.c.DB.smartMeals.publishedStamp,'');
 w.setMode('');await p.publish(o,n.revision);a.equal(w.writes(),1,'no duplicate PUT after exact readback');a.equal(w.c.DB.smartMeals.publishedStamp,n.stamp);
 p.mutate(o,n.revision,s=>({...s,notes:'Second'}));n=p.state();await p.publish(o,n.revision);a.equal(w.writes(),2);
 let foreign=JSON.parse(w.remote());foreign.plan.notes='someone changed content with the same stamp';w.setRemote(JSON.stringify(foreign));
 p.mutate(o,n.revision,s=>({...s,notes:'Third'}));n=p.state();await a.rejects(p.publish(o,n.revision),/different current plan/);a.equal(w.writes(),2);
 w.changeOwner();await a.rejects(p.publish(o,n.revision),/verified account/);a.equal(w.writes(),2);
});
test('shared publisher refuses a successful HTTP reply with wrong content',async()=>{
 const w=handoffWorld(),p=w.p,o=p.scope();p.mutate(o,0,s=>({...s,notes:'New plan'}));w.setMode('badReadback');
 await a.rejects(p.publish(o,p.state().revision),/readback/);a.equal(w.c.DB.smartMeals.publishedStamp,'');a.equal(w.writes(),1);
});

test('legacy coach draft grocery-only conversion: 35 booked cards retain exact 7-day groceries, contribute zero planned calories, cannot log',()=>{
 const current={...P.blank(),revision:1,stamp:'first-share',windowStart:monday,notes:'Supper forecasts only'};
 let proposed=current;
 for(const meal of ['preworkout','breakfast','lunch','snack','bedtime']){
   const r={...chicken,id:meal,name:meal+' recipe',meal,notes:'Untrusted freeform note',yield:7};
   proposed=P.schedule(proposed,r,monday,7,meal,1,Array.from({length:7},(_,i)=>meal+i));
 }
 const raw=P.exportDraft(proposed),before=JSON.stringify(current),g=P.groceries(proposed,monday);
 const next=P.previewGroceriesOnly(raw,current);
 a.equal(next.entries.length,35);a.ok(next.entries.every(e=>e.status==='grocery-only'));
 a.equal(JSON.stringify(current),before);a.deepEqual(P.groceries(next,monday),g);
 for(let i=0;i<7;i++)a.deepEqual(P.daily(next,P.shift(monday,i)),{kcal:0,protein:0,carbs:0,fat:0,unknown:0});
 for(const e of next.entries)a.throws(()=>P.confirmPayload(e),/verified/);
 // No note-driven transformation or implicit conversion: ordinary reviewed draft stays planned.
 a.equal(P.previewImport(raw,current).entries[0].status,'planned');
 // A subsequent legacy/stale draft cannot silently reclassify grocery-only as a confirmable meal.
 a.throws(()=>P.previewImport(raw,next),/cannot be changed/);
 const imported=P.previewImport(P.exportDraft(next),current);a.deepEqual(imported,next);
 a.throws(()=>P.modify(next,next.entries[0].id,e=>({...e,status:'planned'})),/no longer planned/);
 a.equal(P.removeGrocery(next,next.entries[0].id).entries.length,34);
 a.throws(()=>P.removeGrocery(proposed,proposed.entries[0].id),/not a grocery-only/);
});
test('grocery-only conversion preserves unchanged mixed genuine plan and terminal cards, refuses stale imports',()=>{
 const cur=plan(chicken,3);cur.entries[1].status='logged';cur.entries[2].status='skipped';
 let proposed=P.schedule(cur,chicken,'2027-01-04',1,'snack',1,['booked']);
 const raw=P.exportDraft(proposed),next=P.previewGroceriesOnly(raw,cur);
 a.deepEqual(next.entries.slice(0,3),cur.entries);a.equal(next.entries[3].status,'grocery-only');
 a.equal(P.daily(next,monday).kcal,400);
 a.equal(P.daily(next,'2027-01-05').kcal,0);
 a.throws(()=>P.previewGroceriesOnly(raw,{...cur,stamp:'new'}),/revision changed/);
 proposed.entries[1].recipe.name='tampered';
 a.throws(()=>P.previewGroceriesOnly(P.exportDraft(proposed),cur),/cannot be changed/);
});
test('grocery-only status remains outside the old client status vocabulary',()=>{
 // 3.2.43 entry() explicitly accepts only these three statuses and throws otherwise.
 // Keep this contract test independent of git history (CI uses a shallow checkout).
 const oldStatuses=['planned','logged','skipped'];
 const grocery=P.previewGroceriesOnly(P.exportDraft(plan(chicken,1)),P.blank());
 a.equal(oldStatuses.includes(grocery.entries[0].status),false);
 a.throws(()=>P.confirmPayload(grocery.entries[0]),/verified/);
});
test('actual controller rejects direct confirm of due grocery-only cards before any Food access',()=>{
 const w=handoffWorld(),o=w.p.scope();
 const planned=w.c.FitMealPlanner.schedule(w.c.FitMealPlanner.blank(),chicken,monday,1,'lunch',1,['booked']);
 w.p.mutate(o,0,cur=>w.c.FitMealPlanner.previewGroceriesOnly(w.c.FitMealPlanner.exportDraft(planned),cur));
 w.c.todayStr=()=>monday;
 // No CT or food table globals exist: attempts to touch those would fail differently.
 const before=JSON.stringify(w.p.state());
 a.throws(()=>w.p.log(o,w.p.state().revision,'booked'),/Confirm only/);
 a.equal(JSON.stringify(w.p.state()),before);
 w.changeOwner();a.throws(()=>w.p.log(o,1,'booked'),/Account/);
});

test('metric recipe groceries present household weights without changing exact calculations or stored draft',()=>{
 const r={...chicken,yield:1,ingredients:[{name:'Meat',amount:226.8,unit:'g',pack:453.6},{name:'Cheese',amount:113.4,unit:'g',pack:227},{name:'Rice',amount:1.5,unit:'cup',pack:3},{name:'Milk',amount:1,unit:'kg',pack:null},{name:'Eggs',amount:2,unit:'each',pack:12}]};
 const s=plan(r,2),before=JSON.stringify(s),raw=P.groceries(s,monday),d=P.shoppingRows(s,monday);
 a.equal(d.length,raw.length);a.equal(JSON.stringify(s),before);
 for (let j=0;j<d.length;j++){
  const x=d[j],y=raw[j];a.equal(x.key,y.key);a.equal(x.packs,y.packs);a.equal(x.conflict,y.conflict);a.deepEqual(x.sources,y.sources);
  for(const k of ['needed','have','buy','pack','purchase','surplus'])if(y[k]!=null)a.ok(Math.abs(x[k]*P.units[x.unit][1]-y[k]*P.units[y.unit][1])<1e-8,`${x.name}: ${k}`);
 }
 a.equal(d.find(x=>x.name==='Meat').unit,'lb');a.equal(d.find(x=>x.name==='Cheese').unit,'oz');a.equal(d.find(x=>x.name==='Rice').unit,'cup');a.equal(d.find(x=>x.name==='Eggs').unit,'each');
 a.ok(d.filter(x=>['Meat','Cheese','Milk'].includes(x.name)).every(x=>['oz','lb'].includes(x.unit)));
 a.equal(P.householdIngredient(r.ingredients[0]).unit,'oz');a.deepEqual(P.daily(s,monday),{kcal:400,protein:35,carbs:40,fat:10,unknown:0});
});
test('stock entry uses the projected unit and have-enough does not introduce another pack',()=>{
 const r={...chicken,yield:1,ingredients:[{name:'Cheese',amount:100,unit:'g',pack:227}]};
 let s=plan(r,2);let d=P.shoppingRows(s,monday)[0];a.equal(d.unit,'oz');a.equal(d.packs,1);
 s=P.weeklyStock(s,monday,d.name,d.unit,d.needed);d=P.shoppingRows(s,monday)[0];a.equal(d.packs,0);a.ok(d.buy<1e-8);
 s=P.weeklyStock(s,monday,d.name,'oz',2);a.ok(Math.abs(P.shoppingRows(s,monday)[0].have-2)<1e-10);
});

test('weekly notes do not carry over, preserve old notes and grocery/meal state, and export only selected week',()=>{
 const legacy={...plan(),windowStart:monday,notes:'Supper A'};
 const next=P.selectWeek(legacy,'2027-01-11');
 a.equal(P.notesForWeek(next,'2027-01-11'),'');
 a.equal(P.notesForWeek(next,monday),'Supper A');
 a.deepEqual(next.entries,legacy.entries);
 a.deepEqual(P.groceries(next,monday),P.groceries(legacy,monday));
 const saved=P.setWeekNotes(next,'2027-01-11','Supper B');
 const restored=P.selectWeek(saved,monday);
 a.equal(restored.notes,'Supper A');a.equal(P.notesForWeek(restored,'2027-01-11'),'Supper B');
 const raw=P.exportDraft(restored),shared=JSON.parse(raw);
 a.equal(shared.plan.notes,'Supper A');a.equal(shared.plan.windowStart,monday);
 a.equal('weekNotes' in shared.plan,false);a.equal(raw.includes('Supper B'),false);
 a.equal(P.exportDraft(legacy),raw,'existing current handoff hash unchanged when revisiting its original note');
 const empty=P.setWeekNotes(saved,monday,'');
 a.equal(P.notesForWeek(P.selectWeek(empty,'2027-01-11'),monday),'');
 a.equal(P.selectWeek(empty,'2027-01-18').notes,'');
 a.equal(P.normalize(JSON.parse(JSON.stringify(saved))).weekNotes[monday],'Supper A');
});
test('v1 coach draft edits its own week but cannot inject, erase or publish private archived notes',()=>{
 const old=P.setWeekNotes(P.setWeekNotes(plan(),monday,'A private supper'),'2027-01-11','Current supper');
 const draft=JSON.parse(P.exportDraft(old));
 draft.plan.notes='Coach updated';draft.plan.weekNotes={ [monday]:'overwrite' };
 const next=P.previewImport(JSON.stringify(draft),old);
 a.equal(next.notes,'Coach updated');a.equal(P.notesForWeek(next,monday),'A private supper');
 a.equal(P.previewGroceriesOnly(JSON.stringify(draft),old).weekNotes[monday],'A private supper');
 a.equal(P.exportDraft(next).includes('A private supper'),false);
 a.throws(()=>P.normalize({...old,weekNotes:{'2027-02-30':'bad'}}),/date/);
 a.throws(()=>P.normalize({...old,weekNotes:{'2027-01-11':'duplicate active'}}),/Duplicate current/);
});
test('weekly local notes use existing scope and shared publication protects revision and only exposes selected notes',async()=>{
 const w=handoffWorld(),p=w.p,o=p.scope(),M=w.c.FitMealPlanner;
 let s=p.mutate(o,0,x=>M.setWeekNotes(x,monday,'Previous supper'));
 await p.publish(o,s.revision);
 const original=w.remote();s=p.mutate(o,s.revision,x=>M.selectWeek(x,'2027-01-11'));
 a.equal(s.notes,'');a.equal(M.notesForWeek(s,monday),'Previous supper');
 s=p.mutate(o,s.revision,x=>M.setWeekNotes(x,'2027-01-11','Next supper'));
 await p.publish(o,s.revision);
 a.equal(JSON.parse(w.remote()).plan.notes,'Next supper');
 a.equal(w.remote().includes('Previous supper'),false);
 a.equal(M.notesForWeek(p.state(),monday),'Previous supper');
 a.notEqual(w.remote(),original);
 w.changeOwner();a.throws(()=>p.state(),/verified account/);
});

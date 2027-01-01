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

'use strict';
// Exact tracker/Coach/Drift functions in a synthetic, storage-recording VM.
// The browser suite exercises the same entry points on a complete app.
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const tracker=fs.readFileSync('tracker.html','utf8'),food=fs.readFileSync('food.js','utf8');
const cut=(src,start,end)=>{const i=src.indexOf(start),j=src.indexOf(end,i);a.ok(i>=0&&j>i,start);return src.slice(i,j)};
const clone=x=>JSON.parse(JSON.stringify(x));
const code=cut(tracker,'function kcalPer100(', '/* Household units.')+
  cut(tracker,'function phaseRows() {','/* Weight math')+
  cut(tracker,'function entriesFor(', 'function snapshotFrom(')+
  cut(tracker,'function brandOf(', '\n')+'\n'+
  (tracker.includes('function readDay(day)')?cut(tracker,'function readDay(day)','const CT = {'):'')+
  'const CT={'+cut(tracker,'  getday(day) {','  getdashboard()')+'};\n'+
  cut(tracker,'function bookingApplies(', 'function skipBookingDate(')+
  cut(tracker,'function coachData(){','function personalLog()')+
  'const TrackerBridge={'+cut(tracker,' snapshot:()=>','\n};')+'};';
function world({planned=false,nutrition=true,clock='2026-12-27T21:00:00Z'}={}){
  let at=Date.parse(clock),seq=0;
  class FakeDate extends Date{constructor(...args){super(...(args.length?args:[at]))}static now(){return at}}
  const day=()=>new FakeDate().toISOString().slice(0,10);
  const tables={FoodEntries:{},FoodPhotos:{},Bookings:{},Foods:{},Phases:{p:{phase:'cut',startDate:'2026-11-01'}},Daily:{}};
  const settings={cut_kcal:2000,cut_protein_min:150,cut_carbs:215,cut_fat:60,training_days:'0,2,4',drift_on:'1',drift_time:'18:00',drift_no:'',drift_from:'',drift_to:'',drift_skip:'',drift_rest:''};
  const flags={nutrition,weight:true,plannedMeals:planned,reminders:true,smartDrift:true,workouts:true,workerControls:true};
  const q=[],touches=[],writes=[],disk=new Map(),sent=[],timers=[];
  const num=v=>v==null||v===''?null:Number.isFinite(parseFloat(v))?parseFloat(v):null;
  const meta={lastSync:new FakeDate().toISOString(),lastError:null};
  const c=vm.createContext({window:{FITCO_EMBED:true},Date:FakeDate,document:{addEventListener(){}},navigator:{onLine:true},parent:{FitcoShell:{trainingState:async()=>({train:false})}},
    FitcoFlags:{on:k=>!!flags[k],me:()=>({email:'fake@example.invalid'})},FitTargets:{targetKeys:['kcal','kcalHigh','proteinMin','proteinMax','carbs','fat']},
    FitNudges:{clean:x=>x},CFG:{PUSH_URL:'synthetic'},FA:{token:()=> 'fake'},pushState:()=> 'off',Checkins:{silent:()=>false},
    pushFetch:async(route,body)=>{sent.push(clone({route,body}));if(body.on&&settings.failOn)throw Error('lost reply');return {said:'fine',ok:true,cancelId:body.cancelId,cancelledThrough:Math.max(body.cancelThrough||0,at)}},setTimeout:f=>(timers.push(f),++seq),clearTimeout(){},
    T:t=>tables[t],S:k=>String(settings[k]??''),SN:k=>num(settings[k]),todayStr:day,nowIso:()=>new FakeDate().toISOString(),
    addDays:(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+n*864e5).toISOString().slice(0,10),dow:d=>new Date(d+'T00:00:00Z').getUTCDay(),
    normDate:d=>d,ymd:d=>d.toISOString().slice(0,10),num,bool:v=>v===true||/^(true|yes|y|1|x|✓)$/i.test(String(v??'').trim()),r1:n=>Math.round((n||0)*10)/10,
    PHASE_NAME:{cut:'Cut'},MEALS:[['breakfast','Breakfast'],['lunch','Lunch'],['supper','Supper']],weights:()=>[],META:meta,QUEUE:q,reminderOnly:false,
    TrackerStore:{touch:d=>touches.push(d)},enqueue:o=>q.push(clone(o)),persist:()=>{writes.push('persist');disk.set('db',JSON.stringify(tables));disk.set('q',JSON.stringify(q))},
    SHEET_ID:()=> 'SYNTHETIC',loadJSON:k=>JSON.parse(disk.get(k)??'null'),writeLS:(k,v)=>{writes.push(k);disk.set(k,JSON.stringify(v))},
    localStorage:{setItem:(k,v)=>{writes.push(k);disk.set(k,String(v))},getItem:k=>disk.get(k)??null,removeItem:k=>{writes.push(k);disk.delete(k)}},
    hm:s=>{const [h,m]=s.split(':').map(Number);return h*60+m}});
  vm.runInContext('const FoodKit=(()=>{'+cut(food,'  const on = key', '  const meals =')+cut(food,'  function confirmed(', '  function planTag(')+'return {confirmed,eaten}})();'+code,c);
  vm.runInContext(fs.readFileSync('drift.js','utf8')+';const FitDrift=window.FitDrift;',c);
  c.window.FITCO_EMBED=false;c.window.FitcoAuth=c.FA;c.FitcoAuth=c.FA;c.FitcoFlags.worker=()=> 'synthetic';
  c.AbortSignal=AbortSignal;c.performance={now:()=>at};c.crypto=crypto;c.Event=Event;c.window.dispatchEvent=()=>{};c.render=()=>{};c.showBanner=()=>{};
  c.fetch=async(url,opt)=>{const body=JSON.parse(opt.body);sent.push(clone({route:'/drift',body}));return {ok:true,json:async()=>({ok:true,cancelId:body.cancelId,cancelledThrough:Math.max(body.cancelThrough,at)})}};
  vm.runInContext("const owner=()=>({email:'fake@example.invalid'}),identity=async()=>owner().email;"+cut(fs.readFileSync('guard.js','utf8'),"  const driftKey=", "  window.FitcoGuard=")+";const FitcoGuard={driftOwner,driftRead,driftOff,driftAttempt,driftEnable,driftRetry};",c);
  c.window.FITCO_EMBED=true;c.parent.FitcoGuard={driftRetry:()=>{c.window.FITCO_EMBED=false;const p=vm.runInContext('driftRetry()',c);c.window.FITCO_EMBED=true;return p}};
  vm.runInContext(fs.readFileSync('tracker-alerts.js','utf8')+';const CoachAlerts=window.CoachAlerts;',c);
  const js=x=>vm.runInContext(x,c),booking=(id,start=day(),end=start,extra={})=>{tables.Bookings[id]={id,name:'Synthetic food',meal:'breakfast',grams:100,startDate:start,endDate:end,days:'all',kcal100:300,p100:10,c100:50,f100:5,...extra}};
  const state=()=>JSON.stringify({tables,q,meta,touches,writes,disk:[...disk]});
  const call=async()=>{js('CoachAlerts.tellSoon()');a.ok(timers.length);await timers.shift()()};
  return {js,day,tables,q,touches,writes,sent,flags,settings,meta,disk,booking,state,call,next:()=>at+=864e5,offline:()=>c.navigator.onLine=false};
}
test('ARCH01 Today first and repeated reads show scheduled food without storage or queue writes',()=>{
  const w=world();w.booking('b1');w.offline();let before=w.state();
  a.equal(w.js('TrackerBridge.snapshot().day.totals.kcal'),300);
  a.equal(w.js('TrackerBridge.snapshot().day.totals.kcal'),300);
  a.equal(w.state(),before);
  const x=w.js('CT.getday(todayStr())');a.equal(x.totals.kcal,300);a.equal(w.q.length,1);a.equal(Object.keys(w.tables.FoodEntries).length,1);a.equal(w.writes.length,1);
  before=w.state();a.equal(w.js('CT.getday(todayStr()).totals.kcal'),300);a.equal(w.js('TrackerBridge.snapshot().day.totals.kcal'),300);a.equal(w.state(),before);
});
test('ARCH01 Coach first and repeated reads include today and 35 past days, but not skipped, future or older unsaved rows',()=>{
  const w=world();w.booking('b1','2026-11-20','2026-12-28',{skipDates:'2026-12-25'});
  const before=w.state(),one=clone(w.js('coachData()')),two=clone(w.js('coachData()'));
  a.deepEqual(one,two);a.equal(one.food.days.length,35);a.equal(one.food.left.kcal,1700);
  a.ok(one.food.days.every(x=>x.kcal===300&&x.day!=='2026-12-25'&&x.day>='2026-11-22'&&x.day<=w.day()));a.equal(w.state(),before);
});
test('ARCH01 planned meals remain uncounted unless confirmed; saved rows win and skipped days never reappear',()=>{
  const w=world({planned:true});w.booking('b1');w.booking('b2');const day=w.day(),id='bk_b1_'+day;
  w.disk.set('ct_food_plan_'+day+'_SYNTHETIC',JSON.stringify([id]));
  let before=w.state();a.equal(w.js('TrackerBridge.snapshot().day.totals.kcal'),300);a.equal(w.js('coachData().food.days[0].kcal'),300);a.equal(w.state(),before);
  w.js('CT.getday(todayStr())');w.tables.FoodEntries[id].kcal=500;w.tables.Bookings.b2.skipDates=day;delete w.tables.FoodEntries['bk_b2_'+day];w.q.length=0;
  before=w.state();a.equal(w.js('TrackerBridge.snapshot().day.totals.kcal'),500);a.equal(w.js('coachData().food.days[0].kcal'),500);a.equal(w.state(),before);
});
test('ARCH01 read-only calls obey module flag, previous/next date and training/rest/weekday booking rules',()=>{
  const w=world({nutrition:false});w.booking('b1','2026-12-27','2026-12-28',{days:'training'});w.booking('b2','2026-12-27','2026-12-28',{days:'rest'});w.booking('b3','2026-12-27','2026-12-28',{days:'dow:0'});
  let before=w.state();a.equal(w.js('TrackerBridge.snapshot().day'),null);a.equal(w.js('coachData().food'),undefined);a.equal(w.state(),before);
  w.flags.nutrition=true;a.equal(w.js('TrackerBridge.snapshot().day.totals.kcal'),600);w.next();a.equal(w.js('TrackerBridge.snapshot().day.totals.kcal'),300);a.equal(w.state(),before);
});
test('ARCH01 Smart Drift does not transmit unsaved bookings, even if queue was empty on entry; normal synced data still transmits',async()=>{
  const w=world();w.booking('b1');const before=w.state();await w.call();a.equal(w.sent.length,0);a.equal(w.state(),before);
  w.js('CT.getday(todayStr())');await w.call();a.equal(w.sent.length,0,'pending upload');
  w.q.length=0;await w.call();a.equal(w.sent.length,1);a.equal(w.sent[0].body.day.kcal,300);a.equal(w.sent[0].body.day.foods,1);
});

test('ARCH01 local Drift banner also waits for persisted food, including unconfirmed planned bookings',async()=>{
  for(const planned of [false,true]){
    const w=world({planned});w.booking('b1');
    const before=w.state();a.equal(w.js('CoachAlerts.banner({train:true,session:"none"})'),null);
    a.equal(w.state(),before);await w.call();a.equal(w.sent.length,0);a.equal(w.state(),before);
  }
});
test('ARCH01 malformed duplicate booking ids still materialize exactly one row per date',()=>{
  const w=world();w.booking('b1');w.tables.Bookings.duplicate={...w.tables.Bookings.b1};
  const before=w.state();a.equal(w.js('TrackerBridge.snapshot().day.totals.kcal'),300);a.equal(w.state(),before);
  w.js('CT.getday(todayStr())');a.equal(Object.keys(w.tables.FoodEntries).length,1);a.equal(w.q.length,1);
});
test('NEW01 lost ON acknowledgement still cancels after OFF and capability revocation',async()=>{
 const w=world();w.settings.failOn=true;await w.call();a.equal(w.sent.length,1);w.settings.drift_on="0";w.flags.workerControls=false;await w.call();a.equal(w.sent.length,2);a.equal(w.sent[1].body.on,false);
});

test('NEW01 explicitly saved legacy OFF without marker cancels exactly once',async()=>{
 const w=world();w.settings.drift_on='0';await w.call();a.equal(w.sent.length,1);a.equal(w.sent[0].body.on,false);await w.call();a.equal(w.sent.length,1);
});

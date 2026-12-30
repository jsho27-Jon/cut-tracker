'use strict';
// Daily burn screen (release A) in a small made-up app. The real app runs the same file in tests/browser/run.py.
const {test}=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const read=f=>fs.readFileSync(f,'utf8'),view=read('burn-view.js'),burn=read('burn.js'),TODAY='2027-03-31',plain=x=>JSON.parse(JSON.stringify(x));
const add=(d,n)=>new Date(Date.parse(d+'T12:00:00Z')+n*864e5).toISOString().slice(0,10),freeze=o=>{for(const v of Object.values(o))if(v&&typeof v==='object')freeze(v);return Object.freeze(o)};
const T={kcal:1800,kcalHigh:null,proteinMin:180,proteinMax:200,carbs:135,fat:60};
const cutFood=(from,to)=>{const s=read('food.js'),i=s.indexOf(from),j=s.indexOf(to,i);a.ok(i>=0&&j>i,from);return s.slice(i,j)};
function log({days=40,kcal=2000,lb=190,loss=1}={}){
 const entries={},daily={};
 for(let i=days;i>=1;i--)for(const [m,s]of [['lunch',.5],['supper',.5]]){const id='e'+i+m;entries[id]={id,day:add(TODAY,-i),meal:m,kcal:kcal*s}}
 for(let i=days;i>=0;i--)daily[add(TODAY,-i)]={date:add(TODAY,-i),weight:Math.round((lb-(days-i)*loss/7)*10)/10};
 return {entries,daily};
}
function world({flags={},modules={},settings={},phases=[{id:'p1',phase:'cut',startDate:'2026-10-01',...T}],data=log(),confirmedIds={},locked=false,meta={lastSync:'x'},db={}}={}){
 const on={dailyBurn:true,...flags},mod={nutrition:true,weight:true,...modules},writes=[],said=[];
 const tables=freeze({FoodEntries:data.entries,Daily:data.daily}),stack=[];
 const c=vm.createContext({console,Object,T:t=>tables[t]||{},S:k=>String(settings[k]??''),DB:db,META:meta,CONFIGURED:true,SHEET_ID:()=>'SYNTHETIC',SHEETSTACK:stack,todayStr:()=>TODAY,addDays:add,
  daysBetween:(x,y)=>Math.round((Date.parse(y)-Date.parse(x))/864e5),normDate:d=>String(d||'').slice(0,10),esc:s=>String(s).replace(/[&<>"]/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[m])),shortDate:d=>d,longDate:d=>d,
  phaseRows:()=>phases,currentPhase:()=>phases.at(-1),phaseTargets:p=>p,settingsTargets:()=>T,macroKcal:(p,x,f)=>p==null||x==null||f==null?null:p*4+x*4+f*9,PHASE_NAME:{cut:'Cut'},loadJSON:k=>confirmedIds[k.replace('ct_food_plan_','').replace('_SYNTHETIC','')],
  FitcoFlags:{on:k=>!!on[k],me:()=>({email:'synthetic@example.test'})},TrackerSetupFlow:{module:k=>!!mod[k]},TrackerStore:{locked:()=>locked},tapAuth(){},run:(p,f,done,o)=>{const r=f();writes.push(['options',plain(o)]);said.push(r.message);done?.(r)},
  CT:{updatesettings:v=>{writes.push(plain(v));Object.assign(settings,v)}},confirmBox:async()=>true,showBanner:m=>said.push(m),addTodayBtns(){},closeSheet(){stack.pop()},
  openSheet:(title,html)=>{const box={innerHTML:html,contains:()=>false},pane={scrollTop:0,focus(){}},w={isConnected:true,box,pane};stack.push(w);return w},document:{activeElement:null},
  $:(q,root)=>q==='.sheet-body'?root.box:q==='.sheet'?root.pane:q==='#burnStart'&&root?.start?root.start:null});
 c.window=c;vm.runInContext("window.FoodKit=(()=>{const on=k=>FitcoFlags.on(k);const scoped=k=>'ct_food_'+k+'_'+SHEET_ID();"+cutFood('  function confirmed(','  function planTag(')+'return {confirmed,eaten}})()',c);vm.runInContext(burn,c);   // the app's own confirmed() and eaten()
 vm.runInContext(view,c);
 return {c,on,mod,settings,writes,said,stack,V:c.FitBurnView,html:()=>stack.at(-1)?.box.innerHTML||''};
}
function switches(flags={},admin=false,email='synthetic@example.test'){
 const store=new Map([['fitco-me',JSON.stringify({email,admin})],['fitco-flags-owner',JSON.stringify(email)],['fitco-flags',JSON.stringify(flags)]]);
 const w={document:{documentElement:{dataset:{}},head:{appendChild(){}},getElementById:()=>null,createElement:()=>({})},Event:class{},localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},addEventListener(){},dispatchEvent(){},setTimeout(){},clearTimeout(){},navigator:{onLine:false},location:{search:''}};
 w.window=w;vm.createContext(w);for(const f of ['features.js','flags.js'])vm.runInContext(read(f),w);return w.FitcoFlags;
}
const wired=/^dailyBurn /m.test(read('features.js'));   // the shared-file wiring is a separate, held patch

test('DB-01b OFF for everyone: both admins, an existing person and an invited person',{skip:!wired&&'needs the integration patch'},()=>{
 for(const [who,admin]of [['first admin',true],['second admin',true],['existing',false],['invited',false]])a.equal(switches({},admin,who.replace(' ','.')+'@example.test').on('dailyBurn'),false,who);
 const row=switches().FEATURES.find(f=>f.key==='dailyBurn');a.equal(row.def,false);a.notEqual(row.adminDefault,true,'no admin default');
});
test('DB-01c ON for one person through their own switch, and OFF wins again',{skip:!wired&&'needs the integration patch'},()=>{
 for(const admin of [true,false]){a.equal(switches({dailyBurn:true,nutrition:true,weight:true},admin).on('dailyBurn'),true);a.equal(switches({dailyBurn:false},admin).on('dailyBurn'),false)}
});
test('DB-16 emergency pause and Food off both turn it off',{skip:!wired&&'needs the integration patch'},()=>{
 for(const admin of [true,false]){a.equal(switches({dailyBurn:true,pauseEnhancements:true},admin).on('dailyBurn'),false,'pause');a.equal(switches({dailyBurn:true,nutrition:false},admin).on('dailyBurn'),false,'no Food')}
});
test('DB-19 its three files are in the page and in the offline list',{skip:!wired&&'needs the integration patch'},()=>{
 const page=read('tracker.html'),list=JSON.parse(read('sw.js').match(/const files=(\{[\s\S]*?\});/)[1]);
 for(const f of ['burn.js','burn-view.js','burn.css']){a.match(page,new RegExp('(src|href)="'+f.replace('.','\\.')+'"'),f);a.match(list[f]||'',/^[0-9a-f]{64}$/,f)}
});
test('DB-17 needs the switch, Food and Weight, and shows nothing without all three',()=>{
 a.match(world().V.card(),/data-card="burn"/);
 for(const o of [{flags:{dailyBurn:false}},{modules:{nutrition:false}},{modules:{weight:false}}]){const w=world(o);a.equal(w.V.card(),'');w.V.acts.burnOpen();a.equal(w.stack.length,0);a.equal(w.writes.length,0)}
});
test('DB-02 looking never writes: every row is frozen and no save is made',()=>{
 const w=world();w.V.card();w.V.acts.burnOpen();w.V.refresh();w.V.acts.burnWeeks({dataset:{weeks:'26'}});w.V.acts.burnPick({dataset:{day:add(TODAY,-3)}});
 a.match(w.html(),/This day counts/);a.equal(w.writes.length,0);
});
test('the only saves are burn_marks and burn_start, and nothing is sent anywhere',()=>{
 a.deepEqual([...view.matchAll(/CT\.(\w+)/g)].map(m=>m[1]),['updatesettings']);a.deepEqual([...new Set([...view.matchAll(/save\(\(\)=>[\s\S]*?\{(burn_\w+):/g)].map(m=>m[1]))].sort(),['burn_marks','burn_start']);
 for(const f of [view,burn])a.doesNotMatch(f,/fetch\(|XMLHttpRequest|sendBeacon|postMessage|WebSocket|localStorage|sessionStorage|console\.|putRec|enqueue|getday|materializeBookings|updatetargets|pushFetch|gemini/i);
 a.doesNotMatch(view,/propos|burn_props|burn_day|burn_log|burn_seen/i,'nothing from release B');
});
test('the card: an answer with its range, target and the promise',()=>{
 const h=world().V.card();a.match(h,/burn-big">2,500 /);a.match(h,/Likely between 2,430 and 2,580\.|Likely between 2,420 and 2,570\./);a.match(h,/Your target<\/span><b>1,800</);a.match(h,/never changes your targets/);a.doesNotMatch(h,/Early/);
});
test('DB-03 20 days, then an early answer at 21, steady at 28',()=>{
 a.match(world({data:log({days:20})}).V.card(),/20 of 21 days so far/);a.match(world({data:log({days:21})}).V.card(),/burn-big[\s\S]*Early\. 21 days so far, and it steadies at 28/);a.doesNotMatch(world({data:log({days:28})}).V.card(),/Early/);
});
test('each missing thing is named in one plain line',()=>{
 const none=world({data:{entries:{},daily:{}}});a.match(none.V.card(),/Log your food and weigh in for 21 days/);a.doesNotMatch(none.V.card(),/burnOpen/);
 const few=log();for(const [k,e]of Object.entries(few.entries))if(+e.day.slice(-2)%2)delete few.entries[k];a.match(world({data:few}).V.card(),/of 27 food days so far\. A day counts when you log at least two meals/);
 const late=log();for(let i=0;i<7;i++)if(i!==3)delete late.daily[add(TODAY,-i)];a.match(world({data:late}).V.card(),/Weigh in 2 more times this week[\s\S]*data-act="goWeighin"/);a.doesNotMatch(world().V.card(),/goWeighin/);
 const phases=[{id:'p1',phase:'cut',startDate:'2026-10-01',...T},{id:'p2',phase:'maintenance',startDate:add(TODAY,-2),...T,kcal:2300}],settle=world({phases}).V.card();a.match(settle,/just started a new phase\. Its first 5 days/);a.match(settle,/Last estimate: about 2,\d{3} calories a day/);
 a.match(world({data:log({kcal:600,loss:0})}).V.card(),/don’t fit together yet/);
 a.match(world({db:{lost:true}}).V.card(),/still loading/);a.match(world({data:{entries:{},daily:{}},meta:{}}).V.card(),/still loading/);
});
test('DB-09 the days after a big change are shaded, and a small change is not',()=>{
 const show=kcal=>{const w=world({phases:[{id:'p1',phase:'cut',startDate:'2026-10-01',...T},{id:'p2',phase:'maintenance',startDate:add(TODAY,-15),...T,kcal}]});w.V.acts.burnOpen();return w.html()};
 a.match(show(2245),/burn-settle[\s\S]*New phase, not counted/);a.doesNotMatch(show(1900),/burn-settle/);
});
test('DB-12 no carbs target, or macros that don’t add up: the estimate still shows',()=>{
 const one=t=>world({phases:[{id:'p1',phase:'cut',startDate:'2026-10-01',...T,...t}]}).V.card();
 a.match(one({kcal:null,carbs:null}),/2,500[\s\S]*Not set/);a.match(one({kcal:2100}),/2,500[\s\S]*Review your targets/);a.doesNotMatch(one({}),/Review your targets/);
});
test('marks: read, save, undo, and old ones drop off',()=>{
 const w=world({settings:{burn_marks:'2027-03-10:short, junk,2027-13-99:nope,2025-01-01:full'}});a.deepEqual(plain(w.V.marks('2027-03-10:short, junk,x:full')),{'2027-03-10':'short'});
 w.V.acts.burnOpen();const day=add(TODAY,-4);w.V.acts.burnMark({dataset:{day,mark:'short'}});
 a.equal(w.settings.burn_marks,'2027-03-10:short,'+day+':short','in order, with the 2025 one gone');a.deepEqual(w.writes.at(-1),['options',{verifyWrites:true}]);a.match(w.html(),/You marked it unfinished/);
 w.V.acts.burnMark({dataset:{day,mark:''}});a.equal(w.settings.burn_marks,'2027-03-10:short');
 const n=w.writes.length;for(const d of [TODAY,add(TODAY,1),'nonsense',''])w.V.acts.burnMark({dataset:{day:d,mark:'full'}});a.equal(w.writes.length,n,'today, later and nonsense are refused');
});
test('DB-06 "That was all I ate" makes a one-meal day count, and Undo puts it back',()=>{
 const data=log(),day=add(TODAY,-6);delete data.entries['e6lunch'];const w=world({data});w.V.acts.burnOpen();a.match(w.html(),/Only one meal/);
 w.V.acts.burnPick({dataset:{day}});a.match(w.html(),/That was all I ate/);w.V.acts.burnMark({dataset:{day,mark:'full'}});a.match(w.html(),/so it counts/);a.doesNotMatch(w.html(),/Only one meal/);
 w.V.acts.burnMark({dataset:{day,mark:''}});a.match(w.html(),/Only one meal/);
});
test('DB-07 booked food that is not confirmed never counts, with Confirm planned meals on or off',()=>{
 const day=add(TODAY,-6),make=o=>{const data=log();data.entries.b={id:'b',day,meal:'snack',kcal:200,bookingId:'k'};data.entries.c={id:'c',day,meal:'breakfast',kcal:300,bookingId:'k2'};return world({data,...o})};
 for(const plannedMeals of [false,true]){
  const flags={plannedMeals},pick=w=>{w.V.acts.burnOpen();w.V.acts.burnPick({dataset:{day}});return w.html()},D=w=>vm.runInContext("FitBurn.estimate",w.c);
  let w=make({flags}),h=pick(w);a.match(h,/Booked food not confirmed/);a.match(h,/2,000 calories, 2 meals\. Booked food not confirmed, so it’s left out\. Booked food you haven’t confirmed isn’t included\./,'neither booking is in the total');a.equal(w.writes.length,0,'looking confirms nothing');
  w=make({flags,confirmedIds:{['plan_'+day]:['c'],[day]:['c']}});h=pick(w);a.match(h,/2,300 calories, 3 meals\. Booked food not confirmed/,'the confirmed one is in, the other is not');
  // "That was all I ate" counts the day on confirmed food alone.
  w.V.acts.burnMark({dataset:{day,mark:'full'}});h=w.html();a.match(h,/2,300 calories, 3 meals\. You said that was all you ate, so it counts\. Booked food you haven’t confirmed isn’t included/);a.doesNotMatch(h,/2,500 calories, 4 meals/);
  a.match(h,/you logged 2,009 calories a day, on 35 days that count/,'34 days of 2,000 and one of 2,300');
  // All confirmed: a normal day.
  h=pick(make({flags,confirmedIds:{[day]:['b','c']}}));a.match(h,/2,500 calories, 4 meals\. This day counts\./);a.doesNotMatch(h,/haven’t confirmed/);
  // Only an unconfirmed booking: no calories, and "full" is not offered.
  const data=log();delete data.entries.e6lunch;delete data.entries.e6supper;data.entries.b={id:'b',day,meal:'snack',kcal:200,bookingId:'k'};w=world({data,flags,settings:{burn_marks:day+':full'}});h=pick(w);a.match(h,/Booked food not confirmed, so it’s left out/);a.doesNotMatch(h,/200 calories/);
 }
});
/* One meal 50 days ago in an 80-day log: Halpert's case. */
const older=(kind='meals')=>{const data=log({days:80}),d=add(TODAY,-50);if(kind==='meals')delete data.entries.e50lunch;if(kind==='blank'){delete data.entries.e50lunch;delete data.entries.e50supper}return {data,d}};
const box=h=>h.match(/id="burnDayBox"[^>]*>([\s\S]*?)<\/section>/)[1];
test('DB-21 a day before today’s window never says it counts, and says what earlier estimates did',()=>{
 const start=add(TODAY,-35),at=(o,day)=>{const w=world(o);w.V.acts.burnOpen();w.V.acts.burnDay?.({value:day});w.V.changes.burnDay({value:day});return [w,box(w.html())]};
 let {data,d}=older(),[w,b]=at({data},d);a.doesNotMatch(b,/This day counts|so it counts/);a.match(b,new RegExp('Today’s estimate starts '+start+', so it doesn’t use this day\\. Earlier estimates left it out: only one meal\\.'));a.match(b,/That was all I ate/);a.doesNotMatch(b,/didn’t finish/);
 w.V.acts.burnMark({dataset:{day:d,mark:'full'}});b=box(w.html());a.match(b,/You said that was all you ate\. Today’s estimate starts[^.]*\. Earlier estimates counted it\./);a.match(b,/Undo/);a.doesNotMatch(b,/so it counts/);
 [,b]=at({data:log({days:80})},d);a.match(b,/doesn’t use this day\. Earlier estimates counted it\./);a.match(b,/didn’t finish logging/);
 [,b]=at({data:older('blank').data},d);a.match(b,/nothing logged, so no estimate uses it/);
 [,b]=at({data:log({days:80})},start);a.match(b,/This day counts\./,'first day in the window');[,b]=at({data:log({days:80})},add(TODAY,-36));a.match(b,/doesn’t use this day/,'the day before it');
});
test('DB-21 fresh start, a new phase and no estimate each say their own reason',()=>{
 const at=(o,day)=>{const w=world(o);w.V.acts.burnOpen();w.V.changes.burnDay({value:day});return box(w.html())},data=log({days:80});
 a.match(at({data,settings:{burn_start:add(TODAY,-10)}},add(TODAY,-20)),/before your fresh start, so today’s estimate doesn’t use it\. Earlier estimates counted it\./);
 const phases=[{id:'p1',phase:'cut',startDate:'2026-10-01',...T},{id:'p2',phase:'maintenance',startDate:add(TODAY,-2),...T,kcal:2300}];
 const settling=at({data,phases},add(TODAY,-20));a.match(settling,/A new phase just started, so today’s estimate doesn’t use it\. Earlier estimates counted it\./);
 // Between two changes 12 days apart there was never an estimate, so none is claimed.
 const quick=[['p1',-200,1800],['p2',-50,2300],['p3',-38,1800]].map(([id,n,kcal])=>({id,phase:'cut',startDate:add(TODAY,n),...T,kcal})),none=at({data,phases:quick},add(TODAY,-42));a.match(none,/doesn’t use this day\./);a.doesNotMatch(none,/[Ee]arlier estimates/);
 a.match(at({data:{entries:data.entries,daily:{}}},add(TODAY,-20)),/There is no estimate today\./);
});
test('DB-21 the food chart, its words and its key keep the three kinds apart',()=>{
 const {data}=older(),w=world({data});w.V.acts.burnOpen();const h=w.html(),n=c=>(h.match(new RegExp('class="burn-'+c+'"','g'))||[]).length;
 a.deepEqual([n('in'),n('out'),n('old')],[35,0,45]);a.match(h,/Calories logged on 80 days\. In today’s estimate, 35 days count and 0 left out\. It doesn’t use the other 45\./);a.match(h,/k-old[^/]*<\/i>Not in today’s estimate/);
 const fresh=world({data:log({days:30})});fresh.V.acts.burnOpen();a.doesNotMatch(fresh.html(),/burn-old|k-old/,'no key for something not shown');
});
test('DB-21 the weekly numbers and old odd weigh-ins follow the estimate of that week',()=>{
 const {data}=older();data.daily[add(TODAY,-55)].weight+=20;const w=world({data});w.V.acts.burnOpen();const h=w.html();
 a.match(h,new RegExp('Left out, because it is more than 5 lb[^<]*'+add(TODAY,-55)));const row=h.match(new RegExp('<th scope="row">'+add(TODAY,-49)+'</th><td>[^<]*</td><td>([^<]*)</td><td>([^<]*)</td>'));a.equal(row[1],'2,000','the one-meal day is not in that week’s average');
 a.ok(+h.match(new RegExp('<th scope="row">'+add(TODAY,-49)+'</th><td>[^<]*</td><td>[^<]*</td><td>([^<]*)<'))[1]<187,'nor the weigh-in 20 lb too high');
});
test('DB-21 the short way to an earlier estimate gives the same answer as the whole log',()=>{
 const asOf=vm.runInNewContext('FitBurn=>{const addDays='+add.toString()+';'+view.slice(view.indexOf(' function asOf('),view.indexOf(' /* Is a day in this estimate'))+'return asOf}'),B=require('../burn.js');let n=0,ready=0;
 for(let seed=1;seed<=12;seed++){let x=seed*7919;const rnd=()=>(x=(x*16807)%2147483647)/2147483647,food=[],weighIns=[];
  for(let i=150;i>=0;i--){const day=add(TODAY,-i);if(i>95&&i<120&&seed%3===0)continue;if(rnd()>.12)food.push({day,kcal:Math.round((rnd()<.06?700:2000)+rnd()*500),meals:rnd()<.08?1:3,...(rnd()<.04?{waiting:true}:{}),...(rnd()<.04?{mark:rnd()<.5?'full':'short'}:{})});if(rnd()>.25)weighIns.push({day,lb:190-(150-i)*.1+rnd()*2+(rnd()<.02?12:0)})}
  const D={food,weighIns,phases:[{start:'2026-10-01',kcal:1800},{start:add(TODAY,-70),kcal:2400}],...(seed%2?{start:add(TODAY,-60)}:{})};
  for(let i=0;i<=150;i++){const day=add(TODAY,-i),whole=plain(B.estimate(D,day));a.deepEqual(plain(asOf(B)(D,day)),whole,seed+' '+day);n++;ready+=whole.ready}
 }
 a.equal(n,1812);a.ok(ready>600,ready+' ready');
});
test('a day too old to keep a mark says so, and saves nothing',()=>{
 const w=world({data:log({days:260})});w.V.acts.burnOpen();w.V.changes.burnDay({value:add(TODAY,-210)});a.match(box(w.html()),/too old to change here/);a.doesNotMatch(box(w.html()),/data-mark/);w.V.acts.burnMark({dataset:{day:add(TODAY,-210),mark:'short'}});a.equal(w.writes.length,0);
 w.V.acts.burnMark({dataset:{day:add(TODAY,-200),mark:'short'}});a.equal(w.settings.burn_marks,add(TODAY,-200)+':short');
});
test('DB-10 Start fresh saves one day, refuses a later one, and clears',async()=>{
 const w=world();w.V.acts.burnOpen();w.stack[0].start={value:add(TODAY,3)};await w.V.acts.burnFresh();a.equal(w.writes.length,0);a.match(w.said.at(-1),/today or an earlier day/);
 w.stack[0].start={value:''};await w.V.acts.burnFresh();a.equal(w.writes.length,0);
 w.stack[0].start={value:add(TODAY,-10)};await w.V.acts.burnFresh();a.deepEqual(w.writes[0],{burn_start:add(TODAY,-10)});a.match(w.html(),/Counting from/);a.match(w.html(),/10 of 21 days/);
 w.V.acts.burnClear();a.equal(w.settings.burn_start,'');a.match(w.html(),/2,500/);
 const no=world();no.c.confirmBox=async()=>false;no.V.acts.burnOpen();no.stack[0].start={value:add(TODAY,-10)};await no.V.acts.burnFresh();a.equal(no.writes.length,0,'Cancel saves nothing');
});
/* Start fresh, with the answer to "are you sure?" held back. */
const wait=()=>new Promise(r=>setImmediate(r)),A='a@example.test',B2='b@example.test',D10=add(TODAY,-10);
function held(){
 const w=world({settings:{burn_marks:add(TODAY,-3)+':short',fiber_g:'31'}}),answers=[];w.who=A;w.id='SHEET-A';w.c.FitcoFlags.me=()=>({email:w.who});w.c.SHEET_ID=()=>w.id;w.c.confirmBox=()=>new Promise(r=>answers.push(r));
 w.V.acts.burnOpen();w.ask=()=>{w.stack.at(-1).start={value:D10};w.V.acts.burnFresh()};w.reopen=()=>{w.stack.pop();w.V.refresh();w.V.acts.burnOpen()};w.answers=answers;w.before=plain(w.settings);return w;
}
test('DB-22 a late yes to Start fresh saves only on the account, Sheet and screen it was asked on',async()=>{
 for(const [name,change] of [
  ['another account, reopened',w=>{w.who=B2;w.id='SHEET-B';w.reopen()}],['another account, same screen',w=>{w.who=B2}],['another Sheet, reopened',w=>{w.id='SHEET-B';w.reopen()}],['another Sheet, same screen',w=>{w.id='SHEET-B'}],
  ['same account, closed and opened again',w=>w.reopen()],['closed',w=>{w.stack.pop();w.V.refresh()}],['away and back',w=>{w.who=B2;w.V.refresh();w.who=A;w.V.acts.burnOpen()}],['switch off',w=>{w.on.dailyBurn=false}],['Food off',w=>{w.mod.nutrition=false}],['Weight off',w=>{w.mod.weight=false}]]){
  const w=held();w.ask();change(w);w.answers[0](true);await wait();a.deepEqual(w.writes,[],name);a.deepEqual(w.settings,w.before,name);a.match(w.said.at(-1),/Nothing was changed/,name);
 }
 const ok=held();ok.ask();ok.answers[0](true);await wait();a.deepEqual(ok.settings,{...ok.before,burn_start:D10},'the same screen saves, and every other setting is as it was');
});
test('DB-22 only the newest question counts',async()=>{
 const w=held();w.ask();w.ask();w.answers[0](true);await wait();a.equal(w.writes.length,0);w.answers[1](true);await wait();a.equal(w.settings.burn_start,D10);
 const m=held();m.ask();m.V.acts.burnMark({dataset:{day:add(TODAY,-4),mark:'short'}});const n=m.writes.length;m.answers[0](true);await wait();a.equal(m.writes.length,n);a.equal(m.settings.burn_start,undefined);
});
/* The app's own run(), so its real Retry is what gets pressed. */
function failing(){
 const w=held(),t=read('tracker.html'),i=t.indexOf('function run(progress, fn, onDone, storeOptions)'),j=t.indexOf('\nfunction renderPill()',i);a.ok(i>0&&j>i);w.fail=1;w.retry=null;
 Object.assign(w.c,{hideBanner(){},toast:m=>m&&w.said.push(m),render(){w.V.refresh()},syncNow(){},setTimeout(){},clearTimeout(){},showBanner:(m,retry)=>{w.said.push(m);w.retry=retry},
  TrackerStore:{locked:()=>false,batch(fn){const was=plain(w.settings),n=w.writes.length,r=fn();if(w.fail){w.fail--;for(const k of Object.keys(w.settings))delete w.settings[k];Object.assign(w.settings,was);w.writes.length=n;throw Error('This phone is out of space.')}return r}}});
 vm.runInContext(t.slice(i,j),w.c);return w;
}
test('DB-22 Retry after a failed save works on the same screen, and nowhere else',async()=>{
 const day=add(TODAY,-4),mark=w=>w.V.acts.burnMark({dataset:{day,mark:'short'}}),fresh=async w=>{w.ask();w.answers.at(-1)(true);await wait()},clear=w=>w.V.acts.burnClear();
 for(const [act,done] of [[mark,{burn_marks:day+':short,'+add(TODAY,-3)+':short'}],[fresh,{burn_start:D10}],[clear,{burn_start:''}]]){
  const w=failing();await act(w);a.deepEqual(w.settings,w.before,'nothing kept from the failed try');a.equal(typeof w.retry,'function');w.retry();a.deepEqual(w.settings,{...w.before,...done});
  for(const [name,change] of [['other account',w=>{w.who=B2;w.id='SHEET-B';w.reopen()}],['other Sheet',w=>{w.id='SHEET-B'}],['reopened',w=>w.reopen()],['closed',w=>{w.stack.pop();w.V.refresh()}],['Food off',w=>{w.mod.nutrition=false}]]){
   const x=failing();await act(x);change(x);x.retry();a.deepEqual(x.settings,x.before,name);a.deepEqual(x.writes,[],name);a.match(x.said.at(-1),/Nothing was changed/,name);
  }
 }
});
test('DB-22 Retry keeps a mark that another phone added in the meantime',()=>{
 const w=failing(),day=add(TODAY,-4);w.V.acts.burnMark({dataset:{day,mark:'short'}});w.settings.burn_marks+=','+add(TODAY,-2)+':full';w.retry();a.deepEqual(plain(w.V.marks(w.settings.burn_marks)),{[day]:'short',[add(TODAY,-3)]:'short',[add(TODAY,-2)]:'full'});
});
test('DB-22 an old Retry cannot undo a newer mark',()=>{
 const w=failing(),mark=(n,m)=>w.V.acts.burnMark({dataset:{day:add(TODAY,-n),mark:m}});mark(4,'short');const old=w.retry;mark(5,'full');const now=plain(w.settings);a.match(now.burn_marks,/:full/);old();a.deepEqual(w.settings,now);
});
test('a save is refused after the switch, permission or person changes, and the screen closes',()=>{
 for(const change of [w=>w.on.dailyBurn=false,w=>w.mod.nutrition=false,w=>w.mod.weight=false,w=>w.c.SHEET_ID=()=>'OTHER',w=>w.c.FitcoFlags.me=()=>({email:'other@example.test'})]){
  const w=world();w.V.acts.burnOpen();change(w);w.V.acts.burnMark({dataset:{day:add(TODAY,-4),mark:'short'}});a.equal(w.writes.length,0);a.equal(w.stack.length,0);
 }
});
test('another open window: every save button is off',()=>{
 const w=world({locked:true});w.V.acts.burnOpen();w.V.acts.burnPick({dataset:{day:add(TODAY,-4)}});a.match(w.html(),/data-act="burnFresh" disabled/);a.match(w.html(),/data-mark="short" disabled/);
});
test('DB-15 every chart has words, days left out have a reason, and typed text is escaped',()=>{
 const data=log();data.entries.e9lunch.kcal=0;data.daily[add(TODAY,-12)].weight=215;const w=world({data,phases:[{id:'p0',phase:'cut',startDate:'2026-10-01',...T},{id:'p1',phase:'<img src=x>',startDate:add(TODAY,-20),...T}]});w.V.acts.burnOpen();const h=w.html();
 a.equal((h.match(/<svg /g)||[]).length,3);for(const label of h.match(/role="img" aria-label="[^"]+/g))a.ok(label.length>50,label);a.equal((h.match(/role="img"/g)||[]).length,3);
 a.match(h,/more than 5 lb/);a.match(h,/See the numbers by week/);a.doesNotMatch(h,/<img/);
});
test('when the two ways disagree it says so',()=>{
 const data=log();for(let i=22;i<29;i++)data.daily[add(TODAY,-i)].weight+=4.5;const w=world({data});w.V.acts.burnOpen();a.match(w.html(),/These don’t agree yet\. Give it another week/);a.match(w.V.card(),/by-hand check doesn’t agree yet/);a.doesNotMatch(world().V.card(),/by-hand/);const ok=world();ok.V.acts.burnOpen();a.doesNotMatch(ok.html(),/agree yet/);
});

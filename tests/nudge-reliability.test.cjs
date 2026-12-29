'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const w={};vm.runInNewContext(fs.readFileSync('nudges.js','utf8'),{window:w,Date,Intl,crypto,Uint8Array});const N=w.FitNudges;
const mk=(date,time,on=true)=>({id:'aaaa1',name:'Late reminder',text:'Synthetic only',date,time,on});
const ctx=(s,tz='America/Chicago')=>({epoch:Date.parse(s),tz});
test('NEW06 23:50 remains during midnight grace, expires at exact elapsed boundary, server receives intention',()=>{
 const n=mk('2026-12-24','23:50'),before=ctx('2026-12-25T06:01:00Z'),after=ctx('2026-12-25T06:50:00Z');
 a.equal(N.past(n,before),false);a.equal(N.past(n,after),true);
 a.equal(N.forServer([n],before).length,1);a.equal(N.forServer([n],after).length,1);a.equal(N.forServer([{...n,on:false}],before).length,0);
});
test('NEW06 spring gap, fall earlier fold, non-hour shift and skipped date',()=>{
 for(const [date,time,tz,instant] of [
 ['2027-03-14','02:30','America/Chicago','2027-03-14T08:00:00Z'],
 ['2026-11-01','01:30','America/Chicago','2026-11-01T06:30:00Z'],
 ['2026-10-04','02:10','Australia/Lord_Howe','2026-10-03T15:30:00Z'],
 ['2026-04-05','01:45','Australia/Lord_Howe','2026-04-04T14:45:00Z'],
 ['2026-11-01','00:50','America/Chicago','2026-11-01T05:50:00Z']]){
  const n=mk(date,time),epoch=Date.parse(instant);a.equal(N.resolve(date,time,tz),epoch);
  a.equal(N.past(n,{epoch:epoch+3599999,tz}),false);a.equal(N.past(n,{epoch:epoch+3600000,tz}),true);
 }
 a.equal(N.resolve('2011-12-30','12:00','Pacific/Apia'),null);
 a.equal(N.past(mk('2011-12-30','12:00'),ctx('2011-12-30T12:00:00Z','Pacific/Apia')),true);
 a.equal(N.past(mk('2026-12-24','23:50'),ctx('2026-12-29T00:00:00Z','Invalid/Zone')),false);
});

// Mount the actual editor callbacks and actual persistence adapter in a synthetic
// DOM/store; TrackerStore and the Settings/queue mutations are unmodified product functions.
const tracker=fs.readFileSync('tracker.html','utf8'),store=fs.readFileSync('tracker-store.js','utf8'),alerts=fs.readFileSync('tracker-alerts.js','utf8');
const cut=(s,b,e)=>{const i=s.indexOf(b),j=s.indexOf(e,i);a.ok(i>=0&&j>i,b);return s.slice(i,j)};
const plain=x=>JSON.parse(JSON.stringify(x));
function world({workout=false,paused=true,diskFault=null,old=false}={}){
 const email='synthetic@example.invalid',key='nudge_aaaa1',id='aaaa1',lk='fitco-workout-reminders-'+email;
 const n={id,name:'Paused',text:'Old text',time:'21:00',days:[1],on:!paused},row=N.row(n),other=N.row({...n,id:'bbbb1',name:'Other',on:true});
 const values={...row,...other,rem_weigh_on:'1',quiet:'21:00'};
 const initial={commit:'initial',tables:{Settings:Object.fromEntries(Object.entries(values).map(([key,value])=>[key,{key,value}])),FoodEntries:{}}};
 const data=new Map(workout?[[lk,JSON.stringify(values)]]:[['db',JSON.stringify(initial)],['q','[]'],['meta','{}']]);let who=email,flag=true,seq=0,closes=0,renders=0,writes=0,fail=diskFault,phone='on';
 const errors=[],toasts=[],registrations=[],timers=[],nodes=new Map();
 const mem={getItem:k=>data.get(k)??null,removeItem:k=>data.delete(k),setItem(k,v){writes++;if(fail?.key===k){const mode=fail.mode;fail=null;if(mode==='throw')throw Error('Synthetic quota failure');if(mode==='lost')return;if(mode==='after'){data.set(k,String(v));throw Error('Stopped after write')}}data.set(k,String(v))}};
 const node=k=>{if(!nodes.has(k))nodes.set(k,{value:({'#nd-name':'Paused','#nd-text':'New text','[data-ndtime][data-part="h"]':'9','[data-ndtime][data-part="m"]':'0','[data-ndtime][data-part="ap"]':'pm','#nd-date':'2099-01-01'}[k]||''),textContent:'',disabled:false,hidden:false,classList:{toggle(){}},setAttribute(){},focus(){}});return nodes.get(k)};
 const ctx=vm.createContext({window:{},Date,Intl,crypto,Uint8Array,localStorage:mem,reminderOnly:workout,reminderOwner:email,localReminderKey:lk,LS_DB:'db',LS_Q:'q',LS_META:'meta',SCHEMA:{Settings:{key:'key'},FoodEntries:{key:'id'}},DATE_KEYED:new Set(),FitOlder:{},FitcoFlags:{me:()=>({email:who}),on:()=>flag},FitcoGuard:{owner:()=>({email,id:'synthetic_sheet_id'})},SHEET_ID:()=> 'synthetic_sheet_id',todayStr:()=> '2026-12-28',addDays:(d,i)=>new Date(Date.parse(d+'T00:00Z')+i*864e5).toISOString().slice(0,10),uid:k=>k+'-'+(++seq),nowIso:()=>new Date().toISOString(),renderPill(){},showBanner:m=>errors.push(m),render:()=>renders++,refreshReminders(){registrations.push(plain(ctx.window.CoachAlerts.forServer(true)))},setTimeout:f=>timers.push(f),clearTimeout(){},syncNow(){},loadJSON:k=>{try{return JSON.parse(mem.getItem(k))}catch{return null}},writeLS(k,v){mem.setItem(k,JSON.stringify(v))},openSheet(){return {querySelector:node,querySelectorAll:()=>[]}},closeSheet:()=>closes++,closeAllSheets:()=>closes++,tapAuth(){},toast:(m)=>toasts.push(m),timePick:()=>'',esc:String,shortDate:String,confirmBox:async()=>true,pushState:()=>phone,document:{addEventListener(){},getElementById(){return null}},Checkins:{prefs:()=>({})},S:()=>'',bool:()=>false,now:()=>({}),navigator:{onLine:true}});
 const exec=x=>vm.runInContext(x,ctx);exec(fs.readFileSync('nudges.js','utf8'));exec('const FitNudges=window.FitNudges');
 exec(store);exec('const TrackerStore=window.TrackerStore;var DB=TrackerStore.open(), QUEUE=loadJSON(LS_Q)||[], META=loadJSON(LS_META)||{};');
 exec(cut(tracker,'function T(tab)','function pruneLocalImages()')+'\n'+cut(tracker,'function putRec(tab','function delRec(tab')+'\n'+cut(tracker,'function enqueue(op)','/* Reconcile legacy queues')+'\nfunction persist(){TrackerStore.save()}\nconst CT={'+cut(tracker,'  updatesettings(obj)','  switchphase(')+'};');
 exec(cut(tracker,'function nudgeOwner(){','function saveRem(obj) {'));
 exec(alerts);exec('const CoachAlerts=window.CoachAlerts');const api=ctx.window.CoachAlerts;
 const target={closest:()=>({dataset:{nudge:id}})};
 const open=()=>api.acts.nudgeEdit(target),submit=()=>node('#nudge-form').onsubmit({preventDefault(){}}),read=()=>workout?JSON.parse(data.get(lk)):Object.fromEntries(Object.values(JSON.parse(data.get('db')).tables.Settings).map(r=>[r.key,r.value]));
 return {api,node,open,submit,read,exec,data,row,key,id,lk,other,values,errors,toasts,registrations,timers,counts:()=>({closes,renders,writes}),switchWho:()=>who='other@example.invalid',switchFlag:()=>flag=false,setFault:f=>fail=f,disablePhone:()=>phone='off',toggle:()=>api.acts.nudgeToggle(target)};
}
for(const workout of [false,true]){
 test('NEW05 actual editor preserves pause, durable row identity and other settings '+(workout?'workout-only':'Sheet-backed'),()=>{const p=world({workout});p.open();p.submit();
  const row=JSON.parse(p.read()[p.key]);a.equal(row.on,false);a.equal(row.text,'New text');a.equal(row.time,'21:00');a.equal(p.read().nudge_bbbb1,p.other.nudge_bbbb1);a.equal(p.read().rem_weigh_on,'1');a.equal(p.counts().closes,1);a.ok(p.toasts[0].includes('saved on this phone'));a.deepEqual(p.registrations.at(-1).nudges.map(x=>x.id),['bbbb1']);
  p.toggle();a.equal(JSON.parse(p.read()[p.key]).on,true);a.equal(p.registrations.at(-1).nudges.length,2);
  if(!workout)a.equal(JSON.parse(p.data.get('q')).filter(x=>x.key===p.key).length,1,'same row uses original queued upsert');
 });
 test('NEW05 quota/dropped write keeps editor and refuses a saved claim '+(workout?'workout-only':'Sheet-backed'),()=>{for(const mode of ['throw','lost']){const p=world({workout,diskFault:{key:workout?'fitco-workout-reminders-synthetic@example.invalid':'db',mode}});p.open();p.submit();a.equal(p.read()[p.key],p.row[p.key]);a.equal(p.counts().closes,0);a.equal(p.toasts.length,0);a.equal(p.registrations.length,0);a.equal(p.node('#nd-text').value,'New text');a.match(p.node('#nd-msg').textContent,/Could not save/);p.submit();a.equal(JSON.parse(p.read()[p.key]).text,'New text');a.equal(p.counts().closes,1);}});
 test('NEW05 stale account/flag and changed row cannot implicitly reactivate '+(workout?'workout-only':'Sheet-backed'),()=>{for(const revoke of ['switchWho','switchFlag']){const p=world({workout});p.open();p[revoke]();p.submit();a.equal(p.counts().writes,0);a.equal(p.toasts.length,0);a.equal(p.registrations.length,0)}
  const p=world({workout,paused:false});p.open();p.toggle();p.submit();a.equal(JSON.parse(p.read()[p.key]).on,false);a.equal(JSON.parse(p.read()[p.key]).text,'Old text');a.match(p.node('#nd-msg').textContent,/changed/);
 });
}
test('NEW05 workout-only unreadable map is not a deliberate empty cancellation',()=>{const p=world({workout:true});p.data.set(p.lk,'{broken');a.throws(()=>p.api.forServer(true));a.deepEqual(plain(p.api.forServer()),{});p.open();a.equal(p.counts().writes,0);a.equal(p.registrations.length,0)});
test('NEW05 explicit delete saves tombstone and does not alter the other same-time nudge',async()=>{for(const workout of [false,true]){const p=world({workout});p.open();await p.node('#nd-delete').onclick();a.equal(p.read()[p.key],'');a.equal(p.read().nudge_bbbb1,p.other.nudge_bbbb1);a.deepEqual(p.registrations.at(-1).nudges.map(x=>x.id),['bbbb1']);a.match(p.toasts.at(-1),/deleted on this phone/);}});
test('NEW05 uncertain after-write keeps draft and blocks retry, no success or register',()=>{const p=world({workout:true,diskFault:{key:'fitco-workout-reminders-synthetic@example.invalid',mode:'after'}});p.open();p.submit();a.equal(JSON.parse(p.read()[p.key]).text,'New text','actual commit is retained');a.match(p.node('#nd-msg').textContent,/Could not confirm/);a.equal(p.toasts.length,0);a.equal(p.registrations.length,0);a.equal(p.node('#nd-save').disabled,true);p.submit();a.equal(p.counts().writes,1)});

test('NEW05 registration acknowledges only the current endpoint, account and list',async()=>{
 const owner='synthetic',tz=Intl.DateTimeFormat().resolvedOptions().timeZone;let list=[{id:'aaaa1'}],currentOwner=owner,endpoint='https://example.invalid/current',next=null,ack=[],sent=[],cap=[];
 const sub={endpoint,toJSON(){return {endpoint:this.endpoint}}};
 const ctx=vm.createContext({Intl,Date,reminderOnly:false,FitcoFlags:{on:()=>true,me:()=>({email:owner})},Coa:null,window:{},todayStr:()=> '2026-12-28',weighDone:()=>false,photosDone:()=>false,nudgeOwner:()=>currentOwner,remSettings:()=>({nudges:plain(list)}),pushState:()=> 'on',pushSub:async()=>({endpoint}),pushFetch:async(path,body)=>{sent.push(plain(body));return next?next():{ok:true,can:['nudges']}},CoachAlerts:{forServer:()=>({nudges:plain(list)}),unverify(){ack=[]},heard:x=>cap.push(x),acknowledge:(...args)=>ack.push(plain(args))}});
 vm.runInContext(cut(tracker,"let lastReminderSettings='';",'async function replacePush('),ctx);ctx.sub=sub;const register=()=>vm.runInContext('registerPush(sub)',ctx);await register();a.equal(ack.length,1);a.equal(ack[0][1],tz);
 next=()=>{list=[];return {ok:true,can:['nudges']}};await a.rejects(register(),/changed while syncing/);a.equal(ack.length,0);
 next=()=>{endpoint='https://example.invalid/new';return {ok:true,can:['nudges']}};await a.rejects(register(),/changed while syncing/);a.equal(ack.length,0);endpoint=sub.endpoint;
 next=()=>{currentOwner='other';return {ok:true,can:['nudges']}};await a.rejects(register(),/changed while syncing/);a.equal(ack.length,0);currentOwner=owner;
 next=()=>({ok:false});await a.rejects(register(),/acknowledgement unverified/);a.equal(ack.length,0);
 next=()=>({ok:true,can:['nudges']});await register();a.equal(ack.length,1);a.deepEqual(sent.at(-1).settings.nudges,[]);
});

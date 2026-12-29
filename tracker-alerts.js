/* Two parts of the Reminders screen, each behind its own switch. Coaches Nudge: reminders in your own words (rules in nudges.js).
   Smart Drift: one look a day at food and training (rules in drift.js). Settings sit next to the other reminders in CT_Settings.
   fitco-push does the sending. tracker.html loads this file, so its functions (openSheet, saveRem, pushFetch…) are used here. */
window.CoachAlerts=(()=>{
 'use strict';
 const N=FitNudges,HOUR=3600000,CAN='ct_push_can',SEEN='ct_drift';
 const now=()=>{const d=new Date();return {date:todayStr(),mins:d.getHours()*60+d.getMinutes(),epoch:d.getTime(),tz:Intl.DateTimeFormat().resolvedOptions().timeZone}};
 const nudgesOn=()=>FitcoFlags.on('reminders')&&FitcoFlags.on('coachNudge');
 const driftOn=()=>!reminderOnly&&!!window.FITCO_EMBED&&FitcoFlags.on('reminders')&&FitcoFlags.on('smartDrift')&&FitcoFlags.on('nutrition');
 /* What the reminder server said it can do. An older server says nothing, so nothing new is promised. */
 const heard=list=>writeLS(CAN,Array.isArray(list)?list:[]);
 const can=what=>{const l=loadJSON(CAN);return Array.isArray(l)?l.includes(what):null};

 /* ---- Coaches Nudge ---- */
 const saved=()=>{try{return readNudgeMap()}catch{return null}};
 const all=()=>nudgesOn()?N.list(saved()):[];
 const matches=(baseline,x)=>baseline.raw&&JSON.stringify(N.clean({...JSON.parse(baseline.raw),id:x.id}))===JSON.stringify(x);
 function clearNudgeToast(){const el=document.getElementById('toast');if(el){el.textContent='';el.classList.add('hidden')}}

 let nudgeAck;
 function nudgeList(durable=false){
  const map=durable?durableNudgeMap():saved();
  if(map===null)throw Error('Saved nudges could not be read.');
  for(const [key,raw] of Object.entries(map))if(key.startsWith(N.KEY)&&raw!==''){
   try{if(!N.clean({...JSON.parse(raw),id:key.slice(N.KEY.length)}))throw Error()}catch{throw Error('A saved nudge could not be read. Reopen FitCo to check.')}
  }
  return N.forServer(N.list(map));
 }
 function unverify(){nudgeAck=null;try{const el=document.getElementById('nudge-sync');if(el)el.textContent=syncWords()}catch{}}
 function acknowledge(owner,tz,endpoint,nudges){
  nudgeAck={owner,tz,endpoint,list:JSON.stringify(nudges)};
  const el=document.getElementById('nudge-sync');
  if(el)el.textContent=syncWords();
 }
 function syncWords(){
  if(pushState()!=='on')return '';
  try{if(nudgeAck&&nudgeOwner()===nudgeAck.owner&&now().tz===nudgeAck.tz&&nudgeAck.list===JSON.stringify(nudgeList())&&can('nudges')===true)return 'Reminder settings acknowledged. Delivery unverified.'}catch{}
  return 'Reminder sync unverified. An earlier schedule may still send until sync completes.';
 }
 function nudgesHtml(){
  if(!nudgesOn())return '';
  const source=saved(),list=N.list(source),n=now(),quiet=Checkins.prefs().quiet,tick=pushState()==='on';
  if(source===null)return '<section class="card glass" id="nudges"><h2>Coaches Nudge</h2><p role="alert">Could not read saved nudges. Reopen FitCo to check.</p></section>';
  const rows=list.map(x=>{
   const lifetime=N.lifetime(x,n),past=lifetime==='passed',on=x.on&&!past,name=esc(x.name);
   return `<div class="nudge glass" data-nudge="${esc(x.id)}"><button type="button" class="check ${on?'on':''}" data-act="nudgeToggle" role="switch" aria-checked="${on}" aria-label="${name}">${on?'✓':''}</button>
    <button type="button" class="nudge-open" data-act="nudgeEdit"><b>${name}</b><span>${past?'Passed · ':lifetime==='unknown'?'Schedule time unverified · ':''}${esc(N.when(x,shortDate))}</span>${x.text?`<span>${esc(x.text)}</span>`:''}${on&&N.inQuiet(x,quiet)?'<span class="nudge-warn">Inside your quiet hours, so it may not come.</span>':''}</button></div>`;
  }).join('');
  return `<section class="card glass" id="nudges"><h2>Coaches Nudge</h2><p class="muted small">Your own reminders, in your own words. Once or every week. Usually within 15 minutes; a retry can take up to an hour.</p>
   ${rows}${list.length>=N.MAX?`<p class="muted small">You have ${N.MAX} nudges, the most the app keeps. Delete one to add another.</p>`:'<button type="button" class="btn soft big mt" data-act="nudgeNew">New nudge</button>'}
   ${list.length&&!tick?'<p class="muted small" role="note">Phone notifications are off here, so nudges will not reach this phone. Turn them on under Reminders.</p>':list.length&&can('nudges')===false?'<p class="muted small" role="note">The reminder server still needs its update. Your nudges are saved and start after that.</p>':''}<p class="muted small" id="nudge-sync" role="status">${esc(syncWords())}</p></section>`;
 }
 function edit(id){
  const old=id?all().find(x=>x.id===id):null,n=now();if(id&&!old||!id&&all().length>=N.MAX)return;
  const x=old||{id:N.newId(),name:'',text:'',time:'21:00',on:true,date:n.mins<20*60+45?n.date:addDays(n.date,1)};
  let baseline;try{baseline=snapshotNudge(x.id);if(old?!matches(baseline,x):baseline.raw!==null)throw Error('This nudge changed. Reopen it before saving.')}catch(e){showBanner(e.message,null);return}
  const days=new Set(x.days||[]);let weekly=!!x.days,submitting=false,uncertain=false;
  const w=openSheet(old?'Change nudge':'New nudge',`<form id="nudge-form" novalidate>${old&&!x.on?'<p class="muted small">Paused. Use the switch to turn it on.</p>':''}<label class="f" for="nd-name">Name</label><input class="in" id="nd-name" maxlength="40" autocomplete="off" placeholder="Weigh In Tomorrow" value="${esc(x.name)}">
   <label class="f" for="nd-text">Message</label><textarea class="in" id="nd-text" maxlength="140" rows="2" placeholder="Get the scale out tonight.">${esc(x.text)}</textarea>
   <div class="chips mt" role="group" aria-label="How often"><button type="button" class="chip" data-kind="once">Once</button><button type="button" class="chip" data-kind="week">Every week</button></div>
   <div id="nd-once"><label class="f" for="nd-date">Date</label><input class="in" type="date" id="nd-date" min="${n.date}" value="${esc(x.date||n.date)}"></div>
   <div id="nd-week"><label class="f">Days</label><div class="daychips" role="group" aria-label="Days">${N.DAYS.map((d,i)=>`<button type="button" class="chip" data-day="${i}">${d}</button>`).join('')}</div></div>
   <label class="f">Time</label>${timePick('nudge',x.time).replaceAll('data-remtime','data-ndtime')}
   <p id="nd-msg" class="nudge-warn" role="alert"></p><button class="btn big" id="nd-save">Save</button>${old?'<button type="button" class="btn soft big mt" id="nd-delete">Delete</button>':''}</form>`);
  const q=s=>w.querySelector(s),press=(b,on)=>{b.classList.toggle('on',on);b.setAttribute('aria-pressed',on)};
  function paint(){
   q('#nd-once').hidden=weekly;q('#nd-week').hidden=!weekly;
   w.querySelectorAll('[data-kind]').forEach(b=>press(b,(b.dataset.kind==='week')===weekly));w.querySelectorAll('[data-day]').forEach(b=>press(b,days.has(+b.dataset.day)));
  }
  paint();if(!old)q('#nd-name').focus();
  q('#nudge-form').onclick=e=>{const k=e.target.dataset?.kind,d=e.target.dataset?.day;if(k){weekly=k==='week';paint()}if(d!=null){days.has(+d)?days.delete(+d):days.add(+d);paint()}q('#nd-msg').textContent=''};
  q('#nudge-form').onsubmit=e=>{
   e.preventDefault();if(submitting||uncertain)return;
   const v=p=>w.querySelector(`[data-ndtime][data-part="${p}"]`).value,time=String(v('h')%12+(v('ap')==='pm'?12:0)).padStart(2,'0')+':'+String(v('m')).padStart(2,'0');
   const next={id:x.id,name:q('#nd-name').value,text:q('#nd-text').value,time,on:x.on,...(weekly?{days:[...days]}:{date:q('#nd-date').value})};
   const wrong=N.problem(next,now());if(wrong){q('#nd-msg').textContent=wrong;if(/name/.test(wrong))q('#nd-name').focus();return}
   const clean=N.clean(next);if(!clean){q('#nd-msg').textContent='Check this nudge.';return}
   clearNudgeToast();submitting=true;q('#nd-save').disabled=true;
   const result=saveNudge(baseline,N.row(clean)[baseline.key]);submitting=false;
   if(!result.ok){uncertain=result.uncertain;q('#nd-save').disabled=uncertain;q('#nd-msg').textContent=result.message;return}
   tapAuth();closeSheet();toast(result.changed?'Nudge saved on this phone':'No changes to save','ok');
  };
  const del=q('#nd-delete');if(del)del.onclick=async()=>{if(submitting||uncertain)return;submitting=true;
   if(!(await confirmBox('Delete this nudge?',x.name+' may still come until reminder sync completes.','Delete',true))){submitting=false;return}
   clearNudgeToast();const result=saveNudge(baseline,'');submitting=false;
   if(!result.ok){uncertain=result.uncertain;q('#nd-save').disabled=uncertain;q('#nd-msg').textContent=result.message;return}
   tapAuth();closeAllSheets();toast('Nudge deleted on this phone','ok');
  };
 }
 const idOf=el=>el.closest('[data-nudge]')?.dataset.nudge;
 function toggle(id){
  const x=all().find(n=>n.id===id);if(!x)return;
  if(N.past(x,now()))return edit(id);   // its day is over: pick a new one
  let baseline;try{baseline=snapshotNudge(id);if(!matches(baseline,x))throw Error('This nudge changed. Reopen it before saving.')}catch(e){showBanner(e.message,null);return}
  clearNudgeToast();const result=saveNudge(baseline,N.row({...x,on:!x.on})[baseline.key]);
  if(!result.ok){showBanner(result.message,null);return}
  tapAuth();toast(x.on?'Nudge paused on this phone':'Nudge resumed on this phone','ok');
 }

 /* ---- Smart Drift ---- */
 const isDay=d=>/^\d{4}-\d\d-\d\d$/.test(d||'');
 let driftFault=false;
 const driftOwner=()=>FitcoGuard.driftOwner();
 const intent=()=>{try{return FitcoGuard.driftRead(driftOwner())}catch{driftFault=true;return null}};
 const mine=()=>driftOn()&&bool(S('drift_on'))&&!driftFault&&(!intent()||intent().mode==='on')&&!driftFault,time=()=>N.clean({id:'time',name:'x',time:S('drift_time'),days:[0]})?S('drift_time'):'18:00';
 const off=()=>{const a=S('drift_from'),b=S('drift_to'),t=todayStr();return S('drift_skip')===t?[t,t]:isDay(a)&&isDay(b)&&a<=b?[a,b]:null};
 const pausedToday=()=>{const o=off(),t=todayStr();return !!o&&t>=o[0]&&t<=o[1]};
 const usable=k=>k!=='session'||FitcoFlags.on('workouts');
 const rules=()=>{const no=S('drift_no').split(',');return Object.fromEntries(FitDrift.RULES.map(([k])=>[k,usable(k)&&!no.includes(k)]))};
 /* What this phone remembers about today only: what was sent, what the server answered, and what was off at the first look. */
 const memory=()=>{const s=loadJSON(SEEN),who=FitcoFlags.me()?.email;return s&&s.who===who&&s.date===todayStr()?s:{who,date:todayStr()}};
 const remember=o=>writeLS(SEEN,{...memory(),...o});
 const settled=()=>!QUEUE.length&&!META.lastError&&!!META.lastSync;
 /* Today as plain numbers, or null when this phone cannot be sure. No food names, no body weight, no photos. */
 function today(w){
  const d=todayStr(),synced=META.lastSync?new Date(META.lastSync):null;
  if(!settled()||ymd(synced)!==d)return null;
  const x=readDay(d);if(x.unsavedBookings)return null; // virtual food is not confirmed in the Sheet
  const t=x.targets,list=FoodKit.eaten(entriesFor(d)),r=v=>v==null?null:Math.round(v),fit=FitcoFlags.on('workouts')?w:null;
  return {date:d,phase:t.phase,maint:!!t.maintenanceDay,kcal:r(x.totals.kcal),kcalGoal:r(Math.max(t.kcal||0,t.kcalHigh||0)),protein:r(x.totals.protein),proteinGoal:r(t.proteinMin||0),
   foods:list.length,supper:list.some(e=>e.meal==='supper'),train:!!fit?.train,session:fit?.session==='none'&&S('drift_rest')===d?'skipped':fit?.session||'none'};
 }
 let timer=0,last=0,busy=null;
 /* Tell the server about today: after a confirmed sync, only when something changed, at most about once a minute. */
 function tellSoon(){
  if(window.FITCO_QA||window.FITCO_SANDBOX||(!driftOn()&&!intent()))return;
  clearTimeout(timer);timer=setTimeout(tell,Math.max(3000,60000-(Date.now()-last)));
 }
 function tell(){clearTimeout(timer);timer=0;return busy||(busy=send().catch(()=>{}).finally(()=>{busy=null}))}
 async function send(){
  if(localStorage.getItem('fitco-leave-pending')!==null)return;
  const email=driftOwner();if(!email||driftFault)return;
  const v=intent();
  if(v?.mode==='pending'){if(await FitcoGuard.driftRetry())render();return}
  if(!mine()){
    // Old clients may have reached the server with no durable acknowledgement.
    // Never attribute the old browser-wide marker to a different account.
    if(v?.mode==='on'||(!v&&driftOn()&&S('drift_on')==='0')){
      FitcoGuard.driftOff(email);await FitcoGuard.driftRetry();
    }
    return;
  }
  if(!FitcoFlags.on('workerControls')||!CFG.PUSH_URL||!FA.token()||!navigator.onLine||can('drift')===false&&Date.now()-(memory().asked||0)<HOUR)return;
  const day=today(await parent.FitcoShell?.trainingState?.(true));if(!day||!mine())return;
  const body={on:true,day,time:time(),tz:Intl.DateTimeFormat().resolvedOptions().timeZone||'America/Chicago',rules:rules()},o=off(),sub=pushState()==='on'?await pushSub():null;
  if(o)[body.offFrom,body.offTo]=o;if(sub)body.endpoint=sub.endpoint;
  const text=JSON.stringify(body),s=memory(),due=now().mins>=hm(body.time);
  if(s.body===text&&(!due||s.said||Date.now()-s.asked<5*60000))return;
  if(email!==driftOwner()||!mine())return;
  last=Date.now();if(intent()?.through&&last<=intent().through){showBanner('Smart Drift cannot send yet: check your phone clock.',null);return}
  try{if(!FitcoGuard.driftAttempt(email,last))return;}catch(e){driftFault=true;showBanner(e.message,null);return}remember({asked:last});
  try{
   const r=await pushFetch('/drift',{...body,at:last});if(email!==driftOwner()||!mine())return;
   if(can('drift')!==true)heard([...(loadJSON(CAN)||[]),'drift']);
   remember({body:text,asked:last,reached:last,said:r.said||''});
  }catch(e){if(e.http===409)showBanner('Smart Drift totals not accepted yet. Check your clock and try again after syncing.',null);if(e.http===404)heard((loadJSON(CAN)||[]).filter(x=>x!=='drift'));throw e}
 }
 /* For Today: what to say there, or null. Only when no phone alert went out, only after the chosen time, and only when the
    numbers came from a sync after that time. The first look decides: whatever changes later that day adds nothing new. */
 function banner(w){
  if(!mine()||pausedToday()||Checkins.silent()||S('drift_seen')===todayStr()||now().mins<hm(time()))return null;
  const s=memory(),phone=pushState()==='on'&&can('drift')!==false&&FitcoFlags.on('workerControls'),at=new Date();at.setHours(0,hm(time()),0,0);
  if(s.said==='sent'||s.said==='fine'||phone&&s.said!=='quiet')return null;
  if(!settled()||new Date(META.lastSync)<at||FitcoFlags.on('workouts')&&!w)return null;
  const day=today(w);if(!day)return null;
  const want=rules();if(s.first)for(const k in want)want[k]=want[k]&&s.first.includes(k);
  const hit=FitDrift.drift(day,want);if(!s.first)remember({first:hit?hit.rules:[]});
  return hit&&{title:hit.title,body:hit.body,go:hit.go};
 }
 const small='class="muted small"';
 function driftHtml(){
  if(!driftOn()&&intent()?.mode!=='pending')return '';
  const pending=intent()?.mode==='pending';const on=mine(),r=rules(),phone=pushState()==='on',s=memory(),skip=S('drift_skip')===todayStr(),a=S('drift_from'),b=S('drift_to');
  const where=!phone?'Phone notifications are off here, so it shows on Today instead.':can('drift')===false?'The reminder server still needs its update. Until then it shows on Today.':s.reached?'Today’s totals reached the server at '+FitDay.time(new Date(s.reached).toISOString())+'.':'It checks the totals this phone has sent. If the app was not opened that day, it stays quiet.';
  return `<section class="card glass" id="drift"><h2>Smart Drift</h2><p ${small}>One look a day at your food and training. You only hear from it when something is off, and only you see it.</p>
   <button type="button" class="toggle-row glass" data-act="driftToggle" ${pending?'disabled':''} role="switch" aria-checked="${on}"><span class="check ${on?'on':''}" aria-hidden="true">${on?'✓':''}</span><b>Check my day</b></button>
   ${pending?'<p role="status">Smart Drift is off here. Earlier server totals may remain until cancellation is confirmed.</p>':driftFault?'<p role="alert">Smart Drift setting unverified. Reopen to check.</p>':''}
   ${!on?'':`<label class="f">Time</label>${timePick('drift_time',time())}
   <label class="f">Tell me about</label><div class="drift-rules">${FitDrift.RULES.filter(([k])=>usable(k)).map(([k,name])=>`<button type="button" class="toggle-row glass" data-act="driftRule" data-k="${k}" role="switch" aria-checked="${r[k]}"><span class="check ${r[k]?'on':''}" aria-hidden="true">${r[k]?'✓':''}</span><span>${name}</span></button>`).join('')}</div>
   <label class="f">Time off</label><button type="button" class="btn soft sm" data-act="driftSkip" aria-pressed="${skip}">${skip?'Paused today. Undo':'Pause today'}</button>
   <details class="mt" ${a||b?'open':''}><summary>Pause for a few days</summary><div class="grid2"><div><label class="f" for="dr-from">From</label><input class="in" type="date" id="dr-from" data-remset="drift_from" value="${esc(a)}"></div><div><label class="f" for="dr-to">Until</label><input class="in" type="date" id="dr-to" data-remset="drift_to" value="${esc(b)}"></div></div>
   ${isDay(a)&&isDay(b)&&a>b?'<p class="nudge-warn">Until has to be the same day or later.</p>':a||b?'<button type="button" class="btn soft sm mt" data-act="driftClear">Clear these dates</button>':''}</details>
   <p ${small} role="note">${where}</p>${phone?'<button type="button" class="btn soft sm" data-act="pushTest">Send a test</button>':''}`}</section>`;
 }
 const flip=(k,v)=>{tapAuth();saveRem({[k]:v})};
 const acts={
  nudgeNew:()=>edit(''),nudgeEdit:el=>edit(idOf(el)),nudgeToggle:el=>toggle(idOf(el)),
  driftToggle:()=>{
   const email=driftOwner();if(!email)return;
   try{
    if(mine()){FitcoGuard.driftOff(email);flip('drift_on','0');FitcoGuard.driftRetry(true).then(ok=>{if(ok)render()})}
    else{if(intent()?.mode==='pending')return;flip('drift_on','1');if(bool(S('drift_on'))){FitcoGuard.driftEnable(email);remember({body:null,asked:0,reached:0,said:''})}render();tellSoon()}
   }catch(e){driftFault=true;showBanner('Smart Drift setting unverified. '+e.message,null)}
  },
  driftRule:el=>{const no=new Set(S('drift_no').split(',').filter(Boolean)),k=el.dataset.k;no.has(k)?no.delete(k):no.add(k);flip('drift_no',[...no].sort().join(','))},
  driftSkip:()=>flip('drift_skip',S('drift_skip')===todayStr()?'':todayStr()),driftClear:()=>{tapAuth();saveRem({drift_from:'',drift_to:''})}
 };
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&timer)tell();else if(!document.hidden)tellSoon()});   // leaving the app: send what waits
 return {drain:()=>busy,html:()=>driftHtml()+nudgesHtml(),acts,heard,can,tellSoon,banner,
  /* Send full enabled intent; server decides expiry. Omit on unverified display
     reads; fail closed on an actual registration, never send an accidental []. */
  acknowledge,unverify,forServer:(durable=false)=>{
   if(!nudgesOn())return {};
   try{return {nudges:nudgeList(durable)}}catch(e){if(durable)throw e;return {}}
  },
  count:()=>all().filter(x=>x.on&&!N.past(x,now())).length+(mine()?1:0),
  seen:()=>saveRem({drift_seen:todayStr()}),
  /* Skip today's workout: true or false, or null when Smart Drift does not look at workouts. */
  skipped:()=>mine()&&rules().session?S('drift_rest')===todayStr():null,
  skip:()=>saveRem({drift_rest:S('drift_rest')===todayStr()?'':todayStr()}),restDay:()=>mine()&&isDay(S('drift_rest'))?[S('drift_rest')]:[]};
})();

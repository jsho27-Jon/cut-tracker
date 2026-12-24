/* Coaches Nudge (switch: coachNudge): reminders a person writes. Plain rules and wording. tracker.html draws the screen, and
   fitco-push sends them. One nudge is {id,name,text,time:'21:00',on,date:'2026-12-24'} for once, or {…,days:[0,3]} for every week.
   Each is saved in its own row of CT_Settings (nudge_<id>), so changing one can never touch another, also on two phones. */
window.FitNudges=(()=>{
 'use strict';
 const MAX=20,KEY='nudge_',DAYS=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
 const isDay=d=>typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)&&new Date(d+'T00:00:00Z').toJSON()?.slice(0,10)===d;
 const isTime=t=>/^([01]\d|2[0-3]):[0-5]\d$/.test(t||''),mins=t=>+t.slice(0,2)*60+ +t.slice(3);
 const clock=t=>(+t.slice(0,2)%12||12)+':'+t.slice(3)+(+t.slice(0,2)<12?' AM':' PM');
 const newId=()=>Date.now().toString(36)+Array.from(crypto.getRandomValues(new Uint8Array(4)),n=>(n%36).toString(36)).join('');
 function clean(x){
  const name=String(x?.name??'').trim().slice(0,40),text=String(x?.text??'').trim().slice(0,140),time=String(x?.time??''),id=String(x?.id??'');
  const days=[...new Set((Array.isArray(x?.days)?x.days:[]).map(Number).filter(d=>Number.isInteger(d)&&d>=0&&d<=6))].sort();
  if(!/^[a-z0-9]{4,24}$/.test(id)||!name||!isTime(time)||!days.length&&!isDay(x?.date))return null;
  return {id,name,text,time,on:x.on!==false,...(days.length?{days}:{date:x.date})};
 }
 /* From the saved rows: a map of key to value. A deleted nudge is an empty value. */
 function list(values){
  const out=[];
  for(const [k,v] of Object.entries(values||{}))if(k.startsWith(KEY)&&v)try{const n=clean({...JSON.parse(v),id:k.slice(KEY.length)});if(n)out.push(n)}catch{}
  return out.sort((a,b)=>a.time.localeCompare(b.time)||a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
 }
 const row=n=>{const {id,...rest}=n;return {[KEY+id]:JSON.stringify(rest)}};
 /* now: {date:'2026-12-24',mins:1260}. Says what to fix, or '' when it can be saved. */
 function problem(x,now){
  if(!String(x.name??'').trim())return 'Give it a name.';
  if(!isTime(x.time))return 'Choose a time.';
  if(x.days)return x.days.length?'':'Choose at least one day.';
  if(!isDay(x.date))return 'Choose a date.';
  return x.date<now.date||x.date===now.date&&mins(x.time)<=now.mins?'That time has already passed. Choose a later one.':'';
 }
 const past=(n,now)=>!n.days&&(n.date<now.date||n.date===now.date&&mins(n.time)+60<=now.mins);
 const when=(n,say=d=>d)=>(n.days?n.days.length===7?'Every day':n.days.map(d=>DAYS[d]).join(', '):say(n.date))+' at '+clock(n.time);
 const inQuiet=(n,q)=>{if(!q?.on)return false;const t=mins(n.time),a=mins(q.start),b=mins(q.end);return a<b?t>=a&&t<b:a>b&&(t>=a||t<b)};
 /* What the server gets: only the ones that can still come. */
 const forServer=(all,now)=>all.filter(n=>n.on&&!past(n,now)).map(({on,...n})=>n);
 return {MAX,KEY,DAYS,clean,list,row,problem,past,when,clock,inQuiet,forServer,newId};
})();

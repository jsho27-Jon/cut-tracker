/* Coaches Nudge (switch: coachNudge): reminders a person writes. Plain rules and wording. tracker.html draws the screen, and
   fitco-push sends them. One nudge is {id,name,text,time:'21:00',on,date:'2026-12-24'} for once, or {…,days:[0,3]} for every week.
   Each is saved in its own row of CT_Settings (nudge_<id>), so changing one can never touch another, also on two phones. */
window.FitNudges=(()=>{
 'use strict';
 const MAX=20,KEY='nudge_',DAYS=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
 const isDay=d=>typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)&&new Date(d+'T00:00:00Z').toJSON()?.slice(0,10)===d;
 const isTime=t=>/^([01]\d|2[0-3]):[0-5]\d$/.test(t||''),mins=t=>+t.slice(0,2)*60+ +t.slice(3);
 const clock=t=>(+t.slice(0,2)%12||12)+':'+t.slice(3)+(+t.slice(0,2)<12?' AM':' PM');
 const newId=()=>Array.from(crypto.getRandomValues(new Uint8Array(12)),n=>n.toString(16).padStart(2,'0')).join('');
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
 /* IANA civil minute -> UTC minute. Earlier overlap; gap -> first actual minute of
    the same civil date. null means entire date skipped; undefined means unresolved.
    The phone's clock is for display/validation only; it does not retire server intent. */
 function civilFormatter(tz){return new Intl.DateTimeFormat('en-US',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})}
 function civilMinute(f,epoch){
  const a=Object.fromEntries(f.formatToParts(new Date(epoch)).map(p=>[p.type,p.value]));
  return Date.parse(a.year.padStart(4,'0')+'-'+a.month+'-'+a.day+'T'+a.hour+':'+a.minute+':00Z');
 }
 const DAY=86400000,MIN=60000,HOUR=60*MIN;
 function resolve(date,time,tz){
  if(!isDay(date)||!isTime(time)||!tz)return undefined;
  try{
   const f=civilFormatter(tz),target=Date.parse(date+'T'+time+':00Z'),day=Date.parse(date+'T00:00:00Z');
   const offsets=[...new Set([day-36*HOUR,day+12*HOUR,day+60*HOUR].map(t=>civilMinute(f,t)-t))];
   if(offsets.some(o=>!Number.isFinite(o)))return undefined;
   const candidates=offsets.map(o=>target-o).sort((a,b)=>a-b);
   const exact=candidates.find(t=>civilMinute(f,t)===target);if(exact!==undefined)return exact;
   // Bracket the forward gap, then binary-search UTC minutes. Never scan days.
   for(let i=1;i<candidates.length;i++){
    let a=candidates[i-1],b=candidates[i];if(!(civilMinute(f,a)<target&&civilMinute(f,b)>target))continue;
    while(b-a>MIN){const t=a+Math.floor((b-a)/(2*MIN))*MIN;if(civilMinute(f,t)<target)a=t;else b=t}
    const local=civilMinute(f,b);
    if(!(civilMinute(f,b-MIN)<target&&local>=target))return undefined;
    return local<day+DAY?b:null;
   }
  }catch{}
 }
 function lifetime(n,now){
  if(n.days)return 'active';
  if(!Number.isFinite(now.epoch)||!now.tz)return 'unknown';
  const s=resolve(n.date,n.time,now.tz);
  if(s===undefined)return 'unknown';
  if(s===null){try{return civilMinute(civilFormatter(now.tz),now.epoch)>=Date.parse(n.date+'T00:00:00Z')+DAY?'passed':'active'}catch{return 'unknown'}}
  return now.epoch>=s+HOUR?'passed':'active';
 }
 /* now: {epoch,tz}. Says what to fix, or '' when it can be saved. */
 function problem(x,now){
  if(!String(x.name??'').trim())return 'Give it a name.';
  if(!isTime(x.time))return 'Choose a time.';
  if(x.days)return x.days.length?'':'Choose at least one day.';
  if(!isDay(x.date))return 'Choose a date.';
  const s=resolve(x.date,x.time,now.tz);
  if(s===null)return 'That date has no local time. Choose another date.';
  if(s===undefined||!Number.isFinite(now.epoch))return 'Schedule time unverified. Check your time zone.';
  return s<=now.epoch?'That time has already passed. Choose a later one.':'';
 }
 const past=(n,now)=>lifetime(n,now)==='passed';
 const when=(n,say=d=>d)=>(n.days?n.days.length===7?'Every day':n.days.map(d=>DAYS[d]).join(', '):say(n.date))+' at '+clock(n.time);
 const inQuiet=(n,q)=>{if(!q?.on)return false;const t=mins(n.time),a=mins(q.start),b=mins(q.end);return a<b?t>=a&&t<b:a>b&&(t>=a||t<b)};
 /* Full enabled intent; server epoch and zone decide expiry, not the handset. */
 const forServer=all=>all.filter(n=>n.on).map(({on,...n})=>n);
 return {MAX,KEY,DAYS,clean,list,row,problem,past,lifetime,resolve,when,clock,inQuiet,forServer,newId};
})();

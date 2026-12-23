// Read-only. Calendar keys use local dates. Do arithmetic on UTC dates to avoid DST gaps.
window.TrainingSignals=(()=>{
 const DAY=86400000, key=ms=>new Date(ms).toISOString().slice(0,10);
 function series(today,entries,sessions){
   const now=Date.parse(today+'T00:00:00Z'), end=now-((new Date(now).getUTCDay()+6)%7)*DAY;
   const weeks=Array.from({length:8},(_,i)=>({from:key(end-(8-i)*7*DAY),days:new Set(),kcal:0,protein:0,lifts:new Map()}));
   const week=d=>weeks[8+Math.floor((Date.parse(d+'T00:00:00Z')-end)/(7*DAY))];
   for(const f of entries){
     const w=week(f.day);
     if(!w||!Number.isFinite(+f.kcal)||+f.kcal<=0||!Number.isFinite(+f.protein)||f.protein===''||f.protein==null)continue;
     w.days.add(f.day);w.kcal+=+f.kcal;w.protein+=+f.protein;
   }
   for(const s of sessions){
     const w=week(s.day);
     if(!w||s.easy)continue;
     for(const x of s.sets||[]){
       if(x.k!=='m'||x.bw||!(+x.w>0&&+x.r>=1&&+x.r<=15)||!x.name||!x.ex)continue;
       const id=JSON.stringify([x.ex,x.name.trim().toLowerCase()]);
       w.lifts.set(id,Math.max(w.lifts.get(id)||0,x.w*(1+x.r/30)));
     }
   }
   // Compare only lifts present in every displayed week. Do not bridge gaps silently.
   let best;
   for(let last=7;last>=2;last--){
     let common=[...weeks[last].lifts.keys()];
     for(let first=last;first>=0;first--){
       const w=weeks[first];if(w.days.size<4)break;
       common=common.filter(id=>w.lifts.has(id));if(!common.length)break;
       if(last-first>=2)best={common,rows:weeks.slice(first,last+1)};
     }
     if(best)break;
   }
   if(!best)return null;
   const {common,rows}=best;
   const points=rows.map(w=>({date:w.from,days:w.days.size,kcal:Math.round(w.kcal/w.days.size),protein:Math.round(w.protein/w.days.size),
     index:Math.round(100*common.reduce((n,id)=>n+w.lifts.get(id)/rows[0].lifts.get(id),0)/common.length)}));
   const result={points,stale:rows.at(-1)!==weeks.at(-1),lifts:common.map(id=>JSON.parse(id)[1])};
   result.changes=common.map(id=>({
     name: JSON.parse(id)[1],
     pct:Math.round(100*(rows.at(-1).lifts.get(id)/rows.at(-3).lifts.get(id)-1))
   })).sort((a,b)=>b.pct-a.pct);
   // Only compare complete, recent weeks. Require multiple meals per day to limit partial-log bias.
   if(!result.stale&&points.slice(-3).every(p=>p.days===7)){
     const start=points.at(-3).date, byDay=new Map();
     for(const f of entries){
       if(f.day<start||f.day>=key(end))continue;
       if(!Number.isFinite(+f.kcal)||+f.kcal<=0||!f.meal||!Number.isFinite(+f.protein)||f.protein===''||f.protein==null)return result;
       const d=byDay.get(f.day)||{meals:new Set(),kcal:0};
       d.meals.add(f.meal);d.kcal+=+f.kcal;byDay.set(f.day,d);
     }
     let work=0,rest=0;
     if(byDay.size!==21)return result;
     for(const [day,row] of byDay){
       if(row.meals.size<2)return result;
       if([0,6].includes(new Date(day+'T00:00:00Z').getUTCDay()))rest+=row.kcal;
       else work+=row.kcal;
     }
     const weekday=Math.round(work/15),weekend=Math.round(rest/6);
     if(Math.abs(weekend-weekday)>=100)result.weekend={weekday,weekend};
   }
   return result;
 }
 function advice({points:p,lifts,stale}){
   if(stale)return 'Your most recent complete week is missing. Log a new week before acting on this trend.';
   const a=p.at(-3),b=p.at(-2),c=p.at(-1);
   if(Math.min(a.days,b.days,c.days)<5)return 'Recent weeks include just four logged days. Fill in another day next week before comparing your food and lifts.';
   const strength=c.index-a.index,food=c.kcal-a.kcal,protein=c.protein-a.protein;
   const trend=strength<=-3&&a.index>b.index&&b.index>c.index;
   if(trend&&food<=-100&&b.kcal<a.kcal&&c.kcal<b.kcal)return 'Food and estimated strength fell together twice. Check for missed meals in your log and compare the same lifts next week before changing targets.';
   if(trend&&protein<=-10)return 'Estimated strength declined twice while logged protein fell. Review your protein target and check your last two training notes.';
   if(trend)return 'Estimated strength declined twice. Check your training notes for equipment or routine changes and review the next easy week.';
   if(strength>=3&&a.index<b.index&&b.index<c.index)return 'Your matched lifts improved two weeks running. Repeat the same setup next week to see if the trend holds.';
   if(Math.abs(food)>=150||Math.abs(protein)>=15)return 'Your food averages shifted without a consistent performance trend. Compare the same weekdays and check portion sizes.';
   return 'No consistent shift in the last three weeks. Keep logging the same lifts for a clearer comparison.';
 }
 // Compare the same three weeks as the existing advice even when the graph goes further back.
 function explain(data,date,suggest){
   const p=data.points.slice(-3),[a,b,c]=p;
   const days=a.days+b.days+c.days;
   const shift=(x,unit)=>x===0?'unchanged':Math.abs(x)+unit+(x>0?' higher':' lower');
   const change=a.index?Math.round((c.index-a.index)*100/a.index):null;
   const steady=Math.max(...p.map(q=>q.index))-Math.min(...p.map(q=>q.index))<a.index*.03;
   let title='Your lift estimates varied.';
   if(data.stale)title='Your latest week isn’t comparable yet.';
   else if(Math.min(a.days,b.days,c.days)<5)title='A few more food logs would help.';
   else if(steady)title='Estimated strength held steady.';
   else if(change>=3&&a.index<b.index&&b.index<c.index)title='Estimated strength rose two weeks running.';
   else if(change<=-3&&a.index>b.index&&b.index>c.index)title='Estimated strength fell two weeks running.';
   const range=date(a.date)+' to '+date(c.date);
   let h='<section class="sig"><h2>Signals</h2><p><b>'+title+'</b></p>'+
    '<small>Weeks starting '+range+' · '+days+' of 21 days logged · '+data.lifts.length+' matched lift'+(data.lifts.length===1?'':'s')+'</small>'+
    '<p>Compared with the first of these three weeks, estimated strength was '+(change==null?'unavailable':shift(change,'%'))+'. Daily averages on logged days were '+shift(c.kcal-a.kcal,' kcal')+' for calories and '+shift(c.protein-a.protein,' g')+' for protein.</p>';
   if(data.weekend)h+='<p>Weekend logs averaged '+shift(data.weekend.weekend-data.weekend.weekday,' kcal')+' per day than weekday logs.</p>';
   if(suggest)h+='<p><b>Next check · </b>'+advice(data)+'</p>';
   return h;
 }
 // Derive one representative week and repeat its aggregates only while real comparisons are unavailable.
 // No database, queue, target or export writes. No recommendations on synthetic weeks.
 function preview(today,entries,sessions,count=3){
   const stamp=Date.parse(today+'T00:00:00Z');
   const end=stamp-((new Date(stamp).getUTCDay()+6)%7)*DAY;
   const from=key(stamp-6*DAY);
   const recent=x=>x.day>=from&&x.day<=today;
   const meals=entries.filter(f=>recent(f)&&+f.kcal>0&&Number.isFinite(+f.kcal)&&Number.isFinite(+f.protein)&&f.protein!==''&&f.protein!=null);
   const days=new Set(meals.map(x=>x.day)).size;
   const lifts=new Set();
   for(const s of sessions.filter(recent))if(!s.easy)for(const x of s.sets||[]){
     if(x.k==='m'&&!x.bw&&x.ex&&x.name&&+x.w>0&&+x.r>=1&&+x.r<=15)lifts.add(x.name);
   }
   if(!days||!lifts.size)return '';
   const avg=field=>Math.round(meals.reduce((sum,e)=>sum+Number(e[field]),0)/days);
   const kcal=avg('kcal'),protein=avg('protein');
   const points=Array.from({length:count},(_,i)=>({date:key(end-(count-i)*7*DAY),kcal,protein,index:100,days}));
   const example=html({points,lifts:[...lifts],preview:true},true,false,false);
   return example;
 }
 function html(data,full=false,suggest=false,clear=false,lead=null){
   const intro='Signals needs three consecutive completed weeks with food logged on at least four days each and a weighted lift repeated every week.';
   if(!data)return '<section class="sig"><h2>Signals</h2><p>'+intro+'</p></section>';
   const {points:p,lifts}=data, a=p[0],b=p.at(-1),delta=n=>n>0?'+'+n:n<0?'−'+Math.abs(n):'0';
   const date=d=>new Date(d+'T12:00:00').toLocaleDateString(undefined,{month:'short',day:'numeric'});
   let h='<section class="sig"><h2>Signals</h2><small>Weeks of '+date(a.date)+' – '+date(b.date)+' · '+lifts.length+' matched lift'+(lifts.length===1?'':'s')+'</small>'+
    '<p>Daily average on logged days <b>'+delta(b.kcal-a.kcal)+' kcal</b> and <b>'+delta(b.protein-a.protein)+' g protein</b>. Estimated strength <b>'+delta(b.index-100)+'%</b> over the same period.</p>';
   if(data.preview)h='<section class="sig"><h2>Signals · Preview</h2><p><strong>Repeated data, not a measured trend.</strong> These three columns repeat the same recent seven-day window ('+a.days+' food days and '+lifts.length+' weighted exercises). Strength is indexed to 100.</p><small>Replaced automatically after three comparable completed weeks. No history is saved.</small>';
   if(suggest)h+='<p><b>Next check · </b>'+advice(data)+'</p>';
   if(clear){
     h=explain(data,date,suggest);
     if(!full)h+='<details><summary>See supporting graphs</summary>';
     h+='<p><b>'+p.length+' weeks of logs</b> · Strength starts at 100 in the first week shown. Missing days are excluded. Partial logs can lower averages.</p>';
     if(data.weekend)h+='<p>Last three weeks · 15 weekdays averaged '+data.weekend.weekday+' kcal, 6 weekend days averaged '+data.weekend.weekend+' kcal.</p>';
   }
   if(lead)h='<section class="sig"><h2>Signals</h2>'+lead;
   if(full||clear){
     for(const [k,name,color] of [['kcal','Calories per logged day','#f0a15b'],['protein','Protein per logged day (g)','#70b2e6'],['index','Strength index','#86bc63']]){
       const values=p.map(q=>q[k]),max=Math.max(...values,1);
       h+='<div class="sig-row"><b>'+name+'</b><div class="sig-bars">'+p.map(q=>'<span><strong>'+q[k]+'</strong><i style="height:'+Math.round(q[k]*56/max)+'px;background:'+color+'"></i><small>'+q.date.slice(5).replace('-','/')+'</small></span>').join('')+'</div></div>';
     }
     const safe=x=>x.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
     h+='<details><summary>How this is calculated</summary><p>Each bar starts on Monday. Days logged per week, oldest first: '+p.map(q=>q.days).join(', ')+'. Missing days are excluded. Partial logs can lower averages.</p><p>Matched lifts: '+lifts.map(safe).join(', ')+'. For each lift, the first week is 100. Each week uses your best estimated max from weighted main sets of 1–15 reps, then averages the changes across lifts. Easy sessions and bodyweight exercises are excluded.</p></details>';
   }
   if(clear&&!full)h+='</details>';
   if(data.preview)return h+'</section>';
   return h+'<small>These changes may be unrelated. Your targets and program stay the same.</small></section>';
 }
 // Results only use the current program and the three latest comparable weeks.
 function insight(data,sessions){
   if(!data||data.stale||data.preview)return null;
   const [a,b,c]=data.points.slice(-3);
   const weeks=[a,b,c].map(p=>{
     const end=key(Date.parse(p.date+'T00:00:00Z')+7*DAY);
     const rows=sessions.filter(s=>s.day>=p.date&&s.day<end&&!s.easy);
     const main=rows.flatMap(s=>s.sets||[]).filter(x=>x.k==='m'&&+x.r>0);
     const answers=rows.flatMap(s=>s.feedback||[]).filter(x=>Array.isArray(x)&&x.length===4&&x.every(Number.isInteger));
     return {sets:main.length,logs:answers.length,hard:answers.filter(x=>x[2]===2||x[3]===2).length};
   });
   const coverage=a.days+b.days+c.days,match=data.lifts.length;
   const quality=Math.min(a.days,b.days,c.days)<5||match<2?'Limited':coverage>=19&&match>=3?'Strong':'Moderate';
   const logged=weeks.reduce((n,w)=>n+w.logs,0),hard=weeks.reduce((n,w)=>n+w.hard,0);
   const growth=weeks[2].sets-weeks[0].sets;
   const score=Math.round(100*(c.index-a.index)/a.index);
   const pct=x=>(x>0?'+':'')+x;
   const caution=weeks[2].hard>0&&weeks[1].hard>0;
   const lead=caution?'Recovery flags appeared in two consecutive weeks.':
    growth>0&&score<=0?'More working sets, no gain in estimated strength.':
    score>=3&&growth<=0?'Estimated strength rose without adding sets.':
    'Estimated strength '+pct(score)+'% across '+match+' matched lift'+(match===1?'':'s')+'.';
   const next=caution?'Review which lifts felt too hard or still sore in Progression history before adding sets.':
    match===1?'Repeat a second weighted lift with the same setup to make the comparison broader.':
    growth>0&&score<=0?'Check whether more sets came from extra sessions. Compare the same lifts and rest periods next week.':advice(data);
   return {quality,coverage,weeks,logged,hard,lead,next};
 }
 function summary(today,food,sessions,data,plus){
   if(!data){
     const now=Date.parse(today+'T00:00:00Z'),start=now-((new Date(now).getUTCDay()+6)%7)*DAY;
     const count=new Set(food.filter(f=>f.day>=key(start)&&f.day<=today&&+f.kcal>0&&Number.isFinite(+f.protein)&&f.protein!=null&&f.protein!=='').map(f=>f.day)).size;
     return count+' of 7 days logged this week. Comparisons need three completed weeks and a repeated weighted lift.';
   }
   if(data.stale)return 'The latest week is missing a comparable lift or enough food logs.';
   const stats=plus&&insight(data,sessions);
   if(stats)return stats.lead;
   const [a,,c]=data.points.slice(-3);
   return 'Estimated strength '+Math.round(100*(c.index-a.index)/a.index)+'% over three weeks.';
 }
 function deep(data,sessions,suggest){
   const x=insight(data,sessions);
   if(!x)return html(data,true,suggest,true);
   const {quality,coverage,weeks,logged,hard,lead,next}=x;
   const date=d=>new Date(d+'T12:00:00').toLocaleDateString(undefined,{month:'short',day:'numeric'});
   const [a,,c]=data.points.slice(-3);
   const delta=n=>n>0?'+'+n:String(n);
   const safe=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
   const split=data.changes?.length>1?'<details><summary>What moved the strength index?</summary><p>Best estimated strength by lift, first to last of these three weeks.</p>'+data.changes.map(row=>'<p class="sig-lift"><span>'+safe(row.name)+'</span><b>'+delta(row.pct)+'%</b></p>').join('')+'</details>':'';
   const context='<p><strong>'+lead+'</strong></p><small>Weeks starting '+date(a.date)+' to '+date(c.date)+'</small>'+split+
    '<p>Daily averages on logged days changed by '+delta(c.kcal-a.kcal)+' kcal and '+delta(c.protein-a.protein)+' g of protein.</p>'+
    '<p><b>Working sets</b> · '+weeks.map(w=>w.sets).join(' → ')+'<br><small>All main sets in the active program, excluding easy sessions and drops.</small></p>'+
    '<p><b>Recovery</b> · '+(logged?hard+' of '+logged+' saved exercise check-ins reported lingering soreness or excessive workload.':'No saved feedback for these weeks. Missing answers do not count as recovered.')+'</p>'+
    '<details><summary>'+quality+' comparison coverage</summary><p>'+coverage+' of 21 food days and '+data.lifts.length+' shared lifts. Strong needs 19 days and 3 lifts, moderate needs 5 days each week and 2 lifts. Fewer means limited. This rates data coverage, not certainty or cause. Only retained feedback is counted.</p></details>'+
    (suggest?'<p><b>Next check</b> · '+next+'</p>':'');

   return html(data,true,false,false,context+
    (data.weekend?'<p>Daily calories · weekdays '+data.weekend.weekday+', weekends '+data.weekend.weekend+'.</p>':'')+
    '<small>Full history · weekly averages and strength relative to the first week (100).</small>');
 }
 // A live week and finished comparisons have distinct denominators. Never
 // extrapolate a partially logged day or count a missing check-in as recovery.
 function outlook(today,entries,sessions,data){
   const now=Date.parse(today+'T00:00:00Z');
   if(!Number.isFinite(now)||key(now)!==today||data?.preview)return '';
   const elapsed=(new Date(now).getUTCDay()+6)%7;
   const monday=now-elapsed*DAY,from=key(monday),last=key(monday-7*DAY);
   const meals=entries.filter(f=>f.day>=from&&f.day<=today&&+f.kcal>0&&Number.isFinite(+f.kcal)&&f.protein!=null&&f.protein!==''&&Number.isFinite(+f.protein));
   const days=new Set(meals.map(f=>f.day));
   const needed=Math.max(0,4-days.size),available=7-elapsed-Number(days.has(today));
   const valid=sessions.filter(s=>s.day>=last&&s.day<=today&&!s.easy);
   const current=valid.filter(s=>s.day>=from);
   const previous=valid.filter(s=>s.day<from&&s.day<=key(now-7*DAY));
   const sets=list=>list.flatMap(s=>s.sets||[]).filter(x=>x.k==='m'&&+x.r>0);
   const lifts=list=>new Map(sets(list).filter(x=>x.ex&&typeof x.name==='string'&&x.name.trim()&&!x.bw&&+x.w>0&&+x.r<=15)
    .map(x=>[JSON.stringify([x.ex,x.name.trim().toLowerCase()]),x.name.trim()]));
   const old=lifts(valid.filter(s=>s.day<from)),next=lifts(current);
   const shared=[...next.keys()].filter(id=>old.has(id)).length;
   const recent=valid.filter(s=>s.day>=key(now-6*DAY));
   const flags=new Set(recent.filter(s=>s.feedback?.some(a=>Array.isArray(a)&&a.length===4&&a.every(Number.isInteger)&&(a[2]===2||a[3]===2))).map(s=>s.day));
   const volume=sets(current).length,before=sets(previous).length;
   const safe=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
   const checks=[];
   if(flags.size>=2){
     checks.push(['Before the next session',flags.size+' days in the last week included soreness or high workload. Check your recent decisions in Progression history before accepting another set increase.']);
   }else if(before>=4&&volume-before>=3&&volume>=before*1.2){
     checks.push(['Watch weekly volume',volume+' working sets so far versus '+before+' by the same weekday last week. Check for a schedule shift or an extra session before treating this as higher workload.']);
   }else if(!data?.stale&&data?.changes?.length>1){
     const lag=data.changes.find(x=>x.pct<=-3);
     if(lag&&data.changes.some(x=>x.pct>=3))checks.push(['Check a split trend',lag.name+' fell '+Math.abs(lag.pct)+'% while another lift improved. Compare setup and rest intervals on its next scheduled day.']);
   }
   if(needed>available){
     checks.push(['Before Sunday ends','This week needs '+needed+' more food day'+(needed===1?'':'s')+' to qualify. Check for missing entries from earlier days. Leave unknown meals blank.']);
   }else if(needed){
     checks.push(['By Sunday','Log '+needed+' more food day'+(needed===1?'':'s')+' to reach four this week.'+(needed===available?' Every remaining day counts.':'')]);
   }else if(!shared&&old.size){
     checks.push(['Next comparison','No weighted lift matches last week yet. Look for '+old.values().next().value+' in your normal rotation. Keep scheduled easy days.']);
   }else if(shared){
     checks.push(['On track for Monday','This week already has four or more food days and '+shared+' weighted lift'+(shared===1?'':'s')+' in common with last week. Finish your logs. Trends need a lift shared across three consecutive weeks.']);
   }else{
     checks.push(['Next training week','Log a weighted main set on the same exercise each build week. Easy sessions and bodyweight sets are excluded from strength comparisons.']);
   }
   if(checks.length<2&&data&&!data.stale)checks.push(['Next week',insight(data,sessions).next]);
   return '<section class="sig sig-outlook"><h2>Looking ahead</h2><small>This week through today · '+days.size+' food days · '+volume+' working sets</small>'+
    checks.map(([title,body])=>'<p><strong>'+title+'</strong><br>'+safe(body)+'</p>').join('')+'</section>';
 }
 // Day-seeded sample values stay stable through re-renders. The generator
 // takes no user records and never touches a queue, storage or exports.
 function example(today,suggest=true){
   const now=Date.parse(today+'T00:00:00Z');
   if(!Number.isFinite(now)||key(now)!==today)return '';
   const end=now-((new Date(now).getUTCDay()+6)%7)*DAY;
   let seed=Math.floor(now/DAY);
   const pick=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.floor(seed*n/4294967296)};
   const a={kcal:1900+pick(200),protein:145+pick(15),sets:51+pick(7),weight:120+pick(15)};
   const b={kcal:a.kcal-130-pick(100),protein:a.protein-10-pick(8),sets:a.sets+7+pick(6),weight:a.weight-5-pick(5)};
   const entries=[],sessions=[];
   [a,b,a,b].forEach((w,i)=>{
     const start=end+(i-4)*7*DAY;
     for(let day=0;day<7;day++)entries.push({day:key(start+day*DAY),kcal:w.kcal,protein:w.protein});
     const sets=['Press','Row','Leg press'].map((name,j)=>({k:'m',name,ex:'sample'+j,w:w.weight*(j+1),r:8}));
     sessions.push({day:key(start),sets});
   });
   const result=series(today,entries,sessions);
   const lead='<p><b>Four-week example · fictional data</b></p><p>Two generated weeks repeat A → B → A → B. These are sample suggestions only. Nothing is saved.</p>'+
     '<p><b>Example workload</b> · '+a.sets+' → '+b.sets+' → '+a.sets+' → '+b.sets+' working sets. Both B weeks show lower estimated strength alongside less logged food and more sets.</p>'+
     (suggest?'<p><b>Example next check</b> · Compare rest intervals and recovery feedback before adding volume. Check for incomplete food logs before changing a calorie target.</p>':'')+
     '<small>Repeated examples cannot establish a trend. The first strength estimate is indexed to 100.</small>';
   return html(result,true,false,false,lead);
 }
 // Recovery patterns for one person, from their own answers only. Plain counts, so every number can be checked.
 // An answer is "flagged" when it says still sore, or too much workload. A missing answer is never counted as recovered.
 function patterns(today,sessions){
   const now=Date.parse(today+'T00:00:00Z');
   if(!Number.isFinite(now))return null;
   const end=now-((new Date(now).getUTCDay()+6)%7)*DAY,LOOK=26;
   const weeks=Array.from({length:LOOK},(_,i)=>({from:key(end-(LOOK-i)*7*DAY),answers:0,flagged:0,muscles:new Map()}));
   const lifts=new Map();
   for(const s of sessions||[]){
     const i=LOOK+Math.floor((Date.parse(s.day+'T00:00:00Z')-end)/(7*DAY)),w=weeks[i];
     if(!w||s.easy)continue;   // finished weeks only. Easy weeks are meant to feel easy
     const muscle=name=>{if(!w.muscles.has(name))w.muscles.set(name,{sets:0,answers:0,flagged:0});return w.muscles.get(name)};
     const about=new Map();
     for(const x of s.sets||[])if(x.k==='m'&&+x.r>0&&x.m){muscle(x.m).sets++;about.set(x.ex,x)}
     const count=(name,bad)=>{const m=muscle(name);for(const o of [w,m]){o.answers++;if(bad)o.flagged++}};
     for(const [ex,a] of Object.entries(s.answers||{})){
       const x=about.get(ex);if(!x||!Array.isArray(a)||a.length!==4||!a.every(Number.isInteger))continue;
       const bad=a[2]===2||a[3]===2,l=lifts.get(ex)||{name:x.name,answers:0,flagged:0};
       count(x.m,bad);l.name=x.name;l.answers++;if(bad)l.flagged++;lifts.set(ex,l);
     }
     for(const [name,v] of Object.entries(s.checkin||{}))if(v>=1&&v<=4&&w.muscles.has(name))count(name,+v===4);
   }
   const share=o=>o.answers?o.flagged/o.answers:0,total=list=>list.reduce((a,m)=>({answers:a.answers+m.answers,flagged:a.flagged+m.flagged}),{answers:0,flagged:0});
   const muscles=[];
   for(const name of new Set(weeks.flatMap(w=>[...w.muscles.keys()]))){
     const list=weeks.map(w=>w.muscles.get(name)).filter(m=>m?.answers&&m.sets);
     // Split this person's own weeks into fewer and more sets, as evenly as possible. Need 3 weeks and 4 answers each side.
     let best=null;
     for(const cut of new Set(list.map(m=>m.sets))){
       const low=list.filter(m=>m.sets<=cut),high=list.filter(m=>m.sets>cut);
       if(low.length<3||high.length<3||total(low).answers<4||total(high).answers<4)continue;
       const gap=Math.abs(low.length-high.length);if(!best||gap<best.gap)best={gap,low,high};
     }
     if(!best){if(list.length)muscles.push({name,weeks:list.length});continue}
     const side=l=>({min:Math.min(...l.map(m=>m.sets)),max:Math.max(...l.map(m=>m.sets)),...total(l)}),low=side(best.low),high=side(best.high),diff=share(high)-share(low);
     muscles.push({name,weeks:list.length,low,high,link:diff>=.25?'more':diff<=-.25?'fewer':'none'});
   }
   const all=total(weeks);
   return {...all,weeks:weeks.slice(-8).map(w=>({from:w.from,answers:w.answers,flagged:w.flagged})),answered:weeks.filter(w=>w.answers).length,
     muscles:muscles.sort((a,b)=>Number(!!b.low)-Number(!!a.low)||b.weeks-a.weeks||a.name.localeCompare(b.name)),
     lifts:[...lifts.values()].filter(l=>l.answers>=4&&share(l)>=.5).sort((a,b)=>share(b)-share(a)||b.answers-a.answers).slice(0,3)};
 }
 function recovery(today,sessions){
   const p=patterns(today,sessions);if(!p)return '';
   const safe=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
   const head='<section class="sig" id="signal-recovery"><h2>Your recovery patterns</h2>',foot='<small>From your own answers over the last 26 finished weeks. Other things can cause a pattern, such as sleep or food. Your program stays the same.</small></section>';
   if(!p.answers)return head+'<p>No check-in answers in a finished week yet. Answer the recovery questions with your workouts and your patterns will build here. If you never see the questions, your progression setting may not use them.</p></section>';
   const range=s=>(s.min===s.max?s.min:s.min+' to '+s.max)+(s.max===1?' set':' sets'),ready=p.muscles.filter(m=>m.low),waiting=p.muscles.filter(m=>!m.low);
   const said={more:'You reported soreness or too much work more often in your higher-set weeks.',fewer:'You reported soreness or too much work less often in your higher-set weeks.',none:'No clear link between sets and how you recovered.'};
   let h=head+'<p><b>'+p.flagged+' of '+p.answers+'</b> check-in'+(p.answers===1?'':'s')+' said still sore or too much work.</p>';
   h+='<div class="sig-row"><b>Flagged check-ins by week</b><div class="sig-bars">'+p.weeks.map(w=>'<span><strong>'+(w.answers?w.flagged+'/'+w.answers:'–')+'</strong><i style="height:'+(w.answers?Math.round(w.flagged/w.answers*56):0)+'px;background:#f0a15b"></i><small>'+Number(w.from.slice(5,7))+'/'+Number(w.from.slice(8))+'</small></span>').join('')+'</div></div>';
   h+=ready.map(m=>'<p><b>'+safe(m.name)+'</b><br>'+range(m.low)+' a week: '+m.low.flagged+' of '+m.low.answers+' flagged<br>'+range(m.high)+' a week: '+m.high.flagged+' of '+m.high.answers+' flagged<br><small>'+said[m.link]+'</small></p>').join('');
   if(p.lifts.length)h+='<p><b>Flagged at least half the time</b></p>'+p.lifts.map(l=>'<p class="sig-lift"><span>'+safe(l.name)+'</span><b>'+l.flagged+' of '+l.answers+'</b></p>').join('');
   if(waiting.length)h+='<details><summary>Still learning · '+waiting.length+'</summary><p>Comparing sets needs at least six answered weeks, with some lower and some higher.</p>'+waiting.map(m=>'<p class="sig-lift"><span>'+safe(m.name)+'</span><b>'+m.weeks+' week'+(m.weeks===1?'':'s')+'</b></p>').join('')+'</details>';
   return h+foot;
 }
 return {series,html,advice,preview,insight,summary,deep,outlook,example,patterns,recovery};
})();

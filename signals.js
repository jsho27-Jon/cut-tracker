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
 function html(data,full=false,suggest=false,clear=false){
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
 return {series,html,advice,preview};
})();

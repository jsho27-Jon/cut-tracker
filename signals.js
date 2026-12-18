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
   return {points,stale:rows.at(-1)!==weeks.at(-1),lifts:common.map(id=>JSON.parse(id)[1])};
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
 function html(data,full=false,suggest=false){
   const intro='Signals needs three consecutive completed weeks with food logged on at least four days each and a weighted lift repeated every week.';
   if(!data)return '<section class="sig"><h2>Signals</h2><p>'+intro+'</p></section>';
   const {points:p,lifts}=data, a=p[0],b=p.at(-1),delta=n=>n>0?'+'+n:n<0?'−'+Math.abs(n):'0';
   const date=d=>new Date(d+'T12:00:00').toLocaleDateString(undefined,{month:'short',day:'numeric'});
   let h='<section class="sig"><h2>Signals</h2><small>Weeks of '+date(a.date)+' – '+date(b.date)+' · '+lifts.length+' matched lift'+(lifts.length===1?'':'s')+'</small>'+
    '<p>Daily average on logged days <b>'+delta(b.kcal-a.kcal)+' kcal</b> and <b>'+delta(b.protein-a.protein)+' g protein</b>. Estimated strength <b>'+delta(b.index-100)+'%</b> over the same period.</p>';
   if(suggest)h+='<p><b>Next check · </b>'+advice(data)+'</p>';
   if(full){
     for(const [k,name,color] of [['kcal','Calories per logged day','#f0a15b'],['protein','Protein per logged day (g)','#70b2e6'],['index','Strength index','#86bc63']]){
       const values=p.map(q=>q[k]),max=Math.max(...values,1);
       h+='<div class="sig-row"><b>'+name+'</b><div class="sig-bars">'+p.map(q=>'<span><strong>'+q[k]+'</strong><i style="height:'+Math.round(q[k]*56/max)+'px;background:'+color+'"></i><small>'+q.date.slice(5).replace('-','/')+'</small></span>').join('')+'</div></div>';
     }
     const safe=x=>x.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
     h+='<details><summary>How this is calculated</summary><p>Each bar starts on Monday. Days logged per week, oldest first: '+p.map(q=>q.days).join(', ')+'. Missing days are excluded. Partial logs can lower averages.</p><p>Matched lifts: '+lifts.map(safe).join(', ')+'. For each lift, the first week is 100. Each week uses your best estimated max from weighted main sets of 1–15 reps, then averages the changes across lifts. Easy sessions and bodyweight exercises are excluded.</p></details>';
   }
   return h+'<small>These changes may be unrelated. Your targets and program stay the same.</small></section>';
 }
 return {series,html,advice};
})();

// Calendar days are local YYYY-MM-DD strings. UTC arithmetic avoids daylight-saving shifts.
window.FitAnalysis=(()=>{
'use strict';
const ms=86400000,stamp=d=>Date.parse(d+'T00:00:00Z'),add=(d,n)=>new Date(stamp(d)+n*ms).toISOString().slice(0,10);
const valid=d=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(stamp(d))&&add(d,0)===d;
const days=(a,b)=>1+(stamp(b)-stamp(a))/ms;
const num=Number.isFinite,round=n=>num(n)?Math.round(n*10)/10:null;
const sum=a=>a.reduce((s,v)=>s+v,0),avg=a=>{const v=a.filter(num);return v.length?round(sum(v)/v.length):null};
const unique=a=>[...new Set(a)],between=(a,b)=>x=>x.date>=a&&x.date<=b;
const group=(a,fn)=>{const m=new Map();for(const x of a){const k=fn(x);if(!m.has(k))m.set(k,[]);m.get(k).push(x)}return m};
const score=x=>x.bw&&!x.w?x.r:Math.round(x.w*(1+x.r/30)*10)/10;   // estimated one-rep max; reps for bodyweight
const macros=['kcal','protein','carbs','fat'];
const units={kcal:'kcal',protein:'g',carbs:'g',fat:'g',weight:'lb',waist:'in',volume:'lb × reps'};
function dataset(data,today){
 // Enforce module scope even if a bridge returns extra fields.
 data={entries:data.canFood?data.entries:[],body:data.canBody?data.body:[],sessions:data.canFit?data.sessions:[],
   canFood:data.canFood,canBody:data.canBody,canFit:data.canFit,targets:data.targets||{},start:data.start,
   goal:data.canBody?data.goal:[],programOnly:data.programOnly};
 const sorted=a=>(a||[]).filter(e=>valid(e.date)&&e.date<=today).sort((a,b)=>a.date.localeCompare(b.date));
 const entries=sorted(data.entries),body=sorted(data.body).map(x=>({...x})).filter(b=>[b.weight,b.waist,b.bodyFat].some(num)),sessions=sorted(data.sessions).map(x=>({...x}));
 const food=Array.from(group(entries,e=>e.date),([date,items])=>{
   const t=data.targets?.[date]||{},row={date,t,meals:unique(items.map(e=>e.meal)).length};
   for(const k of macros)row[k]=items.every(e=>num(e[k]))?round(sum(items.map(e=>e[k]))):null;
   row.hit=num(row.kcal)&&t.kcal>0?row.kcal<=(t.kcalHigh||t.kcal)&&(!t.kcalHigh||row.kcal>=t.kcal):null;
   return row;
 });
 const weights=new Map(body.filter(x=>num(x.weight)).map(x=>[x.date,x.weight]));
 for(const b of body)b.mean=avg(Array.from({length:7},(_,i)=>weights.get(add(b.date,-i))));
 const sets=[],records=[],best=new Map(),labels=new Map();
 for(const s of sessions){
   s.volume=0;s.count=0;const top=new Map();
   for(const x of s.sets){
     if(!(x.r>0))continue;
     const key=JSON.stringify([s.programId,x.id||x.name,!!x.bw]);
     labels.set(key,x.name+' · '+s.program+(x.bw?' (added load)':''));
     const v=round(x.w*x.r);
     sets.push({...x,key,date:s.date,program:s.program,volume:v,easy:s.easy});s.volume+=v||0;s.count++;
     if(x.drop||!num(x.w))continue;
     const id=JSON.stringify([s.programId,x.id||x.name]),v1=score(x);
     if(!top.has(id)||v1>top.get(id).score)top.set(id,{...x,date:s.date,program:s.program,key,score:v1});
   }
   // The same PR rule as the workout screen (prTimeline in fitness.html): one per exercise per workout, by estimated 1RM.
   for(const [id,x] of top){
     const old=best.get(id);if(old!=null&&!(x.score>old))continue;
     best.set(id,x.score);records.push({...x,type:old!=null?'PR':'Baseline'});
   }
   s.volume=round(s.volume);
 }
 const dates=unique([...food,...body,...sessions].map(x=>x.date)).sort();
 const first=dates[0]||today;
 return {...data,today,first,dates,food,entries,body,sessions,sets,records,labels};
}
function range(d,preset,from,to){
 let b=d.today,a;
 if(preset==='custom'){a=from;b=to}
 else if(preset==='all')a=d.first;
 else if(preset==='phase')a=d.start;
 else a=add(b,1-Number(preset));
 if(!valid(a)||!valid(b)||a>b||b>d.today||a<'1900-01-01')throw Error('Choose a valid start and end date through today.');
 return {a,b,n:days(a,b)};
}
function slice(d,a,b){
 const r={a,b,n:days(a,b)};
 for(const k of ['food','entries','body','sessions','sets','records'])r[k]=d[k].filter(between(a,b));
 r.days=unique(r.sessions.map(s=>s.date));r.weights=r.body.filter(x=>num(x.weight));
 return r;
}
const point=(label,value)=>({label,value:round(value)});
const series=(r,key,label,unit,fn)=>({title:label,unit,points:r[key].map(x=>point(x.date,fn(x)))});
function exerciseRows(r,key){
 return Array.from(group(r.sets.filter(x=>!x.drop&&x.key===key),x=>x.date),([date,rows])=>{
   const best=rows.slice().sort((a,b)=>b.w-a.w||b.r-a.r)[0];
   return {...best,date,count:rows.length,volume:sum(rows.map(x=>x.volume))};
 });
}
function metric(label,value,prev,unit='',compare=true){
 const change=num(value)&&num(prev)?round(value-prev):null;
 return {label,value:num(value)?round(value).toLocaleString('en-US')+(unit==='%'?'%':unit?' '+unit:''):'—',detail:!compare?'':change===null?'No comparison':(change>0?'+':'')+change+(unit==='%'?'%':unit?' '+unit:'')+' vs prior'};
}
function stats(r){
 const known=r.food.filter(x=>x.hit!==null);
 return {kcal:avg(r.food.map(x=>x.kcal)),protein:avg(r.food.map(x=>x.protein)),food:r.food.length||null,
  hit:known.length?Math.round(100*known.filter(x=>x.hit).length/known.length):null,
  weight:avg(r.weights.map(x=>x.weight)),waist:avg(r.body.map(x=>x.waist)),
  sessions:r.sessions.length||null,sets:r.sets.length||null,volume:r.sessions.length?sum(r.sessions.map(x=>x.volume)):null,
  prs:r.sets.length?r.records.filter(x=>x.type==='PR').length:null};
}
function period(d,a,b,compare){
 const now=slice(d,a,b),prev=slice(d,add(a,-now.n),add(a,-1)),cur=stats(now),old=stats(prev);
 const m=(k,name,u)=>metric(name,cur[k],old[k],u,compare);
 return {...now,prev,cur,old,m};
}
function pairs(r,key){
 const exercise=exerciseRows({sets:r.sets.filter(x=>!x.easy&&num(x.w))},key),reps=exercise.every(x=>x.bw&&!x.w);
 const rows=[];
 for(let end=r.b;end>=r.a;end=add(end,-7)){
  const start=add(end,-6);if(start<r.a)break;
  const f=r.food.filter(between(start,end)),w=r.weights.filter(between(start,end)),l=exercise.filter(between(start,end));
  if(!l.length)continue;
  rows.push({date:end,kcalDays:f.filter(x=>num(x.kcal)).length,proteinDays:f.filter(x=>num(x.protein)).length,weightDays:w.length,kcal:avg(f.map(x=>x.kcal)),protein:avg(f.map(x=>x.protein)),weight:avg(w.map(x=>x.weight)),load:Math.max(...l.map(x=>reps?x.r:x.w))});
 }
 return {rows:rows.reverse(),unit:reps?'reps':'lb'};
}
function forecast(d,r){
 const [lo,hi]=d.goal||[];
 if(!(lo>0&&hi>=lo)||!r.weights.length)return '';
 const end=r.weights.at(-1).date,rows=r.weights.filter(x=>x.date>=add(end,-27));
 const recent=rows.filter(x=>x.date>=add(end,-6)),early=rows.filter(x=>x.date<=add(end,-21));
 const goal='Goal '+lo+'–'+hi+' lb. ';
 if(days(end,r.b)>7||recent.length<3||early.length<3)return goal+'For an estimate, log at least three weights in both the first and last weeks of a recent 28-day span.';
 const last=avg(recent.map(x=>x.weight)),pace=(last-avg(early.map(x=>x.weight)))/3;
 if(last>=lo&&last<=hi)return goal+'Recent average is in range.';
 const gap=(last<lo?lo:hi)-last,weeks=gap/pace;
 return goal+round(Math.abs(gap))+' lb from range. '+(weeks>0&&weeks<=104&&Math.abs(pace)>=.1?'At this recent pace, roughly '+Math.ceil(weeks)+' weeks from '+(globalThis.FitDay?FitDay.short(end):end)+'. This is a trend estimate.':'No reliable arrival estimate at this pace.');
}
const table=(title,headers,rows)=>({title,headers,rows});
const label={nutrition:'Nutrition summary',diary:'Food diary',body:'Weight and measurements',workouts:'Workout history',lifts:'Exercise progression',records:'Personal records',combined:'Combined progress'};
function types(d){
 const list=[];
 if(d.canFood)list.push('nutrition','diary');
 if(d.canBody)list.push('body');
 if(d.canFit)list.push('workouts','lifts','records');
 if([d.canFood,d.canBody,d.canFit].filter(Boolean).length>1)list.unshift('combined');
 return list;
}
function model(d,r,type,key,on){
 if(!types(d).includes(type))throw Error('This report needs a feature that is not switched on for you.');
 const m=r.m,metrics=[],charts=[],tables=[],notes=[];
 const all=type==='combined',food=d.canFood&&(all||type==='nutrition'||type==='diary'),body=d.canBody&&(all||type==='body'),fit=d.canFit&&(all||['workouts','lifts','records'].includes(type));
 const compare=on('comparePeriods')&&r.a>d.first;
 const metricFor=(...args)=>({...m(...args),...(!compare?{detail:''}:{})});
 if(food){
   metrics.push(metricFor('kcal','Avg calories','kcal'),metricFor('protein','Avg protein','g'));
   if(!all)metrics.push(metricFor('food','Logged days'),metricFor('hit','Calorie target','%'));
   charts.push(series(r,'food','Calories on logged days','kcal',x=>x.kcal));
   if(!all)charts.push(series(r,'food','Protein on logged days','g',x=>x.protein));
   if(on('coverageNotes'))notes.push(r.food.length+' of '+r.n+' days with food. '+r.food.filter(f=>f.meals<2).length+' days have only one meal category. Averages use logged days.');
   if(type==='nutrition')tables.push(table('Daily nutrition',['Date','Phase','Kcal','Kcal goal','Protein g','Carbs g','Fat g','Status'],r.food.map(x=>[x.date,x.t.maintenanceDay?'Maintenance day':x.t.phase,x.kcal,x.t.kcalHigh?x.t.kcal+'–'+x.t.kcalHigh:x.t.kcal,x.protein,x.carbs,x.fat,x.hit==null?'':x.hit?'Met':'Outside'])));
   if(type==='diary')tables.push(table('Food entries',['Date','Meal','Food','Grams','Kcal','Protein g','Carbs g','Fat g'],r.entries.map(x=>[x.date,x.meal,x.name,x.grams,round(x.kcal),round(x.protein),round(x.carbs),round(x.fat)])));
   notes.push('Food follows the log’s booking settings. A single calorie target is a ceiling. Ranges use both limits.');
 }
 if(body){
   metrics.push(metricFor('weight','Avg weight','lb'),metricFor('waist','Avg waist','in'));
   charts.push(series(r,'weights','Weight','lb',x=>x.weight));
   if(!all)charts.push(series(r,'body','Waist','in',x=>x.waist));
   if(on('coverageNotes'))notes.push(r.weights.length+(r.weights.length===1?' weigh-in':' weigh-ins')+'. Seven-day averages include available weigh-ins over the trailing seven days.');
   if(!all)tables.push(table('Measurements',['Date','Phase','Weight lb','7-day avg lb','Waist in','Body fat %'],r.body.map(x=>[x.date,d.targets[x.date]?.phase,x.weight,x.mean,x.waist,x.bodyFat])));
 }
 if(fit){
   if(type==='lifts'){
     if(!d.labels.has(key))throw Error('Choose an exercise with saved sets.');
     const ex=exerciseRows(r,key),before=exerciseRows(r.prev,key),rep=ex.every(x=>x.bw&&!x.w);
     const peak=a=>a.length?Math.max(...a.map(x=>rep?x.r:x.w)):null;
     metrics.push(metric('Best '+(rep?'reps':'load'),peak(ex),peak(before),rep?'reps':'lb',compare),metric('Training days',ex.length||null,before.length||null,'',compare));
     charts.push({title:d.labels.get(key),unit:rep?'reps':'lb',points:ex.map(x=>point(x.date,rep?x.r:x.w))});
     tables.push(table('Top main set per day',['Date','Exercise','Load lb','Reps','Main sets','Volume lb × reps'],ex.map(x=>[x.date,d.labels.get(key),x.w,x.r,x.count,round(x.volume)])));
   }else{
     metrics.push(metricFor('sessions','Workouts'),metricFor('prs','New records'));
     if(!all)metrics.push(metricFor('sets','Sets'),metricFor('volume','Load volume','lb × reps'));
     charts.push({title:'Daily training volume',unit:'lb × reps',points:Array.from(group(r.sessions,x=>x.date),([date,items])=>point(date,sum(items.map(x=>x.volume))))});
   }
   if(type==='records')tables.push(table('New personal records',['Date','Program','Exercise','Load lb','Reps','Type'],r.records.filter(x=>x.type==='PR').map(x=>[x.date,x.program,x.name,x.w,x.r,x.bw?'Bodyweight + added':'External'])));
   if(type==='workouts')tables.push(table('Saved sessions and sets',['Date','Program','Session','Exercise','Set','Load lb','Reps','Kind','Volume'],r.sessions.flatMap(s=>s.sets.map((x,i)=>[s.date,s.program,s.name,x.name,i+1,x.w,x.r,(x.drop?'Drop':'Main')+(x.bw?' · added':' '),round(x.w*x.r)]))));
   notes.push('Load volume uses external pounds × reps, including drops except in exercise progression. Bodyweight uses added load only. Records beat a prior main set by load or reps at equal load in the same program.');
 }
 if(all){
   const map=a=>new Map(a.map(x=>[x.date,x])),f=map(r.food),b=map(r.body),s=group(r.sessions,x=>x.date);
   tables.push(table('Days with records',['Date',...(food?['Kcal','Protein g','Carbs g','Fat g']:[]),...(body?['Weight lb','Waist in']:[]),...(fit?['Workouts','Sets']:[])],unique([...f.keys(),...b.keys(),...s.keys()]).sort().map(k=>[k,...(food?[f.get(k)?.kcal,f.get(k)?.protein,f.get(k)?.carbs,f.get(k)?.fat]:[]),...(body?[b.get(k)?.weight,b.get(k)?.waist]:[]),...(fit?[s.get(k)?.length,s.get(k)?sum(s.get(k).map(x=>x.count)):null]:[])])));
 }
 if(compare)notes.unshift('Comparison period '+r.prev.a+' to '+r.prev.b+'.');
 return {title:label[type],range:r.a+' to '+r.b,subtitle:'Personal report · The Fit Company',metrics,charts:charts.filter(x=>x.points.some(p=>num(p.value))),tables,notes};
}
function csv(t){
 const safe=v=>{let s=String(v??'');if(typeof v==='string'&&/^[\s\u0000-\u001f]*[=+@\-\uff1d\uff0b\uff20\uff0d]/u.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'};
 return '\ufeff'+[t.headers,...t.rows].map(row=>row.map(safe).join(',')).join('\r\n')+'\r\n';
}
return {dataset,range,slice,period,metric,stats,pairs,forecast,exerciseRows,model,types,label,csv,add,days,group,unique,round,sum,avg,macros,units};
})();

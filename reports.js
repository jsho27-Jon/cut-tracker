window.ProgressView=(()=>{
'use strict';
const A=FitAnalysis,{days,add,group,round,sum,avg}=A;
const h=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const value=x=>x==null?'—':h(x);
const many=(n,word)=>n.toLocaleString('en-US')+' '+word+(n===1?'':'s');
const nice=d=>FitDay.short(d);
const options=(items,current)=>items.map(([id,label])=>`<option value="${h(id)}" ${id===current?'selected':''}>${h(label)}</option>`).join('');
function section(title,body,note=''){
 return body?`<section class="box insight"><h2>${h(title)}</h2>${note?'<p class="fine">'+h(note)+'</p>':''}${body}</section>`:'';
}
const tiles=items=>'<div class="metric-grid">'+items.filter(Boolean).map(m=>`<div><small>${h(m.label)}</small><strong>${h(m.value)}</strong>${m.detail?'<small>'+h(m.detail)+'</small>':''}</div>`).join('')+'</div>';
function rows(headers,items,caption='All values'){
 if(!items.length)return '';
 return `<details class="values"><summary>${h(caption)} · ${items.length}</summary><div tabindex="0" class="scroll"><table><thead><tr>${headers.map(n=>'<th scope="col">'+h(n)+'</th>').join('')}</tr></thead><tbody>${items.map(row=>'<tr>'+row.map(x=>'<td>'+value(x)+'</td>').join('')+'</tr>').join('')}</tbody></table></div></details>`;
}
/* 1,482.9 kcal, 100%, 2.9% change */
const say=(v,unit)=>round(v).toLocaleString('en-US')+(!unit?'':unit[0]==='%'?h(unit):' '+h(unit));
function plot(title,unit,data,actual,guide,ref='Target',note='',daily=false){
 const a=data.map(x=>[x.date,actual(x),guide?.(x)]),values=a.flatMap(x=>x.slice(1)).filter(Number.isFinite);
 if(!a.some(x=>Number.isFinite(x[1])))return '';
 const lo=Math.min(...values),hi=Math.max(...values),margin=(hi-lo||Math.abs(hi)||1)*.12;
 const first=a[0][0],last=a.at(-1)[0],span=days(first,last)-1;
 const px=d=>span?9+282*(days(first,d)-1)/span:150,py=y=>9+92*(hi+margin-y)/(hi-lo+margin*2);
 const trace=k=>{
   let path='',dots='',lastDay='';
   for(const [d,...vals] of a){
     const v=vals[k-1];if(!Number.isFinite(v)){lastDay='';continue}
     const x=px(d).toFixed(1),y=py(v).toFixed(1);
     path+=(lastDay&&(!daily||days(lastDay,d)===2)?'L':'M')+x+','+y;
     if(a.length<100||daily||!lastDay)dots+='<circle cx="'+x+'" cy="'+y+'" r="'+(a.length>100?1.35:2.7)+'"/>';
     lastDay=d;
   }
   return '<g class="series s'+k+'"><path d="'+path+'" fill="none"/>'+dots+'</g>';
 };
 const hasGuide=guide&&a.some(x=>Number.isFinite(x[2]));
 const latest=a.findLast(x=>Number.isFinite(x[1]));
 return section(title,`<div class="latest"><b>${say(latest[1],unit)}</b><small>${nice(latest[0])}</small></div>
 <svg role="img" aria-label="${h(title)}. Values in the table below." viewBox="0 0 300 112"><path d="M5 10H295M5 55H295M5 100H295" stroke="var(--line)"/>${hasGuide?trace(2):''}${trace(1)}</svg>
 <div class="axis"><small>${nice(first)}</small><small>${hasGuide?'┄ '+h(ref):'Range '+say(lo)+'–'+say(hi)}</small><small>${nice(last)}</small></div>
 ${rows(['Date',unit||title,...(hasGuide?[ref]:[])],a.map(x=>x.slice(0,hasGuide?3:2))) }`,note);
}
function bars(title,items,unit,detail=''){
 const list=items.filter(x=>x[1]>0).sort((a,b)=>b[1]-a[1]);if(!list.length)return '';
 const total=sum(list.map(x=>x[1]));
 return section(title,list.map(([name,v])=>`<div class="breakdown"><div><span>${h(name)}</span><b>${say(v,unit)} · ${Math.round(100*v/total)}%</b></div><i style="width:${100*v/list[0][1]}%"></i></div>`).join(''),detail);
}
function calendar(r,training){
 const f=new Map(r.food.map(x=>[x.date,x])),s=group(r.sessions,x=>x.date),start=r.n>91?add(r.b,-90):r.a;
 let cells='<div class="calendar">'+Array.from('MTWTFSS',x=>'<small>'+x+'</small>').join('')+'<i></i>'.repeat((new Date(start+'T00:00:00Z').getUTCDay()+6)%7);
 for(let date=start;date<=r.b;date=add(date,1)){
  const x=f.get(date),work=s.get(date);
  const status=training?(work?'hit':''):(x?.hit?'hit':x?.hit===false?'miss':x?'logged':'');
  const tip=date+' · '+(training?(work?work.map(w=>w.name).join(', '):'No workout logged'):x?(x.kcal??'Unknown')+' kcal · '+(x.hit?'Met target':x.hit===false?'Outside target':'No target'):'No food logged');
  cells+=`<button class="${status}" type="button" data-day-note="${h(tip)}" aria-label="${h(tip)}">${+date.slice(-2)}${status==='hit'?'✓':status==='miss'?'·':''}</button>`;
 }
 return section(training?'Training calendar':'Calorie calendar',cells+'</div><p aria-live="polite" class="calendar-note">Tap a day for details.</p>',nice(start)+' – '+nice(r.b)+(r.n>91?' · last 91 days':'')+(training?' · ✓ workout logged':' · ✓ met target · amber outside target · blank background unlogged'));
}
function mount(host,{source,on,allowed,mode,today,waiting,demo=false}){
 const d=A.dataset(source,today);
 const choices=A.types(d);
 const panels=[];
 if(on('weeklyReview')||on('milestones'))panels.push(['overview','Overview']);
 if(d.canFood&&on('foodGraphs'))panels.push(['food','Food']);
 if(d.canBody&&on('bodyGraphs'))panels.push(['body','Body']);
 if(d.canFit&&on('trainingGraphs'))panels.push(['training','Training']);
 if(d.canFit&&d.canFood&&on('pairedGraphs'))panels.push(['pairs','Compare']);
 let tab=panels[0]?.[0],kind=choices[0],key='',preset='30',from=add(today,-29),to=today;
 const report=mode==='reports';
 const view=document.createElement('div');view.className='analytics';host.replaceChildren(view);
 if(!choices.length||!report&&!tab){view.textContent='No analytics enabled for this account.';return}
 const ranges=[['7','7 days'],['14','14 days'],['30','30 days'],['90','90 days'],...(d.start&&d.start<=today?[['phase',d.programOnly?'Current program':'Current phase']]:[]),['all','All time'],['custom','Custom dates']];
 view.innerHTML=`<div class="report-head"><h1>${report?'My reports':'Trends'}</h1><select aria-label="Date range" id="period">${options(ranges,preset)}</select></div>
 <div id="customPeriod" hidden><label>From<input type="date" id="fromDay" value="${from}" max="${today}"></label><label>Through<input type="date" id="toDay" value="${today}" max="${today}"></label></div>
 <div class="period-label"></div>
 ${report?'<label>Personal report<select id="reportKind">'+options(choices.map(k=>[k,A.label[k]]),kind)+'</select></label>':'<div class="filters">'+panels.map(([k,l])=>'<button data-panel="'+k+'">'+l+'</button>').join('')+'</div>'}
 <div id="reportOutput"></div>`;
 const q=x=>view.querySelector(x);
 let current=null,generation=0;
 function pick(r){
   const keys=A.unique(r.sets.filter(x=>!x.drop).map(x=>x.key));
   if(!keys.includes(key))key=keys[0]||'';
   return keys.length?'<label>Exercise<select id="reportLift">'+options(keys.map(k=>[k,d.labels.get(k)]),key)+'</select></label>':'';
 }
 function overview(r){
   let html='';
   const week=A.period(d,add(r.b,-6),r.b,on('comparePeriods')),m=week.m;
   if(on('weeklyReview')){
    const items=[];
    if(d.canFood)items.push(m('food','Food days'),m('kcal','Avg calories','kcal'),m('protein','Avg protein','g'));
    if(d.canFit)items.push(m('sessions','Workouts'),m('sets','Sets'));
    if(d.canBody)items.push(m('weight','Avg weight','lb'));
    html+=section('Weekly scorecard',tiles(items),nice(week.a)+' – '+nice(week.b)+(on('comparePeriods')?' · vs preceding 7 days':'')+'. Dashes mean no records.');
   }
   if(on('milestones')){
    const moments=[];
    function addMoment(date,title){if(date&&date>=r.a&&date<=r.b)moments.push([date,title])}
    for(const n of [1,5,10,25,50,100,200,365,500,1000]){
      addMoment(d.sessions[n-1]?.date,n===1?'First saved workout':n+' workouts saved');
      addMoment(d.food[n-1]?.date,n===1?'First day of food logging':n+' days of food logging');
    }
    const [lo,hi]=d.goal||[];
    if(lo>0&&hi>=lo)addMoment(d.body.find(b=>b.weight>=lo&&b.weight<=hi)?.date,'First weight in your current goal range');
    for(const x of r.records.filter(x=>x.type==='PR'))addMoment(x.date,x.name+' · '+x.w+' lb × '+x.r+' PR');
    moments.sort((a,b)=>b[0].localeCompare(a[0]));
    if(moments.length)html+=section('Milestones',moments.slice(0,6).map(([date,label])=>'<p><small>'+nice(date)+'</small> · '+h(label)+'</p>').join('')+(moments.length>6?rows(['Date','Milestone'],moments,'All milestones'):''),'Based on saved history in this date range.');
   }
   return html;
 }
 function charts(r){
   let html='';
   if(tab==='overview')return overview(r);
   if(tab==='food'&&r.food.length){
     html+=section('On logged days',tiles([r.m('kcal','Avg calories','kcal'),r.m('protein','Avg protein','g'),r.m('hit','Within calories','%'),r.m('food','Days logged')]),'A single calorie target counts as a ceiling. A range uses both limits.');
     const rules={kcal:['Calories',x=>x.t.kcalHigh||x.t.kcal,'Ceiling'],protein:['Protein',x=>x.t.proteinMin,'Minimum'],carbs:['Carbs',x=>x.t.carbs,'Target'],fat:['Fat',x=>x.t.fat,'Target']};
     for(const k of A.macros){const [title,guide,line]=rules[k];html+=plot(title,A.units[k],r.food,x=>x[k],guide,line,'',true)}
     html+=bars('Macro split',['protein','carbs','fat'].map(k=>[rules[k][0],sum(r.food.map(x=>x[k]||0))*(k==='fat'?9:4)]),'kcal','Approximate energy from recorded grams, using 4/4/9.');
     html+=bars('Calories by meal',Array.from(group(r.entries,x=>x.meal),([k,v])=>[k,sum(v.map(x=>x.kcal||0))]),'kcal');
     html+=calendar(r,false);
   }
   if(tab==='body'&&r.body.length){
     html+=plot('Body weight','lb',r.weights,x=>x.weight,x=>x.mean,'7-day mean','Averages use available readings in the trailing seven days.');
     const estimate=on('goalTrend')&&A.forecast(d,r);
     if(estimate)html+=section('Goal progress','<p>'+h(estimate)+'</p>');
     html+=plot('Waist','in',r.body,x=>x.waist)+plot('Body fat','%',r.body,x=>x.bodyFat);
     const phases=Array.from(group(r.weights,x=>d.targets[x.date]?.phaseStart+' '+d.targets[x.date]?.phase),([k,v])=>[d.targets[v[0].date]?.phase,v[0].date,v.at(-1).date,v.length>1?round(v.at(-1).weight-v[0].weight):null]);
     html+=section('Weight change by phase',rows(['Phase','First','Last','Δ lb'],phases,'View phases'),'Last minus first measured weight in the selected period.');
   }
   if(tab==='training'&&r.sessions.length){
     html+=section('Saved workouts',tiles([r.m('sessions','Workouts'),r.m('sets','Sets'),r.m('volume','Load volume','lb × reps'),r.m('prs','New records')]));
     html+=pick(r);
     const ex=A.exerciseRows(r,key),rep=ex.every(x=>x.bw&&!x.w);
     html+=plot('Top main set',rep?'reps':'lb',ex,x=>rep?x.r:x.w,null,'','Heaviest set each day. Bodyweight exercises use added weight or unweighted reps.');
     if(demo&&!rep)html+=plot('Estimated one-rep max','lb',ex,x=>round(x.w*(1+x.r/30)),null,'','Estimated from the sample top set for each session.');
     const weekly=Array.from(group(r.sessions,x=>add(x.date,-((new Date(x.date+'T00:00:00Z').getUTCDay()+6)%7))),([date,v])=>({date,vol:sum(v.map(x=>x.volume))}));
     html+=plot('Weekly volume','lb × reps',weekly,x=>x.vol,null,'','Weeks start Monday. Includes drops and added weight. Boundary weeks may be partial.');
     html+=bars('Sets by muscle',Array.from(group(r.sets,x=>x.muscle),([k,v])=>[k,v.length]),'sets','Share of all saved sets including drops.');
     const prs=r.records.filter(x=>x.type==='PR').reverse();
     if(prs.length)html+=section('Record timeline','<p>'+h(prs[0].name)+' · '+prs[0].w+' lb × '+prs[0].r+'</p>'+rows(['Date','Exercise','lb','Reps'],prs.map(x=>[x.date,x.name,x.w,x.r]),'View records'),'A record is a workout’s best main set beating every earlier workout in the program, counting weight and reps together. The workout screen uses the same rule.');
     html+=calendar(r,true);
   }
   if(tab==='pairs'){
    const split=[true,false].map(v=>{const a=r.food.filter(x=>r.days.includes(x.date)===v);return [v?'Workout':'No workout logged',a.length,avg(a.map(x=>x.kcal)),avg(a.map(x=>x.protein))]});
    if(split.every(x=>x[1]))html+=section('Training and rest days',tiles(split.map(([label,n,v,p])=>({label,value:v==null?'—':say(v,'kcal'),detail:(p==null?'—':say(p,'g'))+' protein · '+n+' days'}))),'Logged days only. A missing workout could be an unlogged session.');
    html+=pick(r);
    const {rows:weeks,unit}=A.pairs(r,key);
    html+='<p class="fine">Compare the same main lift over full seven-day blocks ending on the last selected day. Easy sessions are excluded. Patterns show associations only.</p>';
    for(const [k,title] of [['kcal','Calories'],['protein','Protein'],['weight','Body weight']]){
      const match=weeks.filter(w=>Number.isFinite(w[k])&&(k==='weight'?w.weightDays>=3:w[k+'Days']>=3));
      if(match.length<3)continue;
      const x=match[0][k],y=match[0].load;
      if(x>0&&y>0)html+=plot(title+' and performance','% change',match,w=>round(100*(w[k]/x-1)),w=>round(100*(w.load/y-1)),'Top set','Change from first matching week. Solid line shows '+title.toLowerCase()+'.');
      html+=rows(['Week end',title+' '+A.units[k],'Top '+unit],match.map(w=>[w.date,w[k],w.load]),title+' vs top set');
    }
    if(!html.includes('vs top set'))html+='<p>For a trend, use a longer range or another exercise. You need three matching weeks with at least three logged days per measure each week.</p>';
   }
   return html;
 }
 function draw(){
  generation++;current=null;
  const out=q('#reportOutput');
  if(!allowed()){view.textContent='Access changed. Reopen Progress.';return}
  q('#customPeriod').hidden=preset!=='custom';
  for(const btn of view.querySelectorAll('[data-panel]'))btn.setAttribute('aria-pressed',btn.dataset.panel===tab);
  let range;
  try{range=A.range(d,preset,from,to)}catch(e){q('.period-label').textContent='';out.innerHTML='<p role="alert">'+h(e.message)+'</p>';return}
  const {a,b}=range,r=A.period(d,a,b,on('comparePeriods')&&a>d.first);
  q('.period-label').textContent=nice(a)+' – '+nice(b);
  let info=waiting?'<p class="fine">Includes local changes waiting for sync.</p>':'';
  if(on('coverageNotes'))info+='<p class="fine">'+[d.canFood&&r.food.length+'/'+r.n+' food days',d.canBody&&many(r.weights.length,'weigh-in'),d.canFit&&many(r.sessions.length,'workout')].filter(Boolean).join(' · ')+'. Averages use available entries, including partial days.</p>';
  if(!r.food.length&&!r.weights.length&&!r.sessions.length){
    const any=d.food.length||d.sessions.length||d.weights?.length;
    out.innerHTML='<section class="box none-yet"><h2>'+(any?'Nothing in these dates':'Nothing here yet')+'</h2><p>'+(any?'Choose a longer range to see earlier entries.':'Log food, a weigh-in or a workout. Your '+(report?'reports':'trends')+' start with the first one.')+'</p></section>';
    return;
  }
  if(!report){
    const body=charts(r);
    out.innerHTML=info+(body||'<p>No matching entries yet. Try a longer range or log a new entry.</p>');
    return;
  }
  const lift=kind==='lifts'?pick(r):'';
  if(kind==='lifts'&&!lift){out.innerHTML=info+'<p>No saved main sets for these dates.</p>';return}
  const m=A.model(d,r,kind,key,on),table=m.tables[0];
  if(!table.rows.length){out.innerHTML=lift+info+'<p>No matching records. Try a different range.</p>';return}
  current=m;
  if(waiting)m.notes.unshift('Includes local changes waiting for sync.');
  out.innerHTML=lift+info+'<div class="exports">'+(on('pdfReports')?'<button class="primary" data-export="pdf">Save PDF</button>':'')+(on('csvReports')?'<button data-export="csv">Save CSV</button>':'')+'</div><div role="status" id="fileResult"></div>'+section('Report preview',tiles(m.metrics)+rows(table.headers,table.rows.slice(0,25),'Preview rows'),many(table.rows.length,'row')+' · only your data on this device. CSV contains all table rows.')+m.notes.map(n=>'<p class="fine">'+h(n)+'</p>').join('');
 }
 async function download(format){
   if(!current||!allowed()||!on(format+'Reports'))return;
   const token=generation,m=current,els=view.querySelectorAll('[data-export]'),result=q('#fileResult');
   els.forEach(e=>e.disabled=true);result.textContent='Preparing file…';
   try{
     await new Promise(r=>setTimeout(r,25));
     const blob=format==='csv'?new Blob([A.csv(m.tables[0])],{type:'text/csv;charset=utf-8'}):await FitPDF.create(m);
     if(token!==generation||!view.isConnected||!allowed()||!on(format+'Reports'))return;
     const link=document.createElement('a');link.download='The-Fit-Company-'+kind+'-'+m.range.replaceAll(' ','-')+'.'+format;
     link.href=URL.createObjectURL(blob);link.textContent='Open or save '+format.toUpperCase();result.replaceChildren(link);link.click();
     setTimeout(()=>{URL.revokeObjectURL(link.href);if(result.contains(link))result.textContent='Choose a format to export again.'},120000);
   }catch(e){result.textContent='Could not make this file. Try a shorter range or the other format.'}
   finally{els.forEach(e=>e.disabled=false)}
 }
 view.onchange=e=>{
  const {id,value}=e.target;
  if(id==='period')preset=value;
  if(id==='fromDay')from=value;
  if(id==='toDay')to=value;
  if(id==='reportLift')key=value;
  if(id==='reportKind')kind=value;
  draw();
 };
 view.onclick=e=>{
  const btn=e.target.closest('button');if(!btn)return;
  if(btn.dataset.panel){tab=btn.dataset.panel;draw()}
  if(btn.dataset.dayNote)btn.parentNode.nextElementSibling.textContent=btn.dataset.dayNote;
  if(btn.dataset.export)download(btn.dataset.export);
 };
 draw();
}
return {mount};
})();

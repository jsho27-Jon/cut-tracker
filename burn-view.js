/* Daily burn on Progress (switch: dailyBurn, off for everyone until it is turned on for one person). FITCO-BURN-01, release A.
   burn.js does the math. This file shows the answer and keeps two choices in CT_Settings: burn_marks (days marked by hand) and
   burn_start (start fresh). It reads food and weigh-ins straight from the phone and never writes, books or confirms any.
   It only estimates: nothing here can change a calorie or macro target. */
window.FitBurnView=(()=>{
 'use strict';
 const DAYS={12:84,26:182},KEEP=200,WHY={marked:'You marked it unfinished',booked:'Booked food not confirmed',meals:'Only one meal',short:'Looks short',high:'Looks too high'};
 const STALE='Nothing was changed. Open Daily burn and try again.';
 let sheet=null,owner='',weeks=12,picked='',turn=0;
 const say=n=>Math.round(n).toLocaleString('en-US'),plural=(n,one,many=one+'s')=>n+' '+(n===1?one:many),ten=n=>Math.round(n/10)*10;
 /* Food and weight must both be allowed. Pause optional enhancements turns the switch off in FitcoFlags. */
 const active=()=>FitcoFlags.on('dailyBurn')&&TrackerSetupFlow.module('nutrition')&&TrackerSetupFlow.module('weight');
 const person=()=>JSON.stringify([FitcoFlags.me()?.email,SHEET_ID()]);

 /* "2027-01-28:short,2027-02-18:full" and back. Anything else in the cell is ignored. */
 function marks(text){const out={};for(const x of String(text||'').split(',')){const m=x.trim().match(/^(\d{4}-\d{2}-\d{2}):(full|short)$/);if(m)out[m[1]]=m[2]}return out}
 const marksText=(m,from)=>Object.keys(m).filter(d=>d>=from).sort().map(d=>d+':'+m[d]).join(',');
 function rows(){
  // Booked food counts only once it is confirmed, whatever the Confirm planned meals switch says. FoodKit.eaten() would let it through when that is off.
  return FitBurn.read({entries:Object.values(T('FoodEntries')),daily:Object.values(T('Daily')),normal:normDate,confirmed:FoodKit.confirmed,marks:marks(S('burn_marks')),start:S('burn_start'),
   phases:phaseRows().map(p=>({startDate:p.startDate,kcal:p.kcal===''||p.kcal==null?settingsTargets(p.phase).kcal:p.kcal}))});
 }
 /* A new phone has only part of the log until its first full sync. Say so instead of guessing from half of it. */
 const loading=()=>!!DB.lost||(CONFIGURED&&!META.lastSync&&!!FitcoFlags.me()&&!Object.keys(T('Daily')).length);

 /* The estimate for an earlier morning, from only the rows that morning could use. Same answer as the whole log, much less work. */
 function asOf(D,day){
  const lo=addDays(day,-FitBurn.RULES.longest),near=(list,first)=>{const a=list.filter(x=>x.day>=lo&&x.day<=day);return first&&first.day<lo?[first,...a]:a};
  return FitBurn.estimate({...D,food:near(D.food,D.food.find(f=>f.kcal>0)),weighIns:near(D.weighIns,D.weighIns[0])},day);
 }
 /* Is a day in this estimate: 'in', 'out' (left out, with a reason) or 'old' (the estimate doesn't reach it)? */
 const place=(r,day)=>!r.from||day<r.from?'old':r.left.some(l=>l.day===day)?'out':'in';
 /* What earlier estimates made of a day: 'in' and any reasons it was left out. Empty when none used it. */
 function earlier(D,day,today){
  const seen=new Set();
  for(let i=1;i<=FitBurn.RULES.longest;i++){const at=addDays(day,i);if(at>today)break;const r=asOf(D,at),p=place(r,day);if(r.ready&&p!=='old')seen.add(p==='in'?'in':r.left.find(l=>l.day===day).why)}
  return seen;
 }

 /* What is still needed, in one line. */
 function missing(r){
  const left=Math.max(0,r.need.lastWeek-r.lastWeek);
  if(r.why==='none')return 'Log your food and weigh in for '+r.need.days+' days, and this shows what you really burn.';
  if(r.settling)return 'You just started a new phase. Its first '+FitBurn.RULES.settle+' days don’t count, because water shifts then. Counting starts '+shortDate(r.from)+'.';
  if(r.why==='days')return r.days+' of '+r.need.days+' days so far.';
  if(r.why==='food')return r.counted+' of '+r.need.food+' food days so far. A day counts when you log at least two meals.';
  if(r.why==='unlikely')return 'Your log and your scale don’t fit together yet. Check for missing food or a wrong weigh-in.';
  return left?'Weigh in '+plural(left,'more time')+' this week.':r.weighIns<r.need.weighIns?r.weighIns+' of '+r.need.weighIns+' weigh-ins so far.':'There were too few weigh-ins early on. Keep weighing in and this fills in on its own.';
 }
 /* The phase's normal target, never a maintenance day's. Read only. */
 function target(){
  const ph=currentPhase(),t=phaseTargets(ph),kcal=t.kcal??macroKcal(t.proteinMin,t.carbs,t.fat),sum=macroKcal(t.proteinMin,t.carbs,t.fat);
  return {kcal,text:kcal==null?'Not set':say(kcal)+(t.kcalHigh?'–'+say(t.kcalHigh):''),review:t.kcal!=null&&sum!=null&&t.kcal!==sum};
 }
 const targetRow=t=>'<div class="kv"><span>Your target</span><b>'+esc(t.text)+'</b></div>'+(t.review?'<p class="muted small">Your calories and macros don’t add up. Review your targets in More.</p>':'');
 const CYCLE='If your weight follows a monthly cycle, trust this more after 35 days.';

 function card(){
  if(!active())return '';
  const open=(say='See how we got this')=>'<button class="btn soft big mt" data-act="burnOpen">'+say+'</button>',wrap=body=>'<section class="card glass burn-card" data-card="burn" data-title="Your daily burn"><h2>Your daily burn</h2>'+body+'</section>';
  if(loading())return wrap('<p>Your log is still loading. This fills in after your first full sync.</p>');
  const {now,last}=FitBurn.latest(rows(),todayStr());
  if(!now.ready){
   const part=now.why==='days'&&!now.settling?now.days/now.need.days:now.why==='food'?now.counted/now.need.food:null;
   return wrap('<p>'+esc(missing(now))+'</p>'+(part==null?'':'<div class="bar" aria-hidden="true"><i style="width:'+Math.round(100*Math.min(1,part))+'%"></i></div>')+
    (last?'<p class="muted small">Last estimate: about '+say(last.burn)+' calories a day, on '+shortDate(last.day)+'.</p>':'')+(now.why==='scale'&&now.lastWeek<now.need.lastWeek?'<button class="btn big mt" data-act="goWeighin">Weigh in</button>':'')+(now.why==='none'?'':open('See your days so far')));
  }
  return wrap('<p class="burn-big">'+say(now.burn)+' <small>calories a day</small></p><p>Likely between '+say(now.low)+' and '+say(now.high)+'.</p>'+
   (now.early?'<p class="muted small">Early. '+now.days+' days so far, and it steadies at '+FitBurn.RULES.steady+'.</p>':'')+(now.agrees?'':'<p class="muted small">The by-hand check doesn’t agree yet. Give it another week.</p>')+targetRow(target())+
   '<p class="muted small">This is only an estimate. It never changes your targets.</p>'+open());
 }

 /* The card's own answer, for Ask the Coach (switch: coachInsight): the same rows, rules and words. Read only, and null when Daily burn is off. */
 function answer(){
  if(!active())return null;
  if(loading())return {loading:true,now:null,last:null,reason:'Your log is still loading. This fills in after your first full sync.',history:[]};
  const D=rows(),today=todayStr(),{now,last}=FitBurn.latest(D,today),then=addDays(today,-28),old=FitBurn.estimate(D,then);
  return {loading:false,now,last,reason:now.ready?'':missing(now),history:old.ready?[{day:then,burn:old.burn}]:[]};
 }

 /* ---- the charts ---- */
 const W=340,H=150,L=40,R=8,TOP=10,LOW=22;
 function frame(from,today,lo,hi,steps){
  const span=Math.max(1,daysBetween(from,today)),X=d=>+(L+daysBetween(from,d)/span*(W-L-R)).toFixed(1),Y=v=>+(TOP+(hi-Math.max(lo,Math.min(hi,v)))/(hi-lo||1)*(H-TOP-LOW)).toFixed(1);
  let s='';for(const v of steps)s+='<line x1="'+L+'" x2="'+(W-R)+'" y1="'+Y(v)+'" y2="'+Y(v)+'" class="burn-grid"/><text x="'+(L-6)+'" y="'+(Y(v)+4)+'" text-anchor="end">'+say(v)+'</text>';
  for(const [i,a] of [[0,'start'],[.5,'middle'],[1,'end']]){const d=addDays(from,Math.round(span*i));s+='<text x="'+X(d)+'" y="'+(H-5)+'" text-anchor="'+a+'">'+shortDate(d)+'</text>'}
  return {X,Y,base:s};
 }
 const svg=(name,label,inner)=>'<svg viewBox="0 0 '+W+' '+H+'" class="burn-chart" data-burn="'+name+'" role="img" aria-label="'+esc(label)+'">'+inner+'</svg>';
 const steps=(lo,hi,by)=>{const out=[];for(let v=Math.ceil(lo/by)*by;v<=hi;v+=by)out.push(v);return out};
 function burnChart(D,line,from,today,t){
  if(!line.length)return '';
  const v=line.flatMap(p=>[p.low,p.high]).concat(t.kcal??[]).sort((a,b)=>a-b),lo=Math.floor(Math.min(...v)/100)*100,hi=Math.ceil(Math.max(...v)/100)*100,by=hi-lo>1200?500:hi-lo>500?200:100,{X,Y,base}=frame(from,today,lo,hi,steps(lo,hi,by));
  const runs=[];for(const p of line){const r=runs.at(-1);if(r&&daysBetween(r.at(-1).day,p.day)===1)r.push(p);else runs.push([p])}
  let s=base,settling=false;
  // The first days of a phase that don't count, shaded.
  D.phases.forEach((p,i)=>{const was=D.phases[i-1]?.kcal,end=addDays(p.start,FitBurn.RULES.settle);if(p.start>today||end<=from||was==null||p.kcal==null||Math.abs(p.kcal-was)<FitBurn.RULES.bigChange)return;const a=X(p.start<from?from:p.start),b=X(end>today?today:end);settling=true;s+='<rect class="burn-settle" x="'+a+'" y="'+TOP+'" width="'+Math.max(2,b-a).toFixed(1)+'" height="'+(H-LOW-TOP)+'"/>'});
  for(const p of phaseRows().filter(p=>p.startDate>from&&p.startDate<=today))s+='<line x1="'+X(p.startDate)+'" x2="'+X(p.startDate)+'" y1="'+TOP+'" y2="'+(H-LOW)+'" class="burn-mark"/><text x="'+(X(p.startDate)+(X(p.startDate)>W-90?-4:4))+'" y="'+(TOP+9)+'" text-anchor="'+(X(p.startDate)>W-90?'end':'start')+'">'+esc(PHASE_NAME[p.phase]||p.phase)+'</text>';
  if(D.start>from&&D.start<=today)s+='<line x1="'+X(D.start)+'" x2="'+X(D.start)+'" y1="'+TOP+'" y2="'+(H-LOW)+'" class="burn-mark fresh"/><text x="'+(X(D.start)+(X(D.start)>W-90?-4:4))+'" y="'+(TOP+22)+'" text-anchor="'+(X(D.start)>W-90?'end':'start')+'">Fresh start</text>';
  for(const r of runs){const at=k=>r.map(p=>X(p.day)+' '+Y(p[k]));s+=r.length>1?'<path class="burn-range" d="M'+at('high').join('L')+'L'+at('low').reverse().join('L')+'Z"/><path class="burn-line" d="M'+at('burn').join('L')+'"/>':'<circle class="burn-dot" cx="'+X(r[0].day)+'" cy="'+Y(r[0].burn)+'" r="4"/>'}
  if(t.kcal!=null)s+='<line x1="'+L+'" x2="'+(W-R)+'" y1="'+Y(t.kcal)+'" y2="'+Y(t.kcal)+'" class="burn-target"/>';
  const a=line[0],z=line.at(-1);
  return svg('burn','Estimated daily burn, from '+say(a.burn)+' on '+shortDate(a.day)+' to '+say(z.burn)+' on '+shortDate(z.day)+'.'+(t.kcal==null?'':' Your target is '+t.text+'.'),s)+
   '<p class="burn-key muted small"><span><i class="k-line"></i>Estimate</span><span><i class="k-range"></i>Likely range</span>'+(t.kcal==null?'':'<span><i class="k-target"></i>Your target now</span>')+(settling?'<span><i class="k-settle"></i>New phase, not counted</span>':'')+'</p>';
 }
 function foodChart(D,r,from,today){
  const list=D.food.filter(f=>f.day>=from&&f.day<today&&f.kcal>0);if(!list.length)return '<p class="muted">No food logged in this stretch.</p>';
  const sorted=list.map(f=>f.kcal).sort((a,b)=>a-b),top=Math.max(1000,Math.min(sorted.at(-1),sorted[sorted.length>>1]*2)),hi=Math.ceil(top/500)*500,{X,Y,base}=frame(from,today,0,hi,steps(0,hi,hi>3000?1500:1000)),w=Math.max(1.4,(W-L-R)/Math.max(1,daysBetween(from,today))*.7);
  const spot=new Map(list.map(f=>[f.day,place(r,f.day)])),n=k=>list.filter(f=>spot.get(f.day)===k).length,old=n('old');
  return svg('food','Calories logged on '+plural(list.length,'day')+'. In today’s estimate, '+plural(n('in'),'day counts','days count')+' and '+n('out')+' left out.'+(old?' It doesn’t use the other '+old+'.':''),base+list.map(f=>'<rect x="'+X(f.day)+'" y="'+Y(f.kcal)+'" width="'+w.toFixed(1)+'" height="'+(H-LOW-Y(f.kcal)).toFixed(1)+'" class="burn-'+spot.get(f.day)+(f.day===picked?' on':'')+'"/>').join(''))+
   '<p class="burn-key muted small"><span><i class="k-in"></i>Counts</span><span><i class="k-out"></i>Left out</span>'+(old?'<span><i class="k-old"></i>Not in today’s estimate</span>':'')+'</p>';
 }
 function scaleChart(D,r,past,from,today){
  const list=D.weighIns.filter(w=>w.day>=from&&w.day<=today);if(!list.length)return '<p class="muted">No weigh-ins in this stretch.</p>';
  // Today's estimate decides for its own days. For older ones, the estimates of the time do.
  const odd=new Set([...r.odd,...past.flatMap(w=>w.r.odd.filter(d=>!r.from||d<r.from))].filter(d=>d>=from).sort()),v=list.filter(w=>!odd.has(w.day)).map(w=>w.lb),lo=Math.floor(Math.min(...v)-.5),hi=Math.ceil(Math.max(...v)+.5),by=hi-lo>12?5:hi-lo>5?2:1,{X,Y,base}=frame(from,today,lo,hi,steps(lo,hi,by));
  return svg('scale',plural(list.length,'weigh-in')+(odd.size?', '+odd.size+' left out':'')+(r.ready?'. The trend goes from '+r.startLb+' to '+r.endLb+' pounds.':'.'),base+list.map(w=>odd.has(w.day)?'<circle cx="'+X(w.day)+'" cy="'+Y(w.lb)+'" r="4" class="burn-odd"/>':'<circle cx="'+X(w.day)+'" cy="'+Y(w.lb)+'" r="2.6" class="burn-dot"/>').join('')+
   (r.ready?'<line x1="'+X(r.from<from?from:r.from)+'" y1="'+Y(r.startLb)+'" x2="'+X(today)+'" y2="'+Y(r.endLb)+'" class="burn-line"/>':''))+
   (odd.size?'<p class="muted small">Left out, because '+(odd.size===1?'it is':'they are')+' more than 5 lb from the ones around '+(odd.size===1?'it':'them')+': '+[...odd].map(shortDate).join(', ')+'. Nothing was deleted.</p>':'');
 }
 /* The same three charts in words and numbers, a week at a time. */
 function table(D,line,past){
  const by=new Map(line.map(p=>[p.day,p.burn])),body=[];
  for(const {end,r} of past){
   const a=addDays(end,-7),f=D.food.filter(x=>x.day>=a&&x.day<end&&x.kcal>0&&place(r,x.day)==='in'),w=D.weighIns.filter(x=>x.day>a&&x.day<=end&&!r.odd.includes(x.day)),avg=(l,k)=>l.reduce((s,x)=>s+x[k],0)/l.length;
   if(f.length||w.length)body.push('<tr><th scope="row">'+shortDate(end)+'</th><td>'+(by.has(end)?say(by.get(end)):'–')+'</td><td>'+(f.length?say(avg(f,'kcal')):'–')+'</td><td>'+(w.length?avg(w,'lb').toFixed(1):'–')+'</td></tr>');
  }
  return body.length?'<details class="burn-words"><summary>See the numbers by week</summary><table><thead><tr><th scope="col">Week to</th><th scope="col">Burn</th><th scope="col">Eaten a day</th><th scope="col">Weight</th></tr></thead><tbody>'+body.join('')+'</tbody></table><p class="muted small">Only days and weigh-ins that counted that week.</p></details>':'';
 }
 function how(r){
  if(!r.ready)return '<p>'+esc(missing(r))+'</p>';
  const gap=ten(r.burn-r.eaten),lb=n=>n.toFixed(1);
  return '<p>'+shortDate(r.from)+' to '+shortDate(addDays(todayStr(),-1))+': you logged '+say(r.eaten)+' calories a day, on '+plural(r.counted,'day')+' that '+(r.counted===1?'counts':'count')+'. Your weight trend went from '+lb(r.startLb)+' to '+lb(r.endLb)+' lb, so '+
   (gap===0?'you ate about what you burned.':'your body '+(gap>0?'used about '+say(gap)+' more':'kept about '+say(-gap))+' calories a day '+(gap>0?'than you ate.':'of what you ate.'))+'</p>'+
   '<p>By hand, first week against last week: '+say(r.byHand)+'.</p>'+(r.agrees?'':'<div class="flag slow">These don’t agree yet. Give it another week.</div>')+
   '<p class="muted small">One pound is counted as 3,500 calories, which is an approximation. If you always log a little low, this reads low by the same amount, so it still fits your log.</p>';
 }
 /* One day, and what can be said about it. */
 function dayBox(D,r,today){
  if(!picked)return '';
  if(picked>=today)return '<p class="muted">Today doesn’t count until it’s over.</p>';
  const f=D.food.find(x=>x.day===picked),mark=marks(S('burn_marks'))[picked],b=(m,t)=>'<button class="btn soft" data-act="burnMark" data-day="'+picked+'" data-mark="'+m+'"'+(TrackerStore.locked()?' disabled':'')+'>'+t+'</button>';
  if(!f)return '<p class="muted">'+longDate(picked)+': nothing logged, so no estimate uses it.</p>';
  const spot=place(r,picked),why=r.left.find(l=>l.day===picked)?.why,seen=spot==='old'?earlier(D,picked,today):new Set([why||'in']),reasons=[...seen].filter(x=>x!=='in'),reach=picked>=addDays(today,-KEEP);
  const says=spot==='out'?WHY[why]+', so it’s left out.':spot==='in'?mark==='full'?'You said that was all you ate, so it counts.':'This day counts.':
   (mark==='full'?'You said that was all you ate. ':'')+(D.start&&picked<D.start?'It’s before your fresh start, so today’s estimate doesn’t use it.':r.settling?'A new phase just started, so today’s estimate doesn’t use it.':r.from?'Today’s estimate starts '+shortDate(r.from)+', so it doesn’t use this day.':'There is no estimate today.')+
   (!seen.size?'':!reasons.length?' Earlier estimates counted it.':seen.has('in')?' Some earlier estimates counted it and some left it out.':' Earlier estimates left it out: '+reasons.map(x=>WHY[x].toLowerCase()).join(', ')+'.');
  const waiting=f.waiting&&f.kcal>0?' Booked food you haven’t confirmed isn’t included.':'';
  return '<div class="burn-day"><p><b>'+longDate(picked)+'</b><br>'+(f.kcal>0?say(f.kcal)+' calories, '+plural(f.meals,'meal')+'. ':'')+says+waiting+(reach?'':' It’s too old to change here.')+'</p><div class="row wrap">'+
   (!reach?'':mark?b('','Undo'):(reasons.length&&f.kcal>0?b('full','That was all I ate'):'')+(seen.has('in')?b('short','I didn’t finish logging'):''))+'</div></div>';
 }
 function body(){
  if(loading())return '<p>Your log is still loading. This fills in after your first full sync.</p>';
  const today=todayStr(),D=rows(),r=FitBurn.estimate(D,today),line=FitBurn.history(D,today,DAYS[weeks]),t=target(),firsts=[D.food[0]?.day,D.weighIns[0]?.day].filter(Boolean).sort(),from=[addDays(today,-DAYS[weeks]),firsts[0]||addDays(today,-7),''].sort().at(-1);
  const past=[];for(let end=today;end>from&&past.length<26;end=addDays(end,-7))past.push({end,r:end===today?r:asOf(D,end)});
  const busy=TrackerStore.locked()?' disabled':'',blank=r.days?r.days-r.counted-r.left.length:0;
  return '<div class="burn-sheet"><section>'+(r.ready?'<p class="burn-big">'+say(r.burn)+' <small>calories a day</small></p><p>Likely between '+say(r.low)+' and '+say(r.high)+'.'+(r.early?' Early: '+r.days+' days so far.':'')+'</p>':'<p>'+esc(missing(r))+'</p>')+(r.days<35?'<p class="muted small">'+CYCLE+'</p>':'')+targetRow(t)+'</section>'+
   '<div class="burn-tabs" role="group" aria-label="How far back">'+Object.keys(DAYS).map(n=>'<button class="chip'+(+n===weeks?' on':'')+'" data-act="burnWeeks" data-weeks="'+n+'" aria-pressed="'+(+n===weeks)+'">'+n+' weeks</button>').join('')+'</div>'+
   (line.length?'<section><h4>Your burn over time</h4>'+burnChart(D,line,from,today,t)+'<p class="muted small">Worked out again from your log each time, so fixing an old day fixes the line.</p></section>':'')+
   '<section><h4>How we got this</h4>'+how(r)+'</section>'+
   '<section><h4>Food you logged</h4>'+foodChart(D,r,from,today)+
    (r.left.length?'<p>'+plural(r.left.length,'day')+' left out of today’s estimate:</p><ul class="burn-left">'+r.left.map(l=>'<li><button class="btn soft" data-act="burnPick" data-day="'+l.day+'" aria-pressed="'+(l.day===picked)+'">'+shortDate(l.day)+'<small>'+WHY[l.why]+'</small></button></li>').join('')+'</ul>':'')+
    (blank>0?'<p class="muted small">'+plural(blank,'day')+' with nothing logged '+(blank===1?'is':'are')+' left out too. A day left out is treated like your average day, never as a low one.</p>':'')+
    '<label class="f" for="burnDay">Check or change a day</label><input class="in" type="date" id="burnDay" data-act-change="burnDay" max="'+addDays(today,-1)+'" value="'+esc(picked)+'"><div id="burnDayBox" aria-live="polite">'+dayBox(D,r,today)+'</div></section>'+
   '<section><h4>Weigh-ins</h4>'+scaleChart(D,r,past,from,today)+'</section>'+table(D,line,past)+
   '<section><h4>Start fresh</h4><p class="muted small">Had a real change in routine, like a new job or far fewer steps? Count only from that day on. Nothing is deleted.</p>'+
    (D.start?'<p><b>Counting from '+longDate(D.start)+'.</b></p><button class="btn soft big" data-act="burnClear"'+busy+'>Use all my days again</button>':'')+
    '<label class="f" for="burnStart">Count from</label><input class="in" type="date" id="burnStart" max="'+today+'" value="'+esc(D.start||'')+'"><button class="btn soft big mt" data-act="burnFresh"'+busy+'>Start fresh from this day</button></section>'+
   '<p class="muted small">This only shows an estimate. It never changes your targets.</p></div>';
 }

 const showing=()=>sheet&&sheet.isConnected&&SHEETSTACK.includes(sheet);
 function open(){if(!active()||showing())return;picked='';weeks=12;owner=person();sheet=openSheet('Daily burn',body())}
 /* Called after every redraw. The screen follows new data, and closes if the person, Sheet or permission changed. */
 function refresh(){
  if(!showing()){sheet=null;return}
  if(!active()||owner!==person()){while(showing())closeSheet();sheet=null;return}
  const box=$('.sheet-body',sheet);if(box.contains(document.activeElement)&&document.activeElement.matches('input'))return;
  draw();
 }
 function draw(){
  const box=$('.sheet-body',sheet),pane=$('.sheet',sheet),y=pane.scrollTop,a=box.contains(document.activeElement)?document.activeElement:null,words=$('.burn-words',box)?.open,typed=$('#burnStart',box);
  const same=a&&(a.id?'#'+a.id:a.dataset.act?'[data-act='+a.dataset.act+']'+(a.dataset.day?'[data-day="'+a.dataset.day+'"]':'')+(a.dataset.weeks?'[data-weeks="'+a.dataset.weeks+'"]':''):'');
  const wanted=typed&&typed.value!==typed.defaultValue?typed.value:null;
  box.innerHTML=body();if(wanted!=null&&$('#burnStart',box))$('#burnStart',box).value=wanted;if(words)$('.burn-words',box)?.setAttribute('open','');addTodayBtns(sheet);
  if(a)(same&&$(same,box)||$('#burnDay',box)||pane).focus({preventScroll:true});pane.scrollTop=y;
 }
 /* Ties one tap to the account, Sheet and screen it was made on. A late answer or a Retry from any other one, or after a newer tap, saves nothing. */
 const bind=()=>{const who=owner,at=sheet,id=++turn;return ()=>active()&&showing()&&sheet===at&&owner===who&&person()===who&&turn===id};
 /* Both saves go through the app's own settings path, so they queue offline and upload later like any other setting. */
 function save(values,message,mine=bind()){
  if(!mine()){refresh();showBanner(STALE,null,true);return}
  // Checked again here, because the app's Retry button runs this later.
  tapAuth();run('Saving…',()=>{if(!mine())return {status:'ok',message:STALE};CT.updatesettings(values());return {status:'ok',message}},()=>mine()&&draw(),{verifyWrites:true});
 }
 const real=d=>{const n=normDate(d);return /^\d{4}-\d{2}-\d{2}$/.test(n)&&!Number.isNaN(Date.parse(n+'T12:00:00Z'))?n:''};
 const acts={
  burnOpen:open,
  burnWeeks:el=>{if(showing()&&DAYS[el.dataset.weeks]){weeks=+el.dataset.weeks;draw()}},
  burnPick:el=>{if(!showing())return;picked=picked===el.dataset.day?'':real(el.dataset.day);draw();if(picked)$('#burnDayBox',sheet)?.scrollIntoView({block:'nearest'})},
  burnMark:el=>{
   const day=real(el.dataset.day),today=todayStr();if(!showing()||!day||day>=today||day<addDays(today,-KEEP))return;
   const mark=el.dataset.mark;   // read again at each try, so a Retry can't undo another mark
   save(()=>{const m=marks(S('burn_marks'));if(/^(full|short)$/.test(mark))m[day]=mark;else delete m[day];return {burn_marks:marksText(m,addDays(today,-KEEP))}},'Saved ✓');
  },
  burnFresh:async()=>{
   const day=real($('#burnStart',sheet)?.value);if(!showing())return;
   if(!day||day>todayStr()){showBanner('Pick today or an earlier day.',null,true);return}
   const mine=bind();
   if(!(await confirmBox('Start fresh?','Days before '+longDate(day)+' won’t count toward your burn. Nothing is deleted, and you can undo this. It needs '+FitBurn.RULES.shortest+' days from there for a new estimate.','Start fresh')))return;
   save(()=>({burn_start:day}),'Counting from '+shortDate(day)+' ✓',mine);
  },
  burnClear:()=>{if(showing())save(()=>({burn_start:''}),'Using all your days ✓')}
 };
 const changes={burnDay:el=>{if(showing()){picked=real(el.value);draw()}}};
 return Object.freeze({active,answer,card,refresh,acts,changes,marks,marksText,missing});
})();

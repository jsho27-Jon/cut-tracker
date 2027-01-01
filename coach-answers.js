/* Ask the Coach: works out the answers (switch: coachQuestions).
   Pure functions. In: a topic and the person's own data. Out: plain pieces of text. No AI, storage, network, clock or page.
   Nothing here changes a program or a target. */
window.CoachAnswers=(()=>{
 'use strict';
 const FACTS=window.CoachFacts,DAY=864e5,KG=.45359237;
 const time=d=>Date.parse(d+'T00:00:00Z'),shift=(d,n)=>new Date(time(d)+n*DAY).toISOString().slice(0,10),gap=(a,b)=>Math.round((time(b)-time(a))/DAY);
 const weekday=d=>new Date(d+'T00:00:00Z').getUTCDay(),monday=d=>shift(d,-(weekday(d)+6)%7);
 const sum=a=>a.reduce((n,x)=>n+x,0),mean=a=>a.length?sum(a)/a.length:null,has=n=>typeof n==='number'&&Number.isFinite(n);
 const whole=n=>Math.round(n).toLocaleString('en-US'),one=n=>String(+n.toFixed(1)),many=(n,w,ws=w+'s')=>n+' '+(n===1?w:ws);
 const list=a=>a.length<2?a.join(''):a.slice(0,-1).join(', ')+' and '+a.at(-1);
 const between=([a,b])=>a===b?String(a):a+' to '+b;
 const gets=m=>/^(Chest|Back)$/.test(m)?m+' gets':m+' get',need=m=>'How many sets '+(/^(Chest|Back)$/.test(m)?'does ':'do ')+m.toLowerCase()+' need?';
 const none=(as,head,...points)=>({as,head,points,empty:true});

 /* ---------- which days ---------- */
 /* slots: days | since:'week'|'month' | day:'today'|'yesterday'. open: today counts too. */
 function period(q,today,usual,open=false){
  const last=open?today:shift(today,-1);
  if(q.day==='today')return {from:today,to:today,days:1,label:'today so far'};
  if(q.day==='yesterday')return {from:shift(today,-1),to:shift(today,-1),days:1,label:'yesterday'};
  if(q.since){
   const from=q.since==='week'?monday(today):today.slice(0,8)+'01';
   return {from,to:last,days:Math.max(0,gap(from,last)+1),label:'this '+q.since+' so far'};
  }
  const days=q.days||usual;return {from:shift(last,1-days),to:last,days,label:days===1?'the last day':'the last '+days+' days',assumed:!q.days&&!q.since};
 }
 const inside=(rows,p,only)=>rows.filter(r=>r.day>=p.from&&r.day<=p.to&&(!only||[0,6].includes(weekday(r.day))===(only==='weekend')));

 /* ---------- weight ---------- */
 function week(D,end){const a=D.weighIns.filter(w=>w.date>shift(end,-7)&&w.date<=end).map(w=>w.weight);return a.length>1?mean(a):null}
 /* Pounds a week, down is minus. Compares 7-day averages, never two single days. */
 function rate(D,back=0,span=28){const end=shift(D.today,-back),b=week(D,end),a=week(D,shift(end,-span));return a==null||b==null?null:(b-a)/(span/7)}
 function weightPace(q,D,say){
  const as='Your weight trend',now=week(D,D.today),r=rate(D),before=rate(D,28),short=rate(D,0,14);
  if(now==null)return none(as,'Not enough recent weigh-ins','Weigh in at least twice in the same week. This compares weekly averages, because single days jump around.');
  const pace=r??short,span=r==null?'two weeks':'four weeks';
  if(pace==null)return none(as,'One more week or two','You averaged '+one(now)+' lb over the last 7 days. There is no earlier week to compare it with yet.');
  const words=x=>Math.abs(x)<.1?'holding steady':(x<0?'losing ':'gaining ')+one(Math.abs(x))+' lb a week';
  const out={as,head:words(pace)[0].toUpperCase()+words(pace).slice(1),sub:'7-day average: '+one(now)+' lb ('+one(now*KG)+' kg)',rows:[{name:'Last '+span,value:words(pace)}],points:[]};
  if(r!=null&&before!=null){
   out.rows.push({name:'The four weeks before',value:words(before)});
   if(r<-.1&&before<-.1)out.points.push(Math.abs(r-before)<.15?'About the same pace as the month before.':r<before?'Yes, you are losing faster than the month before.':'No, you are losing slower than the month before.');
  }
  const [lo,hi]=(D.body?.goal||[]).map(Number),range=has(lo)&&has(hi)&&lo>0&&hi>0?[Math.min(lo,hi),Math.max(lo,hi)]:null;
  if(range){
   const target=now>range[1]?range[1]:now<range[0]?range[0]:null,name=(range[0]===range[1]?'goal of ':'goal range of ')+between(range.map(one))+' lb';
   if(target==null)out.points.push(range[0]===range[1]?'You are at your '+name+'.':'You are inside your '+name+'.');
   else{
    const weeks=(target-now)/pace;
    out.points.push(weeks>0&&weeks<=104?'At this pace you reach your '+name+' around '+say(shift(D.today,Math.ceil(weeks*7)))+'. That is an estimate, and pace usually slows.':'At this pace you are not moving toward your '+name+'.');
   }
  }
  if(pace<-now*.01)out.points.push('That is more than 1% of your body weight a week. That fast, you can lose strength and muscle too. If you did not plan it, eat a little more or talk with your doctor.');
  out.next=['What was my average weight over the last 30 days?','What are my average calories over the last 30 days?'];return out;
 }

 /* ---------- food ---------- */
 const NUTRIENT={kcal:['calories',' calories'],protein:['protein',' g protein'],carbs:['carbs',' g carbs'],fat:['fat',' g fat'],fiber:['fiber',' g fiber']};
 // Keep the existing under-half-target rule for every nutrient. Today is explicitly partial.
 const unfinished=(d,D)=>d.day!==D.today&&has(d.kcal)&&d.kcal<.5*(D.food.targets[d.day]?.kcal||1600);
 const finishedFood=(d,D)=>has(d.kcal)&&!unfinished(d,D);
 const thinNote=n=>many(n,'day looks','days look')+' unfinished (under half your calories).';
 const noPeriod=(q,as)=>none(as,'No finished days this '+q.since+' yet');
 function foodAverage(q,D,say){
  const k=NUTRIENT[q.nutrient]?q.nutrient:'kcal',p=period(q,D.today,q.only?60:7),only=q.only,[name,unit]=NUTRIENT[k];
  const as='Average '+name+', '+p.label+(only?', '+only+'s only':''),rows=inside(D.food.days,p,only).filter(d=>has(d[k])),span=p.days===1?say(p.from):say(p.from)+' to '+say(p.to);
  if(!p.days)return noPeriod(q,as);
  if(!rows.length)return none(as,'No food logged from '+span);
  const thin=rows.filter(d=>unfinished(d,D));
  if(thin.length===rows.length&&q.day!=='yesterday')return none(as,'No finished days to average',thinNote(thin.length));
  const avg=mean(rows.map(d=>d[k])),of=only?Array.from({length:p.days},(_,i)=>({day:shift(p.from,i)})).filter(d=>inside([d],p,only).length).length:p.days;
  const out={as,head:whole(avg)+unit+(p.days===1?'':' a day'),sub:span+' · '+rows.length+' of '+of+(of===1?' day':' days')+' logged',rows:[],points:[]};
  const goal=rows.map(d=>D.food.targets[d.day]?.[k]).filter(has);
  if(goal.length===rows.length&&k!=='fiber'){const g=mean(goal),diff=avg-g;out.rows.push({name:k==='protein'?'Your minimum':'Your target',value:whole(g)+(k==='kcal'?'':' g')},{name:'Difference',value:Math.abs(diff)<.5?'right on it':whole(Math.abs(diff))+(k==='kcal'?'':' g')+(diff>0?' over':' under')})}
  // A day under half the target is usually a day with meals missing from the log.
  if(thin.length)out.points.push(thinNote(thin.length)+(thin.length<rows.length?' Without '+(thin.length===1?'it':'them')+' the average is '+whole(mean(rows.filter(d=>!thin.includes(d)).map(d=>d[k])))+(k==='kcal'?'.':' g.') : ''));
  if(p.to<D.today&&!q.day)out.points.push('Today is left out because it is not finished.');
  if(rows.length<of*.6)out.points.push('Many days have no food logged, so read this as a rough number.');
  out.next=[k==='kcal'?'Did I hit my protein this week?':'What are my average calories over the last 30 days?',only?'What are my average calories over the last 30 days?':'What are my average calories on weekends over the last 60 days?'];
  if(D.can.training)out.next.push('Do my calories correlate to my volume?');return out;
 }
 function proteinHit(q,D,say){
  const p=period(q,D.today,7),as='Protein, '+p.label,logged=inside(D.food.days,p,q.only).map(d=>({...d,goal:D.food.targets[d.day]?.protein})).filter(d=>has(d.protein)&&has(d.goal));
  if(!p.days)return noPeriod(q,as);
  if(!logged.length)return none(as,'No food logged with a protein target from '+say(p.from)+' to '+say(p.to));
  const thin=logged.filter(d=>unfinished(d,D)),rows=logged.filter(d=>!unfinished(d,D));
  if(!rows.length)return none(as,'No finished days to count',thinNote(thin.length));
  const hit=rows.filter(d=>d.protein>=d.goal-.5),miss=rows.filter(d=>!hit.includes(d)),out={as,head:hit.length+' of '+many(rows.length,thin.length?'finished day':'logged day'),sub:hit.length===rows.length?'You hit your protein every '+(thin.length?'finished':'logged')+' day.':'You reached your minimum on '+(hit.length?many(hit.length,'day'):'no days')+'.',
   rows:[{name:'Average',value:whole(mean(rows.map(d=>d.protein)))+' g'},{name:'Minimum',value:whole(mean(rows.map(d=>d.goal)))+' g'}],points:[]};
  if(miss.length)out.points.push('On the other '+(miss.length===1?'day':'days')+' you were '+whole(mean(miss.map(d=>d.goal-d.protein)))+' g short'+(miss.length===1?'.':' on average.'));
  if(thin.length)out.points.push(thinNote(thin.length));
  const of=q.only?Array.from({length:p.days},(_,i)=>({day:shift(p.from,i)})).filter(d=>inside([d],p,q.only).length).length:p.days;
  if(logged.length<of)out.points.push(many(of-logged.length,'day has','days have')+' no food logged.');
  out.next=['What are easy ways to get more protein?'];return out;
 }
 function proteinIdeas(q,D){
  const own=(D.food?.foods||[]).filter(f=>f.protein>=15&&f.kcal>0&&f.protein*4>=f.kcal*.35).slice(0,4),out={as:'Easy ways to get more protein',head:'More protein, little work',groups:[],points:[...FACTS.SWAPS]};
  const left=D.food?.left;
  if(left&&left.protein>=5)out.sub='You have '+whole(left.protein)+' g to go today'+(left.kcal>0?', with '+whole(left.kcal)+' calories left.':'.');
  if(own.length)out.groups.push({title:'Foods you already log',rows:own.map(f=>({name:f.name+(f.serving?', '+f.serving:''),value:whole(f.protein)+' g · '+whole(f.kcal)+' cal'}))});
  for(const [title,rows] of FACTS.PROTEIN)out.groups.push({title,rows:rows.map(([name,g,kcal])=>({name,value:'about '+g+' g · '+kcal+' cal'}))});
  out.foot='Typical values. Check your label, and skip anything you can’t eat. If a doctor limits your protein, follow that.';
  if(D.can.food)out.next=['Did I hit my protein this week?'];return out;
 }

 /* ---------- training: the parts the answers share ---------- */
 const mine=T=>T.sessions.filter(s=>s.mine);
 /* Lifts that are in the plan now and were done in the last four weeks. Status comes from the app's own plateau rule. */
 function current(D){const T=D.training,plan=new Map(T.plan.filter(e=>!e.speed).map(e=>[e.id,e]));return T.lifts.filter(l=>plan.has(l.id)&&l.pts.at(-1)?.day>shift(D.today,-28)).map(l=>({...l,name:plan.get(l.id).name,ex:plan.get(l.id),muscle:plan.get(l.id).m[0]}))}
 const judged=ls=>ls.filter(l=>l.status==='Plateau'||l.status==='Progressing'),stuck=ls=>ls.filter(l=>l.status==='Plateau');
 const falling=l=>has(l.prior)&&l.recent<l.prior*.97;
 /* The person's own check-ins from the last four weeks: reps left, and "still sore" or "too much". */
 function recovery(D,ex,muscle){
  const from=shift(D.today,-28),left=[];let asked=0,bad=0;
  for(const s of mine(D.training)){
   if(s.easy||s.day<=from)continue;
   const a=ex?[s.answers?.[ex]]:Object.values(s.answers||{}),c=muscle?[s.checkin?.[muscle]]:Object.values(s.checkin||{});
   for(const x of a)if(Array.isArray(x)&&x.length===4){left.push(x[0]);asked++;if(x[2]===2||x[3]===2)bad++}
   if(!a.some(Array.isArray)||!ex)for(const v of c)if(v>=1&&v<=4){asked++;if(v===4)bad++}
  }
  return {asked,bad,left:left.length>1?mean(left.slice(-3)):null};
 }
 /* Sets where the muscle helps count too, before anyone is told to do more. Only the muscle's own sets count toward RP's upper limit. */
 const helping=(T,m)=>T.sets.help?.[m]||0,plenty=(T,m)=>helping(T,m)>0&&(T.sets.d[m]||0)+helping(T,m)>=FACTS.KRIEGER.week[0];
 const EASY='This is your easy week. These are the sets of your normal weeks.';
 const crowded=(T,m)=>{const t=T.sets.top?.[m];return t&&t.n>FACTS.KRIEGER.workout?t:null};
 const spread=t=>'Past about '+FACTS.KRIEGER.workout+' in one workout, extra sets add little. Move '+(t.n-FACTS.KRIEGER.workout)+' to another day';
 const cutting=D=>['cut','minicut'].includes(D.body?.phase)&&(rate(D)??rate(D,0,14)??0)<-.2;
 const managedAdvice=(T,low=false)=>T.modelName==='Power + Size'?'Power + Size sets this number for you. Follow the plan.':T.modelName==='Adaptive Automatic'?'The app adjusts your sets from your check-ins.':low?'Your plan adds sets by itself while you recover well.':'Your plan adjusts sets from your workouts and check-ins. Log every set and answer them.';
 /* One lift, one suggestion. The order matters: recovery, effort, too few sets, too many sets, cutting, too many at once, then something new. */
 function advise(l,D){
  const T=D.training,m=l.muscle,sets=T.sets.d[m]||0,range=FACTS.RANGES[m],r=recovery(D,l.id,m),auto=T.model;
  if(r.asked>1&&r.bad/r.asked>=.5)return {kind:'recover',text:'You said still sore or too much in '+r.bad+' of '+r.asked+' check-ins. '+(auto?managedAdvice(T):'Take one set off for two weeks before you push.')};
  if(r.left>=2)return {kind:'push',text:'You finish with about '+many(Math.round(r.left),'rep')+' left. Stop 1 rep short instead, before you change anything else.'};
  if(range&&sets<range[0][1]&&!plenty(T,m))return {kind:'push',text:gets(m)+' '+many(sets,'set')+' a week. Growth usually starts around '+between(range[0])+'. '+(auto?managedAdvice(T,true):'Add one set.')};
  if(range&&sets>=mean(range[1])&&!auto)return {kind:'less',text:gets(m)+' '+sets+' sets a week. Most people stop recovering around '+between(range[1])+'. Take 2 sets off.'};
  if(cutting(D)&&!falling(l))return {kind:'hold',text:'You are losing weight, so holding this lift is a good result. Keep the weight on the bar.'};
  if(auto&&((range&&sets>=mean(range[1]))||crowded(T,m)))return {kind:'hold',text:managedAdvice(T)};
  const t=!auto&&crowded(T,m);if(t)return {kind:'spread',text:t.day+' has '+t.n+' sets for '+m.toLowerCase()+'. '+spread(t)+', and do this lift while you are fresh.'};
  const swap=l.ex.alts?.[0];
  return {kind:'change',text:swap?'Swap it for '+swap+' after your next easy week, or change the rep range.':'Change the rep range after your next easy week, for example '+(l.ex.lo>=8?'6 to 10':'10 to 15')+' reps.'};
 }
 const best=(l,v)=>one(v)+(l.bw?' reps':' lb est. max');
 const needData='A lift needs at least four build workouts before it can be judged. Easy weeks don’t count.';
 function stalled(q,D){
  const as='Stalled lifts, and what to push',all=current(D),known=judged(all),s=stuck(known).sort((a,b)=>a.recent/a.prior-b.recent/b.prior);
  if(!known.length)return none(as,'Too early to tell',needData);
  const tips=new Map(s.map(l=>[l,advise(l,D)])),out={as,head:s.length?s.length+' of '+many(known.length,'lift')+(s.length===1?' is':' are')+' stalled':'Nothing is stalled',
   sub:s.length?'No better weight, reps or volume in the last three build workouts.':'All '+known.length+' lifts with enough data are still moving.',groups:[],points:[]};
  if(s.length)out.groups.push({title:'Stalled',rows:s.slice(0,6).map(l=>({name:l.name,value:best(l,l.recent),text:tips.get(l).text}))});
  const up=known.filter(l=>l.status==='Progressing').map(l=>[l,recovery(D,l.id,l.muscle)]).filter(([,r])=>r.left>=2&&!(r.asked>1&&r.bad/r.asked>=.5));
  const push=[...s.filter(l=>tips.get(l).kind==='push').map(l=>l.name),...up.map(([l])=>l.name)].slice(0,3);
  out.groups.push({title:'Push these harder',rows:push.map(name=>({name})),none:D.training.easy?'':'None right now. Your check-ins don’t show room to push.'});
  if(!push.length&&!mine(D.training).some(x=>Object.keys(x.answers||{}).length))out.groups.at(-1).none='I can’t tell yet. Log how many reps you had left, and I can say which lifts have room.';
  if(D.training.easy)out.points.push('This is your easy week. Don’t push anything until it is over.');
  if(s.length&&cutting(D))out.points.push('You are losing weight. Slower progress is normal, and holding a lift counts.');
  if(s.length>6)out.points.push('These are the six that dropped the most. '+many(s.length-6,'more is','more are')+' stalled too, so ask whether to change your workout.');
  const waiting=all.length-known.length;if(waiting)out.points.push(many(waiting,'more lift doesn’t','more lifts don’t')+' have enough workouts to judge yet.');
  if(s.some(l=>tips.get(l).kind==='recover'))out.points.push('Still sore is not the same as pain. If something hurts, stop that lift and have it looked at.');
  out.next=['Should I change my workout?',...(s[0]?[need(s[0].muscle)]:[])];if(D.can.food)out.next.push('Should I adjust my macros for performance?');return out;
 }
 function changeWorkout(q,D){
  const T=D.training,as='Should you change your workout?',known=judged(current(D)),s=stuck(known),recent=mine(T).filter(x=>x.day>shift(D.today,-28)).length,due=Math.max(1,T.perWeek)*4;
  const weeks=T.started?gap(T.started,D.today)/7:0,rec=recovery(D),out={as,rows:[],points:[]};
  if(weeks<4||known.length<3)return none(as,'Not yet. Give it more time',weeks<4?'You have been on '+T.program+' for '+many(Math.floor(weeks),'week')+'. Judge a program after at least four build weeks.':needData);
  out.rows.push({name:'Lifts still going up',value:known.length-s.length+' of '+known.length},{name:'Workouts, last 4 weeks',value:recent+' of about '+due},{name:'Time on this program',value:many(Math.floor(weeks),'week')});
  if(rec.asked>5)out.rows.push({name:'Still sore or too much',value:rec.bad+' of '+rec.asked+' check-ins'});
  const tips=(ls,n)=>ls.slice(0,n).map(l=>({name:l.name,text:advise(l,D).text}));
  if(recent<due*.7){out.head='No. Get more workouts in first';out.points.push('You did '+recent+' of about '+due+' planned workouts in four weeks. No program works at that rate. If your week is too full, a plan with fewer days fits better than a different plan.')}
  else if(rec.asked>5&&rec.bad/rec.asked>=.4){out.head='No. Recover first';out.points.push('Your check-ins say your body is not keeping up. '+(T.easy?'You are in your easy week, so use it.':'Take your easy week next, then look again.')+' A new program would add more stress, not less.')}
  else if(s.length/known.length>=.5&&cutting(D)&&!s.some(falling)){out.head='No. Holding steady is right for a cut';out.points.push('Most lifts are flat, but they are not dropping while you lose weight. Keep the program until the cut is over.')}
  else if(s.length/known.length>=.5){out.head='Yes, change part of it';out.points.push('Half or more of your lifts are stuck. Keep the days, and fix these first. Give the changes four weeks before you replace the whole program.');out.groups=[{title:'Change these',rows:tips(s,4)}]}
  else if(s.length){
   const fix=s.filter(l=>advise(l,D).kind!=='hold'),flat=s.length-fix.length;
   out.head=fix.length?'No. Fix '+(fix.length===1?'one lift':fix.length+' lifts')+' instead':'No. It is working';out.points.push('Most of your lifts are going up, so the program works.'+(flat?' '+many(flat,'lift is','lifts are')+' flat, which is normal while you lose weight.':''));
   if(fix.length)out.groups=[{title:'Look at '+(fix.length===1?'this one':'these'),rows:tips(fix,3)}];
  }
  else{out.head='No. It is working';out.points.push('Every lift with enough data is still going up. Changing now would only cost you progress.')}
  out.next=['Which lifts are stalled?','How many sets does each muscle need?'];return out;
 }
 /* Sets: the published range, next to what this person plans, does and says. */
 function volume(q,D){
  const T=D.training,know=T.sets.d,where=(n,[a,b],m)=>n<=a[1]&&plenty(T,m)?'enough with help':n<a[0]?'below the range':n<=a[1]?'at the low end':n<=b[0]?'inside the range':n<=b[1]?'near the top':'above the range';
  const foot='MEV is the least that usually grows a muscle. MRV is the most that people usually recover from. Both are coaching estimates from RP Strength for people with 3 to 7 years of training, in hard sets a week with that muscle as the main one. James Krieger (Weightology) also counts sets where a muscle helps, such as rows for biceps. His best range is '+between(FACTS.KRIEGER.week)+' a week for any muscle, on average, and about 6 to '+FACTS.KRIEGER.workout+' in one workout with long rests. Yours can differ.';
  const lift=q.lift&&findLift(q.lift,D),muscles=lift?lift.m.filter(m=>FACTS.RANGES[m]):q.muscle?muscleOf(q.muscle)?.tracks:null;
  if(q.lift&&!lift)return none('Weekly sets','I don’t know that exercise','Try the muscle instead, such as “MEV and MRV for chest”.');
  if(!muscles?.length){
   const all=Object.entries(FACTS.RANGES).filter(([m])=>know[m]);
   return {as:'Weekly sets for every muscle in your plan',head:'Your sets next to the usual range',groups:[{title:'Planned sets a week',rows:all.map(([m,r])=>({name:m,value:one(know[m])+' · '+where(know[m],r,m),text:'MEV '+between(r[0])+', MRV '+between(r[1])+(helping(T,m)?'. '+many(helping(T,m),'more set')+' where it helps':'')+(crowded(T,m)?'. '+crowded(T,m).n+' in one workout is a lot':'')}))}],points:T.easy?[EASY]:[],foot,next:['Should I change my workout?']};
  }
  const out={as:lift?'MEV and MRV for '+lift.name:'MEV and MRV for '+muscleOf(q.muscle).name.toLowerCase(),points:[],groups:[],foot};
  const [m,r]=[muscles[0],FACTS.RANGES[muscles[0]]];
  out.head=muscles.length===1?'MEV '+between(r[0])+', MRV '+between(r[1])+' sets a week':'One range for each muscle';
  if(lift)out.points.push('These limits belong to a muscle, not to one exercise. '+lift.name+' trains '+list(muscles).toLowerCase()+(lift.sets?', and gives '+many(lift.sets,'set')+' a week in your plan.':'.'));
  if(q.muscle&&!lift&&muscleOf(q.muscle).name!==m&&muscles.length===1)out.points.push('The app counts '+muscleOf(q.muscle).name.toLowerCase()+' under '+m.toLowerCase()+', so this is the range for '+m.toLowerCase()+'.');
  if(T.easy)out.points.push(EASY);
  out.groups=muscles.map(m=>{
   const r=FACTS.RANGES[m],n=know[m]||0,rows=[{name:'MEV (least)',value:between(r[0])},{name:'MRV (most)',value:between(r[1])},{name:'Your plan',value:n?one(n)+' · '+where(n,r,m):'none'}];
   if(helping(T,m))rows.push({name:'With sets where it helps',value:one(n+helping(T,m))});
   if(T.sets.top?.[m])rows.push({name:'Most in one workout',value:T.sets.top[m].n+' · '+T.sets.top[m].day});
   const done=T.logged?.d?.[m];if(done)rows.push({name:'Done, latest build week',value:String(done)});
   return {title:m,rows};
  });
  for(const m of muscles){
   const p=D.patterns?.find(x=>x.name===m&&x.low),n=know[m]||0,r=FACTS.RANGES[m];
   if(p)out.points.push('Your own log for '+m.toLowerCase()+': '+p.low.flagged+' of '+p.low.answers+' check-ins said too much at '+between([p.low.min,p.low.max])+' sets, and '+p.high.flagged+' of '+p.high.answers+' at '+between([p.high.min,p.high.max])+'. Trust that over the general range.');
   else if(n&&n<r[0][0]&&!plenty(T,m))out.points.push(m+': '+(T.model?managedAdvice(T,true):'add sets, one at a time, until you reach at least '+r[0][0]+'.'));
   else if(n>r[1][1])out.points.push(m+': '+(T.model?managedAdvice(T):'take sets off unless you recover well and keep getting stronger.'));
   const t=crowded(T,m);if(t)out.points.push(t.day+' has '+t.n+' sets for '+m.toLowerCase()+'. '+(T.model?managedAdvice(T):spread(t)+'.'));
  }
  if(!muscles.some(m=>D.patterns?.find(x=>x.name===m&&x.low)))out.points.push('Answer the recovery questions in your workouts. After about six weeks, I can show how many sets you handle.');
  out.next=['What are good exercises for '+(q.muscle?muscleOf(q.muscle).name:m).toLowerCase()+'?','Which lifts are stalled?'];return out;
 }
 const plain=s=>String(s||'').toLowerCase().replace(/dumbbell/g,'db').replace(/\((.*?)\)/g,' $1 ').replace(/[^a-z0-9°/]+/g,' ').trim();
 function exercisesFor(q,D){
  const m=muscleOf(q.muscle);if(!m)return none('Exercises by muscle','Which muscle?','Ask about one muscle, such as “good exercises for hamstrings”.');
  const parts=FACTS.GROUPS[m.name]||[m.name],many=parts.length>1,plan=(D.training?.plan||[]).map(e=>plain(e.name));
  const out={as:'Exercises for '+m.name.toLowerCase(),head:many?'The best of each part':'Good exercises for '+m.name.toLowerCase(),groups:parts.map(p=>({title:p,rows:FACTS.EXERCISES[p].slice(0,many?3:6).map(([name,why,also])=>({name,value:plan.includes(plain(name))?'In your plan':'',text:why+(also.length?'. Also: '+list(also).toLowerCase():'')+'.'}))})),points:[]};
  out.points.push('Two or three of these are enough. Pick ones you can feel in the right place, and keep them for at least a full block so you can see progress.');
  if(D.can.training&&m.tracks.length===1&&D.training.sets.d[m.tracks[0]])out.next=[need(m.tracks[0])];
  out.foot='For a full gym. If an exercise hurts, pick another one.';return out;
 }
 const muscleOf=name=>FACTS.MUSCLES.find(m=>m.name.toLowerCase()===String(name||'').toLowerCase());

 /* ---------- one lift ---------- */
 const SAY=[[/\bohp\b/g,'overhead press'],[/\brdls?\b/g,'romanian deadlift'],[/\bpull ?ups?\b/g,'pull up'],[/\bchin ?ups?\b/g,'chin up'],[/\bskull ?crushers?\b/g,'skull crusher'],[/\bbench(es)?\b(?! press)/g,'bench press'],[/\b(squat|row|curl|deadlift|dip|raise|shrug|lunge|press|pulldown|extension|thrust|pushdown|pressdown|fly|crunch)s\b/g,'$1'],[/\bflies|flyes\b/g,'fly'],[/\bpushdown\b/g,'pressdown'],[/\bdumbbells?\b/g,'db']];
 const tidyUp=s=>SAY.reduce((t,[a,b])=>t.replace(a,b),plain(s)),tidy=tidyUp;
 /* An exercise can be listed under several muscles. The first one here is its main muscle. */
 const MAIN=['Upper chest','Chest','Lats','Rear delts','Upper back','Side delts','Front delts','Biceps','Triceps','Quads','Hamstrings','Glutes','Calves','Abs','Forearms','Traps','Lower back'];
 /* Every lift the person has, most used lately first, then the ones the app knows. */
 const known=new WeakMap();   // worked out once for each question: a log can hold years of sets
 function lifts(D){
  if(known.has(D))return known.get(D);
  const keys=new Map(),tidy=n=>keys.get(n)||(keys.set(n,tidyUp(n)),keys.get(n)),seen=new Map(),from=D.training?shift(D.today,-90):'';
  for(const e of D.training?.plan||[])if(!e.speed){const k=tidy(e.name),x=seen.get(k)||{name:e.name,ids:new Set(),m:e.m,sets:0,n:0};x.ids.add(e.id);x.sets+=e.sets;x.n+=5;seen.set(k,x)}
  for(const s of D.training?.sessions||[])for(const x of s.sets){const k=tidy(x.name),y=seen.get(k)||{name:x.name,ids:new Set(),m:[x.m],sets:0,n:0};y.ids.add(x.ex);if(s.day>from)y.n++;seen.set(k,y)}
  for(const m of MAIN)for(const [name] of FACTS.EXERCISES[m]){const k=tidy(name),t=name==='Deadlift'?['Hamstrings','Glutes']:FACTS.MUSCLES.find(x=>x.name===m).tracks;if(!seen.has(k))seen.set(k,{name,ids:new Set(),m:t,sets:0,n:-1})}
  const all=[...seen.entries()].map(([key,x])=>({key,...x}));known.set(D,all);return all;
 }
 /* All the words must be in the name. If several fit: the one with the fewest other words that they really do, then the most used. */
 function findLift(text,D){
  const words=tidy(text).split(' ').filter(Boolean);if(!words.length)return null;
  const fit=lifts(D).filter(l=>{const own=l.key.split(' ');return words.every(w=>own.includes(w))});
  return fit.sort((a,b)=>(b.key===words.join(' '))-(a.key===words.join(' '))||(b.n>0)-(a.n>0)||b.n-a.n||a.key.length-b.key.length)[0]||null;
 }
 const others=(l,q,D)=>{const w=tidy(q.lift).split(' ');return lifts(D).filter(x=>x.key!==l.key&&x.n>0&&w.every(t=>x.key.split(' ').includes(t))).slice(0,2).map(x=>x.name)};
 const setsOf=(l,D)=>D.training.sessions.flatMap(s=>s.sets.filter(x=>l.ids.has(x.ex)||tidy(x.name)===l.key).map(x=>({...x,day:s.day,easy:s.easy})));
 function bestLift(q,D,say){
  const l=findLift(q.lift,D),as='Your best '+(l?.name||q.lift||'lift'),rows=l?setsOf(l,D):[];
  if(!rows.length)return none(as,l?'No sets logged for '+l.name:'I can’t find that lift in your log','Use the name from your workout, such as “best incline DB press”.');
  const top=rows.reduce((a,x)=>x.v>a.v?x:a),heavy=rows.reduce((a,x)=>x.w>a.w||x.w===a.w&&x.r>a.r?x:a),set=x=>(x.w||!x.bw?one(x.w)+' lb × ':'')+many(x.r,'rep');
  const out={as,head:set(top),sub:say(top.day),rows:[],points:[]};
  if(!top.bw||top.w)out.rows.push({name:'Estimated max',value:one(top.v)+' lb'});
  if(heavy!==top&&heavy.w)out.rows.push({name:'Heaviest set',value:set(heavy)+', '+say(heavy.day)});
  if(!top.bw||top.w)out.points.push('The estimated max comes from the weight and reps (Epley). It is a guess, not a tested max.');
  out.next=['Is my '+l.name+' going up?',...others(l,q,D).map(n=>'What is my best '+n+'?')];return out;
 }
 function liftTrend(q,D,say){
  const l=findLift(q.lift,D),as='Is your '+(l?.name||q.lift||'lift')+' going up?',rows=l?setsOf(l,D).filter(x=>!x.easy):[],byDay=new Map();
  for(const x of rows)byDay.set(x.day,Math.max(byDay.get(x.day)||0,x.v));
  const pts=[...byDay].sort((a,b)=>a[0].localeCompare(b[0])).filter(([d])=>d>shift(D.today,-84));
  if(pts.length<4)return none(as,'Not enough to tell yet','It needs four build workouts with this lift in the last 12 weeks. You have '+pts.length+'.');
  const n=Math.min(3,Math.floor(pts.length/2)),a=mean(pts.slice(0,n).map(p=>p[1])),b=mean(pts.slice(-n).map(p=>p[1])),pct=(b/a-1)*100,bw=rows.every(x=>x.bw&&!x.w),unit=bw?' reps':' lb est. max';
  const out={as,head:pct>=1?'Yes, up '+one(pct)+'%':pct<=-1?'No, down '+one(-pct)+'%':'Holding steady',sub:say(pts[0][0])+' to '+say(pts.at(-1)[0])+' · '+pts.length+' workouts',rows:[{name:'First '+n,value:one(a)+unit},{name:'Latest '+n,value:one(b)+unit}],points:[]};
  const c=D.training&&current(D).find(x=>l.ids.has(x.id));if(c&&c.status==='Plateau'&&pct<1)out.points.push(advise(c,D).text);
  if(pct<=-1&&cutting(D))out.points.push('You are losing weight, so some drop can happen.');
  out.next=['What is my best '+l.name+'?','Which lifts are stalled?'];return out;
 }
 function lastTrained(q,D,say){
  const l=q.lift&&findLift(q.lift,D),m=!l&&muscleOf(q.muscle),name=l?.name||m?.name?.toLowerCase(),as='Last time you trained '+(name||'…');
  if(!l&&!m)return none('Last time you trained','Which muscle or lift?','Ask about one, such as “When did I last train legs?”');
  const hit=D.training.sessions.filter(s=>s.sets.some(x=>l?l.ids.has(x.ex)||tidy(x.name)===l.key:m.tracks.includes(x.m))).sort((a,b)=>b.day.localeCompare(a.day))[0];
  if(!hit)return none(as,'Not in your log yet');
  const ago=gap(hit.day,D.today),sets=hit.sets.filter(x=>l?l.ids.has(x.ex)||tidy(x.name)===l.key:m.tracks.includes(x.m));
  return {as,head:ago===0?'Today':ago===1?'Yesterday':ago+' days ago',sub:say(hit.day)+(hit.name?' · '+hit.name:''),rows:[...new Set(sets.map(x=>x.name))].slice(0,5).map(n=>({name:n,value:many(sets.filter(x=>x.name===n).length,'set')})),points:[],next:l?['Is my '+l.name+' going up?']:[need(m.tracks[0])]};
 }
 function workoutCount(q,D,say){
  const p=period(q,D.today,30,true),as='Workouts, '+p.label,rows=inside(D.training.sessions,p),due=D.training.perWeek*p.days/7,out={as,head:many(rows.length,'workout'),sub:say(p.from)+' to '+say(p.to),rows:[],points:[]};
  if(p.days>=7)out.rows.push({name:'A week',value:one(rows.length/p.days*7)},{name:'Your plan',value:'about '+one(due)});
  const names=[...new Set(rows.map(s=>s.name))].map(n=>[n,rows.filter(s=>s.name===n).length]).sort((a,b)=>b[1]-a[1]).slice(0,5);
  if(rows.length)out.groups=[{title:'By workout',rows:names.map(([name,n])=>({name,value:String(n)}))}];
  out.next=['Should I change my workout?'];return out;
 }

 /* ---------- food and training together ---------- */
 function correlation(a,b){
  const x=mean(a),y=mean(b),top=sum(a.map((v,i)=>(v-x)*(b[i]-y))),low=Math.sqrt(sum(a.map(v=>(v-x)**2))*sum(b.map(v=>(v-y)**2)));
  return low>1e-9?top/low:null;
 }
 /* How strong a link must be before it is unlikely to be luck (5%, two-sided). */
 const T95={4:2.776,5:2.571,6:2.447,7:2.365,8:2.306,9:2.262,10:2.228,11:2.201,12:2.179,13:2.16,14:2.145,15:2.131,16:2.12,18:2.101,20:2.086,22:2.074,24:2.064};
 const enough=n=>{const t=T95[n-2]||T95[n-3]||2.064;return t/Math.sqrt(n-2+t*t)};
 function weeks(D){
  const now=monday(D.today),out=[];
  for(let i=26;i>0;i--){
   const from=shift(now,-7*i),p={from,to:shift(from,6)},food=inside(D.food.days,p).filter(d=>finishedFood(d,D)),train=inside(D.training.sessions,p);
   if(food.length<5||!train.length||train.some(s=>s.easy))continue;
   const sets=train.flatMap(s=>s.sets);out.push({from,kcal:mean(food.map(d=>d.kcal)),sets:sets.length,lb:sum(sets.map(x=>x.w*x.r))});
  }
  return out;
 }
 function link(q,D){
  const as='Your calories next to your training volume',w=weeks(D),need=6;
  if(w.length<need)return none(as,'Not enough weeks yet','This needs '+need+' finished weeks with finished food logs on at least five days and a normal workout week. You have '+w.length+'.','Easy weeks are left out, because their volume is low on purpose.');
  const k=w.map(x=>x.kcal),rs=correlation(k,w.map(x=>x.sets)),rl=correlation(k,w.map(x=>x.lb)),bar=enough(w.length),strong=[rs,rl].filter(r=>r!=null&&Math.abs(r)>=bar);
  const fed=[...k].sort((a,b)=>b-a),spread=mean(fed.slice(0,Math.floor(k.length/2)))-mean(fed.slice(-Math.floor(k.length/2)));
  // Weeks that differ by a snack can still line up with volume by chance. That says nothing about eating more.
  if(spread<100)return {...none(as,'Your calories barely change','Your higher weeks and lower weeks are only '+whole(spread)+' calories a day apart, so there is nothing to compare with your volume. '+w.length+' finished weeks checked.'),next:['What are my average calories over the last 30 days?']};
  const order=[...w].sort((a,b)=>b.kcal-a.kcal),half=Math.floor(w.length/2),hi=order.slice(0,half),lo=order.slice(-half),side=(t,a)=>({title:t+': '+whole(mean(a.map(x=>x.kcal)))+' calories a day',rows:[{name:'Sets a week',value:one(mean(a.map(x=>x.sets)))},{name:'Weight lifted a week',value:whole(mean(a.map(x=>x.lb)))+' lb'}]});
  const out={as,head:!strong.length?'No clear link in your log':strong.every(r=>r>0)?'Yes. You do more when you eat more':strong.every(r=>r<0)?'Yes, but the other way around':'Mixed',sub:w.length+' finished weeks compared',groups:[side('Your '+half+' higher weeks',hi),side('Your '+half+' lower weeks',lo)],points:[]};
  if(rs==null&&rl!=null)out.points.push('You did the same number of sets every week, so only the weight lifted can be compared.');
  out.points.push(strong.length?'This shows that they move together, not that one causes the other. Your program also changes the sets on purpose.':'With '+w.length+' weeks, only a strong link would show up. Your program sets most of your volume, so this is common.');
  const p={from:shift(D.today,-60),to:shift(D.today,-1)},trained=new Set(D.training.sessions.map(s=>s.day)),food=inside(D.food.days,p).filter(d=>finishedFood(d,D)),on=food.filter(d=>trained.has(d.day)),off=food.filter(d=>!trained.has(d.day));
  if(on.length>4&&off.length>4)out.points.push('In the last 60 days you ate '+whole(mean(on.map(d=>d.kcal)))+' calories on training days and '+whole(mean(off.map(d=>d.kcal)))+' on rest days.');
  const num=r=>r==null?'n/a':(r<0?'−':'')+Math.abs(r).toFixed(2);
  out.foot='Correlation with sets: '+num(rs)+'. With weight lifted: '+num(rl)+'. It runs from −1 to 1, and 0 means no link. For '+w.length+' weeks, anything under '+bar.toFixed(2)+' could be luck.';
  out.next=['What are my average calories over the last 30 days?','Should I adjust my macros for performance?'];return out;
 }
 /* Same calories, always. Moves fat to carbs, never below a safe amount of fat, and never touches protein. */
 function macros(q,D){
  const as='Should you adjust your macros for performance?',P=D.food.plan,p={from:shift(D.today,-14),to:shift(D.today,-1)},logged=inside(D.food.days,p),food=logged.filter(d=>finishedFood(d,D)),known=judged(current(D)),s=stuck(known);
  if(![P?.kcal,P?.protein,P?.carbs,P?.fat].every(has))return none(as,'Set your targets first','I need your calorie, protein, carb and fat targets to answer this.');
  if(food.length<10)return food.length===logged.length?none(as,'Log a little more food first','You logged '+food.length+' of the last 14 days. I need at least 10 to know what you really eat.'):none(as,'Log more finished days first','You have '+food.length+' finished days of the last 14. I need at least 10.',thinNote(logged.length-food.length));
  if(known.length<3)return none(as,'Too early to tell',needData);
  const avg=k=>mean(food.map(d=>d[k]).filter(has)),g=n=>whole(n)+' g',goal=mean(food.map(d=>D.food.targets[d.day]?.kcal).filter(has))??P.kcal,kcal=avg('kcal'),protein=avg('protein'),down=known.filter(falling);
  const out={as,groups:[{title:'Last 14 days, next to your targets',rows:[{name:'Calories',value:whole(kcal)+' of '+whole(goal)},{name:'Protein',value:whole(protein)+' of '+g(P.protein)},{name:'Carbs',value:whole(avg('carbs'))+' of '+g(P.carbs)},{name:'Fat',value:whole(avg('fat'))+' of '+g(P.fat)},{name:'Lifts still going up',value:known.length-s.length+' of '+known.length}]}],points:[],foot:'A suggestion from your own log. Your targets stay as they are until you change them.'};
  if(food.length<logged.length)out.points.push(thinNote(logged.length-food.length)+' These averages use the '+food.length+' finished days.');
  if(protein<P.protein*.9){out.head='Not yet. Hit your protein first';out.points.push('You average '+g(P.protein-protein)+' under your minimum. That matters more for strength than moving carbs and fat.');out.next=['What are easy ways to get more protein?'];return out}
  if(kcal<goal*.9){out.head='Not yet. Eat to your target first';out.points.push('You average '+whole(goal-kcal)+' calories under your target, or some meals are missing from your log. Fix that before you change the split.');out.next=['Which lifts are stalled?'];return out}
  if(s.length/known.length<1/3){out.head='No. Your lifts are going up';out.points.push('Most of your lifts are still moving on these macros. Leave them alone.');out.next=['Which lifts are stalled?'];return out}
  const pounds=week(D,D.today)??D.weighIns.at(-1)?.weight,floor=Math.max(pounds?pounds*.25:0,P.kcal*.2/9),room=Math.floor((P.fat-floor)/5)*5,move=Math.min(15,room);
  if(!pounds||move<5){out.head='No room to move. Change the timing';out.points.push((pounds?'Your fat target is already near the lowest I would suggest ('+g(Math.ceil(floor))+').':'I need a recent weigh-in to know how low your fat can go.')+' Eat more of your carbs in the meals before and after you train instead.')}
  else{
   const carbs=Math.round(move*9/4),choice=cutting(D)&&!down.length;out.head=(choice?'Optional: ':'Yes. Try ')+carbs+' g more carbs and '+move+' g less fat';
   out.groups.push({title:'Same calories, '+whole(P.kcal)+' a day',rows:[{name:'Protein',value:g(P.protein)+', no change'},{name:'Carbs',value:g(P.carbs)+' → '+g(P.carbs+carbs)},{name:'Fat',value:g(P.fat)+' → '+g(P.fat-move)}]});
   out.points.push((down.length?many(down.length,'lift is','lifts are')+' dropping and ':'')+s.length+' of '+known.length+' lifts are stalled. '+(choice?'Flat lifts are normal while you lose weight, so this is a choice, not a fix. ':'')+'Carbs are the main fuel for hard sets. Put most of them around your workouts, and give it three weeks.');
  }
  const r=rate(D);if(r!=null&&pounds&&r<-pounds*.01)out.points.push('You are also losing '+one(-r)+' lb a week, which is fast for your size. That alone can cost strength, and moving macros won’t fix it.');
  out.next=['Which lifts are stalled?','Do my calories correlate to my volume?'];return out;
 }

 /* ---------- the list ---------- */
 const NEED={weightAverage:['weight'],weightPace:['weight'],foodAverage:['food'],proteinHit:['food'],proteinIdeas:[],stalled:['training'],changeWorkout:['training'],volume:['training'],exercisesFor:[],bestLift:['training'],liftTrend:['training'],lastTrained:['training'],workoutCount:['training'],link:['food','training'],macros:['food','training']};
 const RUN={weightPace,foodAverage,proteinHit,proteinIdeas,stalled,changeWorkout,volume,exercisesFor,bestLift,liftTrend,lastTrained,workoutCount,link,macros};
 const allowed=(topic,can)=>Object.hasOwn(NEED,topic)&&NEED[topic].every(k=>can[k]);
 function answer(q,D,say=d=>d){return allowed(q.topic,D.can)&&RUN[q.topic]?RUN[q.topic](q,D,say):null}
 /* For coach-insight.js, so both files count the same way. */
 const parts=Object.freeze({shift,gap,mean,sum,has,whole,one,many,list,between,none,week,rate,inside,finishedFood,mine,current,judged,stuck,falling,recovery,advise,cutting,setsOf});
 return {parts,answer,allowed,NEED,findLift,muscleOf,tidy,plain,correlation,enough,rate,period};
})();

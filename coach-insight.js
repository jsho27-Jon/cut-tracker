/* Ask the Coach: reasons, what-ifs and the weekly review (switch: coachInsight).
   Pure functions, like coach-answers.js. In: a question and the person's own data. Out: plain pieces of text.
   No AI, storage, network, clock or page, and it can never change a target, a program or a log. */
window.CoachInsight=(()=>{
 'use strict';
 const A=window.CoachAnswers,FACTS=window.CoachFacts,P=A.parts;
 const {shift,mean,sum,has,whole,one,many,list,week,rate,inside,finishedFood,current,judged,stuck,falling,recovery,advise,cutting,setsOf,mine,none}=P;
 const LB=3500,FLOOR=1200,CAREFUL=1500,FAST=.01;      // calories in a pound; the app's lowest target; where it warns; share of body weight a week
 const RANGE=(D,from,to)=>({from:shift(D.today,-from),to:shift(D.today,-to)});
 const signed=n=>(n>0?'+':n<0?'−':'')+whole(Math.abs(n)),near=n=>Math.round(n/10)*10;
 const lbs=n=>one(Math.abs(n))+' lb',way=(n,up='up',down='down')=>n>0?up:down;
 const pace=x=>Math.abs(x)<.1?'holding steady':(x<0?'losing ':'gaining ')+one(Math.abs(x))+' lb a week',cap=s=>s[0].toUpperCase()+s.slice(1);
 const food=(D,from,to)=>inside(D.food?.days||[],RANGE(D,from,to)).filter(d=>finishedFood(d,D)),avg=(rows,k)=>mean(rows.map(d=>d[k]).filter(has));
 const trained=(D,from,to)=>inside(mine(D.training||{sessions:[]}),RANGE(D,from,to));
 const tenth=n=>Math.round(n*10)/10;
 const goalOf=(rows,D,k)=>mean(rows.map(d=>D.food.targets[d.day]?.[k]).filter(has));

 /* ---------- why did my weight do that ---------- */
 function whyWeight(q,D,say){
  const as='Why your weight moved',rows=[...D.weighIns].sort((a,b)=>a.date.localeCompare(b.date)).filter(w=>w.date<=D.today),last=rows.at(-1),now=week(D,D.today),before=week(D,shift(D.today,-7));
  if(!last||now==null)return none(as,'Not enough recent weigh-ins','Weigh in at least twice in the same week. One number alone can’t tell you why.');
  const prev=rows.filter(w=>w.date<last.date&&w.date>=shift(last.date,-4)).at(-1),jump=prev?last.weight-prev.weight:0,step=before==null?null:tenth(tenth(now)-tenth(before));   // from the numbers on screen, so they add up
  const out={as,rows:[{name:'Last 7 days, average',value:one(now)+' lb'}],points:[],groups:[]};
  if(before!=null)out.rows.push({name:'The 7 days before',value:one(before)+' lb'});
  if(prev&&Math.abs(jump)>=.5)out.rows.push({name:say(prev.date)+' to '+say(last.date),value:(jump>0?'+':'−')+lbs(jump)});
  const quick=Math.abs(jump)>=1&&(step==null||Math.abs(step)<Math.abs(jump)*.6||Math.sign(step)!==Math.sign(jump));
  out.head=quick?'Mostly water and food, not '+(jump>0?'fat':'a real drop'):step==null?'One more week to be sure':Math.abs(step)<.3?'It is holding steady':'Your average is really '+way(step)+' '+lbs(step);
  const seen=[];
  if(D.can.food){
   const y=food(D,1,1)[0],usual=food(D,29,2);
   if(quick&&y&&usual.length>6){
    const k=y.kcal-avg(usual,'kcal'),c=has(y.carbs)?y.carbs-avg(usual,'carbs'):0;
    if(jump>0&&c>=60)seen.push({name:'More carbs than usual yesterday',value:'+'+whole(c)+' g',text:'Your body stores carbs with water. It leaves again in a few days.'});
    if(jump>0&&k>=400)seen.push({name:'More food than usual yesterday',value:'+'+whole(k)+' cal',text:'That is about '+one(k/LB)+' lb at most. The rest of the jump is food and water still in you.'});
    if(jump<0&&c<=-60)seen.push({name:'Fewer carbs than usual yesterday',value:'−'+whole(-c)+' g',text:'Less stored carbs means less water. Expect some of it back.'});
   }
   const a=food(D,7,1),b=food(D,14,8);
   if(!quick&&step!=null&&Math.abs(step)>=.3&&a.length>3&&b.length>3){
    const d=avg(a,'kcal')-avg(b,'kcal');
    if(Math.abs(d)>=100)seen.push({name:'Your calories',value:signed(d)+' a day',text:'Compared with the week before. '+(Math.sign(d)===Math.sign(step)?'That fits the direction of your weight.':'That points the other way, so water or missing meals likely play a part.')});
   }
   const gone=7-inside(D.food.days,RANGE(D,7,1)).filter(d=>finishedFood(d,D)).length;
   if(gone>=2)seen.push({name:'Days without a finished food log',value:gone+' of 7',text:'I can’t see what you ate then.'});
  }
  if(D.can.training&&quick&&jump>0){const hard=trained(D,2,0).at(-1);if(hard)seen.push({name:'A workout in the last two days',value:hard.name,text:'Sore muscles hold extra water for a day or three.'})}
  if(seen.length)out.groups.push({title:'What your log shows',rows:seen});
  const r=rate(D)??rate(D,0,14);
  if(r!=null)out.points.push('Over the last '+(rate(D)!=null?'four':'two')+' weeks you are '+pace(r)+'. Trust that over any single morning.');
  const n=base(D),off=n?near(n.eaten-n.burn):0;if(Math.abs(off)>=50)out.points.push('You eat about '+whole(Math.abs(off))+' calories a day '+(off<0?'less':'more')+' than your Daily burn estimate.');
  if(!seen.length&&quick)out.points.push('Nothing in your log stands out. Salt, a late meal, poor sleep or a monthly cycle can all move it this much.');
  else if(quick)out.points.push('I can’t see salt, sleep or a monthly cycle, and each one can move it too.');
  if(r!=null&&r<-now*FAST)out.points.push('You are losing more than 1% of your weight a week. That fast, you can lose strength and muscle. If you did not plan it, eat a little more or talk with your doctor.');
  out.next=['How was my week?',n?'What if I ate 200 more calories a day?':'Am I losing faster than last month?'];return out;
 }

 /* ---------- why is this lift stuck ---------- */
 const days=n=>many(n,'day');
 function whyLift(q,D,say){
  const known=judged(current(D)),lift=q.lift&&A.findLift(q.lift,D),l=lift?current(D).find(x=>lift.ids.has(x.id)):stuck(known).sort((a,b)=>a.recent/a.prior-b.recent/b.prior)[0];
  const as=l?'Why your '+l.name+(l.status==='Progressing'?' is moving':' is stuck'):'Why a lift is stuck';
  if(q.lift&&!lift)return none(as,'I can’t find that lift in your log','Use the name from your workout, such as “why is my incline DB press stuck?”');
  if(!l)return none(as,lift?lift.name+' is not in your plan right now':known.length?'Nothing is stuck':'Too early to tell',lift?'I can only explain lifts you did in the last four weeks.':known.length?'All '+many(known.length,'lift')+' with enough data are still moving.':'A lift needs at least four build workouts before it can be judged.');
  if(l.status!=='Plateau'&&l.status!=='Progressing')return none(as,'Too early to tell','A lift needs at least four build workouts before it can be judged. Easy weeks don’t count.');
  const T=D.training,m=l.muscle,when=[...new Set(setsOf({ids:new Set([l.id]),key:'\u0000'},D).filter(x=>!x.easy&&x.day>shift(D.today,-42)).map(x=>x.day))].sort(),rec=recovery(D,l.id,m),tip=advise(l,D);
  const causes=[],fine=[],put=(bad,name,value,text)=>(bad?causes:fine).push({name,value,text:bad?text:''});
  const gaps=when.slice(1).map((d,i)=>P.gap(when[i],d)),wide=gaps.length?mean(gaps):null;
  if(wide!=null)put(wide>9,'Time between workouts for it',days(Math.round(wide)),'More than a week apart is a long gap. Getting to it more often is the easiest fix.');
  if(rec.left!=null)put(rec.left>=2,'Reps you stop short',one(rec.left),'You have room. Stop about 1 rep short on your last set.');
  if(rec.asked>1)put(rec.bad/rec.asked>=.5,'Still sore or too much',rec.bad+' of '+rec.asked,'You may not be recovering between workouts.');
  const range=FACTS.RANGES[m],n=T.sets.d[m]||0;
  if(range)put(n<range[0][0],m+' sets a week',one(n),'Growth usually starts around '+P.between(range[0])+'.');
  if(D.can.food){
   const f=food(D,21,1);
   if(f.length>=10){
    const p=avg(f,'protein'),goal=goalOf(f,D,'protein'),k=avg(f,'kcal'),kg=goalOf(f,D,'kcal');
    if(goal)put(p<goal*.9,'Protein, last 3 weeks',whole(p)+' of '+whole(goal)+' g','Under your minimum. That slows strength more than carbs or fat do.');
    if(kg&&k<kg*.88)put(true,'Calories, last 3 weeks',whole(k)+' of '+whole(kg),'Well under your target. Less food means less to lift with.');
   }
  }
  const r=D.can.weight?rate(D)??rate(D,0,14):null;
  if(r!=null&&cutting(D))put(true,'Your weight',pace(r),falling(l)?'Losing weight makes progress slower, but this lift is dropping, so look at the rest of the list too.':'Holding a lift while you lose weight is a good result, not a problem.');
  if(l.status==='Progressing')return {as,head:'It isn’t stuck. It is going up',sub:'Your last three build workouts beat the ones before.',rows:[],groups:[{title:'What is working',rows:fine}].filter(g=>g.rows.length),points:causes.length?['Watch this: '+causes[0].name.toLowerCase()+' ('+causes[0].value+').']:[],next:['Is my '+l.name+' going up?','Which lifts are stalled?']};
  const only=causes.length===1&&causes[0].name==='Your weight';
  const out={as,head:!causes.length?'Nothing in your log explains it':only?'You are losing weight. That is enough':causes.length===1?'One likely reason':many(causes.length,'likely reason'),sub:'No better weight, reps or volume in the last three build workouts.',rows:[],groups:[],points:[]};
  if(causes.length)out.groups.push({title:'Look at '+(causes.length===1?'this':'these first'),rows:causes});
  if(fine.length)out.groups.push({title:'Looks fine',rows:fine});
  out.points.push('What I would do: '+tip.text,'These line up with the stall. They don’t prove it. Change one thing, then give it three weeks.');
  out.next=['Which lifts are stalled?',...(range?['What if I add 2 sets for '+m.toLowerCase()+'?']:[])];return out;
 }

 /* ---------- what if ---------- */
 const lowStop=as=>({as,head:'I can’t help with calories that low',points:['Under 1,200 a day can cost you muscle and make you ill. A doctor or dietitian can plan a safe pace with you.'],empty:true});
 /* What a day costs comes from Daily burn and nowhere else: the same number, range and words as its card. No number there means no number here. */
 function base(D){const n=D.burn?.now;return n?.ready?{burn:n.burn,spread:(n.high-n.low)/2,eaten:n.eaten,r:n.lbPerWeek,early:n.early}:null}
 const earlier=(D,say)=>D.burn?.last?'The last estimate was about '+whole(D.burn.last.burn)+' calories a day, on '+say(D.burn.last.day)+'. That is too old to plan with.':'';
 const noBurn=(as,D,say)=>({as,head:'No Daily burn estimate yet',points:['I work this out from your Daily burn, and it isn’t ready. '+(D.burn?.reason||'It needs your food log and your weigh-ins.'),earlier(D,say)].filter(Boolean),empty:true});
 function reach(D,now,p,say){
  const [lo,hi]=(D.body?.goal||[]).map(Number);if(!has(lo)||!has(hi)||lo<=0||hi<=0||Math.abs(p)<.1)return '';
  const a=Math.min(lo,hi),b=Math.max(lo,hi),t=now>b?b:now<a?a:null;if(t==null)return 'You are already inside your goal range.';
  const w=(t-now)/p;return w>0&&w<=52?'At that pace you reach '+one(t)+' lb around '+say(shift(D.today,Math.ceil(w*7)))+'.':w<=0?'That moves you away from your goal of '+one(t)+' lb.':'';
 }
 function whatFood(q,D,say){
  const b=base(D),as=q.kcal?'What if you ate '+whole(q.kcal)+' calories a day':'What if you ate '+whole(Math.abs(q.change))+' '+(q.change>0?'more':'fewer')+' calories a day';
  if(q.kcal&&q.kcal<FLOOR)return lowStop(as);
  if(!b)return noBurn(as,D,say);
  const kcal=near(q.kcal||b.eaten+q.change),now=week(D,D.today);
  if(kcal<FLOOR)return lowStop(as);
  if(kcal>8000||now==null)return none(as,now==null?'Not enough recent weigh-ins':'That is outside what I can work out',now==null?'Weigh in at least twice this week.':'Ask about a number you would really eat.');
  const p=(kcal-b.burn)*7/LB,off=b.spread*7/LB,slow=p-off,fast=p+off;
  const out={as,head:Math.abs(p)<.15?'On paper, your weight holds steady':'On paper, you’d be '+pace(p),sub:'Likely between '+(Math.abs(slow)<.1||Math.abs(fast)<.1?(Math.abs(slow)<.1?pace(fast):pace(slow))+' and holding steady':Math.sign(slow)===Math.sign(fast)?one(Math.min(Math.abs(slow),Math.abs(fast)))+' and '+one(Math.max(Math.abs(slow),Math.abs(fast)))+' lb a week':'losing '+one(Math.abs(slow))+' and gaining '+one(Math.abs(fast))+' lb a week'),rows:[{name:'You would eat',value:whole(kcal)},{name:'Your daily burn',value:'about '+whole(b.burn)},{name:'You eat now',value:whole(b.eaten)+' a day'},{name:'Your pace now',value:pace(b.r)}],points:[]};
  const at=reach(D,now,p,say);if(at)out.points.push(at);
  if(kcal<CAREFUL)out.points.push('That is under 1,500 calories. It is low for most people, and it is hard to get enough protein and keep your strength. I would not go there without a doctor or dietitian.');
  if(p<-now*FAST)out.points.push('That is more than 1% of your weight a week. That fast, you lose muscle too. A smaller change works better.');
  out.points.push('Your body burns a little less as you get lighter, so real change is usually slower. Nothing changed in your plan.');
  out.foot='This is arithmetic from your Daily burn estimate, not a forecast.'+(b.early?' That estimate is still early, so it can move.':'');
  out.next=['How was my week?','What is my daily burn?'];return out;
 }
 function whatPace(q,D,say){
  const as='What it takes to '+(q.lb<0?'lose ':'gain ')+one(Math.abs(q.lb))+' lb a week',b=base(D),now=week(D,D.today);
  if(!b)return noBurn(as,D,say);
  if(now==null)return none(as,'Not enough recent weigh-ins','Weigh in at least twice this week.');
  if(q.lb<-now*FAST)return none(as,'That is too fast for you','More than 1% of your weight a week costs muscle and strength. For you that is about '+one(now*FAST)+' lb. Ask about a slower pace.');
  if(q.lb>1)return none(as,'That is more than muscle can use','Past about half a pound to a pound a week, most of the extra is fat. Ask about a slower pace.');
  const kcal=near(b.burn+q.lb*LB/7);if(kcal<FLOOR)return lowStop(as);
  const out={as,head:'About '+whole(kcal)+' calories a day',sub:'Likely between '+whole(near(kcal-b.spread))+' and '+whole(near(kcal+b.spread)),rows:[{name:'Your daily burn',value:'about '+whole(b.burn)},{name:'You eat now',value:whole(b.eaten)+' a day'}],points:[]};
  if(has(D.food?.plan?.kcal))out.rows.push({name:'Your target now',value:whole(D.food.plan.kcal)});
  const at=reach(D,now,q.lb,say);if(at)out.points.push(at);
  if(kcal<CAREFUL)out.points.push('That is under 1,500 calories, which is low for most people. A slower pace is safer. Check with a doctor or dietitian first.');
  out.points.push('Start there, then judge it by your average after two or three weeks. Nothing changed in your plan.');
  out.foot='This is arithmetic from your Daily burn estimate, not a forecast.'+(b.early?' That estimate is still early, so it can move.':'');
  out.next=['What if I ate '+whole(kcal)+' calories?','How was my week?'].slice(kcal<CAREFUL?1:0);return out;
 }
 function whatSets(q,D){
  const T=D.training,m=A.muscleOf(q.muscle),track=m?.tracks[0],r=FACTS.RANGES[track],as='What if you '+(q.sets>0?'added ':'took off ')+many(Math.abs(q.sets),'set')+(m?' for '+m.name.toLowerCase():'');
  if(!r)return none(as,'Which muscle?','Ask about one, such as “what if I add 2 sets for chest?”');
  const now=T.sets.d[track]||0,then=Math.max(0,now+q.sets),help=T.sets.help?.[track]||0,rec=recovery(D,null,track),top=T.sets.top?.[track];
  const place=n=>n<r[0][0]?'under the usual range':n>r[1][1]?'over what most people recover from':n>=r[1][0]?'near the top of the range':'inside the range';
  const tired=rec.asked>1&&rec.bad/rec.asked>=.4,out={as,rows:[{name:'Now',value:one(now)+' a week'},{name:'Then',value:one(then)+' a week'},{name:'Usual range',value:r[0][0]+' to '+r[1][1]+' a week'}],points:[]};
  if(help)out.rows.push({name:'Sets where it helps',value:one(help)});
  if(rec.asked>1)out.rows.push({name:'Still sore or too much',value:rec.bad+' of '+rec.asked});
  const over=then>=r[1][0],low=now<r[0][0];
  out.head=q.sets>0?(tired?'Not now. Recover first':over?'Probably too many':low||now<mean([r[0][1],r[1][0]])?'Worth trying':'Little to gain'):(then<r[0][0]?'Probably too few':tired||now>=r[1][0]?'A good idea':'You would likely keep your size');
  out.sub=cap(track)+' would be '+place(then)+'.';
  if(q.sets>0&&top&&top.n+q.sets>FACTS.KRIEGER.workout)out.points.push(top.day+' already has '+top.n+'. Past about '+FACTS.KRIEGER.workout+' in one workout, extra sets add little, so put the new ones on another day.');
  if(q.sets>0&&!tired&&cutting(D))out.points.push('You are losing weight, so you recover a little slower. Add one at a time.');
  if(q.sets>2)out.points.push('Add one or two a week, not '+q.sets+' at once.');
  if(T.model)out.points.push('Your plan sets this for you from your workouts and check-ins. Log honestly and let it work.');
  out.points.push('Nothing changed in your plan.');out.next=['How many sets does '+track.toLowerCase()+' need?','Which lifts are stalled?'];return out;
 }
 function whatDays(q,D){
  const T=D.training,n=Math.max(1,T.perWeek),as='What if you trained '+many(q.days,'day')+' a week',out={as,rows:[],points:[]};
  if(q.days<1||q.days>7)return none(as,'Pick 1 to 7 days');
  if(q.days===n)return none(as,'That is your plan now','You train '+many(n,'day')+' a week.');
  const share=q.days/n,rows=Object.entries(FACTS.RANGES).filter(([m])=>T.sets.d[m]).map(([m,r])=>({m,r,now:T.sets.d[m],then:T.sets.d[m]*share}));
  const bad=rows.filter(x=>share<1?x.then+(T.sets.help?.[x.m]||0)*share<x.r[0][0]&&x.now>=x.r[0][0]:x.then>x.r[1][1]&&x.now<=x.r[1][1]);
  out.head=share<1?(bad.length?'You would lose some ground':'You would likely keep your progress'):bad.length?'More than most people recover from':'You have room for it';
  out.sub='With the same workouts, '+(share<1?'fewer':'more')+' times a week.';
  out.groups=[{title:'Sets a week',rows:rows.map(x=>({name:x.m,value:one(x.now)+' → '+one(x.then),text:bad.includes(x)?(share<1?'Under':'Over')+' the usual range':''}))}];
  const real=trained(D,28,1).length/4;if(share<1&&Math.abs(real-q.days)<.6)out.points.push('You already average '+one(real)+' workouts a week, so this is close to what you do now.');
  if(share<1&&q.days>=2)out.points.push('Two hard days a week can hold your strength for a while. A program built for '+many(q.days,'day')+' works better than skipping days.');
  if(share>1)out.points.push('More days works best when each day gets shorter.');
  out.points.push('Nothing changed in your plan.');out.next=['How many workouts did I do this month?','Should I change my workout?'];return out;
 }
 function whatIf(q,D,say){return q.sets?whatSets(q,D):q.days?whatDays(q,D):q.lb?whatPace(q,D,say):q.kcal||q.change?whatFood(q,D,say):null}

 /* ---------- the weekly review ---------- */
 function weekReview(q,D,say){
  const p=RANGE(D,7,1),as='Your week, '+say(p.from)+' to '+say(p.to),out={as,groups:[],points:[],rows:[]},good=[],fix=[],known=D.can.training?judged(current(D)):[];
  if(D.can.training){
   const n=trained(D,7,1).length,due=Math.max(1,D.training.perWeek),before=trained(D,14,8).length,new3=known.filter(l=>l.status==='Progressing').length,s=stuck(known);
   if(n||before||known.length){
    const rows=[{name:'Workouts',value:n+' of '+due}];if(known.length)rows.push({name:'Lifts going up',value:new3+' of '+known.length});
    out.groups.push({title:'Training',rows});
    if(n>=due)good.push('You did every planned workout.');else if(due-n>1&&!D.training.easy)fix.push([3,'Get '+many(due,'workout')+' in. You did '+n+'.']);
    if(known.length>2&&new3/known.length>=.6)good.push(new3+' of '+known.length+' lifts are going up.');
    if(s.length){const t=advise(s[0],D);if(t.kind!=='hold')fix.push([2,s[0].name+' is stalled. '+t.text])}
    const rec=recovery(D);if(rec.asked>5&&rec.bad/rec.asked>=.4)fix.push([5,'You said still sore or too much in '+rec.bad+' of '+rec.asked+' check-ins. Make recovery the goal this week.']);
   }
  }
  if(D.can.food){
   const f=food(D,7,1),b=food(D,14,8);
   if(f.length){
    const k=avg(f,'kcal'),kt=goalOf(f,D,'kcal'),pr=avg(f,'protein'),pt=goalOf(f,D,'protein'),hit=f.filter(d=>d.protein>=(D.food.targets[d.day]?.protein??Infinity)-.5).length;
    const rows=[{name:'Finished food days',value:f.length+' of 7'},{name:'Calories a day',value:whole(k)+(kt?' of '+whole(kt):'')}];
    if(has(pr))rows.push({name:'Protein a day',value:whole(pr)+(pt?' of '+whole(pt):'')+' g'});if(b.length>3)rows.push({name:'Calories, week before',value:whole(avg(b,'kcal'))});
    out.groups.push({title:'Food',rows});
    if(pt&&hit>=f.length*.8&&f.length>3)good.push('You hit your protein on '+hit+' of '+many(f.length,'day')+'.');else if(pt&&f.length>3&&hit<f.length*.6)fix.push([4,'Hit your protein more often. You made it on '+hit+' of '+many(f.length,'day')+(pt-pr>=1?', about '+whole(pt-pr)+' g short on average':'')+'.']);
    if(k<FLOOR)fix.push([9,'Your log averages under 1,200 calories. If that is really all you ate, please eat more and talk with a doctor. If not, some meals are missing.']);
    else if(kt&&k<kt*.85)fix.push([4.5,'You ate well under your target. Eat up to it, or log the meals that are missing.']);
    if(f.length<4)fix.push([3.5,'Log more full days. You have '+f.length+', and four or more make the averages worth reading.']);
   }else if(inside(D.food.days,RANGE(D,14,1)).length)fix.push([3.5,'No finished food days this week. Log a few so I can help.']);
  }
  if(D.can.weight){
   const a=tenth(week(D,D.today)??NaN)||null,b=tenth(week(D,shift(D.today,-7))??NaN)||null,n=D.weighIns.filter(w=>w.date>=p.from&&w.date<=p.to).length;
   if(a!=null){
    const rows=[{name:'7-day average',value:one(a)+' lb'}];if(b!=null)rows.push({name:'From the week before',value:Math.abs(a-b)<.1?'no change':(a>b?'+':'−')+lbs(a-b)});
    const r=rate(D);if(r!=null)rows.push({name:'Four-week pace',value:pace(r)});out.groups.push({title:'Weight',rows});
    if(r!=null&&r<-a*FAST)fix.push([8,'You are losing more than 1% of your weight a week. Eat a little more to keep your muscle.']);
    if(n>4)good.push('You weighed in '+n+' times, so your average is solid.');
   }else if(D.weighIns.length)fix.push([1,'Weigh in a few mornings this week so there is an average to read.']);
  }
  if(D.can.burn&&D.burn?.now?.ready)out.groups.push({title:'Daily burn',rows:[{name:'About',value:whole(D.burn.now.burn)+' calories a day'}]});
  if(!out.groups.length)return none(as,'Nothing logged this week','Log food, a weigh-in or a workout, and I can review it.');
  fix.sort((a,b)=>b[0]-a[0]);
  out.head=fix[0]?.[0]>=8?'One thing matters more this week':!fix.length?(good.length>1?'A strong week':'A steady week'):good.length?'Good week, one thing to work on':'One thing to work on';
  out.sub=good.length?good.slice(0,2).join(' '):'';
  if(fix.length)out.groups.unshift({title:'Next week',rows:[{name:'Focus on this',text:fix[0][1]}]});
  out.foot='Finished days only. Today is left out.';
  out.next=[...(stuck(known).length?['Why is my '+stuck(known)[0].name+' stuck?']:[]),...(base(D)?['What if I ate 200 more calories a day?']:[]),...(D.can.weight?['Why did my weight change?']:[])].slice(0,3);return out;
 }

 /* ---------- daily burn ---------- */
 /* D.burn is the Daily burn card's own answer. This only reads it out, so the two can't disagree. */
 function burn(q,D,say){
  const as='Your daily burn',b=D.burn,n=b?.now;if(!b)return none(as,'Daily burn is not available right now');
  if(!n?.ready)return {as,head:b.loading?'Your log is still loading':'Not enough to tell yet',points:[b.reason,...(b.last?['The last estimate was about '+whole(b.last.burn)+' calories a day, on '+say(b.last.day)+'.']:[])].filter(Boolean),empty:true};
  const out={as,head:'About '+whole(n.burn)+' calories a day',sub:'Likely between '+whole(n.low)+' and '+whole(n.high),rows:[{name:'You ate',value:whole(n.eaten)+' a day'},{name:'Your weight',value:pace(n.lbPerWeek)}],points:[]},old=b.history?.[0];
  if(old){
   const d=n.burn-old.burn;out.rows.push({name:'On '+say(old.day),value:whole(old.burn)});
   out.points.push(Math.abs(d)<(n.high-n.low)/2?'That is close to four weeks ago. The difference is smaller than what this can measure.':'That is '+whole(Math.abs(d))+(d>0?' more':' less')+' than four weeks ago. '+(d<0?'Weighing less, moving less, or meals missing from the log can all do that.':'Moving more, or weighing more, can do that. So can logging more carefully.'));
  }
  if(n.early)out.points.push('Early. '+n.days+' days so far, and it steadies at 28.');
  if(n.agrees===false)out.points.push('The by-hand check doesn’t agree yet. Give it another week.');
  out.points.push('Eat about this much and your weight should hold steady. It is an estimate, and your targets have not changed.');
  const less=near(n.burn-250);out.next=[...(less>=CAREFUL?['What if I ate '+whole(less)+' calories?']:[]),'How was my week?'];return out;
 }

 /* ---------- the one line on Today ---------- */
 /* The most useful true thing, or nothing. It never comments on eating too much, and never cheers a fast loss. */
 function line(D){
  const c=[],put=(n,text,ask)=>c.push({n,text,ask});
  if(D.can.weight){
   const now=week(D,D.today),r=rate(D),last=D.weighIns.map(w=>w.date).filter(d=>d<=D.today).sort().at(-1);
   if(now!=null&&r!=null&&r<-now*FAST)put(9,'You are losing weight fast: '+one(-r)+' lb a week','Why did my weight change?');
   if(last&&D.weighIns.length>5&&P.gap(last,D.today)>=7&&P.gap(last,D.today)<=60)put(2,'No weigh-in for '+P.gap(last,D.today)+' days','Am I losing faster than last month?');
  }
  if(D.can.training){
   const known=judged(current(D)),s=stuck(known).filter(l=>advise(l,D).kind!=='hold').sort((a,b)=>a.recent/a.prior-b.recent/b.prior)[0],rec=recovery(D);
   if(rec.asked>5&&rec.bad/rec.asked>=.5)put(7,'You have been sore a lot lately','Should I change my workout?');
   if(s&&!D.training.easy)put(6,'Your '+s.name+' has stalled for 3 workouts','Why is my '+s.name+' stuck?');
   const up=known.filter(l=>l.status==='Progressing'&&has(l.prior)&&l.recent>=l.prior*1.03).sort((a,b)=>b.recent/b.prior-a.recent/a.prior)[0];
   if(up)put(3,'Your '+up.name+' is up '+one((up.recent/up.prior-1)*100)+'%','Is my '+up.name+' going up?');
  }
  if(D.can.food){
   const f=food(D,7,1).filter(d=>has(d.protein)&&has(D.food.targets[d.day]?.protein)),short=f.filter(d=>d.protein<D.food.targets[d.day].protein*.9);
   if(f.length>4&&short.length>=4)put(5,'Protein was short on '+short.length+' of '+f.length+' logged days','Did I hit my protein over the last 7 days?');
  }
  if(new Date(D.today+'T00:00:00Z').getUTCDay()===1&&(D.can.food&&food(D,7,1).length>3||D.can.training&&trained(D,7,1).length>1))put(4,'Your weekly review is ready','How was my week?');
  const top=c.sort((a,b)=>b.n-a.n)[0];return top?{text:top.text,ask:top.ask}:null;
 }

 /* ---------- what was asked ---------- */
 /* t is already cleaned (lowercase, plain quotes, no thousands commas). help: the same finders the first rules use. */
 const NUM='(\\d+(?:\\.\\d+)?|a|an|one|two|three|four|five|six|seven|half a)',N={a:1,an:1,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,'half a':.5},num=x=>N[x]??+x;
 const WHATIF=/\bwhat if\b|\bwhat (would|will|happens?)\b.*\bif\b|\bif i (ate|eat|add|added|drop|dropped|cut|train|trained|did|do|took|take|lift|lifted)\b|\bhow (much|many calories) (should|do|would|must) i (need to )?eat to (lose|gain)\b|\b(calories|what) (do i need |does it take |would it take )?to (lose|gain) \S+ (lb|lbs|pounds?)\b/;
 function match(t,D,help){
  const re=x=>x.test(t),m=x=>t.match(x),part=help.muscle(t);
  if(re(/\b(tdee|maintenance calories|(daily|calorie) burn|energy expenditure|metabolism)\b/)||re(/\bhow (much|many calories) (do|am) i (burn|burning)\b/)||re(/\bwhat is my maintenance\b/)||re(/\bburn (each|per|a|every) day\b/))return {topic:'burn'};
  if(re(WHATIF)){
   let x=m(new RegExp('\\b(lose|losing|lost|gain|gaining|gained) '+NUM+' ?(?:lbs?|pounds?)(?: (?:a|per|each|every) week)?'));
   if(x&&re(/\b(a|per|each|every) week\b|\bweekly\b/)){const v=num(x[2]);return v>0&&v<=10?{topic:'whatIf',lb:/^l/.test(x[1])?-v:v}:null}
   x=m(new RegExp('\\b'+NUM+' (?:more |fewer |less |extra |hard )*sets?\\b'));
   if(x){const v=num(x[1]),off=re(/\b(remove|drop|dropped|cut|take|took|less|fewer|minus)\b/);return Number.isInteger(v)&&v>0&&v<=20?{topic:'whatIf',sets:off?-v:v,muscle:part}:null}
   x=m(new RegExp('\\b(?:train|trained|lift|lifted|work(?:ed)? out|workout|go|went|do|did)\\b.*?\\b'+NUM+' (?:days?|times|workouts?)\\b'));
   if(x&&!re(/\b(calories|kcals?|cals?)\b/)){const v=num(x[1]);return Number.isInteger(v)?{topic:'whatIf',days:v}:null}
   x=m(/\b(\d{2,5}) ?(more |fewer |less |extra |additional )?(?:k?cals?|calories|kcal)\b(?: ?(more|less|fewer|extra))?/);
   if(x){const v=+x[1],w=(x[2]||x[3]||'').trim(),down=/less|fewer/.test(w)||re(/\b(cut|cutting|drop|dropped|dropping|remove|removed|reduce|reduced)\b/)&&!re(/\bto \d/)&&v<=1000,up=/more|extra|additional/.test(w)||re(/\badd(ed|ing)?\b/);return down?{topic:'whatIf',change:-v}:up?{topic:'whatIf',change:v}:{topic:'whatIf',kcal:v}}
   return null;
  }
  if(re(/\b(week(ly)? (review|recap|summary|check.?in|report)|(review|recap|summari[sz]e|sum up) (my |the |this |last )*week|how (was|is|did) (my|this|last) week\b(?!end)|how did i do (this|last) week|what should i (focus|work) on)\b/)&&!/\bhow (was|is|did) (my|this|last) week\S* \w*(protein|calorie|carb|fat|weight)/.test(t))return {topic:'weekReview'};
  if(re(/\b(why|how come|what is causing|what caused|reason)\b/)){
   const lift=help.lift(t,D);
   if(re(/\b(weight|scale|weigh|heavier|lighter|pounds|lbs?)\b/)&&!lift&&!part)return {topic:'whyWeight'};
   if(re(/\b(not|am i not|aren't|isn't|stopped) (losing|gaining|dropping)\b/)&&!lift&&!part&&!re(/\b(strength|muscle)\b/))return {topic:'whyWeight'};
   if(re(/\b(stall\w*|stuck|plateau\w*|progress\w*|going (up|down)|go up|moving|weaker|stronger|drop\w*|lagging|behind|not improving|improv\w*)\b/)&&(lift||re(/\b(lifts?|strength|workouts?|training|numbers)\b/)))return lift?{topic:'whyLift',lift}:{topic:'whyLift'};
  }
  return null;
 }
 /* "why?", "what about chest?" and "and last month?" lean on the question before. Nothing else is remembered. */
 function follow(t,last,D,help){
  if(!last?.topic)return null;
  if(/^(but |and |ok(ay)?,? |so )?(why|how come)( is (that|it|this))?( not)?\s*\??$/.test(t)){
   if(['liftTrend','bestLift','whyLift'].includes(last.topic))return {topic:'whyLift',lift:last.lift};
   if(last.topic==='stalled')return {topic:'whyLift'};
   if(['weightPace','weightAverage'].includes(last.topic))return {topic:'whyWeight'};
   return null;
  }
  const x=t.match(/^(?:and |ok(?:ay)?,? |so )*(?:what about|how about|and|for)\s+(.{2,60}?)\??$/);if(!x)return null;
  const w=help.when(x[1]),part=help.muscle(x[1]),lift=help.lift(x[1],D),food=help.food(x[1]);if(w.error)return null;
  const {days,since,day,only,...keep}=last,time={...(w.days&&{days:w.days}),...(w.since&&{since:w.since}),...(w.day&&{day:w.day}),...(w.only&&{only:w.only})},timed=Object.keys(time).length;
  if(food&&['foodAverage','proteinHit'].includes(last.topic))return {topic:'foodAverage',nutrient:food,...(timed?time:{...(days&&{days}),...(since&&{since}),...(only&&{only})})};
  if(lift&&!(part&&!/ /.test(lift))&&['bestLift','liftTrend','lastTrained','whyLift'].includes(last.topic))return {topic:last.topic,lift};
  if(part&&['volume','exercisesFor','lastTrained'].includes(last.topic))return {topic:last.topic,muscle:part};
  if(part&&last.topic==='whatIf'&&last.sets)return {topic:'whatIf',sets:last.sets,muscle:part};
  if(timed&&['foodAverage','proteinHit','workoutCount'].includes(last.topic))return {...keep,...time};
  if(time.days&&last.topic==='weightAverage')return {topic:'weightAverage',days:time.days};
  return null;
 }

 /* any: one of these is enough. */
 const NEED={whyWeight:['weight'],whyLift:['training'],weekReview:[],burn:['food','weight','burn']},ANY=['weight','food','training'];
 const needs=q=>q.topic==='whatIf'?(q.sets||q.days?['training']:q.kcal<FLOOR?[]:['food','weight','burn']):NEED[q.topic]||[];
 const RUN={whyWeight,whyLift,whatIf,weekReview,burn};
 const allowed=(q,can)=>Object.hasOwn(RUN,q?.topic||'')&&needs(q).every(k=>can[k])&&(q.topic!=='weekReview'||ANY.some(k=>can[k]));
 const answer=(q,D,say=d=>d)=>allowed(q,D.can)?RUN[q.topic](q,D,say):null;
 const EXAMPLES=[['Reasons and what-ifs',[[{topic:'weekReview'},'How was my week?'],[{topic:'whyWeight'},'Why did my weight change?'],[{topic:'whyLift'},'Why is my lift stuck?'],[{topic:'whatIf',change:200},'What if I ate 200 more calories a day?'],[{topic:'whatIf',lb:-1},'How much should I eat to lose 1 lb a week?'],[{topic:'whatIf',sets:2},'What if I add 2 sets for chest?'],[{topic:'whatIf',days:3},'What if I train 3 days a week?'],[{topic:'burn'},'What is my daily burn?']]]];
 const offered=can=>EXAMPLES.map(([t,qs])=>[t,qs.filter(([q])=>allowed(q,can))]).filter(([,qs])=>qs.length);
 return Object.freeze({match,follow,answer,allowed,needs,offered,line});
})();

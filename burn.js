/* Daily burn (Adaptive Maintenance, FITCO-BURN-01, release A): what someone really burns in a day, worked out from the food
   they logged and how their weight moved. The math, and nothing else. It reads what it is given and returns an answer. It never
   saves, sends, shows or changes anything, and it has no idea what a target should be.
   Every day is a yyyy-mm-dd text. A weigh-in is that morning's, so it reflects food through the day before. */
(root=>{
 'use strict';
 const RULES=Object.freeze({
  perLb:3500,             // calories in a pound of body weight, an approximation
  longest:35,shortest:21, // days in the window
  steady:28,              // under this, the answer is marked early
  settle:5,bigChange:250, // skip a new phase's first days when its calories moved this much: that is water, not tissue
  short:.65,high:3,       // a day outside these shares of the person's own usual day is left out
  meals:2,food:16,foodShare:.75,
  weighIns:10,endWeek:3,  // weigh-ins in all, and in each of the first and last 7 days
  typo:5,                 // pounds away from the weigh-ins around it
  tightest:75,            // the range never claims to be closer than this
  handGap:150,            // more than this from the by-hand answer: say they don't agree yet
  low:1000,most:6000      // outside this the log and the scale don't fit together, so no number
 });
 const DAY=864e5,OK=/^\d{4}-\d{2}-\d{2}$/;
 // Days are counted as whole numbers inside, so clock changes and time zones cannot matter.
 const no=d=>Math.floor(Date.parse(d+'T12:00:00Z')/DAY),name=n=>new Date(n*DAY+DAY/2).toISOString().slice(0,10);
 const isDay=d=>typeof d==='string'&&OK.test(d)&&Number.isFinite(no(d))&&name(no(d))===d;
 const mean=a=>a.reduce((s,x)=>s+x,0)/a.length,median=a=>{const s=[...a].sort((x,y)=>x-y),m=s.length>>1;return s.length%2?s[m]:(s[m-1]+s[m])/2};
 const ten=x=>Math.round(x/10)*10,tenth=x=>Math.round(x*10)/10,byDay=(a,b)=>a.day<b.day?-1:a.day>b.day?1:0;
 const number=v=>{if(v===''||v==null||typeof v==='boolean')return null;const n=typeof v==='number'?v:Number(String(v).replace(/,/g,'').trim()||NaN);return Number.isFinite(n)?n:null};

 /* The app's rows, as they sit on the phone, turned into what estimate() needs.
    entries: FoodEntries. daily: Daily. phases: Phases. normal: makes any stored date yyyy-mm-dd (normDate).
    confirmed: is this booked food confirmed (FoodKit.confirmed)? marks: {day:'full'|'short'}. start: a fresh start day. */
 function read({entries=[],daily=[],phases=[],normal=d=>d,confirmed=e=>!e.bookingId,marks={},start=''}={}){
  const days=new Map(),day=d=>{const n=normal(d);return isDay(n)?n:null};
  for(const e of entries){
   const d=day(e?.day),kcal=number(e?.kcal);if(!d||kcal==null||kcal<0)continue;
   const x=days.get(d)||{day:d,kcal:0,meals:new Set(),waiting:false};days.set(d,x);
   if(!confirmed(e)){x.waiting=true;continue}
   if(kcal>0){x.kcal+=kcal;x.meals.add(String(e.meal??''))}
  }
  const food=[...days.values()].filter(x=>x.kcal>0||x.waiting).map(x=>({day:x.day,kcal:x.kcal,meals:x.meals.size,...(x.waiting?{waiting:true}:{}),...(Object.hasOwn(marks,x.day)&&/^(full|short)$/.test(marks[x.day])?{mark:marks[x.day]}:{})})).sort(byDay);
  const scale=new Map();for(const r of daily){const d=day(r?.date),lb=number(r?.weight);if(d&&lb>50&&lb<500)scale.set(d,{day:d,lb})}
  const steps=new Map();for(const p of phases){const d=day(p?.startDate);if(d)steps.set(d,{start:d,kcal:number(p.kcal)})}  // two on one day: the later row is the one the app uses
  const from=day(start);
  return {food,weighIns:[...scale.values()].sort(byDay),phases:[...steps.values()].sort((a,b)=>a.start<b.start?-1:1),...(from?{start:from}:{})};
 }

 /* Checked, sorted and numbered once, so a long line on the screen does not repeat the work. */
 function ready(D){
  const list=(a,ok)=>(Array.isArray(a)?a:[]).filter(x=>x&&isDay(x.day)&&ok(x)).map(x=>({...x,n:no(x.day)})).sort((a,b)=>a.n-b.n),by=new Map();
  for(const p of Array.isArray(D?.phases)?D.phases:[])if(p&&isDay(p.start))by.set(no(p.start),p.kcal??null);
  return {food:list(D?.food,f=>f.kcal>0||f.waiting),scale:list(D?.weighIns,w=>w.lb>0),phases:[...by].sort((a,b)=>a[0]-b[0]),start:isDay(D?.start)?no(D.start):null};
 }
 /* The first day that may count: a fresh start, or 5 days into a phase whose calories moved by 250 or more. */
 function begin(P,day){
  let from=P.start!=null&&P.start<=day?P.start:-Infinity;
  for(let i=1;i<P.phases.length&&P.phases[i][0]<=day;i++){const [n,kcal]=P.phases[i],was=P.phases[i-1][1];if(kcal!=null&&was!=null&&Math.abs(kcal-was)>=RULES.bigChange)from=Math.max(from,n+RULES.settle)}
  return from;
 }
 /* Why one food day does not count, or nothing when it does. */
 const reason=(f,usual)=>f.mark==='short'?'marked':!(f.kcal>0)?'booked':f.mark==='full'?'':f.waiting?'booked':f.meals<RULES.meals?'meals':f.kcal<RULES.short*usual?'short':f.kcal>RULES.high*usual?'high':'';

 /* One window: does it hold enough, and what does it say? */
 function look(food,scale,from,day){
  const days=day-from,rows=food.filter(f=>f.n>=from),real=rows.filter(f=>f.kcal>0),usual=real.length?median(real.map(f=>f.kcal)):0;
  const left=[],used=[];for(const f of rows){const why=reason(f,usual);if(why)left.push({day:f.day,why});else used.push(f)}
  const near=scale.filter(w=>w.n>=from),odd=[],points=[];
  for(const w of near){const others=near.filter(x=>x!==w&&Math.abs(x.n-w.n)<=5).map(x=>x.lb);if(others.length>=3&&Math.abs(w.lb-median(others))>RULES.typo)odd.push(w.day);else points.push({x:w.n-from,lb:w.lb})}
  const first=points.filter(p=>p.x<7),last=points.filter(p=>p.x>days-7),need={days:RULES.shortest,food:Math.max(RULES.food,Math.ceil(RULES.foodShare*days)),weighIns:RULES.weighIns,lastWeek:RULES.endWeek};
  const base={from:name(from),days,counted:used.length,left,weighIns:points.length,lastWeek:last.length,odd,need};
  if(days<RULES.shortest)return {ready:false,why:'days',...base};
  if(used.length<need.food)return {ready:false,why:'food',...base};
  if(points.length<need.weighIns||first.length<RULES.endWeek||last.length<RULES.endWeek)return {ready:false,why:'scale',...base};
  // A straight line through every weigh-in, so no single morning decides it.
  const mx=mean(points.map(p=>p.x)),my=mean(points.map(p=>p.lb)),xx=points.reduce((s,p)=>s+(p.x-mx)**2,0),slope=points.reduce((s,p)=>s+(p.x-mx)*(p.lb-my),0)/xx;
  const spread=Math.sqrt(points.reduce((s,p)=>s+(p.lb-my-slope*(p.x-mx))**2,0)/(points.length-2)),eaten=mean(used.map(f=>f.kcal)),raw=eaten-slope*RULES.perLb;
  if(!(raw>=RULES.low&&raw<=RULES.most))return {ready:false,why:'unlikely',...base};
  // 1.28 covers about 8 in 10. 1.6 is there because a watery morning is usually followed by another.
  const range=Math.max(RULES.tightest,1.28*1.6*spread/Math.sqrt(xx)*RULES.perLb);
  const hand=eaten-(mean(last.map(p=>p.lb))-mean(first.map(p=>p.lb)))/(mean(last.map(p=>p.x))-mean(first.map(p=>p.x)))*RULES.perLb;
  return {ready:true,...base,eaten:Math.round(eaten),startLb:tenth(my-slope*mx),endLb:tenth(my+slope*(days-mx)),lbPerWeek:Math.round(slope*700)/100,raw,burn:ten(raw),low:ten(raw-range),high:ten(raw+range),byHand:ten(hand),agrees:Math.abs(hand-raw)<=RULES.handGap,early:days<RULES.steady};
 }

 /* The answer for one morning. Food counts through the day before. Not ready: why is none, days, food, scale or unlikely. */
 const nothing=(why,from='')=>({ready:false,why,from,days:0,counted:0,left:[],weighIns:0,lastWeek:0,odd:[],need:{days:RULES.shortest,food:RULES.food,weighIns:RULES.weighIns,lastWeek:RULES.endWeek}});
 function answer(P,day){
  const ate=P.food.find(f=>f.kcal>0);if(!ate||ate.n>=day||!P.scale.length||P.scale[0].n>day)return nothing('none');
  const settled=begin(P,day),from=Math.max(settled,day-RULES.longest,ate.n,P.scale[0].n);
  if(from>=day)return {...nothing('days',name(from)),settling:settled>=day};
  const food=P.food.filter(f=>f.n>=from&&f.n<day),scale=P.scale.filter(w=>w.n>=from&&w.n<=day);
  // The longest window that holds enough. A gap in the log at the start must not block a good stretch after it.
  const whole=look(food,scale,from,day);if(whole.ready||whole.why==='days'||whole.why==='unlikely')return whole;
  for(let a=from+1;a<=day-RULES.shortest;a++){const r=look(food,scale,a,day);if(r.ready)return r}
  return whole;
 }
 const brief=(r,day)=>({day:name(day),burn:r.burn,low:r.low,high:r.high,early:r.early});
 function estimate(D,day){return isDay(day)?answer(ready(D),no(day)):nothing('none')}
 /* The answer for each of the last mornings, oldest first, for the line on the screen. */
 function history(D,day,days=84){if(!isDay(day))return [];const P=ready(D),end=no(day),out=[];for(let n=end-Math.max(0,Math.min(182,Math.floor(days)||0));n<=end;n++){const r=answer(P,n);if(r.ready)out.push(brief(r,n))}return out}
 /* When there is no answer today, the last one there was, so a new phase does not wipe it from the screen. */
 function latest(D,day,back=60){if(!isDay(day))return {now:nothing('none'),last:null};const P=ready(D),end=no(day),now=answer(P,end);if(!now.ready)for(let n=end-1;n>=end-back;n--){const r=answer(P,n);if(r.ready)return {now,last:brief(r,n)}}return {now,last:null}}

 const api=Object.freeze({RULES,read,estimate,history,latest});
 if(typeof module==='object'&&module.exports)module.exports=api;else root.FitBurn=api;
})(typeof window==='object'?window:globalThis);

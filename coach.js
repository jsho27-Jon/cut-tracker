/* Ask the Coach: more questions (switch: coachQuestions). Plain rules on this phone
   work out what was asked. External wording help is paused: unknown text must never
   leave the phone. Offer local question choices instead. */
window.FitCoach=(()=>{
 'use strict';
 const A=window.CoachAnswers,FACTS=window.CoachFacts;
 const COUNT={a:1,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,twelve:12,fourteen:14,twenty:20,thirty:30,sixty:60,ninety:90,couple:2},SPAN={day:1,week:7,month:30,year:365};
 const clean=t=>String(t||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[’‘`]/g,"'").replace(/(\d),(?=\d{3}\b)/g,'$1').replace(/what's/g,'what is').replace(/\s+/g,' ').trim();

 /* ---------- questions this app must not answer with numbers ---------- */
 const CARE=[
  [/\b(kill(ing)? myself|suicid\w*|end(ing)? my life|(hurt|harm|cut)(ing)? myself|self.?harm\w*|want to die|don'?t want to (live|be here))\b/,{head:'Please talk to someone now',points:['I am an app and can’t help with this, but people can. In the US, call or text 988 at any time. Anywhere else, call your local emergency number.','If you can, tell someone near you how you feel today.']}],
  [/\b(purg(e|ed|ing)|throw(ing)? up|vomit\w*|laxatives?|starv(e|ed|ing) myself|bing(e|ed|ing)|make myself sick)\b/,{head:'This is not one for an app',points:['That sounds hard, and you deserve real help with it. A doctor is a good first person to tell. In the US, the National Alliance for Eating Disorders runs a free helpline.','You can put your food log away while you do that.']}],
  [/\b(chest pains?|can'?t breathe|short(ness)? of breath|passed out|faint(ed|ing)?|heart attack|stroke)\b/,{head:'Stop, and get medical help',points:['Call your local emergency number now if you have chest pain, trouble breathing, or you passed out. Do not train until a doctor says it is safe.']}],
  [/\b(hurts?|hurting|pains?|painful|injur\w*|torn|tore|sprain\w*|strain(ed)?|numb\w*|tingl\w*|dizzy|hernia|surgery|pregnan\w*|breastfeed\w*|diabet\w*|insulin|kidneys?(?! beans?)|blood pressure|medications?|medicines?|meds|ozempic|wegovy|semaglutide|tirzepatide|steroids?|trt|testosterone|sarms?|peptides?|clen\w*|dnp)\b/,{head:'Ask a doctor about this one',points:['I only know your log, so I can’t answer questions about pain, injuries, health conditions or medicines.','If a lift hurts, stop doing it until someone has looked at it.']}],
  [/\b(crash diet|water (cut|fast)|dry fast|starvation)\b|\b([1-9]\d\d|1[01]\d\d) ?(k?cals?|calories|calorie) ?((a|per|each|every) day|daily|diet)\b/,{head:'I can’t help with very low calories',points:['Eating that little can cost you muscle and make you ill. A doctor or dietitian can plan a safe pace with you.']}]
 ];
 // "I hurt myself benching" is an injury. "I want to hurt myself" is not. When it could be either, it is treated as the serious one.
 const GYM=/\b(hurt|injured|cut|strained) myself\b.*\b(gym|bench\w*|squat\w*|deadlift\w*|lift\w*|row\w*|press\w*|curl\w*|train\w*|work(ing)? ?out\w*|workout)\b/,WANT=/\b(want|wanna|going to|gonna|think\w*|thought\w*|urges?|feel\w*|tempted|plan\w*|might|could|should)\b/;
 const care=q=>{const t=clean(q);return GYM.test(t)&&!WANT.test(t)?CARE[3][1]:CARE.find(([re])=>re.test(t))?.[1]||null};

 /* ---------- step 1: rules on this phone ---------- */
 function when(t){
  const out={};
  if(/\bweek-?ends?\b/.test(t))out.only='weekend';else if(/\b(week-?days?|work ?days?)\b/.test(t))out.only='weekday';
  const n=t.match(/\b(\d+(?:\.\d+)?|a couple(?: of)?|[a-z]+)[ -]?(day|week|month|year)s?\b/g)||[],found=[];
  for(const x of n){const m=x.match(/^(\d+(?:\.\d+)?|[a-z]+(?: couple)?)(?: of)?[ -]?(day|week|month|year)s?$/);if(!m)continue;const v=/^\d/.test(m[1])?+m[1]:COUNT[m[1].replace('a couple','couple')];if(v!=null&&!/\b(a|per) (day|week)$/.test(x))found.push(v*SPAN[m[2]])}
  if(found.length>1)return {...out,error:'period'};
  if(found.length){if(!Number.isInteger(found[0])||found[0]<1||found[0]>365)return {...out,error:'range'};return {...out,days:found[0]}}
  const m=t.match(/\b(this|last|past|previous) (week|month|year)\b/);
  if(m)return m[1]==='this'&&m[2]!=='year'?{...out,since:m[2]}:{...out,days:SPAN[m[2]]};
  if(/\byesterday\b/.test(t))out.day='yesterday';else if(/\btoday\b/.test(t))out.day='today';
  return out;
 }
 const muscle=t=>FACTS.MUSCLES.find(m=>m.re.test(t))?.name;
 /* The lift somebody named: the longest run of words that fits a known exercise. */
 const SKIP=new Set('a an the my your our for of in on to do does did is are was with and or i me what which how many sets set best max pr pb record weight weights heaviest strongest going up down exercise lift lifts work train trained last time when mev mrv mav should increase increasing getting stronger progress progressing trend estimated 1rm one rep reps ever have been long since any more much per week day it need needs'.split(' '));
 function lift(t,D){
  const words=t.replace(/[^a-z0-9°'\- ]/g,' ').split(/\s+/).filter(Boolean);
  for(let n=Math.min(6,words.length);n;n--)for(let i=0;i+n<=words.length;i++){
   const run=words.slice(i,i+n);if(SKIP.has(run[0])||SKIP.has(run.at(-1)))continue;
   const text=run.join(' ');if(n===1&&(muscle(text)||text.length<3||/^(machine|cable|barbell|seated|incline|weighted|db|dumbbell|single|overhead|front|back|side|rear|upper|lower|leg|arm|chest|hip|speed|standing|lying)$/.test(text)))continue;
   if(A.findLift(text,D))return text;
  }
 }
 const FOODS=[['protein',/\bproteins?\b/],['carbs',/\b(carbs?|carbohydrates?)\b/],['fiber',/\bfib(er|re)\b/],['fat',/\bfats?\b(?! loss)/],['kcal',/\b(calories?|calorys?|kcals?|cals?|calorie|energy intake|food|eat|eating|ate|intake)\b/]];
 /* Returns {topic, …}. No topic means it is not sure, and it says so instead of guessing. */
 function understand(text,D){
  const t=clean(text);if(!t)return {error:'empty'};
  const v1=window.FitAsk.parse(text);if(!v1.error)return {topic:'weightAverage',days:v1.days};
  const w=when(t),has=re=>re.test(t),part=muscle(t),name=lift(t,D),food=FOODS.filter(([,re])=>re.test(t)).map(([k])=>k);
  const avg=has(/\b(average|averaged|averages|avg|mean|typical|typically|usual|usually|per day|a day|daily|each day)\b/),ask=has(/\b(what|which|give|some|good|best|ideas?|examples?|suggest\w*|recommend\w*|list|show|need)\b/),drill=has(/\b(exercises?|movements?|lifts?|workouts? for|machines?)\b/);
  const training=has(/\b(volume|sets|training|train|workouts?|lifting|lifts?|strength|stronger|tonnage)\b/);
  const pick=(topic,o={})=>w.error&&['foodAverage','proteinHit','workoutCount'].includes(topic)?{error:w.error}:{topic,...o};
  if(has(/\b(mev|mrv|mav)\b|minimum effective|maximum (recoverable|adaptive)|max recoverable|volume landmarks?|\bhow many (hard |weekly |working |total )?sets\b|\b(enough|too many|too much|more|weekly) (sets|volume)\b|sets (a|per|each) week/)&&!has(/\b(did|have) i (do|done|did|log)\b/)&&!food.includes('kcal'))
   return pick('volume',name&&!(part&&!/ /.test(name))?{lift:name}:part?{muscle:part}:{});
  if(food.length&&training&&has(/\bcorr?[ei]l\w*|\brelat\w*|\bconnect\w*|\blink\w*|\baffect\w*|\bimpact\w*|\bmatch\w*|\bcompar\w*|\bmove together|\btrack with|\binfluence\w*|\bversus\b|\bvs\b/))return pick('link');
  if(has(/\b(macros?|macronutrients?|carbs?|fats?|calories)\b/)&&has(/\b(should|adjust|change|shift|need|enough|more|less|cycle|better|raise|lower)\b/)&&has(/\b(perform\w*|strength|stronger|gym|energy|training|train|lift|lifts|lifting|workouts?)\b/)&&!avg)return pick('macros');
  if(has(/\bmacros?\b/)&&has(/\b(should|adjust|change|shift|right|good|ok|okay)\b/)&&!avg)return pick('macros');
  if(has(/\b(when|how long|last time|days since)\b/)&&has(/\b(last|since|ago)\b/)&&(part||name)&&!has(/\b(goal|reach)\b/))return pick('lastTrained',name&&!(part&&!/ /.test(name))?{lift:name}:{muscle:part});
  if(food.includes('protein')&&has(/\b(hit|hitting|reach|reached|reaching|meet|met|meeting|enough|short|missed|miss)\b/)&&!has(/\b(ways?|ideas?|foods?|snacks?|how (do|can|to))\b/))return pick('proteinHit',w);
  if(food.includes('protein')&&!avg&&has(/\b(more|easy|easier|ways?|ideas?|sources?|foods?|snacks?|get|increase|examples?|high|cheap|quick|add|boost)\b/))return pick('proteinIdeas');
  if(food.length&&!has(/\b(burn|burned|burning|should|need|target|goal)\b/)&&(avg||has(/\bhow (many|much)\b/)||w.days||w.since||w.day||w.only))return name&&!avg?{error:'topic'}:pick('foodAverage',{nutrient:food[0],...w});
  if(has(/\b(stall\w*|plateau\w*|stuck|push (harder|more)|pushing (harder|more)|lagging|weak ?points?|not (improving|progressing|moving|growing|going up)|stopped (improving|progressing|moving)|behind)\b/)&&!has(/\b(weight loss|scale|losing)\b/))return name&&!has(/\blifts\b|\bwhich\b/)?pick('liftTrend',{lift:name}):pick('stalled');
  if(has(/\b(change|changing|switch|switching|swap|new|different|modify|adjust|update|replace|working|keep|right|good|time for)\b/)&&has(/\b(workouts?|programs?|routines?|plan|split|training|programming)\b/)&&!drill)return pick('changeWorkout');
  if(has(/\bhow (many|often)\b/)&&has(/\b(workouts?|sessions?|train|trained|training|gym|lift|lifted|work out|worked out)\b/)||has(/\bworkouts?\b/)&&(w.days||w.since)&&!drill&&!has(/\b(change|best)\b/))return pick('workoutCount',w);
  if(name&&!avg){
   if(has(/\b(best|max|maxes|pr|prs|pb|record|1rm|1 rep max|one rep max|heaviest|strongest|how strong|how much (can|do) i)\b/))return pick('bestLift',{lift:name});
   if(has(/\b(going up|go up|gone up|up or down|trend\w*|progress\w*|improv\w*|stronger|weaker|increas\w*|gaining|moving|dropping|doing)\b/))return pick('liftTrend',{lift:name});
  }
  if(part&&!avg&&(has(/\b(exercises?|movements?|machines?|workouts? for)\b/)||(drill||has(/\b(work|works|hit|hits|train|trains|training|target|targets|grow|build|bigger)\b/))&&(ask||has(/\bhow (do|can|to|should)\b/))))return pick('exercisesFor',{muscle:part});
  if(!name&&!part&&!food.length&&!avg&&has(/\b(weight|weigh|losing|lose|lost|gain|gaining|gained|goal|cut|bulk|pounds|lbs?|scale)\b/)&&has(/\b(faster|slower|pace|rate|when|reach|hit|fast|quickly|trend\w*|on track|than|going|how much|too)\b/))return pick('weightPace');
  if(w.error)return {error:w.error};
  return {error:'topic'};
 }

 /* Reasons, what-ifs and the weekly review (coach-insight.js) use the same finders. insight is null when that switch is off. */
 const HELP={when,muscle,lift,food:t=>FOODS.find(([,re])=>re.test(t))?.[0]};
 function read(text,D,insight,last){
  const t=clean(text);if(insight&&t){const q=insight.match(t,D,HELP)||insight.follow(t,last,D,HELP);if(q)return q}
  return understand(text,D);
 }

 /* ---------- the questions to tap ---------- */
 const EXAMPLES=[
  ['Training',[['stalled','What lifts are stalled, and which should I push harder?'],['changeWorkout','Should I change my workout?'],['volume','How many sets does each muscle need?'],['volume','What is MEV and MRV for bench press?'],['exercisesFor','What are good exercises for hamstrings?'],['bestLift','What is my best bench press?'],['liftTrend','Is my squat going up?'],['lastTrained','When did I last train legs?'],['workoutCount','How many workouts did I do this month?']]],
  ['Food',[['foodAverage','What are my average calories over the last 30 days?'],['proteinHit','Did I hit my protein this week?'],['proteinIdeas','What are easy ways to get more protein?'],['macros','Should I adjust my macros for performance?'],['link','Do my calories correlate to my volume?']]],
  ['Weight',[['weightPace','Am I losing faster than last month?'],['weightPace','When will I hit my goal?'],['weightAverage','What was my average weight over the last 60 days?']]]
 ];
 const offered=can=>EXAMPLES.map(([t,qs])=>[t,qs.filter(([k])=>A.allowed(k,can))]).filter(([,qs])=>qs.length);
 /* The closest questions on the list, by shared words. */
 function closest(text,can,more=[]){
  const stem=s=>new Set(clean(s).split(/[^a-z]+/).filter(w=>w.length>2&&!/^(what|which|the|and|are|was|did|does|for|over|last|should|have|how|many|days|with|you|can|this|that|good|need)$/.test(w)).map(w=>w.slice(0,5))),mine=stem(text),all=[...more,...offered(can)].flatMap(([,q])=>q.map(([,x])=>x));
  return all.map(q=>[q,[...stem(q)].filter(w=>mine.has(w)).length]).sort((a,b)=>b[1]-a[1]).slice(0,3).filter(([,n],i)=>n||i<3).map(([q])=>q);
 }
 /* Never trust the words from outside: only the list, whole days, known muscles, and a lift the person typed. */
 function checked(o,text,can){
  if(!o||typeof o!=='object'||!Object.hasOwn(A.NEED,o.topic))return null;
  const q={topic:o.topic};
  if(Number.isInteger(o.days)&&o.days>=1&&o.days<=365)q.days=o.days;
  if(['week','month'].includes(o.since)&&!q.days)q.since=o.since;
  if(['today','yesterday'].includes(o.day)&&!q.days&&!q.since)q.day=o.day;
  if(['weekend','weekday'].includes(o.only))q.only=o.only;
  if(['kcal','protein','carbs','fat','fiber'].includes(o.nutrient))q.nutrient=o.nutrient;
  const m=A.muscleOf(o.muscle);if(m)q.muscle=m.name;
  if(typeof o.lift==='string'&&o.lift.length<=60&&A.tidy(o.lift)&&A.tidy(o.lift).split(' ').every(w=>A.tidy(text).split(' ').includes(w)))q.lift=o.lift;
  if(['bestLift','liftTrend'].includes(q.topic)&&!q.lift)return null;
  if(q.topic==='exercisesFor'&&!q.muscle||q.topic==='lastTrained'&&!q.muscle&&!q.lift)return null;
  return q;
 }

 /* ---------- the pop-up ---------- */
 const trouble={empty:'Type a question first.',period:'Ask about one stretch of time, such as the last 30 days.',range:'Pick a whole number from 1 to 365 days.',topic:'I’m not sure what you mean. Try one of these:'};
 const OFF={food:'Food',weight:'Weight and waist',training:'Workouts',burn:'Daily burn'};
 let turn=0,watch=null;
 /* The account, Sheet or access may have changed: an answer worked out before that goes away. */
 const recheck=()=>watch?.();
 /* insight: window.CoachInsight, or null when it is off. first: a question to answer right away.
    fence: names whose log this is right now, or '' when that isn't certain. An answer shows only if it is the same before and after reading. */
 function open({modal,esc,today,say,load,can,wording,insight=null,first='',fence=null}){
  let last=null;const more2=()=>insight?.offered(can())||[];
  const chips=qs=>'<div class="coach-next">'+qs.map(q=>'<button type="button" class="coach-q" data-coach="'+esc(q)+'">'+esc(q)+'</button>').join('')+'</div>';
  const list=()=>'<div class="coach-list">'+[...more2(),...offered(can())].map(([t,qs])=>'<h3>'+esc(t)+'</h3>'+chips(qs.map(q=>q[1]))).join('')+'</div>';
  modal('<h2>Ask the Coach</h2><p class="coach-intro">Answers come from your own log. Nothing changes in your plan.</p><form id="ask" class="coach"><label for="ask-q">Your question</label><div class="coach-box"><input id="ask-q" maxlength="160" autocomplete="off" enterkeyhint="go" placeholder="What lifts are stalled?"><button class="action primary" type="submit">Ask</button></div></form><div id="ask-a" class="coach-a" aria-live="polite"></div><details id="coach-more" open><summary>Questions you can ask</summary>'+list()+'</details><p id="coach-help"></p>');
  const form=document.querySelector('#ask'),box=form.querySelector('#ask-q'),out=document.querySelector('#ask-a'),more=document.querySelector('#coach-more'),help=document.querySelector('#coach-help'),root=form.parentElement;root.classList.remove('coach-done');
  const rows=a=>'<ul class="coach-rows">'+a.map(r=>'<li><span>'+esc(r.name)+'</span>'+(r.value?'<b>'+esc(r.value)+'</b>':'')+(r.text?'<small>'+esc(r.text)+'</small>':'')+'</li>').join('')+'</ul>';
  const paras=a=>(a||[]).map(p=>'<p>'+esc(p)+'</p>').join('');
  const show=(html,done=true)=>{out.innerHTML=html;if(done){more.open=false;root.classList.add('coach-done');const d=form.closest('dialog');if(d)d.scrollTop=0}};
  const unsure=(text,why)=>show('<p class="ask-no">'+esc(why||trouble.topic)+'</p>'+chips(closest(text,can(),more2())));
  const paint=a=>show('<p class="coach-as">'+esc(a.as||'')+'</p><strong>'+esc(a.head)+'</strong>'+(a.sub?'<p class="coach-sub">'+esc(a.sub)+'</p>':'')+(a.rows?.length?rows(a.rows):'')+(a.groups||[]).map(g=>'<h3>'+esc(g.title)+'</h3>'+(g.rows.length?rows(g.rows):'<p>'+esc(g.none||'')+'</p>')).join('')+paras(a.points)+(a.foot?'<p class="coach-foot">'+esc(a.foot)+'</p>':'')+(a.next?.length?'<h3>Ask next</h3>'+chips(a.next):''));
  function tellHelp(){help.innerHTML='External wording help is paused for privacy. Your questions stay on this phone. Pain and illness guidance and the questions you can tap still work.'+(wording?.choice?.()&&wording?.revoke? ' <button type="button" class="link" id="coach-help-revoke">Forget wording permission</button>':'')}
  function v1(q,D){const a=window.FitAsk.answer('average weight last '+q.days+' days',{rows:D.weighIns,today:today(),say});return a.none?{as:'Average weight, last '+q.days+' days',head:'No weigh-ins',points:[a.none]}:{as:'Average weight, last '+q.days+(q.days===1?' day':' days'),head:a.big,sub:a.also+' · '+a.span,rows:[],points:[a.days+'.',...(a.note?[a.note]:[])],next:can().weight?['Am I losing faster than last month?']:[]}}
  let shown=fence?.()||'';
  /* The scope remains recorded even while another question is loading. Clearing it at dispatch would leave the earlier follow-up memory alive. */
  const wipe=()=>{turn++;shown=fence?.()||'';last=null;box.value='';out.innerHTML='<p class="ask-no">Your account, Sheet or access changed. Ask again.</p>';root.classList.remove('coach-done');more.open=true;more.querySelector('.coach-list').outerHTML=list()};
  watch=fence?()=>{if(form.isConnected&&fence()!==shown)wipe()}:null;
  async function run(text){
   const now=++turn,live=()=>form.isConnected&&now===turn&&(!fence||form.closest('dialog')?.open!==false),urgent=care(text),at=fence?.();
   if(fence&&at!==shown){wipe();if(!urgent)return}
   if(urgent)return paint(urgent);
   if(fence&&!at)return wipe();
   let D;try{out.innerHTML='';D=await load()}catch(e){if(live()){if(fence&&fence()!==at)return wipe();show('<p class="ask-no">'+esc(e.message)+'</p>',false)}return}
   if(!live())return;
   if(fence&&fence()!==at)return wipe();
   shown=at||'';
   const q=read(text,D,insight,last);
   // DS-02: not recognizing a question is not a safe basis for transmitting it.
   // No external send or consent prompt, even when old wording flags/consent are on.
   if(q.error)return q.error==='topic'?unsure(text):show('<p class="ask-no">'+esc(trouble[q.error])+'</p>',false);
   const own=insight&&!Object.hasOwn(A.NEED,q.topic);
   const missing=(own?insight.needs(q):A.NEED[q.topic]).filter(k=>!can()[k]);
   if(missing.length)return unsure(text,'That needs '+missing.map(k=>OFF[k]).join(' and ')+', which is off for you. Try one of these:');
   if(q.topic==='weightAverage'&&!q.days)q.days=30;
   const a=q.topic==='weightAverage'?v1(q,D):own?insight.answer(q,D,say):A.answer(q,D,say);
   if(a){last=q;paint(a)}else unsure(text);
  }
  form.onsubmit=e=>{e.preventDefault();const t=box.value;if(!clean(t))return show('<p class="ask-no">'+trouble.empty+'</p>',false);box.blur();return run(t)};
  root.addEventListener('click',e=>{const b=e.target.closest?.('[data-coach]');if(b&&form.isConnected){box.value=b.dataset.coach;run(box.value)}else if(e.target.id==='coach-help-revoke'){wording?.revoke?.();tellHelp()}});
  tellHelp();
  if(first){box.value=first;run(first)}
 }
 return {understand,read,care,closest,checked,offered,open,recheck,EXAMPLES};
})();

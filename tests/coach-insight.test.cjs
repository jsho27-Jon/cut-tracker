/* Ask the Coach: reasons, what-ifs and the weekly review (switch coachInsight). Expected numbers are worked out by hand. */
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const w={},c=vm.createContext({window:w,document:{},navigator:{},AbortController}),src=fs.readFileSync('coach-insight.js','utf8');
for(const f of ['ask-coach.js','coach-facts.js','coach-answers.js','coach-insight.js','coach.js'])vm.runInContext(fs.readFileSync(f,'utf8'),c);
const {CoachInsight:I,FitCoach:C}=w,T='2026-12-24',back=(n,t=T)=>new Date(Date.parse(t+'T00:00:00Z')-n*864e5).toISOString().slice(0,10),all=a=>JSON.stringify(a),same=(a,b,m)=>assert.deepEqual(JSON.parse(all(a)),b,m);
/* Daily burn comes from the app's own burn.js, never from a second calculation here. Two meals a day, all confirmed. */
const B=require('../burn.js'),burnOf=(D,o={})=>{const entries=D.food.days.flatMap(d=>['a','b'].map(meal=>({day:d.day,meal,kcal:d.kcal/2}))),R=B.read({entries,daily:D.weighIns.map(w=>({date:w.date,weight:w.weight})),...o}),{now,last}=B.latest(R,T);D.can.burn=true;D.burn={loading:false,now,last,reason:now.ready?'':'Reason from the card.',history:[]};return D};
const row=(a,name)=>[...(a.rows||[]),...(a.groups||[]).flatMap(g=>g.rows)].find(r=>r.name===name);
const plan=[['bp','Barbell Bench Press',['Chest'],7],['tbr','T-Bar Row',['Back'],8],['sq','Back Squat',['Quads'],6]].map(([id,name,m,sets])=>({id,name,m,alts:[],lo:6,sets,speed:false}));
function world(o={}){
 const D={today:T,can:{weight:true,food:true,training:true},weighIns:[],burn:null,body:{phase:'cut',goal:[]},patterns:null,food:{days:[],targets:{},plan:{kcal:2300,protein:180,carbs:215,fat:80},left:{},foods:[]},
  training:{program:'Upper / Lower',model:false,easy:false,started:back(90),days:4,perWeek:4,plan,sets:{d:{Chest:7,Back:8,Quads:6},help:{},top:{}},lifts:[],sessions:[]}};
 for(const k in o)if(['training','food','body','can'].includes(k))Object.assign(D[k],o[k]);else D[k]=o[k];return D;
}
const eat=(D,ago,kcal,protein=180,carbs=215)=>{const d=back(ago);D.food.days.push({day:d,kcal,protein,carbs,fat:80,fiber:25});D.food.targets[d]={kcal:2300,protein:180,carbs:215,fat:80}};
/* 2,000 calories a day, losing exactly 1 lb a week: what this person burns is 2,500. */
const steady=(o={},kcal=2000,perWeek=-1,start=200)=>{const D=world(o);for(let i=1;i<=35;i++)eat(D,i,kcal);for(let i=0;i<=35;i++)D.weighIns.push({date:back(i),weight:start-perWeek*i/7});return burnOf(D)};
const work=(ago,sets,o={})=>({day:back(ago),name:'Upper A',easy:false,mine:true,answers:{},checkin:{},...o,sets:Object.entries(sets).flatMap(([id,[lb,r,n]])=>Array.from({length:n},()=>{const e=plan.find(p=>p.id===id);return {ex:id,name:e.name,m:e.m[0],w:lb,r,v:lb*(1+r/30),bw:false}}))});
const life=(id,status,prior,recent,ago=2)=>({id,bw:false,status,prior,recent,pts:[{day:back(ago)}]});
const read=(q,D,last)=>C.read(q,D,I,last),ask=(q,D,last)=>{const r=read(q,D,last);assert.ok(r.topic,q+': '+all(r));const a=I.answer(r,D);assert.ok(a,q+' had no answer: '+all(r));return a};

test('questions reach the right answer',()=>{
 const D=world();for(const [q,r] of [
  ['How was my week?',{topic:'weekReview'}],['weekly review',{topic:'weekReview'}],['how did I do this week',{topic:'weekReview'}],['what should I focus on',{topic:'weekReview'}],
  ['Why did my weight go up?',{topic:'whyWeight'}],['why am I not losing',{topic:'whyWeight'}],['why is the scale stuck',{topic:'whyWeight'}],
  ['Why is my bench press stuck?',{topic:'whyLift',lift:'bench press'}],['why are my lifts stalled',{topic:'whyLift'}],
  ['What if I ate 200 more calories a day?',{topic:'whatIf',change:200}],['what if I eat 300 less calories',{topic:'whatIf',change:-300}],['what if I cut 250 calories',{topic:'whatIf',change:-250}],['what if I ate 2,100 calories',{topic:'whatIf',kcal:2100}],['what if I cut to 1800 calories',{topic:'whatIf',kcal:1800}],
  ['How much should I eat to lose 1 lb a week?',{topic:'whatIf',lb:-1}],['what if I lost half a pound a week',{topic:'whatIf',lb:-.5}],
  ['What if I add 2 sets for chest?',{topic:'whatIf',sets:2,muscle:'Chest'}],['what if I drop 3 sets of quads',{topic:'whatIf',sets:-3,muscle:'Quads'}],['What if I train 3 days a week?',{topic:'whatIf',days:3}],
  ['What is my daily burn?',{topic:'burn'}],['what is my tdee',{topic:'burn'}],['how many calories do I burn',{topic:'burn'}]])same(read(q,D),r,q);
});
test('every old question still gets its old answer, with the switch on or off',()=>{
 const D=world();for(const [,qs] of C.EXAMPLES)for(const [topic,q] of qs){assert.equal(read(q,D).topic,topic,q);same(C.read(q,D,null),JSON.parse(all(C.understand(q,D))),q)}
 for(const q of ['what is the weather','why am I so tired','tell me a joke','what if','why','what about it','what if I quit my job','how was my weekend'])assert.equal(read(q,D).error,'topic',q);
 assert.equal(C.read('why did my weight go up',D,null).topic==='whyWeight',false);
});
test('every offered question has an answer, and only when allowed',()=>{
 const D=steady();D.training.lifts=[life('bp','Plateau',250,248)];
 for(const [,qs] of I.offered(D.can))for(const [q,text] of qs){assert.equal(read(text,D).topic,q.topic,text);assert.ok(I.answer(read(text,D),D)?.head,text)}
 for(const can of [{weight:true},{food:true},{training:true},{weight:true,food:true},{}])for(const [,qs] of I.offered(can))for(const [q] of qs)assert.ok(I.needs(q).every(k=>can[k]),all([can,q]));
 assert.equal(I.offered({}).length,0);assert.ok(!/burn|calories|lose 1 lb/.test(all(I.offered({weight:true,food:true,training:true}))),'no calorie what-ifs without Daily burn');
 const only=world();only.can={training:true};delete only.food;delete only.body;only.training.sessions=[work(2,{bp:[200,8,4]})];const a=all(ask('how was my week?',only));assert.ok(!/calorie|protein|lb"/i.test(a),a);
 const foodOnly=steady();foodOnly.can={food:true};delete foodOnly.training;foodOnly.weighIns=[];assert.ok(ask('how was my week',foodOnly).groups.some(g=>g.title==='Food'));
 assert.equal(I.answer({topic:'whyWeight'},foodOnly),null);assert.equal(I.answer({topic:'whatIf',sets:2,muscle:'Chest'},foodOnly),null);
});
test('what if I ate differently: hand-checked, and only from Daily burn',()=>{
 const D=steady();assert.equal(ask('what if I ate 2500 calories',D).head,'On paper, your weight holds steady');assert.equal(row(ask('what if I ate 2000 calories',D),'Your daily burn').value,'about 2,500');assert.match(ask('what if I ate 2000 calories',D).foot,/not a forecast/);
 assert.equal(ask('what if I ate 2000 calories',D).head,'On paper, you’d be losing 1 lb a week');assert.equal(ask('what if I ate 200 more calories a day',D).head,'On paper, you’d be losing 0.6 lb a week');assert.equal(row(ask('what if I ate 200 more calories a day',D),'You would eat').value,'2,200');
 assert.equal(ask('what if I ate 3000 calories',D).head,'On paper, you’d be gaining 1 lb a week');
 D.burn={now:{ready:true,burn:2300,low:2200,high:2400,eaten:2000,lbPerWeek:-1}};D.can.burn=true;const a=ask('what if I ate 1800 calories',D);assert.equal(a.head,'On paper, you’d be losing 1 lb a week');assert.equal(a.sub,'Likely between 0.8 and 1.2 lb a week');assert.equal(row(a,'Your daily burn').value,'about 2,300');
 assert.match(ask('what if I ate 2350 calories',D).sub,/losing 0.1 and gaining 0.3/);
});
test('numbers on the screen add up',()=>{
 const D=steady();const a=ask('why did my weight change',D),n=x=>parseFloat(row(a,x).value);assert.equal(a.head,'Your average is really down '+Math.abs(Math.round((n('Last 7 days, average')-n('The 7 days before'))*10)/10)+' lb');assert.match(all(a.points),/about 500 calories a day less than your Daily burn estimate/);
 D.burn={now:{ready:true,burn:2300,low:2300,high:2700,eaten:2000,lbPerWeek:-1}};assert.equal(ask('what if I ate 2100 calories',D).sub,'Likely between losing 0.8 lb a week and holding steady');
});
test('eating for a pace, and the goal date',()=>{
 const D=steady({body:{goal:[190,190]}}),a=ask('How much should I eat to lose 1 lb a week?',D);assert.equal(a.head,'About 2,000 calories a day');
 // The 7-day average is 200 + 3/7 = 200.4 lb, so 190 lb is 10.4 weeks away: 73 days.
 assert.match(all(a),new RegExp('reach 190 lb around '+back(-73)));assert.match(all(ask('how much should I eat to gain 0.5 lb a week',D)),/moves you away from your goal/);
 assert.equal(ask('how much should I eat to gain 0.5 lb a week',D).head,'About 2,750 calories a day');
});
test('it never helps with very low calories or a very fast loss',()=>{
 const D=steady();for(const q of ['what if I ate 900 calories','what if I ate 1199 calories','what if I ate 1000 less calories a day'])assert.match(ask(q,D).head,/can’t help with calories that low/,q);
 for(const q of ['what if I ate 900 calories a day','what if I ate 1,100 calories a day'])assert.match(C.care(q).head,/very low calories/,q);
 const low=ask('what if I ate 1200 calories',D);assert.match(all(low),/under 1,500 calories/);assert.match(all(low),/more than 1% of your weight/);
 assert.equal(ask('how much should I eat to lose 3 pounds a week',D).head,'That is too fast for you');assert.equal(ask('how much should I eat to gain 2 pounds a week',D).empty,true);
 const small=steady({},1300,-.5,120);assert.match(ask('how much should I eat to lose 1 lb a week',small).head,/can’t help with calories that low/);
 for(const a of [ask('what if I ate 1600 calories',D),ask('how was my week',small)])for(const q of a.next)assert.ok(!/\b1[0-4]\d\d\b|fewer|less/.test(q),q);
 const tiny=world();for(let i=1;i<8;i++){eat(tiny,i,1100);tiny.food.targets[back(i)].kcal=1300}const r=ask('how was my week',tiny);assert.match(all(r.groups[0]),/please eat more and talk with a doctor/);
});
test('too little data says so instead of guessing',()=>{
 const D=burnOf(world());for(const q of ['what if I ate 2000 calories','how much should I eat to lose 1 lb a week','why did my weight go up','why is my bench press stuck','how was my week','why are my lifts stalled'])assert.equal(ask(q,D).empty,true,q);
 const few=steady();few.food.days=few.food.days.slice(0,15);burnOf(few);const a=ask('what if I ate 2000 calories',few);assert.equal(a.empty,true);assert.match(all(a),/Reason from the card/);
 few.burn.last={burn:2450,day:back(9)};const b=ask('how much should I eat to lose 1 lb a week',few);assert.equal(b.empty,true);assert.match(all(b),/last estimate was about 2,450.*too old to plan with/);assert.ok(!(b.rows||[]).length,'no number to plan with');
 const off=steady();off.can.burn=false;off.burn=null;for(const q of ['what if I ate 2000 calories','what if I ate 200 more calories a day','how much should I eat to lose 1 lb a week','what is my tdee'])assert.equal(I.answer(read(q,off),off),null,q);
 assert.ok(!/than your Daily burn|than you burn/.test(all(ask('why did my weight change',off))),'nothing stands in for it');assert.ok(!all(ask('how was my week',off).next).includes('What if'));
});
test('why the weight moved: one salty night is not fat',()=>{
 const D=steady();D.weighIns[0].weight=203;D.food.days[0]={day:back(1),kcal:2900,protein:180,carbs:380,fat:80};
 const a=ask('why did my weight go up',D);assert.match(a.head,/Mostly water and food, not fat/);assert.equal(row(a,'More carbs than usual yesterday').value,'+165 g');assert.equal(row(a,'More food than usual yesterday').value,'+900 cal');assert.match(row(a,'More food than usual yesterday').text,/about 0.3 lb/);assert.match(all(a.points),/losing 0.9 lb a week/);
 const up=steady({},2700,1);for(let i=8;i<=14;i++)up.food.days.find(d=>d.day===back(i)).kcal=2400;const b=ask('why am I not losing weight',up);assert.equal(b.head,'Your average is really up 1 lb');assert.equal(row(b,'Your calories').value,'+300 a day');
 assert.match(ask('why did my weight change',steady({},2000,0)).head,/holding steady/);
 const fast=steady({},1700,-3);assert.match(all(ask('why did my weight drop',fast)),/more than 1% of your weight/);
 const alone=steady();alone.can={weight:true};delete alone.food;delete alone.training;assert.ok(ask('why did my weight change',alone).head);
});
test('why a lift is stuck: names what is off, and what is fine',()=>{
 const D=world({can:{weight:true}});for(let i=1;i<=21;i++)eat(D,i,1900,120);D.training.lifts=[life('bp','Plateau',250,246)];D.training.sessions=[2,14,26,38].map(n=>work(n,{bp:[200,6,3]},{answers:{bp:[3,1,1,1]}}));
 const a=ask('why is my bench press stuck',D);assert.equal(row(a,'Time between workouts for it').value,'12 days');assert.equal(row(a,'Reps you stop short').value,'3');assert.equal(row(a,'Protein, last 3 weeks').value,'120 of 180 g');assert.equal(row(a,'Calories, last 3 weeks').value,'1,900 of 2,300');assert.equal(row(a,'Still sore or too much').value,'0 of 3');assert.equal(a.head,'4 likely reasons');
 assert.equal(a.groups.find(g=>g.title==='Looks fine').rows.some(r=>r.name==='Chest sets a week'),true);assert.match(all(a.points),/don’t prove it/);
 const cut=steady({},2000,-1);cut.food.targets=Object.fromEntries(cut.food.days.map(d=>[d.day,{kcal:2000,protein:180}]));cut.training.lifts=[life('sq','Plateau',300,299)];cut.training.sessions=[2,5,9,12].map(n=>work(n,{sq:[250,6,3]}));
 assert.equal(ask('why is my squat stuck',cut).head,'You are losing weight. That is enough');
 const up=world();up.training.lifts=[life('bp','Progressing',240,252)];assert.match(ask('why is my bench press stuck',up).head,/isn’t stuck/);
 const noFood=world();noFood.can={training:true};delete noFood.food;delete noFood.body;noFood.weighIns=[];noFood.training.lifts=[life('bp','Plateau',250,246)];assert.ok(!/protein|calorie|weight moved/i.test(all(ask('why is my bench press stuck',noFood))));
});
test('what if I changed my training',()=>{
 const D=world();D.training.sets.top={Chest:{n:7,day:'Upper A'}};const a=ask('what if I add 2 sets for chest',D);assert.equal(row(a,'Then').value,'9 a week');assert.equal(a.head,'Worth trying');assert.match(all(a.points),/Upper A already has 7/);
 assert.equal(ask('what if I add 12 sets for chest',D).head,'Probably too many');assert.equal(ask('what if I drop 5 sets of chest',D).head,'Probably too few');
 const sore=world();sore.training.sessions=[2,5].map(n=>work(n,{bp:[200,6,3]},{checkin:{Chest:4}}));assert.equal(ask('what if I add 2 sets for chest',sore).head,'Not now. Recover first');
 assert.equal(row(ask('what if I train 2 days a week',D),'Chest').value,'7 → 3.5');assert.match(ask('what if I train 2 days a week',D).head,/lose some ground/);assert.match(ask('what if I train 4 days a week',D).head,/your plan now/);assert.equal(ask('what if I train 9 days a week',D).empty,true);
 for(const q of ['what if I add 2 sets for chest','what if I train 2 days a week'])assert.match(all(ask(q,D)),/Nothing changed in your plan/);
});
test('the weekly review: seven finished days, one thing to focus on',()=>{
 const D=steady();for(const d of D.food.days.slice(0,5))d.protein=120;eat(D,0,9000,900);D.training.sessions=[1,3,5].map(n=>work(n,{bp:[200,6,3]}));D.training.lifts=[life('bp','Progressing',240,252),life('sq','Progressing',300,310),life('tbr','Progressing',200,206)];
 const a=ask('how was my week',D);assert.equal(row(a,'Workouts').value,'3 of 4');assert.equal(row(a,'Lifts going up').value,'3 of 3');assert.equal(row(a,'Calories a day').value,'2,000 of 2,300','today is left out');assert.equal(row(a,'Protein a day').value,'137 of 180 g');assert.equal(row(a,'From the week before').value,'−1 lb');
 assert.equal(a.as,'Your week, '+back(7)+' to '+back(1));assert.equal(a.groups[0].rows.length,1);assert.match(a.groups[0].rows[0].text,/Hit your protein more often. You made it on 2 of 7 days, about 43 g short on average\./);assert.match(a.head,/one thing to work on/);
 const good=steady({},2300,0);good.training.sessions=[1,3,5,6].map(n=>work(n,{bp:[200,6,3]}));assert.equal(ask('how was my week',good).head,'A strong week');assert.match(ask('how was my week',good).sub,/every planned workout/);assert.match(ask('how was my week',steady({},2300,0)).sub,/weighed in 7 times/);
 const fast=steady({},1700,-3);assert.match(ask('how was my week',fast).head,/matters more/);assert.match(ask('how was my week',fast).groups[0].rows[0].text,/Eat a little more/);
});
test('daily burn: only with Daily burn on, and honest when it has no number',()=>{
 const D=steady();D.can.burn=false;assert.equal(I.answer({topic:'burn'},D),null);D.can.burn=true;D.burn=null;assert.match(ask('what is my tdee',D).head,/not available/);
 D.burn={loading:true,now:null,last:null,reason:'Your log is still loading.'};assert.match(ask('what is my tdee',D).head,/still loading/);
 D.burn={now:{ready:false,why:'food'},reason:'12 of 16 food days so far.',last:{burn:2450,day:back(9)}};assert.match(all(ask('what is my tdee',D)),/12 of 16 food days so far.*2,450/);
 D.burn={now:{ready:true,burn:2500,low:2400,high:2600,eaten:2000,lbPerWeek:-1,early:true,days:22,agrees:false},history:[{day:back(28),burn:2700}]};const a=ask('what is my tdee',D);assert.equal(a.head,'About 2,500 calories a day');assert.match(all(a),/200 less than four weeks ago/);assert.match(all(a),/22 days so far, and it steadies at 28/);assert.match(all(a),/by-hand check/);assert.match(all(a),/Weighing less, moving less/);D.burn.history[0].burn=2200;assert.match(all(ask('what is my tdee',D)),/300 more than four weeks ago. Moving more/);
 D.burn.history[0].burn=2550;assert.match(all(ask('what is my tdee',D)),/smaller than what this can measure/);
 D.burn.now.burn=1600;assert.ok(!ask('what is my tdee',D).next.some(q=>/What if/.test(q)));
});
test('follow-up questions lean on the one before, and nothing else',()=>{
 const D=world();same(read('why?',D,{topic:'stalled'}),{topic:'whyLift'});same(read('why is that',D,{topic:'weightPace'}),{topic:'whyWeight'});same(read('why',D,{topic:'liftTrend',lift:'squat'}),{topic:'whyLift',lift:'squat'});
 same(read('what about last month?',D,{topic:'foodAverage',nutrient:'protein',days:7}),{topic:'foodAverage',nutrient:'protein',days:30});same(read('and carbs?',D,{topic:'foodAverage',nutrient:'protein',days:7}),{topic:'foodAverage',nutrient:'carbs',days:7});
 same(read('what about squat',D,{topic:'bestLift',lift:'bench press'}),{topic:'bestLift',lift:'squat'});same(read('how about back',D,{topic:'volume',muscle:'Chest'}),{topic:'volume',muscle:'Back'});same(read('what about quads',D,{topic:'whatIf',sets:2,muscle:'Chest'}),{topic:'whatIf',sets:2,muscle:'Quads'});
 assert.equal(read('why',D,{topic:'exercisesFor',muscle:'Chest'}).error,'topic');assert.equal(read('what about last month?',D).error,'topic');
});
test('the line on Today: the most useful true thing, or nothing',()=>{
 assert.equal(I.line(world()),null);assert.equal(I.line(steady({},2300,0)),null);
 const D=steady({},2300,0);D.training.lifts=[life('bp','Plateau',250,246),life('sq','Progressing',300,312)];same(I.line(D),{text:'Your Barbell Bench Press has stalled for 3 workouts',ask:'Why is my Barbell Bench Press stuck?'});assert.equal(read(I.line(D).ask,D).topic,'whyLift');
 D.training.easy=true;assert.equal(I.line(D).text,'Your Back Squat is up 4%');assert.equal(read(I.line(D).ask,D).topic,'liftTrend');
 const p=steady({},2300,0);for(const d of p.food.days.slice(0,4))d.protein=100;assert.equal(I.line(p).text,'Protein was short on 4 of 7 logged days');assert.equal(read(I.line(p).ask,p).topic,'proteinHit');
 assert.match(I.line(steady({},1700,-3)).text,/losing weight fast/);
 const cut=steady({},2000,-1);cut.training.lifts=[life('sq','Plateau',300,300)];assert.equal(I.line(cut),null,'holding a lift on a cut is not a problem');
 const over=steady({},3500,0);assert.equal(I.line(over),null,'it never comments on eating too much');
 const gone=steady({},2300,0);gone.weighIns=gone.weighIns.filter(x=>x.date<=back(9));assert.equal(I.line(gone).text,'No weigh-in for 9 days');
 for(const d of gone.food.days.slice(0,4))d.protein=100;assert.match(I.line(gone).text,/^Protein was short/,'the most useful one wins, not the first');
 const none=steady({},1700,-3);none.can={training:true};assert.equal(I.line(none),null);
});
test('it only reads: no network, storage, page or clock, and the log is never touched',()=>{
 assert.ok(!/\b(fetch|XMLHttpRequest|WebSocket|sendBeacon|localStorage|sessionStorage|indexedDB|document|navigator|Date\.now|setTimeout|postMessage|eval)\b/.test(src.replace(/\/\*[\s\S]*?\*\//g,'').replace(/\/\/ .*/g,'')));assert.ok(!/new Date\(\)/.test(src));
 const D=steady();D.training.lifts=[life('bp','Plateau',250,246)];const freeze=o=>{if(o&&typeof o==='object'){Object.values(o).forEach(freeze);Object.freeze(o)}return o},before=all(D);freeze(D);
 for(const q of ['how was my week','why did my weight change','why is my bench press stuck','what if I ate 2000 calories','what if I add 2 sets for chest','what if I train 3 days a week','what is my tdee','how much should I eat to lose 1 lb a week']){const a=ask(q,D);assert.ok(!/undefined|NaN|null|Infinity|\[object/.test(all(a)),q+all(a))}
 I.line(D);assert.equal(all(D),before);
});

test('scope stays bound while a second question is pending: wipe text, inherited follow-ups and late errors',async()=>{
 const mk=()=>({innerHTML:'',value:'',open:true,isConnected:true,classList:{add(){},remove(){}},addEventListener(){},blur(){},closest(){return {open:true,scrollTop:0}}});
 const box=mk(),out=mk(),more=mk(),help=mk(),form=mk(),root=mk(),list=mk();form.querySelector=()=>box;more.querySelector=()=>list;form.parentElement=root;
 const view={'#ask':form,'#ask-a':out,'#coach-more':more,'#coach-help':help},win={},ctx=vm.createContext({window:win,document:{querySelector:k=>view[k]},navigator:{},AbortController});
 for(const f of ['ask-coach.js','coach-facts.js','coach-answers.js','coach-insight.js','coach.js'])vm.runInContext(fs.readFileSync(f,'utf8'),ctx);
 let scope='A',calls=[];const D=weight=>({today:T,can:{weight:true},weighIns:Array.from({length:30},(_,i)=>({date:back(i),weight}))});
 const open=()=>{calls=[];win.FitCoach.open({modal(){},esc:String,today:()=>T,say:d=>d,can:()=>({weight:true}),insight:win.CoachInsight,fence:()=>scope,load:()=>new Promise((yes,no)=>calls.push({yes,no}))})};
 const ask=q=>{box.value=q;return form.onsubmit({preventDefault(){}})},Q='What was my average weight over the last 7 days?';
 open();let a=ask(Q);calls[0].yes(D(181));await a;assert.match(out.innerHTML,/181/);
 let old=ask('What was my average weight over the last 30 days?');scope='B';win.FitCoach.recheck();assert.equal(box.value,'');assert.match(out.innerHTML,/Ask again/);
 let b=ask('why?');calls[2].yes(D(199));await b;calls[1].yes(D(182));await old;assert.match(out.innerHTML,/not sure what you mean/);assert.doesNotMatch(out.innerHTML,/Why your weight moved|182 lb|199 lb/);
 scope='A';open();a=ask(Q);calls[0].yes(D(181));await a;old=ask(Q);scope='B';// no storage/watch event: the next dispatch itself must fence the old context
 await ask('why?');assert.equal(calls.length,2,'cross-scope follow-up does not read');assert.equal(box.value,'');assert.match(out.innerHTML,/Ask again/);calls[1].no(Error('stale private error'));await old;assert.doesNotMatch(out.innerHTML,/stale private error/);
 scope='A';open();old=ask(Q);scope='B';calls[0].no(Error('stale private error'));await old;assert.match(out.innerHTML,/Ask again/);assert.equal(box.value,'');assert.doesNotMatch(out.innerHTML,/stale private error/);
});

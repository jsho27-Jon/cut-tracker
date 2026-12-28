/* Ask the Coach: training and food (switch coachQuestions). The expected numbers are worked out by hand from the small logs below. */
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const w={},c=vm.createContext({window:w,document:{},navigator:{},AbortController});
for(const f of ['ask-coach.js','coach-facts.js','coach-answers.js','coach.js'])vm.runInContext(fs.readFileSync(f,'utf8'),c);
const {CoachAnswers:A,CoachFacts:F,FitCoach:C}=w,same=(a,b,m)=>assert.deepEqual(JSON.parse(JSON.stringify(a)),b,m),T='2026-12-24';   // a Thursday
const back=n=>new Date(Date.parse(T+'T00:00:00Z')-n*864e5).toISOString().slice(0,10),all=a=>JSON.stringify(a);
const row=(a,name)=>[...(a.rows||[]),...(a.groups||[]).flatMap(g=>g.rows)].find(r=>r.name===name);
const plan=()=>[['bp','Barbell Bench Press',['Chest'],4,['Flat DB Press']],['idp','Incline DB Press',['Chest'],3,[]],['tbr','T-Bar Row',['Back'],4,[]],['sq','Back Squat',['Quads'],4,['Hack Squat']],['rdl','Romanian Deadlift',['Hamstrings'],3,[]],['ezc','EZ-Bar Curl',['Biceps'],3,[]]].map(([id,name,m,sets,alts])=>({id,name,m,sets,alts,lo:8,speed:false}));
/* One workout. sets: {id:[weight,reps,how many]} */
const day=(ago,sets,o={})=>({day:back(ago),name:'Upper A',easy:false,mine:true,answers:{},checkin:{},...o,sets:Object.entries(sets).flatMap(([id,[lb,r,n]])=>Array.from({length:n},()=>{const e=plan().find(p=>p.id===id);return {ex:id,name:e.name,m:e.m[0],w:lb,r,v:Math.round(lb*(1+r/30)*10)/10,bw:false}}))});
const life=(id,status,prior,recent,ago=2)=>({id,bw:false,status,prior,recent,pts:[{day:back(ago)}]});
function world(o={}){
  const D={today:T,can:{weight:true,food:true,training:true},weighIns:[],body:{phase:'maintenance',goal:[]},patterns:null,
    food:{days:[],targets:{},plan:{kcal:2300,protein:180,carbs:215,fat:80},left:{kcal:600,protein:48},foods:[]},
    training:{program:'Upper / Lower',model:false,easy:false,started:back(70),days:4,perWeek:4,plan:plan(),sets:{d:{Chest:7,Back:4,Quads:4,Hamstrings:3,Biceps:3}},logged:{d:{Chest:7},label:'x'},lifts:[],sessions:[]}};
  for(const k in o)if(k==='training'||k==='food'||k==='body')Object.assign(D[k],o[k]);else D[k]=o[k];return D;
}
const eat=(D,ago,kcal,protein=180,carbs=215,fat=80)=>{const d=back(ago);D.food.days.push({day:d,kcal,protein,carbs,fat,fiber:25});D.food.targets[d]={kcal:2300,protein:180,carbs:215,fat:80}};
const ask=(q,D)=>{const r=C.understand(q,D);assert.ok(r.topic,q+' was not understood: '+JSON.stringify(r));return A.answer(r,D)};

test('his nine questions, word for word, reach the right answer',()=>{
  const D=world(),want=[['What are my average calories over 30 days?','foodAverage'],['What lifts are stalled and which should I push harder?','stalled'],['Should I consider changing my workout?','changeWorkout'],["What's MEV and/or MRV for bench press?",'volume'],['What are some good exercises that work hamstrings?','exercisesFor'],['What are some examples of easy ways to get more protein?','proteinIdeas'],['Should I adjust my macros for performance?','macros'],['Do my calories corelate to my volume?','link'],['Do my calories correlate to my volume?','link']];
  for(const [q,topic] of want)assert.equal(C.understand(q,D).topic,topic,q);
});
test('other ways to ask',()=>{
  const D=world(),want=[['avg cals past 2 weeks',{topic:'foodAverage',nutrient:'kcal',days:14}],['how much protein do I eat a day',{topic:'foodAverage',nutrient:'protein'}],['average carbs on weekends over the last 60 days',{topic:'foodAverage',nutrient:'carbs',only:'weekend',days:60}],['calories yesterday',{topic:'foodAverage',nutrient:'kcal',day:'yesterday'}],['MRV for side delts',{topic:'volume',muscle:'Side delts'}],['how many sets does each muscle need?',{topic:'volume'}],['When did I last train legs?',{topic:'lastTrained',muscle:'Legs'}],['whats my best bench',{topic:'bestLift',lift:'bench'}],['Is my squat going up?',{topic:'liftTrend',lift:'squat'}],['is my deadlift stalled',{topic:'liftTrend',lift:'deadlift'}],['am I losing faster than last month?',{topic:'weightPace'}],['When will I hit my goal?',{topic:'weightPace'}],['did I hit my protein this week',{topic:'proteinHit',since:'week'}],['how many workouts did I do this month',{topic:'workoutCount',since:'month'}],['average weight last 60 days',{topic:'weightAverage',days:60}],['is my program working',{topic:'changeWorkout'}]];
  for(const [q,r] of want)same(C.understand(q,D),r,q);
});
test('it does not guess: unclear questions and strange periods get no answer',()=>{
  const D=world();for(const q of ['what is the weather','average bench weight last 30 days','what should I eat','why am I so tired','tell me a joke','hello','42','best','which one'])assert.equal(C.understand(q,D).error,'topic',q);
  for(const q of ['average calories last 0 days','average calories last 400 days','calories last 2 years','average calories last 1.5 days'])assert.equal(C.understand(q,D).error,'range',q);
  assert.equal(C.understand('average calories last 7 days and last 30 days',D).error,'period');assert.equal(C.understand('  ',D).error,'empty');
});
test('pain, illness, medicines, very low calories and crisis words never get numbers',()=>{
  for(const [q,re] of [['my knee hurts when I squat, should I change my workout?',/doctor/],['best exercises with a torn pec',/doctor/],['should I take ozempic to lose faster',/doctor/],['chest pain during bench',/medical help/],['can I eat 800 calories a day',/very low calories/],['is 1,000 calories a day ok',/very low calories/],['how do I purge after eating',/not one for an app/],['i want to die',/talk to someone now/]]){const a=C.care(q);assert.ok(a,q);assert.match(a.head,re,q);assert.doesNotMatch(all(a),/\d+ (cal|lb|g)\b/)}
  assert.match(C.care('I hurt myself benching yesterday').head,/doctor/);for(const q of ['i want to hurt myself at the gym','I hurt myself','I feel like I could hurt myself squatting'])assert.match(C.care(q).head,/talk to someone now/,q);
  for(const q of ['I’m starving, what are easy ways to get more protein','how much protein do kidney beans have','What are my average calories?','protein snacks under 200 calories','What lifts are stalled?','what are good chest exercises','how many sets for chest?'])assert.equal(C.care(q),null,q);
});
test('average calories: today is left out, both ends count, and thin days are named',()=>{
  const D=world();eat(D,0,500);eat(D,1,2400);eat(D,2,2200);eat(D,7,2000);eat(D,8,9000);
  const a=ask('average calories last 7 days',D);same([a.head,a.sub],['2,200 a day'.replace(' a day',' calories a day'),back(7)+' to '+back(1)+' · 3 of 7 days logged']);   // (2400+2200+2000)/3
  same([row(a,'Your target').value,row(a,'Difference').value],['2,300','100 under']);assert.match(all(a),/Today is left out/);assert.match(all(a),/rough number/);
  D.food.days.find(d=>d.day===back(2)).kcal=700;assert.match(all(ask('average calories last 7 days',D)),/1 day looks unfinished.*Without it the average is 2,200/);   // (2400+2000)/2
  assert.equal(ask('calories today',D).head,'500 calories');assert.match(ask('average calories last 3 days',world()).head,/No food logged/);
});
test('weekends only counts Saturdays and Sundays',()=>{const D=world();for(let i=1;i<=14;i++)eat(D,i,[0,6].includes(new Date(back(i)+'T00:00:00Z').getUTCDay())?3000:2000);const a=ask('average calories on weekends last 14 days',D);assert.equal(a.head,'3,000 calories a day');assert.match(a.sub,/4 of 4 days/);assert.equal(ask('average calories on weekdays last 14 days',D).head,'2,000 calories a day')});
test('protein: days that reached the minimum',()=>{const D=world();eat(D,1,2300,190);eat(D,2,2300,180);eat(D,3,2300,150);eat(D,4,2300,140);const a=ask('did I hit my protein last 7 days',D);assert.equal(a.head,'2 of 4 logged days');assert.match(all(a),/35 g short on average/);assert.match(all(a),/3 days have no food logged/)});
test('protein ideas: own foods first, only the lean ones, and what is left today',()=>{
  const D=world({food:{foods:[{name:'Greek yogurt',serving:'1 cup',protein:23,kcal:130},{name:'Pizza',serving:'2 slices',protein:24,kcal:570},{name:'Rice',serving:'1 cup',protein:4,kcal:200}]}}),a=ask('easy ways to get more protein',D);
  same(a.groups[0],{title:'Foods you already log',rows:[{name:'Greek yogurt, 1 cup',value:'23 g · 130 cal'}]});assert.match(a.sub,/48 g to go today, with 600 calories left/);assert.match(a.foot,/doctor limits your protein/);
});
test('stalled lifts: each gets the advice that fits its own log',()=>{
  const S=(answers,ago)=>day(ago,{bp:[185,8,1]},{answers}),D=world({training:{sets:{d:{Chest:10,Back:4,Quads:16,Hamstrings:7,Biceps:12}},
    lifts:[life('bp','Plateau',240,238),life('tbr','Plateau',200,200),life('sq','Plateau',300,300),life('rdl','Plateau',250,250),life('ezc','Progressing',90,95),life('idp','Building data')],
    sessions:[S({bp:[3,1,1,0],rdl:[1,1,2,2],ezc:[2,1,1,0]},3),S({bp:[2,1,1,0],rdl:[1,1,1,2],ezc:[3,1,1,0]},10)]}});
  const a=ask('What lifts are stalled and which should I push harder?',D),text=n=>a.groups[0].rows.find(r=>r.name===n).text;
  assert.equal(a.head,'4 of 5 lifts are stalled');assert.match(text('Barbell Bench Press'),/about 3 reps left/);assert.match(text('T-Bar Row'),/Back gets 4 sets a week.*around 6 to 8.*Add one set/);assert.match(text('Back Squat'),/^Quads get 16 sets a week.*around 14 to 18.*Take 2 sets off/);assert.match(text('Romanian Deadlift'),/still sore or too much in 2 of 2/);
  same(a.groups[1].rows.map(r=>r.name),['Barbell Bench Press','T-Bar Row','EZ-Bar Curl']);assert.match(all(a),/1 more lift doesn’t have enough workouts/);assert.match(all(a),/If something hurts/);
});
test('a lift that is not in the plan any more, or not done lately, is not judged',()=>{const D=world({training:{lifts:[life('old','Plateau',1,1),life('bp','Plateau',240,238,40)]}});assert.match(ask('which lifts are stalled',D).head,/Too early/)});
test('while losing weight, a lift that holds is fine, and one that drops is not',()=>{
  const D=world({body:{phase:'cut'},training:{sets:{d:{Chest:10}},lifts:[life('bp','Plateau',240,238)]}});for(let i=0;i<40;i++)D.weighIns.push({date:back(i),weight:180+i*.15});   // about 1 lb a week
  assert.match(ask('stalled lifts',D).groups[0].rows[0].text,/holding this lift is a good result/);D.training.lifts[0].recent=220;assert.match(ask('stalled lifts',D).groups[0].rows[0].text,/Swap it for Flat DB Press/);
});
test('programs that set their own volume are never told to add or drop sets by hand',()=>{const D=world({training:{model:true,sets:{d:{Back:4}},lifts:[life('tbr','Plateau',200,200)]}});const t=ask('stalled lifts',D).groups[0].rows[0].text;assert.match(t,/adds sets by itself/);assert.doesNotMatch(t,/Add one set/)});
test('easy week: nothing is pushed',()=>{const D=world({training:{easy:true,lifts:[life('bp','Plateau',240,238)]}});assert.match(all(ask('stalled lifts',D)),/easy week. Don’t push/)});
test('change the workout? Each verdict, from its own facts',()=>{
  const up=n=>plan().slice(0,n).map(e=>life(e.id,'Progressing',100,105)),flat=(n,m=6)=>plan().slice(0,m).map((e,i)=>life(e.id,i<n?'Plateau':'Progressing',100,i<n?100:105)),did=n=>Array.from({length:n},(_,i)=>day(1+i*1.6|0,{bp:[100,8,1]}));
  const go=t=>ask('should I change my workout?',world({training:t,...(t.cut?{body:{phase:'cut'},weighIns:Array.from({length:40},(_,i)=>({date:back(i),weight:180+i*.15}))}:{})}));
  assert.match(go({started:back(20),lifts:up(6),sessions:did(12)}).head,/Not yet/);assert.match(go({lifts:up(2),sessions:did(16)}).head,/Not yet/);
  assert.equal(go({lifts:up(6),sessions:did(16)}).head,'No. It is working');assert.equal(go({lifts:flat(2),sessions:did(16)}).head,'No. Fix 2 lifts instead');
  const fine=go({lifts:flat(2),sessions:did(16),cut:1,sets:{d:{Chest:10}}});assert.equal(fine.head,'No. It is working','flat lifts in a cut are not something to fix');assert.match(all(fine),/2 lifts are flat, which is normal/);assert.equal(fine.groups,undefined);
  const yes=go({lifts:flat(4),sessions:did(16)});assert.equal(yes.head,'Yes, change part of it');assert.equal(yes.groups[0].rows.length,4);assert.equal(row(yes,'Lifts still going up').value,'2 of 6');assert.equal(row(yes,'Workouts, last 4 weeks').value,'16 of about 16');
  assert.equal(go({lifts:flat(4),sessions:did(9)}).head,'No. Get more workouts in first');assert.equal(go({lifts:flat(4),sessions:did(16),cut:1}).head,'No. Holding steady is right for a cut');
  assert.equal(go({lifts:flat(4),sessions:did(16).map((s,i)=>({...s,checkin:{Chest:i%2?4:2}}))}).head,'No. Recover first');
});
test('MEV and MRV: RP numbers, by muscle, next to the plan',()=>{
  const D=world(),a=ask('What is MEV and MRV for bench press?',D);assert.equal(a.head,'MEV 4 to 6, MRV 16 to 24 sets a week');assert.match(all(a),/belong to a muscle, not to one exercise. Barbell Bench Press trains chest, and gives 4 sets a week/);assert.equal(row(a,'Your plan').value,'7 · inside the range');
  assert.match(all(ask('MRV for legs',D)),/Quads.*Hamstrings.*Glutes.*Calves/);assert.match(all(ask('MEV for lats',D)),/counts lats under back/);assert.equal(ask('mrv for hip thrust',D).head,'MEV 6 to 8, MRV 24 to 30 sets a week');assert.match(ask('how many sets does each muscle need',D).groups[0].rows[0].text,/MEV 4 to 6, MRV 16 to 24/);
  D.patterns=[{name:'Chest',low:{min:8,max:10,answers:6,flagged:1},high:{min:12,max:14,answers:5,flagged:4}}];assert.match(all(ask('mrv chest',D)),/1 of 6 check-ins said too much at 8 to 10 sets, and 4 of 5 at 12 to 14. Trust that/);
  same(F.RANGES,{Chest:[[4,6],[16,24]],Back:[[6,8],[20,26]],'Side delts':[[6,8],[24,30]],'Rear delts':[[0,4],[12,20]],Biceps:[[8,10],[20,26]],Triceps:[[4,6],[16,20]],Quads:[[4,6],[14,18]],Hamstrings:[[2,4],[8,14]],Glutes:[[6,8],[24,30]],Calves:[[4,6],[16,24]],Abs:[[0,4],[12,20]]},'change these only on purpose');
});
test('helping sets count before anyone is told to add more: 6 curls and 10 rows and pulldowns are 16 for biceps',()=>{
  const make=(help,top)=>world({training:{sets:{d:{Biceps:6,Chest:11},help,top},lifts:[life('ezc','Plateau',90,90)]}}),tip=D=>ask('stalled lifts',D).groups[0].rows[0].text;
  assert.match(tip(make({})),/Biceps get 6 sets a week.*Add one set/);assert.match(tip(make({Biceps:5})),/Add one set/,'11 in all is still under 12');assert.doesNotMatch(tip(make({Biceps:6})),/Add one set/);assert.doesNotMatch(tip(make({Biceps:10})),/Add one set/);
  const a=ask('MEV and MRV for biceps',make({Biceps:10},{Biceps:{n:3,day:'Upper A'}}));assert.equal(row(a,'Your plan').value,'6 · enough with help');assert.equal(row(a,'With sets where it helps').value,'16');assert.equal(row(a,'Most in one workout').value,'3 · Upper A');assert.doesNotMatch(all(a),/add sets/);assert.match(a.foot,/12 to 24 a week for any muscle/);
  assert.match(all(ask('MEV and MRV for biceps',make({}))),/Biceps: add sets/);assert.match(row(ask('how many sets does each muscle need',make({Biceps:10})),'Biceps').text,/10 more sets where it helps/);assert.equal(row(ask('mrv chest',make({})),'With sets where it helps'),undefined);
  const tri=make({Triceps:14});tri.training.sets.d.Triceps=6;assert.equal(row(ask('mrv for triceps',tri),'Your plan').value,'6 · enough with help','6 is the top of MEV 4 to 6');
  same(F.KRIEGER,{week:[12,24],workout:8},'change these only on purpose');
});
test('in an easy week the volume answers say they show normal weeks',()=>{const D=world({training:{easy:true}});assert.match(all(ask('mrv for chest',D)),/easy week. These are the sets of your normal weeks/);assert.match(all(ask('how many sets does each muscle need',D)),/normal weeks/);assert.doesNotMatch(all(ask('mrv for chest',world())),/normal weeks/)});
test('more than 8 sets for one muscle in one workout: spread them out first',()=>{
  const make=(n,o={})=>world({training:{sets:{d:{Chest:17},top:{Chest:{n,day:'Push A'}}},lifts:[life('bp','Plateau',240,240)],...o}}),tip=D=>ask('stalled lifts',D).groups[0].rows[0].text;
  assert.match(tip(make(10)),/^Push A has 10 sets for chest. Past about 8 in one workout, extra sets add little. Move 2 to another day/);assert.match(tip(make(8)),/^Swap it for/);assert.doesNotMatch(tip(make(10,{model:true})),/Move 2/,'a program that sets its own volume is left alone');
  assert.match(all(ask('mrv for bench press',make(10))),/Push A has 10 sets for chest.*Move 2 to another day/);assert.doesNotMatch(ask('mrv for bench press',make(8)).points.join(),/Push A/);assert.match(row(ask('how many sets does each muscle need',make(10)),'Chest').text,/10 in one workout is a lot/);
});
test('exercises: every muscle people can name has some, and the plan is marked',()=>{
  const D=world();for(const m of F.MUSCLES){const a=A.answer({topic:'exercisesFor',muscle:m.name},D);assert.ok(a.groups.length&&a.groups.every(g=>g.rows.length>=3),m.name)}
  const a=ask('good chest exercises',D);assert.equal(row(a,'Barbell Bench Press').value,'In your plan');assert.equal(row(a,'Cable Fly').value,'');assert.equal(ask('exercises for legs',D).groups.length,4);
});
test('calories next to volume: a planted link is found, noise is not, and few weeks are refused',()=>{
  const build=(kcal,sets,easy=[])=>{const D=world({training:{sessions:[]}});kcal.forEach((k,i)=>{const mon=3+7*(i+1);for(let d=0;d<6;d++)eat(D,mon-d,k);D.training.sessions.push(day(mon-1,{bp:[100,10,sets[i]]},{easy:easy.includes(i)}))});return D};   // back(3) is this Monday
  const yes=ask('do my calories correlate to my volume?',build([2000,2100,2200,2300,2400,2500],[10,11,12,13,14,15]));assert.match(yes.head,/^Yes. You do more when you eat more/);assert.match(yes.foot,/with sets: 1.00/i);assert.equal(yes.groups[0].title,'Your 3 higher weeks: 2,400 calories a day');assert.equal(yes.groups[0].rows[0].value,'14');assert.match(all(yes),/not that one causes the other/);
  assert.match(ask('do my calories correlate to my volume?',build([2000,2500,2100,2400,2200,2300],[12,13,14,12,13,14])).head,/No clear link/);
  assert.match(ask('do my calories correlate to my volume?',build([2000,2100,2200,2300,2400],[10,11,12,13,14])).head,/Not enough weeks/);assert.match(ask('do my calories correlate to my volume?',build([2000,2100,2200,2300,2400,2500],[10,11,12,13,14,15],[2])).head,/Not enough weeks/,'an easy week does not count');
  const weak=ask('do my calories correlate to my volume?',build([2000,2100,2200,2300,2400,2500],[12,15,11,14,13,16]));assert.match(weak.head,/No clear link/,'0.49 over six weeks could be luck');assert.match(weak.foot,/with sets: 0\.49/i);
  const same100=ask('do my calories correlate to my volume?',build([2000,2010,2020,2030,2040,2050],[10,11,12,13,14,15]));assert.match(same100.head,/calories barely change/);
  const flat=ask('do my calories correlate to my volume?',build([2000,2100,2200,2300,2400,2500],[12,12,12,12,12,12]));assert.match(flat.head,/No clear link/);
  assert.equal(A.correlation([1,2,3],[3,2,1]),-1);assert.equal(A.correlation([1,1],[1,2]),null);assert.equal(+A.enough(10).toFixed(3),.632);assert.equal(+A.enough(6).toFixed(3),.811);   // the usual 5% table
});
test('macros: same calories, protein untouched, never under the fat floor',()=>{
  const make=(o={})=>{const D=world({weighIns:[0,1,2].map(i=>({date:back(i),weight:o.lb??200})),training:{lifts:['bp','idp','tbr','sq'].map((id,i)=>life(id,i<(o.stuck??3)?'Plateau':'Progressing',100,i?100:90))},food:{plan:{kcal:2300,protein:180,carbs:215,fat:o.fat??80}}});for(let i=1;i<=(o.days??14);i++)eat(D,i,o.kcal??2300,o.protein??185);return D},q='Should I adjust my macros for performance?';
  const a=ask(q,make());assert.equal(a.head,'Yes. Try 34 g more carbs and 15 g less fat');same([row(a,'Fat').value],[ '80 of 80 g']);const next=a.groups[1].rows;same(next.map(r=>r.value),['180 g, no change','215 g → 249 g','80 g → 65 g']);assert.ok(Math.abs(34*4-15*9)<=2,'same calories');
  assert.match(ask(q,make({fat:62})).head,/10 g less fat/);assert.match(ask(q,make({fat:54})).head,/No room to move/);   // floor: max(200*.25, 2300*.2/9)=51.1
  assert.match(ask(q,make({fat:75,lb:260})).head,/10 g less fat/,'a heavier person keeps more fat: 260*.25=65');
  assert.match(ask(q,make({stuck:1})).head,/^No. Your lifts are going up/);assert.match(ask(q,make({protein:150})).head,/protein first/);assert.match(ask(q,make({kcal:1900})).head,/Eat to your target first/);assert.match(ask(q,make({days:9})).head,/Log a little more/);
  const cut=make();cut.body.phase='cut';cut.weighIns=Array.from({length:40},(_,i)=>({date:back(i),weight:200+i*.15}));cut.training.lifts.forEach(l=>l.recent=100);const c2=ask(q,cut);assert.match(c2.head,/^Optional: 34 g more carbs/);assert.match(all(c2),/a choice, not a fix/);cut.training.lifts[0].recent=90;assert.match(ask(q,cut).head,/^Yes. Try/,'a lift that drops is different');
  const none=make();none.food.plan.fat=null;assert.match(ask(q,none).head,/Set your targets/);
});
test('weight pace compares months of weekly averages, and dates the goal',()=>{
  const D=world({body:{phase:'cut',goal:[170,175]}});for(let i=0;i<70;i++)D.weighIns.push({date:back(i),weight:180+(i<=28?i/7:4+(i-28)/14)});   // 1 lb a week lately, half a pound before
  const a=ask('Am I losing faster than last month?',D);assert.match(a.head,/^Losing (1|0\.9|1\.1) lb a week/);assert.match(all(a),/Yes, you are losing faster/);assert.match(all(a),/goal range of 170 to 175 lb around 2027-0[12]/);
  D.weighIns=D.weighIns.map((x,i)=>({...x,weight:180+i*.4}));assert.match(all(ask('how fast am I losing weight',D)),/more than 1% of your body weight/);assert.match(ask('when will I hit my goal',world()).head,/Not enough recent weigh-ins/);
});
test('a lift that goes up gets no advice to cut back, and the top of the range is still inside it',()=>{
  const D=world({training:{sets:{d:{Chest:16}},lifts:[life('bp','Plateau',240,240)],sessions:[5,12,19,26].map((n,i)=>day(n,{bp:[190-5*i,8,1]}))}});same(ask('is my bench going up?',D).points,[]);assert.equal(row(ask('mrv chest',D),'Your plan').value,'16 · inside the range');assert.doesNotMatch(ask('stalled lifts',D).groups[0].rows[0].text,/sets off/);D.training.sets.d.Chest=19;assert.doesNotMatch(ask('stalled lifts',D).groups[0].rows[0].text,/sets off/,'below the middle of 16 to 24');D.training.sets.d.Chest=20;assert.match(ask('stalled lifts',D).groups[0].rows[0].text,/Take 2 sets off/);
});
test('best set, trend, last time and count',()=>{
  const D=world({training:{sessions:[day(1,{sq:[225,8,3]},{name:'Lower A'}),day(5,{bp:[190,5,2],idp:[60,10,3]}),day(12,{bp:[185,8,2]}),day(19,{bp:[180,8,2]}),day(26,{bp:[175,8,2]}),day(60,{bp:[200,1,1]})]}});
  const b=ask('What is my best bench?',D);assert.equal(b.head,'185 lb × 8 reps');assert.equal(row(b,'Estimated max').value,'234.3 lb');assert.match(row(b,'Heaviest set').value,/200 lb × 1 rep/);
  const t=ask('is my bench going up?',world({training:{sessions:[5,12,19,26].map((n,i)=>day(n,{bp:[190-5*i,8,1]}))}}));assert.equal(t.head,'Yes, up 5.6%');   // (240.7+234.3)/(228+221.7)
  assert.equal(ask('when did I last train legs',D).head,'Yesterday');assert.equal(ask('when did I last bench',D).head,'5 days ago');assert.equal(ask('how many workouts did I do in the last 30 days',D).head,'5 workouts');assert.match(ask('what is my best deadlift',D).head,/No sets logged/);
});
test('people only get the parts they have',()=>{
  const can={weight:false,food:true,training:false};same(C.offered(can),[['Food',[['foodAverage','What are my average calories over the last 30 days?'],['proteinHit','Did I hit my protein this week?'],['proteinIdeas','What are easy ways to get more protein?']]]].reduce((a,x)=>[...a,x],[['Training',[['exercisesFor','What are good exercises for hamstrings?']]]]));
  assert.equal(A.answer({topic:'stalled'},{can}),null);assert.equal(C.closest('stalled lifts?',can).some(q=>/stalled/.test(q)),false);
});
test('what comes back from outside is checked again',()=>{
  const can={weight:true,food:true,training:true},ok=(o,q='best bench press ever')=>C.checked(o,q,can);same(ok({topic:'foodAverage',days:30,nutrient:'protein',x:1}),{topic:'foodAverage',days:30,nutrient:'protein'});same(ok({topic:'bestLift',lift:'bench press'}),{topic:'bestLift',lift:'bench press'});
  for(const bad of [null,5,{},{topic:'none'},{topic:'constructor'},{topic:'bestLift',lift:'deadlift'},{topic:'bestLift'},{topic:'exercisesFor',muscle:'<img>'},{topic:'lastTrained'}])assert.equal(ok(bad),null,JSON.stringify(bad));same(ok({topic:'foodAverage',days:9999,since:'x',only:'y'}),{topic:'foodAverage'});
});
test('every question it offers to tap is understood, and every topic has one',()=>{
  const D=world(),can=D.can,seen=new Set();for(const [,qs] of C.EXAMPLES)for(const [topic,q] of qs){assert.equal(C.understand(q,D).topic,topic,q);seen.add(topic)}same([...seen].sort(),Object.keys(A.NEED).sort());
  same({topics:Object.keys(A.NEED).sort(),muscles:F.MUSCLES.map(m=>m.name)},JSON.parse(fs.readFileSync('tests/ask-topics.json','utf8')),'the server repo has the same file: change both');
});
test('every follow-up question it suggests is understood too',()=>{
  const D=world({weighIns:Array.from({length:60},(_,i)=>({date:back(i),weight:180+i*.1})),training:{lifts:plan().map((e,i)=>life(e.id,i%2?'Plateau':'Progressing',100,100)),sessions:Array.from({length:30},(_,i)=>day(i*2+1,{bp:[100+i,8,3],sq:[200,5,3],rdl:[150,8,3]}))}});for(let i=1;i<60;i++)eat(D,i,2300);
  for(const [,qs] of C.EXAMPLES)for(const [t,q] of qs)if(t!=='weightAverage'){const a=ask(q,D);for(const n of a.next||[])assert.ok(C.understand(n,D).topic,q+' → '+n);assert.doesNotMatch(all(a),/undefined|NaN|null|Infinity/,q)}
});

test('NEW-03 managed plans provide their own volume guidance in stalled, change and MEV/MRV answers',()=>{
  const messages={'Volume Climb':['Your plan adds sets by itself while you recover well.','Your plan adjusts sets from your workouts and check-ins. Log every set and answer them.'],'Power + Size':['Power + Size sets this number for you. Follow the plan.','Power + Size sets this number for you. Follow the plan.'],'Adaptive Automatic':['The app adjusts your sets from your check-ins.','The app adjusts your sets from your check-ins.']};
  for(const [modelName,[low,high]] of Object.entries(messages)){
    const D=world({training:{model:true,modelName,sets:{d:{Chest:1,Back:28,Quads:12},top:{Back:{n:10,day:'Pull A'}}},lifts:['bp','tbr','sq'].map(id=>life(id,'Plateau',100,100)),sessions:Array.from({length:16},(_,i)=>day(i+1,{bp:[100,8,1]}))}});
    for(const topic of ['stalled','changeWorkout','volume','liftTrend']){
      const data=topic==='liftTrend'?{...D,training:{...D.training,sessions:[3,9,15,21].map(i=>day(i,{bp:[100,8,1]}))}}:D;
      const a=A.answer({topic,muscle:'Chest',lift:topic==='liftTrend'?'bench':undefined},data);
      assert.ok(all(a).includes(low),modelName+' '+topic+': '+all(a));
      assert.doesNotMatch(all(a),/\b(?:add (?:one|\d+)? ?sets?|take (?:\w+ )?sets? off|move \d+ to another day)\b/i);
    }
    const back=all(A.answer({topic:'volume',muscle:'Back'},D));assert.ok(back.includes(high),back);assert.doesNotMatch(back,/take sets off|move \d+ to another day/i);
    const stall=ask('stalled lifts',D);assert.ok(stall.groups[0].rows.find(r=>r.name==='T-Bar Row').text.includes(high));
    D.training.sessions[0].answers={bp:[1,1,2,2]};D.training.sessions[1].answers={bp:[1,1,2,2]};D.training.easy=true;
    assert.match(all(ask('stalled lifts',D)),/still sore.*easy week/i);
    assert.ok(all(ask('stalled lifts',D)).includes(high));
    D.training.sets.help={Chest:12};assert.doesNotMatch(all(A.answer({topic:'volume',muscle:'Chest'},D)),/add sets/i);
  }
  const D=world({training:{model:false,modelName:'Adaptive Assisted',sets:{d:{Chest:1,Back:28},top:{Back:{n:10,day:'Pull A'}}},lifts:[life('bp','Plateau',100,100)]}});
  assert.match(all(ask('stalled lifts',D)),/Add one set/);
  assert.match(all(A.answer({topic:'volume',muscle:'Back'},D)),/take sets off.*Move 2 to another day/);
});
test('NEW-04 thin logs never masquerade as finished days; mixed and single-day answers remain honest',()=>{
  const D=world();for(let i=1;i<=7;i++)eat(D,i,700,40);
  for(const nutrient of ['kcal','fiber','protein','carbs','fat']){
    const a=A.answer({topic:'foodAverage',nutrient},D);assert.equal(a.head,'No finished days to average');assert.match(all(a),/7 days look unfinished/);
    assert.doesNotMatch(all(a),/\b(?:700 calories|25 g fiber) a day/);
  }
  assert.match(A.answer({topic:'proteinHit'},D).head,/No finished days/);assert.match(all(A.answer({topic:'proteinHit'},D)),/7 days look unfinished/);
  D.food.days[6].kcal=2400;D.food.days[6].protein=190;
  const mixed=A.answer({topic:'foodAverage',nutrient:'kcal'},D);assert.equal(mixed.head,'943 calories a day');assert.match(all(mixed),/6 days look unfinished.*average is 2,400/);
  const protein=A.answer({topic:'proteinHit'},D);assert.equal(protein.head,'1 of 1 finished day');assert.match(all(protein),/6 days look unfinished/);assert.doesNotMatch(all(protein),/no food logged|short/);
  assert.equal(ask('calories yesterday',D).head,'700 calories');assert.match(all(ask('calories yesterday',D)),/looks unfinished/);
  eat(D,0,500);assert.equal(ask('calories today',D).head,'500 calories');assert.match(all(ask('calories today',D)),/today so far/);
});
test('NEW-04 Monday and first of month do not borrow last week; workout count unchanged',()=>{
  const D=world({today:'2026-12-28'});for(let i=1;i<=7;i++)eat(D,i,2300);
  for(const topic of ['foodAverage','proteinHit']){const a=A.answer({topic,since:'week'},D);assert.equal(a.head,'No finished days this week yet');}
  D.today='2027-01-01';for(const topic of ['foodAverage','proteinHit'])assert.equal(A.answer({topic,since:'month'},D).head,'No finished days this month yet');
  D.today='2026-12-28';assert.equal(A.answer({topic:'workoutCount',since:'week'},D).head,'0 workouts');
});
test('NEW-04 macro and calorie-volume advice count only finished days',()=>{
  const D=world({training:{lifts:['bp','idp','tbr'].map(id=>life(id,'Plateau',100,100))}});
  for(let i=1;i<=14;i++)eat(D,i,i<=9?2300:700,i<=9?190:40);
  assert.match(ask('should I adjust my macros for performance?',D).head,/finished days/i);
  D.food.days[9].kcal=2300;D.food.days[9].protein=190;assert.doesNotMatch(ask('should I adjust my macros for performance?',D).head,/finished days/i);
  const L=world();for(let i=0;i<6;i++){const mon=3+7*(i+1);for(let d=0;d<6;d++)eat(L,mon-d,d<4?2000+i*100:700);L.training.sessions.push(day(mon-1,{bp:[100,8,10+i]}));}
  assert.match(ask('do my calories correlate to my volume?',L).head,/Not enough weeks/);
  for(const d of L.food.days)if(d.kcal===700)d.kcal=2300;assert.doesNotMatch(ask('do my calories correlate to my volume?',L).head,/Not enough weeks/);
});
test('NEW-03 fitness coach bridge reflects the active managed model rather than stored preferences',()=>{
  const src=fs.readFileSync('fitness.html','utf8');
  const own=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)));
  const srcBridge=own('function coachData(){','function reportProgramStart(){');
  const model=src.match(/^const modelOf=.*$/m)[0],available=src.match(/^const adaptiveAvailable=.*$/m)[0],auto=src.match(/^const automatic=.*$/m)[0];
  const flags={progressionModels:true,adaptiveTraining:true,autonomousTraining:true},modelNames={climb:{name:'Volume Climb'},power:{name:'Power + Size'}};
  const ctx=vm.createContext({window:{FitcoModels:{MODELS:modelNames}},FitcoModels:{MODELS:modelNames},FitcoFlags:{on:k=>flags[k]},settings:{vp:{}},workoutAccess:()=>true,DAY:864e5,latestWeek:()=>null,mySessions:()=>[],exStats:()=>({}),PG:[],DELOAD:()=>5,state:{block:1},meta:()=>({name:'Synthetic plan'}),isEasy:()=>false,reportProgramStart:()=>'',sessions:[],PROGS:{active:'test'}});
  vm.runInContext(model+'\n'+available+'\n'+auto+'\n'+srcBridge,ctx);
  for(const [vp,n] of [[{model:'climb'},'Volume Climb'],[{model:'power'},'Power + Size'],[{adaptive:true,auto:true},'Adaptive Automatic'],[{adaptive:true,auto:false},''],[{},'']]){
    ctx.settings={vp};const d=vm.runInContext('coachData()',ctx);same([d.model,d.modelName],[!!n,n]);
  }
  ctx.settings={vp:{adaptive:true,auto:true}};flags.autonomousTraining=false;
  same(vm.runInContext('(()=>{const d=coachData();return[d.model,d.modelName]})()',ctx),[false,'']);
  ctx.settings={vp:{model:'climb'}};flags.progressionModels=false;
  same(vm.runInContext('(()=>{const d=coachData();return[d.model,d.modelName]})()',ctx),[false,'']);
});

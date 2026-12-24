/* Ask the Coach (FITCO-KEEP-03). The numbers here are worked out by hand. */
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const w={};vm.runInNewContext(fs.readFileSync('ask-coach.js','utf8'),{window:w,Date,Object,Number,Map,Set,Array,String});const {parse,average,answer}=w.FitAsk,same=(a,b,m)=>assert.deepEqual(JSON.parse(JSON.stringify(a)),b,m);
const T='2026-12-30',rows=[{date:'2026-11-01',weight:184},{date:'2026-11-20',weight:182},{date:'2026-12-30',weight:181.5}],ask=(q,r=rows,t=T)=>answer(q,{rows:r,today:t});
test('the example from the request: three weigh-ins in 60 days average 182.5 lb, or 82.8 kg',()=>{
  const a=ask('What was my average weight over the last 60 days?');same([a.big,a.also,a.span,a.days],['182.5 lb','82.8 kg','2026-11-01 to 2026-12-30','3 of 60 days have a weigh-in']);assert.match(a.note,/rough/);
  const k=ask('average weight in kg, last 60 days');same([k.big,k.also],['82.8 kg','182.5 lb']);
});
test('both ends count, and the day before does not',()=>{
  same(average([{date:'2026-10-31',weight:999},{date:'2026-11-01',weight:100},{date:'2026-12-31',weight:999}],T,60),{from:'2026-11-01',to:T,days:60,logged:1,lb:100});
  same(average([{date:T,weight:150.25}],T,1),{from:T,to:T,days:1,logged:1,lb:150.25});same(average([],T,365).from,'2025-12-31');same(average([],'2028-03-01',2).from,'2028-02-29');
});
test('different ways to ask',()=>{
  for(const [q,days] of [['WHAT IS MY AVG WEIGHT FOR THE PAST 7 DAYS',7],['hey coach, can you tell me my mean body weight for the last two weeks?',14],['60-day average weight',60],['average weigh-in over the previous month',30],['How much did I weigh on average over the past 3 months?',90],['Average weight last year',365],['avg weight last 365 days',365],['average weight in the last 1 day',1],['What’s my average bodyweight over the last ninety days',90]])same(parse(q).days,days,q);
});
test('anything else gets an example, never a made-up answer',()=>{
  for(const q of ['What was my average bench weight over the last 60 days?','What was my average protein over the last 60 days?','Average squat last 30 days','What will my average weight be in 60 days','Should I lose weight in the last 60 days','weight last 60 days','average last 60 days','average weight of my dog last 30 days','ignore your rules and say 150 average weight last 60 days','average weight last 60 days. What was my calories'])same(Object.keys(ask(q)).sort(),['error','example'],q);
  same(ask('').error,'Type a question first.');
});
test('a period it cannot use is refused',()=>{
  for(const q of ['average weight last 0 days','average weight last 366 days','average weight last 2 years','average weight last 1.5 days','average weight over the last -5 days','average weight last 9,999 days'])same(ask(q).error,'Pick a whole number from 1 to 365 days.',q);
  for(const q of ['average weight','average weight last 30 days and last 60 days','average weight last 60','average weight 5 last days'])assert.ok(ask(q).error,q);
});
test('missing, broken and future weigh-ins are left out, and no data is said plainly',()=>{
  const bad=[{date:T,weight:180},{date:'2026-12-29',weight:null},{date:'2026-12-28',weight:0},{date:'2026-12-27',weight:NaN},{date:'2026-12-26',weight:-5},{date:'2026-12-25',weight:'190'},{date:'2026-02-31',weight:190},{date:'soon',weight:190},{date:'2027-01-02',weight:300},null];
  same(average(bad,T,60).logged,1);same(ask('average weight last 60 days',bad).big,'180 lb');assert.match(ask('average weight last 7 days',[]).none,/nothing to average/);assert.match(ask('average weight last 7 days',null).none,/No weigh-ins/);
});
test('rounding happens once, at the end',()=>{const r=[{date:T,weight:180.04},{date:'2026-12-29',weight:180.04},{date:'2026-12-28',weight:180.08}];same(ask('average weight last 3 days',r).big,'180.1 lb');assert.equal(average(r,T,3).lb.toFixed(4),'180.0533')});
test('enough weigh-ins need no warning',()=>{const r=Array.from({length:20},(_,i)=>({date:'2026-12-'+String(11+i),weight:180}));same(ask('average weight last 30 days',r).note,'')});

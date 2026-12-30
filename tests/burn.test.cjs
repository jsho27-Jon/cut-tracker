/* Daily burn (FITCO-BURN-01, release A). Made-up people only. The answers in burn-cases.json were worked out by a second version
   of the rules, written separately in Python, so burn.js is not marking its own work. */
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const Burn=require('../burn.js'),source=fs.readFileSync('burn.js','utf8'),cases=JSON.parse(fs.readFileSync('tests/burn-cases.json','utf8'));
const add=(d,n)=>new Date(Date.parse(d+'T12:00:00Z')+n*864e5).toISOString().slice(0,10),copy=x=>JSON.parse(JSON.stringify(x)),named=n=>copy(cases.find(c=>c.name===n));

for(const c of cases)test('Daily burn: '+c.name,()=>{
 const r=Burn.estimate(c.input,c.day),w=c.want;assert.equal(r.ready?'':r.why,w.why);if(!w.start)return;
 assert.deepEqual([r.from,r.days,r.counted,r.weighIns,r.odd.length,r.left.map(l=>[l.day,l.why])],[w.start,w.days,w.counted,w.weighIns,w.odd,w.left]);
 if(r.ready){assert.ok(Math.abs(r.raw-w.raw)<1e-6);assert.deepEqual([r.burn,r.low,r.high,r.byHand,r.agrees,r.early],[w.burn,w.low,w.high,w.hand,w.agrees,w.early])}
});

test('today’s food never counts, and this morning’s weigh-in does',()=>{
 const c=named('28 steady days'),was=Burn.estimate(c.input,c.day);c.input.food.push({day:c.day,kcal:6000,meals:4});assert.deepEqual(Burn.estimate(c.input,c.day),was);
 c.input.weighIns.at(-1).lb+=2;assert.notEqual(Burn.estimate(c.input,c.day).raw,was.raw);
});
test('a half-logged day gives the same answer as a day with nothing logged',()=>{
 const half=named('3 days that look short are left out'),none=copy(half);none.input.food=none.input.food.filter(f=>f.kcal!==900);
 const a=Burn.estimate(half.input,half.day),b=Burn.estimate(none.input,none.day);assert.equal(a.raw,b.raw);assert.equal(a.left.length,3);
});
test('always logging 10% low gives a burn 10% lower than the food side, so the two still fit',()=>{
 const c=named('28 steady days'),a=Burn.estimate(c.input,c.day);for(const f of c.input.food)f.kcal*=.9;const b=Burn.estimate(c.input,c.day);assert.ok(Math.abs((a.raw-b.raw)-a.eaten*.1)<1);
});
test('the order of the rows makes no difference, and nothing handed in is changed',()=>{
 const freeze=o=>{Object.values(o).forEach(v=>v&&typeof v==='object'&&freeze(v));return Object.freeze(o)};
 for(const c of cases){const p=copy(c.input);p.food.reverse();p.weighIns.reverse();assert.deepEqual(Burn.estimate(p,c.day),Burn.estimate(freeze(copy(c.input)),c.day),c.name)}
});
test('nonsense gives no answer, never a wrong one or a crash',()=>{
 for(const [d,day] of [[null,'2027-03-01'],[undefined,'2027-03-01'],[{},'2027-03-01'],[{food:[],weighIns:[]},'x'],[{},null],[{},'2027-02-30'],[{food:[{day:'bad',kcal:2000,meals:3}],weighIns:[{day:'2027-02-31',lb:170}]},'2027-03-01']]){const r=Burn.estimate(d,day);assert.equal(r.ready,false);assert.equal(r.why,'none');assert.equal(r.burn,undefined);assert.deepEqual(Burn.history(d,day),[]);assert.equal(Burn.latest(d,day).last,null)}
});
test('no answer ever carries a number that is not a number',()=>{for(const c of cases)assert.ok(!/null|NaN|Infinity/.test(JSON.stringify(Burn.estimate(c.input,c.day),(k,v)=>typeof v==='number'&&!Number.isFinite(v)?'NaN':v)),c.name)});
test('it says what is still needed',()=>{
 const soon=named('20 days is too soon'),r=Burn.estimate(soon.input,soon.day);assert.deepEqual([r.days,r.need.days],[20,21]);
 const thin=named('4 food days a week is not enough'),t=Burn.estimate(thin.input,thin.day);assert.ok(t.counted<t.need.food);
 const late=named('no weigh-in in the last week'),s=Burn.estimate(late.input,late.day);assert.deepEqual([s.lastWeek,s.need.lastWeek],[0,3]);
 const fresh=named('day 3 of a new phase');assert.equal(Burn.estimate(fresh.input,fresh.day).settling,true);
});
test('a new phase keeps the last answer on hand with its date',()=>{
 const c=named('day 3 of a new phase'),r=Burn.latest(c.input,c.day);assert.equal(r.now.ready,false);assert.equal(r.last.day,'2027-03-04');assert.ok(r.last.burn>2000);
 const ok=named('28 steady days');assert.equal(Burn.latest(ok.input,ok.day).last,null);
});
test('the line is one answer a morning, each worked out only from what was known then',()=>{
 const c=named('60 days: only the last 35 count'),line=Burn.history(c.input,c.day,84);assert.equal(line.length,40);assert.equal(line.at(-1).day,c.day);
 for(const p of [line[0],line[20]]){const then=copy(c.input);then.food=then.food.filter(f=>f.day<p.day);then.weighIns=then.weighIns.filter(w=>w.day<=p.day);assert.equal(Burn.estimate(then,p.day).burn,p.burn)}
 assert.ok(line.every((p,i)=>!i||p.day===add(line[i-1].day,1)));
});

const normal=(()=>{const page=fs.readFileSync('tracker.html','utf8'),a=page.indexOf('function normDate(v) {');assert.ok(a>0);return vm.runInNewContext('('+page.slice(a,page.indexOf('\n}',a)+2)+')')})();
test('the app’s own rows are read as they are stored',()=>{
 const entries=[
  {id:'1',day:'2027-02-01',meal:'breakfast',kcal:'1,200'},{id:'2',day:'2/1/2027',meal:'dinner',kcal:800},{id:'3',day:'2027-02-01',meal:'dinner',kcal:'50.5'},{id:'4',day:'2027-02-01',meal:'snack',kcal:0},
  {id:'5',day:'2027-02-02',meal:'lunch',kcal:600,bookingId:'b1'},{id:'6',day:'2027-02-02',meal:'dinner',kcal:700},{id:'7',day:'2027-02-03',meal:'lunch',kcal:500,bookingId:'b1'},
  {id:'8',day:'',meal:'lunch',kcal:500},{id:'9',day:'2027-02-04',meal:'lunch',kcal:-5},{id:'10',day:'2027-02-04',meal:'lunch',kcal:'abc'},{id:'11',day:'2027-02-04',meal:'lunch',kcal:''},null];
 const daily=[{date:'2027-02-01',weight:'171.4'},{date:'2/2/2027',weight:171},{date:'2027-02-03',weight:''},{date:'2027-02-04',weight:1718},{date:'2027-02-05',weight:null,waist:33},{date:'nope',weight:170}];
 const phases=[{startDate:'2027-02-01',kcal:'2195'},{startDate:'2027-01-01',kcal:''},{startDate:'',kcal:9}],D=copy(Burn.read({entries,daily,phases,normal,marks:{'2027-02-01':'full','2027-02-02':'maybe'},start:'1/15/2027'}));
 assert.deepEqual(D,{food:[{day:'2027-02-01',kcal:2050.5,meals:2,mark:'full'},{day:'2027-02-02',kcal:700,meals:1,waiting:true},{day:'2027-02-03',kcal:0,meals:0,waiting:true}],weighIns:[{day:'2027-02-01',lb:171.4},{day:'2027-02-02',lb:171}],phases:[{start:'2027-01-01',kcal:null},{start:'2027-02-01',kcal:2195}],start:'2027-01-15'});
});
test('a confirmed booking counts like any other food',()=>{
 const entries=[{id:'a',day:'2027-02-02',meal:'lunch',kcal:600,bookingId:'b'},{id:'b',day:'2027-02-02',meal:'dinner',kcal:700}];
 assert.deepEqual(copy(Burn.read({entries,normal,confirmed:()=>true}).food),[{day:'2027-02-02',kcal:1300,meals:2}]);assert.deepEqual(copy(Burn.read()),{food:[],weighIns:[],phases:[]});
});
test('rows in, answer out: the same as the plain version',()=>{
 const c=named('28 steady days'),entries=c.input.food.flatMap((f,i)=>['breakfast','lunch','dinner','snack'].map((meal,k)=>({id:i+'-'+k,day:f.day,meal,kcal:String(f.kcal/4)}))),daily=c.input.weighIns.map(w=>({date:w.day,weight:String(w.lb)})),phases=c.input.phases.map(p=>({startDate:p.start,kcal:String(p.kcal)}));
 assert.deepEqual(Burn.estimate(Burn.read({entries,daily,phases,normal}),c.day),Burn.estimate(c.input,c.day));
});

/* 400 made-up people each time, always the same ones, whose true burn is known. */
const people=(n,days,{burn=2400,eat=2200,water=1,half=0,skip=0,seed=7}={})=>{let s=seed;const u=()=>{s=(s*1664525+1013904223)>>>0;return s/2**32},g=()=>Math.sqrt(-2*Math.log(u()+1e-12))*Math.cos(2*Math.PI*u());
 return Array.from({length:n},()=>{let w=170,x=g()*water;const D={food:[],weighIns:[],phases:[]};for(let i=0;i<=days;i++){const day=add('2027-01-01',i);if(u()<.85)D.weighIns.push({day,lb:Math.round((w+x+g()*.3)*10)/10});if(i===days)break;const k=Math.max(800,eat+g()*200);w+=(k-burn-g()*120)/3500;x=.5*x+Math.sqrt(.75)*g()*water;if(u()>=skip){const h=u()<half;D.food.push({day,kcal:Math.round(h?k*.5:k),meals:h?2:4})}}return Burn.estimate(D,add('2027-01-01',days))}).filter(r=>r.ready)};
const within=(rs,burn,share)=>rs.map(r=>Math.abs(r.raw-burn)).sort((a,b)=>a-b)[Math.floor(share*(rs.length-1))];
test('it finds a burn it was never told, and gets closer with more days',()=>{
 const a=people(400,21),b=people(400,28),c=people(400,35),two=r=>within(r,2400,.68);assert.ok(two(a)<240&&two(b)<160&&two(c)<115,[two(a),two(b),two(c)].join());assert.ok(two(a)>two(b)&&two(b)>two(c));
 for(const r of [a,b,c]){const off=r.reduce((s,x)=>s+x.raw-2400,0)/r.length;assert.ok(Math.abs(off)<30,'leans '+off);const share=r.filter(x=>x.low<=2400&&2400<=x.high).length/r.length;assert.ok(share>.72&&share<.9,'range holds '+share)}
});
test('one day in seven half logged does not pull it down',()=>{const r=people(400,35,{half:1/7}),off=r.reduce((s,x)=>s+x.raw-2400,0)/r.length;assert.ok(r.length>300&&Math.abs(off)<30,'leans '+off)});

test('it only does math: nothing saved, sent, shown or proposed, and no person’s numbers in it',()=>{
 const code=source.replace(/\/\*[\s\S]*?\*\//g,'').replace(/\/\/.*$/gm,'');
 assert.doesNotMatch(code,/localStorage|sessionStorage|indexedDB|fetch|XMLHttpRequest|sendBeacon|postMessage|document|navigator|innerHTML|putRec|enqueue|Settings|Date\.now|new Date\(\)|Math\.random|console/);
 assert.doesNotMatch(code,/target|propos|carbs|protein|bulk|minicut/i);assert.doesNotMatch(source,/1[67]\d(\.\d)?\s*lb|2,?195|1,?750/);
 assert.deepEqual(Object.keys(Burn),['RULES','read','estimate','history','latest']);assert.ok(Object.isFrozen(Burn)&&Object.isFrozen(Burn.RULES));
});
test('in the app it adds one name to the page and nothing else',()=>{const w={};vm.runInNewContext(source,{window:w});assert.deepEqual(Object.keys(w),['FitBurn']);const c=named('28 steady days');assert.equal(w.FitBurn.estimate(c.input,c.day).burn,c.want.burn)});

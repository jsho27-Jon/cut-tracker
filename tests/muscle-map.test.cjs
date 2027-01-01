// Muscle map: levels, weeks and words. Counting from saved workouts is checked in the browser tests.
const test=require('node:test'),a=require('node:assert'),fs=require('fs'),vm=require('vm');const src=fs.readFileSync('muscle-map.js','utf8'),w={};vm.runInNewContext(src,{window:w});const M=w.FitMuscles,same=(x,y,m)=>a.deepEqual(JSON.parse(JSON.stringify(x)),y,m);
const data=(rows,plan={Chest:12,Back:12,Glutes:3},easy=false)=>({easy,plan,rows:rows.map(([m,sets,help=0])=>({m,sets,help,lifts:sets?[{name:'A & <b>',sets}]:[]}))});
test('levels use actual target at every edge; extra training is not a missed target',()=>{same([0,1,4,5,9,10,20,21].map(n=>M.level(n,10)),[0,1,1,2,2,3,4,4]);a.equal(M.level(3,3),3);a.equal(M.level(4,3),4);a.equal(M.level(6,0),1);a.equal(M.level(0,0),0)});
test('this week starts on Monday; the other choice is seven days with today',()=>{
 same(M.span('2027-01-01','week'),{from:'2026-12-28',to:'2027-01-01'});same(M.span('2026-12-28','week'),{from:'2026-12-28',to:'2026-12-28'});same(M.span('2027-01-03','week'),{from:'2026-12-28',to:'2027-01-03'});same(M.span('2027-01-01','7'),{from:'2026-12-26',to:'2027-01-01'});same(M.span('2026-03-08','7'),{from:'2026-03-02',to:'2026-03-08'},'clock change');
});
test('the summary reports remaining planned sets, not generic ranges or missed days',()=>{
 a.match(M.summary(M.rows(data([]))),/^Nothing logged yet/);a.equal(M.summary(M.rows(data([['Chest',12],['Back',4]]))),'1 of 3 muscles reached their weekly plan. Sets remaining: Glutes (3) and Back (8).');a.equal(M.summary(M.rows(data([['Chest',12],['Back',12],['Glutes',3],['Abs',2],['Calves',0,3]]))),'3 of 3 muscles reached their weekly plan.');
 a.equal(M.summary(M.rows(data([['Calves',3],['Biceps',0,6],['Abs',4]],{Calves:3}))),'1 of 1 muscles reached their weekly plan.');
 a.equal(M.summary(M.rows(data([['Abs',4]],{}))),'Hard sets logged. No main-muscle targets in the current program.');
 const r=M.rows(data([['Calves',2],['Abs',1],['Biceps',0,4]],{Calves:2,'Custom muscle':3},true));
 const c=r.find(x=>x.m==='Calves');a.equal(c.level,3);a.equal(c.left,0);a.equal(r.find(x=>x.m==='Custom muscle').left,3);a.equal(r.find(x=>x.m==='Abs').left,0);
 a.match(M.view(data([['Calves',2]],{Calves:2},true)),/easy week/);
});
test('the picture never stands alone: every muscle has its number and a word, names are escaped, and the body has both sides',()=>{
 const html=M.view(data([['Chest',12],['Back',4,6],['Glutes',21],['Neck & <i>',2]]),{pick:'Back'});
 for(const m of ['Chest','Back','Glutes'])a.match(html,new RegExp('mm-row l\\d" data-muscle="'+m+'"'));a.match(html,/12 sets<\/span>/);a.match(html,/Plan reached/);a.match(html,/Above plan/);a.match(html,/8 to go/);a.match(html,/helped in 6 sets/);
 a.ok(!html.includes('<i>"')&&!html.includes('A & <b>'));a.match(html,/A &amp; &lt;b&gt;/);a.match(html,/Neck &amp; &lt;i&gt;/);a.match(html,/role="img" aria-label="Front and back of a body/);
 for(const m of M.ORDER)a.ok(html.includes('<g class="mm-m l')&&src.includes('"'+m+'":['),m);a.match(html,/Not in your plan: /);
});
test('read only, and ours: nothing saved, sent or loaded',()=>{a.doesNotMatch(src,/localStorage|fetch\(|XMLHttp|url\(http|<image|postMessage/);const h=fs.readFileSync('fitness.html','utf8'),fn=h.slice(h.indexOf('function muscleWeek'),h.indexOf('function coachData(){'));a.ok(fn.length>500);a.doesNotMatch(fn,/ls\.set|commitWork|saveDraft|settings\.[a-z.]+\s*=[^=]/)});

test('real muscleWeek uses canonical effective weeklyPlan including easy-week counts; read-only and permission-fenced',()=>{
 const h=fs.readFileSync('fitness.html','utf8'),w=h.slice(h.indexOf('function weeklyPlan(){'),h.indexOf('function latestWeek(')),m=h.slice(h.indexOf('function muscleWeek('),h.indexOf('function coachData(){')),ctx={access:true,enabled:true,easy:false,PG:[{ex:[{m:['Calves'],sets:3},{m:['Chest'],sets:4,ind:['Triceps']},{m:['Custom'],sets:1},{m:['Back'],sets:5,speed:true}]}],sessions:[],FitcoFlags:{on:()=>ctx.enabled},workoutAccess:()=>ctx.access,modelLift:e=>e.speed?{role:'speed'}:null,setsFor:e=>ctx.easy?Math.ceil(e.sets/2):e.sets,isEasy:()=>ctx.easy};
 vm.createContext(ctx);vm.runInContext(w+m,ctx);
 same(vm.runInContext("muscleWeek('2027-01-01','2027-01-07').plan",ctx),{Calves:3,Chest:4,Custom:1});
 ctx.easy=true;same(vm.runInContext("muscleWeek('2027-01-01','2027-01-07').plan",ctx),{Calves:2,Chest:2,Custom:1});ctx.enabled=false;a.equal(vm.runInContext("muscleWeek('2027-01-01','2027-01-07')",ctx),null);ctx.enabled=true;ctx.access=false;a.equal(vm.runInContext("muscleWeek('2027-01-01','2027-01-07')",ctx),null);
});

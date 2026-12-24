/* Recovery patterns in Signals, and keeping every check-in answer. Synthetic data only. */
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{test}=require('node:test');
const src=fs.readFileSync('fitness.html','utf8'),J=x=>JSON.parse(JSON.stringify(x));
const cut=(a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i);assert.ok(i>=0&&j>i,'missing: '+a);return src.slice(i,j)};
const box={window:{}};box.FitDay=(vm.runInNewContext(fs.readFileSync('days.js','utf8'),box),box.window.FitDay);vm.runInNewContext(fs.readFileSync('signals.js','utf8'),box);const S=box.window.TrainingSignals;
const TODAY='2026-12-23',back=n=>new Date(Date.parse('2026-12-21T00:00:00Z')-n*7*864e5).toISOString().slice(0,10);   // Mondays
const day=(n,sets,answers={},extra={})=>({day:back(n),easy:false,answers,sets:sets.flatMap(([ex,m,count])=>Array.from({length:count},(_,i)=>({ex,name:ex+' name',m,k:'m',i,w:100,r:8}))),...extra});
const OK=[2,1,1,0],SORE=[2,1,1,2],HARD=[1,2,2,1];
test('compares a person\'s lower-set and higher-set weeks, with exact counts',()=>{
  const list=[];for(let n=1;n<=8;n++){const high=n<=4;list.push(day(n,[['bp','Chest',high?14:9]],{bp:high?SORE:OK}))}
  const p=J(S.patterns(TODAY,list)),c=p.muscles[0];
  assert.deepEqual([p.answers,p.flagged,p.answered],[8,4,8]);assert.equal(c.link,'more');
  assert.deepEqual(c.low,{min:9,max:9,answers:4,flagged:0});assert.deepEqual(c.high,{min:14,max:14,answers:4,flagged:4});
  const h=S.recovery(TODAY,list);assert.match(h,/9 sets a week: 0 of 4 flagged/);assert.match(h,/more often in your higher-set weeks/);assert.match(h,/Your program stays the same/);
});
test('no pattern is claimed when there is none, or too little to compare',()=>{
  const mixed=[];for(let n=1;n<=8;n++)mixed.push(day(n,[['bp','Chest',n<=4?14:9]],{bp:n%2?SORE:OK}));
  assert.equal(S.patterns(TODAY,mixed).muscles[0].link,'none');
  const short=[1,2,3,4,5].map(n=>day(n,[['bp','Chest',8+n]],{bp:SORE}));assert.equal(S.patterns(TODAY,short).muscles[0].link,undefined);
  const same=[1,2,3,4,5,6,7,8].map(n=>day(n,[['bp','Chest',10]],{bp:SORE}));assert.equal(S.patterns(TODAY,same).muscles[0].link,undefined);
  assert.match(S.recovery(TODAY,same),/Still learning · 1/);
});
test('skips this week, easy weeks, missing and broken answers',()=>{
  const p=J(S.patterns(TODAY,[day(0,[['bp','Chest',5]],{bp:SORE}),day(1,[['bp','Chest',5]],{bp:SORE},{easy:true}),day(2,[['bp','Chest',5]]),day(3,[['bp','Chest',5]],{bp:[1,2],gone:SORE}),day(40,[['bp','Chest',5]],{bp:SORE})]));
  assert.equal(p.answers,0);assert.match(S.recovery(TODAY,[]),/No check-in answers/);assert.equal(S.recovery('not a date',[]),'');
});
test('counts the progression models\' muscle check-ins, where only "Still sore" is a flag',()=>{
  const p=J(S.patterns(TODAY,[day(1,[['bp','Chest',5]],{},{checkin:{Chest:4}}),day(2,[['bp','Chest',5]],{},{checkin:{Chest:3,Back:4}}),day(3,[['bp','Chest',5]],{bp:HARD})]));
  assert.deepEqual([p.answers,p.flagged],[3,2]);
});
test('lists lifts flagged at least half the time, and escapes names',()=>{
  const list=[1,2,3,4].map(n=>{const d=day(n,[['bp','Chest',5]],{bp:n<4?SORE:OK});d.sets.forEach(x=>{x.name='<img src=x>'});return d}),h=S.recovery(TODAY,list);
  assert.deepEqual(J(S.patterns(TODAY,list).lifts),[{name:'<img src=x>',answers:4,flagged:3}]);assert.ok(!h.includes('<img')&&h.includes('&lt;img'));
});
test('answers survive the Sheet. Older rows and damaged cells still load',()=>{
  const c=vm.createContext({pidOf:s=>s.program||'cpb',ymd:()=>TODAY,num:(v,d)=>{const n=parseFloat(v);return isNaN(n)?d:n},yes:v=>v==='Yes'});
  vm.runInContext(cut('function sessionRows(','function parseProg(')+cut('function parseLog(','function applySet('),c);
  const s={id:'s1',ts:1,block:1,cycle:1,week:2,day:'u',dayName:'Upper',program:'p1',notes:{},answers:{bp:HARD,row:OK},sets:[['bp',0],['bp',1],['row',0]].map(([ex,i])=>({ex,name:ex,m:'Chest',k:'m',i,w:200,r:8}))};
  const rows=J(c.sessionRows(s)),load=r=>J(c.parseLog([[],...r])[0]);
  assert.deepEqual(rows.map(r=>r[20]),['Reps left 1, pump 2, workload 2, recovery 1','','Reps left 2, pump 1, workload 1, recovery 0']);assert.deepEqual(load(rows).answers,{bp:HARD,row:OK});
  assert.equal(load(rows.map(r=>r.slice(0,20))).answers,undefined);rows[0][20]='Reps left 9, pump 2, workload 2, recovery 1';assert.deepEqual(load(rows).answers,{row:OK});
});
test('the Signals section is behind its own flag and cannot change a program',()=>{
  const own=(()=>{const w={};vm.runInNewContext(fs.readFileSync('features.js','utf8'),{window:w});return Object.fromEntries(w.FITCO_FEATURES.map(f=>[f.key,f]))})().signalRecovery;assert.equal(own.def,false);assert.equal(own.adminDefault,true);
  assert.match(fs.readFileSync('shell.js','utf8'),/full&&on\('signalRecovery'\)\?TrainingSignals\.recovery/);
  assert.ok(!/localStorage|fetch\(|commitWork/.test(fs.readFileSync('signals.js','utf8')));
});

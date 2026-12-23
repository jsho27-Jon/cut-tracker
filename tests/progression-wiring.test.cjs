/* How Volume Climb and Power + Size connect to fitness.html. The rules are tested in progression-models.test.cjs. */
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{test}=require('node:test');
const src=fs.readFileSync('fitness.html','utf8'),J=x=>JSON.parse(JSON.stringify(x));
const cut=(a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i);assert.ok(i>=0&&j>i,'missing: '+a);return src.slice(i,j)};
const load=(code,ctx={},want)=>{const c=vm.createContext(ctx);vm.runInContext(code+';this.out='+want,c);return c.out};
test('the feature is off by default and can be paused by an admin',()=>{
  assert.equal((()=>{const w={};vm.runInNewContext(fs.readFileSync('features.js','utf8'),{window:w});return Object.fromEntries(w.FITCO_FEATURES.map(f=>[f.key,f]))})().progressionModels.def,false);
  assert.match(cut('const modelOf=','let modelMemo'),/FitcoFlags\.on\('progressionModels'\)/);
});
test('check-ins survive the Sheet, and older 19-column rows still load',()=>{
  const c=vm.createContext({pidOf:s=>s.program||'cpb',ymd:()=>'2026-12-22',num:(v,d)=>{const n=parseFloat(v);return isNaN(n)?d:n},yes:v=>v==='Yes'});
  vm.runInContext(cut('function sessionRows(','function parseProg(')+cut('function parseLog(','function applySet('),c);
  const s={id:'s1',ts:1,block:1,cycle:1,week:2,day:'u1',dayName:'Upper 1',program:'p1',notes:{},checkin:{Chest:3},sets:[{ex:'bp',name:'Bench',m:'Chest',k:'m',i:0,w:200,r:8},{ex:'bp',name:'Bench',m:'Chest',k:'m',i:1,w:200,r:8},{ex:'row',name:'Row',m:'Back',k:'m',i:0,w:150,r:8}]};
  const rows=c.sessionRows(s);assert.ok(rows.every(r=>r.length===21));assert.deepEqual(J(c.parseLog([[],...rows])[0].checkin),{Chest:3});
  const old=J(c.parseLog([[],...rows.map(r=>r.slice(0,19))])[0]);assert.equal(old.checkin,undefined);assert.equal(old.sets.length,3);assert.equal(old.program,'p1');
});
test('choosing a model is written to the Sheet, so a reload keeps it',()=>{
  const seen=[];const f=load(cut('async function putSettings(','\n'),{commitWork:(v,tabs)=>seen.push(tabs),settings:{vp:{}},flush(){}},'putSettings');
  f({vp:{model:'climb'}});assert.ok(seen[0].includes('progs'));
});
test('both programs are complete and every speed lift finds its heavy lift',()=>{
  const T=load(cut('const X=(id','const BLANK_HOWTO'),{},'TEMPLATES'),box={window:{}};vm.runInNewContext(fs.readFileSync('progression-models.js','utf8'),box);
  for(const k of ['climb4','ps5']){const t=T[k],ids=t.days.flatMap(d=>d.ex.map(e=>e.id));
    assert.equal(new Set(ids).size,ids.length);assert.equal(t.deload,t.weeks);assert.ok(box.window.FitcoModels.MODELS[t.model]);
    for(const d of t.days)for(const e of d.ex){assert.ok(e.sets>=1&&e.sets<=6&&e.lo<=e.hi&&e.inc>0&&e.m[0]);if(/^speed:/.test(e.p||''))assert.ok(ids.includes(e.p.split(':')[1]))}
    const days=t.days.map(d=>({...d,ex:d.ex.map(e=>({...e,id:'p9_'+e.id}))})),n=Object.keys(box.window.FitcoModels.plan({model:t.model,days,sessions:[],week:1}).lifts);
    assert.equal(n.length,ids.length)}
  assert.deepEqual(Object.keys(T).filter(k=>!T[k].model),['pp','ppl','pb','ul','fb4','w531']);
});

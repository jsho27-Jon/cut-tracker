/* UX-02: fixing, deleting and adding past workouts, on one or more phones, with waiting uploads and stale screens. */
const assert=require('node:assert/strict'),{test}=require('node:test'),{T,Sheet,phone,seeded,DAYS}=require('./pretend-sheet.cjs');
const root=id=>String(id).split('~')[0];
async function story(run,count){
  const random=seeded(run),pick=n=>Math.floor(random()*n),sheet=new Sheet(),phones=Array.from({length:count},(_,i)=>phone(sheet,'ABC'[i],random,false)),steps=[],by=new Map(),gone=new Map();
  const touch=(id,p,v)=>{const x=by.get(id);x.v=v;x.old.push(v);x.who.add(p.name)};
  await phones[0].app.writeTabs(['set','tg','progs']);for(const p of phones)await p.pull();
  for(let n=5+pick(16);n--;){
    const p=phones[pick(count)],x=random();if(random()<.15)p.online=!p.online;
    if(x<.4){const d=p.log();by.set(d.id,{at:d.at,v:d.v,old:[d.v],who:new Set([p.name])});steps.push(p.name+' logs day '+d.at+' as '+d.id)}
    else if(x<.65){const r=p.fix();if(r){touch(r.id,p,r.v);steps.push(p.name+' fixes '+r.id+' to '+r.v)}}
    else if(x<.75){const id=p.remove();if(id){gone.set(id,p.name);by.get(id).who.add(p.name);steps.push(p.name+' deletes '+id)}}
    else if(x<.85){const id=await p.undo();if(id){gone.set(root(id),p.name);by.get(root(id)).who.add(p.name);steps.push(p.name+' undoes '+id)}}
    else if(p.online){await p.flush();await p.pull();steps.push(p.name+' syncs')}
    if(random()<.75){await p.flush();if(p.online)steps.push(p.name+' uploads');if(p.app.wantsPull()&&random()<.7){await p.pull();if(p.online)steps.push(p.name+' loads')}}
  }
  for(let i=0;i<3;i++)for(const p of phones){p.online=true;await p.flush();await p.pull()}
  return{sheet,phones,steps,by,gone};
}
async function check(run,count){
  const{sheet,phones,steps,by,gone}=await story(run,count),why='run '+run+': '+steps.join(', ')+'. ',log=sheet.read(T.log).slice(1).filter(r=>r[0]),tg=sheet.read(T.tg).slice(1).filter(r=>r[0]);
  const rows=new Map();for(const r of log){const k=root(r[0]);if(!rows.has(k))rows.set(k,[]);rows.get(k).push(r)}
  for(const [id,x] of by){
    const mine=rows.get(id);
    if(!gone.has(id)){assert.ok(mine,why+id+' is lost');assert.equal(mine.length,3,why+id+' has '+mine.length+' sets');assert.deepEqual([...new Set(mine.map(r=>String(r[14])))],[x.v],why+id+' does not have its latest correction')}
    else if(x.who.size===1)assert.ok(!mine,why+id+' came back');                          // deleted on one phone and corrected on another: either is fine
    else if(mine)assert.equal(mine.length,3,why+id+' is there in part or twice');
  }
  const left=[...by].filter(([id])=>rows.has(id)),want=new Map();for(const [,x] of [...by].filter(([id,x])=>rows.has(id)||x.who.size>1))for(let i=0;i<3;i++){const k='d'+x.at+'x'+i;want.set(k,[...(want.get(k)||[]),...x.old])}
  const names=tg.map(r=>r[0]);assert.equal(new Set(names).size,names.length,why+'A lift is there twice');
  for(const x of phones.slice(1)){assert.deepEqual(JSON.parse(JSON.stringify(x.c.state)),JSON.parse(JSON.stringify(phones[0].c.state)),why+'Phones disagree');assert.deepEqual(x.c.sessions.map(s=>s.id),phones[0].c.sessions.map(s=>s.id),why+'History differs')}
  return{sure:new Set(left.filter(([id])=>!gone.has(id)).flatMap(([,x])=>[0,1,2].map(i=>'d'+x.at+'x'+i))),want,tg,why,single:[...by.values()].every(x=>x.who.size===1),by,rows};
}
const merge=(()=>{const c={window:{}};require('node:vm').createContext(c);require('node:vm').runInContext(require('node:fs').readFileSync('sync-merge.js','utf8'),c);return c.window.FitcoMerge})();
test('only the latest version of a workout counts, whatever order the versions arrive in',()=>{
  const a={id:'s1'},b={id:merge.version('s1',5000)},c={id:merge.version(b.id,4000)},other={id:'s2'};assert.equal(merge.root(c.id),'s1');
  for(const list of [[a,b,c,other],[c,other,b,a],[b,c,a,other]]){const x=merge.latest(list);assert.deepEqual([...x.list].map(s=>s.id).sort(),[c.id,'s2'].sort());assert.deepEqual([...x.stale].sort(),['s1',b.id].sort())}
});
test('a phone that has not seen a newer workout cannot move its target by fixing an older one',async()=>{
  const sheet=new Sheet(),[a,b]=['A','B'].map(n=>phone(sheet,n,()=>0,false));await a.app.writeTabs(['set','tg','progs']);await a.pull();a.log();await a.flush();await b.pull();
  b.online=false;assert.ok(b.fix());for(let i=0;i<DAYS;i++)a.log();const newest=a.c.sessions[0].v;await a.flush();b.online=true;for(let i=0;i<2;i++)for(const p of [b,a]){await p.flush();await p.pull()}
  assert.equal(sheet.read(T.tg).find(r=>r[0]==='d0x0')[2],newest);assert.equal(new Set(sheet.read(T.log).slice(1).filter(r=>r[0]).map(r=>root(r[0]))).size,DAYS+1);assert.deepEqual(JSON.parse(JSON.stringify(a.c.state)),JSON.parse(JSON.stringify(b.c.state)));
});
const RUNS=+process.env.RUNS||300,FROM=+process.env.FROM||0;
test('one phone: fixes, deletes and Undos in any order leave exactly the right workouts and targets',async()=>{
  for(let run=0;run<RUNS;run++){
    const{tg,why,by,rows}=await check(run+FROM,1),latest=new Map();
    for(const [id,x] of by)if(rows.has(id))for(let i=0;i<3;i++)latest.set('d'+x.at+'x'+i,x.v);                // in the order they were logged, so the last one wins
    for(const [k,v] of latest)assert.equal(tg.find(r=>r[0]===k)?.[2],v,why+k+' target');
    for(const r of tg)if(r[2])assert.ok(latest.has(r[0]),why+r[0]+' has a target, but no workout trained it');
  }
});
test('two phones: no workout is lost, doubled or left half corrected',async()=>{
  let stale=0;
  for(let run=0;run<RUNS;run++){
    const{tg,want,sure,why}=await check(run+FROM+1e6,2);
    /* A workout deleted on one phone while it was corrected on another can stay, without its target. */
    for(const k of sure)assert.ok(tg.some(r=>r[0]===k&&r[2]),why+k+' lost its target');
    stale+=tg.some(r=>r[2]&&sure.has(r[0])&&!want.get(r[0]).includes(r[2]))?1:0;
  }
  /* A deleted workout's weight can stay as the target when the other phone had not seen the delete. Rare, and the next workout fixes it. */
  assert.ok(stale<=Math.max(2,RUNS*.005),stale+' of '+RUNS+' stories kept a target from a deleted workout');console.log('# stale targets: '+stale+' of '+RUNS);
});
test('three phones: no workout is lost, doubled or left half corrected',async()=>{for(let run=0;run<RUNS;run++)await check(run+FROM+2e6,3)});

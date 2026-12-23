/* REL-01 and REL-02: any mix of workouts, Undos, waiting uploads and stale phones.
   Runs the app's real saving, merging and Undo code against a pretend Sheet, then checks that the Sheet holds
   exactly what the remaining workouts say. */
const assert=require('node:assert/strict'),{test}=require('node:test');
const {T,Sheet,phone,seeded,clone,DAYS}=require('./pretend-sheet.cjs');
async function story(run,count,plain){
  const random=seeded(run),pick=n=>Math.floor(random()*n),sheet=new Sheet(),phones=Array.from({length:count},(_,i)=>phone(sheet,'ABC'[i],random,plain)),done=new Map(),steps=[],all=new Map(),undone=[];
  await phones[0].app.writeTabs(['set','tg','progs']);for(const p of phones)await p.pull();
  for(let n=4+pick(14);n--;){
    const p=phones[pick(count)],x=random();if(random()<.15)p.online=!p.online;
    if(x<.5){const d=p.log();done.set(d.id,d);all.set(d.id,d);steps.push(p.name+' logs day '+d.at+' as '+d.id)}
    else if(x<.8){const id=await p.undo();if(id){done.delete(id);undone.push(id);steps.push(p.name+' undoes '+id)}}
    else if(p.online){await p.flush();await p.pull();steps.push(p.name+' syncs')}
    if(random()<.75){await p.flush();if(p.online)steps.push(p.name+' uploads');if(p.app.wantsPull()&&random()<.7){await p.pull();if(p.online)steps.push(p.name+' loads')}}
  }
  for(let i=0;i<2;i++)for(const p of phones){p.online=true;await p.flush();await p.pull()}
  return{sheet,phones,done,steps,all,undone};
}
async function check(run,count,plain){
  const{sheet,phones,done,steps,all,undone}=await story(run,count,plain),why='run '+run+': '+steps.join(', ')+'. ',rows=sheet.read(T.tg).slice(1).filter(r=>r[0]),log=sheet.read(T.log).slice(1).filter(r=>r[0]);
  assert.deepEqual([...new Set(log.map(r=>r[0]))].sort(),[...done.keys()].sort(),why+'Workouts');assert.equal(log.length,done.size*3,why+'Sets');
  const want=new Map();for(const d of done.values())for(let i=0;i<3;i++){const k='d'+d.at+'x'+i;want.set(k,[...(want.get(k)||[]),d.v])}
  /* A target never disappears. When two phones each undo a workout with the same lift, one of those may be left behind. */
  const both=day=>new Set(undone.filter(id=>all.get(id).at===day).map(id=>id[0])).size>1,lifts=rows.map(r=>r[0]);
  assert.equal(new Set(lifts).size,lifts.length,why+'A lift is there twice');for(const k of want.keys())assert.ok(lifts.includes(k),why+k+' lost its target');
  for(const k of lifts)assert.ok(want.has(k)||both(+k[1]),why+k+' has a target, but no workout trained it');
  for(const r of rows){if(plain||both(+r[0][1])||!want.has(r[0]))continue;assert.ok(want.get(r[0]).includes(r[2]),why+r[0]+' has a target from '+r[2]+', not from a remaining workout: '+want.get(r[0]));assert.equal(r[4],'did '+r[2],why)}
  const s=sheet.read(T.set),place=['block','cycle','week','nextDay'].map(k=>+(s.find(r=>r[0]===k)[1]||0)),far=[...done.values()].map(d=>d.to).sort((a,b)=>b[1]-a[1]||b[2]-a[2]||b[3]-a[3])[0]||[1,1,1,0];
  /* Never behind a remaining workout. It can be ahead only when one phone built on a workout that another then undid. */
  const ahead=[...all.values()].some(d=>undone.some(id=>id[0]!==d.id[0]&&d.saw.has(id)));
  if(ahead)assert.ok(place[2]*DAYS+place[3]>=far[2]*DAYS+far[3],why+'Next day went back too far');else assert.deepEqual(place,far,why+'Next day');const p=sheet.read(T.progs).find(r=>r[0]==='p1');assert.deepEqual([+p[4],+p[7],+p[8],+(p[9]||0)],place,why+'Next day in the program list');
  assert.deepEqual(JSON.parse(p[12]).vp.decisions.map(d=>d.id).filter(id=>!done.has(id)),[],why+'Check-ins of undone workouts');
  for(const x of phones.slice(1))assert.deepEqual(clone(x.c.state),clone(phones[0].c.state),why+'Phones disagree');
}
test('the same workout logged on both phones by mistake: undoing one changes nothing else',async()=>{
  for(const [first,second] of [[0,1],[1,0]])for(const load of [false,true]){
    const sheet=new Sheet(),phones=[0,1].map(i=>phone(sheet,'AB'[i],()=>0,true));await phones[0].app.writeTabs(['set','tg','progs']);for(const p of phones)await p.pull();
    for(const p of phones){p.log();await p.flush()}                                    // same day, same numbers
    if(load)for(const p of phones)await p.pull();
    const before=sheet.read(T.tg),mine=phones[load?1:second];assert.ok(await mine.undo());await mine.flush();for(const p of phones)await p.pull();
    assert.deepEqual(sheet.read(T.tg),before);assert.equal(+sheet.read(T.set).find(r=>r[0]==='nextDay')[1],1);assert.equal(new Set(sheet.read(T.log).slice(1).map(r=>r[0])).size,1);for(const p of phones)assert.equal(p.c.state.dayIdx,1);
  }
});
test('two phones undo at the same moment, or one does while an old app removes a set: other workouts keep every set',async()=>{
  for(let run=0;run<(+process.env.UNDOS||1500);run++){
    const random=seeded(run+3e6),pick=n=>Math.floor(random()*n),sheet=new Sheet(),phones=['A','B'].map(n=>phone(sheet,n,random)),row=(id,i)=>[id,1,'',1,1,1,'No','d0','','x'+i,'','','Set',i+1,100,8,'No','','p1'];
    const ids=['s1','s2','s3','s4','s5','s6','s7'],gone=[...ids].sort(()=>random()-.5).slice(0,run%3?2:1);sheet.add(T.log,ids.flatMap((id,n)=>Array.from({length:2+(n*run)%4},(_,i)=>row(id,i))));
    const want=sheet.read(T.log).slice(1).filter(r=>!gone.includes(r[0])).map(r=>r[0]+r[9]).sort();let old=run%3?0:1;
    sheet.pause=async()=>{for(let i=pick(5);i--;)await null;if(old&&random()<.2){old=0;const g=sheet.tabs[T.log],i=1+g.slice(1).findIndex(r=>!gone.includes(r[0])&&r[0]);const id=g[i][0];if(g.filter(r=>r[0]===id).length>1){want.splice(want.indexOf(id+g[i][9]),1);g.splice(i,1)}}};
    await Promise.all(gone.map(async(id,n)=>{for(let t=0;t<8;t++)try{return await phones[n].app.removeRows({t:'unlog',id})}catch(e){if(e.code!=='net')throw e}throw Error('never finished')}));
    const got=sheet.read(T.log).slice(1).filter(r=>r[0]).map(r=>r[0]+r[9]).sort();for(const x of want)assert.ok(got.includes(x),'run '+run+' lost '+x+' while removing '+gone);
    assert.equal(new Set(got).size,got.length,'run '+run+': a set is there twice');assert.ok(!got.some(x=>gone.some(id=>x.startsWith(id))),'run '+run+': an undone workout came back '+gone+' '+got);
  }
});
test('the app closes in the middle of an Undo that hit another workout: the next try puts it back',async()=>{
  const sheet=new Sheet(),p=phone(sheet,'A',()=>0),row=(id,i)=>[id,1,'',1,1,1,'No','d0','','x'+i,'','','Set',i+1,100,8,'No','','p1'];sheet.add(T.log,['s1','s2','s3','s4'].flatMap(id=>[0,1,2].map(i=>row(id,i))));
  const ids=()=>sheet.read(T.log).slice(1).map(r=>r[0]+r[9]).sort(),call=sheet.call.bind(sheet);let closed=false;
  sheet.call=async(url,opts)=>{if(closed)throw Error('closed');if(url===':batchUpdate'){sheet.tabs[T.log].splice(1,3);await call(url,opts);closed=true;throw Error('closed')}return call(url,opts)};   // an old app removes s1 first, so the rows move
  await assert.rejects(p.app.removeRows({t:'unlog',id:'s2'}));assert.ok(!ids().includes('s3x0')||!ids().includes('s4x0'),'the test did not hit another workout');
  sheet.call=call;for(let t=0;t<3;t++)try{await p.app.removeRows({t:'unlog',id:'s2'});break}catch(e){assert.equal(e.code,'net')}
  assert.deepEqual(ids(),['s3x0','s3x1','s3x2','s4x0','s4x1','s4x2']);assert.equal(p.c.ls.get('tfc-rescue'),null);
});
const RUNS=+process.env.RUNS||300,FROM=+process.env.FROM||0;
test('two phones: any mix of workouts, Undos and stale uploads',async()=>{for(let run=0;run<RUNS;run++)await check(run+FROM,2)});
test('three phones: any mix of workouts, Undos and stale uploads',async()=>{for(let run=0;run<RUNS;run++)await check(run+FROM+5e6,3)});
test('two phones that log the same numbers, as people do',async()=>{for(let run=0;run<RUNS;run++)await check(run+FROM+9e6,2,true)});

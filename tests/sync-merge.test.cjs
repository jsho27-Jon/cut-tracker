/* REL-01 and REL-02: one device must never erase another device's work. */
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{test}=require('node:test');
const box={window:{}};vm.runInNewContext(fs.readFileSync('sync-merge.js','utf8'),box);const M=box.window.FitcoMerge,J=x=>JSON.parse(JSON.stringify(x));
const base=(tab,local,remote=local)=>J({l:M.mark(tab,local),r:M.mark(tab,remote)}),go=(...a)=>J(M.merge(...a));
const TG=(...rows)=>[['h'],...rows.map(([id,w,p='p1'])=>[id,id,w,'note','last',p])],val=(m,id)=>m.rows.slice(1).find(r=>r[0]===id)?.[2];
test('targets: rows changed elsewhere are kept, rows changed here are written',()=>{
  const old=TG(['a','100'],['b','50']),m=go('tg',TG(['a','110'],['b','50'],['c','70']),TG(['a','100'],['b','55']),base('tg',old));
  assert.deepEqual([val(m,'a'),val(m,'b'),val(m,'c')],['110','55','70']);assert.equal(m.moved,true);
});
test('targets: removals travel both ways, and an unchanged row does not come back',()=>{
  const old=TG(['a','1'],['b','2'],['c','3']);
  const m=go('tg',TG(['a','1'],['c','3']),TG(['b','2'],['c','3']),base('tg',old));assert.deepEqual(m.rows.slice(1).map(r=>r[0]),['c']);
});
test('notes: two different notes on one exercise are both kept',()=>{
  const n=t=>[['h'],['x','Bench',t]];
  assert.equal(go('notes',n('Seat 4'),n('Wide grip'),base('notes',n('')))
    .rows[1][2],'Seat 4\nWide grip');
  assert.equal(go('notes',n('Seat 4'),n('Seat 4, wide'),base('notes',n('Seat 4'))).rows[1][2],'Seat 4, wide');
  const kept=go('notes',n('Seat 4'),[['h']],base('notes',[['h']]));assert.equal(kept.rows[1][2],'Seat 4');
});
const SET=(c,w,d,program='p1',goal='Hypertrophy')=>[['h'],['block',1,''],['cycle',c,''],['week',w,''],['nextDay',d,''],['goal',goal,''],['program',program,'']],pos=m=>['cycle','week','nextDay'].map(k=>+m.rows.find(r=>r[0]===k)[1]);
test('place in the program: the device that is further along wins, but Undo and manual changes still work',()=>{
  const b=base('set',SET(1,1,1));
  assert.deepEqual(pos(go('set',SET(1,1,3),SET(1,1,2),b)),[1,1,3]);      // both trained
  assert.deepEqual(pos(go('set',SET(1,1,3),SET(1,2,0),b)),[1,2,0]);
  assert.deepEqual(pos(go('set',SET(1,1,1),SET(1,1,0),b)),[1,1,0]);      // only this device moved, backwards
  assert.deepEqual(pos(go('set',SET(1,2,2),SET(1,1,1,'p1','Strength'),b)),[1,2,2]);  // only a setting changed here
});
test('settings: another device switched programs, so this device leaves them alone',()=>{
  const m=go('set',SET(3,2,1,'p2'),SET(1,1,2),base('set',SET(1,1,1)));assert.deepEqual(pos(m),[3,2,1]);assert.equal(m.moved,true);
});
test('programs: edits to different programs both survive, in order',()=>{
  const P=(id,...ex)=>ex.map(e=>['d1','D','Day',60,e,e,'','','','',3,8,12,0,5,'No','','',id]),old=[['h'],...P('p1','a','b'),...P('p2','x')];
  const m=go('prog',[['h'],...P('p1','a','b'),...P('p2','x','y')],[['h'],...P('p1','b','a'),...P('p2','x')],base('prog',old));
  assert.deepEqual(m.rows.slice(1).map(r=>r[4]),['b','a','x','y']);
});
test('program list: a new setting here and progress elsewhere are both kept',()=>{
  const R=(week,day,json)=>[['h'],['p1','Mine','ul','Yes',1,3,'2026-12-01',1,week,day,5,5,json,'']];
  const m=go('progs',R(2,3,'{"a":1}'),R(1,1,'{"a":2}'),base('progs',R(1,1,'{"a":1}')));assert.deepEqual([m.rows[1][8],m.rows[1][9],m.rows[1][12]],[2,3,'{"a":2}']);
});
test('no earlier sync on record: nothing in the Sheet is dropped',()=>{
  const m=go('tg',TG(['a','110'],['z','9']),TG(['a','100']),undefined);assert.equal(val(m,'z'),'9');assert.equal(m.rows.length,3);
  assert.deepEqual(go('tg',[],TG(['a','1']),base('tg',TG(['a','1']))).rows.length,2);
});
test('only changed rows are written, and leftovers are cleared',()=>{
  const p=J(M.patch([['h'],['a',1],['b',2],['c',3]],[['h'],['a',1],['b',5]]));assert.deepEqual(p.data.map(d=>[d.row,d.values.length]),[[3,1]]);assert.equal(p.clearFrom,4);
  assert.deepEqual(J(M.patch([['h'],['a',1]],[['h'],['a',1]])),{data:[],clearFrom:0});
});
test('Undo puts back only what the workout changed and nobody changed since',()=>{
  const S=(d,t)=>({block:1,cycle:1,week:1,dayIdx:d,targets:t,last:{}}),c=J(M.change(S(1,{a:{w:[100]},b:{w:[50]}}),S(2,{a:{w:[105]},b:{w:[50]},c:{w:[20]}})));
  assert.deepEqual(J(M.unwind(S(2,{a:{w:[105]},b:{w:[50]},c:{w:[20]}}),c)),S(1,{a:{w:[100]},b:{w:[50]}}));
  assert.deepEqual(J(M.unwind(S(4,{a:{w:[120]},b:{w:[60]},c:{w:[20]}}),c)),S(4,{a:{w:[120]},b:{w:[60]}}));
});
test('a workout lost during a removal is noticed, repeats included',()=>{
  const row=(id,n)=>[id,1,'',1,1,1,'','d','D','bp','Bench','Chest','Set',n,100,8];
  const before=[['h'],row('s1',1),row('s1',2),row('s2',1)],gone=r=>r[0]==='s2';
  assert.equal(M.lost(before,[['h'],row('s1',1),row('s1',2)],gone).length,0);assert.deepEqual(J(M.lost(before,[['h'],row('s1',2),row('s2',1)],gone)).map(r=>r[13]),[1]);
});
/* A stale Undo: this device logged a workout, another device trained the same lifts since, then this device taps Undo. */
test('a stale Undo never removes or rewinds a target another device has changed since',()=>{
  const synced=TG(['new','100'],['old','110'],['alone','70']),there=TG(['new','105'],['old','120'],['alone','70'],['theirs','40']),here=TG(['old','100']);
  const m=go('tg',there,here,base('tg',synced),{undone:{tg:J(M.mark('tg',here))}});
  assert.deepEqual(['new','old','theirs','alone'].map(id=>val(m,id)),['105','120','40',undefined]);assert.equal(m.moved,true);
  assert.equal(val(go('tg',there,TG(['old','115']),base('tg',synced),{undone:{tg:J(M.mark('tg',here))}}),'old'),'115');   // trained again here after the Undo
});
test('deleting a program removes it everywhere, even if another device trained it',()=>{
  const synced=TG(['a','1','p1'],['x','1','p2']),m=go('tg',TG(['a','1','p1'],['x','2','p2']),TG(['a','1','p1']),base('tg',synced),{dropped:['p2']});assert.deepEqual(m.rows.slice(1).map(r=>r[0]),['a']);
});
test('check-in decisions from two devices are both kept, and Undo removes only its own',()=>{
  const R=(...ids)=>[['h'],['p1','Mine','ul','Yes',1,3,'2026-12-01',1,1,1,5,5,JSON.stringify({vp:{on:1,decisions:ids.map(id=>({id,ts:+id.slice(1),rows:[]}))}}),'']],ids=m=>JSON.parse(m.rows[1][12]).vp.decisions.map(d=>d.id);
  assert.deepEqual(ids(go('progs',R('w3','w1'),R('w2','w1'),base('progs',R('w1')))),['w3','w2','w1']);
  assert.deepEqual(ids(go('progs',R('w3','w2','w1'),R('w1'),base('progs',R('w2','w1')),{undone:{ids:['w2'],progs:J(M.mark('progs',R('w1')))}})),['w3','w1']);
});
test('rows keep their places: removed ones are emptied, new ones are added at the end',()=>{
  const p=J(M.arrange('tg',TG(['a','1'],['b','2'],['c','3']),TG(['a','1'],['c','4'],['d','5'])));
  assert.deepEqual(p.data.map(d=>[d.row,d.values.map(r=>r.slice(0,3))]),[[3,[['','(removed)',''],['c','c','4']]]]);assert.deepEqual(p.add.map(r=>r[0]),['d']);assert.equal(p.clearFrom,0);
});

const {test}=require('node:test'),assert=require('node:assert/strict');
const G=require('../greetings.js'),lib=require('../greetings-data.js');
const now=(m,d,h=10,y=2026)=>new Date(y,m-1,d,h);
test('approved corpus and all variants remain within 40 code points; all IDs distinct',()=>{
 assert.equal(lib.messages.length,355);assert.equal(Object.keys(lib.eligibility).length,30);
 assert.equal(new Set(lib.messages.map(m=>m.id)).size,355);
 for(const m of lib.messages){assert.ok(Array.from(G.message(m,'ABCDEFGHIJK').text).length<=40);const r=G.message(m,'A'.repeat(80));if(r)assert.ok(Array.from(r.text).length<=40)}
});
test('birthdays optional, valid, and leap rules',()=>{
 assert.ok(!G.eligible({now:now(2,28)}).includes('birthday'));
 assert.ok(G.eligible({now:now(2,28),birthday:{month:2,day:29}}).includes('birthday'));
 assert.ok(!G.eligible({now:now(2,28,10,2028),birthday:{month:2,day:29}}).includes('birthday'));
 assert.ok(G.eligible({now:now(2,29,10,2028),birthday:{month:2,day:29}}).includes('birthday'));
 assert.equal(G.trueBirthday({month:4,day:31}),false);assert.equal(G.trueBirthday({month:2,day:29}),true);
});
test('holiday default on, optional off; moving holiday and North American seasons',()=>{
 assert.ok(G.eligible({now:now(12,25)}).includes('holiday_christmas'));
 assert.ok(!G.eligible({now:now(12,25),holiday:false}).includes('holiday_christmas'));
 assert.ok(G.eligible({now:now(11,26)}).includes('holiday_thanksgiving'));
 assert.ok(G.eligible({now:now(9,7)}).includes('holiday_labor_day'));
 assert.ok(G.eligible({now:now(5,25)}).includes('holiday_memorial_day'));
 assert.ok(G.eligible({now:now(12,25),zone:'America/Chicago'}).includes('season_winter'));
 assert.ok(!G.eligible({now:now(12,25),zone:'America/Sao_Paulo'}).some(x=>x.startsWith('season_')));
});
test('facts must be known: no false records, rest or training promises',()=>{
 const c={now:now(12,22),days:[1],completed:true,pr:true};
 assert.ok(!G.eligible(c).some(x=>['new_pr','workout_completed','rest_day','training_day'].includes(x)));
 assert.ok(G.eligible({...c,workoutKnown:true}).includes('new_pr'));
 assert.ok(!G.eligible({...c,workoutKnown:true,completed:false,pr:false,days:null}).includes('rest_day'));
 assert.ok(G.eligible({...c,workoutKnown:true,completed:false,pr:false}).includes('rest_day'));
 assert.ok(G.eligible({...c,workoutKnown:true,completed:false,pr:false,days:[2],full:true}).includes('training_full'));
});
test('persisted history survives offline reopen; never repeats until each category pool exhausted',()=>{
 const ctx={now:now(12,22),name:'Jonathan',workoutKnown:true,completed:true,pr:true};
 const pool=lib.messages.filter(x=>x.category==='new_pr'),seen=new Set();let prev={},last;
 for(let i=0;i<pool.length*3;i++){
  const r=G.choose(ctx,JSON.parse(JSON.stringify(prev)),()=>.9);
  assert.equal(r.message.category,'new_pr');assert.notEqual(r.message.id,last);
  if(i<pool.length){assert.ok(!seen.has(r.message.id));seen.add(r.message.id)}
  prev=r.history;last=r.message.id;
 }
 const other=G.choose(ctx,{},()=>.9);assert.ok(seen.has(other.message.id));
 assert.ok(!G.choose({...ctx,pr:false,completed:false,days:null},prev,()=>.9).message.category.includes('pr'));
});
test('welcome-back demands four full days; names rendered literally',()=>{
 const n=now(12,22);
 assert.ok(!G.eligible({now:n,lastOpen:+n-4*86400000+1}).includes('welcome_back'));
 assert.ok(G.eligible({now:n,lastOpen:+n-4*86400000}).includes('welcome_back'));
 const m=lib.messages.find(x=>x.usesName);assert.ok(G.message(m,'<b>X</b>').text.includes('<b>X</b>'));
});

test('rendering keeps emoji decorative, including variation selector; names are text nodes',()=>{
 const doc={createElement:()=>({attr:{},setAttribute(k,v){this.attr[k]=v}}),createTextNode:t=>({textContent:t})};
 const el={ownerDocument:doc,children:[],replaceChildren(){this.children=[]},append(...items){this.children.push(...items)}};
 const m={text:'Hello <b>X</b> 🏋️',emoji:'🏋'};
 G.paint(el,m);assert.equal(el.children[0].textContent,'Hello <b>X</b> ');
 assert.equal(el.children[1].attr['aria-hidden'],'true');assert.equal(el.children[1].textContent,'🏋️');assert.equal(el.children[2].textContent,'');
 assert.equal(G.spoken(m),'Hello <b>X</b>');
});

test('cached copies of the original default wording do not opt anyone out; custom text, intentional blanks and slot preferences do',()=>{
 const defaults={regular:['Early morning','Good morning','Good afternoon','Good evening','Late night'],first:'Training day',alternates:['Time to train','Ready for your session?'],extra:{lines:['Let’s get stronger','Make today count'],no1:false},slots:[true,true,true,true,true]};
 assert.equal(G.hasCustom(defaults),false);assert.ok(!G.hasCustom({}));
 assert.ok(G.hasCustom({...defaults,first:'Custom'}));assert.ok(G.hasCustom({...defaults,alternates:['','Ready for your session?']}));
 assert.ok(G.hasCustom({...defaults,extra:{...defaults.extra,no1:true}}));assert.ok(G.hasCustom({...defaults,slots:[false,true]}));
});

test('greeting fit stays on the shared type scale, wraps if needed and resets on resize',()=>{
 const values=new Map(),el={clientWidth:100,style:{removeProperty:k=>values.delete(k),setProperty:(k,v)=>values.set(k,v)}};
 Object.defineProperty(el,'scrollWidth',{get(){return values.get('--fresh-wrap')==='normal'?el.clientWidth:10*parseInt(values.get('--fresh-size')||'18px')}});
 G.fit(el);assert.equal(values.get('--fresh-size'),'12px');assert.equal(values.get('--fresh-wrap'),'normal');
 el.clientWidth=150;G.fit(el);assert.equal(values.get('--fresh-size'),'14px');assert.equal(values.has('--fresh-wrap'),false);
 el.clientWidth=300;G.fit(el);assert.equal(values.has('--fresh-size'),false);assert.equal(values.has('--fresh-wrap'),false);
});

test('200 new messages have unique normalized rendered wording and no name or emoji; baseline corpus untouched',()=>{
 const newer=lib.messages.filter(m=>m.id.startsWith('exp-')),norm=x=>String(x||'').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
 assert.equal(newer.length,200);
 assert.equal(new Set(newer.map(m=>norm(m.text))).size,200);
 const old=new Set(lib.messages.filter(m=>!m.id.startsWith('exp-')).flatMap(m=>[norm(m.text),norm(m.textWithoutName)]));
 for(const m of newer){assert.ok(!old.has(norm(m.text)));assert.equal(m.text,m.textWithoutName);assert.equal(m.usesName,false);assert.equal(m.emoji,null);assert.ok(lib.eligibility[m.category])}
});
test('Mix custom selection requires explicit regular ownership, never takes defaults or workout claims without known facts',()=>{
 const ctx={now:now(12,22),workoutKnown:true,days:[2]},regular=['Default?','Blue notebook time'];
 const v={ctx,slot:1,regular,confirmedRegular:[],first:'Training day',alternates:['Time to train','Ready for your session?']};
 assert.equal(G.customCandidate(v),null);
 assert.equal(G.customCandidate({...v,confirmedRegular:[1]}).text,'Blue notebook time');
 assert.equal(G.customCandidate({...v,first:'Pretend workout line A'}).text,'Pretend workout line A');
 assert.equal(G.customCandidate({...v,first:'Pretend workout line A',ctx:{...ctx,completed:true}}),null);
 assert.equal(G.customCandidate({...v,first:'Pretend workout line A',ctx:{...ctx,workoutKnown:false}}),null);
 assert.equal(G.customCandidate({...v,first:'Pretend workout line A',slots:[true,false]}),null);
 assert.equal(G.customCandidate({...v,extra:{lines:['Extra example']},five:false}),null);
 assert.equal(G.customCandidate({...v,extra:{lines:['Extra example']},five:true}).text,'Extra example');
 assert.equal(G.customCandidate({...v,confirmedRegular:{}}),null);
});
test('Mix rotates sources, stores no custom text, and does not immediately duplicate',()=>{
 const ctx={now:now(12,22),holiday:false},custom={id:'regular-1',category:'custom_regular',text:'Blue notebook time',emoji:null};
 let history={},last;
 for(let i=0;i<6;i++){const r=G.mix(ctx,history,custom,()=>.9,last);assert.equal(r.history.mixSource,i%2===0?'custom':'fresh');assert.notEqual(r.message.text,last);history=r.history;last=r.message.text;assert.ok(!JSON.stringify(history).includes(custom.text))}
 const none=G.mix(ctx,history,null,()=>.9,last);assert.ok(none.message);assert.equal(none.history.mixSource,'fresh');
 const collides=G.choose(ctx,{},()=>.9).message;assert.notEqual(G.mix(ctx,{mixSource:'custom'},collides,()=>.9,collides.text).message.text,collides.text);
});
test('Mix verified event priority overrides once; subsequent opens alternate, correction cannot produce false PR',()=>{
 const ctx={now:now(12,22),birthday:{month:12,day:22},workoutKnown:true,completed:true,pr:true,completion:'save-1'};
 const custom={id:'regular-1',category:'custom_regular',text:'Blue notebook time',emoji:null};
 let a=G.mix(ctx,{},custom,()=>.9);assert.equal(a.message.category,'birthday');
 let b=G.mix(ctx,a.history,custom,()=>.9);assert.equal(b.message.category,'new_pr');
 let c=G.mix(ctx,b.history,custom,()=>.9);assert.equal(c.message.category,'workout_completed');
 let d=G.mix(ctx,c.history,custom,()=>.9);assert.equal(d.message.category,'custom_regular');
 let e=G.mix({...ctx,pr:false,completed:false,birthday:null},d.history,custom,()=>.9);assert.ok(!['new_pr','workout_completed','birthday'].includes(e.message.category));
});

test('actual shell confirmation callback denies stale UI, mismatched owner and disabled Mix, and stores metadata only on current owner',()=>{
 const fs=require('node:fs'),vm=require('node:vm'),src=fs.readFileSync(require('node:path').join(__dirname,'../shell.js'),'utf8');
 const code=src.slice(src.indexOf("greet.querySelector('#mixVerify').onclick="),src.indexOf(' mode.value=freshMode();showMix();if(mode.value'));
 let owner='sample-a',mode='mix',writes=[],elements={},settingsOwner=owner;
 const greet={isConnected:true,querySelector:q=>elements[q]??(elements[q]={})};
 const box={greet,dialog:{open:true},settingsOwner,freshOwner:()=>owner,freshMode:()=>mode,prefKey:k=>owner+'-'+k,save:(k,v)=>writes.push([k,Array.from(v)]),freshSession:{},showMix(){},route:'more'};
 vm.runInNewContext(code,box);owner='sample-b';elements['#mixVerify'].onclick();assert.equal(writes.length,0);
 owner='';elements['#mixVerify'].onclick();assert.equal(writes.length,0);
 owner='sample-a';mode='own';elements['#mixVerify'].onclick();assert.equal(writes.length,0);
 mode='mix';greet.isConnected=false;elements['#mixVerify'].onclick();assert.equal(writes.length,0);greet.isConnected=true;box.dialog.open=false;elements['#mixVerify'].onclick();assert.equal(writes.length,0);box.dialog.open=true;elements['#mixVerify'].onclick();assert.deepEqual(writes,[['sample-a-greeting-confirmed-slots',[0,1,2,3,4]]]);
});

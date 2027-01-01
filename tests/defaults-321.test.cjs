const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict'),{test}=require('node:test');
function world(flags={},admin=false){
 const store=new Map([['fitco-me',JSON.stringify({email:'synthetic@example.test',admin})],['fitco-flags-owner',JSON.stringify('synthetic@example.test')],['fitco-flags',JSON.stringify(flags)]]);
 const w={document:{documentElement:{dataset:{}},head:{appendChild(){}},getElementById:()=>null,createElement:()=>({})},Event:class{},localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},addEventListener(){},dispatchEvent(){},setTimeout(){},clearTimeout(){}};
 w.window=w;vm.createContext(w);for(const f of ['features.js','flags.js'])vm.runInContext(fs.readFileSync(f,'utf8'),w);return w.FitcoFlags;
}
const keys=['trainingWelcomeV2','coachNudge','smartDrift'];
test('321 defaults available, explicit OFF and pause preserved; all Coach question switches remain off',()=>{
 for(const admin of [false,true]){
  const f=world({},admin);for(const k of keys)assert.equal(f.on(k),true,k);
  assert.equal(f.on('gymFloorScene'),false,'retired');assert.equal(world({gymFloorScene:true},admin).on('gymFloorScene'),false,'legacy explicit on cannot restore retired scene');
  for(const k of ['askCoach','coachQuestions','coachWording'])assert.equal(f.on(k),false,k);
  const off=world(Object.fromEntries(keys.map(k=>[k,false])),admin);for(const k of keys)assert.equal(off.on(k),false,k);
  const paused=world({pauseEnhancements:true},admin);for(const k of keys)assert.equal(paused.on(k),false,k);
  const reminders=world({reminders:false},admin);for(const k of ['coachNudge','smartDrift'])assert.equal(reminders.on(k),false,k);
 }
});
// Exercise the actual shell selection implementation with legacy account preferences.
// No DOM/network or storage mutation: a retired choice must fall back without losing the saved value.
test('retired gym preference falls back without rewriting another preference or account',()=>{
 const shell=fs.readFileSync('shell.js','utf8');
 const start=shell.indexOf('const sceneNames='),end=shell.indexOf('function blackHours()',start);
 assert.ok(start>=0&&end>start,'scene-selection functions found');
 for (const admin of [false,true]) {
  const saved=new Map([['tfc-view-one@example.test-scene','gym'],['tfc-view-one@example.test-motion','immersive'],['tfc-view-two@example.test-scene','aurora'],['tfc-view-two@example.test-motion','off']]);
  const before=[...saved];let email='one@example.test';
  const w={ready:true,ls:{getItem:k=>saved.get(k)},F:{me:()=>({email}),isAdmin:()=>admin},on:k=>k==='gymFloorScene'||k==='sceneMotion'};
  vm.createContext(w);vm.runInContext(shell.slice(start,end)+'\nthis.getLook=look;this.scenes=availableScenes;',w);
  assert.equal(w.scenes().gym,undefined);assert.equal(w.getLook().scene,'pacific');assert.equal(w.getLook().motion,'immersive');
  email='two@example.test';assert.equal(w.getLook().scene,'aurora');assert.equal(w.getLook().motion,'off');assert.deepEqual([...saved],before);
 }
});

test('Polish visual switches default on, retain saved overrides and respect dependencies and emergency pause',()=>{
 const keys=['liquidGlass','modularScenes','clearGlass','springMotion','muscleMap','plateLoader'];
 for(const admin of [false,true]){
  const f=world({},admin);for(const k of keys)assert.equal(f.on(k),true,k);
  for(const k of ['tidyLayout','coachInsight'])assert.equal(f.on(k),false,k);
  for(const k of keys)assert.equal(world({[k]:false},admin).on(k),false,k);
  for(const k of keys)assert.equal(world({pauseEnhancements:true},admin).on(k),false,k);
  for(const k of ['liquidGlass','clearGlass'])assert.equal(world({glassUI:false},admin).on(k),false,k);
  assert.equal(world({liquidGlass:false},admin).on('clearGlass'),false);
 }
});

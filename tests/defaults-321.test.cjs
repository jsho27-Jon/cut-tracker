const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict'),{test}=require('node:test');
function world(flags={},admin=false){
 const store=new Map([['fitco-me',JSON.stringify({email:'synthetic@example.test',admin})],['fitco-flags-owner',JSON.stringify('synthetic@example.test')],['fitco-flags',JSON.stringify(flags)]]);
 const w={document:{documentElement:{dataset:{}},head:{appendChild(){}},getElementById:()=>null,createElement:()=>({})},Event:class{},localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},addEventListener(){},dispatchEvent(){},setTimeout(){},clearTimeout(){}};
 w.window=w;vm.createContext(w);for(const f of ['features.js','flags.js'])vm.runInContext(fs.readFileSync(f,'utf8'),w);return w.FitcoFlags;
}
const keys=['trainingWelcomeV2','gymFloorScene','coachNudge','smartDrift'];
test('321 defaults available, explicit OFF and pause preserved; all Coach question switches remain off',()=>{
 for(const admin of [false,true]){
  const f=world({},admin);for(const k of keys)assert.equal(f.on(k),true,k);
  for(const k of ['askCoach','coachQuestions','coachWording'])assert.equal(f.on(k),false,k);
  const off=world(Object.fromEntries(keys.map(k=>[k,false])),admin);for(const k of keys)assert.equal(off.on(k),false,k);
  const paused=world({pauseEnhancements:true},admin);for(const k of keys)assert.equal(paused.on(k),false,k);
  const reminders=world({reminders:false},admin);for(const k of ['coachNudge','smartDrift'])assert.equal(reminders.on(k),false,k);
 }
});

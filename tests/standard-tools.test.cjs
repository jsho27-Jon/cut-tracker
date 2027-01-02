const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const expected='restTimer setChecks setCounter specialization focusMode daySwap recordTypes plateauGuide prCheers finishing workoutBar trainingWelcomeV2 freshGreetings mealMacros foodIdeas milestones muscleMap plateLoader signalAdvice'.split(' ');
const flagsSource=fs.readFileSync('flags.js','utf8');
function world(flags={},admin=false,owner='synthetic@example.test'){
 const storage=new Map([['fitco-me',JSON.stringify({email:'synthetic@example.test',admin})],['fitco-flags-owner',JSON.stringify(owner)],['fitco-flags',JSON.stringify(flags)]]),before=[...storage];
 const w={document:{documentElement:{dataset:{}},head:{appendChild(){}},getElementById:()=>null,createElement:()=>({})},Event:class{},localStorage:{getItem:k=>storage.get(k),setItem(){throw Error('unexpected write')},removeItem(){throw Error('unexpected removal')}},addEventListener(){},dispatchEvent(){},setTimeout(){},clearTimeout(){}};
 w.window=w;vm.createContext(w);for(const f of ['features.js','flags.js'])vm.runInContext(fs.readFileSync(f,'utf8'),w);assert.deepEqual([...storage],before);return w.FitcoFlags;
}
test('the approved 19 standard availability controls only are grouped, and remain registered and default on for everyone',()=>{
 const classified=flagsSource.match(/const STANDARD_TOOLS = new Set\(`([^`]+)`/)[1].split(/\s+/);
 assert.deepEqual([...classified].sort(),[...expected].sort());assert.equal(new Set(classified).size,19);
 assert.match(flagsSource,/entries\.filter\(f=>!STANDARD_TOOLS\.has\(f\.key\)\)\.map\(f=>row2/);
 assert.match(flagsSource,/standard\.map\(f=>row2\(u,f,i\)\)/);
 for(const admin of [false,true]){
   const f=world({},admin);assert.equal(f.FEATURES.length,83);
   for(const key of expected){const entry=f.FEATURES.find(x=>x.key===key);assert.equal(entry.def,true,key);assert.notEqual(entry.adminDefault,false,key);assert.ok(!entry.safety&&!entry.core,key);assert.equal(f.on(key),true,key);}
   for(const k of ['nutrition','weight','photos','workouts'])assert.equal(f.on(k),admin,k);
   assert.equal(f.on('guidedProgressionV2'),false);assert.equal(f.on('prMoment'),false);
 }
});
test('old explicit OFF, owner isolation, pause semantics, and PR dependency are unchanged',()=>{
 const off=Object.fromEntries(expected.map(k=>[k,false]));
 for(const admin of [false,true]){
   const f=world(off,admin),foreign=world(off,admin,'other@example.test'),paused=world({pauseEnhancements:true},admin);
   for(const k of expected){assert.equal(f.on(k),false,k);assert.equal(foreign.on(k),true,k);assert.equal(paused.on(k),['restTimer','specialization'].includes(k),k);}
   assert.equal(world({prMoment:true,prCheers:false},admin).on('prMoment'),false);
   assert.equal(world({prMoment:true},admin).on('prMoment'),true);
 }
});

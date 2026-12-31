const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {liftKind,plates,pick,words}=require('../pr-moment.js');
test('PR-09 all classified names and unknown',()=>{let n=0;for(const [k,names] of Object.entries(require('./pr-expected-kinds.json')))for(const name of names){assert.equal(liftKind(name),k,name);n++}assert.equal(n,138);assert.equal(liftKind('Invented stretch <b>'), 'logo')});
test('PR-10 plates never represent more than logged load beyond empty bar',()=>{for(const w of [45,40,47.5,132.5,900]){const p=plates(w);assert.ok(p.length<=8);assert.ok(45+2*p.reduce((x,y)=>x+y,0)<=Math.max(45,w))}assert.deepEqual(plates(132.5),[35,5,2.5]);assert.deepEqual(plates(47.5),[]);assert.deepEqual(plates(25,25),[])});
test('PR-08 greatest percentage not pounds, valid previous record',()=>{const a={score:110,was:100,w:100,r:3},b={score:22,was:20,w:20,r:3},c={score:145,was:100,w:120,r:4};assert.equal(pick([a,b,c]),c);assert.equal(pick([{...c,was:0,score:0}]),undefined)});
test('PR-11 bodyweight, weighted, assisted wording and no estimated max',()=>{let p={bw:true,w:0,r:14,score:14,was:12,name:'Pull-Up'};assert.equal(words(p).number,'14 reps');assert.equal(words({...p,w:45}).number,'+45 lb');assert.equal(words({...p,w:-30}).number,'30 lb assist');assert.equal(words(p).estimated,'');assert.equal(words({...p,bw:false,w:45,score:60,was:55}).estimated,'Est. max 60 lb, up 5')});
test('PR-01/16 switch default off for admin and normal, dependency and pause',()=>{function world(flags={},admin=false){const store=new Map([['fitco-me',JSON.stringify({email:'synthetic@example.test',admin})],['fitco-flags-owner',JSON.stringify('synthetic@example.test')],['fitco-flags',JSON.stringify(flags)]]);const w={document:{documentElement:{dataset:{}},head:{appendChild(){}},getElementById:()=>null,createElement:()=>({})},Event:class{},localStorage:{getItem:k=>store.get(k),setItem(){},removeItem(){}},addEventListener(){},dispatchEvent(){},setTimeout(){},clearTimeout(){}};w.window=w;vm.createContext(w);for(const f of ['features.js','flags.js'])vm.runInContext(fs.readFileSync(f,'utf8'),w);return w.FitcoFlags.on('prMoment')}for(const admin of [true,false]){assert.equal(world({},admin),false);assert.equal(world({prMoment:true},admin),true);assert.equal(world({prMoment:true,prCheers:false},admin),false);assert.equal(world({prMoment:true,pauseEnhancements:true},admin),false)}});

// Deterministic DOM/worker façade: invoke already queued callbacks even after
// clearTimeout/terminate, as an event loop may have queued them before dismissal.
function prWorld(){
 let time=0,next=0;
 const timers=new Map(),all=[],workers=[],appended=[];
 function element(tag){
  const e={tag,isConnected:false,children:[],setAttribute(){},addEventListener(){},append(...xs){e.children.push(...xs)},querySelector(){return null},classList:{toggle(){},add(){}},remove(){e.isConnected=false},focus(){},transferControlToOffscreen(){return {}}};
  return e;
 }
 const document={hidden:false,documentElement:{dataset:{}},createElement:element,body:{append(e){e.isConnected=true;appended.push(e)}},addEventListener(){}};
 let motionEvent;const calm={matches:false,addEventListener(type,fn){if(type==='change')motionEvent=fn}};
 const w={document,performance:{now:()=>time,timeOrigin:1000},matchMedia:()=>calm,innerWidth:390,innerHeight:844,devicePixelRatio:1,FitcoFlags:{on:()=>true},addEventListener(){},
  setTimeout(fn,ms){const x={id:++next,at:time+ms,fn};all.push(x);timers.set(x.id,x);return x.id},clearTimeout(id){timers.delete(id)},
  Worker:class{constructor(){workers.push(this)} postMessage(){} terminate(){this.terminated=true}}
 };
 w.window=w;vm.createContext(w);vm.runInContext(fs.readFileSync('pr-moment.js','utf8'),w);
 const record=[{score:120,was:100,w:100,r:3,name:'Bench Press'}];
 return {pr:w.FitPR,workers,timers,all,appended,setMotion(value){calm.matches=value},deliverMotion(){motionEvent({matches:calm.matches})},advance(ms){const end=time+ms;while(true){const t=[...timers.values()].filter(x=>x.at<=end).sort((a,b)=>a.at-b.at)[0];if(!t)break;time=t.at;timers.delete(t.id);t.fn()}time=end},start(id){w.FitPR.start(id,record,()=>true)},ready(){workers.at(-1).onmessage({data:'ready'})}};
}
test('PR-F1 stale deadline and worker error cannot truncate a replacement launch',()=>{
 const w=prWorld();w.start('first');const old=w.workers[0],oldDeadline=w.all[0];w.ready();w.pr.stop();w.advance(100);
 w.start('second');w.ready();assert.equal(w.pr.busy(),true);
 oldDeadline.fn();old.onerror({preventDefault(){}});old.onmessage({data:'failed'});
 assert.equal(w.pr.busy(),true);assert.equal(w.workers[1].terminated,undefined);
 w.advance(3799);assert.equal(w.pr.busy(),true);w.advance(1);assert.equal(w.pr.busy(),false);assert.equal(w.workers[1].terminated,true);assert.equal(w.timers.size,0);assert.equal(w.appended.at(-1).isConnected,false);
});
test('PR-F1 duplicate ready does not create orphan fade/end timers',()=>{
 const w=prWorld();w.start('first');w.ready();const count=w.all.length;w.ready();
 assert.equal(w.appended.length,1);assert.equal(w.all.length,count);assert.equal(w.timers.size,2);w.pr.stop();assert.equal(w.timers.size,0);assert.equal(w.workers[0].terminated,true);assert.equal(w.appended[0].isConnected,false);
 w.start('second');w.ready();for(const stale of w.all.slice(0,count))stale.fn();assert.equal(w.pr.busy(),true);assert.equal(w.workers[1].terminated,undefined);assert.equal(w.appended.length,2);w.pr.stop();assert.equal(w.timers.size,0);assert.equal(w.workers[1].terminated,true);
});
test('PR-F3 replay of same ID is ignored after stop, a different ID still works',()=>{
 const w=prWorld();w.start('saved-session');w.ready();w.pr.stop();w.start('saved-session');assert.equal(w.workers.length,1);assert.equal(w.pr.busy(),false);
 w.start('next-session');assert.equal(w.workers.length,2);assert.equal(w.pr.busy(),true);
});

test('PR-F4 delayed reduced-motion event cannot cancel a new launch already using the current preference',()=>{
 const w=prWorld();w.start('old');w.ready();w.setMotion(true);w.pr.stop();w.start('new-still');
 w.deliverMotion();assert.equal(w.pr.busy(),true);assert.equal(w.workers[1].terminated,undefined);
 w.ready();assert.equal(w.appended.at(-1).isConnected,true);
 w.deliverMotion();assert.equal(w.pr.busy(),true);
 // A real change relative to this launch still cancels immediately.
 w.setMotion(false);w.deliverMotion();assert.equal(w.pr.busy(),false);assert.equal(w.workers[1].terminated,true);
 w.start('new-moving');w.deliverMotion();w.ready();assert.equal(w.pr.busy(),true);
 w.setMotion(true);w.deliverMotion();assert.equal(w.pr.busy(),false);assert.equal(w.workers[2].terminated,true);
});
test('PR-F4 real reduced-motion change cancels a worker that has not acknowledged ready',()=>{
 const w=prWorld();w.start('moving');w.setMotion(true);w.deliverMotion();assert.equal(w.pr.busy(),false);
 w.ready();assert.equal(w.appended.length,0);assert.equal(w.workers[0].terminated,true);
});

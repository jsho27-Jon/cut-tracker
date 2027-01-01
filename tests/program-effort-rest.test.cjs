'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
const candidate=fs.readFileSync('fitness.html','utf8');
function part(s,from,to){let i=s.indexOf(from),j=s.indexOf(to,i);assert(i>=0&&j>i,from);return s.slice(i,j)}
const {test}=require('node:test');
const source=part(candidate,'const EFFORT=[3,2,1,0];','/* New programs do about half their sets')+
part(candidate,'function planRestProfile(){','function tickRest(){')+
part(candidate,'function savedProgressNote(t){','function renderList(){');
function fixture(code){
 const c=vm.createContext({Date:{now:()=>100000},setInterval:()=>1,clearInterval:()=>{},console,settings:{vp:{}},state:{week:1},weeks:5,deload:6,rest:null,restIv:null,restCfg:{on:1,comp:150,iso:75},flag:true,mockModel:null,PG:[{key:'sat'}],view:0,lifts:[]});
 vm.runInContext(`const WEEKS=()=>weeks,DELOAD=()=>deload,isEasy=()=>state.week===deload,modelLift=()=>mockModel,is531=e=>e.p==='531',isWave=e=>e.p==='wave',dayExercises=()=>lifts,setsFor=e=>e.sets,FitcoFlags={on:()=>flag},nextCue=()=>'',dkey=d=>d.key,tickRest=()=>{};`+code,c);
 return {c,run:expr=>vm.runInContext(expr,c)};
}
const {c,run}=fixture(source);
const opts={effortProfile:'rir2to1',restProfile:{compoundSeconds:120,isolationSeconds:90,compoundIds:['press','row'],isolationIds:['curl','raise']}};
function setProfile(p=opts){c.settings={vp:JSON.parse(JSON.stringify(p))};}
function eq(x,y){assert.equal(JSON.stringify(x),JSON.stringify(y))}
test('all inline JS scripts compile',()=>{let count=0;for(const m of candidate.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)){if(m[1].trim()){new vm.Script(m[1],{filename:'inline-'+(++count)+'.js'})}}assert(count>=3)});
test('legacy programs retain the original week effort curve and progress notes',()=>{setProfile({});for(let w=4;w<=8;w++)for(let d=1;d<=w+1;d++)for(let k=1;k<=w;k++){c.weeks=w;c.deload=d;c.state.week=k;const n=k===d?null:d-1<2?2:[3,2,1,0][Math.round((Math.min(k,d-1)-1)/(d-2)*3)];eq(run('weekStop()'),n);eq(run('effortText({name:"DB Press"})'),n===null?'Stop at least 4 reps short':n?'Stop '+n+' rep'+(n===1?'':'s')+' short':'Go until no clean reps are left');eq(run('savedProgressNote({note:"Repeat 50 lb; build toward 12 on every set."})'),'After your last workout: Repeat 50 lb.')}});
test('five build weeks remain 3/3/2/1/1 RIR defaults, cues show ranges',()=>{setProfile();c.weeks=5;c.deload=6;const a=[],b=[];for(let w=1;w<=5;w++){c.state.week=w;a.push(run('weekStop()'));b.push(run('effortText({name:"DB Press"})'))}eq(a,[3,3,2,1,1]);eq(b,['Stop 2–3 reps short','Stop 2–3 reps short','Stop 2 reps short','Stop 1–2 reps short','Stop 1–2 reps short'])});
test('six build weeks preserve 3/3/2/2/1/1 RIR defaults, never recommend failure',()=>{setProfile();c.weeks=6;c.deload=7;let a=[];for(let w=1;w<=6;w++){c.state.week=w;a.push(run('weekStop()'));assert(!/no clean reps|failure/i.test(run('effortText({name:"Bench Press"})')))}eq(a,[3,3,2,2,1,1])});
test('first-time cue matches actual range; existing easy week retains >=4 RIR cue',()=>{setProfile();c.weeks=5;c.deload=6;c.state.week=1;eq(run('firstTimeEffort()'),'2–3');c.state.week=5;eq(run('firstTimeEffort()'),'1–2');c.deload=5;eq(run('weekStop()'),null);eq(run('effortText({name:"Curl"})'),'Stop at least 4 reps short')});
test('effort opt-in excludes wave, speed, 5/3/1, model; no mixed legacy regression',()=>{setProfile();c.weeks=5;c.deload=6;c.state.week=5;for(const p of ['wave','531','speed:1'])eq(run('effortText({name:"X",p:'+JSON.stringify(p)+'})'),'');c.mockModel={rest:180};eq(run('effortText({name:"X"})'),'');c.mockModel=null;setProfile({...opts,model:'climb'});eq(run('planEffort()'),false)});
test('neat exercise header shows one plain-language cue for identical eligible exercises',()=>{setProfile();c.weeks=6;c.deload=7;c.state.week=6;c.lifts=[{name:'Press'},{name:'Curl'}];eq(run('weekCue()'),'Stop 1–2 reps short this week')});
test('provisional snapshot never represented as an actual prior workout',()=>{setProfile();eq(run('savedProgressNote({note:"Provisional Jan 1 snapshot. Refresh before activation."})'),'Provisional Jan 1 snapshot. Refresh before activation.');eq(run('savedProgressNote({note:"Repeat 50 lb; build toward 12 on every set."})'),'After your last workout: Repeat 50 lb.')});
function rest(e,k='m',i=0){c.rest=null;run('startRest('+JSON.stringify(e)+','+JSON.stringify(k)+','+i+')');return c.rest?.end==null?null:(c.rest.end-100000)/1000}
test('rest profile maps explicit compound and isolation, including rep-low-8 isolation',()=>{setProfile();c.flag=true;c.restCfg.on=1;eq(rest({id:'press',lo:6,sets:4}),120);eq(rest({id:'raise',lo:8,sets:4}),90);eq(rest({id:'curl',lo:10,sets:3}),90)});
test('rest original swap, and unclassified / unrecognized ID falls back to user settings',()=>{setProfile();eq(rest({id:'swap',original:{id:'row'},lo:8,sets:4}),120);eq(rest({id:'new',lo:8,sets:3}),150);eq(rest({id:'new',lo:12,sets:3}),75)});
test('rest respects off flag, timer switch, drop-set behavior and model precedence',()=>{setProfile();c.flag=false;eq(rest({id:'press',lo:6,sets:3}),null);c.flag=true;c.restCfg.on=0;eq(rest({id:'press',lo:6,sets:3}),null);c.restCfg.on=1;eq(rest({id:'press',lo:6,sets:3},'d'),null);eq(rest({id:'press',lo:6,sets:3,drops:1},'m',2),null);c.mockModel={rest:180};eq(rest({id:'press',lo:6,sets:3}),180);c.mockModel=null;setProfile({...opts,model:'climb'});eq(rest({id:'press',lo:6,sets:3}),150)});
test('invalid/overlapping profile fails closed; legacy rest exactly unchanged without opt-in',()=>{for(const bad of [{...opts.restProfile,isolationSeconds:0},{...opts.restProfile,isolationIds:['press']},{...opts.restProfile,isolationIds:null}]){setProfile({...opts,restProfile:bad});eq(run('planRestProfile()'),null);eq(rest({id:'press',lo:6,sets:3}),150)}setProfile({});eq(rest({id:'press',lo:6,sets:3}),150);eq(rest({id:'curl',lo:10,sets:3}),75);eq(rest({id:'x',lo:10,p:'531',sets:3}),150)});
test('explicit one-cycle no-deload descriptions and active-program completion hint',()=>{assert(candidate.includes('Cycles per block (${WEEKS()} build weeks; no scheduled easy week)'));assert(candidate.includes('Current week, 1–${WEEKS()} (no scheduled easy week)'));assert(candidate.includes('Review the next program and carry forward confirmed working weights before switching.'));assert(candidate.includes('Starting target: log every set before increasing the weight.'))});
test('current registry parser and normalization retain program-only profile JSON',()=>{
  const ctx=vm.createContext({Date,settings:{vp:{}},DEF_SET:{goal:{name:'Hypertrophy'},vp:{on:true},spec:{on:false}}});
  vm.runInContext(part(candidate,'const yes=v=>','function rowsFor(k){')+part(candidate,'const body=rows=>','function parseNotes(rows){')+part(candidate,'const normSettings=x=>','function renameProgram(){')+'const localDay=()=>100;',ctx);
  ctx.reg=[['header'],['legacy','Legacy','blank','Yes',1,1,'2027-01-01',1,1,0,5,5,JSON.stringify({vp:{on:false}}),'2027-01-01'],['future','Future','blank','No',2,1,'2027-02-06',1,1,0,6,7,JSON.stringify({vp:{on:false,...opts}}),'2027-01-01']];
  const a=vm.runInContext('parseProgs(reg)',ctx);
  eq(a.legacy.active,true);eq(a.future.active,false);eq(a.future.meta.deload,7);eq(a.future.meta.weeks,6);
  ctx.payload=a.future.settings;
  eq(vm.runInContext('normSettings(payload).vp',ctx),{on:false,...opts});
  ctx.payload=a.legacy.settings;eq(vm.runInContext('normSettings(payload).vp',ctx),{on:false});
});

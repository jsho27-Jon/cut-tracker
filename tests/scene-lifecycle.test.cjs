'use strict';
/* FITCO-SCENES-MODULAR-01, lifecycle. When a background must stop, it stops at once, and nothing that arrives late can bring it back. */
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('fs'),vm=require('vm'),crypto=require('node:crypto').webcrypto;
const read=f=>fs.readFileSync(f,'utf8');
function phone(){
 let now=0,timers=[],kids=[],accent='#ffa052';const on={},made=[],legacy=[],posts=[];
 const host={style:{removeProperty(k){delete this[k]}},attrs:new Set(),setAttribute(k){this.attrs.add(k)},removeAttribute(k){this.attrs.delete(k)},replaceChildren(){kids=[]},append(v){kids.push(v)}};
 const element=tag=>{const e={tag,style:{},append(){},paused:true,currentTime:0,frames:0,lost:0,src:'',held:null,play(){this.paused=false;return new Promise((ok,no)=>this.held={ok:()=>{this.onplaying?.();ok()},no})},pause(){this.paused=true},removeAttribute(k){if(k==='src')this.src=''},load(){},remove(){kids=kids.filter(v=>v!==this)},getVideoPlaybackQuality(){return {totalVideoFrames:this.frames,droppedVideoFrames:this.lost}}};made.push(e);return e};
 const window={},media={matches:false,addEventListener(){}};
 const ctx={window,getComputedStyle:()=>({getPropertyValue:()=>accent}),matchMedia:()=>media,document:{hidden:false,addEventListener:(k,f)=>on[k]=f,createElement:element},navigator:{connection:{saveData:false},serviceWorker:{controller:{postMessage:m=>posts.push(m)}}},addEventListener:(k,f)=>on['win-'+k]=f,Date:{now:()=>now},
  setTimeout(f,ms){const t={f,at:now+ms};timers.push(t);return t},clearTimeout(t){timers=timers.filter(x=>x!==t)},FitScenes:{show:(...x)=>legacy.push(x.slice(1)),pause:(h,v)=>legacy.push(['pause',v])}};
 vm.createContext(ctx);vm.runInContext(read('scene-list.js'),ctx);ctx.FitSceneList=window.FitSceneList;vm.runInContext(read('scene-engine.js'),ctx);
 const E=window.FitModularScenes,may={ok:true};
 const wait=ms=>{const end=now+ms;for(;;){const t=timers.filter(x=>x.at<=end).sort((x,y)=>x.at-y.at)[0];if(!t)break;now=t.at;timers=timers.filter(x=>x!==t);t.f()}now=end};
 return {E,host,on,media,ctx,legacy,posts,may,wait,kids:()=>kids,made,accent:x=>accent=x,video:()=>kids.find(k=>k.tag==='video'),timers:()=>timers.length,
  show:(id='pacific',{motion='immersive',black=false,owner='a'}={})=>E.show(host,id,motion,black,owner,()=>may.ok)};
}
const gone=p=>{a.equal(p.kids().length,0);a.ok(!p.host.attrs.has('data-modular'));a.equal(p.host.style.background,undefined);a.equal(p.timers(),0,'no timer left')};
test('no longer allowed: everything is gone in the same step, and the old video is empty',()=>{
 const p=phone();p.show();const v=p.video();v.held.ok();p.may.ok=false;p.show();gone(p);a.equal(v.paused,true);a.equal(v.src,'');a.equal(v.onplaying,null);
 const q=phone();q.show();const w=q.video();w.held.ok();q.E.dispose();gone(q);a.equal(w.paused,true);a.equal(w.src,'');a.equal(q.made.find(x=>x.tag==='img').src,'');
});
test('a touch, the tab coming back, or a timer after that starts nothing',()=>{
 for(const wake of [p=>p.on.pointerdown({isTrusted:true}),p=>p.on.visibilitychange(),p=>p.on['win-pageshow'](),p=>p.wait(300000)]){
  const p=phone();p.show();p.video().held.ok();p.may.ok=false;wake(p);gone(p);const n=p.made.length;p.may.ok=true;p.on.visibilitychange();p.wait(70000);a.equal(p.made.length,n,'only the shell may start it again');}
});
test('a video that starts late, or refuses late, cannot come back or touch the new one',async()=>{
 const p=phone();p.show('pacific');const old=p.video(),late=old.held,play=old.onplaying;p.show('orbit');const now=p.video();now.held.ok();
 play();late.no(Error('late'));await 0;await 0;a.equal(p.video(),now);a.equal(now.paused,false);a.equal(old.paused,true);a.equal(p.kids().filter(k=>k.tag==='video').length,1);
 const q=phone();q.show();const v=q.video(),go=v.onplaying;q.may.ok=false;go();a.equal(v.paused,true);a.notEqual(v.style.opacity,'1');
 const r=phone();r.show();const x=r.video();r.E.dispose();x.held.no(Error('late'));await 0;await 0;gone(r);
});
test('a new person never keeps the last one’s picture, even with the same choice',()=>{
 const p=phone();p.show('pacific',{owner:'a'});const v=p.video();v.held.ok();p.show('pacific',{owner:'a'});a.equal(p.video(),v,'same person: untouched');
 p.show('pacific',{owner:'b'});a.notEqual(p.video(),v);a.equal(v.paused,true);a.equal(v.src,'');const picks=p.posts.map(x=>x.id);a.ok(picks.every((n,i)=>!i||n>picks[i-1]),'each pick is newer than the last');
});
test('the recorded two stop with it, and the picture never shows through the moving one',()=>{
 for(const id of ['embers','ekgAccent'])for(const motion of ['immersive','subtle']){
  const p=phone();p.show(id,{motion});const [img,v]=['img','video'].map(t=>p.made.find(x=>x.tag===t));const dim=id==='embers'&&motion==='subtle';a.ok(img.style.cssText.endsWith('fill;opacity:'+(dim?'.65':'1')));
  v.held.ok();a.equal(img.style.visibility,'hidden');a.equal(v.style.opacity,dim?'.65':'1');v.onerror();a.equal(img.style.visibility,'','the picture is back when the loop fails');
  p.show(id,{motion,owner:'b'});p.may.ok=false;p.on.visibilitychange();gone(p);a.ok(p.made.filter(x=>x.tag==='video').every(x=>x.paused&&x.src===''));
 }
});
test('the EKG takes the accent of the moment, without starting again',()=>{
 const p=phone();p.show('ekgAccent');const v=p.made.find(x=>x.tag==='video'),color=p.made.filter(x=>x.tag==='div')[1],n=p.made.length;a.equal(color.style.background,'rgb(255,150,47)');
 p.accent('#ffffff');p.show('ekgAccent');a.equal(color.style.background,'rgb(255,255,255)');p.accent('not a color');p.show('ekgAccent');a.equal(color.style.background,'rgb(255,150,47)');
 a.equal(p.made.length,n);a.equal(v.src!=='',true);
});
test('leaving the page empties the video, coming back plays again',()=>{const p=phone();p.show();const v=p.video();v.held.ok();p.on['win-pagehide']();a.equal(v.paused,true);a.equal(p.video(),undefined);p.on['win-pageshow']();a.ok(p.video()&&p.video()!==v)});
test('a video that says it plays but does not move, or drops most frames, becomes the still picture',()=>{
 const run=step=>{const p=phone();p.show();const v=p.video();v.held.ok();for(let i=0;i<6;i++){step(v,i);p.on.pointerdown({isTrusted:true});p.wait(6000)}return p};
 a.deepEqual(run(()=>{}).kids().map(k=>k.tag),['img'],'frozen');
 a.deepEqual(run(v=>{v.currentTime+=6;v.frames+=144;v.lost+=100}).kids().map(k=>k.tag),['img'],'too slow');
 a.deepEqual(run(v=>{v.currentTime+=6;v.frames+=144;v.lost+=10}).kids().map(k=>k.tag),['img','video'],'healthy');
 a.deepEqual(run((v,i)=>{v.currentTime+=i===2?0:6;v.frames+=144}).kids().map(k=>k.tag),['img','video'],'one hiccup is forgiven');
});
test('a slow first download gets 15 seconds; a loop that stalls later gets 2.5',()=>{
 const p=phone();p.show();p.wait(14000);a.ok(p.video());p.video().held.ok();p.video().currentTime=1;p.video().onwaiting();p.wait(2600);a.equal(p.video(),undefined);
 const q=phone();q.show();q.wait(15100);a.equal(q.video(),undefined);a.deepEqual(q.kids().map(k=>k.tag),['img']);
});
test('scrolling does not restart or rebuild anything; resting still counts from the last touch',()=>{
 const p=phone();p.show();const v=p.video();v.held.ok();let plays=0;v.play=()=>{plays++;v.paused=false;return Promise.resolve()};Object.defineProperty(v,'currentTime',{get:()=>p.ctx.Date.now()/1000});for(let i=0;i<50;i++){p.on.touchmove({isTrusted:true});p.wait(1000)}a.equal(plays,0);p.wait(59000);a.equal(v.paused,false);p.wait(1200);a.equal(v.paused,true);p.on.pointerdown({isTrusted:true});a.equal(plays,1);
});
/* ---- the offline part ---- */
function worker({stores=new Map(),hold}={}){
 const cb={},asked=[],stopped=[];const store=n=>{if(!stores.has(n)){const m=new Map();stores.set(n,m)}const m=stores.get(n);return {match:async k=>m.get(k)?.clone(),put:async(k,r)=>{m.set(k,r.clone())},delete:async k=>m.delete(k)}};let current='';
 const fetch=(path,o={})=>{asked.push(path);return new Promise((ok,no)=>{const done=()=>ok(new Response(fs.readFileSync(path),{headers:{'Content-Type':path.endsWith('.mp4')?'video/mp4':'image/webp'}}));o.signal?.addEventListener('abort',()=>{stopped.push(path);no(Error('stopped'))});hold?.(path)||done()})};
 vm.runInNewContext(read('sw.js'),{self:{registration:{scope:'https://app.test/'},addEventListener:(k,f)=>cb[k]=f,clients:{claim(){}}},importScripts(){},URL,crypto,Response,Uint8Array,Array,AbortController,fetch,caches:{open:async n=>{current=n;return store(n)},keys:async()=>[...stores.keys()],delete:async n=>stores.delete(n),match:async k=>{for(const m of stores.values())if(m.has(k))return m.get(k).clone()}}});
 return {asked,stopped,stores,name:()=>current,get:(path,pick)=>{let r;cb.fetch({clientId:'phone',request:{method:'GET',url:'https://app.test/'+path+'?scene=1&pick='+pick,headers:new Headers()},respondWith:x=>r=x});return r},choose:id=>cb.message({source:{id:'phone'},data:{kind:'scene-pick',id}}),activate:async()=>{let w;cb.activate({waitUntil:x=>w=x});await w}};
}
test('a newer pick stops the older download, so the new picture is not kept waiting',async()=>{
 const w=worker({hold:p=>p==='bg1.mp4'});w.choose(1);await w.get('still1.webp',1);const old=w.get('bg1.mp4',1);await new Promise(r=>setTimeout(r,20));w.choose(2);
 const quick=await Promise.race([w.get('still2.webp',2),new Promise(r=>setTimeout(()=>r('waiting'),1500))]);a.notEqual(quick,'waiting');a.equal(quick.status,200);a.equal((await old).type,'error');a.deepEqual(w.stopped,['bg1.mp4']);
});
test('a request that waited in line and is no longer wanted is not even downloaded',async()=>{
 let free;const w=worker({hold:p=>p==='still1.webp'&&!free});w.choose(1);const x=w.get('still1.webp',1),y=w.get('bg1.mp4',1);await new Promise(r=>setTimeout(r,20));w.choose(2);await x;a.equal((await y).type,'error');a.ok(!w.asked.includes('bg1.mp4'));
});
test('picked while an update waits: the new version brings that background along, checked, and drops the old copy',async()=>{
 const good=()=>new Response(fs.readFileSync('still2.webp')),old='cut-tracker-verified-old',stores=new Map([[old,new Map([['still2.webp?scene=1',good()],['bg2.mp4?scene=1',new Response('damaged')]])],['someone-else',new Map()]]);
 const w=worker({stores});await w.activate();a.deepEqual([...stores.keys()].filter(k=>k===old),[]);a.ok(stores.has('someone-else'));const now=[...stores].find(([k])=>k.startsWith('cut-tracker-verified-'))[1];a.ok(now.has('still2.webp?scene=1'));a.ok(!now.has('bg2.mp4?scene=1'),'damaged: refused');
});
/* ---- the shell ---- */
test('the shell asks before it shows, and stops it first on Leave, lock and any change of access; the emergency pause covers it',()=>{
 const s=read('shell.js'),body=n=>s.slice(s.indexOf('function '+n+'('),s.indexOf('\n}',s.indexOf('function '+n+'(')));
 a.match(body('leaveScreen'),/ready=false;FitModularScenes\.dispose\(\)/);a.match(body('lockScreen'),/^function lockScreen\(\)\{\n FitModularScenes\.dispose\(\)/);a.match(body('accessChanged'),/^function accessChanged\(\)\{\n if\(!sceneAllowed\(\)\)FitModularScenes\.dispose\(\)/);
 a.match(s,/const sceneAllowed=\(\)=>ready&&!X\.leavePending\(\)&&on\('modularScenes'\)&&!!sceneOwner\(\)/);a.match(body('applyStyle'),/if\(sceneAllowed\(\)\)FitModularScenes\.show\(/);
 a.ok(read('flags.js').match(/const canPause = new Set\(`([^`]*)`/)[1].split(/\s+/).includes('modularScenes'));
});

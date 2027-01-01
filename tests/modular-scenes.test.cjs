'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('fs'),vm=require('vm'),crypto=require('node:crypto').webcrypto;
const read=f=>fs.readFileSync(f,'utf8');
function worker({bad='',offline=false,fetchWait}={}){
 const callbacks={},kept=new Map(),asked=[];
 const c={match:async k=>kept.get(k)?.clone(),put:async(k,r)=>kept.set(k,r.clone()),delete:async k=>kept.delete(k)};
 vm.runInNewContext(read('sw.js'),{self:{registration:{scope:'https://app.test/'},addEventListener:(k,f)=>callbacks[k]=f},importScripts(){},URL,crypto,Response,Uint8Array,Array,caches:{open:async()=>c},fetch:async(path)=>{asked.push(path);if(fetchWait)await fetchWait(path);if(offline)throw Error('offline');return new Response(path===bad?'bad source':fs.readFileSync(path),{headers:{'Content-Type':path.endsWith('.mp4')?'video/mp4':'image/webp'}})}});
 const get=async(path,range,pick=1)=>{let ret;callbacks.fetch({clientId:'phone',request:{method:'GET',url:'https://app.test/'+path+'?scene=1&pick='+pick,headers:new Headers(range?{Range:range}:{})},respondWith:r=>ret=r});return ret};
 const choose=pick=>callbacks.message({source:{id:'phone'},data:{kind:'scene-pick',id:pick}});
 return {get,kept,asked,choose};
}
test('modular cache validates bundled video, slices single ranges, preserves group offline',async()=>{
 const w=worker(),raw=fs.readFileSync('bg0.mp4');
 await w.get('still0.webp');let r=await w.get('bg0.mp4','bytes=5-17');
 a.equal(r.status,206);a.equal(r.headers.get('Content-Range'),'bytes 5-17/'+raw.length);a.deepEqual(Buffer.from(await r.arrayBuffer()),raw.subarray(5,18));
 const n=w.asked.length;r=await w.get('bg0.mp4','bytes=-9');a.deepEqual(Buffer.from(await r.arrayBuffer()),raw.subarray(-9));a.equal(w.asked.length,n);
 a.equal((await w.get('bg0.mp4','bytes=2-1')).status,416);
 const other=worker({offline:true});for(const [k,v] of w.kept)other.kept.set(k,v);a.equal((await other.get('bg0.mp4','bytes=0-4')).status,206);a.equal(other.asked.length,0);
});
test('bad asset does not evict prior group; static group evicts old once checked',async()=>{
 const w=worker({bad:'bg1.mp4'});await w.get('still0.webp');await w.get('bg0.mp4');await w.get('still1.webp',null,2);
 a.equal((await w.get('bg1.mp4',null,2)).type,'error');a.ok(w.kept.has('bg0.mp4?scene=1'));a.ok(!w.kept.has('bg1.mp4?scene=1'));
 await w.get('scene-r1-rain.webp',null,3);a.deepEqual([...w.kept.keys()],['scene-r1-rain.webp?scene=1']);
});
test('late or cancelled media for prior generation cannot evict checked selected group',async()=>{
 let unblock,entered;const started=new Promise(r=>entered=r),hold=new Promise(r=>unblock=r);
 const w=worker({fetchWait:async path=>{if(path==='bg1.mp4'){entered();await hold}}});
 await w.get('still0.webp',null,1);await w.get('bg0.mp4',null,1);
 w.choose(2);await w.get('still1.webp',null,2);const stale=w.get('bg1.mp4',null,2);await started;
 w.choose(3);const still=w.get('still2.webp',null,3),loop=w.get('bg2.mp4',null,3);unblock();await Promise.all([stale,still,loop]);
 a.deepEqual([...w.kept.keys()].sort(),['bg2.mp4?scene=1','still2.webp?scene=1']);
 await w.get('still0.webp',null,1);await w.get('bg0.mp4',null,1);
 a.deepEqual([...w.kept.keys()].sort(),['bg2.mp4?scene=1','still2.webp?scene=1']);
});
test('retired IDs not shown; assets exist and no video or first install media',()=>{
 const w={};vm.runInNewContext(read('scene-list.js'),{window:w});const s=w.FitSceneList.scenes;
 a.equal(s.midnight,undefined);a.equal(s.glacier,undefined);a.equal(s.gymActive,undefined);a.equal(s.gym,undefined);a.equal(s.orbit.loop,'bg-orbit-3d.mp4');a.equal(s.gearOrbit.loop,'bg-gearOrbit-3d.mp4');
 a.deepEqual([s.embers.loop,s.ekgAccent.loop],['bg-embers.mp4','bg-ekg.mp4']);for(const {loop,still} of Object.values(s))for(const f of [loop,still].filter(Boolean))a.ok(fs.existsSync(f));
 const manifests=read('sw.js');const pre=JSON.parse(/const files=(\{[\s\S]*?\});/.exec(manifests)[1]);a.ok(!Object.keys(pre).some(f=>f.endsWith('.mp4')||f.startsWith('scene-r1-')));
 a.match(read('features.js'),/modularScenes Modular animated backgrounds[\s\S]*?\{def:false,adminDefault:false\}/);
});
function phone(){
 const listeners={},frameListeners={},m={matches:false,addEventListener:(k,f)=>listeners['media-'+k]=f};let now=0,timers=[],legacy=[],children=[];
 const host={style:{removeProperty(k){delete this[k]}},setAttribute(){},removeAttribute(){},replaceChildren(){children=[]},append(v){children.push(v)}};
 const document={hidden:false,addEventListener(k,f){listeners[k]=f},createElement(tag){return {tag,style:{},paused:true,play(){this.paused=false;this.onplaying?.();return Promise.resolve()},pause(){this.paused=true},removeAttribute(){},load(){},remove(){children=children.filter(v=>v!==this)}}}};
 const window={};const ctx={document,window,matchMedia:()=>m,navigator:{connection:{saveData:false,addEventListener:(k,f)=>listeners['connection-'+k]=f}},Date:{now:()=>now},setTimeout(f,ms){const t={f,at:now+ms};timers.push(t);return t},clearTimeout(t){timers=timers.filter(x=>x!==t)},FitScenes:{show:(...args)=>legacy.push(args.slice(1)),pause:(h,v)=>legacy.push(['pause',v])}};
 vm.createContext(ctx);vm.runInContext(read('scene-list.js'),ctx);ctx.FitSceneList=window.FitSceneList;vm.runInContext(read('scene-engine.js'),ctx);const engine=window.FitModularScenes;
 const advance=ms=>{now+=ms;const due=timers.filter(t=>t.at<=now);timers=timers.filter(t=>t.at>now);due.forEach(t=>t.f())};
 return {show:(id='pacific',motion='immersive',black=false)=>engine.show(host,id,motion,black),engine,advance,host,document,ctx,listeners,m,frameListeners,legacy,children:()=>children,frame:()=>engine.bind({addEventListener(k,f){frameListeners[k]=f}})};
}
test('one loop, idle freezes, real iframe activity resumes, synthetic ignored',()=>{
 const p=phone();p.show();a.deepEqual(p.children().map(x=>x.tag),['img','video']);let v=p.children()[1];a.equal(v.paused,false);
 p.frame();p.advance(59000);p.frameListeners.pointerdown({isTrusted:true});p.advance(3000);a.equal(v.paused,false);
 p.advance(60010);a.equal(v.paused,true);p.listeners.pointerdown({isTrusted:false});a.equal(v.paused,true);p.frameListeners.keydown({isTrusted:true});a.equal(v.paused,false);a.equal(p.children().length,2);
});
test('night removes media completely; reduced motion and save data stop video; failed autoplay uses still',()=>{
 const p=phone();p.show();let v=p.children()[1];p.m.matches=true;p.listeners['media-change']();a.equal(v.paused,true);
 p.m.matches=false;p.listeners['media-change']();a.equal(v.paused,false);
 p.ctx.navigator.connection.saveData=true;p.listeners['connection-change']();a.equal(v.paused,true);
 p.ctx.navigator.connection.saveData=false;p.listeners['connection-change']();v.onerror();a.deepEqual(p.children().map(x=>x.tag),['img']);
 p.show('pacific','immersive',true);a.equal(p.children().length,0);a.equal(p.host.style.background,'#000');
 p.show('pacific','immersive',false);a.deepEqual(p.children().map(x=>x.tag),['img','video']);
});
test('nothing is drawn live any more: Embers is one picture and one loop that rests, like the others',()=>{
 const p=phone();p.show('embers');a.deepEqual(p.children().map(x=>x.tag),['img','video']);const v=p.children()[1];a.equal(v.paused,false);p.advance(60020);a.equal(v.paused,true);
 a.ok(!p.legacy.some(x=>x[0]!=='classic'));
 p.show('sky');a.deepEqual(p.children().map(x=>x.tag),['img']);a.ok(!p.legacy.some(x=>x[0]==='sky'));
});

test('approved new scene pairs are checked, sized, distinct and never preinstalled; retired preference still falls back',async()=>{
 const w={};vm.runInNewContext(read('scene-list.js'),{window:w});const s=w.FitSceneList.scenes;
 const maps=k=>JSON.parse(new RegExp('const '+k+'=(\\{[\\s\\S]*?\\});').exec(read('sw.js'))[1]);
 const media=maps('sceneMedia'),groups=maps('sceneGroups'),pre=maps('files');
 for(const [id,row] of Object.entries(s))if(/^(Made for|Recorded from)/.test(row.source)){
  a.equal(groups[row.loop],row.still);a.equal(groups[row.still],row.still);
  a.ok(fs.statSync(row.loop).size<=750*1024);a.ok(fs.statSync(row.still).size<=45*1024);
  for(const asset of [row.loop,row.still]){a.equal(pre[asset],undefined);a.equal(media[asset],require('crypto').createHash('sha256').update(fs.readFileSync(asset)).digest('hex'))}
 }
 const p=phone();for(const retired of ['glacier','midnight','gym','mistyPeaks','redwoods','stormClouds']){p.show(retired);a.match(p.children()[0].src,/still-pacific-3d.webm?|still-pacific-3d.webp/)}
 p.show('gearOrbit');a.match(p.children()[1].src,/bg-gearOrbit-3d.mp4/);p.show('orbit');a.match(p.children()[1].src,/bg-orbit-3d.mp4/);
 const cache=worker();await cache.get('still-orbit-3d.webp');await cache.get('bg-orbit-3d.mp4');
 await cache.get('still-gearOrbit-3d.webp',null,2);a.ok(cache.kept.has('bg-orbit-3d.mp4?scene=1'));
 await cache.get('bg-gearOrbit-3d.mp4',null,2);a.deepEqual([...cache.kept.keys()].sort(),['bg-gearOrbit-3d.mp4?scene=1','still-gearOrbit-3d.webp?scene=1']);
 const offline=worker({offline:true});for(const [k,v] of cache.kept)offline.kept.set(k,v);
 a.equal((await offline.get('bg-gearOrbit-3d.mp4','bytes=5-17')).status,206);
 a.equal((await offline.get('bg-orbit-3d.mp4')).type,'error');a.ok(offline.kept.has('bg-gearOrbit-3d.mp4?scene=1'));
});

test('R3 media remains available for older pages; retired choices are hidden, never the gym',()=>{
 const w={};vm.runInNewContext(read('scene-list.js'),{window:w});const s=w.FitSceneList.scenes;
 for(const [id,stem] of Object.entries({cityNight:'city',mistyPeaks:'peaks',stormClouds:'storm',lavaFlow:'lava'})){a.equal(s[id].loop,'bg-'+stem+'.mp4');a.equal(s[id].still,'still-'+stem+'.webp')}
 a.equal(Object.keys(s).length,18);a.equal(Object.keys(w.FitSceneList.choices()).length,15);for(const id of ['mistyPeaks','redwoods','stormClouds']){a.equal(s[id].retired,true);a.equal(w.FitSceneList.choices()[id],undefined);a.equal(w.FitSceneList.resolve(id),s.pacific)}a.equal(s.gymActive,undefined);a.ok(!fs.existsSync('bg-gym.mp4'));a.ok(!fs.existsSync('still-gym.webp'));a.ok(fs.existsSync('gym.webp'));
});

test('approved Chalk v2 exact media and its original pair are retained and scene-only cached',()=>{
 const w={};vm.runInNewContext(read('scene-list.js'),{window:w});const s=w.FitSceneList.scenes;
 a.equal(s.chalk.loop,'bg-chalk-3d-v2.mp4');a.equal(s.chalk.still,'still-chalk-3d-v2.webp');
 const sw=read('sw.js'),maps=k=>JSON.parse(new RegExp('const '+k+'=(\\{[\\s\\S]*?\\});').exec(sw)[1]),media=maps('sceneMedia'),groups=maps('sceneGroups'),pre=maps('files');
 for(const [still,video] of [['still-chalk-3d.webp','bg-chalk-3d.mp4'],[s.chalk.still,s.chalk.loop]]){
  a.equal(groups[still],still);a.equal(groups[video],still);
  for(const f of [still,video]){a.equal(pre[f],undefined);a.equal(media[f],require('crypto').createHash('sha256').update(fs.readFileSync(f)).digest('hex'))}
 }
 a.equal(media[s.chalk.loop],'48d189a4e39a6060c3b808db8ac440367b5c6390eb81c5fa2ec2bf9caa8d0f2d');a.equal(media[s.chalk.still],'fd913344fa379612052277cd1dc4983b8ca8e4010cf6dcc08ca9ed6791fa23d4');
 const p=phone();p.show('chalk');a.match(p.children()[1].src,/bg-chalk-3d-v2.mp4/);
});

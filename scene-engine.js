// Modular R1 renderer. Decoration only: no saved preferences, account data, network beyond bundled media.
window.FitModularScenes=(()=>{
 const motionMedia=matchMedia('(prefers-reduced-motion: reduce)');
 const events=['pointerdown','touchstart','touchmove','wheel','scroll','keydown','input'];
 const FIRST=15000, STALL=2500, LOOK=6000;   // wait for the first file; for a stalled loop; how often a playing loop is checked
 let current, last=Date.now(), timer, docs=new WeakSet(), pick=0;
 const newPick=()=>{const id=++pick;try{navigator.serviceWorker?.controller?.postMessage({kind:'scene-pick',id})}catch{}return id};
 const mediaURL=(path,c)=>path+'?scene=1&pick='+c.pick;
 const visible=()=>!document.hidden;
 /* The shell says who may see motion: signed in, on their own Sheet, not leaving, switch on. Asked every time, so an answer
    that arrives late can never start anything again. */
 const allowed=c=>{try{return !!c&&c.allow()}catch{return false}};
 const moving=()=>current&&allowed(current)&&visible()&&!current.black&&current.motion!=='off'&&!motionMedia.matches&&!navigator.connection?.saveData&&Date.now()-last<60000;
 const activity=e=>{if(!e.isTrusted)return;const rested=Date.now()-last>=60000;last=Date.now();if(rested||current&&!allowed(current))refresh()};   // while it moves, the resting timer looks at 'last' by itself
 function bind(doc){if(!doc||docs.has(doc))return;docs.add(doc);events.forEach(type=>doc.addEventListener(type,activity,{passive:true,capture:true}));}
 function detachVideo(c){if(!c.video)return;let v=c.video;c.video=null;clearTimeout(c.stall);clearTimeout(c.watch);c.pending=false;v.onerror=v.onplaying=v.onwaiting=v.onstalled=null;v.pause();v.removeAttribute('src');v.load();v.remove();if(c.img)c.img.style.visibility=''}
 function dispose(){clearTimeout(timer);if(!current)return;const c=current;current=null;newPick();detachVideo(c);if(c.img){c.img.onerror=null;c.img.removeAttribute('src');c.img=null}c.host.replaceChildren();c.host.style.removeProperty('background');c.host.style.removeProperty('opacity');c.host.removeAttribute('data-modular');}
 const still=c=>{if(current===c){c.failed=true;detachVideo(c)}};   // this pick stays on its picture
 /* A loop that says it plays has to show new frames, and most of them. Two bad looks in a row and it becomes its still picture. */
 function watch(c,v){
  clearTimeout(c.watch);let at=v.currentTime,q=v.getVideoPlaybackQuality?.(),bad=0;
  const check=()=>{
   if(current!==c||c.video!==v)return;
   const now=v.getVideoPlaybackQuality?.(),t=v.currentTime;
   if(moving()&&!v.paused){
    const seen=now&&q?now.totalVideoFrames-q.totalVideoFrames:0,lost=now&&q?now.droppedVideoFrames-q.droppedVideoFrames:0;
    bad=t===at||seen>20&&lost/seen>.5?bad+1:0;if(bad>1)return still(c);
   }
   at=t;q=now;c.watch=setTimeout(check,LOOK);
  };
  c.watch=setTimeout(check,LOOK);
 }
 const level=c=>c.motion==='subtle'&&!c.item.tint?'.65':'1';   // the EKG was never dimmed in Subtle, only slower
 const FILL='position:absolute;inset:0;width:100%;height:100%;object-fit:';
 /* The recording is gray: how much line is there. Times this color, screened over the base, gives base to accent exactly. */
 function tint(c){
  if(!c.color)return;const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255);
  const pick=getComputedStyle(c.host).getPropertyValue('--accent').trim(),a=rgb(/^#[0-9a-f]{6}$/i.test(pick)?pick:'#ffa052'),b=rgb(c.item.base);
  c.color.style.background='rgb('+a.map((x,i)=>Math.round(255*Math.max(0,(x-b[i])/(1-b[i])))).join()+')';
 }
 function refresh(){
  clearTimeout(timer);const c=current;if(!c)return;if(!allowed(c))return dispose();const go=moving();
  if(c.black)return;
  if(!go){clearTimeout(c.stall);c.pending=false;c.video?.pause()}
  else if(c.item.loop&&!c.failed){
   if(!c.video){
    const v=document.createElement('video');c.video=v;v.muted=true;v.loop=true;v.playsInline=true;v.preload='none';v.className='scene-video';v.style.cssText=FILL+'fill;opacity:0';
    const fail=()=>{if(c.video===v)still(c)};
    const checkStall=()=>{clearTimeout(c.stall);c.stall=setTimeout(()=>{if(moving())fail()},STALL)};
    v.onerror=fail;v.onwaiting=v.onstalled=checkStall;v.onplaying=()=>{clearTimeout(c.stall);c.pending=false;if(current===c&&c.video===v&&moving()){c.shown=true;v.style.opacity=level(c);if(c.item.recorded&&c.img)c.img.style.visibility='hidden';watch(c,v)}else v.pause()};v.src=mediaURL(c.item.loop,c);c.box.append(v);
   }
   const v=c.video;v.playbackRate=c.item.speed[c.motion];
   if(v.paused&&!c.pending)try{c.pending=true;clearTimeout(c.stall);c.stall=setTimeout(()=>{if(moving()&&c.video===v)still(c)},c.shown?STALL:FIRST);v.play()?.catch(()=>{c.pending=false;if(c.video===v&&moving())still(c)})}catch{still(c)}
  }
  const remaining=60000-(Date.now()-last);if(remaining>0)timer=setTimeout(refresh,remaining+10);
 }
 /* owner: who this is for, so a new person never inherits the last one's picture. allow: may it be shown at all right now? */
 function show(host,id,motion,black,owner='',allow=()=>true){
  if(!host)return;const item=FitSceneList.scenes[id]||FitSceneList.scenes.pacific;
  motion=['immersive','subtle'].includes(motion)?motion:'off';
  if(!allowed({allow})){dispose();return}
  if(current?.host===host&&current.item===item&&current.motion===motion&&current.black===black&&current.owner===owner){tint(current);refresh();return}
  if(!current){last=Date.now();bind(document)}else dispose();
  FitScenes.show(host,'classic','off');host.replaceChildren();host.setAttribute('data-modular','');host.setAttribute('aria-hidden','true');
  current={host,item,motion,black,owner,allow,pick:newPick(),box:host,failed:false};
  host.style.background=black?'#000':item.base;host.style.opacity=black?'1':'';
  if(!black){
   if(item.tint){
    const box=current.box=document.createElement('div'),color=current.color=document.createElement('div');
    box.style.cssText='position:absolute;inset:0;background:#000;isolation:isolate;mix-blend-mode:screen';color.style.cssText='position:absolute;inset:0;z-index:1;mix-blend-mode:multiply';box.append(color);host.append(box);tint(current);
   }
   if(item.still){const img=document.createElement('img');img.alt='';img.className='scene-still';img.style.cssText=FILL+(item.recorded?'fill;opacity:'+level(current):'cover;opacity:.85');img.onerror=()=>img.remove();img.src=mediaURL(item.still,current);current.img=img;current.box.append(img)}
  }
  refresh();
 }
 document.addEventListener('visibilitychange',refresh);motionMedia.addEventListener?.('change',refresh);navigator.connection?.addEventListener?.('change',refresh);
 globalThis.addEventListener?.('pagehide',()=>{if(current)detachVideo(current)});globalThis.addEventListener?.('pageshow',refresh);
 return Object.freeze({show,bind,dispose});
})();

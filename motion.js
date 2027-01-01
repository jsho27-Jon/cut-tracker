/* Pop-ups that slide and follow a finger (switch: springMotion). Loaded by the shell and by both frames.
   It never decides anything. Opening and closing happen exactly when they did; this only plays a picture of the pop-up leaving, and a
   pull down presses the pop-up's own close button, so a question about unsaved changes still appears. No data is read or saved. */
window.FitMotion=(()=>{
 'use strict';
 const root=document.documentElement,less=matchMedia('(prefers-reduced-motion: reduce)');
 const on=()=>root.hasAttribute('data-spring'),moves=()=>on()&&!less.matches&&['subtle','immersive'].includes(root.dataset.motion)&&!document.hidden;
 const OUT=240;
 const CARD='.sheet,.fx-card,.modal';
 /* ---- leaving ----
    Called just before a pop-up is taken away. The copy has no ids, names or actions, so nothing in the app can find or press it. */
 const LOOK=['display','position','font','color','background','border','border-radius','padding','margin','width','height','appearance','text-align','box-shadow','opacity','gap','flex','grid-template-columns','justify-content','align-items'];
 let leaving=null;
 function leave(box){
  const card=box?.querySelector(CARD);if(!card||!moves()||leaving)return;
  const g=box.cloneNode(true),was=[...box.querySelectorAll('*')],now=[...g.querySelectorAll('*')],top=card.scrollTop;
  was.forEach((e,i)=>{if(e.id){const c=getComputedStyle(e);for(const k of LOOK)now[i].style.setProperty(k,c.getPropertyValue(k))}});
  for(const e of [g,...now])for(const a of [...e.attributes])if(/^(id|name|for|autofocus|data-(act|food|go|x)|on.*)$/.test(a.name))e.removeAttribute(a.name);
  g.querySelectorAll('video,script,iframe').forEach(e=>e.remove());
  g.hidden=false;g.classList.add('mo-ghost');g.inert=true;g.setAttribute('aria-hidden','true');leaving=g;
  // Only if nothing took its place: a pop-up that is swapped for another should not also slide away.
  queueMicrotask(()=>{
   if([...document.querySelectorAll('.sheet-wrap,#fx,#ovl:not([hidden])')].some(e=>e!==box&&!e.classList.contains('mo-ghost')&&e.closest('body'))||box.isConnected&&!box.hidden){leaving=null;return}
   document.body.append(g);if(top)g.querySelector(CARD).scrollTop=top;
   setTimeout(()=>{g.remove();leaving=null},OUT+30);
  });
 }
 const sort=e=>e.nodeType===1&&!e.classList.contains('mo-ghost')&&(e.matches('.sheet-wrap')||e.matches('#fx'));
 new MutationObserver(list=>{for(const m of list)for(const e of m.addedNodes)if(sort(e))grip(e)}).observe(document.body,{childList:true});
 const ovl=document.querySelector('#ovl');
 if(ovl)new MutationObserver(()=>{if(!ovl.hidden)grip(ovl)}).observe(ovl,{attributes:true,attributeFilter:['hidden']});
 const dialog=document.querySelector('#dialog');
 if(dialog)new MutationObserver(()=>{if(dialog.open){dialog.classList.remove('mo-held','mo-back');dialog.style.removeProperty('--drag');grip(dialog)}}).observe(dialog,{attributes:true,attributeFilter:['open']});
 /* ---- pulled down ---- */
 const closer=card=>card===dialog?dialog.querySelector('#close'):card.matches('.sheet')?card.querySelector('.sheet-head [data-act=closeSheet]'):card.matches('.fx-card')?card.querySelector('.fx-x'):card.querySelector('#m-x:not([hidden])');
 function grip(box){const card=box===dialog?dialog:box.querySelector(CARD);if(card)card.classList.toggle('mo-grip',on()&&!!closer(card))}
 const ZONE=64,GRIP=22;   // the top of a pop-up that can be pulled; the strip with the grip, where anything can
 let pull=null;
 const end=()=>{const p=pull;pull=null;return p};
 document.addEventListener('touchstart',e=>{
  pull=null;if(!on()||e.touches.length!==1)return;
  const t=e.target.nodeType===1?e.target:e.target.parentElement,card=t?.closest('#dialog[open],.sheet,.fx-card,.modal');
  if(!card||card.closest('.mo-ghost')||card.scrollTop>0||!closer(card))return;
  const y=e.touches[0].clientY,down=y-card.getBoundingClientRect().top;if(down>ZONE)return;
  if(down>GRIP&&t.closest('button,a,input,textarea,summary,[role=button],[contenteditable]'))return;   // a name you can pick, such as Add to Snack, may be pulled by; a tap on it still opens it
  pull={card,x:e.touches[0].clientX,y,at:y,when:e.timeStamp,speed:0,far:0,live:false};
 },{passive:true});
 document.addEventListener('touchmove',e=>{
  const p=pull;if(!p)return;if(e.touches.length!==1)return rest(end());
  const {clientX:x,clientY:y}=e.touches[0],d=y-p.y;
  if(!p.live){if(Math.abs(x-p.x)>12&&Math.abs(x-p.x)>Math.abs(d)||d<-4){pull=null;return}if(d<6)return;p.live=true;p.card.classList.remove('mo-back');p.card.classList.add('mo-held')}
  if(e.cancelable)e.preventDefault();
  const dt=Math.max(1,e.timeStamp-p.when);p.speed=.6*(y-p.at)/dt+.4*p.speed;p.at=y;p.when=e.timeStamp;p.far=Math.max(0,d);
  p.card.style.setProperty('--drag',p.far.toFixed(1)+'px');
 },{passive:false});
 function rest(p){
  if(!p?.live)return;const c=p.card;c.classList.remove('mo-held');
  if(c.isConnected){c.classList.add('mo-back');setTimeout(()=>{if(pull?.card!==c)c.style.removeProperty('--drag')},320)}
 }
 const showing=c=>c===dialog?dialog.open:c.isConnected&&!c.closest('[hidden]');
 document.addEventListener('touchend',e=>{
  const p=end();if(!p?.live)return;
  const idle=e.timeStamp-p.when>90,go=p.far>Math.min(130,p.card.offsetHeight*.35)||!idle&&p.speed>.5&&p.far>24;
  if(!go)return rest(p);
  if(p.card!==dialog)p.card.classList.remove('mo-held');closer(p.card)?.click();
  if(showing(p.card))rest(p);                     // it asked something first, or went back one step: settle where it was
 },{passive:true});
 document.addEventListener('touchcancel',()=>rest(end()),{passive:true});
 return Object.freeze({moves,leave});
})();

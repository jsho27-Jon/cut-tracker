/* Glass on Food, Workout and Progress, with the background left sharp (switch: clearGlass, needs Liquid Glass 2).
   Those pages are frames, and a card inside a frame cannot blur what is behind the frame. So this file puts one patch of frost in the
   shell, between the background and the frame, exactly under each card on screen. The patches ride on the frame's own scroll position
   through a scroll timeline, which the browser moves together with the page; older browsers move them from the scroll event instead.
   It reads positions only. It never touches the page in the frame, saves nothing and asks for nothing. */
window.FitFrost=(()=>{
 'use strict';
 const root=document.documentElement,panes=document.querySelector('#panes'),scenery=document.querySelector('#scenery');
 const SLABS='.card.glass,.hero[data-card],.ex,.day,.panel,.datebar,.tabs,.qbar,.sig,.box,.bar-save,.st-group>div,.card';
 const solid=matchMedia('(prefers-reduced-transparency: reduce), (prefers-contrast: more)');
 let layer=null,track=null,pins=null,live=null,due=0,late=0;
 const wanted=()=>['data-glass','data-lg','data-clear'].every(a=>root.hasAttribute(a))&&!root.hasAttribute('data-amoled')&&root.dataset.scene!=='classic'&&!solid.matches&&!panes.hidden;
 const frame=()=>[...panes.children].find(f=>f.tagName==='IFRAME'&&!f.hidden&&f.contentDocument?.body);
 function drop(){
  if(!live)return;const l=live;live=null;
  cancelAnimationFrame(due);due=0;clearTimeout(late);l.seen.disconnect();l.size.disconnect();l.ride?.cancel();
  try{l.win.removeEventListener('scroll',l.scroll);l.win.removeEventListener('resize',ask)}catch{}
  layer.hidden=true;track.replaceChildren();pins.replaceChildren();
 }
 function take(f){
  const win=f.contentWindow,doc=f.contentDocument;
  if(!layer){
   layer=document.createElement('div');layer.id='frost';layer.setAttribute('aria-hidden','true');
   track=document.createElement('div');pins=document.createElement('div');layer.append(track,pins);scenery.after(layer);
  }
  const l=live={f,win,doc,pool:new Map(),ride:null,max:-1,at:0};
  l.scroll=()=>{
   if(live!==l)return;
   if(!l.ride)track.style.transform='translate3d(0,'+-win.scrollY+'px,0)';
   if(l.pinned)for(const [el,p] of l.pool)if(p.pin)place(el,p);
   if(Math.abs(win.scrollY-l.at)>win.innerHeight*.5)ask();
   clearTimeout(late);late=setTimeout(ask,140);
  };
  l.seen=new MutationObserver(ask);l.seen.observe(doc.body,{childList:true,subtree:true,attributes:true,attributeFilter:['class','style','hidden','open']});
  l.size=new ResizeObserver(ask);l.size.observe(doc.documentElement);l.size.observe(doc.body);
  win.addEventListener('scroll',l.scroll,{passive:true});win.addEventListener('resize',ask);
  layer.hidden=false;
 }
 /* Stays put while the page scrolls: its own position, or a parent's, is fixed or sticky. */
 function stays(el,win){for(let e=el;e&&e!==e.ownerDocument.body;e=e.parentElement){const p=win.getComputedStyle(e).position;if(p==='fixed'||p==='sticky')return true}return false}
 function place(el,p){
  const q=el.getBoundingClientRect(),y=p.pin?q.top:q.top+live.win.scrollY,key=[q.left,y,q.width,q.height].map(n=>n.toFixed(1)).join();
  if(key===p.key)return;p.key=key;
  p.node.style.cssText='left:'+q.left+'px;top:'+y+'px;width:'+q.width+'px;height:'+q.height+'px;border-radius:'+p.round;
 }
 /* Where the frame rests, not where a screen change is sliding it right now. */
 const where=f=>{let top=0,left=0;for(let e=f;e;e=e.offsetParent){top+=e.offsetTop;left+=e.offsetLeft}return {top,left,width:f.offsetWidth,height:f.offsetHeight}};
 function paint(){
  due=0;
  const f=wanted()&&frame();
  if(live&&(live.f!==f||live.doc!==f.contentDocument))drop();
  if(!f)return;
  if(!live)take(f);
  const l=live,{win,doc}=l,h=win.innerHeight,box=where(f);l.at=win.scrollY;
  layer.style.top=box.top+'px';layer.style.left=box.left+'px';layer.style.width=box.width+'px';layer.style.height=box.height+'px';
  const keep=new Set();
  for(const el of doc.querySelectorAll(SLABS)){
   if(el.parentElement?.closest(SLABS)||el.closest('.sheet-wrap,.ovl,dialog'))continue;
   const q=el.getBoundingClientRect();
   if(q.width<8||q.height<8||q.bottom<-h||q.top>h*2||!el.checkVisibility?.({visibilityProperty:true}))continue;
   keep.add(el);let p=l.pool.get(el);
   if(!p){p={node:document.createElement('i'),pin:stays(el,win),round:'',key:''};l.pool.set(el,p);(p.pin?pins:track).append(p.node)}
   const round=win.getComputedStyle(el).borderRadius;if(round!==p.round){p.round=round;p.key=''}
   place(el,p);
  }
  for(const [el,p] of l.pool)if(!keep.has(el)){p.node.remove();l.pool.delete(el)}
  l.pinned=[...l.pool.values()].some(p=>p.pin);
  const max=Math.max(0,doc.scrollingElement.scrollHeight-h);
  if(max!==l.max){
   l.max=max;l.ride?.cancel();l.ride=null;track.style.transform='';
   if(max&&typeof win.ScrollTimeline==='function')try{l.ride=track.animate([{transform:'translate3d(0,0,0)'},{transform:'translate3d(0,'+-max+'px,0)'}],{timeline:new win.ScrollTimeline({source:doc.scrollingElement,axis:'block'}),fill:'both'})}catch{l.ride=null}
   if(!l.ride)track.style.transform='translate3d(0,'+-win.scrollY+'px,0)';
  }
 }
 const safe=()=>{try{paint()}catch{try{drop()}catch{live=null}}};   // decoration only: if anything goes wrong the cards simply have no frost
 function ask(){if(!due)due=requestAnimationFrame(safe)}
 new MutationObserver(ask).observe(root,{attributes:true,attributeFilter:['data-glass','data-lg','data-clear','data-amoled','data-view','data-theme','data-scene']});
 new MutationObserver(ask).observe(panes,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden']});
 panes.addEventListener('load',ask,true);addEventListener('resize',ask);solid.addEventListener?.('change',ask);
 return Object.freeze({count:()=>live?live.pool.size:0});
})();

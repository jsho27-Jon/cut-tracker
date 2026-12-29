/* The animated welcome and the screen changes (switch: welcomeMotion; also off with Pause optional enhancements).
   It only decorates. shell.js still decides what the welcome says, how long it stays and when it leaves, so with this file
   missing, switched off or failing, the app opens exactly as before. Nothing here saves, sends or fetches the person's data.
   One stage at a time, like the background scenes: start() builds it, leave() opens it onto the first screen, end() removes it. */
window.FitWelcome=(()=>{
'use strict';
const root=document.documentElement,$=s=>document.querySelector(s),calm=matchMedia('(prefers-reduced-motion: reduce)');
const on=()=>!!window.FitcoFlags?.on('welcomeMotion');
const moves=()=>on()&&!calm.matches&&root.dataset.motion!=='off';
const now=()=>performance.timeOrigin+performance.now();
const HOLD=3500,EXIT=660,LATE=900,SOFT='cubic-bezier(.2,.8,.2,1)';
let stage=null;
const middle=()=>{const h=innerHeight,w=innerWidth;return Math.max(96,h*(h<620?.27:.348))-h/2+(w>h?-6:0)};   // the mark's resting place, down from the centre
const FACE='800 40px "FitCo Display"',face=()=>document.fonts?.load(FACE)||Promise.resolve();
if(on())face().catch(()=>{});   // ready before the words are
/* As large as the message allows: long ones step down until they fit. */
function size(line){
 const n=[...line.textContent].length,room=innerHeight*.30;
 let px=Math.min(n<=14?64:n<=24?56:n<=34?48:40,innerWidth*.158,innerHeight*.085);
 const set=()=>line.style.setProperty('--wa-size',px+'px');set();
 while(px>22&&(line.scrollWidth>line.clientWidth+1||line.scrollHeight>room)){px-=3;set()}
}
/* Big type. Each word sharpens into place; the text itself is not changed, so screen readers and tests read the same line. */
function type(hello,line,still){
 const words=[],walk=n=>{if(n.nodeType===3){const f=document.createDocumentFragment();for(const s of n.data.split(/(\s+)/)){if(!s)continue;if(/^\s+$/.test(s)){f.append(s);continue}const w=document.createElement('span');w.className='wa-w';w.textContent=s;words.push(w);f.append(w)}n.replaceWith(f)}else{n.classList.add('wa-w');words.push(n)}};
 [...line.childNodes].forEach(walk);line.classList.add('wa-type');
 size(line);
 const step=Math.min(150,700/Math.max(1,words.length));
 if(!still)words.forEach((w,i)=>w.style.animationDelay=Math.round(900+i*step)+'ms');
}
/* Returns null when the old opening should be used as it is. */
function start(hello,line){
 end();
 if(!on()||!line.textContent)return null;
 const still=!moves(),s=stage={hello,line,still,done:false};
 hello.classList.add('wa');hello.classList.toggle('wa-still',still);hello.style.setProperty('--wa-y',middle()+'px');
 const back=s.back=document.createElement('div');back.className='wa-back';back.setAttribute('aria-hidden','true');back.innerHTML='<i class="wa-glow"></i><i class="wa-ring"></i><i class="wa-dome"></i>';hello.prepend(back);
 type(hello,line,still);face().then(()=>{if(stage===s&&!s.left)size(line)}).catch(()=>{});   // measure again with the real letters
 if(!still)draw3d(s);
 return {still,hold:still?0:HOLD,exit:still?0:EXIT,leave:()=>{try{leave(s)}catch(_){}}};
}
function draw3d(s){
 try{
  const flat=()=>s.hello.classList.add('wa-flat');   // no 3D: the flat mark makes the same move
  const canvas=document.createElement('canvas');if(!canvas.transferControlToOffscreen||!window.Worker)return flat();
  canvas.className='wa-canvas';canvas.setAttribute('aria-hidden','true');s.back.after(canvas);s.canvas=canvas;
  const img=s.hello.querySelector('.monogram'),off=canvas.transferControlToOffscreen(),w=s.worker=new Worker('welcome-gl.js');
  const drop=()=>{if(s.worker!==w)return;w.terminate();s.worker=null;s.hello.classList.remove('wa-3d');canvas.remove();if(stage===s)flat()};
  if(window.__waSeek==null)setTimeout(()=>{if(!s.hello.classList.contains('wa-3d'))drop()},LATE);
  w.onerror=e=>{e.preventDefault?.();drop()};
  w.onmessage=({data})=>{if(typeof data==='object')return void(window.__waAt=data.at);if(stage!==s)return drop();if(data==='slow')drop();else if(data==='ready'){requestAnimationFrame(()=>requestAnimationFrame(()=>{if(stage===s&&!s.left)s.hello.classList.add('wa-3d')}))}};
  w.postMessage({canvas:off,w:innerWidth,h:innerHeight,dpr:devicePixelRatio||1,light:root.dataset.theme==='light',at:now(),mark:img.offsetWidth||Math.min(172,innerWidth*.42),top:-middle(),...(window.__waSeek!=null?{seek:window.__waSeek}:{})},[off]);
 }catch(_){s.worker?.terminate();s.worker=null;s.canvas?.remove();s.hello.classList.add('wa-flat')}
}
/* The opening: the mark flies to its place in the header, the words to the same words on Today, and the screen comes up behind. */
function leave(s){
 if(s!==stage||s.left)return;s.left=true;
 if(s.still)return;
 const {hello,line}=s,logo=$('#home img'),box=logo?.getBoundingClientRect(),seen=box&&box.width>8&&box.top>=0;
 const opts={duration:EXIT,easing:'cubic-bezier(.45,.05,.25,1)',fill:'both'},go=(el,k,o)=>{if(!el?.animate)return;const a=el.animate(k,{...opts,...o});a.id='wa';(s.moves||=[]).push(a)};
 hello.classList.add('wa-out');
 const to=seen?{x:box.left+box.width/2-innerWidth/2,y:innerHeight/2-box.top-box.height/2,size:box.width}:null;
 if(seen){s.logo=logo;logo.style.opacity=0}
 if(s.worker&&hello.classList.contains('wa-3d'))s.worker.postMessage({leave:{to,ms:EXIT,at:window.__waSeek??now()}});
 else{const img=hello.querySelector('.monogram'),r=img.getBoundingClientRect(),from=getComputedStyle(img).transform;go(img,[{transform:from==='none'?'none':from,opacity:1},to?{transform:'translate('+to.x+'px,'+-to.y+'px) scale('+to.size/img.offsetWidth+')',opacity:1}:{transform:(from==='none'?'':from)+' scale(1.3)',opacity:0}]);void r}
 go(s.back.querySelector('.wa-dome'),[{transform:'none'},{transform:'translateY(26vh)'}],{duration:EXIT*.85,easing:'cubic-bezier(.5,0,.8,.4)'});
 go(s.back,[{opacity:1},{opacity:0}],{duration:EXIT*.85,easing:'ease-in'});
 const title=$('#page h1'),same=title&&!title.closest('[hidden]')&&title.textContent.trim()===line.textContent.trim(),a=line.getBoundingClientRect(),b=same&&title.getBoundingClientRect();
 if(b&&b.width&&b.top<innerHeight){
  const k=b.height/a.height*1.05;
  go(line,[{transform:'none',opacity:1},{opacity:.8,offset:.38},{opacity:0,offset:.72},{transform:'translate('+(b.left-a.left)+'px,'+(b.top-a.top)+'px) scale('+Math.min(1,k)+')',opacity:0}]);
  go(title,[{opacity:0},{opacity:0,offset:.45},{opacity:1}],{fill:'none'});
 }else go(line,[{transform:'none',opacity:1},{transform:'translateY(-26px)',opacity:0}],{duration:EXIT*.6});
 const screen=$('#panes').hidden?$('#page'):$('#panes');
 go(screen,[{transform:'translate3d(0,22px,0) scale(.985)',opacity:.25},{transform:'none',opacity:1}],{fill:'none',easing:SOFT});
}
function end(){
 const s=stage;if(!s)return;stage=null;
 s.worker?.terminate();s.worker=null;s.canvas?.remove();s.back?.remove();
 if(s.logo)s.logo.style.opacity='';
 for(const a of s.moves||[])a.cancel();
 s.hello.classList.remove('wa','wa-3d','wa-flat','wa-out','wa-still');s.hello.style.removeProperty('--wa-y');
 const words=s.line.textContent;s.line.classList.remove('wa-type');s.line.style.removeProperty('--wa-size');s.line.textContent=words;
}
/* ---- moving between screens ----
   The new screen is already there and takes taps from the first moment; this only slides it the last few pixels.
   Tabs move sideways in the order of the tab bar, a screen inside another comes up, and going back does the reverse.
   A new move replaces the one before, so quick taps never queue. */
function slide(el,k,ms){if(!el?.animate)return;for(const a of el.getAnimations?.()||[])if(a.id==='wa-go')a.cancel();const a=el.animate(k,{duration:ms,easing:SOFT});a.id='wa-go'}
let tabAt=null;
function screen(el,from,to,keys,title){
 if(!on())return false;
 if(!moves()){tabAt=null;return false}   // Motion off or a phone set to less motion: exactly what the app did before
 const a=keys.indexOf(from),b=keys.indexOf(to),x=a>=0&&b>=0?Math.sign(b-a)*22:0,y=x?0:b>=0?-10:12;
 el.classList.remove('arrive');
 slide(el,[{transform:'translate3d('+x+'px,'+y+'px,0)',opacity:.3},{transform:'none',opacity:1}],240);
 slide(title,[{transform:'translate3d('+x*.6+'px,'+y*.5+'px,0)',opacity:0},{transform:'none',opacity:1}],240);
 const nav=$('nav'),lit=nav?.querySelector('[aria-current]');
 if(lit){const l=lit.offsetLeft,w=lit.offsetWidth,was=[...nav.children].find(b=>b.dataset.go===tabAt)?.offsetLeft;tabAt=lit.dataset.go;
  if(was!=null&&was!==l){nav.style.setProperty('--wa-w',w+'px');nav.style.setProperty('--wa-h',lit.offsetHeight+'px');nav.style.setProperty('--wa-t',lit.offsetTop+'px');nav.style.setProperty('--wa-b',getComputedStyle(lit).backgroundColor);
   try{for(const m of nav.getAnimations?.({subtree:true})||[])if(m.id==='wa-tab')m.cancel();const m=nav.animate([{transform:'translateX('+was+'px)',opacity:1},{transform:'translateX('+l+'px)',opacity:1,offset:.8},{transform:'translateX('+l+'px)',opacity:0}],{duration:300,easing:SOFT,pseudoElement:'::before'});m.id='wa-tab'}catch(_){}}}
 return true;
}
const lit=()=>{tabAt=$('nav [aria-current]')?.dataset.go||null};
/* Whatever goes wrong in here, the app carries on as if this file were not there. */
const safe=(fn,otherwise)=>(...a)=>{try{return fn(...a)}catch(_){try{if(stage&&fn!==end)end()}catch(_){stage=null}return otherwise}};
return {start:safe(start,null),end:safe(end),screen:safe(screen,false),lit:safe(lit),seek:ms=>stage?.worker?.postMessage({seek:ms}),busy:()=>!!stage,EXIT};
})();

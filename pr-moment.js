/* Optional decoration only. No writes, no network data, no second PR calculation. */
'use strict';
(function(){
/* Reference only: which 3D object a lift gets. The app stores no equipment, so this reads the exercise name.
   Order matters: the first match wins. Anything unknown gets the FitCo logo, never a guess. */
const RULES=[
 ['curlbar',/\bez-?bar\b(?!.*\bcable\b)|\bcurl bar\b/i],
 ['smith',/\bsmith\b/i],
 ['cable',/\bcable\b|\brope\b|pressdown|pulldown|face pull|crossover/i],
 ['plates',/plate-loaded|hammer strength|leg press|hack squat|t-bar|pendulum|seated calf raise/i],
 ['dumbbell',/\bdb\b|dumbbell|hammer curl|spider curl|rear delt (fly|raise)|farmer/i],
 ['stack',/\bmachine\b|leg extension|leg curl|lying curl|pec deck/i],
 ['body',/pull-?up|chin-?up|\bdips?\b|push-?up|nordic|sissy|leg raise|rollout|back extension/i],
 ['barbell',/barbell|bench press|back squat|front squat|deadlift|overhead press|good morning|meadows row|seal row/i]];
const liftKind=name=>{const k=RULES.find(([,r])=>r.test(name||''))?.[0]||'logo';return k==='smith'?'barbell':k==='body'?'logo':k};

const fmt=n=>Number(n).toLocaleString('en-US',{maximumFractionDigits:1});
const ratio=p=>p.was!==0?(p.score-p.was)/Math.abs(p.was):0;
const pick=ps=>ps.filter(p=>Number.isFinite(p.score)&&Number.isFinite(p.was)&&p.score>p.was&&Number.isFinite(p.w)&&Number.isFinite(p.r)&&p.r>0).sort((a,b)=>ratio(b)-ratio(a))[0];
function plates(weight,base=45){
 let room=Math.max(0,(weight-base)/2),out=[];
 for(const p of [45,35,25,10,5,2.5])while(room>=p&&out.length<8){out.push(p);room-=p}
 return out;
}
function words(p){return {number:p.bw?p.w===0?fmt(p.r)+' reps':p.w<0?fmt(-p.w)+' lb assist':'+'+fmt(p.w)+' lb':fmt(p.w)+' lb',detail:String(p.name)+', '+fmt(p.r)+' reps',estimated:p.bw?'':'Est. max '+fmt(p.score)+' lb, up '+fmt(p.score-p.was)}}
if(typeof module!=='undefined'){module.exports={liftKind,plates,pick,words};return}
let active=null,last=null;
const root=document.documentElement,calm=matchMedia('(prefers-reduced-motion: reduce)');
const permitted=()=>!!window.FitcoFlags?.on('prMoment')&&!!window.FitcoFlags?.on('prCheers');
function stop(){const a=active;if(!a)return false;active=null;clearTimeout(a.deadline);clearTimeout(a.end);clearTimeout(a.fade);clearTimeout(a.wait);a.worker?.terminate();a.dialog?.remove();if(a.focus?.isConnected)a.focus.focus({preventScroll:true});return true}
function launch(id,ps,eligible){
 if(!permitted()||!eligible()||last===id||active||document.hidden)return;
 const p=pick(ps);if(!p)return;
 last=id;
 const started=performance.now(),a=active={motionPreference:calm.matches};
 // All asynchronous callbacks belong to this launch; a stale worker/timer cannot stop its successor.
 const cancel=()=>active===a&&stop();
 const still=a.motionPreference||root.dataset.motion==='off';
 const stage=()=>{
  if(active!==a)return;
  if(!eligible()||!permitted()||document.hidden)return cancel();
  if(window.FitWelcome?.busy()){if(performance.now()-started>=500)return cancel();a.wait=setTimeout(()=>{try{stage()}catch(_){cancel()}},30);return}
  if(!window.Worker)return cancel();
  const dialog=a.dialog=document.createElement('div');dialog.className='pr-moment';dialog.setAttribute('role','dialog');dialog.setAttribute('aria-modal','true');dialog.setAttribute('aria-label','New personal record');dialog.tabIndex=0;
  dialog.classList.toggle('pr-still',still);
  const art=document.createElement('div');art.className='pr-art';const canvas=document.createElement('canvas');canvas.setAttribute('aria-hidden','true');art.append(canvas);
  if(!canvas.transferControlToOffscreen)return cancel();
  const w=words(p),copy=document.createElement('div');copy.className='pr-copy';
  for(const [tag,txt] of [['small','New personal record'],['strong',w.number],['span',w.detail],['span',w.estimated],['span',ps.length>1?'and '+(ps.length-1)+' more record'+(ps.length===2?'':'s'):'']])if(txt){const el=document.createElement(tag);el.textContent=txt;copy.append(el)}
  const ring=document.createElement('i');ring.className='pr-ring';art.append(ring);dialog.append(art,copy);
  const swallow=e=>{e.preventDefault();e.stopImmediatePropagation()};
  // Keep the overlay until click; pointerup alone could let the synthetic click reach Undo underneath.
  for(const t of ['pointerdown','pointerup'])dialog.addEventListener(t,e=>e.stopImmediatePropagation());
  for(const t of ['wheel','contextmenu'])dialog.addEventListener(t,swallow,{passive:false});
  dialog.addEventListener('click',e=>{swallow(e);cancel()});dialog.addEventListener('keydown',e=>{swallow(e);if(['Escape','Enter',' '].includes(e.key))cancel()});
  const kind=liftKind(p.name),worker=a.worker=new Worker('lift-gl.js');
  a.deadline=setTimeout(cancel,Math.max(0,900-(performance.now()-started)));
  worker.onerror=e=>{e.preventDefault();cancel()};
  worker.onmessage=({data})=>{
   if(active!==a)return;
   if(data!=='ready')return cancel();
   if(a.ready)return; // do not overwrite cleanup timers on a duplicate acknowledgement
   a.ready=true;clearTimeout(a.deadline);
   if(performance.now()-started>900)return cancel();
   if(!eligible()||!permitted()||document.hidden)return cancel();
   a.focus=document.activeElement;document.body.append(dialog);dialog.focus({preventScroll:true});
   const detail=copy.querySelector('strong+span');if(detail)for(let size=parseFloat(getComputedStyle(detail).fontSize);size>11&&detail.scrollHeight>detail.clientHeight+1;size--)detail.style.fontSize=size+'px';
   const remain=Math.max(0,3500-(performance.now()-started));
   a.fade=setTimeout(()=>{if(active===a&&!still)dialog.classList.add('pr-fade')},remain);
   a.end=setTimeout(cancel,remain+(still?0:300));
  };
  const off=canvas.transferControlToOffscreen(),width=Math.min(innerWidth*.92,440),height=Math.min(innerHeight*.43,360);
  worker.postMessage({canvas:off,width,height,dpr:devicePixelRatio||1,kind,weight:p.w,plates:plates(p.w,kind==='curlbar'?25:kind==='plates'?0:45),still,at:performance.timeOrigin+started},[off]);
 };
 try{stage()}catch(_){cancel()}
}
window.FitPR={start:(...a)=>{try{launch(...a)}catch(_){stop()}},stop,busy:()=>!!active};
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});window.addEventListener('pagehide',stop);
// A queued media-change event may belong to a dismissed celebration.
// Cancel only if the currently active launch's preference is actually stale.
calm.addEventListener?.('change',()=>{if(active&&active.motionPreference!==calm.matches)stop()});
})();

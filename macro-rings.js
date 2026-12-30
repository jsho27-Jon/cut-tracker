/* Optional Today artwork. Only derived values and transient presentation state. */
(function(){
'use strict';
const over=(key,value,n,max)=>{
 const limit=max!=null&&max>=n?max:key==='protein'?null:n;
 return limit!=null&&limit>=0&&Math.round(value||0)>Math.round(limit);
};
const model=day=>[['protein','proteinMin','proteinMax'],['carbs','carbs'],['fat','fat']].flatMap(([key,min,max],index)=>{
 const n=day?.targets?.[min],hi=day?.targets?.[max],v=Number(day?.totals?.[key])||0;
 if(!Number.isFinite(n)||n<=0)return [];
 const red=over(key,v,n,hi),limit=hi!=null&&hi>=n?hi:n;
 return [{key,index,fill:Math.max(0,Math.min(1,v/n)),lap:red?Math.max(0,Math.min(1,(v-limit)/limit)):0,red,met:v>=n}];
});
const met=r=>r.length===3&&r.every(x=>x.met&&!x.red);
if(typeof module!=='undefined'){module.exports={over,model,met};return}
let state=null,seen=new Set(),previous=null;
function stop(){
 if(state){state.ready=false;show(state);clearTimeout(state.deadline);clearTimeout(state.delay);state.worker?.terminate();state.canvas?.remove();state=null}
}
function mount(slot,rings,key,fresh,light,still,eligible){
 try{
  if(!eligible()||document.hidden||!rings.length){stop();return}
  if(state&&state.key!==key)stop();
  if(previous?.key!==key)previous=null
  const sig=JSON.stringify([rings,light,still]);
  const celebrate=fresh&&met(rings)&&!seen.has(key);
  if(celebrate)seen.add(key);
  if(!state){
   state={key,slot,sig:null,ready:false,worker:null,canvas:null,failed:false};
   const a=state;
   const launch=()=>{
    if(state!==a||!eligible()||document.hidden)return stop();
    if(window.FitWelcome?.busy()||window.FitPR?.busy()){
     a.delay=setTimeout(launch,100);return
    }
    try{
     a.canvas=document.createElement('canvas');a.canvas.setAttribute('aria-hidden','true');
     a.worker=new Worker('lift-gl.js');
     const fail=()=>{if(state!==a)return;clearTimeout(a.deadline);a.worker?.terminate();a.worker=null;a.canvas?.remove();a.failed=true;a.ready=false;show(a)};
     a.worker.onerror=e=>{e.preventDefault();fail()};
     a.worker.onmessage=({data})=>{if(state!==a||a.failed)return;if(data!=='ready')return fail();clearTimeout(a.deadline);if(!eligible())return stop();a.ready=true;show(a)};
     const canvas=a.canvas.transferControlToOffscreen();
     a.deadline=setTimeout(fail,900);
     a.worker.postMessage({mode:'rings',canvas,width:164,height:164,dpr:devicePixelRatio||1,...a.payload},[canvas]);
    }catch(_){a.failed=true;a.worker?.terminate();a.worker=null;show(a)}
   };
   a.payload={rings,light,still:still||!celebrate&&JSON.stringify(previous?.rings||rings)===JSON.stringify(rings),celebrate,from:previous?.rings||rings};
   a.sig=sig;launch();
  }else{
   const a=state;a.slot=slot;
   if(sig!==a.sig||celebrate){
    a.payload={rings,light,still:still||!celebrate&&JSON.stringify(previous?.rings||rings)===JSON.stringify(rings),celebrate,from:previous?.rings||rings};
    a.sig=sig;a.worker?.postMessage(a.payload);
   }
  }
  previous={key,rings};show(state)
 }catch(_){stop()}
}
function show(a){
 if(!a||!a.slot?.isConnected)return;
 const show=a.ready&&!a.failed;
 a.slot.querySelector('.macro-fallback').hidden=show;
 a.slot.querySelector('.macro-number').hidden=!show;
 if(show&&a.canvas.parentNode!==a.slot)a.slot.prepend(a.canvas);
}
window.FitMacros={over,model,met,mount,stop};
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
window.addEventListener('pagehide',stop);
matchMedia('(prefers-reduced-motion: reduce)').addEventListener?.('change',stop);
})();

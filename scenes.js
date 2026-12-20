/* One decorative layer shared by the shell. Only animate the visible, active scene. */
window.FitScenes = (() => {
  'use strict';
  const videos={pacific:'bg0.mp4',orbit:'bg1.mp4',nebula:'bg2.mp4',meadow:'bg3.mp4'};
  const colors = {ekg:1,ekgGrid:1,ekgAccent:1,nebula:'244,137,233',meadow:'208,209,96',midnight:'64,181,255', lagoon:'60,239,223', glacier:'163,217,255', pacific:'114,205,248', orbit:'185,164,255'};
  const media = window.matchMedia('(prefers-reduced-motion: reduce)');
  const {sin, cos, PI} = Math;
  let active;
function trace(ctx,style,phase,w,h,accent){
 const color=style==='ekgGrid'?'#4dfc8d':style==='ekgAccent'?accent:'#60ffda';
 ctx.save();
 if(style==='ekgGrid'){
  ctx.strokeStyle='#35d97e25';ctx.lineWidth=.65;ctx.beginPath();
  for(let i=0;i<w;i+=12){ctx.moveTo(i,0);ctx.lineTo(i,h)}
  for(let i=0;i<h;i+=12){ctx.moveTo(0,i);ctx.lineTo(w,i)}ctx.stroke()
 }
 const pulse=(x,c,d)=>Math.exp(-((x-c)**2)/(2*d*d));
 const y=x=>{let t=x%184;return h*(.53-.054*pulse(t,29,5)+.055*pulse(t,53,2.3)-.32*pulse(t,59,2.5)+.15*pulse(t,65,2.5)-.10*pulse(t,97,9))};
 let tip=w*(phase%1);
 ctx.lineWidth=1.6;ctx.lineJoin='round';ctx.lineCap='round';ctx.strokeStyle=color;ctx.shadowColor=color;
 for(let pass=0;pass<2;pass++){
  ctx.globalAlpha=pass?1:.32;ctx.shadowBlur=pass?9:2;
  let start=pass?tip-125:0,end=pass?tip:w;
  if(pass){const gradient=ctx.createLinearGradient(start,0,end,0);gradient.addColorStop(0,'transparent');gradient.addColorStop(1,color);ctx.strokeStyle=gradient}
  ctx.beginPath();for(let x=start;x<=end;x+=.5)ctx.lineTo(x,y(x));ctx.stroke()
 }
 ctx.fillStyle=color;ctx.beginPath();ctx.arc(tip,y(tip),2.6,0,Math.PI*2);ctx.fill();ctx.restore()
}
  function paint(ctx, scene, phase, subtle, lower) {
    if (!ctx) return;
    const width = 384, height = 192;
    const p = phase + (lower ? 2.7 : 0);
    const color = alpha => 'rgba(' + colors[scene] + ',' + alpha + ')';
    ctx.setTransform(1.5,0,0,1.5,0,0);
    ctx.clearRect(0,0,width,height);
    ctx.globalAlpha = subtle ? .65 : 1;
    if(scene.startsWith('ekg')){
      ctx.scale(1,.7);ctx.translate(0,lower?28:60);
      trace(ctx,scene,.18+phase/PI,width,140,active?.accent||'#ffa052');
      return;
    }
    function glow(x,y,r,inner,outer) {
      const gradient = ctx.createRadialGradient(x,y,0,x,y,r);
      gradient.addColorStop(0,inner);
      gradient.addColorStop(1,outer);
      ctx.fillStyle = gradient;
      ctx.fillRect(x-r,y-r,2*r,2*r);
    }
    glow(290+28*sin(p),32,215,color(.43),color(0));
    if(scene==='meadow'){
      glow(270,45,69,'#ffc96aaa','#ffc96a00');
      for(let j=0;j<360;j++){
        const x=j*151.7%width,y=188-56*sin(j*6.9)**2,wind=9*sin(x*.025+p)+5*sin(2*p+j);
        ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo(x+wind*.3,y-25,x+wind+9,y-33-j%39);
        ctx.strokeStyle=color(.12+j%7*.06);ctx.stroke();
      }
      return;
    }
    if (scene === 'orbit'||scene==='nebula') {
      glow(134+51*sin(p),98,125,'#4728ad99','#702ba100');
      for (let n=1;n<=152;n++) {
        ctx.fillStyle=color(.5+.41*sin(p+n));
        const size=n%8 ? 1 : 1.9;
        ctx.fillRect((n*59.29)%width+4*cos(p+n%3),((n*n)*17.37)%160+4*sin(p),size,size);
      }
      if(scene==='nebula'){
        glow(225,84,94,'#fa897ebb','#c1279800');
        ctx.beginPath();ctx.arc(225,84,27,0,2*PI);ctx.fillStyle='#090516';ctx.fill();
        ctx.beginPath();ctx.ellipse(225,84,89,8,-.26,0,2*PI);ctx.lineWidth=3;ctx.strokeStyle='#ffa989';ctx.stroke();
      }else if (!lower) {
        glow(310,125,58,'#71cfff','#1a65dd00');
        const planet=ctx.createRadialGradient(326,147,18,310,125,43);
        planet.addColorStop(0,'#050e26');
        planet.addColorStop(.89,'#182766');
        planet.addColorStop(1,'#94dbff');
        ctx.fillStyle=planet;
        ctx.beginPath();ctx.arc(310,125,43,0,2*PI);ctx.fill();
      }
      return;
    }
    if (scene === 'pacific' && !lower) {
      glow(307,76,49,'#ffffffcc',color(0));
      ctx.fillStyle='#ecfbff';ctx.beginPath();ctx.arc(307,76,13,0,2*PI);ctx.fill();
    }
    const rolling = scene === 'lagoon';
    const amplitude = (rolling ? 21 : scene==='glacier' ? 15 : 9)*(subtle ? .5 : 1);
    for(let j=0;j<5;j++) {
      const mid=height*(.76-j*.069);
      ctx.beginPath();ctx.moveTo(-2,0);
      for(let x=-2;x<=width+2;x+=3) {
        const wave=sin(x*.018+p+j*.72)+.46*sin(x*.032-2*p+j)+.15*cos(x*.054+p+j);
        const ripple = rolling ? 0 : 2*sin(.11*x+2*p+j)+sin(.28*x-3*p+j);
        ctx.lineTo(x,mid+amplitude*wave+ripple);
      }
      ctx.lineTo(width+3,0);
      const fill=ctx.createLinearGradient(0,0,0,mid);
      fill.addColorStop(0,color(0));fill.addColorStop(1,color(rolling?.23:.14));
      ctx.fillStyle=fill;ctx.fill();ctx.lineWidth=j===0?1.25:.7;
      ctx.strokeStyle=color(j===0?.68:.38);ctx.stroke();
    }
    if(!rolling) {
      for(let j=0;j<64;j++) {
        const x=j*179.4%420-30+10*sin(p+j), y=48+j*1.48+3*sin(3*p+j*2);
        ctx.beginPath();
        for(let u=0;u<=75;u+=5)ctx.lineTo(x+u,y+sin(u*.06+p+j)*3+cos(u*.16+2*p+j));
        ctx.strokeStyle=color(.09+.08*sin(j+p*2));ctx.stroke();
      }
    }
  }
  function setup(host,scene,requested) {
    const motion=media.matches?'off':requested;
    const subtle=motion==='subtle', animated=motion!=='off';
    const layers=['top','bottom'].map((side,i)=>{
      const c=document.createElement('canvas');
      c.width=576;c.height=288;c.className='scene-'+side;
      c.style.cssText='position:absolute;left:0;width:100%;'+side+':0;height:min(32%,240px);'+
        (i?'transform:rotate(180deg);height:min(23%,176px);':'')+
        'mask-image:linear-gradient(black 78%,transparent);-webkit-mask-image:linear-gradient(black 78%,transparent)';
      host.append(c);
      return c.getContext('2d');
    });
    let video, playing=false, dead=false, generation=0, timer=0, frame=0, phase=0;
    const draw=()=>layers.forEach((layer,i)=>paint(layer,scene,phase,subtle,i));
    function stop() {
      clearTimeout(timer);cancelAnimationFrame(frame);
    }
    function tick() {
      if (dead || document.hidden || playing || !animated) return;
      phase+=2*PI/(subtle?16*14:8*24);
      draw();
      timer=setTimeout(()=>{frame=requestAnimationFrame(tick)},subtle?60:32);
    }
    function fallback(){
      if(dead)return;
      generation++;
      if(video){
        video.onerror=video.onplaying=null;
        video.pause();video.removeAttribute('src');video.load();video.remove();video=null;
      }
      playing=false;stop();tick();
    }
    function visibility(){
      const id=++generation;
      stop();
      if(document.hidden || !animated){video?.pause();return}
      if(Object.hasOwn(videos,scene) && !navigator.connection?.saveData) {
        try {
          if(!video){
            video=document.createElement('video');
            video.muted=true;video.loop=true;video.playsInline=true;
            video.style.cssText='position:absolute;inset:0;width:100%;height:100%;object-fit:fill;opacity:0';
            video.onerror=fallback;
            video.onplaying=()=>{
              if(dead||!video||document.hidden)return;
              playing=true;stop();video.style.opacity=subtle?'.65':'1';
            };
            host.append(video);
            video.src=videos[scene];
          }
          video.playbackRate=subtle?.55:1;
          video.play()?.catch(()=>{if(generation===id)fallback()});
        }catch{fallback()}
      } else tick();
    }
    draw();
    document.addEventListener('visibilitychange',visibility);
    visibility();
    return ()=>{
      dead=true;generation++;stop();
      document.removeEventListener('visibilitychange',visibility);
      if(video){
        video.onerror=video.onplaying=null;
        video.pause();video.removeAttribute('src');video.load();
      }
      host.replaceChildren();
    };
  }
  function show(host,scene,motion){
    if(!host)return;
    if(!Object.hasOwn(colors,scene))scene='classic';
    if(!['immersive','subtle'].includes(motion))motion='off';
    const accent=scene==='ekgAccent'?getComputedStyle(host).getPropertyValue('--accent').trim()||'#ffa052':'';
    if(active?.accent===accent&&active?.host===host&&active.scene===scene&&active.motion===motion&&active.reduced===media.matches)return;
    active?.dispose();
    host.setAttribute('aria-hidden','true');host.style.pointerEvents='none';
    host.replaceChildren();
    active={host,scene,motion,accent,reduced:media.matches};
    active.dispose=scene==='classic'?()=>{}:setup(host,scene,motion);
  }
  media.addEventListener?.('change',()=>{if(active)show(active.host,active.scene,active.motion)});
  return {show};
})();

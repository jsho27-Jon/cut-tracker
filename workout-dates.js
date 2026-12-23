/* The date browser never changes the rotation or the workout draft. */
window.FitDates = function({on,ymd,esc,active,editable,persist,history,rotation,finished,notify,past}){
 const bar=document.querySelector('#fit-date'),box=document.querySelector('#fit-preview'),work=document.querySelector('#v-workout');
 const enabled=()=>!!window.FITCO_EMBED&&!window.FITCO_QA&&on('workoutDates')&&on('workouts');
 const today=()=>ymd(Date.now()),parse=s=>new Date(s+'T12:00:00');
 const move=(s,n)=>{const d=parse(s);d.setDate(d.getDate()+n);return ymd(d)};
 const weekday=s=>parse(s).getDay();
 const short=s=>parse(s).toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric',year:'numeric'});
 let selected='',train='',shown='',gesture=null,run=null,tick=0;
 const time=n=>Math.floor(n/60)+':'+String(n%60).padStart(2,'0');
 const mountain=['Seated mountain','Sit tall on a stable chair with both feet flat. Rest your hands on your thighs. Relax your shoulders and breathe naturally.'];
 const turn=['Gentle twist','Cross your arms. Keep your hips still as you turn your chest a little to one side. Stay for five seconds and return. Alternate sides.'];
 const chest=['Chest opening','Draw your shoulders down and back. Open your arms at your sides and lift your chest gently. Hold for five seconds, then relax and repeat.'];
 const feet=['Ankle movement','Hold the chair. Extend one leg comfortably. Slowly point and flex that foot five times. Lower and switch sides.'];
 const neck=['Look left and right','Keep your shoulders relaxed. Slowly turn your head to one side, pause briefly, then return to center. Repeat on the other side.'];
 const cat=['Seated cat and cow','Rest your hands on your thighs. Breathe in and gently lift your chest. Breathe out and soften into a small curve through your back. Repeat slowly.'];
 const settle=['Quiet breathing','Return to neutral. Relax your hands and shoulders, feel your feet on the floor and let your breathing settle.'];
 const routines={stretch:[mountain,chest,turn,feet,neck],yoga:[mountain,cat,mountain,turn,mountain,chest,cat,turn,mountain,settle]};
 function stop(){clearInterval(tick);tick=0;run=null}
 function pause(){
  if(!run||!tick)return;
  run.ms=Math.max(0,run.end-Date.now());clearInterval(tick);tick=0;
  if(box.querySelector('#recovery'))paintTimer();
 }
 function resume(){run.end=Date.now()+run.ms;tick=setInterval(paintTimer,250);paintTimer()}
 function paintTimer(){
  const panel=box.querySelector('#recovery');
  if(!run||!panel||!on('recoveryGuide')||!enabled()){stop();return}
  const list=routines[run.kind],remaining=tick?Math.max(0,run.end-Date.now()):run.ms;
  if(!remaining){stop();panel.innerHTML='<p role="status">Recovery complete. Enjoy the rest of your day.</p><button class="btn" data-browse="end">Done</button>';return}
  const i=list.length-Math.ceil(remaining/60000);
  if(panel.dataset.step!==String(i)){
   panel.dataset.step=i;
   panel.innerHTML='<div aria-live="polite"><div class="eyebrow">Step '+(i+1)+' of '+list.length+'</div><h3>'+list[i][0]+'</h3><p>'+list[i][1]+'</p></div><p role="timer"></p><small>Move gently. Rest as needed and stop if anything hurts.</small><div class="fit-actions"><button class="btn" data-browse="toggle"></button><button class="btn" data-browse="end">End routine</button></div>';
  }
  panel.querySelector('[role=timer]').textContent=time(Math.ceil(remaining/1000)-60*(list.length-i-1))+' this step · '+time(Math.ceil(remaining/1000))+' left';
  const toggle=panel.querySelector('[data-browse=toggle]'),label=tick?'Pause':'Resume';
  if(toggle.textContent!==label)toggle.textContent=label;
 }
 function restCard(){
  return '<h2>Rest day</h2><p>Try some active recovery and get ready for your next training day.</p>'+
   (on('recoveryGuide')?'<div id="recovery"><p>Choose a seated routine. Use a sturdy chair without wheels. Take breaks whenever you need.</p><div class="fit-actions"><button class="btn" data-browse="stretch">5 min stretch</button><button class="btn" data-browse="yoga">10 min beginner yoga</button></div></div>':'');
 }
 function render(){
  const t=today(),day=selected||t,show=enabled()&&active();
  shown=t;bar.hidden=!show;box.hidden=true;work.classList.remove('browsing');
  if(!show){selected=train='';stop();return}
  const label=day===t?'Today':day===move(t,-1)?'Yesterday':day===move(t,1)?'Tomorrow':parse(day).toLocaleDateString(undefined,{weekday:'long'});
  if(bar.dataset.day!==day||bar.dataset.today!==t){
   bar.dataset.day=day;bar.dataset.today=t;
   bar.innerHTML='<button class="icon-btn" data-browse="prev" aria-label="Previous day">‹</button><div class="d"><span aria-live="polite">'+label+'<small>'+short(day)+'</small></span><input type="date" min="1900-01-01" max="9999-12-31" aria-label="Pick a date" value="'+day+'">'+(day!==t?'<button class="daytoday" data-browse="today">↩ Today</button>':'')+'</div><button class="icon-btn" data-browse="next" aria-label="Next day">›</button>';
  }
  const days=on('trainingDay')?parent.FitcoShell.schedule():null,scheduled=Array.isArray(days)&&days.length>0;
  const rest=scheduled&&!days.includes(weekday(day));
  if(day===t&&(!rest||train===t||finished())){stop();return}
  work.classList.add('browsing');box.hidden=false;
  if(run&&rest&&on('recoveryGuide'))return;
  stop();
  const saved=day<=t?history().filter(s=>s.date===day):[];
  let html='';
  if(saved.length)html=saved.map(s=>'<div class="eyebrow">Completed</div><h2>'+esc(s.name)+'</h2><details><summary>'+s.sets.length+' sets · View details</summary>'+s.sets.map(x=>'<p>'+esc(x.name)+' · '+(x.bw&&!x.w?'BW':x.w+' lb')+' × '+x.r+(x.drop?' · Drop':'')+'</p>').join('')+'</details>').join('');
  else if(rest)html=day<t?'<h2>Rest day</h2><p>No workout logged. This date falls on a rest day in your current schedule.</p>':restCard();
  else if(day<t)html='<h2>No workout logged</h2><p>No saved session for this day.</p>';
  else if(!scheduled)html='<h2>No training days selected</h2><p>Set training days in your program to preview upcoming workouts.</p>';
  else{
   // Count only planned sessions before this day. The saved rotation already reflects completed sessions.
   const first=finished()?move(t,1):t,n=Math.round((parse(day)-parse(first))/86400000);
   let offset=Math.floor(n/7)*days.length;
   for(let j=0;j<n%7;j++)if(days.includes((weekday(first)+j)%7))offset++;
   const d=rotation(offset);
   html='<div class="eyebrow">Training day · Preview</div><h2>'+esc(d.name)+'</h2><p>Based on your current rotation. Skipping or adding a workout can change this preview.</p>'+d.ex.map(e=>'<p>'+esc(e.name)+'</p>').join('');
  }
  box.innerHTML=html+(day===t?'<button class="btn pri" data-browse="train">Train today</button>':(day<t&&past?.(day,saved)||'<p class="mute">View only · Return to Today to log a workout.</p>'));
 }
 function jump(day,edit=false){
  if(!enabled()||!active()||!editable()||!/^\d{4}-\d{2}-\d{2}$/.test(day)||day<'1900-01-01'||ymd(parse(day))!==day)return;
  if(!persist()){notify('Unable to save your draft. Check device storage and try again.');return}
  const old=selected||today();stop();selected=day===today()?'':day;train=edit?today():'';
  render();window.scrollTo(0,0);
  if(day!==old&&on('dayMotion')&&document.documentElement.dataset.motion!=='off'&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
   const el=box.hidden?work:box;
   el.animate([{transform:'translateX('+(day>old?32:-32)+'px)',opacity:.55},{transform:'none',opacity:1}],{duration:230,easing:'ease-out'});
  }
 }
 bar.onchange=e=>{if(e.target.value)jump(e.target.value);e.target.value=selected||today()};
 bar.onclick=box.onclick=e=>{
  const action=e.target.closest('[data-browse]')?.dataset.browse;
  if(!action||!enabled())return;
  if(action==='toggle'&&run){tick?pause():resume();return}
  if(action==='end'){stop();render();return}
  if(['stretch','yoga'].includes(action)&&on('recoveryGuide')){
   stop();run={kind:action,ms:routines[action].length*60000};resume();return
  }
  if(action==='prev'||action==='next')jump(move(selected||today(),action==='next'?1:-1));
  if(action==='today'||action==='train')jump(today(),action==='train');
 };
 const canSwipe=target=>enabled()&&active()&&editable()&&on('swipeDays')&&!target.closest('button,input,textarea,select,a,summary,.chips,.hscroll,.ovl,#drawer,#fx,.fc-edit,[data-noswipe],[contenteditable]');
 document.addEventListener('touchstart',e=>{
  gesture=null;
  if(e.touches.length===1&&canSwipe(e.target))gesture={x:e.touches[0].clientX,y:e.touches[0].clientY,time:Date.now()};
 },{passive:true});
 document.addEventListener('touchcancel',()=>{gesture=null},{passive:true});
 document.addEventListener('touchend',e=>{
  const g=gesture;gesture=null;
  if(!g||!canSwipe(e.target)||!e.changedTouches.length)return;
  const dx=e.changedTouches[0].clientX-g.x,dy=e.changedTouches[0].clientY-g.y;
  if(Math.abs(dx)>70&&Math.abs(dx)>2*Math.abs(dy)&&Date.now()-g.time<700)jump(move(selected||today(),dx<0?1:-1));
 },{passive:true});
 document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();else if(shown!==today())render()});
 addEventListener('fitco-flags',render);
 setInterval(()=>{if(!document.hidden&&active()&&shown!==today())render()},30000);
 return {render,pause,open:()=>jump(today(),true),browsing:()=>!box.hidden};
};

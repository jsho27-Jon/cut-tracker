window.Checkins=(()=>{
  const prefs=()=>FitcoFlags.on('smartReminders')?loadJSON('ct_quiet')||{}:{};
  function silent(){
    const {quiet:q,snoozeUntil:s}=prefs();
    if(s>Date.now())return true;
    if(!q?.on)return false;
    const m=new Date().toTimeString().slice(0,5);
    return q.start<q.end?m>=q.start&&m<q.end:q.start>q.end&&(m>=q.start||m<q.end);
  }
  async function compare(){
    const rows=T('PhotoCheckins'),dates=Object.keys(rows).sort().reverse();
    if(dates.length<2)return showBanner('Add photos on two dates first.',null,true);
    const opts=dates.map(d=>'<option value="'+esc(d)+'">'+esc(FitDay(d))+'</option>').join('');
    const w=openSheet('Compare photos','<select aria-label="Pose" class="in"><option>front</option><option>side</option><option>back</option></select><div class="grid2">'+[0,1].map(i=>'<div style="min-width:0;overflow:hidden"><select class="in" aria-label="Date '+(i+1)+'">'+opts+'</select><div style="overflow:hidden"><img width="100%" alt="No photo"></div></div>').join('')+'</div><label>Zoom both<input type="range" min="1" max="3" step=".1" value="1" style="width:100%"></label>');
    const [pose,left,right]=$$('select',w);left.selectedIndex=1;let generation=0;
    function paint(){
      const n=++generation,k=pose.value;
      $$('img',w).forEach(async(img,i)=>{
        img.removeAttribute('src');img.alt='No photo';
        const r=rows[(i?right:left).value];
        try{
          const src=r[k+'Pending']?readBlob(r[k+'Pending']):r[k+'Id']?await driveImageUrl(r[k+'Id']):null;
          if(n===generation&&src)img.src=src;
        }catch{if(n===generation)img.alt='Reconnect to load';}
      });
    }
    $$('select',w).forEach(x=>x.onchange=paint);paint();
    $('input',w).oninput=e=>$$('img',w).forEach(img=>img.style.transform='scale('+e.target.value+')');
  }
  function decorate(v){
    const on=TrackerSetupFlow.module;
    const hide=sel=>$$ (sel,v).forEach(x=>x.style.setProperty('display','none','important'));
    if(!on('photos'))hide('[data-card=photos],[data-act=takePhoto]');
    if(!on('weight'))hide('[data-card]:not([data-card=photos]):not([data-card=recentTraining]),[data-act=goWeighin]');
    if(!on('nutrition'))hide('[data-card=smart],[data-card=plan]');
    if(!on('workouts'))hide('[data-card=anchors],[data-card=sessions]');
    if(!window.FITCO_EMBED)return;
    for(const h of $$('section h2',v)){
      const s=h.closest('section'),name=h.textContent.trim();
      if((!on('nutrition')&&/^(Bookings|Custom foods|Targets|Plan settings|Pending photos|Photo reader)/.test(name))||(!on('nutrition')&&!on('weight')&&/^(Phase|Plan settings)/.test(name))||(!on('weight')&&!on('photos')&&!on('nutrition')&&!on('workouts')&&name==='Reminders'))s.remove();
    }
    const card=$('[data-card=photos]',v);
    if(card&&on('photos')&&FitcoFlags.on('comparePhotos')){
      const b=document.createElement('button');b.className='btn soft sm';b.textContent='Compare dates';b.onclick=compare;card.prepend(b);
    }
    const cut=$('#cutCards',v);
    if(cut&&on('workouts')&&FitcoFlags.on('clientSummary')){
      const ses=(loadJSON('cpb-sessions')||[]).sort((a,b)=>b.ts-a.ts).slice(0,3);
      cut.insertAdjacentHTML('beforeend','<section class="card glass" data-title="Recent workouts" data-card="recentTraining"><h2>Recent workouts</h2>'+ (ses.map(x=>'<p>'+esc([x.date,x.dayName||x.name||x.day].filter(Boolean).join(' · '))+'</p>').join('')||'No completed workouts on this phone.')+'</section>');
    }
    const rem=$('[data-k=rem_skip_done]',v)?.closest('section');
    if(!rem)return;
    const p=prefs();
    function action(title,fn){const b=document.createElement('button');b.className='btn soft sm mt';b.textContent=title;b.onclick=async()=>{try{await fn()}catch(e){showBanner(e.message,null)}};rem.append(b)}
    if(FitcoFlags.on('smartReminders')){
      action('Quiet hours',()=>{
        const w=openSheet('Quiet hours','<label><input type="checkbox" '+(p.quiet?.on?'checked':'')+'> Use quiet hours</label><label>From<input type="time" class="in"></label><label>Until<input type="time" class="in"></label><button class="btn big">Save</button>');
        const [toggle,a,b]=$$('input',w);a.value=p.quiet?.start||'22:00';b.value=p.quiet?.end||'06:00';
        $('.btn.big',w).onclick=()=>{if(!a.value||!b.value)return;writeLS('ct_quiet',{...p,quiet:{on:toggle.checked,start:a.value,end:b.value}});closeSheet();render();pushSync().catch(e=>showBanner(e.message,null))};
      });
      action(p.snoozeUntil>Date.now()?'Resume reminders':'Snooze for one hour',async()=>{writeLS('ct_quiet',{...p,snoozeUntil:p.snoozeUntil>Date.now()?0:Date.now()+3600000});render();await pushSync()});
    }
    if(FitcoFlags.on('ctPush')&&pushState()==='on')action('Check delivery',async()=>{
      const sub=await pushSub();if(!sub)throw Error('Turn notifications on again.');
      const r=await pushFetch('/status',{endpoint:sub.endpoint}),a=r.lastAttempt;
      if(pushRecovery()&&expiredPush(a?.status)){
        await pushSync();
        openSheet('Reminder delivery','The old subscription expired. Reconnected. Send a test to check delivery.');
        return;
      }
      pushLabel(!r.subscribed?'Reconnect needed':a?.ok?'Last push accepted':a?'Last push failed':'Registered · delivery unverified');
      openSheet('Reminder delivery',!r.subscribed?'Reconnect notifications.':!a?'Subscribed. No recent attempts.':esc(FitDay.time(a.at)+' · '+(a.ok?'Accepted by push service':a.status?'Failed ('+a.status+')':'Could not contact the push service. Try a test again.')));
    });
  }
  return {decorate,prefs,silent};
})();

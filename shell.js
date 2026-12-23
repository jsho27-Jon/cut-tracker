/* FitCo 2.0. Keep both legacy engines in their own document and share account, permissions and navigation. */
(()=>{
'use strict';
const $=q=>document.querySelector(q),page=$('#page'),panes=$('#panes'),nav=$('nav'),dialog=$('#dialog'),status=$('#status');
const F=FitcoFlags,A=FitcoAuth,G=FitcoGuard,X=FitcoExtras,on=F.on;
const fallback=location.pathname.includes('/tfc-app/'),app=fallback?'fitness':'tracker';
const ls=localStorage,read=k=>{try{return JSON.parse(ls.getItem(k))}catch{return null}},save=(k,v)=>ls.setItem(k,JSON.stringify(v));
const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const frames={},pos={},bridge=m=>frames[m]?.contentWindow?.[m==='tracker'?'TrackerBridge':'FitnessBridge'];
let ready=false,route='',keys=[],reg,grants='',applying=false;
const combined=()=>!fallback&&on('combined');
function permits(m){return ready&&!!G.owner()?.email&&G.owner().email===F.me()?.email&&(m==='fitness'?(fallback||combined())&&on('workouts'):m==='tracker'&&!fallback&&['nutrition','weight','photos'].some(on))}
const pending=()=>['ct_queue_v1','tfc-queue'].map(k=>read(k)?.length||0);
const busy=()=>window.FitSetup?.busy()||Object.keys(frames).some(m=>bridge(m)?.busy()||frames[m].contentDocument.querySelector('#fx:not([data-info]),.fc-edit'));
const link=()=>ls.getItem('fitco-sheet-url')||read('ct_sheet_url_v1')||read('cpb-sync')?.url||'';
const date=()=>new Date().toLocaleDateString('sv-SE');
const act=(key,title,primary=false)=>`<button class="action ${primary?'primary':''}" data-go="${key}">${esc(title)}</button>`;
const head=(label,title)=>`<div class="eyebrow">${esc(label)}</div><h1>${esc(title)}</h1>`;
function modal(html){$('#content').innerHTML=html;if(!dialog.open)dialog.showModal();dialog.scrollTop=0}
$('#close').onclick=()=>dialog.close();
dialog.addEventListener('close',()=>{if(!dialog.open)$('#support-inbox')?.remove()});
/* Pop-ups rest on the tab bar, and the tabs still work while one is open (flag: oneLook). */
const tabs=new ResizeObserver(()=>document.documentElement.style.setProperty('--tabs',Math.max(0,innerHeight-$('main').getBoundingClientRect().bottom)+'px'));
tabs.observe(nav);tabs.observe($('main'));tabs.observe(document.documentElement);
document.addEventListener('click',e=>{
 if(!dialog.open||!on('oneLook')||!ready||!e.isTrusted||document.querySelector('.fx-ask')||dialog.contains(e.target)&&e.target!==dialog)return;
 const at=b=>{const r=b.getBoundingClientRect();return e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom};
 if(at(dialog))return;
 const tab=[...nav.children].find(at);e.preventDefault();e.stopPropagation();dialog.close();tab?.click();
},{capture:true});
const warn=e=>modal('<h2>Check your connection</h2><p>'+esc(e.message||e.code||e)+'</p>');
const accents={orange:['Original orange','#ffa052','#984810'],olive:['Brand olive','#c4ce69','#566410'],blue:['Ocean blue','#72baff','#135798'],emerald:['Emerald','#53d6a2','#00684c'],purple:['Purple','#c7a0ff','#6935a0'],teal:['Teal','#50d4d1','#006662'],crimson:['Crimson','#ff8399','#a12143']};
const palette=()=>on('wideAccent')?{...accents,gold:['Gold','#ffd05e','#815200'],coral:['Coral','#ff9879','#ac3e22'],indigo:['Indigo','#a9abff','#4542a4'],rose:['Rose','#ff99bb','#aa2756'],ice:['Ice blue','#a4eafa','#12637a']}:accents;
const sceneNames={pacific:'Moonlit Pacific',orbit:'Orbital Drift',lagoon:'Lagoon',glacier:'Glacier',midnight:'Midnight Ocean',classic:'Classic'};
const availableScenes=()=>{
 const scenes={...sceneNames,
 ...(on('newScenes')?{aurora:'Northern Lights',rain:'Rain on Glass',embers:'Glowing Embers'}:{}),
 ...(on('extraScenes')?{nebula:'Nebula Flight',meadow:'Windblown Meadow'}:{}),
 ...(on('ekgScenes')?{ekg:'EKG · Mint pulse',ekgGrid:'EKG · Monitor grid',ekgAccent:'EKG · Accent pulse'}:{})};
 if(on('curatedScenes')){delete scenes.ekg;delete scenes.lagoon}
 if(on('skyScene')){delete scenes.ekgGrid;scenes.sky='Daytime Sky'}
 return scenes;
};
const motionNames={off:'Off',subtle:'Subtle',immersive:'Immersive'};
const prefKey=k=>'tfc-view-'+F.me()?.email+'-'+k;
const choice=(k,opts,def)=>Object.hasOwn(opts,ls.getItem(prefKey(k)))?ls.getItem(prefKey(k)):def;
function look(){
 const scene=ready&&on('scenePicker')?choice('scene',availableScenes(),'pacific'):'classic';
 const motion=ready&&on('sceneMotion')?choice('motion',motionNames,on('stillBackground')?'off':F.isAdmin()?'immersive':'subtle'):'off';
 return {scene,motion};
}
function blackHours(){
 const pair=read('fitco-black-hours');
 return on('blackSchedule')&&Array.isArray(pair)&&pair.length===2&&pair.every(v=>/^([01]\d|2[0-3]):[0-5]\d$/.test(v))?pair:['21:00','06:00'];
}
function isBlackTime(d){
 const [start,end]=blackHours(),now=[d.getHours(),d.getMinutes()].map(n=>String(n).padStart(2,'0')).join(':');
 return start===end|| (start<end?now>=start&&now<end:now>=start||now<end);
}
const slotNow=()=>{const h=new Date().getHours();return h>=3&&h<7?0:h>=7&&h<12?1:h>=12&&h<17?2:h>=17&&h<22?3:4};
const slotLabels=['3–7 am','7 am–noon','Noon–5 pm','5–10 pm','10 pm–3 am'];
const workoutLines=['Training day','Time to train','Ready for your session?'];
function trainingWelcome(){
 if(!on('trainingWelcome')||!on('trainingDay')||!permits('fitness'))return '';
 let days=schedule();
 if(!days&&permits('tracker')&&on('nutrition')&&read('ct_meta_v1')?.lastSync){
   const raw=read('ct_db_v1')?.tables?.Settings?.training_days?.value;
   if(raw!=null)days=String(raw).split(',').filter(x=>/^[0-6]$/.test(x.trim())).map(Number);
 }
 if(!days?.includes(new Date().getDay()))return '';
 const base=ls.getItem(prefKey('welcome'))||workoutLines[0];
 if(!on('workoutRotation'))return base;
 if(read(prefKey('trainSlots'))?.[slotNow()]===false)return '';
 const options=[base,...(read(prefKey('trainLines'))||(!ls.getItem(prefKey('welcome'))?workoutLines.slice(1):[]))].filter(Boolean);
 const day=Math.floor(Date.parse(date()+'T00:00:00Z')/86400000);
 return options[Math.abs(day)%options.length];

}
function meterChoices(){
 return {water:'Liquid gauge',bar:'Bar',...(on('moreGauges')?{graph:'Rising graph',ring:'Progress ring'}:{})};
}
function meterKind(){return choice('meter',meterChoices(),'water')}
function styleSettings(){
 const host=$('#content'),night=host.querySelector('[data-pref="fitco-early"]');
 if(night&&on('blackSchedule')){
   const [a,b]=blackHours();
   night.parentNode.firstChild.textContent='Scheduled black background';
   night.parentNode.insertAdjacentHTML('afterend','<div class="night-times"><label>From<input type="time" id="blackFrom" value="'+a+'"></label><label>Until<input type="time" id="blackTo" value="'+b+'"></label><small>Local time. Matching times mean all day.</small></div>');
   const row=host.querySelector('.night-times');
   const paint=()=>{row.hidden=!night.checked};paint();night.addEventListener('change',paint);
   row.onchange=()=>{const pair=[$('#blackFrom').value,$('#blackTo').value];if(pair.every(Boolean))save('fitco-black-hours',pair)};
 }
 const greet=host.querySelector('details:has([data-welcome])');
 if(greet&&!greet.hidden&&on('trainingWelcome')&&permits('fitness')&&on('trainingDay')){
   greet.insertAdjacentHTML('afterbegin','<label class="rule">Workout days<input id="trainingWelcome" maxlength="40" placeholder="Training day" value="'+esc(ls.getItem(prefKey('welcome'))||'')+'"></label>');
   greet.prepend(greet.querySelector('summary'));
   if(on('workoutRotation')){
     const slots=read(prefKey('trainSlots'))||[],alternates=read(prefKey('trainLines'))||(!ls.getItem(prefKey('welcome'))?workoutLines.slice(1):['','']);
     const field=$('#trainingWelcome').parentElement;
     field.firstChild.textContent='Workout message 1';
     field.insertAdjacentHTML('afterend',[0,1].map(i=>'<label class="rule">Workout message '+(i+2)+'<input data-work-line="'+i+'" maxlength="40" value="'+esc(alternates[i]||'')+'"></label>').join('')+
       '<small>Rotate by date. Clear messages 2 and 3 for one greeting. Choose which regular greetings to replace on training days.</small>'+
       slotLabels.map((label,i)=>'<label class="rule">'+label+'<input type="checkbox" data-work-slot="'+i+'" '+(slots[i]!==false?'checked':'')+'></label>').join(''));
     greet.addEventListener('change',e=>{
       if(e.target.hasAttribute('data-work-slot'))save(prefKey('trainSlots'),Array.from(greet.querySelectorAll('[data-work-slot]'),x=>x.checked));
       if(e.target.hasAttribute('data-work-line'))save(prefKey('trainLines'),Array.from(greet.querySelectorAll('[data-work-line]'),x=>x.value.trim()));
     });
   }
   $('#trainingWelcome').onchange=e=>ls.setItem(prefKey('welcome'),e.target.value.trim());
 }
 if(!on('settingsHub')||!on('oneSettings'))return;
 const panel=document.createElement('div');panel.className='settings-hub';
 panel.innerHTML='<input type="search" id="prefSearch" aria-label="Search settings" placeholder="Search settings"><p hidden role="status">No matching settings.</p>';
 function group(title,path,color,rows){
   const els=rows.map(([sel,words])=>{
     const el=host.querySelector(sel);if(!el)return;
     const item=el.closest('label.rule')||el;
     if(item.hidden&&!item.classList.contains('night-times'))return;
     item.dataset.terms=(words||'')+' '+item.textContent;
     return item;
   }).filter(Boolean);
   if(!els.length)return;
   const section=document.createElement('section');
   section.innerHTML='<h3><svg aria-hidden="true" viewBox="0 0 24 24" style="background:'+color+'"><path d="'+path+'"/></svg>'+title+'</h3><div></div>';
   section.lastChild.append(...els);panel.append(section);
 }
 group('Your plan','M4 6h16v15H4z M8 3v5m8-5v5M4 11h16M8 15l3 3 5-5','#357850',[
  ['[data-go=diet]','cut mini cut maintenance lean bulk calories macros'],['[data-go=progression]','sets reps load muscle feedback'],['[data-go=fitAdmin]','training days workouts exercises schedule vibration rest timer'],['[data-go=ctAdmin]','nutrition weight food data'],['[data-go=notifications]','reminders alerts push']]);
 group('Appearance','M12 3a9 9 0 1 0 .1 18A9 9 0 0 0 12 3 M12 3v18M16 7v10M19 10v4','#4169b2',[
  ['#theme'],['#accent'],['[data-look=scene]','scene sky cloud'],['[data-look=motion]'],['[data-look=meter]','gauge water chart'],['[data-pref="fitco-early"]','night schedule hours from until'],['.night-times','night schedule black background']]);
 group('Profile and launch','M12 3a4 4 0 1 0 .1 8A4 4 0 0 0 12 3 M4 21a8 7 0 0 1 16 0','#86519d',[
   ['#first-name'],['#first'],['[data-pref="fitco-greet-splash"]','greeting splash'],['details:has([data-welcome])','greetings']]);
 if(on('settingsList')){panel.querySelector('#prefSearch').hidden=true;const [look,start]=panel.querySelectorAll('h3');look?.remove();start?.replaceChildren('Opening screen')}
 host.replaceChildren(host.querySelector('h2'),panel);
 $('#prefSearch').oninput=e=>{
   const q=e.target.value.trim().toLowerCase();let found=false;
   for(const section of panel.querySelectorAll('section')){
     let count=0;
     for(const el of section.lastChild.children){
       const ok=!q||(section.firstChild.textContent+' '+el.dataset.terms).toLowerCase().includes(q);
       el.hidden=!ok||el.classList.contains('night-times')&&!night.checked;
       if(!el.hidden)count++;
     }
     section.hidden=!count;found=found||!!count;
   }
   panel.querySelector('p').hidden=found;
 };
}
function visualPrefs(){
 const {scene,motion}=look();
 const select=(k,name,opts,v)=>'<label class="rule">'+name+'<select data-look="'+k+'">'+Object.entries(opts).map(([id,label])=>'<option value="'+id+'" '+(id===v?'selected':'')+'>'+label+'</option>').join('')+'</select></label>';
 return (on('scenePicker')?select('scene','Background',availableScenes(),scene):'')+(on('sceneMotion')?select('motion','Motion',motionNames,motion):'')+(on('liquidGauge')?select('meter','Calorie display',meterChoices(),meterKind()):'');
}
const essential=()=>on('essentialMode');
const simple=()=>essential()||on('simpleMore')&&on('oneSettings');
const hasWorkoutPrefs=()=>['restTimer','setChecks','setCounter','swiftSets'].some(on);
function applyStyle(root){
 root.toggleAttribute('data-quiet-touch',on('menuReturn'));
 root.toggleAttribute('data-scene-gauge',on('sceneGauge')&&on('scenePicker'));
 root.toggleAttribute('data-safe-controls',ready&&on('safeControls'));
 root.toggleAttribute('data-shared-layout',ready&&on('sharedLayout'));
 root.toggleAttribute('data-polish240',ready&&on('unifiedStyle'));
 root.toggleAttribute('data-essential',ready&&essential());
 const {scene,motion}=look();
 root.toggleAttribute('data-one',on('oneLook'));
 root.toggleAttribute('data-macro-space',on('macroSpacing'));
 root.dataset.scene=scene;root.dataset.motion=matchMedia('(prefers-reduced-motion: reduce)').matches?'off':motion;
 root.toggleAttribute('data-glass',ready&&on('glassUI'));


 root.toggleAttribute('data-wide-accent',on('accentPicker')&&on('wideAccent'));
 const pick=on('accentPicker')&&palette()[ls.getItem('fitco-accent')];
 root.toggleAttribute('data-space',on('controlSpacing'));
 root.toggleAttribute('data-accent',!!pick);
 if(pick){
   root.style.setProperty('--pick',pick[1]);
   root.style.setProperty('--accent',pick[root.dataset.theme==='light'?2:1]);
 }else for(const key of ['--accent','--pick'])root.style.removeProperty(key);
 if(root===document.documentElement)FitScenes.show($('#scenery'),scene,root.dataset.motion);
}
function fitTabs(){
 const root=document.documentElement,v=window.visualViewport;
 const enabled=on('stableTabs');
 root.toggleAttribute('data-stable',enabled);
 if(!enabled||!v||v.scale!==1){root.style.removeProperty('--screen');root.style.removeProperty('--offset');return}
 root.style.setProperty('--screen',Math.floor(v.height)+'px');
 root.style.setProperty('--offset',Math.round(v.offsetTop)+'px');
}
for(const type of ['resize','scroll'])window.visualViewport?.addEventListener(type,fitTabs);
window.addEventListener('pageshow',fitTabs);
document.addEventListener('focusout',()=>setTimeout(fitTabs,220));
function calorieColor(percent){
 const stops=[[0,[73,192,122]],[68,[73,192,122]],[75,[244,207,74]],[86,[244,207,74]],[90,[249,147,65]],[100,[249,147,65]]];
 if(percent>100)return '#e46067';
 for(let i=1;i<stops.length;i++){
   const [x,a]=stops[i-1],[y,b]=stops[i];
   if(percent<=y)return 'rgb('+a.map((v,n)=>Math.round(v+(b[n]-v)*Math.max(0,percent-x)/(y-x))).join(',')+')';
 }
}
const canPhase=()=>on('phaseShortcut')&&permits('tracker')&&on('nutrition')&&!essential();
function phaseSummary(day){
 if(!on('homePhase')||!day?.phaseName||!read('ct_meta_v1')?.lastSync)return '';
 return '<div class="phase-tags">'+(canPhase()?'<button data-go="diet" aria-label="'+esc(day.phaseName)+' · Change phase and targets">'+esc(day.phaseName)+' ›</button>':'<span>'+esc(day.phaseName)+'</span>')+(day.targets.maintenanceDay&&day.targets.phase!=='maintenance'?'<span>Maintenance day</span>':'')+'</div>';
}
const selectedTheme=()=>ls.getItem('fitco-theme')||(on('systemTheme')?'auto':'dark');
matchMedia('(prefers-color-scheme: light)').addEventListener?.('change',()=>{if(selectedTheme()==='auto')theme()});
function theme(){
 const t=selectedTheme(),night=on('lowLight')&&read('fitco-early')&&isBlackTime(new Date());
 const root=document.documentElement;root.toggleAttribute('data-centered',on('centerLabels'));
 root.dataset.theme=!night&&(t==='light'||t==='auto'&&matchMedia('(prefers-color-scheme: light)').matches)?'light':'dark';
 root.toggleAttribute('data-amoled',!!night||t==='amoled');
 applyStyle(root);fitTabs();
 for(const el of Object.values(frames)){
   const r=el.contentDocument.documentElement;r.dataset.theme=root.dataset.theme;applyStyle(r);
   if(root.hasAttribute('data-amoled'))r.dataset.amoled='1';else delete r.dataset.amoled;
 }
}
// Start with one neutral mark. Wait for a verified account before showing a name.
const hello=$('#hello'),root=document.documentElement;
function reveal(){
 root.classList.remove('boot');
 hello.hidden=true;
 hello.onclick=hello.onkeydown=null;
 hello.removeAttribute('role');hello.removeAttribute('tabindex');hello.removeAttribute('aria-label');
 $('#launchRetry').hidden=true;
}
function launch(firstPage){
 const greet=on('fastLaunch')&&read('fitco-greet-splash');
 const single=on('smoothLaunch'),long=on('slowWelcome');
 const motion=!matchMedia('(prefers-reduced-motion: reduce)').matches;
 if(!greet){
   // Never hold a warm launch for an animation when the user turned it off.
   firstPage.finally(reveal);
   return;
 }
 const h=new Date().getHours(),i=h>=3&&h<7?0:h>=7&&h<12?1:h>=12&&h<17?2:h>=17&&h<22?3:4;
 const line=$('#hello b');
 line.textContent=(trainingWelcome()||read('fitco-greet')?.[i]||['Early morning','Good morning','Good afternoon','Good evening','Late night'][i])+', '+(ls.getItem('fitco-name')||F.me().name||'there');
 hello.hidden=false;
 $('#launchRetry').hidden=true;
 hello.className=(single?'single ':'')+(long&&motion?'slow':'');
 hello.setAttribute('role','button');hello.tabIndex=0;
 hello.setAttribute('aria-label',line.textContent+'. Skip welcome');
 hello.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();hello.click()}};
 if(!single){
   root.classList.remove('boot');
   if(!hello.querySelector('.brand-logo'))line.insertAdjacentHTML('beforebegin','<img class="brand-logo" src="logo.png" alt="">');
   hello.onclick=reveal;
   setTimeout(reveal,long&&motion?4300:2000);
   return;
 }
 hello.querySelector('.brand-logo')?.remove();
 let skip;
 const skipped=new Promise(resolve=>{skip=resolve});
 hello.onclick=e=>{if(!e.target.closest('a'))skip(true)};
 const fade=(el,from,to,ms)=>motion&&el.animate?
   el.animate([{opacity:from},{opacity:to}],{duration:ms,easing:'ease-in-out',fill:'both'}).finished:Promise.resolve();
 // Begin the hold after the text is fully visible. Loading runs in parallel.
 const hold=fade(line,0,1,360).then(()=>new Promise(resolve=>setTimeout(()=>resolve(false),long?3000:1600)));
 Promise.all([firstPage,Promise.race([hold,skipped])]).then(async([,tapped])=>{
   if(hello.hidden)return;
   root.classList.remove('boot');
   if(!tapped)await fade(hello,1,0,360);
 }).catch(()=>{}).finally(()=>{
   reveal();
   for(const el of [hello,line])el.getAnimations?.().forEach(a=>a.cancel());
 });
}
function startScreen(message=''){
 clearPath();
 reveal();
 ready=false;nameScreen('');setSupportCount(0);theme();dialog.close();status.hidden=true;panes.replaceChildren();for(const k in frames)delete frames[k];
 $('#progressSwitch').hidden=true;panes.hidden=nav.hidden=true;page.hidden=false;
 page.innerHTML=`<div style="margin-top:10vh"><img width="72" height="72" style="border-radius:20%" src="icon-192.png?v=8a1" alt=""><br><br>${head(fallback?'The Fit Company · Training':'The Fit Company',read('fitco-invite')?'Accept your invitation':'Welcome')}</div><section class="box"><p>${esc(message||'Use the Google account linked to your Sheet. Your coach chooses which tools appear here.')}</p>${act('login','Continue with Google',true)}${read('fitco-invite')?act('cancelInvite','Close this invitation'):''}</section><small>One person per browser profile. Keep the same account for both apps.</small><p>${act('privacy','Privacy')}</p>`;
}
async function welcome(){
 const code=read('fitco-invite');if(!code||!navigator.onLine)return;
 try{
 const r=await fetch(F.worker()+'/invite?c='+encodeURIComponent(code),{signal:AbortSignal.timeout(9000)});
 const j=await r.json();
 if(ready||code!==read('fitco-invite')||!page.querySelector('h1'))return;
 if(r.ok&&j.name)page.querySelector('h1').textContent='Welcome, '+j.name;
 if(r.ok)page.querySelector('p').textContent='Use your invited Gmail address. Set up food and workouts, then install the app from Settings.';
 else if(j.error)page.querySelector('p').textContent=j.error;
 }catch{}
}
function lockScreen(){
 reveal();
 page.innerHTML=head('The Fit Company','Already open')+'<p>Close the other window with The Fit Company, then try again. Only one window can edit at a time.</p>'+act('reload','Try again');status.hidden=true;
}
async function verify(t){
 const email=await G.identity(t),o=G.owner();
 const prior=o?.email||F.me()?.email;
 if(prior&&prior!==email){A.invalidate();throw Error('This phone is set up for a different account. Sign in with the original account or use a separate browser profile.')}
 return email;
}
async function authenticate(options){
 const t=await A.signIn(options);await verify(t);return t;
}
async function connect(t){
 const email=await verify(t);
 const ids=[ls.getItem('fitco-sheet-url'),read('ct_sheet_url_v1'),read('cpb-sync')?.url,G.owner()?.id].map(G.sheet).filter(Boolean);
 if(new Set(ids).size>1)throw Error('Food and workouts point to two different Google Sheets, so uploads are paused. Do not clear this browser. Ask your coach to fix the link.');
 if(!G.owner()&&(ids.length||pending().some(Boolean)||read('cpb-sessions')?.length||Object.keys(read('ct_db_v1')?.tables?.Daily||{}).length)){
   if(!await X.ask('Is this your data?','This phone already has food or workouts on it. Continue only if they are yours. They will be linked to '+email+'.','Yes, it is mine'))throw Error('No data linked.');
 }
 const previous=F.me();
 await F.refresh(t,{app,sheet:link()});
 if(F.me()?.email!==email||F.status().error)throw Error(F.status().error||'Feature check failed. Try again.');
 if(ids.length&&!ls.getItem('fitco-sheet-url'))ls.setItem('fitco-sheet-url','https://docs.google.com/spreadsheets/d/'+ids[0]+'/edit');
 if(!G.owner())save('fitco-owner-v2',{email,id:''});
 if(ids.length)await G.check(t,ids[0]);
 if(read('fitco-invite')){save('fitco-last-invite',read('fitco-invite'));ls.removeItem('fitco-invite')}
 if(!previous||previous.email!==email)X.activity('Signed in');
}
const ownSignals=()=>on('signalSpace')&&on('progressTabs');
function progressModes(){
 const ct=permits('tracker'),fit=permits('fitness'),food=ct&&on('nutrition'),body=ct&&on('weight');
 const modes=[];
 if(ct&&(body||on('photos')))modes.push('cut');
 if(ownSignals()&&!essential()&&on('signals')&&food&&fit)modes.push('insights');
 if(!essential()&&on('progressTabs')&&(food||body||fit)){
   if(on('weeklyReview')||on('milestones')||food&&on('foodGraphs')||body&&on('bodyGraphs')||fit&&on('trainingGraphs')||food&&fit&&on('pairedGraphs'))modes.push('trends');
   if(on('personalReports'))modes.push('reports');
 }
 return modes;
}
function progressHeader(k){
 const host=$('#progressSwitch'),modes=progressModes();

 host.hidden=modes.length<2||!modes.includes(k);
 host.innerHTML=host.hidden?'':modes.map(m=>`<button data-go="${m}" aria-pressed="${m===k}">${({cut:'Check-ins',insights:'Signals',trends:'Trends',reports:'Reports'})[m]}</button>`).join('');
}
async function showAnalysis(k){
 const who=F.me()?.email,grant=signature();
 const allowed=()=>ready&&route===k&&grant===signature()&&who&&G.owner()?.email===who&&F.me()?.email===who&&read('fitco-flags-owner')===who&&progressModes().includes(k);
 page.innerHTML='<p role="status">Reading saved entries…</p>';
 await Promise.all(['tracker','fitness'].filter(permits).map(openEngine));
 if(!allowed()){if(route===k)page.textContent='Check your account and sign in again.';return}
 const ct=permits('tracker')&&bridge('tracker'),ft=permits('fitness')&&bridge('fitness');
 const log=ct&&(on('nutrition')||on('weight'))?ct.reportData():{};
 ProgressView.mount(page,{mode:k,allowed,on,today:date(),waiting:pending().some(Boolean),
   source:{...log,canFood:!!ct&&on('nutrition'),canBody:!!ct&&on('weight'),canFit:!!ft,
    sessions:ft?ft.reportData():[],programOnly:!log.start,start:log.start||(ft?ft.programStart():'')}});
}
function signature(){return JSON.stringify([F.me()?.email,on('supportInbox'),on('supportAlerts'),...['hideInstalledInstall','progressionWizard','preferredLogin','menuReturn','signalSpace','signalOutlook','workoutRotation','singleCalories','menuFlow','safeControls','sharedLayout','autonomousTraining','signalDepth','signalRecovery','signalLink','signalPreview','adaptiveTraining','phaseTrend','settingsHub','skyScene','trainingWelcome','blackSchedule','moreGauges','phaseShortcut','clearFinish','curatedScenes','newScenes','sceneGauge','tabTop','wideAccent','essentialMode','dailyPlan','quickMeals','simpleMore','swiftSets','clearSignals','unifiedStyle','combined','nutrition','workouts','photos','weight','systemTheme','macroSpacing','extraScenes','customWizard','today','thumbNav','progressTabs','personalReports','pdfReports','csvReports','weeklyReview','comparePeriods','coverageNotes','milestones','foodGraphs','trainingGraphs','bodyGraphs','pairedGraphs','goalTrend','reminders','glassUI','scenePicker','sceneMotion','liquidGauge','macroBars','shortPhase','helpWiki','workoutDates','recoveryGuide'].map(on)])}
function accessChanged(){
 if(!ready)return;
 if(!F.me()||G.owner()?.email!==F.me()?.email)return startScreen('Sign in again to continue.');
 if(signature()!==grants){
   clearPath();
   if($('#support-inbox')){dialog.close();$('#content').replaceChildren()}
   if(!supportAllowed())setSupportCount(0);
   for(const k of Object.keys(frames))if(!permits(k)){frames[k].remove();delete frames[k]}
   showHome(false);
 }
}
function openEngine(m){
 if(!permits(m))return;
 if(frames[m])return frames[m].loaded;
 const el=frames[m]=document.createElement('iframe');
 el.hidden=true;el.title=m==='tracker'?'Food and progress':'Workouts';
 el.loaded=new Promise((res,rej)=>{
   el.onload=()=>{if(!bridge(m))return rej(Error('Could not load '+m+'. Check for an update and reopen.'));theme();res(bridge(m));if(m==='fitness')notifyWorkouts()};
 });
 el.src=m+'.html'+(m==='tracker'&&/^#photo=/.test(location.hash)?location.hash:'');panes.append(el);return el.loaded;
}
const routes={
 today:['Today','M3 10L12 3L21 10V21H14V14H10V21H3Z'],
 food:['Food','M4 3V9Q7 15 10 9V3 M7 3V21 M19 21V3Q13 7 14 13H19'],
 workout:['Workout','M3 9V15 M6 6V18 M6 12H18 M18 6V18 M21 9V15'],
 cut:['Progress','M3 20H21 M5 16L10 10L14 13L21 5 M16 5H21V10'],
 history:['History','M4 5V20H20V5Z M4 10H20 M8 3V7 M16 3V7'],
 more:['More','M4 6H20 M4 12H20 M4 18H20']
};
function showHome(initial){
 ready=true;status.hidden=false;grants=signature();theme();
 if(initial&&G.owner()?.id)navigator.storage?.persist?.().catch(()=>{});   // ask the phone not to clear saved workouts when space runs low
 const ct=permits('tracker'),fit=permits('fitness');
 if(initial&&!read('fitco-start-version')&&ls.getItem('fitco-name')&&on('fastLaunch')&&read('fitco-greet')&&!ls.getItem('fitco-greet-splash'))save('fitco-greet-splash',true);
 save('fitco-start-version',APP_VERSION);
 keys=[combined()&&on('today')&&(ct||fit)&&'today',ct&&on('nutrition')&&'food',fit&&'workout',progressModes().length&&'cut',fit&&(!ct||fallback)&&'history','more'].filter(Boolean);
 nav.innerHTML=keys.map(k=>`<button data-go="${k}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${routes[k][1]}"/></svg>${routes[k][0]}</button>`).join('');
 nav.hidden=!on('thumbNav');
 paintSupport();refreshSupport(true);
 let first=keys[0];
 if(initial&&on('fastLaunch')&&keys.includes(read('fitco-start')))first=read('fitco-start');
 if(initial&&location.hash.startsWith('#photo=')&&keys.includes('food'))first='food';
 if(initial&&/^#remind=(weigh|photo|phase|workout)$/.test(location.hash))first=location.hash.split('=')[1];
 if(initial&&new URLSearchParams(location.search).get('support')==='1'){
   history.replaceState(null,'',location.pathname+location.hash);
   if(supportAllowed()){first='more';queueMicrotask(supportInbox)}
 }
 if((isNew()||unfinished())&&initial&&!location.hash)first='setup';
 const loaded=go(first);if(initial)launch(loaded);updatePill();offer();
}
/* ---- one short setup (flag: easySetup). Only for an account with no Sheet anywhere and nothing on this phone. ---- */
const isNew=()=>ready&&on('easySetup')&&!link()&&!F.me()?.linked&&!pending().some(Boolean)&&!read('cpb-sessions')?.length&&!read('ct_meta_v1')?.lastSync;
/* What the person chose in a setup that has not fully reached their Sheet. It survives closing the app and is
   removed only after Google has everything. Age, height and sex are never part of it. */
const SETUP='fitco-setup-v1';
const unfinished=()=>{const s=ready&&on('easySetup')?read(SETUP):null;return s&&s.email===F.me()?.email?s:null};
function setupLeft(){
 const s=unfinished()||{},ct=permits('tracker'),fit=permits('fitness'),food=ct&&on('nutrition'),[meals,workouts]=pending();
 return [
   ct&&{label:food?'Google Sheet and daily targets':'Google Sheet',done:!!link()&&!!read('ct_meta_v1')?.lastSync&&!read('ct_setup_pending')&&(!meals||!!s.daysSet)},
   fit&&{label:'Workout program',done:!!bridge('fitness')?.snapshot().known&&!workouts},
   fit&&s.days&&{label:'Training days',done:!!s.daysSet&&!(food&&meals)}
 ].filter(Boolean);
}
/* Safe to run again after any failure: each part is made once, then only its upload is repeated. */
async function finishSetup(answers,say){
 const ct=permits('tracker'),fit=permits('fitness'),food=ct&&on('nutrition');
 if(!navigator.onLine)throw Error('Your phone is offline.');
 if(!A.token())await A.signIn();
 const email=F.me()?.email;
 if(!email||answers.email&&answers.email!==email)throw Error('Sign in with the account you started with.');
 const o={...answers,email};save(SETUP,o);
 if(ct){
   const t=await openEngine('tracker');
   if(!link()||read('ct_setup_pending')||!read('ct_meta_v1')?.lastSync){
     say('Making your private Google Sheet');
     await t.enroll({name:o.name,mode:link()?'paste':'create',url:link(),phase:o.phase,weight:o.weight,goal:o.goal,kcal:o.kcal,protein:o.protein,fat:o.fat});
   }
 }
 if(fit){
   say('Adding your program');const f=await openEngine('fitness');
   await f.settled();
   if(!f.snapshot().known&&!pending()[1])await f.enroll({name:o.name,mode:link()?'paste':'create',url:link(),tpl:o.program});
   await f.saved();
 }
 if(fit&&o.days&&!o.daysSet&&on('trainingDay')){say('Saving your training days');await setSchedule(o.days);o.daysSet=true;save(SETUP,o)}
 if(ct&&(!await bridge('tracker').sync()||pending()[0]))throw Error('Google has not confirmed everything yet.');
 if(food&&o.daysSet&&!Array.isArray(schedule()))throw Error('Your training days are not in the Sheet yet.');
 const id=G.sheet(link()),wants=FitcoConsent.coach()&&!F.isAdmin();
 let shared=F.sharedWithCoach(id);if(wants&&!shared)shared=await F.shareWithCoach(A.token(),id)==='ok';
 ls.removeItem(SETUP);X.setupDone({shared,synced:true});
 return {share:wants&&!shared,phoneDays:!!o.daysSet&&!food};
}
async function newPerson(){
 const ct=permits('tracker'),fit=permits('fitness'),profile=on('clientProfiles')&&!F.isAdmin()?F.profile():{};
 page.innerHTML='<p role="status">Getting ready…</p>';
 const engine=fit?await openEngine('fitness'):null;if(route!=='setup')return;
 FitSetup.open(page,{
   name:ls.getItem('fitco-name')||(F.me()?.name||'').split(' ')[0],
   modules:{nutrition:ct&&on('nutrition'),weight:ct&&on('weight'),workouts:fit,days:fit&&on('trainingDay')},
   coach:profile,limits:{min:CT_CONFIG.MIN_KCAL,warn:CT_CONFIG.WARN_KCAL},
   programs:engine?engine.programs().sort((a,b)=>rank(a.key)-rank(b.key)):[],
   consent:{html:FitcoConsent.boxes('new'),read:host=>FitcoConsent.read('new',host)},
   finish:finishSetup,resume:unfinished(),left:setupLeft,here:()=>route==='setup',
   connected:()=>navigator.onLine&&!!A.token(),
   canChange:isNew,forget:()=>ls.removeItem(SETUP),
   why:e=>!navigator.onLine?'Your phone is offline.':/^Setup (is )?saved/.test(e?.message||'')?'Part of it has not reached Google yet.':e?.code==='net'||/failed to fetch|load failed|network|abort|timed? ?out|too long/i.test(e?.message||'')?'Google could not be reached.':e?.message||'Google did not answer.',
   later:()=>go(keys.includes('today')?'today':'more'),
   existing:()=>go(ct?'ctSetup':'fitSetup'),
   done(a,{share,phoneDays}={}){
     if(on('roomyHistory'))dataKept(true);
     updatePill();const food=ct&&on('nutrition');
     page.innerHTML=head('All set','You’re ready, '+a.name)+'<p>'+(phoneDays?'Your plan is saved in your own Google Sheet. Your training days are kept on this phone.':'Everything is saved in your own Google Sheet.')+'</p>'+
       (share?'<p>Sharing with your coach did not finish. You can share your Sheet in settings.</p>':'')+
       (food?act('logFood','Log your first food',true):'')+(fit?act('workout','See your first workout',!food):'')+(ct&&on('reminders')?act('notifications','Turn on reminders'):'')+act('today','Go to Today');
     page.scrollTop=0;
   }
 });
}
const rank=k=>({ul:0,fb4:1,ppl:2})[k]??3;
function signals(full=false){
 if(essential()||!on('signals')||!on('nutrition')||!permits('fitness')||!permits('tracker')||!bridge('tracker')||!bridge('fitness'))return '';
 const food=bridge('tracker').logged(),sessions=bridge('fitness').logged();
 const result=TrainingSignals.series(date(),food,sessions);
 const personal=full&&on('signalRecovery')?TrainingSignals.recovery(date(),bridge('fitness').recovery()):'';
 if(ownSignals()&&on('signalDepth')&&full){
   const own=on('signalPreview')&&F.isAdmin();
   const outlook=on('signalOutlook')&&on('signalAdvice')?TrainingSignals.outlook(date(),food,sessions,result):'';
   const real=outlook+TrainingSignals.deep(result,sessions,!outlook&&on('signalAdvice'))+personal;
   if(!own)return real;
   return real+'<details class="box" id="signal-example" '+(!result?'open':'')+'><summary>Four-week example · fictional</summary>'+TrainingSignals.example(date(),on('signalAdvice'))+'</details>';
 }
 if(!ownSignals()&&!result&&on('signalPreview')&&F.isAdmin()){
   const sample=TrainingSignals.preview(date(),food,sessions);
   if(sample)return personal?sample+personal:!full&&on('signalLink')?'<section class="sig"><h2>Signals · Preview</h2><p>One recent week repeated for illustration.</p>'+act('signalDetail','View preview')+'</section>':sample;
 }
 if(!full&&(on('signalLink')||ownSignals()))return '<section class="sig"><h2>Signals</h2><p>'+esc(TrainingSignals.summary(date(),food,sessions,result,on('signalDepth')))+'</p>'+act('signalDetail','View Signals')+'</section>';
 if(full&&on('signalDepth'))return TrainingSignals.deep(result,sessions,on('signalAdvice'))+personal;
 return TrainingSignals.html(result,full,on('signalAdvice'),on('clearSignals'))+personal;
}
function targets(day){
 if(!on('homeTargets')||!day?.targets||!read('ct_meta_v1')?.lastSync)return '';
 const t=day.targets;
 return '<div class="targets">'+[['Calories','kcal',t.kcal,t.kcalHigh],['Protein','protein',t.proteinMin,t.proteinMax],['Carbs','carbs',t.carbs],['Fat','fat',t.fat]].map(([title,key,n,max])=>{
   const goal=n==null?'—':Math.round(n).toLocaleString()+(max!=null&&max>n?'–'+Math.round(max).toLocaleString():'');
   const limit=max!=null&&max>=n?max:key==='protein'?null:n;
   const over=on('overTargets')&&limit!=null&&limit>=0&&Math.round(day.totals[key]||0)>Math.round(limit);
   const meter=key!=='kcal'&&on('macroBars')&&n>0?'<i class="macroBar" aria-hidden="true"><i style="width:'+Math.min(100,Math.max(0,100*(day.totals[key]||0)/n))+'%"></i></i>':'';
   return '<div'+(over?' class="over"':'')+'><small>'+title+(over?' ↑':'')+'</small>'+meter+'<strong>'+Math.round(day.totals[key]||0).toLocaleString()+' / '+goal+(key==='kcal'?' kcal':' g')+'</strong></div>';
 }).join('')+'</div>';
}
function schedule(){
 if(!permits('fitness'))return null;
 if(permits('tracker')&&on('nutrition'))return bridge('tracker')?.trainingDays()??null;
 return read('tfc-weekdays-'+F.me().email);
}
async function setSchedule(days){
 if(!permits('fitness')||!on('trainingDay')||!Array.isArray(days)||!days.every(n=>Number.isInteger(n)&&n>=0&&n<=6))throw Error('Check the selected days.');
 if(permits('tracker')&&on('nutrition')){
   const t=await openEngine('tracker');
   if(!read('ct_meta_v1')?.lastSync)throw Error('Connect your Google Sheet and sync before changing training days.');
   t.setTrainingDays(days);return;
 }else save('tfc-weekdays-'+F.me().email,days);
 notifyWorkouts();
}
/* Sets entered in the workout that is under way, or null. */
const underWay=train=>{const [n,all]=String(on('fewerSteps')&&train?.done||'').split('/').map(Number);return n>0&&all?n+' of '+all+' sets':null};
function trainingCard(train){
 const going=underWay(train);
 if(going)return '<section class="box" id="training"><div class="eyebrow">Training</div><h2>'+esc(train.title||train.next||'Workout')+'</h2><p>'+esc(going)+'</p><div class="pair">'+act('workout','Continue workout · '+going,true)+act('history','History')+'</div></section>';
 const last=on('lastDone')&&train?.last,done=last&&last.date===date();
 const days=on('trainingDay')?schedule():null,rest=Array.isArray(days)&&days.length>0&&!days.includes(new Date().getDay());
 const next=train?.next||train?.title||'Workouts';
 const title=done?last.name:rest?'Rest day':next;
 const line=done?'✓ Completed today · '+last.count+' sets':rest?'Next workout · '+next:train?.done?train.done+' sets entered':'Open your program to see the next set.';
 return '<section class="box" id="training"><div class="eyebrow">Training</div><h2>'+esc(title)+'</h2><p>'+esc(line)+'</p>'+
   (last?'<small>Last done · '+esc(last.name)+' · '+esc(done?'Today':FitDay(last.date))+'</small>':'')+
   '<div class="pair">'+act(done||rest?'nextWorkout':'workout',done||rest?'Show next workout':'Open workout',!(on('quietNext')&&(done||rest)))+act('history','History')+'</div></section>';
}
// Only presentation preferences are stored here. Module grants always win.
const canArrange=()=>!essential()&&ready&&on('todayLayout')&&keys.includes('today');
const layoutKey=()=>'fitco-layout-v1-'+F.me().email;
function cardNames(){
 const ct=permits('tracker'),fit=permits('fitness'),names={};
 if(ct&&on('nutrition'))names.nutrition='Nutrition';
 if(fit)names.training='Training';
 if(ct&&(on('weight')||on('photos')))names.progress='Progress';
 if(ct&&fit&&on('nutrition')&&on('signals'))names.signals='Signals';
 return names;
}
function layoutItems(names,stored){
 const known=Object.keys(names);
 const rows=Array.isArray(stored)?stored:[];
 const items=new Map();
 for(const row of rows){
   if(!row||!known.includes(row.key)||items.has(row.key))continue;
   items.set(row.key,['hidden','fold'].includes(row.mode)?row.mode:'show');
 }
 for(const key of known)if(!items.has(key))items.set(key,'show');
 return [...items].map(([key,mode])=>({key,mode}));
}
function editToday(){
 if(!canArrange())return;
 const names=cardNames(),owner=layoutKey();
 let items=layoutItems(names,read(owner));
 modal('<h2>Customize Today</h2><p>Move cards with the arrows. Choose what you want to see on this device. Setup and sync alerts stay visible.</p><ol id="today-layout"></ol><small role="status" id="arrange-msg"></small><div class="pair"><button id="reset-layout">Reset layout</button><button id="save-layout" class="primary">Save layout</button></div>');
 const list=$('#today-layout'),message=$('#arrange-msg');
 function draw(){
   list.innerHTML=items.map(({key,mode},i)=>'<li data-card-key="'+key+'"><label for="mode-'+key+'">'+names[key]+'</label>'+
    '<select id="mode-'+key+'">'+[['show','Show'],['fold','Collapsed'],['hidden','Hide']].map(([v,l])=>'<option value="'+v+'"'+(mode===v?' selected':'')+'>'+l+'</option>').join('')+'</select>'+
    '<button aria-label="Move '+names[key]+' up" data-shift="-1" '+(i===0?'disabled':'')+'>↑</button>'+
    '<button aria-label="Move '+names[key]+' down" data-shift="1" '+(i===items.length-1?'disabled':'')+'>↓</button></li>').join('');
 }
 draw();
 list.onchange=e=>{const key=e.target.closest('li').dataset.cardKey;items.find(i=>i.key===key).mode=e.target.value};
 list.onclick=e=>{
   const btn=e.target.closest('[data-shift]');if(!btn)return;
   const i=items.findIndex(o=>o.key===btn.closest('li').dataset.cardKey),j=i+Number(btn.dataset.shift);
   if(!items[j])return;
   [items[i],items[j]]=[items[j],items[i]];draw();
   const row=list.children[j];
   (row.querySelector('[data-shift="'+btn.dataset.shift+'"]:enabled')||row.querySelector('select')).focus();
   message.textContent=names[items[j].key]+' moved to position '+(j+1)+'.';
 };
 $('#reset-layout').onclick=()=>{items=layoutItems(names,null);draw();message.textContent='Default layout selected. Save to apply.'};
 $('#save-layout').onclick=()=>{
   if(!canArrange()||owner!==layoutKey())return dialog.close();
   try{save(owner,items)}catch{message.textContent='Could not save the layout. Check device storage.';return}
   go('today');
 };
}
function todayCards(cards){
 if(!canArrange())return Object.values(cards).join('');
 const names=cardNames(),items=layoutItems(names,read(layoutKey()));
 const body=items.map(({key,mode})=>{
   if(!cards[key]||mode==='hidden')return '';
   if(mode==='fold')return '<button class="today-fold" data-today-card="'+key+'" aria-expanded="false">'+names[key]+'<span aria-hidden="true">＋</span></button>';
   return '<div data-today-card="'+key+'">'+cards[key]+'</div>';
 }).join('');
 return body||act('layout','Choose cards for Today');
}
page.addEventListener('click',e=>{
 const button=e.target.closest('.today-fold');if(!button||!canArrange()||route!=='today')return;
 const key=button.dataset.todayCard,items=layoutItems(cardNames(),read(layoutKey()));
 const row=items.find(i=>i.key===key);if(!row)return;
 row.mode='show';
 try{save(layoutKey(),items)}catch{return announce('Storage full')}
 const y=page.scrollTop;today();page.scrollTop=y;
 const opened=page.querySelector('[data-today-card="'+key+'"]');
 if(opened){opened.tabIndex=-1;opened.focus({preventScroll:true})}
});
// Draw from the unbounded daily total. A progress element's .value stops at max.
function gauge242(kind,kcal,target){
 const logged=Number.isFinite(+kcal)?Math.max(0,+kcal):0;
 const max=Number.isFinite(+target)?Math.max(0,+target):0;
 const fmt=v=>Math.round(v).toLocaleString();
 const remaining=Math.round(max)-Math.round(logged);
 const over=remaining<0&&max>0;
 const summary='<div class="cal-summary'+(over?' cal-over':'')+'">'+(max?
  '<strong>'+fmt(Math.abs(remaining))+' kcal</strong><br>'+(over?'over':'remaining')+'<br>of '+fmt(max)+' kcal':'No target')+'</div>';
 const label='<b>'+fmt(logged)+'</b> kcal logged';
 if(kind==='ring'){
   const pct=max?Math.min(100,100*logged/max):0;
   return '<div class="cal-ring'+(over?' cal-over':'')+'"><svg viewBox="0 0 110 110" aria-hidden="true"><circle cx="55" cy="55" r="49" stroke="currentColor" opacity=".18"/>'+
     (pct?'<circle cx="55" cy="55" r="49" stroke="currentColor" pathLength="100" stroke-dasharray="'+pct+' 100" transform="rotate(-90 55 55)" stroke-linecap="round"/>':'')+
     '</svg><div>'+label+'</div></div>'+summary;
 }
 // X is the sequence logged, not the time of consumption. Never fabricate a time series.
 const day=date();
 const entries=(bridge('tracker')?.logged?.()||[]).filter(e=>e.day===day&&Number.isFinite(+e.kcal)&&+e.kcal>0)
   .sort((a,b)=>String(a.createdAt||'').localeCompare(String(b.createdAt||'')));
 const total=entries.reduce((n,e)=>n+Number(e.kcal),0);
 const values=Math.round(total)===Math.round(logged)?entries.map(e=>Number(e.kcal)):[];
 const scale=Math.max(total,max,logged,1);
 const y=n=>(59-52*n/scale).toFixed(2);
 let sum=0,path='M5 59';
 values.forEach((v,i)=>{sum+=v;path+=' L'+(5+130*(i+1)/values.length).toFixed(2)+' '+y(sum)});
 const chart=values.length?'<svg viewBox="0 0 140 67" role="img" aria-label="Cumulative calories in order logged, '+values.length+' entries. Dashed line is the target.">'+
   '<path d="'+path+' V59 Z" opacity=".16" fill="currentColor"/>'+
   '<path d="M5 '+y(max)+' H135" stroke="var(--text)" stroke-opacity=".65" stroke-dasharray="3 4"/>'+
   '<path d="'+path+'" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/>'+
   '<circle cx="135" cy="'+y(sum)+'" r="4" fill="currentColor"/></svg><small>By entry · – – goal</small>':
   '<small>'+(logged?'No entry detail':'Log food to start')+'</small>';
 return '<div class="cal-rise'+(over?' cal-over':'')+'"><div>'+label+'</div>'+chart+'</div>'+summary;
}

function surface(){
 return ['#75e2ef80','#209fae'].map((color,n)=>'<svg aria-hidden="true" viewBox="0 0 200 18" preserveAspectRatio="none"><path fill="'+color+'" d="M0 9 q25 -9 50 0 t50 0 t50 0 t50 0 V25 H0Z"/><path fill="none" stroke="'+(n?'#b2ffffb5':'#8fffff60')+'" stroke-width=".9" d="M0 9 q25 -9 50 0 t50 0 t50 0 t50 0"/></svg>').join('')
}

function dailyPlan(day,train){
 if(!on('dailyPlan'))return '';
 const rows=[],d=date(),ct=permits('tracker')&&bridge('tracker');
 const task=(key,label,done)=>rows.push({key,label,done});
 if(ct&&(read('ct_meta_v1')?.lastSync||pending()[0])){
   const status=ct.planStatus();
   if(on('weight')&&status.weigh!=null)task('weigh','Weigh in',status.weigh);
   if(on('nutrition')&&day?.day===d)task(on('quickFood')?'logFood':'food','Log your first food',status.food);
   if(on('photos')&&status.photo!=null)task('photo','Progress photos',status.photo);
 }
 if(permits('fitness')&&train?.known&&!train.loading&&on('trainingDay')){
   const done=train.last?.date===d,days=schedule(),going=underWay(train);
   if(going)task('workout','Continue workout · '+going,false);
   else if((done&&on('lastDone'))||(!done&&days?.includes(new Date().getDay())))task('workout',done?train.last.name:train.next||'Workout',done);
 }
 if(!rows.length)return '';
 const n=rows.filter(r=>r.done).length;
 return '<section id="day-plan" class="box" aria-label="Today’s plan"><div class="plan-top"><h2>Today’s plan</h2><strong>'+n+' of '+rows.length+' done</strong></div>'+
 rows.map(r=>r.done?'<div class="plan-step done" data-done="'+r.key+'"><span aria-label="Complete">✓</span>'+esc(r.label)+'</div>':
 '<button class="plan-step" data-go="'+r.key+'"><span aria-hidden="true">○</span>'+esc(r.label)+'<b aria-hidden="true">›</b></button>').join('')+'</section>';
}
/* Changes that are still here after 20 seconds, or that cannot go anywhere right now. */
let waitingFrom=0;
function stuck(){
 if(!pending().some(Boolean)){waitingFrom=0;return false}
 waitingFrom||=Date.now();
 return !on('fewerSteps')||!A.token()||!navigator.onLine||Date.now()-waitingFrom>20000;
}
/* Weigh in without leaving Today. Waist, body fat and past weigh-ins stay on Progress. */
function weighHere(){
 const d=date(),at=s=>read('ct_db_v1')?.tables?.Daily?.[s]?.weight||'';
 modal('<h2>Weigh in</h2><form id="weigh-here"><label for="w-lb">Weight (lb)</label><input id="w-lb" inputmode="decimal" autocomplete="off" value="'+esc(at(d))+'"><label for="w-day">Date</label><input id="w-day" type="date" max="'+d+'" value="'+d+'"><p id="w-msg" role="alert"></p><button class="action primary">Save</button></form>'+act('weighFull','Add waist or body fat'));
 const lb=$('#w-lb'),day=$('#w-day');lb.focus();lb.select();
 day.onchange=()=>{lb.value=at(day.value)};
 $('#weigh-here').oninput=()=>{$('#w-msg').textContent=''};
 $('#weigh-here').onsubmit=async e=>{
   e.preventDefault();
   const save=e.submitter||$('#weigh-here button');save.disabled=true;
   try{
     const b=await openEngine('tracker');
     if(!permits('tracker'))throw Error('Weigh-ins are paused.');
     b.saveWeight(day.value,lb.value);announce('Weigh-in saved');dialog.close();if(route==='today')today();
   }catch(err){if($('#w-msg'))$('#w-msg').textContent=err.message;save.disabled=false;lb.focus()}
 };
}
/* One orange button on Today: signing in when something waits, then a workout under way, then food. */
function leadAction(){
 if(!on('oneLook'))return;
 const all=[...page.querySelectorAll('.action.primary')],first=q=>all.find(b=>b.matches(q)),lead=first('[data-go=login]')||(underWay(bridge('fitness')?.snapshot())&&first('#training .action'))||all[0];
 for(const b of all)if(b!==lead)b.classList.remove('primary');
}
let lastWater;
function today(){
 let water;
 const cards={};
 const ct=permits('tracker'),fit=permits('fitness'),day=bridge('tracker')?.snapshot().day,train=bridge('fitness')?.snapshot();
 const name=ls.getItem('fitco-name')||F.me().name?.split(' ')[0]||'';
 let h=head(new Date().toLocaleDateString(undefined,{weekday:'long',month:'short',day:'numeric'}),trainingWelcome()?trainingWelcome().replace(/([?!.]*)$/,(name?', '+name:'')+'$1'):(name?'Hi, '+name:'Today'));
 if(unfinished()){
   h+='<section class="box"><h2>Finish setting up</h2><p>Part of your setup has not reached your Google Sheet yet. Your answers are safe on this phone.</p>'+act('setup','Finish setup',true)+'</section>';
 }else if(isNew()){
   h+='<section class="box"><h2>Set up The Fit Company</h2><p>A few questions, then your targets and first workout are ready.</p>'+act('setup','Get started',true)+'</section>';
 }else if(ct&&!read('ct_meta_v1')?.lastSync||fit&&!train?.known&&!train?.loading){
   h+='<section class="box"><h2>Get connected</h2><p>Use the same Sheet for food and training. Set up once or reconnect existing data.</p>'+(ct&&!read('ct_meta_v1')?.lastSync?act('ctSetup','Set up food and progress',true):'')+(fit&&!train?.known?act('fitSetup','Set up workouts'):'')+'</section>';
 }
 if(ct&&on('nutrition')){
   const k=day?.totals?.kcal||0,p=day?.totals?.protein||0,left=day?.remaining?.kcal;
   const target=left==null||!read('ct_meta_v1')?.lastSync?0:Math.max(k+left,day?.targets?.kcalHigh||0);
   const remaining=target-k;

   cards.nutrition=`<section class="box hero"><div class="eyebrow">Nutrition</div>${phaseSummary(day)}<b>${Math.round(k).toLocaleString()}</b> kcal logged ${target>0?`<progress aria-label="Calories logged" ${on('calorieColors')?`class="calorie-meter" style="--fill:${calorieColor(k/target*100)}"`:''} max="${+target}" value="${Math.max(0,k)}"></progress>`:''}<small>${Math.round(p)} g protein ${target>0?' · '+Math.round(Math.abs(remaining))+' kcal '+(remaining<0?'over':'left'):''}</small>${targets(day)}${act(on('quickFood')?'logFood':'food','Log food',on('oneLook'))}</section>`;
 }
 if(ct&&cards.nutrition&&on('liquidGauge')&&meterKind()!=='bar'){
   const box=document.createElement('div');box.innerHTML=cards.nutrition;
   const meter=box.querySelector('progress');
   if(meter){
     const logged=+meter.getAttribute('value'),left=meter.max-logged,percent=meter.position*100;
     const gauge=document.createElement('div');gauge.className='waterline';
     const fluid=on('fluidWater')&&meterKind()==='water';
     if(fluid)water={key:prefKey('meter')+new Date().toDateString(),percent};
     gauge.innerHTML=meterKind()!=='water'?gauge242(meterKind(),logged,meter.max):`<div class="bubble${fluid?' fluid':''}" style="--level:${percent}%"><i>${fluid&&percent>0&&percent<100?surface():''}</i><b>${Math.round(logged).toLocaleString()}</b>kcal logged</div><div><strong>${Math.round(Math.abs(left)).toLocaleString()} kcal</strong><br>${left<0?'over':'remaining'}<br>of ${Math.round(meter.max).toLocaleString()} kcal</div>`;
     const old=box.querySelector('.hero>b');old.nextSibling.remove();old.replaceWith(gauge);
     meter.hidden=true;
     if(on('singleCalories')&&meter.max>0)box.querySelector('.targets>div:first-child')?.remove();
     if(box.querySelector('.targets'))meter.nextElementSibling.hidden=true;
     cards.nutrition=box.innerHTML;
   }
 }
 if(fit&&(train?.known||pending()[1]))cards.training=trainingCard(train);
 if(ct&&(on('weight')||on('photos'))){
   const w=read('ct_db_v1')?.tables?.Daily?.[date()]?.weight;
   cards.progress='<section class="box"><div class="eyebrow">Progress</div><div class="pair">'+(on('weight')?act('weigh',w?'Weight · '+w+' lb':'Weigh in'):'')+(on('photos')?act('photo','Take photos'):'')+'</div></section>';
 }
 if(on('smartReminders')&&read('fitco-dismiss')!==date()&&stuck()&&!frames.tracker?.contentWindow.Checkins?.silent())h+='<div class="box">Changes are waiting on this phone.'+(A.token()?act('sync','Review sync'):act('login','Sign in to upload',true))+act('dismiss','Dismiss for today')+'</div>';
 cards.signals=signals(!progressModes().some(k=>k==='cut'||k==='insights'));
 // Preserve an expanded Signals graph when background refresh replaces the page.
 const expanded=page.querySelector('.sig details[open]')!=null;
 page.innerHTML=h+dailyPlan(day,train)+todayCards(cards);
 leadAction();
 if(expanded)page.querySelector('.sig details')?.setAttribute('open','');
 if(water && lastWater?.key===water.key && document.documentElement.dataset.motion!=='off' &&
    !matchMedia('(prefers-reduced-motion:reduce)').matches){
   const now=performance.now();
   // Today can render twice as the embedded modules finish loading.
   if(lastWater.percent!==water.percent){water.from=lastWater.percent;water.start=now}
   else if(now-lastWater.start<850)water=lastWater;
   if(now-water.start<850)page.querySelector('.bubble.fluid i')?.animate?.(
     [{height:water.from+'%'},{height:water.percent+'%'}],{duration:850,delay:water.start-now,easing:'ease-in-out'});
 }
 lastWater=water;
}

// Keep only the count in memory. Reports never enter browser storage.
let supportCount=0,supportRevision=0,supportLast=0;
function supportAllowed(){
 const email=F.me()?.email;
 return ready&&F.isAdmin()&&!on('pauseEnhancements')&&on('supportInbox')&&G.owner()?.email===email&&read('fitco-flags-owner')===email;
}
function paintSupport(){
 for(const host of [nav.querySelector('[data-go=more]'),page.querySelector('[data-go=support]'),page.querySelector('[data-go=support]')?.closest('details')?.querySelector('summary')]){
   if(!host)continue;
   host.querySelector('.support-count')?.remove();
   if(!supportAllowed()||!supportCount)continue;
   const badge=document.createElement('span');
   badge.className='support-count';badge.textContent=supportCount>99?'99+':String(supportCount);
   badge.setAttribute('aria-label',supportCount+' unresolved reports');host.append(badge);
 }
}
function setSupportCount(n){
 supportRevision++;supportLast=Date.now();supportCount=Math.max(0,Number(n)||0);paintSupport();
}
async function refreshSupport(force=false){
 if(!supportAllowed()||!navigator.onLine||!A.token()||document.hidden||!force&&Date.now()-supportLast<300000)return;
 const revision=++supportRevision,who=F.me().email;
 supportLast=Date.now();
 try{
   const result=await X.supportCount();
   if(revision===supportRevision&&supportAllowed()&&who===F.me().email)setSupportCount(result.unresolved);
 }catch{/* Keep the previous count until the inbox can reconnect. */}
}
function supportInbox(){
 if(!supportAllowed())return;
 modal('<h2>Support inbox</h2><div id="support-inbox"></div>');
 const host=$('#support-inbox'),who=F.me().email;
 const current=()=>dialog.open&&host.isConnected&&supportAllowed()&&F.me().email===who;
 X.renderSupport(host,current,setSupportCount);
}
document.addEventListener('visibilitychange',()=>refreshSupport());
window.addEventListener('online',()=>refreshSupport(true));
function simpleMenu(groups,ct,fit){
 const basic=essential(),coach=groups[3],support=groups[4][1];
 const plan=[keys.includes('today')&&['today','Today’s plan'],ct&&on('nutrition')&&['food','Food and targets'],
   fit&&['workout','Today’s workout'],fit&&!basic&&['program','Program and exercise library'],
   fit&&!keys.includes('history')&&['history','Workout history'],progressModes().length&&['cut','Progress']];
 const help=[on('helpWiki')&&['wiki','Help Center'],['report','Report a problem'],['sync','Sync and connection'],
   ...groups.slice(1,3).filter(Boolean).flatMap(g=>g[1].filter(([k])=>/Help|New|Tour/.test(k))),
   ['refresh','Refresh access'],['updates','Check for updates']];
 const settings=[['prefs','App settings'],canArrange()&&['layout','Customize Today'],
   ct&&!basic&&['ctAdmin','Nutrition and progress settings'],fit&&(!basic||hasWorkoutPrefs())&&['fitAdmin',basic?'Workout preferences':'Program, training days and timer'],
   ['install','Install on this device']];
 const profile=[['profile','Profile and sign-in'],basic&&['install','Install on this device'],basic&&hasWorkoutPrefs()&&fit&&!on('oneSettings')&&['fitAdmin','Workout preferences'],ct&&['ctSetup','Connect food and progress'],fit&&['fitSetup','Connect workouts'],...support.slice(1)];
 return [['My profile',profile],plan.some(Boolean)&&['My plan',plan],...(!basic?[['Account settings',settings]]:[]),
   ['Help & support',help],coach].filter(Boolean);
}
function profile(){
 if(on('settingsList'))return modal('<h2>Your profile</h2><label class="rule">First name<input id="first-name" maxlength="30" autocomplete="given-name" value="'+esc(ls.getItem('fitco-name'))+'"></label><p>Signed in as <b>'+esc(F.me().email)+'</b></p><p>Your food, weight and workouts are saved in a private Google Sheet in this account.</p>'+act('sync','Account and sync'));
 modal('<h2>My profile</h2><p>'+esc(F.me().name||'')+'</p><p>'+esc(F.me().email)+'</p><p>'+(essential()?'Essential':'Advanced')+' mode</p>'+act('sync','Account and sync')+act('prefs','Edit display settings'));
}
const menuGroups={
 'Notifications':['#ac4249','M5 10a7 7 0 0 1 14 0v4l2 3H3l2-3zM9 20q3 3 6 0'],
 'My plan':['#357850','M4 6h16v15H4z M8 3v5m8-5v5M4 11h16M8 15l3 3 5-5'],
 'My profile':['#86519d','M12 3a4 4 0 1 0 .1 8A4 4 0 0 0 12 3 M4 21a8 7 0 0 1 16 0'],
 'Help & support':['#4169b2','M12 3a9 9 0 1 0 .1 18A9 9 0 0 0 12 3 M9 10a3 3 0 1 1 4 2.8L12 14M12 17h.1'],
 'Coach tools':['#ae581d','M3 20h18M5 16v-4m7 4V4m7 12V8'],
 'Account settings':['#52627c','M4 6h4m4 0h8M4 12h10m4 0h2M4 18h4m4 0h8M8 4h4v4H8zM14 10h4v4h-4zM8 16h4v4H8z']
};
function menuIcon(title){
 const [color,path]=menuGroups[title]||menuGroups['Account settings'];
 return '<svg aria-hidden="true" viewBox="0 0 24 24" style="background:'+color+'"><path d="'+path+'"/></svg>';
}
const trainingMenuAllowed=()=>on('sharedLayout')&&permits('fitness')&&!essential()&&on('adaptiveTraining');
function trainingMenu(){
 if(!trainingMenuAllowed())return go('more');
 modal('<h2>Training program</h2><div class="settings-hub"><section><h3>'+menuIcon('My plan')+'My plan</h3><div>'+
  act('progression','Progression')+act('program','Program and exercise library')+act('fitAdmin','Training days and workout settings')+'</div></section></div>');
}
// The three settings people look for most, one tap from More.
function quickSettings(ct,fit){
 if(!on('quickSettings'))return '';
 const list=[fit&&on('trainingDay')&&['program','Training days'],canPhase()&&['diet','Daily targets'],ct&&on('reminders')?['notifications','Reminders']:onlyWorkoutAlerts()&&['workoutAlerts','Reminders']].filter(Boolean);
 return list.length?'<div class="quick-set" role="group" aria-label="Quick settings">'+list.map(([k,t])=>'<button data-go="'+k+'">'+t+'</button>').join('')+'</div>':'';
}
/* ---- settings page (flag: settingsList). Each setting has one row. Rows with hint:1 only show up in search. ---- */
const installedHere=()=>window.matchMedia?.('(display-mode: standalone)')?.matches||navigator.standalone===true;
function settingsSections(){
 const ct=permits('tracker'),fit=permits('fitness'),basic=essential(),food=ct&&on('nutrition');
 return [
  {title:'Your plan',rows:[
    fit&&on('trainingDay')&&!basic&&{id:'days',go:on('oneLook')?'days':'program',icon:'calendar',label:'Training days',words:'schedule weekdays rest week'},
    canPhase()&&{go:'diet',icon:'target',label:'Daily targets',words:'phase diet cut mini minicut maintenance lean bulk macros calories protein carbs fat goal'},
    fit&&!basic&&{id:'program',go:'program',icon:'barbell',label:'Program and exercises',words:'workouts library swap template block'},
    fit&&!basic&&on('adaptiveTraining')&&{go:'progression',icon:'rise',label:'Progression',words:'adaptive automatic assisted volume specialization sets feedback weight reps'},
    ct&&on('reminders')?{go:'notifications',icon:'bell',label:'Reminders',words:'notifications push alerts time weigh-in photo missed quiet hours snooze'}:onlyWorkoutAlerts()&&{go:'workoutAlerts',icon:'bell',label:'Reminders',words:'notifications push alerts time missed'}]},
  {title:'App',rows:[
    {go:'prefs',icon:'half',label:'Appearance',words:'theme dark light color accent background motion gauge calorie display greeting welcome start screen black night'},
    canArrange()&&{go:'layout',icon:'cards',label:'Customize Today',words:'cards order home screen arrange'},
    ct&&!basic&&{go:'ctAdmin',icon:'fork',label:'Food settings',words:'nutrition progress photo reading custom foods bookings maintenance days data export'},
    fit&&(!basic||hasWorkoutPrefs())&&{go:'fitAdmin',icon:'sliders',label:basic?'Workout preferences':'Workout settings',words:'timer rest checks vibration counter block target preferences'},
    !(on('hideInstalledInstall')&&installedHere())&&{go:'install',icon:'phone',label:'Install the app',words:'home screen add download'}]},
  {title:'Your data',rows:[
    {go:'sync',icon:'cloud',label:'Sync',words:'sign in upload waiting offline storage diagnostics connection account'},
    (ct||fit)&&{id:'sheet',go:ct?'ctSetup':'fitSetup',icon:'sheet',label:'Google Sheet',words:'connect link share coach reconnect set up drive'},
    fit&&{go:'history',icon:'clock',label:'Workout history',words:'past fix delete missed log'},
    {go:'privacy',icon:'shield',label:'Privacy',words:'policy delete data age'},
    ct&&fit&&{go:'fitSetup',icon:'sheet',label:'Connect workouts',words:'google sheet reconnect set up',hint:1},
    {go:'retry',icon:'cloud',label:'Sync now',words:'upload refresh',hint:1},{go:'refresh',icon:'update',label:'Refresh access',words:'coach enabled modules permission',hint:1}]},
  {title:'Help',rows:[
    on('helpWiki')&&{go:'wiki',icon:'help',label:'Help Center',words:'guide how to tour what is new questions'},
    {go:'report',icon:'flag',label:'Report a problem',words:'bug support contact feedback broken'},
    {go:'updates',icon:'update',label:'Check for updates',words:'version new release'},
    ...[ct&&['ctNew','What’s new in food and progress'],fit&&['fitNew','What’s new in workouts'],ct&&['ctTour','Food and progress tour'],fit&&['fitTour','Workout tour'],ct&&['ctHelp','Food and progress help'],fit&&['fitHelp','Workout help']].filter(Boolean).map(([go,label])=>({go,label,icon:'help',hint:!/Help/.test(go)||on('helpWiki')?1:0}))]},
  F.isAdmin()&&{title:'Coach tools',rows:[
    {go:'invite',icon:'invite',label:'Invite a client',words:'new friend person link'},{go:'people',icon:'people',label:'People & features',words:'and clients access flags switches permissions'},
    supportAllowed()&&{go:'support',icon:'inbox',label:'Support inbox',words:'reports problems'},{go:'logs',icon:'list',label:'Activity log',words:'invites errors history'},
    ct&&{go:'ctChecks',icon:'check',label:'Check food and progress',words:'run tests qa tracker'},fit&&{go:'fitChecks',icon:'check',label:'Check workouts',words:'run tests qa fitness'}]},
  {title:'',rows:[{go:'logout',icon:'out',label:'Sign out',tone:'danger',words:'log out account'},on('safeLeave')&&{go:'leave',icon:'leave',label:'Leave The Fit Company',tone:'danger',words:'delete remove account'}]}
 ].filter(Boolean).map(s=>({...s,rows:s.rows.filter(Boolean)})).filter(s=>s.rows.length);
}
/* What each setting is right now. Anything unknown stays blank instead of guessing. */
function settingsValues(){
 const t=bridge('tracker'),f=bridge('fitness'),v={},short=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'],known=!!read('ct_meta_v1')?.lastSync;
 const days=on('trainingDay')&&(!on('nutrition')||known)?schedule():null;
 if(Array.isArray(days))v.days=!days.length?'Not set':days.length===7?'Every day':days.length>4?days.length+' days a week':[1,2,3,4,5,6,0].filter(d=>days.includes(d)).map(d=>short[d]).join(', ');
 const day=known?t?.snapshot().day:null;if(+day?.targets?.kcal)v.diet=(day.phaseName?day.phaseName+' · ':'')+Math.round(day.targets.kcal).toLocaleString()+' kcal';
 const s=f?.snapshot();if(s?.known)v.program=s.program||'';
 const r=t?.reminders?.();if(r)v.notifications=r.phone&&r.on?r.on+' on':'Off';
 v.prefs={dark:'Dark',light:'Light',auto:'System',amoled:'Black'}[selectedTheme()]||'';
 const n=pending().reduce((a,b)=>a+b),err=F.status().error||[t,f].some(b=>b?.snapshot()?.error);
 v.sync=!navigator.onLine?(n?'Offline · '+n+' waiting':'Offline'):!A.token()?'Sign in':n?n+' waiting':err?'Check sync':'Up to date';
 v.sheet=link()?'Connected':'Not connected';
 return v;
}
function settingsPage(){
 const ct=permits('tracker'),fit=permits('fitness');
 page.innerHTML=FitSettings.html({name:ls.getItem('fitco-name')||F.me().name,email:F.me().email,version:APP_VERSION.split('+')[0],search:on('findSettings'),sections:settingsSections(),
   notice:(!ct&&!fit?'<p>Ask your coach to turn on your features, then refresh access.</p>'+act('refresh','Refresh access',true):'')+(!combined()&&on('workouts')&&!fallback?'<a href="../tfc-app/">Open workouts</a>':fallback?'<a href="../cut-tracker/">Open food and progress</a>':'')});
 FitSettings.wire(page);paintSettings();paintSupport();refreshSupport();
 Promise.all(['tracker','fitness'].filter(permits).map(openEngine)).then(paintSettings).catch(()=>{});
}
const paintSettings=()=>{if(route==='more'&&page.querySelector('.st-group'))FitSettings.values(page,settingsValues())};
dialog.addEventListener('close',paintSettings);
function more(){
 if(on('settingsList'))return settingsPage();
 const ct=permits('tracker'),fit=permits('fitness');
 let groups=[
 ['Account',[['sync',on('healthPanel')?'Sync, sign-in and diagnostics':'Sync and sign-in'],canArrange()&&['layout','Customize Today'],['refresh','Refresh access'],['prefs',on('oneSettings')?'App settings':'Theme, launch and navigation'],['install','Install on this device'],['updates','Check for updates']]],
 ct&&['Tracker',[['ctAdmin','Food settings · targets, reminders and data'],['ctSetup','Connect food and progress'],['ctHelp','Food and progress help'],['ctTour','Food and progress tour'],['ctNew','What’s new in food and progress']]],
 fit&&['Training',[['program','Program and exercise library'],['history','Workout history'],['fitAdmin','Workout settings · programs, rest and data'],['fitSetup','Set up or reconnect workouts'],['fitHelp','Workout help'],['fitTour','Workout tour'],['fitNew','What’s new in workouts']]],
 F.isAdmin()&&['Coach tools',[['people','People & features'],['invite','Invite a client'],supportAllowed()&&['support','Support inbox'],['logs','Invites and activity log'],ct&&['ctChecks','Check food and progress'],fit&&['fitChecks','Check workouts']]],
 ['Support',[['report','Report a problem'],['privacy','Privacy'],['logout','Sign out'],on('safeLeave')&&['leave','Leave The Fit Company']]]
 ];
 // 2.3.3 alphaLists: sections and the items inside them read A to Z.
 const clean=simple();
 if(clean)groups=simpleMenu(groups,ct,fit);
 if(on('hideInstalledInstall')&&(window.matchMedia?.('(display-mode: standalone)')?.matches||navigator.standalone===true)){
  groups=groups.map(g=>g&&[g[0],g[1].filter(item=>item&&item[0]!=='install')]);
 }
 const workoutAlerts=onlyWorkoutAlerts();
 const nestedAlerts=on('notificationsMenu')&&on('oneSettings')&&((ct&&on('reminders'))||workoutAlerts);
 if(nestedAlerts)groups.unshift(['Notifications',[[workoutAlerts?'workoutAlerts':'notifications','Reminder settings']]]);
 if(on('menuReturn')&&on('oneSettings')){
   let account=groups.find(g=>g&&['Account','Account settings'].includes(g[0]));
   if(!account){account=['Account settings',[['prefs','App settings']]];groups.splice(1,0,account)}
   account[1].push(['retry','Sync now']);
 }
 if(trainingMenuAllowed()||on('settingsHub')&&canPhase()){
   let plan=groups.find(g=>g&&g[0]==='My plan');
   if(!plan){plan=['My plan',[]];groups.unshift(plan)}
   if(on('settingsHub')&&canPhase())plan[1].push(['diet','Phase & targets']);
   if(trainingMenuAllowed())plan[1].push(['trainingMenu','Training program']);
 }
 if(clean&&on('alphaLists'))for(const [,items] of groups)items.sort((a,b)=>(a?.[1]||'').localeCompare(b?.[1]||''));
 if(!clean&&on('alphaLists'))groups=groups.filter(Boolean).map(([t,items])=>[t,items.filter(Boolean).sort((a,b)=>a[1].localeCompare(b[1],undefined,{sensitivity:'base'}))]).sort((a,b)=>a[0].localeCompare(b[0]));
 page.innerHTML=head('The Fit Company · '+APP_VERSION,'More')+'<p>'+esc(F.me().email)+'</p>'+(!ct&&!fit?'<p>Ask your coach to turn on your features, then refresh access.</p>':'')+
 (!combined()&&on('workouts')&&!fallback?'<a href="../tfc-app/">Open workouts</a>':fallback?'<a href="../cut-tracker/">Open food and progress</a>':'')+
 (!on('settingsHub')&&canPhase()?'<section class="diet-link">'+act('diet','Phase & targets  ›')+'</section>':'')+
 (!clean&&on('helpWiki')?act('wiki','Help Center'):'')+(!nestedAlerts&&clean&&ct&&on('reminders')?act('notifications','Notifications'):'')+(!nestedAlerts&&workoutAlerts?act('workoutAlerts','Reminder settings'):'')+(on('findSettings')?'<input type="search" style="width:100%" placeholder="Find settings or tools" aria-label="Find settings" id="search">':'')+
 (on('oneSettings')&&!on('menuReturn')?'<section class="box shortcuts">'+act('prefs','App settings')+act('retry','Sync now')+'</section>':'')+
 quickSettings(ct,fit)+
 groups.filter(Boolean).map(([title,items])=>on('oneSettings')?
  '<section class="folder"><details><summary>'+(on('sharedLayout')?menuIcon(title):'')+title+'</summary>'+items.filter(i=>i&&(on('menuReturn')||i[0]!=='prefs')).map(item=>act(...item)).join('')+'</details></section>':'<section class="box"><h2>'+title+'</h2>'+items.filter(Boolean).map(item=>act(...item)).join('')+'</section>').join('');
 if(on('sharedLayout')){
   const alerts=page.querySelector(':scope > button:is([data-go=notifications],[data-go=workoutAlerts])');
   if(alerts){
     alerts.classList.add('alert-row');
     alerts.insertAdjacentHTML('afterbegin',menuIcon('Notifications'));
   }
   const labels={trainingMenu:'Progression, exercises and training days',diet:'Nutrition goals and macros',profile:'Account and display name',people:'Client access and features'};
   for(const b of page.querySelectorAll('.folder .action')){
     const detail=labels[b.dataset.go];
     if(!detail)continue;
     const title=document.createElement('span'),caption=document.createElement('small');
     title.textContent=b.textContent;caption.textContent=detail;title.append(caption);b.replaceChildren(title);
   }
 }
 if(on('menuFlow')&&$('#search'))page.querySelector('h1')?.after($('#search'));
 paintSupport();refreshSupport();
 // Keep alternate routes discoverable in search, but avoid two visible settings paths.
 const redundant=key=>key==='program'&&trainingMenuAllowed()||clean&&(['ctAdmin','fitAdmin'].includes(key)&&on('oneSettings')||['ctTour','fitTour','ctHelp','fitHelp','ctNew','fitNew'].includes(key)&&on('helpWiki'))||on('tidyMenu')&&((on('helpWiki')&&['ctTour','fitTour','ctHelp','fitHelp','ctNew','fitNew'].includes(key))||(on('oneSettings')&&['ctAdmin','fitAdmin'].includes(key))||key==='refresh'||(key==='updates'&&on('healthPanel'))||(key==='history'&&keys.includes('history')&&on('thumbNav')));
 for(const b of page.querySelectorAll('button[data-go]'))if(!b.closest('.quick-set')&&redundant(b.dataset.go))b.hidden=true;
 if($('#search'))$('#search').oninput=e=>page.querySelectorAll('section').forEach(s=>{
   const q=e.target.value.trim().toLowerCase();
   for(const b of s.querySelectorAll('button'))b.hidden=(!q&&redundant(b.dataset.go))||!((s.querySelector('h2,summary')?.textContent||'')+' '+b.textContent+(b.dataset.go==='trainingMenu'?' adaptive automatic assisted volume specialization sets feedback':b.dataset.go==='ctAdmin'?' tracker settings nutrition goals maintenance days':b.dataset.go==='diet'?' diet cut mini cut minicut maintenance lean bulk macros calories protein carbs fat':b.dataset.go==='fitAdmin'?' workout preferences schedule weekdays checks vibration counter rest':b.dataset.go==='prefs'?' background motion gauge accents appearance theme':'')+(b.dataset.go==='prefs'?' color theme appearance greetings launch name':'')+(['notifications','workoutAlerts'].includes(b.dataset.go)?' push alerts reminder time':'')).toLowerCase().includes(q);
   s.hidden=!s.querySelector('button:not([hidden])');if(s.querySelector('details'))s.querySelector('details').open=!!q&&!s.hidden;
 });
}
let syncing=null,brief='',briefTimer;
function announce(msg){
 brief=msg;updatePill();clearTimeout(briefTimer);briefTimer=setTimeout(()=>{brief='';updatePill()},2400);
}
async function refreshQuiet(manual=false){
 if(syncing)return syncing;
 if(!ready||dialog.open)return;
 if(!navigator.onLine)return announce('Offline');
 if(!A.token())return manual?syncCenter():announce('Sign in');
 const task=async()=>{
   if(busy())return 'Finish editing';
   let incomplete=false;
   for(const m of ['tracker','fitness'])if(permits(m)){
     const b=await openEngine(m);
     if(!ready||!permits(m)||b.busy())return 'Try again';
     if(await b.sync(!manual)===false)incomplete=true;
   }
   if(ready&&route==='today'){const y=page.scrollTop;today();page.scrollTop=y}
   return incomplete||pending().some(Boolean)||Object.keys(frames).some(m=>bridge(m)?.snapshot()?.error)?'Check sync':'Synced';
 };
 syncing=Promise.resolve().then(task);updatePill();
 let message;
 try{message=await syncing}catch{message='Check sync'}
 finally{syncing=null;announce(message)}
}
function updatePill(){
 status.setAttribute('aria-busy',String(!!syncing));
 if(!ready)return;
 const n=pending().reduce((a,b)=>a+b),err=F.status().error||Object.keys(frames).some(m=>bridge(m)?.snapshot()?.error);
 status.textContent=!navigator.onLine?'Offline':!A.token()?'Sign in':n?n+' waiting':err?'Check sync':'Sync';
 if(on('quietSync')){
   if(!navigator.onLine)status.textContent='Offline';else if(syncing)status.textContent='Syncing…';else if(brief)status.textContent=brief;
   status.hidden=status.textContent==='Sync';
 }else status.hidden=false;
 status.classList.toggle('warn',!['Sync','Synced','Syncing…'].includes(status.textContent));
 paintSettings();
}
// A local diagnostic read must never create a subscription or change notification permission.
function inspectHealth(){
 const host=$('#health'),space=$('#health-space'),push=$('#health-push');
 if(!host)return;
 (async()=>{
   try{
     const usage=await navigator.storage?.estimate?.();
     if(!Number.isFinite(usage?.usage)||!usage.quota)throw Error();
     const mb=n=>(n/1048576).toLocaleString(undefined,{maximumFractionDigits:1})+' MB';
     space.textContent=mb(usage.usage)+' used of '+mb(usage.quota)+' this browser allows';
   }catch{space.textContent='Estimate unavailable on this browser'}
 })();
 (async()=>{
   if(!permits('tracker')||!(on('photos')||on('weight')||on('nutrition')||on('workouts'))||!on('reminders')||!on('workerControls')){push.textContent='Reminders unavailable for this account';return}
   if(!window.Notification||!window.PushManager){push.textContent='Use an installed app with push support';return}
   if(Notification.permission!=='granted'){push.textContent=Notification.permission==='denied'?'Blocked by browser settings':'Permission not granted';return}
   if(!reg?.pushManager){push.textContent='Permission granted · registration unconfirmed';return}
   try{
     const sub=await reg.pushManager.getSubscription();
     if(!host.isConnected||!dialog.open)return;
     if(!sub||ls.getItem('ct_push')!=='on'){push.textContent='Off on this device';return}
     if(ls.getItem('ct_push_repair')){push.textContent='Reconnect needed in reminder settings';return}
     push.textContent='Registered on device · delivery unverified';
     if(!on('ctPush')||!A.token()||!navigator.onLine||!permits('tracker'))return;
     const btn=document.createElement('button');btn.textContent='Check delivery';btn.className='action';
     push.append(btn);
     btn.onclick=async()=>{
       if(!permits('tracker')||!on('ctPush')||!on('healthPanel')||!on('reminders'))return;
       btn.disabled=true;
       try{
         await openEngine('tracker');
         if(!btn.isConnected||!dialog.open||!permits('tracker'))return;
         const result=await frames.tracker.contentWindow.pushFetch('/status',{endpoint:sub.endpoint});
         const a=result.lastAttempt;
         push.textContent=!result.subscribed?'Reconnect needed in reminder settings':!a?'Registered · no recent attempts':(a.ok?'Accepted by push service':'Failed'+(a.status?' ('+a.status+')':''))+' · '+FitDay.time(a.at);
       }catch{push.textContent='Could not check delivery. Reopen online and sign in.'}
     };
   }catch{push.textContent='Unable to verify this device'}
 })();
}
/* Browsers may clear an app's data when a phone runs low on space, unless the app asked them not to. true: protected. null: cannot tell. */
async function dataKept(ask){
 try{const s=navigator.storage;if(!s?.persisted)return null;if(await s.persisted())return true;return ask&&s.persist?await s.persist():false}catch{return null}
}
async function showKept(ask){
 const host=$('#kept');if(!host)return;const kept=await dataKept(ask);if(!host.isConnected)return;
 host.innerHTML=kept==null?'This browser does not say whether it protects your data. Anything synced is safe in your Google Sheet.':kept?'Protected: this phone keeps your data until you remove it.':
   'If this phone runs low on space, it may clear this app’s data. Anything synced is safe in your Google Sheet.'+(ask?' The browser said no for now. Installing the app on your Home Screen usually helps.':' <button class="action" id="keep-data">Protect my data on this phone</button>');
 $('#keep-data')?.addEventListener('click',()=>showKept(true));
}
function syncCenter(){
 const s=F.status(),q=pending();
 let h='<h2>Sync</h2><p>'+esc(F.me().email)+' · '+(navigator.onLine?'Online':'Offline')+'</p>';
 if(!A.token()){
   const known=A.preferredEmail?.();
   h+=act('login',known?'Continue as '+known:'Sign in again',true)+(known?act('chooseLogin','Choose Google account'):'');
 }
 if(on('syncCenter')){
   for(const [i,m] of ['tracker','fitness'].entries()){
     if(!permits(m)&&!q[i])continue;
     const b=bridge(m)?.snapshot(),at=i?read('cpb-sync')?.lastAt:read('ct_meta_v1')?.lastSync;
     h+='<div class="box"><b>'+(i?'Workouts':simple()?'Food and progress':'Tracker')+' · '+q[i]+' waiting</b><p>'+esc(!permits(m)?'Access paused. Contact your coach.':b?.error||(!A.token()?'Sign in to upload':at?'Last sync '+FitDay.time(at):'No confirmed sync yet'))+'</p></div>';
   }
   h+='<small>'+esc(s.error||'Access checked '+FitDay.time(s.at))+'</small>';
 }
 if(on('roomyHistory'))h+='<div class="box"><b>Data on this phone</b><p id="kept" role="status">Checking…</p></div>';
 if(on('releaseChecks')&&F.isAdmin())h+='<p>Build '+APP_VERSION+' · '+(on('healthPanel')?'':(reg?.active?'Offline files installed':'Offline files unconfirmed')+' · ')+(navigator.locks&&on('singleEditor')?'Single editor':'Check other windows')+'</p>';
 if(on('healthPanel')&&!essential()){
   h+='<section class="box" id="health"><h2>Device diagnostics</h2><dl>'+
     '<dt>Storage for this site</dt><dd id="health-space">Checking…</dd>'+
     '<dt>Phone notifications</dt><dd id="health-push">Checking…</dd>'+
     '<dt>Offline access</dt><dd>'+(reg?.waiting?'Update waiting':reg?.active?'Offline files installed':'Installation unconfirmed')+'</dd></dl>'+
     (permits('tracker')&&on('reminders')&&(on('weight')||on('photos')||on('nutrition')||on('workouts'))?act(simple()?'notifications':'ctAdmin','Reminder settings'):'')+
     act('updates','Check for updates')+'</section>';
 }
 modal(h+act('retry','Retry sync')+act('refresh','Refresh access'));
 showKept(false);
 if(on('healthPanel')&&!essential())inspectHealth();
}
const greetings=['Early morning','Good morning','Good afternoon','Good evening','Late night'];
function prefs(){
 const one=on('settingsList');
 const toggle=(k,l)=>`<label class="rule">${l}<input type="checkbox" data-pref="${k}" ${read(k)?'checked':''}></label>`;
 modal((one?'<h2>Appearance</h2><p>For this phone only.</p>':on('oneSettings')?'<h2>App settings</h2><p>Applies across the app on this device.</p>':'<h2>Appearance</h2>')+'<label class="rule">Theme<select id="theme"><option value="dark">Dark</option><option value="light">Light</option><option value="auto">System</option><option value="amoled">AMOLED</option></select></label>'+
 (on('accentPicker')?'<label class="rule">Accent color<select id="accent">'+Object.entries(palette()).map(([k,[name]])=>'<option value="'+k+'">'+name+'</option>').join('')+'</select></label>':'')+
 (essential()?'':visualPrefs())+(!essential()&&on('lowLight')?toggle('fitco-early','Black background · 9 PM to 6 AM'):'')+(!essential()&&on('fastLaunch')?toggle('fitco-greet-splash','Show welcome on launch')+'<label class="rule">Start on<select id="first">'+keys.map(k=>'<option value="'+k+'">'+routes[k][0]+'</option>').join('')+'</select></label>':''));
 if(on('oneSettings')){
   $('#content').insertAdjacentHTML('beforeend',(one?'':'<label class="rule">First name<input id="first-name" maxlength="30" value="'+esc(ls.getItem('fitco-name'))+'"></label>')+'<details '+(essential()?'hidden':'')+'><summary>Welcome messages</summary>'+['3–7 am','7 am–noon','Noon–5 pm','5–10 pm','10 pm–3 am'].map((l,i)=>'<label class="rule">'+l+'<input data-welcome="'+i+'" maxlength="40" value="'+esc(read('fitco-greet')?.[i]||greetings[i])+'"></label>').join('')+'</details>'+
     one?'':(permits('tracker')&&!essential()?act('ctAdmin','Nutrition, progress and reminders'):'')+(permits('fitness')&&(!essential()||hasWorkoutPrefs())?act('fitAdmin',essential()?'Workout preferences':'Program, training days and timer'):''));
 }
 if(on('phaseShortcut')&&!one){
   const links=(canPhase()?act('diet','Phase & targets'):'')+(on('reminders')&&permits('tracker')?act('notifications','Notifications'):'');
   const h=$('#content h2');
   if(links)h.insertAdjacentHTML('afterend','<div class="pref-links">'+links+'</div>');
   const host=$('#content');
   for(const key of ['ctAdmin','fitAdmin']){
     const button=host.querySelector('[data-go="'+key+'"]');
     if(button){if(key==='ctAdmin')button.textContent='Nutrition and progress settings';host.insertBefore(button,host.querySelector('label.rule'))}
   }
 }
 if(!one&&!essential()&&permits('fitness')&&on('adaptiveTraining')&&on('oneSettings'))$('#content').insertAdjacentHTML('beforeend',act('progression','Progression'));
 styleSettings();
 if($('#accent'))$('#accent').value=Object.hasOwn(palette(),ls.getItem('fitco-accent'))?ls.getItem('fitco-accent'):'orange';
 $('#theme').value=selectedTheme();
 if($('#first'))$('#first').value=keys.includes(read('fitco-start'))?read('fitco-start'):keys[0];
}
dialog.onchange=e=>{
 const t=e.target;if(t.dataset.look){ls.setItem(prefKey(t.dataset.look),t.value);if(route==='today')today()}if(t.dataset.pref)save(t.dataset.pref,t.checked);
 if(t.id==='first-name')ls.setItem('fitco-name',t.value.trim().split(/\s+/)[0]||'');
 if(t.dataset.welcome!=null){const g=read('fitco-greet')||greetings.slice();g[+t.dataset.welcome]=t.value.trim()||greetings[+t.dataset.welcome];save('fitco-greet',g)}
 if(t.id==='accent')ls.setItem('fitco-accent',t.value);
 if(t.id==='theme')ls.setItem('fitco-theme',t.value);if(t.id==='first')save('fitco-start',t.value);theme();
};
/* What each screen is called (flag: oneLook). The name sits in the header, so it is always in the same place and
   matches the row or button that opened it. Today keeps the brand and says hello instead. */
const SCREENS={food:'Food',workout:'Workout',cut:'Progress',weigh:'Progress',photo:'Progress',insights:'Progress',trends:'Progress',reports:'Progress',more:'Settings',
 history:'Workout history',diet:'Daily targets',program:'Program and exercises',ctAdmin:'Food settings',fitAdmin:'Workout settings',notifications:'Reminders',workoutAlerts:'Reminders',
 ctSetup:'Google Sheet',fitSetup:'Google Sheet',wiki:'Help Center'};
let lit='';
function nameScreen(k,name){
 const title=on('oneLook')&&ready?name||(k==='fitAdmin'&&essential()?'Workout preferences':SCREENS[k])||'':'',spot=$('#screen');
 spot.textContent=title;spot.hidden=!title;spot.toggleAttribute('data-long',title.length>12);document.documentElement.toggleAttribute('data-named',!!title);
 // The tab you came from stays lit on the screens inside it.
 const mine=['weigh','photo','reports','trends','insights'].includes(k)?'cut':k,has=x=>[...nav.children].some(b=>b.dataset.go===x);
 if(has(mine))lit=mine;else if(!on('oneLook'))lit='';else if(!has(lit))lit='more';
 for(const b of nav.children)b.dataset.go===lit?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current');
}
async function go(k,name){
 try{
 if(!k)return;
 if(k==='days')return await go('program','Training days');
 if(k!=='workout'&&route==='workout')bridge('fitness')?.suspend?.();
 if(routes[k]&&on('oneLook'))X.closeTop();
 if(routes[k]&&k!==route)for(const m in frames)frames[m].contentDocument?.querySelector('#fx[data-info]')?.remove();   // help left open on another tab
 dialog.close();
 if(k==='reload')return location.reload();
 if(k==='cancelInvite'){ls.removeItem('fitco-invite');return location.reload()}
 if(k==='login'||k==='chooseLogin'){
   const t=await authenticate({chooseAccount:k==='chooseLogin'});await connect(t);
   if(!ready){showHome(true);offerRestore()}else{accessChanged();go('retry')}return;
 }
 if(k==='privacy')return await privacyPage();
 if(!ready)return;
 if(k==='logout'){if(await X.ask('Sign out?','Anything not uploaded yet stays on this phone until you sign in again.','Sign out')){await A.signOut();F.signedOut();startScreen()}return}
 if(k==='phase'){if(essential())return go('food');if(!permits('tracker')||!on('nutrition'))return go('more');if(on('settingsList')&&canPhase())return await go('diet');await go('ctAdmin');if(route==='ctAdmin')bridge('tracker')?.reviewPhase?.();return}
 if(k==='restore')return await restore();
 if(k==='privacy')return await privacyPage();
 if(k==='support')return supportInbox();
 if(k==='wiki'&&!on('helpWiki'))k='more';
 if(k==='nextWorkout'){
   if(permits('fitness')&&on('completedDayOnly')&&on('lastDone')){
     const b=await openEngine('fitness');
     if(!permits('fitness')||route!=='today')return;
     if(b.snapshot().last?.date===date()){
       const next=b.nextPreview();
       if(next)return modal('<div class="eyebrow">Next workout · Preview</div><h2>'+esc(next.name)+'</h2>'+next.exercises.map(n=>'<p>'+esc(n)+'</p>').join(''));
       return;
     }
   }
   await go('workout');if(route==='workout')bridge('fitness')?.next();return}
 if(k==='sync')return syncCenter();
 if(k==='retry'&&on('quietSync'))return refreshQuiet(true);
 if(k==='trainingMenu')return trainingMenu();
 if(k==='progression'){
   if(!permits('fitness')||essential()||!on('adaptiveTraining'))return go('more');
   await go('fitAdmin','Progression');
   if(route==='fitAdmin'&&!frames.fitness?.hidden)bridge('fitness')?.openProgression?.();
   return;
 }
 if(k==='logFood'){if(!permits('tracker')||!on('nutrition'))return go('more');if(frames.tracker)frames.tracker.introduced=true;await go('food');if(route==='food')bridge('tracker')?.logFood?.();return}
 if(k==='profile')return profile();
 if(k==='setup'&&!isNew()&&!unfinished())return go(keys[0]);
 if(k==='diet'&&!canPhase())return go('more');
 if(k==='notifications'&&(!permits('tracker')||!on('reminders')))return go('more');
 if(essential()&&['program','ctAdmin','layout'].includes(k))return go('more');
 if(k==='prefs')return prefs();
 if(k==='layout')return editToday();
 if(k==='updates')return updates(true);
 if(k==='install')return await X.install();
 if(k==='leave')return X.leave();
 if(k==='report')return X.report();
 if(k==='dismiss'){save('fitco-dismiss',date());return today()}
 if(k==='refresh'||k==='retry'){
   if(!A.token())return syncCenter();
   if(k==='refresh'){await connect(A.token());accessChanged()}
   else for(const m of ['tracker','fitness'])if(permits(m)){const b=await openEngine(m);await b.sync()}
   updatePill();if(ready)syncCenter();return;
 }
 if(F.isAdmin()){
   if(k==='invite')return X.inviteForm();
   if(k==='people'||k==='logs'){
     modal('<h2>'+(k==='people'?'People & features':'Activity log')+'</h2><div id="tools"></div>');
     return await (k==='people'?F.renderPeople($('#tools'),()=>A.token()):X.renderLogs($('#tools')));
   }
   if(k.endsWith('Checks'))return runChecks(k==='ctChecks'?'tracker':'fitness');
 }
 if(k==='weigh'&&on('fewerSteps')&&on('weight')&&permits('tracker')&&['today','cut','food'].includes(route))return weighHere();
 if(k==='weighFull')k='weigh';
 if(k==='weigh'&&!on('weight')||k==='photo'&&!on('photos')||k==='food'&&!on('nutrition'))k=keys[0];
 if(['cut','reports','trends'].includes(k)&&!progressModes().includes(k))k=progressModes()[0]||'more';
 if(k==='demo'||k==='exitDemo')return go('more');
 if(k==='signalDetail'&&ownSignals())return go('insights');
 if(k==='insights'&&!progressModes().includes(k))return go('more');
 if(k==='signalDetail'){
   if(!on('signals')||!progressModes().includes('cut'))return;
   await go('cut');
   if(route==='cut')frames.tracker?.contentDocument.querySelector('.sig')?.scrollIntoView({block:'start'});
   return;
 }
 const analysis=k==='insights'||k==='trends'||k==='reports';
 const m=/^(fit|program|history|workout)/.test(k)?'fitness':'tracker';
 const engine=!analysis&&!['today','more','wiki','workoutAlerts','setup'].includes(k);
 if(engine&&!permits(m))k='more';
 const before=route,prev=Object.values(frames).find(el=>!el.hidden);
 const alerts=$('#workout-alerts');if(alerts){alerts.hidden=true;if(!onlyWorkoutAlerts())alerts.remove()}
 if(on('menuFlow')&&before!==k&&prev===frames.tracker&&['food','ctSetup'].includes(before))bridge('tracker')?.leaveFood?.();
 if(prev)pos[route]=prev.contentWindow.scrollY;
 if(before==='insights'||before==='reports'||before==='trends')page.replaceChildren();
 route=k;document.documentElement.dataset.view=k;progressHeader(k);
 nameScreen(k,name);
 panes.hidden=!engine||k==='more';page.hidden=!panes.hidden;
 page.scrollTop=0;
 for(const el of Object.values(frames))el.hidden=true;
 if(k==='setup')return await newPerson();
 if(k==='wiki')return FitWiki.open({host:page,on,admin:F.isAdmin(),features:F.FEATURES,go});
 if(k==='workoutAlerts'){if(!onlyWorkoutAlerts())return go('more');page.textContent='Opening reminder settings…';await openAlerts(true);return}

 if(k==='insights'){
   const owner=F.me()?.email;
   await Promise.all(['tracker','fitness'].map(openEngine));
   if(route!==k||owner!==F.me()?.email||G.owner()?.email!==owner||!progressModes().includes(k))return;
   page.innerHTML=signals(true);
   return;
 }
 if(analysis)return await showAnalysis(k);
 if(k==='more')return more();
 if(k==='today'){
   today();await Promise.all(['tracker','fitness'].filter(permits).map(openEngine));if(route==='today')today();return;
 }
 if(m==='fitness'&&(on('trainingDay')||on('workoutDates'))&&permits('tracker')&&on('nutrition'))await openEngine('tracker');
 if(!ownSignals()&&k==='cut'&&permits('fitness')&&on('signals')&&on('nutrition'))await openEngine('fitness');
 const b=await openEngine(m);if(route!==k)return;
 if(!/Setup|Help|New|Tour/.test(k)&&
   (m==='tracker'?!read('ct_meta_v1')?.lastSync&&!pending()[0]:!b.snapshot().known&&!pending()[1])){
   if(isNew()||unfinished())return go('setup');
   panes.hidden=true;page.hidden=false;nameScreen('setup');
   page.innerHTML=head('Welcome',m==='tracker'?'Set up food and progress':'Set up workouts')+'<p>Connect your Sheet before logging. If you already have one, use its link.</p>'+act(m==='tracker'?'ctSetup':'fitSetup','Get started',true)+act('retry','Check sync');
   return;
 }
 const el=frames[m],win=el.contentWindow;el.hidden=false;
 if(m==='tracker'){
   const view=win.document.querySelector('#view');
   if(view)view.hidden=on('menuReturn')&&k==='ctSetup';
   const qbar=win.document.querySelector('#qbar');if(qbar)qbar.hidden=on('menuReturn')&&k==='ctSetup';
 }
 if(m==='tracker'&&on('nutrition')===false&&k==='ctSetup')b.show('cut');
 const tab=k==='diet'?'diet':k==='notifications'?'notifications':k.endsWith('Admin')?'admin':m==='tracker'?(k==='food'?'food':'cut'):k==='history'?'history':k==='program'?'program':'workout';
 if((before!==k||k==='workout')&&!(on('menuReturn')&&k==='ctSetup'))b.show(tab);
 // Let the browser lay out a restored iframe before setting its scroll position.
 const under=k==='workout'&&before!==k&&pos.workout>0&&parseInt(b.snapshot().done,10)>0;
 if(under){
   const at=pos.workout,back=()=>win.scrollTo({top:at,left:0,behavior:'instant'});
   el.getBoundingClientRect();back();
   requestAnimationFrame(()=>{if(route===k&&!el.hidden)back()});
 }else if(on('tabTop')){
   el.getBoundingClientRect();
   win.scrollTo({top:0,left:0,behavior:'instant'});
   if(!['photo','weigh','ctAdmin'].includes(k))requestAnimationFrame(()=>{
     if(route===k&&!el.hidden)win.scrollTo({top:0,left:0,behavior:'instant'});
   });
 }else win.scrollTo(0,on('keepPlace')?pos[k]||0:0);
 if(k.endsWith('Setup')){
   await b.setup();
   if(route!==k)return;
   // If enrollment is canceled, return to the access screen before accepting new edits.
   const form=win.document.querySelector(m==='tracker'?'#suGo':'#su-go');
   if(form){
     const closed=()=>{
       if(route!==k||!form.isConnected||!form.getClientRects().length){
         clearInterval(check);observer?.disconnect();
         if(route===k&&ready){if(on('menuFlow')&&trail.length)stepBack(true);else go(on('menuReturn')?'more':keys[0]);updatePill()}
       }
     };
     // A DOM observer runs before paint, including on dismiss via the sheet backdrop.
     const check=setInterval(closed,250);
     const observer=on('menuReturn')?new MutationObserver(closed):null;
     observer?.observe(win.document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['hidden']});
   }else if(route===k)go('more');
   return;
 }
 if(['food','cut','workout'].includes(k)&&!el.introduced&&!win.document.querySelector('#fx,.sheet-wrap,#ovl:not([hidden])')){
   el.introduced=true;
   if(!win.FitcoExtras.tour(false))win.FitcoExtras.whatsNew(false);
 }
 if(k.endsWith('Tour'))win.FitcoExtras.tour(true);
 if(k.endsWith('Help'))win.FitcoExtras.help();
 if(k.endsWith('New'))win.FitcoExtras.whatsNew(true);
 if(k==='weigh'||k==='photo')b[k]();
 }catch(e){warn(e)}
}
function runChecks(m){
 if(!F.isAdmin()||!permits(m)||!on('isolatedChecks'))return warn('Checks are disabled.');
 const area=document.createElement('section');area.id='checks';
 area.innerHTML='<button>Exit checks</button><iframe title="Isolated checks"></iframe>';
 const el=area.lastElementChild;el.onload=()=>el.contentWindow.FitcoQA.run(m,APP_VERSION);
 area.firstChild.onclick=()=>area.remove();el.src=m+'.html?checks';document.body.append(area);
}
const finish=()=>$('#checks')?.remove();
function workoutDays(){
 const b=permits('fitness')&&bridge('fitness');
 return b?.reportData&&b.snapshot()?.known?[...new Set(b.reportData().map(s=>s.date))].sort().reverse().slice(0,4):null;
}
function onlyWorkoutAlerts(){return !fallback&&permits('fitness')&&!permits('tracker')&&on('reminders')&&on('workerControls')}
async function openAlerts(show){
 if(!onlyWorkoutAlerts())return;
 let el=$('#workout-alerts');
 if(!el){
   el=document.createElement('iframe');el.hidden=true;el.id='workout-alerts';el.title='Workout reminders';
   el.loaded=new Promise(resolve=>el.onload=resolve);el.src='tracker.html?reminders=1';panes.append(el);
 }
 await el.loaded;
 if(!onlyWorkoutAlerts()||!el.isConnected)return;
 if(show&&route==='workoutAlerts'){page.hidden=true;panes.hidden=false;el.hidden=false;applyStyle(el.contentDocument.documentElement);el.contentDocument.documentElement.dataset.theme=root.dataset.theme}
 return el.contentWindow.TrackerBridge;
}
let refreshTimer;
function notifyWorkouts(){
 clearTimeout(refreshTimer);
 refreshTimer=setTimeout(async()=>{
   if(!ready||fallback||!on('reminders')||!permits('fitness')||!on('workerControls')||!A.token())return;
   try{
    const b=permits('tracker')?await openEngine('tracker'):await openAlerts(false);
    if(ready&&permits('fitness'))await b?.refreshReminders?.()
   }catch{if(ready)updatePill()}
 },650)
}
window.addEventListener('fit-workout-changed',notifyWorkouts);
window.FitcoShell={permitsReminderFrame:w=>onlyWorkoutAlerts()&&w===$('#workout-alerts')?.contentWindow,workoutDays,schedule,setSchedule,signals,refreshQuiet,permits,authenticate,runChecks,finish,busy,updates,go};
// Only retain navigation context. Never cache form values or authenticated markup.
const trail=[];
let dialogKey='',restoring=false;
const headerBack=document.createElement('button'),modalBack=document.createElement('button');
for(const b of [headerBack,modalBack]){
 b.type='button';b.hidden=true;b.textContent='‹ Back';b.className='level-back';
 b.style.cssText='color:var(--accent);background:transparent;border:0;padding:8px 10px;font:inherit;min-height:44px;white-space:nowrap;cursor:pointer';
 b.onclick=()=>stepBack();
}
headerBack.setAttribute('aria-label','Back');
$('#home').before(headerBack);$('#close').after(modalBack);
function paintBack(){
 const active=ready&&on('menuFlow')&&trail.length>0;
 headerBack.hidden=!active||dialog.open;
 modalBack.hidden=!active||!dialog.open||!dialogKey;
 $('#home').style.display=headerBack.hidden||on('oneLook')?'':'none';
}
function clearPath(){trail.length=0;dialogKey='';paintBack()}
function snapshotMenu(){
 return {key:dialog.open?dialogKey:route,top:dialog.open?dialog.scrollTop:page.scrollTop,
   query:$('#search')?.value||'',folders:[...page.querySelectorAll('.folder details')].map(x=>x.open)};
}
async function followMenu(button){
 const key=button.dataset.go;
 if(!on('menuFlow')||!ready)return go(key);
 const isTab=nav.contains(button)||$('#progressSwitch').contains(button)||keys.includes(key);
 if(isTab){clearPath();return go(key)}
 const prev=snapshotMenu();
 const nested=['prefs','profile','trainingMenu','progression','ctSetup','fitSetup','ctAdmin','fitAdmin','notifications','diet','history','wiki','program','days','sync','layout','people','logs','support','workoutAlerts','updates','ctChecks','fitChecks'];
 if(nested.includes(key)&&prev.key&&prev.key!==key){
   trail.push(prev);if(trail.length>10)trail.shift();
 }
 dialogKey="";
 await go(key);
 if(key==='retry'&&on('menuReturn')&&dialog.open&&prev.key==='more')trail.push(prev);
 dialogKey=dialog.open?key:'';
 paintBack();
}
async function stepBack(skipInner=false){
 if(restoring||!on('menuFlow'))return;
 if(dialog.open&&F.personBack())return;
 if(!dialog.open&&!skipInner){
   for(const [m,el] of Object.entries(frames)){
     if(el&&!el.hidden&&bridge(m)?.backLayer?.())return;
   }
 }
 const prev=trail.pop();
 if(!prev){if(dialog.open)dialog.close();else go(homeRoute());paintBack();return}
 restoring=true;
 try{
   if(route==='ctSetup'&&!frames.tracker?.hidden)bridge('tracker')?.leaveFood?.();
   if(['trainingMenu','prefs','profile','sync'].includes(prev.key)&&route!=='more')await go('more');
   await go(prev.key);
   dialogKey=dialog.open?prev.key:'';
   if(prev.key==='more'){
     const search=$('#search');
     if(search&&prev.query){search.value=prev.query;search.dispatchEvent(new Event('input'))}
     page.querySelectorAll('.folder details').forEach((d,i)=>d.open=!!prev.folders[i]);
   }
   (dialog.open?dialog:page).scrollTop=prev.top;
 }finally{restoring=false;paintBack()}
}
dialog.addEventListener('cancel',e=>{
 if(on('menuFlow')&&trail.length&&dialogKey){e.preventDefault();stepBack()}
});
dialog.addEventListener('close',()=>{
 if(!dialog.open&&!restoring&&dialogKey){while(trail.length&&trail.at(-1).key!==route)trail.pop();trail.pop();dialogKey='';paintBack()}
});
document.addEventListener('click',e=>{const b=e.target.closest('[data-go]');if(b)followMenu(b)});
$('#home').onclick=()=>{if(ready)modal('<h2>The Fit Company</h2>'+keys.map(k=>act(k,routes[k][0])).join('')+(permits('fitness')&&!keys.includes('history')?act('history','History'):'')+(permits('fitness')&&!essential()?act('program','Program'):'')+act('sync','Sync')+'<a href="https://fitco.jsho27.workers.dev" target="_blank" rel="noopener">The Fit Company website</a>')};
status.onclick=()=>go('sync');
window.addEventListener('online',updatePill);window.addEventListener('offline',updatePill);
let touch;
page.addEventListener('touchstart',e=>{
 touch=null;
 if(!ready||!on('gestures')||!on('quietSync')||page.scrollTop>0||dialog.open||e.touches.length!==1||e.target.closest('button,input,select,textarea'))return;
 const p=e.touches[0];touch=[p.clientX,p.clientY];
},{passive:true});
page.addEventListener('touchmove',e=>{
 if(!touch)return;
 const p=e.touches[0],d=p.clientY-touch[1];
 if(e.touches.length!==1||page.scrollTop>0||Math.abs(p.clientX-touch[0])>40||d<0){touch=null;announce('');return}
 touch[2]=d;if(d>15)announce(d>=85?'Release to sync':'Pull to sync');
},{passive:true});
page.addEventListener('touchcancel',()=>{touch=null;announce('')});
page.addEventListener('touchend',()=>{if(!touch)return;const d=touch[2];touch=null;announce('');if(d>=85)refreshQuiet()});
async function updates(manual){
 try{
   if(!reg)throw Error('Offline updates unavailable. Check your connection and reopen.');
   await reg.update();if(manual)modal('<h2>App update</h2><p>'+esc(reg.waiting||reg.installing?'An update is available. Close this message to continue.':'Current build · '+APP_VERSION)+'</p>');offer();
 }catch(e){if(manual)warn(e)}
}
function offer(){
 if(!reg?.waiting||!on('safeUpdates')||!ready)return;
 const u=$('#update');u.hidden=false;u.innerHTML='Update ready <button>Apply</button><button>Later</button>';
 u.lastChild.onclick=()=>u.hidden=true;
 u.querySelector('button').onclick=()=>{
   if(busy()||pending().some(Boolean))return warn('Finish editing and sync waiting changes before applying.');
   applying=true;reg.waiting.postMessage('activate');
 };
}
async function register(){
 if(!navigator.serviceWorker)return;
 navigator.serviceWorker.oncontrollerchange=()=>{if(applying)location.reload()};
 navigator.serviceWorker.onmessage=e=>{if(e.data?.remind)go(e.data.remind);if(e.data?.support&&supportAllowed()){refreshSupport(true);if(!dialog.open&&!busy())supportInbox()}};
 try{reg=await navigator.serviceWorker.register('sw.js',{updateViaCache:'none'});offer();
 reg.onupdatefound=()=>{const w=reg.installing;if(w)w.onstatechange=()=>setTimeout(offer,50)};
 }catch(e){$('#update').hidden=false;$('#update').textContent='Offline setup incomplete. Reopen online to retry.'}
}
/* New phone, existing account: bring everything back without hunting for a Sheet link. */
const needsRestore=()=>ready&&navigator.onLine&&!!A.token()&&!!F.me()?.linked&&!G.sheet(link());
function offerRestore(){
 if(needsRestore())modal('<div class="eyebrow">Welcome back</div><h2>Restore your data?</h2><p>Your account already has a Google Sheet with your food, weight and workouts. Bring it back to this phone in one tap.</p>'+act('restore','Restore my data',true)+act('ctSetup','Use a different Sheet'));
}
async function restore(){
 modal('<h2>Restoring your data</h2><p role="status">Finding your Sheet…</p>');
 const t=A.token();let url=F.me()?.sheet||'';
 try{if(!G.sheet(url))url=await window.FitcoCore.findSheet(t)}catch(e){url=''}
 if(!G.sheet(url))return modal('<h2>We could not find your Sheet</h2><p>Open Google Drive, copy the link to your Sheet, then choose Reconnect existing data and paste it.</p>'+act('ctSetup','Paste my Sheet link',true)+act('report','Report a problem'));
 await G.check(t,G.sheet(url));
 ls.setItem('fitco-sheet-url',url);save('ct_sheet_url_v1',url);
 if(!ls.getItem('fitco-name')&&F.me()?.name)ls.setItem('fitco-name',F.me().name.split(' ')[0]);
 location.reload();
}
async function privacyPage(){
 const html=await (await fetch('privacy.html')).text();
 modal(new DOMParser().parseFromString(html,'text/html').querySelector('main').innerHTML);
}
async function init(){
 try{
 theme();register();X.init({app,version:APP_VERSION,sheetId:()=>G.owner()?.id||''});
 const code=new URLSearchParams(location.search).get('invite');if(code){save('fitco-invite',code);history.replaceState(null,'',location.pathname)}
 if(read('__fitco-qa-backup')){startScreen('An unfinished 1.6.1 check was found. Finish recovery in the previous build before continuing.');page.querySelectorAll('button').forEach(b=>b.remove());return}
 await A.ready?.();
 const cached=!!G.owner()?.email&&G.owner().email===F.me()?.email&&read('fitco-flags-owner')===F.me()?.email&&!read('fitco-invite');
 if(!A.token()||!navigator.onLine){if(!cached){startScreen();welcome();return}}
 else if(cached){
   /* This phone already passed the account check. Open from saved data now, so weak signal cannot lock anyone out,
      and check again in the background. Uploads still wait for the check (guard.js). */
   showHome(true);
   connect(A.token()).catch(e=>{
     const signal=!e.code&&/^(TypeError|AbortError|TimeoutError)$/.test(e.name)||e.message===F.status().error||/^Cannot verify Google account/.test(e.message);
     if(signal&&F.me()){if(ready)announce('Weak signal. Changes stay on this phone');return}
     startScreen(e.message||'Check your connection.');
   });
   return;
 }else await connect(A.token());
 showHome(true);offerRestore();
 }catch(e){startScreen(e.message||'Check your connection.')}
}
window.addEventListener('fitco-flags',accessChanged);
/* 2.3.4 Back button (closeConfirm, backToToday). Replaces the 2.3.3 version, whose Stay and Close did the
   same thing and whose prompt closed itself after 4 seconds.
   How it works: phones only honor extra history entries added during a real tap, so each tap tops the
   app up to two spare entries. Each Back press uses one:
   - a shell dialog is open: close it;
   - on Food, Workout, Progress or More: go to Today (backToToday);
   - on Today: ask "Close The Fit Company?" and wait (no timer). Stay keeps the app open. Close shuts the
     app with window.close(); if the phone refuses, the spare entries are dropped and a note says
     "Press Back once more to close", so the next Back is the phone's own and closes the app.
   A swipe away from Recent apps can't be caught by any web app. Photo viewers inside the engines keep
   their own history entries, so Back still closes a photo first. */
let spare=0,leaving=false;
const homeRoute=()=>keys.includes('today')?'today':keys[0];
const backOn=()=>on('closeConfirm')||on('backToToday');
function topUp(){if(!backOn()||leaving)return;try{while(spare<2){history.pushState({fcBack:spare+1},'');spare++}}catch(_){}}
function closeApp(){
 leaving=true;dialog.close();
 try{window.close()}catch(_){}
 // Phones refuse window.close() once a page has extra history entries. Then drop the app's spare entries
 // so the very next Back press is the phone's own, which closes the installed app (or leaves the tab).
 setTimeout(()=>{if(document.visibilityState==='hidden')return;
  const n=spare;spare=0;if(n)history.go(-n);
  let note=$('#fc-close-note');if(!note){note=document.createElement('div');note.id='fc-close-note';note.setAttribute('role','status');document.body.append(note)}
  note.textContent='Press Back once more to close.';note.hidden=false;
  const undo=()=>{note.hidden=true;leaving=false;removeEventListener('pointerdown',undo,true)};
  addEventListener('pointerdown',undo,true);                 // any tap means they stayed: Back asks again next time
 },400);
}
function closePrompt(){
 const n=pending().reduce((a,b)=>a+b,0);
 modal('<h2>Close The Fit Company?</h2><p>'+(n?esc(n+' change'+(n>1?'s are':' is')+' still waiting to upload. They stay on this phone and upload next time you open the app online.'):'Everything is saved.')+'</p><div class="close-acts">'+
  '<button class="action primary" type="button" id="stay-open">Stay</button><button class="action" type="button" id="leave-now">Close</button></div>');
 $('#stay-open').onclick=()=>{dialog.close();topUp()};
 $('#leave-now').onclick=closeApp;
}
window.addEventListener('popstate',()=>{
 if(!backOn()||leaving||spare<1)return;
 spare--;
 if(X.closeAsk()||!dialog.open&&X.closeTop())return;
 if(dialog.open&&F.personBack())return;
 if(on('menuFlow')&&ready&&!$('#leave-now')){
   if(!dialog.open&&Object.entries(frames).some(([m,el])=>el&&!el.hidden&&bridge(m)?.backLayer?.()))return;
   if(trail.length&&(!dialog.open||dialogKey)){stepBack(true);return}
 }
 if(dialog.open&&!$('#leave-now')){dialog.close();return}
 if(dialog.open)return;                              // Back while the close question is showing: keep asking
 if(on('backToToday')&&ready&&route&&route!==homeRoute()){go(homeRoute());return}
 if(on('closeConfirm'))closePrompt();else closeApp();
});
window.addEventListener('beforeunload',e=>{if(on('closeConfirm')&&!leaving&&pending().some(Boolean)){e.preventDefault();e.returnValue=''}});
addEventListener('pointerdown',e=>setTimeout(topUp),{capture:true});   // after any close-note tap clears leaving   // keeps two spare entries; each needs a real tap
addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' ')topUp()},{capture:true});
window.addEventListener('storage',e=>{if(e.key==='fitco-theme')theme();if(['fitco-me','fitco-flags','fitco-owner-v2'].includes(e.key))accessChanged()});
setInterval(()=>{updatePill();if(ready&&route==='today'&&!page.contains(document.activeElement)&&!dialog.open){const top=page.scrollTop;today();page.scrollTop=top}},10000);
let lastNight;
function refreshHours(){
 const night=on('lowLight')&&read('fitco-early')&&isBlackTime(new Date());
 if(ready&&night!==lastNight){lastNight=night;theme()}
}
setInterval(refreshHours,15000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshHours()});
setInterval(()=>{theme();if(ready&&A.token()&&navigator.onLine&&!document.hidden)F.refresh(A.token(),{app,sheet:link()})},300000);
if(on('singleEditor')&&navigator.locks)navigator.locks.request('fitco-edit-v2',{ifAvailable:true},async lock=>{
 if(!lock)return lockScreen();await init();await new Promise(()=>{});
});else init();
})();

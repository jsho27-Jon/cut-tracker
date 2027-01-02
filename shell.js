/* FitCo 2.0. Keep both legacy engines in their own document and share account, permissions and navigation. */
(()=>{
'use strict';
const $=q=>document.querySelector(q),page=$('#page'),panes=$('#panes'),nav=$('nav'),dialog=$('#dialog'),status=$('#status');
const F=FitcoFlags,A=FitcoAuth,G=FitcoGuard,X=FitcoExtras,on=F.on;
const app='tracker';
const ls=localStorage,read=k=>{try{return JSON.parse(ls.getItem(k))}catch{return null}},save=(k,v)=>ls.setItem(k,JSON.stringify(v));
const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const frames={},pos={};
const rawBridge=(m,el=frames[m])=>{try{return el?.contentWindow?.[m==='tracker'?'TrackerBridge':'FitnessBridge']}catch{return null}};
const bridge=m=>{const el=frames[m];return el?.engineState==='ready'&&engineCurrent(m,el)?rawBridge(m,el):null};
let routeLaunch=0;
let ready=false,route='',keys=[],reg,grants='',applying=false;
function permits(m){return !X.leavePending()&&ready&&!!G.owner()?.email&&G.owner().email===F.me()?.email&&(m==='fitness'?on('workouts'):m==='tracker'&&['nutrition','weight','photos'].some(on))}
const pending=()=>{let t=0;try{const raw=ls.getItem('tfc-workout-times-outbox-v1');if(raw!==null){const jobs=JSON.parse(raw);t=Array.isArray(jobs)?jobs.length:1}}catch(e){t=1}return [read('ct_queue_v1')?.length||0,(read('tfc-queue')?.length||0)+t]};
const timingHeld=()=>{try{
 const create=ls.getItem('tfc-workout-times-create-v1'),cache=ls.getItem('tfc-workout-times-cache-v1'),book=ls.getItem('tfc-workout-clock-v1');
 return !!(create&&Object.keys(JSON.parse(create)).length||cache&&Object.values(JSON.parse(cache)).some(v=>v?.conflicts?.length||v?.duplicates?.length)||book&&Object.values(JSON.parse(book)).some(v=>v?.observationV2?.active));
}catch(e){return true}};
const busy=()=>timingHeld()||window.FitSetup?.busy()||Object.keys(frames).some(m=>rawBridge(m)?.busy()||frames[m].contentDocument?.querySelector('#fx:not([data-info]),.fc-edit'));
const link=()=>ls.getItem('fitco-sheet-url')||read('ct_sheet_url_v1')||read('cpb-sync')?.url||'';
const date=()=>new Date().toLocaleDateString('sv-SE');
const act=(key,title,primary=false)=>`<button class="action ${primary?'primary':''}" data-go="${key}">${esc(title)}</button>`;
const head=(label,title)=>`<div class="eyebrow">${esc(label)}</div><h1>${esc(title)}</h1>`;
function modal(html){$('#content').innerHTML=html;if(!dialog.open)dialog.showModal();dialog.scrollTop=0}
$('#close').onclick=()=>dialog.close();
const emptied=()=>{if(!dialog.open){$('#support-inbox')?.remove();if($('#ask'))$('#content').replaceChildren()}};
dialog.addEventListener('close',()=>globalThis.FitMotion?.moves()&&ready?setTimeout(emptied,260):emptied());   // a question and its answer go when the pop-up closes
/* Pop-ups rest on the tab bar, and the tabs still work while one is open (flag: oneLook). */
const tabs=new ResizeObserver(()=>document.documentElement.style.setProperty('--tabs',Math.max(0,innerHeight-$('main').getBoundingClientRect().bottom)+'px'));
tabs.observe(nav);tabs.observe($('main'));tabs.observe(document.documentElement);
document.addEventListener('click',e=>{
 if(!dialog.open||!ready||!e.isTrusted||document.querySelector('.fx-ask')||dialog.contains(e.target)&&e.target!==dialog)return;
 const at=b=>{const r=b.getBoundingClientRect();return e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom};
 if(at(dialog))return;
 const tab=[...nav.children].find(at);e.preventDefault();e.stopPropagation();dialog.close();tab?.click();
},{capture:true});
const warn=e=>modal('<h2>Check your connection</h2><p>'+esc(e.message||e.code||e)+'</p>');
const accents={orange:['Original orange','#ffa052','#984810'],olive:['Brand olive','#c4ce69','#566410'],blue:['Ocean blue','#72baff','#135798'],emerald:['Emerald','#53d6a2','#00684c'],purple:['Purple','#c7a0ff','#6935a0'],teal:['Teal','#50d4d1','#006662'],crimson:['Crimson','#ff8399','#a12143']};
const palette=()=>({...accents,gold:['Gold','#ffd05e','#815200'],coral:['Coral','#ff9879','#ac3e22'],indigo:['Indigo','#a9abff','#4542a4'],rose:['Rose','#ff99bb','#aa2756'],ice:['Ice blue','#a4eafa','#12637a']});
const sceneNames={pacific:'Moonlit Pacific',orbit:'Orbital Drift',lagoon:'Lagoon',glacier:'Glacier',midnight:'Midnight Ocean',classic:'Classic'};
const availableScenes=()=>{
 if(on('modularScenes'))return FitSceneList.choices();
 const scenes={...sceneNames,
 ...{aurora:'Northern Lights',rain:'Rain on Glass',embers:'Glowing Embers'},
 ...{nebula:'Nebula Flight',meadow:'Windblown Meadow'},
 ...{ekg:'EKG · Mint pulse',ekgGrid:'EKG · Monitor grid',ekgAccent:'EKG · Accent pulse'}};
 delete scenes.ekg;delete scenes.lagoon
 delete scenes.ekgGrid;scenes.sky='Daytime Sky'
 // Gym Floor is retired. choice() falls back to Pacific and preserves the old saved preference for rollback.
 return scenes;
};
const motionNames={off:'Off',subtle:'Subtle',immersive:'Immersive'};
const prefKey=k=>'tfc-view-'+F.me()?.email+'-'+k;
const choice=(k,opts,def)=>Object.hasOwn(opts,ls.getItem(prefKey(k)))?ls.getItem(prefKey(k)):def;
function look(){
 const scene=ready?choice('scene',availableScenes(),'pacific'):'classic';
 const motion=ready&&on('sceneMotion')?choice('motion',motionNames,on('stillBackground')?'off':F.isAdmin()?'immersive':'subtle'):'off';
 return {scene,motion};
}
function blackHours(){
 const pair=read('fitco-black-hours');
 return Array.isArray(pair)&&pair.length===2&&pair.every(v=>/^([01]\d|2[0-3]):[0-5]\d$/.test(v))?pair:['21:00','06:00'];
}
function isBlackTime(d){
 const [start,end]=blackHours(),now=[d.getHours(),d.getMinutes()].map(n=>String(n).padStart(2,'0')).join(':');
 return start===end|| (start<end?now>=start&&now<end:now>=start||now<end);
}
const slotNow=()=>{const h=new Date().getHours();return h>=3&&h<7?0:h>=7&&h<12?1:h>=12&&h<17?2:h>=17&&h<22?3:4};
const slotLabels=['3–7 am','7 am–noon','Noon–5 pm','5–10 pm','10 pm–3 am'];
const workoutLines=['Training day','Time to train','Ready for your session?'],moreLines=['Let’s get stronger','Make today count'];
/* Messages 4 and 5 (switch: trainingWelcomeV2). They have a place of their own, so the first three stay as they are.
   no1: message 1 was cleared on purpose. Before, an empty first message meant “Training day”. */
const five=()=>on('trainingWelcomeV2'),extraLines=()=>{const x=read(prefKey('trainLinesV2'));return {lines:Array.isArray(x?.lines)?moreLines.map((d,i)=>typeof x.lines[i]==='string'?x.lines[i]:d):moreLines,no1:x?.no1===true}};
const threeLines=()=>{const one=ls.getItem(prefKey('welcome'));return [one||(five()&&extraLines().no1?'':workoutLines[0]),...(read(prefKey('trainLines'))||(!one?workoutLines.slice(1):[]))]};
function trainingWelcome(){
 if(!permits('fitness'))return '';
 let days=schedule();

 if(!days?.includes(new Date().getDay()))return '';
 if(read(prefKey('trainSlots'))?.[slotNow()]===false)return '';
 const options=[...threeLines(),...(five()?extraLines().lines:[])].filter(Boolean);
 if(!options.length)return '';
 const day=Math.floor(Date.parse(date()+'T00:00:00Z')/86400000);
 return options[Math.abs(day)%options.length];

}
// The library never writes the existing five regular/workout messages. A custom profile stays in legacy mode.
const FG=window.FitGreetings;
let freshSession=null,hiddenAt=0,greetingLogCache=null;
const freshOwner=()=>!X.leavePending()&&ready&&F.me()?.email===G.owner()?.email&&read('fitco-flags-owner')===F.me()?.email?F.me()?.email:'';
function freshMode(){
 const owner=freshOwner();if(!owner)return 'own';
 const mode=ls.getItem(prefKey('greeting-mode'));if(mode==='mix')return on('greetingMix')?'mix':'own';if(mode==='fresh'||mode==='own')return mode;
 return FG?.hasCustom({regular:read('fitco-greet'),first:ls.getItem(prefKey('welcome')),alternates:read(prefKey('trainLines')),extra:read(prefKey('trainLinesV2')),slots:read(prefKey('trainSlots'))})?'own':'fresh';
}
const freshEnabled=()=>!!FG&&!!freshOwner()&&on('freshGreetings')&&!essential()&&freshMode()!=='own';
function freshFacts(){
 try{
 if(!permits('fitness'))return {};
 // Match the workout engine's trusted Sheet check, and use only saved local rows. Older packed
 // rows participate in report PRs so the first set of a new cache is never called a record.
 const url=read('cpb-sync')?.url||ls.getItem('fitco-sheet-url')||'';
 const id=String(url).match(/\/d\/([a-zA-Z0-9_-]{20,})/)?.[1]||(/^[a-zA-Z0-9_-]{30,}$/.test(url)?url:null);
 const raw=ls.getItem('cpb-sessions'),packed=ls.getItem('cpb-older'),today=date(),owner=freshOwner();
 if(raw==null||!id||read('tfc-read-sheet')!==id)return {};
 // Avoid re-scoring years of saved sessions on each Today repaint.
 if(!greetingLogCache||greetingLogCache.owner!==owner||greetingLogCache.id!==id||greetingLogCache.raw!==raw||greetingLogCache.packed!==packed||greetingLogCache.today!==today){
   let recent,older;
   try{recent=JSON.parse(raw);const archive=JSON.parse(packed);if(archive&&archive.v!==1)return {};older=FitOlder.unpackWorkouts(archive)}catch{return {}}
   if(!Array.isArray(recent)||!Array.isArray(older))return {};
   const ids=new Set(recent.map(x=>x.id)),sessions=[...recent,...older.filter(x=>!ids.has(x.id))].filter(x=>Number.isFinite(+x.ts)&&+x.ts>0).sort((a,b)=>a.ts-b.ts);
   const rows=sessions.map(s=>({id:s.id,date:FG.dayKey(new Date(+s.ts)),programId:s.program||'cpb',program:s.program||'cpb',sets:(s.sets||[]).filter(x=>Number.isFinite(+x.w)&&Number.isInteger(+x.r)&&+x.r>0).map(x=>({id:String(x.ex||x.name||''),name:String(x.name||'Exercise'),w:+x.w,r:+x.r,drop:x.k==='d',bw:!!x.bw}))})).filter(s=>s.sets.length);
   const finished=rows.filter(s=>s.date===today),records=FitAnalysis.dataset({canFit:true,sessions:rows},today).records;
   greetingLogCache={owner,id,raw,packed,today,completed:finished.length>0,completion:finished.map(s=>s.id).join('|'),pr:records.some(r=>r.type==='PR'&&r.date===today)};
 }
 const {completed,completion,pr}=greetingLogCache;
 let days=schedule();
 const program=read('cpb-prog3'),state=read('cpb-state'),muscles=(program?.[state?.dayIdx]?.ex||[]).flatMap(e=>e.m||[]);
 return {workoutKnown:true,completed,completion,pr,days,
 full:muscles.some(m=>['Chest','Back'].includes(m))&&muscles.some(m=>['Quads','Hamstrings','Glutes'].includes(m))};
 }catch{return {}} // a corrupt or uncertain cache is never a reason to claim a fact
}
function freshMessage(force=false){
 if(!freshEnabled()){freshSession=null;greetingLogCache=null;return null}
 const owner=freshOwner(),now=new Date(),prior=read(prefKey('greeting-history'))||{},facts=freshFacts();
 const ctx={...facts,now,name:(ls.getItem('fitco-name')||F.me().name||'').trim().split(/\s+/)[0],birthday:read(prefKey('greeting-birthday')),
 holiday:read(prefKey('greeting-holiday'))!==false,lastOpen:!force&&freshSession?.owner===owner?freshSession.lastOpen:prior.opened,zone:Intl.DateTimeFormat().resolvedOptions().timeZone};
 const current=freshSession?.owner===owner?freshSession:null;
 const mode=freshMode(),custom=mode==='mix'?FG.customCandidate({ctx,slot:slotNow(),regular:read('fitco-greet'),confirmedRegular:read(prefKey('greeting-confirmed-slots')),first:ls.getItem(prefKey('welcome')),alternates:read(prefKey('trainLines')),extra:read(prefKey('trainLinesV2')),five:five(),slots:read(prefKey('trainSlots'))}):null;
 const category=current?.message?.category,invalid=(category==='custom_training'&&!FG.eligible(ctx).includes('training_day'))||category&&(category==='birthday'||category.startsWith('holiday_')||['new_pr','workout_completed','rest_day','training_day','training_full'].includes(category))&&!FG.eligible(ctx).includes(category);
 if(current&&!force&&!invalid&&current.mode===mode&&(mode!=='mix'||current.day===FG.dayKey(now)&&current.zone===ctx.zone&&current.pr===facts.pr&&current.completed===facts.completed)&&!(facts.completed&&current.completion!==facts.completion))return current.message;
 const result=mode==='mix'?FG.mix(ctx,prior,custom,Math.random,current?.message?.text):FG.choose(ctx,prior,Math.random);
 freshSession={owner,message:result.message,completion:facts.completion,lastOpen:ctx.lastOpen,mode,day:FG.dayKey(now),zone:ctx.zone,pr:facts.pr,completed:facts.completed};
 try{save(prefKey('greeting-history'),{...result.history,opened:now.getTime()})}catch{} // optional UI, storage failure cannot block opening
 return result.message;
}
function freshPrefs(greet){
 if(!FG||!freshOwner()||!on('freshGreetings'))return;
 const birthday=read(prefKey('greeting-birthday'))||{},monthOpts=Array.from({length:12},(_,i)=>'<option value="'+(i+1)+'">'+new Date(2000,i,1).toLocaleDateString(undefined,{month:'long'})+'</option>').join('');
 greet.querySelector('summary').insertAdjacentHTML('afterend','<label class="rule">Greeting style<select id="greetingMode"><option value="fresh">Fresh greetings</option><option value="own">My own messages</option>'+(on('greetingMix')?'<option value="mix">Mix both</option>':'')+'</select></label><small id="mixNote" hidden>Rotates your messages with fresh greetings on this phone. Confirm the regular time-slot messages below are yours before including them.</small><button id="mixVerify" type="button" hidden>Confirm my time-slot messages</button><label class="rule">Holiday greetings<input id="greetingHoliday" type="checkbox" '+(read(prefKey('greeting-holiday'))!==false?'checked':'')+'></label><fieldset id="greetingBirthday"><legend>Birthday (optional)</legend><label class="rule">Month<select id="birthdayMonth"><option value="">Not set</option>'+monthOpts+'</select></label><label class="rule">Day<select id="birthdayDay"><option value="">Not set</option>'+Array.from({length:31},(_,i)=>'<option value="'+(i+1)+'">'+(i+1)+'</option>').join('')+'</select></label><button type="button" id="clearBirthday">Clear birthday</button><small id="birthdayNote" role="status">Month and day only, kept on this phone.</small></fieldset>');
 const month=greet.querySelector('#birthdayMonth'),day=greet.querySelector('#birthdayDay'),mode=greet.querySelector('#greetingMode'),note=greet.querySelector('#birthdayNote');
 const settingsOwner=freshOwner();
 const showMix=()=>{const active=mode.value==='mix';greet.querySelector('#mixNote').hidden=!active;greet.querySelector('#mixVerify').hidden=!active||[0,1,2,3,4].every(i=>{const x=read(prefKey('greeting-confirmed-slots'));return Array.isArray(x)&&x.includes(i)})};
 greet.querySelector('#mixVerify').onclick=()=>{if(greet.isConnected&&dialog.open&&settingsOwner&&freshOwner()===settingsOwner&&freshMode()==='mix'){try{save(prefKey('greeting-confirmed-slots'),[0,1,2,3,4])}catch{return}freshSession=null;showMix();greet.querySelector('#mixNote').textContent='Your time-slot messages may now rotate with fresh greetings.';if(route==='today')today()}};
 mode.value=freshMode();showMix();if(mode.value==='mix'&&greet.querySelector('#mixVerify').hidden)greet.querySelector('#mixNote').textContent='Rotates your messages with fresh greetings on this phone.';month.value=birthday.month||'';day.value=birthday.day||'';
 const clear=()=>{ls.removeItem(prefKey('greeting-birthday'));month.value=day.value='';note.textContent='Birthday cleared.';freshSession=null;if(route==='today')today()};
 greet.querySelector('#clearBirthday').onclick=clear;
 function setBirthday(){
   if(!month.value||!day.value){ls.removeItem(prefKey('greeting-birthday'));note.textContent='Choose both month and day to save.'}
   else{const b={month:Number(month.value),day:Number(day.value)};if(!FG.trueBirthday(b)){note.textContent='Choose a valid month and day.';return}save(prefKey('greeting-birthday'),b);note.textContent='Birthday saved on this phone.'}
   freshSession=null;if(route==='today')today();
 }
 month.onchange=day.onchange=setBirthday;
 mode.onchange=()=>{if(!settingsOwner||freshOwner()!==settingsOwner)return;ls.setItem(prefKey('greeting-mode'),mode.value);showMix();freshSession=null;if(route==='today')today()};
 greet.querySelector('#greetingHoliday').onchange=e=>{save(prefKey('greeting-holiday'),e.target.checked);freshSession=null;if(route==='today')today()};
 greet.addEventListener('change',e=>{if(e.target.matches('[data-welcome],[data-five],[data-work-slot],[data-work-line],#trainingWelcome')){if(!freshOwner())return;if(freshMode()!=='mix'){if(ls.getItem(prefKey('greeting-mode'))!=='mix')ls.setItem(prefKey('greeting-mode'),'own');mode.value='own';showMix()}freshSession=null}});
}
document.addEventListener('visibilitychange',()=>{
 if(document.hidden){hiddenAt=Date.now();if(freshSession&&freshOwner()===freshSession.owner)try{save(prefKey('greeting-history'),{...(read(prefKey('greeting-history'))||{}),opened:hiddenAt})}catch{}}
 else if(hiddenAt&&Date.now()-hiddenAt>=14400000){freshMessage(true);if(route==='today')today()}
});
window.addEventListener('resize',()=>{for(const el of document.querySelectorAll('.fresh-welcome'))FG?.fit(el)});
function meterChoices(){
 return {water:'Liquid gauge',bar:'Bar',...{graph:'Rising graph',ring:'Progress ring'},...(on('macroRings')?{macros:'Macro rings'}:{})};
}
function meterKind(){return choice('meter',meterChoices(),'water')}
/* The five workout messages. What the boxes show is what is kept, and an empty box is skipped. */
function fiveSettings(greet){
 const slots=read(prefKey('trainSlots'))||[],lines=[...threeLines(),'',''].slice(0,3).concat(extraLines().lines);
 greet.querySelector('summary').insertAdjacentHTML('afterend',lines.map((v,i)=>'<label class="rule">Workout message '+(i+1)+'<input data-five="'+i+'" maxlength="40" value="'+esc(v)+'"></label>').join('')+
   '<small>For workout days. They take turns by date, and an empty one is skipped. Choose which regular greetings they replace.</small>'+
   slotLabels.map((label,i)=>'<label class="rule">'+label+'<input type="checkbox" data-work-slot="'+i+'" '+(slots[i]!==false?'checked':'')+'></label>').join(''));
 greet.addEventListener('change',e=>{
   if(e.target.hasAttribute('data-work-slot'))save(prefKey('trainSlots'),Array.from(greet.querySelectorAll('[data-work-slot]'),x=>x.checked));
   if(!e.target.hasAttribute('data-five'))return;
   const i=+e.target.dataset.five,v=Array.from(greet.querySelectorAll('[data-five]'),x=>x.value.trim());
   if(i===0)ls.setItem(prefKey('welcome'),v[0]);
   if(i<3)save(prefKey('trainLines'),v.slice(1,3));
   save(prefKey('trainLinesV2'),{lines:v.slice(3),no1:!v[0]});
 });
}
function styleSettings(){
 const host=$('#content'),night=host.querySelector('[data-pref="fitco-early"]');
 if(night){
   const [a,b]=blackHours();
   night.parentNode.firstChild.textContent='Scheduled black background';
   night.parentNode.insertAdjacentHTML('afterend','<div class="night-times"><label>From<input type="time" id="blackFrom" value="'+a+'"></label><label>Until<input type="time" id="blackTo" value="'+b+'"></label><small>Local time. Matching times mean all day.</small></div>');
   const row=host.querySelector('.night-times');
   const paint=()=>{row.hidden=!night.checked};paint();night.addEventListener('change',paint);
   row.onchange=()=>{const pair=[$('#blackFrom').value,$('#blackTo').value];if(pair.every(Boolean))save('fitco-black-hours',pair)};
 }
 const greet=host.querySelector('details:has([data-welcome])');
 if(greet&&!greet.hidden&&permits('fitness')&&five())fiveSettings(greet);
 else if(greet&&!greet.hidden&&permits('fitness')){
   greet.insertAdjacentHTML('afterbegin','<label class="rule">Workout days<input id="trainingWelcome" maxlength="40" placeholder="Training day" value="'+esc(ls.getItem(prefKey('welcome'))||'')+'"></label>');
   greet.prepend(greet.querySelector('summary'));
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
   $('#trainingWelcome').onchange=e=>ls.setItem(prefKey('welcome'),e.target.value.trim());
 }
 if(greet&&!greet.hidden)freshPrefs(greet);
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
 panel.querySelector('#prefSearch').hidden=true;const [look,start]=panel.querySelectorAll('h3');look?.remove();start?.replaceChildren('Opening screen')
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
 return select('scene','Background',availableScenes(),scene)+(on('sceneMotion')?select('motion','Motion',motionNames,motion):'')+select('meter','Calorie display',meterChoices(),meterKind());
}
const essential=()=>on('essentialMode');
/* The new background engine may run only for the signed-in person on their own Sheet, and never while leaving. */
const sceneOwner=()=>{const me=F.me()?.email;return me&&G.owner()?.email===me?me:''};
const sceneAllowed=()=>ready&&!X.leavePending()&&on('modularScenes')&&!!sceneOwner();
function applyStyle(root){
 root.toggleAttribute('data-safe-controls',ready);
 root.toggleAttribute('data-shared-layout',ready);
 root.toggleAttribute('data-polish240',ready);
 root.toggleAttribute('data-essential',ready&&essential());
 root.toggleAttribute('data-neat',ready&&on('finishing'));
 const {scene,motion}=look();
 root.dataset.scene=scene;root.dataset.motion=matchMedia('(prefers-reduced-motion: reduce)').matches?'off':motion;
 root.toggleAttribute('data-glass',ready&&on('glassUI'));
 root.toggleAttribute('data-lg',ready&&on('liquidGlass'));
 root.toggleAttribute('data-clear',ready&&on('clearGlass'));
 root.toggleAttribute('data-spring',ready&&on('springMotion'));root.toggleAttribute('data-slides',ready&&on('welcomeMotion'));
 const pick=palette()[ls.getItem('fitco-accent')];
 root.toggleAttribute('data-accent',!!pick);
 if(pick){
   root.style.setProperty('--pick',pick[1]);
   root.style.setProperty('--accent',pick[root.dataset.theme==='light'?2:1]);
 }else for(const key of ['--accent','--pick'])root.style.removeProperty(key);
 if(root===document.documentElement){
   if(sceneAllowed())FitModularScenes.show($('#scenery'),scene,motion,root.hasAttribute('data-amoled'),sceneOwner(),sceneAllowed);
   else {FitModularScenes.dispose();if(!ready||!on('modularScenes'))FitScenes.show($('#scenery'),scene,root.dataset.motion)}
 }else FitModularScenes.bind(root.ownerDocument);
}
function fitTabs(){
 const root=document.documentElement,v=window.visualViewport;
 if(!v||v.scale!==1){root.style.removeProperty('--screen');root.style.removeProperty('--offset');return}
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
const canPhase=()=>permits('tracker')&&on('nutrition')&&!essential();
function phaseSummary(day){
 if(!day?.phaseName||!read('ct_meta_v1')?.lastSync)return '';
 return '<div class="phase-tags">'+(canPhase()?'<button data-go="diet" aria-label="'+esc(day.phaseName)+' · Change phase and targets">'+esc(day.phaseName)+' ›</button>':'<span>'+esc(day.phaseName)+'</span>')+(day.targets.maintenanceDay&&day.targets.phase!=='maintenance'?'<span>Maintenance day</span>':'')+'</div>';
}
const selectedTheme=()=>ls.getItem('fitco-theme')||'auto';
matchMedia('(prefers-color-scheme: light)').addEventListener?.('change',()=>{if(selectedTheme()==='auto')theme()});
function theme(){
 const t=selectedTheme(),night=read('fitco-early')&&isBlackTime(new Date());
 const root=document.documentElement;
 root.dataset.theme=!night&&(t==='light'||t==='auto'&&matchMedia('(prefers-color-scheme: light)').matches)?'light':'dark';
 root.toggleAttribute('data-amoled',!!night||t==='amoled');
 applyStyle(root);fitTabs();if(ready&&route==='today')setTimeout(()=>{if(route==='today')paintMacro(bridge('tracker')?.snapshot().day)},0);
 for(const el of Object.values(frames)){
   const r=el.engineState==='ready'?el.contentDocument?.documentElement:null;if(!r)continue;   // still loading: it reads the theme itself when it opens
   r.dataset.theme=root.dataset.theme;applyStyle(r);
   if(root.hasAttribute('data-amoled'))r.dataset.amoled='1';else delete r.dataset.amoled;
 }
}
// Start with one neutral mark. Wait for a verified account before showing a name.
const hello=$('#hello'),root=document.documentElement;
function reveal(){
 root.classList.remove('boot');
 hello.hidden=true;globalThis.FitWelcome?.end();
 hello.onclick=hello.onkeydown=null;
 hello.removeAttribute('role');hello.removeAttribute('tabindex');hello.removeAttribute('aria-label');
 $('#launchRetry').hidden=true;
}
/* The opening on workout days (switch: trainingWelcomeV2). The page loads behind it, and it leaves as soon as the page is there and
   the words have had a moment. Tap or press a key to skip. While it fades, taps already reach the page. */
function opening(firstPage,words){
 const calm=matchMedia('(prefers-reduced-motion: reduce)').matches;let skip;
 const line=$('#hello b'),fresh=typeof words==='object'&&words;line.classList.toggle('fresh-welcome',!!fresh);if(fresh)FG.paint(line,words);else line.textContent=words;hello.hidden=false;hello.className='single short'+(calm?' calm':'');
 if(fresh)FG.fit(line);
 const show=words?globalThis.FitWelcome?.start(hello,line):null;   // switch: welcomeMotion
 // The welcome holds 2.5 seconds, then fades; reduced-motion holds three seconds without a fade. The animated one holds 3.5 (Jonathan, Dec 29).
 const moment=new Promise(done=>{skip=done;setTimeout(done,words?show?.hold||(calm?3000:2500):0)});
 if(words){
   hello.setAttribute('role','button');hello.tabIndex=0;hello.setAttribute('aria-label',(fresh?FG.spoken(words):words)+'. Skip welcome');
   hello.onclick=e=>{if(!e.target.closest('a'))skip()};
   hello.onkeydown=e=>{if(e.key==='Enter'||e.key===' '||e.key==='Escape'){e.preventDefault();skip()}};
 }
 Promise.all([firstPage,moment]).catch(()=>{}).finally(()=>{
   if(hello.hidden)return;
   root.classList.remove('boot');hello.classList.add('gone');show?.leave();
   setTimeout(()=>{reveal();hello.className='single'},calm?0:show?.exit||280);
 });
}
const withName=(line,name)=>line.replace(/([?!.]*)$/,(name?', '+name:'')+'$1');
function launch(firstPage){
 const greet=read('fitco-greet-splash'),fresh=freshMessage();
 if(fresh){if(greet)return opening(firstPage,fresh);firstPage.finally(reveal);return}
 $('#hello b').classList.remove('fresh-welcome');
 const words=five()&&trainingWelcome();
 if(words)return opening(firstPage,greet?withName(words,ls.getItem('fitco-name')||F.me().name?.split(' ')[0]||''):'');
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
 hello.className='single '+(motion?'slow':'');
 hello.setAttribute('role','button');hello.tabIndex=0;
 hello.setAttribute('aria-label',line.textContent+'. Skip welcome');
 hello.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();hello.click()}};
 hello.querySelector('.brand-logo')?.remove();
 let skip;
 const skipped=new Promise(resolve=>{skip=resolve});
 hello.onclick=e=>{if(!e.target.closest('a'))skip(true)};
 const fade=(el,from,to,ms)=>motion&&el.animate?
   el.animate([{opacity:from},{opacity:to}],{duration:ms,easing:'ease-in-out',fill:'both'}).finished:Promise.resolve();
 const show=globalThis.FitWelcome?.start(hello,line);
 // Begin the hold after the text is fully visible. Loading runs in parallel.
 const hold=fade(line,0,1,360).then(()=>new Promise(resolve=>setTimeout(()=>resolve(false),show?.hold?show.hold-360:3000)));
 Promise.all([firstPage,Promise.race([hold,skipped])]).then(async([,tapped])=>{
   if(hello.hidden)return;
   root.classList.remove('boot');
   if(!tapped&&show&&!show.still){show.leave();await new Promise(r=>setTimeout(r,show.exit))}
   else if(!tapped)await fade(hello,1,0,360);
 }).catch(()=>{}).finally(()=>{
   reveal();
   for(const el of [hello,line])el.getAnimations?.().forEach(a=>a.cancel());
 });
}
function startScreen(message=''){
 queueMicrotask(coachWatch);
 FitMacros.stop();ringFood=null;
 globalThis.FitPR?.stop();
 clearPath();
 reveal();
 ready=false;routeLaunch++;freshSession=null;greetingLogCache=null;nameScreen('');setSupportCount(0);theme();dialog.close();status.hidden=true;panes.replaceChildren();for(const k in frames)delete frames[k];
 $('#progressSwitch').hidden=true;panes.hidden=nav.hidden=true;page.hidden=false;
 page.innerHTML=`<div style="margin-top:10vh"><img width="72" height="72" style="border-radius:20%" src="icon-192.png?v=8a1" alt=""><br><br>${head('The Fit Company',read('fitco-invite')?'Accept your invitation':'Welcome')}</div><section class="box"><p>${esc(message||'Use the Google account linked to your Sheet. Your coach chooses which tools appear here.')}</p>${act('login','Continue with Google',true)}${read('fitco-invite')?act('cancelInvite','Close this invitation'):''}</section><small>One person per phone. Keep using the same Google account.</small><p>${act('privacy','Privacy')}</p>`;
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
 FitModularScenes.dispose();
 globalThis.FitPR?.stop();
 reveal();
 page.innerHTML=head('The Fit Company','Already open')+'<p>Close the other window with The Fit Company, then try again. Only one window can edit at a time.</p>'+act('reload','Try again');status.hidden=true;
}
async function verify(t){
 const email=await G.identity(t),o=G.owner();
 const prior=o?.email||F.me()?.email;
 if(prior&&prior!==email){A.mode==='broker'?A.dropAccount():A.invalidate();throw Error('This phone is set up for a different account. Sign in with the original account or use a separate browser profile.')}
 return email;
}
/* Signed out: no key for this hour and no sign-in that renews itself. */
const signedOut=()=>!A.token()&&!(A.mode==='broker'&&A.hasSession());
async function authenticate(options){
 const t=await A.signIn(options);await verify(t);return t;
}
let activeRefresh=null;
function refreshAccount(t){if(X.leavePending())return Promise.resolve();if(activeRefresh)return activeRefresh;return activeRefresh=F.refresh(t,{app,sheet:link()}).finally(()=>{activeRefresh=null})}
async function connect(t){
 const email=await verify(t);
 const ids=[ls.getItem('fitco-sheet-url'),read('ct_sheet_url_v1'),read('cpb-sync')?.url,G.owner()?.id].map(G.sheet).filter(Boolean);
 if(new Set(ids).size>1)throw Error('Food and workouts point to two different Google Sheets, so uploads are paused. Do not clear this browser. Ask your coach to fix the link.');
 if(!G.owner()&&(ids.length||pending().some(Boolean)||read('cpb-sessions')?.length||Object.keys(read('ct_db_v1')?.tables?.Daily||{}).length)){
   if(!await X.ask('Is this your data?','This phone already has food or workouts on it. Continue only if they are yours. They will be linked to '+email+'.','Yes, it is mine'))throw Error('No data linked.');
 }
 const previous=F.me();
 if(X.leavePending()){leaveScreen();return}
 await refreshAccount(t);
 G.driftRetry();
 if(F.me()?.email!==email||F.status().error)throw Error(F.status().error||'Feature check failed. Try again.');
 if(ids.length&&!ls.getItem('fitco-sheet-url'))ls.setItem('fitco-sheet-url','https://docs.google.com/spreadsheets/d/'+ids[0]+'/edit');
 if(!G.owner())save('fitco-owner-v2',{email,id:''});
 if(ids.length)await G.check(t,ids[0]);
 if(read('fitco-invite')){save('fitco-last-invite',read('fitco-invite'));ls.removeItem('fitco-invite')}
 if(!previous||previous.email!==email)X.activity('Signed in');
}
const tidy=()=>globalThis.FitLayout?.on()===true;   // the tidier layout (switch: tidyLayout)
function progressModes(){
 const ct=permits('tracker'),fit=permits('fitness'),food=ct&&on('nutrition'),body=ct&&on('weight');
 const modes=[];
 if(ct&&(body||on('photos')))modes.push('cut');
 if(!essential()&&fit&&on('muscleMap')&&!tidy())modes.push('muscles');
 if(!essential()&&on('signals')&&food&&fit)modes.push('insights');
 if(!essential()&&(food||body||fit)){
   modes.push('trends');
   if(on('personalReports'))modes.push('reports');
 }
 if(tidy()&&fit)modes.splice(+modes.includes('cut'),0,'history',...(!essential()&&on('muscleMap')?['muscles']:[]));   // workouts sit next to Body
 return modes;
}
function progressHeader(k){
 const host=$('#progressSwitch'),modes=progressModes();

 host.hidden=modes.length<2||!modes.includes(k);
 host.classList.toggle('tidy',!host.hidden&&tidy());
 if(!host.hidden&&tidy()){const tabs=FitLayout.tabs(modes);host.style.setProperty('--n',tabs.length);host.innerHTML=tabs.map(t=>`<button data-go="${t.go}" aria-pressed="${t.routes.includes(k)}">${t.label}</button>`).join('');return}
 host.innerHTML=host.hidden?'':modes.map(m=>`<button data-go="${m}" aria-pressed="${m===k}">${({cut:'Check-ins',muscles:'Muscles',insights:'Signals',trends:'Trends',reports:'Reports'})[m]}</button>`).join('');
 if(modes.length>4)host.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest',inline:'nearest'});   // only very large text can push it off the line
}
async function showAnalysis(k){
 const who=F.me()?.email,grant=signature();
 const allowed=()=>ready&&route===k&&grant===signature()&&who&&G.owner()?.email===who&&F.me()?.email===who&&read('fitco-flags-owner')===who&&progressModes().includes(k);
 page.innerHTML='<p role="status">Reading saved entries…</p>';
 try{await Promise.all(['tracker','fitness'].filter(permits).map(m=>openEngine(m)))}catch(e){if(allowed())page.textContent=e.message;return}
 if(!allowed()){if(route===k)page.textContent='Check your account and sign in again.';return}
 const ct=permits('tracker')&&bridge('tracker'),ft=permits('fitness')&&bridge('fitness');
 const log=ct&&(on('nutrition')||on('weight'))?ct.reportData():{};
 ProgressView.mount(page,{mode:k,allowed,on,today:date(),waiting:pending().some(Boolean),
   source:{...log,canFood:!!ct&&on('nutrition'),canBody:!!ct&&on('weight'),canFit:!!ft,
    sessions:ft?ft.reportData():[],programOnly:!log.start,start:log.start||(ft?ft.programStart():'')}});
 if(k==='trends'&&tidy()&&progressModes().includes('insights')){const box=document.createElement('div');box.id='insight-signals';box.innerHTML=signals(true);page.append(box)}
}
/* The muscle map (switch: muscleMap). Reads the week from the workout screen each time it is drawn. */
async function showMuscles(){
 const who=F.me()?.email,grant=signature();
 const allowed=()=>ready&&route==='muscles'&&grant===signature()&&who&&G.owner()?.email===who&&F.me()?.email===who&&progressModes().includes('muscles');
 page.innerHTML='<p role="status">Counting your sets…</p>';
 await openEngine('fitness');
 if(!allowed()){if(route==='muscles')page.textContent='Check your account and sign in again.';return}
 FitMuscles.mount(page,{allowed,today:date,read:(from,to)=>allowed()?bridge('fitness')?.muscleWeek?.(from,to)||null:null});
}
function signature(){return JSON.stringify([F.me()?.email,F.isAdmin(),on('supportInbox'),on('supportAlerts'),...['autonomousTraining','signalDepth','signalRecovery','signalPreview','adaptiveTraining','essentialMode','nutrition','workouts','photos','weight','personalReports','pdfReports','csvReports','milestones','reminders','glassUI','sceneMotion','modularScenes','macroRings','askCoach','coachQuestions','coachWording','tidyLayout','coachInsight','muscleMap','trainingWelcomeV2','freshGreetings','greetingMix','coachNudge','smartDrift'].map(on),on('coachInsight')&&on('dailyBurn')])}
function accessChanged(){
 if(!sceneAllowed())FitModularScenes.dispose();   // first: nothing below may keep it moving
 coachWatch();   // an answer from before the change goes at once
 if(!on('macroRings')||!permits('tracker'))FitMacros.stop();
 if(!on('prMoment')||!on('prCheers')||G.owner()?.email!==F.me()?.email)globalThis.FitPR?.stop();
 if(!ready||X.leavePending())return;
 if(!F.me()||G.owner()?.email!==F.me()?.email)return startScreen('Sign in again to continue.');
 if(document.documentElement.hasAttribute('data-clear')!==on('clearGlass')||document.documentElement.hasAttribute('data-spring')!==on('springMotion'))theme();
 if(document.documentElement.hasAttribute('data-lg')!==on('liquidGlass'))theme();   // only a look: change it in place, keep the screen and what is typed
 if(signature()!==grants){
   // Do not tear down a person's settings while their own feature save refreshes grants.
   // A changed account or lost admin permission still takes the normal guarded path.
   const keepPeople=F.isAdmin()&&route==='more'&&dialog.open&&!!$('#tools .pp-list');
   if(!keepPeople)clearPath();
   if($('#support-inbox')){dialog.close();$('#content').replaceChildren()}
   if(!supportAllowed())setSupportCount(0);
   for(const k of Object.keys(frames))if(!permits(k)){frames[k].remove();delete frames[k]}
   showHome(false,keepPeople);
 }
}
/* ARCH03: one attempt per module. Only an inert document may be replaced.
   A partially executed engine can hold work that the shell cannot inspect. */
function engineScope(){
 const o=G.owner(),who=F.me()?.email;
 if(!who||o?.email!==who||read('fitco-flags-owner')!==who)return null;
 const ids=[ls.getItem('fitco-sheet-url'),read('ct_sheet_url_v1'),read('cpb-sync')?.url,o.id].map(G.sheet).filter(Boolean);
 if(new Set(ids).size>1)return null;
 return {who,id:o.id||'',link:ids[0]||''};
}
function engineCurrent(m,el){
 if(!el||frames[m]!==el||!el.isConnected)return false;
 const now=engineScope(),was=el.engineScope;
 if(el.engineInvalid||!now||!was||now.who!==was.who||was.id&&now.id!==was.id||was.link&&now.link!==was.link){el.engineInvalid=true;return false}
 // Initial enrollment may bind the previously unbound account to its first Sheet.
 if(now.id&&!was.id)el.engineScope=now;
 return permits(m);
}
window.addEventListener('storage',e=>{
 const parse=raw=>{try{return JSON.parse(raw)}catch{return null}};
 for(const el of Object.values(frames)){
   const was=el.engineScope;if(!was)continue;
   let invalid=e.key===null;
   if(e.key==='fitco-owner-v2'){const next=parse(e.newValue);invalid=next?.email!==was.who||!!was.id&&next?.id!==was.id}
   if(e.key==='fitco-me')invalid=parse(e.newValue)?.email!==was.who;
   if(e.key==='fitco-flags-owner')invalid=parse(e.newValue)!==was.who;
   if(['fitco-sheet-url','ct_sheet_url_v1','cpb-sync'].includes(e.key)){
     const next=G.sheet(e.key==='fitco-sheet-url'?e.newValue:e.key==='cpb-sync'?parse(e.newValue)?.url:parse(e.newValue));
     invalid=!!next&&!!was.link&&next!==was.link;
   }
   if(invalid)el.engineInvalid=true;
 }
});
function permitsEngineFrame(m,source){const el=frames[m];return !!el&&source===el.contentWindow&&engineCurrent(m,el)}
function engineStarted(m,source){
 const el=frames[m];
 if(el&&source===el.contentWindow){el.engineStarted=true;return permitsEngineFrame(m,source)}
 return false;
}
const engineError=m=>Error((m==='tracker'?'Food and progress':'Workouts')+' could not open. Try again. If it still fails, reopen FitCo when connected.');
function unresolvedEngine(m){
 try{
   const nonempty=(k,array=false)=>{
     const raw=ls.getItem(k);if(raw===null)return false;
     const v=JSON.parse(raw);
     if(array?!Array.isArray(v):!v||typeof v!=='object'||Array.isArray(v))return true;
     return Object.keys(v).length!==0;
   };
   if(m==='tracker')return nonempty('ct_queue_v1',true)||nonempty('ct_drafts_v1')||ls.getItem('ct_commit_v2')!==null||ls.getItem('ct_setup_pending')!==null;
   return nonempty('tfc-queue',true)||nonempty('tfc-workout-times-outbox-v1',true)||nonempty('cpb-draft')||ls.getItem('tfc-pending-write')!==null||ls.getItem('tfc-pending-url')!==null||ls.getItem('tfc-append-doubt')!==null||!([null,'null'].includes(ls.getItem('tfc-rescue')))||timingHeld()||Object.values(JSON.parse(ls.getItem('tfc-workout-clock-v1')||'{}')).some(v=>v?.run);
 }catch{return true}
}
function retryableEngine(m,el){
 if(el.engineState!=='failed'||!el.engineFinished||el.engineStarted||rawBridge(m,el)||unresolvedEngine(m))return false;
 // No script-bearing or partially initialized document is eligible. A browser error
 // document may be inaccessible; the early HTML handshake would have marked execution.
 try{return !el.contentDocument||!el.contentDocument.querySelector('script')}catch{return false}
}
let sharedView=null;
function refreshSharedView(){
 const f=bridge('fitness');if(!f)return;
 const value=JSON.stringify([schedule(),scheduleWritable(),sheetSessions()]);
 if(sharedView?.engine===f&&sharedView.value===value)return;
 sharedView={engine:f,value};f.sharedChanged?.();
}
function sharedTrackerChanged(source){
 if(source===frames.tracker?.contentWindow&&bridge('tracker'))refreshSharedView();
}
function openEngine(m,retry=false){
 if(!permits(m))return Promise.resolve(null);
 const scope=engineScope();if(!scope)return Promise.reject(engineError(m));
 let el=frames[m];
 if(el){
   if(!engineCurrent(m,el))return Promise.reject(engineError(m));
   if(el.engineState==='ready')return rawBridge(m,el)?el.loaded:Promise.reject(engineError(m));
   if(el.engineState==='loading')return el.loaded;
   if(!retry||!retryableEngine(m,el))return el.loaded;
   el.onload=null;el.onerror=null;el.remove();delete frames[m];
 }
 el=frames[m]=document.createElement('iframe');el.coachFor=[scope.who,scope.id];
 el.engineScope=scope;el.engineState='loading';el.hidden=true;el.title=m==='tracker'?'Food and progress':'Workouts';
 let resolve,reject;
 el.loaded=new Promise((res,rej)=>{resolve=res;reject=rej});
 const fail=()=>{
   if(el.engineState!=='loading')return;
   el.engineState='failed';reject(engineError(m));if(engineCurrent(m,el))updatePill();
 };
 const timer=setTimeout(fail,15000); // Do not replace a frame whose navigation is still in flight.
 el.onload=()=>{
   clearTimeout(timer);el.engineFinished=true;
   if(!engineCurrent(m,el)){fail();return}
   const b=rawBridge(m,el);
   if(!b){
     if(el.engineState==='ready'){el.engineState='failed';el.loaded=Promise.reject(engineError(m));el.loaded.catch(()=>{});updatePill()}
     else fail();
     return;
   }
   const initial=el.engineState==='loading';
   el.engineState='ready';if(initial)resolve(b);else el.loaded=Promise.resolve(b);
   theme();
   if(m==='fitness'){refreshSharedView();notifyWorkouts()}
   else sharedTrackerChanged(el.contentWindow);
   updatePill();
 };
 el.onerror=()=>{clearTimeout(timer);el.engineFinished=true;fail()};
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
function showHome(initial,keepPeople=false){
 ready=true;status.hidden=false;grants=signature();theme();if(initial){freshSession=null;freshMessage()}
 if(initial&&G.owner()?.id)navigator.storage?.persist?.().catch(()=>{});   // ask the phone not to clear saved workouts when space runs low
 const ct=permits('tracker'),fit=permits('fitness');
 if(initial&&!read('fitco-start-version')&&ls.getItem('fitco-name')&&read('fitco-greet')&&!ls.getItem('fitco-greet-splash'))save('fitco-greet-splash',true);
 /* Before 3.2.6 the app sent workouts without marking them. If such a version ran here last (a rollback), "not sent yet" cannot be
    trusted any more. Say so before this version puts its own name down; the workout screen then checks instead of sending again. */
 {const [a,b,c]=String(read('fitco-start-version')||'').split('.').map(Number);if((a-3||b-2||c-6)<0)save('tfc-append-doubt',true)}
 save('fitco-start-version',APP_VERSION);
 keys=[(ct||fit)&&'today',ct&&on('nutrition')&&'food',fit&&'workout',progressModes().length&&'cut',fit&&!ct&&!tidy()&&'history','more'].filter(Boolean);
 nav.innerHTML=keys.map(k=>`<button data-go="${k}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${routes[k][1]}"/></svg>${routes[k][0]}</button>`).join('');
 nav.hidden=false;
 paintSupport();refreshSupport(true);
 if(keepPeople){
   const top=page.scrollTop;if(FitLayout.HUBS[route]&&!tidy())route='more';nameScreen(FitLayout.HUBS[route]?route:'more');settingsPage();page.scrollTop=top;
   paintBack();updatePill();offer();return;
 }
 let first=keys[0];
 if(initial&&keys.includes(read('fitco-start')))first=read('fitco-start');
 if(initial&&location.hash.startsWith('#photo=')&&keys.includes('food'))first='food';
 if(initial&&/^#remind=(weigh|photo|phase|workout|food)$/.test(location.hash))first=location.hash.split('=')[1];
 if(initial)try{const back=sessionStorage.getItem('fitco-back');sessionStorage.removeItem('fitco-back');if(keys.includes(back))first=back}catch{}
 const wish=initial?shortcut(location.search):'';
 if(wish){history.replaceState(null,'',location.pathname+location.hash);if(wish==='workout'&&fit)first='workout'}
 if(initial&&new URLSearchParams(location.search).get('support')==='1'){
   history.replaceState(null,'',location.pathname+location.hash);
   if(supportAllowed()){first='more';queueMicrotask(supportInbox)}
 }
 if((isNew()||unfinished())&&initial&&!location.hash)first='setup';
 const loaded=go(first);if(initial)wish?loaded.finally(reveal):launch(loaded);updatePill();offer();
 if(wish&&first!=='setup')loaded.then(()=>openShortcut(wish));
 // An unfinished workout shows its bar even when the app opens on Food.
 if(initial&&fit&&on('workoutBar')&&Object.keys(read('cpb-draft')||{}).length)loaded.then(()=>openEngine('fitness')).then(paintGoing).catch(()=>{});
}
/* Shortcuts from holding the app icon: ?go=weigh, food or workout (manifest.webmanifest). */
const shortcut=search=>(new URLSearchParams(search).get('go')||'').match(/^(weigh|food|workout)$/)?.[0]||'';
function openShortcut(k){
 if(k==='weigh'&&permits('tracker')&&on('weight'))return go('weigh');
 if(k==='food'&&permits('tracker')&&on('nutrition'))return go('logFood');
 if(k==='workout'&&permits('fitness'))return go('workout');
}
const born=Date.now();
window.launchQueue?.setConsumer(p=>{ // the app is already open: stay on this page instead of loading it again
 const to=p.targetURL&&new URL(p.targetURL);
 if(!to||Date.now()-born<1500)return;   // a call right away is this page's own start, which already read its address
 const k=shortcut(to.search);
 if(k&&ready){dialog.close();openShortcut(k)}
 else if(to.search||to.hash)location.assign(to);   // an invitation or another link: open it as before
});
/* ---- one short setup (flag: easySetup). Only for an account with no Sheet anywhere and nothing on this phone. ---- */
const isNew=()=>ready&&!link()&&!F.me()?.linked&&!pending().some(Boolean)&&!read('cpb-sessions')?.length&&!read('ct_meta_v1')?.lastSync;
/* What the person chose in a setup that has not fully reached their Sheet. It survives closing the app and is
   removed only after Google has everything. Age, height and sex are never part of it. */
const SETUP='fitco-setup-v1';
const unfinished=()=>{const s=ready?read(SETUP):null;return s&&s.email===F.me()?.email?s:null};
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
 if(fit&&o.days&&!o.daysSet){say('Saving your training days');await setSchedule(o.days);o.daysSet=true;save(SETUP,o)}
 if(ct&&(!await bridge('tracker').sync()||pending()[0]))throw Error('Google has not confirmed everything yet.');
 if(food&&o.daysSet&&!Array.isArray(schedule()))throw Error('Your training days are not in the Sheet yet.');
 const id=G.sheet(link()),wants=FitcoConsent.coach()&&!F.isAdmin();
 let shared=F.sharedWithCoach(id);if(wants&&!shared)shared=await F.shareWithCoach(A.token(),id)==='ok';
 ls.removeItem(SETUP);X.setupDone({shared,synced:true});
 return {share:wants&&!shared,phoneDays:!!o.daysSet&&!food};
}
async function newPerson(){
 const ct=permits('tracker'),fit=permits('fitness'),profile=!F.isAdmin()?F.profile():{};
 page.innerHTML='<p role="status">Getting ready…</p>';
 const engine=fit?await openEngine('fitness'):null;if(route!=='setup')return;
 FitSetup.open(page,{
   name:ls.getItem('fitco-name')||(F.me()?.name||'').split(' ')[0],
   modules:{nutrition:ct&&on('nutrition'),weight:ct&&on('weight'),workouts:fit,days:fit},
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
     dataKept(true);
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
 if(on('signalDepth')&&full){
   const own=on('signalPreview')&&F.isAdmin()&&!tidy();
   const outlook=on('signalAdvice')?TrainingSignals.outlook(date(),food,sessions,result):'';
   const real=outlook+TrainingSignals.deep(result,sessions,!outlook&&on('signalAdvice'))+personal;
   if(!own)return real;
   return real+'<details class="box" id="signal-example" '+(!result?'open':'')+'><summary>Four-week example · fictional</summary>'+TrainingSignals.example(date(),on('signalAdvice'))+'</details>';
 }
 if(!full)return '<section class="sig"><h2>Signals</h2><p>'+esc(TrainingSignals.summary(date(),food,sessions,result,on('signalDepth')))+'</p>'+act('signalDetail','View Signals')+'</section>';
 if(full&&on('signalDepth'))return TrainingSignals.deep(result,sessions,on('signalAdvice'))+personal;
 return TrainingSignals.html(result,full,on('signalAdvice'),true)+personal;
}
function targets(day,ringDots=false){
 if(!day?.targets||!read('ct_meta_v1')?.lastSync)return '';
 const t=day.targets;
 return '<div class="targets">'+[['Calories','kcal',t.kcal,t.kcalHigh],['Protein','protein',t.proteinMin,t.proteinMax],['Carbs','carbs',t.carbs],['Fat','fat',t.fat]].map(([title,key,n,max])=>{
   const goal=n==null?'—':Math.round(n).toLocaleString()+(max!=null&&max>n?'–'+Math.round(max).toLocaleString():'');
   const over=FitMacros.over(key,day.totals[key],n,max);
   const meter=key!=='kcal'&&n>0?'<i class="macroBar" aria-hidden="true"><i style="width:'+Math.min(100,Math.max(0,100*(day.totals[key]||0)/n))+'%"></i></i>':'';
   return '<div'+(over?' class="over"':'')+'><small>'+(ringDots&&key!=='kcal'&&n>0?'<i class="macro-dot '+key+'" aria-hidden="true"></i>':'')+title+(over?' ↑':'')+'</small>'+meter+'<strong>'+Math.round(day.totals[key]||0).toLocaleString()+' / '+goal+(key==='kcal'?' kcal':' g')+'</strong></div>';
 }).join('')+'</div>'+(t.maintenanceWarning?'<p role="status" data-maintenance-warning>'+esc(t.maintenanceWarning)+'</p>':'');
}
// Same phone/Sheet cache used by TrackerStore. Never read a torn commit or infer
// an empty schedule/history from a missing or malformed cache.
function sharedTables(){
 const scope=engineScope(),meta=read('ct_meta_v1'),own=G.sheet(read('ct_sheet_url_v1')||ls.getItem('fitco-sheet-url'));
 if(!permits('tracker')||!scope?.id||scope.link!==scope.id||own!==scope.id||ls.getItem('ct_commit_v2')!==null||!meta?.lastSync)return null;
 // A successful upload alone is not proof of a full shared-cache read.
 if(!bridge('tracker')&&!(Number.isFinite(meta.lastFull)&&meta.lastFull>0))return null;
 const tables=read('ct_db_v1')?.tables;
 return tables&&typeof tables==='object'&&!Array.isArray(tables)?tables:null;
}
function scheduleWritable(){return !(permits('tracker')&&on('nutrition'))||!!bridge('tracker')&&!!sharedTables()&&Array.isArray(schedule())}
function schedule(){
 if(!permits('fitness'))return null;
 if(permits('tracker')&&on('nutrition')){
   const tables=sharedTables(),raw=tables?.Settings?.training_days?.value;
   if(!tables)return null;
   if(raw==null)return bridge('tracker')?.coachSheet?.()===G.owner()?.id?bridge('tracker').trainingDays():null;
   if(raw==='none')return [];
   if(!/^\s*[0-6](?:\s*,\s*[0-6])*\s*$/.test(String(raw)))return null;
   return [...new Set(String(raw).split(',').map(Number))];
 }
 return read('tfc-weekdays-'+F.me().email);
}
async function setSchedule(days){
 if(!permits('fitness')||!Array.isArray(days)||!days.every(n=>Number.isInteger(n)&&n>=0&&n<=6))throw Error('Check the selected days.');
 if(permits('tracker')&&on('nutrition')){
   const scope=engineScope(),t=await openEngine('tracker');
   if(!scope||!permits('fitness')||!on('nutrition')||JSON.stringify(scope)!==JSON.stringify(engineScope())||!t||bridge('tracker')!==t||!sharedTables()||!Array.isArray(schedule()))throw Error('Connect your Google Sheet and sync before changing training days.');
   t.setTrainingDays(days);return;
 }else save('tfc-weekdays-'+F.me().email,days);
 notifyWorkouts();
}
/* Sets entered in the workout that is under way, or null. */
const underWay=train=>{const [n,all]=String(train?.done||'').split('/').map(Number);return n>0&&all?n+' of '+all+' sets':null};
function trainingCard(train){
 const going=underWay(train);
 if(going)return '<section class="box" id="training"><div class="eyebrow">Training</div><h2>'+esc(train.title||train.next||'Workout')+'</h2><p>'+esc(going)+'</p><div class="pair">'+act('workout','Continue workout · '+going,true)+(tidy()?'':act('history','History'))+'</div></section>';
 const last=train?.last,done=last&&last.date===date();
 const days=schedule(),rest=Array.isArray(days)&&days.length>0&&!days.includes(new Date().getDay());
 const next=train?.next||train?.title||'Workouts';
 const title=done?last.name:rest?'Rest day':next;
 const line=done?'✓ Completed today · '+last.count+' sets':rest?'Next workout · '+next:train?.done?train.done+' sets entered':'Open your program to see the next set.';
 return '<section class="box" id="training"><div class="eyebrow">Training</div><h2>'+esc(title)+'</h2><p>'+esc(line)+'</p>'+
   (last?'<small>Last done · '+esc(last.name)+' · '+esc(done?'Today':FitDay(last.date))+'</small>':'')+
   '<div class="pair">'+act(done||rest?'nextWorkout':'workout',done||rest?'Show next workout':'Open workout',!(done||rest))+(tidy()?'':act('history','History'))+'</div></section>';
}
// Only presentation preferences are stored here. Module grants always win.
const canArrange=()=>!essential()&&ready&&keys.includes('today');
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
 
 const rows=[],d=date(),ct=permits('tracker')&&bridge('tracker');
 const task=(key,label,done)=>rows.push({key,label,done});
 if(ct&&(read('ct_meta_v1')?.lastSync||pending()[0])){
   const status=ct.planStatus();
   if(on('weight')&&status.weigh!=null)task('weigh','Weigh in',status.weigh);
   if(on('nutrition')&&day?.day===d)task('logFood','Log your first food',status.food);
   if(on('photos')&&status.photo!=null)task('photo','Progress photos',status.photo);
 }
 if(permits('fitness')&&train?.known&&!train.loading){
   const done=train.last?.date===d,days=schedule(),going=underWay(train);
   if(going)task('workout','Continue workout · '+going,false);
   else if(done||(!done&&days?.includes(new Date().getDay()))){
     task('workout',done?train.last.name:train.next||'Workout',done);
     if(!done)rows.at(-1).skip=ct?.skipped?.();   // null unless Smart Drift looks at workouts
   }
 }
 if(!rows.length)return '';
 const n=rows.filter(r=>r.done).length,all=rows.filter(r=>!r.skip).length;
 return '<section id="day-plan" class="box" aria-label="Today’s plan"><div class="plan-top"><h2>Today’s plan</h2><strong>'+(all?n+' of '+all+' done':'Rest day')+'</strong></div>'+
 rows.map(r=>r.skip?'<div class="plan-line"><div class="plan-step off"><span aria-hidden="true">–</span>'+esc(r.label)+' · skipped</div><button class="plan-skip" data-go="skipWorkout">Undo</button></div>':
 r.skip===false?'<div class="plan-line"><button class="plan-step" data-go="'+r.key+'"><span aria-hidden="true">○</span>'+esc(r.label)+'<b aria-hidden="true">›</b></button><button class="plan-skip" data-go="skipWorkout" aria-label="Skip today’s workout">Skip</button></div>':r.done?'<div class="plan-step done" data-done="'+r.key+'"><span aria-label="Complete">✓</span>'+esc(r.label)+'</div>':
 '<button class="plan-step" data-go="'+r.key+'"><span aria-hidden="true">○</span>'+esc(r.label)+'<b aria-hidden="true">›</b></button>').join('')+'</section>';
}
/* What the workout page knows about today, for Smart Drift. null while it cannot say. */
function workoutState(){
 if(!permits('fitness'))return {train:false,session:'none'};
 const s=bridge('fitness')?.snapshot(),days=schedule(),d=date();
 if(!s||s.loading||s.error||pending()[1])return null;
 if(!s.known)return read('cpb-sessions')?.length?null:{train:false,session:'none'};   // no program yet
 if(!Array.isArray(days))return null;
 return {train:days.includes(new Date().getDay()),session:s.last?.date===d||workoutDays()?.includes(d)?'done':underWay(s)||Object.keys(read('cpb-draft')||{}).length?'started':'none'};
}
async function trainingState(open){if(open&&permits('fitness')&&!bridge('fitness'))await openEngine('fitness');return workoutState()}
let lastState='';
function watchWorkout(){
 const s=on('smartDrift')?JSON.stringify(workoutState()):'';
 if(s!==lastState){lastState=s;if(s)bridge('tracker')?.tellSoon?.()}
}
function driftBox(){
 const d=on('smartDrift')&&permits('tracker')?bridge('tracker')?.drift?.(workoutState()):null;if(!d)return '';
 return '<section class="box" id="drift-note" aria-label="Smart Drift"><h2>'+esc(d.title)+'</h2><p>'+esc(d.body)+'</p>'+act(d.go,d.go==='workout'?'Open Workout':'Open Food',true)+(d.go==='workout'?act('skipWorkout','Skip today’s workout'):'')+act('driftSeen','Not now')+'</section>';
}
/* Changes that are still here after 20 seconds, or that cannot go anywhere right now. */
let waitingFrom=0;
function stuck(){
 if(!pending().some(Boolean)){waitingFrom=0;return false}
 waitingFrom||=Date.now();
 return signedOut()||!navigator.onLine||Date.now()-waitingFrom>20000;
}
/* Weigh in without leaving Today. Waist, body fat and past weigh-ins stay on Progress. */
function weighHere(waist){
 const d=date(),at=s=>read('ct_db_v1')?.tables?.Daily?.[s]?.weight||'';
 modal('<h2>'+(waist?'Add your waist':'Weigh in')+'</h2><form id="weigh-here">'+(waist?'<label for="w-in">Waist at the navel (in)</label><input id="w-in" inputmode="decimal" autocomplete="off">':'')+'<label for="w-lb">Weight (lb)</label><input id="w-lb" inputmode="decimal" autocomplete="off" value="'+esc(at(d))+'"><label for="w-day">Date</label><input id="w-day" type="date" max="'+d+'" value="'+d+'"><p id="w-msg" role="alert"></p><button class="action primary">Save</button></form>'+act('weighFull',waist?'Past weigh-ins and body fat':'Add waist or body fat'));
 const lb=$('#w-lb'),day=$('#w-day'),first=$('#w-in')||lb;first.focus();first.select();
 day.onchange=()=>{lb.value=at(day.value)};
 $('#weigh-here').oninput=()=>{$('#w-msg').textContent=''};
 $('#weigh-here').onsubmit=async e=>{
   e.preventDefault();
   const save=e.submitter||$('#weigh-here button');save.disabled=true;
   try{
     const b=await openEngine('tracker');
     if(!permits('tracker'))throw Error('Weigh-ins are paused.');
     b.saveWeight(day.value,lb.value,$('#w-in')?.value);announce(waist?'Waist saved':'Weigh-in saved');dialog.close();if(route==='today')today();
   }catch(err){if($('#w-msg'))$('#w-msg').textContent=err.message;save.disabled=false;first.focus()}
 };
}
/* One orange button on Today: signing in when something waits, then a workout under way, then food. */
function leadAction(){
 
 const all=[...page.querySelectorAll('.action.primary')],first=q=>all.find(b=>b.matches(q)),lead=first('[data-go=login]')||(underWay(bridge('fitness')?.snapshot())&&first('#training .action'))||all[0];
 for(const b of all)if(b!==lead)b.classList.remove('primary');
}
/* Ask the Coach, first thing on Today (switch: tidyLayout). */
function askBar(){
 const l=barLine();
 return '<button type="button" class="ask-bar" data-go="ask"'+(l?' data-ask="'+esc(l.ask)+'"':'')+'><svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+FitSettings.ICON.chat+'"/></svg><span><b>Ask the Coach</b><small>'+esc(l?.text||(askMore()?'What lifts are stalled?':'What was my average weight?'))+'</small></span><i aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6"/></svg></i></button>';
}
/* The one line in the bar (switch: coachInsight), worked out from what is already open on this phone. It never opens or loads anything. */
let coachLine=null,lineTimer=0,askFirst='';
const lineOwner=()=>{const at=coachScope();return at&&at+date()};
const barLine=()=>insightOn()&&coachLine?.key===lineOwner()&&coachLine.line||null;
function findLine(){
 clearTimeout(lineTimer);if(!insightOn()||coachLine?.key===lineOwner()&&Date.now()-coachLine.at<60000)return;
 lineTimer=setTimeout(()=>{
   if(route!=='today'||!insightOn()||dialog.open)return;
   const key=lineOwner(),can=coachCan();let line=null;if(!key)return;
   if((can.weight||can.food)&&!bridge('tracker')||can.training&&!bridge('fitness'))return;
   try{line=CoachInsight.line(coachLog(can,bridge('tracker'),bridge('fitness')))}catch{}
   coachLine={key,line,at:Date.now()};
   const bar=page.querySelector('.ask-bar');if(!bar||route!=='today')return;
   const next=document.createElement('template');next.innerHTML=askBar();
   bar.querySelector('small').textContent=next.content.querySelector('small').textContent;
   if(line)bar.dataset.ask=line.ask;else delete bar.dataset.ask;
 },400);
}
let lastWater;
let ringFood=null;
const ringOwner=()=>JSON.stringify([F.me()?.email,G.owner()?.id,date()]);
function macroFood(source,ids,before){
 if(!permits('tracker')||source!==frames.tracker?.contentWindow||!on('macroRings')||meterKind()!=='macros'||before?.day!==date()||!ids?.length)return;
 const day=bridge('tracker')?.snapshot().day;
 if(FitMacros.met(FitMacros.model(day))&&!FitMacros.met(FitMacros.model(before)))ringFood={key:ringOwner(),id:ids[0],at:Date.now()};
}
function paintMacro(day){
 const slot=page.querySelector('.macro-ring-slot');
 if(!slot){FitMacros.stop();return}
 const key=ringOwner(),fresh=ringFood?.key===key&&Date.now()-ringFood.at<120000&&bridge('tracker')?.logged()?.some(e=>e.id===ringFood.id);
 ringFood=null;
 FitMacros.mount(slot,FitMacros.model(day),key,!!fresh,root.dataset.theme==='light',root.dataset.motion==='off'||matchMedia('(prefers-reduced-motion: reduce)').matches,()=>ready&&route==='today'&&permits('tracker')&&on('macroRings')&&meterKind()==='macros'&&ringOwner()===key);
}
function today(){
 let water;
 const useRings=meterKind()==='macros'&&!!read('ct_meta_v1')?.lastSync;
 const cards={};
 const ct=permits('tracker'),fit=permits('fitness'),day=bridge('tracker')?.snapshot().day,train=bridge('fitness')?.snapshot();
 const name=ls.getItem('fitco-name')||F.me().name?.split(' ')[0]||'';
 const fresh=freshMessage(),label=new Date().toLocaleDateString(undefined,{weekday:'long',month:'short',day:'numeric'});
 let h=fresh?'<div class="eyebrow">'+esc(label)+'</div><h1 class="fresh-welcome"></h1>':head(label,trainingWelcome()?withName(trainingWelcome(),name):(name?'Hi, '+name:'Today'));
 if(tidy()&&canAsk())h+=askBar();
 if(unfinished()){
   h+='<section class="box"><h2>Finish setting up</h2><p>Part of your setup has not reached your Google Sheet yet. Your answers are safe on this phone.</p>'+act('setup','Finish setup',true)+'</section>';
 }else if(isNew()){
   h+='<section class="box"><h2>Set up The Fit Company</h2><p>A few questions, then your targets and first workout are ready.</p>'+act('setup','Get started',true)+'</section>';
 }else if(ct&&bridge('tracker')&&!read('ct_meta_v1')?.lastSync||fit&&train&&!train.known&&!train.loading){
   h+='<section class="box"><h2>Get connected</h2><p>Use the same Sheet for food and training. Set up once or reconnect existing data.</p>'+(ct&&bridge('tracker')&&!read('ct_meta_v1')?.lastSync?act('ctSetup','Set up food and progress',true):'')+(fit&&train&&!train.known?act('fitSetup','Set up workouts'):'')+'</section>';
 }
 if(ct&&on('nutrition')&&!day){
   const failed=frames.tracker?.engineState==='failed';
   cards.nutrition='<section class="box"><h2>'+(failed?'Food is unavailable':'Opening Food…')+'</h2>'+act('food',failed?'Try Food again':'Open Food',true)+'</section>';
 }else if(ct&&on('nutrition')){
   const k=day?.totals?.kcal||0,p=day?.totals?.protein||0,left=day?.remaining?.kcal;
   const target=left==null||!read('ct_meta_v1')?.lastSync?0:Math.max(k+left,day?.targets?.kcalHigh||0);
   const remaining=target-k;

   cards.nutrition=`<section class="box hero"><div class="eyebrow">Nutrition</div>${phaseSummary(day)}<b>${Math.round(k).toLocaleString()}</b> kcal logged ${target>0?`<progress aria-label="Calories logged" class="calorie-meter" style="--fill:${calorieColor(k/target*100)}" max="${+target}" value="${Math.max(0,k)}"></progress>`:''}<small>${Math.round(p)} g protein ${target>0?' · '+Math.round(Math.abs(remaining))+' kcal '+(remaining<0?'over':'left'):''}</small>${targets(day,useRings&&FitMacros.model(day).length>0)}${act('logFood','Log food',true)}</section>`;
 }
 if(ct&&day&&cards.nutrition&&meterKind()!=='bar'){
   const box=document.createElement('div');box.innerHTML=cards.nutrition;
   const meter=box.querySelector('progress');
   if(meter||useRings&&FitMacros.model(day).length){
     const logged=meter?+meter.getAttribute('value'):day.totals.kcal||0,max=meter?.max||0,left=max-logged,percent=(meter?.position||0)*100;
     const gauge=document.createElement('div');gauge.className='waterline';
     const fluid=meterKind()==='water';
     if(fluid)water={key:prefKey('meter')+new Date().toDateString(),percent};
     const rings=useRings&&FitMacros.model(day).length;
     if(rings)gauge.classList.add('macro-waterline');
     const fallback=rings?gauge242('ring',logged,max):'';
     gauge.innerHTML=rings?'<div class="macro-ring-slot"><div class="macro-fallback">'+fallback.slice(0,fallback.indexOf('<div class="cal-summary'))+'</div><div class="macro-number" hidden><b>'+Math.round(logged).toLocaleString()+'</b> kcal logged</div></div>'+fallback.slice(fallback.indexOf('<div class="cal-summary')):meterKind()!=='water'?gauge242(useRings?'ring':meterKind(),logged,max):`<div class="bubble${fluid?' fluid':''}" style="--level:${percent}%"><i>${fluid&&percent>0&&percent<100?surface():''}</i><b>${Math.round(logged).toLocaleString()}</b>kcal logged</div><div><strong>${Math.round(Math.abs(left)).toLocaleString()} kcal</strong><br>${left<0?'over':'remaining'}<br>of ${Math.round(meter.max).toLocaleString()} kcal</div>`;
     const old=box.querySelector('.hero>b');old.nextSibling.remove();old.replaceWith(gauge);
     if(meter){meter.hidden=true;if(max>0)box.querySelector('.targets>div:first-child')?.remove();if(box.querySelector('.targets'))meter.nextElementSibling.hidden=true;}
     cards.nutrition=box.innerHTML;
   }
 }
 if(fit&&!train){
   const failed=frames.fitness?.engineState==='failed';
   cards.training='<section class="box"><h2>'+(failed?'Workouts are unavailable':'Opening Workouts…')+'</h2>'+act('workout',failed?'Try Workout again':'Open Workout',true)+'</section>';
 }else if(fit&&(train?.known||pending()[1]))cards.training=trainingCard(train);
 if(ct&&(on('weight')||on('photos'))){
   const w=read('ct_db_v1')?.tables?.Daily?.[date()]?.weight;
   cards.progress='<section class="box"><div class="eyebrow">Progress</div><div class="pair">'+(on('weight')?act('weigh',w?'Weight · '+w+' lb':'Weigh in'):'')+(on('photos')?act('photo','Take photos'):'')+'</div></section>';
 }
 if(on('smartReminders')&&read('fitco-dismiss')!==date()&&stuck()&&!frames.tracker?.contentWindow.Checkins?.silent())h+='<div class="box">Changes are waiting on this phone.'+(!signedOut()?act('sync','Review sync'):act('login','Sign in to upload',true))+act('dismiss','Dismiss for today')+'</div>';
 cards.signals=signals(!progressModes().some(k=>k==='cut'||k==='insights'));
 // Preserve an expanded Signals graph when background refresh replaces the page.
 const expanded=page.querySelector('.sig details[open]')!=null;
 page.innerHTML=h+driftBox()+dailyPlan(day,train)+todayCards(cards);
 if(fresh){const title=page.querySelector('.fresh-welcome');FG.paint(title,fresh);FG.fit(title)}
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
 paintMacro(day);
 if(tidy())findLine();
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
function profile(){
 return modal('<h2>Your profile</h2><label class="rule">First name<input id="first-name" maxlength="30" autocomplete="given-name" value="'+esc(ls.getItem('fitco-name'))+'"></label><p>Signed in as <b>'+esc(F.me().email)+'</b></p><p>Your food, weight and workouts are saved in a private Google Sheet in this account.</p>'+act('sync','Account and sync')+(tidy()?act('leave','Leave The Fit Company'):''));
}
const menuGroups={
 'Notifications':['#ac4249','M5 10a7 7 0 0 1 14 0v4l2 3H3l2-3zM9 20q3 3 6 0'],
 'My plan':['#357850','M4 6h16v15H4z M8 3v5m8-5v5M4 11h16M8 15l3 3 5-5'],
 'My profile':['#86519d','M12 3a4 4 0 1 0 .1 8A4 4 0 0 0 12 3 M4 21a8 7 0 0 1 16 0'],
 'Help & support':['#4169b2','M12 3a9 9 0 1 0 .1 18A9 9 0 0 0 12 3 M9 10a3 3 0 1 1 4 2.8L12 14M12 17h.1'],
 'Coach tools':['#ae581d','M3 20h18M5 16v-4m7 4V4m7 12V8'],
 'Account settings':['#52627c','M4 6h4m4 0h8M4 12h10m4 0h2M4 18h4m4 0h8M8 4h4v4H8zM14 10h4v4h-4zM8 16h4v4H8z']
};
// The three settings people look for most, one tap from More.
/* ---- settings page (flag: settingsList). Each setting has one row. Rows with hint:1 only show up in search. ---- */
const installedHere=()=>window.matchMedia?.('(display-mode: standalone)')?.matches||navigator.standalone===true;
/* Ask the Coach (switches: askCoach, coachQuestions, coachWording): only with your own records, from the Sheet this account is linked to. */
const ownLog=()=>!essential()&&!!link()&&G.owner()?.email===F.me()?.email;
const coachCan=()=>({weight:permits('tracker')&&on('weight'),food:permits('tracker')&&on('nutrition'),training:permits('fitness')&&on('workouts'),...(on('coachInsight')&&on('dailyBurn')&&permits('tracker')&&on('weight')&&on('nutrition')&&{burn:true})});
const askMore=()=>on('coachQuestions')&&ownLog()&&Object.values(coachCan()).some(Boolean);
const insightOn=()=>askMore()&&on('coachInsight');
/* One fence for everything the smarter Coach reads or shows (switch: coachInsight). The scope names the account, the Sheet and what this
   person may open. It is empty when any of those don't agree. The number goes up at every change, so leaving and coming back is a new scope too. */
let coachEpoch=0,coachSeen='';
function coachScope(){
 const who=F.me()?.email,id=G.owner()?.id,own=insightOn()&&!X.leavePending()&&who&&id&&G.sheet(link())===id&&read('fitco-flags-owner')===who;
 const now=own?JSON.stringify([who,id,coachCan(),tidy()]):'';
 if(now!==coachSeen){coachSeen=now;coachEpoch++}
 return now&&coachEpoch+' '+now;
}
/* Called whenever the account, the Sheet or the switches may have moved: an answer or a line from before does not stay on the screen. */
function coachWatch(){
 coachScope();globalThis.FitCoach?.recheck?.();
 const bar=page.querySelector('.ask-bar[data-ask]');
 if(bar&&!barLine()){const next=document.createElement('template');next.innerHTML=askBar();bar.querySelector('small').textContent=next.content.querySelector('small').textContent;delete bar.dataset.ask}
}
window.addEventListener('storage',coachWatch);
const canAsk=()=>askMore()||permits('tracker')&&on('askCoach')&&on('weight')&&ownLog();
function askCoach(){
 if(!canAsk())return go('more');
 const who=F.me().email;
 const more=insightOn()?{insight:CoachInsight,first:askFirst,fence:coachScope}:{};askFirst='';
 if(askMore())return askAnything(who,more);
 FitAsk.open({modal,esc,today:date,say:FitDay,load:async()=>{
   const t=await openEngine('tracker');
   if(!canAsk()||F.me().email!==who||!t)throw Error('Your weigh-ins are not available right now.');
   return t.weighIns();
 }});
}
/* Each engine must have been opened for this account and must be reading this Sheet. Otherwise its rows belong to somebody or somewhere else. */
function coachOwn(m,b){const el=frames[m],[who,id]=el?.coachFor||[];if(el&&!id&&who===F.me()?.email)el.coachFor=[who,G.owner()?.id];if(!b||JSON.stringify(el?.coachFor)!==JSON.stringify([F.me()?.email,G.owner()?.id])||b.coachSheet()!==G.owner().id)throw Error('Your log is not available right now.')}
function coachLog(can,t,f){
 if(insightOn()){if(can.weight||can.food)coachOwn('tracker',t);if(can.training)coachOwn('fitness',f)}
 const body=can.weight||can.food?t?.coachData():undefined,training=can.training?f?.coachData():undefined,days=schedule();
 if((can.weight||can.food)&&!body||can.training&&!training)throw Error('Your log is not available right now.');
 if(training)training.perWeek=Array.isArray(days)&&days.length?days.length:Math.min(7,training.days);
 return {today:date(),can,weighIns:body?.weighIns||[],body,burn:can.burn&&t.coachBurn?.()||null,food:body?.food,training,patterns:training&&TrainingSignals.patterns(date(),f.recovery())?.muscles};
}
function askAnything(who){
 const more=arguments[1];   // {insight,first} when coachInsight is on
 const same=()=>{if(!askMore()||F.me().email!==who)throw Error('Your log is not available right now.')};
 FitCoach.open({modal,esc,today:date,say:FitDay.short,can:coachCan,...more,load:async()=>{
   same();const can=coachCan(),t=can.weight||can.food?await openEngine('tracker'):null,f=can.training?await openEngine('fitness'):null;same();
   return coachLog(can,t,f);
 },wording:{
   // Paused: preserve existing consent unless this person explicitly forgets it.
   // Never acquire permission or send a question from this hook.
   choice:()=>F.me()?.email===who?FitcoConsent.get().ask:null,
   revoke:()=>{if(F.me()?.email===who&&ownLog())FitcoConsent.save({ask:0})}
 }});
}
function settingsSections(){
 const ct=permits('tracker'),fit=permits('fitness'),basic=essential(),food=ct&&on('nutrition');
 return [
  {title:'Your plan',rows:[
    fit&&!basic&&{id:'days',go:'days',icon:'calendar',label:'Training days',words:'schedule weekdays rest week'},
    canPhase()&&{go:'diet',icon:'target',label:'Daily targets',words:'phase diet cut mini minicut maintenance lean bulk macros calories protein carbs fat goal'},
    fit&&!basic&&{id:'program',go:'program',icon:'barbell',label:'Program and exercises',words:'workouts library swap template block'},
    fit&&!basic&&on('adaptiveTraining')&&{go:'progression',icon:'rise',label:'Progression',words:'adaptive automatic assisted volume specialization sets feedback weight reps'},
    ct&&on('reminders')?{go:'notifications',icon:'bell',label:'Reminders',words:'notifications push alerts time weigh-in photo missed quiet hours snooze'+(on('coachNudge')?' coaches nudge own custom message':'')+(on('smartDrift')?' smart drift evening check':'')}:onlyWorkoutAlerts()&&{go:'workoutAlerts',icon:'bell',label:'Reminders',words:'notifications push alerts time missed'}]},
  {title:'App',rows:[
    {go:'prefs',icon:'half',label:'Appearance',words:'theme dark light color accent background motion gauge calorie display greeting welcome start screen black night'},
    canArrange()&&{go:'layout',icon:'cards',label:'Customize Today',words:'cards order home screen arrange'},
    ct&&!basic&&{go:'ctAdmin',icon:'fork',label:'Food settings',words:'nutrition progress photo reading custom foods bookings maintenance days data export'},
    fit&&{go:'fitAdmin',icon:'sliders',label:basic?'Workout preferences':'Workout settings',words:'timer rest checks vibration counter block target preferences'},
    !(installedHere())&&{go:'install',icon:'phone',label:'Install the app',words:'home screen add download'}]},
  {title:'Your data',rows:[
    canAsk()&&{go:'ask',icon:'chat',label:'Ask the Coach',words:'question average weight days weeks mean kg pounds'+(askMore()?' stalled plateau mev mrv sets volume exercises macros protein calories best lift workout':'')},
    {go:'sync',icon:'cloud',label:'Sync',words:'sign in upload waiting offline storage diagnostics connection account'},
    (ct||fit)&&{id:'sheet',go:ct?'ctSetup':'fitSetup',icon:'sheet',label:'Google Sheet',words:'connect link share coach reconnect set up drive'},
    fit&&{go:'history',icon:'clock',label:'Workout history',words:'past fix delete missed log'},
    {go:'privacy',icon:'shield',label:'Privacy',words:'policy delete data age'},
    ct&&fit&&{go:'fitSetup',icon:'sheet',label:'Connect workouts',words:'google sheet reconnect set up',hint:1},
    {go:'retry',icon:'cloud',label:'Sync now',words:'upload refresh',hint:1},{go:'refresh',icon:'update',label:'Refresh access',words:'coach enabled modules permission',hint:1}]},
  {title:'Help',rows:[
    {go:'wiki',icon:'help',label:'Help Center',words:'guide how to tour what is new questions'},
    {go:'website',href:'https://fitco.jsho27.workers.dev',icon:'help',label:'The Fit Company website',words:'website coaching contact'},
    {go:'report',icon:'flag',label:'Report a problem',words:'bug support contact feedback broken'},
    {go:'updates',icon:'update',label:'Check for updates',words:'version new release'},
    ...[ct&&['ctNew','What’s new in food and progress'],fit&&['fitNew','What’s new in workouts'],ct&&['ctTour','Food and progress tour'],fit&&['fitTour','Workout tour'],ct&&['ctHelp','Food and progress help'],fit&&['fitHelp','Workout help']].filter(Boolean).map(([go,label])=>({go,label,icon:'help',hint:1}))]},
  F.isAdmin()&&{title:'Coach tools',rows:[
    {go:'invite',icon:'invite',label:'Invite a client',words:'new friend person link'},{go:'people',icon:'people',label:'People & features',words:'and clients access flags switches permissions'},
    supportAllowed()&&{go:'support',icon:'inbox',label:'Support inbox',words:'reports problems'},{go:'logs',icon:'list',label:'Activity log',words:'invites errors history'},
    ct&&{go:'ctChecks',icon:'check',label:'Check food and progress',words:'run tests qa tracker'},fit&&{go:'fitChecks',icon:'check',label:'Check workouts',words:'run tests qa fitness'}]},
  {title:'',rows:[{go:'logout',icon:'out',label:'Sign out',tone:'danger',words:'log out account'},{go:'leave',icon:'leave',label:'Leave The Fit Company',tone:'danger',words:'delete remove account'}]}
 ].filter(Boolean).map(s=>({...s,rows:s.rows.filter(Boolean)})).filter(s=>s.rows.length);
}
/* What each setting is right now. Anything unknown stays blank instead of guessing. */
function settingsValues(){
 const t=bridge('tracker'),f=bridge('fitness'),v={},short=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'],known=!!read('ct_meta_v1')?.lastSync;
 const days=(!on('nutrition')||known)?schedule():null;
 if(Array.isArray(days))v.days=!days.length?'Not set':days.length===7?'Every day':days.length>4?days.length+' days a week':[1,2,3,4,5,6,0].filter(d=>days.includes(d)).map(d=>short[d]).join(', ');
 const day=known?t?.snapshot().day:null;if(+day?.targets?.kcal)v.diet=(day.phaseName?day.phaseName+' · ':'')+Math.round(day.targets.kcal).toLocaleString()+' kcal';
 const s=f?.snapshot();if(s?.known)v.program=s.program||'';
 const r=t?.reminders?.();if(r)v.notifications=r.phone&&r.on?r.on+' on':'Off';
 v.prefs={dark:'Dark',light:'Light',auto:'System',amoled:'Black'}[selectedTheme()]||'';
 const n=pending().reduce((a,b)=>a+b),err=F.status().error||[t,f].some(b=>b?.snapshot()?.error);
 v.sync=!navigator.onLine?(n?'Offline · '+n+' waiting':'Offline'):signedOut()?'Sign in':n?n+' waiting':err?'Check sync':'Up to date';
 v.sheet=link()?'Connected':'Not connected';
 return v;
}
const tidyMenu=()=>FitLayout.menu(settingsSections(),{food:on('nutrition'),body:on('weight'),cards:on('weight')||on('photos'),admin:F.isAdmin(),special:on('specialization'),recovery:on('foodCleanup'),failed:permits('tracker')&&bridge('tracker')?.failed?.()>0});
function settingsPage(){
 const ct=permits('tracker'),fit=permits('fitness'),menu=tidy()?tidyMenu():null,hub=menu&&FitLayout.HUBS[route]?route:'';
 if(hub){
   page.innerHTML=FitSettings.html({sections:menu.hubs[hub],who:false,search:false});paintSettings();paintSupport();
   // A failed upload is only known once Food has opened. Then its row appears, in its place.
   if(hub==='syncHub'&&ct&&!bridge('tracker'))openEngine('tracker').then(()=>{if(route===hub&&bridge('tracker')?.failed?.())settingsPage()}).catch(()=>{});
   return;
 }
 page.innerHTML=FitSettings.html({name:ls.getItem('fitco-name')||F.me().name,email:F.me().email,version:APP_VERSION.split(/[+.]/).slice(0,3).join('.'),search:true,sections:menu?menu.main:settingsSections(),
   notice:(!ct&&!fit?'<p>Ask your coach to turn on your features, then refresh access.</p>'+act('refresh','Refresh access',true):'')+''});
 FitSettings.wire(page);paintSettings();paintSupport();refreshSupport();
 Promise.allSettled(['tracker','fitness'].filter(permits).map(m=>openEngine(m))).then(paintSettings).catch(()=>{});
}
const paintSettings=()=>{if((route==='more'||FitLayout.HUBS[route])&&page.querySelector('.st-group'))FitSettings.values(page,settingsValues())};
dialog.addEventListener('close',paintSettings);
let syncing=null,brief='',briefTimer;
function announce(msg){
 brief=msg;updatePill();clearTimeout(briefTimer);briefTimer=setTimeout(()=>{brief='';updatePill()},2400);
}
async function refreshQuiet(manual=false){
 if(syncing)return syncing;
 if(!ready||dialog.open)return;
 if(!navigator.onLine)return announce('Offline');
 if(signedOut())return manual?syncCenter():announce('Sign in');
 const task=async()=>{
   if(busy())return 'Finish editing';
   let incomplete=false;
   for(const m of ['tracker','fitness'])if(permits(m)){
     let b;try{b=await openEngine(m,manual)}catch{incomplete=true;continue}
     if(!ready||!permits(m)||!b||bridge(m)!==b||b.busy())return 'Try again';
     if(await b.sync(!manual)===false)incomplete=true;
   }
   if(ready&&route==='today'){const y=page.scrollTop;today();page.scrollTop=y}
   return incomplete||pending().some(Boolean)||Object.keys(frames).some(m=>frames[m].engineState==='failed'||bridge(m)?.snapshot()?.error)?'Check sync':'Synced';
 };
 syncing=Promise.resolve().then(task);updatePill();
 let message;
 try{message=await syncing}catch{message='Check sync'}
 finally{syncing=null;announce(message)}
}
function updatePill(){
 status.setAttribute('aria-busy',String(!!syncing));
 if(!ready)return;
 const n=pending().reduce((a,b)=>a+b),err=F.status().error||Object.keys(frames).some(m=>frames[m].engineState==='failed'||bridge(m)?.snapshot()?.error);
 status.textContent=!navigator.onLine?'Offline':signedOut()?'Sign in':n?n+' waiting':err?'Check sync':'Sync';
 if(!navigator.onLine)status.textContent='Offline';else if(syncing)status.textContent='Syncing…';else if(brief)status.textContent=brief;
   status.hidden=status.textContent==='Sync';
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
     if(!A.token()||!navigator.onLine||!permits('tracker'))return;
     const btn=document.createElement('button');btn.textContent='Check delivery';btn.className='action';
     push.append(btn);
     btn.onclick=async()=>{
       if(!permits('tracker')||!on('reminders'))return;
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
 if(signedOut()){
   const known=A.preferredEmail?.();
   h+=act('login',known?'Continue as '+known:'Sign in again',true)+(known?act('chooseLogin','Choose Google account'):'');
 }
 for(const [i,m] of ['tracker','fitness'].entries()){
     if(!permits(m)&&!q[i])continue;
     const b=bridge(m)?.snapshot(),at=i?read('cpb-sync')?.lastAt:read('ct_meta_v1')?.lastSync;
     h+='<div class="box"><b>'+(i?'Workouts':'Food and progress')+' · '+q[i]+' waiting</b><p>'+esc(!permits(m)?'Access paused. Contact your coach.':b?.error||(signedOut()?'Sign in to upload':at?'Last sync '+FitDay.time(at):'No confirmed sync yet'))+'</p></div>';
   }
   h+='<small>'+esc(s.error||'Access checked '+FitDay.time(s.at))+'</small>';
 if(A.mode==='broker'&&!signedOut())h+='<div class="box"><b>Stay signed in</b><p>'+(A.hasSession()?'On. You signed in on '+esc(FitDay(new Date(A.since()||Date.now()).toLocaleDateString('sv-SE')))+'. Google asks again after about a week.':'Sign in once more and this phone stays signed in for about a week.')+'</p>'+(A.hasSession()?'':act('login','Stay signed in',true))+'</div>';
 h+='<div class="box"><b>Data on this phone</b><p id="kept" role="status">Checking…</p></div>';
 if(F.isAdmin())h+='<p>Build '+APP_VERSION+' · '+(navigator.locks?'Single editor':'Check other windows')+'</p>';
 if(!essential()){
   h+='<section class="box" id="health"><h2>Device diagnostics</h2><dl>'+
     '<dt>Storage for this site</dt><dd id="health-space">Checking…</dd>'+
     '<dt>Phone notifications</dt><dd id="health-push">Checking…</dd>'+
     '<dt>Offline access</dt><dd>'+(reg?.waiting?'Update waiting':reg?.active?'Offline files installed':'Installation unconfirmed')+'</dd></dl>'+
     (permits('tracker')&&on('reminders')&&(on('weight')||on('photos')||on('nutrition')||on('workouts'))?act('notifications','Reminder settings'):'')+
     (tidy()?'':act('updates','Check for updates'))+'</section>';
 }
 modal(h+act('retry','Retry sync')+act('refresh','Refresh access'));
 showKept(false);
 if(!essential())inspectHealth();
}
const greetings=['Early morning','Good morning','Good afternoon','Good evening','Late night'];
function prefs(){
 const toggle=(k,l)=>`<label class="rule">${l}<input type="checkbox" data-pref="${k}" ${read(k)?'checked':''}></label>`;
 modal('<h2>Appearance</h2><p>For this phone only.</p><label class="rule">Theme<select id="theme"><option value="dark">Dark</option><option value="light">Light</option><option value="auto">System</option><option value="amoled">AMOLED</option></select></label>'+
 ('<label class="rule">Accent color<select id="accent">'+Object.entries(palette()).map(([k,[name]])=>'<option value="'+k+'">'+name+'</option>').join('')+'</select></label>')+
 (essential()?'':visualPrefs())+(!essential()?toggle('fitco-early','Black background · 9 PM to 6 AM'):'')+(!essential()?toggle('fitco-greet-splash','Show welcome on launch')+'<label class="rule">Start on<select id="first">'+keys.map(k=>'<option value="'+k+'">'+routes[k][0]+'</option>').join('')+'</select></label>':''));
 $('#content').insertAdjacentHTML('beforeend','<details '+(essential()?'hidden':'')+'><summary>Welcome messages</summary>'+['3–7 am','7 am–noon','Noon–5 pm','5–10 pm','10 pm–3 am'].map((l,i)=>'<label class="rule">'+l+'<input data-welcome="'+i+'" maxlength="40" value="'+esc(read('fitco-greet')?.[i]||greetings[i])+'"></label>').join('')+'</details>');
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
const SCREENS={food:'Food',workout:'Workout',cut:'Progress',weigh:'Progress',photo:'Progress',insights:'Progress',trends:'Progress',reports:'Progress',muscles:'Progress',more:'Settings',
 history:'Workout history',diet:'Daily targets',program:'Program and exercises',ctAdmin:'Food settings',fitAdmin:'Workout settings',notifications:'Reminders',workoutAlerts:'Reminders',
 ctSetup:'Google Sheet',fitSetup:'Google Sheet',wiki:'Help Center',...FitLayout.HUBS};
let lit='';
function nameScreen(k,name){
 const title=ready?name||(k==='fitAdmin'&&essential()?'Workout preferences':k==='history'&&tidy()?'Progress':SCREENS[k])||'':'',spot=$('#screen');
 spot.textContent=title;spot.hidden=!title;spot.toggleAttribute('data-long',title.length>12);document.documentElement.toggleAttribute('data-named',!!title);
 // The tab you came from stays lit on the screens inside it.
 const mine=['weigh','photo','reports','trends','insights','muscles',tidy()&&'history'].includes(k)?'cut':FitLayout.HUBS[k]?'more':k,has=x=>[...nav.children].some(b=>b.dataset.go===x);
 if(has(mine))lit=mine;else if(!has(lit))lit='more';
 for(const b of nav.children)b.dataset.go===lit?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current');
}
/* A new screen fades in with a small rise. On a phone set to less motion it just appears (ui.css). */
function arrive(from){
 if(!from||from===route)return globalThis.FitWelcome?.lit();
 const el=panes.hidden?page:panes;
 if(globalThis.FitWelcome?.screen(el,from,route,keys,$('#screen').hidden?$('#home strong'):$('#screen'))||!on('finishing'))return;
 el.classList.remove('arrive');void el.offsetWidth;el.classList.add('arrive');
}
/* ---- workout bar (flag: workoutBar): the workout under way and its rest timer, above the tabs on every other screen ---- */
const goingBar=$('#going');
function paintGoing(){
 const f=ready&&on('workoutBar')&&permits('fitness')&&!['workout','setup'].includes(route)?bridge('fitness')?.snapshot():null;
 const count=underWay(f),left=f?.rest?Math.ceil((f.rest-Date.now())/1000):null;
 goingBar.hidden=!count;if(!count)return;
 const rest=left==null||left<-60?'':left>0?'Rest '+Math.floor(left/60)+':'+String(left%60).padStart(2,'0'):'Rest done',name=f.title||'Workout';
 const html='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+routes.workout[1]+'"/></svg><span><b>'+esc(name)+'</b><small>'+count+'</small></span>'+(rest?'<i'+(left>0?'':' class="up"')+'>'+rest+'</i>':'')+'<u aria-hidden="true">›</u>';
 if(goingBar.innerHTML!==html)goingBar.innerHTML=html;
 goingBar.setAttribute('aria-label','Back to '+name+'. '+count+' done'+(rest?'. '+rest:''));
}
goingBar.onclick=()=>{dialog.close();go('workout')};
setInterval(()=>{if(!document.hidden)paintGoing()},1000);
async function go(k,name){
 if(k!=='today')FitMacros.stop();
 globalThis.FitPR?.stop();
 try{
 if(!k)return;
 if(X.leavePending()&&!['leave','login','chooseLogin','reload','privacy'].includes(k))return;
 if(k==='days')return await go('program','Training days');
 if(k!=='workout'&&route==='workout')bridge('fitness')?.suspend?.();
 if(routes[k])X.closeTop();
 if(routes[k]&&k!==route)for(const m in frames)frames[m].contentDocument?.querySelector('#fx[data-info]')?.remove();   // help left open on another tab
 dialog.close();
 if(k==='reload')return location.reload();
 if(k==='cancelInvite'){ls.removeItem('fitco-invite');return location.reload()}
 if(k==='login'||k==='chooseLogin'){
   const t=await authenticate({chooseAccount:k==='chooseLogin'});await connect(t);
   if(X.leavePending()){leaveScreen();return}if(!ready){showHome(true);offerRestore()}else{accessChanged();go('retry')}return;
 }
 if(k==='privacy')return await privacyPage();
 if(k==='leave'&&X.leavePending())return X.leave();
 if(!ready)return;
 if(k==='logout'){if(await X.ask('Sign out?','Anything not uploaded yet stays on this phone until you sign in again.','Sign out')){await A.signOut();F.signedOut();startScreen()}return}
 if(k==='phase'){if(essential())return go('food');if(!permits('tracker')||!on('nutrition'))return go('more');if(canPhase())return await go('diet');await go('ctAdmin');if(route==='ctAdmin')bridge('tracker')?.reviewPhase?.();return}
 if(k==='restore')return await restore();
 if(k==='privacy')return await privacyPage();
 if(k==='support')return supportInbox();
 if(k==='nextWorkout'){
   if(permits('fitness')){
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
 if(k==='ask')return askCoach();
 if(k==='skipWorkout'){bridge('tracker')?.skipWorkout?.();return today()}
 if(k==='driftSeen'){bridge('tracker')?.driftSeen?.();return today()}
 if(k==='retry')return refreshQuiet(true);
 if(k==='progression'){
   if(!permits('fitness')||essential()||!on('adaptiveTraining'))return go('more');
   await go('fitAdmin','Progression');
   if(route==='fitAdmin'&&!frames.fitness?.hidden)bridge('fitness')?.openProgression?.();
   return;
 }
 if(FitLayout.HUBS[k]&&(!tidy()||!tidyMenu().hubs[k].length))return go('more');
 if(FitLayout.PARTS[k]){
   const [where,part,title]=FitLayout.PARTS[k],m=where==='ctAdmin'?'tracker':'fitness';
   // Only what has a row for this person opens, however it was asked for.
   if(!tidy()||!permits(m)||!Object.values(tidyMenu().hubs).concat(tidyMenu().main).flat().some(s=>s.rows.some(r=>r.go===k)))return go('more');
   await go(where,title);
   if(route===where&&!frames[m]?.hidden)bridge(m)?.openPanel?.(part);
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
   if(signedOut())return syncCenter();
   if(!A.token())await A.ensure();
   if(k==='refresh'){await connect(A.token());accessChanged()}
   else for(const m of ['tracker','fitness'])if(permits(m)){let b;try{b=await openEngine(m,true)}catch{continue}if(b&&bridge(m)===b)await b.sync()}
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
 if(k==='weigh'&&on('weight')&&permits('tracker')&&['today','cut','food'].includes(route))return weighHere();
 if(k==='waist')return on('weight')&&permits('tracker')?weighHere(true):go('cut');
 if(k==='weighFull')k='weigh';
 if(k==='weigh'&&!on('weight')||k==='photo'&&!on('photos')||k==='food'&&!on('nutrition'))k=keys[0];
 if(['cut','reports','trends','muscles'].includes(k)&&!progressModes().includes(k))k=progressModes()[0]||'more';
 if(k==='demo'||k==='exitDemo')return go('more');
 if(k==='signalDetail')return go('insights');
 if(k==='insights'&&tidy()&&progressModes().includes('trends')){await go('trends');if(route==='trends')$('#insight-signals')?.scrollIntoView({block:'start'});return}
 if(k==='insights'&&!progressModes().includes(k))return go('more');
 if(k==='signalDetail'){
   if(!on('signals')||!progressModes().includes('cut'))return;
   await go('cut');
   if(route==='cut')frames.tracker?.contentDocument.querySelector('.sig')?.scrollIntoView({block:'start'});
   return;
 }
 const analysis=k==='insights'||k==='trends'||k==='reports'||k==='muscles';
 const m=/^(fit|program|history|workout)/.test(k)?'fitness':'tracker';
 const engine=!analysis&&!['today','more','wiki','workoutAlerts','setup'].includes(k)&&!FitLayout.HUBS[k];
 if(engine&&!permits(m))k='more';
 const before=route,prev=Object.values(frames).find(el=>!el.hidden);
 const alerts=$('#workout-alerts');if(alerts){alerts.hidden=true;if(!onlyWorkoutAlerts())alerts.remove()}
 if(before!==k&&prev===frames.tracker&&['food','ctSetup'].includes(before))bridge('tracker')?.leaveFood?.();
 if(prev)pos[route]=prev.contentWindow.scrollY;
 if(before==='insights'||before==='reports'||before==='trends'||before==='muscles')page.replaceChildren();
 route=k;routeLaunch++;document.documentElement.dataset.view=k;progressHeader(k);
 nameScreen(k,name);
 panes.hidden=!engine||k==='more';page.hidden=!panes.hidden;
 if(panes.hidden){arrive(before);paintGoing()}
 page.scrollTop=0;
 for(const el of Object.values(frames))el.hidden=true;
 if(k==='setup')return await newPerson();
 if(k==='wiki')return FitWiki.open({host:page,on,admin:F.isAdmin(),features:F.FEATURES,go});
 if(k==='workoutAlerts'){if(!onlyWorkoutAlerts())return go('more');page.textContent='Opening reminder settings…';await openAlerts(true);return}

 if(k==='insights'){
   const owner=F.me()?.email;
   try{await Promise.all(['tracker','fitness'].filter(permits).map(m=>openEngine(m)))}catch(e){if(route===k&&owner===F.me()?.email)page.textContent=e.message;return}
   if(route!==k||owner!==F.me()?.email||G.owner()?.email!==owner||!progressModes().includes(k))return;
   page.innerHTML=signals(true);
   return;
 }
 if(k==='muscles')return await showMuscles();
 if(analysis)return await showAnalysis(k);
 if(k==='more'||FitLayout.HUBS[k])return settingsPage();
 if(k==='today'){
   if(coachLine)coachLine.at=0;   // look again on each visit; the last line shows until then
   today();
   const launch=routeLaunch,paint=()=>{if(route==='today'&&launch===routeLaunch&&!page.contains(document.activeElement)&&!dialog.open)today()};
   const engines=['tracker','fitness'].filter(permits).map(m=>openEngine(m).then(b=>{paint();return b},e=>{paint();throw e}));
   try{await Promise.any(engines)}catch{} // One healthy engine must not wait for its sibling to reveal Today.
   paint();return;
 }
 if(m==='fitness'&&permits('tracker'))openEngine('tracker').catch(()=>{});
 const launch=routeLaunch;
 const current=()=>route===k&&launch===routeLaunch&&permits(m);
 let b;
 try{b=await openEngine(m,true)}catch(e){
   if(current()){
     const failed=frames[m],held=failed?.engineFinished&&!retryableEngine(m,failed);
     panes.hidden=true;page.hidden=false;page.innerHTML=head('Connection',m==='tracker'?'Food could not open':'Workout could not open')+'<p>'+esc(held?'This screen could have unfinished changes. Nothing was discarded. Close and reopen FitCo when connected.':e.message)+'</p>'+act(k,'Try again',true)
   }
   return;
 }
 if(!current()||!b||bridge(m)!==b)return;
 if(!/Setup|Help|New|Tour/.test(k)&&
   (m==='tracker'?!read('ct_meta_v1')?.lastSync&&!pending()[0]:!b.snapshot().known&&!pending()[1])){
   if(isNew()||unfinished())return go('setup');
   panes.hidden=true;page.hidden=false;nameScreen('setup');
   page.innerHTML=head('Welcome',m==='tracker'?'Set up food and progress':'Set up workouts')+'<p>Connect your Sheet before logging. If you already have one, use its link.</p>'+act(m==='tracker'?'ctSetup':'fitSetup','Get started',true)+act('retry','Check sync');
   return;
 }
 const el=frames[m],win=el.contentWindow;el.hidden=false;arrive(before);paintGoing();
 if(m==='tracker'){
   const view=win.document.querySelector('#view');
   if(view)view.hidden=k==='ctSetup';
   const qbar=win.document.querySelector('#qbar');if(qbar)qbar.hidden=k==='ctSetup';
 }
 if(m==='tracker'&&on('nutrition')===false&&k==='ctSetup')b.show('cut');
 const tab=k==='diet'?'diet':k==='notifications'?'notifications':k.endsWith('Admin')?'admin':m==='tracker'?(k==='food'?'food':'cut'):k==='history'?'history':k==='program'?'program':'workout';
 if((before!==k||k==='workout')&&!(k==='ctSetup'))b.show(tab);
 // Let the browser lay out a restored iframe before setting its scroll position.
 const under=k==='workout'&&before!==k&&pos.workout>0&&parseInt(b.snapshot().done,10)>0;
 if(under){
   const at=pos.workout,back=()=>win.scrollTo({top:at,left:0,behavior:'instant'});
   el.getBoundingClientRect();back();
   requestAnimationFrame(()=>{if(route===k&&!el.hidden)back()});
 }else {
   el.getBoundingClientRect();
   win.scrollTo({top:0,left:0,behavior:'instant'});
   if(!['photo','weigh','ctAdmin'].includes(k))requestAnimationFrame(()=>{
     if(route===k&&!el.hidden)win.scrollTo({top:0,left:0,behavior:'instant'});
   });
 }
 if(k.endsWith('Setup')){
   await b.setup();
   if(route!==k)return;
   // If enrollment is canceled, return to the access screen before accepting new edits.
   const form=win.document.querySelector(m==='tracker'?'#suGo':'#su-go');
   if(form){
     const closed=()=>{
       if(route!==k||!form.isConnected||!form.getClientRects().length){
         clearInterval(check);observer?.disconnect();
         if(route===k&&ready){if(trail.length)stepBack(true);else go('more');updatePill()}
       }
     };
     // A DOM observer runs before paint, including on dismiss via the sheet backdrop.
     const check=setInterval(closed,250);
     const observer=new MutationObserver(closed);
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
 if(!F.isAdmin()||!permits(m))return warn('Checks are disabled.');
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
function onlyWorkoutAlerts(){return permits('fitness')&&!permits('tracker')&&on('reminders')&&on('workerControls')}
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
   if(!ready||!on('reminders')||!permits('fitness')||!on('workerControls')||!A.token())return;
   try{
    const b=permits('tracker')?await openEngine('tracker'):await openAlerts(false);
    if(ready&&permits('fitness'))await b?.refreshReminders?.()
   }catch{if(ready)updatePill()}
 },650)
}
window.addEventListener('fit-workout-changed',()=>{freshMessage();if(route==='today')today();notifyWorkouts()});
function leaveScreen(){
 FitMacros.stop();ringFood=null;
 ready=false;FitModularScenes.dispose();routeLaunch++;route='leave';panes.hidden=nav.hidden=true;page.hidden=false;status.hidden=true;
 reveal();page.innerHTML=head('The Fit Company','Removal incomplete')+'<p>Local data is kept. Sign in with your original account and resume removal.</p>'+act('login','Sign in')+act('leave','Resume removal',true);
}
async function freezeLeave(){
 if(syncing||busy())throw Error('Finish syncing and editing first.');
 leaveScreen();
 await activeRefresh;await G.driftDrain();
 for(const b of Object.values(frames))await b.contentWindow?.TrackerBridge?.drainAlerts?.();
 await $('#workout-alerts')?.contentWindow?.TrackerBridge?.drainAlerts?.();
 panes.replaceChildren();for(const k in frames)delete frames[k];
}
function prMoment(source,id,records){
 const owner=F.me()?.email,eligible=()=>ready&&!!owner&&F.me()?.email===owner&&G.owner()?.email===owner&&read('fitco-flags-owner')===owner&&source===frames.fitness?.contentWindow&&route==='workout'&&!X.leavePending()&&on('prMoment')&&on('prCheers');
 if(eligible())globalThis.FitPR?.start(id,records,eligible);
}
function sheetSessions(){
 if(!engineScope())return null;
 if(!permits('tracker'))return [];
 const tables=sharedTables(),b=bridge('tracker');
 if(tables&&b?.coachSheet?.()===G.owner()?.id)return b.sheetSessions();
 const rows=tables?.Workouts;
 if(!rows||typeof rows!=='object'||Array.isArray(rows))return null;
 const valid=Object.values(rows);
 if(valid.some(w=>!w||!/^\d{4}-\d{2}-\d{2}$/.test(w.date||'')))return null;
 const flag=v=>v===true||/^(true|yes|y|1|x|✓)$/i.test(String(v??'').trim());
 return valid.map(w=>({date:w.date,name:String(w.session||''),done:flag(w.completed),main:flag(w.mainSetsDone),noDrops:flag(w.dropsSkipped)})).sort((a,b)=>b.date.localeCompare(a.date));
}
window.FitcoShell={engineStarted,permitsEngineFrame,sharedTrackerChanged,sheetSessions,macroFood,prMoment,freezeLeave,canFreezeLeave:()=>!syncing&&!busy(),trainingState,permitsReminderFrame:w=>onlyWorkoutAlerts()&&w===$('#workout-alerts')?.contentWindow,workoutDays,schedule,scheduleWritable,setSchedule,signals,refreshQuiet,permits,authenticate,runChecks,finish,busy,updates,go};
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
 const active=ready&&trail.length>0;
 headerBack.hidden=!active||dialog.open;
 modalBack.hidden=!active||!dialog.open||!dialogKey;
}
function clearPath(){trail.length=0;dialogKey='';paintBack()}
function snapshotMenu(){
 return {key:dialog.open?dialogKey:route,top:dialog.open?dialog.scrollTop:page.scrollTop,
   query:$('#search')?.value||'',folders:[...page.querySelectorAll('.folder details')].map(x=>x.open)};
}
async function followMenu(button){
 const key=button.dataset.go;
 if(!ready)return go(key);
 const isTab=nav.contains(button)||$('#progressSwitch').contains(button)||keys.includes(key);
 if(isTab){clearPath();return go(key)}
 const prev=snapshotMenu();
 const nested=['prefs','profile','progression','ctSetup','fitSetup','ctAdmin','fitAdmin','notifications','diet','history','wiki','program','days','sync','layout','people','logs','support','workoutAlerts','updates','ctChecks','fitChecks',...Object.keys(FitLayout.HUBS),...Object.keys(FitLayout.PARTS)];
 if((nested.includes(key)||FitLayout.HUBS[prev.key]&&/(Help|New|Tour)$/.test(key))&&prev.key&&prev.key!==key){
   trail.push(prev);if(trail.length>10)trail.shift();
 }
 dialogKey="";
 await go(key);
 if(key==='retry'&&dialog.open&&prev.key==='more')trail.push(prev);
 dialogKey=dialog.open?key:'';
 paintBack();
}
async function stepBack(skipInner=false){
 if(restoring)return;
 if(dialog.open&&F.personBack())return;
 if(!dialog.open&&!skipInner){
   for(const [m,el] of Object.entries(frames)){
     if(el&&!el.hidden&&bridge(m)?.backLayer?.())return;
   }
 }
 const prev=trail.pop();
 if(!prev){if(dialog.open)dialog.close();else go(homeRoute());paintBack();return}
 restoring=true;
 if(tidy())for(const m in frames)bridge(m)?.closeNote?.();   // a help note does not wait on the screen it was opened over
 try{
   if(route==='ctSetup'&&!frames.tracker?.hidden)bridge('tracker')?.leaveFood?.();
   if(['prefs','profile','sync'].includes(prev.key)&&route!=='more')await go('more');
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
 if(trail.length&&dialogKey){e.preventDefault();stepBack()}
});
dialog.addEventListener('close',()=>{
 if(!dialog.open&&!restoring&&dialogKey){while(trail.length&&trail.at(-1).key!==route)trail.pop();trail.pop();dialogKey='';paintBack()}
});
document.addEventListener('click',e=>{const b=e.target.closest('[data-go]');askFirst=b?.dataset.ask||'';if(b)followMenu(b)});
status.onclick=()=>go('sync');
window.addEventListener('online',updatePill);window.addEventListener('offline',updatePill);
let touch;
page.addEventListener('touchstart',e=>{
 touch=null;
 if(!ready||!on('gestures')||page.scrollTop>0||dialog.open||e.touches.length!==1||e.target.closest('button,input,select,textarea'))return;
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
/* Phones keep the app open in the background for days, and the browser itself only looks for an update when a page is opened.
   So look again on coming back, at most every 10 minutes. After "Later" the note stays away for four hours. */
let looked=Date.now(),later=0;
function lookForUpdate(){if(reg&&!document.hidden&&navigator.onLine&&Date.now()-looked>=6e5)updates()}
document.addEventListener('visibilitychange',lookForUpdate);window.addEventListener('online',lookForUpdate);setInterval(lookForUpdate,9e5);
async function updates(manual){
 try{
   looked=Date.now();if(manual)later=0;
   if(!reg)throw Error('Offline updates unavailable. Check your connection and reopen.');
   await reg.update();if(manual)modal('<h2>App update</h2><p>'+esc(reg.waiting||reg.installing?'An update is available. Close this message to continue.':'Current build · '+APP_VERSION)+'</p>');offer();
 }catch(e){if(manual)warn(e)}
}
function offer(){
 if(!reg?.waiting||!ready||Date.now()-later<144e5)return;
 const u=$('#update');u.hidden=false;u.innerHTML='Update ready <button>Apply</button><button>Later</button>';
 u.lastChild.onclick=()=>{later=Date.now();u.hidden=true};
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
 if(X.leavePending()){leaveScreen();return}
 const cached=!!G.owner()?.email&&G.owner().email===F.me()?.email&&read('fitco-flags-owner')===F.me()?.email&&!read('fitco-invite');
 const renews=!A.token()&&cached&&A.mode==='broker'&&A.hasSession();   // stays signed in: open now, renew behind the scenes
 if(!renews&&(!A.token()||!navigator.onLine)){if(!cached){startScreen(A.lastError()&&A.lastError()!=='expired'?'Sign-in did not finish. Tap Continue with Google to try again.':undefined);welcome();return}}
 else if(cached){
   /* This phone already passed the account check. Open from saved data now, so weak signal cannot lock anyone out,
      and check again in the background. Uploads still wait for the check (guard.js). */
   showHome(true);
   (renews?A.ensure():Promise.resolve(A.token())).then(connect).catch(e=>{
     if(renews&&!A.token()&&F.me())return updatePill();   // signed out or no signal: the pill says so, nothing on this phone is lost
     const signal=!e.code&&/^(TypeError|AbortError|TimeoutError)$/.test(e.name)||e.message===F.status().error||/^Cannot verify Google account/.test(e.message);
     if(signal&&F.me()){if(ready)announce('Weak signal. Changes stay on this phone');return}
     startScreen(e.message||'Check your connection.');
   });
   return;
 }else await connect(A.token());
 showHome(true);offerRestore();
 if(A.lastError()&&A.lastError()!=='expired')announce('Sign-in did not finish');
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
function topUp(){if(leaving)return;try{while(spare<2){history.pushState({fcBack:spare+1},'');spare++}}catch(_){}}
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
 if(leaving||spare<1)return;
 spare--;
 if(globalThis.FitPR?.stop())return;
 if(X.closeAsk()||!dialog.open&&X.closeTop())return;
 if(dialog.open&&F.personBack())return;
 if(ready&&!$('#leave-now')){
   if(!dialog.open&&Object.entries(frames).some(([m,el])=>el&&!el.hidden&&bridge(m)?.backLayer?.()))return;
   if(trail.length&&(!dialog.open||dialogKey)){stepBack(true);return}
 }
 if(dialog.open&&!$('#leave-now')){dialog.close();return}
 if(dialog.open)return;                              // Back while the close question is showing: keep asking
 if(ready&&route&&route!==homeRoute()){go(homeRoute());return}
 closePrompt();
});
/* Going to Google to sign in: skip the browser's own "Leave site?" question and come back to this screen. */
window.addEventListener('fitco-leaving',()=>{leaving=true;try{sessionStorage.setItem('fitco-back',route||'')}catch{}});
window.addEventListener('pageshow',e=>{if(e.persisted)leaving=false});
A.onChange(()=>{coachWatch();if(ready){updatePill();if(!X.leavePending())G.driftRetry()}});
window.addEventListener('online',()=>{if(!X.leavePending())G.driftRetry()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!X.leavePending())G.driftRetry()});
window.addEventListener('fitco-drift-settled',()=>{bridge('tracker')?.tellSoon()});
window.addEventListener('beforeunload',e=>{if(!leaving&&pending().some(Boolean)){e.preventDefault();e.returnValue=''}});
addEventListener('pointerdown',e=>setTimeout(topUp),{capture:true});   // after any close-note tap clears leaving   // keeps two spare entries; each needs a real tap
addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' ')topUp()},{capture:true});
window.addEventListener('storage',e=>{if(e.key==='fitco-theme')theme();if(['fitco-me','fitco-flags','fitco-owner-v2'].includes(e.key))accessChanged()});
setInterval(()=>{updatePill();watchWorkout();if(ready&&route==='today'&&!page.contains(document.activeElement)&&!dialog.open){const top=page.scrollTop;today();page.scrollTop=top}},10000);
let lastNight;
function refreshHours(){
 const night=read('fitco-early')&&isBlackTime(new Date());
 if(ready&&night!==lastNight){lastNight=night;theme()}
}
setInterval(refreshHours,15000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshHours()});
setInterval(()=>{theme();if(ready&&A.token()&&navigator.onLine&&!document.hidden)refreshAccount(A.token())},300000);
if(navigator.locks)navigator.locks.request('fitco-edit-v2',{ifAvailable:true},async lock=>{
 if(!lock)return lockScreen();await init();await new Promise(()=>{});
});else init();
})();

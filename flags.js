/* FitCo flags.js (1.5.9). Shared by both apps; same file in cut-tracker and tfc-app.
   1. Who is signed in: asked from Google Drive with the app's own sign-in (no new permission needed).
   2. Admin: Jonathan's accounts. Admin-only parts of the page carry class "admin-only" and are hidden
      for everyone else. This only hides screens; anything that matters is checked again by the Worker.
   3. Feature flags, per person, set by an admin from the "People & features" card. Stored in the
      fitco-push Worker; each phone keeps a copy so the app works offline.
      def:false disables a switch unless explicitly enabled. adminDefault overrides the default for admins.
   4. Coach sharing: setup shares a new person's Sheet with the coach account, view only.
   To add a flag: add a line to FEATURES, then hide the feature with data-flag="key" on its element or
   FitcoFlags.on('key') in code, and add a Run checks check for it. */
(function () {
  const COACH = 'fitco.jbs@gmail.com';
  const FEATURES = [
    { key: 'photoRead', app: 'tracker', label: 'Read photos with AI (labels and meals)', def: true },
    { key: 'smartTargets', app: 'tracker', label: 'Smart target suggestions', def: true },
    { key: 'reminders', app: 'tracker', label: 'Phone reminders', def: true },
    { key: 'swipeDays', app: 'tracker', label: 'Swipe left/right between days', def: true },
    { key: 'restTimer', app: 'fitness', label: 'Rest timer', def: true },
    { key: 'specialization', app: 'fitness', label: 'Specialization (extra sets)', def: true }
  ];
  const MODULES = ['combined','nutrition','workouts','weight','photos'];
  
  for (const f of window.FITCO_FEATURES || []) {
    if (!/^[a-zA-Z][\w-]{0,39}$/.test(f.key)) throw Error('Invalid feature key');
    const old = FEATURES.find(x => x.key === f.key);
    if (old) Object.assign(old,f); else FEATURES.push(f);
  }
  for(const f of FEATURES)f.description=window.FITCO_FLAG_HELP?.[f.key]||'';
  const K_ME = 'fitco-me', K_FL = 'fitco-flags', K_SH = 'fitco-coach-shared';
  const K_PROFILE = 'fitco-start-profile', K_STATUS = 'fitco-flags-status', K_OWNER = 'fitco-flags-owner';
  const worker = () => ((window.CT_CONFIG && window.CT_CONFIG.PUSH_URL) || 'https://fitco-push.jsho27.workers.dev').replace(/\/$/, '');
  const get = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
  const set = (k, v) => {
    if (v == null) localStorage.removeItem(k);
    else localStorage.setItem(k, JSON.stringify(v));
  };
  const me = () => get(K_ME);
  let closePerson = () => false, wanted = '';   // the person's page that is open in People & features
  // The server decides who is an admin and says so in /me. No email address decides anything in the app.
  const isAdmin = () => me()?.admin === true;
  const feature = k => FEATURES.find(f => f.key === k);
  const baseValue = (f, admin) => (admin && typeof f.adminDefault === 'boolean') ? f.adminDefault : !!f.def;
  // Emergency pause only affects optional UI enhancements. Never bypass identity, durability or module policy.
  const canPause = new Set(['inlineExerciseFeedback','compactExerciseCards','workoutClock','progressionModels','effortTargets','groupCheckin','quickFood','easySetup','quickSettings','editHistory','roomyHistory','oneLook','settingsList','fewerSteps','stillBackground','hideInstalledInstall','notificationsMenu','guidedProgressionV2','progressionWizard','preferredLogin','menuReturn','signalSpace','signalOutlook','workoutRotation','singleCalories','menuFlow','safeControls','sharedLayout','autonomousTraining','signalDepth','signalRecovery','signalLink','signalPreview','adaptiveTraining','phaseTrend','settingsHub','skyScene','trainingWelcome','blackSchedule','moreGauges','phaseShortcut','wideAccent','newScenes','clearFinish','curatedScenes','sceneGauge','tabTop','essentialMode', 'dailyPlan', 'simpleMore', 'swiftSets', 'quickMeals', 'clearSignals', 'unifiedStyle', "fluidWater","ekgScenes","completedDayOnly","extraScenes","customWizard","systemTheme","macroSpacing","glassUI", "scenePicker", "sceneMotion", "liquidGauge", "macroBars", "shortPhase", "helpWiki", "workoutDates", "recoveryGuide",'phaseBadge','progressTabs','personalReports','csvReports','pdfReports','foodGraphs','bodyGraphs','goalTrend','trainingGraphs','pairedGraphs','weeklyReview','coverageNotes','comparePeriods','milestones','todayLayout','healthPanel','tidyMenu','liftHistory','prCheers','featurePresets','foodConfirm','mealMacros','overTargets','homePhase','phasePill','stableTabs','barcodeShortcut','controlSpacing','accentPicker','calorieColors','quietNext','liftGrid','approveProgram','resumeScans','reminderRecovery','signalAdvice','programPreview','invitePages','oneSettings','centerLabels','smoothLaunch','slowWelcome','quietSync','phaseLabel','dayMotion','singleFood','scanFlow','homeTargets','signals','clearExercise','quietWorkout','lastDone','trainingDay','foodUndo','quickPortions','backgroundReads','labelLog','copyChoices','foodIdeas',
    'compactMacros','focusMode','tapSet','finishReview','restPlus','fillEmpty','targetGuide','daySwap',
    'recordTypes','plateauGuide','workoutUndo','guidedPhotos','comparePhotos','pushRepair','smartReminders','fastLaunch',
    'today','polish','thumbNav','keepPlace','lowLight','gestures','findSettings','clientSummary','labelReview','portionScale','waveEditor','aiRouting',
    'setChecks','setCounter','quietReview','peopleV2','alphaLists','smoothTaps','closeConfirm','backToToday','pressEffect']);
  const overrides = () => {
    const owner = get(K_OWNER);
    if (owner && owner !== me()?.email && !window.FITCO_SANDBOX) return {};
    return get(K_FL) || {};
  };
  const blockedBy = {guidedProgressionV2:'progressionWizard',labelReview:'photoRead',labelLog:'photoRead',backgroundReads:'photoRead',
    restPlus:'restTimer',setChecks:'tapSet',setCounter:'tapSet',quietReview:'finishReview',pushRepair:'reminders',smartReminders:'reminders',checkinEvidence:'smartTargets'};
  function on(key) {
    const f = feature(key);
    if (!f) return false;
    const flags = overrides();
    if (flags.pauseEnhancements === true && canPause.has(key)) return false;
    if (blockedBy[key] && !on(blockedBy[key])) return false;
    return typeof flags[key] === 'boolean' ? flags[key] : baseValue(f,isAdmin());
  }
  const status = () => get(K_STATUS) || {at:0,error:''};
  function profile() {
    const p = get(K_PROFILE);
    return p && p.owner && p.owner === me()?.email && on('clientProfiles') ? p.data || {} : {};
  }
  const AI_MODES = [['gemini','Gemini + manual'],['manual','Manual only']];
  // Never enable AI for people who previously opted out of Gemini.
  const readerMode = v => ['muse','manual'].includes(v)?'manual':'gemini';
  const aiMode = () => readerMode(overrides().aiMode);
  function apply() {
    const root = document.documentElement;
    if (isAdmin()) root.dataset.admin = '1'; else delete root.dataset.admin;
    let st = document.getElementById('fc-flag-css');
    if (!st) { st = document.createElement('style'); st.id = 'fc-flag-css'; (document.head || root).appendChild(st); }
    st.textContent = 'html:not([data-admin]) .admin-only{display:none!important}html[data-admin] .user-only{display:none!important}' +
      FEATURES.filter((f) => !on(f.key)).map((f) => `[data-flag="${f.key}"]{display:none!important}`).join('');
    window.dispatchEvent(new Event('fitco-flags'));
  }
  const post = async (path, body) => {
    const ctrl = new AbortController(), to = setTimeout(() => ctrl.abort(), 18000);
    try {
      const r = await fetch(worker()+path, {method:'POST', headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:ctrl.signal});
      const j = await r.json();
      if (!r.ok || j.ok === false) throw Object.assign(Error(j.error || 'Request failed ('+r.status+')'),{status:r.status});
      return j;
    } finally {clearTimeout(to);}
  };
  function clearPerson() {
    for (const k of [K_ME,K_FL,K_OWNER,K_PROFILE,K_STATUS,'fitco-flag-version']) set(k,null);
  }
  let busy = null, epoch = 0, refreshFailure = '';
  function signedOut() {
    epoch++; busy = null; refreshFailure = '';
    clearPerson(); apply();
  }
  async function pull(token,opt,n) {
    const invite = get('fitco-invite') || undefined;
    const current = () => n === epoch && (window.FITCO_SANDBOX || window.FITCO_QA_HOLD || !window.FitcoAuth?.token || token === window.FitcoAuth.token());
    try {
      const j = await post('/me',{token,app:opt.app,sheet:opt.sheet,invite,version:self.APP_VERSION||''});
      if (!current()) return me();
      const email = String(j.email||'').trim().toLowerCase();
      if (!email || !j.flags || typeof j.flags !== 'object') throw Error('Incomplete account response');
      if (me()?.email !== email) clearPerson();
      set(K_OWNER,email);
      const version=get('fitco-flag-version');
      if(version?.email===email&&version.revision>j.revision)return me();
      set(K_FL,j.flags);
      set('fitco-flag-version',{email,revision:j.revision});
      set(K_PROFILE,j.profile ? {owner:email,data:j.profile} : null);
      set(K_STATUS,{at:Date.now(),error:''});
      set(K_ME,{email,name:j.name||'',admin:!!j.admin,linked:!!j.linked,sheet:String(j.sheet||'')});
      refreshFailure = '';
    } catch (e) {
      if (!current()) return me();
      refreshFailure = e.name === 'AbortError' ? 'Feature refresh timed out.' : String(e.message || 'Could not refresh features.');
      try {
        // No grants from an unchecked account. A transient outage may retain the verified account cache.
        if ([401,403,404].includes(e.status)) clearPerson();
        set(K_STATUS,{at:status().at,error:refreshFailure});
      } catch (_) {refreshFailure = 'Storage full. Unable to cache verified features.';}
    }
    apply(); return me();
  }
  function refresh(token,opt={}) {
    if (!token || window.FITCO_QA) return Promise.resolve(me());
    if(!window.FITCO_SANDBOX && window.FITCO_EMBED && !parent.FitcoShell.permits(window.FITCO_EMBED))return Promise.resolve(null);
    const key=[token,opt.app,opt.sheet,get('fitco-invite')].join('|');
    if (busy?.key === key) return busy.promise;
    const n = ++epoch;
    const promise = pull(token,opt,n).finally(()=>{if (n===epoch) busy=null;});
    busy={key,promise}; return promise;
  }
  let applyTimer;
  window.addEventListener('storage', (e) => {
    if (!window.FITCO_SANDBOX && [K_FL,K_ME,K_OWNER].includes(e.key)) {
      clearTimeout(applyTimer); applyTimer=setTimeout(apply,60);
    }
  });

  /* Share a Sheet with the coach, view only. 'ok' | 'self' (you are the coach) | 'noaccess' | 'error' */
  async function shareWithCoach(token, sheetId) {
    if (isAdmin()) return 'self';
    if (!token || !sheetId) return 'error';
    if(!window.FITCO_QA)try{await FitcoGuard.check(token,sheetId)}catch{return 'error'}
    try {
      const r = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(sheetId)}/permissions?sendNotificationEmail=true&fields=id`, {
        method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify({ role: 'reader', type: 'user', emailAddress: COACH }) });
      if (r.ok) { set(K_SH, sheetId); window.FitcoExtras?.trackStep?.('shared'); return 'ok'; }
      return r.status === 403 || r.status === 404 ? 'noaccess' : 'error';
    } catch (e) { return 'error'; }
  }
  const sharedWithCoach = (sheetId) => !!sheetId && get(K_SH) === sheetId;
  const shareHelp = `In Google Sheets, open your Sheet, tap Share, add ${COACH} as a Viewer.`;

  /* The "People & features" card (admins only). host: an element; getToken: () => token | Promise<token> */
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const when = (t) => t ? FitDay.short(t) : '';
  // Keep the preset allowlist intentionally small. Never send a grants object or reset other overrides.
  const presets = [
    ['Compact meals','nutrition',{compactMacros:true,mealMacros:false,foodIdeas:false}],
    ['Detailed meals','nutrition',{compactMacros:false,mealMacros:true,foodIdeas:true}],
    ['Quiet training','workouts',{quietWorkout:true,recordTypes:false,plateauGuide:false}],
    ['Guided training','workouts',{quietWorkout:false,recordTypes:true,plateauGuide:true}]
  ];
  const presetAccess=()=>isAdmin() && on('featurePresets') && on('accessEdits');
  const activeModule=(u,key)=>u.flags[key]??!!u.admin;
  const allowedPresetKey=k=>canPause.has(k)&&feature(k)&&!feature(k).safety&&!feature(k).core&&!MODULES.includes(k);
  const rawFlag=(u,k)=>typeof u.flags[k]==='boolean'?u.flags[k]:null;
  const flagText=v=>v===null?'Default':v?'On':'Off';
  function presetPanel(u){
    if(!presetAccess())return '';
    return `<details class="fc-presets" data-flag="featurePresets"><summary>Feature presets</summary>
      <p class="sm">Preview a group of optional settings for this person. Access and safety settings stay unchanged. Undo is available until the next edit or closing this list.</p>
      <div data-preset-choices></div><div data-preset-preview aria-live="polite"></div>
      <button type="button" data-preset-undo hidden>Undo saved changes</button></details>`;
  }
  function presetChoices(person,u){
    const box=person.querySelector('[data-preset-choices]');
    if(!box)return;
    box.innerHTML=(!Number.isSafeInteger(u.revision)?'Refresh the list to check the latest settings.':
      u.flags.pauseEnhancements?'Optional tools are paused for this person.':
      presets.map(([name,module],i)=>activeModule(u,module)?`<button type="button" data-preset="${i}">${name}</button>`:'').join('')||
      'Enable Nutrition or Workouts to use a preset.');
  }
  async function renderPeople(host, getToken) {
    if (!host) return;
    if (!document.getElementById('fc-ppl-css')) {
      const st = document.createElement('style'); st.id = 'fc-ppl-css';
      st.textContent = `.fc-ppl .who{padding:10px 0;border-top:1px solid rgba(127,140,160,.25)}.fc-ppl .who:first-child{border-top:0}
.fc-ppl .nm{font-weight:700}.fc-ppl .sm{font-size:var(--t13,13px);opacity:.75}.fc-ppl a{color:inherit}
.fc-ppl .fl{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:6px 0;font-size:var(--t14,14px)}
.fc-ppl select{font:inherit;font-size:var(--t14,14px);padding:6px 8px;border-radius:10px;background:transparent;color:inherit;border:1px solid rgba(127,140,160,.45)}
.fc-ppl select option{color:#000}.fc-ppl .app{font-size:var(--t12,12px);opacity:.6;text-transform:uppercase;letter-spacing:.04em;margin-top:6px}`;
      document.head.appendChild(st);
    }
    host.classList.add('fc-ppl'); host.innerHTML = '<p class="sm">Loading people…</p>';
    let users;
    try { const token = await getToken(); users = (await post('/admin/users', { token })).users || []; }
    catch (e) { host.innerHTML = `<p class="sm">Couldn't load people: ${esc(e.message)}. Sign in, then try again.</p>`; return; }
    if (!users.length) { host.innerHTML = '<p class="sm">Nobody has signed in yet.</p>'; return; }
    const tools=on('flagTools'), explain=on('flagHelp');
    const filter=tools?'<label>Find a person or feature<input type="search" data-fc-filter placeholder="Name, email or feature"></label>':'';
    const clock=status();
    const checked=clock.at ? FitDay.time(clock.at) : 'Not checked';
    const supported=u=>!!u.admin;
    const row=(u,f,i)=>{
      const v=u.flags[f.key],pref=baseValue(f,supported(u));
      const id='flag-help-'+host.id+'-'+i+'-'+f.key;
      const why=blockedBy[f.key]?' Requires '+feature(blockedBy[f.key]).label+'.':'';
      const detail=(explain||f.safety||f.core||['pauseEnhancements','reminders'].includes(f.key))?f.description:'';
      return `<div class="fl" data-match="${esc(f.key)}"><strong>${esc(f.label)}</strong><small id="${esc(id)}">${esc(detail+why)}</small>
        <select aria-describedby="${esc(id)}" data-fc-email="${esc(u.email)}" data-fc-key="${esc(f.key)}" aria-label="${esc(f.label)} for ${esc(u.name||u.email)}"><option value=""${typeof v!=='boolean'?' selected':''}>Default ${pref?'on':'off'}</option><option value="1"${v===true?' selected':''}>On</option><option value="0"${v===false?' selected':''}>Off</option></select></div>`;
    };
    const legacyAI = (u,i)=>`<div class="fl"><strong>Food photos read by</strong><small id="reader-help-${i}">Gemini uses shared reads for food photos. Manual only skips Gemini. Manual entry works in either mode.</small><select aria-describedby="reader-help-${i}" data-fc-email="${esc(u.email)}" data-fc-key="aiMode" aria-label="Photo reader for ${esc(u.name||u.email)}">${AI_MODES.map(([v,l])=>`<option value="${v}"${readerMode(u.flags.aiMode)===v?' selected':''}>${l}</option>`).join('')}</select></div>`;
    const groups=['Access','Nutrition','Workouts','Progress','Shared tools','Reliability'];
    const category = f => {
      if (MODULES.includes(f.key) || f.key==='essentialMode' || f.key==='pauseEnhancements') return 'Access';
      if (/^(fit[A-Z]|ct[A-Z]|workerControls|aiRouting|safeLeave|flagTools|flagHelp|logTools|account|sync|guard|safe|qa|offline|integrity|accessEdits|scanBudget|sheetRecovery|photoReceipts|singleEditor|isolatedChecks|releaseChecks|reminderRecovery)/.test(f.key)) return 'Reliability';
      if (/^(preferredLogin|menuReturn|hideInstalledInstall|notificationsMenu|workoutRotation|singleCalories|menuFlow|safeControls|sharedLayout|settingsHub|skyScene|trainingWelcome|blackSchedule|moreGauges|phaseShortcut|newScenes|wideAccent|tabTop|curatedScenes|sceneGauge|dailyPlan|simpleMore|unifiedStyle|clearSignals|fluidWater|ekgScenes|systemTheme|extraScenes|macroSpacing|supportInbox|supportAlerts|featurePresets|todayLayout|healthPanel|tidyMenu|oneSettings|stableTabs|controlSpacing|accentPicker|quietNext|centerLabels|today|fastLaunch|lowLight|gestures|polish|thumbNav|keepPlace|findSettings|invitePages|smoothLaunch|slowWelcome|quietSync|signals|clientProfiles|inviteTracking|smartReminders|pushRepair|reminders)/.test(f.key)) return 'Shared tools';
      if (/^(signalSpace|signalOutlook|signalDepth|signalRecovery|signalLink|signalPreview|phaseTrend|progressTabs|personalReports|csvReports|pdfReports|foodGraphs|bodyGraphs|goalTrend|trainingGraphs|pairedGraphs|weeklyReview|coverageNotes|smartTargets|clientSummary|signalAdvice|checkinEvidence|guidedPhotos|comparePhotos)/.test(f.key)) return 'Progress';
      if (f.app==='fitness') return 'Workouts';
      if (f.app==='tracker') return 'Nutrition';
      return 'Shared tools';
    };
    const v2=on('peopleV2');
    if(v2){
      /* 2.3.3 Person pages: summary cards, one person at a time, tabs, on/off switches.
         Same saves, revisions, presets and reset as the long list; only the layout differs. */
      const TABS=[['Access','Access'],['Nutrition','Food'],['Workouts','Workout'],['Progress','Progress'],['Shared tools','Look & tools'],['Reliability','Admin & safety']];
      const az=(a,b)=>on('alphaLists')?a.label.localeCompare(b.label,undefined,{sensitivity:'base'}):0;
      const mods=u=>[['nutrition','Food'],['weight','Weight'],['photos','Photos'],['workouts','Workouts'],['combined','Combined app']].filter(([k])=>activeModule(u,k)).map(([,l])=>l);
      const ver=u=>['tracker','fitness'].map(a=>u.versions?.[a]?(a==='tracker'?'Tracker ':'Fitness ')+u.versions[a]:'').filter(Boolean).join(' · ')||'Version not reported yet';
      const seen=u=>['tracker','fitness'].map(a=>u.apps?.[a]?(a==='tracker'?'Tracker ':'Fitness ')+when(u.apps[a]):'').filter(Boolean).join(' · ')||(u.last?'Last seen '+when(u.last):'Invited, not signed in yet');
      const card=(u,i,open)=>{
        const link=/^https:\/\/docs\.google\.com\/spreadsheets\/d\/[\w-]+/.test(u.sheet||'');
        return `<div class="pp-card"><div class="pp-top"><span class="nm">${esc(u.name||u.email)}</span>${supported(u)?'<span class="pp-badge">Admin</span>':''}<span class="pp-badge pp-rep" data-reports="${esc(u.email)}" hidden></span></div>
          <div class="sm">${esc(u.email)}</div>
          <div class="pp-chips">${mods(u).map(m=>`<span>${esc(m)}</span>`).join('')||'<span>Nothing switched on yet</span>'}</div>
          <div class="sm">${esc(seen(u))}</div><div class="sm">${esc(ver(u))}</div>
          ${open?(link?`<a class="pp-link" href="${esc(u.sheet)}" target="_blank" rel="noopener">Open their Sheet</a>`:'<div class="sm">No Sheet linked yet</div>'):`<button type="button" class="pp-open" data-open="${i}" aria-label="Open ${esc(u.name||u.email)}">Open settings ›</button>`}</div>`;
      };
      const row2=(u,f,i)=>{
        const v=u.flags[f.key],def=baseValue(f,supported(u)),eff=typeof v==='boolean'?v:def;
        const id='flag-help-'+host.id+'-'+i+'-'+f.key, why=blockedBy[f.key]?' Needs '+feature(blockedBy[f.key]).label+'.':'';
        return `<div class="fl2" data-match="${esc(f.key+' '+f.label)}"><div class="fl2-t"><strong>${esc(f.label)}</strong><small id="${esc(id)}">${esc((f.description||'')+why)}</small>
          <button type="button" class="pp-reset" data-fc-reset="${esc(f.key)}" ${typeof v==='boolean'?'':'hidden'}>Changed from default (${def?'on':'off'}) · Reset</button></div>
          <button type="button" role="switch" class="pp-sw" aria-checked="${eff}" aria-describedby="${esc(id)}" data-fc-email="${esc(u.email)}" data-fc-key="${esc(f.key)}" data-def="${def?1:0}" aria-label="${esc(f.label)} for ${esc(u.name||u.email)}"><span></span></button></div>`;
      };
      host.innerHTML=`<style>
        .fc-ppl .pp-card{padding:14px;border:1px solid #8293a555;border-radius:16px;margin:10px 0;background:#8293a514}
        .fc-ppl .pp-top{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.fc-ppl .nm{font-size:var(--t17,17px)}
        .fc-ppl .pp-badge{font-size:var(--t12,12px);font-weight:700;padding:2px 9px;border-radius:999px;background:#8293a533}.fc-ppl .pp-rep{background:#c0392b;color:#fff}
        .fc-ppl .pp-chips{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}.fc-ppl .pp-chips span{font-size:var(--t13,13px);padding:3px 10px;border-radius:999px;border:1px solid #8293a577}
        .fc-ppl .pp-open,.fc-ppl .pp-back{width:100%;min-height:46px;margin-top:10px;border-radius:12px;border:1px solid #8293a577;background:#8293a51c;color:inherit;font:600 var(--t15,15px) system-ui}
        .fc-ppl .pp-back{width:auto;padding:0 16px;margin:0 0 6px}.fc-ppl .pp-link{display:inline-block;margin-top:8px;font-weight:600}
        .fc-ppl [role=tablist]{display:flex;gap:6px;overflow-x:auto;padding:4px 0 8px;margin:8px 0;scrollbar-width:none}
        .fc-ppl [role=tab]{flex:0 0 auto;min-height:40px;padding:0 14px;border-radius:999px;border:1px solid #8293a577;background:transparent;color:inherit;font:600 var(--t14,14px) system-ui}
        .fc-ppl [role=tab][aria-selected=true]{background:var(--accent,#ffa052);border-color:transparent;color:#111}
        .fc-ppl .fl2{display:flex;gap:12px;align-items:flex-start;justify-content:space-between;padding:12px 0;border-bottom:1px solid #8293a52e}
        .fc-ppl .fl2-t{min-width:0}.fc-ppl .fl2 strong{display:block;font-size:var(--t15,15px)}.fc-ppl .fl2 small{display:block;font-size:var(--t13,13px);line-height:1.4;opacity:.8;margin-top:2px}
        .fc-ppl .pp-reset{margin-top:6px;padding:4px 0;border:0;background:none;color:inherit;font:600 var(--t13,13px) system-ui;text-decoration:underline;opacity:.9}
        .fc-ppl .pp-sw{flex:0 0 54px;width:54px;height:44px;padding:0;border-radius:999px;border:0;background:transparent;position:relative;margin:0}
        .fc-ppl .pp-sw:before{content:"";position:absolute;inset:6px 0;background:#8293a566;border-radius:999px;transition:background .18s}
        .fc-ppl .pp-sw span{position:absolute;top:calc(50% - 13px);left:3px;width:26px;height:26px;border-radius:50%;background:#fff;transition:transform .18s;box-shadow:0 1px 3px #0005}
        .fc-ppl .pp-sw[aria-checked=true]:before{background:#2e9e5b}.fc-ppl .pp-sw[aria-checked=true] span{transform:translateX(22px)}
        .fc-ppl .pp-sw:disabled{opacity:.5}
        .fc-ppl .fl{display:grid;grid-template-columns:minmax(0,1fr) 150px;gap:3px 8px;padding:12px 0;border-bottom:1px solid #8293a52e}.fc-ppl .fl small{grid-column:1/-1;font-size:var(--t13,13px);opacity:.8}
        .fc-ppl select{width:100%;min-height:44px;font-size:var(--t14,14px);border-radius:10px;background:transparent;color:inherit;border:1px solid #8293a577}.fc-ppl select option{color:#000}
        .fc-ppl input[type=search]{width:100%;padding:12px;color:inherit;background:transparent;border:1px solid #8494a6;border-radius:12px;font-size:var(--t16,16px);margin:6px 0}
        .fc-ppl [hidden]{display:none!important}.fc-ppl .fc-msg:not(:empty){padding:10px;border:1px solid currentColor;border-radius:12px}
        .fc-ppl .fc-presets{margin:12px 0;padding:10px;border:1px solid #8293a555;border-radius:14px}.fc-ppl .fc-presets summary{padding:8px 0;font-weight:650}
        .fc-ppl [data-preset-choices]{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,125px),1fr));gap:8px}
        .fc-ppl .fc-presets button{font:600 var(--t14,14px)/1.3 system-ui;color:inherit;min-height:44px;border:1px solid #8293a577;border-radius:12px;background:#8293a51c;padding:8px}
        </style>
        <div class="pp-list">${tools?`<p class="sm">This phone last refreshed ${esc(checked)}. ${esc(clock.error)}</p>`:''}
          ${users.length>3?'<input type="search" data-pp-find placeholder="Find a person" aria-label="Find a person">':''}
          ${users.map((u,i)=>(u.flags||={},`<div data-card="${i}" data-name="${esc((u.name+' '+u.email).toLowerCase())}">${card(u,i,false)}</div>`)).join('')}</div>
        ${users.map((u,i)=>{
          const tabs=TABS.map(([cat,label],t)=>{
            const rows=FEATURES.filter(f=>category(f)===cat).sort(az).map(f=>row2(u,f,i)).join('')+(cat==='Nutrition'?legacyAI(u,i):'');
            return rows?{t,label,rows}:null}).filter(Boolean);
          return `<section class="pp-person" data-person="${i}" hidden>
            <button type="button" class="pp-back" data-back>‹ All people</button>${card(u,i,true)}
            <p class="sm fc-msg" aria-live="polite"></p>
            ${presetPanel(u)}
            <input type="search" data-pp-setting placeholder="Find a setting for ${esc(u.name||'this person')}" aria-label="Find a setting">
            <div role="tablist" aria-label="Setting groups">${tabs.map((x,j)=>`<button type="button" role="tab" id="pp-tab-${i}-${x.t}" aria-controls="pp-panel-${i}-${x.t}" aria-selected="${!j}" tabindex="${j?-1:0}" data-tab="${x.t}">${esc(x.label)}</button>`).join('')}</div>
            ${tabs.map((x,j)=>`<div class="group" role="tabpanel" id="pp-panel-${i}-${x.t}" aria-labelledby="pp-tab-${i}-${x.t}" data-panel="${x.t}" ${j?'hidden':''}>${x.rows}</div>`).join('')}
            <p class="sm">Each switch saves straight away. A switch shows what this person gets now; Reset goes back to the default.</p>
            ${tools?'<button class="fx-b" data-reset-features>Reset to the defaults</button>':''}</section>`;
        }).join('')}`;
      // Open report counts per person (first page of the support inbox).
      if(on('supportInbox'))(async()=>{try{const j=await post('/admin/support',{token:await getToken()});const n={};for(const r of j.reports||[])if((r.status||'open')!=='resolved')n[r.email]=(n[r.email]||0)+1;
        host.querySelectorAll('[data-reports]').forEach(b=>{const c=n[b.dataset.reports];if(c){b.hidden=false;b.textContent=c+' open report'+(c>1?'s':'')}})}catch(_){}})();
    } else
    host.innerHTML=`<style>.fc-ppl .fl{display:grid;grid-template-columns:minmax(0,1fr) 114px;gap:3px 8px;line-height:1.35;padding:10px 0;border-bottom:1px solid #8293a52e}
      .fc-ppl .fl strong{font-size:var(--t14,14px);text-align:left}.fc-ppl .fl select{grid-column:2;grid-row:1}.fc-ppl .fl small:empty{display:none}
      .fc-ppl .fl small{display:block;grid-column:1/-1;text-align:left;font-size:var(--t14,14px);line-height:1.42;opacity:.88}.fc-ppl select{width:100%;min-height:44px}
      .fc-ppl .who{overflow-wrap:anywhere}.fc-ppl .group summary{font-weight:650;padding:12px 0}
      .fc-ppl [hidden]{display:none!important}.fc-ppl [data-fc-filter]{width:100%;padding:12px;color:inherit;background:transparent;border:1px solid #8494a6;border-radius:12px;font-size:var(--t16,16px)}
      .fc-ppl .fc-msg:not(:empty){padding:10px;border:1px solid currentColor;border-radius:12px}
      .fc-ppl .fc-presets{margin:12px 0;padding:10px;border:1px solid #8293a555;border-radius:14px}
      .fc-ppl .fc-presets summary{padding:8px 0;font-weight:650}
      .fc-ppl [data-preset-choices]{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,125px),1fr));gap:8px}
      .fc-ppl .fc-presets button{font:600 var(--t14,14px)/1.3 system-ui;color:inherit;min-height:44px;border:1px solid #8293a577;border-radius:12px;background:#8293a51c;padding:8px}
      .fc-ppl .fc-presets ul{padding-inline-start:20px;font-size:var(--t14,14px)}
      .fc-ppl .fc-presets [data-preset-save],.fc-ppl .fc-presets [data-preset-undo]{margin-top:8px;width:100%}
      .fc-ppl summary{cursor:pointer}.fc-ppl .group{border-top:1px solid #8293a53a}
      .fc-ppl label{display:block}</style>${tools?`<p class="sm">This phone last refreshed ${esc(checked)}. ${esc(clock.error)}</p>${filter}<p class="sm">Each switch saves immediately. Default returns it to normal. Choose access first. Feature switches apply inside enabled modules.</p>`:''}
       ${users.map((u,i)=>{
         u.flags ||= {};
         const link=/^https:\/\/docs\.google\.com\/spreadsheets\/d\/[\w-]+/.test(u.sheet||'');
         return `<details class="who" data-person="${i}"><summary><span class="nm">${esc(u.name||u.email)}</span>${supported(u)?' · admin':''}<div class="sm">${esc(u.email)} · ${u.last?'last seen '+when(u.last):'invited'}</div></summary>
           ${link?`<p><a href="${esc(u.sheet)}" target="_blank" rel="noopener">Open client Sheet</a></p>`:''}
           <p class="sm fc-msg" aria-live="polite"></p>
           ${presetPanel(u)}
           ${groups.map((title,idx)=>{
             const rows=FEATURES.filter(f=>category(f)===title).map(f=>row(u,f,i)).join('')+(idx===1?legacyAI(u,i):'');
             return rows?`<details class="group" ${!tools||!idx?'open':''}><summary>${title}</summary>${rows}</details>`:'';
           }).join('')}
           ${tools?'<button class="fx-b" data-reset-features>Reset to the defaults</button>':''}</details>`;
       }).join('')}`;
    const undo=new Map();
    for(const person of host.querySelectorAll('[data-person]'))presetChoices(person,users[+person.dataset.person]);
    const find=host.querySelector('[data-fc-filter]');
    if (find) find.oninput=()=>{
      const q=find.value.trim().toLowerCase();
      for (const person of host.querySelectorAll('[data-person]')) {
        const match=person.querySelector('summary').textContent.toLowerCase().includes(q);
        for(const group of person.querySelectorAll('.group')) {
          for (const r of group.querySelectorAll('.fl')) r.hidden=!match && !(r.textContent+' '+r.dataset.match).toLowerCase().includes(q);
          group.hidden=!group.querySelector('.fl:not([hidden])');
          if(!group.hidden&&q&&!match) group.open=true;
        }
        const panel=person.querySelector('.fc-presets');
        const presetMatch=panel&&panel.textContent.toLowerCase().includes(q);
        if(panel){panel.hidden=!match&&!presetMatch;if(presetMatch&&q)panel.open=true}
        person.hidden=!match&&!presetMatch&&!person.querySelector('.group:not([hidden])');
        if(q&&!person.hidden) person.open=true;
      }
    };
    function resetPreview(person,u){
      const box=person.querySelector('[data-preset-preview]');
      if(!box)return;
      box.replaceChildren();
      undo.delete(u);
      person.querySelector('[data-preset-undo]').hidden=true;
      presetChoices(person,u);
    }
    function preview(person,u,index){
      if(!presetAccess()||u.flags.pauseEnhancements||!Number.isSafeInteger(u.revision))return;
      const restoring=index===null;
      const data=restoring?undo.get(u):presets[index];
      if(!data)return;
      const [name,module,values]=data;
      if(!activeModule(u,module))return;
      const changes=Object.entries(values).filter(([key,v])=>allowedPresetKey(key)&&
        (restoring?rawFlag(u,key)!==v:(rawFlag(u,key)??baseValue(feature(key),supported(u)))!==v));
      const box=person.querySelector('[data-preset-preview]');
      const rev=u.revision;
      box.innerHTML='<p><strong>'+esc(name)+'</strong></p>'+(changes.length?
        '<ul>'+changes.map(([key,v])=>'<li>'+esc(feature(key).label)+' · '+flagText(rawFlag(u,key))+' → '+flagText(v)+'</li>').join('')+'</ul>'+
        '<button type="button" data-preset-save>'+ (restoring?'Restore previous values':'Apply preset')+'</button>':
        '<p>Already matches. No changes needed.</p>');
      const save=box.querySelector('[data-preset-save]');
      if(!save)return;
      save.onclick=async()=>{
        if(!presetAccess()||rev!==u.revision||!await FitcoExtras.ask(name,'Change '+changes.length+(changes.length===1?' setting':' settings')+' for '+u.email+'?','Change them')||!presetAccess()||rev!==u.revision)return;
        const editor=me().email;
        const controls=[...person.querySelectorAll('select,button')];
        controls.forEach(s=>s.disabled=true);
        const saved={},msg=person.querySelector('.fc-msg');
        person.insertBefore(msg,person.querySelector('.fc-presets'));
        try{
          for(const [key,value] of changes){
            msg.textContent='Saving '+feature(key).label+'… Keep this list open.';
            // The Worker stores one revisioned record per person. Pace writes to the same KV key.
            if(u.lastWrite)await new Promise(resolve=>setTimeout(resolve,Math.max(0,u.lastWrite+1150-Date.now())));
            const token=await getToken();
            if(!token||!presetAccess()||me()?.email!==editor||!person.isConnected||host.closest('dialog:not([open])'))throw Error('Reopen People & features to continue.');
            const before=rawFlag(u,key);
            const j=await post('/admin/flag',{token,email:u.email,revision:u.revision,key,on:value});
            if(!j.flags||j.revision!==u.revision+1||(j.flags[key]??null)!==value)throw Error('Unexpected server reply.');
            u.lastWrite=Date.now();
            saved[key]=before;
            u.flags=j.flags;u.revision=j.revision;
            if(me()?.email===u.email){
              set('fitco-flag-version',{email:u.email,revision:u.revision});
              set(K_FL,u.flags);
            }
          }
          msg.textContent='Saved '+changes.length+' settings. Changes appear at the next refresh.';
          box.replaceChildren();
        }catch(e){
          const done=Object.keys(saved).map(k=>feature(k).label);
          msg.textContent='Stopped. '+done.length+' of '+changes.length+' confirmed'+(done.length?' ('+done.join(', ')+')':'')+'. '+e.message+' Reopen the list to verify any unconfirmed change.';
          save.remove();
        }finally{
          if(Object.keys(saved).length){
            undo.set(u,['Restore settings',module,saved]);
            person.querySelector('[data-preset-undo]').hidden=false;
          }
          syncControls(controls,u);
          if(me()?.email===u.email)apply();
        }
      };
    }
    function paintSwitch(b,u){
      const k=b.dataset.fcKey,v=u.flags[k],def=b.dataset.def==='1';
      b.setAttribute('aria-checked',String(typeof v==='boolean'?v:def));
      const reset=b.closest('.fl2')?.querySelector('[data-fc-reset]');if(reset)reset.hidden=typeof v!=='boolean';
    }
    function syncControls(controls,u){
      for(const s of controls){
        s.disabled=false;
        if(s.getAttribute('role')==='switch'){paintSwitch(s,u);continue}
        if(s.tagName!=='SELECT')continue;
        const k=s.dataset.fcKey,v=u.flags[k];
        s.value=k==='aiMode'?readerMode(v):typeof v==='boolean'?(v?'1':'0'):'';
      }
    }
    async function update(control,reset) {
      const person=control.closest('[data-person]');
      const u=users[+person.dataset.person], msg=person.querySelector('.fc-msg');
      if(reset&&!await FitcoExtras.ask('Reset to the defaults?','The newer features go back to normal for '+u.email+'. What they can use stays the same.','Reset'))return;
      const key=reset?'resetEnhancements':control.dataset.fcKey;
      const patch=reset?{on:true}:key==='aiMode'?{value:control.value}:{on:control.value===''?null:control.value==='1'};
      const controls=[...person.querySelectorAll('select,button')]; controls.forEach(s=>s.disabled=true);
      msg.textContent='Saving…';
      try {
        const j=await post('/admin/flag',{token:await getToken(),email:u.email,revision:u.revision,key,...patch});
        if (!j.flags) throw Error('Could not verify updated settings. Refresh the list.');
        u.flags=j.flags;u.revision=j.revision;u.lastWrite=Date.now();
        resetPreview(person,u);
        if(me()?.email===u.email)set('fitco-flag-version',{email:u.email,revision:u.revision});
        msg.textContent='Saved. Clients receive changes when features next refresh.';
        if (me()?.email===u.email) {set(K_FL,u.flags);apply();}
      } catch(e) {msg.textContent='Could not save. '+e.message;}
      finally {
        syncControls(controls,u);
        if (msg.isConnected) person.insertBefore(msg,control.closest('.group')||control);
      }
    }
    host.onchange=e=>{if(e.target.matches('select[data-fc-key]'))update(e.target,false);};
    if(v2){
      const list=host.querySelector('.pp-list');
      const show=i=>{list.hidden=i!=null;host.querySelectorAll('.pp-person').forEach(p=>p.hidden=String(i)!==p.dataset.person);(host.closest('dialog')||document.scrollingElement).scrollTop=0;};
      // The phone's Back leaves a person's page for the list first. A support report can ask for one person.
      closePerson=()=>{if(!on('fewerSteps')||!host.isConnected||!list.hidden)return false;const i=host.querySelector('.pp-person:not([hidden])')?.dataset.person;show(null);list.querySelector('[data-open="'+i+'"]')?.focus();return true};
      const asked=wanted?users.findIndex(u=>u.email===wanted):-1;wanted='';if(asked>=0)show(asked);
      host.addEventListener('click',e=>{
        const o=e.target.closest('[data-open]');if(o)return show(+o.dataset.open);
        if(e.target.closest('[data-back]'))return show(null);
        const t=e.target.closest('[role=tab]');
        if(t){const p=t.closest('.pp-person');p.querySelectorAll('[role=tab]').forEach(x=>{const sel=x===t;x.setAttribute('aria-selected',String(sel));x.tabIndex=sel?0:-1});
          p.querySelectorAll('[data-panel]').forEach(x=>x.hidden=x.dataset.panel!==t.dataset.tab);return}
        const sw=e.target.closest('.pp-sw');
        if(sw&&!sw.disabled){const now=sw.getAttribute('aria-checked')==='true',next=!now,def=sw.dataset.def==='1';sw.value=next===def?'':next?'1':'0';return update(sw,false)}
        const r=e.target.closest('[data-fc-reset]');
        if(r){const s2=r.closest('.fl2').querySelector('.pp-sw');s2.value='';return update(s2,false)}
      });
      host.addEventListener('keydown',e=>{const t=e.target.closest('[role=tab]');if(!t||!['ArrowLeft','ArrowRight'].includes(e.key))return;
        const all=[...t.parentElement.children],n=all[(all.indexOf(t)+(e.key==='ArrowRight'?1:-1)+all.length)%all.length];n.focus();n.click()});
      host.addEventListener('input',e=>{
        if(e.target.matches('[data-pp-find]')){const q=e.target.value.trim().toLowerCase();list.querySelectorAll('[data-card]').forEach(c=>c.hidden=!!q&&!c.dataset.name.includes(q));}
        if(e.target.matches('[data-pp-setting]')){
          const p=e.target.closest('.pp-person'),q=e.target.value.trim().toLowerCase(),bar=p.querySelector('[role=tablist]');
          bar.hidden=!!q;
          p.querySelectorAll('[data-panel]').forEach(panel=>{
            panel.querySelectorAll('.fl2,.fl').forEach(r=>r.hidden=!!q&&!(r.textContent+' '+(r.dataset.match||'')).toLowerCase().includes(q));
            panel.hidden=q?!panel.querySelector('.fl2:not([hidden]),.fl:not([hidden])'):panel.dataset.panel!==bar.querySelector('[aria-selected=true]').dataset.tab;
          });
        }
      });
    }
    host.onclick=e=>{
      const b=e.target.closest('[data-reset-features],[data-preset],[data-preset-undo]');
      if(!b||b.disabled)return;
      if(b.hasAttribute('data-reset-features'))return update(b,true);
      const person=b.closest('[data-person]');
      preview(person,users[+person.dataset.person],b.hasAttribute('data-preset-undo')?null:+b.dataset.preset);
    };
  }

  window.FitcoFlags = { aiMode, AI_MODES, FEATURES, COACH, me, isAdmin, on, apply, refresh, signedOut, shareWithCoach, sharedWithCoach, shareHelp, renderPeople, personBack:()=>closePerson(), wantPerson:email=>{wanted=email}, worker, profile, status:()=>refreshFailure?{...status(),error:refreshFailure}:status() };
  apply();
})();

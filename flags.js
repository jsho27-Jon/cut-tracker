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
  const ADMINS = ['jsho27@gmail.com', 'fitco.jbs@gmail.com'];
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
  const isAdmin = () => { const m = me(); return !!(m && ADMINS.includes(String(m.email).toLowerCase())); };
  const feature = k => FEATURES.find(f => f.key === k);
  const baseValue = (f, admin) => (admin && typeof f.adminDefault === 'boolean') ? f.adminDefault : !!f.def;
  // Emergency pause only affects optional UI enhancements. Never bypass identity, durability or module policy.
  const canPause = new Set(['foodConfirm','mealMacros','overTargets','homePhase','phasePill','stableTabs','barcodeShortcut','controlSpacing','accentPicker','calorieColors','quietNext','liftGrid','approveProgram','resumeScans','reminderRecovery','signalAdvice','programPreview','invitePages','oneSettings','centerLabels','smoothLaunch','slowWelcome','quietSync','phaseLabel','dayMotion','singleFood','scanFlow','homeTargets','signals','clearExercise','quietWorkout','lastDone','trainingDay','foodUndo','quickPortions','backgroundReads','labelLog','copyChoices','foodIdeas',
    'compactMacros','focusMode','tapSet','finishReview','restPlus','fillEmpty','targetGuide','daySwap',
    'recordTypes','plateauGuide','workoutUndo','guidedPhotos','comparePhotos','pushRepair','smartReminders','fastLaunch',
    'today','polish','thumbNav','keepPlace','lowLight','gestures','findSettings','clientSummary','labelReview','portionScale','waveEditor','aiRouting']);
  const overrides = () => {
    const owner = get(K_OWNER);
    if (owner && owner !== me()?.email && !window.FITCO_SANDBOX) return {};
    return get(K_FL) || {};
  };
  const blockedBy = {labelReview:'photoRead',labelLog:'photoRead',backgroundReads:'photoRead',
    restPlus:'restTimer',pushRepair:'reminders',smartReminders:'reminders',checkinEvidence:'smartTargets'};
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
      const j = await post('/me',{token,app:opt.app,sheet:opt.sheet,invite});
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
      set(K_ME,{email,name:j.name||'',admin:!!j.admin,linked:!!j.linked});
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
    const m = me(); if (m && ADMINS.includes(m.email)) return 'self';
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
  const shareHelp = `In Google Sheets, open your FitCo Sheet, tap Share, add ${COACH} as a Viewer.`;

  /* The "People & features" card (admins only). host: an element; getToken: () => token | Promise<token> */
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const when = (t) => t ? new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '';
  async function renderPeople(host, getToken) {
    if (!host) return;
    if (!document.getElementById('fc-ppl-css')) {
      const st = document.createElement('style'); st.id = 'fc-ppl-css';
      st.textContent = `.fc-ppl .who{padding:10px 0;border-top:1px solid rgba(127,140,160,.25)}.fc-ppl .who:first-child{border-top:0}
.fc-ppl .nm{font-weight:700}.fc-ppl .sm{font-size:13px;opacity:.75}.fc-ppl a{color:inherit}
.fc-ppl .fl{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:6px 0;font-size:14px}
.fc-ppl select{font:inherit;font-size:14px;padding:6px 8px;border-radius:10px;background:transparent;color:inherit;border:1px solid rgba(127,140,160,.45)}
.fc-ppl select option{color:#000}.fc-ppl .app{font-size:12px;opacity:.6;text-transform:uppercase;letter-spacing:.04em;margin-top:6px}`;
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
    const checked=clock.at ? new Date(clock.at).toLocaleString() : 'Not checked';
    const supported=u=>!!u.admin||ADMINS.includes(u.email);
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
      if (MODULES.includes(f.key) || f.key==='pauseEnhancements') return 'Access';
      if (/^(fit[A-Z]|ct[A-Z]|workerControls|aiRouting|safeLeave|flagTools|flagHelp|logTools|account|sync|guard|safe|qa|offline|integrity|accessEdits|scanBudget|sheetRecovery|photoReceipts|singleEditor|isolatedChecks|releaseChecks|reminderRecovery)/.test(f.key)) return 'Reliability';
      if (/^(oneSettings|stableTabs|controlSpacing|accentPicker|quietNext|centerLabels|today|fastLaunch|lowLight|gestures|polish|thumbNav|keepPlace|findSettings|invitePages|smoothLaunch|slowWelcome|quietSync|signals|clientProfiles|inviteTracking|smartReminders|pushRepair|reminders)/.test(f.key)) return 'Shared tools';
      if (/^(smartTargets|clientSummary|signalAdvice|checkinEvidence|guidedPhotos|comparePhotos)/.test(f.key)) return 'Progress';
      if (f.app==='fitness') return 'Workouts';
      if (f.app==='tracker') return 'Nutrition';
      return 'Shared tools';
    };
    host.innerHTML=`<style>.fc-ppl .fl{display:grid;grid-template-columns:minmax(0,1fr) 114px;gap:3px 8px;line-height:1.35;padding:10px 0;border-bottom:1px solid #8293a52e}
      .fc-ppl .fl strong{font-size:14px;text-align:left}.fc-ppl .fl select{grid-column:2;grid-row:1}.fc-ppl .fl small:empty{display:none}
      .fc-ppl .fl small{display:block;grid-column:1/-1;text-align:left;font-size:14px;line-height:1.42;opacity:.88}.fc-ppl select{width:100%;min-height:44px}
      .fc-ppl .who{overflow-wrap:anywhere}.fc-ppl .group summary{font-weight:650;padding:12px 0}
      .fc-ppl [hidden]{display:none!important}.fc-ppl [data-fc-filter]{width:100%;padding:12px;color:inherit;background:transparent;border:1px solid #8494a6;border-radius:12px;font-size:16px}
      .fc-ppl .fc-msg:not(:empty){padding:10px;border:1px solid currentColor;border-radius:12px}
      .fc-ppl summary{cursor:pointer}.fc-ppl .group{border-top:1px solid #8293a53a}
      .fc-ppl label{display:block}</style>${tools?`<p class="sm">This phone last refreshed ${esc(checked)}. ${esc(clock.error)}</p>${filter}<p class="sm">Each switch saves immediately. Default clears that override. Choose access first. Feature switches apply inside enabled modules.</p>`:''}
       ${users.map((u,i)=>{
         u.flags ||= {};
         const link=/^https:\/\/docs\.google\.com\/spreadsheets\/d\/[\w-]+/.test(u.sheet||'');
         return `<details class="who" data-person="${i}"><summary><span class="nm">${esc(u.name||u.email)}</span>${supported(u)?' · admin':''}<div class="sm">${esc(u.email)} · ${u.last?'last seen '+when(u.last):'invited'}</div></summary>
           ${link?`<p><a href="${esc(u.sheet)}" target="_blank" rel="noopener">Open client Sheet</a></p>`:''}
           <p class="sm fc-msg" aria-live="polite"></p>
           ${groups.map((title,idx)=>{
             const rows=FEATURES.filter(f=>category(f)===title).map(f=>row(u,f,i)).join('')+(idx===1?legacyAI(u,i):'');
             return rows?`<details class="group" ${!tools||!idx?'open':''}><summary>${title}</summary>${rows}</details>`:'';
           }).join('')}
           ${tools?'<button class="fx-b" data-reset-features>Reset new feature overrides</button>':''}</details>`;
       }).join('')}`;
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
        person.hidden=!match&&!person.querySelector('.group:not([hidden])');
        if(q&&!person.hidden) person.open=true;
      }
    };
    async function update(control,reset) {
      const person=control.closest('[data-person]');
      const u=users[+person.dataset.person], msg=person.querySelector('.fc-msg');
      if(reset&&!confirm('Clear new feature overrides for '+u.email+'? Module access and original settings stay in place.'))return;
      const key=reset?'resetEnhancements':control.dataset.fcKey;
      const patch=reset?{on:true}:key==='aiMode'?{value:control.value}:{on:control.value===''?null:control.value==='1'};
      const controls=[...person.querySelectorAll('select,button')]; controls.forEach(s=>s.disabled=true);
      msg.textContent='Saving…';
      try {
        const j=await post('/admin/flag',{token:await getToken(),email:u.email,revision:u.revision,key,...patch});
        if (!j.flags) throw Error('Could not verify updated settings. Refresh the list.');
        u.flags=j.flags;u.revision=j.revision;
        if(me()?.email===u.email)set('fitco-flag-version',{email:u.email,revision:u.revision});
        msg.textContent='Saved. Clients receive changes when features next refresh.';
        if (me()?.email===u.email) {set(K_FL,u.flags);apply();}
      } catch(e) {msg.textContent='Could not save. '+e.message;}
      finally {
        controls.forEach(s=>{
          s.disabled=false;
          if (s.tagName==='SELECT') {
            const k=s.dataset.fcKey,v=u.flags[k];
            s.value=k==='aiMode'?readerMode(v):typeof v==='boolean'?(v?'1':'0'):'';
          }
        });
        if (msg.isConnected) person.insertBefore(msg,control.closest('.group')||control);
      }
    }
    host.onchange=e=>{if(e.target.matches('select[data-fc-key]'))update(e.target,false);};
    host.onclick=e=>{const b=e.target.closest('[data-reset-features]');if(b)update(b,true);};
  }

  window.FitcoFlags = { aiMode, AI_MODES, FEATURES, ADMINS, COACH, me, isAdmin, on, apply, refresh, signedOut, shareWithCoach, sharedWithCoach, shareHelp, renderPeople, worker, profile, status:()=>refreshFailure?{...status(),error:refreshFailure}:status() };
  apply();
})();

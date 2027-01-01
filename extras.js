/* FitCo extras.js (1.6.1). Shared by both apps; the same file is in cut-tracker and tfc-app.
   Everything here is for people using the apps day to day, and for Jonathan looking after them:
   - Error log (automatic) and activity log, sent to the fitco-push Worker; "Report a problem".
   - Help & FAQ, a 3-screen welcome tour, a "What's new" note after updates, "Delete my data".
   - Invites: an admin makes a personal link; the link opens a welcome page that walks them through
     adding the apps to their Home Screen, signing in and setting up.
   Each app calls FitcoExtras.init({ app, version, ... }) once. Nothing here touches the Sheet. */
(function () {
  const APP_NAME = 'The Fit Company', APP_URL = 'https://jsho27-jon.github.io/cut-tracker/';
  const TEST_USERS_URL = 'https://console.cloud.google.com/auth/audience';
  let C = { app: 'tracker', version: '', whatsNew: {}, tour: [], help: [], onSetup: null, sheetId: () => '', beforeLeave: null, existing: () => false };
  let wasExisting = false;
  const worker = () => ((window.CT_CONFIG && window.CT_CONFIG.PUSH_URL) || 'https://fitco-push.jsho27.workers.dev').replace(/\/$/, '');
  const token = () => { try { return (window.FitcoAuth && window.FitcoAuth.token && window.FitcoAuth.token()) || ''; } catch (e) { return ''; } };
  const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ---------- logging ---------- */
  let sentThisSession = 0;
  function send(kind, msg, detail, extra) {
    if (window.FITCO_QA || window.FITCO_SANDBOX || leavePending()) return Promise.resolve(false);
    if (kind === 'error' && ++sentThisSession > 25) return Promise.resolve(false);   // a broken loop can't flood the log
    const body = { token: token() || undefined, kind, app: C.app, version: C.version, msg: String(msg || '').slice(0, 300), detail: String(detail || '').slice(0, 2000), ua: navigator.userAgent.slice(0, 160), ...(extra || {}) };
    return fetch(worker() + '/log', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), keepalive: true }).then((r) => r.ok).catch(() => false);
  }
  function error(msg, detail) {
    const list = lsGet('fitco-log', []); list.unshift({ t: Date.now(), app: C.app, v: C.version, msg: String(msg || '').slice(0, 300), detail: String(detail || '').slice(0, 600) });
    lsSet('fitco-log', list.slice(0, 30)); return send('error', msg, detail);
  }
  const activity = (msg, extra) => send('activity', msg, '', extra);
  window.addEventListener('error', (e) => { if (e && e.message) error(e.message, `${e.filename || ''}:${e.lineno || ''}:${e.colno || ''}\n${(e.error && e.error.stack) || ''}`); });
  window.addEventListener('unhandledrejection', (e) => { const r = e && e.reason; if (r) error('Unhandled: ' + (r.message || String(r)), r.stack || ''); });

  /* ---------- the overlay all screens share ---------- */
  function css() {
    if (document.getElementById('fx-css')) return;
    const st = document.createElement('style'); st.id = 'fx-css';
    st.textContent = `.fx-ask{position:fixed;inset:auto 0 var(--tabs,0px);margin:0 auto;width:min(560px,100%);max-width:100%;padding:0;border:0;background:none;color:inherit;overflow:visible}.fx-ask::backdrop{background:#040c18a6}
.fx{position:fixed;inset:0;z-index:180;background:rgba(3,10,24,.72);display:flex;align-items:flex-end;justify-content:center;-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px)}
.fx-card{width:min(560px,100%);max-height:92vh;overflow:auto;background:#0f2340;color:#eef3fb;border:1px solid rgba(255,255,255,.14);border-radius:22px 22px 0 0;padding:20px 18px calc(18px + env(safe-area-inset-bottom));box-shadow:0 -10px 40px rgba(0,0,0,.4);font-size:var(--t16,16px);line-height:1.45}
html[data-theme=light] .fx-card{background:#f4f7fb;color:#13233d;border-color:rgba(0,0,0,.1)}[data-amoled] .fx-card{background:#0b0b0b}
.fx-card h2{margin:0 0 8px;font-size:var(--t22,22px)}.fx-card p{margin:8px 0}.fx-card .fx-m{opacity:.72;font-size:var(--t14,14px)}
.fx-card label{display:block;font-size:var(--t14,14px);font-weight:600;margin:12px 0 6px;opacity:.85}
.fx-card input,.fx-card textarea{display:block;width:100%;box-sizing:border-box;font:inherit;font-size:var(--t16,16px);padding:12px 14px;border-radius:14px;border:1px solid rgba(127,140,160,.45);background:rgba(127,140,160,.12);color:inherit}
.fx-card textarea{min-height:110px;resize:vertical}
.fx-card .fx-start select{width:100%;box-sizing:border-box}
.fx-card .fx-days{border:0;padding:0;margin:14px 0;display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:5px;min-width:0}
.fx-card .fx-days legend{font-size:var(--t14,14px);font-weight:600;padding:0 0 6px}
.fx-card .fx-days label{position:relative;margin:0;opacity:1}
.fx-card .fx-days input{position:absolute;inset:0;width:100%;height:100%;min-height:0;margin:0;opacity:0;cursor:pointer}
.fx-card .fx-days span{display:grid;place-items:center;min-height:46px;border:1px solid rgba(127,140,160,.55);border-radius:12px;font-size:var(--t13,13px)}
.fx-card .fx-days input:checked+span{background:#a04404;border-color:#a04404;color:#fff}
.fx-card .fx-days input:focus-visible+span{outline:3px solid currentColor;outline-offset:2px}
.fx-b{display:flex;align-items:center;justify-content:center;width:100%;min-height:50px;margin-top:12px;border-radius:999px;border:1px solid rgba(127,140,160,.45);background:rgba(127,140,160,.14);color:inherit;font-family:inherit;font-weight:700;font-size:var(--t16,16px);line-height:1;cursor:pointer;text-decoration:none;box-sizing:border-box;padding:0 16px}
.fx-b.pri{background:linear-gradient(#ffb066,#f07c1e);color:#111;border-color:transparent}
.fx-x{float:right;min-width:44px;min-height:44px;border-radius:999px;border:1px solid rgba(127,140,160,.45);background:transparent;color:inherit;font-size:var(--t20,20px);cursor:pointer}
.fx-dots{display:flex;gap:6px;justify-content:center;margin:12px 0 0}.fx-dots i{width:8px;height:8px;border-radius:50%;background:rgba(127,140,160,.5)}.fx-dots i.on{background:#a9c25a}
.fx-step{display:flex;gap:12px;align-items:flex-start;margin:12px 0}.fx-step b.n{flex:0 0 30px;height:30px;border-radius:50%;background:#a9c25a;color:#10203a;display:flex;align-items:center;justify-content:center}
.fx-faq details{border-top:1px solid rgba(127,140,160,.25);padding:10px 0}.fx-faq summary{font-weight:700;cursor:pointer;min-height:32px}
.fx-log{font-size:var(--t13,13px);border-top:1px solid rgba(127,140,160,.25);padding:8px 0}.fx-log b{font-size:var(--t14,14px)}.fx-log pre{white-space:pre-wrap;word-break:break-word;margin:4px 0 0;opacity:.75;font-size:var(--t12,12px)}
.fx-tag{display:inline-block;font-size:var(--t11,11px);font-weight:700;border-radius:999px;padding:1px 8px;margin-right:6px;background:rgba(127,140,160,.25)}.fx-tag.error{background:#7a2330;color:#fff}.fx-tag.report{background:#a9c25a;color:#10203a}`;
    document.head.appendChild(st);
  }
  function open(html, opts = {}) {
    css(); close();
    const o = document.createElement('div'); o.className = 'fx'; o.id = 'fx'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true');if (opts.info) o.dataset.info = '1';   // nothing to save here, so it never counts as unfinished editing
    o.innerHTML = `<div class="fx-card">${opts.noX ? '' : '<button class="fx-x" type="button" aria-label="Close">✕</button>'}${html}</div>`;
    document.body.appendChild(o);
    o.addEventListener('click', (e) => { if (e.target === o && !opts.noX) close(); if (e.target.closest('.fx-x')) close(); });
    return o.querySelector('.fx-card');
  }
  function close() { const o = document.getElementById('fx'); if (o) { draft = o.querySelector('#fx-note')?.value || ''; window.FitMotion?.leave(o); o.remove(); } }
  /* A question inside the app instead of a browser pop-up. Resolves true or false. Give a list of [value, label] instead of one
     label to offer several answers; it then resolves to the value. Back, Escape and a tap beside it mean no. */
  function ask(title, text, yes, danger) {
    css(); const many = Array.isArray(yes);
    return new Promise((done) => {
      const box = document.createElement('dialog'); box.className = 'fx-ask'; box.setAttribute('aria-labelledby', 'fx-ask-t');
      box.innerHTML = `<form method="dialog" class="fx-card"><h2 id="fx-ask-t">${esc(title)}</h2><p>${esc(text)}</p>${(many ? yes : [['yes', yes]]).map(([v, l], i) => `<button class="fx-b ${i ? '' : danger ? 'danger' : 'pri'}" value="${esc(v)}">${esc(l)}</button>`).join('')}<button class="fx-b" value="" autofocus>Cancel</button></form>`;
      box.addEventListener('click', (e) => { if (e.target === box) box.close(''); });
      box.onclose = () => { box.remove(); done(many ? box.returnValue : box.returnValue === 'yes'); };
      document.body.append(box); box.showModal();
    });
  }
  function closeAsk() { const q = document.querySelector('dialog.fx-ask[open]'); if (q) q.close(''); return !!q; }
  /* The phone's Back button: close an open note first. One without an X is waiting for an answer, so Back leaves it open. */
  function closeTop() { const o = document.getElementById('fx'); if (!o) return false; if (o.querySelector('.fx-x')) close(); return true; }

  /* ---------- Report a problem ---------- */
  let draft='';
  function report() {
    const c = open(`<h2>Report a problem</h2><p class="fx-m">Tell us what happened and what you expected. Your coach gets this with the app version and the last few errors on this phone. No food, weight or workout data is sent.</p>
      <label for="fx-note">What happened?</label><textarea id="fx-note" maxlength="1000" placeholder="e.g. I tapped Save weigh-in and nothing happened"></textarea>
      <button class="fx-b pri" type="button" id="fx-send">Send</button><p class="fx-m" id="fx-msg" aria-live="polite"></p>`);
    c.querySelector('#fx-note').value = draft;   // words typed before a tab was tapped are still here
    c.querySelector('#fx-send').addEventListener('click', async () => {
      const note = c.querySelector('#fx-note').value.trim(), m = c.querySelector('#fx-msg'); if (!note) { m.textContent = 'Write a few words first.'; return; }
      m.textContent = 'Sending…'; const recent = lsGet('fitco-log', []).slice(0, 8).map((x) => `${FitDay.time(x.t)} ${x.app} ${x.v}: ${x.msg}`).join('\n');
      const ok = await send('report', note.slice(0, 120), recent, { note });
      if (ok) { c.querySelector('#fx-note').value = ''; m.textContent = 'Sent ✓ Thanks. Your coach will take a look.'; setTimeout(close, 1400); } else m.textContent = "Couldn't send right now (no signal?). Try again in a moment.";
    });
  }

  /* ---------- Help & FAQ ---------- */
  const COMMON_FAQ = [
    ['Where is my data kept?', 'In your own Google Sheet, in your Google Drive. The app keeps a copy on this phone so it works without signal. Your coach can view your Sheet (view only) if it was shared during setup.'],
    ['What does "Synced" mean?', 'Everything you saved is in your Sheet. If it says changes are waiting, they are saved on this phone and upload as soon as you have signal and are signed in.'],
    ['Can I use it without signal?', 'Yes. Log as usual; it uploads later. Photo reading needs signal.'],
    ['How do I install it?', 'Android (Chrome): tap ⋮ then "Add to Home screen". iPhone (Safari): tap Share then "Add to Home Screen". Open it from the new icon from then on.'],
    ['How do I get the latest version?', 'Open More and check for updates. Close every app window and reopen to load an installed update. Pull down to sync your data.'],
    ['Something looks wrong', 'Open More, then Report a problem. It sends your note and the app version to your coach.'],
    ['How do I stop using the app?', 'Open More and choose Leave, near the bottom. It clears this phone, turns off reminders and stops sharing with your coach. Your Google Sheet stays yours.']
  ];
  function help() {
    const items = [...(C.help || []), ...COMMON_FAQ];
    open(`<h2>Help & FAQ</h2><div class="fx-faq">${items.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(window.FitLayout?FitLayout.say(a):a)}</p></details>`).join('')}</div>
      <button class="fx-b" type="button" id="fx-rp">Report a problem</button>`, { info: true }).querySelector('#fx-rp').addEventListener('click', report);
  }

  /* ---------- Welcome tour (once per app) and What's new (once per version) ---------- */
  function tour(force) {
    const key = 'fitco-tour-' + C.app; if (!force && lsGet(key, 0)) return false;
    const pages = (C.tour || []).filter((page,i)=>C.app!=='tracker'||window.FITCO_QA||FitcoFlags.on(['nutrition','weight','photos'][i])); if (!pages.length) return false;
    let i = 0;
    const show = () => { const [h, p] = pages[i]; const last = i === pages.length - 1;
      const c = open(`<h2>${esc(h)}</h2><p>${esc(p)}</p><div class="fx-dots">${pages.map((_, j) => `<i class="${j === i ? 'on' : ''}"></i>`).join('')}</div>
        <button class="fx-b pri" type="button" id="fx-next">${last ? 'Get started' : 'Next'}</button>${last ? '' : '<button class="fx-b" type="button" id="fx-skip">Skip</button>'}`, { noX: true, info: true });
      c.querySelector('#fx-next').addEventListener('click', () => { if (last) { lsSet(key, 1); close(); } else { i++; show(); } });
      const sk = c.querySelector('#fx-skip'); if (sk) sk.addEventListener('click', () => { lsSet(key, 1); close(); }); };
    show(); return true;
  }
  function whatsNew(force) {
    const key = 'fitco-seen-' + C.app, seen = lsGet(key, ''), notes = (C.whatsNew || {})[C.version];
    if (!force) { lsSet(key, C.version); if ((!seen && !wasExisting) || seen === C.version || !notes) return false; }   // brand-new people get the tour instead
    if (!notes) { open(`<h2>What's new</h2><p>You're on ${esc(C.version)}.</p>`, { info: true }); return true; }
    open(`<h2>What's new in ${esc(C.version)}</h2><ul>${notes.map((n) => `<li style="margin:6px 0">${esc(n)}</li>`).join('')}</ul><button class="fx-b pri" type="button" id="fx-ok">Got it</button>`, { info: true }).querySelector('#fx-ok').addEventListener('click', close);
    return true;
  }

  /* ---------- Delete my data / leave ---------- */
  const leaveKey='fitco-leave-pending';
  function leavePending(){return localStorage.getItem(leaveKey)!==null}
  function pendingLeave(){const raw=localStorage.getItem(leaveKey);return raw===null?null:JSON.parse(raw)}
  function saveLeave(o){
    const raw=JSON.stringify(o);localStorage.setItem(leaveKey,raw);
    if(localStorage.getItem(leaveKey)!==raw)throw Error('Could not save removal progress. Local data kept.');
  }
  function leaveClear(){
    for(const key of ['ct_queue_v1','tfc-queue','tfc-workout-times-outbox-v1']){
      const raw=localStorage.getItem(key);
      if(raw!==null){const q=JSON.parse(raw);if(!Array.isArray(q)||q.length)throw Error('Finish syncing before removal. Local data kept.')}
    }
    for(const key of ['ct_commit_v2','ct_rescue_v1','ct_setup_pending','tfc-pending-write','tfc-rescue','tfc-pending-url','tfc-append-doubt']){
      const raw=localStorage.getItem(key);if(raw!==null&&raw!=='null')throw Error('Resolve saved recovery work before removal. Local data kept.');
    }
    for(const key of ['tfc-workout-times-create-v1','tfc-workout-times-cache-v1','tfc-workout-clock-v1']){
      const raw=localStorage.getItem(key);if(raw===null)continue;
      const data=JSON.parse(raw);if(!data||typeof data!=='object'||Array.isArray(data))throw Error('Resolve saved workout time recovery first. Local data kept.');
      if(key==='tfc-workout-times-create-v1'&&Object.keys(data).length||
        key==='tfc-workout-times-cache-v1'&&Object.values(data).some(v=>v?.conflicts?.length||v?.duplicates?.length)||
        key==='tfc-workout-clock-v1'&&Object.values(data).some(v=>v?.observationV2?.active))
        throw Error('Resolve workout time recovery before removal. Local data kept.');
    }
    if(FitcoShell.busy())throw Error('Finish what you are editing and sync first. Local data kept.');
  }
  async function unshareCoach(sheetId,t,check) {
    const coach=(window.FitcoFlags&&window.FitcoFlags.COACH)||'fitco.jbs@gmail.com';
    async function permissions(){
      await check();
      const base=`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(sheetId)}/permissions`,headers={Authorization:'Bearer '+t};
      const matches=[];let next='';
      for(let i=0;i<40;i++){
        const r=await fetch(base+'?fields=nextPageToken,permissions(id,emailAddress)'+(next?'&pageToken='+encodeURIComponent(next):''),{headers,signal:AbortSignal.timeout(18000)});
        if(!r.ok)throw Error('Could not confirm Drive permissions. Local data kept.');
        const j=await r.json();if(!Array.isArray(j.permissions))throw Error('Drive permissions unverified.');
        matches.push(...j.permissions.filter(x=>String(x.emailAddress||'').toLowerCase()===coach));
        if(!j.nextPageToken)return {base,headers,matches};
        if(typeof j.nextPageToken!=='string'||j.nextPageToken===next)break;next=j.nextPageToken;
      }
      throw Error('Drive permission list incomplete.');
    }
    const {base,headers,matches}=await permissions();
    for(const p of matches){
      await check();
      // A lost reply or 404 proves nothing: verify by reading the complete list again.
      try{await fetch(base+'/'+encodeURIComponent(p.id),{method:'DELETE',headers,signal:AbortSignal.timeout(18000)})}catch{}
    }
    return (await permissions()).matches.length===0;
  }
  async function request(path,values={},t=token()){
    const r=await fetch(worker()+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...values,token:t}),signal:AbortSignal.timeout(18000)});
    const j=await r.json();if(!r.ok)throw Object.assign(Error(j.error||'Request failed'),{status:r.status});return j;
  }
  function leave(){
    if(window.FITCO_EMBED)return parent.FitcoShell.go('leave');
    const pending=leavePending();let saved;try{saved=pendingLeave()}catch{}
    const admin=saved?.admin??FitcoFlags.isAdmin();
    const box=open('<h2>Leave The Fit Company</h2><p>'+ (admin?'Admin accounts cannot be deleted here. This option only removes data from this browser.':'Remove local data only after server cleanup and removal of coach access are confirmed. Your Google Sheet and Drive files stay in Google. If removal is interrupted, return here to resume. Back up first.')+'</p><button class="fx-b danger" id="fx-del">'+(pending?'Resume removal':admin?'Reset this browser':'Leave The Fit Company')+'</button><button id="fx-cancel" class="fx-b">Close</button><p role="status"></p>');
    box.querySelector('#fx-cancel').onclick=close;
    box.querySelector('#fx-del').onclick=async e=>{
      if(window.FITCO_QA)return;
      const b=e.target,msg=box.querySelector('[role=status]');b.disabled=true;
      let active=false,purging=false;
      try{
        if(!token())throw Error('Sign in with your original Google account before removal.');
        leaveClear();
        const o=FitcoGuard.owner(),t=token(),existing=pendingLeave();
        const check=async()=>{
          const current=FitcoGuard.owner();
          if(!o?.email||token()!==t||current?.email!==o.email||current?.id!==o.id||(FitcoFlags.me()?.email?FitcoFlags.me()?.email!==o.email||FitcoFlags.isAdmin()!==admin:!existing||existing.email!==o.email)||await FitcoGuard.identity(t)!==o.email)throw Error('Account changed. Local data kept.');
          if(token()!==t||FitcoGuard.owner()?.email!==o.email||FitcoGuard.owner()?.id!==o.id)throw Error('Account changed. Local data kept.');
          leaveClear();
        };
        await check();
        if(existing&&(existing.email!==o.email||existing.sheet!==o.id||existing.admin!==admin))throw Error('Removal belongs to a different account. Local data kept.');
        if(!await ask('Remove your data?',admin?'Reset this browser only? Your server account stays.':'Local data goes away only after cleanup is confirmed. Your Google Sheet stays.','Remove it',true))return;
        await check();
        if(FitcoShell.canFreezeLeave&&!FitcoShell.canFreezeLeave())throw Error('Finish syncing and editing first. Local data kept.');
        saveLeave(existing||{email:o.email,sheet:o.id,admin,cursor:null});active=true;
        await FitcoShell.freezeLeave();await check();
        if(!admin){
          const reg=await navigator.serviceWorker?.getRegistration('/cut-tracker/'),sub=await reg?.pushManager?.getSubscription();
          if(sub){await check();const r=await request('/unsubscribe',{endpoint:sub.endpoint},t);if(r?.ok!==true)throw Error('Notification removal unverified.');if(!await sub.unsubscribe())throw Error('Check notification permissions and retry.')}
          if(o.id&&!await unshareCoach(o.id,t,check))throw Error('Could not confirm coach removal. Local data kept.');
          let cursor=pendingLeave()?.cursor,complete=false;
          for(let i=0;i<40;i++){
            await check();
            const r=await request('/leave',{confirm:true,cursor:cursor||undefined},t);
            await check();
            if(r?.ok===true&&r.more===false){complete=true;break}
            if(r?.ok!==true||r.more!==true||typeof r.cursor!=='string'||!/^leave-v1-[a-f0-9]{32}$/.test(r.cursor)||r.cursor===cursor)throw Error('Server cleanup not confirmed. Local data kept.');
            cursor=r.cursor;saveLeave({email:o.email,sheet:o.id,admin,cursor});
          }
          if(!complete)throw Error('Server cleanup is still incomplete. Resume removal to continue. Local data kept.');
        }
        await check();
        // Clear only after the exact current account's terminal acknowledgement.
        // Sign-out clears credentials synchronously; no subsequent account writes are permitted.
        await FitcoAuth.signOut();
        if(FitcoGuard.owner()?.email!==o.email||FitcoGuard.owner()?.id!==o.id||token())throw Error('Account changed. Local data kept.');
        leaveClear();purging=true;
        // Keep the account anchor through the local cleanup so an interrupted
        // removal can still be resumed with the original Google account.
        const remove=k=>{localStorage.removeItem(k);if(localStorage.getItem(k)!==null)throw Error('Local removal could not be confirmed.');};
        for(const k of Object.keys(localStorage))if(k!==leaveKey&&k!=='fitco-owner-v2'&&/^(ct_|fitco[-_]|tfc[-_]|cpb-|fc-cards-)/.test(k))remove(k);
        remove('fitco-owner-v2');
        try{remove(leaveKey)}catch(e){
          // Restore the account anchor if the last marker could not be removed.
          // This is best effort; storage failure can require manual recovery.
          try{localStorage.setItem('fitco-owner-v2',JSON.stringify(o))}catch{}
          throw e;
        }
        location.replace('./');
      }catch(err){msg.textContent=err.message+' '+(purging?'Server cleanup (or the admin browser-reset check) was confirmed, but local removal may be partial. Do not start a new setup; reopen to resume.':active?'Removal may be partly complete. Close and resume when online; local data remains until completion.':'')}finally{b.disabled=false}
    };
  }
  async function trackStep(step){
    const invite=lsGet('fitco-last-invite','');
    if(!invite||!token()||window.FITCO_QA||leavePending())return;
    try{await request('/invite/step',{invite,step})}catch(e){lsSet('fitco-step-error',e.message)}
  }
  function setupDone({shared,synced}={}){
    activity('Set up');trackStep(C.app);trackStep('setup');if(shared)trackStep('shared');if(synced)trackStep('sync');
  }
  window.addEventListener('appinstalled',()=>trackStep('installed'));
  async function install(){
    if(installEvt){const e=installEvt;installEvt=null;await e.prompt();return}
    open('<h2>Install the app</h2><p>In Chrome, open the browser menu and look for Install app or Add to Home screen. In Safari on iPhone, use Share, then Add to Home Screen. If already installed, open the existing icon.</p>');
  }
  const supportCount=()=>request('/admin/support',{countOnly:true});
  function renderSupport(host,current,update){
    const labels={open:'Open',progress:'In progress',resolved:'Resolved'};
    host.innerHTML=`<div class="support-top"><strong role="status"></strong><button type="button">Refresh</button></div>
      <div class="support-pref"></div><div class="support-list"></div>
      <button hidden class="support-next" type="button">Older reports</button>
      <p><small>Reports from this update stay here for 30 days. For earlier reports, see <button type="button" data-go="logs">Activity log</button></small></p>`;
    const find=s=>host.querySelector(s),msg=find('[role=status]'),list=find('.support-list'),prefs=find('.support-pref');
    const refresh=find('.support-top button'),next=find('.support-next'),records=new Map();
    let unresolved=0,cursor;
    const showCount=()=>{msg.textContent=unresolved+' unresolved';update(unresolved)};
    function lock(busy){
      for(const b of host.querySelectorAll('button,select,input'))b.disabled=busy;
    }
    function connected(){
      if(!current())return false;
      if(!token()||!navigator.onLine){msg.textContent='Sign in online to view reports.';return false}
      return true;
    }
    async function save(path,params,success,undo,error){
      if(!connected()){undo();return}
      lock(true);error.textContent='Saving…';
      try{
        await request('/admin/support/'+path,params);
        if(current()){success();error.textContent='Saved'}
      }catch{
        if(current()){undo();error.textContent='Save unconfirmed. Refresh before retrying.'}
      }finally{if(current())lock(false)}
    }
    function preference(data){
      if(!FitcoFlags.on('supportAlerts'))return;
      prefs.innerHTML=`<label><input type="checkbox"> Push alerts for this account</label>
        <small>${data.subscribed?'New reports trigger an alert on registered phones.':'Turn on phone notifications in the main app’s reminder settings to receive alerts.'}</small>
        <small role="status"></small>`;
      const box=prefs.querySelector('input');
      box.checked=!!data.alerts;
      box.onchange=()=>{
        const alerts=box.checked;
        save('alerts',{alerts},()=>{},()=>box.checked=!alerts,prefs.querySelector('[role=status]'));
      };
    }
    function draw(r){
      if(records.has(r.id))return;
      records.set(r.id,r);
      const row=document.createElement('details');
      row.innerHTML=`<summary><span></span><strong>${esc((r.note||r.msg||'Report').slice(0,100))}</strong>
         <small>${esc(r.email)} · ${FitDay.time(r.t)}</small></summary>
         <p>${esc(r.note||r.msg)}</p>${/^[^\s@]+@[^\s@]+$/.test(r.email||'')?`<div class="pair"><a class="action" href="mailto:${encodeURIComponent(r.email).replace('%40','@')}?subject=${encodeURIComponent('Your report in The Fit Company')}">Email</a><button class="action" type="button" data-their-page>Open their page</button></div>`:''}
         <label>Status <select>${Object.entries(labels).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')}</select></label>
         <small role="status"></small>
         <details><summary>Diagnostics</summary><small>${esc(r.app)} · ${esc(r.version)}</small><p>${esc(r.ua)}</p><p>${esc(r.detail||'No recent errors recorded.')}</p></details>`;
      const select=row.querySelector('select'),page=row.querySelector('[data-their-page]');
      if(page)page.onclick=()=>{FitcoFlags.wantPerson(r.email);FitcoShell.go('people')};
      const display=()=>{select.value=r.status;row.dataset.state=r.status;row.querySelector('summary span').textContent=labels[r.status]};
      display();
      select.onchange=()=>{
        const status=select.value;
        save('status',{id:r.id,status},()=>{
          unresolved=Math.max(0,unresolved+Number(r.status==='resolved')-Number(status==='resolved'));
          r.status=status;display();showCount();
        },display,row.querySelector('[role=status]'));
      };
      list.append(row);
    }
    async function load(older=false){
      if(!connected())return;
      lock(true);msg.textContent='Checking reports…';
      try{
        const data=await request('/admin/support',older?{cursor}:{});
        if(!current())return;
        if(!older){list.replaceChildren();records.clear();preference(data)}
        for(const report of data.reports)draw(report);
        cursor=data.cursor;next.hidden=!cursor;
        unresolved=data.unresolved;showCount();
        if(!records.size&&!cursor)msg.textContent='No reports yet';
      }catch{if(current())msg.textContent='Couldn’t check reports. Refresh to retry.'}
      finally{if(current())lock(false)}
    }
    refresh.onclick=()=>load();next.onclick=()=>load(true);load();
  }
  async function renderLogs(host){
    host.innerHTML=`<form><input placeholder="Search this log" aria-label="Search log"><select aria-label="Type"><option value="">All events</option><option>activity</option><option>report</option><option>error</option></select><button>Search</button></form><div class="events"></div><button class="next">Load older events</button><p role="status"></p>`;
    const form=host.querySelector('form'),area=host.querySelector('.events'),next=host.querySelector('.next'),msg=host.querySelector('[role=status]');
    const separate=true;
    function drawInvites(data,area,msg,seen=new Set()){
        for(const inv of data.invites||[]){
          if(seen.has(inv.code))continue;seen.add(inv.code);
          const d=document.createElement('details');
          d.innerHTML=`<summary>Invite · ${esc(inv.name)}</summary><p>${esc(inv.email)} · ${esc(inv.steps.join(' · ')||'Waiting')}</p><a href="${esc(inviteLink(inv.code))}" target="_blank" rel="noopener">Invitation</a>`;
          if(!inv.steps.includes('testReady')){
            const b=document.createElement('button');b.textContent='Mark Google test user added';d.append(b);
            b.onclick=()=>request('/admin/invite/update',{code:inv.code}).then(()=>b.textContent='Marked ready').catch(e=>msg.textContent=e.message);
          }
          area.append(d)
        }
    }
    const box=document.createElement('details'),seen=new Set();
      box.innerHTML='<summary>Invitations</summary><div></div><p role="status"></p><button>Load invitations</button>';
      host.prepend(box);
      const more=box.querySelector('button'),status=box.querySelector('p');
      let cursor;
      more.onclick=async()=>{
        more.disabled=true;status.textContent='Loading…';
        try{
          const page=await request('/admin/invites',{cursor});
          drawInvites(page,box.querySelector('div'),status,seen);
          cursor=page.cursor;more.hidden=!cursor;more.textContent='Load more invitations';
          status.textContent=seen.size+' shown';
        }catch(e){status.textContent=e.message}finally{more.disabled=false}
      };
      box.ontoggle=()=>{if(box.open&&!seen.size&&!more.disabled&&!more.hidden)more.click()};
    form.hidden=false;
    async function load(cursor){
      msg.textContent='Loading…';next.disabled=true;
      try{
        const data=await request('/admin/logs',{cursor,separate,kind:form.querySelector('select').value,query:form.querySelector('input').value});
        if(!cursor)area.replaceChildren();
        for(const x of data.logs){
          const d=document.createElement('details');
          d.innerHTML=`<summary>${x.resolved?'✓ ':''}${esc(x.kind)} · ${esc(x.msg)}</summary><p>${esc(x.email)} · ${esc(x.app)} ${esc(x.version)} · ${FitDay.time(x.t)}</p><p>${esc(x.detail)} ${esc(x.note)}</p>`;
          if(!x.resolved&&x.kind!=='activity'){
            const b=document.createElement('button');b.textContent='Mark resolved';d.append(b);
            b.onclick=()=>request('/admin/log/resolve',{id:x.id}).then(()=>b.textContent='Resolved').catch(e=>msg.textContent=e.message)
          }
          area.append(d)
        }
        msg.textContent=data.logs.length?'':'No matching events on this page.';
        next.hidden=!data.cursor;next.onclick=()=>load(data.cursor);
      }catch(e){msg.textContent=e.message}finally{next.disabled=false}
    }
    form.onsubmit=e=>{e.preventDefault();load()};await load();
  }
  const inviteLink = (code) => APP_URL + '?invite=' + encodeURIComponent(code);
  /* Starting values a coach can choose. Every field can be left alone; setup then asks the person or suggests a number. */
  const NEW_PERSON=['stillBackground'];
  function startingValues(){
    const pick=(k,label,options)=>'<label for="fx-p-'+k+'">'+label+'</label><select id="fx-p-'+k+'" data-profile="'+k+'">'+options.map(([v,t])=>'<option value="'+v+'">'+t+'</option>').join('')+'</select>';
    const number=(k,label)=>'<label for="fx-p-'+k+'">'+label+'</label><input id="fx-p-'+k+'" data-profile="'+k+'" type="number" inputmode="numeric" min="0" step="1" placeholder="Suggest for them">';
    return '<details class="fx-start"><summary>Starting values (optional)</summary><p class="fx-m">Leave anything blank and setup will ask them or suggest it.</p>'+
      pick('phase','Goal',[['','They choose'],['cut','Lose fat'],['maintenance','Stay the same'],['bulk','Build muscle']])+
      pick('program','Program',[['','They choose'],['ul','Upper / Lower, 4 days'],['pp','Push / Pull, 4 days'],['ppl','Push / Pull / Legs, 6-day rotation']])+
      '<fieldset class="fx-days"><legend>Training days</legend>'+['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map((d,i)=>'<label><input type="checkbox" data-day="'+i+'"><span>'+d+'</span></label>').join('')+'</fieldset>'+
      number('kcal','Calories a day')+number('protein','Protein a day (g)')+number('fat','Fat a day (g)')+
      '<label for="fx-p-maintenance_days">Dates to eat at maintenance</label><input id="fx-p-maintenance_days" data-profile="maintenance_days" autocomplete="off" placeholder="2027-01-15, 2027-02-14"></details>';
  }
  function inviteForm() {
    const c = open(`<h2>Invite a client</h2><p class="fx-m">They get a personal link that walks them through installing The Fit Company, signing in and setting up. The link works for 30 days.</p>
      <label for="fx-in">First name</label><input id="fx-in" maxlength="40" autocomplete="off">
      <label for="fx-ie">Their Gmail (the Google account they'll sign in with)</label><input id="fx-ie" type="email" inputmode="email" autocomplete="off" placeholder="name@gmail.com">
      <button class="fx-b pri" type="button" id="fx-go">Make invite link</button><div id="fx-out" aria-live="polite"></div>`);
    c.querySelector('#fx-go').insertAdjacentHTML('beforebegin',`<p>Choose what they can use. This replaces any access they already have.</p>
    ${['nutrition','weight','photos','workouts'].map(k=>'<label style="display:flex;gap:10px;align-items:center"><input type="checkbox" style="width:24px;flex:none" data-grant="'+k+'">'+esc(FitcoFlags.FEATURES.find(f=>f.key===k).label)+'</label>').join('')}
    <label style="display:flex;gap:10px;align-items:center"><input type="checkbox" style="width:24px;flex:none" id="fx-easy" checked>Start with a still background. It uses less data</label>
    ${startingValues()}`);
    c.querySelector('#fx-go').addEventListener('click', async () => {
      const name = c.querySelector('#fx-in').value.trim(), email = c.querySelector('#fx-ie').value.trim(), out = c.querySelector('#fx-out');
      if(!c.querySelector('[data-grant]:checked')&&!await ask('Nothing is switched on','This person will be able to sign in but see nothing yet.','Make the link anyway'))return;
      if(!email||!c.querySelector('#fx-ie').checkValidity()){out.textContent='Enter a valid email address.';return}
      if (!name) { out.innerHTML = '<p>Enter their first name.</p>'; return; }
      const submit=c.querySelector('#fx-go');
      if(submit.disabled)return;
      submit.disabled=true;
      out.textContent='Checking existing access…';
      try {
        const target=email.toLowerCase();
        const flags=Object.fromEntries([...c.querySelectorAll('[data-grant]')].map(x=>[x.dataset.grant,x.checked]));
        const profile=Object.fromEntries([...c.querySelectorAll('[data-profile]')].map(x=>[x.dataset.profile,x.value.trim()]));
        const picked=[...c.querySelectorAll('[data-day]:checked')].map(x=>x.dataset.day);if(picked.length)profile.training_days=picked.join(',');
        if(profile.kcal&&!(+profile.kcal>=1200&&+profile.kcal<=6000)){out.textContent='Calories a day must be 1,200 to 6,000.';return}
        const dates=(profile.maintenance_days||'').split(',').map(x=>x.trim()).filter(Boolean);
        if(dates.some(x=>!/^\d{4}-\d{2}-\d{2}$/.test(x)||Number.isNaN(Date.parse(x)))){out.textContent='Write each maintenance date like 2027-01-15.';return}
        const {revision,grants}=await request('/admin/access',{email:target});
        if(!Number.isInteger(revision))throw Error('The server needs an update before you can invite clients.');
        const differences=Object.keys(flags).filter(k=>!!grants[k]!==flags[k]);
        if(revision&&differences.length&&!await ask('Replace their access?',target+' already has access. Changes: '+differences.map(k=>k+(flags[k]?' on':' off')).join(', ')+'.','Replace access')){
          out.textContent='Cancelled. No access changed.';return;
        }
        flags.combined=true;   // every app does everything now; phones that have not updated yet still ask for this
        out.textContent='Making the link…';
        const j=await request('/admin/invite',{name,email:target,flags,profile,revision});
        let easy='';
        if(c.querySelector('#fx-easy')?.checked)try{
          for(let i=0,at=j.revision;i<NEW_PERSON.length;i++)at=(await request('/admin/flag',{email:target,key:NEW_PERSON[i],on:true,revision:at})).revision;
        }catch(e){easy='<p><b>The link works, but the still background is not switched on.</b> Turn it on under Settings, People & features.</p>'}
        const link = inviteLink(j.code), text = `Hi ${name}! Here's your invitation to The Fit Company. Open this link on your phone and follow the steps. ${link}`;
        out.innerHTML = easy+`<p><b>Step 1, before they sign in:</b> add ${esc(email || 'their Gmail')} as a Test user in Google Cloud (Google blocks their sign-in until you do).</p>
          <a class="fx-b" href="${TEST_USERS_URL}" target="_blank" rel="noopener">Open Google Cloud test users</a>
          <p><b>Step 2:</b> send them the link.</p><button class="fx-b pri" type="button" id="fx-share">Send invite…</button><p class="fx-m" style="word-break:break-all">${esc(link)}</p>`;
        out.tabIndex=-1;out.focus({preventScroll:true});out.scrollIntoView({block:'start'});
        out.querySelector('#fx-share').addEventListener('click', async () => {
          try { if (navigator.share) await navigator.share({ title: 'The Fit Company', text, url: link }); else { await navigator.clipboard.writeText(text); out.querySelector('#fx-share').textContent = 'Copied. Paste it into a text or email.'; } } catch (e) {}
        });
      } catch (e) { out.textContent='Could not make the link. '+e.message; }
      finally{submit.disabled=false}
    });
  }
  /* The person opens the link: welcome page with the steps. */
  let installEvt = null; window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; });
  function init(opts) {
    C = { ...C, ...opts };
    try { wasExisting = !!C.existing(); } catch (e) {}
    if(window.FITCO_SANDBOX||window.FitcoShell)return;
    if(window.FITCO_EMBED){if(wasExisting&&!lsGet('fitco-tour-'+C.app,0))lsSet('fitco-tour-'+C.app,1);return}
    if (wasExisting && !lsGet('fitco-tour-' + C.app, 0)) lsSet('fitco-tour-' + C.app, 1);   // people already using the app skip the tour
    try { const prev = lsGet('fitco-ver-' + C.app, ''); if (prev !== C.version) { lsSet('fitco-ver-' + C.app, C.version); if (prev) setTimeout(() => activity(`Updated ${prev} → ${C.version}`), 4000); } } catch (e) {}

  }
  window.FitcoExtras={leavePending,init,error,activity,report,help,tour,whatsNew,leave,inviteForm,setupDone,renderLogs,supportCount,renderSupport,close,closeTop,ask,closeAsk,open,inviteLink,install,step:trackStep,trackStep};
})();

/* New client enrollment. Only create one Sheet across retries, never initialize
   an existing Tracker installation over saved records. */
window.TrackerSetupFlow=(()=>{
  let creating=false;
  const module=k=>window.FITCO_QA||FitcoFlags.on(k);
  const occupied=()=>Boolean(ownSheet() || QUEUE.length || Object.values(DB.tables).some(t=>Object.keys(t).length) || loadJSON('tfc-queue')?.length || loadJSON('cpb-sessions')?.length);
  function problem(message){return new NetError(message,'guard');}
  async function verify(token,id){
    if(window.FITCO_QA)return;
    if(!FitcoFlags.on('ctAccount')) throw problem('Your coach has paused uploads for food and progress.');
    if(!token||!id)throw problem('Sign in and connect your own Sheet.');
    try{await window.FitcoGuard.check(token,id);}
    catch(e){throw problem(e.message||'Check the Google account and linked Sheet.');}
  }
  async function auth(){
    let t=FA.token();
    if(!t) { t=await FA.signIn(); FitcoExtras.activity('Signed in'); }
    await FitcoFlags.refresh(t,{app:'tracker',sheet:ownSheet()});
    if(!FA.token()||!FitcoFlags.me()?.email) throw problem('Unable to verify your Google account. Sign in again.');
    return t;
  }
  function prefill(w,name){
    const profile=FitcoFlags.on('clientProfiles') && !FitcoFlags.isAdmin() ? FitcoFlags.profile?.() || {} : {};
    const person=FitcoFlags.me()?.email || '';
    const hide=(id)=>{ $('#'+id,w).closest('.grid2').hidden=true; $('#'+id,w).closest('.grid2').classList.add('hidden'); };
    if(!module('weight')) hide('suW');
    if(!module('nutrition')){
      hide('suK'); hide('suF');
      if(!module('weight')){ const p=$('#suPhase',w); p.previousElementSibling.hidden=true; p.classList.add('hidden'); }
    }
    if(name) $('#suName',w).value=name;
    else if(!$('#suName',w).value)$('#suName',w).value=(FitcoFlags.me()?.name||'').split(' ')[0];
    if(!FitcoFlags.isAdmin() && !window.FITCO_QA){
      for(const [id,key] of [['suK','kcal'],['suP','protein'],['suF','fat']]) $('#'+id,w).value=profile[key] ?? '';
      if(['cut','maintenance','bulk'].includes(profile.phase)) $('#suPhase',w).value=profile.phase;
    }
    if(person) $('p',w).textContent='Signed in as '+person+'. Your Sheet stays in your own Google account.';
    const pending=loadJSON('ct_setup_pending');
    const url=ownSheet() || (pending?.email===person ? pending.url : '');
    if(url){
      $('#suMode',w).value='paste'; $('#suPasteBox',w).classList.remove('hidden'); $('#suUrl',w).value=url;
    }
    const select=$('#suMode',w);
    select.add(new Option('Reconnect my existing data','restore'));
    select.addEventListener('change',()=>{ $('#suPasteBox',w).classList.toggle('hidden',select.value==='create'); });
    if(ownSheet() && META.lastSync) select.value='restore';
  }
  async function start(name=''){
    if(!FitcoFlags.on('ctSetup') || window.FITCO_QA){openSetup(false,name); return;}
    try{
      await auth();
      if(!['nutrition','weight','photos'].some(module)) throw problem('Ask your coach to turn on food, weight or photos first.');
      if(!$('#suGo')) openSetup(false,name);
    }catch(e){showBanner(e.message||'Sign in before setup.',()=>start(name));}
  }
  function configure(o){
    const t=todayStr(),profile=FitcoFlags.on('clientProfiles') && !FitcoFlags.isAdmin()?FitcoFlags.profile?.()||{}:{};
    const values={phase:o.phase, start_date:t, photo_anchor_date:t};
    if(module('weight')) Object.assign(values,{start_weight:String(o.weight),goal_low:String(o.goal||o.weight),goal_high:String(o.goal||o.weight)});
    if(!FitcoFlags.isAdmin() && !window.FITCO_QA){
      values.maintenance_days=profile.maintenance_days||' ';
      values.training_days=profile.training_days||'none';
      values.start_bodyfat=' ';
    }
    CT.updatesettings(values);
    if(module('nutrition')){
      const carbs=Math.max(0,Math.round((o.kcal-4*o.protein-9*o.fat)/4));
      CT.updatetargets(o.phase,{kcal:macroKcal(o.protein,carbs,o.fat),proteinMin:o.protein,proteinMax:o.protein+10,carbs,fat:o.fat});
    }
    if(module('weight')) CT.upsertdaily(t,{weight:String(o.weight)});
  }
  async function apply(o){
    if(creating) throw problem('Setup is already running.');
    if(window.FITCO_QA){
      nameSet(o.name);writeLS(LS_SHEET_URL,o.url);localStorage.setItem('fitco-sheet-url',o.url);TrackerStore.batch(()=>configure(o));return {status:'ok',shared:'self'};
    }
    if(parent.FitcoShell?.enrolling||loadJSON('tfc-pending-url'))throw problem('Finish workout setup first.');
    parent.FitcoShell.enrolling=true;creating=true;
    try {
      const tok=await auth(), email=FitcoFlags.me().email;
      if(!['nutrition','weight','photos'].some(module)) throw problem('Ask your coach to turn on food, weight or photos.');
      if(SYNC.pending)await SYNC.pending;
      let url=o.url, partial=loadJSON('ct_setup_pending');
      const again=partial?.email===email && !!ownSheet() && parseSheetId(partial.url)===SHEET_ID();   // this setup, interrupted earlier
      if(again)for(const op of QUEUE){op.tries=0;delete op.failed;}
      if(occupied() && (o.mode==='create'?!again:parseSheetId(url)!==SHEET_ID())) throw problem('This device already contains data or a linked Sheet. Sync and back up before switching.');
      if(o.mode==='create'){
        if(partial?.email===email && partial.url) url=partial.url;
        else {
          url=await FitcoCore.createSheet(tok,o.name);
          writeLS('ct_setup_pending',{email,url});
        }
      }
      const id=parseSheetId(url);
      if(!id || !/^[a-zA-Z0-9_-]{20,}$/.test(id)) throw problem('Enter a valid Google Sheet ID or link.');
      url='https://docs.google.com/spreadsheets/d/'+id+'/edit';
      await verify(tok,id);
      const meta=await gfetch(SHEETS+id+'?fields=sheets(properties(title))');
      const titles=(meta.sheets||[]).map(x=>x.properties.title);
      const hasData=titles.includes(tabName('Settings'))||titles.includes(tabName('Daily'))||titles.includes(tabName('FoodEntries'));
      if(!hasData&&o.mode==='restore') throw problem('No food or progress data found in that Sheet. Check the link, or choose to use it as a new Sheet.');
      writeLS(LS_SHEET_URL,url);localStorage.setItem('fitco-sheet-url',url);nameSet(o.name);
      setupDone=false;SHEETMETA={};
      if(!hasData && !T('Settings').start_date) TrackerStore.batch(()=>configure(o));
      if(!await syncNow('setup')) throw problem('Setup is saved on this phone. Retry once connected to complete the first sync.');
      const sh=FitcoFlags.sharedWithCoach(id)?'ok':FitcoConsent.coach()||FitcoFlags.isAdmin()?await FitcoFlags.shareWithCoach(tok,id):'declined';
      await FitcoFlags.refresh(tok,{app:'tracker',sheet:url});
      localStorage.removeItem('ct_setup_pending');
      return {status:'ok',url,shared:sh,message:'Ready, '+o.name+'. Your Sheet synced.'+(sh==='ok'?' Shared with your coach (view only).':sh==='self'?'':sh==='declined'?' Your Sheet is private. You can share it with your coach in settings.':' Tap Share with my coach in settings to finish sharing.')};
    } finally { parent.FitcoShell.enrolling=false;creating=false; }
  }
  let sent=false;
  function synced(){
    if(!sent && !window.FITCO_QA && hasToken()){
      sent=true;
      if(FitcoFlags.on('ctPush') && pushState()==='on') pushSync().catch(()=>{sent=false;});
      if(FitcoExtras.step) Promise.resolve(FitcoExtras.step('sync')).catch(()=>{sent=false;});
    }
  }
  return {pending:()=>creating,verify,auth,occupied,start,prefill,module,apply,synced};
})();
window.TrackerSetup=TrackerSetupFlow.start;

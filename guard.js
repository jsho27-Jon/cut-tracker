/* Loaded before application code. Sandbox tests get separate, volatile storage. */
(() => {
  const page=location.pathname.split('/').pop();
  const module=page==='fitness.html'?'fitness':page==='tracker.html'?'tracker':'';
  if(module){
    const sandbox=new URLSearchParams(location.search).has('checks');
    if(sandbox){
      try {
        for(const which of ['localStorage','sessionStorage']){
          const mem=new Map();
          const storage={get length(){return mem.size},key:i=>Array.from(mem.keys())[i]??null,
            setItem:(k,v)=>mem.set(String(k),String(v)),removeItem:k=>mem.delete(k),
            getItem:k=>mem.get(String(k))??null,clear:()=>mem.clear()};
          Object.defineProperty(window,which,{value:storage});
          if(window[which]!==storage) throw Error('Isolation unavailable');
        }
        const native=fetch.bind(window);
        window.fetch=(u,opt={})=>{
          const url=new URL(u.url||u,location.href);
          return url.origin===location.origin && url.pathname===new URL('qa-label.jpg',location.href).pathname && (opt.method||'GET')==='GET'
             ?native(url,opt):Promise.reject(Error('Offline test'));
        };
        window.FITCO_SANDBOX=true;window.FITCO_QA=true;
      } catch(e) { window.stop(); throw e; }
    }else if(parent!==window && ((parent.FitcoShell?.permitsEngineFrame?
      parent.FitcoShell.permitsEngineFrame(module,window):parent.FitcoShell?.permits(module))||
      (module==='tracker'&&location.search==='?reminders=1'&&parent.FitcoShell?.permitsReminderFrame?.(window)))){
      window.FITCO_EMBED=module;
      document.documentElement.dataset.embedded=module;
    }else{
      window.stop();location.replace(parent!==window?'about:blank':'./'+location.hash);return;
    }
  }
  const read=k=>{try{return JSON.parse(localStorage.getItem(k))}catch{return null}};
  /* Older versions had one Sheet link built in. A phone that relied on it already remembers which Sheet it checked, so keep using that one. */
  try{const id=read('fitco-owner-v2')?.id;if(id&&!localStorage.getItem('fitco-sheet-url')&&!read('ct_sheet_url_v1')&&!read('cpb-sync')?.url)localStorage.setItem('fitco-sheet-url','https://docs.google.com/spreadsheets/d/'+id+'/edit')}catch{}
  let tokenSeen='',user,until=0;
  const fail=msg=>{throw Object.assign(Error(msg),{code:'account',kind:'account'})};
  async function identity(token) {
    if(!token || window.FitcoAuth.token()!==token) fail('Sign in again.');
    if(tokenSeen===token && Date.now()<until)return user;
    const r=await fetch('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress,displayName)',{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(16000)});
    if(r.status===401)window.FitcoAuth.invalidate();
    if(!r.ok)fail('Cannot verify Google account. Sign in again.');
    const email=String((await r.json()).user?.emailAddress||'').trim().toLowerCase();
    if(!email||window.FitcoAuth.token()!==token)fail('Google account changed. Sign in again.');
    user=email;until=Date.now()+300000;tokenSeen=token;return user;
  }
  const owner=()=>read('fitco-owner-v2');
  async function check(token,id) {
    if(window.FITCO_SANDBOX)return true;
    if(window.FITCO_EMBED)return parent.FitcoGuard.check(token,id);
    const email=await identity(token);
    const o=owner();
    if(!o||o.email!==email||email!==FitcoFlags.me()?.email)fail('Account mismatch. Upload paused.');
    if(!id || !/^[\w-]{15,}$/.test(id))fail('Check the Sheet link.');
    if(o.id && o.id!==id)fail('Different Sheet selected. Pending work stays here.');
    if(!o.id){
      const resp=await fetch('https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(id)+'?fields=spreadsheetId',{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(16000)});
      if(!resp.ok || (await resp.json()).spreadsheetId!==id)fail('Cannot confirm access to this Sheet.');
      const latest=owner();
      if(!latest||latest.email!==email||(latest.id&&latest.id!==id)||FitcoAuth.token()!==token)fail('Setup changed. Try again.');
      localStorage.setItem('fitco-owner-v2',JSON.stringify({email,id}));
    }
    return true;
  }
  function sheet(url){return String(url||'').match(/\/d\/([\w-]+)/)?.[1]||(/^[\w-]{15,}$/.test(url||'')?url:'')}
  // Account-scoped Drift intent is independent of optional feature grants and the Sheet queue.
  // The parent owns cancellation so an unloaded tracker cannot prevent it.
  const driftKey=email=>'ct_drift_intent_'+encodeURIComponent(email);
  const driftOwner=()=>{const o=owner();return o?.email&&o.email===FitcoFlags.me()?.email?o.email:''};
  function driftRead(email){
    if(!email)return null;
    const raw=localStorage.getItem(driftKey(email));
    if(raw===null)return null;
    const v=JSON.parse(raw);
    if(v?.email!==email||!Number.isSafeInteger(v.at)||v.at<0||!['on','pending','off'].includes(v.mode)||
       (v.mode!=='on'&&(!/^[A-Za-z0-9_-]{1,80}$/.test(v.id||''))))throw Error('Smart Drift settings could not be read.');
    return v;
  }
  function driftWrite(email,v){
    if(!email||email!==driftOwner())throw Error('Check your account.');
    const raw=JSON.stringify({...v,email});
    localStorage.setItem(driftKey(email),raw);
    if(localStorage.getItem(driftKey(email))!==raw)throw Error('Smart Drift setting was not saved.');
  }
  function driftOff(email){
    const v=driftRead(email);
    if(v?.mode==='pending'||v?.mode==='off')return v;
    const next={mode:'pending',at:v?.at||0,id:crypto.randomUUID()};
    driftWrite(email,next);return driftRead(email);
  }
  function driftAttempt(email,at){
    const v=driftRead(email);
    if(v&&v.mode!=='on')return false;
    if(!Number.isSafeInteger(at)||at<=0)return false;
    driftWrite(email,{mode:'on',at:Math.max(v?.at||0,at),through:v?.through||0});return true;
  }
  function driftEnable(email){
    const v=driftRead(email);
    if(v?.mode==='pending')throw Error('Wait for the server to confirm Smart Drift is off.');
    driftWrite(email,{mode:'on',at:v?.at||0,through:v?.through||0});
  }
  let driftBusy=null,driftLast=-Infinity;
  const driftDrain=()=>driftBusy;
  function driftRetry(force=false){
    if(window.FITCO_EMBED)return parent.FitcoGuard.driftRetry(force);
    if(localStorage.getItem('fitco-leave-pending')!==null||window.FITCO_QA||window.FITCO_SANDBOX||!navigator.onLine||document.hidden)return Promise.resolve(false);
    if(driftBusy)return driftBusy;
    let email,v;try{email=driftOwner();v=driftRead(email)}catch{return Promise.resolve(false)}
    const t=FitcoAuth.token();
    if(v?.mode!=='pending'||!t||(!force&&performance.now()-driftLast<60000))return Promise.resolve(false);
    driftLast=performance.now();
    return driftBusy=(async()=>{
      try{
        if(await identity(t)!==email||email!==driftOwner()||FitcoAuth.token()!==t||driftRead(email)?.id!==v.id)return false;
        const r=await fetch(FitcoFlags.worker()+'/drift',{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({token:t,on:false,cancelId:v.id,cancelThrough:v.at}),signal:AbortSignal.timeout(15000)});
        if(!r.ok)return false;const j=await r.json();
        if(j?.ok!==true||j.cancelId!==v.id||!Number.isSafeInteger(j.cancelledThrough)||j.cancelledThrough<v.at||
          email!==driftOwner()||FitcoAuth.token()!==t||driftRead(email)?.id!==v.id||driftRead(email)?.mode!=='pending')return false;
        driftWrite(email,{mode:'off',at:v.at,id:v.id,through:j.cancelledThrough});
        window.dispatchEvent(new Event('fitco-drift-settled'));return true;
      }catch{return false}
    })().finally(()=>{driftBusy=null});
  }
  window.FitcoGuard={check,identity,owner,sheet,driftOwner,driftRead,driftOff,driftAttempt,driftEnable,driftRetry,driftDrain};
})();

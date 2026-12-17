/* Single synchronous commit point. Stage the previous queue + sync metadata.
   Write the new DB last. Recover a torn pre-commit on boot without copying photos. */
window.TrackerStore = (() => {
  const key='ct_commit_v2';
  let level=0, dirty=false, stopped=false, lastCheck=Date.now(), cleanup=[];
  function restore(){
    const raw=localStorage.getItem(key);
    if (!raw) return;
    const b=JSON.parse(raw), db=JSON.parse(localStorage.getItem(LS_DB)||'{}');
    if (db.commit!==b.id) {
      for (const k of [LS_Q,LS_META]) localStorage.removeItem(k);
      for (const k of [LS_Q,LS_META]) if (b[k]!=null) localStorage.setItem(k,b[k]);
    }
    localStorage.removeItem(key);
  }
  function resetMemory(){
    DB=loadJSON(LS_DB)||{tables:{}};
    for (const tab of Object.keys(SCHEMA)) DB.tables[tab] ||= {};
    QUEUE=loadJSON(LS_Q)||[];
    META=loadJSON(LS_META)||{lastSync:null,synced:{},consented:false,lastError:null};
  }
  function save(){
    if(level){dirty=true;return;}
    if(stopped) throw new Error('Close other FitCo windows and reopen before making changes.');
    if(!FitcoFlags.on('ctSafeSave')){
      writeLS(LS_Q,QUEUE);writeLS(LS_DB,DB);writeLS(LS_META,META);return;
    }
    try {
      const old=JSON.parse(localStorage.getItem(LS_DB)||'{}');
      if (old.commit!==DB.commit || localStorage.getItem(key)) {
        stopped=true; throw new Error('Data changed in another window. Reopen FitCo before saving again.');
      }
      const id=uid('commit');
      localStorage.setItem(key,JSON.stringify({id,[LS_Q]:localStorage.getItem(LS_Q),[LS_META]:localStorage.getItem(LS_META)}));
      localStorage.setItem(LS_Q,JSON.stringify(QUEUE,(k,v)=>k==='inFlight'?undefined:v));
      localStorage.setItem(LS_META,JSON.stringify(META));
      localStorage.setItem(LS_DB,JSON.stringify({...DB,commit:id}));
      DB.commit=id;
      localStorage.removeItem(key);
    } catch(e){
      if(!stopped) { try { restore(); resetMemory(); } catch(_){stopped=true;} }
      const msg=stopped?'Close other FitCo windows and reopen to recover. This change could not be saved.':'Could not save on this phone. Check available space and retry.';
      showBanner(msg,null); throw new Error(msg);
    }
  }
  function batch(fn){
    if(!FitcoFlags.on('ctSafeSave') || level) return fn();
    level++; dirty=false; cleanup=[];
    let result;
    try { result=fn(); }
    catch(e){ if(dirty) resetMemory(); throw e; }
    finally { level--; }
    if(dirty) save();
    const jobs=cleanup;cleanup=[];jobs.forEach(f=>f());
    return result;
  }
  function poll(){
    if(document.visibilityState!=='visible'||window.FITCO_QA||window.FITCO_QA_HOLD||!navigator.onLine) return;
    const adaptive=FitcoFlags.on('ctAdaptive');
    if(!adaptive || (!SYNC.pending && (QUEUE.some(o=>!o.failed)||Date.now()-Date.parse(META.lastSync||'1970-01-01')>=300000))) syncNow('tick');
    if(!adaptive || Date.now()-lastCheck>=900000){lastCheck=Date.now();checkForUpdate(false);}
  }
  return {save,batch,restore,poll,locked:()=>stopped,afterCommit:fn=>level?cleanup.push(fn):fn()};
})();

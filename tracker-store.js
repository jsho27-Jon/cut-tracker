/* Single synchronous commit point. Stage the previous queue + sync metadata.
   Write the new DB last. Recover a torn pre-commit on boot without copying photos. */
window.TrackerStore = (() => {
  const key='ct_commit_v2';
  /* Foods from before DB.cut are packed (older.js) in one of two slots, and DB.older names the slot in use. A new pack goes in
     the free slot first and the database that points to it is written last, so a torn save still finds the old pack. */
  const slot=x=>'ct_older_'+x, KEEP=60, MOVE=90, WORTH=300;
  let stale=false, packed=null;
  /* Call after changing or removing a food. Only a change to a packed day means packing again. */
  const touch=day=>{ if(DB.cut && (!day || day<DB.cut)) stale=true; };
  function open(){
    const db=loadJSON(LS_DB)||{tables:{}}; stale=false; packed=null;
    for (const tab of Object.keys(SCHEMA)) db.tables[tab] ||= {};
    for (const x of ['a','b']) if(x!==db.older) localStorage.removeItem(slot(x));
    if(db.older){
      const list=(()=>{try{return FitOlder.unpackFoods(JSON.parse(localStorage.getItem(slot(db.older))))}catch{return []}})(), foods=db.tables.FoodEntries;
      if(list.length) packed=list.length; else { db.lost=true; delete db.older; delete db.cut; }      // the Sheet has them: read it all again
      /* An app version from before packing saved since (it changes commit, but not packedAt). It may have deleted foods that are
         still in the pack. Those have lost their synced mark and have nothing waiting to upload. */
      const other=db.packedAt!==db.commit, marks=other?loadJSON(LS_META)?.synced?.FoodEntries||{}:null, waiting=new Set(other?(loadJSON(LS_Q)||[]).filter(o=>o.tab==='FoodEntries').map(o=>o.key):[]);
      if(other) stale=true;
      for (const e of list) if(!Object.hasOwn(foods,e.id) && (!other || marks[e.id] || waiting.has(e.id))) foods[e.id]=e;
    }
    return db;
  }
  /* Switching roomyHistory off unpacks everything, unless it would no longer fit.
     What to write: the database without its packed days, and the new pack if one is needed. */
  function layout(){
    const all=DB.tables.FoodEntries, today=todayStr();
    if(!FitcoFlags.on('roomyHistory') && !(DB.older && Object.keys(all).length>4000)) return {tables:DB.tables, older:'', cut:''};
    let cut=DB.cut||''; if(!cut || cut<addDays(today,-MOVE)) cut=addDays(today,-KEEP);
    const old=[], recent={};
    for (const [id,e] of Object.entries(all)) if(e.day && e.day<cut) old.push(e); else recent[id]=e;
    if(old.length<WORTH) return {tables:DB.tables, older:'', cut:''};
    const tables={...DB.tables, FoodEntries:recent};
    if(DB.older && cut===DB.cut && !stale && packed===old.length) return {tables, older:DB.older, cut};
    return {tables, older:DB.older==='a'?'b':'a', cut, count:old.length, raw:JSON.stringify(FitOlder.packFoods(old))};
  }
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
    DB=open();
    QUEUE=loadJSON(LS_Q)||[];
    META=loadJSON(LS_META)||{lastSync:null,synced:{},consented:false,lastError:null};
  }
  function save(){
    if(level){dirty=true;return;}
    if(stopped) throw new Error('Close the other window with this app, then reopen before making changes.');
    if(!FitcoFlags.on('ctSafeSave')){
      delete DB.older;delete DB.cut;delete DB.lost;packed=null;
      writeLS(LS_Q,QUEUE);writeLS(LS_DB,DB);writeLS(LS_META,META);for (const x of ['a','b']) localStorage.removeItem(slot(x));return;
    }
    try {
      const old=JSON.parse(localStorage.getItem(LS_DB)||'{}');
      if (old.commit!==DB.commit || localStorage.getItem(key)) {
        stopped=true; throw new Error('Data changed in another window. Reopen the app before saving again.');
      }
      const id=uid('commit'), next=layout();
      if(next.raw!=null && next.raw===localStorage.getItem(slot(DB.older))) { next.older=DB.older; next.raw=null; }
      if(next.raw!=null) localStorage.setItem(slot(next.older),next.raw);
      localStorage.setItem(key,JSON.stringify({id,[LS_Q]:localStorage.getItem(LS_Q),[LS_META]:localStorage.getItem(LS_META)}));
      localStorage.setItem(LS_Q,JSON.stringify(QUEUE,(k,v)=>k==='inFlight'?undefined:v));
      localStorage.setItem(LS_META,JSON.stringify(META));
      const {tables,older,cut}=next, {older:_,cut:__,lost:___,packedAt:____,...rest}=DB;
      localStorage.setItem(LS_DB,JSON.stringify({...rest,tables,...(older?{older,cut,packedAt:id}:{}),commit:id}));
      DB.commit=id;
      localStorage.removeItem(key);
      if(older){DB.older=older;DB.cut=cut;if(next.count!=null)packed=next.count}else{delete DB.older;delete DB.cut;packed=null}
      delete DB.lost;stale=false;for (const x of ['a','b']) if(x!==older) localStorage.removeItem(slot(x));
    } catch(e){
      if(!stopped) { try { restore(); const db=JSON.parse(localStorage.getItem(LS_DB)||'{}');for (const x of ['a','b']) if(x!==db.older) localStorage.removeItem(slot(x));resetMemory(); } catch(_){stopped=true;} }
      const msg=stopped?'Close the other window with this app, then reopen. This change could not be saved.':'Could not save on this phone. Check available space and retry.';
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
  return {open,touch,save,batch,restore,poll,locked:()=>stopped,afterCommit:fn=>level?cleanup.push(fn):fn()};
})();

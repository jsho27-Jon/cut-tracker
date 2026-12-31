/* T2B private integration candidate. Uses an isolated sidecar, never a new
 * legacy tfc-queue operation. All local updates use the caller's storeGroup. */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./workout-times.js'));
  else root.FitcoTimesSync=factory(root.FitcoWorkoutTimes);
})(typeof window==='object'?window:globalThis,T=>{
  'use strict';
  const OUT='tfc-workout-times-outbox-v1',CACHE='tfc-workout-times-cache-v1',CREATE='tfc-workout-times-create-v1';
  const err=(message,extra={})=>Object.assign(Error(message),{code:'paused',...extra});
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const sameAttempt=(a,b)=>!!a&&!!b&&same({...a,dispatchSent:false},{...b,dispatchSent:false});
  const rootOf=id=>String(id).split('~')[0];
  const scopeOK=s=>typeof s==='string'&&s.length>0;
  function read(P,key,def){
    const raw=P.raw(key);
    if(raw===null)return def;
    try{return JSON.parse(raw)}catch(e){throw err('Workout time recovery needs review. Data is kept.')}
  }
  function out(P){
    const jobs=read(P,OUT,[]);
    if(!Array.isArray(jobs)||jobs.some(j=>!j||!scopeOK(j.scope)||!T.row(j.event)||!Array.isArray(j.logRows)||!(j.attempted==null||Number.isSafeInteger(j.attempted)&&j.attempted>=0)))
      throw err('Workout time queue needs review. Data is kept.');
    return jobs;
  }
  function scoped(P,key,scope){
    const all=read(P,key,{});
    if(!all||typeof all!=='object'||Array.isArray(all))throw err('Workout time storage needs review.');
    return [all,all[scope]||null];
  }
  function cache(P,scope){
    const [,c]=scoped(P,CACHE,scope);
    if(c&&(!(c.tabId===null||Number.isSafeInteger(c.tabId))||!Array.isArray(c.heads)||c.heads.some(e=>!T.row(e))||!Array.isArray(c.conflicts)||!Array.isArray(c.duplicates)||
      c.tabId===null&&(c.heads.length||c.conflicts.length||c.duplicates.length)))throw err('Workout time cache needs review.');
    return c;
  }
  function previous(P,jobs,scope,root){
    const c=cache(P,scope);
    if(c?.conflicts.includes(root)||c?.duplicates.includes(root))throw err('Workout time needs review.');
    return [...jobs].reverse().find(j=>j.scope===scope&&j.event.root===root)?.event||c?.heads.find(e=>e.root===root)||null;
  }
  function stageRecord(P,scope,session,timing,logRows,operation,explicitRedo=false){
    if(!scopeOK(scope)||!timing||!session)return {};
    let jobs=out(P);const root=rootOf(session.id);
    if(explicitRedo){
      // A never-dispatched Undo superseded by explicit redo has no remote
      // effect. Drop only that suffix; attempted rows always reconcile first.
      const last=[...jobs].reverse().find(j=>j.scope===scope&&j.event.root===root);
      if(last?.event.state==='tombstone'&&last.attempted==null)jobs=jobs.filter(j=>j!==last);
      jobs=jobs.map(j=>j.scope===scope&&j.event.root===root&&j.event.state==='recorded'&&j.event.logTs===session.ts&&j.event.program===(session.program||'cpb')?{...j,logRows}:j);
    }
    const prev=previous(P,jobs,scope,root);
    if(prev?.state==='tombstone'&&!explicitRedo)throw err('Redo of a recorded time requires explicit review.');
    const event=T.newEvent({root,program:session.program||'cpb',logTs:session.ts,version:session.id},operation,prev,timing);
    if(!event||!Array.isArray(logRows)||!logRows.length||logRows.some(r=>r?.[0]!==session.id))throw err('Workout time could not be staged safely.');
    return {[OUT]:[...jobs,{scope,event,logRows,attempted:null}]};
  }
  function stageCorrection(P,scope,before,after,rowFor){
    if(!scopeOK(scope))return {};
    let changed=false;
    const jobs=out(P).map(j=>{
      if(j.scope!==scope||j.event.state!=='recorded')return j;
      const old=before.find(s=>rootOf(s.id)===j.event.root),next=after.find(s=>rootOf(s.id)===j.event.root);
      if(!old||!next||old.id===next.id)return j;
      if(old.ts!==next.ts||next.ts!==j.event.logTs||(next.program||'cpb')!==j.event.program||
        !next.id.startsWith(j.event.root+'~')||!(/^[a-z0-9]+$/.test(next.id.slice(j.event.root.length+1))))throw err('Corrected workout time identity changed.');
      const rows=rowFor(next);
      if(!rows.length||rows.some(r=>r[0]!==next.id))throw err('Corrected log proof unavailable.');
      changed=true;return {...j,logRows:rows};
    });
    return changed?{[OUT]:jobs}:{};
  }
  function stageDelete(P,scope,sessions,uuid,requireKnown=false){
    if(!sessions.length)return {};
    if(!scopeOK(scope)){if(requireKnown)throw err('Reconnect your workout Sheet before removing timed workouts.');return {}}
    let jobs=out(P),changed=false;
    if(requireKnown&&!cache(P,scope)&&sessions.some(s=>!jobs.some(j=>j.scope===scope&&j.event.root===rootOf(s.id))))
      throw err('Check Sync first to verify this workout’s timing ledger before removing it. No workout was removed.');
    for(const s of sessions){
      const root=rootOf(s.id), c=cache(P,scope);
      if(c?.conflicts.includes(root)||c?.duplicates.includes(root))throw err('Workout time needs review before removing this workout.');
      // Drop only a never-dispatched suffix. Earlier attempted events MUST be
      // resolved by readback (never by re-sending an absent removed workout).
      let last=jobs.map((j,i)=>({j,i})).filter(x=>x.j.scope===scope&&x.j.event.root===root).pop();
      while(last&&last.j.attempted==null){
        jobs=jobs.filter((_,i)=>i!==last.i);changed=true;
        last=jobs.map((j,i)=>({j,i})).filter(x=>x.j.scope===scope&&x.j.event.root===root).pop();
      }
      const prev=previous(P,jobs,scope,root);
      if(!prev||prev.state==='tombstone')continue;
      if(prev.program!==(s.program||'cpb')||prev.logTs!==s.ts)throw err('Workout time identity changed.');
      const event=T.newEvent({root,program:prev.program,logTs:prev.logTs,version:s.id},uuid(),prev,null);
      if(!event)throw err('Workout time removal could not be staged.');
      jobs=[...jobs,{scope,event,logRows:[],attempted:null}];changed=true;
    }
    return changed?{[OUT]:jobs}:{};
  }
  function stageImport(P,scope,before,after,rowFor,uuid,proof=null,requireProof=false){
    if(pending(P))throw err('Resolve queued workout times before import.');
    if(requireProof&&(!proof||proof.scope!==scope))throw err('Verify your current workout timing ledger before import.');
    const c=proof?.cache??cache(P,scope);if(!c)return {};
    if(c.conflicts.length||c.duplicates.length)throw err('Resolve workout time conflicts before import.');
    const roots=new Set();
    for(const x of after){
      const root=rootOf(x.id);
      if(roots.has(root))throw err('Imported workout identity is ambiguous.');
      roots.add(root);
      const prev=c.heads.find(e=>e.root===root);
      if(!prev)continue;
      const old=before.find(s=>rootOf(s.id)===root);
      if(!old||prev.state!=='recorded'||old.id!==x.id||old.ts!==x.ts||!same(rowFor(old),rowFor(x)))
        throw err('Imported workout collides with recorded timing. Review that workout first.');
    }
    let fields={};
    if(proof){
      const [all]=scoped(P,CACHE,scope);
      fields={[CACHE]:{...all,[scope]:c}};
      const raw=P.raw;P={...P,raw:key=>key===CACHE?JSON.stringify(fields[CACHE]):raw(key)};
    }
    return {...fields,...stageDelete(P,scope,before.filter(s=>!roots.has(rootOf(s.id))),uuid,requireProof)};
  }
  const pending=P=>{try{return out(P).length}catch(e){return 1}};
  // No miss, extra set, duplicate, another root/correction or partial version
  // constitutes proof. Compare exact app-owned cells like appendRows.
  function logProof(job,values){
    if(!Array.isArray(values)||values[0]?.[0]!=='Session ID')return false;
    const matching=values.slice(1).filter(r=>r?.[0]&&rootOf(r[0])===job.event.root);
    if(job.event.state==='tombstone')return matching.length===0;
    const key=r=>Array.isArray(r)&&r[0]&&r[9]&&['Set','Drop'].includes(r[12])&&Number.isInteger(+r[13])&&+r[13]>0?
      JSON.stringify([String(r[0]),String(r[9]),r[12],+r[13]]):null;
    const val=r=>JSON.stringify(Array.from({length:21},(_,i)=>String(r[i]??'')));
    const wanted=new Map();
    for(const r of job.logRows){const k=key(r);if(!k||wanted.has(k))return false;wanted.set(k,val(r))}
    if(!wanted.size||matching.length!==wanted.size)return false;
    for(const r of matching){const k=key(r);if(!k||wanted.get(k)!==val(r))return false;wanted.delete(k)}
    return wanted.size===0;
  }
  const range="'"+T.TAB+"'!";
  async function makePort(P,scope,generation){
    const live=()=>P.current(scope,generation)===true;
    const ensure=()=>{if(!live())throw err('Account, Sheet or workout state changed. Time stays pending.')};
    let tabId=null;
    const get=async(path,opt={})=>{ensure();const r=await P.fetch(scope,path,opt,generation);ensure();return r};
    const meta=async()=>{
      const r=await get('?fields=sheets.properties(sheetId,title)');
      if(!Array.isArray(r?.sheets)||r.sheets.some(s=>!Number.isSafeInteger(s?.properties?.sheetId)||typeof s?.properties?.title!=='string'))
        throw err('Workout time tabs could not be verified.');
      const found=r.sheets.map(x=>x.properties).filter(x=>x.title===T.TAB);
      if(found.length>1)throw err('Duplicate workout time tabs need review.');
      return [r.sheets.map(x=>x.properties),found[0]?.sheetId??null];
    };
    const readLedger=async()=>{
      const [,found]=await meta(), c=cache(P,scope),[,creation]=scoped(P,CREATE,scope);
      if((c&&c.tabId!==null&&c.tabId!==found)||(creation&&creation.id!==found&&found!==null))throw err('Workout time tab changed. No new tab created.');
      tabId=found;
      if(found===null){
        if(creation)throw err('Workout time tab creation outcome unknown. No second tab created.');
        return T.project([T.HEAD]);
      }
      // A sheet-only A1 range reads every used cell, so a custom tab
      // with an extension even beyond Z cannot be mistaken for this schema.
      const raw=await get('/values/'+encodeURIComponent("'"+T.TAB+"'")+'?valueRenderOption=FORMULA');
      if((await meta())[1]!==found)throw err('Workout time tab identity changed during read.');
      const projection=T.project(raw?.values);
      if(!projection.ok||projection.malformed)throw err('Workout time tab schema or values need review.');
      return projection;
    };
    const checkpoint=async(job,attempted)=>{
      ensure();const jobs=out(P);if(!same(jobs[0],job))throw err('Workout time changed.');
      P.store({[OUT]:[{...attempted,dispatchSent:false},...jobs.slice(1)]});
      ensure();if(!sameAttempt(out(P)[0],attempted))throw err('Workout time attempt was not saved.');
    };
    const complete=async(job,ledger)=>{
      ensure();const jobs=out(P);if(!sameAttempt(jobs[0],job)||tabId===null)throw err('Workout time readback changed.');
      const [all]=scoped(P,CACHE,scope),[creates]=scoped(P,CREATE,scope);
      const nextCreates={...creates};delete nextCreates[scope];
      P.store({[OUT]:jobs.slice(1),[CACHE]:{...all,[scope]:{tabId,heads:[...ledger.heads.values()],conflicts:[...ledger.conflicts],duplicates:[...ledger.duplicates]}},[CREATE]:nextCreates});
    };
    const append=async(row,job)=>{
      ensure();if(!sameAttempt(out(P)[0],job))throw err('Workout time changed.');
      if(tabId===null){
        const [all,found]=await meta();
        if(found===null){
          const [creates,prior]=scoped(P,CREATE,scope);
          if(prior)throw err('Prior tab creation needs review.');
          const occupied=new Set(all.map(x=>x.sheetId));
          const proposed=P.newTabId(occupied);
          if(!Number.isSafeInteger(proposed)||proposed<=0||occupied.has(proposed))throw err('Could not choose distinct workout time tab.');
          // Persist exact creation intent BEFORE the one atomic add+header
          // request. If the reply is lost, rediscover the same ID; never write
          // a header into an existing/foreign custom tab.
          P.store({[CREATE]:{...creates,[scope]:{id:proposed}}});
          ensure();if(scoped(P,CREATE,scope)[1]?.id!==proposed)throw err('Tab creation not journaled.');
          await get(':batchUpdate',{method:'POST',body:JSON.stringify({requests:[
            {addSheet:{properties:{sheetId:proposed,title:T.TAB}}},
            {updateCells:{start:{sheetId:proposed,rowIndex:0,columnIndex:0},rows:[{values:T.HEAD.map(stringValue=>({userEnteredValue:{stringValue}}))}],fields:'userEnteredValue'}}
          ]})});
        }
      }
      // Re-read the exact tab and prove the ordinary log again after any tab
      // creation / account check. Don't append under a stale prior read.
      const ledger=await readLedger();
      ensure();
      if(tabId===null)throw err('Workout time tab not confirmed.');
      const proof=logProof(job,(await get('/values/'+encodeURIComponent("'TFC Log'!A:Z")+'?valueRenderOption=UNFORMATTED_VALUE')).values);
      ensure();if(!proof||!sameAttempt(out(P)[0],job))throw err('Workout log changed. Time stays pending.');
      const decision=T.inspect({...job,attempted:null},ledger,scope,true);
      if(decision==='readback-confirmed')return;
      if(decision!=='checkpoint-before-send')throw err('Workout time needs review.');
      // Bind the actual write to the verified numerical tab identity. An
      // append to a title could target a replacement tab created meanwhile.
      // Persist the final dispatch marker before issuing this exact append.
      const jobs=out(P),sent={...jobs[0],dispatchSent:true};
      if(!sameAttempt(jobs[0],job))throw err('Workout time attempt changed.');
      P.store({[OUT]:[sent,...jobs.slice(1)]});ensure();
      if(!same(out(P)[0],sent))throw err('Workout time dispatch not saved.');
      await get(':batchUpdate',{method:'POST',body:JSON.stringify({requests:[{appendCells:{sheetId:tabId,rows:[{
        values:row.map(v=>({userEnteredValue:typeof v==='number'?{numberValue:v}:{stringValue:v}}))
      }],fields:'userEnteredValue'}}]})});
    };
    return {read:readLedger,current:job=>live()&&sameAttempt(out(P)[0],job),now:P.now,checkpoint,complete,append,
      logProof:async()=>logProof(out(P)[0],(await get('/values/'+encodeURIComponent("'TFC Log'!A:Z")+'?valueRenderOption=UNFORMATTED_VALUE')).values),
      tab:()=>tabId};
  }
  async function drain(P,scope,generation){
    while(out(P).length){
      let job=out(P)[0];
      if(job.scope!==scope||!P.current(scope,generation))throw err('Workout time belongs to another account or Sheet.');
      // A committed dispatchSent=false is proof the append was not invoked.
      // It is NOT proof for a reviewed retry with an earlier ambiguous send.
      if(job.attempted!=null&&job.dispatchSent===false&&!job.reviewed){
        const jobs=out(P),reset={...job,attempted:null};
        P.store({[OUT]:[reset,...jobs.slice(1)]});
        if(!same(out(P)[0],reset))throw err('Could not recover the never-dispatched timing attempt.');
        job=reset;
      }
      const port=await makePort(P,scope,generation),result=await T.drainOne(job,port);
      if(result.status!=='confirmed')throw err('Workout time pending: check sync before retrying ('+result.status+').',{reviewTime:result.status==='review-ambiguous'&&!job.reviewed?.consumed});
    }
  }
  // Explicit review is scoped to ONE exact attempted operation. Two complete
  // absence reads after 210 seconds plus a fresh check after Yes. The consumed
  // review marker is journaled before re-dispatch; no automatic repeat.
  async function review(P,scope,generation,confirm){
    const job=out(P)[0];
    if(!job||job.scope!==scope||job.attempted==null||!P.current(scope,generation))throw err('Workout time changed.');
    const port=await makePort(P,scope,generation),current=()=>port.current(job);
    let ledger=await port.read();if(!current())return false;
    if(T.inspect(job,ledger,scope,true)==='readback-confirmed'){await port.complete(job,ledger);return true}
    if(job.reviewed?.consumed)throw err('The one reviewed resend has already been used. Exact readback recovery remains available; no further automatic or reviewed resend.');
    if(P.now()-job.attempted<210000)throw err('Google may still be finishing the last workout time upload. Wait a few minutes.',{reviewTime:true});
    if(T.inspect(job,ledger,scope,true)!=='review-ambiguous'||!await port.logProof(job.event)||!current())throw err('Workout time cannot be safely resent.');
    ledger=await port.read();if(!current())return false;
    if(T.inspect(job,ledger,scope,true)==='readback-confirmed'){await port.complete(job,ledger);return true}
    if(T.inspect(job,ledger,scope,true)!=='review-ambiguous')throw err('Workout time needs review.');
    const ok=await confirm(job.event);
    if(!ok||!current())return false;
    ledger=await port.read();if(!current())return false;
    if(T.inspect(job,ledger,scope,true)==='readback-confirmed'){await port.complete(job,ledger);return true}
    if(T.inspect(job,ledger,scope,true)!=='review-ambiguous'||!await port.logProof(job.event)||!current())throw err('Workout time changed.');
    const reviewed={...job,attempted:P.now(),dispatchSent:false,reviewed:{at:P.now(),consumed:true}};
    await port.checkpoint(job,reviewed);
    if(!port.current(reviewed))return false;
    await port.append(T.row(reviewed.event),reviewed);
    if(!port.current(reviewed))return false;
    ledger=await port.read();if(!port.current(reviewed))return false;
    if(T.inspect(reviewed,ledger,scope,true)!=='readback-confirmed')throw err('Workout time upload remains unconfirmed.',{reviewTime:true});
    await port.complete(reviewed,ledger);return true;
  }
  async function prove(P,scope,generation){
    if(!scopeOK(scope)||!P.current(scope,generation)||pending(P))return null;
    const port=await makePort(P,scope,generation),ledger=await port.read();
    if(!P.current(scope,generation)||pending(P))return null;
    return {scope,cache:{tabId:port.tab(),heads:[...ledger.heads.values()],conflicts:[...ledger.conflicts],duplicates:[...ledger.duplicates]}};
  }
  async function pull(P,scope,generation){
    const proof=await prove(P,scope,generation);
    if(!proof||!P.current(scope,generation)||pending(P))return false;
    const [all]=scoped(P,CACHE,scope),[creates]=scoped(P,CREATE,scope);
    const nextCreates={...creates};delete nextCreates[scope];
    // Record a verified absence locally. This is NOT a Sheet tab creation,
    // and a subsequent valid discovery may adopt the real numerical ID.
    P.store({[CACHE]:{...all,[scope]:proof.cache},[CREATE]:nextCreates});
    return true;
  }
  function displayed(P,scope,session,sessions){
    if(!scopeOK(scope)||out(P).some(j=>j.scope===scope&&j.event.root===rootOf(session.id)))return null;
    const c=cache(P,scope);if(!c)return null;
    return T.visible({ok:true,heads:new Map(c.heads.map(e=>[e.root,e])),conflicts:new Set([...c.conflicts,...c.duplicates])},session,sessions);
  }
  return Object.freeze({OUT,CACHE,CREATE,out,pending,stageRecord,stageDelete,stageCorrection,stageImport,displayed,logProof,drain,pull,prove,review});
});

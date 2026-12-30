/* Optional elapsed workout clock. Pure helpers; the workout page owns persistence and access. */
window.FitcoWorkoutClock = (() => {
  const ms = n => Number.isSafeInteger(n) && n >= 0 ? n : 0;
  const delta = (run,now) => run ? Math.max(0,ms(now)-ms(run.at)) : 0;
  const elapsed = (run,now) => run ? ms(run.base)+delta(run,now) : 0;
  const needsConfirmation = (run,now) => delta(run,now) >= 4*60*60*1000;
  const label = value => {
    const s = Math.floor(ms(value) / 1000), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
    return (h ? h + ':' + String(m).padStart(2, '0') : String(m)) + ':' + String(s % 60).padStart(2, '0');
  };
  function start(state,target,day,now,base=state.paused?.[target]){
    if(state.run)return null;
    const stopped={...state.stopped};delete stopped[target];
    return {...state,...(state.stopped?{stopped}:{}),run:{target,day,at:now,base:ms(base)}};
  }
  function cancel(state,target){
    if(state.run?.target!==target)return null;
    const paused={...state.paused};delete paused[target];
    return {...state,run:null,paused};
  }
  // Only a deliberate, valid set may call this. Never restart a paused or cancelled draft.
  function autoStart(state,target,day,now){
    if(state.stopped?.[target]||Number.isSafeInteger(state.paused?.[target]))return null;
    return start(state,target,day,now);
  }
  function pause(state,target,now,confirmed=false){
    if(state.run?.target!==target||needsConfirmation(state.run,now)&&!confirmed)return null;
    return {...state,run:null,paused:{...state.paused,[target]:elapsed(state.run,now)}};
  }
  function stopDraft(state,target){
    if(state.run?.target!==target&&!Number.isSafeInteger(state.paused?.[target]))return null;
    const paused={...state.paused};delete paused[target];
    // Keep the stop tied to this draft until explicit Start or successful Finish.
    return {...state,run:state.run?.target===target?null:state.run,paused,stopped:{...state.stopped,[target]:true}};
  }
  function validSet(reps,weight,bw){
    return /^\d+$/.test(String(reps).trim())&&Number.isSafeInteger(Number(reps))&&Number(reps)>0&&
      weight!==null&&weight!==''&&Number.isFinite(Number(weight))&&Number(weight)>=0&&(Number(weight)>0||!!bw);
  }
  function finish(state,target,now,id,confirmed=false){
    const r=state.run,paused={...state.paused};
    // Match the workout identity, not the calendar date: the same session can cross midnight.
    if(r?.target===target){
      if(needsConfirmation(r,now)&&!confirmed)return null;
      delete paused[target];
      return {...state,run:null,paused,saved:{...state.saved,[id]:elapsed(r,now)}};
    }
    if(!Number.isSafeInteger(paused[target])){
      if(!state.stopped?.[target])return null;
      const stopped={...state.stopped};delete stopped[target];return {...state,stopped};
    }
    const total=paused[target];delete paused[target];
    return {...state,paused,saved:{...state.saved,[id]:total}};
  }
  function undo(state,sessionId,draftTarget,now){
    const resumed=state.run?.target==='session:'+sessionId;
    const previous=state.saved?.[sessionId];
    if(!resumed&&!Number.isSafeInteger(previous))return null;
    const saved={...state.saved};delete saved[sessionId];
    // Pause at Undo. Elapsed time survives a redo; time spent away after Undo doesn't count.
    // An unconfirmed, unusually long resume adds nothing to the existing saved time.
    const total=resumed&&!needsConfirmation(state.run,now)?elapsed(state.run,now):ms(previous);
    return {...state,run:resumed?null:state.run,saved,paused:{...state.paused,[draftTarget]:total}};
  }
  return {elapsed,label,start,cancel,autoStart,pause,stopDraft,validSet,finish,undo,needsConfirmation};
})();

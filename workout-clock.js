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
  // Internal prospective-observation adapter, atomic because its caller
  // persists the complete T1 clock book. The independent T2 flag defaults
  // OFF for all accounts, including admins.
  let docEpoch=null;
  function readSample(now){
    const T=window.FitcoWorkoutTimes;
    if(!T||!window.FitcoFlags?.on('workoutTimesSync'))return null;
    if(!docEpoch)docEpoch=window.crypto?.randomUUID?.();
    const mono=Math.round(window.performance?.now?.());
    return docEpoch&&Number.isSafeInteger(mono)?{wall:now,mono,epoch:docEpoch}:null;
  }
  function keepObservation(state,next,op,target,now,id,base){
    const T=window.FitcoWorkoutTimes,sample=readSample(now);
    if(!T||!next||(!sample&&!state.observationV2))return next;
    const old=state.observationV2||{},obs={active:old.active||null,paused:{...old.paused},saved:{...old.saved}};
    if(op==='start'){
      const prior=target.startsWith('session:')?obs.saved[target.slice(8)]:obs.paused[target];
      obs.active=sample?(Number.isSafeInteger(base)?prior&&Math.abs(prior.elapsed-base)<=1000?T.resume({...prior,target},target,sample):null:T.begin(target,sample)):null;
      delete obs.paused[target];
    }else if(op==='pause'){
      const measured=sample?T.pause(obs.active,target,sample):null;
      if(measured)obs.paused[target]=measured;else delete obs.paused[target];
      obs.active=null;
    }else if(op==='finish'){
      const measured=sample?(state.run?.target===target?T.pause(obs.active,target,sample):obs.paused[target]):null;
      if(measured&&Number.isSafeInteger(next.saved?.[id]))obs.saved[id]=measured;else delete obs.saved[id];
      delete obs.paused[target];
      if(state.run?.target===target)obs.active=null;
    }else if(op==='cancel'){
      if(state.run?.target===target)obs.active=null;
      delete obs.paused[target];
    }else if(op==='undo'){
      // The old T1 redo allocates a different workout root. Never transfer
      // old observations into that unrelated root until explicit redo identity
      // and the tombstone journal are integrated.
      let redo=old.saved?.[id];
      if(sample&&state.run?.target==='session:'+id&&!needsConfirmation(state.run,now))redo=T.pause(old.active,'session:'+id,sample);
      if(sample&&redo&&Number.isSafeInteger(next.paused?.[target])&&Math.abs(redo.elapsed-next.paused[target])<=1000)
        obs.redoCandidate={...redo,target};
      delete obs.saved[id];
      delete obs.paused[target];
      if(state.run?.target==='session:'+id)obs.active=null;
    }
    return {...next,observationV2:obs};
  }
  function start(state,target,day,now,base=state.paused?.[target]){
    if(state.run)return null;
    const stopped={...state.stopped};delete stopped[target];
    return keepObservation(state,{...state,...(state.stopped?{stopped}:{}),run:{target,day,at:now,base:ms(base)}},'start',target,now,null,base);
  }
  function cancel(state,target){
    if(state.run?.target!==target)return null;
    const paused={...state.paused};delete paused[target];
    return keepObservation(state,{...state,run:null,paused},'cancel',target,ms(state.run.at));
  }
  // Only a deliberate, valid set may call this. Never restart a paused or cancelled draft.
  function autoStart(state,target,day,now){
    if(state.stopped?.[target]||Number.isSafeInteger(state.paused?.[target]))return null;
    return start(state,target,day,now);
  }
  function pause(state,target,now,confirmed=false){
    if(state.run?.target!==target||needsConfirmation(state.run,now)&&!confirmed)return null;
    return keepObservation(state,{...state,run:null,paused:{...state.paused,[target]:elapsed(state.run,now)}},'pause',target,now);
  }
  function stopDraft(state,target){
    if(state.run?.target!==target&&!Number.isSafeInteger(state.paused?.[target]))return null;
    const paused={...state.paused};delete paused[target];
    // Keep the stop tied to this draft until explicit Start or successful Finish.
    return keepObservation(state,{...state,run:state.run?.target===target?null:state.run,paused,stopped:{...state.stopped,[target]:true}},'cancel',target,ms(state.run?.at));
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
      return keepObservation(state,{...state,run:null,paused,saved:{...state.saved,[id]:elapsed(r,now)}},'finish',target,now,id);
    }
    if(!Number.isSafeInteger(paused[target])){
      if(!state.stopped?.[target])return null;
      const stopped={...state.stopped};delete stopped[target];return {...state,stopped};
    }
    const total=paused[target];delete paused[target];
    return keepObservation(state,{...state,paused,saved:{...state.saved,[id]:total}},'finish',target,now,id);
  }
  function undo(state,sessionId,draftTarget,now){
    const resumed=state.run?.target==='session:'+sessionId;
    const previous=state.saved?.[sessionId];
    if(!resumed&&!Number.isSafeInteger(previous))return null;
    const saved={...state.saved};delete saved[sessionId];
    // Pause at Undo. Elapsed time survives a redo; time spent away after Undo doesn't count.
    // An unconfirmed, unusually long resume adds nothing to the existing saved time.
    const total=resumed&&!needsConfirmation(state.run,now)?elapsed(state.run,now):ms(previous);
    return keepObservation(state,{...state,run:resumed?null:state.run,saved,paused:{...state.paused,[draftTarget]:total}},'undo',draftTarget,now,sessionId);
  }
  return {elapsed,label,start,cancel,autoStart,pause,stopDraft,validSet,finish,undo,needsConfirmation};
})();

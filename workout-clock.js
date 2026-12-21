/* Optional elapsed workout clock. Pure helpers; the workout page owns persistence and access. */
window.FitcoWorkoutClock = (() => {
  const ms = n => Number.isSafeInteger(n) && n >= 0 ? n : 0;
  const elapsed = (run, now) => run ? ms(run.base) + Math.max(0, ms(now) - ms(run.at)) : 0;
  const label = value => {
    const s = Math.floor(ms(value) / 1000), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
    return (h ? h + ':' + String(m).padStart(2, '0') : String(m)) + ':' + String(s % 60).padStart(2, '0');
  };
  function start(state, target, day, now, base = 0) {
    if (state.run?.day === day) return null;
    return {...state, run:{target, day, at:now, base:ms(base)}};
  }
  function finish(state, target, day, now, id) {
    const r = state.run;
    if (!r || r.target !== target || r.day !== day) return null;
    return {...state, run:null, saved:{...state.saved, [id]:elapsed(r, now)}};
  }
  return {elapsed,label,start,finish};
})();

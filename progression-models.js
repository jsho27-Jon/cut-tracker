/* FitCo progression models: Volume Climb and Power + Size.
   Pure functions. The plan is worked out from logged workouts every time, so there are no
   saved targets to go stale, and Undo or a second phone always gives the same answer.
   No storage, network, clock or DOM. The workout page owns all of those. */
window.FitcoModels = (() => {
  const MODELS = {
    climb: {name:'Volume Climb', tag:'Adds sets while you recover well, then resets.', weeks:5, easy:5},
    power: {name:'Power + Size', tag:'Heavy days for strength. Higher-rep days for muscle.', weeks:7, easy:7}
  };
  /* One question per muscle, about the last time it was trained. Saved as 1-4. */
  const CHECKIN = ['No soreness','Recovered early','Recovered just in time','Still sore'];
  const LIMITS = {lift:6, muscleDay:8, weekly:20, overMinutes:15, jump:.05};

  /* ---------- shared helpers ---------- */
  const mean = a => a.reduce((n,x) => n+x, 0) / a.length;
  const clamp = (n,lo,hi) => Math.min(hi, Math.max(lo,n));
  const step = e => Number(e.inc) > 0 ? Number(e.inc) : 5;
  const down = (w,e) => Math.max(0, Math.floor(w/step(e)+1e-9)*step(e));
  const muscle = e => (e.m||[])[0] || 'Other';
  const start = e => clamp(Math.round(Number(e.sets))||3, 1, 10);
  const special = e => /^(531|top|wave)/.test(e.p||'');              // these keep their own rules
  const role = e => /^speed(:|$)/.test(e.p||'') ? 'speed' : e.p==='power'||e.hi<=6 ? 'power' : 'size';
  const compound = e => !!(e.ind||[]).length || (e.m||[]).length>1;
  const logged = (s,id) => (s.sets||[]).filter(x => x.ex===id && x.k==='m' && x.r>0 && Number.isFinite(x.w)).sort((a,b) => a.i-b.i);
  const cycleKey = s => (s.block||1)+'.'+(s.cycle||1);
  const lb = n => String(+Number(n).toFixed(1));
  /* Strength estimate that also counts the reps left in reserve (Epley). Used only to compare
     nearby weights and weeks for one lift, never shown as a one-rep max. */
  const capacity = (w,r,left) => w*(1+(r+left)/30);
  const repsAt = (cap,w,left) => 30*(cap/w-1)-left;

  /* ---------- how hard to push: reps to stop short ---------- */
  function stopFor(model,week,build,e,last=false){
    if(model==='climb')return Math.round(3-2*(clamp(week,1,build)-1)/Math.max(1,build-1));   // 3,2,2,1 over four weeks
    if(role(e)==='speed')return null;
    if(role(e)==='power')return week<=2?2:1;
    return week<=3?2:last&&!compound(e)?0:1;
  }

  /* ================= Volume Climb ================= */
  /* Rows: recovery 1-4. Columns: performance 1 beat, 2 hit, 3 missed, 4 dropped. */
  const FOCUS  = [[2,1,0,0],[1,1,0,0],[0,0,0,0],[-1,-1,-1,-1]];
  const NORMAL = [[1,1,0,0],[0,0,0,0],[0,0,0,0],[-1,-1,-1,-1]];

  function score(e,rows,p,before){
    if(!rows.length)return null;
    if(p.w==null)return rows.length<p.sets||rows.some(x => x.r<e.lo)?3:2;
    const same = x => e.bw ? x.r+(x.w-p.w)/step(e) : p.w>0 ? 30*((x.w/p.w)*(1+x.r/30)-1) : x.r;
    const diff = mean(rows.map((x,i) => same(x)-(p.reps[i]??p.reps.at(-1)??e.lo)));
    if(before&&before.key===p.key){
      const n=Math.min(rows.length,before.rows.length), now=rows.slice(0,n), old=before.rows.slice(0,n);
      const fell = e.bw ? mean(old.map(x => x.r+x.w/step(e)))+before.stop-mean(now.map(x => x.r+x.w/step(e)))-p.stop >= 1.5
        : mean(now.map(x => capacity(x.w,x.r,p.stop))) < .97*mean(old.map(x => capacity(x.w,x.r,before.stop)));
      if(fell)return 4;
    }
    const s = diff>=1 ? 1 : diff>-.5 ? 2 : 3;
    return rows.length<p.sets ? Math.max(3,s) : s;                   // cut short: hold, do not add
  }

  function climbLoad(e,L,sets,stop,mode){
    const fill = a => Array.from({length:sets}, (_,i) => a[i]??a.at(-1));
    if(!L)return {w:null, reps:fill([e.lo]), note:`First time: pick a weight you can lift ${e.lo} to ${e.hi} times with ${stop} left.`};
    const inc=step(e), w=L.rows[0].w;
    const at = x => Math.max(1, Math.round(e.bw||!w ? x.r+(x.w-w)/inc : 30*((x.w/w)*(1+x.r/30)-1)));
    const reps=L.rows.map(at), low=Math.min(...reps), room=L.stop-stop;
    if(mode==='easy')return {w:e.bw?Math.min(w,0):down(w*.85,e), reps:fill([e.lo]), note:'Easy week: half the sets, lighter, and stop well short.'};
    if(mode==='light')return {w:e.bw?Math.min(w,0):down(w*.9,e), reps:fill([e.lo]), note:'Strength fell twice in a row. Take a light day for this muscle.'};
    if(room<0){                                                       // new cycle: easier effort again
      let nw=w, r=reps.map(x => x+room);
      for(let i=0; i<3&&Math.min(...r)<e.lo&&!e.bw&&nw-inc>0; i++){nw-=inc;r=reps.map(x => Math.round(repsAt(capacity(w,x,L.stop),nw,stop)))}
      return {w:nw, reps:fill(r.map(x => clamp(x,e.lo,e.hi))), note:'New cycle: start easier and build again.'};
    }
    if(L.score>=3){
      if(low<e.lo&&w-inc>0&&!e.bw)return {w:w-inc, reps:fill([e.lo]), note:`Below ${e.lo} reps. Drop one step and rebuild.`};
      return {w, reps:fill(L.target.map(r => clamp(r,e.lo,e.hi))), note:'Repeat last week and match the target.'};
    }
    const topped=reps.every(r => r>=e.hi);
    const next=e.bw||!w ? reps.map(() => e.lo) : reps.map(r => Math.round(repsAt(capacity(w,r,L.stop),w+inc,stop)+(room?0:.5)));   // ask for real progress only when effort stays level
    if(topped||(!e.bw&&w>0&&inc/w<=LIMITS.jump&&Math.min(...next)>=e.lo))
      return {w:w+inc, reps:fill(next.map(r => clamp(r,e.lo,e.hi))), note:`Up ${lb(inc)} lb.`};
    return {w, reps:fill(reps.map(r => Math.min(e.hi,r+Math.max(1,room)))), note:'Same weight. Add a rep to each set.'};
  }

  function climb(c){
    const lifts={}, last={}, latest={}, build=c.weeks-1||1;
    const minutes=(d,n) => 8+d.ex.reduce((t,e) => t+(n[e.id]??start(e))*(e.lo<=8?3:2)+(e.drops||0), 0);

    function prescribe(d,week,key,easy){
      const before=last[d.key], same=before&&before.key===key&&!before.easy, list=d.ex.filter(e => !special(e));
      const n={}, light={}, why={}, groups=[...new Set(list.map(muscle))];
      for(const e of list)n[e.id]=easy?Math.ceil(start(e)/2):same?before.sets[e.id]??start(e):start(e);
      if(same&&!easy)for(const g of [...groups].sort((a,b) => c.focus.includes(b)-c.focus.includes(a))){
        const mine=list.filter(e => muscle(e)===g), perf=before.perf[g], rec=before.recovery[g];
        if(before.light[g]){for(const e of mine)n[e.id]=start(e);why[g]='Back to your starting sets.';continue}
        if(before.drops[g]>=2){light[g]=1;for(const e of mine)n[e.id]=Math.ceil(start(e)/2);continue}
        if(before.incomplete[g])why[g]='Last workout was not finished, so your sets stay the same.';
        if(!perf||!rec)continue;                                      // skipped check-in: keep sets
        let change=(c.focus.includes(g)?FOCUS:NORMAL)[rec-1][perf-1];
        if(before.incomplete[g]&&change>0)change=0;
        if(change<0){
          const e=mine.filter(x => n[x.id]>Math.min(2,start(x))).sort((a,b) => (n[b.id]-start(b))-(n[a.id]-start(a))||b.hi-a.hi)[0];
          if(e){n[e.id]--;why[g]='Still sore, so one set less.'}
        }
        for(let added=0; change>0; change--){
          const total=c.days.reduce((t,o) => t+o.ex.filter(x => !special(x)&&muscle(x)===g).reduce((a,x) => a+(o.key===d.key?n[x.id]:last[o.key]?.key===key&&!last[o.key].easy?last[o.key].sets[x.id]??start(x):start(x)),0),0);
          const e=mine.filter(x => n[x.id]<LIMITS.lift).sort((a,b) => (n[a.id]-start(a))-(n[b.id]-start(b))||b.hi-a.hi)[0];
          const stop=!e||mine.reduce((t,x) => t+n[x.id],0)>=LIMITS.muscleDay?'This muscle is at its limit for one workout.'
            :total>=c.weekly?'This muscle is at its weekly limit.'
            :minutes(d,{...n,[e.id]:n[e.id]+1})>(d.mins||60)+LIMITS.overMinutes?'This workout is at its time limit.':'';
          if(stop){if(!added)why[g]=stop;break}
          n[e.id]++;added++;why[g]=`Recovered and on target, so ${added} more set${added>1?'s':''}.`;
        }
      }
      const stop=easy?4:stopFor('climb',week,build), out={};
      for(const e of list){
        const g=muscle(e), L=lifts[e.id], p=climbLoad(e,L,n[e.id],stop,easy?'easy':light[g]?'light':'');
        out[e.id]={...p, sets:n[e.id], stop:light[g]?4:stop, role:'size', rest:null, key, muscle:g, note:[p.note,light[g]?'':why[g]].filter(Boolean).join(' ')};
      }
      return {out,light};
    }
    const answer=x => {for(const [g,v] of Object.entries(x||{}))if(latest[g]&&v>=1&&v<=4)latest[g].recovery[g]=+v};

    for(const s of c.sessions){
      const d=c.days.find(x => x.key===s.day);if(!d)continue;
      answer(s.checkin);
      const key=cycleKey(s), {out,light}=prescribe(d,s.week,key,!!s.easy), prior=last[d.key];
      const r={key,day:d.key,easy:!!s.easy,light,sets:{},perf:{},recovery:{},drops:{},incomplete:{}}, scores={};
      // For a temporary swap, count the replacement sets toward completion, not
      // toward the original lift's weight. Other planned lifts never lend extras.
      const planned=new Set(d.ex.map(e=>e.id)),used=new Set(),missing=[];
      const alternateRows=(id,g)=> (s.sets||[]).filter(x=>x.k==='m'&&x.r>0&&Number.isFinite(x.w)&&x.m===g&&!planned.has(x.ex)&&(String(x.ex).includes('_alt_'+id+'_0_')||String(x.ex).includes('_alt_'+id+'_1_')));
      const distinct=rows=>new Set(rows.map((x,i)=>x.i==null?i:x.i)).size;
      for(const [id,p] of Object.entries(out)){
        const e=d.ex.find(x => x.id===id), rows=logged(s,id);r.sets[id]=p.sets;
        // A lift created after this historical session was not planned at the time.
        // Keep its starting slot so the existing earned-set distribution is unchanged.
        if(e.addedAt>s.ts&&!rows.length)continue;
        if(!s.easy&&!light[p.muscle]){
          const alts=alternateRows(id,p.muscle),groups=[...new Set(alts.map(x=>x.ex))];
          const extra=groups.reduce((n,k)=>{used.add(k);return n+distinct(alts.filter(x=>x.ex===k))},0);
          const short=Math.max(0,p.sets-distinct(rows)-extra);
          if(short)missing.push({g:p.muscle,n:short,allowSpare:!groups.length});
        }
        if(!rows.length)continue;
        (scores[p.muscle]=scores[p.muscle]||[]);
        if(s.easy||light[p.muscle])continue;
        const v=score(e,rows,p,lifts[id]);scores[p.muscle].push(v);
        lifts[id]={rows,stop:p.stop,score:v,target:p.w==null?rows.map(x => x.r):p.reps,key};
      }
      // Older replacement logs can lack the encoded origin. Match whole distinct
      // non-plan exercise groups by muscle once, never surplus sets from a planned lift.
      const spare=new Map();
      for(const x of s.sets||[])if(x.k==='m'&&x.r>0&&Number.isFinite(x.w)&&!planned.has(x.ex)&&!used.has(x.ex)&&!String(x.ex).includes('_alt_')){
        const k=x.ex;if(!spare.has(k))spare.set(k,{g:x.m,rows:[]});spare.get(k).rows.push(x);
      }
      for(const {g,n,allowSpare} of missing){
        const match=allowSpare&&[...spare].find(([,v])=>v.g===g&&distinct(v.rows)>=n);
        if(match)spare.delete(match[0]);else r.incomplete[g]=true;
      }
      for(const [g,a] of Object.entries(scores)){
        latest[g]=r;if(!a.length)continue;
        r.perf[g]=Math.round(mean(a));
        r.drops[g]=r.perf[g]===4?(prior?.key===key?prior.drops[g]||0:0)+1:0;
      }
      last[d.key]=r;
    }
    answer(c.checkin);
    const now=c.block+'.'+c.cycle, lifted={}, recent=Object.values(last).filter(r => r.key===now&&!r.easy).flatMap(r => Object.values(r.perf));
    for(const d of c.days)Object.assign(lifted,prescribe(d,c.week,now,c.easy).out);
    const ask=Object.fromEntries(Object.entries(latest).filter(([,r]) => !c.easy&&r.key===now&&!r.easy).map(([g,r]) => [g,r.day]));   // muscle: day the answer is about. Only when it can change something
    return {lifts:lifted, ask, suggestEasy:!c.easy&&recent.length>=4&&recent.filter(x => x===4).length>=recent.length/2};
  }

  /* ================= Power + Size ================= */
  function powerSize(c){
    const all=c.days.flatMap(d => d.ex), state={};
    /* Main lifts change every 3 weeks. Each version keeps its own weights under its own ID. */
    const second=(e,week,easy) => !easy&&c.rotate&&role(e)==='power'&&!!(e.alts||[])[0]&&Math.floor((week-1)/3)%2===1;
    const idFor=(e,week,easy) => second(e,week,easy)?e.id+'~2':e.id;
    const partner=e => {const ref=String(e.p).split(':')[1];return ref?all.find(x => x.id===ref||x.id.endsWith('_'+ref)):null};
    const setsAt=(e,week,easy,first) => role(e)==='speed'?(easy?3:start(e)):first&&week<=2&&role(e)==='size'&&start(e)>2?start(e)-1:start(e);

    for(const s of c.sessions){
      const d=c.days.find(x => x.key===s.day);if(!d||s.easy)continue;
      const first=(s.block||1)===1&&(s.cycle||1)===1;
      for(const e of d.ex){
        if(special(e)||role(e)==='speed')continue;
        for(const id of [e.id,e.id+'~2']){
          const rows=logged(s,id);if(!rows.length)continue;
          const count={};rows.forEach(x => count[x.w]=(count[x.w]||0)+1);
          const w=Number(Object.keys(count).sort((a,b) => count[b]-count[a]||a-b)[0]), same=rows.every(x => x.w===w);
          const hit=same&&rows.length>=setsAt(e,s.week,false,first)&&rows.every(x => x.r>=e.hi), miss=rows.some(x => x.w<=w&&x.r<e.lo);
          const old=state[id]||{miss:0}, n={lifted:w, w, miss:miss?old.miss+1:0, reps:rows.map(x => x.r), stop:stopFor('power',s.week,c.weeks-1,e), note:`Same weight. Build to ${e.hi} on every set.`, moved:false};
          if(hit){n.w=w+step(e);n.moved=true;n.note=`Every set reached ${e.hi}. Up ${lb(step(e))} lb.`}
          else if(n.miss>=2&&!e.bw&&down(w*.9,e)>0){n.w=down(w*.9,e);n.miss=0;n.moved=true;n.note=`Missed ${e.lo} reps twice in a row. Down 10%, then build back.`}
          else if(miss)n.note=`Below ${e.lo} reps. Try this weight once more.`;
          state[id]=n;
        }
      }
    }
    const out={}, first=c.block===1&&c.cycle===1;
    for(const d of c.days)for(const e of d.ex){
      if(special(e))continue;
      const r=role(e), sets=setsAt(e,c.week,c.easy,first), fill=v => Array(sets).fill(v);
      if(r==='speed'){
        const main=partner(e), swap=main&&second(main,c.week,c.easy), heavy=main&&state[idFor(main,c.week,c.easy)]?.lifted;
        const pct=c.easy?.6:c.week<=3?.65:.7;
        out[e.id]={id:e.id, name:main?'Speed '+(swap?main.alts[0]:main.name):e.name, sets, w:heavy?down(heavy*pct,e):null, reps:fill(3), stop:null, role:r, rest:90, muscle:muscle(e),
          note:heavy?`${Math.round(pct*100)}% of your heavy day. Lift fast. If you slow down, go lighter.`:'Do the heavy day for this lift first. Its weight sets this one.'};
        continue;
      }
      const id=idFor(e,c.week,c.easy), s=state[id], stops=fill(0).map((_,i) => c.easy?4:stopFor('power',c.week,c.weeks-1,e,i===sets-1));
      const p={id, name:id===e.id?e.name:e.alts[0], sets, w:s?s.w:null, stop:stops[0], lastStop:stops.at(-1), role:r, rest:r==='power'?240:90, muscle:muscle(e),
        reps:Array.from({length:sets}, (_,i) => !s||s.moved?e.lo:clamp((s.reps[i]??s.reps.at(-1))+1,e.lo,e.hi)),
        note:s?s.note:`First time: pick a weight you can lift ${e.hi} times with ${stops[0]} left.`};
      const room=s?s.stop-stops[0]:0;                                    // below zero when a new cycle eases off
      if(!c.easy&&s&&room<0&&!s.moved){
        const heavy=Math.min(...s.reps)+room<e.lo&&!e.bw&&s.w-step(e)>0;
        if(heavy)p.w=s.w-step(e);
        p.reps=p.reps.map((_,i) => heavy?e.lo:clamp((s.reps[i]??s.reps.at(-1))+room,e.lo,e.hi));
        p.note='New cycle: start easier and build again.';
      }
      if(c.easy&&s){p.w=e.bw?Math.min(s.lifted,0):down(s.lifted*.65,e);p.reps=fill(e.lo);p.note='Easy week: about 65% of your weights. Leave plenty in reserve.'}
      out[e.id]=p;
    }
    return {lifts:out, ask:{}, suggestEasy:false};
  }

  /* The only entry point. Session order and duplicates do not matter. */
  function plan(o){
    if(!MODELS[o.model])return null;
    const seen=new Set(), sessions=(o.sessions||[]).filter(s => s&&s.id!=null&&!seen.has(s.id)&&seen.add(s.id)).sort((a,b) => a.ts-b.ts||String(a.id).localeCompare(String(b.id)));
    const weeks=Math.max(2,Number(o.weeks)||MODELS[o.model].weeks), week=clamp(Number(o.week)||1,1,weeks);
    const c={days:o.days||[], sessions, weeks, week, easy:week===(Number(o.easyWeek)||weeks), block:Number(o.block)||1, cycle:Number(o.cycle)||1,
      checkin:o.checkin||{}, focus:(o.focus||[]).slice(0,2), weekly:Number(o.weeklyMax)>0?Number(o.weeklyMax):LIMITS.weekly, rotate:o.rotate!==false};
    return o.model==='climb'?climb(c):powerSize(c);
  }
  return {MODELS,CHECKIN,LIMITS,plan,stopFor,role};
})();

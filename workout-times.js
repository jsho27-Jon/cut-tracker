/* T2 timing ledger. Pure, intentionally not loaded or wired until the atomic
 * outbox, guarded network and lifecycle changes pass review. No Sheets I/O. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.FitcoWorkoutTimes=api;
})(typeof window==='object'?window:globalThis,()=>{
  "use strict";
  const TAB='TFC Workout Times';
  const HEAD=Object.freeze(['Workout root ID','Program ID','Log timestamp ms','Log version ID','Revision','Operation ID','Parent operation ID','State','Started UTC','Ended UTC','Active elapsed ms']);
  const safe=n=>Number.isSafeInteger(n)&&n>=0;
  const id=s=>typeof s==='string'&&s.length>0&&s.length<=180&&/^[a-zA-Z0-9_.:-]+$/.test(s);
  const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(s);
  const validVersion=(v,r)=>v===r||(typeof v==='string'&&v.startsWith(r+'~')&&/^[a-z0-9]+$/.test(v.slice(r.length+1)));
  function utc(s){
    if(typeof s!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(s))return null;
    const n=Date.parse(s);return safe(n)&&new Date(n).toISOString()===s?n:null;
  }
  const iso=n=>safe(n)&&n<=253402300799999?new Date(n).toISOString():null;
  const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const anchor=e=>[e.root,e.program,e.logTs];
  // Sheets may omit trailing blank cells from tombstones. Only trailing blank
  // cells may be omitted; do not coerce strings/numbers or accept extra columns.
  function parse(row){
    if(!Array.isArray(row)||row.length<8||row.slice(11).some(x=>x!==''))return null;
    const [root,program,logTs,version,rev,op,parent,state,start='',end='',elapsed='']=row;
    if(!id(root)||!id(program)||!safe(logTs)||!validVersion(version,root)||!safe(rev)||rev<1||!uuid(op)||
      (rev===1?parent!=='':!uuid(parent)||parent===op))return null;
    if(state==='recorded'){
      const a=utc(start),b=utc(end);
      if(a===null||b===null||b<a||!safe(elapsed)||elapsed>b-a)return null;
    }else if(state!=='tombstone'||start!==''||end!==''||elapsed!=='')return null;
    return {root,program,logTs,version,rev,op,parent,state,start,end,elapsed};
  }
  function row(event){
    if(!event)return null;
    const r=[event.root,event.program,event.logTs,event.version,event.rev,event.op,event.parent,event.state,event.start,event.end,event.elapsed];
    return parse(r)?r:null;
  }
  function project(values){
    const heads=new Map(), conflicts=new Set(), duplicates=new Set(), ops=new Map(), groups=new Map();
    if(!Array.isArray(values)||!equal(values[0],HEAD))return {ok:false,heads,conflicts,duplicates,ops,reason:'schema'};
    let malformed=0;
    for(const r of values.slice(1)){
      if(Array.isArray(r)&&r.every(x=>x===''))continue;
      const e=parse(r);
      if(!e){malformed++;if(id(r?.[0]))conflicts.add(r[0]);continue;}
      const prev=ops.get(e.op);
      if(prev){
        if(equal(row(prev),row(e)))duplicates.add(e.root);
        else {conflicts.add(e.root);conflicts.add(prev.root);}
        continue;
      }
      ops.set(e.op,e);
      if(!groups.has(e.root))groups.set(e.root,[]);
      groups.get(e.root).push(e);
    }
    for(const [root,events] of groups){
      if(conflicts.has(root))continue;
      events.sort((a,b)=>a.rev-b.rev);
      const first=events[0];
      if(first.rev!==1||first.state!=='recorded'){conflicts.add(root);continue;}
      let prev=null,lastRecorded=null;
      for(const e of events){
        if(!equal(anchor(e),anchor(first))||(prev&&(e.rev!==prev.rev+1||e.parent!==prev.op))){conflicts.add(root);break;}
        // A continuation of a recorded workout cannot shorten/re-date it.
        if(lastRecorded&&e.state==='recorded'&&
          (e.start!==lastRecorded.start||utc(e.end)<utc(lastRecorded.end)||e.elapsed<lastRecorded.elapsed)){conflicts.add(root);break;}
        if(e.state==='recorded')lastRecorded=e;
        prev=e;
      }
      if(!conflicts.has(root))heads.set(root,prev);
    }
    return {ok:true,heads,conflicts,duplicates,ops,malformed};
  }
  // Join only one unambiguous live workout root (even if correction version differs).
  function visible(ledger,session,sessions){
    if(!ledger?.ok||!session||!Array.isArray(sessions))return null;
    const root=typeof session.id==='string'?session.id.split('~')[0]:'';
    const matching=sessions.filter(s=>typeof s.id==='string'&&s.id.split('~')[0]===root);
    if(matching.length!==1||matching[0]!==session||ledger.conflicts.has(root))return null;
    const e=ledger.heads.get(root);
    return e?.state==='recorded'&&e.program===(session.program||'cpb')&&e.logTs===session.ts&&validVersion(session.id,root)?e:null;
  }
  function newEvent(identity,op,previous,timing){
    if(!identity||previous&&!row(previous)||previous&&!equal(anchor(previous),anchor(identity)))return null;
    const r={...identity,rev:previous?previous.rev+1:1,op,parent:previous?previous.op:'',
      state:timing?'recorded':'tombstone',start:timing?.start??'',end:timing?.end??'',elapsed:timing?.elapsed??''};
    if(!timing&&!previous||previous?.state==='tombstone'&&!timing)return null;
    const checked=parse(row(r));
    if(previous?.state==='recorded'&&timing&&(checked?.start!==previous.start||utc(checked?.end)<utc(previous.end)||checked?.elapsed<previous.elapsed))return null;
    return checked;
  }

  // A run needs a monotonic clock AND a per-document epoch. Never infer a
  // timestamp from elapsed-only v1 state, across a running reload, or after a
  // wall-clock jump. A paused observation may resume in a new document.
  const sampleOK=s=>!!s&&id(s.epoch)&&safe(s.wall)&&iso(s.wall)!==null&&safe(s.mono);
  function begin(target,s){
    if(typeof target!=='string'||!target||!sampleOK(s))return null;
    return {target,start:s.wall,end:s.wall,elapsed:0,segment:{...s}};
  }
  function observed(o,target,s,maxSkew=1000){
    if(!o||o.target!==target||!sampleOK(s)||!sampleOK(o.segment)||o.segment.epoch!==s.epoch||
      !safe(o.elapsed)||!safe(o.start)||!safe(o.end)||o.end<o.start||o.elapsed>o.end-o.start||o.segment.wall!==o.end||
      !safe(maxSkew)||maxSkew>1000)return null;
    const mono=s.mono-o.segment.mono,wall=s.wall-o.segment.wall;
    if(mono<0||wall<0||Math.abs(mono-wall)>maxSkew)return null;
    // Date.now and performance.now are sampled independently and rounded to
    // integer milliseconds. Allow only up to 4 ms sampling jitter in the
    // direction that would exceed the observed wall segment, and use the
    // lower observed duration. Larger backward adjustments remain untimed.
    if(mono>wall+4)return null;
    const elapsed=o.elapsed+Math.min(mono,wall);
    if(!safe(elapsed)||elapsed>s.wall-o.start)return null;
    return {...o,end:s.wall,elapsed,segment:null};
  }
  function resume(o,target,s){
    if(!o||o.target!==target||o.segment!==null||!sampleOK(s)||!safe(o.start)||!safe(o.end)||
      o.end<o.start||!safe(o.elapsed)||o.elapsed>o.end-o.start||s.wall<o.end)return null;
    return {...o,end:s.wall,segment:{...s}};
  }
  function snapshot(o,target,s){
    const done=o?.segment?observed(o,target,s):o?.target===target?o:null;
    if(!done||!safe(done.start)||!safe(done.end)||done.end<done.start||!safe(done.elapsed)||done.elapsed>done.end-done.start)return null;
    const start=iso(done.start),end=iso(done.end);
    return start&&end?{start,end,elapsed:done.elapsed}:null;
  }

  // No dispatch/local journal mutations here. Caller must prove current scope,
  // complete remote log dependency and a committed attempt checkpoint.
  function inspect(job,ledger,scope,dependency){
    if(!job||typeof scope!=='string'||scope!==job.scope||!row(job.event))return 'scope-or-job';
    if(!ledger?.ok||ledger.malformed)return 'review-schema';
    const e=job.event;
    if(ledger.conflicts.has(e.root)||ledger.duplicates.has(e.root))return 'review-conflict';
    const existing=ledger.ops.get(e.op);
    if(existing)return equal(row(existing),row(e))?'readback-confirmed':'review-conflict';
    const prev=ledger.heads.get(e.root);
    if(prev?e.rev!==prev.rev+1||e.parent!==prev.op||!equal(anchor(e),anchor(prev)):e.rev!==1||e.parent!=='')return 'review-parent';
    if(dependency!==true)return 'waiting-log';
    if(job.attempted!==null&&job.attempted!==undefined)return 'review-ambiguous';
    return 'checkpoint-before-send';
  }
  function checkpoint(job,now){
    if(!job||job.attempted!=null||!safe(now)||!row(job.event))return null;
    return {...job,attempted:now};
  }
  // Scope-bound transport orchestration. The app port MUST provide a complete
  // validated read, exact log proof, synchronous current-generation check,
  // journal checkpoint/readback, and atomic dequeue. No blind retries: after
  // dispatch uncertainty an exact read is the only automatic recovery.
  async function drainOne(job,port){
    const stop=()=>({status:'scope-changed'});
    const current=()=>port.current(job)===true;
    if(!current())return stop();
    let ledger=await port.read();
    if(!current())return stop();
    let decision=inspect(job,ledger,job.scope,false);
    if(decision==='readback-confirmed'){
      // Confirmation also needs a successful local journal operation. A
      // quota failure leaves the original durable job pending.
      await port.complete(job,ledger);
      return {status:'confirmed'};
    }
    if(decision!=='waiting-log')return {status:decision};
    const dependency=await port.logProof(job.event);
    if(!current())return stop();
    decision=inspect(job,ledger,job.scope,dependency===true);
    if(decision!=='checkpoint-before-send')return {status:decision};
    const attempted=checkpoint(job,port.now());
    if(!attempted)return {status:'review-job'};
    await port.checkpoint(job,attempted);
    // Verify exact persisted attempt + owner/revision in the port after the
    // await, before issuing even one append.
    if(port.current(attempted)!==true)return stop();
    // A concurrent device may have appended after the initial read. Read
    // afresh after durable checkpoint; only allow a never-sent attempt here,
    // which is tied to this invocation and cannot be reconstructed after crash.
    ledger=await port.read();
    if(port.current(attempted)!==true)return stop();
    decision=inspect(job,ledger,job.scope,dependency===true);
    if(decision==='readback-confirmed'){
      await port.complete(attempted,ledger);return {status:'confirmed'};
    }
    if(decision!=='checkpoint-before-send')return {status:decision};
    const stillProven=await port.logProof(attempted.event);
    if(port.current(attempted)!==true)return stop();
    if(stillProven!==true)return {status:'review-ambiguous'};
    // No sequential operation can be dispatched while another is in flight.
    // The guarded port must perform the same scope validation synchronously
    // before network dispatch. A throw intentionally leaves attempted durable.
    await port.append(row(attempted.event),attempted);
    if(port.current(attempted)!==true)return stop();
    ledger=await port.read();
    if(port.current(attempted)!==true)return stop();
    decision=inspect(attempted,ledger,attempted.scope,true);
    if(decision==='readback-confirmed'){
      await port.complete(attempted,ledger);return {status:'confirmed'};
    }
    return {status:decision};
  }
  return Object.freeze({TAB,HEAD,parse,row,project,visible,newEvent,begin,pause:observed,resume,snapshot,inspect,checkpoint,drainOne});
});

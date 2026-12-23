// UI-only progression wizard: draft normalization and explicit choices, no writes or network.
(function(root){
  const MODELS=[
    {id:'standard',label:'Standard',detail:'Build reps at your current load, then increase weight. Base sets stay the same.'},
    {id:'scheduled',label:'Scheduled volume',detail:'Add planned sets to selected muscles at set intervals, alongside normal load progression.'},
    {id:'feedback',label:'Adaptive · Assisted',detail:'Use exercise feedback; you review and approve individual suggestions at Finish.'},
    {id:'auto',label:'Adaptive · Automatic',detail:'Checked feedback-based decisions apply when you finish the workout. Uncheck or skip to hold.'}
  ];
  const validMethod=m=>MODELS.some(x=>x.id===m);
  const range=(lo,hi)=>Number.isInteger(lo)&&Number.isInteger(hi)&&lo>=1&&hi>=lo;
  const volumeFor=(method,on)=>method==='scheduled'||(method==='feedback'||method==='auto')&&!!on;
  const steps=d=>['method','goal','range','volume',...(volumeFor(d.method,d.on)?['muscles']:[]),'review'];
  const number=(v,min,max=Number.MAX_SAFE_INTEGER)=>Number.isInteger(v)&&v>=min&&v<=max;
  function validate(d,step,groups){
    if(!validMethod(d.method))return 'Choose a progression method.';
    if(step==='range'&&!range(d.min,d.max))return 'Enter a valid weekly set range; high must be at least low.';
    if(step==='volume'&&volumeFor(d.method,d.on)&&(!number(d.step,0)||!number(d.every,1,4)||!number(d.blockStep,0)))return 'Enter whole numbers: add sets and block adds must be zero or more; interval must be 1–4.';
    if(step==='muscles'&&volumeFor(d.method,d.on)&&(!d.muscles.length||d.muscles.some(m=>!groups.includes(m))))return 'Choose at least one main muscle for scheduled volume.';
    return '';
  }
  function checkDraft(d,groups){
    for(const s of steps(d)){const error=validate(d,s,groups);if(error)return error}
    return '';
  }
  function select(d,method){
    if(!validMethod(method))return d;
    return {...d,method,on:method==='standard'?false:method==='scheduled'?true:d.on};
  }
  const api={MODELS,validMethod,range,volumeFor,steps,validate,checkDraft,select};
  if(typeof module==='object'&&module.exports)module.exports=api;else root.FitcoProgressionGuide=api;
})(typeof globalThis!=='undefined'?globalThis:this);

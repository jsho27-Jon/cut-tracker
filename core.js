// Shared by both setup flows. Never use a filename alone to select a Sheet.
window.FitcoCore = (()=>{
  const drive='https://www.googleapis.com/drive/v3/files';
  async function digest(value){
    const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
    return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
  }
  async function createSheet(token,name){
    const root=window.FITCO_EMBED?parent:window;
    const email=await root.FitcoGuard.identity(token);
    const marker=await digest('fitco-setup-v1:'+email), key='fitco-create-'+marker;
    function check(){
      const owner=root.FitcoGuard.owner();
      if(!FitcoFlags.on('sheetRecovery')||!FitcoFlags.on('accountGuard'))throw Error('New Sheet creation paused. Link an existing Sheet.');
      if(!email||owner?.email!==email||owner.id||FitcoFlags.me()?.email!==email||root.FitcoAuth.token()!==token)throw Error('Setup changed. Check the signed-in account and Sheet.');
    }
    async function api(query,data){
      check();
      const r=await fetch(drive+query,{headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
        signal:AbortSignal.timeout(20000),...(data?{method:'POST',body:JSON.stringify(data)}:{})});
      if(!r.ok)throw Error('Drive could not confirm setup. Check Drive and retry. '+r.status);
      const j=await r.json();check();return j;
    }
    async function create(){
      const mimeType='application/vnd.google-apps.spreadsheet';
      const q="trashed=false and mimeType='"+mimeType+"' and appProperties has { key='fitcoSetup' and value='"+marker+"' }";
      const result=await api('?'+new URLSearchParams({q,fields:'nextPageToken,incompleteSearch,files(id,ownedByMe)',pageSize:2}));
      const files=result.files||[];
      if(result.nextPageToken||result.incompleteSearch||files.length>1||files.some(f=>!f.ownedByMe))throw Error('Check Drive and paste the correct Sheet link.');
      let id=files[0]?.id;
      if(!id){
        if(FitcoFlags.me()?.linked)throw Error('This account already has a Sheet. Paste its link instead of creating another.');
        if(localStorage.getItem(key))throw Error('A previous setup may still be finishing. Retry shortly or paste the Sheet link from Drive.');
        localStorage.setItem(key,'pending');
        const result=await api('?fields=id',{name:'FitCo · '+name,mimeType,appProperties:{fitcoSetup:marker}});
        id=result.id;
      }
      if(!/^[\w-]{20,}$/.test(id||''))throw Error('Check the Sheet link in Drive.');
      localStorage.setItem(key,id);
      return 'https://docs.google.com/spreadsheets/d/'+id+'/edit';
    }
    return navigator.locks? navigator.locks.request(key,create):create();
  }
  return Object.freeze({createSheet,digest});
})();

/* 2.3.3 · Shared polish for the shell and both engines (each switch is a feature flag):
   smoothTaps  removes the rectangle phones draw on a tapped button; keyboard focus outlines stay.
   alphaLists  shows word lists A to Z. A list is skipped when any option has a digit (times, weights,
               dates, days, numbered workouts) or names weekdays or months, so ordered lists keep their order.
               Placeholder options (empty value, Default, Choose, Select, None) stay on top. Values and the
               current choice never change; only the order on screen. Add data-noaz to opt a list out. */
window.FitcoPolish = (() => {
  const on = k => !!(window.FitcoFlags && window.FitcoFlags.on(k));
  const DAYS = /\b(mon|tue|wed|thu|fri|sat|sun)(day)?\b|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b|\b(today|tomorrow|yesterday)\b/i;
  const TOP = /^(default|choose|select|none|pick)\b/i;
  const text = o => (o.textContent || '').trim();
  function sortable(sel) {
    if (sel.dataset.noaz != null || sel.multiple || sel.querySelector('optgroup')) return false;
    const opts = [...sel.options];
    return opts.length >= 3 && !opts.some(o => /\d/.test(text(o)) || DAYS.test(text(o)));
  }
  function sortSelect(sel) {
    if (!sortable(sel)) return false;
    const opts = [...sel.options], keep = sel.value;
    const top = opts.filter(o => o.value === '' || TOP.test(text(o)));
    const rest = opts.filter(o => !top.includes(o)).sort((a, b) => text(a).localeCompare(text(b), undefined, { sensitivity: 'base' }));
    const order = [...top, ...rest];
    if (order.every((o, i) => o === opts[i])) return false;
    sel.append(...order); sel.value = keep;
    return true;
  }
  function sortAll(root) { if (on('alphaLists')) (root || document).querySelectorAll('select').forEach(sortSelect); }
  let queued = false;
  const observer = new MutationObserver(() => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; sortAll(); }); });
  function taps() {
    let st = document.getElementById('fc-smooth-taps');
    if (on('smoothTaps')) {
      if (st) return;
      st = document.createElement('style'); st.id = 'fc-smooth-taps';
      st.textContent = '*,*::before,*::after{-webkit-tap-highlight-color:transparent!important}' +
        ':is(button,a,summary,label,select,[role=button],[role=switch],[role=tab]):focus:not(:focus-visible){outline:none!important}';
      (document.head || document.documentElement).appendChild(st);
    } else if (st) st.remove();
  }
  /* 2.3.4 pressEffect: buttons shrink slightly while pressed; skipped for reduced motion. */
  function press() {
    let st = document.getElementById('fc-press');
    if (on('pressEffect')) {
      if (st) return;
      st = document.createElement('style'); st.id = 'fc-press';
      st.textContent = '@media (prefers-reduced-motion:no-preference){:is(button,[role=button],a.btn,.btn,.action):not(:disabled){transition:transform .12s ease,filter .12s ease}' +
        ':is(button,[role=button],a.btn,.btn,.action):not(:disabled):active{transform:scale(.96);filter:brightness(.94)}}';
      (document.head || document.documentElement).appendChild(st);
    } else if (st) st.remove();
  }
  function apply() {
    taps(); press();
    if (on('alphaLists')) { sortAll(); observer.observe(document.documentElement, { childList: true, subtree: true }); }
    else observer.disconnect();
  }
  const start = () => { apply(); addEventListener('fitco-flags', apply); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else setTimeout(start);
  return Object.freeze({ apply, sortSelect, sortable, sortAll });
})();

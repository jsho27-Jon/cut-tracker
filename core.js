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

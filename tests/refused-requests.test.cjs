/* A request Google refused outright wrote nothing, so trying again is safe. A timeout or server error stays uncertain. */
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{webcrypto}=require('node:crypto'),{Sheet,phone,T}=require('./pretend-sheet.cjs');
const row=['w',1,'2026-12-26',1,1,1,'No','d0','Day','lift','Lift','Chest','Set',1,100,8,'No','','p1','',''];
test('a workout upload that was refused goes up by itself next time; an uncertain one waits for the person',async()=>{
  for(const [e,sent] of [[{code:'auth'},2],[{code:'http',status:429},2],[{code:'http',status:403},2],[{code:'http',status:408},1],[{code:'http',status:500,unknownOutcome:true},1],[{code:'net',unknownOutcome:true},1]]){
    const s=new Sheet(),p=phone(s,'A',()=>.5),real=s.call.bind(s);let n=0;s.call=async(u,o)=>{if(u.includes(':append')&&++n===1)throw e;return real(u,o)};
    p.c.queue=[{t:'append',rows:[row],sheet:'X',appendAttempted:false}];p.c.storeGroup({'tfc-queue':p.c.queue});await assert.rejects(p.flush());
    if(sent===2)await p.flush();else await assert.rejects(p.flush(),x=>x.reviewAppend===true);assert.equal(n,sent,JSON.stringify(e));assert.equal(s.read(T.log).length,sent);
  }
});
test('a refused Sheet setup can be tried again; an uncertain one never makes a second Sheet',async()=>{
  for(const [status,posts] of [[401,2],[403,2],[429,2],[408,1],[500,1],[0,1]]){
    const map=new Map();let n=0;const w={FitcoGuard:{identity:async()=>'f@example.invalid',owner:()=>({email:'f@example.invalid'})},FitcoAuth:{token:()=>'t'}};
    const C=vm.runInNewContext(fs.readFileSync('core.js','utf8').split('/* 2.3.3')[0]+'\nwindow.FitcoCore',{window:w,FitcoFlags:{me:()=>({email:'f@example.invalid',linked:false})},navigator:{},URLSearchParams,TextEncoder,crypto:webcrypto,AbortSignal,Date,localStorage:{getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)},
      fetch:async(u,o)=>{if(o.method!=='POST')return{ok:true,json:async()=>({files:[]})};if(++n===1){if(!status)throw TypeError('offline');return{ok:false,status}}return{ok:true,json:async()=>({id:'synthetic-sheet-id-0000000001'})}}});
    await assert.rejects(C.createSheet('t','x'));if(posts===2)assert.match(await C.createSheet('t','x'),/synthetic/);else await assert.rejects(C.createSheet('t','x'));assert.equal(n,posts,String(status));
  }
});

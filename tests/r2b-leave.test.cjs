'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync(process.env.LEAVE_BASELINE||'extras.js','utf8'),start=src.indexOf(process.env.LEAVE_BASELINE?'  async function unshareCoach(':'  const leaveKey='),end=src.indexOf('  async function trackStep',start);
function world(replies,{admin=false,queue='[]',wrong=false}={}){
 const data={ 'ct_queue_v1':queue,'tfc-queue':'[]','fitco-owner-v2':'{"email":"a@example.invalid","id":""}','ct_data':'synthetic' };
 const ls=new Proxy({getItem:k=>data[k]??null,setItem:(k,v)=>data[k]=String(v),removeItem:k=>delete data[k]},{ownKeys:()=>Object.keys(data),getOwnPropertyDescriptor:()=>({enumerable:true,configurable:true})});
 let t='fake',requests=[],purged=false,freeze=false,who='a@example.invalid',nodes=new Map();
 const node=k=>{if(!nodes.has(k))nodes.set(k,{textContent:'',disabled:false});return nodes.get(k)};
 const c=vm.createContext({window:{},document:{querySelector:()=>({replaceChildren(){}})},lsGet:(k,d)=>JSON.parse(data[k]??'null')??d,localStorage:ls,FitcoFlags:{isAdmin:()=>admin,me:()=>({email:who})},FitcoGuard:{owner:()=>JSON.parse(data['fitco-owner-v2']||'null'),identity:async()=>wrong?'b@example.invalid':who},FitcoShell:{busy:()=>false,freezeLeave:async()=>{freeze=true}},FitcoAuth:{signOut:async()=>{t=''}},token:()=>t,worker:()=> 'https://example.invalid',navigator:{serviceWorker:{getRegistration:async()=>null}},AbortSignal,open:()=>({querySelector:node}),close(){},ask:async()=>true,location:{replace:()=>purged=true},fetch:async(url,opt)=>{requests.push(JSON.parse(opt.body));const r=replies.shift();if(r===undefined)throw Error('lost reply');if(r===null)return {ok:false,status:404,json:async()=>({error:'missing'})};if(r.change)who='b@example.invalid';return {ok:true,json:async()=>r}}});
 vm.runInContext(src.slice(start,end)+';leave()',c);
 return {data,requests,node,run:()=>node('#fx-del').onclick({target:node('#fx-del')}),purged:()=>purged,freeze:()=>freeze};
}
test('LIMIT01 404, malformed, old implicit ok and lost reply cannot purge local data',async()=>{
 for(const replies of [[null],[{}],[{ok:true}],[]]){const w=world(replies);await w.run();a.equal(w.purged(),false);a.equal(w.data.ct_data,'synthetic');a.ok(w.data['fitco-leave-pending']);a.ok(w.freeze());}
});
test('LIMIT01 forty valid continuations are incomplete, durable resume takes exact next cursor',async()=>{
 const tokens=Array.from({length:40},(_,i)=>({ok:true,more:true,cursor:'leave-v1-'+i.toString(16).padStart(32,'0')}));
 const last=tokens.at(-1).cursor,w=world([...tokens,{ok:true,more:false}]);await w.run();a.equal(w.purged(),false);a.equal(JSON.parse(w.data['fitco-leave-pending']).cursor,last);a.equal(w.requests.length,40);
 await w.run();a.equal(w.requests[40].cursor,last);a.equal(w.purged(),true);a.equal(w.data.ct_data,undefined);
});
test('LIMIT01 wrong identity, malformed queue and pending uploads refuse without server mutation',async()=>{
 for(const opts of [{wrong:true},{queue:'not json'},{queue:'[{}]'}]){const w=world([{ok:true,more:false}],opts);await w.run();a.equal(w.requests.length,0);a.equal(w.purged(),false);a.equal(w.data.ct_data,'synthetic')}
});
test('LIMIT01 terminal success and explicit admin reset use distinct paths',async()=>{
 const w=world([{ok:true,more:false}]);await w.run();a.equal(w.purged(),true);a.equal(w.requests.length,1);
 const x=world([],{admin:true});await x.run();a.equal(x.requests.length,0);a.equal(x.purged(),true);
});
test('LIMIT01 account change between server response and terminal check refuses purge',async()=>{
 const w=world([{ok:true,more:false,change:true}]);await w.run();a.equal(w.purged(),false);a.equal(w.data.ct_data,'synthetic');
});

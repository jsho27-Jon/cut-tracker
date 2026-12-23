/* AUTH-01: the longer sign-in, end to end. Runs the real Worker and the real auth.js against a fake Google. No network. */
import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import {test} from 'node:test';
const src=fs.readFileSync('fitco-auth-worker/worker.js','utf8'),W=(await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'))).default;
const APP='https://jsho27-jon.github.io',PAGE=APP+'/cut-tracker/',BROKER='https://broker.test';
class KV{m=new Map();async get(k,t){const v=this.m.get(k);return v?(t==='json'?JSON.parse(v.v):v.v):null}async put(k,v,o={}){this.m.set(k,{v,ttl:o.expirationTtl})}async delete(k){this.m.delete(k)}}
const world=()=>{const env={SESSIONS:new KV(),GOOGLE_CLIENT_ID:'id',GOOGLE_CLIENT_SECRET:'secret',ENC_KEY:Buffer.alloc(32,7).toString('base64'),ALLOWED_ORIGIN:APP,SCOPES:'s'};let revoked=0,dead=false,n=0;
  const google=async(u,o)=>{u=String(u);if(u.includes('/revoke')){revoked++;return new Response('')}const g=o.body.get('grant_type');if(g==='refresh_token'&&dead)return Response.json({error:'invalid_grant'},{status:400});return Response.json({access_token:'at'+ ++n,expires_in:3600,scope:'s',...(g==='authorization_code'?{refresh_token:'rt'}:{})})};
  globalThis.fetch=google;const call=(p,o={})=>W.fetch(new Request(BROKER+p,{...o,headers:{Origin:APP,...o.headers}}),env);
  return {env,call,revoked:()=>revoked,kill:()=>dead=true}};
/* A browser with its own storage. */
const browser=(w,store=new Map())=>{const nav=[];const open=(hash='')=>{const location={href:PAGE+hash,hash,pathname:'/cut-tracker/',search:'',assign:u=>nav.push(u)};
  const c={URLSearchParams,TextEncoder,crypto,btoa,AbortController,AbortSignal,setTimeout:()=>0,clearTimeout(){},console,location,history:{replaceState(){}},navigator:{onLine:true},document:{addEventListener(){},visibilityState:'visible'},addEventListener(){},
    localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)},fetch:(u,o)=>w.call(String(u).slice(BROKER.length),o)};
  c.window=c;c.FITCO_AUTH={broker:BROKER};c.window.addEventListener=()=>{};vm.createContext(c);vm.runInContext(fs.readFileSync('auth.js','utf8'),c);return c.FitcoAuth};return {open,nav,store}};
async function google(w,url){const r=await w.call(url.slice(BROKER.length));assert.equal(r.status,302);const state=new URL(r.headers.get('Location')).searchParams.get('state');const back=await w.call('/callback?code=x&state='+state);return new URL(back.headers.get('Location')).hash}
const start=async b=>{const n=b.nav.length;b.open().signIn();for(let i=0;i<500&&b.nav.length===n;i++)await new Promise(r=>setTimeout(r,10));return b.nav.at(-1)};
test('a person signs in once and stays signed in',async()=>{
  const w=world(),b=browser(w),hash=await google(w,await start(b));assert.match(hash,/^#fitco_code=[\w-]{43}$/,'only the one-time code is in the address');
  const a=b.open(hash);await a.ready();assert.equal(a.token(),'at1');assert.equal(a.hasSession(),true);
  b.store.set('fitco_auth_token',JSON.stringify({t:'old',exp:1}));assert.equal(await b.open().ensure(),'at2');
});
test('a sign-in link started on one device cannot finish on another',async()=>{
  const w=world(),hash=await google(w,await start(browser(w))),other=browser(w),a=other.open(hash);await a.ready();
  assert.equal(a.token(),null);assert.equal(a.hasSession(),false);assert.match(a.lastError(),/another device/);
  const third=browser(w);await start(third);const c=third.open(hash);await c.ready();assert.equal(c.token(),null);   // even with its own secret
});
test('a code works once, needs the right secret and the right site',async()=>{
  const w=world(),b=browser(w),hash=await google(w,await start(b)),code=new URLSearchParams(hash.slice(1)).get('fitco_code'),verifier=JSON.parse(b.store.get('fitco_auth_proof')).v,go=(body,h)=>w.call('/exchange',{method:'POST',headers:h,body:JSON.stringify(body)});
  assert.equal((await go({code,verifier},{Origin:'https://evil.example'})).status,403);assert.equal((await go({code,verifier})).status,200);assert.equal((await go({code,verifier})).status,401);
  assert.equal((await w.call('/login?return='+encodeURIComponent(PAGE))).status,400);assert.equal((await w.call('/login?challenge='+'a'.repeat(43)+'&return=https://evil.example/')).status,400);
});
test('sessions expire, and sign-out removes them at Google too',async()=>{
  const w=world(),b=browser(w),a=b.open(await google(w,await start(b)));await a.ready();const [k,v]=[...w.env.SESSIONS.m].find(([k])=>k.startsWith('s:'));assert.ok(v.ttl>0&&v.ttl<=45*86400);
  const token=()=>w.call('/token',{method:'POST',headers:{Authorization:'Bearer '+JSON.parse(b.store.get('fitco_auth_session'))}});assert.equal((await token()).status,200);
  w.env.SESSIONS.m.set(k,{v:JSON.stringify({...JSON.parse(v.v),created:Date.now()-181*864e5})});assert.equal((await token()).status,401);
  const w2=world(),b2=browser(w2),a2=b2.open(await google(w2,await start(b2)));await a2.ready();await a2.signOut();assert.equal(w2.revoked(),1);assert.equal([...w2.env.SESSIONS.m.keys()].length,0);assert.equal(a2.token(),null);
});
test('when Google ends the sign-in, the app asks again instead of looping',async()=>{
  const w=world(),b=browser(w),a=b.open(await google(w,await start(b)));await a.ready();w.kill();b.store.set('fitco_auth_token',JSON.stringify({t:'old',exp:1}));await assert.rejects(b.open().ensure(),/sign in again/);assert.equal(b.store.has('fitco_auth_session'),false);
});
test('the owner is never suggested to someone else',async()=>{
  const w=world();const r=await w.call('/login?challenge='+'a'.repeat(43)+'&return='+encodeURIComponent(PAGE));assert.equal(new URL(r.headers.get('Location')).searchParams.get('login_hint'),null);assert.ok(!/LOGIN_HINT/.test(src));
});

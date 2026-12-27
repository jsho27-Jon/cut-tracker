/* AUTH-01 and AUTH-02: staying signed in, end to end. Runs the real server and the real auth.js against a fake Google. No network. */
import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import {test} from 'node:test';
const src=fs.readFileSync('fitco-auth-worker/worker.js','utf8'),W=(await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'))).default;
const APP='https://jsho27-jon.github.io',PAGE=APP+'/cut-tracker/',BROKER='https://broker.test';
class KV{m=new Map();writes=0;full=false;async get(k,t){const v=this.m.get(k);return v?(t==='json'?JSON.parse(v.v):v.v):null}async put(k,v,o={}){if(this.full)throw Error('KV put() limit exceeded for the day.');this.writes++;this.m.set(k,{v,ttl:o.expirationTtl})}async delete(k){this.m.delete(k)}}
const world=()=>{const env={SESSIONS:new KV(),GOOGLE_CLIENT_ID:'id',GOOGLE_CLIENT_SECRET:'secret',ENC_KEY:Buffer.alloc(32,7).toString('base64'),ALLOWED_ORIGIN:APP,SCOPES:'s'};let revoked=0,dead=false,n=0;const asked=[];
  const google=async(u,o)=>{u=String(u);if(u.includes('/revoke')){revoked++;return new Response('')}const g=o.body.get('grant_type');if(g==='refresh_token'&&dead)return Response.json({error:'invalid_grant'},{status:400});return Response.json({access_token:'at'+ ++n,expires_in:3600,scope:'s',...(g==='authorization_code'?{refresh_token:'rt'}:{})})};
  globalThis.fetch=google;const w={env,asked,down:'',call:(p,o={})=>{asked.push(p.split('?')[0]);if(w.down==='gone')return Promise.reject(new TypeError('Failed to fetch'));if(w.down)return Promise.resolve(new Response('x',{status:+w.down}));return W.fetch(new Request(BROKER+p,{...o,headers:{Origin:APP,...o.headers}}),env)},revoked:()=>revoked,kill:()=>dead=true};return w};
/* A browser with its own storage. on: is "Stay signed in" turned on for this account. site: does our own website answer. */
const browser=(w,{store=new Map(),on=true,site=true,gis=null}={})=>{const nav=[],flags={on:()=>b.on,me:()=>null},loaded=[];const open=(hash='',outer=null)=>{const location={href:PAGE+hash,hash,pathname:'/cut-tracker/',search:'',assign:u=>nav.push(u)};
  const c={Date,URLSearchParams,TextEncoder,crypto,btoa,AbortController,AbortSignal,setTimeout:()=>0,clearTimeout(){},console,location,history:{replaceState(){}},navigator:{onLine:true},Event,document:{addEventListener(){},visibilityState:'visible',querySelector:()=>null,createElement:()=>({dataset:{}}),head:{appendChild:s=>loaded.push(s.src)}},
    localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)},fetch:(u,o)=>u==='version.js'?(b.site?Promise.resolve(new Response('')):Promise.reject(new TypeError('Failed to fetch'))):w.call(String(u).slice(BROKER.length),o)};
  if(gis)c.google={accounts:{oauth2:{initTokenClient:o=>({requestAccessToken:()=>gis instanceof Promise?gis.then(o.callback):o.callback(gis)})}}};c.window=c;c.FITCO_AUTH={broker:BROKER,clientId:'id'};c.FitcoFlags=flags;c.addEventListener=()=>{};c.dispatchEvent=()=>true;if(outer){c.FITCO_EMBED='food';c.parent={FitcoAuth:outer}}
  vm.createContext(c);vm.runInContext(fs.readFileSync('auth.js','utf8'),c);return c.FitcoAuth};const b={open,nav,store,on,site,loaded};return b};
async function google(w,url){const r=await w.call(url.slice(BROKER.length));assert.equal(r.status,302);const state=new URL(r.headers.get('Location')).searchParams.get('state');const back=await w.call('/callback?code=x&state='+encodeURIComponent(state));return new URL(back.headers.get('Location')).hash}
const start=async b=>{const n=b.nav.length;b.open().signIn();for(let i=0;i<500&&b.nav.length===n;i++)await new Promise(r=>setTimeout(r,10));return b.nav.at(-1)};
const signedIn=async(w,b)=>{const a=b.open(await google(w,await start(b)));await a.ready();return a};
const expire=b=>b.store.set('fitco_auth_token',JSON.stringify({t:'old',exp:1}));
test('a person signs in once and stays signed in',async()=>{
  const w=world(),b=browser(w),hash=await google(w,await start(b));assert.match(hash,/^#fitco_code=[\w-]{43}$/,'only the one-time code is in the address');
  const a=b.open(hash);await a.ready();assert.equal(a.token(),'at1');assert.equal(a.hasSession(),true);assert.ok(Date.now()-a.since()<9e3);
  expire(b);assert.equal(await b.open().ensure(),'at2');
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
  const w=world(),b=browser(w);await signedIn(w,b);const [k,v]=[...w.env.SESSIONS.m].find(([k])=>k.startsWith('s:'));assert.ok(v.ttl>0&&v.ttl<=45*86400);
  const token=()=>w.call('/token',{method:'POST',headers:{Authorization:'Bearer '+JSON.parse(b.store.get('fitco_auth_session'))}});assert.equal((await token()).status,200);
  w.env.SESSIONS.m.set(k,{v:JSON.stringify({...JSON.parse(v.v),created:Date.now()-181*864e5})});assert.equal((await token()).status,401);
  const w2=world(),b2=browser(w2),a2=await signedIn(w2,b2);await a2.signOut();assert.equal(w2.revoked(),1);assert.equal([...w2.env.SESSIONS.m.keys()].length,0);assert.equal(a2.token(),null);
});
test('when Google ends the sign-in, the app asks again instead of looping',async()=>{
  const w=world(),b=browser(w);await signedIn(w,b);w.kill();expire(b);await assert.rejects(b.open().ensure(),/sign in again/);assert.equal(b.store.has('fitco_auth_session'),false);
});
test('the owner is never suggested to someone else',async()=>{
  const w=world();const r=await w.call('/login?challenge='+'a'.repeat(43)+'&return='+encodeURIComponent(PAGE));assert.equal(new URL(r.headers.get('Location')).searchParams.get('login_hint'),null);assert.ok(!/LOGIN_HINT/.test(src));
});
test('AUTH-02 it is off unless turned on for a person, and turning it off goes back to the Google window',async()=>{
  const w=world(),b=browser(w,{on:false}),a=b.open();assert.equal(a.mode,'gis');await assert.rejects(a.signIn(),/loading/);assert.deepEqual([w.asked,b.nav],[[],[]]);assert.match(b.loaded[0],/accounts\.google\.com/,'the Google window is loaded');
  b.on=true;assert.equal(a.mode,'broker','no restart needed');const c=await signedIn(w,b);b.on=false;assert.equal(c.mode,'gis');expire(b);assert.equal(c.hasSession(),false);await assert.rejects(c.ensure(),/Sign in needed/);
  await c.signOut();assert.equal([...w.env.SESSIONS.m.keys()].length,0,'signing out still removes it from our server');
});
test('AUTH-02 opening the sign-in address writes nothing, and a changed or old address is refused',async()=>{
  const w=world(),login=async()=>new URL((await w.call('/login?challenge='+'a'.repeat(43)+'&return='+encodeURIComponent(PAGE))).headers.get('Location')).searchParams.get('state');
  for(let i=0;i<50;i++)await login();assert.equal(w.env.SESSIONS.writes,0,'strangers cannot use up the free daily writes');
  const state=await login(),back=s=>w.call('/callback?code=x&state='+encodeURIComponent(s));const bad=state.slice(0,30)+(state[30]==='A'?'B':'A')+state.slice(31);
  assert.equal((await back(bad)).status,400);assert.equal((await back('')).status,400);const now=Date.now;Date.now=()=>now()+11*60e3;try{assert.equal((await back(state)).status,400,'ten minutes to finish')}finally{Date.now=now}
  assert.equal((await back(state)).status,302);assert.ok(!decodeURIComponent(state).includes('cut-tracker'),'the address inside is encrypted');
});
test('AUTH-02 when our server is down the Google window takes over, and our server is tried again later',async()=>{
  const w=world(),b=browser(w);w.down='gone';const a=b.open();await assert.rejects(a.signIn(),/Tap Sign in again to use the Google window/);assert.equal(b.nav.length,0,'nobody lands on an error page');assert.equal(a.mode,'gis');assert.match(b.loaded[0],/accounts\.google\.com/);
  w.down='';const now=Date.now;Date.now=()=>now()+16*60e3;try{assert.equal(a.mode,'broker')}finally{Date.now=now}
  for(const how of ['gone','500','403']){const w=world(),b=browser(w),a=await signedIn(w,b);expire(b);w.down=how;await assert.rejects(a.ensure());assert.equal(a.hasSession(),true,'one miss is not an outage');await assert.rejects(a.ensure());assert.equal(a.hasSession(),false,how+': the app offers Sign in');assert.ok(b.store.has('fitco_auth_session'),'the long sign-in is kept for later')}
});
test('AUTH-02 a weak signal is not an outage',async()=>{
  const w=world(),b=browser(w),a=await signedIn(w,b);expire(b);w.down='gone';b.site=false;for(let i=0;i<4;i++)await assert.rejects(a.ensure());assert.equal(a.hasSession(),true);w.down='';b.site=true;assert.ok(await a.ensure());
  w.down='gone';b.site=false;await assert.rejects(b.open().signIn(),/signal/);assert.equal(b.open().mode,'broker');
});
test('AUTH-02 a server without its secrets says so, and full storage falls back',async()=>{
  const w=world();assert.equal((await w.call('/health')).status,200);assert.equal((await w.call('/health')).headers.get('Access-Control-Allow-Origin'),APP);delete w.env.ENC_KEY;assert.equal((await w.call('/health')).status,503);
  const w2=world(),b=browser(w2),url=await start(b);w2.env.SESSIONS.full=true;const hash=await google(w2,url);assert.equal(hash,'#fitco_auth_error=server');const a=b.open(hash);await a.ready();assert.equal(a.mode,'gis');assert.equal(a.lastError(),'server');
});
test('AUTH-02 the three pages of the app renew once, not three times',async()=>{
  const w=world(),b=browser(w),a=await signedIn(w,b);expire(b);const food=b.open('',a),fit=b.open('',a);w.asked.length=0;const got=await Promise.all([a.ensure(),food.ensure(),fit.ensure()]);assert.equal(new Set(got).size,1);assert.deepEqual(w.asked,['/token']);
});
test('AUTH-02 the wrong Google account is dropped here and on our server',async()=>{
  const w=world(),b=browser(w),a=await signedIn(w,b);a.dropAccount();await new Promise(r=>setTimeout(r,20));assert.equal(a.hasSession(),false);assert.equal(w.revoked(),1);assert.equal([...w.env.SESSIONS.m.keys()].length,0);
});

test('AUTH-321 a successful Google window fallback clears a previous broker error, not a failed fallback',async()=>{
  const w=world(),b=browser(w,{gis:{access_token:'synthetic-gis',expires_in:3600}}),a=b.open('#fitco_auth_error=no_refresh_token');
  assert.equal(a.lastError(),'no_refresh_token');assert.equal(a.token(),null);assert.equal(await a.signIn(),'synthetic-gis');assert.equal(a.lastError(),null);assert.equal(b.open('',a).lastError(),null);
  const denied=browser(w,{gis:{error:'access_denied'}}).open('#fitco_auth_error=no_refresh_token');await assert.rejects(denied.signIn(),/access_denied/);assert.equal(denied.token(),null);assert.equal(denied.lastError(),'no_refresh_token');
});

// Controlled response timing: no real accounts or requests.
const hold=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve}};
test('AUDIT SEC-01 a late renewal must stay signed out (including another tab)',async()=>{
  const w=world(),b=browser(w),a=await signedIn(w,b),other=b.open(),gate=hold(),entered=hold(),real=w.call;
  w.call=async(p,o)=>{if(p==='/token'){entered.resolve();return gate.promise}return real(p,o)};
  expire(b);const pending=a.ensure(),observed=pending.catch(e=>e);await entered.promise;
  await other.signOut();gate.resolve(Response.json({access_token:'late-token',expires_in:3600}));
  await assert.rejects(pending);await observed;assert.equal(a.token(),null);assert.equal(other.token(),null);assert.equal(b.store.has('fitco_auth_session'),false);
});
test('AUDIT SEC-01 a late exchange cannot replace a newer sign-in or logout',async()=>{
  const w=world(),b=browser(w),hash=await google(w,await start(b)),gate=hold(),entered=hold(),real=w.call;
  w.call=async(p,o)=>{if(p==='/exchange'){entered.resolve();return gate.promise}return real(p,o)};
  const a=b.open(hash);await entered.promise;await b.open().signOut();
  gate.resolve(Response.json({session:'late-session',access_token:'late-token',expires_in:3600}));await a.ready();
  assert.equal(a.token(),null);assert.equal(b.store.has('fitco_auth_session'),false);
});
test('AUDIT SEC-01 GIS callback is ignored after logout',async()=>{
  const gate=hold(),w=world(),b=browser(w,{on:false,gis:gate.promise}),a=b.open();
  // browser mock accepts the same token result asynchronously when requested.
  const pending=a.signIn(),observed=pending.catch(e=>e);await a.signOut();gate.resolve({access_token:'late-gis',expires_in:3600});
  await assert.rejects(pending);await observed;assert.equal(a.token(),null);
});
test('AUDIT SEC-03 successful status without access token does not become a successful renewal',async()=>{
  const w=world(),b=browser(w),a=await signedIn(w,b),real=w.call,sid=b.store.get('fitco_auth_session');
  w.call=(p,o)=>p==='/token'?Promise.resolve(Response.json({})):real(p,o);
  expire(b);await assert.rejects(a.ensure());assert.equal(b.store.get('fitco_auth_session'),sid);
});
test('AUDIT SEC-07 permanent provider misconfiguration holds fallback longer than transient outages',async()=>{
  const w=world(),b=browser(w),a=b.open('#fitco_auth_error=invalid_client');assert.equal(a.mode,'gis');
  const now=Date.now;Date.now=()=>now()+16*60e3;try{assert.equal(a.mode,'gis','not back into known failure after 15 minutes')}finally{Date.now=now}
});
test('AUDIT SEC-01 a late expiry from an older renewal does not erase a newer successful sign-in',async()=>{
 const w=world(),b=browser(w),a=await signedIn(w,b),gate=hold(),entered=hold(),real=w.call;
 w.call=async(p,o)=>{if(p==='/token'){entered.resolve();return gate.promise}return real(p,o)};
 expire(b);const pending=a.ensure(),observed=pending.catch(e=>e);await entered.promise;
 const newer=await signedIn(w,b),token=newer.token(),session=b.store.get('fitco_auth_session');
 assert.ok(token);assert.ok(session);
 gate.resolve(Response.json({error:'reauth'},{status:401}));await assert.rejects(pending);await observed;
 assert.equal(newer.token(),token);assert.equal(b.store.get('fitco_auth_session'),session);
});
test('AUDIT SEC-03 malformed GIS success fails without writing a token',async()=>{
 const w=world(),b=browser(w,{on:false,gis:{access_token:'invalid-expiry',expires_in:0}}),a=b.open();
 await assert.rejects(a.signIn());assert.equal(a.token(),null);
});
test('AUDIT SEC-07 classified renewal failure enters bounded backoff immediately, preserving session',async()=>{
 const w=world(),b=browser(w),a=await signedIn(w,b),real=w.call,sid=b.store.get('fitco_auth_session');
 w.call=(p,o)=>p==='/token'?Promise.resolve(Response.json({error:'invalid_client'},{status:502})):real(p,o);
 expire(b);await assert.rejects(a.ensure());assert.equal(a.mode,'gis');assert.equal(a.lastError(),'invalid_client');assert.equal(b.store.get('fitco_auth_session'),sid);
 const now=Date.now;Date.now=()=>now()+7*3600e3;try{assert.equal(a.mode,'broker')}finally{Date.now=now}
});

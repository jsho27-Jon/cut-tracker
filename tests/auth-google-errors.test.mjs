/* AUTH-01: what happens when Google refuses the sign-in server or does not answer. Runs the real server against a fake Google
   that checks every field, as the real one does. No network, no real keys. */
import assert from 'node:assert/strict';import fs from 'node:fs';import {test} from 'node:test';
const W=(await import('data:text/javascript;base64,'+Buffer.from(fs.readFileSync('fitco-auth-worker/worker.js','utf8')).toString('base64'))).default;
const APP='https://jsho27-jon.github.io',PAGE=APP+'/cut-tracker/',BROKER='https://broker.test',RIGHT={client_id:'made-up-id',client_secret:'made-up-secret'};
const world=(change={})=>{const saved=new Map(),env={SESSIONS:{writes:0,get:async(k,t)=>{const v=saved.get(k);return v?t==='json'?JSON.parse(v):v:null},put:async(k,v)=>{env.SESSIONS.writes++;saved.set(k,v)},delete:async k=>{saved.delete(k)}},GOOGLE_CLIENT_ID:RIGHT.client_id,GOOGLE_CLIENT_SECRET:RIGHT.client_secret,ENC_KEY:Buffer.alloc(32,7).toString('base64'),ALLOWED_ORIGIN:APP,SCOPES:'s',...change},w={env,saved,mode:''};
  globalThis.fetch=async(u,o)=>{if(w.mode==='gone')throw new TypeError('fetch failed');if(w.mode==='html')return new Response('<html>502 Bad Gateway</html>',{status:502});
    const b=Object.fromEntries(o.body);if(b.client_id!==RIGHT.client_id||b.client_secret!==RIGHT.client_secret)return Response.json({error:'invalid_client',error_description:'made-up-detail'},{status:401});
    if(b.grant_type==='authorization_code'&&b.redirect_uri!==BROKER+'/callback')return Response.json({error:'redirect_uri_mismatch'},{status:400});if(b.grant_type==='authorization_code'?b.code!=='good':b.refresh_token!=='rt')return Response.json({error:'invalid_grant'},{status:400});
    return Response.json({access_token:'at',expires_in:3600,scope:'s',refresh_token:'rt'})};return w};
const call=(w,p,o)=>W.fetch(new Request(BROKER+p,o),w.env);
const signIn=async(w,code)=>{const l=await call(w,'/login?challenge='+'A'.repeat(43)+'&return='+encodeURIComponent(PAGE)),state=new URL(l.headers.get('Location')).searchParams.get('state');return call(w,'/callback?code='+code+'&state='+encodeURIComponent(state))};
const result=r=>{assert.equal(r.status,302,'back to the app');const u=new URL(r.headers.get('Location'));assert.equal(u.origin+u.pathname,PAGE);return Object.fromEntries(new URLSearchParams(u.hash.slice(1)))};
test('the right values reach Google, and the person comes back with a code',async()=>{const w=world();assert.match(result(await signIn(w,'good')).fitco_code,/^[\w-]{43}$/);assert.equal(w.env.SESSIONS.writes,1)});
test('Google cannot be reached, or answers with a web page: the person is taken back to the app',async()=>{
  for(const mode of ['gone','html']){const w=world();w.mode=mode;let r;try{r=await signIn(w,'good')}catch(e){assert.fail(mode+': the server crashed: '+e.message)}assert.deepEqual(result(r),{fitco_auth_error:'google_unreachable'},mode);assert.equal(w.env.SESSIONS.writes,0)}
});
test('a wrong secret: a clear reason, nothing saved, nothing private in the address',async()=>{const w=world({GOOGLE_CLIENT_SECRET:'other-secret'}),r=await signIn(w,'good');assert.deepEqual(result(r),{fitco_auth_error:'invalid_client'});assert.equal(w.env.SESSIONS.writes,0);assert.ok(!/other-secret|made-up-detail/.test(r.headers.get('Location')))});
test('the right secret with a made-up code gives a different answer, so the secret can be checked safely',async()=>{const w=world();assert.deepEqual(result(await signIn(w,'made-up')),{fitco_auth_error:'invalid_grant'});assert.equal(w.env.SESSIONS.writes,0)});
test('a wrong secret never deletes a saved sign-in, and it works again once the secret is right',async()=>{
  const w=world(),code=result(await signIn(w,'good')).fitco_code,verifier='v'.repeat(43),key=[...w.saved.keys()][0],rec=JSON.parse(w.saved.get(key));rec.challenge=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))).toString('base64url');w.saved.set(key,JSON.stringify(rec));
  const s=await(await call(w,'/exchange',{method:'POST',headers:{Origin:APP},body:JSON.stringify({code,verifier})})).json(),renew=()=>call(w,'/token',{method:'POST',headers:{Origin:APP,Authorization:'Bearer '+s.session}});
  w.env.GOOGLE_CLIENT_SECRET='other-secret';assert.equal((await renew()).status,502);w.mode='gone';assert.equal((await renew()).status,500);w.mode='';w.env.GOOGLE_CLIENT_SECRET=RIGHT.client_secret;assert.equal((await renew()).status,200);
});
test('AUDIT SEC-03 structurally invalid JSON callback returns to app without session writes',async()=>{
  for(const value of [null,{},[],{refresh_token:'rt'},{refresh_token:42,access_token:'at'},{refresh_token:'rt',access_token:'at',expires_in:0}]){
    const w=world();globalThis.fetch=async()=>Response.json(value);
    const r=await signIn(w,'good');assert.equal(r.status,302);assert.ok(result(r).fitco_auth_error);assert.equal(w.env.SESSIONS.writes,0);
  }
});
test('AUDIT SEC-03 renewal rejects missing access token and suppresses exception details',async()=>{
  const w=world(),code=result(await signIn(w,'good')).fitco_code,verifier='v'.repeat(43),key=[...w.saved.keys()][0],rec=JSON.parse(w.saved.get(key));rec.challenge=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))).toString('base64url');w.saved.set(key,JSON.stringify(rec));
  const s=await(await call(w,'/exchange',{method:'POST',headers:{Origin:APP},body:JSON.stringify({code,verifier})})).json(),renew=()=>call(w,'/token',{method:'POST',headers:{Origin:APP,Authorization:'Bearer '+s.session}});
  for(const value of [null,{},[],{access_token:3},{access_token:'at',expires_in:0}]){
    globalThis.fetch=async()=>Response.json(value);assert.ok(!(await renew()).ok);assert.equal(w.saved.size,1);
  }
  globalThis.fetch=async()=>{throw Error('fixture detail')};const r=await renew();assert.ok(!r.ok);assert.ok(!(await r.text()).includes('fixture detail'));assert.equal(w.saved.size,1);
});

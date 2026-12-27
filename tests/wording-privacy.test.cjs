/* DS-02: actual Ask the Coach submit and revoke handler, no DOM/network services. */
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function fixture(text,{consent=1,online=true,flag=true}={}){
 const calls={sent:[],ask:0,revoke:0,load:0},box={value:text,blur(){}},root={classList:{add(){},remove(){}},addEventListener(_,fn){this.click=fn}},form={parentElement:root,isConnected:true,closest:()=>null,querySelector:()=>box},out={},help={},more={};
 const win={},c=vm.createContext({window:win,document:{querySelector:s=>({'#ask':form,'#ask-a':out,'#coach-help':help,'#coach-more':more})[s]},navigator:{onLine:online},fetch(){throw Error('Network prohibited')}});
 for(const n of ['ask-coach','coach-facts','coach-answers','coach'])vm.runInContext(fs.readFileSync(n+'.js','utf8'),c);
 const can={food:true,weight:true,training:true};
 const D={today:'2026-12-26',training:{plan:[],lifts:[],sessions:[]},weighIns:[{date:'2026-12-25',weight:180}],can};
 win.FitCoach.open({modal(){},esc:String,today:()=>D.today,say:String,load:async()=>{calls.load++;return D},can:()=>can,wording:{on:()=>flag,choice:()=>consent,ask:async()=>{calls.ask++;consent=1},send:async q=>{calls.sent.push(q);return{topic:'weightAverage',days:7}},set:v=>{consent=v?1:0},revoke:()=>{calls.revoke++;consent=0}}});
 return {calls,out,help,root,submit:()=>form.onsubmit({preventDefault(){}}),choice:()=>consent};
}
test('unknown free text stays on device even with remembered permission, on/off or offline',async()=>{
 for(const q of ['I feel feverish today. Should I train?','mystery words here','how big were my dinners lately','synthetic personal detail not understood'])for(const options of [{consent:1},{consent:0},{consent:null},{consent:1,online:false},{consent:1,flag:false}]){
  const f=fixture(q,options);await f.submit();assert.deepEqual(f.calls.sent,[],q);assert.equal(f.calls.ask,0);assert.match(f.out.innerHTML,/Try one of these/);assert.equal(f.choice(),options.consent);
 }
});
test('recognized guidance and deterministic local weight answers still work offline',async()=>{
 const f=fixture('My knee hurts when I squat.',{online:false});await f.submit();assert.match(f.out.innerHTML,/doctor/);assert.equal(f.calls.load,0);assert.deepEqual(f.calls.sent,[]);
 const g=fixture('average weight last 7 days',{consent:1,online:false});await g.submit();assert.match(g.out.innerHTML,/180/);assert.equal(g.calls.load,1);assert.deepEqual(g.calls.sent,[]);
});
test('remembered permission can be revoked explicitly, never re-enabled by the paused feature',async()=>{
 const f=fixture('mystery words here',{consent:1});assert.match(f.help.innerHTML,/paused/i);assert.match(f.help.innerHTML,/Forget wording permission/);f.root.click({target:{id:'coach-help-revoke'}});assert.equal(f.calls.revoke,1);assert.equal(f.choice(),0);await f.submit();assert.deepEqual(f.calls.sent,[]);assert.equal(f.calls.ask,0);assert.doesNotMatch(f.help.innerHTML,/Forget wording permission|Turn it on/);
});
test('actual shell hook forgets only the current account wording consent, and cannot reacquire permission or send',()=>{
 let email='synthetic@example.test',hook;const consent={email,ask:1,adult:1,coach:0,photo:1},storage=new Map([['fitco-consent',JSON.stringify(consent)]]);
 const localStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)};
 const win={FitcoFlags:{me:()=>({email})}},F=win.FitcoFlags,c=vm.createContext({window:win,F,localStorage,ownLog:()=>true,modal(){},esc:String,date:()=>'',FitDay:{short:String},coachCan:()=>({food:true}),FitCoach:{open:o=>{hook=o.wording}},fetch(){throw Error('Network prohibited')}});
 const core=fs.readFileSync('core.js','utf8'),i=core.indexOf('window.FitcoConsent=');
 vm.runInContext(core.slice(i,core.indexOf('\n})();',i)+6)+';this.FitcoConsent=window.FitcoConsent;',c);
 const sh=fs.readFileSync('shell.js','utf8'),a=sh.indexOf('function askAnything(who)'),b=sh.indexOf('function settingsSections()',a);
 vm.runInContext(sh.slice(a,b),c);c.askAnything(email);
 assert.equal(hook.choice(),1);assert.equal(hook.ask,undefined);assert.equal(hook.send,undefined);assert.equal(hook.set,undefined);
 const before=storage.get('fitco-consent');email='other@example.test';assert.equal(hook.choice(),null);hook.revoke();assert.equal(storage.get('fitco-consent'),before);
 email=consent.email;hook.revoke();const saved=JSON.parse(storage.get('fitco-consent'));assert.equal(saved.ask,0);for(const k of ['email','adult','coach','photo'])assert.equal(saved[k],consent[k]);
});

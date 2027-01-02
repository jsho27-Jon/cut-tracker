/* FITCO-LAYOUT-01: the tidier layout (switch tidyLayout). Every row of the old More page must still be reachable. */
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
let flags={tidyLayout:true};const w={},c=vm.createContext({window:w,FitcoFlags:{on:k=>!!flags[k]}});vm.runInContext(fs.readFileSync('layout.js','utf8'),c);
const L=w.FitLayout,plain=x=>JSON.parse(JSON.stringify(x)),r=(go,id)=>({go,...(id&&{id}),icon:'help',label:'L '+(id||go),words:'w'}),h=go=>({...r(go),hint:1});
/* The rows settingsSections() gives an admin with everything on. */
const old=()=>[{title:'Your plan',rows:[r('days','days'),r('diet'),r('program','program'),r('progression'),r('notifications'),r('workoutAlerts')]},{title:'App',rows:[r('prefs'),r('layout'),r('ctAdmin'),r('fitAdmin'),r('install'),r('ask')]},
 {title:'Data',rows:[r('sync'),r('sheet'),r('fitSetup'),h('refresh'),h('retry'),r('privacy'),h('history')]},{title:'Help',rows:[r('wiki'),r('updates'),r('website'),r('report'),h('ctHelp'),h('fitHelp'),h('ctTour'),h('fitTour'),h('ctNew'),h('fitNew'),h('leave')]},
 {title:'Admin',rows:[r('invite'),r('people'),r('support'),r('logs'),r('ctChecks'),r('fitChecks')]},{title:'',rows:[r('logout')]}];
const can={food:true,body:true,cards:true,admin:true,special:true,recovery:true,failed:true},keys=m=>[...m.main,...Object.values(m.hubs).flat()].flatMap(s=>s.rows.map(x=>x.id||x.go));
const strip=(o,drop)=>o.map(s=>({...s,rows:s.rows.filter(x=>!drop.includes(x.go))}));

test('off by default, and never in Essential mode',()=>{
 flags={};assert.equal(L.on(),false);flags={tidyLayout:true};assert.equal(L.on(),true);flags={tidyLayout:true,essentialMode:true};assert.equal(L.on(),false);flags={tidyLayout:true};
 const f=fs.readFileSync('features.js','utf8'),block=k=>{const i=f.indexOf('\n'+k+' '),s=f.slice(0,i).lastIndexOf('group('),e=f.indexOf('`,{',i);return f.slice(e,f.indexOf('})',e)+2)+f.slice(s,s+20)};
 for(const k of ['tidyLayout','coachInsight']){assert.match(f,new RegExp('\\n'+k+' [A-Z]'),k+' has a row');assert.match(f,new RegExp('  '+k+': "'),k+' has help');assert.match(block(k),/def:false/,k);assert.ok(!/adminDefault:true/.test(block(k)),k)}
 const pause=fs.readFileSync('flags.js','utf8').match(/const canPause = new Set\(`([^`]*)`/)[1].split(' ');assert.ok(pause.includes('tidyLayout')&&pause.includes('coachInsight'),'the emergency pause covers both');
});
test('nothing is lost: every old row is on More, one tap deeper, or in its search',()=>{
 const m=L.menu(old(),can),have=new Set(keys(m));for(const s of old())for(const x of s.rows){const k=x.id||x.go;if(['ctAdmin','fitAdmin'].includes(k))continue;assert.ok(have.has(k),k)}
 assert.ok(!m.main.some(s=>s.title==='More'),'every row it knows has a proper place');
 // The two settings pages it replaces: every panel has a row.
 const PERSON=['ctData','fitData'];for(const k of Object.keys(L.PARTS))if(!PERSON.includes(k))assert.ok(have.has(k),k);
 const me={...can,admin:false},noFood=strip(old(),['ctAdmin','diet','sheet']);assert.ok(keys(L.menu(old(),me)).includes('ctData'));assert.ok(!keys(L.menu(old(),me)).includes('fitData'),'one place to share from');assert.ok(keys(L.menu(noFood,{admin:false})).includes('fitData'));
 for(const [k,v] of [['recovery','ctRecovery'],['failed','ctFailed']])assert.ok(!keys(L.menu(old(),{...can,[k]:false})).includes(v),v+' only when there is something');
 const seen=m.main.flatMap(s=>s.rows).filter(x=>!x.hint).map(x=>x.id||x.go);assert.equal(new Set(seen).size,seen.length,'no row twice on the page');assert.ok(seen.length<=17,'a short page: '+seen.length);
 for(const k of Object.keys(m.hubs))for(const x of m.hubs[k].flatMap(s=>s.rows)){assert.ok(!x.hint,k+' '+x.go);assert.ok(m.main.flatMap(s=>s.rows).some(y=>(y.id||y.go)===(x.id||x.go)&&y.hint),x.go+' is found by search')}
});
test('a row it has never heard of still shows',()=>{const o=old();o[1].rows.push(r('brandNew'));const m=L.menu(o,can);assert.equal(m.main.at(-1).title,'More');assert.equal(m.main.at(-1).rows[0].go,'brandNew')});
test('coaches only: a normal person never sees a coach row',()=>{
 const m=L.menu(strip(old(),['invite','people','support','logs','ctChecks','fitChecks']),{...can,admin:false}),k=keys(m);for(const x of ['coachHub','ctPhotoTest','ctSheet','fitSheet','invite','people','logs'])assert.ok(!k.includes(x),x);
 const sly=L.menu(old(),{...can,admin:false});assert.equal(sly.hubs.coachHub.length,0);assert.ok(!keys(sly).includes('ctPhotoTest'));
});
test('food only and workouts only: no dead rows and no empty pages',()=>{
 const foodOnly=L.menu(strip(old(),['days','program','progression','fitAdmin','fitSetup','fitHelp','fitTour','fitNew','invite','people','support','logs','ctChecks','fitChecks','workoutAlerts']),{food:true,body:true,cards:true});assert.ok(!keys(foodOnly).some(k=>/^fit/.test(k)||k==='programHub'));
 const fitOnly=L.menu(strip(old(),['diet','ctAdmin','sheet','ctHelp','ctTour','ctNew','ask','invite','people','support','logs','ctChecks','fitChecks']),{});assert.ok(!keys(fitOnly).some(k=>/^ct/.test(k)||k==='foodHub'));
 for(const m of [foodOnly,fitOnly])for(const s of [...m.main,...Object.values(m.hubs).flat()])assert.ok(s.rows.length);
 assert.ok(!keys(L.menu(old(),{...can,special:false})).includes('fitSpecial'));
});
test('Progress tabs: only what this person may open, one Insights tab',()=>{
 const t=m=>plain(L.tabs(m).map(x=>[x.go,x.label]));assert.deepEqual(t(['cut','history','trends','insights','reports']),[['cut','Body'],['history','Training'],['trends','Insights'],['reports','Share']]);
 assert.deepEqual(t(['history','insights']),[['history','Training'],['insights','Insights']]);assert.deepEqual(t(['cut']),[['cut','Body']]);assert.deepEqual(t([]),[]);
});
test('directions follow the layout, and stay word for word when it is off',()=>{
 const s='Add them in Workout settings › Exercises.';assert.equal(L.say(s),'Add them in More › Program › Exercises.');flags={};assert.equal(L.say(s),s);flags={tidyLayout:true};
 const h=fs.readFileSync('fitness.html','utf8');for(const m of h.matchAll(/Workout settings › (\w+(?: \w+)?)/g))assert.ok(!/undefined/.test(L.say(m[0])));
});
test('every page and panel it links to exists in the shell',()=>{
 const s=fs.readFileSync('shell.js','utf8'),f=fs.readFileSync('fitness.html','utf8'),ct=fs.readFileSync('tracker.html','utf8')+fs.readFileSync('food.js','utf8');assert.ok(s.includes('...FitLayout.HUBS')&&s.includes('FitLayout.PARTS[k]'));
 const ids=f.match(/const PANELS=\{(.*?)\};/)[1];for(const [where,part] of Object.values(L.PARTS)){if(where==='fitAdmin'){const id=ids.match(new RegExp(part+":'#([\\w-]+)'"));assert.ok(id,part);assert.ok(f.includes('id="'+id[1]+'"'),part+' '+id[1])}else assert.ok(ct.includes(part),part)}
});

test('ARCH-04 route dispatch keeps the reachable privacy, retry, refresh and Signals paths only',()=>{
 const s=fs.readFileSync('shell.js','utf8'),go=s.slice(s.indexOf('async function go(k,name){'),s.indexOf('window.FitcoShell='));
 for(const k of ['privacy','retry','refresh','signalDetail'])assert.equal([...go.matchAll(new RegExp("k==='"+k+"'",'g'))].length,1,k+' one branch');
 assert.ok(go.indexOf("if(k==='privacy')return await privacyPage();")<go.indexOf('if(!ready)return;'),'privacy available signed out');
 assert.match(go,/if\(k==='retry'\)return refreshQuiet\(true\);/);
 assert.match(go,/if\(k==='refresh'\)\{\s*if\(signedOut\(\)\)return syncCenter\(\);\s*if\(!A.token\(\)\)await A.ensure\(\);\s*await connect\(A.token\(\)\);accessChanged\(\);\s*updatePill\(\);if\(ready\)syncCenter\(\);return;/);
 assert.match(go,/if\(k==='signalDetail'\)return go\('insights'\);/);
});

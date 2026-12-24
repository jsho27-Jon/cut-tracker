const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),H=require('../progression-guide.js');
const base={method:'standard',goal:'Hypertrophy',min:10,max:20,on:false,step:1,every:2,blockStep:1,muscles:['Chest']};
test('all four existing methods appear and remain explicitly selectable',()=>{
 assert.deepEqual(H.MODELS.map(x=>x.id),['standard','scheduled','feedback','auto']);
 for(const m of H.MODELS)assert.equal(H.select(base,m.id).method,m.id);
 assert.deepEqual(base,{method:'standard',goal:'Hypertrophy',min:10,max:20,on:false,step:1,every:2,blockStep:1,muscles:['Chest']})
});
test('five default steps; optional sixth for applicable volume; standard always turns schedule off',()=>{
 assert.deepEqual(H.steps(base),['method','goal','range','volume','review']);
 assert.equal(H.steps(H.select(base,'scheduled')).length,6);
 assert.equal(H.steps({...base,method:'feedback',on:true}).length,6);
 assert.equal(H.steps({...base,method:'auto',on:false}).length,5);
 assert.equal(H.select({...base,on:true},'standard').on,false);
});
test('validate goal range and model-specific schedule inputs',()=>{
 assert.equal(H.checkDraft(base,['Chest']), '');
 assert.match(H.checkDraft({...base,min:20,max:10},['Chest']),/range/);
 for(const patch of [{step:-1},{step:1.2},{every:0},{every:5},{blockStep:NaN}])assert.match(H.checkDraft({...base,method:'scheduled',...patch},['Chest']),/whole numbers/);
 assert.match(H.checkDraft({...base,method:'scheduled',muscles:[]},['Chest']),/muscle/);
 assert.match(H.checkDraft({...base,method:'scheduled',muscles:['Invalid']},['Chest']),/muscle/);
 assert.equal(H.checkDraft({...base,method:'auto',on:false,step:NaN},['Chest']),'');
});
test('form transfer only and guard: no writes in wizard, existing Save progression remains sole persistence',()=>{
 const s=fs.readFileSync('fitness.html','utf8'),a=s.indexOf('function guideV2Current'),b=s.indexOf("function guideProgression(step",a);
 assert.ok(a>0&&b>a);const w=s.slice(a,b);
 assert.match(w,/program===PROGS.active/);assert.match(w,/owner===FitcoFlags.me/);
 assert.match(w,/if\(a==='cancel'\)\{closeModal\(\);return\}/);
 assert.match(w,/drawPreview\(readProg\(\)\)/);
 assert.doesNotMatch(w,/await putSettings\(|commitWork\(|\.setItem\(|enqueue\(/);
 assert.match(s,/if\(b.id==='p-save'\)\{const x=readProg\(\);await saveMethod\(x\)/);
 assert.match(s,/Finish your open workout before switching progression/);
 assert.match(s,/guidedProgressionV2/);
});
test('guided setup is off by default and can be paused',()=>{
 const f=(()=>{const w={};vm.runInNewContext(fs.readFileSync('features.js','utf8'),{window:w});return Object.fromEntries(w.FITCO_FEATURES.map(f=>[f.key,f]))})(),flags=fs.readFileSync('flags.js','utf8');
 assert.equal(f.guidedProgressionV2.def,false);
 assert.match(flags,/const canPause = new Set\(`[^`]*\bguidedProgressionV2\b/);
});

/* Smart Drift (REQ-20261221-39QB): the rules in the app. fitco-push runs the same cases. */
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const w={};vm.runInNewContext(fs.readFileSync('drift.js','utf8'),{window:w});const cases=JSON.parse(fs.readFileSync('tests/drift-cases.json','utf8'));
for(const c of cases)test('Smart Drift: '+c.name,()=>{const r=w.FitDrift.drift(c.day,c.rules);assert.deepEqual(JSON.parse(JSON.stringify(r&&{rules:r.rules,go:r.go,title:r.title,body:r.body})),c.want)});
test('Smart Drift never names a person’s own numbers in the code',()=>{const s=fs.readFileSync('drift.js','utf8');assert.ok(!/1[67]\d\s*lb|proteinGoal\s*=|kcalGoal\s*=/.test(s))});

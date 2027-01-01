// Glass on every screen: off means off, decoration only, and saved for offline.
const test=require('node:test'),assert=require('node:assert'),fs=require('fs'),crypto=require('crypto'),vm=require('vm');
const css=fs.readFileSync('clear-glass.css','utf8'),bare=css.replace(/\/\*[\s\S]*?\*\//g,''),js=fs.readFileSync('frost.js','utf8');
test('every rule needs all three switches, and nothing comes from outside',()=>{
  const heads=bare.replace(/@media[^{]*\{/g,'').match(/[^{}]+(?=\{)/g).map(s=>s.trim()).filter(Boolean);assert.ok(heads.length>25);
  const split=s=>{const o=[];let d=0,b='';for(const c of s){if('(['.includes(c))d++;if(')]'.includes(c))d--;if(c===','&&!d){o.push(b);b=''}else b+=c}return [...o,b]};
  for(const h of heads)for(const one of split(h))for(const k of ['data-glass','data-lg','data-clear'])assert.ok(one.trim().startsWith('html[')&&one.includes('['+k+']'),one);
  assert.doesNotMatch(bare,/url\(|@import|@font-face/);
});
test('on for everyone, needs Liquid Glass 2, can be turned off for one person, and a changed switch shows at once',()=>{
  const w={};vm.runInNewContext(fs.readFileSync('features.js','utf8'),{window:w});const f=w.FITCO_FEATURES.find(f=>f.key==='clearGlass');assert.equal(f.def,true);assert.equal(f.adminDefault,undefined);assert.ok(w.FITCO_FLAG_HELP.clearGlass);
  const flags=fs.readFileSync('flags.js','utf8'),shell=fs.readFileSync('shell.js','utf8');assert.match(flags,/clearGlass:'liquidGlass'/);assert.match(shell,/hasAttribute\('data-clear'\)!==on\('clearGlass'\)/);assert.match(shell,/toggleAttribute\('data-clear',ready&&on\('clearGlass'\)\)/);
});
test('linked after Glass 2 on all three pages, and both files are kept offline',()=>{
  for(const f of ['index.html','tracker.html','fitness.html']){const h=fs.readFileSync(f,'utf8');assert.ok(h.indexOf('clear-glass.css')>h.indexOf('liquid-glass.css'),f)}
  const files=JSON.parse(/const files=(\{[\s\S]*?\});/.exec(fs.readFileSync('sw.js','utf8'))[1]);for(const f of ['clear-glass.css','frost.js'])assert.equal(files[f],crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex'),f);
});
test('the frost only reads positions: nothing saved, sent or changed in the page',()=>{
  assert.doesNotMatch(js,/localStorage|sessionStorage|indexedDB|fetch\(|XMLHttp|postMessage|innerHTML|doc\.[a-z.]*(append|remove|setAttribute|classList)/);
});

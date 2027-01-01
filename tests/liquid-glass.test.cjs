// Liquid Glass 2: off means off, nothing is fetched from outside, and every page has the sheet offline.
const test=require('node:test'),assert=require('node:assert'),fs=require('fs'),crypto=require('crypto');
const css=fs.readFileSync('liquid-glass.css','utf8'),bare=css.replace(/\/\*[\s\S]*?\*\//g,'');
test('every rule needs both switches',()=>{
  const heads=bare.replace(/@media[^{]*\{/g,'').match(/[^{}]+(?=\{)/g).map(s=>s.trim()).filter(Boolean);
  assert.ok(heads.length>25);
  const split=s=>{const o=[];let d=0,b='';for(const c of s){if('(['.includes(c))d++;if(')]'.includes(c))d--;if(c===','&&!d){o.push(b);b=''}else b+=c}return [...o,b]};
  for(const h of heads)for(const one of split(h)){assert.match(one.trim(),/^html/);assert.ok(one.includes('[data-glass]')&&one.includes('[data-lg]'),one)}
});
test('no outside or extra files, no animation, no colour flashing',()=>{assert.doesNotMatch(bare,/url\(|@import|@font-face|@keyframes|animation|will-change/)});
test('switch defaults on for everyone, admins too, and depends on Glass',()=>{
  const row=fs.readFileSync('features.js','utf8');const window={};require('vm').runInNewContext(row,{window});const entry=window.FITCO_FEATURES.find(f=>f.key==='liquidGlass');assert.equal(entry.def,true);assert.notEqual(entry.adminDefault,false);assert.equal(window.FITCO_FEATURES.some(f=>f.key==='futureFoodPlan'),false,'retired feature must not return');
  const flags=fs.readFileSync('flags.js','utf8');assert.match(flags,/liquidGlass:'glassUI'/);
  assert.match(fs.readFileSync('shell.js','utf8'),/if\(document\.documentElement\.hasAttribute\('data-lg'\)!==on\('liquidGlass'\)\)theme\(\);/);   // a changed switch or a pause shows at once
  assert.match(fs.readFileSync('shell.js','utf8'),/toggleAttribute\('data-lg',ready&&on\('liquidGlass'\)\)/);
});
test('linked last on all three pages and saved for offline',()=>{
  for(const f of['index.html','tracker.html','fitness.html']){const h=fs.readFileSync(f,'utf8');assert.equal(h.split('liquid-glass.css').length,2);assert.ok(h.indexOf('liquid-glass.css')>h.indexOf('href="ui.css'),f)}
  assert.ok(fs.readFileSync('sw.js','utf8').includes('"liquid-glass.css": "'+crypto.createHash('sha256').update(css).digest('hex')+'"'));
});
test('settings, shell dialogs, food sheets and workout modals share coverage without changing geometry or adding nested frost',()=>{
  const added=css.slice(css.indexOf('/* 7. Settings and pop-up surfaces'));
  for(const s of ['#dialog','.fx-card','.sheet','.ovl .modal','.settings-hub section>div','#dialog #close'])assert.ok(added.includes(s),s);
  assert.match(added,/background:var\(--lg-dialog-sheen\),rgba\(var\(--lg-smoke\),var\(--lg-dialog-body\)\)!important/);
  assert.doesNotMatch(added,/\b(?:width|height|min-width|min-height|padding|margin|display|position|border-radius|transform|pointer-events)\s*:/);
  for(const rule of added.split('}').filter(x=>/backdrop-filter:/.test(x)))assert.match(rule,/#dialog\{/,'only the existing shell dialog can receive frost');
  assert.match(added,/prefers-reduced-transparency:reduce/);assert.match(added,/--lg-dialog-body:1;--lg-group-body:1/);
});

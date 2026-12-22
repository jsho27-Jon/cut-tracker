/* SEC-02: a workout day label could run hidden code, in four places. The browser test plants real code.
   This one stops a quiet return: no line that draws HTML may use a raw label. */
const assert=require('node:assert/strict'),fs=require('node:fs'),{test}=require('node:test');
const lines=fs.readFileSync('fitness.html','utf8').split('\n');
test('SEC-02: every day label drawn as HTML is escaped',()=>{
  const raw=lines.map((l,i)=>[i+1,l]).filter(([,l])=>l.includes('innerHTML')&&/\$\{[\w.[\]]*\.label\}/.test(l)).map(([n])=>n);
  assert.deepEqual(raw,[],'raw label on line '+raw);
  assert.ok(lines.filter(l=>l.includes('innerHTML')&&/esc\((d|x)\.label\)/.test(l)).length>=4);
});

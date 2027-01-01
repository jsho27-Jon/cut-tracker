/* OFF-01: a file the pages load but sw.js does not list is missing with no connection, and is never checked against its fingerprint. */
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
test('OFF-01 every script and style the pages load is kept for offline use',()=>{
 const sw=fs.readFileSync('sw.js','utf8'),kept=new Set([...sw.matchAll(/^\s+"([^"]+)": "/gm)].map(m=>m[1])),gone=new Set();
 for(const page of ['index.html','tracker.html','fitness.html'])for(const m of fs.readFileSync(page,'utf8').matchAll(/(?:src|href)="([\w./-]+\.(?:js|css|html))"/g))if(!kept.has(m[1]))gone.add(m[1]);
 assert.deepEqual([...gone],[]);
});

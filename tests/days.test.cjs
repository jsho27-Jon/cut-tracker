/* One way to write a date. */
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{test}=require('node:test');
const box={window:{}};vm.runInNewContext(fs.readFileSync('days.js','utf8'),box);const D=box.window.FitDay,y=new Date().getFullYear();
const plain=s=>s.replace(/[\u202f\u00a0]/g,' ');
test('a date this year has no year, and another year is named',()=>{
  assert.match(D(y+'-03-05'),/^[A-Z][a-z]{2}, Mar 5$/);assert.match(D((y-1)+'-12-31'),new RegExp('^[A-Z][a-z]{2}, Dec 31, '+(y-1)+'$'));
  assert.equal(D.short(y+'-03-05'),'Mar 5');assert.equal(D.short((y+1)+'-01-02'),'Jan 2, '+(y+1));
});
test('dates never slip a day, and times and full ISO times work',()=>{
  for(const d of ['01-01','03-08','06-30','11-01','12-31'])assert.ok(D.short(y+'-'+d).endsWith(' '+Number(d.slice(3))),d);
  assert.match(plain(D.time(new Date(y,2,5,9,7).getTime())),/^[A-Z][a-z]{2}, Mar 5, 9:07 AM$/);
  assert.match(plain(D.time(new Date(y,2,5,21,7).toISOString())),/Mar 5, 9:07 PM$/);
});
test('anything that is not a date comes back unchanged',()=>{for(const x of ['never','Mon, Dec 21',''])assert.equal(D(x),x);assert.equal(D(null),'')});
test('the strength sentence says which way it went',()=>{
  vm.runInNewContext(fs.readFileSync('signals.js','utf8'),Object.assign(box,{FitDay:D}));const say=(a,c)=>box.window.TrainingSignals.summary('2026-12-23',[],[],{points:[{index:a},{index:100},{index:c}]});
  assert.equal(say(100,116),'Estimated strength is up 16% over three weeks.');assert.equal(say(100,92),'Estimated strength is down 8% over three weeks.');assert.equal(say(100,100.3),'Estimated strength is about the same as three weeks ago.');
});

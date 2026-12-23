/* UX-01: the suggested starting targets. A mistake here changes how much someone eats. */
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');const {test}=require('node:test');
const c={window:{}};vm.createContext(c);vm.runInContext(fs.readFileSync('targets.js','utf8'),c);const T=c.window.FitTargets;
const person=o=>({goal:'cut',sex:'f',activity:'light',age:'34',feet:'5',inches:'6',weight:'170',target:'150',...o});
test('daily burn matches the published equation, worked out by hand',()=>{
 // Man, 34, 5 ft 9, 185 lb: 10*83.915+6.25*175.26-5*34+5 = 1769.5; x1.375 = 2433.1, shown to the nearest 10.
 assert.equal(T.suggest(person({sex:'m',weight:'185',target:'170',inches:'9'})).burn,2430);
 // Woman, 34, 5 ft 6, 170 lb: 10*77.112+6.25*167.64-5*34-161 = 1487.9; x1.375 = 2045.8.
 assert.equal(T.suggest(person()).burn,2050);
});
test('a cut takes off at most 500 calories or a fifth, and a gain adds at most 300 or a tenth',()=>{
 const cut=T.suggest(person({sex:'m',weight:'260',target:'220',feet:'6',inches:'2',activity:'very'}));assert.ok(cut.burn-cut.kcal<=520&&cut.burn-cut.kcal>=480,cut);
 const small=T.suggest(person());assert.ok(small.burn-small.kcal<=small.burn*.2+20);
 const gain=T.suggest(person({goal:'bulk',weight:'150',target:'165'}));assert.ok(gain.kcal-gain.burn<=gain.burn*.1+20&&gain.kcal>gain.burn);
});
test('blocks under 18, goal weights below the healthy range, and a cut that is not a cut',()=>{
 assert.match(T.check(person({age:'17'})),/18 and older/);assert.match(T.check(person({target:'110'})),/below the healthy range.*115 lb/);
 assert.match(T.check(person({weight:'112',target:'108'})),/already at or below the healthy range/);assert.match(T.check(person({target:'175'})),/below your current weight/);
 assert.match(T.check(person({goal:'bulk',target:'150'})),/above your current weight/);assert.equal(T.check(person()),'');assert.equal(T.check(person({goal:'maintenance',target:''})),'');
});
test('typed targets: 1,200 is the floor, under 1,500 asks first, and impossible numbers are refused',()=>{
 assert.match(T.review({kcal:'1199',protein:'100',fat:'40'},{min:1200,warn:1500}).error,/1,200/);
 assert.equal(T.review({kcal:'1300',protein:'100',fat:'40'},{min:1200,warn:1500}).low,true);assert.equal(T.review({kcal:'1800',protein:'130',fat:'55'}).low,false);
 assert.match(T.review({kcal:'1500',protein:'300',fat:'80'}).error,/more than your calories/);assert.match(T.review({kcal:'',protein:'1',fat:'1'}).error,/Enter/);
});
test('every allowed person gets a safe, consistent suggestion',()=>{
 let n=0;
 for(const sex of 'fmx')for(const activity of Object.keys(T.ACTIVITY))for(const goal of ['cut','maintenance','bulk'])
 for(let age=18;age<=90;age+=9)for(let h=56;h<=80;h+=3)for(let w=95;w<=420;w+=25){
  const p={goal,sex,activity,age,feet:Math.floor(h/12),inches:h%12,weight:w,target:goal==='cut'?w-15:goal==='bulk'?w+10:''};
  if(T.check(p))continue;n++;const s=T.suggest(p),why=JSON.stringify([p,s]);
  assert.ok(s.kcal>=1500,why);assert.equal(s.kcal,4*s.protein+4*s.carbs+9*s.fat,why);
  assert.ok(s.protein>=60&&s.protein<=220&&s.fat*9>=s.kcal*.2&&s.fat*9<=s.kcal*.45&&s.carbs>=50,why);
  if(goal==='cut'&&s.burn>1900)assert.ok(s.kcal<s.burn,why);if(goal==='cut')assert.ok(s.burn-s.kcal<=525,why);
  assert.equal(T.review({kcal:s.kcal,protein:s.protein,fat:s.fat}).error,'',why);
 }
 assert.ok(n>5000,n);
});
test('no email address decides anything in the app, and the server says who is an admin',()=>{
 const owner=/jsho27@|jshort@/i;
 for(const f of fs.readdirSync('.').filter(f=>/\.(js|html|css|md|json|webmanifest)$/.test(f)))assert.ok(!owner.test(fs.readFileSync(f,'utf8')),f+' contains a personal email');
 const flags=fs.readFileSync('flags.js','utf8');assert.match(flags,/const isAdmin = \(\) => me\(\)\?\.admin === true;/);
 for(const f of ['flags.js','shell.js','tracker.html','fitness.html','guard.js','signals.js'])assert.doesNotMatch(fs.readFileSync(f,'utf8'),/email\s*[!=]==?\s*'[^']+@/,f);
});

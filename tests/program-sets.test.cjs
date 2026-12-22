/* PRG-01: exercises set to 1 or 2 sets turned into 3 after syncing. */
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{test}=require('node:test');
const src=fs.readFileSync('fitness.html','utf8'),cut=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b));
const c=vm.createContext({newId:()=>'new'});
vm.runInContext(cut('const yes=v=>','function rowsFor(')+cut('const body=rows=>','function parseTg('),c);
const read=sets=>c.parseProg([['head'],['d1','Day 1','Upper',60,'x','Row','Back','Back','','',sets,8,12,0,5,'No','','','p1']]).p1[0].ex[0].sets;
test('PRG-01: 1 and 2 sets survive a trip through the Sheet',()=>{assert.equal(read(1),1);assert.equal(read(2),2)});
test('PRG-01: existing programs are unchanged',()=>{for(const n of [3,4,5,10])assert.equal(read(n),n);assert.equal(read(''),3)});
test('PRG-01: bad values stay between 1 and 10',()=>{assert.equal(read(0),1);assert.equal(read(-4),1);assert.equal(read(99),10);assert.equal(read('abc'),3)});
test('PRG-01: the exercise editor accepts 1 to 10 sets',()=>{assert.ok(!src.includes('e.sets<3'));assert.ok(src.includes('e.sets<1||e.sets>10'))});

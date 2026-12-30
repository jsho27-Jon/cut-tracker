const {test}=require('node:test'),assert=require('node:assert/strict');
const {over,model,met}=require('../macro-rings.js');
const day=(targets,totals)=>({targets,totals});
test('MR-04/05/05b shared rounded over rule, minimum and range',()=>{
 for(const key of ['protein','carbs','fat']){
  const max=key==='protein'?130:undefined,n=key==='protein'?120:130;
  for(const [value,red] of [[119,false],[120,false],[130,false],[130.4,false],[131,true]])assert.equal(over(key,value,n,max),red);
 }
 for(const v of [149,150,151,300]){
  const [r]=model(day({proteinMin:150},{protein:v}));assert.equal(r.red,false);assert.equal(r.fill,Math.min(1,v/150));
 }
 for(const [v,fill,red] of [[119,119/120,false],[120,1,false],[130,1,false],[131,1,true]]){
  const [r]=model(day({proteinMin:120,proteinMax:130},{protein:v}));assert.equal(r.fill,fill);assert.equal(r.red,red)
 }
});
test('MR-06/07/11 ring caps, missing targets, effective day targets and no writes',()=>{
 const d=day({proteinMin:100,proteinMax:130,carbs:200,fat:50},{protein:120,carbs:500,fat:50}),before=JSON.stringify(d);
 const r=model(d);assert.equal(r[1].lap,1);assert.equal(r[2].red,false);assert.equal(r[0].red,false);assert.equal(JSON.stringify(d),before);
 assert.deepEqual(model(day({kcal:2000,proteinMin:0,carbs:0},{protein:60})),[]);
 assert.deepEqual(model(day({fat:50},{fat:10})).map(x=>x.key),['fat']);
 assert.equal(met(model(day({proteinMin:100,carbs:200,fat:50},{protein:120,carbs:200,fat:50}))),true);
 assert.equal(met(r),false);
});

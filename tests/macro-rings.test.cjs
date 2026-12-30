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

// Geometry only: inspect the same worker meshes and shader transform used by the
// visual layer, without needing a GPU. MR-15 still checks rendered pixels.
test('MR-16 tilted tubes leave visual separation and stay within the 164px slot',()=>{
 const fs=require('node:fs'),vm=require('node:vm'),w={onmessage:null};vm.createContext(w);
 vm.runInContext(fs.readFileSync('lift-gl.js','utf8')+'\n;globalThis.geometry={RADIUS,WIDE,TIP,tube,ball,spin};',w);
 const {RADIUS,WIDE,TIP,tube,ball,spin}=w.geometry;
 assert.ok(RADIUS[0]-RADIUS[1]-WIDE>=4 && RADIUS[1]-RADIUS[2]-WIDE>=4,'tube spacing');
 const envelopes=[],col=[1,1,1],project=(m,j,rot)=>{
  const x=m[j],y=m[j+1],z=m[j+2],px=rot[0]*x+rot[3]*y+rot[6]*z,py=rot[1]*x+rot[4]*y+rot[7]*z,pz=rot[2]*x+rot[5]*y+rot[8]*z,den=1-pz/900;
  return [px/den,py/den];
 };
 for(let i=0;i<3;i++){
  const solid=tube(i,WIDE,WIDE,0,col,.62),ghost=tube(i,WIDE*.8,7,-2.5,col,.3),lap=tube(i,WIDE*.74,WIDE*.9,6.4,col,.62),bins=Array.from({length:72},()=>[Infinity,-Infinity]),rot=spin([-.30,.10,0]);
  for(let j=0;j<solid.length;j+=11){
   const [x,y]=project(solid,j,rot),r=Math.hypot(x,y),k=Math.floor((Math.atan2(y,x)+Math.PI)/(2*Math.PI)*bins.length)%bins.length;
   bins[k][0]=Math.min(bins[k][0],r);bins[k][1]=Math.max(bins[k][1],r);
  }
  envelopes.push(bins);
  // All filled/empty/over-target tubes and rounded endpoints at a full
  // sweep's worth of angles; require room for antialiasing at the edge.
  for(let k=0;k<12;k++){
   const caps=[];for(const p of [0,k/12]){ball(caps,i,WIDE,WIDE,0,p,col,.62);ball(caps,i,WIDE*.74,WIDE*.9,6.4,p,col,.62)}
   const spinAt=spin([-.30,.10,k*Math.PI/6]);
   for(const mesh of [solid,ghost,lap,caps])for(let j=0;j<mesh.length;j+=11){
    const [x,y]=project(mesh,j,spinAt),r=Math.hypot(x,y);
    assert.ok(r<79,'geometry must not clip');if(i===2)assert.ok(r>28,'clear center for logged calories');
   }
  }
 }
 for(let i=0;i<2;i++){
  const g=envelopes[i].map((a,k)=>a[0]-envelopes[i+1][k][1]);
  assert.ok(g.every(Number.isFinite));assert.ok(g.reduce((a,b)=>a+b,0)/g.length>3,'visible projected gap');
  assert.ok(g.filter(x=>x>0).length>=66,'little projected overlap');
 }
 assert.ok(Math.abs(TIP[0][0]-TIP[2][0])>.33 && Math.abs(TIP[1][1]-TIP[2][1])>.45,'distinct individual angles');
});

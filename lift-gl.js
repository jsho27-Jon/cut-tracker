/* Private, short-lived original FitCo 3D equipment stage; no data or persistent state. */
'use strict';
let gl,U,S,count=0;
const {PI,sin,cos,exp,min,max,hypot,abs}=Math;
const now=()=>performance.timeOrigin+performance.now();
const hex=h=>[1,3,5].map(i=>(parseInt(h.slice(i,i+2),16)/255)**2.2);
const NAVY=hex('#06233C'),LIME=hex('#C4CE69'),CREAM=hex('#F6F1E2'),WHITE=[1,1,1],STEEL=hex('#C9D3DC'),DEEP=hex('#24506F');
// ---- shapes: every corner is x,y,z, normal, colour, gloss, metal (11 numbers) ----
const tri=(o,a,b,c)=>o.push(...a,...b,...c);
function normalise(v){const l=hypot(...v)||1;return v.map(n=>n/l)}
/* Turn an outline [radius, along, colour, gloss, metal] round an axis (0 = x, 1 = y). */
function turn(line,axis=0,seg=44,at=[0,0,0]){
 const o=[],n=[];
 for(let i=1;i<line.length;i++){const a=line[i-1],b=line[i];n.push(normalise([b[1]-a[1],-(b[0]-a[0])]))}
 const soft=(i,j)=>n[j]&&n[i][0]*n[j][0]+n[i][1]*n[j][1]>.72?normalise([n[i][0]+n[j][0],n[i][1]+n[j][1]]):n[i];
 for(let i=1;i<line.length;i++){
  const a=line[i-1],b=line[i],na=soft(i-1,i-2),nb=soft(i-1,i),[,,c,g=.4,m=0]=b;
  const v=(p,q,k)=>{const t=k*2*PI/seg,s=sin(t),d=cos(t);return axis?[p[0]*d+at[0],p[1]+at[1],-p[0]*s+at[2],q[0]*d,q[1],-q[0]*s,...c,g,m]:[p[1]+at[0],p[0]*d+at[1],p[0]*s+at[2],q[1],q[0]*d,q[0]*s,...c,g,m]};
  for(let k=0;k<seg;k++){const A=v(a,na,k),B=v(b,nb,k),C=v(b,nb,k+1),D=v(a,na,k+1);tri(o,A,C,B);tri(o,A,D,C)}
 }
 return o;
}
const arc=(x,y,r,a,b,n=8)=>Array.from({length:n+1},(_,i)=>{const t=(a+(b-a)*i/n)*PI/180;return [x+r*cos(t),y+r*sin(t)]});
const area=p=>p.reduce((s,a,i)=>{const b=p[(i+1)%p.length];return s+a[0]*b[1]-b[0]*a[1]},0);
function inset(p,d){return p.map((b,i)=>{
 const a=p[(i+p.length-1)%p.length],c=p[(i+1)%p.length],u=normalise([b[0]-a[0],b[1]-a[1]]),v=normalise([c[0]-b[0],c[1]-b[1]]),n=[-u[1]-v[1],u[0]+v[0]],k=d/max(.3,(n[0]*n[0]+n[1]*n[1])/2);
 return [b[0]+n[0]*k,b[1]+n[1]*k]})}
function cut(p){ // split a flat outline into triangles
 const id=p.map((_,i)=>i),out=[],cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);let guard=9999;
 while(id.length>3&&guard--)for(let i=0;i<id.length;i++){
  const [a,b,c]=[id[(i+id.length-1)%id.length],id[i],id[(i+1)%id.length]],A=p[a],B=p[b],C=p[c];
  if(cross(A,B,C)<=1e-6){if(abs(cross(A,B,C))<=1e-6){id.splice(i,1);break}continue}
  if(id.some(j=>j!==a&&j!==b&&j!==c&&cross(A,B,p[j])>=0&&cross(B,C,p[j])>=0&&cross(C,A,p[j])>=0))continue;
  out.push([a,b,c]);id.splice(i,1);break;
 }
 out.push(id);return out;
}
/* A flat outline given thickness, with a small slanted edge that catches the light. */
function raise(p,z0,z1,edge,c,side,g=.45){
 if(area(p)<0)p=p.slice().reverse();
 const o=[],q=inset(p,edge),V=(a,z,n,k)=>[a[0],a[1],z,...n,...k,g,0];
 for(const t of cut(q))tri(o,...t.map(i=>V(q[i],z1,[0,0,1],c)));
 p.forEach((a,i)=>{const j=(i+1)%p.length,b=p[j],d=normalise([b[0]-a[0],b[1]-a[1]]),n=[d[1],-d[0],0],s=normalise([n[0],n[1],1]);
  tri(o,V(a,z0,n,side),V(b,z0,n,side),V(b,z1-edge,n,side));tri(o,V(a,z0,n,side),V(b,z1-edge,n,side),V(a,z1-edge,n,side));
  tri(o,V(a,z1-edge,s,c),V(b,z1-edge,s,c),V(q[j],z1,s,c));tri(o,V(a,z1-edge,s,c),V(q[j],z1,s,c),V(q[i],z1,s,c))});
 return o;
}
// ---- the FitCo mark, measured from our own icon (512 square) ----
const m=pts=>pts.map(([x,y])=>[x-256,256-y]);
const tile=(()=>{const r=118,k=256;return [...arc(k-r,k-r,r,0,90,12),...arc(r-k,k-r,r,90,180,12),...arc(r-k,r-k,r,180,270,12),...arc(k-r,r-k,r,270,360,12)]})();
const C=m([...arc(134,139,72,180,270),...arc(401,115,48,270,360),[449,135],...arc(165,167,32,270,180,6),...arc(165,340,32,180,90,6),[450,372],...arc(402,396,48,0,90),...arc(134,372,72,90,180)]);
const T=m([[153,155],[450,155],[397,211],[283,211],[283,357],[218,357],[218,211],[153,211]]),F=m([[300,242],[451,242],[406,296],[352,296],[352,357],[300,357]]);
const VS=`attribute vec3 p,n,c;attribute vec2 g;uniform mat3 R;uniform vec3 O;uniform float K;uniform vec2 V;varying vec3 N,C,P;varying vec2 G;
void main(){vec3 q=R*p*K+O;float w=1.-q.z/900.;gl_Position=vec4(q.xy*2./V,-q.z/1600.,w);N=R*n;C=c;G=g;P=q;}`;
const FS=`precision highp float;varying vec3 N,C,P;varying vec2 G;uniform float A,L,W,B;uniform vec3 H;
float box(vec2 d,vec2 c,vec2 s,float e){vec2 q=smoothstep(s+e,s-e,abs(d-c));return q.x*q.y;}
vec3 room(vec3 r,float e){float up=r.y*.5+.5;vec3 c=mix(vec3(.02,.05,.085),vec3(.30,.38,.46),up*up);
 c+=vec3(1.,.97,.9)*2.6*box(r.xy,vec2(-.42,.55),vec2(.26,.20),e)*step(-.2,r.z);c+=vec3(.86,.94,1.)*1.1*box(r.xy,vec2(.72,.12),vec2(.09,.5),e);
 c+=vec3(.77,.81,.41)*.7*box(r.xy,vec2(-.1,-.8),vec2(.6,.14),e);c+=vec3(1.)*1.7*smoothstep(.16,0.,abs(r.x+r.y*.35-W))*step(0.,r.z);return c;}
void main(){vec3 n=normalize(N),v=normalize(vec3(-P.xy,900.-P.z)),r=reflect(-v,n);float f=pow(1.-max(dot(n,v),0.),4.),e=.62-G.x*.62;
 float key=max(dot(n,normalize(vec3(-.45,.75,.62))),0.),fill=max(dot(n,normalize(vec3(.8,-.1,.5))),0.);
 vec3 d=C*(key*1.10+fill*.30+.235+.16*n.y),s=room(r,e+.05);
 vec3 lit=mix(d+s*(.018+.5*f)*(.4+G.x),s*C*1.25+C*.05,G.y);lit+=vec3(.77,.81,.41)*f*.16;
 lit=mix(lit,H,B);lit=lit/(1.+max(lit-.96,0.)*.8);
 gl_FragColor=vec4(pow(max(mix(C,lit,L),0.),vec3(1./2.2)),1.)*A;}`;
const glide=u=>{u=min(1,max(0,u));return u*u*u*(u*(u*6-15)+10)},soft=u=>{u=min(1,max(0,u));return 1-(1-u)**3};
function spin([x,y,z]){const a=cos(x),b=sin(x),c=cos(y),d=sin(y),e=cos(z),f=sin(z);
 return [e*c,f*c,-d, e*d*b-f*a,f*d*b+e*a,c*b, e*d*a+f*b,f*d*a-e*b,c*a]}

const metal=hex('#aebcc9'),black=hex('#1b2936'),dark=hex('#244664');
function cyl(r,x0,x1,c=metal,at=[0,0,0],axis=0){
 return turn([[0,x0,c,.6,1],[r*.92,x0,c,.7,1],[r,x0+1,c,.55,1],[r,x1-1,c,.55,1],[r*.92,x1,c,.7,1],[0,x1,c,.6,1]],axis,40,at);
}
function cube(x,y,z,w,h,d,c){const p=[[x-w/2,y-h/2],[x+w/2,y-h/2],[x+w/2,y+h/2],[x-w/2,y+h/2]];return raise(p,z-d/2,z+d/2,Math.min(1,w/5,h/5,d/5),c,c.map(v=>v*.5))}
// Small raised numerals are part of the same mesh, not a guessed machine scale.
function digits(value,x,y,z,size,axis=0){
 const text=String(Math.abs(value)),out=[],segments=['abcdef','bc','abdeg','abcdg','bcfg','acdfg','acdefg','abc','abcdefg','abcdfg'];
 const boxes={a:[0,5,5,1],b:[3,2.5,1,5],c:[3,-2.5,1,5],d:[0,-5,5,1],e:[-3,-2.5,1,5],f:[-3,2.5,1,5],g:[0,0,5,1]};
 [...text].forEach((n,i)=>{const shift=(i-(text.length-1)/2)*8*size;const draw=([u,v,w,h])=>out.push(...(axis?cube(x,y+v*size,z+shift+u*size,1,h*size,w*size,WHITE):cube(x+shift+u*size,y+v*size,z,w*size,h*size,1,WHITE)));if(n==='.')draw([0,-5,1,1]);else for(const k of segments[+n]||'')draw(boxes[k])});return out;
}
function gear(d){
 const a=[],put=x=>a.push(...x);
 if(d.kind==='logo'){put(raise(tile,-64,0,9,NAVY,DEEP,.55));put(raise(C,0,24,4,WHITE,STEEL,.5));put(raise(T,0,38,4,LIME,DEEP,.5));put(raise(F,0,38,4,LIME,DEEP,.5));return {a,k:.30}}
 if(d.kind==='stack'||d.kind==='cable'){
  for(const x of [-54,54])put(cyl(3,-63,68,metal,[x,0,0],1));
  for(let i=0;i<8;i++)put(cube(0,-54+i*13,0,92,10,34,i===4?LIME:black));
  put(digits(d.weight,0,-2,18,0.65));put(cube(54,-2,18,5,5,8,LIME));put(cyl(2,0,65,metal,[0,10,0],1));
  if(d.kind==='cable'){put(cyl(10,-8,8,metal,[0,68,0]));put(cube(0,80,0,32,4,5,metal))}
  return {a,k:1.6}
 }
 if(d.kind==='dumbbell'){
  put(cyl(5,-26,26));for(const side of [-1,1])put(cyl(24,side<0?-54:27,side<0?-27:54,dark));
  put(digits(d.weight,55,0,0,1,1));put(digits(d.weight,-55,0,0,1,1));return {a,k:2.2}
 }
 const len=d.kind==='curlbar'?103:126;
 if(d.kind==='plates'){put(cube(0,-30,0,170,8,14,metal));for(const x of [-64,64])put(cube(x,-12,0,8,36,10,metal))}else if(d.kind==='curlbar'){put(cyl(4,-len,-20));put(cyl(4,20,len));put(cube(0,-8,0,40,8,8,metal));for(const x of [-20,20])put(cube(x,-4,0,8,12,8,metal))}else put(cyl(4,-len,len));
 for(const side of [-1,1]){
  let off=64;
  for(const p of d.plates){const thick=4+Math.sqrt(p),r=13+4*Math.sqrt(p),x0=side>0?off:-off-thick,x1=side>0?off+thick:-off;put(cyl(r,x0,x1,p===45?dark:p===35?STEEL:p===25?LIME:black));off+=thick+1}
 }
 return {a,k:1};
}
function start(d){
 S=d;gl=d.canvas.getContext('webgl',{alpha:true,antialias:true,powerPreference:'low-power'});if(!gl)throw Error('webgl');
 d.canvas.addEventListener?.('webglcontextlost',()=>postMessage('failed'));
 const ratio=Math.min(d.dpr,2,Math.sqrt(600000/(d.width*d.height)));
 d.canvas.width=Math.round(d.width*ratio);d.canvas.height=Math.round(d.height*ratio);gl.viewport(0,0,d.canvas.width,d.canvas.height);
 const pr=gl.createProgram();
 for(const [k,t] of [[gl.VERTEX_SHADER,VS],[gl.FRAGMENT_SHADER,FS]]){const s=gl.createShader(k);gl.shaderSource(s,t);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error('shader');gl.attachShader(pr,s)}
 ['p','n','c','g'].forEach((n,i)=>gl.bindAttribLocation(pr,i,n));gl.linkProgram(pr);if(!gl.getProgramParameter(pr,gl.LINK_STATUS))throw Error('link');
 gl.useProgram(pr);U=Object.fromEntries([...'ROKVALWBH'].map(n=>[n,gl.getUniformLocation(pr,n)]));
 const mesh=d.mode==='rings'?{a:[],k:1}:gear(d);S.scale=mesh.k*Math.min(d.width/350,d.height/250);count=mesh.a.length/11;
 gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(mesh.a),gl.STATIC_DRAW);
 [[3,0],[3,3],[3,6],[2,9]].forEach(([n,o],i)=>{gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,n,gl.FLOAT,false,44,o*4)});
 gl.enable(gl.DEPTH_TEST);gl.clearColor(0,0,0,0);
}
function draw(t){
 if(gl.isContextLost())throw Error('lost');
 const u=S.still?1:glide(t/1300);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
 gl.uniform2f(U.V,S.width,S.height);gl.uniform3f(U.H,...NAVY);gl.uniformMatrix3fv(U.R,false,spin([.15,.40+.75*(1-u),-.13]));gl.uniform3f(U.O,0,(1-u)*85,0);gl.uniform1f(U.K,S.scale);gl.uniform1f(U.A,1);gl.uniform1f(U.L,1);gl.uniform1f(U.W,2*u-1);gl.uniform1f(U.B,0);gl.drawArrays(gl.TRIANGLES,0,count);
}
/* Macro rings: round, glossy tubes with a ball on each end, each ring tipped its own way. The lap over target rides on top.
   Whole tubes are built once, in order round the circle, so a frame only chooses how many pieces to draw. */
const ringColors={light:['#7C8A1C','#D06A12','#2C7BBE','#C62828','#B9C6D2','#EF6A60'],dark:['#C4CE69','#FFAC64','#6FB9F2','#FF4438','#1C4A70','#FF8A7C']};
const PIECES=144,SIDES=12,PIECE=SIDES*6,RADIUS=[70.5,56.5,42.5],WIDE=9.8,TIP=[[.25,.18],[.02,-.25],[-.13,.25]];
let ringFrame=null,ringSerial=0,ringMesh=null;
const tipped=(i,[x,y,z])=>{const [a,b]=TIP[i],y1=y*cos(a)-z*sin(a),z1=y*sin(a)+z*cos(a);return [x*cos(b)+z1*sin(b),y1,-x*sin(b)+z1*cos(b)]};
function tube(i,w,d,z,c,g){
 const out=new Float32Array(PIECES*PIECE*11),r=RADIUS[i],a=w/2,b=d/2;let o=0;
 const at=(j,k)=>{const p=PI/2-j*2*PI/PIECES,q=k*2*PI/SIDES,x=cos(q),y=sin(q),n=normalise([x/a,y/b]);return [...tipped(i,[cos(p)*(r+a*x),sin(p)*(r+a*x),z+b*y]),...tipped(i,[cos(p)*n[0],sin(p)*n[0],n[1]]),...c,g,0]};
 for(let j=0;j<PIECES;j++){
  const A=[],B=[];for(let k=0;k<=SIDES;k++){A.push(at(j,k));B.push(at(j+1,k))}
  for(let k=0;k<SIDES;k++)for(const v of [A[k],A[k+1],B[k+1],A[k],B[k+1],B[k]]){out.set(v,o);o+=11}
 }
 return out;
}
function ball(out,i,w,d,z,part,c,g){
 const p=PI/2-part*2*PI,r=RADIUS[i],a=w/2,b=d/2,at=[cos(p)*r,sin(p)*r,z],M=8,K=14;
 const v=(m,k)=>{const h=PI*(m/M-.5),q=k*2*PI/K,x=cos(h)*cos(q),y=cos(h)*sin(q),s=sin(h);return [...tipped(i,[at[0]+a*x,at[1]+a*y,at[2]+b*s]),...tipped(i,normalise([x/a,y/a,s/b])),...c,g,0]};
 for(let m=0;m<M;m++)for(let k=0;k<K;k++){tri(out,v(m,k),v(m,k+1),v(m+1,k+1));tri(out,v(m,k),v(m+1,k+1),v(m+1,k))}
}
function attributes(buffer){gl.bindBuffer(gl.ARRAY_BUFFER,buffer);[[3,0],[3,3],[3,6],[2,9]].forEach(([n,o],i)=>gl.vertexAttribPointer(i,n,gl.FLOAT,false,44,o*4))}
function renderRings(d){
 const serial=++ringSerial,t0=now(),palette=ringColors[d.light?'light':'dark'].map(hex),key=JSON.stringify([d.light,d.rings.map(x=>[x.index,x.red])]);
 if(ringFrame!=null)cancelAnimationFrame(ringFrame);
 if(ringMesh?.key!==key||ringMesh.gl!==gl){
  if(ringMesh?.gl===gl)gl.deleteBuffer(ringMesh.solid);else ringMesh={ends:gl.createBuffer()};
  const all=d.rings.flatMap(x=>[tube(x.index,WIDE*.8,7,-2.5,palette[4],.3),tube(x.index,WIDE,WIDE,0,palette[x.red?3:x.index],.62),...x.red?[tube(x.index,WIDE*.74,WIDE*.9,6.4,palette[5],.62)]:[]]);
  ringMesh={key,gl,solid:gl.createBuffer(),ends:ringMesh.ends};gl.bindBuffer(gl.ARRAY_BUFFER,ringMesh.solid);
  const size=all[0].length,mesh=new Float32Array(size*all.length);all.forEach((a,i)=>mesh.set(a,i*size));gl.bufferData(gl.ARRAY_BUFFER,mesh,gl.STATIC_DRAW);
 }
 const frame=()=>{
  if(serial!==ringSerial)return;
  try{
   if(gl.isContextLost())throw Error('lost');
   const t=now()-t0,u=d.still?1:glide(t/680),ends=[],pieces=v=>v<=0?0:min(PIECES,max(1,Math.round(v*PIECES)));let first=0;
   gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
   gl.uniform2f(U.V,S.width,S.height);gl.uniform3f(U.H,...NAVY);gl.uniformMatrix3fv(U.R,false,spin([-.30,.10,d.celebrate&&!d.still?2*PI*u:0]));
   gl.uniform3f(U.O,0,0,0);gl.uniform1f(U.K,1);gl.uniform1f(U.A,1);gl.uniform1f(U.L,1);gl.uniform1f(U.W,d.celebrate&&!d.still?3*u-1.5:-3);gl.uniform1f(U.B,0);
   attributes(ringMesh.solid);const some=(n)=>{if(n)gl.drawArrays(gl.TRIANGLES,first,n*PIECE);first+=PIECES*PIECE};
   for(const x of d.rings){
    const old=d.from.find(y=>y.index===x.index)||x,fill=pieces(old.fill+(x.fill-old.fill)*u),lap=x.red?pieces(old.lap+(x.lap-old.lap)*u):0,c=palette[x.red?3:x.index];
    some(PIECES);some(fill);if(fill&&fill<PIECES)for(const p of [0,fill/PIECES])ball(ends,x.index,WIDE,WIDE,0,p,c,.62);
    if(x.red){some(lap);if(lap&&lap<PIECES)for(const p of [0,lap/PIECES])ball(ends,x.index,WIDE*.74,WIDE*.9,6.4,p,palette[5],.62)}
   }
   if(ends.length){attributes(ringMesh.ends);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(ends),gl.DYNAMIC_DRAW);gl.drawArrays(gl.TRIANGLES,0,ends.length/11)}
   if(u<1)ringFrame=requestAnimationFrame(frame);else ringFrame=null;
  }catch(_){postMessage('failed')}
 };
 frame();
}
onmessage=({data:d})=>{try{if(d.mode==='rings'||S?.mode==='rings'){if(d.canvas)start(d);renderRings(d);postMessage('ready');return}start(d);const frame=()=>{try{const t=now()-S.at;draw(t);if(t<1300&&!S.still)requestAnimationFrame(frame)}catch(_){postMessage('failed')}};frame();postMessage('ready')}catch(_){postMessage('failed')}};

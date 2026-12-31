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

// ---- New PR gear. Everything from here to start() is for the celebration only; the rings never use it ----
const INK=hex('#0D2C48'),ORANGE=hex('#FFAC64'),BLUE=hex('#6FB9F2'),shade=(c,k)=>c.map(v=>v*k);
const PLATE={45:[88,15,LIME,DEEP],35:[75,14,DEEP,CREAM],25:[63,12,CREAM,LIME],10:[52,9.5,ORANGE,INK],5:[44,8,STEEL,DEEP],2.5:[37,7,BLUE,INK]};   // radius, width, face, band
const END=1300,LAND=1000;   // the moment is still over at 1.3 s; the weight lands at 1 s
const mul=(a,b)=>[0,1,2].flatMap(c=>[0,1,2].map(r=>a[r]*b[c*3]+a[r+3]*b[c*3+1]+a[r+6]*b[c*3+2])),app=(a,v)=>[0,1,2].map(r=>a[r]*v[0]+a[r+3]*v[1]+a[r+6]*v[2]);
const RX=a=>[1,0,0,0,cos(a),sin(a),0,-sin(a),cos(a)],RY=a=>[cos(a),0,-sin(a),0,1,0,sin(a),0,cos(a)],ID=RX(0);
const step=(t,a,d)=>min(1,max(0,(t-a)/d)),land=u=>1+2.5*(u-1)**3+1.5*(u-1)**2;   // land: goes a little past, then settles
const both=line=>[...turn(line,0,40),...turn(line.map((p,i)=>[p[0],-p[1],...line[min(i+1,line.length-1)].slice(2)]).reverse(),0,40)];
const rod=(r,a,b,c=STEEL,axis=0)=>turn([[0,a,c,.8,1],[r-.8,a,c,.8,1],[r,a+.8,c,.8,1],[r,b-.8,c,.8,1],[r-.8,b,c,.8,1],[0,b,c,.8,1]],axis,24);
const box=(w,h,d,c,side,g=.4,r=5)=>{const x=w/2-r,y=h/2-r;return raise([...arc(x,y,r,0,90,4),...arc(-x,y,r,90,180,4),...arc(-x,-y,r,180,270,4),...arc(x,-y,r,270,360,4)],-d/2,d/2,2.5,c,side,g)};
function plate([r,w,c,b]){
 const h=w/2,g=.5,q=shade(c,.72),half=[[0,h,STEEL,.7,1],[13,h,STEEL,.75,1],[14,h+1,STEEL,.75,1],[17,h+1,STEEL,.75,1],[18,h-1.5,q,g],[r*.52,h-1.5,q,g],[r*.56,h,b,g],[r*.62,h,b,g],[r*.66,h-1.2,c,g],[r*.90,h-1.2,c,g],[r*.94,h,c,g],[r-1.6,h,c,g],[r,h-1.6,c,g]];
 return turn([...half.map((p,i)=>[p[0],-p[1],...half[i].slice(2)]),...half.map((p,i)=>[p[0],p[1],...half[min(i+1,half.length-1)].slice(2)]).reverse()],0,44);
}
function bend(points,r,c){   // a round bar that follows a path
 const path=[],o=[],N=14;for(let i=0;i<points.length-1;i++){const p=[points[max(0,i-1)],points[i],points[i+1],points[min(points.length-1,i+2)]];for(let k=0;k<7;k++){const t=k/7;path.push([0,1].map(d=>.5*(2*p[1][d]+(p[2][d]-p[0][d])*t+(2*p[0][d]-5*p[1][d]+4*p[2][d]-p[3][d])*t*t+(3*p[1][d]-p[0][d]-3*p[2][d]+p[3][d])*t*t*t)))}}
 path.push(points.at(-1));
 const at=(i,k)=>{const a=path[max(0,i-1)],b=path[min(path.length-1,i+1)],t=normalise([b[0]-a[0],b[1]-a[1]]),q=k*2*PI/N,u=cos(q),v=sin(q);return [path[i][0]-t[1]*u*r,path[i][1]+t[0]*u*r,v*r,-t[1]*u,t[0]*u,v,...c,.8,1]};
 for(let i=1;i<path.length;i++)for(let k=0;k<N;k++){const A=at(i-1,k),B=at(i-1,k+1),C=at(i,k+1),D=at(i,k);tri(o,A,C,B);tri(o,A,D,C)}
 return o;
}
/* Our own numerals, drawn as thick lines, so no font is loaded and they look the same on every phone. */
const NUM={0:'M1 3a2 2 0 0 1 4 0v4a2 2 0 0 1-4 0z',1:'M.9 2.9L3 1.2V10',2:'M1 3.5V3a2 2 0 0 1 4 0C5 5 1.7 6.4 1.4 9H6',3:'M1 3.3V3a2 2 0 0 1 4 0C5 4.2 4.2 4.9 2.6 4.9C4.2 4.9 5 5.7 5 7a2 2 0 0 1-4 0V6.7',4:'M3.2 .3L1.1 7.2H6.2M4.5 4.4V10',5:'M5.7 1H1.7L1.4 5C2.2 4.2 5 3.9 5 6.6V7a2 2 0 0 1-4 0V6.6',6:'M5 3.2V3a2 2 0 0 0-4 0v4a2 2 0 0 0 4 0V6.4a2 2 0 0 0-4 0',7:'M.6 1H4.8C3.5 4 2.8 6.6 2.7 10',8:'M3 4.8a1.8 1.9 0 1 1 .01 0a2 2.1 0 1 1-.01 0z',9:'M1 6.8V7a2 2 0 0 0 4 0V3a2 2 0 0 0-4 0v.6a2 2 0 0 0 4 0','.':'M0 9H2'},WIDE_NUM={1:5.4,'.':3.2};
function label(text,color,twice){   // twice: near the top and the bottom edge, as on a real plate
 const c=new OffscreenCanvas(256,256),x=c.getContext('2d'),wide=[...text].reduce((a,n)=>a+(WIDE_NUM[n]||7),0)-1,k=twice?3.8:min(24,236/wide),t=gl.createTexture();t.high=k*10/128;
 x.strokeStyle=color;x.lineWidth=2;
 for(const y of twice?[.108,.892]:[.5]){x.setTransform(k,0,0,k,128-wide*k/2,256*y-5*k);for(const n of text){x.stroke(new Path2D(NUM[n]));x.translate(WIDE_NUM[n]||7,0)}}
 gl.bindTexture(gl.TEXTURE_2D,t);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,c);gl.generateMipmap(gl.TEXTURE_2D);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);return t;
}
const BEND=[[-168,0],[-128,0],[-92,24],[-52,-14],[-22,0],[22,0],[52,-14],[92,24],[128,0],[168,0]];
/* Each kind gives its shapes once, and where every piece is at any moment: {m: shape, p: place, r: turn, a: how solid}. */
const KINDS={
 bar(d,add,text){
  const post=d.kind==='plates',curl=d.kind==='curlbar',S=curl?168:post?0:178,side=d.plates.map(p=>PLATE[p]),wide=side.reduce((a,p)=>a+p[1]+2,0),out=max(post?58:86,wide+(post?34:46)),n=side.length;
  d.plates.forEach((p,i)=>{if(d.plates.indexOf(p)===i)add('p'+p,plate(PLATE[p]))});
  if(post){add('bar',[...rod(10,-14,out),...rod(17,-10,0)]);add('beam',box(52,236,34,shade(DEEP,.8),INK))}
  else{add('bar',[...curl?bend(BEND,6.5,shade(STEEL,.85)):rod(6.5,-S,S,shade(STEEL,.85)),...[-1,1].flatMap(e=>{const x=(a,b)=>e>0?[a,b]:[-b,-a];return [...rod(10,...x(S,S+out)),...rod(15,...x(S-11,S))]})]);
   add('clip',[...turn([[0,-7,INK,.6,0],[18,-7,INK,.6,0],[20,-5,INK,.6,0],[20,5,INK,.6,0],[18,7,INK,.6,0],[0,7,INK,.6,0]],0,32),...turn([[0,-3,LIME,.5,0],[20.6,-3,LIME,.5,0],[20.6,3,LIME,.5,0],[0,3,LIME,.5,0]],0,32)])}
  const last=d.plates.at(-1),face=n&&text(String(last),last===35?'#F6F1E2':'#06233C',true),gap=n>1?min(190,480/(n-1)):0;
  return {tilt:.17,yaw:-1.0,items(t){
   const o=[{m:'bar',a:step(t,0,220)}];if(post)o.push({m:'beam',p:[-28,-62,0],r:RY(PI/2),a:step(t,0,220)});let x=S;
   side.forEach((p,i)=>{const u=step(t,LAND-260-(n-1-i)*gap,260),q=x+p[1]/2+2+(1-land(u))*42,r=RX((1-u)*2.2+(i-n+1)*.9);x+=p[1]+2;if(!u)return;
    for(const e of post?[1]:[-1,1])o.push({m:'p'+d.plates[i],p:[e*q,0,0],r,a:min(1,u*2.5),hot:.05});
    if(i===n-1)o.push({text:face,p:[q+p[1]/2+1,0,0],r:mul(r,RY(PI/2)),size:p[0],a:min(1,u*2.5)})});
   if(!post)for(const e of [-1,1])o.push({m:'clip',p:[e*(x+9),0,0],a:n?step(t,LAND,160):step(t,0,220)});
   return o}};
 },
 dumbbell(d,add,text){
  add('db',[...rod(10.6,-40,40),...both([[0,38,DEEP,.5],[42,38,DEEP,.5],[54,42,DEEP,.55],[58,48,DEEP,.55],[58,60,DEEP,.55],[56.5,61,LIME,.5],[59,62,LIME,.5],[59,72,LIME,.5],[56.5,73,LIME,.5],[58,74,DEEP,.55],[58,92,DEEP,.55],[53,98,DEEP,.55],[45,99,LIME,.45],[40,97,LIME,.45],[0,97,LIME,.45]])]);
  const face=d.weight>0&&text(String(+Number(d.weight).toFixed(2)),'#06233C');
  return {tilt:.30,yaw:-.78,swing:.16,room:.80,items:t=>[[-52,-88,LAND-480],[34,34,LAND]].flatMap(([x,z,at],i)=>{const u=step(t,at-300,300),y=(1-u*u)*24,p=[x,y,z];return u?[{dark:1,p:[x,-60,z],size:[118,70],a:.75*u},{m:'db',p,r:RX((1-u)*1.1),a:min(1,u*3),hot:.05},...face?[{text:face,p:[x+98.5,y,z],r:RY(PI/2),size:43,a:min(1,u*3)}]:[]]:[]})};
 },
 stack(d,add,text){
  const cable=d.kind==='cable',N=7,on=4,H=32,face=text(String(+Number(d.weight).toFixed(2)),'#06233C');
  add('slab',box(128,H-2,62,shade(DEEP,.75),INK));add('pinned',box(128,H-2,62,LIME,shade(LIME,.42)));add('top',box(196,24,72,shade(DEEP,.95),INK));add('foot',box(196,16,72,shade(DEEP,.95),INK));
  add('post',box(20,300,20,shade(STEEL,.6),shade(STEEL,.32),.6));add('guide',rod(3,-150,150,STEEL,1));add('pin',[...rod(3.6,-34,18),...turn([[0,18,ORANGE,.5],[11,18,ORANGE,.5],[13,20,ORANGE,.5],[13,34,ORANGE,.5],[11,36,ORANGE,.5],[0,36,ORANGE,.5]],0,28)]);add('line',rod(2.4,-.5,.5,STEEL,1).map((v,i)=>i%11===1?Math.sign(v)*.5:v));
  if(cable){add('wheel',both([[0,7,STEEL,.7,1],[8,7,STEEL,.7,1],[8,6,CREAM,.5],[30,6,CREAM,.5],[32,7,LIME,.5],[34,7,LIME,.5],[30,0,LIME,.5]].reverse()));add('grip',turn([[0,-46,INK,.35],[7,-46,INK,.35],[9,-43,INK,.35],[9,-34,LIME,.4],[9,-31,LIME,.4],[9,31,INK,.35],[9,34,LIME,.4],[9,43,INK,.35],[7,46,INK,.35],[0,46,INK,.35]],0,28))}
  return {tilt:.12,yaw:-.50,items(t){
   const a=step(t,0,220),pin=step(t,280,320),lift=46*land(step(t,LAND-300,300)),y=i=>106-i*H+(i<on?lift-42:-42),o=[];
   for(const x of [-86,86])o.push({m:'post',p:[x,0,-18],a});for(const x of [-44,44])o.push({m:'guide',p:[x,0,0],a});o.push({m:'top',p:[0,160,-8],a},{m:'foot',p:[0,-156,-8],a});
   for(let i=N;i--;)o.push({m:i===on-1&&pin===1?'pinned':'slab',p:[0,y(i),0],a,hot:i===on-1?.08:0});
   const line=(x,y0,y1)=>o.push({m:'line',p:[x,(y0+y1)/2,0],long:y1-y0,a});line(0,y(0)+H/2,148);
   if(pin)o.push({m:'pin',p:[98+(1-land(pin))*70,y(on-1),16],a:min(1,pin*3)});
   if(pin===1)o.push({text:face,p:[-8,y(on-1),31.8],size:23/face.high,a:1});
   if(cable){const X=150,hy=62-lift;for(const x of [0,X])o.push({m:'wheel',p:[x,196,0],r:mul(RY(PI/2),RX(lift*.05)),a});o.push({m:'line',p:[X/2,224,0],r:spin([0,0,PI/2]),long:X,a});line(X+28,hy,196);o.push({m:'grip',p:[X+28,hy-8,0],a})}
   return o}};
 }
};
const FLAT_VS=`attribute vec2 q;uniform mat3 R;uniform vec3 O;uniform vec2 V,S;varying vec2 u;void main(){u=q;vec3 p=R*vec3(q*S,0.)+O;float w=1.-p.z/900.;gl_Position=vec4(p.xy*2./V,-p.z/1600.,w);}`;
const FLAT_FS=`precision highp float;varying vec2 u;uniform float A,M;uniform sampler2D X;void main(){gl_FragColor=M<.5?vec4(0.,0.,0.,max(1.-length(u),0.)*A):texture2D(X,vec2(u.x*.5+.5,.5-u.y*.5))*A;}`;
let stage=null;
function program(vs,fs,names){
 const p=gl.createProgram();for(const [k,t] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]){const s=gl.createShader(k);gl.shaderSource(s,t);gl.compileShader(s);gl.attachShader(p,s)}
 gl.bindAttribLocation(p,0,'q');gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error('link');return {p,U:Object.fromEntries(names.map(n=>[n,gl.getUniformLocation(p,n)]))};
}
function gear(d){
 stage=null;
 if(d.kind==='logo'){const a=[],put=x=>a.push(...x);put(raise(tile,-64,0,9,NAVY,DEEP,.55));put(raise(C,0,24,4,WHITE,STEEL,.5));put(raise(T,0,38,4,LIME,DEEP,.5));put(raise(F,0,38,4,LIME,DEEP,.5));return {a,k:.30}}
 const shapes={},add=(name,a)=>{const v=new Float32Array(a),b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,v,gl.STATIC_DRAW);shapes[name]={b,v,n:v.length/11}};
 const kind=KINDS[{cable:'stack',stack:'stack',dumbbell:'dumbbell'}[d.kind]||'bar'](d,add,label),quad=gl.createBuffer();
 gl.bindBuffer(gl.ARRAY_BUFFER,quad);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,1,1,-1,-1,1,1,-1,1]),gl.STATIC_DRAW);
 stage={...kind,shapes,quad,solid:gl.getParameter(gl.CURRENT_PROGRAM),flat:program(FLAT_VS,FLAT_FS,[...'ROVSAM'])};
 Object.assign(stage,frame(d.width,d.height));return {a:[],k:1};
}
const facing=t=>mul(RX(stage.tilt),RY(stage.yaw-(stage.swing||.42)*(1-glide(t/END))));
/* Size and place the finished picture so all of it is inside the stage, whatever was lifted. */
function frame(W,H){
 const R=facing(END),dots=[];
 for(const i of stage.items(END))if(i.m){const {v}=stage.shapes[i.m],m=mul(R,i.r||ID),at=app(R,i.p||[0,0,0]),k=i.long||1;for(let j=0;j<v.length;j+=319){const x=v[j],y=v[j+1]*k,z=v[j+2];dots.push([0,1,2].map(n=>m[n]*x+m[n+3]*y+m[n+6]*z+at[n]))}}
 const mid=[0,1,2].map(k=>{let a=1e9,b=-1e9;for(const p of dots){a=min(a,p[k]);b=max(b,p[k])}return (a+b)/2});
 let z=.5,cx=0,cy=0;
 for(let n=0;n<14;n++){let a=1e9,b=-1e9,c=1e9,e=-1e9;for(const p of dots){const w=1-(p[2]-mid[2])*z/900,x=((p[0]-mid[0])*z+cx)/w,y=((p[1]-mid[1])*z+cy)/w;a=min(a,x);b=max(b,x);c=min(c,y);e=max(e,y)}
  cx-=(a+b)/2;cy-=(c+e)/2;z*=(stage.room||.87)*min(W/(b-a),H/(e-c))}
 return {z,mid,cx,cy};
}
function paint(t){
 const {z,mid,cx,cy,shapes,flat,solid,quad}=stage,R=facing(t),q=step(t,LAND,END-LAND),kick=t<LAND?0:(1-q)**2,shake=sin(q*4*PI)*4*(1-q)**2*z;
 const place=p=>app(R,p).map((v,i)=>(v-mid[i])*z+[cx,cy+shake,0][i]);
 gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);gl.enable(gl.CULL_FACE);
 const list=stage.items(t),flats=(some)=>{
  gl.useProgram(flat.p);gl.uniform2f(flat.U.V,S.width,S.height);gl.bindBuffer(gl.ARRAY_BUFFER,quad);gl.vertexAttribPointer(0,2,gl.FLOAT,false,8,0);gl.depthMask(false);gl.disable(gl.CULL_FACE);
  for(const i of some){const s=i.dark?i.size:[i.size,i.size];gl.uniformMatrix3fv(flat.U.R,false,mul(R,i.dark?RX(-PI/2):i.r||ID));gl.uniform3f(flat.U.O,...place(i.p));gl.uniform2f(flat.U.S,s[0]*z,s[1]*z);gl.uniform1f(flat.U.A,i.a);gl.uniform1f(flat.U.M,i.dark?0:1);if(i.text)gl.bindTexture(gl.TEXTURE_2D,i.text);gl.drawArrays(gl.TRIANGLES,0,6)}
  gl.depthMask(true);gl.enable(gl.CULL_FACE)};
 flats(list.filter(i=>i.dark));
 gl.useProgram(solid);gl.uniform2f(U.V,S.width,S.height);gl.uniform3f(U.H,...LIME);gl.uniform1f(U.K,z);gl.uniform1f(U.L,1);gl.uniform1f(U.W,-1.6+3.6*glide((t-LAND+320)/620));
 for(const i of list)if(i.m){const s=shapes[i.m],r=mul(R,i.r||ID);if(i.long)for(const k of [3,4,5])r[k]*=i.long;
  attributes(s.b);gl.uniformMatrix3fv(U.R,false,r);gl.uniform3f(U.O,...place(i.p||[0,0,0]));gl.uniform1f(U.A,i.a);gl.uniform1f(U.B,(i.hot||0)*kick);gl.drawArrays(gl.TRIANGLES,0,s.n)}
 flats(list.filter(i=>i.text));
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
 if(stage)return paint(S.still?END:min(t,END));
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

/* The welcome's 3D drawing, run off the main thread so the app loading behind it cannot make it stutter.
   Everything here is our own: the shapes are built from numbers below, there are no picture, model or library files.
   In:  {canvas,w,h,dpr,light,at,mark,top}  then {leave:{x,y,size}|null, ms}  or {seek:ms} (tests and previews only).
   Out: 'ready' after the first frame, 'slow' if this phone cannot keep up (the page then goes on without it).
   Units are CSS pixels, with 0,0 in the middle of the screen and y up. The z=0 plane is exactly life size. */
'use strict';
let gl,U,S,meshes=[],leave=null,seek=null,raf=0,said=false,last=0,cost=[],shrunk=false;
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
/* A rounded strip along a path, for the headband. */
function strip(path,wide,thick,c,g){
 const o=[],N=14,ring=path.map((p,i)=>{
  const a=path[max(0,i-1)],b=path[min(path.length-1,i+1)],t=normalise([b[0]-a[0],b[1]-a[1]]),out=[-t[1],t[0]];
  return Array.from({length:N+1},(_,k)=>{const u=k*2*PI/N,s=sin(u),d=cos(u),n=normalise([out[0]*d/thick,out[1]*d/thick,s/wide]);return [p[0]+out[0]*d*thick,p[1]+out[1]*d*thick,s*wide,...n,...c,g,0]});
 });
 for(let i=1;i<ring.length;i++)for(let k=0;k<N;k++){tri(o,ring[i-1][k],ring[i][k+1],ring[i][k]);tri(o,ring[i-1][k],ring[i-1][k+1],ring[i][k+1])}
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
function build(light){
 const dark=v=>v.map(n=>n*.42),paper=light?DEEP:CREAM,band=light?NAVY:CREAM;
 const logo=[...raise(tile,-64,0,9,NAVY,DEEP.map(n=>n*.7),.55),...raise(C,0,24,4,WHITE,STEEL.map(n=>n*.62),.5),...raise(T,0,38,4,LIME,dark(LIME),.5),...raise(F,0,38,4,LIME,dark(LIME),.5)];
 const plate=(a,b)=>turn([[0,-5,STEEL,.7,1],[9,-5,STEEL,.7,1],[9,-7,STEEL,.7,1],[15,-7,STEEL,.7,1],[17,-5,b,.5],[31,-5,b,.5],[33,-8,a,.5],[44,-8,a,.5],[47,-5,a,.5],[47,5,a,.5],[44,8,a,.5],[33,8,a,.5],[31,5,b,.5],[17,5,b,.5],[15,7,STEEL,.7,1],[9,7,STEEL,.7,1],[9,5,STEEL,.7,1],[0,5,STEEL,.7,1]],0,56);
 const head=(s)=>{const l=[[0,20,STEEL,.7,1],[7,20,STEEL,.7,1],[8,21,DEEP,.5],[21,21,DEEP,.5],[24,24,DEEP,.55],[24,33,DEEP,.55],[23,34,LIME,.5],[25,35,LIME,.5],[25,39,LIME,.5],[23,40,LIME,.5],[24,41,DEEP,.55],[24,49,DEEP,.55],[21,52,DEEP,.55],[13,52,DEEP,.5],[12,51,paper,.4],[0,51,paper,.4]];return turn(s>0?l:l.map((p,i)=>[p[0],-p[1],...(l[min(i+1,l.length-1)]).slice(2)]).reverse(),0,48)};
 const bell=[...turn([[5.4,-22,STEEL,.8,1],[6.4,-9,STEEL,.8,1],[6.8,0,STEEL,.8,1],[6.4,9,STEEL,.8,1],[5.4,22,STEEL,.8,1]],0,28),...head(1),...head(-1)];
 const shaker=[...turn([[0,-46,paper,.4],[17,-46,paper,.4],[20,-43,paper,.45],[21.5,-24,paper,.45],[21.6,-23,LIME,.4],[21.8,-20,LIME,.4],[22.4,-8,paper,.45],[22.5,-7,LIME,.4],[22.7,-4,LIME,.4],[23.4,8,paper,.45],[23.5,9,LIME,.4],[23.7,12,LIME,.4],[24.4,24,paper,.45],[26,25,LIME,.5],[26.6,27,LIME,.5],[26.6,38,LIME,.5],[24,42,LIME,.5],[12,44,LIME,.5],[0,44,LIME,.5]],1,48),
  ...turn([[7,43,DEEP,.5],[8,44,DEEP,.5],[8,51,DEEP,.5],[6.5,53,DEEP,.5],[0,53,DEEP,.5]],1,28,[9,0,0])];
 const cup=s=>{const l=[[0,0,DEEP,.3],[12,0,DEEP,.3],[14,-5,DEEP,.25],[19,-6,DEEP,.25],[22,-3,DEEP,.25],[22,2,DEEP,.25],[20,4,paper,.5],[22,5,paper,.5],[22,11,paper,.5],[19,15,paper,.5],[14,16,LIME,.5],[13,17,LIME,.5],[11,17,LIME,.5],[10,16,paper,.5],[0,16,paper,.5]];
  return turn(s>0?l:l.map((p,i)=>[p[0],-p[1],...(l[min(i+1,l.length-1)]).slice(2)]).reverse(),0,44,[s*37,-14,0])};
 const phones=[...strip([[-45,-10],...arc(0,8,45,180,0,30),[45,-10]],8.5,3.2,band,.5),...strip(arc(0,8,40.5,160,20,20),7,2.6,LIME,.35),...cup(1),...cup(-1)];
 return [logo,bell,plate(LIME,light?NAVY:DEEP),shaker,phones,plate(paper,LIME)];
}
/* The gear in orbit: which shape, how large */
const RING=[{s:1,k:1.02},{s:4,k:1},{s:5,k:.74},{s:3,k:.90},{s:2,k:1.04},{s:1,k:.72}];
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
function start(d){
 S=d;gl=d.canvas.getContext('webgl',{alpha:true,antialias:true,premultipliedAlpha:true,powerPreference:'low-power',failIfMajorPerformanceCaveat:false});
 if(!gl)throw Error('no webgl');
 size(1);
 const pr=gl.createProgram();for(const [k,t] of [[gl.VERTEX_SHADER,VS],[gl.FRAGMENT_SHADER,FS]]){const s=gl.createShader(k);gl.shaderSource(s,t);gl.compileShader(s);gl.attachShader(pr,s)}
 ['p','n','c','g'].forEach((n,i)=>gl.bindAttribLocation(pr,i,n));gl.linkProgram(pr);if(!gl.getProgramParameter(pr,gl.LINK_STATUS))throw Error('shader');
 gl.useProgram(pr);U=Object.fromEntries([...'ROKVALWBH'].map(n=>[n,gl.getUniformLocation(pr,n)]));
 const all=build(d.light);let at=0;meshes=all.map(a=>{const r=[at,a.length/11];at+=r[1];return r});
 const data=new Float32Array(at*11);let i=0;for(const a of all){data.set(a,i);i+=a.length}
 gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
 [[3,0],[3,3],[3,6],[2,9]].forEach(([n,o],i)=>{gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,n,gl.FLOAT,false,44,o*4)});
 gl.enable(gl.DEPTH_TEST);gl.enable(gl.CULL_FACE);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);gl.clearColor(0,0,0,0);
}
function size(k){const r=min(S.dpr,2,Math.sqrt(1.7e6/(S.w*S.h)))*k;S.canvas.width=Math.round(S.w*r);S.canvas.height=Math.round(S.h*r);gl.viewport(0,0,S.canvas.width,S.canvas.height)}
function part(i,o,k,r,a,lit,sweep,haze){const [f,n]=meshes[i];gl.uniformMatrix3fv(U.R,false,spin(r));gl.uniform3f(U.O,...o);gl.uniform1f(U.K,k);gl.uniform1f(U.A,a);gl.uniform1f(U.L,lit);gl.uniform1f(U.W,sweep);gl.uniform1f(U.B,haze);gl.drawArrays(gl.TRIANGLES,f,n)}
/* One slow, unbroken orbit: low in front of the mark, high behind it. It is still turning when the welcome opens.
   out: 0 while the welcome is up, then 0..1 as it opens onto the first screen. */
function draw(t,out){
 gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.uniform2f(U.V,S.w,S.h);gl.uniform3f(U.H,...(S.light?CREAM:NAVY));
 const f=t/1000,rise=glide((t-80)/1350),y=S.top*rise,go=glide(out),zoom=min(1.12,S.w/390,S.h/760)*(.95+.07*soft(t/3600)),to=leave&&leave.to;
 const turnY=-1.05*exp(-(((f-.95)/.55)**2))+.20*sin((f-1.2)*.95)*glide((t-1100)/1200)-.14*rise,turnX=.26*exp(-(((f-.9)/.6)**2))+.11*rise+.05*sin(f*1.1)*rise;
 const k0=S.mark/512*(1-.10*rise+.05*exp(-(((f-.8)/.5)**2)))*(1+.03*soft(t/3600)),lx=to?to.x*go:0,ly=to?y+(to.y-y)*go:y+30*go,lk=to?k0+(to.size/512-k0)*go:k0*(1+.5*go),flat=1-go;
 const parts=RING.map((c,i)=>{const u=glide((t-90-i*40)/1420),a=i*PI/3+.35-.62*f-2.1*(1-u),r=u*(1+go*1.1);return {c,i,u,a,o:[131*zoom*cos(a)*r,y-118*zoom*sin(a)*r+5*sin(f*1.3+i),(-60*(1-u)+150*sin(a)*u)*(1-go)-go*320]}});
 for(const {c,i,u,o} of parts){if(u<=.002)continue;const far=S.light?.24:.34,z=o[2];part(c.s,o,c.k*zoom*(.1+.9*u)*.96,[.30+.22*sin(f*.9+i),.6+i*1.1+f*.62+(1-u)*2,.25*sin(f*.7+i*2)+(i%2?.3:-.3)],min(1,u*4)*max(0,1-out*1.7),1,-2,far*min(1,max(0,-z/150)))}
 part(0,[lx,ly,0],lk,[turnX*flat,turnY*flat,0],to?1:1-go,glide((t-40)/600)*(1-go*.85),-1.5+3*soft((t-1500)/1300),0);
}
function frame(){
 raf=0;const began=now(),t=seek!=null?seek:began-S.at,out=leave?min(1,max(0,((seek!=null?seek-leave.at:began-leave.at)/leave.ms))):0;
 draw(t,out);
 if(!said){said=true;S.at=now();postMessage('ready')}   // the clock starts with the first picture, so a slow start is never seen as a jump
 else if(seek==null&&last&&began-last<400){cost.push(began-last);if(cost.length===8){const a=cost.reduce((x,y)=>x+y)/8;cost=[];if(a>90&&shrunk){postMessage('slow');return}if(a>30&&!shrunk){shrunk=true;size(.62)}}}
 last=began;
 if(seek==null&&!(leave&&out>=1))raf=requestAnimationFrame(frame);
}
onmessage=({data:d})=>{try{
 if(d.canvas){start(d);if(d.seek!=null)seek=d.seek;frame()}
 else if(d.leave){leave=d.leave;if(seek==null&&!raf)frame()}
 else if(d.seek!=null){seek=d.seek;cancelAnimationFrame(raf);frame();gl.finish();postMessage({at:seek})}
}catch(e){postMessage('slow')}};

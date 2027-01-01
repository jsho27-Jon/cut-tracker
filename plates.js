/* Plate loader (switch: plateLoader): which plates go on each side for a weight. A calculator only. It never changes a set, a target or
   a plan. The bar and plates a person picks stay on this phone. */
(function(){
'use strict';
const PLATES=[45,35,25,10,5,2.5],EXTRA=[55,1.25],BARS=[45,35,25,20,15,0],KEY='tfc-plates-v1',MAX=1500;
/* The app stores no equipment, so this reads the exercise name. Anything it does not know gets no button, never a guess. */
function kind(name){
 const n=String(name||'');
 if(/\bcable\b|\brope\b|\bdb\b|dumbbell|kettlebell|\bband(ed)?\b|press-?down|pull-?down/i.test(n))return null;
 if(/\bez-?\s?bar\b|\bcurl bar\b/i.test(n))return 'ez';
 if(/\bsmith\b/i.test(n))return 'smith';
 if(/\bt-?bar\b|landmine|meadows row/i.test(n))return /machine/i.test(n)?'machine':'tbar';
 if(/plate-?loaded|hammer strength|leg press|hack squat|pendulum|belt squat/i.test(n))return 'machine';
 if(/\bmachine\b|seated calf|leg extension|leg curl/i.test(n))return null;
 if(/barbell|\bbench press\b|back squat|front squat|^squat$|deadlift|overhead press|military press|good morning|pendlay|seal row/i.test(n))return 'barbell';
 return null;
}
/* Where each kind starts: the bar's weight and how many sides take plates. Machines and T-bars are logged as plates only. */
const START={barbell:{bar:45,sides:2},smith:{bar:45,sides:2},ez:{bar:25,sides:2},machine:{bar:0,sides:2},tbar:{bar:0,sides:1}};
const Q=4,units=n=>Math.round(n*Q);
/* Fewest plates that make this much on one side, biggest first. null if these plates cannot make it. */
function side(load,plates){
 const goal=units(load);if(goal<0||Math.abs(goal/Q-load)>1e-9)return null;if(!goal)return [];
 const set=[...new Set(plates)].filter(p=>p>0).sort((a,b)=>b-a),best=new Int32Array(goal+1).fill(1e9),from=new Int32Array(goal+1).fill(-1);best[0]=0;
 for(let v=1;v<=goal;v++)set.forEach((p,i)=>{const u=units(p);if(u<=v&&best[v-u]+1<best[v]){best[v]=best[v-u]+1;from[v]=i}});
 if(best[goal]>=1e9)return null;
 const out=[];for(let v=goal;v>0;v-=units(set[from[v]]))out.push(set[from[v]]);return out.sort((a,b)=>b-a);
}
/* {exact, each, total} or the nearest weights below and above that can be loaded */
function load(weight,{bar=45,sides=2,plates=PLATES}={}){
 if(!Number.isFinite(weight)||weight<0||weight>MAX)return {error:'range'};
 if(weight<bar)return {error:'bar',bar};
 const at=w=>{const each=side((w-bar)/sides,plates);return each&&{total:w,each}},exact=at(weight);
 if(exact)return {exact:true,...exact};
 const step=1/Q*sides;let below=null,above=null;
 for(let w=bar+Math.floor((weight-bar)/step)*step;w>=bar&&!below;w-=step)if(w<weight)below=at(w);
 for(let w=bar+Math.ceil((weight-bar)/step)*step;w<=weight+120&&!above;w+=step)if(w>weight)above=at(w);
 return {exact:false,below,above};
}
const fmt=n=>String(Math.round(n*100)/100);
/* 45 × 2, 10, 2.5 */
const say=each=>{const o=[];for(const p of each)o.at(-1)?.[0]===p?o.at(-1)[1]++:o.push([p,1]);return o.map(([p,n])=>fmt(p)+(n>1?' × '+n:'')).join(', ')};
const SIZE={55:[96,17,'#06233c','#c4ce69'],45:[92,16,'#c4ce69','#06233c'],35:[80,15,'#1d4d78','#f6f1e2'],25:[68,13,'#f6f1e2','#06233c'],10:[54,11,'#ffa052','#1b1005'],5:[46,9,'#c9d3dc','#0d2034'],2.5:[38,8,'#72baff','#06233c'],1.25:[32,7,'#a8b4c0','#0d2034']};
/* One sleeve, loaded from the collar out. Ours, drawn from the sizes above. */
function picture(each,{bar,sides}){
 let x=74,out='';
 for(const p of each.slice(0,12)){const [h,w,c,ink]=SIZE[p];out+='<g transform="translate('+x+' '+(60-h/2)+')"><rect width="'+w+'" height="'+h+'" rx="3.4" fill="'+c+'"/><rect width="'+w+'" height="'+h+'" rx="3.4" fill="url(#pl-l)"/><text transform="translate('+(w/2)+' '+(h/2)+') rotate(-90)" text-anchor="middle" dominant-baseline="central" font-size="'+(w>12?10.5:w>9?8.5:7)+'" font-weight="750" fill="'+ink+'">'+fmt(p)+'</text></g>';x+=w+1.6}
 const end=Math.max(x+24,190);
 return '<svg class="pl-bar" viewBox="0 0 '+(end+6)+' 120" role="img" aria-label="'+(each.length?(sides===2?'On each side: ':'On the bar: ')+say(each):'No plates')+'"><defs><linearGradient id="pl-l" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#fff" stop-opacity=".5"/><stop offset=".3" stop-color="#fff" stop-opacity=".08"/><stop offset=".72" stop-opacity=".04"/><stop offset="1" stop-opacity=".42"/></linearGradient><linearGradient id="pl-s" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#f4f8fb"/><stop offset=".42" stop-color="#b3c0cc"/><stop offset=".6" stop-color="#76879a"/><stop offset="1" stop-color="#c7d2dc"/></linearGradient></defs>'+
  '<rect x="0" y="56.4" width="66" height="7.2" rx="3" fill="url(#pl-s)"/><rect x="62" y="48" width="10" height="24" rx="3" fill="url(#pl-s)"/><rect x="70" y="54" width="'+(end-70)+'" height="12" rx="4" fill="url(#pl-s)"/>'+out+'</svg>';
}
if(typeof module!=='undefined'){module.exports={kind,side,load,say,START,PLATES};return}
const read=()=>{try{const x=JSON.parse(localStorage.getItem(KEY));return x&&typeof x==='object'&&!Array.isArray(x)?x:{}}catch{return {}}};
const owned=()=>{const p=read().plates;return Array.isArray(p)&&p.length&&p.every(n=>SIZE[n])?p:PLATES};
function gear(id,k){const s=read().lifts?.[id],d=START[k];return {bar:Number.isFinite(s?.bar)&&s.bar>=0&&s.bar<=200?s.bar:d.bar,sides:[1,2].includes(s?.sides)?s.sides:d.sides,plates:owned()}}
function keep(change){try{const now=read();localStorage.setItem(KEY,JSON.stringify({...now,...change(now)}));return true}catch{return false}}
const on=()=>!!window.FitcoFlags?.on('plateLoader');
const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
/* lift: {id,name,weights}. weights: what the sets of today ask for, first one first. */
function open(lift,show){
 const k=kind(lift.name);if(!on()||!k)return;
 const start=lift.weights.find(w=>w>0)??(START[k].bar||45);let weight=start,settings=false;
 const answer=g=>{
  const r=load(weight,g),where=g.sides===2?'Each side':'On the bar';
  if(r.error==='bar')return '<p class="pl-say"><b>Lighter than the bar</b><span>The bar alone is '+fmt(g.bar)+' lb.</span></p>';
  if(r.error)return '<p class="pl-say"><b>Enter a weight</b><span>Up to '+MAX+' lb.</span></p>';
  const one=(x,label)=>picture(x.each,g)+'<p class="pl-say"><small>'+label+'</small><b>'+(x.each.length?say(x.each):'No plates')+'</b><span>'+fmt(x.total)+' lb in all'+(g.bar?', with a '+fmt(g.bar)+' lb bar':'')+'</span></p>';
  if(r.exact)return one(r,where);
  return '<p class="pl-note">Your plates can’t make '+fmt(weight)+' lb exactly.</p>'+(r.below?one(r.below,'Just under · '+where.toLowerCase()):'')+(r.above?one(r.above,'Just over · '+where.toLowerCase()):'');
 };
 const body=()=>{const g=gear(lift.id,k),chips=[...new Set(lift.weights.filter(w=>w>0))].slice(0,6);
  return '<div class="pl"><div class="pl-pick"><button type="button" class="btn" data-pl="-5" aria-label="5 pounds less">−5</button><label><span>Weight · lb</span><input inputmode="decimal" id="pl-w" value="'+fmt(weight)+'" autocomplete="off"></label><button type="button" class="btn" data-pl="5" aria-label="5 pounds more">+5</button></div>'+
   (chips.length>1?'<div class="pl-chips" role="group" aria-label="Weights in today’s sets">'+chips.map(w=>'<button type="button" class="btn sm" data-pl-set="'+w+'" aria-pressed="'+(w===weight)+'">'+fmt(w)+'</button>').join('')+'</div>':'')+
   '<div id="pl-out" aria-live="polite">'+answer(g)+'</div>'+
   '<details class="pl-gear"'+(settings?' open':'')+'><summary>Bar and plates</summary><label>Bar for this exercise<select id="pl-bar">'+[...new Set([...BARS,g.bar])].sort((a,b)=>b-a).map(b=>'<option value="'+b+'"'+(b===g.bar?' selected':'')+'>'+(b?fmt(b)+' lb':'No bar, count plates only')+'</option>').join('')+'</select></label><label>Plates go on<select id="pl-sides"><option value="2"'+(g.sides===2?' selected':'')+'>Both sides</option><option value="1"'+(g.sides===1?' selected':'')+'>One end or post</option></select></label>'+
   '<fieldset><legend>Plates at your gym</legend>'+[...EXTRA,...PLATES].sort((a,b)=>b-a).map(p=>'<label class="pl-have"><input type="checkbox" data-pl-have="'+p+'"'+(g.plates.includes(p)?' checked':'')+'><span>'+fmt(p)+'</span></label>').join('')+'</fieldset><p class="pl-msg" role="status"></p></details></div>'};
 show('Plates · '+lift.name,body());
 const host=document.querySelector('#m-body .pl')?.parentElement;if(!host)return;
 const paint=()=>{host.querySelector('#pl-out').innerHTML=answer(gear(lift.id,k));for(const b of host.querySelectorAll('[data-pl-set]'))b.setAttribute('aria-pressed',String(+b.dataset.plSet===weight))};
 const msg=t=>{host.querySelector('.pl-msg').textContent=t};
 const box=host.querySelector('.pl');
 box.addEventListener('click',e=>{const b=e.target.closest('[data-pl],[data-pl-set]');if(!b)return;weight=b.dataset.plSet?+b.dataset.plSet:Math.min(MAX,Math.max(0,(Number.isFinite(weight)?weight:0)+ +b.dataset.pl));host.querySelector('#pl-w').value=fmt(weight);paint()});
 box.addEventListener('input',e=>{if(e.target.id!=='pl-w')return;const t=e.target.value.trim().replace(',','.');weight=/^\d{1,4}(\.\d{1,2})?$/.test(t)?+t:NaN;paint()});
 box.addEventListener('change',e=>{
  const t=e.target;let ok=null;
  if(t.id==='pl-bar'||t.id==='pl-sides'){const g=gear(lift.id,k),next={bar:+host.querySelector('#pl-bar').value,sides:+host.querySelector('#pl-sides').value};ok=keep(x=>({lifts:{...x.lifts,[lift.id]:{bar:next.bar??g.bar,sides:next.sides}}}))}
  else if(t.dataset.plHave){const list=[...host.querySelectorAll('[data-pl-have]:checked')].map(i=>+i.dataset.plHave);if(!list.length){t.checked=true;msg('Keep at least one plate.');return}ok=keep(()=>({plates:list}))}
  if(ok==null)return;msg(ok?'Saved on this phone.':'This phone’s storage is full, so that was not saved.');paint();
 });
}
window.FitPlates=Object.freeze({kind,on,open,button:(e,n)=>on()&&!e.bw&&kind(e.name)?'<button type="button" class="btn" data-plates="'+n+'" aria-label="Plates for '+esc(e.name)+'">Plates</button>':''});
})();

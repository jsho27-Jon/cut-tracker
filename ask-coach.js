/* Ask the Coach (switch: askCoach). It answers one kind of question, "What was my average weight over the last 60 days?", from the
   weigh-ins on this phone. No AI, no network, nothing saved. Any other question gets an example instead of a guess. */
window.FitAsk=(()=>{
 'use strict';
 const KG=.45359237,EXAMPLE='What was my average weight over the last 60 days?';
 const COUNT={one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,twelve:12,fourteen:14,twenty:20,thirty:30,sixty:60,ninety:90};
 const SPAN={day:1,days:1,week:7,weeks:7,month:30,months:30,year:365,years:365};
 const MEAN=/^(average|averaged|averaging|avg|mean)$/,BODY=/^(weight|weights|weigh|weighed|weighing|weighin|weighins|bodyweight|scale)$/,METRIC=/^(kg|kgs|kilo|kilos|kilogram|kilograms)$/;
 // Every other word must be on this list. "Average bench weight" is not about the scale, so it must not get an answer.
 const PLAIN=new Set('a an and are at be been body by calculate can coach could days did do does during ending find for from give had has have hello hey hi how i in including ins is it last lb lbs like log logged logs me much my of on our out over past please pounds pound previous prior recorded records s say show so tell than that the to today total up was we were what whats when with within would you'.split(' '));
 function parse(text){
  const said=String(text||'').normalize('NFKD').toLowerCase().replace(/[’']/g,"'").replace(/(\d),(?=\d{3}\b)/g,'$1');
  const words=said.match(/[a-z]+|\d+(?:\.\d+)?/g)||[],numbers=[],spans=[];
  if(!words.length)return {error:'empty'};
  words.forEach((w,i)=>{if(/^\d/.test(w)||Object.hasOwn(COUNT,w))numbers.push([i,/^\d/.test(w)?+w:COUNT[w]]);if(Object.hasOwn(SPAN,w))spans.push([i,w])});
  const known=w=>/^\d/.test(w)||Object.hasOwn(COUNT,w)||Object.hasOwn(SPAN,w)||PLAIN.has(w)||MEAN.test(w)||BODY.test(w)||METRIC.test(w);
  if(!words.some(w=>MEAN.test(w))||!words.some(w=>BODY.test(w))||!words.every(known)||/[?.!]\s*\S/.test(said.replace(/\d\.\d/g,'')))return {error:'topic'};
  if(spans.length!==1||numbers.length>1)return {error:'period'};
  const [at,span]=spans[0],n=numbers[0];
  if(n?n[0]!==at-1:!/^(last|past|previous|prior)$/.test(words[at-1]||''))return {error:'period'};
  const days=(n?n[1]:1)*SPAN[span];
  if(!Number.isInteger(days)||days<1||days>365||/(^|\s)-\d/.test(said))return {error:'range'};
  return {days,unit:words.some(w=>METRIC.test(w))?'kg':'lb'};
 }
 const isDay=d=>typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)&&new Date(d+'T00:00:00Z').toJSON()?.slice(0,10)===d;
 const shift=(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+n*864e5).toISOString().slice(0,10);
 /* rows: {date,weight in lb}. Both ends count, and today is the last day. A day without a weigh-in is left out, never filled in. */
 function average(rows,today,days){
  const from=shift(today,1-days),byDay=new Map();
  for(const r of Array.isArray(rows)?rows:[]){
   const w=r?.weight;
   if(isDay(r?.date)&&r.date>=from&&r.date<=today&&typeof w==='number'&&w>0&&w<2000)byDay.set(r.date,w);
  }
  const all=[...byDay.values()];
  return {from,to:today,days,logged:all.length,lb:all.length?all.reduce((a,b)=>a+b,0)/all.length:null};
 }
 const show=(lb,unit)=>(unit==='kg'?lb*KG:lb).toFixed(1).replace(/\.0$/,'')+' '+unit;
 const trouble={empty:'Type a question first.',topic:'I can only answer questions about your average weight for now.',period:'Tell me how many days to look at.',range:'Pick a whole number from 1 to 365 days.'};
 /* What to show, as plain pieces of text. */
 function answer(text,{rows,today,say=d=>d}){
  const q=parse(text);
  if(q.error)return {error:trouble[q.error],example:EXAMPLE};
  const r=average(rows,today,q.days),span=r.days===1?say(r.to):say(r.from)+' to '+say(r.to);
  if(!r.logged)return {none:'No weigh-ins from '+span+', so there is nothing to average.'};
  return {big:show(r.lb,q.unit),also:show(r.lb,q.unit==='kg'?'lb':'kg'),span,
   days:r.logged+' of '+r.days+(r.days===1?' day has':' days have')+' a weigh-in',
   note:r.logged<3||r.logged<r.days*.3?'That is not many, so read it as a rough number.':''};
 }
 /* The pop-up. Closing it or opening it again starts empty. */
 function open({modal,esc,today,say,load}){
  modal('<h2>Ask the Coach</h2><p>Answers come from your own weigh-ins on this phone. Nothing is sent or saved.</p><form id="ask"><label for="ask-q">Your question</label><input id="ask-q" maxlength="160" autocomplete="off" enterkeyhint="go" placeholder="'+esc(EXAMPLE)+'"><p id="ask-l">Or your average over the last</p><div class="ask-tries" role="group" aria-labelledby="ask-l">'+[7,30,60,90].map(n=>'<button type="button" class="action" data-ask="'+n+'">'+n+' days</button>').join('')+'</div><button class="action primary">Ask</button></form><div id="ask-a" role="status"></div>');
  const form=document.querySelector('#ask'),box=form.querySelector('#ask-q'),out=document.querySelector('#ask-a');
  form.onclick=e=>{const n=e.target.dataset?.ask;if(n){box.value='What was my average weight over the last '+n+' days?';form.requestSubmit()}};
  form.onsubmit=async e=>{
   e.preventDefault();out.textContent='';
   let a;try{a=answer(box.value,{rows:await load(),today:today(),say})}catch(x){a={error:x.message}}
   if(!form.isConnected)return;
   out.innerHTML=a.error?'<p class="ask-no">'+esc(a.error)+'</p>'+(a.example?'<p>Try: “'+esc(a.example)+'”</p>':''):a.none?'<p>'+esc(a.none)+'</p>':'<strong>'+esc(a.big)+'</strong><span>'+esc(a.also)+'</span><p>'+esc(a.span)+'<br>'+esc(a.days)+'</p>'+(a.note?'<p>'+esc(a.note)+'</p>':'');
  };
  box.focus();
 }
 return {parse,average,answer,open,EXAMPLE};
})();

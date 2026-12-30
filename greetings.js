/* Optional, account-local welcome messages. Only confirmed local facts enter this selector. */
(function(root){
'use strict';
const library=typeof module==='object'?require('./greetings-data.js'):root.FitGreetingData;
const dayKey=d=>[d.getFullYear(),d.getMonth()+1,d.getDate()].map((v,i)=>i?String(v).padStart(2,'0'):v).join('-');
const trueBirthday=b=>!!b&&Number.isInteger(b.month)&&Number.isInteger(b.day)&&b.month>=1&&b.month<=12&&b.day>=1&&b.day<=new Date(2000,b.month,0).getDate();
const leap=y=>y%4===0&&(y%100!==0||y%400===0);
function hasCustom({regular,first,alternates,extra,slots}={}){
 const different=(a,defaults)=>Array.isArray(a)&&a.some((v,i)=>typeof v==='string'&&v!==defaults[i]);
 return different(regular,['Early morning','Good morning','Good afternoon','Good evening','Late night'])||
   (typeof first==='string'&&first!==''&&first!=='Training day')||
   different(alternates,['Time to train','Ready for your session?'])||
   extra?.no1===true||different(extra?.lines,['Let’s get stronger','Make today count'])||
   (Array.isArray(slots)&&slots.some(v=>v===false));
}
function eligible({now=new Date(),birthday,holiday=true,lastOpen,days,workoutKnown=false,completed=false,pr=false,full=false,zone=''}){
 const m=now.getMonth()+1,d=now.getDate(),w=now.getDay(),h=now.getHours(),md=m*100+d,found=['general'];
 if(trueBirthday(birthday)&&birthday.month===m&&(birthday.day===d||m===2&&d===28&&birthday.day===29&&!leap(now.getFullYear())))found.push('birthday');
 if(workoutKnown&&completed&&pr)found.push('new_pr');
 if(workoutKnown&&completed)found.push('workout_completed');
 if(Number.isFinite(lastOpen)&&now.getTime()-lastOpen>=4*86400000)found.push('welcome_back');
 if(holiday){
   const fixed={1225:'christmas',1224:'christmas_eve',1031:'halloween',704:'july_4',619:'juneteenth',101:'new_year',1231:'new_years_eve',317:'st_patricks',214:'valentines'};
   let hol=fixed[md];if(m===9&&w===1&&d<=7)hol='labor_day';
   if(m===5&&w===1&&d+7>31)hol='memorial_day';
   if(m===11&&w===4&&d>=22&&d<=28)hol='thanksgiving';
   if(hol)found.push('holiday_'+hol);
 }
 if(workoutKnown&&!completed&&Array.isArray(days)&&days.length&&days.every(x=>Number.isInteger(x)&&x>=0&&x<=6)){
   if(days.includes(w)){if(full)found.push('training_full');found.push('training_day')}
   else found.push('rest_day');
 }
 found.push(h>=3&&h<7?'early_morning':h>=7&&h<12?'morning':h>=12&&h<17?'afternoon':h>=17&&h<22?'evening':'late_night');
 if(w===0||w===6)found.push('weekend');
 // Explicit conservative IANA North American zones; no location, IP lookup or inferred country.
 const north=/^(US|Canada|Mexico)\//.test(zone)||/^America\/(?:Adak|Anchorage|Boise|Cambridge_Bay|Chicago|Creston|Dawson|Dawson_Creek|Denver|Detroit|Edmonton|Fort_Nelson|Glace_Bay|Goose_Bay|Halifax|Havana|Indiana\/.*|Indianapolis|Inuvik|Iqaluit|Juneau|Kentucky\/.*|Los_Angeles|Matamoros|Menominee|Metlakatla|Moncton|Montreal|New_York|Nipigon|Nome|North_Dakota\/.*|Ojinaga|Pangnirtung|Phoenix|Port-au-Prince|Puerto_Rico|Rainy_River|Rankin_Inlet|Regina|Resolute|Sitka|St_Johns|Swift_Current|Thunder_Bay|Tijuana|Toronto|Vancouver|Whitehorse|Winnipeg|Yakutat|Yellowknife|Mexico_City)$/.test(zone);
 if(north)found.push('season_'+(md>=320&&md<621?'spring':md>=621&&md<922?'summer':md>=922&&md<1221?'fall':'winter'));
 return found;
}
function message(m,name){
 name=String(name||'').trim();const text=name?m.text.replace('{name}',()=>name):m.textWithoutName;
 const words=text&&Array.from(text).length<=40?text:m.textWithoutName;
 return words?{id:m.id,category:m.category,text:words,emoji:m.emoji}:null;
}
function choose(ctx,previous={},rng=Math.random,options={}){
 const allowed=eligible(ctx),categories=options.category&&allowed.includes(options.category)?[options.category]:allowed,priorities=[...new Set(categories.map(c=>library.eligibility[c].priority))].sort((a,b)=>a-b);
 if(priorities[0]>3&&priorities.length>1&&rng()<.25)priorities.splice(0,0,...priorities.splice(1,1));
 const history={...previous.seen};let chosen;
 for(const p of priorities){
   const pool=library.messages.filter(m=>categories.includes(m.category)&&library.eligibility[m.category].priority===p).map(m=>message(m,ctx.name)).filter(m=>m&&m.text!==options.avoid);
   if(!pool.length)continue;
   // Store a bounded history per category even if eligible groups overlap later.
   let open=pool.filter(m=>m.id!==previous.last&&!(history[m.category]||[]).includes(m.id));
   if(!open.length){
     for(const c of new Set(pool.map(m=>m.category)))history[c]=[];
     open=pool.filter(m=>m.id!==previous.last);
   }
   if(!open.length)continue;
   chosen=open[Math.min(open.length-1,Math.floor(rng()*open.length))];break;
 }
 if(!chosen)return {message:null,history:previous};
 history[chosen.category]=[...(history[chosen.category]||[]),chosen.id];
 return {message:chosen,history:{seen:history,last:chosen.id}};
}

const regularDefaults=['Early morning','Good morning','Good afternoon','Good evening','Late night'];
const workDefaults=['Training day','Time to train','Ready for your session?','Let’s get stronger','Make today count'];
function customCandidate({ctx,slot,regular,confirmedRegular,first,alternates,extra,five,slots}){
 const nonDefault=(v,d)=>typeof v==='string'&&v.trim()&&v!==d&&Array.from(v).length<=40;
 if(eligible(ctx).includes('training_day')&&slots?.[slot]!==false){
   const lines=[first,alternates?.[0],alternates?.[1],...(five?[extra?.lines?.[0],extra?.lines?.[1]]:[])];
   const options=lines.map((v,i)=>nonDefault(v,workDefaults[i])?{id:'work-'+i,category:'custom_training',text:v,emoji:null}:null).filter(Boolean);
   if(options.length)return options[Math.abs(Math.floor(Date.parse(dayKey(ctx.now)+'T00:00:00Z')/86400000))%options.length];
 }
 const v=Array.isArray(confirmedRegular)&&confirmedRegular.includes(slot)&&Array.isArray(regular)&&regular[slot];
 return nonDefault(v,regularDefaults[slot])?{id:'regular-'+slot,category:'custom_regular',text:v,emoji:null}:null;
}
// Only bounded identifiers are persisted. Never snapshot, hash, or log a custom string.
function mix(ctx,previous={},custom,rng=Math.random,avoid){
 const day=dayKey(ctx.now),shown=previous.mixDay===day&&Array.isArray(previous.mixEvents)?previous.mixEvents.filter(x=>typeof x==='string').slice(-20):[];
 const cats=eligible(ctx);
 const completion=String(ctx.completion||'').split('|').at(-1).slice(0,128);
 const events=[['birthday','birthday'],['new_pr','pr:'+completion],['workout_completed','workout:'+completion]];
 const event=events.find(([category,key])=>cats.includes(category)&&!shown.includes(key));
 let result,source;
 if(event){result=choose(ctx,previous,rng,{category:event[0],avoid});source='fresh'}
 if(!result?.message&&custom&&previous.mixSource!=='custom'&&custom.text!==avoid){result={message:custom,history:previous};source='custom'}
 if(!result?.message){result=choose(ctx,previous,rng,{avoid});source='fresh'}
 if(!result.message&&custom){result={message:custom,history:previous};source='custom'}
 if(!result.message){result=choose(ctx,previous,rng);source='fresh'}
 if(event&&result.message?.category===event[0])shown.push(event[1]);
 return {message:result.message,history:{seen:result.history.seen||{},last:result.history.last,mixDay:day,mixEvents:shown.slice(-20),mixSource:source}};
}

function spoken(m){return m.emoji?m.text.replace(m.emoji,'').replace(/[\uFE0E\uFE0F]/g,'').trim():m.text}
function paint(el,m){
 el.replaceChildren();
 if(!m.emoji){el.textContent=m.text;return}
 const i=m.text.indexOf(m.emoji);
 if(i<0){el.textContent=m.text;return}
 const emoji=m.text.slice(i).match(new RegExp('^'+m.emoji+'[\\uFE0E\\uFE0F]?'))?.[0]||m.emoji;
 const icon=el.ownerDocument.createElement('span');icon.setAttribute('aria-hidden','true');icon.textContent=emoji;
 el.append(el.ownerDocument.createTextNode(m.text.slice(0,i)),icon,el.ownerDocument.createTextNode(m.text.slice(i+emoji.length)));
}
function fit(el){if(!el?.clientWidth)return;
 el.style.removeProperty('--fresh-size');el.style.removeProperty('--fresh-wrap');
 // Step down only through the existing shared typography scale; wrap rather than clip if necessary.
 for(const size of [16,14,12]){
   if(el.scrollWidth<=el.clientWidth)return;
   el.style.setProperty('--fresh-size',size+'px');
 }
 if(el.scrollWidth>el.clientWidth)el.style.setProperty('--fresh-wrap','normal');
}
const api={hasCustom,eligible,choose,mix,customCandidate,message,dayKey,trueBirthday,spoken,paint,fit};
if(typeof module==='object')module.exports=api;else root.FitGreetings=api;
})(globalThis);

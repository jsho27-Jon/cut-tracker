/* The tidier layout (switch: tidyLayout, off for everyone until it is turned on for one person). FITCO-LAYOUT-01.
   It only decides where things are listed. Every row still opens the screen it always did, and nothing here saves anything.
   Essential mode keeps its own, shorter layout. */
window.FitLayout=(()=>{
 'use strict';
 const on=()=>FitcoFlags.on('tidyLayout')&&!FitcoFlags.on('essentialMode');
 /* One page of More each. Rows are named by the id (or go) they have in settingsSections(), so labels and permissions stay in one place. */
 const HUBS={programHub:'Program',foodHub:'Food settings',syncHub:'Sync and Sheet',helpHub:'Help Center',coachHub:'Coach tools'};
 /* Panels of Workout settings and Food settings that have a row of their own. Opened alone, by the panel's own title. */
 const PARTS={
  fitPrefs:['fitAdmin','prefs','Workout preferences'],fitPrograms:['fitAdmin','programs','Programs'],fitExercises:['fitAdmin','exercises','Exercises'],fitBlock:['fitAdmin','block','Block and week'],
  fitTargets:['fitAdmin','targets','Lift weights'],fitSpecial:['fitAdmin','special','Specialization'],fitSheet:['fitAdmin','sheet','Workout Sheet tools'],
  ctPlan:['ctAdmin','Plan settings','Plan settings'],ctBookings:['ctAdmin','Bookings','Bookings'],ctFoods:['ctAdmin','Custom foods','Custom foods'],ctBackup:['ctAdmin','Back up or bring in data','Back up or bring in data'],
  ctCards:['ctAdmin','Progress cards','Progress cards'],ctPhotoTest:['ctAdmin','Test photo reading','Test photo reading'],ctSheet:['ctAdmin','Google Sheet','Food Sheet tools'],
  ctRecovery:['ctAdmin','Food recovery','Food recovery'],ctData:['ctAdmin','Your data','Share with my coach'],ctFailed:['ctAdmin','Uploads that failed','Uploads that failed'],fitData:['fitAdmin','sheet','Share with my coach']};
 const panel=(go,icon,words='')=>({go,icon,label:PARTS[go][2],words});

 /* sections: what settingsSections() gives today. can: {food,admin,special,progression}. Returns the main page and the five smaller ones.
    A row this file does not know is never dropped: it goes to the end of the main page. */
 function menu(sections,can={}){
  const left=new Map();for(const s of sections)for(const r of s.rows)if(!left.has(r.id||r.go))left.set(r.id||r.go,r);
  const take=(key,over)=>{const r=left.get(key);if(!r)return null;left.delete(key);return {...r,...over}};
  const group=(title,...rows)=>({title,rows:rows.filter(Boolean)});
  const fit=left.has('fitAdmin'),ct=left.has('ctAdmin');
  const hubs={
   programHub:[group('',take('days'),take('program',{label:'Program at a glance'}),fit&&panel('fitPrograms','list','new switch template'),fit&&panel('fitExercises','barbell','swap sets reps reorder'),fit&&panel('fitBlock','clock','cycle easy deload next workout'),
     take('progression'),fit&&panel('fitTargets','target','target weight reset lift'),fit&&can.special&&panel('fitSpecial','rise','extra sets muscle'))],
   foodHub:[group('',ct&&(can.food||can.body)&&panel('ctPlan','sliders','goal pace start weight maintenance days'),ct&&can.food&&panel('ctBookings','calendar','schedule planned foods'),ct&&can.food&&panel('ctFoods','fork','my foods'),ct&&can.food&&can.recovery&&panel('ctRecovery','clock','undo past confirmations inbox saved plans future meals'),ct&&panel('ctBackup','sheet','export import json download'),ct&&can.cards&&panel('ctCards','cards','reset layout'))],
   syncHub:[group('',take('sync',{label:'Sync status'}),take('sheet'),take('fitSetup'),can.failed&&ct&&panel('ctFailed','cloud','retry discard error'),!can.admin&&(ct?panel('ctData','people','share view only own sheet'):fit&&panel('fitData','people','share view only own sheet')),take('refresh',{hint:0}))],
   helpHub:[group('',take('wiki',{label:'Guides and questions'}),take('ctNew',{hint:0}),take('fitNew',{hint:0}),take('updates'),take('website',{label:'Our website'})),group('Tours and quick help',...['ctTour','fitTour','ctHelp','fitHelp'].map(k=>take(k,{hint:0})))],
   coachHub:[group('People',take('invite'),take('people')),group('Support',take('support'),take('logs')),
     group('Checks',take('ctChecks'),take('fitChecks'),can.admin&&ct&&can.food&&panel('ctPhotoTest','check','gemini label meal read')),
     group('Repair',can.admin&&ct&&panel('ctSheet','sheet','link tabs'),can.admin&&fit&&panel('fitSheet','sheet','link tabs import reload upload'))]
  };
  for(const k of Object.keys(hubs))hubs[k]=hubs[k].filter(s=>s.rows.length);
  if(!can.admin)hubs.coachHub=[];
  take('ctAdmin');take('fitAdmin');
  const hub=(k,label,icon,words)=>hubs[k].length?{id:k,go:k,icon,label,words}:null;
  const main=[
   group('Your plan',take('diet'),hub('programHub','Program','barbell','workouts training'),take('notifications'),take('workoutAlerts')),
   group('App',take('prefs'),take('layout'),hub('foodHub','Food settings','fork','nutrition'),fit&&panel('fitPrefs','sliders','timer rest checks vibration counter preferences'),take('install')),
   group('Your data',hub('syncHub','Sync and Sheet','cloud','google account upload'),take('privacy')),
   group('Help',hub('helpHub','Help Center','help','guide how to questions website update'),take('report')),
   group('',hub('coachHub','Coach tools','people','admin clients'),take('logout'))];
  // Only in search on this page: what moved to a smaller page, to Today, to Progress or to the profile.
  const moved=['ask','history','leave','retry'].map(k=>take(k,{hint:1}));
  const found=Object.values(hubs).flat().flatMap(s=>s.rows).map(r=>({...r,hint:1}));
  main.push(group('Also in the app',...moved,...found),group('More',...left.values()));
  return {main:main.filter(s=>s.rows.length),hubs};
 }

 /* Progress: Body, Training and Insights, with Share at the end. modes is what this person may open. */
 function tabs(modes){
  const has=k=>modes.includes(k),insights=['trends','insights'].find(has);
  return [has('cut')&&['cut','Body',['cut']],has('history')&&['history','Training',['history']],has('muscles')&&['muscles','Muscles',['muscles']],insights&&[insights,'Insights',['trends','insights']],has('reports')&&['reports','Share',['reports']]].filter(Boolean).map(([go,label,routes])=>({go,label,routes}));
 }

 /* Help text written for the older layout, said the new way. */
 const SAY=[['Open More → Ask the Coach','Tap Ask the Coach on Today'],['More → Progression','More → Program → Progression'],['More → Support inbox','More → Coach tools → Support inbox'],
  ['choose Check-ins if the section selector is visible','choose Body'],['Today links to the weekly comparison when Check-ins is available','Today links to the weekly comparison'],['Progress → Trends → Compare','Progress → Insights → Compare'],['In Trends → ','In Progress → Insights → '],
  ['open Progress → Reports','open Progress → Share'],['choose Sync in More','choose Sync and Sheet in More'],['The private four-week example repeats two fictional weeks. Its examples never affect live advice.',''],
  ['Open Workout settings and start a new block','Open More › Program › Block and week and start a new block'],['Workout settings › Google Sheet','More › Sync and Sheet'],['Check the Sheet link in Workout settings','Check the link in More › Sync and Sheet'],
  ['Workout settings › Targets','More › Program › Lift weights'],['Workout settings › ','More › Program › ']];
 const say=text=>on()?SAY.reduce((t,[a,b])=>t.split(a).join(b),String(text)):text;
 return Object.freeze({on,HUBS,PARTS,menu,tabs,say});
})();

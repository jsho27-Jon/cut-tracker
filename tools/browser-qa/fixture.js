// Review-only synthetic cached state. Never load on production, never authenticate or send data.
(() => {
  if (location.hostname !== '127.0.0.1' && location.hostname !== 'localhost') return;
  if(window!==parent || localStorage.getItem('audit-fixture-seeded')) return;
  const mode=new URLSearchParams(location.search).get('theme')==='light'?'light':'dark';
  const role=new URLSearchParams(location.search).get('role')==='client'?'client':'admin';
  const email=role==='admin'?'qa-admin@example.invalid':'qa-athlete@example.invalid';
  const seed=(k,v)=>localStorage.setItem(k,JSON.stringify(v));
  const date=n=>{const d=new Date();d.setDate(d.getDate()+n);return d.toLocaleDateString('sv-SE')};
  const id='QA_SYNTHETIC_SHEET_ID';
  seed('fitco-me',{email,name:'Synthetic Athlete',admin:role==='admin',linked:true});
  seed('fitco-flags-owner',email); seed('fitco-owner-v2',{email,id});
  seed('fitco-flags',{combined:true,guidedProgressionV2:true,nutrition:true,weight:true,photos:true,workouts:true,workoutClock:true,compactExerciseCards:true,inlineExerciseFeedback:true,groupCheckin:false,reminders:true,personalReports:true,signalDepth:true,signalPreview:true,supportInbox:true});
  seed('fitco-flags-status',{at:Date.now(),error:''});
  localStorage.setItem('fitco-sheet-url','https://docs.google.com/spreadsheets/d/'+id+'/edit');
  seed('cpb-sync',{url:'https://docs.google.com/spreadsheets/d/'+id+'/edit',lastAt:Date.now(),msg:''}); seed('tfc-read-sheet',id);
  localStorage.setItem('fitco-theme',mode);
  localStorage.setItem('fitco-name','Synthetic Athlete'); localStorage.setItem('fitco-start-version','2.5.5+20261222');
  const settings={phase:'maintenance',start_weight:'180',start_date:date(-56),start_bodyfat:'20',goal_low:'175',goal_high:'185',training_days:'0,1,2,3,4,5,6',maintenance_kcal:'2400',maintenance_protein_min:'150',maintenance_protein_max:'170',maintenance_carbs:'260',maintenance_fat:'75',rem_weigh_on:'0',rem_photo_on:'0'};
  const tables={Settings:Object.fromEntries(Object.entries(settings).map(([key,value])=>[key,{key,value}])),Phases:{fixture:{id:'fixture',phase:'maintenance',startDate:date(-56),kcal:2400,proteinMin:150,proteinMax:170,carbs:260,fat:75,note:'Synthetic plan'}},Daily:{},FoodEntries:{},Foods:{},FoodPhotos:{},Workouts:{},AnchorLifts:{},PhotoCheckins:{},Bookings:{},Checklist:{}};
  const foods=[['oats','Synthetic oats',60,8,38,4,6,220,'breakfast'],['yogurt','Synthetic yogurt',200,20,10,2,0,138,'breakfast'],['rice','Synthetic chicken and rice',350,46,64,12,4,548,'lunch'],['shake','Synthetic protein shake',250,29,15,4,1,212,'snack']];
  for(let i=-56;i<=0;i++){const day=date(i);tables.Daily[day]={date:day,weight:180+(i+56)/40+(i%3)/4,waist:33.5,bodyFat:20,updatedAt:day+'T12:00:00Z'};
    for(const [fid,name,grams,protein,carbs,fat,fiber,kcal,meal] of foods){const id2=fid+day;tables.FoodEntries[id2]={id:id2,foodId:fid,day,meal,name,brand:'Synthetic',grams,servings:1,unit:'g',p100:protein/grams*100,c100:carbs/grams*100,f100:fat/grams*100,fib100:fiber/grams*100,kcal,protein,carbs,fat,fiber,createdAt:day+'T12:00:00Z',updatedAt:day+'T12:00:00Z'};tables.Foods[fid]={id:fid,name,brand:'Synthetic',p100:protein/grams*100,c100:carbs/grams*100,f100:fat/grams*100,fib100:fiber/grams*100,kcal100:kcal/grams*100,servingGrams:grams,servingLabel:grams+' g',custom:true};}
  }
  seed('ct_db_v1',{tables});seed('ct_meta_v1',{lastSync:Date.now(),synced:{},consented:true,lastError:null});seed('ct_queue_v1',[]);
  const ex=(id,name,drops)=>({id,name,mg:'Chest',m:['Chest'],ind:[],sets:2,lo:8,hi:12,inc:5,drops,alts:['QA Machine Press']});
  const state={block:1,blockCycles:3,blockStart:Date.now()-86400000,cycle:1,week:1,dayIdx:0,targets:{qa_press:{w:[45,45],note:'Synthetic target'},qa_fly:{w:[30,30],note:'Synthetic target'}},last:{qa_press:'45 × 10, 9',qa_fly:'30 × 10, 9'}};
  seed('tfc-programs',{active:'cpb',list:{cpb:{id:'cpb',name:'Synthetic QA Program',template:'blank',created:date(-56),weeks:5,deload:5}}});
  seed('cpb-prog3',[{key:'qa1',label:'QA 1',name:'Synthetic QA day 1',mins:45,ex:[ex('qa_press','QA Press',0),ex('qa_fly','QA Cable Fly',1)]},{key:'qa2',label:'QA 2',name:'Synthetic QA day 2',mins:45,ex:[ex('qa_press','QA Press',0),ex('qa_fly','QA Cable Fly',1)]}]); seed('cpb-state',state);
  seed('cpb-settings',{vp:{on:false,perEx:1,adaptive:true,auto:true},spec:{on:false}});seed('tfc-set-tools',{checks:1,counter:0,touch:0});seed('cpb-notes',{qa_press:'Synthetic equipment cue'});
  const sessions=[];for(let i=-56;i<0;i+=3){const day=date(i),ts=Date.parse(day+'T10:00:00Z'),sets=[];
    for(let n=0;n<2;n++){sets.push({ex:'qa_press',name:'QA Press',m:'Chest',k:'m',i:n,w:40+Math.floor((i+56)/20)*5,r:10-n,bw:0});sets.push({ex:'qa_fly',name:'QA Cable Fly',m:'Chest',k:'m',i:n,w:30,r:10-n,bw:0})}
    sets.push({ex:'qa_fly',name:'QA Cable Fly',m:'Chest',k:'d',i:0,w:22.5,r:12,bw:0});
    sessions.push({id:'synthetic-'+day,ts,date:day,program:'cpb',block:1,cycle:1,week:1,easy:false,day:'qa1',dayName:'Synthetic QA previous workout',sets,notes:{}});}
  seed('cpb-sessions',sessions);seed('audit-fixture-seeded',true);
})();

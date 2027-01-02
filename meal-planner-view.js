/* Smart Meal Planner, owner/Sheet-scoped local draft. No writes to existing Sheet tables
   until an explicit confirmation of a due meal through CT.addentry. */
window.SmartMeals=(()=>{
  'use strict';
  const P=window.FitMealPlanner,enabled=()=>FitcoFlags.on('smartMealPlanner')&&FitcoFlags.on('nutrition');
  const assert=(b,m)=>{if(!b)throw Error(m)};
  const scope=()=>{
    const o=FitcoGuard.owner(),email=FitcoFlags.me()?.email,sheet=SHEET_ID();
    return !reminderOnly&&enabled()&&email&&sheet&&o?.email===email&&o.id===sheet&&loadJSON('fitco-flags-owner')===email
      && !localStorage.getItem('fitco-leave-pending') ? JSON.stringify([email,sheet]) : '';
  };
  function state(){
    const owner=scope();assert(owner,'Open Food with your verified account and Sheet to use Meal Planner.');
    const stored=DB.smartMeals;
    if(!stored)return P.blank();
    assert(stored.scope===owner,'This planner belongs to another account or Sheet. Reopen the original account.');
    return P.normalize(stored.plan);
  }
  function mutate(owner,revision,fn){
    return TrackerStore.batch(()=>{
      assert(owner&&scope()===owner&&!TrackerStore.locked(),'Account, access or storage changed. Reopen Meal Planner.');
      const s=state();assert(s.revision===revision,'This draft changed. Reopen Meal Planner before saving.');
      // Mark dirty first so an exception (including a log mutation) rolls back everything.
      persist();
      const next=P.normalize(fn(s));next.revision=s.revision+1;next.stamp=crypto.randomUUID();
      assert(scope()===owner,'Account or Sheet changed. No changes saved.');
      DB.smartMeals={scope:owner,plan:next,publishedStamp:DB.smartMeals?.publishedStamp||'',publishedHash:DB.smartMeals?.publishedHash||''};
      return next;
    },{verifyWrites:true});
  }
  function log(owner,revision,id){
    return mutate(owner,revision,s=>{
      const e=s.entries.find(x=>x.id===id);
      assert(e?.status==='planned'&&e.day<=todayStr(),'Confirm only on the meal date or later.');
      const payload=P.confirmPayload(e);
      assert(!T('FoodEntries')[payload.id]&&!FutureFood.pending(payload.id)&&!Object.values(T('FoodEntries')).some(x=>x.clientRequestId===payload.clientRequestId),'This meal already exists in the food log. Review the existing entry; do not log it again.');
      const result=CT.addentry(payload);
      assert(result.status==='ok'&&!result.duplicate&&result.entry?.id===payload.id&&!!T('FoodEntries')[payload.id],'Food log did not accept this meal.');
      e.status='logged';return s;
    });
  }
  // Separate shared handoff tabs in the same verified Sheet. The agent owns Draft,
  // the phone owns Current. No tab creation or existing CT table mutations here.
  const sharedRange=tab=>SHEETS+encodeURIComponent(SHEET_ID())+'/values/'+encodeURIComponent("'"+tab+"'!A1:A50");
  const checkRevision=(owner,revision,stamp)=>assert(scope()===owner&&!TrackerStore.locked()&&state().revision===revision&&state().stamp===stamp,'Account or draft changed. Reopen Meal Planner.');
  async function getShared(tab,owner,revision,stamp,empty=false){
    checkRevision(owner,revision,stamp);
    const sheet=SHEET_ID(),data=await gfetch(sharedRange(tab),{},10000);
    checkRevision(owner,revision,stamp);assert(SHEET_ID()===sheet,'Sheet changed.');
    const rows=data?.values||[];
    assert(rows.length<=50&&rows.every(row=>Array.isArray(row)&&row.length===1&&typeof row[0]==='string'),'Shared draft has invalid cells.');
    assert(empty||rows.length,'Shared draft is empty. Ask your coach to prepare CT_MealPlannerDraft.');
    return rows.map(row=>row[0]).join('');
  }
  async function readShared(owner,revision){
    return getShared('CT_MealPlannerDraft',owner,revision,state().stamp);
  }
  const digest=async raw=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw)))).map(x=>x.toString(16).padStart(2,'0')).join('');
  let publishing=false;
  async function publish(owner,revision){
    assert(!publishing,'Already publishing this handoff.');
    const s=state(),stamp=s.stamp,raw=P.exportDraft(s),tab='CT_MealPlannerCurrent';
    checkRevision(owner,revision,stamp); publishing=true;
    try{
      const prior=await getShared(tab,owner,revision,stamp,true);
      if(prior!==raw){
        if(prior){
          let old;try{old=JSON.parse(prior)}catch{throw Error('Shared current plan is unreadable. Ask your coach to review it.');}
          assert(old.format==='fitco-meal-plan-v1'&&old.baseStamp===DB.smartMeals?.publishedStamp&&old.baseStamp===old.plan?.stamp&&await digest(prior)===DB.smartMeals?.publishedHash,'Another planner has published a different current plan. Ask your coach to reconcile it; no overwrite was made.');
        }
        const chars=Array.from(raw),values=[];for(let i=0;i<chars.length;i+=10000)values.push([chars.slice(i,i+10000).join('')]);
        assert(values.length<=50,'Handoff is too large. Archive older planned meals.');
        while(values.length<50)values.push(['']);
        checkRevision(owner,revision,stamp);
        // RAW prevents imported recipe text from becoming spreadsheet formulas.
        await gfetch(sharedRange(tab)+'?valueInputOption=RAW',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({values})},15000);
        const got=await getShared(tab,owner,revision,stamp,true);
        assert(got===raw,'Shared handoff readback did not match. Reopen and review before retrying.');
      }
      // Record the last proven publication without creating a new content revision.
      const publishedHash=await digest(raw);
      TrackerStore.batch(()=>{
        checkRevision(owner,revision,stamp);assert(!TrackerStore.locked(),'Storage is locked.');
        persist();DB.smartMeals={scope:owner,plan:s,publishedStamp:stamp,publishedHash};
      },{verifyWrites:true});
      return true;
    }finally{publishing=false;}
  }
  const fmtQty=n=>Number(n.toFixed(3)).toLocaleString('en-US',{maximumFractionDigits:3});
  const fmtShopQty=(n,u)=>{if(u!=='oz'&&u!=='lb'||n<0.02)return fmtQty(n);const q=Math.round(n*4)/4;return (Math.abs(n-q)<0.015?q:Number(n.toFixed(2))).toLocaleString('en-US',{maximumFractionDigits:2});};
  const fmtN=n=>Math.round(n).toLocaleString('en-US');
  const label=(r)=>MEAL_NAME[r]||r;
  const opt=(v,t,select)=>'<option value="'+esc(v)+'"'+(v===select?' selected':'')+'>'+esc(t)+'</option>';
  const mealOptions=v=>P.meals.map(m=>opt(m,label(m),v)).join('');
  const unitOptions=v=>Object.keys(P.units).map(u=>opt(u,u,v)).join('');
  const b=(cmd,t,id='',cls='soft')=>'<button class="btn '+cls+' sm" type="button" data-sm="'+cmd+'"'+(id?' data-id="'+esc(id)+'"':'')+'>'+esc(t)+'</button>';
  const field=(label,id,type,value='',extra='')=>'<label>'+esc(label)+'<input class="in" id="'+id+'" type="'+type+'" value="'+esc(String(value??''))+'" '+extra+'></label>';
  function panel(day){
    if(!enabled())return '';
    try{
      const s=state(),count=s.entries.filter(e=>e.day===day&&e.status==='planned').length;
      return '<section class="card glass smp-launch"><div><h3>Meal Planner</h3><p class="muted small">'+(count?count+' planned for this day · not logged':'Recipes, flexible batches & grocery list')+'</p></div><button class="btn sm" data-smart-meals>Open planner</button></section>';
    }catch{return '';}
  }
  document.addEventListener('click',e=>{if(e.target.closest('[data-smart-meals]')&&enabled())open(UI.day)});
  function open(start){
    let owner=scope(),s;
    try{s=state()}catch(e){showBanner(e.message,null,true);return}
    let week=s.windowStart||start||todayStr(),tab='plan',screen='',editId='',preview=null,importRaw='',loading=false,publishBusy=false;
    const noteDrafts=new Map();
    const w=openSheet('Meal Planner','<div class="smp" data-flag="smartMealPlanner"><div class="smp-status" role="status" aria-live="polite"></div><div class="smp-body"></div></div>');
    const body=w.querySelector('.smp-body'),status=w.querySelector('.smp-status');
    const active=()=>w.isConnected&&SHEETSTACK.at(-1)===w&&owner&&scope()===owner;
    const error=e=>{status.textContent=e?.message||String(e);status.className='smp-status smp-error';};
    function note(m=''){status.textContent=m;status.className='smp-status';}
    const get=id=>w.querySelector('#'+id);
    const val=id=>get(id).value;
    const numeric=(id,optional=false)=>{const v=val(id).trim();if(optional&&!v)return null;assert(v!==''&&Number.isFinite(Number(v)),'Enter all required quantities and nutrition values.');return Number(v)};
    function save(fn,msg){
      assert(active(),'Account or access changed. Reopen Meal Planner.');
      s=mutate(owner,s.revision,x=>P.selectWeek(fn(x),week));note(msg);screen='';preview=null;
      render();draw();
    }
    const range=()=>esc(week)+' – '+esc(P.shift(week,6));
    const top=()=>{w.querySelector('.sheet').scrollTop=0;};
    function nav(){return '<div class="smp-tabs" aria-label="Meal planner sections">'+[['plan','Plan'],['shop','Groceries'],['recipes','Recipes'],['share','Advanced']].map(([k,t])=>'<button type="button" class="btn sm '+(tab===k?'':'soft')+'" aria-pressed="'+(tab===k)+'" data-sm="tab" data-id="'+k+'">'+t+'</button>').join('')+'</div>'}
    function weekBar(){return '<div class="smp-week">'+b('prev','‹ 7 days')+'<label>Week starting<input class="in" type="date" id="sm-week" value="'+esc(week)+'"></label>'+b('next','7 days ›')+'</div><div class="muted small">'+range()+'</div>'}
    function planView(){
      let h=weekBar()+'<section class="smp-day smp-coach"><h3>Plan with your coach</h3><p class="muted small">Tell your coach what sounds good. They can build the recipes and shopping list for you.</p>'+
        '<label>What should we plan?<textarea class="in" id="sm-notes" rows="3" maxlength="3000" placeholder="Family suppers for this week, lunches, what you have">'+esc(noteDrafts.get(week)??P.notesForWeek(s,week))+'</textarea></label>'+
        '<div class="smp-coach-steps">'+b('requestPlan','1. Share with coach','','')+b('reviewDraft','2. Review coach plan')+b('goGroceries','3. Shopping list')+'</div>'+
        '<p class="muted small">Sharing sends your preferences and plan to your tracker Sheet. Your coach can pick it up from there. Nothing is logged or applied automatically.</p>'+
        '<div class="smp-actions">'+b('notes','Save notes just here')+'</div></section>'+
        '<div class="smp-actions">'+b('schedule','Add batch')+b('today','Today')+'</div><p class="muted small">Only explicitly logged meals count as eaten.</p>';
      const entries=P.inWeek(s,week);
      for(let i=0;i<7;i++){
        const d=P.shift(week,i),es=entries.filter(e=>e.day===d),t=P.daily(s,d),target=targetsFor(d);
        const available=target?.kcal==null?'':Math.round(target.kcal-t.kcal);
        h+='<article class="smp-day"><div class="smp-day-head"><strong>'+esc(longDate(d))+'</strong><span class="muted small">'+(es.some(e=>e.status==='planned')?fmtN(t.kcal)+' planned kcal'+(t.unknown?' + unknown':''):es.some(e=>e.status==='grocery-only')?'Shopping only':'No meals planned')+'</span></div>';
        if(es.some(e=>e.status==='planned')){
          h+='<div class="muted small">'+(t.unknown?'Nutrition incomplete · ':'')+'P '+fmtN(t.protein)+' · C '+fmtN(t.carbs)+' · F '+fmtN(t.fat)+(available!==''?' · Target '+fmtN(target.kcal)+' kcal':'')+'</div>';
        }
        if(es.some(e=>e.status==='planned'||e.status==='grocery-only')){
          const food=readDay(d),existing=(food.plannedTotals||food.totals).kcal;
          // Grocery-only cards contribute ingredients, never additional nutrition.
          // Existing booked Food rows already contribute to the forecast.
          if(!t.unknown&&target?.kcal!=null)h+='<div class="muted small">'+fmtN(existing)+(food.plannedTotals?' in Food (incl. booked)':' in Food log')+' · '+(target.kcal-existing-t.kcal>=0?fmtN(target.kcal-existing-t.kcal)+' kcal unallocated':fmtN(existing+t.kcal-target.kcal)+' kcal above target if all planned meals are eaten')+'</div>';
        }
        for(const e of es){
          h+='<div class="smp-entry"><div><b>'+esc(e.recipe.name)+'</b><div class="muted small">'+esc(label(e.meal))+' · '+fmtQty(e.portions)+' portion'+(e.portions===1?'':'s')+' · '+(e.status==='planned'?(e.recipe.nutrition?fmtN(e.recipe.nutrition.kcal*e.portions)+' kcal · planned':'Nutrition not entered · planned'):e.status==='logged'?'Logged via planner':e.status==='grocery-only'?'Shopping only · cannot log':'Skipped')+'</div></div>';
          if(e.status==='planned')h+='<div class="smp-actions">'+(d<=todayStr()&&e.recipe.nutrition?b('log','Confirm eaten',e.id,''):'')+b('editMeal','Move / swap',e.id)+b('markGrocery','Shopping only',e.id)+b('skip','Skip',e.id)+b('deleteMeal','Remove',e.id)+'</div>';
          if(e.status==='grocery-only')h+='<div class="smp-actions">'+b('removeGrocery','Remove from shopping',e.id)+'</div>';
          if(e.status==='skipped')h+='<div class="smp-actions">'+b('restore','Restore',e.id)+'</div>';
          h+='</div>';
        }
        h+='</article>';
      }
      return h;
    }
    function recipeView(){
      let h='<div class="smp-actions">'+b('newRecipe','New recipe','','')+'</div><p class="muted small">Save recipes with the ingredient quantities for one full batch and verified nutrition per portion. Changes apply to new batches, not previously scheduled meals.</p>';
      if(!s.recipes.length)h+='<p>No recipes yet. Add one or import a coach draft.</p>';
      for(const r of s.recipes.slice().sort((a,b)=>a.name.localeCompare(b.name))){
        h+='<article class="smp-day"><div class="smp-day-head"><strong>'+esc(r.name)+'</strong><span class="muted small">'+esc(label(r.meal))+'</span></div><div class="muted small">'+r.yield+' portions · '+r.rating+'/5'+(r.nutrition?' · '+fmtN(r.nutrition.kcal)+' kcal/portion':' · Nutrition not entered')+'</div><div class="smp-ingredients">'+r.ingredients.map(P.householdIngredient).map(i=>esc(i.name)+' · '+fmtShopQty(i.amount,i.unit)+' '+esc(i.unit)).join('<br>')+'</div>'+(r.notes?'<p class="muted small">'+esc(r.notes)+'</p>':'')+'<div class="smp-actions">'+b('recipeSchedule','Plan batch',r.id,'')+b('editRecipe','Edit',r.id)+b('removeRecipe','Remove recipe',r.id)+'</div></article>';
      }
      return h;
    }
    function ingredientRow(i={name:'',amount:'',unit:'each',pack:''}){
      return '<div class="smp-ingredient"><label>Ingredient<input class="in" data-i="name" maxlength="100" value="'+esc(i.name)+'" placeholder="Ground chicken"></label><div class="smp-grid3"><label>Batch amount<input class="in" data-i="amount" type="number" min="0.001" step="any" value="'+esc(i.amount)+'"></label><label>Unit<select class="in" data-i="unit">'+unitOptions(i.unit)+'</select></label><label>Pack size (optional)<input class="in" data-i="pack" type="number" step="any" min="0.001" value="'+esc(i.pack??'')+'"></label></div>'+b('removeIngredient','Remove ingredient')+'</div>';
    }
    function recipeForm(){
      const r=s.recipes.find(x=>x.id===editId)||{name:'',meal:'lunch',yield:6,rating:3,notes:'',tuna:false,ingredients:[],nutrition:null};
      const n=r.nutrition||{};
      return '<h3>'+ (editId?'Edit recipe':'New recipe')+'</h3>'+field('Recipe name','sm-name','text',r.name,'maxlength="100" required')+'<div class="smp-grid2"><label>Meal<select class="in" id="sm-meal">'+mealOptions(r.meal)+'</select></label>'+field('Batch yield (portions)','sm-yield','number',r.yield,'min="1" max="30" step="1"')+'</div><div class="smp-grid2">'+field('Rating (1–5)','sm-rating','number',r.rating,'min="1" max="5" step="1"')+'<label class="smp-check"><input type="checkbox" id="sm-tuna" '+(r.tuna?'checked':'')+'> Contains tuna</label></div><h4>Batch ingredients</h4><p class="muted small">Use package or household units. Pack size uses the same unit as the batch amount.</p><div id="sm-ingredients">'+(r.ingredients.length?r.ingredients:[{}]).map(i=>ingredientRow(Object.keys(i).length?i:undefined)).join('')+'</div>'+b('addIngredient','Add ingredient')+
      '<h4>Nutrition per portion</h4><p class="muted small">Use label-verified or measured recipe totals. Leave all four blank until known; the recipe can still be planned and shopped, but not logged.</p><div class="smp-grid2">'+field('Calories','sm-kcal','number',n.kcal,'min="0" step="any"')+field('Protein (g)','sm-protein','number',n.protein,'min="0" step="any"')+field('Carbs (g)','sm-carbs','number',n.carbs,'min="0" step="any"')+field('Fat (g)','sm-fat','number',n.fat,'min="0" step="any"')+'</div>'+field('Cooked portion weight (oz, optional)','sm-weight','number',n.weightOz,'min="0.1" step="any"')+'<label>Preparation / preferences<textarea class="in" id="sm-recipe-notes" maxlength="1500" rows="3">'+esc(r.notes)+'</textarea></label><div class="smp-actions">'+b('saveRecipe','Save recipe','','')+b('cancel','Cancel')+'</div>';
    }
    function collectRecipe(){
      const ingredients=[...w.querySelectorAll('.smp-ingredient')].map(el=>{
        const read=k=>el.querySelector('[data-i="'+k+'"]').value.trim();
        const name=read('name'),amount=read('amount'),pack=read('pack');
        if(!name&&!amount&&!pack)return null;
        assert(name&&amount,'Enter an ingredient name and batch amount.');
        return {name,amount:Number(amount),unit:read('unit'),pack:pack?Number(pack):null};
      }).filter(Boolean);
      const macro=['kcal','protein','carbs','fat'],filled=macro.filter(k=>val('sm-'+k).trim()!=='');
      assert(!filled.length||filled.length===4,'Enter all four nutrition values or leave all blank.');
      const nutrition=filled.length?Object.fromEntries([...macro.map(k=>[k,numeric('sm-'+k)]),['weightOz',numeric('sm-weight',true)]]):null;
      return P.recipe({id:editId||crypto.randomUUID(),name:val('sm-name'),meal:val('sm-meal'),yield:numeric('sm-yield'),rating:numeric('sm-rating'),notes:val('sm-recipe-notes'),tuna:get('sm-tuna').checked,ingredients,nutrition});
    }
    function scheduleForm(){
      const e=screen==='editMeal'&&s.entries.find(x=>x.id===editId),r=e?.recipe||s.recipes.find(x=>x.id===editId)||P.suggest(s,'lunch',week)[0]||s.recipes[0];
      if(!r)return '<p>Add or import a recipe first.</p>'+b('tab','Recipes','recipes');
      const choices=e?[{...e.recipe,id:'__snapshot__'},...s.recipes]:s.recipes;
      return '<h3>'+(e?'Move or swap meal':'Plan a batch')+'</h3><label>Recipe<select class="in" id="sm-recipe">'+choices.map(x=>opt(x.id,x.name+(x.id==='__snapshot__'?' (scheduled version)':''),e?'__snapshot__':r.id)).join('')+'</select></label>'+field('First date','sm-date','date',e?.day||week)+'<div class="smp-grid2"><label>Meal<select class="in" id="sm-meal">'+mealOptions(e?.meal||r.meal)+'</select></label>'+field('Portions per meal','sm-portions','number',e?.portions||1,'min="0.25" max="10" step="0.25"')+'</div>'+(!e?field('Repeat consecutive days','sm-days','number',r.tuna?1:Math.min(14,r.yield),'min="1" max="14" step="1"'):'')+'<p class="muted small" id="sm-batch-hint"></p><div class="smp-actions">'+(!e?b('suggest','Suggest a different recipe'):'')+b('saveSchedule',e?'Save meal':'Add planned meals','','')+b('cancel','Cancel')+'</div>';
    }
    function selectedRecipe(){
      const chosen=val('sm-recipe');return chosen==='__snapshot__'?s.entries.find(x=>x.id===editId)?.recipe:s.recipes.find(r=>r.id===chosen);
    }
    function batchHint(){
      if(!get('sm-batch-hint'))return;
      const r=selectedRecipe();if(!r)return;const p=Number(val('sm-portions')),d=get('sm-days')?Number(val('sm-days')):1;
      if(!(p>0&&d>0)){get('sm-batch-hint').textContent='Enter positive portions and days.';return;}
      const count=p*d;get('sm-batch-hint').textContent=fmtQty(count)+' portions planned · Recipe makes '+r.yield+(count===r.yield?' · one full batch':count<r.yield?' · '+fmtQty(r.yield-count)+' portions of a full batch unallocated':' · '+fmtQty(count/r.yield)+ ' batches')+(r.nutrition?' · '+fmtN(r.nutrition.kcal*p)+' kcal/meal':' · nutrition not entered');
    }
    function groceriesView(){
      const rows=P.shoppingRows(s,week);
      let h=weekBar()+'<p class="muted small">Includes scheduled, grocery-only and planner-logged meals for this week. Skipped meals are excluded. Enter how much you already have; package rounding and surplus update automatically. Weights are shown in ounces or pounds; household volume stays in cups, tablespoons or teaspoons. No automatic pantry inventory.</p>';
      if(!rows.length)return h+'<p>No ingredients in this week’s plan.</p>'+b('tab','Plan meals','plan');
      for(let j=0;j<rows.length;j++){
        const r=rows[j];h+='<article class="smp-day"><div class="smp-day-head"><strong>'+esc(r.name)+'</strong><b>'+fmtShopQty(r.purchase,r.unit)+' '+esc(r.unit)+' to buy</b></div><div class="muted small">Needed '+fmtShopQty(r.needed,r.unit)+' '+esc(r.unit)+(r.packs!=null?' · '+r.packs+' × '+fmtShopQty(r.pack,r.unit)+' '+esc(r.unit)+' pack'+(r.packs===1?'':'s'):'')+(r.conflict?' · Conflicting pack sizes; choose manually':'')+(r.surplus>0?' · '+fmtShopQty(r.surplus,r.unit)+' '+esc(r.unit)+' surplus':'')+'</div><div class="muted small">'+esc(r.sources.join(', '))+'</div><div class="smp-stock"><label>Already have ('+esc(r.unit)+')<input class="in" id="sm-stock-'+j+'" type="number" step="any" min="0" value="'+esc(String(r.have))+'"></label>'+b('stock','Apply',String(j))+b('haveAll','Have enough',String(j))+'</div></article>';
      }
      return h+'<textarea class="in" id="sm-list" rows="5" readonly aria-label="Shopping list">'+esc(shoppingText(rows))+'</textarea>'+b('copyList','Copy shopping list','','');
    }
    function shoppingText(rows){return rows.filter(r=>r.buy>1e-7).map(r=>r.name+' — '+fmtShopQty(r.purchase,r.unit)+' '+r.unit+(r.packs!=null?' ('+r.packs+' × '+fmtShopQty(r.pack,r.unit)+' '+r.unit+' pack'+(r.packs===1?'':'s')+')':'')+(r.conflict?' (check package size)':'')).join('\n')||'Nothing to buy for this plan.'}
    function reviewCard(){
      if(!preview)return '';
      const es=preview.entries.filter(e=>e.status==='planned'||e.status==='grocery-only').slice().sort((a,b)=>a.day.localeCompare(b.day));
      return '<article class="smp-day"><h4>Review draft</h4><p>'+preview.recipes.length+' recipes · '+es.filter(e=>e.status==='planned').length+' planned meals · '+es.filter(e=>e.status==='grocery-only').length+' shopping-only cards</p>'+
        (preview.windowStart?'<p class="muted small">Week starting '+esc(longDate(preview.windowStart))+'</p>':'')+
        '<div class="smp-ingredients">'+es.map(e=>esc(e.day+' · '+label(e.meal)+' · '+e.recipe.name+' · '+fmtQty(e.portions)+' portions'+(e.status==='grocery-only'?' · shopping only':''))).join('<br>')+'</div>'+
        '<p class="muted small">Replaces the local draft and recipe library. Confirmed and skipped meals must remain unchanged. No Food log rows are created.</p>'+
        '<p class="muted small">Already booked in Food? Save new or changed planned cards as shopping only. They never count as additional calories and cannot be confirmed as eaten.</p>'+
        b('applyGroceries','Save groceries only','','')+
        b('applyImport','Apply reviewed draft')+
        '<label>Shopping list preview (no changes)</label><textarea class="in" id="sm-preview-list" rows="5" readonly>'+esc(shoppingText(P.shoppingRows(preview,preview.windowStart||week)))+'</textarea>'+b('copyPreviewList','Copy shopping list')+'</article>';
    }
    function coachReviewView(){
      return '<h3>Review your coach’s plan</h3>'+reviewCard()+b('cancel','Back to plan');
    }
    function shareView(){
      return '<p>Use one shared draft in the tracker Sheet. Publish your current plan to <b>CT_MealPlannerCurrent</b>; your coach prepares the next plan in <b>CT_MealPlannerDraft</b>. Fetch it, review, then apply. Use Save groceries only for already-booked meals. The draft never writes food entries or changes targets.</p><p class="muted small">Local revision '+s.revision+' · Edits stay on this phone until published or exported. A stale coach draft is rejected.</p><div class="smp-actions">'+b('publish',publishBusy?'Publishing…':'Publish current plan','','')+b('fetchDraft',loading?'Fetching…':'Fetch coach draft','','')+b('export','Copy current handoff')+'</div><label>Or paste handoff JSON<textarea class="in" id="sm-import" rows="6" placeholder="Paste the coach’s FitCo meal-plan JSON">'+esc(importRaw)+'</textarea></label>'+b('preview','Review import')+
      reviewCard()+
      '<label>Current export (copy or share)<textarea class="in" id="sm-export" rows="4" readonly>'+esc(P.exportDraft(s))+'</textarea></label><div class="smp-actions">'+b('archive','Archive completed plans older than 60 days')+'</div><p class="muted small">Export a backup first; archiving removes old planner cards, not Food log history.</p>';
    }
    function draw(){
      if(!active()){body.textContent='Account or access changed. Close and reopen Meal Planner.';return;}
      body.innerHTML=nav()+(screen==='review'?coachReviewView():screen==='recipe'?recipeForm():screen==='schedule'||screen==='editMeal'?scheduleForm():tab==='recipes'?recipeView():tab==='shop'?groceriesView():tab==='share'?shareView():planView());
      batchHint();
    }
    function copy(id){
      const el=get(id);if(!el)return;
      const copyOwner=scope();assert(active()&&copyOwner===owner,'Account changed.');
      if(navigator.clipboard?.writeText)navigator.clipboard.writeText(el.value).then(()=>{if(active())note('Copied.');}).catch(()=>{if(active()){el.focus();el.select();note('Select and copy the text manually.');}});
      else{el.focus();el.select();note('Select and copy the text manually.');}
    }
    w.addEventListener('change',e=>{
      try{
        if(!active())return;
        if(e.target.id==='sm-week'){if(loading||publishBusy){e.target.value=week;return;}const next=e.target.value;try{P.shift(next,0)}catch(err){e.target.value=week;throw err;}week=next;preview=null;importRaw='';note();draw();}
        if(e.target.id==='sm-recipe'&&screen==='schedule'){const r=selectedRecipe();if(r){get('sm-meal').value=r.meal;get('sm-days').value=r.tuna?1:Math.min(14,r.yield);batchHint();}}
      }catch(err){error(err);}
    });
    w.addEventListener('input',e=>{if(!active())return;if(e.target.id==='sm-notes')noteDrafts.set(week,e.target.value);if(e.target.id==='sm-import'){importRaw=e.target.value;preview=null;for(const apply of w.querySelectorAll('[data-sm=applyImport],[data-sm=applyGroceries],[data-sm=copyPreviewList]'))apply.disabled=true;}if(['sm-days','sm-portions'].includes(e.target.id))batchHint();});
    w.addEventListener('click',async ev=>{
      const el=ev.target.closest('[data-sm]');if(!el||!active()||loading||publishBusy)return;
      const cmd=el.dataset.sm,id=el.dataset.id;note();
      try{
        if(cmd==='tab'||cmd==='goGroceries'){tab=cmd==='goGroceries'?'shop':id;screen='';preview=null;draw();top();return;}
        if(cmd==='prev'||cmd==='next'||cmd==='today'){week=cmd==='today'?todayStr():P.shift(week,cmd==='prev'?-7:7);preview=null;importRaw='';draw();top();return;}
        if(cmd==='cancel'){screen='';preview=null;importRaw='';draw();return;}
        if(cmd==='newRecipe'||cmd==='editRecipe'){screen='recipe';editId=id||'';draw();top();return;}
        if(cmd==='addIngredient'){assert(w.querySelectorAll('.smp-ingredient').length<30,'Maximum 30 ingredients.');get('sm-ingredients').insertAdjacentHTML('beforeend',ingredientRow());return;}
        if(cmd==='removeIngredient'){el.closest('.smp-ingredient').remove();return;}
        if(cmd==='saveRecipe'){const r=collectRecipe();save(x=>P.upsertRecipe(x,r),'Recipe saved. Existing scheduled meals are unchanged.');return;}
        if(cmd==='removeRecipe'){if(confirm('Remove this recipe from your library? Scheduled meals keep their recipe snapshots.'))save(x=>({...x,recipes:x.recipes.filter(r=>r.id!==id)}),'Recipe removed.');return;}
        if(cmd==='schedule'||cmd==='recipeSchedule'||cmd==='editMeal'){screen=cmd==='editMeal'?'editMeal':'schedule';tab='plan';editId=id||'';draw();top();return;}
        if(cmd==='suggest'){const date=val('sm-date'),target=targetsFor(date),existing=readDay(date).totals.kcal+P.daily(s,date).kcal,options=P.suggest(s,val('sm-meal'),date,target?.kcal==null?null:target.kcal-existing),old=val('sm-recipe'),index=options.findIndex(x=>x.id===old),r=options[(index+1)%options.length];assert(r,'No eligible recipe. Add another recipe or change the date.');get('sm-recipe').value=r.id;get('sm-days').value=r.tuna?1:Math.min(14,r.yield);batchHint();return;}
        if(cmd==='saveSchedule'){
          const r=selectedRecipe(),date=val('sm-date'),meal=val('sm-meal'),portions=numeric('sm-portions');
          assert(r,'Choose a recipe.');P.shift(date,0);
          if(screen==='editMeal')save(x=>P.modify(x,editId,e=>({...e,day:date,meal,portions,recipe:r})),'Meal updated.');
          else {const days=numeric('sm-days');assert(Number.isInteger(days)&&days>=1&&days<=14,'Choose 1–14 days.');const ids=Array.from({length:days},()=>crypto.randomUUID());
            const overlap=s.entries.some(e=>e.status!=='skipped'&&e.meal===meal&&e.day>=date&&e.day<=P.shift(date,days-1));
            if(overlap&&!confirm('Some selected days already have planned or logged planner meals in this meal slot. Add another meal anyway?'))return;
            if(date<week||date>P.shift(week,6))week=date;save(x=>P.schedule(x,r,date,days,meal,portions,ids),'Batch added to plan. Nothing logged.');}
          return;
        }
        if(cmd==='notes'){const notes=val('sm-notes');save(x=>P.setWeekNotes(x,week,notes),'Notes saved.');noteDrafts.delete(week);draw();return;}
        if(cmd==='markGrocery'){if(confirm('Already booked in Food? Keep this card for shopping only. It cannot log another meal or count additional planned calories.'))save(x=>P.modify(x,id,e=>({...e,status:'grocery-only'})),'Shopping-only card saved.');return;}
        if(cmd==='removeGrocery'){if(confirm('Remove this shopping-only card? Your existing food log is unchanged.'))save(x=>P.removeGrocery(x,id),'Shopping-only card removed.');return;}
        if(cmd==='deleteMeal'){if(confirm('Remove this planned meal? Nothing in your food log will change.'))save(x=>P.modify(x,id,()=>null),'Meal removed.');return;}
        if(cmd==='skip'){save(x=>P.modify(x,id,e=>({...e,status:'skipped'})),'Meal skipped.');return;}
        if(cmd==='restore'){save(x=>{const e=x.entries.find(e=>e.id===id);assert(e?.status==='skipped','Meal changed.');e.status='planned';return P.validateTuna(x);},'Meal restored.');return;}
        if(cmd==='log'){
          const e=s.entries.find(e=>e.id===id);
          assert(e?.status==='planned'&&e.day<=todayStr(),'Confirm only on the meal date or later.');
          if(!confirm('Log '+fmtQty(e.portions)+' portion(s) of '+e.recipe.name+' as eaten on '+e.day+'?'))return;
          tapAuth();s=log(owner,s.revision,id);note('Meal logged on this phone. Check Sync for upload.');render();draw();setTimeout(()=>syncNow('action'),30);return;
        }
        if(cmd==='stock'||cmd==='haveAll'){const r=P.shoppingRows(s,week)[Number(id)];assert(r,'Grocery list changed.');const amount=cmd==='haveAll'?Math.max(r.have,r.needed):numeric('sm-stock-'+id);assert(amount>=0&&amount<=100000,'Enter a valid amount.');save(x=>P.weeklyStock(x,week,r.name,r.unit,amount),'Grocery quantity updated.');return;}
        if(cmd==='copyList'){copy('sm-list');return;}
        if(cmd==='copyPreviewList'){assert(preview&&(screen==='review'||val('sm-import')===importRaw),'Review this exact draft first.');checkRevision(owner,s.revision,s.stamp);copy('sm-preview-list');return;}
        if(cmd==='export'){copy('sm-export');return;}
        if(cmd==='archive'){const cutoff=P.shift(todayStr(),-60);if(confirm('Archive logged, skipped and grocery-only planner cards and pantry amounts before '+cutoff+'? Your Food log and recipes are unchanged. Export a backup first if desired.'))save(x=>({...x,entries:x.entries.filter(e=>e.status==='planned'||e.day>=cutoff),stock:x.stock.filter(v=>v.week>=cutoff)}),'Old completed planner cards archived.');return;}
        if(cmd==='preview'){importRaw=val('sm-import');preview=P.previewImport(importRaw,s);draw();return;}
        if(cmd==='publish'||cmd==='requestPlan'){
          if(publishBusy)return;
          const request=cmd==='requestPlan',notes=request?val('sm-notes'):P.notesForWeek(s,week);
          if(!confirm('Share this recipe library and meal plan with anyone who already has access to your tracker Sheet? No actual food log is included.'))return;
          // Save the selected week and new preferences only after explicit Share consent.
          // If publishing fails, the local notes remain recoverable without changing the remote plan.
          if(P.notesForWeek(s,week)!==notes||s.windowStart!==week){
            s=mutate(owner,s.revision,x=>P.setWeekNotes(x,week,notes));render();
          }
          if(request)noteDrafts.delete(week);
          publishBusy=true;el.disabled=true;if(request&&get('sm-notes'))get('sm-notes').disabled=true;note('Publishing current plan…');
          try{await publish(owner,s.revision);if(active())note('Current plan published and verified. Your coach can read it.');}
          finally{publishBusy=false;if(active())draw();}return;
        }
        if(cmd==='fetchDraft'||cmd==='reviewDraft'){
          if(loading)return;
          const direct=cmd==='reviewDraft';
          if(direct)assert(s.windowStart===week&&val('sm-notes')===P.notesForWeek(s,week),'Share this week’s preferences with your coach first.');
          loading=true;el.disabled=true;if(direct&&get('sm-notes'))get('sm-notes').disabled=true;preview=null;importRaw='';note('Reading the shared draft…');
          try{const raw=await readShared(owner,s.revision);if(!active())return;const next=P.previewImport(raw,s);if(direct)assert(next.windowStart===week,'Coach draft is for another week. Share this week first.');importRaw=raw;preview=next;if(direct)screen='review';note('Draft fetched. Review before applying.');}
          finally{loading=false;if(active()){draw();if(direct&&screen==='review')top();}}return;
        }
        if(cmd==='applyImport'||cmd==='applyGroceries'){
          const direct=screen==='review';
          assert(preview&&(direct||val('sm-import')===importRaw),'Review this exact draft first.');
          const raw=importRaw,shopping=cmd==='applyGroceries';
          if(shopping&&!confirm('Save new or changed planned cards from this reviewed draft as shopping only? No new Food log rows or extra planned calories. Existing unchanged planned and completed cards are preserved.'))return;
          if(!shopping&&preview.entries.some(e=>e.status==='planned'&&!s.entries.some(old=>JSON.stringify(old)===JSON.stringify(e)))&&!confirm('Only apply as planned meals if they are not already booked in Food. If already booked, cancel and choose Save groceries only. Continue?'))return;
          if(preview.windowStart)week=preview.windowStart;
          if(direct||shopping)tab=shopping?'shop':'plan';
          save(x=>shopping?P.previewGroceriesOnly(raw,x):P.previewImport(raw,x),shopping?'Shopping list saved. Nothing logged.':'Coach draft applied. Nothing logged.');noteDrafts.delete(week);importRaw='';draw();if(direct||shopping)top();return;
        }
      }catch(err){if(active())error(err);}
    });
    const guard=()=>{if(w.isConnected&&scope()!==owner){body.textContent='Account or access changed. Close and reopen Meal Planner.';note();}};
    window.addEventListener('fitco-flags',guard);
    const observer=new MutationObserver(()=>{if(!w.isConnected){window.removeEventListener('fitco-flags',guard);observer.disconnect();}});
    observer.observe(document.body,{childList:true});
    draw();
  }
  return {panel,state,scope,mutate,log,readShared,publish};
})();

"""Private synthetic Smart Meal Planner acceptance; fake Google only."""
from pathlib import Path
import os
exec(Path(__file__).with_name('run.py').read_text().split('\nbad=ran=0\n')[0])
def planner_reload(phone):
    # Slow cloud/CI static asset reload, not an app readiness assertion.
    phone.pg.reload(timeout=20000);phone.wait(5000)
Phone.reload=planner_reload
def planner_eval(phone,code):
    frame=food(phone.pg);frame.wait_for_function("typeof window.__t==='function'",timeout=20000);return frame.evaluate("c=>__t(c)",code)
Eater.fj=planner_eval
out=Path(os.environ.get('FITCO_SHOTS','/tmp/meal-planner-shots'));out.mkdir(exist_ok=True)
with sync_playwright() as pw:
    b=launch(pw)
    f=Fake(flags={**STILL,'smartMealPlanner':True});p=Eater(b,f,w=390,h=844);p.fsetup();g=p.pg
    g.evaluate("FitcoShell.go('food')");p.wait(1500);x=food(g);js=p.fj
    # Dismiss the real first-visit What's new panel before interacting with Food.
    if x.locator('#fx[data-info] #fx-ok').count(): x.locator('#fx[data-info] #fx-ok').click()
    elif x.locator('#fx[data-info] .fx-x').count(): x.locator('#fx[data-info] .fx-x').click()
    print('scope',js('SmartMeals.scope()'),flush=True)
    assert x.locator('[data-smart-meals]').is_visible()
    full_width=lambda loc: loc.evaluate("e=>{const p=e.parentElement,c=getComputedStyle(p);return Math.abs(e.getBoundingClientRect().width-(p.clientWidth-parseFloat(c.paddingLeft)-parseFloat(c.paddingRight)))<=2}")
    assert full_width(x.locator('[data-smart-meals]')),'planner launch button fills card width'
    baseline=js("({rows:Object.keys(T('FoodEntries')).length,queue:QUEUE.length,eaten:readDay(todayStr()).totals.kcal})")
    x.click('[data-smart-meals]')
    x.click('[data-sm=tab][data-id=recipes]')
    x.click('[data-sm=newRecipe]')
    x.fill('#sm-name','Chicken & rice bowl')
    x.fill('#sm-yield','6')
    x.fill('[data-i=name]','Ground chicken')
    x.fill('[data-i=amount]','2')
    x.select_option('[data-i=unit]','lb')
    x.fill('[data-i=pack]','2')
    x.click('[data-sm=addIngredient]')
    x.locator('[data-i=name]').nth(1).fill('Rice');x.locator('[data-i=amount]').nth(1).fill('3');x.locator('[data-i=unit]').nth(1).select_option('cup')
    x.fill('#sm-kcal','400');x.fill('#sm-protein','35');x.fill('#sm-carbs','40');x.fill('#sm-fat','10');x.fill('#sm-weight','12')
    x.click('[data-sm=saveRecipe]')
    eq(js('SmartMeals.state().recipes.length'),1,'recipe saved')
    x.click('[data-sm=recipeSchedule]')
    eq(x.locator('#sm-days').input_value(),'6','batch yield default')
    x.click('[data-sm=saveSchedule]')
    eq(js('SmartMeals.state().entries.length'),6,'six meals planned')
    eq(js("({rows:Object.keys(T('FoodEntries')).length,queue:QUEUE.length,eaten:readDay(todayStr()).totals.kcal})"),baseline,'draft has no log side effects')
    print('PASS six days and no log side effects',flush=True)
    for theme in ['light','dark','amoled']:
        js("(localStorage.setItem('fitco-theme','%s'),applyTheme())"%theme)
        for width in [320,390,430]:
            g.set_viewport_size({'width':width,'height':844})
            p.wait(120)
            assert x.locator('.smp').evaluate("e=>e.scrollWidth<=e.clientWidth+1"),(theme,width,'overflow')
            if width==390:g.screenshot(path=str(out/f'plan-{theme}.png'))
    x.click('[data-sm=tab][data-id=shop]')
    assert 'Ground chicken — 2 lb (1 × 2 lb pack)' in x.locator('#sm-list').input_value()
    g.screenshot(path=str(out/'groceries.png'))
    x.locator('.smp-day',has_text='Ground chicken').locator('[data-sm=haveAll]').click()
    assert 'Ground chicken' not in x.locator('#sm-list').input_value()
    eq(js('SmartMeals.state().stock.length'),1,'pantry amount saved')
    print('PASS shopping list, package rounding, pantry',flush=True)
    x.click('[data-sm=tab][data-id=share]')
    draft=json.loads(x.locator('#sm-export').input_value());draft['plan']['notes']='Family supper Thursday'
    x.fill('#sm-import',json.dumps(draft));x.click('[data-sm=preview]');assert x.locator('[data-sm=applyImport]').is_visible()
    x.click('[data-sm=applyImport]');eq(js('SmartMeals.state().notes'),'Family supper Thursday','import')
    x.fill('#sm-import',json.dumps(draft));x.click('[data-sm=preview]')
    assert 'revision changed' in x.locator('.smp-status').inner_text()
    print('PASS reviewed import and stale revision rejection',flush=True)
    # Shared source on current fake Sheet. Single cell JSON (not real data).
    draft=json.loads(x.locator('#sm-export').input_value());draft['plan']['notes']='Shared coach update'
    f.add('CT_MealPlannerDraft');f.tabs['CT_MealPlannerDraft']=[[json.dumps(draft)]]
    x.click('[data-sm=fetchDraft]');x.locator('[data-sm=applyImport]').wait_for(timeout=10000)
    x.click('[data-sm=applyImport]');eq(js('SmartMeals.state().notes'),'Shared coach update','shared draft')
    print('PASS read-only shared draft',flush=True)
    f.add('CT_MealPlannerCurrent')
    x.click('[data-sm=publish]');x.locator('.smp-status',has_text='published and verified').wait_for(timeout=10000)
    shared=lambda: ''.join(r[0] for r in f.tabs['CT_MealPlannerCurrent'] if r and r[0])
    eq(json.loads(shared()),json.loads(x.locator('#sm-export').input_value()),'exact current publication')
    first=shared()
    # Changes can publish after an exact prior handoff. Foreign current blocks overwrite.
    x.click('[data-sm=tab][data-id=plan]');x.fill('#sm-notes','Update from phone');x.click('[data-sm=notes]')
    x.click('[data-sm=tab][data-id=share]');x.click('[data-sm=publish]');x.locator('.smp-status',has_text='published and verified').wait_for(timeout=10000)
    eq(json.loads(shared())['plan']['notes'],'Update from phone','subsequent current publication')
    # From the main Plan screen, the coach-first path saves notes and the week
    # in one explicit share, reviews a shared draft, then opens groceries.
    x.click('[data-sm=tab][data-id=plan]')
    assert x.locator('[data-sm=requestPlan]').is_visible() and x.locator('[data-sm=reviewDraft]').is_visible()
    before_local=js('JSON.stringify(SmartMeals.state())');before_shared=shared()
    x.fill('#sm-notes','More chicken; flexible family supper')
    p.no=True
    x.click('[data-sm=requestPlan]')
    p.no=False
    eq(js('JSON.stringify(SmartMeals.state())'),before_local,'cancel does not save preferences')
    eq(shared(),before_shared,'cancel never publishes')
    x.click('[data-sm=requestPlan]')
    x.locator('.smp-status',has_text='published and verified').wait_for(timeout=10000)
    eq(json.loads(shared())['plan']['notes'],'More chicken; flexible family supper','one-step share saves notes')
    eq(json.loads(shared())['plan']['windowStart'],x.locator('#sm-week').input_value(),'selected week published')
    before_local=js('JSON.stringify(SmartMeals.state())');before_shared=shared()
    x.click('[data-sm=requestPlan]')
    x.locator('.smp-status',has_text='published and verified').wait_for(timeout=10000)
    eq(js('JSON.stringify(SmartMeals.state())'),before_local,'unchanged share no revision churn')
    eq(shared(),before_shared,'unchanged share exact')
    f.tabs['CT_MealPlannerDraft']=[[json.dumps(draft)]] # deliberately stale revision
    x.click('[data-sm=reviewDraft]');x.locator('.smp-status',has_text='revision changed').wait_for(timeout=10000)
    assert x.locator('[data-sm=applyImport]').count()==0
    eq(js('JSON.stringify(SmartMeals.state())'),before_local,'stale direct review is read-only')
    direct=json.loads(shared());direct['plan']['notes']='Coach draft prepared'
    f.tabs['CT_MealPlannerDraft']=[[json.dumps(direct)]]
    x.click('[data-sm=reviewDraft]');x.locator('[data-sm=applyImport]').wait_for(timeout=10000)
    eq(js('JSON.stringify(SmartMeals.state())'),before_local,'preview does not apply')
    x.click('[data-sm=applyImport]')
    eq(js('SmartMeals.state().notes'),'Coach draft prepared','direct reviewed apply')
    x.locator('.smp-coach-steps [data-sm=goGroceries]').click()
    assert x.locator('#sm-list').is_visible()
    eq(js("({rows:Object.keys(T('FoodEntries')).length,queue:QUEUE.length,eaten:readDay(todayStr()).totals.kcal})"),baseline,'coach-first flow never writes food')
    eq(shared(),before_shared,'review/apply and groceries do not auto publish')
    print('PASS coach-first share, cancel, stale rejection, reviewed apply, grocery shortcut',flush=True)
    foreign=json.loads(shared());foreign['baseStamp']=foreign['plan']['stamp']='foreign'
    f.tabs['CT_MealPlannerCurrent']=[[json.dumps(foreign)]]
    x.click('[data-sm=tab][data-id=plan]');x.fill('#sm-notes','Do not overwrite');x.click('[data-sm=notes]')
    x.click('[data-sm=tab][data-id=share]');x.click('[data-sm=publish]');x.locator('.smp-status',has_text='different current plan').wait_for(timeout=10000)
    eq(json.loads(shared())['baseStamp'],'foreign','foreign current untouched')
    print('PASS explicit exact publication and conflicting writer refusal',flush=True)
    x.click('[data-sm=tab][data-id=plan]')
    assert x.locator('[data-sm=log]').count()==1,'only today can confirm'
    # Quota abort: DB failed write must preserve planner and actual log.
    js("window.origSet=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k===LS_DB)throw Error('quota');return window.origSet.call(this,k,v)}")
    x.locator('[data-sm=log]').first.click()
    js('Storage.prototype.setItem=window.origSet')
    eq(js("Object.keys(T('FoodEntries')).length"),baseline['rows'],'quota no food write')
    eq(js("SmartMeals.state().entries.filter(e=>e.status==='logged').length"),0,'quota no planner terminal state')
    print('PASS quota rollback',flush=True)
    # Confirm on phone A offline; exact ordinary food row must survive the queue
    # and be readable from an independent phone, with no second write.
    due=js("SmartMeals.state().entries.find(e=>e.day===todayStr()&&e.status==='planned').id")
    row_id='e_smartmeal_'+due
    staged=js("SmartMeals.state()")
    remote=lambda: [r[:] for r in f.tabs['CT_FoodEntries'][1:] if r and r[0]==row_id]
    eq(remote(),[],'no prior confirmed Sheet row')
    p.c.set_offline(True)
    eq(x.evaluate("()=>navigator.onLine"),False,'phone A offline')
    x.locator('[data-sm=log]').first.click()
    eq(js("SmartMeals.state().entries.filter(e=>e.status==='logged').length"),1,'explicit confirmation')
    eq(js("readDay(todayStr()).totals.kcal"),baseline['eaten']+400,'confirmed calories exactly')
    eq(js("Object.keys(T('FoodEntries')).length"),baseline['rows']+1,'single log row')
    assert x.locator('[data-sm=log]').count()==0
    print('PASS confirmed due only, exact calories, no duplicate button',flush=True)
    eq(remote(),[],'offline confirmation has not written the Sheet')
    assert js("QUEUE.some(o=>o.tab==='FoodEntries'&&o.key==="+json.dumps(row_id)+")"),'ordinary pending food write'
    p.c.set_offline(False)
    js('syncNow("action")')
    x.wait_for_function("()=>__t('QUEUE.length===0&&!SYNC.pending&&!META.lastError')",timeout=30000)
    eq(len(remote()),1,'exactly one confirmed row after reconnect')
    confirmed_remote=remote()
    q=Eater(b,f,w=390,h=844)
    q.openfood()
    qx=food(q.pg)
    qx.wait_for_function("id=>typeof __t==='function'&&__t('!!T(\"FoodEntries\")['+JSON.stringify(id)+']&&!SYNC.pending')",arg=row_id,timeout=30000)
    eq(q.fj("Number(T('FoodEntries')["+json.dumps(row_id)+"].kcal)"),400,'phone B reads exact confirmed calories')
    eq(q.fj("SmartMeals.state().entries.length"),0,'planner remains local to phone A')
    eq(len(remote()),1,'phone B read cannot duplicate the row')
    # Deliberately recreate the stale pre-confirm card on phone B in the synthetic
    # fixture. This does NOT assert concurrent writes are safe across devices.
    q.fj("SmartMeals.mutate(SmartMeals.scope(),SmartMeals.state().revision,()=>("+json.dumps(staged,separators=(',',':'))+"))")
    before_b=q.fj("JSON.stringify([SmartMeals.state(),T('FoodEntries'),QUEUE])")
    duplicate=q.fj("(()=>{try{SmartMeals.log(SmartMeals.scope(),SmartMeals.state().revision,"+json.dumps(due)+");return ''}catch(e){return e.message}})()")
    assert 'already exists' in duplicate,duplicate
    eq(q.fj("JSON.stringify([SmartMeals.state(),T('FoodEntries'),QUEUE])"),before_b,'stale confirmation did not change the draft, log or queue')
    q.fj('syncNow("action")')
    qx.wait_for_function("()=>__t('QUEUE.length===0&&!SYNC.pending&&!META.lastError')",timeout=30000)
    eq(remote(),confirmed_remote,'the original exact Sheet row is unchanged')
    q.reload();q.openfood()
    eq(q.fj("Number(T('FoodEntries')["+json.dumps(row_id)+"].kcal)"),400,'phone B reload preserves the exact food')
    eq(remote(),confirmed_remote,'phone B reload did not re-upload')
    eq(q.err,[],'second phone errors');q.c.close()
    print('PASS two phones: offline due confirmation, exact sync readback, stale card rejection and reload',flush=True)
    x.locator('.sheet-head button').last.click()
    p.wait(800)
    p.reload();g.evaluate("FitcoShell.go('food')");p.wait(1500);x=food(g);js=p.fj
    eq(js("SmartMeals.state().entries.length"),6,'reload durable')
    eq(js("SmartMeals.state().stock.length"),1,'stock durable')
    eq(js("SmartMeals.state().entries.filter(e=>e.status==='logged').length"),1,'logged marker durable')
    js("localStorage.setItem('fitco-flags',JSON.stringify({...loadJSON('fitco-flags'),smartMealPlanner:false}));render()")
    eq(x.locator('[data-smart-meals]').count(),0,'OFF hidden')
    eq(js("readDay(todayStr()).totals.kcal"),baseline['eaten']+400,'OFF preserves log')
    js("localStorage.setItem('fitco-flags',JSON.stringify({...loadJSON('fitco-flags'),smartMealPlanner:true}));render()")
    assert x.locator('[data-smart-meals]').is_visible()
    eq(js("SmartMeals.state().entries.length"),6,'ON restores draft')
    eq(js("(()=>{const old=localStorage.getItem('fitco-flags-owner');try{localStorage.setItem('fitco-flags-owner',JSON.stringify('other@example.test'));let blocked=false;try{SmartMeals.state()}catch{blocked=true}return [SmartMeals.panel(UI.day)==='',blocked]}finally{localStorage.setItem('fitco-flags-owner',old)}})()"),[True,True],'wrong owner blocked and hidden')
    print('PASS reload, OFF/ON, account isolation',flush=True)
    # First-use reconciliation of an old coach draft: ordinary Food already has
    # a booked row, while genuine local planner cards must stay unchanged.
    x.click('[data-smart-meals]')
    x.click('[data-sm=tab][data-id=share]')
    original=json.loads(x.locator('#sm-export').input_value())
    grocery_date=js("SmartMeals.state().windowStart")
    new_entry=json.loads(json.dumps(original['plan']['entries'][0]))
    new_entry.update(id='already-booked-card',day=grocery_date,meal='snack',status='planned')
    new_entry['recipe']['ingredients'].append({'name':'Metric cheese fixture','amount':113.4,'unit':'g','pack':227})
    # Actual fake ordinary Food row, using ordinary CT add path, not smartmeal ID.
    payload={'id':'ordinary-booked-row','clientRequestId':'ordinary-booked-row','day':grocery_date,'meal':'snack','grams':100,'unit':'portion','food':{'id':'booked-fixture-food','name':'Chicken bowl booked','p100':35,'c100':40,'f100':10,'kcal100':400,'servingGrams':100,'servingLabel':'1 portion'}}
    js("CT.addentry("+json.dumps(payload)+")")
    # Wait until normal queued upload settles before testing no additional writes.
    js('syncNow("action")')
    x.wait_for_function("()=>__t('QUEUE.length===0&&!SYNC.pending&&!META.lastError')",timeout=30000)
    actual_before=js("JSON.stringify(T('FoodEntries'))")
    shared_before=json.dumps(f.tabs['CT_MealPlannerCurrent'])
    proposed=json.loads(json.dumps(original));proposed['plan']['entries'].append(new_entry)
    f.tabs['CT_MealPlannerDraft']=[[json.dumps(proposed)]]
    x.click('[data-sm=fetchDraft]')
    x.locator('[data-sm=applyGroceries]').wait_for(timeout=10000)
    for selector in ['applyGroceries','applyImport','copyPreviewList']:
        assert full_width(x.locator('[data-sm='+selector+']')),'full-width review action '+selector
    assert 'Ground chicken' in x.locator('#sm-preview-list').input_value()
    assert 'Metric cheese fixture — 8 oz (1 × 8 oz pack)' in x.locator('#sm-preview-list').input_value()
    eq(js("SmartMeals.state()"),original['plan'],'read-only grocery preview')
    p.no=True
    x.click('[data-sm=applyGroceries]');p.no=False
    eq(js("SmartMeals.state().entries.length"),6,'cancel grocery-only choice preserves local draft')
    x.click('[data-sm=applyGroceries]')
    eq(js("SmartMeals.state().entries.find(e=>e.id==='already-booked-card').status"),'grocery-only','explicit shopping-only conversion')
    eq(js("SmartMeals.state().entries.filter(e=>e.status==='planned').length"),5,'genuine planned cards preserved')
    eq(js("JSON.stringify(T('FoodEntries'))"),actual_before,'food rows unchanged on apply')
    eq(json.dumps(f.tabs['CT_MealPlannerCurrent']),shared_before,'no auto publish')
    assert 'Ground chicken' in x.locator('#sm-list').input_value()
    assert full_width(x.locator('[data-sm=copyList]')),'shopping list copy action fills width'
    metric=x.locator('.smp-day',has_text='Metric cheese fixture')
    assert 'Already have (oz)' in metric.inner_text() and 'Metric cheese fixture — 8 oz' in x.locator('#sm-list').input_value()
    metric.locator('input').fill('2');metric.locator('[data-sm=stock]').click()
    assert x.locator('.smp-day',has_text='Metric cheese fixture').locator('input').input_value()=='2'
    eq(js("SmartMeals.state().stock.find(s=>s.name==='Metric cheese fixture').unit"),'oz','stock display unit saved with matching dimension')
    eq(js("JSON.stringify(T('FoodEntries'))"),actual_before,'unit presentation and stock leave food log alone')
    x.click('[data-sm=tab][data-id=plan]')
    card=x.locator('.smp-entry',has_text='Shopping only · cannot log')
    assert card.count()==1 and card.locator('[data-sm=log]').count()==0
    refusal=js("(()=>{try{SmartMeals.log(SmartMeals.scope(),SmartMeals.state().revision,'already-booked-card');return ''}catch(e){return e.message}})()")
    assert 'Confirm only' in refusal
    eq(js("JSON.stringify(T('FoodEntries'))"),actual_before,'forced confirm leaves food unchanged')
    x.locator('.sheet-head button').last.click()
    p.reload();g.evaluate("FitcoShell.go('food')");p.wait(1500);x=food(g);js=p.fj
    eq(js("SmartMeals.state().entries.find(e=>e.id==='already-booked-card').status"),'grocery-only','reload preserves shopping-only marker')
    print('PASS legacy booked draft shopping-only preview, explicit save, no duplicate log, genuine plan preserved and reload',flush=True)
    # Per-week supper notes: legacy active note stays on its own week, navigation
    # alone never writes, an unsaved draft stays scoped while the planner is open,
    # and explicitly saved weeks survive reopening and reload.
    x.click('[data-smart-meals]')
    first_week=x.locator('#sm-week').input_value()
    next_week=js("FitMealPlanner.shift("+json.dumps(first_week)+",7)")
    prev=js("JSON.stringify(SmartMeals.state())")
    food_before=js("JSON.stringify(T('FoodEntries'))")
    shared_before=json.dumps(f.tabs['CT_MealPlannerCurrent'])
    x.click('[data-sm=next]')
    eq(x.locator('#sm-notes').input_value(),'','new week starts blank')
    eq(x.locator('#sm-week').input_value(),next_week,'next week selected')
    eq(js("JSON.stringify(SmartMeals.state())"),prev,'navigation does not save')
    x.fill('#sm-notes','Second week only')
    x.click('[data-sm=prev]')
    first_note=x.locator('#sm-notes').input_value()
    assert first_note and first_note!='Second week only'
    x.click('[data-sm=next]')
    eq(x.locator('#sm-notes').input_value(),'Second week only','unsaved notes scoped to week while open')
    x.click('[data-sm=notes]')
    x.click('[data-sm=prev]')
    eq(x.locator('#sm-notes').input_value(),first_note,'prior saved week restored')
    # Date picker path and stale draft guard before sharing another week.
    third_week=js("FitMealPlanner.shift("+json.dumps(first_week)+",14)")
    x.fill('#sm-week',third_week)
    eq(x.locator('#sm-notes').input_value(),'','date picker new week starts blank')
    x.click('[data-sm=reviewDraft]')
    assert 'Share this week' in x.locator('.smp-status').inner_text()
    x.fill('#sm-week',next_week)
    eq(x.locator('#sm-notes').input_value(),'Second week only','saved second week restored')
    x.click('[data-sm=tab][data-id=share]')
    current=json.loads(x.locator('#sm-export').input_value())
    eq(current['plan']['notes'],'Second week only','shared projection contains selected notes')
    assert 'weekNotes' not in current['plan'] and first_note not in current['plan']['notes']
    eq(json.dumps(f.tabs['CT_MealPlannerCurrent']),shared_before,'no implicit publication')
    x.locator('.sheet-head button').last.click()
    p.reload();g.evaluate("FitcoShell.go('food')");p.wait(1500);x=food(g);js=p.fj
    x.click('[data-smart-meals]')
    eq(x.locator('#sm-notes').input_value(),'Second week only','saved notes survive reload')
    x.click('[data-sm=prev]')
    eq(x.locator('#sm-notes').input_value(),first_note,'previous week survives reload')
    eq(js("JSON.stringify(T('FoodEntries'))"),food_before,'no Food log changes')
    print('PASS weekly supper notes blank on new week, saved weeks restored, no implicit sharing',flush=True)
    assert not p.err,p.err
    b.close()

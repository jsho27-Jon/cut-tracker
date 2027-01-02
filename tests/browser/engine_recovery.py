"""ARCH03: real browser, synthetic account/Sheet, actual iframe document failure.
Run CHROME=/path/to/chromium python tests/browser/engine_recovery.py --app .
No real network: harness routes every request; browser DNS is blocked except loopback.
"""
from pathlib import Path
import traceback
exec(Path(__file__).with_name('run.py').read_text().split('\nbad=ran=0\n')[0])

FLAGS_REC={**STILL,'tidyLayout':True,'reminders':False}
DAY='2026-12-20'
def setup_fixture(b):
    f=Fake(flags=FLAGS_REC.copy())
    p=Eater(b,f);p.setup('ul');p.fsetup()
    p.fj("CT.updatesettings({training_days:'1,3,5'})")
    p.fj("CT.upsertworkout('"+DAY+"',{completed:'yes',mainSetsDone:'1',session:'Synthetic shared history'})")
    p.fj("syncNow('action')")
    food(p.pg).wait_for_function("()=>__t('!SYNC.pending&&QUEUE.length===0&&!!META.lastSync')",timeout=30000)
    work_loaded(p)
    # Ensure live persisted schedule, history, and workout trust are established before inducing failure.
    eq(p.pg.evaluate('FitcoShell.schedule()'),[1,3,5])
    eq(p.pg.evaluate('FitcoShell.sheetSessions()')[0]['date'],DAY)
    eq(p.js('knownSheet()'),True)
    p.pg.evaluate("localStorage.setItem('fitco-start',JSON.stringify('today'))")
    state=p.c.storage_state();tabs=copy.deepcopy(f.tabs);p.c.close()
    print('FIXTURE: verified exact cached schedule/history, workout Sheet and drained queues',flush=True)
    return state,tabs

def frame_expr(m):return "document.querySelector('iframe[src^="+json.dumps(m+'.html')+"]')"
def state(pg,m):return pg.evaluate(f"{frame_expr(m)}?.engineState")
def wait_state(pg,m,value):pg.wait_for_function(f"{frame_expr(m)}?.engineState==={json.dumps(value)}",timeout=25000)
def go(pg,k):pg.evaluate("(k)=>FitcoShell.go(k)",k)
def shown(pg,m):
    pg.wait_for_function(f"()=>!!{frame_expr(m)}&&!{frame_expr(m)}.hidden&&!document.querySelector('#panes').hidden",timeout=15000)
def remembered(pg,m,k):
    pg.evaluate(f"window[{json.dumps(k)}]={frame_expr(m)}")
def same(pg,m,k):return pg.evaluate(f"{frame_expr(m)}===window[{json.dumps(k)}]")
def value(pg,key):return pg.evaluate("k=>localStorage.getItem(k)",key)
def check_err(errors):eq(errors,[],'no unhandled page errors')

def phone(b,storage,tabs,failed,mode='503',mutate=None):
    f=Fake(flags=FLAGS_REC.copy());f.tabs=copy.deepcopy(tabs);f.ids={t:i+1 for i,t in enumerate(f.tabs)}
    c=context(b,f,storage_state=storage)
    failure={'mode':mode,'requests':0,'held':None}
    def intercept(r):
        failure['requests']+=1
        if failure['mode']=='503':
            return r.fulfill(status=503,content_type='text/html',body='<!doctype html><title>Synthetic unavailable</title><p>Unavailable</p>')
        if failure['mode']=='partial':
            # Script-bearing document has executed the real early handshake; same
            # engine must never be replaced, regardless of the durable queue.
            source=(Path(A.app)/(failed+'.html')).read_text()
            early=source[:source.index('<script src="guard.js">')]
            return r.fulfill(status=200,content_type='text/html',body=early+'</head><body>Partial boot</body></html>')
        if failure['mode']=='hold':
            failure['held']=r;return
        return r.fallback()
    c.route('**/'+failed+'.html*',intercept)
    pg=new_test_page(c);errors=[];pg.on('pageerror',lambda e:errors.append(str(e)))
    if mutate:c.add_init_script("if(window===top&&!sessionStorage.arch03mutated){sessionStorage.arch03mutated=1;"+mutate+"}")
    pg.goto(B,wait_until='domcontentloaded')
    return f,c,pg,errors,failure

def after_retry(pg,c,failed,healthy,failure):
    remembered(pg,failed,'oldFailed');remembered(pg,healthy,'healthyFrame')
    pg.evaluate("window.stale=window.oldFailed.onload")
    failure['mode']='ok'
    target='food' if failed=='tracker' else 'workout'
    # Three simultaneous actual route launches share exactly one new iframe.
    pg.evaluate("k=>{void FitcoShell.go(k);void FitcoShell.go(k);void FitcoShell.go(k)}",target)
    wait_state(pg,failed,'ready');shown(pg,failed)
    eq(failure['requests'],3,'exactly one retry navigation')
    eq(same(pg,failed,'oldFailed'),False)
    eq(same(pg,healthy,'healthyFrame'),True)
    # Invoke detached frame's original load callback (the browser may already
    # have queued an old event). It must not publish or hide the new frame.
    pg.evaluate('window.stale?.()')
    eq(state(pg,failed),'ready');shown(pg,failed)
    go(pg,'workout' if healthy=='fitness' else 'food');shown(pg,healthy)
    eq(same(pg,healthy,'healthyFrame'),True)

def direction(b,storage,tabs,failed):
    healthy='fitness' if failed=='tracker' else 'tracker'
    f,c,pg,errors,x=phone(b,storage,tabs,failed)
    try:
        wait_state(pg,failed,'failed');wait_state(pg,healthy,'ready')
        go(pg,'today')
        if failed=='tracker':assert 'Food is unavailable' in pg.locator('#page').inner_text() and '0 kcal logged' not in pg.locator('#page').inner_text()
        else:assert 'Workouts are unavailable' in pg.locator('#page').inner_text() and 'Set up workouts' not in pg.locator('#page').inner_text()
        go(pg,'workout' if healthy=='fitness' else 'food');shown(pg,healthy)
        eq(x['requests'],1,'optional preload cannot retry automatically')
        if failed=='tracker':
            eq(pg.evaluate('FitcoShell.schedule()'),[1,3,5])
            eq(pg.evaluate('FitcoShell.sheetSessions()')[0]['name'],'Synthetic shared history')
            go(pg,'program');shown(pg,'fitness')
            eq(fit(pg).locator('#weekdays [aria-pressed=true]').count(),3)
            eq(fit(pg).locator('#weekdays button:not([disabled])').count(),0)
            go(pg,'history');shown(pg,'fitness')
            fit(pg).locator('#sheet-days summary').click();assert 'Synthetic shared history' in fit(pg).locator('#hist').inner_text()
            before=value(pg,'ct_db_v1')
            eq(pg.evaluate("async()=>{try{await FitcoShell.setSchedule([2]);return true}catch{return false}}"),False)
            eq(value(pg,'ct_db_v1'),before,'degraded schedule edit refused')
            go(pg,'workout');shown(pg,'fitness')
            fit(pg).evaluate("c=>__t(c)","(()=>{const e=dayExercises()[0];dd()[e.id]={m0:{w:'100',r:'9'}};saveDraft();renderList();updateCount()})()")
            draft=value(pg,'cpb-draft');assert draft and '100' in draft
        # Open failed route deliberately; leave its response failing until ready to recover.
        target='food' if failed=='tracker' else 'workout'
        remembered(pg,healthy,'healthyBefore')
        go(pg,target)
        pg.get_by_role('button',name='Try again',exact=True).wait_for(timeout=15000)
        eq(same(pg,healthy,'healthyBefore'),True)
        # One failed explicit attempt was allowed; reset count relative to retry.
        eq(x['requests'],2)
        after_retry(pg,c,failed,healthy,x)
        if failed=='tracker':
            go(pg,'program');shown(pg,'fitness')
            eq(fit(pg).locator('#weekdays button:not([disabled])').count(),7)
            eq(pg.evaluate('FitcoShell.schedule()'),[1,3,5])
            eq(value(pg,'cpb-draft'),draft,'healthy workout draft exact across failed sibling retry')
        check_err(errors)
        for tab in ['CT_Workouts','TFC Log']:eq(f.tabs[tab],tabs[tab],tab+' unchanged by retry')
    finally:c.close()

def retained(b,storage,tabs,failed,key,raw,mode='503'):
    mutate="localStorage.setItem("+json.dumps(key)+","+json.dumps(raw)+");" if key else None
    f,c,pg,errors,x=phone(b,storage,tabs,failed,mode,mutate)
    healthy='fitness' if failed=='tracker' else 'tracker'
    try:
        wait_state(pg,failed,'failed');wait_state(pg,healthy,'ready')
        remembered(pg,failed,'heldFrame');remembered(pg,healthy,'healthyFrame')
        x['mode']='ok'
        target='food' if failed=='tracker' else 'workout'
        go(pg,target);pg.get_by_role('button',name='Try again',exact=True).wait_for()
        go(pg,target)
        eq(x['requests'],1,'never recreate unresolved/partially executed engine')
        eq(same(pg,failed,'heldFrame'),True);eq(same(pg,healthy,'healthyFrame'),True)
        if key:eq(value(pg,key),raw,'exact unresolved bytes retained')
        go(pg,'workout' if healthy=='fitness' else 'food');shown(pg,healthy)
        check_err(errors)
    finally:c.close()

def real_food_pending(b,storage,tabs):
    f,c,pg,errors,x=phone(b,storage,tabs,'tracker','ok')
    try:
        wait_state(pg,'tracker','ready');wait_state(pg,'fitness','ready')
        go(pg,'food');shown(pg,'tracker')
        food(pg).wait_for_function("()=>__t('!SYNC.pending&&QUEUE.length===0')")
        c.set_offline(True)
        food(pg).evaluate("c=>__t(c)","CT.addentry({day:todayStr(),meal:'lunch',grams:100,food:{id:'arc03',name:'Synthetic pending row',p100:10,c100:10,f100:1}})")
        raw=value(pg,'ct_queue_v1');assert json.loads(raw) and 'FoodEntries' in raw
        queued=c.storage_state()
    finally:c.close()
    retained(b,queued,tabs,'tracker','ct_queue_v1',raw)

def unknown(b,storage,tabs):
    f,c,pg,errors,x=phone(b,storage,tabs,'tracker',mutate="const d=JSON.parse(localStorage.ct_db_v1);delete d.tables.Settings.training_days;delete d.tables.Workouts;localStorage.ct_db_v1=JSON.stringify(d);")
    try:
        wait_state(pg,'tracker','failed');wait_state(pg,'fitness','ready')
        go(pg,'program');shown(pg,'fitness')
        eq(pg.evaluate('FitcoShell.schedule()'),None);eq(pg.evaluate('FitcoShell.sheetSessions()'),None)
        assert 'unavailable' in fit(pg).locator('#weekdays').inner_text()
        eq(fit(pg).locator('#weekdays button').count(),0)
        go(pg,'history');assert 'Sheet-marked training days are unavailable' in fit(pg).locator('#hist').inner_text()
        go(pg,'workout');shown(pg,'fitness');check_err(errors)
    finally:c.close()

def holder(b,storage,tabs,scope=False,timeout=False):
    f,c,pg,errors,x=phone(b,storage,tabs,'tracker','hold')
    try:
        pg.wait_for_function(f"()=>!!{frame_expr('tracker')}")
        # Healthy workout opens even before the optional tracker document answers.
        wait_state(pg,'fitness','ready')
        pg.locator('#hello').wait_for(state='hidden',timeout=10000)
        pg.locator('nav [data-go=workout]').click();shown(pg,'fitness')
        eq(state(pg,'tracker'),'loading');eq(x['requests'],1)
        if timeout:
            wait_state(pg,'tracker','failed')
            remembered(pg,'tracker','sameLoading')
            go(pg,'food');pg.get_by_role('button',name='Try again',exact=True).wait_for()
            eq(x['requests'],1,'timed out navigation cannot be replaced while still pending')
            go(pg,'workout');shown(pg,'fitness')
        remembered(pg,'fitness','healthyFrame')
        if scope:
            pg.evaluate("scope=>{window.oldOwner=localStorage['fitco-owner-v2'];localStorage['fitco-owner-v2']=JSON.stringify({...JSON.parse(window.oldOwner),...(scope==='account'?{email:'another.synthetic@example.com'}:{id:'FAKE-SHEET-ID-FOR-TESTS-ONLY-X'})})}",scope)
            eq(pg.evaluate('FitcoShell.schedule()'),None);eq(pg.evaluate('FitcoShell.sheetSessions()'),None)
        else:
            # Changing routes while Food is still loading must not give the late
            # Food launch control of the current view.
            pg.evaluate("void FitcoShell.go('food');void FitcoShell.go('workout')")
        held=x['held'];assert held
        x['mode']='ok';held.fallback()
        if scope:
            wait_state(pg,'tracker','failed')
            eq(pg.evaluate(f"!!{frame_expr('tracker')}.engineInvalid"),True)
            pg.evaluate("localStorage['fitco-owner-v2']=window.oldOwner")
            go(pg,'food');pg.get_by_role('button',name='Try again',exact=True).wait_for()
            eq(state(pg,'tracker'),'failed');eq(x['requests'],1)
            assert all('FAKE-SHEET-ID-FOR-TESTS-ONLY-X' not in path for _,path,_ in f.log)
            # No bridge from the wrong scope may be exposed.
        else:
            wait_state(pg,'tracker','ready');shown(pg,'fitness')
            eq(same(pg,'fitness','healthyFrame'),True)
            eq(pg.evaluate('document.documentElement.dataset.view'),'workout')
            if timeout:eq(same(pg,'tracker','sameLoading'),True,'late success reused the original frame')
            check_err(errors)
    finally:c.close()

def offline(b,storage,tabs):
    f,c,pg,errors,x=phone(b,storage,tabs,'tracker')
    try:
        wait_state(pg,'tracker','failed');wait_state(pg,'fitness','ready')
        go(pg,'workout');shown(pg,'fitness');remembered(pg,'fitness','healthyFrame')
        c.set_offline(True);eq(pg.evaluate('navigator.onLine'),False)
        go(pg,'program');shown(pg,'fitness');eq(pg.evaluate('FitcoShell.schedule()'),[1,3,5])
        go(pg,'history');fit(pg).locator('#sheet-days summary').click();assert 'Synthetic shared history' in fit(pg).locator('#hist').inner_text()
        eq(same(pg,'fitness','healthyFrame'),True)
        c.set_offline(False);eq(pg.evaluate('navigator.onLine'),True)
        x['mode']='ok';go(pg,'food');wait_state(pg,'tracker','ready');shown(pg,'tracker')
        eq(x['requests'],2);eq(same(pg,'fitness','healthyFrame'),True)
        check_err(errors)
    finally:c.close()

cases=[
 ('food-fails-workout-healthy-retry',lambda b,s,t:direction(b,s,t,'tracker')),
 ('workout-fails-food-healthy-retry',lambda b,s,t:direction(b,s,t,'fitness')),
 ('real-offline-food-write-retained',real_food_pending),
 ('food-pending-queue-retained',lambda b,s,t:retained(b,s,t,'tracker','ct_queue_v1','[{"opId":"synthetic-held","unknownOutcome":true}]')),
 ('workout-pending-queue-retained',lambda b,s,t:retained(b,s,t,'fitness','tfc-queue','[{"id":"synthetic-held"}]')),
 ('workout-journal-retained',lambda b,s,t:retained(b,s,t,'fitness','tfc-pending-write','{"cpb-state":"synthetic-held"}')),
 ('workout-timing-outbox-retained',lambda b,s,t:retained(b,s,t,'fitness','tfc-workout-times-outbox-v1','[{"id":"synthetic-timing"}]')),
 ('workout-partial-boot-retained',lambda b,s,t:retained(b,s,t,'fitness',None,None,'partial')),
 ('food-partial-boot-retained',lambda b,s,t:retained(b,s,t,'tracker',None,None,'partial')),
 ('unknown-shared-data-not-empty',unknown),
 ('concurrent-launch-and-stale-route',holder),
 ('stale-sheet-scope',lambda b,s,t:holder(b,s,t,True)),
 ('stale-account-scope',lambda b,s,t:holder(b,s,t,'account')),
 ('late-success-after-timeout',lambda b,s,t:holder(b,s,t,False,True)),
 ('offline-healthy-sibling-and-reconnect',offline),
]
def baseline(b,storage,tabs):
    f,c,pg,errors,x=phone(b,storage,tabs,'tracker')
    try:
        pg.wait_for_function(f"()=>!!{frame_expr('fitness')}?.contentWindow?.FitnessBridge",timeout=30000)
        pg.wait_for_function(f"()=>{frame_expr('tracker')}?.contentDocument?.title==='Synthetic unavailable'")
        remembered(pg,'tracker','failedOriginal')
        for _ in range(2):
            go(pg,'workout')
            assert 'Could not load tracker' in pg.locator('#dialog').inner_text()
            assert pg.evaluate(f"{frame_expr('fitness')}.hidden")
            eq(same(pg,'tracker','failedOriginal'),True)
        eq(x['requests'],1)
        print('BASELINE REPRODUCED: Workout blocked twice by one cached failed Food document',flush=True)
    finally:c.close()
with sync_playwright() as pw:
    b=launch(pw);storage,tabs=setup_fixture(b);passed=bad=0
    if A.expect=='base':
        baseline(b,storage,tabs);b.close();sys.exit(0)
    for name,case in cases:
        if A.only and A.only not in name:continue
        print('CASE',name,flush=True)
        try:case(b,storage,tabs);print('PASS',name,flush=True);passed+=1
        except Exception:traceback.print_exc();print('FAIL',name,flush=True);bad+=1
        finally:
            for c in b.contexts:c.close()
    b.close()
print('ARCH03',passed,'passed',bad,'failed',flush=True);sys.exit(bool(bad))

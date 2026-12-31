"""Crash boundary and lost reply on a real synthetic phone, never a real Sheet."""
from pathlib import Path
exec(Path(__file__).with_name('run.py').read_text().split('\nbad=ran=0\n')[0])

class LostFood(Fake):
    def __init__(self):
        super().__init__(flags={**FLAGS,'plannedMeals':True,'smartTargets':True,'dailyBurn':True})
        self.target=None
        self.lost=0
        self.block_sheet=False
        self.readbacks=[]
    def get(self,r):
        rows=super().get(r)
        tab,start,end,left,right=rng(r)
        if self.lost and tab=='CT_FoodEntries' and start==end and left==0 and rows:
            head=self.tabs[tab][0]
            if right==len(head)-1 and rows[0][head.index('id')]==self.target:
                self.readbacks.append(r)
        return rows
    def handle(self,route):
        q=route.request
        u=U.urlsplit(q.url)
        path=U.unquote(u.path)
        if u.netloc=='sheets.googleapis.com':
            if self.block_sheet:
                return route.abort()
            if q.method=='POST' and path.endswith(':append') and 'CT_FoodEntries' in path and self.target:
                values=json.loads(q.post_data or '{}')['values']
                head=self.tabs['CT_FoodEntries'][0]
                if any(row[head.index('id')]==self.target for row in values):
                    assert self.lost==0,'a second append was attempted for the lost row'
                    # Perform the same append as Fake.handle, then lose only the reply.
                    g=self.tabs['CT_FoodEntries']
                    n=next((i for i,x in enumerate(g) if i and not any(c not in ('',None) for c in x)),len(g))
                    g[n:n]=values
                    self.lost+=1
                    self.block_sheet=True
                    return route.abort()
        return super().handle(route)

def wait_for(p,predicate,label,seconds=30):
    end=time.monotonic()+seconds
    while time.monotonic()<end:
        if predicate():return
        p.wait(200)
    raise AssertionError(label)

def count(f,key):
    h=f.tabs['CT_FoodEntries'][0]
    return sum(1 for r in f.tabs['CT_FoodEntries'][1:] if len(r)>h.index('id') and r[h.index('id')]==key)

with sync_playwright() as pw:
    b=launch(pw)
    f=LostFood()
    p=Eater(b,f,w=390,h=844)
    p.fsetup()
    g=p.pg
    js=p.fj
    assert js('!FutureFood.enabled() && !!FutureFood.scope()')
    js("FitcoFlags.FEATURES.push({key:'futureFoodPlan',app:'tracker',def:true})")
    if food(g).locator('#fx-ok').is_visible():food(g).click('#fx-ok')
    day=js('addDays(todayStr(),1)')
    p.c.set_offline(True)
    key=js("CT.addentry({day:"+json.dumps(day)+",meal:'supper',clientRequestId:'boundary-shake',grams:100,food:{id:'shake',name:'Boundary shake',p100:25,c100:0,f100:0}}).entry.id")
    eq(js('FutureFood.list().map(r=>r.id)'),[key])
    js("FitcoFlags.FEATURES.splice(FitcoFlags.FEATURES.findIndex(f=>f.key==='futureFoodPlan'),1)")
    eq(count(f,key),0)
    # Move the fake phone to the planned day even on subsequent reloads.
    # Advance the synthetic credential with the phone. Its original one-hour token expires overnight.
    g.evaluate("localStorage.setItem('fitco_auth_token',JSON.stringify({t:'synthetic-next-day',exp:Date.now()+86400000+3500000}))")
    p.c.add_init_script(CLOCK%86400000)
    p.c.set_offline(False)
    p.reload()
    g.evaluate("FitcoShell.go('food')")
    p.wait(1600)
    eq(js('todayStr()'),day,'test clock reached planned day')
    eq(js('FutureFood.list().map(r=>r.id)'),[key],'plan survives reopen')
    p.c.set_offline(True)
    # Fail precisely the DB-last write, after staged queue and meta.
    snapshot=js("[localStorage.getItem(LS_DB),localStorage.getItem(LS_Q)]")
    result=js("""(()=>{const old=Storage.prototype.setItem;let hit=0,failed=false;
      Storage.prototype.setItem=function(k,v){if(k===LS_DB&&!hit++){throw new DOMException('synthetic DB quota','QuotaExceededError')}return old.call(this,k,v)};
      try{FutureFood.confirm(FutureFood.list(),true)}catch(e){failed=true}finally{Storage.prototype.setItem=old}
      return {failed,hit}})()""")
    assert result['failed'] and result['hit']>=1,'commit must fail at DB boundary'
    eq(js("[localStorage.getItem(LS_DB),localStorage.getItem(LS_Q)]"),snapshot,'old commit and queue restored')
    eq(js('FutureFood.list().map(r=>r.id)'),[key])
    eq(js('readDay(todayStr()).totals.kcal'),0)
    eq(count(f,key),0)
    print('PASS commit boundary rolls back without a phantom meal or upload',flush=True)
    js('FutureFood.confirm(FutureFood.list(),true)')
    eq(js('FutureFood.list().length'),0)
    eq(js('readDay(todayStr()).totals.kcal'),100)
    queued=js("JSON.parse(localStorage[LS_Q]).filter(o=>o.tab==='FoodEntries')")
    eq([o['key'] for o in queued],[key])
    assert queued[0]['planScope'] and queued[0]['solo']
    f.target=key
    p.c.set_offline(False)
    js("(syncNow('test'),1)")
    wait_for(p,lambda:f.lost==1,'fake remote append must actually commit')
    eq(count(f,key),1)
    p.c.set_offline(True)
    wait_for(p,lambda:not js('SYNC.flushing'),'failed reply must leave a durable pending job')
    eq(js("JSON.parse(localStorage[LS_Q]).filter(o=>o.key==="+json.dumps(key)+").map(o=>o.opId)"),[queued[0]['opId']])
    p.pg.goto('about:blank')
    p.c.set_offline(False)
    p.pg.goto(B)
    p.pg.wait_for_function("typeof FitcoShell==='object' && typeof FitcoShell.go==='function'",timeout=30000)
    p.pg.evaluate("FitcoShell.go('food')")
    p.pg.wait_for_selector('iframe[src*=tracker]',state='attached',timeout=30000)
    food(p.pg).wait_for_function("()=>typeof __t==='function'&&__t('!!FutureFood.scope()')",timeout=30000)
    eq(js('todayStr()'),day)
    eq(js("JSON.parse(localStorage[LS_Q]).filter(o=>o.key==="+json.dumps(key)+").map(o=>o.opId)"),[queued[0]['opId']],'same intent after reload')
    eq(count(f,key),1)
    eq(js('FutureFood.list().length'),0)
    eq(js('readDay(todayStr()).totals.kcal'),100,'actuals counted once')
    f.block_sheet=False
    js("(syncNow('test'),1)")
    wait_for(p,lambda:js("!SYNC.flushing&&!SYNC.pulling&&QUEUE.every(o=>o.key!=="+json.dumps(key)+")"),'exact readback must clear the pending job',seconds=60)
    eq(count(f,key),1)
    eq(f.lost,1)
    assert f.readbacks,'missing exact target-row readback'
    print('target',key,'opId',queued[0]['opId'],'readbacks',f.readbacks,flush=True)
    eq(js('readDay(todayStr()).totals.kcal'),100)
    eq(js("FitBurn.read({entries:Object.values(T('FoodEntries')),confirmed:FoodKit.confirmed}).food.find(x=>x.day===todayStr()).kcal"),100)
    eq(p.err,[])
    print('PASS real append, lost reply, reload, exact readback, one row and one actual',flush=True)
    b.close()

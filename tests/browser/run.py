"""Full-app regression tests in Chrome. Fake Google account, Sheet and server. Every other address is blocked.
   python3 tests/browser/run.py --app .
   Each test lists what should happen on the audited commit and after the patches."""
import argparse,json,os,sys,copy
from harness import *
a=argparse.ArgumentParser();a.add_argument('--app',required=True);a.add_argument('--expect',choices=['base','patched'],default='patched');a.add_argument('--only',default='');a.add_argument('--shard',default='1/1',help='2/6 runs the second sixth of the tests');A=a.parse_args()
SHARD,OF=map(int,A.shard.split('/'));assert 1<=SHARD<=OF,'--shard must look like 2/6'
serve(A.app)
FLAGS={'combined':True,'nutrition':True,'weight':True,'photos':True,'workouts':True,'progressionModels':True}
fit=lambda pg:[x for x in pg.frames if 'fitness.html' in x.url][0]
class Phone:
    def __init__(s,b,f,**k):s.c=context(b,f,**k);s.c.set_default_timeout(6000);s.pg=s.c.new_page();s.err=[];s.pg.on('pageerror',lambda e:s.err.append(str(e)[:200]));s.no=False;s.asked=[];s.pg.on('dialog',lambda d:(s.asked.append(d.message),d.dismiss() if s.no else d.accept()));s.pg.goto(B);s.wait(5000)
    def wait(s,ms):s.pg.wait_for_timeout(ms)
    def js(s,code):return fit(s.pg).evaluate("c=>__t(c)",code)
    def reload(s):s.pg.reload();s.wait(5000)
    def setup(s,tpl):
        r=s.js("(async()=>{try{return await applyTfcSetup({name:'Beta',mode:'paste',url:'https://docs.google.com/spreadsheets/d/%s/edit',tpl:'%s'})}catch(e){return 'ERR '+(e.message||JSON.stringify(e))}})()"%(SID,tpl))
        assert 'ERR' not in str(r),r;s.wait(1200);s.reload()
    def show(s):
        s.pg.evaluate("FitcoShell.go('workout')");s.wait(900)
        for x in fit(s.pg).locator('#fx-skip,#fx-ok').all()[:1]:x.click()
        s.js('renderAll()');s.wait(400)
    def train(s,answer=0,extra=0):
        """Finish the next workout at its planned numbers, on its own past date."""
        return s.js("""(async()=>{if(fitDates.browsing())fitDates.open();const d=PG[state.dayIdx];view=state.dayIdx;const day=dd(),ask=modelPlan().ask;
          if(%d)day._checkin=Object.fromEntries(Object.keys(ask).filter(g=>d.ex.some(e=>e.m[0]===g)).map(g=>[g,%d]));
          dayExercises().forEach(e=>{const m=modelLift(e),x=dd()[e.id]={};for(let i=0;i<setsFor(e);i++)x['m'+i]={w:String(m.w??(e.bw?0:e.hi<=5?225:e.lo<=8?150:60)),r:String(suggestReps(e,'m',i)+(m.w==null&&m.role!=='speed'?2:0)+%d)}});
          const real=Date.now,n=sessions.length;Date.now=()=>real.call(Date)-(60-n)*864e5;try{await save()}finally{Date.now=real}await new Promise(r=>setTimeout(r,400));
          if(sessions.length!==n+1)throw Error('workout not saved: '+$('#s-msg').textContent)})()"""%(answer,answer,extra))
    def log3(s,w):s.js("(async()=>{if(fitDates.browsing())fitDates.open();const d=PG[view];d.ex.slice(0,3).forEach(e=>{const x=dd()[e.id]={};for(let i=0;i<setsFor(e);i++)x['m'+i]={w:'%d',r:String(e.hi)}});await save();await new Promise(r=>setTimeout(r,1500))})()"%w)
PLAN="JSON.parse(JSON.stringify(modelPlan().lifts))"
def sheet(f):
    log=[r for r in f.tabs['TFC Log'][1:] if r and r[0]!=''];st={r[0]:r[1] for r in f.tabs['TFC Settings'][1:] if r}
    return {'workouts':len({r[0] for r in log}),'nextDay':int(st['nextDay']),'targets':sum(1 for r in f.tabs['TFC Targets'][1:] if r and r[0]!='')}
def eq(x,y,why=''):assert x==y,f'{why}: got {x!r}, wanted {y!r}'
T=[]
def test(name,base,patched):
    def add(fn):T.append((name,base,patched,fn));return fn
    return add

@test('PRG-01 two-set exercises stay at two after a reload','fail','pass')
def _(b):
    f=Fake(flags=dict(FLAGS));p=Phone(b,f);p.setup('ul');p.js("putProg(clone(PG).map((d,i)=>i?d:{...d,ex:d.ex.map((e,j)=>j?e:{...e,sets:2})}))");p.wait(1500);p.reload();eq(p.js('PG[0].ex[0].sets'),2,'sets')
@test('SEC-02 code in a day label never runs','fail','pass')
def _(b):
    f=Fake(flags=dict(FLAGS));p=Phone(b,f);p.setup('ul');f.tabs['TFC Program'][1][1]='<img src=x onerror="parent.__hit=1">'
    p.reload()
    for t in ('workout','program','admin'):p.js(f"showTab('{t}')");p.js('renderAll()');p.wait(400)
    eq(p.pg.evaluate('window.__hit||0'),0,'code ran')
@test('Volume Climb full cycle, second phone, Undo, reload and switch-off','fail','pass')
def _(b):
    f=Fake(flags=dict(FLAGS));p=Phone(b,f);p.setup('climb4');eq(p.js('[modelOf(),WEEKS(),DELOAD()]'),['climb',5,5]);start=p.js('PG[0].ex.map(e=>setsFor(e))')
    for w in range(1,6):
        for d in range(4):p.train(answer=1)
        if w==2:
            p.wait(1200);q=Phone(b,f);eq(q.js(PLAN),p.js(PLAN),'second phone plan');q.c.close()
            before=p.js(PLAN);p.train(answer=1,extra=3);assert p.js(PLAN)!=before;p.js('undo()');p.wait(700);eq(p.js(PLAN),before,'plan after Undo')
        if w==3:assert sum(p.js('PG[0].ex.map(e=>setsFor(e))'))>sum(start),'good recovery should add sets'
        if w==4:easy=p.js('PG[0].ex.map(e=>setsFor(e))');eq(easy,[-(-n//2) for n in start],'easy week sets')
    eq(p.js('[state.cycle,state.week,sessions.length,queue.length]'),[2,1,20,0]);eq(p.js('PG[0].ex.map(e=>setsFor(e))'),start,'sets reset')
    eq(f.tabs['TFC Log'][0][19],'Check-in');assert any(len(r)>19 and r[19] in(1,'1') for r in f.tabs['TFC Log'][1:]),'check-ins saved'
    p.reload();eq(p.js('modelOf()'),'climb');last=p.js('targetW(PG[0].ex[0],0)');f.flags['progressionModels']=False;p.reload()
    eq(p.js('modelOf()'),'');eq(p.js('targetW(PG[0].ex[0],0)'),last,'fallback weight');eq(p.err,[],'page errors')
@test('Check-in buttons work, explain themselves and lock after a set','fail','pass')
def _(b):
    f=Fake(flags=dict(FLAGS));p=Phone(b,f);p.setup('climb4')
    for _ in range(4):p.train()
    p.show();x=fit(p.pg);eq(x.locator('.model-check legend').first.inner_text(),'How did your chest recover after Upper 2?')
    x.locator('[data-model-check=Chest]').nth(1).click();p.wait(300);eq(x.locator('.model-check small').first.inner_text(),'Saved for your next Upper 2.');eq(x.locator('[data-model-check=Chest]').nth(1).get_attribute('aria-pressed'),'true')
    p.js("(dd()[PG[view].ex[0].id]={m0:{w:'100',r:'8'}},renderList())");assert x.locator('[data-model-check=Chest]').first.is_disabled();eq(p.err,[],'page errors')
@test('Power + Size swaps lifts in week 4, sets speed weight, and Swap today works','fail','pass')
def _(b):
    f=Fake(flags=dict(FLAGS));p=Phone(b,f);p.setup('ps5')
    for _ in range(15):p.train()
    p.show();eq(p.js('[state.week,dayExercises()[0].name]'),[4,'Incline Barbell Press']);p.js('daySwap(0)');x=fit(p.pg);x.locator('#fx-temp-name').fill('Smith Incline Press');x.locator('#fx-use').click();p.wait(300);eq(p.js('dayExercises()[0].name'),'Smith Incline Press');p.js('daySwap(0)');p.wait(200);eq(p.js('dayExercises()[0].name'),'Incline Barbell Press')
    p.train();p.train();s=p.js("(()=>{const e=dayExercises()[0],m=modelLift(e);return [e.name,m.sets,m.w,Math.max(...sessions.flatMap(s=>s.sets).filter(x=>x.name==='Chest-Supported T-Bar Row').map(x=>x.w))]})()")
    eq(s[:2],['Speed Chest-Supported T-Bar Row',6]);assert .6*s[3]<s[2]<=.7*s[3],s;eq(p.err,[],'page errors')
@test('Switching an existing program to a model survives a reload','fail','pass')
def _(b):
    f=Fake(flags=dict(FLAGS));p=Phone(b,f);p.setup('ul');p.js("showTab('admin')");x=fit(p.pg)
    x.evaluate("()=>{const m=document.querySelector('#p-method');m.value='climb';for(const t of ['input','change'])m.dispatchEvent(new Event(t,{bubbles:true}))}");assert 'Volume Climb' in x.evaluate("document.querySelector('#p-explain').textContent")
    x.evaluate("document.querySelector('#p-save').click()");p.wait(1500);p.reload();eq(p.js('modelOf()'),'climb')
    p.js("showTab('admin')");x=fit(p.pg);x.evaluate("()=>{const m=document.querySelector('#p-method');m.value='standard';for(const t of ['input','change'])m.dispatchEvent(new Event(t,{bubbles:true}));document.querySelector('#p-save').click()}");p.wait(1500);p.reload();eq(p.js('modelOf()'),'')
@test('With the flag off, nothing new is visible','pass','pass')
def _(b):
    f=Fake(flags={**FLAGS,'progressionModels':False});p=Phone(b,f);p.setup('ul');p.js("showTab('admin')");x=fit(p.pg)
    eq(x.evaluate("[...document.querySelectorAll('#p-method option,#pg-tpl option')].filter(o=>!o.disabled&&/Volume Climb|Power \\+ Size/.test(o.textContent)).length"),0);eq(x.locator('.model-check').count(),0);p.js("showTab('workout')");p.log3(100);eq(sheet(f)['workouts'],1);eq(p.err,[],'page errors')

# ---- REL-01 and REL-02: two phones ----
def two(b):
    f=Fake(flags=dict(FLAGS));p=Phone(b,f);p.setup('ul');p.log3(100);q=Phone(b,f);p.log3(110);p.log3(120);before=sheet(f);eq(before['workouts'],3);q.log3(60);return f,p,q,before
@test('REL-01 Undo on an old phone keeps workouts from the other phone','fail','pass')
def _(b):
    f,p,q,before=two(b);q.js('undo()');q.wait(2500);eq(sheet(f)['workouts'],3,'workouts left in the Sheet');p.reload();eq(p.js('sessions.length'),3);eq(p.js('state.dayIdx'),3,'next workout after Undo');eq(p.err+q.err,[],'page errors')
@test('REL-01 Undo while offline, then reconnect','fail','pass')
def _(b):
    f,p,q,before=two(b);q.c.set_offline(True);q.js('undo()');q.wait(500);p.log3(130);q.c.set_offline(False);q.wait(4000);eq(sheet(f)['workouts'],4)
@test('REL-02 a stale Undo keeps every target the other phone has trained since','fail','pass')
def _(b):
    f=Fake(flags=dict(FLAGS));p=Phone(b,f);p.setup('ul');p.log3(100);p.wait(1500);q=Phone(b,f);rows=lambda:{r[0]:r[2:5] for r in f.tabs['TFC Targets'][1:] if r and r[0]}
    for i in range(q.js('PG.length')):q.log3(110+i*5)                       # the other phone trains until the same day comes round again
    q.wait(2000);was=rows();eq(len(was),12,'targets before');p.js('undo()');p.wait(3500);eq(rows(),was,'targets after the stale Undo');eq(sheet(f)['workouts'],4)
    p.reload();q.reload();eq(p.js('state.targets'),q.js('state.targets'),'both phones agree');eq([len(p.js('Object.keys(state.targets)')),p.js('state.dayIdx')],[12,q.js('state.dayIdx')]);eq(p.err+q.err,[],'page errors')
def concurrent_partial_workouts(b):
    # The first phone continues directly from setup. It does not reload before logging.
    f=Fake(flags=dict(FLAGS));p=Phone(b,f)
    r=p.js("(async()=>await applyTfcSetup({name:'Beta',mode:'paste',url:'https://docs.google.com/spreadsheets/d/%s/edit',tpl:'ul'}))()"%SID)
    assert 'ERR' not in str(r),r
    p.log3(100);q=Phone(b,f);p.log3(110);p.log3(120)
    eq(sheet(f)['workouts'],3);eq(sheet(f)['targets'],9)
    log=copy.deepcopy([r for r in f.tabs['TFC Log'][1:] if r and r[0]])
    targets=copy.deepcopy([r for r in f.tabs['TFC Targets'][1:] if r and r[0]])
    q.log3(60);eq(sheet(f)['workouts'],4)
    return f,p,q,log,targets

def target_snapshot(f):
    return sorted([list(r[:6]) for r in f.tabs['TFC Targets'][1:] if r and r[0]],key=lambda r:(str(r[0]),str(r[5])))

@test('REL-02 independent stale partial workout Undo immediately after setup','fail','pass')
def _(b):
    f,p,q,log,targets=concurrent_partial_workouts(b)
    was=sorted([list(r[:6]) for r in targets],key=lambda r:(str(r[0]),str(r[5])))
    q.js('undo()');q.wait(3500)
    actual=target_snapshot(f)
    print('         synthetic targets before:',json.dumps(was),flush=True)
    print('         synthetic targets after:',json.dumps(actual),flush=True)
    eq([r for r in f.tabs['TFC Log'][1:] if r and r[0]],log,'unrelated log rows')
    eq(actual,was,'unrelated target rows')
    p.reload();eq(p.js('sessions.length'),3)

@test('REL-01 independent concurrent legacy deletion during Undo recovers unrelated sets','fail','pass')
def _(b):
    from collections import Counter
    f,p,q,log,targets=concurrent_partial_workouts(b)
    hit=[]
    def legacy_delete(req,url,path):
        if not hit and req.method=='POST' and path.endswith(':batchUpdate') and 'deleteDimension' in (req.post_data or ''):
            hit.append(copy.deepcopy(f.tabs['TFC Log'][1]));del f.tabs['TFC Log'][1]
    f.fail=legacy_delete
    q.js('undo()');q.wait(4500);f.fail=None
    assert hit,'concurrent legacy deletion was not injected'
    # This race leaves a partial Undo queued; retry through the real sync entry point.
    if q.js('queue.length'):q.js('flush()');q.wait(3500)
    canon=lambda rows:Counter(json.dumps(r) for r in rows if r and r[0])
    actual=[r for r in f.tabs['TFC Log'][1:] if r and r[0]]
    missing=canon(log)-canon(actual);extra=canon(actual)-canon(log)
    print('         synthetic Undo log before:',json.dumps(log),flush=True)
    print('         synthetic Undo log after:',json.dumps(actual),flush=True)
    print('         missing rows:',json.dumps(list(missing.elements())),flush=True)
    print('         extra rows:',json.dumps(list(extra.elements())),flush=True)
    eq(canon(actual),canon(log),'unrelated log rows after overlapping delete/Undo')
    eq(q.js('queue.length'),0,'Undo upload completed')
    p.reload();eq(p.js('sessions.length'),3)
@test('REL-02 saving on an old phone keeps the other phone\'s progress','fail','pass')
def _(b):
    f,p,q,before=two(b);now=sheet(f);assert now['nextDay']>=before['nextDay'] and now['targets']>=before['targets'],f'{before} became {now}'
    q.wait(2500);eq(q.js('sessions.length'),4,'old phone caught up');p.reload();eq(p.js('[state.week,state.dayIdx]'),q.js('[state.week,state.dayIdx]'),'both phones agree');eq(p.js('state.targets'),q.js('state.targets'))
@test('REL-02 notes typed on two phones are both kept','fail','pass')
def _(b):
    f=Fake(flags=dict(FLAGS));p=Phone(b,f);p.setup('ul');q=Phone(b,f);note=lambda z,t,i:z.js("(notes[PG[0].ex[%d].id]='%s',queueNotes())"%(i,t))
    note(p,'Seat 4',0);p.wait(2500);note(q,'Wide grip',0);note(q,'Slow',1);q.wait(3500);n={r[1]:r[2] for r in f.tabs['TFC Notes'][1:] if r and r[0]};assert 'Seat 4' in n['Barbell Bench Press'] and 'Wide grip' in n['Barbell Bench Press'] and len(n)==2,n
@test('REL-02 a program change on one phone survives a workout on the other','pass','pass')
def _(b):
    f=Fake(flags=dict(FLAGS));p=Phone(b,f);p.setup('ul');q=Phone(b,f);p.js("putProg(clone(PG).map((d,i)=>i?d:{...d,ex:d.ex.map((e,j)=>j?e:{...e,lo:4})}))");p.wait(2000);q.log3(80);q.wait(2500);p.reload();eq(p.js('PG[0].ex[0].lo'),4);eq(p.js('sessions.length'),1)
@test('Deleting a program removes only its own workouts','pass','pass')
def _(b):
    f=Fake(flags=dict(FLAGS));p=Phone(b,f);p.setup('ul');p.log3(100);p.js("switchProgram(createProgram('fb4','Second'))");p.wait(2500);p.log3(90);p.wait(1500);eq(sheet(f)['workouts'],2);first=p.js("Object.keys(PROGS.list).filter(i=>i!==PROGS.active&&i!=='cpb')[0]");p.js(f"deleteProgram('{first}')");p.wait(2500);eq(sheet(f)['workouts'],1);p.reload();eq(p.js('[meta().name,sessions.length]'),['Second',1])
@test('Undo twice on one phone returns to the start','pass','pass')
def _(b):
    f=Fake(flags=dict(FLAGS));p=Phone(b,f);p.setup('ul');p.log3(100);p.log3(110);p.js('undo()');p.wait(1500);p.js('undo()');p.wait(1500);eq(p.js('[state.week,state.dayIdx,sessions.length,Object.keys(state.targets).length]'),[1,0,0,0]);eq(sheet(f)['workouts'],0)
# ---- Startup and pop-ups ----
@test('REL-05 the app opens and logs a workout on weak signal','fail','pass')
def _(b):
    f=Fake(flags=dict(FLAGS));p=Phone(b,f);p.setup('ul');f.fail=lambda q,u,path:'abort';p.pg.reload();p.wait(3500);assert p.pg.evaluate("!document.querySelector('nav').hidden"),'locked'
    p.pg.evaluate("FitcoShell.go('workout')");p.wait(1500);p.log3(100);eq(p.js('[sessions.length,queue.length>0]'),[1,True]);eq(sheet(f)['workouts'],0,'nothing uploaded yet');f.fail=None;p.reload();p.wait(3000);eq(sheet(f)['workouts'],1,'uploaded once signal returned')
@test('REL-05 a different Google account is still blocked','pass','pass')
def _(b):
    f=Fake(flags=dict(FLAGS));p=Phone(b,f);p.setup('ul');p.log3(100);f.email='someone.else@example.com';p.pg.reload();p.pg.get_by_text('different FitCo account').first.wait_for(timeout=30000);p.wait(1500);assert p.pg.evaluate("document.querySelector('nav').hidden"),'open'
@test('REL-06 a help pop-up left on Workout does not block syncing','fail','pass')
def _(b):
    f=Fake(flags=dict(FLAGS));p=Phone(b,f);p.setup('ul');p.show();p.js('FitcoExtras.whatsNew(true)');p.wait(500);p.pg.evaluate("FitcoShell.go('today')");p.wait(900);assert not p.pg.evaluate('FitcoShell.busy()'),'app still reports unsaved work'
@test('REL-06 a half-written report still counts as editing','pass','pass')
def _(b):
    f=Fake(flags=dict(FLAGS));p=Phone(b,f);p.setup('ul');p.show();p.js('FitcoExtras.report()');p.wait(500);assert p.pg.evaluate('FitcoShell.busy()')
CONTRAST="""()=>{const e=document.querySelector('.day-buttons .btn[aria-pressed=true]');if(!e)return 'no selected day';const n=c=>{const m=c.match(/[\\d.]+/g).map(Number);const k=/^color\\(/.test(c)?1:255;return m.slice(0,3).map(v=>{v/=k;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4})},L=c=>{const [r,g,b]=n(c);return .2126*r+.7152*g+.0722*b},s=getComputedStyle(e),a=L(s.color),b=L(s.backgroundColor);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05)}"""
@test('UI-01 selected training days are readable in light and dark','fail','pass')
def _(b):
    f=Fake(flags=dict(FLAGS));p=Eater(b,f);p.setup('ul');p.fsetup();p.pg.evaluate("FitcoShell.setSchedule([1,3])");p.pg.evaluate("FitcoShell.go('program')");p.wait(1200);out={}
    for t in('light','dark'):p.js(f"setTheme('{t}')");p.js("showTab('program')");p.wait(400);out[t]=fit(p.pg).evaluate(CONTRAST)
    assert all(isinstance(v,(int,float)) and v>=4.5 for v in out.values()),out

# ---- Food ----
food=lambda pg:[x for x in pg.frames if 'tracker.html' in x.url][0]
class Eater(Phone):
    def fj(s,code):return food(s.pg).evaluate("c=>__t(c)",code)
    def openfood(s):s.pg.evaluate("FitcoShell.go('food')");s.wait(1500);s.pg.evaluate("localStorage.setItem('ct_sheet_url_v1',JSON.stringify(localStorage.getItem('fitco-sheet-url')))");s.fj('syncNow("x")');s.wait(2500)
    def fsetup(s,**k):
        o=dict(name='Beta',mode='paste',url='https://docs.google.com/spreadsheets/d/%s/edit'%SID,phase='cut',weight=150,goal=140,kcal=1900,protein=120,fat=60);o.update(k)
        s.pg.evaluate("FitcoShell.go('food')");s.wait(1500);r=s.fj("(async()=>{try{return await TrackerSetupFlow.apply(%s)}catch(e){return 'ERR '+(e.message||e)}})()"%json.dumps(o));assert 'ERR' not in str(r),r;s.wait(800)
        s.pg.evaluate("localStorage.setItem('fitco-tour-tracker','1');localStorage.setItem('fitco-tour-fitness','1')");s.reload();s.pg.evaluate("FitcoShell.go('food')");s.wait(1500)
OFF=lambda name,kcal,p,c,fat,**k:{'code':k.get('code','0099'),'product_name':name,'nutriments':{x:y for x,y in {'energy-kcal_100g':kcal,'proteins_100g':p,'carbohydrates_100g':c,'fat_100g':fat}.items() if y is not None},**{a:b for a,b in k.items() if a!='code'}}
def lunch(p,*names):return [p.fj("CT.addentry({day:todayStr(),meal:'lunch',grams:100,food:{id:'%s',name:'%s',p100:10,c100:10,f100:1}}).entry.id"%(n,n)) for n in names]
def meals(f):
    h=f.tabs['CT_FoodEntries'][0];return sorted((r[h.index('name')],r[h.index('grams')]) for r in f.tabs['CT_FoodEntries'][1:] if r and r[0])
@test('REL-03 a delete on one phone never moves another phone\'s rows','fail','pass')
def _(b):
    f=Fake(flags=dict(FLAGS));p=Eater(b,f);p.fsetup();ids=lunch(p,'Apple','Bread','Cheese');p.fj('syncNow("x")');p.wait(2500);at=lambda:[r[0] for r in f.tabs['CT_FoodEntries']].index(ids[2]);was=at()
    p.fj("(CT.deleteentry('%s'),syncNow('x'))"%ids[0]);p.wait(3000);eq(at(),was,'row of the last food');eq(meals(f),[('Bread','100'),('Cheese','100')]);p.reload();p.openfood();eq(p.fj('entriesFor(todayStr()).length'),2)
@test('REL-03 an old app version removes a row in the middle of this phone\'s save','fail','pass')
def _(b):
    for moment in(0,1,2):      # just before the write, just after it, and while looking at the rows
        f=Fake(flags=dict(FLAGS));p=Eater(b,f);p.fsetup();ids=lunch(p,'Apple','Bread','Cheese','Dates');p.fj('syncNow("x")');p.wait(2500);tab=f.tabs['CT_FoodEntries'];n=tab[0].index('name');real=f.handle;seen=[]
        def old_app(route):
            q=route.request;write=q.method in('PUT','POST') and 'sheets.googleapis' in q.url and 'CT_FoodEntries' in U.unquote(q.url)+(q.post_data or '')
            read=q.method=='GET' and 'CT_FoodEntries' in U.unquote(q.url)
            if len(seen)==0 and ((moment==0 and write) or (moment==2 and read)):seen.append(1);del tab[[r[n] for r in tab].index('Apple')]
            if moment==1 and write and not seen:real(route);seen.append(1);del tab[[r[n] for r in tab].index('Apple')];return
            return real(route)
        p.c.unroute('**/*');p.c.route('**/*',old_app);p.fj("(CT.updateentry('%s',{grams:250}),syncNow('x'))"%ids[1]);p.wait(4000);assert seen,'the old app never acted'
        eq(meals(f),[('Bread','250'),('Cheese','100'),('Dates','100')],'moment %d'%moment);eq(p.err,[],'page errors');p.c.close()
@test('REL-03 independent edit of third food during old-device first-row deletion','fail','pass')
def _(b):
    f=Fake(flags=dict(FLAGS));p=Eater(b,f)
    # Deliberately use the direct setup/save path and four stable request IDs.
    p.pg.evaluate("FitcoShell.go('food')");p.wait(1500)
    o=dict(name='Beta',mode='paste',url='https://docs.google.com/spreadsheets/d/%s/edit'%SID,phase='cut',weight=180,goal=170,kcal=2000,protein=150,fat=60)
    r=p.fj("(async()=>await TrackerSetupFlow.apply(%s))()"%json.dumps(o));assert 'ERR' not in str(r),r;p.wait(1000)
    for n in range(1,5):
        p.fj("CT.addentry({clientRequestId:'r%d',day:todayStr(),meal:'lunch',grams:100,food:{id:'x',name:'Food %d',p100:10,c100:10,f100:1,fib100:''}}).status"%(n,n))
    p.fj("syncNow('x')");p.wait(1500)
    h=f.tabs['CT_FoodEntries'][0];key=h.index('id');grams=h.index('grams')
    def active():
        rows=[r for r in f.tabs['CT_FoodEntries'][1:] if r and r[key]]
        eq(len(rows),len({r[key] for r in rows}),'no duplicate food IDs')
        return {r[key]:copy.deepcopy(r) for r in rows}
    before=active();eq(set(before),{'e_r1','e_r2','e_r3','e_r4'})
    hit=[]
    def legacy_delete(req,url,path):
        if hit:return
        raw=U.unquote(req.url)+(req.post_data or '')
        if req.method in ('PUT','POST') and ('CT_FoodEntries' in raw or 'findReplace' in raw) and 'e_r3' in raw:
            tab=f.tabs['CT_FoodEntries'];i=next(i for i,r in enumerate(tab[1:],1) if r[key]=='e_r1');hit.append(copy.deepcopy(tab[i]));del tab[i]
    f.fail=legacy_delete;p.fj("(CT.updateentry('e_r3',{grams:333}),syncNow('x'))");p.wait(4000);f.fail=None
    after=active();print('         synthetic foods before:',json.dumps(before),flush=True);print('         synthetic foods after:',json.dumps(after),flush=True)
    assert hit,'concurrent delete was not injected'
    # Ambiguous deletion may restore Food 1 under the conservative policy. No other entry may be lost or duplicated.
    assert {'e_r2','e_r3','e_r4'}<=set(after)<={'e_r1','e_r2','e_r3','e_r4'},set(after)
    eq(after['e_r2'],before['e_r2'],'Food 2 unchanged');eq(after['e_r4'],before['e_r4'],'Food 4 unchanged')
    eq(float(after['e_r3'][grams]),333,'intended edit')
@test('NUT-01 label calories are used, and gaps are flagged','fail','pass')
def _(b):
    f=Fake(flags=dict(FLAGS));p=Eater(b,f);p.fsetup();go=lambda o:p.fj("(()=>{const x=offToFood(%s),e=CT.addentry({day:todayStr(),meal:'snack',grams:100,food:x}).entry;return [e.kcal,typeof foodWarnings==='function'?foodWarnings(x).length:0]})()"%json.dumps(o))
    eq(go(OFF('Beer',43,.5,3.6,0,code='1')),[43,1]);eq(go(OFF('Protein bar',500,20,None,None,code='2'))[0],500);assert go(OFF('Protein bar',500,20,None,None,code='3'))[1]>=1;eq(go(OFF('Yogurt',None,10,3.5,0,code='4')),[54,0]);eq(go(OFF('Mixed up',4000,10,10,0,code='5'))[0],80)
@test('NUT-01 foods and entries saved before this change keep their calories','pass','pass')
def _(b):
    f=Fake(flags=dict(FLAGS));p=Eater(b,f);p.fsetup();eq(p.fj("(()=>{const e={grams:150,p100:10,c100:20,f100:5,fib100:'',kcal:0};recompute(e);const r=saveFoodToLibrary({id:'x',name:'Old',p100:10,c100:20,f100:5,kcal100:165});return [e.kcal,CT.addentry({day:todayStr(),meal:'snack',grams:100,food:r}).entry.kcal]})()"),[247.5,165])
@test('NUT-01 calories survive the Sheet and a second phone','fail','pass')
def _(b):
    f=Fake(flags=dict(FLAGS));p=Eater(b,f);p.fsetup();p.fj("CT.addentry({day:todayStr(),meal:'snack',grams:355,unit:'ml',food:offToFood(%s)})"%json.dumps(OFF('Beer',43,.5,3.6,0)));p.fj('syncNow("x")');p.wait(2500);q=Eater(b,f);q.openfood();eq(q.fj("(()=>{const e=entriesFor(todayStr())[0];return CT.updateentry(e.id,{grams:710}).entry.kcal})()"),305.3)
@test('NUT-04 a 355 ml drink opens at 355 ml','fail','pass')
def _(b):
    f=Fake(flags=dict(FLAGS));p=Eater(b,f);p.fsetup();p.fj("openAmount(offToFood(%s),{day:todayStr(),meal:'snack'})"%json.dumps(OFF('Cola',42,0,10.6,0,serving_size='355 ml',serving_quantity=355)));p.wait(500);t=food(p.pg);eq([t.locator('#qty').input_value(),t.locator('#unit').input_value()],['355','ml']);t.evaluate("()=>document.querySelector('[data-q=\"1/2\"]').click()");eq(t.locator('#qty').input_value(),'177.5')
    p.fj('closeAllSheets()');p.fj("openAmount(offToFood(%s),{day:todayStr(),meal:'snack'})"%json.dumps(OFF('Cookies',480,5,65,22,serving_size='2 cookies (30 g)',serving_quantity=30)));p.wait(500);eq(t.locator('#qty').last.input_value(),'1')
@test('NUT-03 a new person never sees the owner\'s targets or rules','fail','pass')
def _(b):
    f=Fake(flags=dict(FLAGS));p=Eater(b,f);p.fsetup();eq(p.fj("['maintenance','bulk','minicut'].map(x=>[settingsTargets(x).kcal,settingsTargets(x).proteinMin]).flat().filter(x=>x!=null)"),[]);eq(p.fj("settingsTargets('cut').proteinMin"),120)
    p.pg.evaluate("FitcoShell.go('diet')");p.wait(1500);p.fj("($('#phSel').value='maintenance',ACTIONS?.switchPhase?.())") if p.fj("typeof ACTIONS!=='undefined'") else food(p.pg).evaluate("()=>{document.querySelector('#phSel').value='maintenance';document.querySelector('[data-act=switchPhase]').click()}");p.wait(800);eq(p.fj('currentPhase().phase'),'cut','phase must not change without targets')
    food(p.pg).evaluate("()=>{const s=document.querySelector('#tgPhase');s.value='cut';s.dispatchEvent(new Event('change',{bubbles:true}))}");p.wait(400);food(p.pg).evaluate("()=>{document.querySelector('#tg_proteinMin').value='110';document.querySelector('[data-act=saveTargets]').click()}");p.wait(900);eq(p.fj("settingsTargets('cut').proteinMin"),110,'protein below 170 g')
@test('NUT-02 no suggestion goes below the calorie minimum','fail','pass')
def _(b):
    f=Fake(flags=dict(FLAGS));p=Eater(b,f);p.fsetup(kcal=1550,protein=110,fat=45)
    go=lambda carbs:p.fj("""(()=>{const t=todayStr();CT.updatesettings({photo_anchor_date:t});CT.updatetargets('cut',{carbs:%d});for(let i=0;i<30;i++){const d=addDays(t,-i);CT.upsertdaily(d,{weight:150});if(!entriesFor(d).length)for(const meal of ['breakfast','lunch'])CT.addentry({day:d,meal,grams:100,food:{id:'f',name:'x',p100:50,c100:80,f100:20}})}
      for(const r of Object.values(T('Phases')))delete T('Phases')[r.id];putRec('Phases',{id:'p0',startDate:addDays(t,-40),phase:'cut'});const s=smartSuggestion();return s&&[s.change,s.newKcal??null,s.why]})()"""%carbs)
    low=go(170);assert low and low[0]==0 and 'below 1,500' in low[2],low;ok=go(300);assert ok[0]==-150 and ok[1]>=1500,ok

@test('NUT-02 targets under 1,500 warn first, and targets under 1,200 cannot be saved','fail','pass')
def _(b):
    f=Fake(flags=dict(FLAGS));p=Eater(b,f);p.fsetup();t=food(p.pg);p.pg.evaluate("FitcoShell.go('diet')");p.wait(1500);p.asked.clear()
    def save(kcal,no=False):
        p.no=no;t.evaluate("k=>{const e=document.querySelector('#tg_kcal');e.value=k;e.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('[data-act=saveTargets]').click()}",str(kcal));p.wait(900);return p.fj("settingsTargets('cut').kcal")
    low=lambda k,want:abs(k-want)<=2
    k=save(1100);assert k==1900 and not p.asked,(k,p.asked);assert 'lowest target you can save is 1,200' in t.inner_text('#banner')
    k=save(1300,no=True);assert k==1900 and len(p.asked)==1 and '1,300' in p.asked[0].replace('1,299','1,300').replace('1,301','1,300').replace('1,302','1,300').replace('1,298','1,300'),(k,p.asked)
    k=save(1300);assert low(k,1300) and len(p.asked)==2,(k,p.asked);k=save(1200);assert low(k,1200),k;p.asked.clear();k=save(1600);assert low(k,1600) and not p.asked,(k,p.asked)
@test('NUT-02 setup refuses a target under 1,200','fail','pass')
def _(b):
    f=Fake(flags=dict(FLAGS),linked=False);p=Eater(b,f,sheet=False);p.pg.evaluate("FitcoShell.go('ctSetup')");p.wait(2500);t=food(p.pg);[z.click() for z in t.locator('#fx-ok').all()[:1]]
    for i,v in (('suName','Beta'),('suW','150'),('suG','140'),('suK','1000'),('suP','110'),('suF','40')):t.locator('#'+i).fill(v)
    if t.locator('#ctAdult').count():t.locator('#ctAdult').check()
    t.locator('#suGo').click();p.wait(1500);assert 'lowest target you can save is 1,200' in t.inner_text('#suMsg'),t.inner_text('#suMsg');eq([l for l in f.log if l[0]=='POST' and l[1].endswith('/files')],[],'nothing created')

# ---- Restore, choices and leaving ----
def blank(p):p.pg.evaluate("Object.keys(localStorage).filter(k=>!/auth/.test(k)).forEach(k=>localStorage.removeItem(k))");p.reload()
@test('UX-03 a new phone restores everything in one tap','fail','pass')
def _(b):
    f=Fake(flags=dict(FLAGS));p=Eater(b,f);p.setup('ul');p.fsetup();p.log3(100);p.wait(1500);p.c.close()
    f.sheet='https://docs.google.com/spreadsheets/d/%s/edit'%SID;q=Eater(b,f,sheet=False);q.pg.get_by_role('button',name='Restore my data').click(timeout=4000);q.wait(6000);q.show();eq(q.js('sessions.length'),1);eq(q.fj("settingsTargets('cut').kcal"),1900);eq(q.err,[],'page errors')
@test('SEC-05 a phone that relied on the old built-in Sheet link keeps working without it','fail','pass')
def _(b):
    code=''.join(open(os.path.join(A.app,n),encoding='utf-8').read() for n in('config.js','fitness-config.js'));import re;assert not re.search(r'spreadsheets/d/[\w-]{20}',code),'a Sheet link is in public code'
    f=Fake(flags=dict(FLAGS));p=Eater(b,f);p.setup('ul');p.fsetup();p.log3(100);p.wait(1500)
    p.pg.evaluate("(()=>{for(const k of ['fitco-sheet-url','ct_sheet_url_v1'])localStorage.removeItem(k);const c=JSON.parse(localStorage.getItem('cpb-sync'));delete c.url;localStorage.setItem('cpb-sync',JSON.stringify(c))})()");p.reload()
    p.show();p.log3(110);p.wait(1500);eq(sheet(f)['workouts'],2);p.openfood();lunch(p,'Apple');p.fj('syncNow("x")');p.wait(2500);eq(meals(f),[('Apple','100')]);eq(p.err,[],'page errors')
@test('UX-03 when no Sheet is found, the next step is clear','fail','pass')
def _(b):
    f=Fake(flags=dict(FLAGS));q=Phone(b,f,sheet=False);q.pg.get_by_role('button',name='Restore my data').click(timeout=4000);q.wait(1500);assert 'could not find your Sheet' in q.pg.inner_text('body');assert q.pg.get_by_role('button',name='Paste my Sheet link').is_visible()
@test('PRIV-01 setup waits for the 18+ and privacy box, and shares nothing by default','fail','pass')
def _(b):
    f=Fake(flags=dict(FLAGS),linked=False);p=Phone(b,f,sheet=False);p.pg.evaluate("FitcoShell.go('fitSetup')");p.wait(2000);x=fit(p.pg)
    x.locator('#su-name').fill('Beta');x.locator('#su-go').click();p.wait(600);assert '18 or older' in x.inner_text('#su-msg');eq([l for l in f.log if l[0]=='POST' and 'drive' in l[1]],[],'nothing created yet')
    x.locator('#suAdult').check();x.locator('#su-go').click();p.wait(5000);assert any(l[0]=='POST' and l[1].endswith('/files') for l in f.log),'Sheet made';eq([l[:2] for l in f.log if l[0]=='POST' and 'permissions' in l[1]],[],'shared without being asked')
@test('PRIV-01 no photo leaves the phone before a yes','fail','pass')
def _(b):
    f=Fake(flags={**FLAGS,'scanBudget':True,'photoRead':True});p=Eater(b,f);p.fsetup();sent=lambda:sum('/read-photo' in l[1] for l in f.log);read="(window.__r=aiRead('label','data:image/jpeg;base64,AA').then(()=>'sent',e=>e.message),0)"
    p.fj(read);p.wait(900);eq(sent(),0,'photos sent before the answer');t=food(p.pg);assert 'Google Gemini' in t.inner_text('body');[z.click() for z in t.locator('#fx-ok').all()[:1]];t.get_by_role('button',name='Send photo').click();p.wait(1200);eq(sent(),1);p.fj(read);p.wait(1200);eq(sent(),2,'asked only once')
@test('PRIV-02 leaving clears server records, then this phone','fail','pass')
def _(b):
    f=Fake(flags={**FLAGS,'safeLeave':True});p=Eater(b,f);p.setup('ul');p.fsetup();p.pg.evaluate("FitcoShell.go('today')");p.wait(900);p.pg.evaluate("FitcoShell.go('leave')");p.wait(700);p.pg.locator('#fx-del').click();p.wait(4000);eq(getattr(f,'left',0),2,'server delete calls');eq(p.pg.evaluate("Object.keys(localStorage).filter(k=>/^(cpb-|ct_)/.test(k)&&!/seed/.test(k))"),[])
@test('Someone who only set up food does not see a false Check sync warning','fail','pass')
def _(b):
    f=Fake(flags=dict(FLAGS));p=Eater(b,f);p.fsetup();p.pg.evaluate("FitcoShell.go('today')");p.wait(5000);s=p.pg.evaluate("document.querySelector('#status').textContent");assert s!='Check sync',s
    f.fail=lambda q,u,path:500 if 'sheets.googleapis' in u.netloc else None;p.js('loadAll(true)');p.wait(1500);assert p.js('lastFailure'),'a real failure must still show'
# ---- First workout, offline files, screen readers ----
@test('UX-04 new people get check marks and the rest timer. Existing choices stay','fail','pass')
def _(b):
    f=Fake(flags=dict(FLAGS),linked=False);p=Phone(b,f,sheet=False);p.pg.evaluate("FitcoShell.go('fitSetup')");p.wait(2000);x=fit(p.pg);x.locator('#su-name').fill('Beta')
    if x.locator('#suAdult').count():x.locator('#suAdult').check()
    x.locator('#su-go').click();p.wait(5000);eq(p.js('[setTools.checks,restCfg.on]'),[1,1]);p.c.close()
    q=Phone(b,Fake(flags=dict(FLAGS)));q.js("ls.set('tfc-set-tools',{checks:0,counter:1})");q.reload();q.js('startWithTools()');eq(q.js("ls.get('tfc-set-tools')"),{'checks':0,'counter':1})
@test('SEC-03 PWA-01 no scripts or fonts come from other companies','fail','pass')
def _(b):
    f=Fake(flags=dict(FLAGS));seen=[];p=Eater(b,f);p.pg.on('request',lambda q:seen.append(q.url));p.fsetup();p.show();p.fj("loadScript(realAiRead&&document.documentElement.innerHTML&&'zxing.min.js')") if False else food(p.pg).evaluate("async()=>{const u=[...document.scripts].map(s=>s.textContent).join('').match(/loadScript\\('([^']*zxing[^']*)'\\)/i)?.[1]||[...document.scripts].map(s=>s.textContent).join('').match(/loadScript\\('([^']*index\\.min\\.js)'\\)/)[1];await new Promise(r=>{const s=document.createElement('script');s.src=u;s.onload=s.onerror=r;document.head.append(s)})}");p.wait(500)
    eq(sorted({u.split('/')[2] for u in seen if any(d in u for d in('fonts.g','jsdelivr'))}),[]);assert food(p.pg).evaluate("typeof ZXing==='object'&&document.fonts.load('700 16px \"Barlow Condensed\"').then(x=>x.length>0)")
@test('UI-02 fields have names, Escape closes a sheet, and focus returns','fail','pass')
def _(b):
    f=Fake(flags=dict(FLAGS));p=Eater(b,f);p.fsetup();t=food(p.pg);p.pg.evaluate("FitcoShell.go('diet')");p.wait(1500)
    eq(t.evaluate("[...document.querySelectorAll('label.f')].filter(l=>{const n=l.nextElementSibling,x=n&&(n.matches('input,select,textarea')?n:n.querySelector('input:not([type=hidden]),select,textarea'));return x&&!l.contains(x)&&!x.labels?.length}).length"),0,'fields without a name')
    t.evaluate("()=>{const b=[...document.querySelectorAll('button')].find(x=>x.offsetParent);b.id='opener';b.focus()}");p.fj("openSheet('Test','<button>One</button>')");p.wait(300);assert t.evaluate("document.querySelector('.sheet').contains(document.activeElement)"),'focus stayed behind';t.locator('.sheet').last.press('Escape');p.wait(300);eq([t.locator('.sheet').count(),t.evaluate('document.activeElement.id')],[0,'opener'])

# ---- Check-in answers and recovery patterns ----
ASK={**FLAGS,'adaptiveTraining':True,'signals':True,'signalRecovery':True,'signalSpace':True,'signalLink':True,'progressTabs':True}
def answer(p,values,days=0):
    """Log one workout and answer the check-in for its first lift, without accepting the suggestion."""
    p.js("(()=>{const e=PG[state.dayIdx].ex[0];view=state.dayIdx;const x=dd()[e.id]={};for(let i=0;i<setsFor(e);i++)x['m'+i]={w:'100',r:String(e.lo)};reviewFinish()})()")
    x=fit(p.pg);x.locator('[data-feedback="0"]').evaluate("d=>d.open=true")
    for i,v in enumerate(values):x.locator('[data-feedback="0"] select').nth(i).select_option(str(v))
    p.js("(()=>{const real=Date.now;Date.now=()=>real.call(Date)-%d*864e5;$('#m-act [data-act=fxfinish]').click();setTimeout(()=>{Date.now=real},300)})()"%days);p.wait(900)
@test('Signals keeps every check-in answer, on every phone, and Undo removes it','fail','pass')
def _(b):
    f=Fake(flags=dict(ASK));p=Phone(b,f);p.setup('ul');p.js("putSettings({...settings,vp:{...settings.vp,adaptive:true,auto:false}})");p.wait(1200);p.show()
    for n in range(14):answer(p,[2,1,2 if n%2 else 1,0],days=60-n)
    p.wait(2000);saved="sessions.filter(s=>s.answers).length";eq(p.js(saved),14,'answers kept');eq(p.js('decisionLog().length'),0,'suggestion was not accepted')
    eq(f.tabs['TFC Log'][0][20],'Exercise check-in');eq(sum(1 for r in f.tabs['TFC Log'][1:] if len(r)>20 and str(r[20]).startswith('Reps left 2')),14,'answers in the Sheet')
    q=Phone(b,f);eq(q.js(saved),14,'second phone');q.c.close();p.js('undo()');p.wait(1800);eq(p.js(saved),13);eq(sum(1 for r in f.tabs['TFC Log'][1:] if len(r)>20 and r[20]),13,'after Undo');eq(p.err,[],'page errors')
@test('Signals shows recovery patterns only when switched on','fail','pass')
def _(b):
    f=Fake(flags=dict(ASK));p=Eater(b,f);p.setup('ul');p.fsetup()
    p.js("(()=>{const e=PG[0].ex[0];sessions=[...Array(8)].map((_,n)=>({id:'t'+n,program:PROGS.active,ts:Date.now()-(n*7+8)*864e5,block:1,cycle:1,week:1,easy:false,day:PG[0].key,dayName:PG[0].name,notes:{},answers:{[e.id]:[2,1,1,n<4?2:0]},sets:[...Array(n<4?14:9)].map((_,i)=>({ex:e.id,name:e.name,m:e.m[0],k:'m',i,w:100,r:8,bw:0}))}));ls.set('cpb-sessions',sessions)})()")
    p.pg.evaluate("FitcoShell.go('insights')");p.wait(1500);t=p.pg.inner_text('#page');assert 'Your recovery patterns' in t and '4 of 8' in t and '14 sets a week: 4 of 4 flagged' in t,t[:600]
    f.flags['signalRecovery']=False;p.reload();p.pg.evaluate("FitcoShell.go('insights')");p.wait(1500);assert 'recovery patterns' not in p.pg.inner_text('#page');eq(p.err,[],'page errors')

# ---- 2.7.0: a new person's first days ----
NEW={**FLAGS,'progressionModels':False,'easySetup':True,'quickFood':True,'effortTargets':True,'groupCheckin':True,'quickSettings':True}
TRAIN={**NEW,'adaptiveTraining':True,'autonomousTraining':True}
def fill_sets(p):p.js("(()=>{dayExercises().forEach(e=>{const x=dd()[e.id]={};for(let i=0;i<setsFor(e);i++)x['m'+i]={w:'100',r:String(e.lo+1)}});saveDraft();renderList();reviewFinish()})()");p.wait(500)
@test('UX-01 one short setup makes the Sheet, targets, program and training days','fail','pass')
def _(b):
    f=Fake(flags=dict(NEW),linked=False);p=Phone(b,f,sheet=False);g=p.pg;p.wait(1500);go=lambda:(g.click('.su button.primary'),p.wait(350));err=lambda:g.inner_text('.su-error')
    g.fill('[name=name]','Alex');go();assert '18 or older' in err(),err()
    g.check('#newAdult');go()
    for k,v in dict(weight='185',target='120',age='17',feet='5',inches='9').items():g.fill(f'[name={k}]',v)
    g.check('[name=sex][value=m]');g.check('[name=activity][value=light]');go();assert 'adults 18' in err(),err()
    g.fill('[name=age]','34');go();assert 'below the healthy range' in err(),err()
    g.fill('[name=target]','170');go();assert '1,940' in g.inner_text('.su-targets'),g.inner_text('.su-targets')
    g.click('.su summary');g.fill('[name=kcal]','1100');go();assert '1,200' in err(),err()
    g.fill('[name=kcal]','2000');go();go()
    g.wait_for_selector('text=You’re ready',timeout=30000);s={r[0]:r[1] for r in f.tabs['CT_Settings'] if r}
    eq([s[k] for k in('phase','start_weight','goal_low','training_days','cut_kcal')],['cut','185','170','1,2,4,5','2000'],'saved in the Sheet')
    eq({r[1] for r in f.tabs['TFC Program'][1:] if len(r)>1 and r[1]}!=set(),True,'program saved')
    said=json.dumps(f.tabs);assert not any(x in said.lower() for x in('"age"','"height"','"sex"')),'body details were saved'
    g.click('[data-go=logFood]');p.wait(2500);assert food(g).locator('.sheet [type=search],.sheet input[placeholder^=Search]').first.is_visible(),'search is open';eq(p.err,[],'page errors')
# ---- setup under a bad signal. It may say "saved" only when the Sheet has all of it, and there is only ever one Sheet.
QUICK="{const r=window.setTimeout;window.setTimeout=(f,ms,...a)=>r(f,ms>400?ms/8:ms,...a)}"      # long retry waits run faster
DONE='Everything is saved in your own Google Sheet';sheets=lambda f:sum(1 for x in f.log if x[0]=='POST' and x[1].endswith('/drive/v3/files'))
def starter(b,f):
    p=Phone(b,f,sheet=False);p.c.add_init_script(QUICK);p.pg.goto(B);p.wait(1800);g=p.pg;go=lambda:(g.click('.su button.primary'),p.wait(150));g.fill('[name=name]','Alex');g.check('#newAdult');go()
    for k,v in dict(weight='185',target='170',age='34',feet='5',inches='9').items():g.fill(f'[name={k}]',v)
    g.check('[name=sex][value=m]');g.check('[name=activity][value=light]');go();go();return p
def tap(p):
    """Finish setup or Try again, then wait for the answer."""
    p.pg.locator('.su button.primary').first.click();p.pg.wait_for_function("()=>!FitSetup.busy()&&!document.querySelector('.su-list:not(.su-left)')",timeout=60000);p.wait(200);return p.pg.inner_text('#page')
def missing(f):
    s={r[0]:r[1] for r in f.tabs.get('CT_Settings',[]) if r};prog=[r for r in f.tabs.get('TFC Program',[])[1:] if len(r)>4 and r[4]]
    return [k for k,ok in dict(goal=s.get('phase')=='cut',weight=s.get('start_weight')=='185',calories=s.get('cut_kcal')=='1940',days=s.get('training_days')=='1,2,4,5',program=len(prog)>5 and len({r[4] for r in prog})==len(prog)).items() if not ok]
@test('UX-01 setup never says saved while the program is missing from the Sheet','fail','pass')
def _(b):
    f=Fake(flags=dict(NEW),linked=False);p=starter(b,f);f.fail=lambda q,u,path:'abort' if 'TFC' in path+U.unquote(u.query)+(q.post_data or '') else None
    for turn in('first try','second try'):
        said=tap(p);assert 'Setup isn’t finished yet' in said and DONE not in said,turn+': '+said[:200]
        assert re.search(r'Workout program\s*Not saved yet',said) and re.search(r'targets\s*Saved',said),said
    eq(missing(f),['days','program'],'still out');f.fail=None;said=tap(p);assert DONE in said,said[:300];eq(missing(f),[],'in the Sheet when it said saved');eq(sheets(f),1,'Sheets made');eq(p.err,[],'page errors')
@test('UX-01 setup never says saved while the training days are missing from the Sheet','fail','pass')
def _(b):
    f=Fake(flags=dict(NEW),linked=False);p=starter(b,f);f.fail=lambda q,u,path:'abort' if '1,2,4,5' in (q.post_data or '') else None
    said=tap(p);assert re.search(r'Workout program\s*Saved',said) and re.search(r'Training days\s*Not saved yet',said),said[:300];eq(missing(f),['days'])
    f.fail=None;said=tap(p);assert DONE in said,said[:300];eq(missing(f),[],'in the Sheet when it said saved');eq(sheets(f),1,'Sheets made');eq(p.err,[],'page errors')
@test('UX-01 a setup that lost signal continues after the app is closed and opened','fail','pass')
def _(b):
    f=Fake(flags=dict(NEW),linked=False);p=starter(b,f);g=p.pg;f.fail=lambda q,u,path:'abort' if q.method!='GET' and 'sheets.' in u.netloc else None
    said=tap(p);assert 'Setup isn’t finished yet' in said,said[:300];g.click('[data-later]');p.wait(900);assert 'Finish setting up' in g.inner_text('#page'),g.inner_text('#page')[:300]
    g.goto('about:blank');f.fail=None;g.goto(B);p.wait(2500);said=g.inner_text('#page');assert 'Setup isn’t finished yet' in said or DONE in said,said[:300]
    if DONE not in said:said=tap(p)
    assert DONE in said,said[:300];eq(missing(f),[],'in the Sheet when it said saved');eq(sheets(f),1,'Sheets made');eq(g.evaluate("localStorage.getItem('fitco-setup-v1')"),None,'record removed');eq(p.err,[],'page errors')
@test('UX-01 a lost reply from Google never makes a second Sheet','fail','pass')
def _(b):
    f=Fake(flags=dict(NEW),linked=False);p=starter(b,f)
    def fail(q,u,path):
        if q.method=='POST' and path.endswith('/files'):fail.made+=1;return 'abort'
    fail.made=0;f.fail=fail;said=tap(p);assert 'did not finish' in said,said[:300];said=tap(p);assert 'Wait two minutes' in said,said[:300];eq(fail.made,1,'asked once')
    f.drive=True;said=tap(p);assert DONE in said,said[:300];eq(fail.made,1,'Sheets made');eq(missing(f),[]);eq(p.err,[],'page errors')
@test('UX-01 food setup that stopped halfway is finished by trying again, on the short and the older form','fail','pass')
def _(b):
    f=Fake(flags=dict(NEW),linked=False);p=starter(b,f);g=p.pg;f.fail=lambda q,u,path:'abort' if q.method!='GET' and 'CT_Daily' in path else None
    said=tap(p);assert 'Setup isn’t finished yet' in said,said[:300];eq(g.evaluate("!!JSON.parse(localStorage.ct_meta_v1).lastSync"),True,'part of it arrived')
    f.fail=None;said=tap(p);assert DONE in said,said[:300];eq(missing(f),[]);eq(g.evaluate("localStorage.getItem('ct_setup_pending')"),None,'nothing left open');eq(p.err,[],'page errors');p.c.close()
    f=Fake(flags={**NEW,'easySetup':False},linked=False);p=Phone(b,f,sheet=False);p.c.add_init_script(QUICK);p.pg.goto(B);p.wait(1500);g=p.pg;g.evaluate("FitcoShell.go('ctSetup')");p.wait(1500)
    ask=lambda:g.evaluate("async()=>{try{return (await document.querySelector('iframe[src^=\"tracker\"]').contentWindow.TrackerBridge.enroll({name:'Alex',mode:'create',url:'',phase:'cut',weight:185,goal:170,kcal:1940,protein:170,fat:60})).status}catch(e){return e.message}}")
    f.fail=lambda q,u,path:'abort' if 'sheets.' in u.netloc and q.method!='GET' else None;assert 'saved on this phone' in ask();f.fail=None;eq(ask(),'ok','second try');eq(sheets(f),1,'Sheets made')
@test('UX-01 the invite form uses plain choices and switches the short setup on','fail','pass')
def _(b):
    f=Fake(flags=dict(NEW));f.admin=True;p=Phone(b,f);g=p.pg;g.evaluate("FitcoShell.go('invite')");p.wait(700);g.fill('#fx-in','Sam');g.fill('#fx-ie','sam@example.com');g.locator('[data-grant]').first.check()
    g.click('.fx-start summary');g.select_option('[data-profile=phase]','cut');[g.locator(f'[data-day="{d}"]').check(force=True) for d in(1,4)];g.fill('[data-profile=kcal]','900');g.click('#fx-go');p.wait(300);assert '1,200' in g.inner_text('#fx-out')
    g.fill('[data-profile=kcal]','2100');g.click('#fx-go');g.wait_for_selector('#fx-share');inv=[c[1] for c in f.calls if c[0]=='/admin/invite'];eq(len(inv),1);eq({k:v for k,v in inv[0]['profile'].items() if v},{'phase':'cut','kcal':'2100','training_days':'1,4'})
    sent=[c[1] for c in f.calls if c[0]=='/admin/flag'];eq({(c['on'],c['email']) for c in sent},{(True,'sam@example.com')});assert {'easySetup','quickFood','effortTargets','groupCheckin','quickSettings'}<={c['key'] for c in sent},sent;eq(p.err,[],'page errors')
@test('UX-06 a saved food is logged from Today in four taps or fewer','fail','pass')
def _(b):
    f=Fake(flags=dict(NEW));p=Eater(b,f);p.fsetup();p.fj("CT.createcustomfood({name:'Oats',p100:13,c100:68,f100:7,serving:50})");p.pg.evaluate("FitcoShell.go('today')");p.wait(1200)
    p.pg.locator('#page button',has_text='Log food').first.click();p.wait(1200);t=food(p.pg);t.locator('.res [role=button]',has_text='Oats').first.click();p.wait(600);t.locator('.sheet button',has_text='Log to').last.click();p.wait(900)
    eq(p.fj('entriesFor(todayStr()).map(e=>e.name)'),['Oats'],'logged in three taps');eq(p.err,[],'page errors')
@test('PRG-03 each week shows an effort target, and new programs do half the sets in the easy week','fail','pass')
def _(b):
    f=Fake(flags=dict(NEW));p=Phone(b,f);p.setup('ul');week=lambda n:p.js("(()=>{const w=state.week;state.week=%d;renderAll();const r=[$('.effort').textContent,PG[0].ex.map(e=>setsFor(e)),dayExercises().reduce((n,e)=>n+e.drops,0)];state.week=w;renderAll();return r})()"%n)
    base=week(1);eq([week(n)[0] for n in(1,2,3)],['Stop 3 reps short','Stop 2 reps short','Stop 1 rep short']);assert week(4)[0].startswith('Go until no clean reps are left'),week(4)
    easy=week(5);eq(easy[0],'Stop at least 4 reps short');eq(easy[1],[-(-n//2) for n in base[1]],'half the sets');eq(easy[2],0,'no drop sets');assert base[2]>0;eq(week(4)[1],base[1],'build weeks keep their sets')
    p.reload();eq(week(5)[1],easy[1],'after a reload');p.js("(()=>{const {easyHalf,...vp}=settings.vp;settings={...settings,vp}})()");eq(week(5)[1:],base[1:],'an older program keeps every set')
    f.flags['effortTargets']=False;p.reload();eq(p.pg.evaluate("0")+fit(p.pg).locator('.effort').count(),0,'switched off');eq(p.err,[],'page errors')
@test('PRG-04 a full Upper workout needs 12 or fewer check-in answers','fail','pass')
def _(b):
    f=Fake(flags=dict(TRAIN));p=Phone(b,f);p.setup('ul');p.js("putSettings({...settings,vp:{...settings.vp,adaptive:true,auto:true}})");p.wait(900);p.show();x=fit(p.pg);eq(x.locator('#list [data-recovery],#list [data-inline-panel]').count(),0,'no questions during the workout')
    fill_sets(p);groups=x.locator('[data-group]');asks=x.locator('[data-group] fieldset').count();assert 0<asks<=12,asks;eq(x.locator('[data-group] .fx-left select').first.input_value(),'3','reps left starts at this week\'s target')
    for i in range(groups.count()):groups.nth(i).locator('[data-group-ask=ready]').first.click();groups.nth(i).locator('[data-group-ask=feel]').nth(1).click()
    x.locator('#m-act [data-act=cancel]').click();p.wait(200);p.js('reviewFinish()');p.wait(300);eq(x.locator('[data-group] [aria-pressed=true]').count(),asks,'answers kept after going back')
    x.locator('#m-act [data-act=fxfinish]').click();p.wait(2500);a=p.js('Object.values(sessions[0].answers)');eq(len(a),x.locator('body').count()*6,'every adjustable lift has an answer');eq(a[0],[3,1,1,0]);eq(p.js("Object.values(state.targets).filter(t=>/^Feedback/.test(t.note)).length"),6,'targets set');eq(p.err,[],'page errors')
@test('PRG-04 the short check-in and the long one give the same next targets','fail','pass')
def _(b):
    out=[]
    for short in(True,False):
        f=Fake(flags={**TRAIN,'groupCheckin':short,'inlineExerciseFeedback':False});p=Phone(b,f);p.setup('ul');p.js("putSettings({...settings,vp:{...settings.vp,adaptive:true,auto:true}})");p.wait(900);p.show();fill_sets(p);x=fit(p.pg)
        if short:
            for i in range(x.locator('[data-group]').count()):
                q=x.locator('[data-group]').nth(i);q.locator('[data-group-ask=ready]').nth(i%3).click();q.locator('[data-group-ask=feel]').nth(i%3).click()
            v=x.evaluate("()=>[...document.querySelectorAll('[data-feedback]')].sort((a,b)=>a.dataset.feedback-b.dataset.feedback).map(b=>[...b.querySelectorAll('select')].map(s=>s.value))")
        else:
            for i,row in enumerate(v):
                x.locator(f'[data-feedback="{i}"]').evaluate('d=>d.open=true')
                for j,n in enumerate(row):x.locator(f'[data-feedback="{i}"] select').nth(j).select_option(n)
        x.locator('#m-act [data-act=fxfinish]').click();p.wait(2000);out.append(p.js("PG[0].ex.map(e=>[state.targets[e.id]?.w,state.targets[e.id]?.note])"));eq(p.err,[],'page errors');p.c.close()
    assert out[0]==out[1],[(a,b) for a,b in zip(*out) if a!=b]
@test('UX-05 training days, daily targets and reminders are one tap from More','fail','pass')
def _(b):
    f=Fake(flags=dict(NEW));p=Eater(b,f);p.setup('ul');p.fsetup();g=p.pg
    for label,want in(('Training days','Training days'),('Daily targets','Phase'),('Reminders','Notifications')):
        g.evaluate("FitcoShell.go('more')");p.wait(900);g.locator('.quick-set button',has_text=label).click();p.wait(1300)
        seen=' '.join(x.inner_text('body') for x in g.frames if x==g.main_frame or x.frame_element().is_visible());assert want in seen,(label,seen[:300])
    for route in('fitAdmin','ctAdmin','program','workout','food'):
        g.evaluate(f"FitcoShell.go('{route}')");p.wait(900)
        for x in g.frames:
            if x!=g.main_frame and x.frame_element().is_visible():assert not __import__('re').search(r'\bAdmin\b|food bookings|to floor|Save & Advance',x.inner_text('body')),route
@test('UI-04 nothing is cut off at 320, 390 or 1440 px, and History starts short','fail','pass')
def _(b):
    for w in(320,390,1440):
        f=Fake(flags=dict(NEW));p=Eater(b,f,w=w,h=900);p.setup('ul');p.fsetup();p.js("(()=>{const now=Date.now();sessions=[...Array(24)].map((_,n)=>{const d=PG[n%4];return {id:'t'+n,program:PROGS.active,ts:now-(n+1)*864e5,date:'x',block:1,cycle:1,week:1,easy:false,day:d.key,dayName:d.name,notes:{},sets:d.ex.flatMap(e=>[...Array(e.sets)].map((_,i)=>({ex:e.id,name:e.name,m:e.m[0],k:'m',i,w:100,r:8,bw:0})))}});ls.set('cpb-sessions',sessions);renderAll()})()")
        for route in('today','food','workout','cut','more','history','program','diet','fitAdmin'):
            p.pg.evaluate(f"FitcoShell.go('{route}')");p.wait(700)
            for x in p.pg.frames:
                if x==p.pg.main_frame or x.frame_element().is_visible():eq(x.evaluate("Math.max(0,document.documentElement.scrollWidth-innerWidth)"),0,f'{route} is wider than {w} px')
            if route=='program':eq(fit(p.pg).evaluate("(()=>{const b=[...document.querySelectorAll('#weekdays [data-weekday]')];return [new Set(b.map(x=>Math.round(x.getBoundingClientRect().top))).size,b.filter(x=>x.scrollWidth>x.clientWidth+1||x.getClientRects().length>1).length,Math.max(...b.map(x=>{const r=document.createRange();r.selectNodeContents(x);return r.getClientRects().length}))]})()"),[1,0,1],f'training days fit one row at {w} px')
            if route=='history':x=fit(p.pg);eq(x.locator('#hist details').count(),10);x.locator('#hist-more').click();p.wait(200);eq(x.locator('#hist details').count(),24)
        p.c.close()
MOUSE_ONLY="()=>[...document.querySelectorAll('[data-act],[data-go],[data-food]')].filter(e=>e.checkVisibility()&&!e.matches('button,a,input,select,textarea,summary,label,[role=button],[aria-hidden=true],.sheet-backdrop,.scrim')&&!e.querySelector('[role=button]')).map(e=>e.outerHTML.slice(0,120))"
NAMELESS="()=>[...document.querySelectorAll('button,select,input:not([type=hidden]),textarea,a[href],summary,[role=button]')].filter(e=>e.checkVisibility({visibilityProperty:true})&&!e.closest('[aria-hidden=true]')).filter(e=>!((e.getAttribute('aria-label')||'').trim()||(e.getAttribute('aria-labelledby')||'').split(' ').some(i=>document.getElementById(i)?.textContent.trim())||[...(e.labels||[])].some(l=>l.textContent.trim())||(!/^(INPUT|SELECT|TEXTAREA)$/.test(e.tagName)&&(e.textContent.trim()||e.querySelector('img[alt]:not([alt=\"\"])')))||(e.title||'').trim())).map(e=>e.outerHTML.slice(0,120))"
@test('UI-02 every button and field has a name for screen readers, and cards work from a keyboard','fail','pass')
def _(b):
    f=Fake(flags=dict(NEW));p=Eater(b,f);p.setup('ul');p.fsetup();g=p.pg
    def names(at):
        for x in g.frames:
            if x==g.main_frame or x.frame_element().is_visible():eq(x.evaluate(NAMELESS),[],at);eq(x.evaluate(MOUSE_ONLY),[],at+': only works with a mouse or finger')
    for route in('today','food','workout','cut','more','history','fitAdmin','ctAdmin','diet','reports','program','prefs','notifications','sync'):
        g.evaluate(f"FitcoShell.go('{route}')");p.wait(900)
        for x in g.frames:
            if x==g.main_frame or x.frame_element().is_visible():x.evaluate("()=>document.querySelectorAll('details').forEach(d=>d.open=true)")
        p.wait(200);names(route);g.evaluate("document.querySelector('#dialog').open&&document.querySelector('#close').click()")
    g.evaluate("FitcoShell.go('food')");p.wait(900);p.fj("openAdd('lunch')");p.wait(500);names('Add food');t=food(g);assert t.evaluate("document.activeElement.closest('.sheet')!==null"),'focus moved into the pop-up';t.locator('.sheet').first.press('Escape');p.wait(400);eq(t.locator('.sheet').count(),0,'Escape closes it')
    p.fj("ACT.quickWeigh()");p.wait(500);names('Weigh in');p.fj('closeSheet()');p.wait(300);card=t.locator('.remind [role=button]').first
    if card.count():card.press('Enter');p.wait(600);assert t.locator('.sheet').count() or 'photo' in t.inner_text('body').lower()
@test('2.7 with its switches off looks and works like 2.6','fail','pass')
def _(b):
    f=Fake(flags={**FLAGS,'progressionModels':False});p=Eater(b,f);p.setup('ul');p.fsetup();g=p.pg;eq(p.js('settings.vp.easyHalf??null'),None);eq(p.js("PG[0].ex.map(e=>setsFor(e,DELOAD()))"),p.js("PG[0].ex.map(e=>setsFor(e,1))"),'easy week sets');eq(fit(g).locator('.effort').count(),0)
    g.evaluate("FitcoShell.go('today')");p.wait(1000);g.locator('#page button',has_text='Log food').first.click();p.wait(1200);eq(food(g).locator('.sheet').count(),0,'Log food opens Food');g.evaluate("FitcoShell.go('more')");p.wait(900);eq(g.locator('.quick-set').count(),0);eq(p.err,[],'page errors')

# ---- 2.8.0: past workouts, and room for years of history ----
E8={**NEW,'editHistory':True,'roomyHistory':True,'workoutDates':True}
def lift(p,ago,w=100,r='hi'):
    """Log the next workout with one weight for every set, some days ago."""
    p.js("(async()=>{if(fitDates.browsing())fitDates.open();view=state.dayIdx;dayExercises().forEach(e=>{const x=dd()[e.id]={};for(let i=0;i<setsFor(e);i++)x['m'+i]={w:String(%s),r:String(e.%s)}});const real=Date.now,n=sessions.length;Date.now=()=>real.call(Date)-%s*864e5;try{await save()}finally{Date.now=real}await new Promise(r=>setTimeout(r,400));if(sessions.length!==n+1)throw Error('workout not saved')})()"%(w,r,ago))
def history(p):p.pg.evaluate("FitcoShell.go('history')");p.wait(800);return fit(p.pg)
logged=lambda f:[r for r in f.tabs['TFC Log'][1:] if r and str(r[0])!='']
goal=lambda p,i=0:p.js('(t=>t&&t.w[0])(state.targets[PG[0].ex[%d].id])'%i)
@test('UX-02 a wrong weight in an old workout can be fixed, on every phone, and records follow','fail','pass')
def _(b):
    f=Fake(flags=dict(E8));p=Phone(b,f);p.setup('ul');lift(p,9,100);lift(p,7,100);p.wait(900);eq(goal(p),105);x=history(p);rows=len(logged(f))
    x.locator('#hist details').nth(1).locator('summary').click();x.locator('#hist details').nth(1).locator('[data-past^=edit]').click();p.wait(300)
    x.locator('[data-pw="0:m:0:r"]').fill('8.5');x.locator('#m-act [data-act=pwsave]').click();p.wait(200);assert 'whole reps' in x.inner_text('#pw-error')
    for i in range(4):x.locator(f'[data-pw="0:m:{i}:w"]').fill('225');x.locator(f'[data-pw="0:m:{i}:r"]').fill('8')
    x.locator('[data-pw-drop="1:m:3"]').click();x.locator('#m-act [data-act=pwsave]').click();p.wait(2500)
    assert 'Barbell Bench Press 230 lb' in x.inner_text('#past-note'),x.inner_text('#past-note');eq(goal(p),230,'next target');eq(len(logged(f)),rows-1,'rows in the Sheet');eq({r[14] for r in logged(f) if r[10]=='Barbell Bench Press'},{225},'weights in the Sheet')
    q=Phone(b,f);eq(q.js('[sessions.length,sessions[1].sets.filter(x=>x.ex===PG[0].ex[0].id).map(x=>x.w),prTimeline(sessions).best[PG[0].ex[0].id].w,state.dayIdx]'),[2,[225]*4,225,2],'second phone');q.c.close()
    p.js('undo()');p.wait(1500);eq(p.js('[sessions.length,state.dayIdx]'),[1,1],'Undo still works on the latest workout');eq(goal(p),230);eq(p.err,[],'page errors')
@test('UX-02 fixing a workout changes the next target only when it was the lift\'s latest one','fail','pass')
def _(b):
    f=Fake(flags=dict(E8));p=Phone(b,f);p.setup('ul')
    for n in range(9):lift(p,20-n,100+n)
    p.wait(900);now=goal(p);first="sessions.find(s=>s.day===PG[0].key&&s.ts<Date.now()-19.5*864e5)";eq(p.js('sessions.filter(s=>s.prev).length'),3,'only the newest three can be undone')
    p.js(f"(s=>fitPast.changePast(s,{{...s,id:FitcoMerge.version(s.id,Date.now()),sets:s.sets.map(x=>({{...x,w:300}}))}}))({first})");p.wait(1500);eq(goal(p),now,'an older workout leaves the target alone')
    p.js("(s=>fitPast.changePast(s,{...s,id:FitcoMerge.version(s.id,Date.now()),sets:s.sets.map(x=>({...x,w:90}))}))(sessions[0])");p.wait(1500);eq(goal(p),95,'the latest one moves it')
    p.js("(state.targets[PG[0].ex[0].id]={w:[77],note:'By hand'},fitPast.changePast(sessions[0],{...sessions[0],id:FitcoMerge.version(sessions[0].id,Date.now()),sets:sessions[0].sets.map(x=>({...x,w:95}))}))");p.wait(1500);eq(goal(p),77,'a target set by hand stays');eq(p.err,[],'page errors')
@test('UX-02 a missed workout can be added for an earlier day, with or without moving the program on','fail','pass')
def _(b):
    f=Fake(flags=dict(E8));p=Phone(b,f);p.setup('ul');lift(p,6);p.wait(900);x=history(p);yesterday=p.js("(()=>{const d=new Date();d.setDate(d.getDate()-1);return ymd(+d)})()")
    def add(move,w):
        x.locator('#past-add').click();p.wait(300);x.locator('#pw-day').fill('2999-01-01');x.locator('[data-pw="0:m:0:w"]').fill(str(w));x.locator('[data-pw="0:m:0:r"]').fill('5');x.locator('#m-act [data-act=pwsave]').click();p.wait(200);assert 'yesterday' in x.inner_text('#pw-error')
        x.locator('#pw-day').fill(yesterday);x.locator('#m-act [data-act=pwsave]').click();p.wait(300);x.locator('#m-act [data-act=%s]'%('pwmove' if move else 'pwstay')).click();p.wait(2200)
    add(False,150);eq(p.js('[sessions.length,state.dayIdx,ymd(sessions[0].ts),sessions[0].sets.length]'),[2,1,yesterday,1],'kept the next workout')
    add(True,160);eq(p.js('[sessions.length,state.dayIdx,ymd(sessions[0].ts)]'),[3,2,yesterday],'moved on');eq(len({r[0] for r in logged(f)}),3)
    q=Phone(b,f);eq(q.js('[sessions.length,state.dayIdx]'),[3,2],'second phone');q.c.close();eq(p.err,[],'page errors')
@test('UX-02 a deleted workout leaves the Sheet and the other phone, and the next workout stays the same','fail','pass')
def _(b):
    f=Fake(flags=dict(E8));p=Phone(b,f);p.setup('ul');lift(p,9);lift(p,7);lift(p,5);p.wait(900);x=history(p);x.locator('#hist details').nth(1).locator('summary').click();x.locator('#hist details').nth(1).locator('[data-past^=delete]').click();p.wait(300);x.locator('#m-act [data-act=pwsave]').click();p.wait(2200)
    eq(p.js('[sessions.length,state.dayIdx,sessions.map(s=>s.dayName)]'),[2,3,['Upper B','Upper A']]);eq(len({r[0] for r in logged(f)}),2);q=Phone(b,f);eq(q.js('[sessions.length,state.dayIdx]'),[2,3]);eq(p.err+q.err,[],'page errors')
@test('UX-02 the app closes halfway through a correction: nothing is lost and the old version is cleaned up','fail','pass')
def _(b):
    f=Fake(flags=dict(E8));p=Phone(b,f);p.setup('ul');lift(p,9);p.wait(900);f.fail=lambda q,p,path:'abort' if q.method=='POST' and path.endswith(':batchUpdate') and 'deleteDimension' in (q.post_data or '') else None
    p.js("fitPast.changePast(sessions[0],{...sessions[0],id:FitcoMerge.version(sessions[0].id,Date.now()),sets:sessions[0].sets.map(x=>({...x,w:222}))})");p.wait(2000);eq(len({r[0] for r in logged(f)}),2,'both versions are in the Sheet');p.c.close();f.fail=None
    q=Phone(b,f);p2=q.js('[sessions.length,sessions[0].sets[0].w]');eq(p2,[1,222],'the other phone shows only the corrected one');q.wait(2500);eq({r[14] for r in logged(f)},{222},'cleaned up');eq(q.err,[],'page errors')
FILL="""(n=>{const out=[],now=Date.now(),lifts=PG.map(d=>d.ex);for(let k=0;k<n;k++){const d=PG[k%%PG.length],ts=now-(k+1)*1.6*864e5;out.push({id:'s'+Math.round(ts),ts:Math.round(ts),date:new Date(ts).toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'}),program:PROGS.active,block:1,cycle:1+(k%%3),week:1+(k%%4),easy:false,day:d.key,dayName:d.name,notes:k%%6?{}:{[d.ex[0].id]:'Seat height 4, slow lowering'},sets:d.ex.flatMap(e=>[...Array(e.sets)].map((_,i)=>({ex:e.id,name:e.name,m:e.m[0],k:'m',i,w:100+k%%60,r:6+k%%7,bw:0})))})}
 try{storeGroup({'cpb-sessions':out});sessions=out;return 'ok'}catch(e){return 'FAIL '+JSON.stringify(e)}})(%d)"""
FOODS="""((days,per)=>{try{for(let d=0;d<days;d++){TrackerStore.batch(()=>{for(let k=0;k<per;k++){const day=addDays(todayStr(),-d),crid=uid('cr'),e={id:'e_'+crid,day,meal:MEALS[k%%6][0],grams:100+k,unit:'g',photoId:'',bookingId:'',clientRequestId:crid,createdAt:new Date(Date.now()-d*864e5+k*1000).toISOString(),updatedAt:new Date(Date.now()-d*864e5+k*1000).toISOString(),foodId:'f'+(d*7+k)%%250,name:'A typical food name '+(d*7+k)%%250,brand:'Brand '+k,servingLabel:'1 cup (30 g)',servingGrams:30,p100:10,c100:20,f100:5,fib100:2,canned:''};recompute(e);TrackerStore.touch(day);T('FoodEntries')[e.id]=e;setSynced('FoodEntries',e.id,true)}if(d%%30===29||d===days-1)persist()})}return 'ok '+Object.keys(T('FoodEntries')).length}catch(e){return 'FAIL at '+Object.keys(T('FoodEntries')).length+' '+e.message}})(%d,%d)"""
@test('REL-04 1,500 workouts and three years of food fit on the phone and come back exactly','fail','pass')
def _(b):
    f=Fake(flags=dict(E8));p=Eater(b,f);p.setup('ul');p.fsetup();eq(p.js(FILL%1500),'ok');eq(p.fj(FOODS%(1095,12)),'ok 13140')
    w="JSON.stringify(sessions.map(function s(v){return v&&typeof v==='object'?Array.isArray(v)?v.map(s):Object.keys(v).sort().map(k=>[k,s(v[k])]):v}))";n="JSON.stringify(Object.values(T('FoodEntries')).map(e=>Object.entries(e).sort()).sort())";same=lambda:(__import__('hashlib').md5(p.js(w).encode()).hexdigest(),__import__('hashlib').md5(p.fj(n).encode()).hexdigest());was=same()
    size=p.pg.evaluate("Object.keys(localStorage).reduce((n,k)=>n+k.length+localStorage.getItem(k).length,0)");assert size<3_200_000,size
    f.fail=lambda q,p,path:'abort';p.reload();eq(same(),was,'after a reload with no signal');p.fj("CT.addentry({day:todayStr(),meal:'lunch',grams:100,food:{id:'x',name:'New',p100:10,c100:10,f100:1}})");p.fj("(e=>CT.updateentry(e.id,{grams:55}))(Object.values(T('FoodEntries')).find(e=>e.day<DB.cut))");lift(p,0);was=same();p.reload();eq(same(),was,'after a new food, an old food and a new workout');eq(p.js('sessions.length'),1501);eq(p.err,[],'page errors')
@test('REL-04 any mix of food changes, old and new, survives a reload','fail','pass')
def _(b):
    f=Fake(flags=dict(E8));p=Eater(b,f);p.fsetup();p.fj(FOODS%(200,6));f.fail=lambda q,p,path:'abort'
    look="JSON.stringify(Object.values(T('FoodEntries')).map(e=>Object.entries(e).sort()).sort())";assert p.fj('DB.older&&DB.cut'),'nothing was packed'
    for turn in range(4):
        p.fj("""(seed=>{const R=n=>(seed=(seed*1103515245+12345)%%2147483648)%%n;for(let i=0;i<60;i++){const all=Object.values(T('FoodEntries')),e=all[R(all.length)],x=R(4);
          if(x===0)CT.deleteentry(e.id);else if(x===1)CT.updateentry(e.id,{grams:1+R(400)});else CT.addentry({day:addDays(todayStr(),-R(200)),meal:'lunch',grams:1+R(300),food:{id:'n'+i,name:'Mix '+i,p100:R(30),c100:R(60),f100:R(20)}})}})(%d)"""%(turn+3))
        p.fj("(e=>CT.updateentry(e.id,{grams:777}))(Object.values(T('FoodEntries')).find(e=>e.day<addDays(todayStr(),-100)))");was=p.fj(look)   # the last change is to an old food alone
        if turn==2:f.flags['roomyHistory']=False;p.fj("(FitcoFlags.apply(),localStorage.setItem('fitco-flags',JSON.stringify({...JSON.parse(localStorage.getItem('fitco-flags')),roomyHistory:false})),persist())");eq(p.fj('DB.older??null'),None,'unpacked when switched off')
        if turn==3:p.fj("(localStorage.setItem('fitco-flags',JSON.stringify({...JSON.parse(localStorage.getItem('fitco-flags')),roomyHistory:true})),persist())")
        p.reload();eq(p.fj(look)==was,True,f'round {turn}')
    eq(p.err,[],'page errors')
@test('REL-04 a lost pack of old foods is read back from the Sheet, not deleted from it','fail','pass')
def _(b):
    f=Fake(flags=dict(E8));p=Eater(b,f);p.fsetup();p.fj("TrackerStore.batch(()=>{for(let d=0;d<230;d++)for(let k=0;k<2;k++)CT.addentry({day:addDays(todayStr(),-d),meal:'lunch',grams:100,food:{id:'f'+k,name:'Food '+k,p100:10,c100:10,f100:1}})})");p.fj('syncNow("x")')
    for _ in range(60):
        p.wait(500)
        if not p.fj('QUEUE.length'):break
    n=lambda:sum(1 for r in f.tabs['CT_FoodEntries'][1:] if r and r[0]);eq(n(),460,'uploaded');assert p.fj('DB.older'),'nothing was packed';p.pg.evaluate("['a','b'].forEach(x=>localStorage.removeItem('ct_older_'+x))");p.reload();p.openfood();p.wait(1500);eq(p.fj("Object.keys(T('FoodEntries')).length"),460,'read back');eq(n(),460,'Sheet untouched');eq(p.err,[],'page errors')
@test('PWA-03 the Sync screen says whether this phone protects the data','fail','pass')
def _(b):
    f=Fake(flags=dict(E8));p=Phone(b,f);p.pg.evaluate("FitcoShell.go('sync')");p.wait(900);t=p.pg.inner_text('#kept');assert 'Protected' in t or 'low on space' in t,t
@test('Before an admin\'s built-in numbers leave the code, their own Sheet gets a copy, once','fail','pass')
def _(b):
    f=Fake(flags=dict(E8));f.admin=True;p=Eater(b,f);p.fsetup();p.fj("putRec('Daily',{date:todayStr(),weight:150})");was=p.fj("[...PERSONAL].map(k=>[k,S(k)])");p.fj('syncNow("x")');p.wait(3500);have={r[0]:r[1] for r in f.tabs['CT_Settings'][1:] if r}
    eq([[k,v] for k,v in was if v and have.get(k)!=v],[],'copied');eq(p.fj("[...PERSONAL].map(k=>[k,S(k)])"),was,'nothing changed on screen');g=Fake(flags=dict(E8));q=Eater(b,g);q.fsetup();q.fj("putRec('Daily',{date:todayStr(),weight:150})");q.fj('syncNow("x")');q.wait(3000);assert not any(r and r[0]=='start_bodyfat' and str(r[1]).strip() for r in g.tabs['CT_Settings'][1:]),'a client got them'

@test('UX-02 fixing the latest workout gives the same targets as logging it right the first time, in every program','fail','pass')
def _(b):
    for tpl in('ul','fb4','ppl','pp','pb','w531','climb4','ps5'):
        out=[]
        for wrong in(False,True):
            f=Fake(flags={**E8,'progressionModels':True});p=Phone(b,f);p.setup(tpl);n=len(p.js('PG.map(d=>d.key)'))*(1 if tpl!='w531' else 2)+1
            for k in range(n):lift(p,60-k*2,'e.hi<=5?225:e.lo<=8?150:60')
            lift(p,1,'(e.hi<=5?225:e.lo<=8?150:60)'+('+40' if wrong else '+5'),'lo' if wrong else 'hi')
            if wrong:p.js("(s=>fitPast.changePast(s,{...s,id:FitcoMerge.version(s.id,Date.now()),sets:s.sets.map(x=>{const e=dayOf(s).ex.find(e=>e.id===x.ex);return {...x,w:x.w-35,r:e?e.hi:x.r}})}))(sessions[0])".replace('dayOf(s)','PG.find(d=>d.key===s.day)'));p.wait(600)
            out.append(p.js("[Object.entries(state.targets).sort(),Object.entries(state.last).sort(),state.week,state.dayIdx].map(x=>JSON.stringify(x).replace(/p[a-z0-9]+_/g,''))"));p.js('undo()');p.wait(500);out[-1].append(p.js("JSON.stringify(Object.entries(state.targets).sort()).replace(/p[a-z0-9]+_/g,'')"));eq(p.err,[],tpl);p.c.close()
        assert out[0]==out[1],(tpl,[(x,y) for x,y in zip(*out) if x!=y])

@test('UX-02 a correction uses the check-in answers again, and leaves a skipped lift alone','fail','pass')
def _(b):
    out=[]
    for wrong in(False,True):
        f=Fake(flags={**E8,'adaptiveTraining':True,'autonomousTraining':True});p=Phone(b,f);p.setup('ul');p.js("putSettings({...settings,vp:{...settings.vp,adaptive:true,auto:true}})");p.wait(700)
        p.js("(async w=>{view=state.dayIdx;const ex=dayExercises(),ok=new Map();ok.answers={};ex.forEach((e,n)=>{const x=dd()[e.id]={};for(let i=0;i<setsFor(e);i++)x['m'+i]={w:String(w),r:String(e.lo+1)};if(n!==1&&feedbackLift(e)){ok.set(e.id,[3,1,1,0]);ok.answers[e.id]=[3,1,1,0]}});await save(ok)})(%d)"%(300 if wrong else 100));p.wait(900)
        if wrong:p.js("(s=>fitPast.changePast(s,{...s,id:FitcoMerge.version(s.id,Date.now()),sets:s.sets.map(x=>({...x,w:100}))}))(sessions[0])");p.wait(900)
        out.append(p.js("JSON.stringify([PG[0].ex.map(e=>state.targets[e.id]),PG[0].ex.map(e=>state.last[e.id]),state.dayIdx])"));eq(p.err,[]);p.c.close()
    eq(out[0],out[1],'targets')
@test('UX-02 the correction form fits a small phone and has named fields','fail','pass')
def _(b):
    f=Fake(flags=dict(E8));p=Phone.__new__(Phone);p.c=context(b,f,w=320,h=640);p.c.set_default_timeout(6000);p.pg=p.c.new_page();p.err=[];p.no=False;p.asked=[];p.pg.on('dialog',lambda d:d.accept());p.pg.goto(B);p.wait(5000);p.setup('ul');lift(p,3);p.wait(600);x=history(p)
    x.locator('#past-add').click();p.wait(300);eq(x.evaluate(NAMELESS),[]);eq(x.evaluate("Math.max(0,document.documentElement.scrollWidth-innerWidth)"),0);eq(x.evaluate("[...document.querySelectorAll('#m-body input,#m-body button,#m-body select')].filter(e=>e.getBoundingClientRect().height<43.5||e.getBoundingClientRect().right>innerWidth).map(e=>e.outerHTML.slice(0,90))"),[])
    x.locator('#m-act [data-act=cancel]').click();p.show();p.wait(300);x.locator('#fit-date [data-browse=prev]').click();p.wait(400);x.locator('#fit-preview [data-past^=add]').click();p.wait(400);eq(x.locator('#pw-day').input_value(),p.js("(()=>{const d=new Date();d.setDate(d.getDate()-1);return ymd(+d)})()"),'opens on the day you were looking at')

bad=ran=0
if A.expect=='patched' and not __import__('os').path.exists(__import__('os').path.join(A.app,'progression-models.js')):   # the models are a separate, optional patch
    T=[t for t in T if not t[0].startswith(('Volume Climb','Check-in buttons','Power + Size','Switching an existing','Signals '))];print('Progression model tests skipped: patch not applied')
T=T[SHARD-1::OF]
with sync_playwright() as pw:
    b=launch(pw)
    for name,base,patched,fn in T:
        if A.only and A.only.lower() not in name.lower():continue
        want=base if A.expect=='base' else patched;ran+=1
        try:fn(b);got,why='pass',''
        except Exception as e:got,why='fail',str(e).split("\n")[0][:900]
        ok=got==want;bad+=not ok
        print(('ok    ' if ok else 'WRONG ')+f'{got:4} (expected {want}) {name}'+(f'\n         {why}' if why else ''),flush=True)
        for c in b.contexts:c.close()
    b.close()
print(f'{ran} tests, {bad} unexpected');sys.exit(bool(bad) or not ran)

"""Full-app regression tests in Chrome. Fake Google account, Sheet and server. Every other address is blocked.
   python3 tests/browser/run.py --app .
   Each test lists what should happen on the audited commit and after the patches."""
import argparse,base64,json,os,re,sys,copy,datetime
from harness import *
a=argparse.ArgumentParser();a.add_argument('--app',required=True);a.add_argument('--expect',choices=['base','patched'],default='patched');a.add_argument('--only',default='');a.add_argument('--shard',default='1/1',help='2/6 runs the second sixth of the tests');a.add_argument('--rel02-trace',action='store_true');A=a.parse_args()
SHARD,OF=map(int,A.shard.split('/'));assert 1<=SHARD<=OF,'--shard must look like 2/6'
serve(A.app)
FLAGS={'combined':True,'nutrition':True,'weight':True,'photos':True,'workouts':True,'progressionModels':True}
fit=lambda pg:[x for x in pg.frames if 'fitness.html' in x.url][0]
def new_test_page(c):
    """A synthetic phone starts logically online, even inside the loopback-only namespace."""
    pg=c.new_page()
    if os.environ.get('FITCO_EXPECT_LOOPBACK')=='1':
        native=pg.evaluate('navigator.onLine')
        print('         synthetic connectivity native='+str(native),flush=True)
        # Use the same real browser controls as the offline/reconnect regressions.
        # Initialize before app navigation, not by freezing navigator or changing the OS routes.
        c.set_offline(True)
        offline=pg.evaluate('navigator.onLine')
        print('         synthetic connectivity simulated offline='+str(offline),flush=True)
        assert offline is False,'browser did not enter simulated offline state'
        c.set_offline(False)
        online=pg.evaluate('navigator.onLine')
        print('         synthetic connectivity simulated online='+str(online),flush=True)
        assert online is True,'browser did not enter simulated online state'
    return pg

def answers(s):
    """In-app questions are answered like browser pop-ups: yes, unless the phone says no. What was asked is kept in .asked."""
    s.pg.expose_binding('__asked',lambda src,t:(s.asked.append(t),'' if s.no else 'yes')[1])
    s.pg.add_init_script("setInterval(async()=>{const q=document.querySelector('dialog.fx-ask[open]:not([data-seen])');if(!q||window.__hands)return;q.dataset.seen=1;q.close(await __asked(q.innerText))},120)")
class Phone:
    def __init__(s,b,f,**k):s.c=context(b,f,**k);s.c.set_default_timeout(6000);s.pg=new_test_page(s.c);s.err=[];s.pg.on('pageerror',lambda e:s.err.append(str(e)[:200]));s.no=False;s.asked=[];s.pg.on('dialog',lambda d:(s.asked.append(d.message),d.dismiss() if s.no else d.accept()));answers(s);s.pg.goto(B);s.wait(5000)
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
def work_status(p):
    # Diagnostic only; never trigger a load or flush to make a failed wait pass.
    try:
        print('         workout readiness:',p.js("""({queued:queue.length,durable:JSON.parse(localStorage['tfc-queue']||'[]').length,
            flushing,loading,settingUp,activeUpload:!!activeUpload,lastPull,lastFailure})"""),flush=True)
    except Exception as diagnostic:
        print('         workout readiness unavailable:',(str(diagnostic).splitlines() or ['unknown'])[0],flush=True)

def work_drained(p, timeout=30000):
    x=fit(p.pg)
    try:
        x.wait_for_function("""()=>typeof window.__t==='function'&&__t('!flushing&&!loading&&!settingUp&&!activeUpload&&queue.length===0')&&JSON.parse(localStorage['tfc-queue']||'[]').length===0""",timeout=timeout)
    except Exception:
        work_status(p);raise

def work_loaded(p, timeout=30000, after=0):
    try:
        fit(p.pg).wait_for_function("""after=>typeof window.__t==='function'&&__t('lastPull>'+after+'&&!loading&&!settingUp')""",arg=after,timeout=timeout)
    except Exception:
        work_status(p);raise

def normalized_rows(rows):
    """Compare all 21 app-owned fields, allowing only strings/numbers and trailing blanks."""
    return sorted(tuple(str(x if x is not None else '') for x in (list(r)+['']*21)[:21]) for r in rows if r and r[0]!='')

def workout_rows(f, wanted=None):
    rows=[r for r in f.tabs['TFC Log'][1:] if r and r[0]!='' and (wanted is None or r[0] in wanted)]
    return normalized_rows(rows)

def exact_workouts(p,f,expected,why):
    actual=workout_rows(f)
    print('         '+why+': expected rows='+str(len(expected))+' actual='+str(len(actual)),flush=True)
    eq(actual,expected,why)
    eq(normalized_rows(p.js('sessions.flatMap(sessionRows)')),expected,why+' (phone)')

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
@test('MATH-01 actual workout set indices and PROG-HELPER historical note','fail','pass')
def _(b):
    f=Fake(flags={**FLAGS,'quietWorkout':False});p=Phone(b,f);p.setup('ul');p.show()
    p.c.set_offline(True)
    # Real workout page progression entry point, without sending synthetic target edits.
    out=p.js("""(()=>{const keep=[state,PG[view].ex[0]];
      try{
        const base=keep[1],run=(kind,tg,rows,week=1)=>{
          PG[view].ex[0]={...base,id:'ordinal-probe',name:'Synthetic',p:kind,lo:kind==='top'?6:8,hi:kind==='top'?8:10,sets:3,drops:0,inc:5};
          state={...keep[0],week,targets:{'ordinal-probe':tg},last:{}};
          return progress(state,rows.map(([i,w,r])=>({ex:'ordinal-probe',k:'m',...(i==null?{}:{i}),w,r}))).targets['ordinal-probe'];
        };
        return [run('531',{tm:200,w:[]},[[0,150,5]],3).tm,
          run('531',{tm:200,w:[]},[[2,190,2]],3).tm,
          run('531',{},[[2,170,5]]).tm,
          run('top',{w:[100]},[[1,85,10]]).w,
          run('top',{},[[1,85,10]]).w,
          run('top',{w:[100]},[[null,100,8],[null,85,10]]).w,
          run('',{w:[100,95,90]},[[1,95,9],[2,90,9]]).w,
          run('',{w:[100,95,90]},[[0,100,9],[2,90,9]]).w,
          run('',{w:[100,95,90]},[[2,90,9]]).w,
          run('',{w:[100,95,90]},[[1,105,9],[2,105,9]]).w,
          run('',{},[[1,95,9],[2,90,9]]).w,
          run('',{w:[100,95,90]},[[0,100,9],[1,95,9]]).w,
          run('',{w:[100,100,100]},[[1,105,9],[2,105,9]]).w];
      }finally{state=keep[0];PG[view].ex[0]=keep[1]}})()""")
    eq(out,[200,205,200,[100],[],[105],[100,95,90],[100,95,90],[100,95,90],[100,105,105],[95,95,90],[100,95,95],[105,105,105]])
    info=p.js("""(()=>{const e=PG[view].ex[0],keep=[state,e.lo,e.hi,e.p];
      try {e.lo=12;e.hi=15;e.p='';state={...state,targets:{...state.targets,[e.id]:{w:[100,100,100],note:'Repeat 100 lb; build toward 20 on every set.'}}};
        const snap=()=>JSON.stringify([state,queue,localStorage['cpb-state'],localStorage['tfc-queue']]),before=snap();
        renderList();const card=document.querySelector('#list article .note')?.innerText;
        showGuide(0);const guide=$('#m-body').innerText;closeModal();
        return [card,guide,before===snap()];
      }finally{state=keep[0];e.lo=keep[1];e.hi=keep[2];e.p=keep[3];renderList()}})()""")
    assert 'After your last workout: Repeat 100 lb.' in info[0],info
    assert 'After your last workout: Repeat 100 lb.' in info[1] and 'Hit 15 reps' in info[1],info
    assert 'build toward 20' not in info[0]+info[1],info
    eq(info[2],True,'display-only state');eq(p.err,[],'page errors');p.c.close()

@test('MATH-02 Volume Climb unfinished muscle, real model input and temporary swap','fail','pass')
def _(b):
    f=Fake(flags=dict(FLAGS));p=Phone(b,f);p.setup('climb4');p.show();p.c.set_offline(True)
    out=p.js("""(()=>{const now=Date.now(),old=PG,make=(id,name)=>({id,name,m:['Chest'],ind:[],alts:[],lo:8,hi:12,sets:3,inc:5,drops:0,p:''});
      const log=(e,n,w=100)=>Array.from({length:n},(_,i)=>({ex:e,k:'m',m:'Chest',i,w,r:10}));
      const a=make('press','Press'),fly=make('fly','Fly'),late=make('x'+now.toString(36)+'abc','Late fly');
      const d=x=>({key:'a',mins:120,ex:x}),sum=p=>Object.values(p.lifts).map(x=>[x.sets,x.w]);
      const run=(x,rows)=>FitcoModels.plan({...modelInput(),days:[d(x)],sessions:[{id:'s1',day:'a',ts:now-864e5,week:1,block:1,cycle:1,sets:rows}],week:2,weeks:5,easyWeek:5,checkin:{Chest:1},focus:['Chest']});
      try{PG=[d([a,late])];const added=modelInput().days[0].ex[1].addedAt;
        const p1=run([a],log('press',1)),p2=run([a,fly],log('press',3)),p3=run([a,fly],[...log('press',3),...log('p1_alt_fly_0_synthetic',3,40)]);
        const p4=run([a,fly],log('press',6));
        return [sum(p1),sum(p2),sum(p3),sum(p4),added===now];
      }finally{PG=old}})()""")
    eq(out,[[[3,100]],[[3,105],[3,None]],[[4,105],[3,None]],[[3,105],[3,None]],True])
    eq(p.err,[],'page errors');p.c.close()

@test('Volume Climb full cycle, second phone, Undo, reload and switch-off','fail','pass')
def _(b):
    f=Fake(flags=dict(FLAGS));p=Phone(b,f);p.setup('climb4');eq(p.js('[modelOf(),WEEKS(),DELOAD()]'),['climb',5,5]);start=p.js('PG[0].ex.map(e=>setsFor(e))')
    expected=[]
    for w in range(1,6):
        for d in range(4):
            p.train(answer=1);expected.extend(p.js('sessionRows(sessions[0])'))
        if w==2:
            work_drained(p);q=Phone(b,f);work_loaded(q);eq(q.js(PLAN),p.js(PLAN),'second phone plan');q.c.close()
            before=p.js(PLAN);p.train(answer=1,extra=3);assert p.js(PLAN)!=before;p.js('undo()');work_drained(p);eq(p.js(PLAN),before,'plan after Undo')
        if w==3:assert sum(p.js('PG[0].ex.map(e=>setsFor(e))'))>sum(start),'good recovery should add sets'
        if w==4:easy=p.js('PG[0].ex.map(e=>setsFor(e))');eq(easy,[-(-n//2) for n in start],'easy week sets')
    work_drained(p,timeout=30000)   # a busy machine needs a few seconds to upload 20 workouts
    eq(p.js('[state.cycle,state.week,sessions.length,queue.length]'),[2,1,20,0]);eq(p.js('PG[0].ex.map(e=>setsFor(e))'),start,'sets reset')
    exact_workouts(p,f,normalized_rows(expected),'Volume Climb exact rows after twenty workouts and Undo')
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
def rel02_trace_get(original):
    # Diagnostic-only instrumentation served to a fake phone; production file unchanged.
    def get(h):
        if h.path.split('?')[0]!='/fitness.html':return original(h)
        from pathlib import Path
        d=Path(h.directory,'fitness.html').read_text()
        if 'async function loadAll(loud,retry=null){' not in d:return original(h)
        def add(a,b):
            nonlocal d
            assert d.count(a)==1,a
            d=d.replace(a,b)
        trace = '''
function traceReload(event){
    console.debug('REL02_ACTUAL '+JSON.stringify({event,hidden:document.hidden,online:navigator.onLine,access:workoutAccess(),signedIn:signedIn(),scope:!!clockScope(),retryOn:readRetryEnabled(),readEpoch,lastPull,loading,settingUp,flushing,queued:queue.length,editing:editingWorkout(),modal:!!modal,draftDirty,noteDirty,activeTag:document.activeElement?.tagName,storageFault,conflict,revisionMatch:revision===localStorage.getItem(REV),fresh:freshRead?{attempt:freshRead.attempt,exhausted:!!freshRead.exhausted}:null}));
}
'''
        add('async function loadAll(loud,retry=null){',trace+'async function loadAll(loud,retry=null){\n  traceReload("load enter");')
        add('if(!signedIn()||!sheetId(syncCfg.url)){pill();return}','if(!signedIn()||!sheetId(syncCfg.url)){traceReload("load missing sign-in or Sheet");pill();return}')
        add('if(loading||settingUp||!workoutAccess())return;','if(loading||settingUp||!workoutAccess()){traceReload("load early guard");return;}')
        add('if(editingWorkout()&&!loud){','if(editingWorkout()&&!loud){traceReload("load editing before GET");')
        add('if(!current())return;','if(!current()){traceReload("load lost origin after first GET");return;}')
        add('if(!current()||!clockScope()||!workoutAccess())return;','if(!current()||!clockScope()||!workoutAccess()){traceReload("load lost origin after second GET");return;}')
        add('if(rev!==revision||queue.length||editingWorkout()||timingPending()||flushing||activeUpload){deferFreshRead(origin,attempt);return}','if(rev!==revision||queue.length||editingWorkout()||timingPending()||flushing||activeUpload){traceReload("discarded response");deferFreshRead(origin,attempt);traceReload("deferred");return}')
        add("lastFailure='';lastPull=Date.now();","lastFailure='';lastPull=Date.now();traceReload('applied');")
        add('}catch(e){\n    if(!sameRead(origin)){','}catch(e){traceReload("load error "+(e?.code||e?.name||"unknown"));\n    if(!sameRead(origin)){')
        add('if(key!==readKey){readKey=key;readEpoch++;initialRead=null;cancelFreshRead()}','if(key!==readKey){readKey=key;readEpoch++;initialRead=null;cancelFreshRead();traceReload("origin changed")}')
        add('async function afterSignIn(){await flagsRefresh(true);if(!workoutAccess())return;','async function afterSignIn(){await flagsRefresh(true);traceReload("flags ready");if(!workoutAccess())return;')
        add("addEventListener('pagehide',persistEdits);","window.__t=c=>eval(c);\naddEventListener('pagehide',persistEdits);")
        data=d.encode();h.send_response(200);h.send_header('Content-Type','text/html; charset=utf-8');h.send_header('Content-Length',str(len(data)));h.end_headers();h.wfile.write(data)
    return get

@test('REL-02 a stale Undo keeps every target the other phone has trained since','fail','pass')
def _(b):
    f=Fake(flags=dict(FLAGS));p=Phone(b,f);p.setup('ul');p.log3(100);work_drained(p);removed=p.js('sessions[0].id');q=Phone(b,f);work_loaded(q);rows=lambda:{r[0]:r[2:5] for r in f.tabs['TFC Targets'][1:] if r and r[0]}
    for i in range(q.js('PG.length')):q.log3(110+i*5)                       # the other phone trains until the same day comes round again
    work_drained(q);was=rows();eq(len(was),12,'targets before');target_rows=normalized_rows(f.tabs['TFC Targets'][1:]);survivors=workout_rows(f,[r[0] for r in f.tabs['TFC Log'][1:] if r and r[0]!=removed]);p.js('undo()');work_drained(p);eq(rows(),was,'targets after the stale Undo');eq(normalized_rows(f.tabs['TFC Targets'][1:]),target_rows,'every target row unchanged');eq(sheet(f)['workouts'],4);eq(workout_rows(f),survivors,'all unrelated workout rows unchanged')
    traces=[]
    for label,phone in [('first',p),('second',q)]:
        phone.pg.on('console',lambda msg,label=label:traces.append((label,msg.text)) if msg.text.startswith('REL02_ACTUAL ') else None)
    original=H.do_GET
    if A.rel02_trace:H.do_GET=rel02_trace_get(original)
    try:
        p.reload();q.reload();work_loaded(p);work_loaded(q);exact_workouts(p,f,survivors,'first phone reads surviving rows');exact_workouts(q,f,survivors,'second phone reads surviving rows');eq(p.js('state.targets'),q.js('state.targets'),'both phones agree');eq([len(p.js('Object.keys(state.targets)')),p.js('state.dayIdx')],[12,q.js('state.dayIdx')]);eq(p.err+q.err,[],'page errors')
    finally:
        H.do_GET=original
        for label,line in traces[-100:]:
            print('         '+label+' '+line,flush=True)
        for label,phone in [('first',p),('second',q)]:
            try:
                print('         '+label+' final state:',phone.js("({hidden:document.hidden,online:navigator.onLine,editing:editingWorkout(),signedIn:signedIn(),access:workoutAccess(),permitted:parent.FitcoShell.permits('fitness'),scope:!!clockScope(),lastPull,lastFailure,revisionMatch:revision===localStorage.getItem(REV),fresh:typeof freshRead!=='undefined'&&freshRead?{attempt:freshRead.attempt,exhausted:!!freshRead.exhausted}:null})"),flush=True)
            except Exception as diagnostic:
                print('         '+label+' trace unavailable:',str(diagnostic).splitlines()[0],flush=True)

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
@test('REL-02 the same thing changed on two phones: one copy, both phones agree, workouts and notes are never lost','pass','pass')
def _(b):
    # DS-06 now requires an explicit choice on a stale same-field food edit.
    # Preserve the original one-row, final value, targets and complete workout assertions.
    f=Fake(flags=dict(FLAGS));p=Eater(b,f);p.setup('ul');p.fsetup();i=lunch(p,'Apple')[0];p.fj("syncNow('x')");p.wait(2500);q=Eater(b,f);q.openfood()
    p.fj("(CT.updateentry('%s',{grams:200}),CT.updatetargets('cut',{fat:65}),syncNow('x'))"%i);p.log3(100);p.wait(1500);q.fj("(CT.updateentry('%s',{grams:300}),CT.updatetargets('cut',{fat:70}),syncNow('x'))"%i);q.log3(130);q.wait(2500)
    eq(meals(f),[('Apple','200')],'one food, stale edit cannot silently replace the Sheet')
    eq(q.fj("QUEUE.some(o=>o.foodEdit?.conflict&&o.failed)"),True,'stale amount retained for review')
    eq(q.fj("T('FoodEntries')["+json.dumps(i)+"].grams"),300,'phone amount retained')
    # Actually open Food settings: the embedded engine can otherwise be hidden.
    q.pg.evaluate("FitcoShell.go('ctAdmin')");x=food(q.pg)
    x.locator('[data-act=showFailed]').click(timeout=30000)
    panel=x.get_by_role('dialog',name='Uploads that failed')
    panel.locator('[data-act=reviewFoodConflict]').click(timeout=30000)
    panel=x.get_by_role('dialog',name='Resolve food edit')
    panel.locator('[data-food-resolve=selected]').wait_for(timeout=30000)
    eq(panel.locator('[data-food-review]').count(),1,'one colliding nutrition group')
    eq(panel.locator('[data-food-review]:checked').count(),0,'collision requires explicit choice')
    panel.locator('[data-food-review]').check()
    panel.locator('[data-food-resolve=selected]').click()
    x.wait_for_function("()=>__t('QUEUE.length===0&&!SYNC.pending&&!META.lastError')",timeout=30000)
    eq(q.fj("foodReviewHistory().length"),1,'both versions retained after explicit choice')
    eq(meals(f),[('Apple','300')],'one food, the last amount');eq([r[1] for r in f.tabs['CT_Settings'] if r and r[0]=='cut_fat'],['70'],'one target')
    log=[r for r in f.tabs['TFC Log'][1:] if r and r[0]!=''];eq(sorted({r[14] for r in log}),[100,130],'both workouts, every set');eq([len({r[0] for r in log}),len(log)],[2,22],'both workouts, once each')
    targets_=[r for r in f.tabs['TFC Targets'][1:] if r and r[0]];eq(len(targets_),len({r[0] for r in targets_}),'one target for each lift')
    p.fj("syncNow('x')");p.js('loadAll(true)');p.wait(3000);both=lambda z:[z.fj("[num(entriesFor(todayStr())[0].grams),num(settingsTargets('cut').fat)]"),z.js('[sessions.length,state.week,state.dayIdx,queue.length]'),z.js('state.targets')]
    q.js('loadAll(true)');q.wait(1500);eq(both(p),both(q),'both phones agree');eq(both(p)[0],[300,70]);eq(p.err+q.err,[],'page errors')
def review_workout_upload(p,approve=True):
    p.show();p.js("(window.__hands=1)");x=fit(p.pg)
    button=x.locator('#warn-b[data-do=appendReview]');button.wait_for(state='visible',timeout=20000);button.click()
    q=x.locator('dialog.fx-ask[open]');q.wait_for(state='visible',timeout=20000)
    assert 'duplicates' in q.inner_text() and 'queued sets' in q.inner_text(),q.inner_text()
    q.locator('button[value=yes]' if approve else 'button[value=""]').click()
    q.wait_for(state='hidden',timeout=10000)

@test('TST-01 every set of a finished workout reaches the Sheet, also after a failed try','fail','pass')
def _(b):
    f=Fake(flags=dict(FLAGS));p=Phone(b,f);p.setup('ul');p.log3(100);p.wait(1500);rows=lambda:[(r[10],r[12],r[13],r[14],r[15]) for r in f.tabs['TFC Log'][1:] if r and r[0]!='']
    want=[tuple(x) for x in p.js("sessions.flatMap(s=>sessionRows(s)).map(r=>[r[10],r[12],r[13],r[14],r[15]])")];assert len(want)>=9,want;eq(sorted(rows()),sorted(want),'sets in the Sheet')
    f.fail=lambda q,u,path:500 if 'sheets.googleapis' in u.netloc and q.method=='POST' else None;p.log3(105);p.wait(1500);assert p.js('queue.length')>0,'it must wait on the phone';eq(len(rows()),len(want));f.fail=None;p.js('flush()');p.wait(1000)
    eq(len(rows()),len(want),'ambiguous workout must not upload without review')
    eq(p.js('queue.length>0'),True,'it must wait on the phone')
    # Google may still be finishing the first upload, so an early tap on Review upload neither asks nor sends.
    p.show();fit(p.pg).locator('#warn-b[data-do=appendReview]').click(timeout=20000);p.wait(1500);eq(fit(p.pg).locator('dialog.fx-ask[open]').count(),0,'asked too early');assert 'again in' in fit(p.pg).locator('#warn-t').inner_text();eq(len(rows()),len(want),'sent too early')
    p.js("(()=>{const now=Date.now;Date.now=()=>now.call(Date)+240000})()")   # four minutes later
    review_workout_upload(p);fit(p.pg).wait_for_function("()=>JSON.parse(localStorage['tfc-queue']||'[]').length===0",timeout=30000)
    eq(sorted(rows()),sorted(tuple(x) for x in p.js("sessions.flatMap(s=>sessionRows(s)).map(r=>[r[10],r[12],r[13],r[14],r[15]])")),'sets in the Sheet after trying again');eq(p.js('queue.length'),0);p.c.close()
    q=Phone(b,f);eq(q.js('[sessions.length,sessions.flatMap(s=>s.sets).length]'),[2,len(rows())],'a new phone gets every set')
@test('RECOVERY-01 no blind replay of a legacy or ambiguous workout; reviewed exact sets and new offline upload','fail','pass')
def _(b):
    f=Fake(flags=dict(FLAGS));p=Phone(b,f);p.setup('ul');p.log3(100);p.wait(1500)
    norm=lambda r:tuple(str(x if x is not None else '') for x in (list(r)+['']*21)[:21])
    rows=lambda:sorted(norm(r) for r in f.tabs['TFC Log'][1:] if r and r[0])
    old=rows();p.c.set_offline(True);p.log3(105)
    queued=p.js("queue.find(op=>op.t==='append').rows");assert queued
    eq(p.js("queue.find(op=>op.t==='append').appendAttempted"),False,'new offline job known unattempted')
    p.c.set_offline(False);p.js('flush()');fit(p.pg).wait_for_function("()=>JSON.parse(localStorage['tfc-queue']||'[]').length===0",timeout=30000)
    eq(rows(),sorted(old+[norm(r) for r in queued]),'new offline workout uploads automatically, every row')
    p.c.set_offline(True);p.log3(110)
    p.js("(()=>{const next=queue.map(op=>{if(op.t!=='append')return op;const x={...op};delete x.appendAttempted;return x});storeGroup({'tfc-queue':next});queue=next})()")
    old=rows();queued=p.js("queue.find(op=>op.t==='append').rows");p.c.set_offline(False);p.js('flush()');p.wait(1500)
    eq(rows(),old,'legacy workout must not upload without review');eq(p.js('queue.length>0'),True,'legacy sets remain queued')
    review_workout_upload(p,False);p.wait(300);eq(rows(),old,'cancel preserves exact rows');eq(p.js('queue.find(op=>op.t==="append").rows'),queued,'local row intent preserved')
    review_workout_upload(p,True);fit(p.pg).wait_for_function("()=>JSON.parse(localStorage['tfc-queue']||'[]').length===0",timeout=30000)
    eq(rows(),sorted(old+[norm(r) for r in queued]),'reviewed workout uploaded exactly once');eq(p.err,[],'page errors');p.c.close()
@test('TST-01 a sync never removes a food that is not in the Sheet yet, and does remove one deleted elsewhere','fail','pass')
def _(b):
    f=Fake(flags=dict(FLAGS));p=Eater(b,f);p.fsetup();old=lunch(p,'Apple')[0];p.fj("syncNow('x')");p.wait(2500);names=lambda z:sorted(z.fj("entriesFor(todayStr()).map(e=>e.name)"))
    f.fail=lambda q,u,path:500 if 'sheets.googleapis' in u.netloc and q.method=='POST' else None;lunch(p,'Bread','Cheese');p.fj("(void pull(false),0)");p.wait(3500);eq(names(p),['Apple','Bread','Cheese'],'foods on the phone after reading the Sheet');eq([m[0] for m in meals(f)],['Apple']);f.fail=None
    p.fj("(void syncNow('x'),0)");p.wait(6000);p.fj("syncNow('x')");p.wait(2500);eq([m[0] for m in meals(f)],['Apple','Bread','Cheese'],'foods in the Sheet')
    q=Eater(b,f);q.openfood();q.fj("(CT.deleteentry('%s'),syncNow('x'))"%old);q.wait(3000);p.fj("syncNow('x')");p.wait(3000);eq([names(p),names(q),[m[0] for m in meals(f)]],[['Bread','Cheese']]*3,'a food deleted on the other phone');eq(p.err+q.err,[],'page errors')
@test('TST-01 calories count fat at 9, with and without fiber, on the phone, on Today and in the Sheet','fail','pass')
def _(b):
    f=Fake(flags=dict(FLAGS));p=Eater(b,f);p.fsetup();add="CT.addentry({day:todayStr(),meal:'lunch',grams:100,food:{id:'%s',name:'%s',p100:10,c100:20,f100:10,fib100:%s}}).entry.kcal"
    eq(p.fj(add%('a','Plain',"''")),210,'10x4 + 20x4 + 10x9');eq(p.fj(add%('b','Fiber','4')),202,'10x4 + 16x4 + 10x9 + 4x2');p.fj("syncNow('x')");p.wait(2500);h=f.tabs['CT_FoodEntries'][0]
    eq(sorted(float(r[h.index('kcal')]) for r in f.tabs['CT_FoodEntries'][1:] if r and r[0]),[202,210],'calories in the Sheet');p.pg.evaluate("FitcoShell.go('today')");p.wait(1500);assert re.search(r'\b(412|1,488)\b',p.pg.inner_text('#page')),p.pg.inner_text('#page')[:300]   # 412 eaten, or 1,488 of 1,900 left
@test('SEC-02 code in any text of the Sheet never runs, on any screen','fail','pass')
def _(b):
    f=Fake(flags={**FLAGS,**{k:True for k in('signals','signalDepth','signalRecovery','personalReports','askCoach','coachQuestions','inlineExerciseFeedback','compactExerciseCards','workoutBar','finishing')}});p=Eater(b,f);p.setup('ul');p.fsetup()
    for n in range(4):p.log3(100+n*5)
    p.fj("(saveFoodToLibrary({id:'lib',name:'Saved',brand:'Made up',p100:1,c100:1,f100:1}),CT.addentry({day:todayStr(),meal:'lunch',grams:100,food:{id:'lib',name:'Saved',p100:1,c100:1,f100:1}}),syncNow('x'))");p.js("(notes[PG[0].ex[0].id]='Seat 4',queueNotes())");p.wait(3500);planted=set()
    keys={'id','key','date','day','startDate','meal','phase','foodId','createdAt','updatedAt','lastUsed','clientRequestId','Session ID','Exercise ID','Program ID','Setting','Day key','Program'}
    for tab,rows in f.tabs.items():
        for r in rows[1:]:
            for j,h in enumerate(rows[0][:len(r)]):
                if h in keys or not isinstance(r[j],str) or not re.search('[A-Za-z]{3}',r[j]) or r[j].startswith('{') or r[j] in('TRUE','FALSE','Set','Drop','Yes'):continue
                r[j]+='<img src=x onerror="top.__hit=(top.__hit||[]).concat(\'%s\')">'%(tab+' '+h);planted.add((tab,h))
    assert {('CT_FoodEntries','name'),('CT_Foods','name'),('TFC Program','Day label'),('TFC Program','Exercise'),('TFC Notes','Note'),('TFC Programs','Name')}<=planted,planted
    p.pg.evaluate("localStorage.setItem('fitco-name','Bo<img src=x onerror=top.__hit=[1]>')");p.reload();p.openfood();p.js('loadAll(true)');p.wait(2500);assert p.js("JSON.stringify([PG,sessions,notes]).split('onerror').length")>20 and p.fj("JSON.stringify([T('Foods'),T('FoodEntries')]).split('onerror').length")>2,'the code never reached the phone'
    for screen in('today','food','diet','workout','history','program','fitAdmin','ctAdmin','cut','trends','reports','insights','more','sync'):
        p.pg.evaluate("s=>FitcoShell.go(s)",screen);p.wait(700)
        for x in p.pg.frames:x.evaluate("()=>document.querySelectorAll('details:not([open])').forEach(d=>d.open=true)")
        p.wait(200)
    p.js('openModal&&reviewFinish()');p.wait(300);p.fj("openAmount(Object.values(T('Foods'))[0],{day:todayStr(),meal:'lunch'})");p.wait(500);eq(p.pg.evaluate('[...new Set(window.__hit||[])]'),[],'code from these ran')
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
    f=Fake(flags=dict(FLAGS));p=Phone(b,f);p.setup('ul');p.log3(100)
    fit(p.pg).wait_for_function("()=>JSON.parse(localStorage['tfc-queue']||'[]').length===0",timeout=30000)
    before=copy.deepcopy(f.tabs);owner=p.pg.evaluate("localStorage.getItem('fitco-owner-v2')")
    # A different real account has a different token. Do not reuse the original fake token.
    f.email='someone.else@example.com';p.pg.evaluate("localStorage.setItem('fitco_auth_token',JSON.stringify({t:'different-synthetic-token',exp:Date.now()+3600000}))")
    p.pg.reload();p.pg.get_by_text('set up for a different account').first.wait_for(timeout=30000);p.wait(1500)
    assert p.pg.evaluate("document.querySelector('nav').hidden"),'open'
    eq(p.pg.evaluate("localStorage.getItem('fitco-owner-v2')"),owner,'original owner preserved')
    eq(p.pg.evaluate("FitcoAuth.token()"),None,'wrong token invalidated')
    eq(f.tabs,before,'no cross-account Sheet changes')
@test('REL-06 a help pop-up left on Workout does not block syncing','fail','pass')
def _(b):
    f=Fake(flags=dict(FLAGS));p=Phone(b,f);p.setup('ul');p.show();p.js('FitcoExtras.whatsNew(true)');p.wait(500);p.pg.evaluate("FitcoShell.go('today')");p.wait(900);assert not p.pg.evaluate('FitcoShell.busy()'),'app still reports unsaved work'
@test('REL-06 a half-written report still counts as editing','pass','pass')
def _(b):
    f=Fake(flags=dict(FLAGS));p=Phone(b,f);p.setup('ul');p.show();p.js('FitcoExtras.report()');p.wait(500);assert p.pg.evaluate('FitcoShell.busy()')
def let_go(routes):
    for r in routes:
        try:r.abort()
        except Exception:pass                                                # the page that asked is gone
# How long after a cold open the app can be used: tabs on screen, first page drawn, and a tap on Workout would reach it.
USABLE="""if(top===self){const look=()=>{const w=[...document.querySelectorAll('nav button')].find(b=>b.dataset.go==='workout'),r=w&&!document.querySelector('nav').hidden&&w.getBoundingClientRect();
  if(r&&r.width&&w.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))&&document.querySelector('#page').innerText.trim().length>20&&!window.__usable)window.__usable=Math.round(performance.now());if(!window.__usable)requestAnimationFrame(look)};requestAnimationFrame(look)}"""
@test('REL-05 with Google and our servers hanging, a phone that was set up opens within 2 seconds and logs a workout','fail','pass')
def _(b):
    f=Fake(flags=dict(FLAGS));p=Phone(b,f);p.setup('ul');p.log3(100);work_drained(p);p.c.add_init_script(USABLE);held=[];stuck=[]
    f.fail=lambda q,u,path:(held.append(u.netloc),'hang')[1];p.c.unroute('**/*');p.c.route('**/*',lambda r:(held.append(U.urlsplit(r.request.url).netloc),stuck.append(r))[0] if 'accounts.google.com' in r.request.url else f.handle(r))   # the sign-in script hangs too
    took=[]
    for _ in range(3):
        p.pg.goto(B,wait_until='commit');p.pg.wait_for_function('window.__usable',timeout=25000);took.append(p.pg.evaluate('__usable'));print('         cold-start sample',len(took),took[-1],'ms',flush=True)
    print('         usable after',took,'ms, while these hung:',sorted(set(held)),flush=True);assert 'www.googleapis.com' in held,'nothing was hanging';assert sorted(took)[1]<=2000,f'usable after {took} ms'
    p.pg.locator('nav button[data-go=workout]').click();p.pg.wait_for_function("document.querySelector('iframe[src*=fitness]')&&!document.querySelector('iframe[src*=fitness]').hidden");p.wait(700);p.log3(105);eq(p.js('[sessions.length,queue.length>0]'),[2,True],'logged and waiting');eq(sheet(f)['workouts'],1,'nothing uploads before the account check')
    expected=normalized_rows(p.js('sessions.flatMap(sessionRows)'));f.fail=None;let_go(stuck+f.held);p.c.unroute('**/*');p.c.route('**/*',f.handle);p.reload();work_drained(p,timeout=3000);eq([sheet(f)['workouts'],p.js('queue.length')],[2,0],'uploaded once when the signal came back');exact_workouts(p,f,expected,'both cached-start workouts uploaded exactly once');eq(p.err,[],'page errors')
@test('REL-06 a real update installs while a help pop-up is open, keeps everything, and still waits for real edits','fail','pass')
def _(b):
    import re,shutil,subprocess,tempfile
    f=Fake(flags=dict(FLAGS));p=Phone(b,f);p.setup('ul');p.log3(100);p.wait(1500);kept="Object.fromEntries(['cpb-sessions','cpb-state','cpb-prog3','cpb-notes','cpb-settings','fitco-theme','fitco-flags'].map(k=>[k,localStorage.getItem(k)]))"
    phone=p.c.storage_state();p.c.close();made=[]
    def build(tag):                                                      # a real next version of the same app, with its own fingerprints
        d=tempfile.mkdtemp(prefix='fitco-next-');made.append(d);d=os.path.join(d,'app');shutil.copytree(A.app,d,ignore=shutil.ignore_patterns('.git'));now=re.search(r"VERSION='([^']+)'",open(os.path.join(d,'version.js')).read())[1]
        for n in('version.js','qa-tests.js','tracker.html','fitness.html'):
            z=os.path.join(d,n);s=open(z,encoding='utf-8').read();open(z,'w',encoding='utf-8').write(s.replace(now,tag))
        subprocess.run([sys.executable,'tools/offline.py'],cwd=d,check=True,capture_output=True);return d,now
    try:
        new,now=build('9.9.9.991231');H.real=os.path.abspath(A.app);c=context(b,f,service_workers='allow',storage_state=phone);g=new_test_page(c);err=[];g.on('pageerror',lambda e:err.append(str(e)[:200]));g.on('dialog',lambda d:d.accept())
        g.goto(B);g.evaluate("navigator.serviceWorker.ready");g.wait_for_function("navigator.serviceWorker.controller",timeout=30000);g.reload();g.wait_for_timeout(4000);eq(g.evaluate('APP_VERSION'),now,'the old version runs from the phone')
        g.evaluate("FitcoShell.go('workout')");g.wait_for_timeout(1500);w=fit(g);w.evaluate("FitcoExtras.whatsNew(true)");g.wait_for_timeout(500);assert w.locator('#fx').is_visible(),'help is not open'
        H.real=new;g.evaluate("FitcoShell.updates()");g.locator('#update button').first.wait_for(timeout=30000);eq(g.evaluate("navigator.serviceWorker.getRegistration().then(r=>!!r.waiting)"),True,'a real update is waiting')
        w.evaluate("FitcoExtras.close?.()");w.evaluate("FitcoExtras.report()");g.wait_for_timeout(400);w.locator('#fx textarea').first.fill('Half written');g.locator('#update button').first.click();g.wait_for_timeout(1500);eq(g.evaluate('APP_VERSION'),now,'a half-written report holds the update');assert 'Finish editing' in g.inner_text('#content');g.click('#close');w.evaluate("FitcoExtras.close()")
        if os.path.exists(os.path.join(A.app,'workout-times-sync.js')):
            # A synthetic, correctly shaped time-only job with no corresponding log.
            # No real mutation, and never any actual timing append. The pending
            # guard must refuse the real waiting service worker's Apply.
            proof=g.evaluate("""()=>{const o=FitcoGuard.owner(),row={scope:JSON.stringify([o.email,o.id]),event:{root:'s-synthetic-update',program:'cpb',logTs:123,version:'s-synthetic-update',rev:1,op:'d8000000-0000-4000-8000-000000000001',parent:'',state:'recorded',start:'2026-01-01T01:00:00.000Z',end:'2026-01-01T01:01:00.000Z',elapsed:60000},logRows:[],attempted:null};localStorage.setItem('tfc-workout-times-outbox-v1',JSON.stringify([row]));return localStorage.getItem('tfc-workout-times-outbox-v1')}""")
            g.locator('#update button').first.click()
            g.wait_for_selector('#content',timeout=10000)
            assert 'Finish editing' in g.inner_text('#content')
            eq(g.evaluate('APP_VERSION'),now,'time-only pending guard blocks Apply')
            eq(g.evaluate("localStorage.getItem('tfc-workout-times-outbox-v1')"),proof,'guard kept exact synthetic pending job')
            assert g.evaluate("navigator.serviceWorker.getRegistration().then(r=>!!r.waiting)")
            g.click('#close');g.evaluate("localStorage.removeItem('tfc-workout-times-outbox-v1')") # dispose synthetic-only fixture
        w.evaluate("FitcoExtras.whatsNew(true)");g.wait_for_timeout(500);was=g.evaluate(kept);assert w.locator('#fx').is_visible(),'help is open while Apply is tapped'
        g.locator('#update button').first.click();g.wait_for_function("window.APP_VERSION==='9.9.9.991231'",timeout=30000);g.wait_for_timeout(3500);eq(g.evaluate(kept),was,'nothing on the phone changed');eq(len([k for k in g.evaluate("caches.keys()") if 'verified' in k]),1,'the old copy is gone')
        c.set_offline(True);g.reload();g.wait_for_timeout(2500);eq(g.evaluate('[APP_VERSION,document.querySelector("nav").hidden]'),['9.9.9.991231',False],'the new version opens offline');eq(err,[],'page errors')
    finally:
        H.real=None
        for d in made:shutil.rmtree(d,ignore_errors=True)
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
@test('DS-06 stale food edit is paused and a different row still uploads','fail','pass')
def _(b):
    f=Fake(flags=dict(FLAGS));p=Eater(b,f);p.fsetup();ids=lunch(p,'Synthetic original','Synthetic other')
    p.fj('syncNow("action")')
    food(p.pg).wait_for_function("()=>__t('QUEUE.length===0&&!SYNC.pending&&!META.lastError')",timeout=30000)
    q=Eater(b,f);q.openfood();x=food(q.pg)
    x.wait_for_function("""id=>__t('!!T("FoodEntries")['+JSON.stringify(id)+']&&!SYNC.pending')""",arg=ids[0],timeout=30000)
    q.c.set_offline(True)
    p.fj("CT.updateentrymeal("+json.dumps(ids[0])+",'snack')")
    p.fj('syncNow("action")')
    food(p.pg).wait_for_function("()=>__t('QUEUE.length===0&&!SYNC.pending&&!META.lastError')",timeout=30000)
    q.fj("CT.updateentry("+json.dumps(ids[0])+",{grams:150})")
    q.fj("CT.updateentry("+json.dumps(ids[1])+",{grams:225})")
    q.c.set_offline(False);q.fj('syncNow("action")')
    x.wait_for_function("()=>__t('QUEUE.some(o=>o.foodEdit?.conflict&&o.failed)&&!SYNC.pending')",timeout=30000)
    h=f.tabs['CT_FoodEntries'][0];rows={r[h.index('id')]:r for r in f.tabs['CT_FoodEntries'][1:] if r and r[0]}
    eq(rows[ids[0]][h.index('meal')],'snack','remote meal edit preserved')
    eq(float(rows[ids[0]][h.index('grams')]),100,'stale grams edit not written')
    eq(float(rows[ids[1]][h.index('grams')]),225,'unrelated row still syncs')
    eq(q.fj("T('FoodEntries')["+json.dumps(ids[0])+"].grams"),150,'local pending desired grams retained')
    q.pg.evaluate("FitcoShell.go('ctAdmin')");x=food(q.pg)
    x.locator('[data-act=showFailed]').click(timeout=30000)
    x.get_by_role('dialog',name='Uploads that failed').locator('summary',has_text='Review both versions').click(timeout=30000)
    assert 'Both versions kept' in x.locator('.sheet-body').last.inner_text()
    assert 'Phone: 150 · Sheet: 100' in x.locator('.sheet-body').last.inner_text()
    assert x.locator('.sheet-body').last.locator('[data-discard]').count()==0
    q.reload();q.openfood()
    eq(q.fj("QUEUE.some(o=>o.foodEdit?.conflict&&o.failed)"),True,'paused edit survives reopen')
    eq(q.fj("T('FoodEntries')["+json.dumps(ids[0])+"].grams"),150,'pending local edit survives reopen')
    # Resolve via the actual phone review UI. Independently edited meal and
    # nutrition groups can be combined, and the complete prior versions survive.
    x=food(q.pg)
    x.wait_for_function("()=>__t('!SYNC.pending')",timeout=30000)
    q.pg.evaluate("FitcoShell.go('ctAdmin')");x=food(q.pg)
    x.locator('[data-act=showFailed]').wait_for(state='visible',timeout=30000)
    # Reload can legitimately open the upgrade information before Food settings.
    # Acknowledge only that exact informational dialog, never an edit/recovery prompt.
    if x.locator('#fx[role=dialog][data-info]').is_visible():
        eq(x.locator('#fx h2').inner_text(),"What's new in 3.2.51.270102",'unexpected information dialog')
        x.locator('#fx-ok').click();x.locator('#fx').wait_for(state='hidden')
    x.locator('[data-act=showFailed]').click(timeout=30000)
    x.get_by_role('dialog',name='Uploads that failed').locator('[data-act=reviewFoodConflict]').click(timeout=30000)
    panel=x.get_by_role('dialog',name='Resolve food edit')
    panel.locator('[data-food-resolve=selected]').wait_for(timeout=30000)
    eq(panel.locator('[data-food-review]:checked').count(),1,'independent amount change proposed')
    panel.locator('[data-food-resolve=selected]').click()
    x.wait_for_function("()=>__t('QUEUE.length===0&&!SYNC.pending&&!META.lastError')",timeout=30000)
    rows={r[h.index('id')]:r for r in f.tabs['CT_FoodEntries'][1:] if r and r[0]}
    eq(rows[ids[0]][h.index('meal')],'snack','remote meal preserved after review')
    eq(float(rows[ids[0]][h.index('grams')]),150,'reviewed amount uploaded')
    eq(float(rows[ids[1]][h.index('grams')]),225,'unrelated row remains unchanged')
    eq(q.fj("foodReviewHistory().length"),1,'both versions retained in local review history')
    # Open a genuine Food edit form, then let a fresh pull change its row.
    q.pg.evaluate("FitcoShell.go('food')");x=food(q.pg);x.locator('[data-act=editEntry][data-id="'+ids[1]+'"]').click(timeout=30000)
    x.fill('#qty','250')
    p.fj('syncNow("action")')
    p.fj("CT.updateentrymeal("+json.dumps(ids[1])+",'supper')")
    p.fj('syncNow("action")')
    food(p.pg).wait_for_function("()=>__t('QUEUE.length===0&&!SYNC.pending&&!META.lastError')",timeout=30000)
    q.fj('syncNow("action")')
    x.wait_for_function("""id=>__t('T("FoodEntries")['+JSON.stringify(id)+'].meal==="supper"&&!SYNC.pending')""",arg=ids[1],timeout=30000)
    x.click('#go')
    assert 'This food changed while you were editing' in x.locator('body').inner_text()
    eq(q.fj("QUEUE.some(o=>o.key==="+json.dumps(ids[1])+")"),False,'stale open form cannot queue an overwrite')
    eq(q.fj("T('FoodEntries')["+json.dumps(ids[1])+"].meal"),'supper','freshly pulled meal protected')
    eq(q.err,[],'phone B errors');eq(p.err,[],'phone A errors')
    q.c.close();p.c.close()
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
    go=lambda carbs:p.fj("""(()=>{const t=todayStr();CT.updatesettings({photo_anchor_date:t});CT.updatetargets('cut',{carbs:%d,kcal:845+4*%d});for(let i=0;i<30;i++){const d=addDays(t,-i);CT.upsertdaily(d,{weight:150});if(!entriesFor(d).length)for(const meal of ['breakfast','lunch'])CT.addentry({day:d,meal,grams:100,food:{id:'f',name:'x',p100:50,c100:80,f100:20}})}
      for(const r of Object.values(T('Phases')))delete T('Phases')[r.id];putRec('Phases',{id:'p0',startDate:addDays(t,-40),phase:'cut'});const s=smartSuggestion();return s&&[s.change,s.newKcal??null,s.why]})()"""%(carbs,carbs))
    low=go(170);assert low and low[0]==0 and 'below 1,500' in low[2],low;ok=go(300);assert ok[0]==-140 and ok[1]==1905,ok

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
    f=Fake(flags={**FLAGS});p=Eater(b,f);p.setup('ul');p.fsetup();p.pg.evaluate("FitcoShell.go('today')");p.wait(900);p.pg.evaluate("FitcoShell.go('leave')");p.wait(700);p.pg.locator('#fx-del').click();p.wait(4000);eq(getattr(f,'left',0),2,'server delete calls');eq(p.pg.evaluate("localStorage.getItem('fitco-leave-pending')"),None,'completion marker cleared only after server confirms');eq(p.pg.evaluate("Object.keys(localStorage).filter(k=>/^(cpb-|ct_)/.test(k)&&!/seed/.test(k))"),[])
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
ASK={**FLAGS,'groupCheckin':False,'adaptiveTraining':True,'signals':True,'signalRecovery':True}   # one set of questions per exercise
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
NEW={**FLAGS,'progressionModels':False,'groupCheckin':True}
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
    fail.made=0;f.fail=fail;said=tap(p);assert 'did not finish' in said,said[:300];said=tap(p);assert 'Retry to look for it' in said,said[:300];eq(fail.made,1,'asked once')
    f.drive=True;said=tap(p);assert DONE in said,said[:300];eq(fail.made,1,'Sheets made');eq(missing(f),[]);eq(p.err,[],'page errors')
@test('UX-01 food setup that stopped halfway is finished by trying again, on the short form and when connecting again','fail','pass')
def _(b):
    f=Fake(flags=dict(NEW),linked=False);p=starter(b,f);g=p.pg;f.fail=lambda q,u,path:'abort' if q.method!='GET' and 'CT_Daily' in path else None
    said=tap(p);assert 'Setup isn’t finished yet' in said,said[:300];eq(g.evaluate("!!JSON.parse(localStorage.ct_meta_v1).lastSync"),True,'part of it arrived')
    f.fail=None;said=tap(p);assert DONE in said,said[:300];eq(missing(f),[]);eq(g.evaluate("localStorage.getItem('ct_setup_pending')"),None,'nothing left open');eq(p.err,[],'page errors');p.c.close()
    f=Fake(flags={**NEW},linked=False);p=Phone(b,f,sheet=False);p.c.add_init_script(QUICK);p.pg.goto(B);p.wait(1500);g=p.pg;g.evaluate("FitcoShell.go('ctSetup')");p.wait(1500)
    ask=lambda:g.evaluate("async()=>{try{return (await document.querySelector('iframe[src^=\"tracker\"]').contentWindow.TrackerBridge.enroll({name:'Alex',mode:'create',url:'',phase:'cut',weight:185,goal:170,kcal:1940,protein:170,fat:60})).status}catch(e){return e.message}}")
    f.fail=lambda q,u,path:'abort' if 'sheets.' in u.netloc and q.method!='GET' else None;assert 'saved on this phone' in ask();f.fail=None;eq(ask(),'ok','second try');eq(sheets(f),1,'Sheets made')
@test('UX-01 the invite form uses plain choices, and new people start with the still background','fail','pass')
def _(b):
    f=Fake(flags=dict(NEW));f.admin=True;p=Phone(b,f);g=p.pg;g.evaluate("FitcoShell.go('invite')");p.wait(700);g.fill('#fx-in','Sam');g.fill('#fx-ie','sam@example.com');g.locator('[data-grant]').first.check()
    g.click('.fx-start summary');g.select_option('[data-profile=phase]','cut');[g.locator(f'[data-day="{d}"]').check(force=True) for d in(1,4)];g.fill('[data-profile=kcal]','900');g.click('#fx-go');p.wait(300);assert '1,200' in g.inner_text('#fx-out')
    g.fill('[data-profile=kcal]','2100');g.click('#fx-go');g.wait_for_selector('#fx-share');inv=[c[1] for c in f.calls if c[0]=='/admin/invite'];eq(len(inv),1);eq({k:v for k,v in inv[0]['profile'].items() if v},{'phase':'cut','kcal':'2100','training_days':'1,4'})
    sent=[c[1] for c in f.calls if c[0]=='/admin/flag'];eq({(c['on'],c['email']) for c in sent},{(True,'sam@example.com')});eq([c['key'] for c in sent],['stillBackground'],'the rest is on for everyone');eq(p.err,[],'page errors')
@test('UX-06 a saved food is logged from Today in four taps or fewer','fail','pass')
def _(b):
    f=Fake(flags=dict(NEW));p=Eater(b,f);p.fsetup();p.fj("CT.createcustomfood({name:'Oats',p100:13,c100:68,f100:7,serving:50})");p.pg.evaluate("FitcoShell.go('today')");p.wait(1200)
    p.pg.locator('#page button',has_text='Log food').first.click();p.wait(1200);t=food(p.pg);t.locator('.res [role=button]',has_text='Oats').first.click();p.wait(600);t.locator('.sheet button',has_text='Log to').last.click();p.wait(900)
    eq(p.fj('entriesFor(todayStr()).map(e=>e.name)'),['Oats'],'logged in three taps');eq(p.err,[],'page errors')
@test('PRG-03 each week shows an effort target, and new programs do half the sets in the easy week','fail','pass')
def _(b):
    f=Fake(flags=dict(NEW));p=Phone(b,f);p.setup('ul');week=lambda n:p.js("(()=>{const w=state.week;state.week=%d;renderAll();const r=[$('.effort').textContent.replace(' this week',''),PG[0].ex.map(e=>setsFor(e)),dayExercises().reduce((n,e)=>n+e.drops,0)];state.week=w;renderAll();return r})()"%n)
    base=week(1);eq([week(n)[0] for n in(1,2,3)],['Stop 3 reps short','Stop 2 reps short','Stop 1 rep short']);assert week(4)[0].startswith('Go until no clean reps are left'),week(4)
    easy=week(5);eq(easy[0],'Stop at least 4 reps short');eq(easy[1],[-(-n//2) for n in base[1]],'half the sets');eq(easy[2],0,'no drop sets');assert base[2]>0;eq(week(4)[1],base[1],'build weeks keep their sets')
    p.reload();eq(week(5)[1],easy[1],'after a reload');p.js("(()=>{const {easyHalf,...vp}=settings.vp;settings={...settings,vp}})()");eq(week(5)[1:],base[1:],'an older program keeps every set')
    eq(p.err,[],'page errors')
@test('PRG-04 a full Upper workout needs 12 or fewer check-in answers','fail','pass')
def _(b):
    f=Fake(flags=dict(TRAIN));p=Phone(b,f);p.setup('ul');p.js("putSettings({...settings,vp:{...settings.vp,adaptive:true,auto:true}})");p.wait(900);p.show();x=fit(p.pg);eq(x.locator('#list [data-recovery],#list [data-inline-panel]').count(),0,'no questions during the workout')
    fill_sets(p);groups=x.locator('[data-group]');asks=x.locator('[data-group] fieldset').count();assert 0<asks<=12,asks;eq(x.locator('[data-group] .fx-left select').first.input_value(),'3','reps left starts at this week\'s target')
    for i in range(groups.count()):groups.nth(i).locator('[data-group-ask=ready]').first.click();groups.nth(i).locator('[data-group-ask=feel]').nth(1).click()
    x.locator('#m-act [data-act=cancel]').click();p.wait(200);p.js('reviewFinish()');p.wait(300);eq(x.locator('[data-group-ask][aria-pressed=true]').count(),asks,'answers kept after going back')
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
@test('UX-05 training days, daily targets and reminders are one tap from Settings','fail','pass')
def _(b):
    f=Fake(flags=dict(NEW));p=Eater(b,f);p.setup('ul');p.fsetup();g=p.pg
    for label in('Training days','Daily targets','Reminders'):
        g.evaluate("FitcoShell.go('more')");p.wait(900);g.locator('.st-row',has_text=label).click();p.wait(1300);eq(g.inner_text('#screen'),label)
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
            if route=='history':x=fit(p.pg);eq(x.locator('#hist details').count(),5);x.locator('#hist-more').click();p.wait(200);eq(x.locator('#hist details').count(),24)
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

# ---- 2.8.0: past workouts, and room for years of history ----
def lift(p,ago,w=100,r='hi'):
    """Log the next workout with one weight for every set, some days ago."""
    p.js("(async()=>{if(fitDates.browsing())fitDates.open();view=state.dayIdx;dayExercises().forEach(e=>{const x=dd()[e.id]={};for(let i=0;i<setsFor(e);i++)x['m'+i]={w:String(%s),r:String(e.%s)}});const real=Date.now,n=sessions.length;Date.now=()=>real.call(Date)-%s*864e5;try{await save()}finally{Date.now=real}await new Promise(r=>setTimeout(r,400));if(sessions.length!==n+1)throw Error('workout not saved')})()"%(w,r,ago))
def history(p):p.pg.evaluate("FitcoShell.go('history')");p.wait(800);return fit(p.pg)
logged=lambda f:[r for r in f.tabs['TFC Log'][1:] if r and str(r[0])!='']
goal=lambda p,i=0:p.js('(t=>t&&t.w[0])(state.targets[PG[0].ex[%d].id])'%i)
@test('UX-02 a wrong weight in an old workout can be fixed, on every phone, and records follow','fail','pass')
def _(b):
    f=Fake(flags=dict(NEW));p=Phone(b,f);p.setup('ul');lift(p,9,100);lift(p,7,100);p.wait(900);eq(goal(p),105);x=history(p);rows=len(logged(f))
    x.locator('#hist details').nth(1).locator('summary').click();x.locator('#hist details').nth(1).locator('[data-past^=edit]').click();p.wait(300)
    x.locator('[data-pw="0:m:0:r"]').fill('8.5');x.locator('#m-act [data-act=pwsave]').click();p.wait(200);assert 'whole reps' in x.inner_text('#pw-error')
    for i in range(4):x.locator(f'[data-pw="0:m:{i}:w"]').fill('225');x.locator(f'[data-pw="0:m:{i}:r"]').fill('8')
    x.locator('[data-pw-drop="1:m:3"]').click();x.locator('#m-act [data-act=pwsave]').click();p.wait(2500)
    assert 'Barbell Bench Press 230 lb' in x.inner_text('#past-note'),x.inner_text('#past-note');eq(goal(p),230,'next target');eq(len(logged(f)),rows-1,'rows in the Sheet');eq({r[14] for r in logged(f) if r[10]=='Barbell Bench Press'},{225},'weights in the Sheet')
    q=Phone(b,f);eq(q.js('[sessions.length,sessions[1].sets.filter(x=>x.ex===PG[0].ex[0].id).map(x=>x.w),prTimeline(sessions).best[PG[0].ex[0].id].w,state.dayIdx]'),[2,[225]*4,225,2],'second phone');q.c.close()
    p.js('undo()');p.wait(1500);eq(p.js('[sessions.length,state.dayIdx]'),[1,1],'Undo still works on the latest workout');eq(goal(p),230);eq(p.err,[],'page errors')
@test('UX-02 fixing a workout changes the next target only when it was the lift\'s latest one','fail','pass')
def _(b):
    f=Fake(flags=dict(NEW));p=Phone(b,f);p.setup('ul')
    for n in range(9):lift(p,20-n,100+n)
    p.wait(900);now=goal(p);first="sessions.find(s=>s.day===PG[0].key&&s.ts<Date.now()-19.5*864e5)";eq(p.js('sessions.filter(s=>s.prev).length'),3,'only the newest three can be undone')
    p.js(f"(s=>fitPast.changePast(s,{{...s,id:FitcoMerge.version(s.id,Date.now()),sets:s.sets.map(x=>({{...x,w:300}}))}}))({first})");p.wait(1500);eq(goal(p),now,'an older workout leaves the target alone')
    p.js("(s=>fitPast.changePast(s,{...s,id:FitcoMerge.version(s.id,Date.now()),sets:s.sets.map(x=>({...x,w:90}))}))(sessions[0])");p.wait(1500);eq(goal(p),95,'the latest one moves it')
    p.js("(state.targets[PG[0].ex[0].id]={w:[77],note:'By hand'},fitPast.changePast(sessions[0],{...sessions[0],id:FitcoMerge.version(sessions[0].id,Date.now()),sets:sessions[0].sets.map(x=>({...x,w:95}))}))");p.wait(1500);eq(goal(p),77,'a target set by hand stays');eq(p.err,[],'page errors')
@test('UX-02 a missed workout can be added for an earlier day, with or without moving the program on','fail','pass')
def _(b):
    f=Fake(flags=dict(NEW));p=Phone(b,f);p.setup('ul');lift(p,6);p.wait(900);x=history(p);yesterday=p.js("(()=>{const d=new Date();d.setDate(d.getDate()-1);return ymd(+d)})()")
    def add(move,w):
        x.locator('#past-add').click();p.wait(300);x.locator('#pw-day').fill('2999-01-01');x.locator('[data-pw="0:m:0:w"]').fill(str(w));x.locator('[data-pw="0:m:0:r"]').fill('5');x.locator('#m-act [data-act=pwsave]').click();p.wait(200);assert 'yesterday' in x.inner_text('#pw-error')
        x.locator('#pw-day').fill(yesterday);x.locator('#m-act [data-act=pwsave]').click();p.wait(300);x.locator('#m-act [data-act=%s]'%('pwmove' if move else 'pwstay')).click();p.wait(2200)
    add(False,150);eq(p.js('[sessions.length,state.dayIdx,ymd(sessions[0].ts),sessions[0].sets.length]'),[2,1,yesterday,1],'kept the next workout')
    add(True,160);eq(p.js('[sessions.length,state.dayIdx,ymd(sessions[0].ts)]'),[3,2,yesterday],'moved on');eq(len({r[0] for r in logged(f)}),3)
    q=Phone(b,f);eq(q.js('[sessions.length,state.dayIdx]'),[3,2],'second phone');q.c.close();eq(p.err,[],'page errors')
@test('UX-02 a deleted workout leaves the Sheet and the other phone, and the next workout stays the same','fail','pass')
def _(b):
    f=Fake(flags=dict(NEW));p=Phone(b,f);p.setup('ul');lift(p,9);lift(p,7);lift(p,5);p.wait(900);x=history(p);x.locator('#hist details').nth(1).locator('summary').click();x.locator('#hist details').nth(1).locator('[data-past^=delete]').click();p.wait(300);x.locator('#m-act [data-act=pwsave]').click();p.wait(2200)
    eq(p.js('[sessions.length,state.dayIdx,sessions.map(s=>s.dayName)]'),[2,3,['Upper B','Upper A']]);eq(len({r[0] for r in logged(f)}),2);q=Phone(b,f);eq(q.js('[sessions.length,state.dayIdx]'),[2,3]);eq(p.err+q.err,[],'page errors')
@test('UX-02 the app closes halfway through a correction: nothing is lost and the old version is cleaned up','fail','pass')
def _(b):
    f=Fake(flags=dict(NEW));p=Phone(b,f);p.setup('ul');lift(p,9);p.wait(900);f.fail=lambda q,p,path:'abort' if q.method=='POST' and path.endswith(':batchUpdate') and 'deleteDimension' in (q.post_data or '') else None
    p.js("fitPast.changePast(sessions[0],{...sessions[0],id:FitcoMerge.version(sessions[0].id,Date.now()),sets:sessions[0].sets.map(x=>({...x,w:222}))})");p.wait(2000);eq(len({r[0] for r in logged(f)}),2,'both versions are in the Sheet');p.c.close();f.fail=None
    q=Phone(b,f);p2=q.js('[sessions.length,sessions[0].sets[0].w]');eq(p2,[1,222],'the other phone shows only the corrected one');q.wait(2500);eq({r[14] for r in logged(f)},{222},'cleaned up');eq(q.err,[],'page errors')
FILL="""(n=>{const out=[],now=Date.now(),lifts=PG.map(d=>d.ex);for(let k=0;k<n;k++){const d=PG[k%%PG.length],ts=now-(k+1)*1.6*864e5;out.push({id:'s'+Math.round(ts),ts:Math.round(ts),date:new Date(ts).toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'}),program:PROGS.active,block:1,cycle:1+(k%%3),week:1+(k%%4),easy:false,day:d.key,dayName:d.name,notes:k%%6?{}:{[d.ex[0].id]:'Seat height 4, slow lowering'},sets:d.ex.flatMap(e=>[...Array(e.sets)].map((_,i)=>({ex:e.id,name:e.name,m:e.m[0],k:'m',i,w:100+k%%60,r:6+k%%7,bw:0})))})}
 try{storeGroup({'cpb-sessions':out});sessions=out;return 'ok'}catch(e){return 'FAIL '+JSON.stringify(e)}})(%d)"""
FOODS="""((days,per)=>{try{for(let d=0;d<days;d++){TrackerStore.batch(()=>{for(let k=0;k<per;k++){const day=addDays(todayStr(),-d),crid=uid('cr'),e={id:'e_'+crid,day,meal:MEALS[k%%6][0],grams:100+k,unit:'g',photoId:'',bookingId:'',clientRequestId:crid,createdAt:new Date(Date.now()-d*864e5+k*1000).toISOString(),updatedAt:new Date(Date.now()-d*864e5+k*1000).toISOString(),foodId:'f'+(d*7+k)%%250,name:'A typical food name '+(d*7+k)%%250,brand:'Brand '+k,servingLabel:'1 cup (30 g)',servingGrams:30,p100:10,c100:20,f100:5,fib100:2,canned:''};recompute(e);TrackerStore.touch(day);T('FoodEntries')[e.id]=e;setSynced('FoodEntries',e.id,true)}if(d%%30===29||d===days-1)persist()})}return 'ok '+Object.keys(T('FoodEntries')).length}catch(e){return 'FAIL at '+Object.keys(T('FoodEntries')).length+' '+e.message}})(%d,%d)"""
@test('REL-04 1,500 workouts and three years of food fit on the phone and come back exactly','fail','pass')
def _(b):
    f=Fake(flags=dict(NEW));p=Eater(b,f);p.setup('ul');p.fsetup();eq(p.js(FILL%1500),'ok');eq(p.fj(FOODS%(1095,12)),'ok 13140')
    w="JSON.stringify(sessions.map(function s(v){return v&&typeof v==='object'?Array.isArray(v)?v.map(s):Object.keys(v).sort().map(k=>[k,s(v[k])]):v}))";n="JSON.stringify(Object.values(T('FoodEntries')).map(e=>Object.entries(e).sort()).sort())";same=lambda:(__import__('hashlib').md5(p.js(w).encode()).hexdigest(),__import__('hashlib').md5(p.fj(n).encode()).hexdigest());was=same()
    size=p.pg.evaluate("Object.keys(localStorage).reduce((n,k)=>n+k.length+localStorage.getItem(k).length,0)");assert size<3_200_000,size
    f.fail=lambda q,p,path:'abort';p.reload();eq(same(),was,'after a reload with no signal');p.fj("CT.addentry({day:todayStr(),meal:'lunch',grams:100,food:{id:'x',name:'New',p100:10,c100:10,f100:1}})");p.fj("(e=>CT.updateentry(e.id,{grams:55}))(Object.values(T('FoodEntries')).find(e=>e.day<DB.cut))");lift(p,0);was=same();p.reload();eq(same(),was,'after a new food, an old food and a new workout');eq(p.js('sessions.length'),1501);eq(p.err,[],'page errors')
@test('REL-04 any mix of food changes, old and new, survives a reload','fail','pass')
def _(b):
    f=Fake(flags=dict(NEW));p=Eater(b,f);p.fsetup();p.fj(FOODS%(200,6));f.fail=lambda q,p,path:'abort'
    look="JSON.stringify(Object.values(T('FoodEntries')).map(e=>Object.entries(e).sort()).sort())";assert p.fj('DB.older&&DB.cut'),'nothing was packed'
    for turn in range(4):
        p.fj("""(seed=>{const R=n=>(seed=(seed*1103515245+12345)%%2147483648)%%n;for(let i=0;i<60;i++){const all=Object.values(T('FoodEntries')),e=all[R(all.length)],x=R(4);
          if(x===0)CT.deleteentry(e.id);else if(x===1)CT.updateentry(e.id,{grams:1+R(400)});else CT.addentry({day:addDays(todayStr(),-R(200)),meal:'lunch',grams:1+R(300),food:{id:'n'+i,name:'Mix '+i,p100:R(30),c100:R(60),f100:R(20)}})}})(%d)"""%(turn+3))
        p.fj("(e=>CT.updateentry(e.id,{grams:777}))(Object.values(T('FoodEntries')).find(e=>e.day<addDays(todayStr(),-100)))");was=p.fj(look)   # the last change is to an old food alone
        p.reload();eq(p.fj(look)==was,True,f'round {turn}')
    eq(p.err,[],'page errors')
@test('REL-04 a lost pack of old foods is read back from the Sheet, not deleted from it','fail','pass')
def _(b):
    f=Fake(flags=dict(NEW));p=Eater(b,f);p.fsetup();p.fj("TrackerStore.batch(()=>{for(let d=0;d<230;d++)for(let k=0;k<2;k++)CT.addentry({day:addDays(todayStr(),-d),meal:'lunch',grams:100,food:{id:'f'+k,name:'Food '+k,p100:10,c100:10,f100:1}})})");p.fj('syncNow("x")')
    for _ in range(60):
        p.wait(500)
        if not p.fj('QUEUE.length'):break
    n=lambda:sum(1 for r in f.tabs['CT_FoodEntries'][1:] if r and r[0]);eq(n(),460,'uploaded');assert p.fj('DB.older'),'nothing was packed';p.pg.evaluate("['a','b'].forEach(x=>localStorage.removeItem('ct_older_'+x))");p.reload();p.openfood();p.wait(1500);eq(p.fj("Object.keys(T('FoodEntries')).length"),460,'read back');eq(n(),460,'Sheet untouched');eq(p.err,[],'page errors')
@test('PWA-03 the Sync screen says whether this phone protects the data','fail','pass')
def _(b):
    f=Fake(flags=dict(NEW));p=Phone(b,f);p.pg.evaluate("FitcoShell.go('sync')");p.wait(900);t=p.pg.inner_text('#kept');assert 'Protected' in t or 'low on space' in t,t
@test('Nobody\'s weight, goals or targets are in the code, and somebody without them sees blanks','fail','pass')
def _(b):
    for admin in(True,False):
        f=Fake(flags=dict(NEW));f.admin=admin;p=Eater(b,f);p.fsetup();p.fj("(()=>{for(const k of Object.keys(T('Settings')))delete T('Settings')[k];putRec('Daily',{date:addDays(todayStr(),-3),weight:150})})()")
        blank=[k for k in('start_weight','start_bodyfat','goal_low','goal_high','maintenance_days',*(a+'_'+z for a in('cut','maintenance','bulk','minicut') for z in('kcal','kcal_high','protein_min','protein_max','carbs','fat'))) if p.fj("S('%s')"%k)!=''];eq(blank,[],'filled in from the code');eq(p.fj("trainingDays()"),[]);eq(p.fj("S('start_date')"),p.fj("addDays(todayStr(),-3)"),'a plan starts with the first weigh-in')
        for k in('today','food','cut','diet','ctAdmin','notifications'):p.pg.evaluate(f"FitcoShell.go('{k}')");p.wait(700);said=' '.join(x.inner_text('body') for x in p.pg.frames if x==p.pg.main_frame or x.frame_element().is_visible());assert not re.search(r'NaN|undefined|Invalid|null',said),(k,re.search(r'.{40}(NaN|undefined|Invalid|null).{20}',said))
        eq(p.err,[],'page errors');p.c.close()
@test('UX-02 fixing the latest workout gives the same targets as logging it right the first time, in every program','fail','pass')
def _(b):
    for tpl in('ul','fb4','ppl','pp','pb','w531','climb4','ps5'):
        out=[]
        for wrong in(False,True):
            f=Fake(flags={**NEW,'progressionModels':True});p=Phone(b,f);p.setup(tpl);n=len(p.js('PG.map(d=>d.key)'))*(1 if tpl!='w531' else 2)+1
            for k in range(n):lift(p,60-k*2,'e.hi<=5?225:e.lo<=8?150:60')
            lift(p,1,'(e.hi<=5?225:e.lo<=8?150:60)'+('+40' if wrong else '+5'),'lo' if wrong else 'hi')
            if wrong:p.js("(s=>fitPast.changePast(s,{...s,id:FitcoMerge.version(s.id,Date.now()),sets:s.sets.map(x=>{const e=dayOf(s).ex.find(e=>e.id===x.ex);return {...x,w:x.w-35,r:e?e.hi:x.r}})}))(sessions[0])".replace('dayOf(s)','PG.find(d=>d.key===s.day)'));p.wait(600)
            out.append(p.js("[Object.entries(state.targets).sort(),Object.entries(state.last).sort(),state.week,state.dayIdx].map(x=>JSON.stringify(x).replace(/p[a-z0-9]+_/g,''))"));p.js('undo()');p.wait(500);out[-1].append(p.js("JSON.stringify(Object.entries(state.targets).sort()).replace(/p[a-z0-9]+_/g,'')"));eq(p.err,[],tpl);p.c.close()
        assert out[0]==out[1],(tpl,[(x,y) for x,y in zip(*out) if x!=y])

@test('UX-02 a correction uses the check-in answers again, and leaves a skipped lift alone','fail','pass')
def _(b):
    out=[]
    for wrong in(False,True):
        f=Fake(flags={**NEW,'adaptiveTraining':True,'autonomousTraining':True});p=Phone(b,f);p.setup('ul');p.js("putSettings({...settings,vp:{...settings.vp,adaptive:true,auto:true}})");p.wait(700)
        p.js("(async w=>{view=state.dayIdx;const ex=dayExercises(),ok=new Map();ok.answers={};ex.forEach((e,n)=>{const x=dd()[e.id]={};for(let i=0;i<setsFor(e);i++)x['m'+i]={w:String(w),r:String(e.lo+1)};if(n!==1&&feedbackLift(e)){ok.set(e.id,[3,1,1,0]);ok.answers[e.id]=[3,1,1,0]}});await save(ok)})(%d)"%(300 if wrong else 100));p.wait(900)
        if wrong:p.js("(s=>fitPast.changePast(s,{...s,id:FitcoMerge.version(s.id,Date.now()),sets:s.sets.map(x=>({...x,w:100}))}))(sessions[0])");p.wait(900)
        out.append(p.js("JSON.stringify([PG[0].ex.map(e=>state.targets[e.id]),PG[0].ex.map(e=>state.last[e.id]),state.dayIdx])"));eq(p.err,[]);p.c.close()
    eq(out[0],out[1],'targets')
@test('UX-02 the correction form fits a small phone and has named fields','fail','pass')
def _(b):
    f=Fake(flags=dict(NEW));p=Phone.__new__(Phone);p.c=context(b,f,w=320,h=640);p.c.set_default_timeout(6000);p.pg=new_test_page(p.c);p.err=[];p.no=False;p.asked=[];p.pg.on('dialog',lambda d:d.accept());p.pg.goto(B);p.wait(5000);p.setup('ul');lift(p,3);p.wait(600);x=history(p)
    x.locator('#past-add').click();p.wait(300);eq(x.evaluate(NAMELESS),[]);eq(x.evaluate("Math.max(0,document.documentElement.scrollWidth-innerWidth)"),0);eq(x.evaluate("[...document.querySelectorAll('#m-body input,#m-body button,#m-body select')].filter(e=>e.getBoundingClientRect().height<43.5||e.getBoundingClientRect().right>innerWidth).map(e=>e.outerHTML.slice(0,90))"),[])
    x.locator('#m-act [data-act=cancel]').click();p.show();p.wait(300);x.locator('#fit-date [data-browse=prev]').click();p.wait(400);x.locator('#fit-preview [data-past^=add]').click();p.wait(400);eq(x.locator('#pw-day').input_value(),p.js("(()=>{const d=new Date();d.setDate(d.getDate()-1);return ymd(+d)})()"),'opens on the day you were looking at')

# ---- 2.9.0: one look, and a lighter first visit ----
STILL={**NEW,'stillBackground':True}
LOOK="""()=>{const vis=e=>e.checkVisibility({visibilityProperty:true})&&e.getBoundingClientRect().height>0,sizes={},main=new Set(),other=[];
 for(const e of document.querySelectorAll('body *'))if(vis(e)&&!e.closest('svg,canvas,#splash')&&([...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())||/^(INPUT|SELECT|TEXTAREA)$/.test(e.tagName)))sizes[getComputedStyle(e).fontSize]=(e.id||e.className||e.tagName)+': '+(e.textContent||'').trim().slice(0,30);
 const food=document.documentElement.dataset.part==='food';for(const e of document.querySelectorAll('button.primary,.btn.pri,.save,.fx-b.pri'+(food?',.btn:not(.soft,.danger,.ghost,.sm)':'')))if(vis(e)&&!e.closest('.meal-actions,#cutCards,.admin-only')&&!e.matches('[data-act=takePhoto],[data-act=switchPhase]')){const c=getComputedStyle(e);main.add([c.backgroundColor,c.backgroundImage,c.color,c.borderTopLeftRadius,c.fontSize,c.fontWeight,c.textTransform].join(' | '));if(e.getBoundingClientRect().height<44)other.push(e.textContent.trim()+' is under 44 px tall')}
 return {sizes,main:[...main],other}}"""
def each(p,fn,routes=('today','food','workout','cut','more','history','fitAdmin','ctAdmin','diet','reports','program','prefs','sync')):
    for route in routes:
        p.pg.evaluate(f"FitcoShell.go('{route}')");p.wait(900)
        for x in p.pg.frames:
            if x==p.pg.main_frame or x.frame_element().is_visible():x.evaluate("()=>document.querySelectorAll('details').forEach(d=>d.open=true)")
        p.wait(200)
        for x in p.pg.frames:
            if x==p.pg.main_frame or x.frame_element().is_visible():fn(route,x)
        p.pg.evaluate("document.querySelector('#dialog').open&&document.querySelector('#close').click()")
@test('UI-03 every screen uses at most eight text sizes and one main button, in light and dark','fail','pass')
def _(b):
    for theme in('light','dark'):
        f=Fake(flags=dict(STILL));p=Eater(b,f);p.setup('ul');p.fsetup();lift(p,2);p.pg.evaluate(f"localStorage.setItem('fitco-theme','{theme}')");p.reload();sizes,main={},{}
        def look(route,x):
            r=x.evaluate(LOOK);eq(r['other'],[],route)
            for k,v in r['sizes'].items():sizes.setdefault(k,route+' '+v)
            for k in r['main']:main.setdefault(k,route)
        each(p,look);p.pg.evaluate("FitcoShell.go('food')");p.wait(900);p.fj("openAdd('lunch')");p.wait(400);look('Add food',food(p.pg));assert len(sizes)<=8,sizes;eq(len(main),1,f'{theme}: {main}');eq(p.err,[],'page errors');p.c.close()
@test('UI-03 every pop-up has the same shape, title and close button','fail','pass')
def _(b):
    f=Fake(flags=dict(STILL));f.admin=True;p=Eater(b,f);p.setup('ul');p.fsetup();lift(p,2);g=p.pg;got=[]
    read=lambda x,box,title:got.append(x.evaluate("([b,t])=>{const q=[...document.querySelectorAll(b)].filter(e=>e.checkVisibility()).pop(),c=getComputedStyle(q),h=getComputedStyle(q.querySelector(t));return [c.borderTopLeftRadius,c.backgroundColor,h.fontSize,h.fontWeight]}",[box,title]))
    g.evaluate("FitcoShell.go('sync')");p.wait(700);read(g,'#dialog','h2');g.click('#close');g.evaluate("FitcoShell.go('invite')");p.wait(700);read(g,'.fx-card','h2');g.keyboard.press('Escape');p.wait(300);g.evaluate("document.querySelector('.fx-card')?.closest('dialog,.fx-ov,[role=dialog]')?.remove()")
    g.evaluate("FitcoShell.go('food')");p.wait(900);p.fj("openAdd('lunch')");p.wait(400);read(food(g),'.sheet','.sheet-head h3');p.fj('closeSheet()');x=history(p);p.js("fitPast.editPast(sessions[0].id)");p.wait(400);read(x,'#ovl .modal','#m-title');eq(got[1:],got[:1]*3,'dialog, tool card, food sheet, workout window')
@test('UI-03 the shared look fits small and large screens','fail','pass')
def _(b):
    for w in(320,1440):
        f=Fake(flags=dict(STILL));p=Eater(b,f,w=w,h=900);p.setup('ul');p.fsetup();lift(p,2)
        each(p,lambda route,x:eq(x.evaluate("()=>[Math.max(0,document.documentElement.scrollWidth-innerWidth),[...document.querySelectorAll('button,.btn')].filter(e=>e.checkVisibility({visibilityProperty:true})&&e.scrollWidth>e.clientWidth+2).map(e=>e.textContent.trim().slice(0,30))]"),[0,[]],f'{route} at {w} px'));p.c.close()
@test('PWA-02 a new person sees a still picture and downloads no video, and can turn motion on','fail','pass')
def _(b):
    from urllib.parse import urlsplit
    f=Fake(flags=dict(STILL));p=Phone.__new__(Phone);p.c=context(b,f);p.c.set_default_timeout(6000);p.pg=new_test_page(p.c);p.err=[];size={};asked=[];path=lambda u:urlsplit(u).path.rsplit('/',1)[-1]
    p.pg.on('request',lambda r:asked.append(r.url));p.pg.on('response',lambda r:size.__setitem__(r.url,len(r.body())) if r.ok and '127.0.0.1' in r.url and r.status==200 else None);p.pg.goto(B);p.wait(5000)
    # modularScenes is ON by default, but stillBackground must continue to prevent video downloads.
    eq(p.pg.evaluate("FitcoFlags.on('modularScenes')"),True,'modular default on')
    eq(p.pg.evaluate("document.documentElement.dataset.motion"),'off','still default')
    eq(p.pg.evaluate("document.querySelector('#scenery video')===null"),True,'no video element')
    assert not [u for u in asked if path(u).endswith('.mp4')],asked
    expected=p.pg.evaluate("FitSceneList.scenes.pacific.still");eq(expected,'still-pacific-3d.webp');assert [u for u in size if path(u)==expected],'no still picture'
    assert p.pg.evaluate("(()=>{const i=document.querySelector('#scenery .scene-still');return !!i&&i.complete&&i.naturalWidth>0})()"),'decoded still image'
    total=sum(size.values());assert total<2_600_000,(total,sorted(((n,u[-24:]) for u,n in size.items()),reverse=True)[:6])
    p.pg.evaluate("(localStorage.setItem('tfc-view-'+FitcoFlags.me().email+'-motion','subtle'),location.reload())");p.wait(4000)
    loop=p.pg.evaluate("FitSceneList.scenes.pacific.loop");eq(loop,'bg-pacific-3d.mp4');assert [u for u in asked if path(u)==loop],'motion can be switched on'
    playing(p.pg);eq(p.pg.evaluate("document.querySelector('#scenery video').currentSrc.split('/').pop().split('?')[0]"),loop,'selected loop plays')

@test('UX-09 food logged from Today is saved to today, even if Food was left on yesterday','fail','pass')
def _(b):
    f=Fake(flags=dict(STILL));p=Eater(b,f);p.setup('ul');p.fsetup();g=p.pg;p.fj("CT.createcustomfood({name:'Oats',p100:13,c100:68,f100:7,serving:50})");n=lambda d:p.fj(f"entriesFor(addDays(todayStr(),{d})).length")
    for k,way in enumerate(('#page button.action:text-is("Log food")','#page button:has-text("Log your first food")')):
        p.fj("(()=>{for(const e of entriesFor(todayStr()))CT.deleteentry(e.id)})()");g.evaluate("FitcoShell.go('food')");p.wait(700);p.fj("ACT.dayPrev()");p.wait(400);g.evaluate("FitcoShell.go('today')");p.wait(1000)
        g.locator(way).first.click();p.wait(1200);eq(food(g).locator('.sheet').count(),1,'the search opens');eq('Yesterday' in food(g).locator('.sheet').inner_text(),False,'no other date named')
        food(g).locator('.sheet :text("Oats")').first.click();p.wait(600);food(g).locator('#go').click();p.wait(700);eq((n(0),n(-1)),(1,0),way)
    p.fj("ACT.dayPrev()");p.wait(400);p.fj("openAdd('lunch')");p.wait(400);eq(food(g).locator('.sheet').get_attribute('aria-label'),'Add to Lunch · Yesterday');assert '· Yesterday' in food(g).inner_text('.sheet h3');food(g).locator('.sheet :text("Oats")').first.click();p.wait(600);assert 'Yesterday' in food(g).inner_text('#go'),food(g).inner_text('#go')
    food(g).locator('#go').click();p.wait(700);eq((n(0),n(-1)),(1,1),'an earlier day can still be filled in');eq(p.err,[],'page errors')

# ---- 2.91.0: the settings list ----
def settled(b,admin=False,flags=None,**k):
    f=Fake(flags=dict(flags or STILL));f.admin=admin;p=Eater(b,f,**k);p.setup('ul');p.fsetup();g=p.pg;g.evaluate("FitcoShell.setSchedule([1,2,4,5])");p.wait(1200);g.evaluate("FitcoShell.go('more')");p.wait(1200);return f,p,g
seen=lambda g:g.evaluate("[...document.querySelectorAll('.st-row')].filter(e=>e.checkVisibility()).map(e=>e.querySelector('.st-name').textContent)")
value=lambda g,row:g.inner_text(f'[data-row="{row}"] [data-value]')
@test('UX-08 settings is one short list, each setting once, with its value','fail','pass')
def _(b):
    f,p,g=settled(b);rows=seen(g);eq(len(rows),len(set(rows)),'no setting twice');assert len(rows)<=20,rows;eq(g.locator('#page details').count(),0,'no folders')
    eq([value(g,r) for r in('days','program','prefs','sync','sheet','notifications')],['Mon, Tue, Thu, Fri','Upper / Lower','System','Up to date','Connected','Off']);assert value(g,'diet').endswith(' kcal'),value(g,'diet')
    assert not [r for r in rows if r in('Invite a client','People & features','Support inbox','Activity log')],'coach tools hidden from clients'
    g.click('[data-row=prefs]');p.wait(500);g.select_option('#theme','light');eq(g.locator('#dialog [data-go]').count(),0,'appearance holds only appearance');g.click('#close');p.wait(500);eq(value(g,'prefs'),'Light','value follows the change')
    g.click('.st-who');p.wait(400);g.fill('#first-name','Robin');g.keyboard.press('Escape');g.evaluate("FitcoShell.go('more')");p.wait(700);assert 'Robin' in g.inner_text('.st-who'),'name';eq(p.err,[],'page errors')
@test('UX-08 every settings row opens something, and Back returns to the list','fail','pass')
def _(b):
    f,p,g=settled(b,admin=True);skip=('Sign out','Leave The Fit Company','Install the app','Check for updates','Check food and progress','Check workouts','Activity log','Support inbox','The Fit Company website');rows=[r for r in seen(g) if r not in skip];assert 'People & features' in rows,rows
    for name in rows:
        g.evaluate("FitcoShell.go('more')");p.wait(500);g.locator('.st-row',has=g.locator(f'.st-name:text-is("{name}")')).first.click();p.wait(1300)
        now=g.evaluate("({pop:document.querySelector('#dialog').open||!!document.querySelector('.fx-card'),list:!!document.querySelector('#page .st-group')&&!document.querySelector('#page').hidden})");assert now['pop'] or not now['list'],name+' did nothing'
        for _ in range(3):
            if g.evaluate("!!document.querySelector('.fx-card')"):g.locator('.fx-x').first.click();p.wait(400)
        if g.evaluate("document.querySelector('#dialog').open"):g.keyboard.press('Escape');p.wait(500);assert g.locator('#page .st-group').first.is_visible(),'back from '+name
    eq(p.err,[],'page errors')
@test('UX-08 settings search understands everyday words, and waiting changes show','fail','pass')
def _(b):
    f,p,g=settled(b)
    for word,want in dict(macros='Daily targets',dark='Appearance',missed='Workout history',push='Reminders',library='Program and exercises',share='Google Sheet',bug='Report a problem').items():
        g.fill('#search',word);p.wait(120);assert want in seen(g),(word,seen(g))
    g.fill('#search','zzzz');p.wait(120);assert g.is_visible('.st-none') and not seen(g);g.fill('#search','');p.wait(120);assert 'Refresh access' not in seen(g) and 'Training days' in seen(g)
    p.c.set_offline(True);p.fj("CT.upsertdaily(todayStr(),{weight:'184'})");p.wait(500);g.evaluate("FitcoShell.go('more')");p.wait(700);assert 'waiting' in value(g,'sync'),value(g,'sync');p.c.set_offline(False);p.wait(2500);p.fj("syncNow('retry')");p.wait(2500);g.evaluate("FitcoShell.go('more')");p.wait(700);eq(value(g,'sync'),'Up to date')
    f.fail=lambda q,u,path:'abort' if q.method!='GET' and 'sheets.' in u.netloc else None;p.fj("CT.upsertdaily(todayStr(),{weight:'183'})");p.wait(600);g.evaluate("FitcoShell.go('more')");p.wait(500);assert re.fullmatch(r'\d+ waiting',value(g,'sync')),'online with Google down: '+value(g,'sync');eq(p.err,[],'page errors')
@test('UX-08 help directions match the settings list','fail','pass')
def _(b):
    f,p,g=settled(b);g.evaluate("FitcoShell.go('wiki')");p.wait(900);assert 'false' not in g.evaluate("[...document.querySelectorAll('#wiki-results p')].map(e=>e.textContent)"),'a switched-off feature leaves no word behind';g.fill('#wiki-search','more');p.wait(300);said=' '.join(t for t in g.evaluate("[...document.querySelectorAll('#wiki-results p')].map(e=>e.textContent)") if not re.match(r'\d+\.\d+\.\d+ •',t));assert 'More →' in said and not re.search('Account settings|My plan|App settings|My profile',said),re.search('.{40}(Account settings|My plan|App settings|My profile).{20}',said);p.c.close()
@test('UX-08 settings fits small and large screens with readable targets','fail','pass')
def _(b):
    for w in(320,412,1440):
        f,p,g=settled(b,admin=True,w=w,h=900);eq(g.evaluate("()=>[Math.max(0,document.documentElement.scrollWidth-innerWidth),[...document.querySelectorAll('.st-row,.st-who')].filter(e=>e.checkVisibility()&&(e.scrollWidth>e.clientWidth+1||e.clientHeight<48)).map(e=>e.textContent)]"),[0,[]],f'{w} px')
        eq(g.evaluate("[...document.querySelectorAll('.st-name')].filter(e=>getComputedStyle(e).textAlign!=='left').length"),0,'labels line up');p.c.close()

# ---- 2.92.0: what broke, and fewer steps every day ----
class Coach(Fake):
    """An admin with two people and one open report."""
    admin=True
    def handle(s,route):
        q=route.request;u=U.urlsplit(q.url);now=int((time.time()+86400*SHIFT)*1000);mod={k:True for k in('combined','nutrition','weight','photos','workouts')}
        who=lambda e,n,a:{'email':e,'name':n,'admin':a,'last':now-6e5,'apps':{},'flags':mod,'revision':1,'versions':{},'sheet':''}
        give={'/admin/users':{'users':[who(s.email,'Coach',True),who('sam@example.com','Sam',False),who('riley@example.com','Riley',False)]},
              '/admin/support':{'unresolved':1,'reports':[{'id':'r1','t':now-36e5,'note':'My protein shows 0.','email':'sam@example.com','status':'open','ua':'Phone','app':'tracker','version':'2'}]}}.get(u.path)
        if u.netloc.startswith('fitco-push.') and q.method=='POST' and give:return route.fulfill(status=200,headers={'Access-Control-Allow-Origin':'*','content-type':'application/json'},body=json.dumps({'ok':True,**give}))
        return super().handle(route)
def daily(b,flags=None,admin=False,cls=Fake,**k):
    f=cls(flags=dict(flags or STILL));f.admin=admin;p=Eater(b,f,**k);p.setup('ul');p.fsetup();g=p.pg;g.evaluate("FitcoShell.setSchedule([0,1,2,3,4,5,6])");p.wait(700);g.evaluate("FitcoShell.go('today')");p.wait(900);return f,p,g
def back(p):p.pg.evaluate("history.back()");p.wait(600)
route=lambda g:g.evaluate("document.documentElement.dataset.view")
def enter(p,n):p.js("(()=>{let n=%d;for(const e of dayExercises()){const x=dd()[e.id]={};for(let i=0;i<setsFor(e)&&n>0;i++,n--)x['m'+i]={w:'100',r:'9'}}saveDraft();renderList();updateCount()})()"%n);p.wait(200)
def weighed(p,rows):
    """rows: days ago to weight."""
    for d,w in rows:p.fj("CT.upsertdaily(addDays(todayStr(),%d),{weight:%s})"%(-d,w))
@test('UX-10 the phone\'s Back closes an open note and nothing else','fail','pass')
def _(b):
    f,p,g=daily(b,admin=True);g.mouse.click(200,300);p.wait(300)
    for what in('invite','report','install','leave'):
        g.evaluate("FitcoShell.go('more')");p.wait(500);g.mouse.click(5,300);g.evaluate(f"FitcoShell.go('{what}')");p.wait(700);eq(g.locator('#fx').count(),1,what+' opens');back(p)
        eq((g.locator('#fx').count(),route(g),g.evaluate("document.querySelector('#dialog').open")),(0,'more',False),what)
    eq(p.err,[],'page errors')
@test('UX-11 an open workout review never covers another screen, and the sets stay','fail','pass')
def _(b):
    f,p,g=daily(b);g.evaluate("FitcoShell.go('workout')");p.wait(700);enter(p,5);p.js("reviewFinish()");p.wait(300);eq(fit(g).locator('#ovl').is_visible(),True)
    g.evaluate("FitcoShell.go('today')");p.wait(600);g.evaluate("FitcoShell.go('history')");p.wait(700);eq(fit(g).locator('#ovl').is_visible(),False,'History is not covered');g.evaluate("FitcoShell.go('workout')");p.wait(600);eq(p.js("collect().sets.length"),5,'sets kept');eq(p.err,[],'page errors')
@test('UX-12 an error about one screen does not follow you to the next, and goes once it is fixed','fail','pass')
def _(b):
    f,p,g=daily(b);shows=lambda:food(g).locator('#banner').is_visible();bad=lambda:(g.evaluate("FitcoShell.go('cut')"),p.wait(600),food(g).locator('[data-act=saveWeigh]').click(),p.wait(300),eq(shows(),True,'the error shows'))
    bad();g.evaluate("FitcoShell.go('food')");p.wait(600);eq(shows(),False,'gone on Food')
    bad();food(g).fill('#wWeight','181');p.wait(200);eq(shows(),False,'gone once a weight is typed')
    p.fj("showBanner('Sync paused.',()=>0)");g.evaluate("FitcoShell.go('food')");p.wait(600);eq(shows(),True,'a sync problem stays');eq(p.err,[],'page errors')
@test('UX-13 Progress gives one verdict, from the same dates, and asks for a weigh-in when there is none','fail','pass')
def _(b):
    f,p,g=daily(b,flags={**STILL,'smartTargets':True});day=lambda n:p.fj("addDays(todayStr(),%d)"%n)
    p.fj("(()=>{for(const r of Object.values(T('Phases')))delete T('Phases')[r.id];putRec('Phases',{id:'p0',startDate:addDays(todayStr(),-60),phase:'cut'});CT.updatesettings({photo_anchor_date:addDays(todayStr(),-10),smart_done:''});for(let d=0;d<30;d++)for(const meal of ['breakfast','lunch'])CT.addentry({day:addDays(todayStr(),-d),meal,grams:100,food:{id:'x',name:'X',p100:10,c100:10,f100:1}})})()")   # two meals a day, or the card asks for more days
    # losing fast until ten days ago, then right on pace
    weighed(p,[(d,190-(24-d)*.3 if d>10 else 185.8-(10-d)*.1) for d in range(24,-1,-1)]);g.evaluate("FitcoShell.go('cut')");p.wait(900);cards=lambda:[c for c in('smart','pace') if food(g).locator(f'[data-card={c}]').count()]
    eq(cards(),['smart'],'one card');t=food(g).locator('[data-card=smart]').inner_text();assert p.fj("shortDate(todayStr())") in t,t;assert 'lost this week' not in food(g).locator('[data-card=avg]').inner_text()
    p.fj("(CT.updatesettings({smart_done:lastCheckin(todayStr())}),render())");p.wait(300);eq(cards(),['pace'],'after an answer, only the pace');assert 'consider' not in food(g).locator('[data-card=pace]').inner_text(),'no second advice'
    p.fj("(()=>{CT.updatesettings({smart_done:''});for(let d=0;d<12;d++)CT.deletedaily(addDays(todayStr(),-d));render()})()");p.wait(300);eq(cards(),['smart'])
    eq(food(g).locator('[data-act=smartApply]').count(),0,'nothing to apply without a recent weigh-in');assert 'Weigh in this week' in food(g).locator('[data-card=smart]').inner_text();eq(p.err,[],'page errors')
@test('UX-14 a workout under way keeps its place, and a finished one opens at the top','fail','pass')
def _(b):
    f,p,g=daily(b);g.evaluate("FitcoShell.go('workout')");p.wait(700);enter(p,6)
    # A real scroll gesture. Chrome puts a scripted scroll back by itself, which hides the bug.
    for via in('food','today','history'):
        p.js("scrollTo(0,0)");p.wait(200);g.mouse.move(200,400);g.mouse.wheel(0,1400);p.wait(400);at=p.js("scrollY");assert at>900,at
        g.evaluate("k=>FitcoShell.go(k)",via);p.wait(700);g.evaluate("FitcoShell.go('workout')");p.wait(900);assert abs(p.js("scrollY")-at)<50,(via,at,p.js("scrollY"))
    p.js("save()");p.wait(900);g.evaluate("FitcoShell.go('today')");p.wait(600);g.evaluate("FitcoShell.go('workout')");p.wait(700);eq(p.js("scrollY"),0);eq(p.err,[],'page errors')
@test('UX-15 the finished invitation scrolls into view, with Send invite on a short phone','fail','pass')
def _(b):
    f,p,g=daily(b,admin=True);g.set_viewport_size({'width':390,'height':640});g.evaluate("FitcoShell.go('invite')");p.wait(500);g.fill('#fx-in','Sam');g.fill('#fx-ie','sam@example.com');g.on('dialog',lambda d:d.accept());g.locator('#fx-go').click();g.wait_for_selector('#fx-share');p.wait(500)
    r=g.evaluate("(r=>[r.top,r.bottom])(document.querySelector('#fx-share').getBoundingClientRect())");assert 0<=r[0] and r[1]<=640,r;eq(g.evaluate("document.activeElement.id"),'fx-out');eq(p.err,[],'page errors')
@test('UX-16 with an expired sign-in, one tap on Today signs in and uploads','fail','pass')
def _(b):
    f,p,g=daily(b,flags={**STILL,'smartReminders':True});g.evaluate("localStorage.setItem('fitco_auth_token',JSON.stringify({t:'old',exp:Date.now()-864e5}))");p.fj("CT.upsertdaily(todayStr(),{weight:181})");p.reload();p.wait(1200)
    card=g.locator('#page .box:has-text("Changes are waiting")');eq(card.locator('button.primary').inner_text(),'Sign in to upload');card.locator('button.primary').click();p.wait(4000);eq(card.count(),0,'the card is gone');eq([r[1] for r in f.tabs['CT_Daily'][1:] if r and r[0]],['181'],'uploaded')
@test('UX-17 a finished workout shows every record, what comes next, and the way back','fail','pass')
def _(b):
    f,p,g=daily(b,flags={**STILL,'prCheers':True});[lift(p,d,100) for d in(9,7,5,4)];g.evaluate("FitcoShell.go('workout')");p.wait(600);p.js("(()=>{fitDates.open();view=state.dayIdx;dayExercises().forEach(e=>{const x=dd()[e.id]={};for(let i=0;i<setsFor(e);i++)x['m'+i]={w:'120',r:String(e.hi)}});return save()})()");p.wait(1500)
    box=fit(g).locator('#finished-today');n=p.js("PG[(state.dayIdx+PG.length-1)%PG.length].ex.length");eq(box.locator('.won li').count(),n,'one line per record');t=box.inner_text();assert 'Next workout' in t and p.js("PG[state.dayIdx].name") in t and 'Tomorrow' in t,t
    assert all(fit(g).evaluate("[...document.querySelectorAll('#finished-today .won li')].map(e=>e.scrollWidth<=e.clientWidth)"));box.locator('text=Back to Today').click();p.wait(700);eq(route(g),'today');eq(p.err,[],'page errors')
@test('UX-18 finishing asks the check-in first and ends with Save workout','fail','pass')
def _(b):
    f,p,g=daily(b,flags={**STILL,'adaptiveTraining':True});p.js("putSettings({...settings,vp:{...settings.vp,adaptive:true}})");g.set_viewport_size({'width':390,'height':740});g.evaluate("FitcoShell.go('workout')");p.wait(600);fill_sets(p);q=fit(g).locator('#ovl [data-group-ask]').first;b1=q.bounding_box();assert b1 and b1['y']+b1['height']<740,b1
    eq(fit(g).locator('#ovl .fx-sets').get_attribute('open'),None,'sets are folded');btn=fit(g).locator('#m-act [data-act=fxfinish]');eq(btn.inner_text(),'Save workout');btn.click();p.wait(900);eq(p.js("mySessions().length"),1);eq(p.err,[],'page errors')
@test('UX-19 weighing in from Today takes one tap and stays on Today','fail','pass')
def _(b):
    f,p,g=daily(b);w=lambda:p.fj("T('Daily')[todayStr()]?.weight??null");go=lambda:(g.evaluate("FitcoShell.go('weigh')"),p.wait(500))
    p.fj("CT.deletedaily(todayStr())");go();eq((route(g),g.evaluate("document.activeElement.id")),('today','w-lb'));g.click('#weigh-here button');p.wait(300);assert 'weight' in g.inner_text('#w-msg');g.keyboard.type('5');g.click('#weigh-here button');p.wait(400);assert 'looks off' in g.inner_text('#w-msg');eq(w(),None,'a wrong number is not saved')
    g.fill('#w-lb','181');g.focus('#weigh-here button');g.keyboard.press('Space');p.wait(900);eq(float(w()),181.0,'saved from the keyboard');go();g.fill('#w-lb','181.4');g.keyboard.press('Enter');p.wait(900);eq((route(g),g.evaluate("document.querySelector('#dialog').open"),float(w())),('today',False,181.4));go();eq(g.input_value('#w-lb'),'181.4','today can be corrected');yes=p.fj('addDays(todayStr(),-1)');g.fill('#w-day',yes);g.fill('#w-lb','182');g.keyboard.press('Enter');p.wait(800);eq((float(p.fj(f"T('Daily')['{yes}'].weight")),float(w())),(182.0,181.4),'an earlier day is saved to that day');go()
    g.click('[data-go=weighFull]');p.wait(900);eq(route(g),'weigh');eq(food(g).locator('[data-draft="w.waist"]').is_visible(),True);p.wait(1500);assert [r for r in f.tabs['CT_Daily'][1:] if r and r[1]=='181.4'],'uploaded';eq(p.err,[],'page errors')
@test('UX-20 History opens on the latest workout, ready to fix','fail','pass')
def _(b):
    f,p,g=daily(b);[lift(p,d) for d in(12,10,9,7,5,4,2)];history(p);h=fit(g).locator('#hist details').first;top=h.bounding_box()['y'];assert top<620,top;eq(fit(g).locator('#hist details').count(),5);h.locator('summary').click();p.wait(300);eq(h.locator('[data-past^=edit]').is_visible(),True)
    fit(g).locator('#hist-more').click();p.wait(300);eq(fit(g).locator('#hist details').count(),7);eq(p.err,[],'page errors')
@test('UX-21 Log food is ready to type, with repeats below','fail','pass')
def _(b):
    f,p,g=daily(b);p.fj("CT.createcustomfood({name:'Oats',p100:13,c100:68,f100:7,serving:50})");g.evaluate("FitcoShell.go('logFood')");p.wait(1200);w=food(g);eq(w.evaluate("document.activeElement.id"),'q');y=lambda q:w.locator(q).first.bounding_box()['y']
    eq(w.locator('.sheet-body input,.sheet-body select').first.get_attribute('id'),'q','first under the title');assert y('#q')<y('.meal-shortcuts,#results');g.keyboard.type('Oa');p.wait(500);assert w.locator('.sheet :text("Oats")').first.is_visible();w.select_option('#addMeal','snack');p.wait(200);assert w.locator('.sheet').first.get_attribute('aria-label').startswith('Add to Snack');eq(p.err,[],'page errors')
@test('UX-22 a food starts with the amount you had last time','fail','pass')
def _(b):
    f,p,g=daily(b);p.fj("(()=>{const r=CT.createcustomfood({name:'Chicken',p100:31,c100:0,f100:4,serving:100}),food=r.food||r;for(const [d,m,grams,unit] of [[3,'lunch',150,'g'],[1,'supper',187,'g']])CT.addentry({day:addDays(todayStr(),-d),meal:m,grams,unit,food})})()")
    g.evaluate("FitcoShell.go('logFood')");p.wait(1000);food(g).locator('.sheet .res:has-text("Chicken")').first.click();p.wait(500);eq((food(g).input_value('#qty'),food(g).input_value('#unit')),('187','g'));food(g).locator('#go').click();p.wait(600);eq(p.fj("entriesFor(todayStr()).map(e=>+e.grams)"),[187]);eq(p.err,[],'page errors')
@test('UX-23 a check mark fills in last time\'s reps for that set, or the low end once the weight goes up','fail','pass')
def _(b):
    f,p,g=daily(b,flags={**STILL});p.js("(setTools={...setTools,checks:1},ls.set('tfc-set-tools',setTools))");lift(p,9,100,'hi-1-i');[lift(p,d,100) for d in(8,6,5)];g.evaluate("FitcoShell.go('workout')");p.wait(700);eq(p.js("view"),0)
    e=p.js("(e=>({id:e.id,lo:e.lo,hi:e.hi,w:targetW(e,0)}))(PG[0].ex[0])");eq(e['w'],100,'same weight again');reps=lambda i:fit(g).locator(f'input[data-ex="{e["id"]}"][data-k=m][data-i="{i}"][data-f=r]')
    eq([reps(i).get_attribute('placeholder') for i in(0,1)],[str(e['hi']-1),str(e['hi']-2)]);fit(g).locator(f'[data-done="{e["id"]}"][data-slot="1"]').click();p.wait(400);eq(p.js(f"dd()['{e['id']}'].m1.r"),str(e['hi']-2))
    p.js(f"(state.targets['{e['id']}'].w=state.targets['{e['id']}'].w.map(x=>x+5),renderList())");p.wait(200);eq(reps(0).get_attribute('placeholder'),str(e['lo']),'heavier than last time');eq(p.err,[],'page errors')
@test('UX-24 Today shows a workout under way and continues it','fail','pass')
def _(b):
    f,p,g=daily(b);g.evaluate("FitcoShell.go('workout')");p.wait(600);enter(p,5);n=p.js("PG[view].ex.reduce((a,e)=>a+setsFor(e)+e.drops,0)");g.evaluate("FitcoShell.go('today')");p.wait(900);t=f'Continue workout · 5 of {n} sets'
    assert t in g.inner_text('#day-plan'),g.inner_text('#day-plan');eq(g.locator('#training button').first.inner_text(),t);g.locator('#training button').first.click();p.wait(700);eq((route(g),p.js("collect().sets.length")),('workout',5));eq(p.err,[],'page errors')
@test('UX-25 a report can be answered by email and opens that person','fail','pass')
def _(b):
    f,p,g=daily(b,flags={**STILL,'supportInbox':True},cls=Coach,admin=True);g.evaluate("FitcoShell.go('support')");p.wait(900);g.locator('.support-list summary').first.click();p.wait(200);assert g.get_attribute('.support-list a[href^=mailto]','href').startswith('mailto:sam@example.com?subject=')
    g.click('[data-their-page]');p.wait(900);eq([x for x in g.locator('.pp-person').evaluate_all("l=>l.filter(e=>!e.hidden).map(e=>e.innerText)") if 'sam@example.com' in x]!=[],True);eq(p.err,[],'page errors')
@test('UX-26 Back from a person\'s page returns to the list, then to settings','fail','pass')
def _(b):
    f,p,g=daily(b,flags={**STILL},cls=Coach,admin=True);g.locator('nav button',has_text='More').click();p.wait(700);g.locator('.st-row',has_text='People & features').click();p.wait(900);g.locator('[data-open="1"]').click();p.wait(400);eq(g.locator('.pp-list').is_visible(),False)
    back(p);eq((g.locator('.pp-list').is_visible(),g.evaluate("document.activeElement.dataset.open")),(True,'1'),'the list');back(p);p.wait(400);eq((g.evaluate("document.querySelector('#dialog').open"),route(g)),(False,'more'),'then settings');eq(p.err,[],'page errors')
@test('UX-27 a change that uploads normally never shows the waiting card','fail','pass')
def _(b):
    f,p,g=daily(b,flags={**STILL,'smartReminders':True});card=g.locator('#page .box:has-text("Changes are waiting")');g.evaluate("FitcoShell.go('weigh')");p.wait(400);g.fill('#w-lb','180');g.keyboard.press('Enter');p.wait(250);eq(card.count(),0);p.wait(1500);eq(card.count(),0)

# ---- 3.0.0: one app ----
SHOWN="""()=>{const all=(d,ox,oy)=>{const out=[];for(const e of d.querySelectorAll('body *')){if(e.children.length&&![...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim()))continue;if(e.checkVisibility({visibilityProperty:true})&&!['SCRIPT','STYLE','OPTION'].includes(e.tagName))out.push([...e.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent).join(' ').trim())}for(const i of d.querySelectorAll('iframe'))if(i.checkVisibility())out.push(...all(i.contentDocument));return out};return all(document).filter(Boolean)}"""
FILLED="(()=>{const f=CT.createcustomfood({name:'Oats',p100:13,c100:68,f100:7,serving:50}),food=f.food||f;for(let d=20;d>=0;d--){const day=addDays(todayStr(),-d);CT.addentry({day,meal:'breakfast',grams:60+d,food});CT.upsertdaily(day,{weight:185-(20-d)*.1})}})()"
def used(b,**k):
    f,p,g=daily(b,**k);p.fj(FILLED);[lift(p,d) for d in(16,14,13,11,9,7,6,4,2)];g.evaluate("FitcoShell.go('today')");p.wait(900);return f,p,g
@test('UX-28 every settings row opens a screen with the same name','fail','pass')
def _(b):
    f,p,g=daily(b,admin=True,cls=Coach);g.locator('nav button',has_text='More').click();p.wait(700);rows=[r for r in seen(g) if r not in('Sign out','Check for updates','Check food and progress','Check workouts')];bad=[]
    for name in rows:
        row=g.locator('.st-row',has=g.locator(f'.st-name:text-is("{name}")'))
        if name=='The Fit Company website':
            eq(row.evaluate("e=>e.tagName"),'A');eq(row.get_attribute('href'),'https://fitco.jsho27.workers.dev');eq(row.get_attribute('target'),'_blank');eq(row.get_attribute('rel'),'noopener noreferrer')
            continue
        row.click();p.wait(900)
        title=g.evaluate("(document.querySelector('.fx-card h2')||(document.querySelector('#dialog').open?document.querySelector('#dialog :is(h1,h2)'):document.querySelector('#screen'))).textContent.trim()")
        if title!=name:bad.append((name,title))
        x=g.locator('.fx-x');x.click() if x.count() else g.click('#close') if g.evaluate("document.querySelector('#dialog').open") else None;p.wait(300);g.locator('nav button',has_text='More').click();p.wait(500)
    eq(bad,[]);assert len(rows)>15,rows;eq(p.err,[],'page errors')
@test('UX-29 dates are written one way on every screen','fail','pass')
def _(b):
    f,p,g=used(b);bad=[];pat=re.compile(r"\d{4}-\d{2}-\d{2}|\b\d{1,2}/\d{1,2}(/\d{2,4})?\b(?! *(days|food|sets|reps))|T\d{2}:\d{2}|, "+str(g.evaluate("new Date().getFullYear()"))+r"\b")
    for k in('today','food','workout','cut','insights','trends','reports','history','diet','program','fitAdmin','ctAdmin','notifications','sync'):
        g.evaluate(f"FitcoShell.go('{k}')");p.wait(900);bad+=[(k,t[:90]) for t in g.evaluate(SHOWN) if pat.search(t) and not re.fullmatch(r"\d+ ?/ ?\d+(\.\d+)?.*",t)]
    eq(bad,[]);eq(p.err,[],'page errors')
@test('UX-30 one title in one place, one side edge, and a tab is always lit','fail','pass')
def _(b):
    f,p,g=used(b);place=set();edges=set();p.fj("syncNow('x')");p.wait(3000)
    for k in('food','workout','cut','trends','more','history','diet','program','fitAdmin','ctAdmin','notifications'):
        g.evaluate(f"FitcoShell.go('{k}')");p.wait(900);place.add(tuple(g.evaluate("(e=>{const r=e.getBoundingClientRect(),c=getComputedStyle(e);return [Math.round(r.left),Math.round(r.top+r.height/2),c.fontSize,c.fontWeight]})(document.querySelector('#screen'))")))
        eq(g.locator('nav [aria-current=page]').count(),1,k+': one lit tab')
        for fr in g.frames:
            if fr!=g.main_frame and not fr.frame_element().is_visible():continue
            edges|={tuple(x) for x in fr.evaluate("[...document.querySelectorAll('.box,.card,.panel,.ex,.analytics section,.st-group>div')].filter(e=>e.checkVisibility()&&!e.parentElement.closest('.box,.card,.panel,.ex')).map(e=>e.getBoundingClientRect()).filter(r=>r.width).map(r=>[Math.round(r.left),Math.round(innerWidth-r.right)])")}
    eq(len(place),1,place);eq(edges,{(16,16)});g.locator('nav button',has_text='More').click();p.wait(500);g.locator('.st-row',has_text='Daily targets').click();p.wait(800);eq(g.inner_text('nav [aria-current=page]').strip(),'More');eq(p.err,[],'page errors')
@test('UX-31 every pop-up rests on the tabs, has an X, and the tabs still work','fail','pass')
def _(b):
    f,p,g=used(b);tabs=g.evaluate("document.querySelector('main').getBoundingClientRect().bottom");seen_=[]
    def edge(fr,q,what):
        r=fr.locator(q).bounding_box();seen_.append((what,round(r['x']),abs(r['y']+r['height']-tabs)<=3));assert fr.locator(q+' [aria-label=Close]').first.is_visible(),what
    g.evaluate("FitcoShell.go('weigh')");p.wait(500);r=g.locator('#dialog').bounding_box();seen_.append(('dialog',round(r['x']),abs(r['y']+r['height']-tabs)<=3));eq(g.locator('#close').is_visible(),True)
    x=g.locator('nav button',has_text='Food').bounding_box();g.mouse.click(x['x']+x['width']/2,x['y']+20);p.wait(900);eq((route(g),g.evaluate("document.querySelector('#dialog').open")),('food',False),'a tab works while a pop-up is open')
    p.fj("(openAdd('lunch'),1)");p.wait(500);edge(food(g),'.sheet','food');p.fj('(closeAllSheets(),1)');g.evaluate("FitcoShell.go('report')");p.wait(500);edge(g,'.fx-card','note');g.fill('#fx-note','It froze');g.locator('nav button',has_text='Workout').click();p.wait(900);eq((g.locator('#fx').count(),route(g)),(0,'workout'))
    g.evaluate("FitcoShell.go('report')");p.wait(400);eq(g.input_value('#fx-note'),'It froze','typed words are kept');g.locator('.fx-x').click();enter(p,3);p.js('reviewFinish()');p.wait(400);edge(fit(g),'#ovl .modal','workout');fit(g).locator('#m-x').click();p.wait(300);eq((fit(g).locator('#ovl').is_visible(),p.js('collect().sets.length')),(False,3))
    eq({x[1:] for x in seen_},{(0,True)},seen_);eq(p.err,[],'page errors')
@test('UX-32 one orange button on a screen, and removing things is never orange','fail','pass')
def _(b):
    f,p,g=used(b);ORANGE="[...document.querySelectorAll('button')].filter(e=>e.checkVisibility()&&/^(rgb\\(255, 160, 82\\))$/.test(getComputedStyle(e).backgroundColor)&&!e.closest('.disabled')).map(e=>e.textContent.trim())"
    many={}
    for k in('today','food','workout','cut','trends','reports','history','diet','program','notifications'):
        g.evaluate(f"FitcoShell.go('{k}')");p.wait(800);n=[x for fr in g.frames if fr==g.main_frame or fr.frame_element().is_visible() for x in fr.evaluate(ORANGE)]
        if len(n)>1:many[k]=n
    eq(many,{});g.evaluate("FitcoShell.go('leave')");p.wait(500);eq([x for x in g.evaluate(ORANGE) if 'Remove' in x],[]);eq(p.err,[],'page errors')
@test('UX-33 no builder words on any screen a client sees','fail','pass')
def _(b):
    f,p,g=used(b);pat=re.compile(r"\bmodules?\b|\bgrants?\b|valid reps|(?-i:\bHOLD\b)|browser quota|\bWiki\b|\bFitCo\b|\b1 drops\b|\boverrides?\b",re.I);bad=[]
    for k in('today','food','workout','cut','insights','trends','reports','history','diet','program','progression','fitAdmin','ctAdmin','notifications','more','sync','wiki','leave','report'):
        g.evaluate("document.querySelector('#fx')?.remove()");g.evaluate(f"FitcoShell.go('{k}')");p.wait(700)
        for fr in g.frames:fr.evaluate("document.querySelectorAll('details').forEach(d=>d.open=true)")
        p.wait(150);bad+=[(k,t[:100]) for t in g.evaluate(SHOWN) if pat.search(t)]
    eq(bad,[]);eq(p.err,[],'page errors')
@test('UX-34 the first set shows without scrolling on a short phone','fail','pass')
def _(b):
    f,p,g=daily(b);g.set_viewport_size({'width':390,'height':740});g.evaluate("FitcoShell.go('workout')");p.wait(900);fr=fit(g);low=fr.evaluate("Math.min(innerHeight,document.querySelector('#savebar').getBoundingClientRect().top)");r=fr.locator('#list .row').first.bounding_box();top=g.locator('iframe:visible').bounding_box()['y'];assert r['y']+r['height']<=top+low,(r,top,low)
    enter(p,3);eq(fr.evaluate("Math.round(parseFloat(document.querySelector('#h-bar i').style.width))>0"),True);assert re.match(r'Week 1 of \d',fr.inner_text('#h-line'));eq(p.err,[],'page errors')
@test('UX-35 each setting has one home: Food and Workout settings do not repeat it','fail','pass')
def _(b):
    f,p,g=daily(b,flags={**STILL,'adaptiveTraining':True});sect=lambda fr:[x.split('\n')[0] for x in fr.locator('summary:visible').all_inner_texts()]
    g.evaluate("FitcoShell.go('ctAdmin')");p.wait(800);a=sect(food(g));assert a and not {'Phase','Targets','Reminders','Help'}&set(a),a;eq(len(a),len(set(a)),a);eq(food(g).locator('text=Sign out').count(),0)
    g.evaluate("FitcoShell.go('fitAdmin')");p.wait(800);c=sect(fit(g));assert 'Progression' not in c and 'Your data' not in c and 'Programs' in c,c;g.evaluate("FitcoShell.go('progression')");p.wait(800);d=sect(fit(g));assert d[0]=='Progression' and 'Programs' not in d,d
    g.evaluate("FitcoShell.go('today')");p.wait(300);g.evaluate("FitcoShell.go('fitAdmin')");p.wait(700);eq(sect(fit(g)),c,'back to all of it');eq(p.err,[],'page errors')
@test('UX-36 a question is asked in the app: Cancel, Back and Escape mean no','fail','pass')
def _(b):
    f,p,g=daily(b);p.pg.evaluate("window.__hands=1");out=lambda:g.evaluate("!!localStorage.getItem('fitco_auth_token')")
    for no in('cancel','back','escape'):
        g.evaluate("FitcoShell.go('more')");p.wait(400);g.locator('[data-go=logout]').click();p.wait(400);eq(g.locator('.fx-ask').count(),1);g.locator('.fx-ask button:not([value=yes])').click() if no=='cancel' else back(p) if no=='back' else g.keyboard.press('Escape');p.wait(400);eq((g.locator('.fx-ask').count(),out(),route(g)),(0,True,'more'),no)
    g.locator('[data-go=logout]').click();p.wait(400);g.locator('.fx-ask [value=yes]').click();p.wait(1200);eq(out(),False,'signed out');eq((g.locator('#screen').is_visible(),g.locator('#page h1').is_visible()),(False,True),'the sign-in screen has its own title');eq(p.err,[],'page errors')
@test('UX-37 a client with no switches set gets all of 3.0, and an empty account reads kindly','fail','pass')
def _(b):
    f=Fake();p=Eater(b,f);p.setup('ul');p.fsetup();g=p.pg;eq([k for k in('groupCheckin','finishing','workoutBar') if not g.evaluate(f"FitcoFlags.on('{k}')")],[]);g.evaluate("FitcoShell.go('more')");p.wait(700);eq(g.locator('.st-row').count()>10,True)
    history(p);eq(fit(g).locator('#v-history .panel:visible').count(),1);assert 'Finish your first one' in fit(g).inner_text('#hist');p.fj("CT.deletedaily(todayStr())");g.evaluate("FitcoShell.go('trends')");p.wait(900);assert 'Nothing here yet' in g.inner_text('#page'),g.inner_text('#page')[:200];eq(p.err,[],'page errors')
@test('UX-38 every kind of day shows short pills on one row, with the detail in a line below','fail','pass')
def _(b):
    f,p,g=daily(b);names={'cut':'Cut','minicut':'Mini cut','maintenance':'Maintenance','bulk':None}
    for width in(412,320):
        g.set_viewport_size({'width':width,'height':915})
        for phase in names:
            for special in(False,True):
                for train in(True,False):
                    p.fj("(()=>{for(const r of Object.values(T('Phases')))delete T('Phases')[r.id];putRec('Phases',{id:'p0',startDate:addDays(todayStr(),-9),phase:'%s',kcal:'1735',proteinMin:'170',carbs:'140',fat:'55'});CT.updatesettings({maintenance_days:%s?todayStr():'',maintenance_kcal:'2200',training_days:%s?String(dow(todayStr())):String((dow(todayStr())+1)%%7)})})()"%(phase,str(special).lower(),str(train).lower()))
                    g.evaluate("FitcoShell.go('today')");p.wait(150);g.evaluate("FitcoShell.go('food')");p.wait(250);p.fj('render()');w=food(g);pills=w.evaluate("[...document.querySelectorAll('.day-pills .badge')].map(e=>{const r=e.getBoundingClientRect();return [e.textContent.trim(),Math.round(r.top),Math.round(r.height),Math.round(r.right)]})");t=[x[0] for x in pills];why=(width,phase,special,train,pills)
                    assert all(len(x)<=17 for x in t) and all(x[2]<=34 and x[3]<=width-16 for x in pills),why;assert t[-1]==('Training day' if train else 'Rest day'),why;eq('Maintenance day' in t,special and phase!='maintenance',why)
                    if width==412:eq(len({x[1] for x in pills}),1,why)
                    eq(w.locator('.day-note').count(),int(special and phase!='maintenance'),why)
    eq(p.err,[],'page errors')

# ---- 3.0.1: clean-up ----
@test('UX-39 the long workout timer and two versions of a workout are asked about in the app','fail','pass')
def _(b):
    f,p,g=daily(b,flags={**STILL,'workoutClock':True,'workoutClockAuto':False});x=fit(g);popups=[];g.on('dialog',lambda d:popups.append(d.message));q=x.locator('dialog.fx-ask');saved=lambda:p.js('mySessions().length');clock=lambda:p.js('clockRead(clockBook(),clockScope())')
    g.evaluate("FitcoShell.go('workout')");p.wait(700);x.locator('#fx-clock').click();p.wait(300);p.js("(()=>{window.__hands=1;const s=clockScope(),r=clockRead(clockBook(),s);clockWrite(clockBook(),s,{...r,run:{...r.run,at:r.run.at-5*36e5}})})()");enter(p,99)
    p.js("(save(),1)");p.wait(500);assert 'at least four hours' in q.inner_text(),q.inner_text();q.get_by_text('Cancel').click();p.wait(700);eq(saved(),0,'no means not saved');assert 'Timer still running' in x.inner_text('#s-msg')
    p.js("(save(),1)");p.wait(500);q.locator('[value=yes]').click();p.wait(1500);eq(saved(),1);took=list(clock()['saved'].values());assert len(took)==1 and took[0]>=5*36e5,took;eq(clock()['run'],None)
    p.js("(conflict=true,FitnessBridge.sync(),1)");p.wait(500);eq(q.locator('button').all_inner_texts(),['Keep my Google Sheet','Upload from this phone','Cancel']);q.get_by_text('Cancel').click();p.wait(400);eq(p.js('conflict'),True,'still paused')
    p.js("(FitnessBridge.sync(),1)");p.wait(500);q.get_by_text('Keep my Google Sheet').click();p.wait(1500);eq(p.js("[conflict,queue.length,!!localStorage.getItem('tfc-legacy-archive')]"),[False,0,True]);eq(popups,[],'browser pop-ups');eq(p.err,[],'page errors')
@test('UX-39 a long timer on a workout that was resumed is asked about too','fail','pass')
def _(b):
    f,p,g=daily(b,flags={**STILL,'workoutClock':True,'workoutClockAuto':False});x=fit(g);q=x.locator('dialog.fx-ask');p.js("(window.__hands=1)");clock=lambda:p.js('clockRead(clockBook(),clockScope())');hit=lambda:p.js("(document.querySelector('[data-clock-session]:not([data-clock-cancel])').click(),1)")
    g.evaluate("FitcoShell.go('workout')");p.wait(700);x.locator('#fx-clock').click();p.wait(300);enter(p,99);p.js("(save(),1)");p.wait(1800);sid=p.js("mySessions()[0].id");was=clock()['saved'][sid];hit();p.wait(500);eq(clock()['run']['target'],'session:'+sid)
    p.js("(()=>{const s=clockScope(),r=clockRead(clockBook(),s);clockWrite(clockBook(),s,{...r,run:{...r.run,at:r.run.at-5*36e5}})})()");hit();p.wait(500);assert 'at least four hours' in q.inner_text(),q.inner_text();q.get_by_text('Cancel').click();p.wait(500);c=clock();eq((bool(c['run']),c['saved'][sid]),(True,was),'no keeps the timer and saves nothing')
    hit();p.wait(500);q.locator('[value=yes]').click();p.wait(800);c=clock();eq(c['run'],None);assert c['saved'][sid]>=was+5*36e5,c;eq(p.err,[],'page errors')
@test('UX-40 Welcome messages can be changed in Appearance, and Today uses them','fail','pass')
def _(b):
    for enabled in (True,False):
        f,p,g=daily(b,flags={**STILL,'trainingWelcomeV2':enabled});g.evaluate("FitcoShell.go('prefs')");p.wait(700);d=g.locator('#content details',has_text='Welcome messages');d.locator('summary').click();eq(d.locator('[data-welcome]').count(),5)
        for i in range(5):d.locator(f'[data-welcome="{i}"]').fill('Let us go')
        if enabled:
            eq(d.locator('[data-five]').count(),5)
            for i in range(5):d.locator(f'[data-five="{i}"]').fill('Time to lift')
            d.locator('[data-five="4"]').press('Tab')
        else:
            d.locator('#trainingWelcome').fill('Time to lift');d.locator('#trainingWelcome').press('Tab')
            for i in range(2):d.locator(f'[data-work-line="{i}"]').fill('Time to lift')
            d.locator('[data-work-line="1"]').press('Tab')
        p.wait(500);g.click('#close');g.evaluate("FitcoShell.go('food')");p.wait(300);g.evaluate("FitcoShell.go('today')");p.wait(800);said=g.inner_text('#page h1');assert 'Time to lift' in said,said;eq(p.err,[],'page errors')
@test('ADM-01 an invitation always opens the one app, whatever the person may use','fail','pass')
def _(b):
    f,p,g=daily(b,admin=True);g.evaluate("FitcoShell.go('invite')");p.wait(500);eq(g.locator('[data-grant]').count(),4);g.fill('#fx-in','Sam');g.fill('#fx-ie','sam@example.com');g.locator('[data-grant=workouts]').check();g.locator('#fx-go').click();g.wait_for_selector('#fx-share');sent=[c for c in f.calls if c[0]=='/admin/invite'][-1][1]['flags']
    eq(sent,{'nutrition':False,'weight':False,'photos':False,'workouts':True,'combined':True});assert 'tfc-app' not in g.inner_text('#fx-out')
    f2=Fake(flags={'combined':False,'nutrition':False,'weight':False,'photos':False,'workouts':True});q=Phone(b,f2);q.setup('ul');q.show();assert q.pg.locator('nav button',has_text='Workout').is_visible(),'workouts open without the old switch';eq(q.pg.locator('a[href*=tfc-app]').count(),0);eq(q.err,[],'page errors')
@test('ADM-02 the coach can see which version a person has','fail','pass')
def _(b):
    f,p,g=daily(b);eq(f.version,g.evaluate("APP_VERSION").rsplit('.',1)[0],'the server keeps only a plain number');assert re.fullmatch(r'\d{1,3}\.\d{1,3}\.\d{1,3}',f.version),f.version;g.evaluate("FitcoShell.go('more')");p.wait(700);assert f.version in g.inner_text('#page') and f.version+'.' not in g.inner_text('#page'),'and so does Settings'

# ---- 3.0.2: finishing touches ----
tops=lambda l:[round(x.bounding_box()['y']) for x in l.all() if x.is_visible()]
sizes=lambda l:[(round(x.bounding_box()['width']),round(x.bounding_box()['height'])) for x in l.all() if x.is_visible()]
NEAT={**STILL,'workoutClock':True,'workoutClockAuto':False}
def shape(p,n):
    """A made-up photo: a plain shape on a plain background."""
    return p.fj("(()=>{const c=document.createElement('canvas'),x=c.getContext('2d');c.width=300;c.height=400;x.fillStyle='#28344a';x.fillRect(0,0,300,400);x.fillStyle='#c89678';x.fillRect(150-%d,60,%d,320);return c.toDataURL('image/jpeg')})()"%(n,2*n))
@test('UX-41 one button fills in the weights, and the next tap clears them','fail','pass')
def _(b):
    f,p,g=daily(b,flags=NEAT);[lift(p,d,100) for d in(9,7,5,4)];g.evaluate("FitcoShell.go('workout')");p.wait(700);x=fit(g);b1=x.locator('[data-fill-clear="0"]');sets=lambda:p.js("(e=>Array.from({length:setsFor(e)},(_,i)=>[dd()[e.id]?.['m'+i]?.w||'',dd()[e.id]?.['m'+i]?.r||'']))(dayExercises()[0])");full=[['105','']]*4
    eq(b1.inner_text(),'Fill weights');b1.dblclick();p.wait(300);eq((sets(),b1.inner_text()),(full,'Clear'),'a double tap fills once, and leaves the reps to you');p.wait(800);b1.click();p.wait(300);eq((sets(),b1.inner_text()),([['','']]*4,'Fill weights'))
    x.locator('article').first.get_by_text('Undo').click();p.wait(300);eq(sets(),full,'Undo');x.locator('input[data-f=w]').first.fill('95');x.locator('input[data-f=w]').first.press('Tab');p.wait(300);eq(b1.inner_text(),'Clear')
    p.wait(800);b1.click();p.wait(300);x.locator('input[data-f=w]').first.fill('95');x.locator('input[data-f=w]').first.press('Tab');p.wait(300);eq(b1.inner_text(),'Clear' if all(w for w,_ in sets()) else 'Fill weights');x.locator('[data-card-menu-toggle]').first.click();p.wait(300)
    m=x.locator('article').first.locator('.compact-ex-menu .btn');eq(m.all_inner_texts(),['Swap today','History']);eq(len(set(tops(m))),1,'the menu is one row');eq(len(set(sizes(m))),1,'evenly spread');eq(p.err,[],'page errors')
@test('UX-42 the workout timer sits next to Keep awake, and asks before it drops your time','fail','pass')
def _(b):
    f,p,g=daily(b,flags=NEAT);g.evaluate("FitcoShell.go('workout')");p.wait(700);x=fit(g);q=x.locator('dialog.fx-ask');bar=x.locator('#work-tools .btn');c=x.locator('#fx-clock');run=lambda:p.js('!!clockRead(clockBook(),clockScope()).run');p.pg.evaluate("window.__hands=1");p.js("(window.__hands=1)")
    for w in(412,340):g.set_viewport_size({'width':w,'height':915});p.wait(400);eq((len(set(tops(bar))),len({h for _,h in sizes(bar)}),bar.count()),(1,1,3),f'one even row at {w}')
    eq(x.locator('#workout-clock').is_visible(),False,'no second timer row');eq(c.inner_text(),'Start timer');c.click();p.wait(300);eq(c.inner_text(),'0:00');fit(g).wait_for_function("/^0:0[1-4]$/.test(document.querySelector('#fx-clock').innerText)",timeout=4000);eq(run(),True)
    c.click();p.wait(400);assert 'not saved' in q.inner_text(),q.inner_text();q.locator('button:not([value=yes])').first.click();p.wait(300);eq(run(),True,'no keeps it');c.click();p.wait(400);q.locator('[value=yes]').click();p.wait(400);eq((run(),c.inner_text()),(False,'Start timer'))
    c.click();p.wait(600);enter(p,99);p.js('(save(),1)');p.wait(1500);eq((run(),p.js("Object.keys(clockRead(clockBook(),clockScope()).saved).length")),(False,1),'finishing saves the time');eq(p.err,[],'page errors')
@test('CLOCK-T1 explicit set starts once, pause freezes, stop suppresses restart','fail','pass')
def _(b):
    for compact,checks in ((True,False),(False,False),(True,True),(False,True)):
        f,p,g=daily(b,flags={**STILL,'workoutClock':True,'workoutClockAuto':True,'finishing':compact})
        p.js("(setTools={...setTools,checks:%d},ls.set('tfc-set-tools',setTools))"%int(checks))
        g.evaluate("FitcoShell.go('workout')");p.wait(900);p.js('renderAll()');p.wait(400)
        x=fit(g);clock=lambda:p.js('clockRead(clockBook(),clockScope())');eq(clock()['run'],None,'mount is not a set')
        w=x.locator('#list input[data-f=w]').first;r=x.locator('#list input[data-f=r]').first
        w.fill('100');eq(clock()['run'],None,'weight entry not a set')
        if checks:
            r.fill('8');eq(clock()['run'],None,'check mode requires explicit check')
            x.locator('#list [data-done]').first.click()
        else:r.fill('8')
        p.wait(350);at=clock()['run']['at'];assert at
        for width in (412,390,340,320):
            g.set_viewport_size({'width':width,'height':915});p.wait(200)
            for selector in ('#fx-clock','#fx-clock-stop') if compact else ('#start-workout-clock','#cancel-workout-clock'):
                control=x.locator(selector);assert control.is_visible(),(width,compact,checks,selector)
                rect=control.bounding_box();assert rect and rect['width']>0 and rect['x']>=0 and rect['x']+rect['width']<=width+1,(width,selector,rect)
        g.set_viewport_size({'width':390,'height':915});p.wait(200)
        r.fill('9');eq(clock()['run']['at'],at,'second edit cannot restart')
        btn=x.locator('#fx-clock' if compact else '#start-workout-clock')
        p.wait(600);btn.click();p.wait(350);state=clock();eq(state['run'],None);paused=next(iter(state['paused'].values()));assert paused>0
        p.wait(700);eq(next(iter(clock()['paused'].values())),paused);btn.click();p.wait(300);eq(clock()['run']['base'],paused)
        p.js("(window.__hands=1)");x.locator('#fx-clock-stop' if compact else '#cancel-workout-clock').click()
        q=x.locator('dialog.fx-ask');q.locator('[value=yes]').click();p.wait(400)
        eq(clock()['run'],None);assert clock()['stopped']
        r.fill('10')
        if checks:x.locator('#list [data-done]').first.click()
        eq(clock()['run'],None,'explicit stop suppresses automatic restart')
        btn.click();p.wait(350);assert clock()['run'];eq(clock()['run']['base'],0);eq(p.err,[],'page errors')
        p.c.close()
@test('UX-43 how hard to push is said once, and the advice waits behind the target','fail','pass')
def _(b):
    f,p,g=daily(b,flags=NEAT);g.evaluate("FitcoShell.go('workout')");p.wait(700);x=fit(g);eq(x.locator('#h-push').inner_text(),'Stop 3 reps short this week');t=x.locator('.fx-guide.short').first;assert 'Stop' not in t.inner_text() and len(t.inner_text())<40,t.inner_text()
    eq(x.get_by_text('Stop 3 reps short').count(),1,'said once');t.click();p.wait(300);said=x.inner_text('.modal,.fx-card');assert 'Stop 3 reps short' in said,said[:200];p.js('closeModal()');assert t.bounding_box()['height']>=44;eq(p.err,[],'page errors')
@test('UX-44 reps left is one tap, and the answer is saved','fail','pass')
def _(b):
    f,p,g=daily(b,flags={**NEAT,'adaptiveTraining':True,'autonomousTraining':True});p.js("putSettings({...settings,vp:{...settings.vp,adaptive:true,auto:true}})");p.wait(700);g.evaluate("FitcoShell.go('workout')");p.wait(600);fill_sets(p);x=fit(g);row=x.locator('.left-taps').first.locator('button')
    eq(row.all_inner_texts(),['0','1','2','3','4+']);assert all(h>=44 for _,h in sizes(row));eq(x.locator('.fx-left select:visible').count(),0,'no drop-down');eq(x.locator('.left-taps').first.locator('[aria-pressed=true]').all_inner_texts(),['3'],'starts at this week’s number')
    row.nth(1).click();p.wait(200);eq(x.locator('.left-taps').first.locator('[aria-pressed=true]').all_inner_texts(),['1']);g0=x.locator('[data-group]').first;g0.locator('[data-group-ask=ready]').first.click();g0.locator('[data-group-ask=feel]').nth(1).click();x.locator('#m-act [data-act=cancel]').click();p.wait(200);p.js('reviewFinish()');p.wait(300);eq(x.locator('.left-taps').first.locator('[aria-pressed=true]').all_inner_texts(),['1'],'kept after going back')
    x.locator('#m-act [data-act=fxfinish]').click();p.wait(2500);eq(p.js("Object.values(sessions[0].answers)[0]"),[1,1,1,0],'saved with the workout');eq(p.err,[],'page errors')
@test('UX-45 a workout under way is one tap away on every screen','fail','pass')
def _(b):
    f,p,g=daily(b,flags=NEAT);bar=g.locator('#going');eq(bar.is_visible(),False,'nothing under way');g.evaluate("FitcoShell.go('workout')");p.wait(600);enter(p,5);p.js("(()=>{rest={end:Date.now()+95e3,total:15e4};tickRest()})()");eq(bar.is_visible(),False,'not on Workout itself')
    for to in('today','food','cut','more','trends'):
        g.evaluate(f"FitcoShell.go('{to}')");p.wait(1200);t=bar.inner_text();assert 'Upper A' in t and '5 of 24 sets' in t and 'Rest 1:' in t,(to,t);eq(bar.bounding_box()['height']>=44,True);assert bar.bounding_box()['y']+bar.bounding_box()['height']<=g.locator('nav').bounding_box()['y']+1,to
    p.js("(rest.end=Date.now()-1e3)");p.wait(1200);assert 'Rest done' in bar.inner_text();p.js("(rest=null,1)");p.wait(1200);assert 'Rest' not in bar.inner_text();bar.click();p.wait(900);eq((route(g),bar.is_visible()),('workout',False));p.js("(save(),1)");p.wait(1500)
    g.evaluate("FitcoShell.go('today')");p.wait(1300);eq(bar.is_visible(),False,'gone after saving');eq(p.err,[],'page errors')
@test('UX-46 Log food: search, then five ways in one row','fail','pass')
def _(b):
    f,p,g=daily(b);g.evaluate("FitcoShell.go('logFood')");p.wait(900);x=food(g);t=x.locator('.tile');eq([s.strip() for s in t.all_inner_texts()],['Scan','Photo','Gallery','Macros','New food']);w=x.locator('.sheet').first.inner_text();assert '📷' not in w,w[:200];eq(x.evaluate("document.activeElement.id"),'q','ready to type')
    for width in(412,320):g.set_viewport_size({'width':width,'height':800});p.wait(300);eq(len(set(tops(t))),1,width);assert min(h for _,h in sizes(t))>=44 and min(w for w,_ in sizes(t))>=44,sizes(t)
    g.set_viewport_size({'width':412,'height':915});x.locator('#addMeal').select_option('supper');p.wait(200);eq({y.get_attribute('data-meal') for y in x.locator('.tile input').all()},{'supper'},'photos go to the chosen meal');t.nth(3).click();p.wait(400);assert 'Quick macros · Supper' in x.locator('.sheet').last.inner_text()
    x.locator('#qm-p').fill('30') if x.locator('#qm-p').count() else x.locator('.sheet').last.locator('input[inputmode=decimal]').first.fill('30');p.fj('(closeAllSheets(),1)');p.wait(200);g.evaluate("FitcoShell.go('logFood')");p.wait(700);x.locator('.tile',has_text='New food').click();p.wait(400);eq(x.locator('.sheet').count(),2);eq(p.err,[],'page errors')
@test('UX-47 a reminder is shown once, on Today','fail','pass')
def _(b):
    f,p,g=daily(b,flags={**STILL,'reminders':True});g.evaluate("FitcoShell.go('today')");p.wait(700);assert 'Weigh in' in g.inner_text('#day-plan')
    for to in('food','cut'):g.evaluate(f"FitcoShell.go('{to}')");p.wait(700);eq(food(g).locator('.remind').count(),0,to)
    eq(p.err,[],'page errors')
@test('UX-48 Add waist asks for just that, and a waist can follow a weigh-in','fail','pass')
def _(b):
    f,p,g=daily(b);weighed(p,[(d,180-d*.2) for d in range(8)]);g.evaluate("FitcoShell.go('today')");g.evaluate("FitcoShell.go('cut')");p.wait(700);x=food(g);x.locator('.add-waist').click();p.wait(500);row=lambda n=0:p.fj("(r=>r&&[+r.weight,+r.waist||null])(T('Daily')[addDays(todayStr(),-%d)])"%n)
    eq((g.evaluate("document.activeElement.id"),g.input_value('#w-lb')),('w-in','180'),'the weight is already there');g.fill('#w-in','3');g.locator('#weigh-here button').click();p.wait(300);assert 'inches' in g.inner_text('#w-msg');g.fill('#w-in','34.5');g.locator('#weigh-here button').click();p.wait(900)
    eq((row(),route(g),g.locator('#dialog[open]').count()),([180,34.5],'cut',0));assert '34.5' in x.inner_text('.hero-grid');eq(x.locator('.add-waist').count(),0);g.evaluate("FitcoShell.go('today')");g.evaluate("FitcoShell.go('weigh')");p.wait(300);eq(g.locator('#w-in').count(),0,'a daily weigh-in stays short');g.click('#close')
    g.evaluate("FitcoShell.go('cut')");p.wait(500);box=x.locator('[data-draft="w.waist"]');x.locator('[data-draft="w.date"]').fill(p.fj("addDays(todayStr(),-2)"));box.fill('34.8');x.locator('[data-act=saveWeigh]').click();p.wait(700);eq(row(2),[179.6,34.8],'a waist alone, on a day with a weight')
    x.locator('[data-draft="w.date"]').fill(p.fj("addDays(todayStr(),-20)"));box.fill('35');x.locator('[data-act=saveWeigh]').click();p.wait(400);assert 'weight too' in x.inner_text('body');eq(row(20),None);eq(p.err,[],'page errors')
@test('UX-49 a before and after photo slide over each other','fail','pass')
def _(b):
    f,p,g=daily(b);p.fj("(()=>{for(const [d,x] of [[-60,'%s'],[-30,'%s'],[0,'%s']]){localStorage.setItem('ct_blob_ph'+d,x);const r={date:addDays(todayStr(),d),updatedAt:nowIso()};for(const s of ['front','side'])r[s+'Pending']='ph'+d;T('PhotoCheckins')[r.date]=r}render();return 1})()"%(shape(p,90),shape(p,75),shape(p,60)))
    g.evaluate("FitcoShell.go('cut')");p.wait(700);x=food(g);x.get_by_text('Compare dates').click();p.wait(700);d=x.locator('.cmp-pick select');eq([d.nth(i).input_value() for i in(0,1)],p.fj("[addDays(todayStr(),-60),todayStr()]"),'the first photo against the newest');c=x.locator('.cmp');clip=lambda:x.evaluate("getComputedStyle(document.querySelector('.cmp .after')).clipPath");eq('50%' in clip(),True,clip())
    r=c.locator('input');r.focus();[r.press('ArrowRight') for _ in range(10)];assert '60%' in clip(),clip();assert '60% before' in r.get_attribute('aria-valuetext');z=c.bounding_box();y=z['y']+z['height']/2;g.mouse.move(z['x']+z['width']*.6,y);g.mouse.down();g.mouse.move(z['x']+z['width']*.2,y,steps=6);g.mouse.up();at=float(re.search(r'([\d.]+)%\)?$',clip().rstrip(')')).group(1));assert 15<=at<=25,clip()
    eq(z['y']+z['height']<=x.locator('.sheet').last.bounding_box()['y']+x.locator('.sheet').last.bounding_box()['height'],True,'the whole photo fits');x.locator('.cmp-bar button').click();p.wait(200);w=[i.bounding_box() for i in x.locator('.cmp>div').all()];assert w[0]['x']+w[0]['width']<=w[1]['x'] and abs(w[0]['y']-w[1]['y'])<1,w;assert x.locator('.cmp-zoom').is_visible()
    x.locator('.cmp-bar select').select_option('back');p.wait(300);eq(x.locator('.cmp small').all_inner_texts(),['No photo','No photo']);eq(p.err,[],'page errors')
@test('UX-50 the day pills breathe, and stay on one line on narrow phones and with wide letters','fail','pass')
def _(b):
    f,p,g=daily(b);x=food(g);pills=x.locator('.day-pills .badge');size=lambda:x.evaluate("getComputedStyle(document.querySelector('.day-pills .badge')).fontSize");day=lambda special:(p.fj("CT.updatesettings({maintenance_days:%s?todayStr():'',maintenance_kcal:'2200',training_days:String(dow(todayStr()))})"%special),p.fj('render()'))
    g.evaluate("FitcoShell.go('food')");p.wait(700);day('false');a,c=[i.bounding_box() for i in pills.all()];eq((size(),round(c['x']-a['x']-a['width']),a['y']==c['y']),('14px',6,True),'comfortable when it fits');assert a['height']>=26,a
    day('true');seen=[]   # wider and wider letters, like a phone with its own wide font
    for n in range(9):x.add_style_tag(content='.day-pills .badge{letter-spacing:%.1fpx!important}'%(n*.4));p.fj('render()');seen.append((len(set(tops(pills))),size()))
    first=next((i for i,z in enumerate(seen) if z[1]=='12px'),None);assert first is not None and all(n==1 for n,_ in seen[:first+1]),('smaller letters before a second line',seen);eq(p.err,[],'page errors')
@test('UX-51 Customize cards is the last thing on Progress, and still works','fail','pass')
def _(b):
    f,p,g=daily(b);g.evaluate("FitcoShell.go('cut')");p.wait(800);x=food(g);c=x.locator('[data-customize]');last=lambda:c.bounding_box()['y']>max(i.bounding_box()['y'] for i in x.locator('#cutCards [data-card]').all() if i.is_visible());eq((c.count(),last()),(1,True));c.scroll_into_view_if_needed();c.click();p.wait(400);bar=x.locator('.fc-bar');z=bar.bounding_box();assert 0<z['y']<800,z
    eq(c.is_visible(),False);n=x.locator('#cutCards [data-card]:visible').count();x.locator('.fc-x').last.click();x.locator('.fc-save').click();p.wait(400);eq((x.locator('#cutCards [data-card]:visible').count(),last()),(n-1,True));history(p);h=fit(g);eq(h.locator('[data-customize]').count(),1);eq(p.err,[],'page errors')
@test('UX-52 holding the app icon opens Weigh in, Log food or Workout','fail','pass')
def _(b):
    f,p,g=daily(b);m=json.loads(g.evaluate("fetch('manifest.webmanifest').then(r=>r.text())"));eq([s['name'] for s in m['shortcuts']],['Weigh in','Log food','Workout']);eq([g.evaluate("u=>fetch(u).then(r=>r.status)",i['src']) for s in m['shortcuts'] for i in s['icons']],[200]*3);eq(m['id'] if 'id' in m else None,json.loads(g.evaluate("fetch('manifest.webmanifest').then(r=>r.text())")).get('id'))
    for s in m['shortcuts']:
        g.goto(B+s['url'].lstrip('./'));p.wait(5200);eq(g.evaluate("location.search"),'',s['name']);k=s['url'].split('=')[1]
        if k=='weigh':assert g.locator('#w-lb').is_visible(),'weigh in is open'
        if k=='food':eq((route(g),food(g).locator('.tile').count()),('food',5))
        if k=='workout':eq(route(g),'workout')
    g.goto(B+'?go=nonsense');p.wait(4500);eq(route(g),'today');q=Phone(b,Fake(flags={'combined':True,'nutrition':False,'weight':False,'photos':False,'workouts':True}));q.setup('ul');q.pg.goto(B+'?go=food');q.wait(5200);eq((route(q.pg)!='food',q.err),(True,[]),'only what this person may use');eq(p.err,[],'page errors')
@test('MATH-05 maintenance allowance warning on Today and Food without rewriting floors','fail','pass')
def _(b):
    for enabled in (False,True):
        f,p,g=daily(b,flags={**STILL,'foodCleanup':enabled,'plannedMeals':enabled})
        # The setup writes are synthetic direct model writes, not the UI save handler.
        # Match UX-38's explicit dated phase fixture and render after opening Food:
        # TrackerBridge.show('food') deliberately skips re-render when Food was already the embedded tab.
        p.fj("(()=>{for(const r of Object.values(T('Phases')))delete T('Phases')[r.id];putRec('Phases',{id:'p0',startDate:addDays(todayStr(),-9),phase:'cut',kcal:2500,proteinMin:200,carbs:200,fat:100});CT.updatesettings({maintenance_days:todayStr(),maintenance_kcal:'1500'})})()")
        before=p.fj("({phase:currentPhase(),preset:S('maintenance_kcal')})")
        eq(p.fj("(()=>{const t=targetsFor(todayStr());return [t.kcal,t.proteinMin,t.fat,t.carbs]})()"),[1500,200,100,0],'synthetic fixture targets')
        assert '1,700 vs 1,500' in p.fj("targetsFor(todayStr()).maintenanceWarning")
        g.evaluate("FitcoShell.go('food')");eq(route(g),'food');p.fj('render()');x=food(g)
        eq(p.fj("UI.day"),p.fj("todayStr()"),'Food shows the fixture day')
        note=x.locator('[data-maintenance-warning]');note.wait_for(state='visible',timeout=10000);assert '1,700 vs 1,500' in note.inner_text()
        g.evaluate("FitcoShell.go('today')");eq(route(g),'today');warning=g.locator('[data-maintenance-warning]');warning.wait_for(state='visible',timeout=10000);assert '1,700 vs 1,500' in warning.inner_text()
        eq(p.fj("({phase:currentPhase(),preset:S('maintenance_kcal')})"),before)
        p.fj("putRec('Phases',{...currentPhase(),proteinMin:120,fat:50})")
        eq(p.fj("targetsFor(todayStr()).carbs"),143);eq(p.fj("targetsFor(todayStr()).maintenanceWarning||''"),'')
        g.evaluate("FitcoShell.go('food')");eq(route(g),'food');p.fj('render()');eq(x.locator('[data-maintenance-warning]').count(),0)
        g.evaluate("FitcoShell.go('today')");eq(route(g),'today');eq(g.locator('[data-maintenance-warning]').count(),0);eq(p.err,[]);p.c.close()
@test('UX-53 screens arrive softly, and stand still on a phone set to less motion','fail','pass')
def _(b):
    f,p,g=daily(b);how=lambda g,id:g.evaluate("id=>{const c=getComputedStyle(document.querySelector(id));return [c.animationName,c.opacity]}",id);g.evaluate("FitcoShell.go('food')");p.wait(500);eq(how(g,'#panes'),['arrive','1']);g.evaluate("FitcoShell.go('more')");p.wait(500);eq(how(g,'#page'),['arrive','1'])
    q=daily(b,reduced_motion='reduce')[2];q.evaluate("FitcoShell.go('food')");q.wait_for_timeout(500);eq(how(q,'#panes'),['none','1']);eq(p.err,[],'page errors')
@test('UX-54 the app has one name','fail','pass')
def _(b):
    f,p,g=daily(b,admin=True);old=re.compile(r'FitCo\. (Tracker|Fitness)|both apps');seen=[]
    for to in('today','food','workout','cut','more','prefs','ctAdmin','fitAdmin','install','history','sync'):
        g.evaluate(f"FitcoShell.go('{to}')");p.wait(500)
        for fr in g.frames:
            t=fr.evaluate("!document.body.getClientRects().length?'':document.body.innerText+[...document.querySelectorAll('[aria-label]')].map(e=>e.getAttribute('aria-label')).join(' ')")
            if old.search(t):seen.append((to,old.search(t).group()))
        g.evaluate("document.querySelector('#dialog').open&&document.querySelector('#close').click()")
    eq(seen,[]);eq(p.fj("CT.exportjson().app"),'The Fit Company');eq(p.err,[],'page errors')
@test('AUTH-03 Stay signed in: one sign-in, then no more asking, and the Google window when our server is down','fail','pass')
def _(b):
    f,p,g=daily(b,flags={**STILL,'staySignedIn':True});gone=lambda:g.evaluate("localStorage.setItem('fitco_auth_token',JSON.stringify({t:'old',exp:1}))");gone();g.reload();p.wait(4500);eq(g.inner_text('#status'),'Sign in');p.fj("(CT.addentry({day:todayStr(),meal:'lunch',grams:100,food:{id:'z',name:'Later lunch',p100:10,c100:10,f100:1}}),1)")
    g.evaluate("FitcoShell.go('food')");p.wait(700);g.click('#status');p.wait(400);g.locator('#content [data-go=login]').first.click();g.wait_for_url('**/login?**');eq(g.title(),'Google','no question about leaving the page');eq(p.asked,[]);g.click('button');p.wait(6500)
    eq((route(g),'fitco_code' in g.url),('food',False),'back where they were');eq(any('Later lunch' in str(r) for r in f.tabs.get('CT_Entries',f.tabs.get('CT_Log',[]))) or any('Later lunch' in str(v) for v in f.tabs.values()),True,'the waiting food is uploaded')
    was=f.hours
    for _ in range(3):gone();g.reload();p.wait(4500);assert g.inner_text('#status')!='Sign in',g.inner_text('#status')
    eq(f.hours-was,3,'one renewal for each start, not one for each part of the app');g.evaluate("FitcoShell.go('sync')");p.wait(400);assert 'You signed in on' in g.inner_text('#content');g.click('#close')
    f.auth_down=True;gone();g.reload();p.wait(4500);p.fj("syncNow('open')");p.wait(1500);p.fj("syncNow('open')");p.wait(1500);eq(g.inner_text('#status'),'Sign in','our server is down');g.click('#status');p.wait(400);g.locator('#content [data-go=login]').first.click();p.wait(1500);eq(g.evaluate("!!FitcoAuth.token()"),True,'the Google window works');eq(p.err,[],'page errors')
@test('AUTH-03 nothing changes for anyone else','pass','pass')
def _(b):
    f,p,g=daily(b);g.evaluate("localStorage.setItem('fitco_auth_token',JSON.stringify({t:'old',exp:1}))");g.reload();p.wait(4500);g.click('#status');p.wait(400);g.locator('#content [data-go=login]').first.click();p.wait(1500);eq(g.evaluate("!!FitcoAuth.token()"),True);eq([x for x in f.log if 'fitco-auth' in x[1]],[]);eq(p.err,[],'page errors')

# ---------- 3.1: five new features, each with its own switch ----------
VIEW='tfc-view-beta.tester@example.com-'
def keep(g):return g.evaluate("JSON.stringify(Object.fromEntries(Object.keys(localStorage).sort().map(k=>[k,localStorage[k]])))")
def fresh(p):p.fj('syncNow("open")');p.wait(1800);p.js('flush&&flush()');p.wait(600)
def leave(p):   # what the page does when the person leaves the app
    p.fj("(()=>{Object.defineProperty(document,'hidden',{value:true,configurable:true});document.dispatchEvent(new Event('visibilitychange'));delete document.hidden;return 1})()");p.wait(900)
@test('ASK-01 Ask the Coach answers from the weigh-ins that exist, and never guesses','fail','pass')
def _(b):
    f,p,g=daily(b,flags={**STILL,'askCoach':True},w=390,h=844);p.fj("(()=>{for(const [d,w] of [[0,181],[59,184.5],[30,182],[60,250],[61,300]])CT.upsertdaily(addDays(todayStr(),-d),{weight:w});return 1})()");fresh(p)
    g.evaluate("FitcoShell.go('more')");p.wait(600);g.click('[data-row=ask]');p.wait(400);ask=lambda q:(g.fill('#ask-q',q),g.press('#ask-q','Enter'),p.wait(250),g.inner_text('#ask-a'))[-1]
    was,calls=keep(g),len(f.log);t=ask('What was my average weight over the last 60 days?');assert '182.5 lb' in t and '82.8 kg' in t and '3 of 60 days have a weigh-in' in t and 'rough number' in t,t
    t=ask('average weight past 60 days in kg');assert t.startswith('82.8 kg'),t;t=ask('avg weight last 61 days');assert '199.4 lb' in t and '4 of 61' in t,t
    for q in ('How strong is my bench?','average bench weight last 30 days','what should I eat','average weight'):
        t=ask(q);assert not re.search(r'\d+(\.\d)? (lb|kg)',t) and 'Try:' in t or 'how many days' in t,(q,t)
    for q in ('average weight last 0 days','average weight last 366 days'):assert '1 to 365' in ask(q),q
    g.click('[data-ask="7"]');p.wait(250);t=g.inner_text('#ask-a');assert '181 lb' in t and '1 of 7 days' in t,t;eq((keep(g)==was,len(f.log)),(True,calls),'nothing is sent or saved')
    eq(g.evaluate("document.documentElement.scrollWidth<=innerWidth"),True);g.click('#close');p.wait(200);eq(g.locator('#ask,#ask-a').count(),0,'closing clears it');g.evaluate("FitcoShell.go('ask')");p.wait(300);eq((g.input_value('#ask-q'),g.inner_text('#ask-a')),('',''),'opens empty');g.keyboard.press('Escape');p.wait(200);eq(g.evaluate("document.querySelector('#dialog').open"),False);eq(p.err,[],'page errors')
@test('ASK-02 Ask the Coach needs its switch, Weight, a Sheet and the right account','fail','pass')
def _(b):
    f,p,g=daily(b,flags={**STILL,'askCoach':True});flag=lambda **k:(g.evaluate("o=>{const f={...JSON.parse(localStorage['fitco-flags']),...o};localStorage['fitco-flags']=JSON.stringify(f);dispatchEvent(new Event('fitco-flags'))}",k),p.wait(500))
    def there():g.evaluate("FitcoShell.go('more')");p.wait(400);n=g.locator('[data-row=ask]').count();g.evaluate("FitcoShell.go('ask')");p.wait(300);o=g.locator('#ask').count();g.evaluate("document.querySelector('#dialog').open&&document.querySelector('#close').click()");return (n,o)
    eq(there(),(1,1));g.evaluate("FitcoShell.go('ask')");p.wait(300);g.evaluate("(()=>{const f=JSON.parse(localStorage['fitco-flags']);f.askCoach=false;localStorage['fitco-flags']=JSON.stringify(f)})()");g.click('[data-ask="30"]');p.wait(300);assert 'not available' in g.inner_text('#ask-a'),'switched off while open';g.click('#close')
    for off,on in (({'askCoach':False},{'askCoach':True}),({'weight':False},{'weight':True}),({'essentialMode':True},{'essentialMode':False}),({'pauseEnhancements':True},{'pauseEnhancements':False})):flag(**off);eq(there(),(0,0),str(off));flag(**on);eq(there(),(1,1))
    g.evaluate("(()=>{window.__was={};for(const k of ['fitco-sheet-url','ct_sheet_url_v1','cpb-sync'])if(localStorage[k]){__was[k]=localStorage[k];localStorage.removeItem(k)}})()");eq(there(),(0,0),'no Sheet');g.evaluate("Object.assign(localStorage,__was)");g.evaluate("FitcoShell.go('ask')");p.wait(300);own=g.evaluate("localStorage['fitco-owner-v2']");g.evaluate("localStorage['fitco-owner-v2']=JSON.stringify({email:'other@example.com',id:'x'})");g.click('[data-ask="30"]');p.wait(300);assert 'not available' in g.inner_text('#ask-a'),'another account on this phone';g.evaluate("o=>{localStorage['fitco-owner-v2']=o}",own);g.click('#close');eq(p.err,[],'page errors')
    q=daily(b)[2];q.evaluate("FitcoShell.go('more')");q.wait_for_timeout(500);eq(q.locator('[data-row=ask]').count(),0,'off for everyone at first')
def asked(p,g):return lambda q:(g.fill('#ask-q',q),g.press('#ask-q','Enter'),p.wait(500),g.inner_text('#ask-a'))[-1]
def fed(p,n=30,g=1000):p.fj("(()=>{for(let i=1;i<=%d;i++){CT.addentry({day:addDays(todayStr(),-i),meal:'lunch',grams:%d,food:{id:'m',name:'Chicken bowl',p100:12,c100:15,f100:5}});CT.upsertdaily(addDays(todayStr(),-i),{weight:Math.round((150+i*.1)*10)/10})}return 1})()"%(n,g))
@test('COA-01 Ask the Coach answers all nine of the owner’s questions from the log, and sends and saves nothing','fail','pass')
def _(b):
    f,p,g=daily(b,flags={**STILL,'coachQuestions':True},w=390,h=844)
    for i,ago in enumerate(range(34,0,-2)):lift(p,ago,100)
    fed(p);fresh(p);g.evaluate("FitcoShell.go('more')");p.wait(600);g.click('[data-row=ask]');p.wait(500);ask=asked(p,g);t=ask('What lifts are stalled and which should I push harder?');was,calls=keep(g),len(f.log)
    assert 'lifts are stalled' in t and 'Push these harder' in t and 'Barbell Bench Press' in t,t
    want={'Should I consider changing my workout?':'Workouts, last 4 weeks','What is MEV and/or MRV for bench press?':'MEV 4 to 6, MRV 16 to 24','What are some good exercises that work hamstrings?':'Romanian Deadlift','What are some examples of easy ways to get more protein?':'Greek yogurt','Should I adjust my macros for performance?':'Last 14 days, next to your targets','Do my calories corelate to my volume?':'finished weeks','How many sets does each muscle need?':'10 more sets where it helps','MEV and MRV for biceps':'6 · enough with help','What is my best bench press?':'100 lb','When did I last train legs?':'Lower','How many workouts did I do in the last 35 days?':'17 workouts','Am I losing faster than last month?':'Losing 0.7 lb a week','average weight last 7 days':'of 7 days have a weigh-in'}
    for q,x in want.items():t=ask(q);assert x in t and not re.search('undefined|NaN|null|Infinity',t),(q,t)
    t=ask('What are my average calories over the last 30 days?');kcal=p.fj("Math.round(Object.values(T('FoodEntries'))[0].kcal)");assert f'{kcal:,} calories a day' in t and '30 of 30 days logged' in t and 'Today is left out' in t,t
    eq((keep(g)==was,len(f.log)),(True,calls),'nothing is sent or saved');eq(getattr(f,'asks',[]),[],'nothing goes to the wording server');t=ask('what is the weather');assert 'not sure' in t and g.locator('#ask-a [data-coach]').count()==3,t
    g.locator('#ask-a [data-coach]').first.click();p.wait(500);assert 'not sure' not in g.inner_text('#ask-a'),'a tapped question is answered';g.set_viewport_size({'width':320,'height':640});p.wait(300)
    for q in list(want)[:6]:ask(q);eq(g.evaluate("(d=>d.scrollWidth<=d.clientWidth&&document.documentElement.scrollWidth<=innerWidth)(document.querySelector('#dialog'))"),True,q)
    eq(g.evaluate("[...document.querySelectorAll('#ask-a button,#ask button,#coach-more summary')].filter(b=>b.checkVisibility()&&b.getBoundingClientRect().height<44).length"),0,'easy to tap')
    ask('<img src=x onerror=alert(1)> best bench');eq(g.locator('#ask-a img').count(),0);g.click('#close');p.wait(200);eq(g.locator('#ask,#ask-a').count(),0,'closing clears it');eq(p.err,[],'page errors')
@test('COA-04 sets are counted right: helping sets, one long workout, and a normal week during the easy week','fail','pass')
def _(b):
    f,p,g=daily(b,flags={**STILL,'coachQuestions':True});data=lambda:p.js('FitnessBridge.coachData()');n=data()['sets']
    eq({k:n['d'][k] for k in ('Chest','Back','Biceps','Triceps','Quads')},{'Chest':11,'Back':13,'Biceps':6,'Triceps':6,'Quads':14},'counted by hand from the Upper / Lower plan');eq((n['help']['Biceps'],n['help']['Triceps']),(10,14),'rows and pulldowns, and presses');eq((n['top']['Chest'],n['top']['Quads']),({'n':7,'day':'Upper B'},{'n':7,'day':'Lower A'}))
    for ago in range(34,2,-2):lift(p,ago,100)
    d=data();eq((p.js('isEasy()'),d['easy']),(True,True),'16 workouts later it is the easy week');eq(p.js('weeklyPlan().d.Biceps')<6,True,'the plan itself is halved');eq((d['sets']['d']['Biceps'],d['sets']['help']['Biceps'],d['sets']['top']['Chest']['n']),(6,10,7),'but the answers use a normal week');assert all(e['sets']>=3 for e in d['plan']),d['plan'];eq(p.err,[],'page errors')
    f=Fake(flags=dict(FLAGS,coachQuestions=True));p=Phone(b,f);p.setup('climb4')
    for w in range(4):
        for _ in range(4):p.train(answer=1)
    done=p.js("(()=>{const o={};for(const s of mySessions().slice(0,4))for(const x of s.sets)if(x.k==='m'&&x.m==='Biceps')o[x.m]=(o[x.m]||0)+1;return o.Biceps})()");d=p.js('FitnessBridge.coachData()');eq((d['easy'],d['model'],d['sets']['d']['Biceps']),(True,True,done),'Volume Climb: the sets of the last build week');eq(p.err,[],'page errors')
@test('COA-02 each part needs its own module, and the switch, the pause and the right account','fail','pass')
def _(b):
    f,p,g=daily(b,flags={**STILL,'coachQuestions':True});flag=lambda **k:(f.flags.update(k),g.evaluate("o=>{const f={...JSON.parse(localStorage['fitco-flags']),...o};localStorage['fitco-flags']=JSON.stringify(f);dispatchEvent(new Event('fitco-flags'))}",k),p.wait(500))
    def there():
        g.evaluate("FitcoShell.go('more')");p.wait(400);n=g.locator('[data-row=ask]').count();g.evaluate("FitcoShell.go('ask')");p.wait(400);o=g.locator('#ask').count();h=g.locator('#coach-more h3').all_inner_texts();q=len(g.locator('#coach-more [data-coach]').all());g.evaluate("document.querySelector('#dialog').open&&document.querySelector('#close').click()");return n,o,h,q
    eq(there(),(1,1,['Training','Food','Weight'],17));flag(workouts=False);eq(there(),(1,1,['Training','Food','Weight'],7),'without workouts only the exercise list stays');flag(workouts=True,nutrition=False);eq(there()[2:],(['Training','Food','Weight'],13));flag(nutrition=True,weight=False);eq(there()[2],['Training','Food']);flag(weight=True)
    flag(nutrition=False);g.evaluate("FitcoShell.go('ask')");p.wait(400);t=asked(p,g)('What are my average calories?');assert 'needs Food, which is off' in t,t;g.click('#close');flag(nutrition=True)
    for off,on in (({'coachQuestions':False},{'coachQuestions':True}),({'essentialMode':True},{'essentialMode':False}),({'pauseEnhancements':True},{'pauseEnhancements':False})):flag(**off);eq(there()[:2],(0,0),str(off));flag(**on);eq(there()[:2],(1,1))
    flag(coachQuestions=False,askCoach=True);g.evaluate("FitcoShell.go('ask')");p.wait(400);eq((g.locator('#ask').count(),g.locator('#coach-more').count(),g.locator('[data-ask="7"]').count()),(1,0,1),'the 3.1 version stays when only that switch is on');g.click('#close');flag(coachQuestions=True,askCoach=False)
    g.evaluate("FitcoShell.go('ask')");p.wait(400);own=g.evaluate("localStorage['fitco-owner-v2']");g.evaluate("localStorage['fitco-owner-v2']=JSON.stringify({email:'other@example.com',id:'x'})");t=asked(p,g)('What lifts are stalled?');assert 'not available' in t,('another account on this phone',t);g.evaluate("o=>{localStorage['fitco-owner-v2']=o}",own);g.click('#close');eq(p.err,[],'page errors')
    q=daily(b)[2];q.evaluate("FitcoShell.go('more')");q.wait_for_timeout(500);eq(q.locator('[data-row=ask]').count(),0,'off for everyone at first');q=daily(b,admin=True)[2];q.evaluate("FitcoShell.go('more')");q.wait_for_timeout(500);eq(q.locator('[data-row=ask]').count(),0,'and for admins')
@test('COA-03 external wording paused; local answers and consent revocation work','fail','pass')
def _(b):
    f,p,g=daily(b,flags={**STILL,'coachQuestions':True,'coachWording':True});fed(p,20);fresh(p);sent=lambda:getattr(f,'asks',[]);opened=lambda:(g.evaluate("FitcoShell.go('ask')"),p.wait(500))
    g.evaluate("FitcoConsent.save({ask:1})");opened();ask=asked(p,g)
    assert 'calories a day' in ask('What are my average calories over the last 20 days?')
    for q in ('how big were my dinners lately','I feel feverish today. Should I train?','mystery words here'):
        t=ask(q);assert 'not sure' in t and g.locator('#ask-a [data-coach]').count()==3,t
    for q in ('my shoulder hurts, what now','can i live on 700 calories a day','i want to hurt myself'):t=ask(q);assert 'not sure' not in t,t
    eq((sent(),len([a for a in p.asked if 'Gemini' in a])),([],0),'no wording requests or consent prompts even with prior consent')
    assert 'paused' in g.inner_text('#coach-help');eq(g.evaluate('FitcoConsent.get().ask'),1,'existing permission kept')
    g.click('#coach-help-revoke');eq(g.evaluate('FitcoConsent.get().ask'),0);eq(g.locator('#coach-help-revoke').count(),0)
    ask('mystery words here');eq(sent(),[],'revoked means no send');p.c.set_offline(True);ask('mystery words here');eq(sent(),[]);assert 'calories a day' in ask('What are my average calories over the last 20 days?');p.c.set_offline(False)
    g.evaluate("(()=>{const f=JSON.parse(localStorage['fitco-flags']);f.aiMode='manual';localStorage['fitco-flags']=JSON.stringify(f)})()");ask('mystery words here');eq(sent(),[],'manual never sends');eq(p.err,[],'page errors')
@test('UPD-01 the app looks for an update when somebody comes back to it, and says so','fail','pass')
def _(b):
    f,p,g=daily(b);g.context.add_init_script("""if(top===self){const reg={waiting:null,installing:null,looks:0,async update(){this.looks++;if(this.next)this.waiting={postMessage:m=>window.__sent=m}}};window.__reg=reg;const real=Date.now;window.__ahead=0;Date.now=()=>real.call(Date)+window.__ahead*6e4;
      const sw={controller:{},ready:Promise.resolve(reg),register:async()=>reg,getRegistration:async()=>reg,addEventListener(){}};Object.defineProperty(navigator,'serviceWorker',{value:sw,configurable:true})}""");g.reload();p.wait(5000)
    note=lambda:g.evaluate("document.querySelector('#update').checkVisibility()?document.querySelector('#update').innerText:''");looks=lambda:g.evaluate('__reg.looks')
    def back_after(mins):g.evaluate("m=>{__ahead+=m;for(const h of [true,false]){Object.defineProperty(document,'hidden',{value:h,configurable:true});document.dispatchEvent(new Event('visibilitychange'))}}",mins);p.wait(300)
    g.evaluate('__reg.next=1');back_after(5);eq((looks(),note()),(0,''),'not more than every 10 minutes');back_after(6);eq(looks(),1);assert 'Update ready' in note(),note();back_after(1);eq(looks(),1)
    g.click('#update button:last-child');back_after(30);eq((looks(),note()),(2,''),'Later means later');back_after(240);assert 'Update ready' in note(),'four hours later it says so again';p.c.set_offline(True);n=looks();back_after(30);eq(looks(),n,'not without a connection');p.c.set_offline(False);p.wait(400);eq(looks(),n+1,'but as soon as there is one')
    g.click('#update button:last-child');g.evaluate("FitcoShell.updates(true)");p.wait(300);assert 'Update ready' in note(),'asking by hand always shows it';g.evaluate("document.querySelector('#close').click()");g.click('#update button:first-child');eq(g.evaluate('window.__sent'),'activate','Apply starts it');eq(p.err,[],'page errors')
@test('WEL-01 five workout messages: the first three stay, every one can change or be empty','fail','pass')
def _(b):
    f,p,g=daily(b,flags={**STILL,'trainingWelcomeV2':False});old={'welcome':'Go time','trainLines':'["Lift heavy","Be here"]'};g.evaluate("([v,o])=>{for(const k in o)localStorage[v+k]=o[k]}",[VIEW,old]);day=g.evaluate("Math.floor(Date.parse(new Intl.DateTimeFormat('en-CA').format(new Date())+'T00:00:00Z')/864e5)")
    title=lambda:(g.evaluate("FitcoShell.go('today')"),p.wait(700),g.inner_text('#page h1'))[-1];flag=lambda v:(g.evaluate("v=>{const f=JSON.parse(localStorage['fitco-flags']);f.trainingWelcomeV2=v;localStorage['fitco-flags']=JSON.stringify(f);dispatchEvent(new Event('fitco-flags'))}",v),f.flags.update(trainingWelcomeV2=v),p.wait(500))
    def boxes():g.evaluate("FitcoShell.go('prefs')");p.wait(500);g.evaluate("document.querySelector('#content details:has([data-welcome])').open=true");return g.evaluate("[...document.querySelectorAll('#trainingWelcome,[data-work-line],[data-five]')].map(i=>i.value)")
    three=['Go time','Lift heavy','Be here'];assert title().startswith(three[day%3]);eq(boxes(),three);g.click('#close');flag(True);five=three+['Let’s get stronger','Make today count'];eq(boxes(),five);assert title().startswith(five[day%5]),title();eq(g.evaluate("v=>[localStorage[v+'welcome'],localStorage[v+'trainLines']]",VIEW),list(old.values()),'the saved three are untouched')
    boxes();g.fill('[data-five="3"]','Own it');g.fill('[data-five="4"]','');g.keyboard.press('Tab');g.reload();p.wait(4500);eq(boxes(),three+['Own it',''],'kept after a reload');left=three+['Own it'];assert title().startswith(left[day%4]),title();eq(g.evaluate("v=>[localStorage[v+'welcome'],localStorage[v+'trainLines']]",VIEW),list(old.values()))
    boxes()
    for i in range(5):g.fill(f'[data-five="{i}"]','')
    g.keyboard.press('Tab');eq(title(),'Hi, Beta','all empty: the usual greeting');eq(boxes(),['']*5,'nothing comes back by itself');g.fill('[data-five="1"]','Second');g.keyboard.press('Tab');assert title().startswith('Second');flag(False);eq(boxes(),['','Second',''],'three again');flag(True);eq(boxes(),['','Second','','','']);g.click('#close')
    slot=g.evaluate("(h=>h>=3&&h<7?0:h>=7&&h<12?1:h>=12&&h<17?2:h>=17&&h<22?3:4)(new Date().getHours())");boxes();g.locator('[data-work-slot]').nth(slot).evaluate('e=>e.click()');g.click('#close');eq(title(),'Hi, Beta','that time of day keeps its usual greeting');boxes();g.locator('[data-work-slot]').nth(slot).evaluate('e=>e.click()');g.click('#close');assert title().startswith('Second')
    g.evaluate("(()=>{const f=JSON.parse(localStorage['fitco-flags']);f.pauseEnhancements=true;localStorage['fitco-flags']=JSON.stringify(f);dispatchEvent(new Event('fitco-flags'))})()");p.wait(500);eq(boxes(),['','Second',''],'the emergency pause works too');g.click('#close');g.evaluate("(()=>{const f=JSON.parse(localStorage['fitco-flags']);f.pauseEnhancements=false;localStorage['fitco-flags']=JSON.stringify(f);dispatchEvent(new Event('fitco-flags'))})()");p.wait(500)
    g.evaluate("FitcoShell.setSchedule([(new Date().getDay()+1)%7])");p.wait(600);eq(title(),'Hi, Beta','a rest day stays as it was');eq(p.err,[],'page errors')
@test('WEL-02 the workout-day welcome is readable, can be skipped and never blocks the app','fail','pass')
def _(b):
    WATCH="""(()=>{
      if(top!==self)return;
      const log=window.__open={seen:[],done:false};
      const sample=()=>{
        const h=document.querySelector('#hello'),line=h?.querySelector('b');
        if(!h||!line)return;
        const c=h.className,s=log.seen.at(-1);
        if(c!==s?.c||h.hidden!==s?.h){
          log.seen.push({c,h:h.hidden,t:Math.round(performance.now()),
            w:line.textContent,p:getComputedStyle(h).pointerEvents,
            page:document.querySelector('#page')?.innerText.length||0});
        }
        log.done=!!(h.hidden&&!document.documentElement.classList.contains('boot')&&log.seen.at(-1)?.h===true);
      };
      new MutationObserver(sample).observe(document,{subtree:true,childList:true,
        attributes:true,attributeFilter:['class','hidden']});sample();
    })()"""
    f,p,g=daily(b,flags={**STILL,'trainingWelcomeV2':True,'freshGreetings':False});g.evaluate("localStorage['fitco-greet-splash']='true'");p.c.add_init_script(WATCH)
    def run(q=g):
        import time
        q.goto(B);deadline=time.monotonic()+5.5
        try:
            q.wait_for_function("""()=>window.__open?.done===true&&
                document.querySelector('#hello')?.hidden===true&&
                !document.documentElement.classList.contains('boot')&&
                document.querySelector('nav')?.hidden===false&&
                !!document.querySelector('#page')?.innerText.trim()""",timeout=5500)
            # Keep the old observation window for assertions of absence and once-only.
            left=deadline-time.monotonic()
            if left>0:q.wait_for_timeout(left*1000)
            s=q.evaluate("__open.seen");print('         WEL-02 transitions:',json.dumps(s),flush=True)
            return s
        except Exception:
            try:
                print('         WEL-02 readiness failure:',q.evaluate("""()=>({seen:window.__open?.seen||[],done:window.__open?.done||false,boot:document.documentElement.classList.contains('boot'),hidden:document.querySelector('#hello')?.hidden,version:window.APP_VERSION})"""),flush=True)
            except Exception as diagnostic:
                print('         WEL-02 diagnostic unavailable:',str(diagnostic).splitlines()[0] if str(diagnostic) else 'unknown',flush=True)
            raise
    s=run();a=next(x for x in s if 'short' in x['c']);z=next(x for x in s if 'gone' in x['c']);assert ', Beta' in a['w'],a;assert 2400<=z['t']-a['t']<=4200,(z['t']-a['t'],'readable hold, unless the page itself takes longer');eq((z['p'],z['page']>100),('none',True),'taps reach a page that is already there');eq(s[-1]['h'],True);eq(sum('short' in x['c'] and 'gone' not in x['c'] for x in s),1,'once')
    g.evaluate("FitcoShell.go('food')");p.wait(600);g.evaluate("FitcoShell.go('today')");p.wait(600);eq(len(g.evaluate("__open.seen")),len(s),'not again while moving around')
    g.evaluate("localStorage['fitco-greet-splash']='false'");s=run();a=next(x for x in s if 'short' in x['c']);eq(a['w'],'','the welcome is turned off, so no words and no wait');g.evaluate("localStorage['fitco-greet-splash']='true'")
    q=daily(b,flags={**STILL,'trainingWelcomeV2':True,'freshGreetings':False},reduced_motion='reduce')[2];q.evaluate("localStorage['fitco-greet-splash']='true'");q.context.add_init_script(WATCH);s=run(q);a=next(x for x in s if 'short' in x['c']);assert 'calm' in a['c'],a;z=next(x for x in s if 'gone' in x['c']);assert 2900<=z['t']-a['t']<=5200,(z['t']-a['t'],'reduced-motion readable hold');eq(s[-1]['h'],True)
    g.evaluate("FitcoShell.setSchedule([(new Date().getDay()+1)%7])");p.wait(700);s=run();eq(any('short' in x['c'] for x in s),False,'rest days open as before');g.evaluate("FitcoShell.setSchedule([0,1,2,3,4,5,6])");p.wait(700)
    # ARCH03: one blocked document must no longer hold a healthy sibling behind the welcome.
    g.evaluate("localStorage['fitco-start']=JSON.stringify('today')")
    p.c.route('**/tracker.html*',lambda r:None);g.goto(B,wait_until='commit')
    g.wait_for_selector('#hello',state='hidden',timeout=10000)
    assert not g.locator('#launchRetry').is_visible()
    g.locator('nav [data-go=workout]').click()
    g.wait_for_function("()=>document.querySelector('iframe[src^=\"fitness.html\"]')?.engineState==='ready'&&!document.querySelector('iframe[src^=\"fitness.html\"]').hidden&&!document.querySelector('#panes').hidden",timeout=10000)
    g.locator('nav [data-go=food]').click();g.get_by_role('button',name='Try again',exact=True).wait_for(timeout=20000)
    g.locator('nav [data-go=workout]').click();g.wait_for_selector('iframe[src^="fitness.html"]:not([hidden])',timeout=10000)
    # If neither document can load, retain the original ten-second launch recovery link.
    p.c.route('**/fitness.html*',lambda r:None);g.goto(B,wait_until='commit')
    g.wait_for_selector('#launchRetry:not([hidden])',timeout=14000);assert g.locator('#launchRetry').is_visible()
    p.c.unroute_all(behavior='ignoreErrors');eq(p.err,[],'page errors')
@test('GYM-01 retired Gym Floor falls back on old preferences without changing saved data','fail','pass')
def _(b):
    f,p,g=daily(b,flags={**STILL,'stillBackground':False,'gymFloorScene':True},w=390,h=844)
    got=[];g.on('request',lambda r:got.append(r.url) if 'gym.webp' in r.url else None)
    scene=lambda:g.evaluate("document.documentElement.dataset.scene")
    options=lambda:(g.evaluate("FitcoShell.go('prefs')"),p.wait(400),g.evaluate("[...document.querySelector('[data-look=scene]').options].map(o=>o.value)"),g.click('#close'))[2]
    was=options();assert 'gym' not in was and 'pacific' in was,was
    eq(g.evaluate("FitcoFlags.on('gymFloorScene')"),False,'legacy override cannot restore scene')
    enter(p,3);draft=p.js("JSON.stringify(dd())")
    g.evaluate("v=>{localStorage[v+'scene']='gym';localStorage[v+'motion']='immersive'}",VIEW)
    g.reload();p.wait(4500);eq((scene(),g.evaluate("v=>[localStorage[v+'scene'],localStorage[v+'motion']]",VIEW)),('pacific',['gym','immersive']),'legacy saved preference retained, supported scene displayed')
    eq(p.js("JSON.stringify(dd())"),draft,'unsaved workout unchanged')
    assert 'gym' not in options()
    for val in (False,True):
        g.evaluate("v=>{const f=JSON.parse(localStorage['fitco-flags']);f.gymFloorScene=v;localStorage['fitco-flags']=JSON.stringify(f);dispatchEvent(new Event('fitco-flags'))}",val)
        f.flags.update(gymFloorScene=val);p.wait(500);eq(scene(),'pacific');eq(options(),was)
    g.emulate_media(reduced_motion='reduce');g.reload();p.wait(4500);eq(g.evaluate("document.documentElement.dataset.motion"),'off')
    g.emulate_media(reduced_motion='no-preference');g.reload();p.wait(4500)
    g.evaluate("FitcoShell.go('prefs')");p.wait(300);g.select_option('[data-look=scene]','classic');g.select_option('[data-look=motion]','off');g.click('#close')
    p.wait(500);eq((scene(),g.evaluate("v=>[localStorage[v+'scene'],localStorage[v+'motion']]",VIEW)),('classic',['classic','off']))
    g.reload();p.wait(4500);eq(scene(),'classic');eq(g.evaluate("document.documentElement.scrollWidth<=innerWidth"),True)
    eq(got,[],'never fetch retired image');eq(p.err,[],'page errors')
    # The prior image remains available to the old client/cache, without fetching it on the new UI.
    n=json.loads(re.search(r'const later=(\{[\s\S]*?\})',open(A.app+'/sw.js',encoding='utf-8').read())[1]);import hashlib;eq(n['gym.webp'],hashlib.sha256(open(A.app+'/gym.webp','rb').read()).hexdigest())
# ---- FITCO-SCENES-MODULAR-01: what the screen really shows. Every check compares real screenshots or decoded video frames, never a setting. ----
SCENES={**STILL,'sceneMotion':True,'modularScenes':True}
class Eye:
    """Compares two screenshots inside a blank page, so no picture library is needed."""
    def __init__(s,b,g):s.g=g;s.q=b.new_context().new_page()
    def shot(s):import base64;return base64.b64encode(s.g.screenshot(animations='allow')).decode()
    def diff(s,a,b):return s.q.evaluate("""async([a,b])=>{const px=async t=>{const i=new Image();i.src='data:image/png;base64,'+t;await i.decode();const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(i,0,0);return x.getImageData(0,0,c.width,c.height).data};
        const A=await px(a),B=await px(b);let n=0;for(let i=0;i<A.length;i+=4)if(Math.max(Math.abs(A[i]-B[i]),Math.abs(A[i+1]-B[i+1]),Math.abs(A[i+2]-B[i+2]))>8)n++;return Math.round(1e4*n/(A.length/4))/100}""",[a,b])
    def moved(s,ms=900):a=s.shot();s.g.wait_for_timeout(ms);return s.diff(a,s.shot())
    def black(s):return s.q.evaluate("""async t=>{const i=new Image();i.src='data:image/png;base64,'+t;await i.decode();const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const x=c.getContext('2d');x.drawImage(i,0,0);const d=x.getImageData(0,0,c.width,c.height).data;let n=0;for(let k=0;k<d.length;k+=4)if(d[k]||d[k+1]||d[k+2])n++;return n}""",s.shot())
def only_background(g,on=True):g.evaluate("on=>{document.querySelector('#onlybg')?.remove();if(on)document.head.insertAdjacentHTML('beforeend','<style id=onlybg>body>*:not(#scenery),body>*:not(#scenery) *{visibility:hidden!important}</style>')}",on)
def scene(p,s,m='immersive',t='dark'):p.pg.evaluate("([v,s,m,t])=>{localStorage[v+'scene']=s;localStorage[v+'motion']=m;localStorage['fitco-theme']=t;dispatchEvent(new StorageEvent('storage',{key:'fitco-theme'}))}",[VIEW,s,m,t]);p.pg.keyboard.press('Shift')   # a real key press, or it would rest after a minute
def playing(g,ms=12000):g.wait_for_function("(()=>{const v=document.querySelector('#scenery video');return v&&!v.paused&&v.currentTime>.3&&+v.style.opacity>.5})()",timeout=ms)
def scene_day(b,**k):
    f,p,g=daily(b,flags=dict(k.pop('flags',SCENES)),w=390,h=844,at='14:00',**k);return f,p,g,Eye(b,g)
moving_ones=lambda g:g.evaluate("Object.entries(FitSceneList.scenes).filter(([,v])=>v.loop).map(([k])=>k)")
# The least of the screen that must visibly change in 0.9 s, full motion, dark. About a third of what each approved loop measured.
LEAST={'pacific':3,'orbit':1.2,'nebula':.6,'meadow':1.2,'aurora':1.2,'rain':1.2,'volcano':2,'chalk':.8,'gearOrbit':.6,'cityNight':.2,'molecularDrift':.6,'lavaFlow':.6,'embers':.3,'ekgAccent':.1}
@test('SCN-01 every moving background really moves, and Off is perfectly still','fail','pass')
def _(b):
    f,p,g,eye=scene_day(b);only_background(g)
    for s in moving_ones(g):
        scene(p,s);playing(g);p.wait(400);best=0
        for _ in range(4):   # calm loops have quiet moments
            best=max(best,eye.moved());
            if best>=LEAST[s]:break
        assert best>=LEAST[s],(s,best,LEAST[s]);scene(p,s,'off');p.wait(700);eq(eye.moved(),0,s+' off');eq(g.locator('#scenery video').count(),0,s)
    eq(p.err,[],'page errors')
@test('SCN-02 less motion, background motion off and the emergency pause each stop it at once, and it comes back','fail','pass')
def _(b):
    f,p,g,eye=scene_day(b);only_background(g);scene(p,'pacific');playing(g)
    g.emulate_media(reduced_motion='reduce');p.wait(250);eq(eye.moved(),0,'less motion');g.emulate_media(reduced_motion='no-preference');playing(g);assert eye.moved()>1
    for key,off in(('sceneMotion',False),('pauseEnhancements',True)):
        now=g.evaluate("([k,v])=>{const f=JSON.parse(localStorage['fitco-flags']);f[k]=v;localStorage['fitco-flags']=JSON.stringify(f);dispatchEvent(new Event('fitco-flags'));return !!document.querySelector('#scenery video')}",[key,off]);eq(now,False,key+': gone in the same step')
        if key=='pauseEnhancements':eq(g.locator('#scenery[data-modular]').count(),0,'the whole new engine is off')
        p.wait(500);eq(eye.moved(),0,key);wan_flag(f,g,not off,key);playing(g);assert eye.moved()>1,key
    eq(g.evaluate("v=>[localStorage[v+'scene'],localStorage[v+'motion']]",VIEW),['pacific','immersive']);eq(p.err,[],'page errors')
@test('SCN-03 Leave stops it in the same step, also while its video is still on the way','fail','pass')
def _(b):
    for late in(False,True):
        f,p,g,eye=scene_day(b);held=[]
        if late:p.c.route('**/bg*.mp4*',lambda r:held.append(r))
        scene(p,'pacific');(g.wait_for_selector('#scenery video',state='attached') if late else playing(g))
        r=g.evaluate("()=>{const v=document.querySelector('#scenery video');FitcoShell.freezeLeave().catch(()=>{});return {left:document.querySelectorAll('#scenery video,#scenery img').length,paused:v.paused,src:v.getAttribute('src')}}");eq(r,{'left':0,'paused':True,'src':None},'late' if late else 'playing')
        if late:
            p.wait(300);assert held
            for r in held:
                try:r.continue_()
                except Exception:pass
        g.mouse.click(200,300);g.evaluate("document.dispatchEvent(new Event('visibilitychange'))");p.wait(900);eq(g.locator('#scenery video,#scenery img').count(),0,'nothing comes back');eq(eye.moved(),0);eq(p.err,[],'page errors');p.c.close()
@test('SCN-04 another person on this phone never inherits it, and signing out ends it','fail','pass')
def _(b):
    f,p,g,eye=scene_day(b);scene(p,'pacific');playing(g)
    r=g.evaluate("""()=>{const old=document.querySelector('#scenery video'),em='second.person@example.test',me=JSON.parse(localStorage['fitco-me']),own=JSON.parse(localStorage['fitco-owner-v2']);localStorage['fitco-me']=JSON.stringify({...me,email:em});dispatchEvent(new StorageEvent('storage',{key:'fitco-me'}));
      return {old:old.isConnected,paused:old.paused,src:old.getAttribute('src'),any:document.querySelectorAll('#scenery video').length}}""");eq(r,{'old':False,'paused':True,'src':None,'any':0});p.wait(700);eq(g.locator('#scenery video').count(),0);eq(p.err,[],'page errors')
@test('SCN-05 AMOLED and black at night are pure black, with nothing left running, and it returns after','fail','pass')
def _(b):
    f,p,g,eye=scene_day(b);only_background(g);scene(p,'pacific');playing(g);scene(p,'pacific',t='amoled');p.wait(400);eq(eye.black(),0,'every pixel');eq(g.locator('#scenery *').count(),0);scene(p,'pacific');playing(g)
    night=lambda on:g.evaluate("on=>{localStorage['fitco-early']='true';localStorage['fitco-black-hours']=JSON.stringify(on?['13:00','15:00']:['21:00','06:00']);dispatchEvent(new StorageEvent('storage',{key:'fitco-theme'}))}",on)
    night(True);p.wait(400);eq(eye.black(),0,'scheduled black');eq(g.locator('#scenery *').count(),0);night(False);g.wait_for_selector('#scenery img',state='attached',timeout=1000);playing(g);assert eye.moved()>1;eq(p.err,[],'page errors')
@test('SCN-06 rests after a real minute; touches inside Food keep it going; the waking tap still works','fail','pass')
def _(b):
    f,p,g,eye=scene_day(b);scene(p,'pacific');g.locator('nav [data-go=food]').click();playing(g);on=lambda:g.evaluate("!document.querySelector('#scenery video').paused")
    p.wait(40000);g.mouse.move(200,400);g.mouse.wheel(0,200);p.wait(30000);eq(on(),True,'70 s in, touched inside Food at 40 s')   # the scroll lands in the Food frame
    p.wait(31500);eq(on(),False,'rests a minute after the last touch');only_background(g);eq(eye.moved(),0,'frozen');only_background(g,False)
    g.locator('nav [data-go=workout]').click();p.wait(700);eq(route(g),'workout','the tap did its job');eq(on(),True,'and woke it');eq(p.err,[],'page errors')
@test('SCN-07 a refused, broken or frozen video becomes its still picture; no picture leaves the plain color; nothing is drawn live','fail','pass')
def _(b):
    f,p,g,eye=scene_day(b);only_background(g);g.evaluate("()=>{window.__play=HTMLMediaElement.prototype.play}")
    def still(why):g.wait_for_function("!document.querySelector('#scenery video')&&document.querySelector('#scenery img')?.naturalWidth>0",timeout=20000);eq(g.locator('#scenery canvas').count(),0,why);eq(eye.moved(),0,why)
    g.evaluate("()=>{HTMLMediaElement.prototype.play=()=>Promise.reject(new DOMException('no','NotAllowedError'))}");scene(p,'pacific');still('refused');g.evaluate("()=>{HTMLMediaElement.prototype.play=window.__play}")
    p.c.route('**/bg*.mp4*',lambda r:r.fulfill(status=200,content_type='video/mp4',body=b'not a video'));scene(p,'orbit');still('broken');p.c.unroute('**/bg*.mp4*')
    scene(p,'pacific');playing(g);g.evaluate("()=>{const v=document.querySelector('#scenery video');Object.defineProperty(v,'playbackRate',{set(){}, get(){return 0}});Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype,'playbackRate').set.call(v,0)}");still('says it plays, but is frozen')
    p.c.route(re.compile(r'\.(mp4|webp)\?scene'),lambda r:r.abort());scene(p,'orbit');p.wait(900);eq(g.locator('#scenery *').count(),0);assert g.evaluate("getComputedStyle(document.querySelector('#scenery')).backgroundColor") is not None;eq(p.err,[],'page errors')
@test('SCN-08 the picked background moves with no connection, piece by piece, and a damaged file is refused','fail','pass')
def _(b):
    f,p,g,eye=scene_day(b);p.wait(2500);phone=p.c.storage_state();p.c.close();H.real=os.path.abspath(A.app)
    try:
        c=context(b,f,service_workers='allow',storage_state=phone,w=390,h=844);q=new_test_page(c);err=[];q.on('pageerror',lambda e:err.append(str(e)[:200]));q.goto(B);q.evaluate("navigator.serviceWorker.register('sw.js').then(()=>navigator.serviceWorker.ready)");q.wait_for_function("!!navigator.serviceWorker.controller",timeout=30000);q.reload();q.wait_for_timeout(4500)
        P=lambda s,m='immersive':q.evaluate("([v,s,m])=>{localStorage[v+'scene']=s;localStorage[v+'motion']=m;localStorage['fitco-theme']='dark';dispatchEvent(new StorageEvent('storage',{key:'fitco-theme'}))}",[VIEW,s,m]);kept=lambda:q.evaluate("(async()=>{const n=(await caches.keys()).find(k=>k.startsWith('cut-tracker-verified-'));return (await (await caches.open(n)).keys()).map(r=>r.url.split('/').pop()).filter(u=>u.includes('?scene=1')).sort()})()")
        two=lambda s:q.evaluate("s=>{const e=FitSceneList.scenes[s];return [e.loop+'?scene=1',e.still+'?scene=1'].sort()}",s)
        P('orbit');playing(q,20000);q.wait_for_timeout(400);eq(kept(),two('orbit'));P('pacific');playing(q,20000);q.wait_for_timeout(400);eq(kept(),two('pacific'),'one background is kept, not two')
        r=q.evaluate("async()=>{const u=FitSceneList.scenes.pacific.loop+'?scene=1&pick=99999',part=await fetch(u,{headers:{Range:'bytes=100-199'}}),b=await part.arrayBuffer(),all=await (await fetch(u)).arrayBuffer(),bad=await fetch(u,{headers:{Range:'bytes=99999999-'}});const A=new Uint8Array(all).slice(100,200),B=new Uint8Array(b);return [part.status,B.length,A.every((x,i)=>x===B[i]),bad.status,all.byteLength]}");eq(r[:4],[206,100,True,416]);eq(r[4],os.path.getsize(A.app+'/'+two('pacific')[0].split('?')[0]) if two('pacific')[0].startswith('bg') else r[4])
        c.set_offline(True);q.goto(B);q.wait_for_timeout(5500);playing(q,15000);e=Eye(b,q);only_background(q);assert e.moved()>1,'moves offline'
        P('meadow');q.wait_for_timeout(1500);eq(q.locator('#scenery canvas').count(),0,'never picked before: plain, not drawn live');P('pacific');playing(q,15000);eq(kept(),two('pacific'),'the kept one survives the try');c.set_offline(False)
        # A file that does not match its fingerprint is never shown or saved, and the good one stays.
        c.route('**/bg1.mp4*' if two('orbit')[0]=='bg1.mp4?scene=1' else '**/bg-orbit-3d.mp4*',lambda r:r.fulfill(status=200,content_type='video/mp4',body=b'x'*5000));P('orbit');q.wait_for_timeout(2500);eq(q.locator('#scenery video').count(),0,'refused');assert set(two('pacific'))<=set(kept()),kept();eq(err,[],'page errors')
    finally:H.real=None
@test('SCN-09 sixty quick changes leave one picture, one video and an untouched workout','fail','pass')
def _(b):
    f,p,g,eye=scene_day(b);enter(p,2);draft=p.js("JSON.stringify(dd())");ids=g.evaluate("Object.keys(FitSceneList.scenes)")
    for i in range(60):scene(p,ids[i%len(ids)],t=('dark','light')[i%2])
    scene(p,'pacific');playing(g);eq(g.evaluate("[document.querySelectorAll('#scenery video').length,document.querySelectorAll('#scenery img').length,document.querySelectorAll('#scenery canvas').length,document.querySelectorAll('video').length]"),[1,1,0,1]);eq(p.js("JSON.stringify(dd())"),draft);eq(p.err,[],'page errors')
READ="""(()=>{const out=[];for(const [e,need] of [[document.querySelector('#page .eyebrow'),4.5],[document.querySelector('#page h1'),0],[document.querySelector('#screen')?.textContent.trim()?document.querySelector('#screen'):[...document.querySelectorAll('header *')].find(e=>e.children.length===0&&e.textContent.trim()==='The Fit Company'),0]]){if(!e||!e.textContent.trim())continue;const r=document.createRange();r.selectNodeContents(e);const b=r.getBoundingClientRect();const S=getComputedStyle(e),z=parseFloat(S.fontSize);out.push({t:e.textContent.trim().slice(0,20),need:need||(z>=24||z>=18.66&&+S.fontWeight>=700?3:4.5),x:b.left,y:b.top,w:b.width,h:b.height,c:getComputedStyle(e).color.match(/[\\d.]+/g).map(Number).slice(0,3)})}return out})()"""
# The test server cannot jump inside a video, so the same bytes are loaded whole first. Every jump is checked.
WHOLE="async()=>{const v=document.querySelector('#scenery video'),b=await (await fetch(v.currentSrc)).blob(),n=v.cloneNode();document.querySelector('#probe')?.remove();n.id='probe';n.removeAttribute('src');n.loop=false;n.preload='auto';n.style.opacity='1';n.src=URL.createObjectURL(b);v.after(n);await new Promise((r,x)=>{n.onloadeddata=r;n.onerror=()=>x(Error('cannot decode'))});return n.duration}"
JUMP="async t=>{const v=document.querySelector('#probe');await new Promise(r=>{v.onseeked=()=>requestAnimationFrame(()=>requestAnimationFrame(r));v.currentTime=t});return v.currentTime}"
def readable(g,eye,s,t,moments=6,again=2):
    """Words that sit straight on the picture, at several moments of the loop. The faintest 5% of the picture behind them counts."""
    LONG='How was the whole day today, Beta?';g.wait_for_timeout(700);g.evaluate("t=>{document.querySelector('#page>h1').textContent=t}",LONG);g.wait_for_timeout(150)   # greetings can be 40 characters
    W=g.evaluate(READ);assert W
    if t=='dark':   # nothing may lie over the words: their brightest dots are the color they should have
        for x in eye.q.evaluate("""async([t,W,vw])=>{const i=new Image();i.src='data:image/png;base64,'+t;await i.decode();const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(i,0,0);const k=i.width/vw;return W.map(w=>{const d=x.getImageData(w.x*k|0,w.y*k|0,Math.max(1,w.w*k|0),Math.max(1,w.h*k|0)).data;let m=0;for(let p=0;p<d.length;p+=4)m=Math.max(m,d[p]+d[p+1]+d[p+2]);return [w.t,Math.round(100*m/(w.c[0]+w.c[1]+w.c[2]))]})}""",[eye.shot(),W,g.viewport_size['width']]):assert x[1]>=88,(s,'something dims',x)
    g.evaluate("document.head.insertAdjacentHTML('beforeend','<style id=nowords>*{color:transparent!important;-webkit-text-fill-color:transparent!important;text-shadow:none!important;transition:none!important}</style>')");g.wait_for_timeout(150);D=g.evaluate(WHOLE);low=99;seen=[];bad=None
    for k in range(moments):
        at=D*(k+.5)/moments;got=g.evaluate(JUMP,at);assert abs(got-at)<.1,('jump',got,at);seen.append(eye.shot())
        for x in eye.q.evaluate("""async([t,W,vw])=>{const i=new Image();i.src='data:image/png;base64,'+t;await i.decode();const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(i,0,0);const k=i.width/vw,f=v=>(v/=255)<=.03928?v/12.92:((v+.055)/1.055)**2.4,L=(r,g,b)=>.2126*f(r)+.7152*f(g)+.0722*f(b);
            return W.map(w=>{const d=x.getImageData(w.x*k|0,w.y*k|0,Math.max(1,w.w*k|0),Math.max(1,w.h*k|0)).data,a=[],m=L(...w.c);for(let p=0;p<d.length;p+=4){const l=L(d[p],d[p+1],d[p+2]);a.push((Math.max(l,m)+.05)/(Math.min(l,m)+.05))}a.sort((p,q)=>p-q);return [w.t,w.need,Math.round(a[a.length*.05|0]*100)/100]})}""",[seen[-1],W,g.viewport_size['width']]):
            bad=bad or (x if x[2]<x[1] else None);low=min(low,x[2])
    g.evaluate("document.querySelector('#nowords').remove();document.querySelector('#probe').remove()")
    if g.evaluate("document.querySelector('#page>h1').textContent")!=LONG and again:return readable(g,eye,s,t,moments,again-1)   # the app wrote its own greeting meanwhile: look again
    assert not bad,(s,t,g.viewport_size['width'],bad)
    assert max(eye.diff(seen[0],x) for x in seen[1:])>(0 if s=='ekgAccent' else .05),(s,'really different moments')   # one thin line on a small screen
    return low
def restart_step(eye,g,file):
    """Decoded frames of the shipped file: how much of the picture the restart changes, next to the biggest normal step."""
    return eye.q.evaluate("""async src=>{const v=document.createElement('video');v.muted=true;v.src=src;await new Promise((r,n)=>{v.onloadeddata=r;v.onerror=()=>n(Error('cannot decode'))});const c=document.createElement('canvas');c.width=200;c.height=436;const x=c.getContext('2d',{willReadFrequently:true}),D=v.duration,F=1/24;
        const at=async t=>{v.currentTime=t;await new Promise(r=>v.onseeked=()=>setTimeout(r,45));x.drawImage(v,0,0,200,436);return x.getImageData(0,0,200,436).data};const ch=(a,b)=>{let n=0;for(let i=0;i<a.length;i+=4)if(Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]))>14)n++;return 100*n/(a.length/4)};
        let normal=0;for(let k=0;k<32;k++){const t=D*(k+.3)/32;normal=Math.max(normal,ch(await at(t+F/2),await at(t+F*1.5)))}return [normal,ch(await at(D-F/2),await at(F/2)),D]}""","data:video/mp4;base64,"+__import__('base64').b64encode(open(A.app+'/'+file,'rb').read()).decode())
def whole_scene(p,g,eye,s,least):
    """Everything one new background has to prove, on the screen itself."""
    row=g.evaluate("s=>FitSceneList.scenes[s]",s)
    for t in('dark','light'):
        scene(p,'classic',t=t);scene(p,s,t=t);playing(g);eq(g.evaluate("document.querySelector('#scenery video').currentSrc.split('/').pop().split('?')[0]"),row['loop']);only_background(g);best=max(eye.moved() for _ in range(3));only_background(g,False);assert best>=least,(s,t,'moves',best)
        low=readable(g,eye,s,t)
        if t=='dark':g.set_viewport_size({'width':320,'height':640});p.wait(200);low=min(low,readable(g,eye,s,t));g.set_viewport_size({'width':390,'height':844})
        print('         ',s,t,'moves',best,'% words',low,flush=True)
    n,r,d=restart_step(eye,g,row['loop']);assert r<=n+6,(s,'restart',r,'normal',n);assert d<=(16.1 if s=='gearOrbit' else 10),d
    scene(p,'classic');only_background(g);scene(p,s,'subtle');playing(g);eq(g.evaluate("document.querySelector('#scenery video').playbackRate"),.55);g.emulate_media(reduced_motion='reduce');p.wait(300);eq(eye.moved(),0,s+' less motion');eq(g.locator('#scenery img').count(),1);g.emulate_media(reduced_motion='no-preference')
    p.c.route('**/'+row['loop']+'*',lambda r:r.abort());scene(p,'classic');scene(p,s);p.wait(1200);eq(g.locator('#scenery video').count(),0);assert g.evaluate("document.querySelector('#scenery img').naturalWidth")>0,'falls back to its own still';eq(eye.moved(),0);p.c.unroute('**/'+row['loop']+'*')
    scene(p,s,t='amoled');p.wait(400);eq(eye.black(),0,s+' pure black');only_background(g,False);print('          ',s,'restart',round(r,2),'normal',round(n,2),flush=True)
@test('SCN-R2-RAIN Rain on Glass: moves, readable, joins up, rests, falls back and goes black','fail','pass')
def _(b):f,p,g,eye=scene_day(b);whole_scene(p,g,eye,'rain',.8);eq(p.err,[],'page errors')
@test('SCN-R2-REST the other eight redrawn backgrounds: the same proof','fail','pass')
def _(b):
    f,p,g,eye=scene_day(b)
    for s,least in(('pacific',3),('aurora',1),('orbit',1.2),('nebula',.6),('volcano',2),('chalk',.6),('gearOrbit',1.5)):whole_scene(p,g,eye,s,least)
    eq(p.err,[],'page errors')
@test('SCN-R2-RETIRED Midnight Ocean and Glacier: gone from the menu, saved choice untouched, the old ones back when the switch is off','fail','pass')
def _(b):
    f,p,g,eye=scene_day(b)
    for s in('redwoods','mistyPeaks','stormClouds'):
        scene(p,s);playing(g);eq(g.evaluate("document.querySelector('#scenery video').currentSrc.includes(FitSceneList.scenes.pacific.loop)"),True,s);eq(g.evaluate("v=>localStorage[v+'scene']",VIEW),s,'never rewritten')
    for s in('midnight','glacier'):
        scene(p,s);playing(g);eq(g.evaluate("document.querySelector('#scenery video').currentSrc.includes(FitSceneList.scenes.pacific.loop)"),True);eq(g.evaluate("v=>localStorage[v+'scene']",VIEW),s)
        wan_flag(f,g,False,'modularScenes');p.wait(500);eq(g.evaluate("document.documentElement.dataset.scene"),s,'the live app still has it');assert g.locator('#scenery canvas').count()>0;eq(g.evaluate("v=>localStorage[v+'scene']",VIEW),s);wan_flag(f,g,True,'modularScenes');p.wait(400)
    eq(g.evaluate("['midnight','glacier','gym','gymActive','redwoods','mistyPeaks','stormClouds'].filter(k=>k in FitSceneList.choices())"),[]);eq(p.err,[],'page errors')
@test('SCN-R2-GREETING the shade behind the greeting never changes its size or place, for every greeting','fail','pass')
def _(b):
    f,p,g,eye=scene_day(b,flags={**SCENES,'freshGreetings':True});scene(p,'orbit');p.wait(900);assert g.locator('#page>h1.fresh-welcome').count()==1
    size="""()=>{const el=document.querySelector('#page>h1'),was=el.innerHTML,out=[];for(const m of FitGreetingData.messages){FitGreetings.paint(el,FitGreetings.message(m,'ABCDEFGHIJK'));FitGreetings.fit(el);const r=el.getBoundingClientRect();out.push([getComputedStyle(el).fontSize,Math.round(r.top),Math.round(r.height)].join())}el.innerHTML=was;return out}"""
    for w in(320,390):
        g.set_viewport_size({'width':w,'height':760});p.wait(250);g.evaluate("document.querySelector('#scenery').setAttribute('data-modular','')");on=g.evaluate(size);g.evaluate("document.querySelector('#scenery').removeAttribute('data-modular')");off=g.evaluate(size);g.evaluate("document.querySelector('#scenery').setAttribute('data-modular','')");assert len(on)>100;eq(on,off,w)
    eq(p.err,[],'page errors')
for _s,_n,_least in(('cityNight','City at night',1.2),('molecularDrift','Molecular Drift',1),('lavaFlow','Lava flow',3)):
    @test('SCN-R3-'+_s+' '+_n+': moves, readable, joins up, rests, falls back and goes black','fail','pass')
    def _(b,s=_s,least=_least):f,p,g,eye=scene_day(b);whole_scene(p,g,eye,s,least);eq(p.err,[],'page errors')
for _s,_n,_least in(('embers','Glowing Embers',.3),('ekgAccent','EKG',.1)):
    @test('SCN-REC-'+_s+' '+_n+', recorded: moves, readable, joins up, rests, falls back and goes black','fail','pass')
    def _(b,s=_s,least=_least):f,p,g,eye=scene_day(b);whole_scene(p,g,eye,s,least);eq(g.locator('#scenery canvas').count(),0,'nothing drawn live');eq(p.err,[],'page errors')
@test('SCN-REC-SAME the recorded two look the same as the live drawing, and the EKG follows the accent','fail','pass')
def _(b):
    f,p,g,eye=scene_day(b);only_background(g)
    for s,t,accent in(('embers','dark',''),('embers','light',''),('ekgAccent','dark','orange'),('ekgAccent','dark','blue'),('ekgAccent','light','crimson')):
        g.evaluate("a=>{localStorage['fitco-accent']=a}",accent);scene(p,'classic','off',t);scene(p,s,'off',t);g.wait_for_function("document.querySelector('#scenery img')?.naturalWidth>0");p.wait(400);new=eye.shot()
        wan_flag(f,g,False,'modularScenes');g.wait_for_selector('#scenery:not([data-modular]) canvas');p.wait(400);old=eye.shot();wan_flag(f,g,True,'modularScenes');p.wait(400)
        d=eye.diff(old,new);assert d<.5,(s,t,accent,d);print('          ',s,t,accent,'differs on',d,'%',flush=True)
        if accent=='blue':assert eye.diff(new,orange)>.2,'another accent really is another color'
        orange=new
    g.evaluate("localStorage['fitco-accent']='orange'");scene(p,'ekgAccent');playing(g);g.evaluate("window.__v=document.querySelector('#scenery video')");c="getComputedStyle(document.querySelector('#scenery video').parentNode.querySelector('div')).backgroundColor";was=g.evaluate(c)
    g.evaluate("localStorage['fitco-accent']='emerald'");scene(p,'ekgAccent');p.wait(300);assert g.evaluate(c)!=was;assert g.evaluate("window.__v===document.querySelector('#scenery video')"),'a new accent does not start the loop again';eq(p.err,[],'page errors')
@test('SC-R1 modular background switch: Embers still looks the same, pure AMOLED and workout draft','fail','pass')
def _(b):
    f,p,g=daily(b,flags={**STILL,'sceneMotion':True,'modularScenes':False},w=390,h=844,at='14:00')
    def theme(t):
        g.evaluate("t=>{localStorage['fitco-theme']=t;dispatchEvent(new StorageEvent('storage',{key:'fitco-theme'}))}",t);p.wait(350)
    def flag(v):
        f.flags['modularScenes']=v
        g.evaluate("v=>{const f=JSON.parse(localStorage['fitco-flags']);f.modularScenes=v;localStorage['fitco-flags']=JSON.stringify(f);dispatchEvent(new Event('fitco-flags'))}",v);p.wait(600)
    g.evaluate("v=>{localStorage[v+'scene']='embers';localStorage[v+'motion']='off'}",VIEW)
    theme('dark')
    pixels=lambda:g.evaluate("[...document.querySelectorAll('#scenery canvas')].map(c=>c.toDataURL())")
    eye=Eye(b,g);only_background(g);p.wait(300);original=pixels();assert original;live=eye.shot();only_background(g,False)
    def same(why):only_background(g);p.wait(400);d=eye.diff(live,eye.shot());only_background(g,False);assert d<.5,(why,d)
    enter(p,2);draft=p.js("JSON.stringify(dd())")
    flag(True);g.wait_for_selector('#scenery[data-modular] img');same('the same still with modular mode')
    theme('amoled');eq(g.evaluate("document.querySelector('#scenery').children.length"),0)
    eq(g.evaluate("getComputedStyle(document.querySelector('#scenery')).backgroundColor"),'rgb(0, 0, 0)')
    theme('dark');g.wait_for_selector('#scenery[data-modular] img');same('the same still restored')
    flag(False);g.wait_for_selector('#scenery:not([data-modular]) canvas');eq(pixels(),original)
    eq(g.evaluate("v=>[localStorage[v+'scene'],localStorage[v+'motion']]",VIEW),['embers','off'])
    eq(p.js("JSON.stringify(dd())"),draft);eq(p.err,[],'page errors')

FROST_MISS="""()=>{const f=[...document.querySelectorAll('#panes>iframe')].find(x=>!x.hidden),d=f.contentDocument,b=f.getBoundingClientRect(),P=[...document.querySelectorAll('#frost i')].map(e=>e.getBoundingClientRect()),S='.card.glass,.hero[data-card],.ex,.day,.panel,.datebar,.tabs,.qbar,.sig,.box,.bar-save,.card',bad=[];let n=0;for(const e of d.querySelectorAll(S)){if(e.parentElement.closest(S)||!e.checkVisibility())continue;const q=e.getBoundingClientRect();if(q.width<8||q.height<8||q.bottom<0||q.top>f.contentWindow.innerHeight)continue;n++;if(!P.some(p=>Math.abs(p.x-q.x-b.x)<1&&Math.abs(p.y-q.y-b.y)<1&&Math.abs(p.width-q.width)<1&&Math.abs(p.height-q.height)<1))bad.push(e.className)}return [n,bad]}"""
@test('CG-01 clear glass: the background is never blurred as a whole, and every card has its own frost wherever the page is scrolled','fail','pass')
def _(b):
    f,p,g=daily(b,flags={**STILL,'sceneMotion':True,'modularScenes':True,'glassUI':True,'liquidGlass':True,'dailyBurn':True},w=390,h=844,at='14:00')
    veil=lambda:g.evaluate("getComputedStyle(document.querySelector('#scenery'),':after').backdropFilter")
    for r in('food','workout','cut','program','food'):
        go(p,r,1100);eq(veil(),'none',r)
        for y in(0,140,430,900,60):
            g.evaluate("y=>[...document.querySelectorAll('#panes>iframe')].find(x=>!x.hidden).contentWindow.scrollTo(0,y)",y);p.wait(320);n,bad=g.evaluate(FROST_MISS);eq(bad,[],(r,y));assert n>0 or y,(r,y,n)
    for r in('more','today'):go(p,r,600);eq(veil(),'none',r);eq(g.evaluate("document.querySelector('#frost').hidden"),True,r+' has its own glass')
    go(p,'food',700);g.evaluate("localStorage['fitco-theme']='amoled';dispatchEvent(new StorageEvent('storage',{key:'fitco-theme'}))");p.wait(500);eq(g.evaluate("document.querySelector('#frost').hidden"),True,'black has none')
    g.evaluate("localStorage['fitco-theme']='dark';dispatchEvent(new StorageEvent('storage',{key:'fitco-theme'}))");p.wait(500);eq(g.evaluate(FROST_MISS)[1],[])
    g.emulate_media(contrast='more');p.wait(500);eq(g.evaluate("document.querySelector('#frost').hidden"),True,'more contrast: solid cards');g.emulate_media(contrast='no-preference');p.wait(400)
    wan_flag(f,g,False,'clearGlass');p.wait(600);eq(g.evaluate("document.querySelector('#frost').hidden"),True);assert 'blur' in veil(),'off: the earlier frosted background';eq(p.err,[],'page errors')
MOVING={**STILL,'stillBackground':False,'sceneMotion':True,'glassUI':True,'liquidGlass':True,'welcomeMotion':True,'finishing':True,'askCoach':True}
def pulls(g):
    c=g.context.new_cdp_session(g)
    def pull(x,y,far,steps=10,wait=16,rest=0):
        c.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':x,'y':y}]})
        for i in range(1,steps+1):c.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{'x':x,'y':y+far*i/steps}]});g.wait_for_timeout(wait)
        g.wait_for_timeout(rest);c.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
    return pull
def motion_to(p,g,m):g.evaluate("([v,m])=>{localStorage[v+'motion']=m;dispatchEvent(new StorageEvent('storage',{key:'fitco-theme'}))}",[VIEW,m]);p.wait(300)
@test('MOT-01 a pop-up in the shell: slides, follows a finger, comes back from a small pull, closes from a big one, and the app closes it at once','fail','pass')
def _(b):
    f,p,g=daily(b,flags=MOVING,w=390,h=844);motion_to(p,g,'immersive');pull=pulls(g);d=g.locator('#dialog');box=lambda:g.evaluate("(()=>{const q=document.querySelector('#dialog').getBoundingClientRect();return [q.x,q.y,q.height]})()");is_open=lambda:g.evaluate("document.querySelector('#dialog').open")
    go(p,'more',500);g.evaluate("FitcoShell.go('prefs')");p.wait(60);assert 'mo-up' in g.evaluate("getComputedStyle(document.querySelector('#dialog')).animationName"),'slides in';p.wait(700);x,y,h=box()
    pull(x+110,y+14,70,rest=160);p.wait(600);eq(is_open(),True,'small pull');eq(round(box()[1]),round(y),'back where it was')
    pull(x+110,y+300,200);p.wait(300);eq(is_open(),True,'a pull that starts in the middle is only scrolling')
    q=g.locator('#close').bounding_box();pull(q['x']+20,q['y']+20,200);p.wait(300);eq(is_open(),True,'starting on a button never drags')
    g.evaluate("document.querySelector('#dialog').scrollTop=0");p.wait(100);pull(x+110,y+14,260);eq(is_open(),False,'closed for the app at once');p.wait(500);eq(g.evaluate("getComputedStyle(document.querySelector('#dialog')).display"),'none')
    g.evaluate("FitcoShell.go('prefs')");p.wait(700);eq(round(box()[1]),round(y),'opens in the right place again');g.evaluate("document.querySelector('#close').click()");eq(is_open(),False);tab=g.locator('nav button').first;tab.click();p.wait(700);eq(g.evaluate("document.documentElement.dataset.view"),'today','nothing that is leaving catches a tap');eq(p.err,[],'page errors')
@test('MOT-02 food sheets and workout windows: same pull, the leaving picture can never be pressed, found or counted','fail','pass')
def _(b):
    f,p,g=daily(b,flags=MOVING,w=390,h=844);motion_to(p,g,'immersive');pull=pulls(g);go(p,'food',900);x=food(g);x.locator('#qbar .btn').first.click();p.wait(800)
    s=x.locator('.sheet').bounding_box();pull(s['x']+90,s['y']+10,190);p.wait(60);eq(x.evaluate("document.querySelectorAll('.sheet-wrap:not(.mo-ghost)').length"),0,'closed at once')
    got=x.evaluate("(()=>{const e=document.querySelector('.mo-ghost');return e&&[e.inert,e.getAttribute('aria-hidden'),e.querySelectorAll('[id],[data-act],[name],[data-food]').length]})()");assert got in(None,[True,'true',0]),got;p.wait(500);eq(x.locator('.mo-ghost').count(),0,'gone')
    go(p,'workout',900);y=fit(g);y.locator('[data-guide]').first.click();p.wait(700);m=y.locator('#ovl .modal,#fx .fx-card').first.bounding_box();pull(m['x']+80,m['y']+10,220);p.wait(600);eq(y.evaluate("document.querySelector('#ovl').hidden&&!document.querySelector('#fx')"),True);eq(p.err,[],'page errors')
@test('MOT-03 Motion off and less motion: pop-ups appear and go at once; off brings back the earlier corners; a pull still works','fail','pass')
def _(b):
    f,p,g=daily(b,flags=MOVING,w=390,h=844);still=lambda:g.evaluate("[getComputedStyle(document.querySelector('#dialog')).animationName,FitMotion.moves()]")
    motion_to(p,g,'off');go(p,'more',500);g.evaluate("FitcoShell.go('prefs')");p.wait(40);eq(still(),['none',False]);q=g.locator('#dialog').bounding_box();pulls(g)(q['x']+110,q['y']+14,260);p.wait(40);eq(g.evaluate("[document.querySelector('#dialog').open,getComputedStyle(document.querySelector('#dialog')).display]"),[False,'none'])
    motion_to(p,g,'immersive');g.emulate_media(reduced_motion='reduce');p.wait(300);g.evaluate("FitcoShell.go('prefs')");p.wait(40);eq(still(),['none',False]);g.evaluate("document.querySelector('#close').click()");g.emulate_media(reduced_motion='no-preference');p.wait(200)
    wan_flag(f,g,False,'springMotion');p.wait(400);g.evaluate("FitcoShell.go('prefs')");p.wait(60);assert 'mo-' not in still()[0],still();eq(g.evaluate("[document.documentElement.hasAttribute('data-spring'),FitMotion.moves()]"),[False,False]);eq(p.err,[],'page errors')
@test('MOT-04 a tab change is one movement, not two','fail','pass')
def _(b):
    f,p,g=daily(b,flags=MOVING,w=390,h=844);motion_to(p,g,'immersive');names=[]
    for r in('food','more','cut','today'):g.evaluate("k=>FitcoShell.go(k)",r);p.wait(50);names+=g.evaluate("document.getAnimations().filter(a=>a.playState==='running'&&a.effect.target?.closest?.('#panes,#page')&&!a.effect.target.closest('#scenery')).map(a=>a.animationName||a.id)");p.wait(600)
    eq([n for n in names if n=='surface240'],[],'the old nudge');assert 'wa-go' in names,names;eq(p.err,[],'page errors')
@test('MM-01 muscle map: counts main sets from saved workouts, Monday to today and last 7 days, every program, and writes nothing','fail','pass')
def _(b):
    f,p,g=daily(b,flags={**STILL,'glassUI':True,'finishing':True},w=390,h=844);[lift(p,a,100) for a in(12,6,3,0)];p.wait(900);want=lambda frm:p.js("JSON.stringify((()=>{const o={};for(const s of sessions){if(ymd(+s.ts)<'%s')continue;for(const x of s.sets)if(x.k==='m'&&+x.r>0)for(const m of (exOf(x.ex)?.m||[x.m]))o[m]=(o[m]||0)+1}return o})())"%frm)
    p.js("(sessions[0].sets.push({...sessions[0].sets[0],k:'d',i:9},{...sessions[0].sets[0],i:8,r:0}),1)")   # a drop set and an empty set are not hard sets
    before=g.evaluate("JSON.stringify(localStorage)");go(p,'muscles',1200);rows=lambda:g.evaluate("Object.fromEntries([...document.querySelectorAll('button.mm-row')].map(b=>[b.dataset.muscle,parseInt(b.querySelector('span').textContent)]).filter(x=>x[1]))")
    planned=json.loads(p.js("JSON.stringify(weeklyPlan().d)"));eq(json.loads(p.js("JSON.stringify(muscleWeek('2020-01-01','2030-01-01').plan)")),planned,'actual program targets')
    for muscle,count in planned.items():
        desc=g.evaluate("m=>[...document.querySelectorAll('button.mm-row')].find(b=>b.dataset.muscle===m)?.querySelector('small')?.textContent",muscle)
        assert desc and str(count)+' planned' in desc,(muscle,count,desc)
    week,seven=g.evaluate("[FitMuscles.span(new Date().toLocaleDateString('sv-SE'),'week').from,FitMuscles.span(new Date().toLocaleDateString('sv-SE'),'7').from]");eq(rows(),json.loads(want(week)),'this week');g.click('[data-mm-days="7"]');p.wait(200);eq(rows(),json.loads(want(seven)),'seven days');assert sum(rows().values())>0
    g.locator('.mm-m[data-muscle=Chest]').first.dispatch_event('click');p.wait(300);eq(g.evaluate("document.querySelector('button.mm-row[aria-expanded=true]').dataset.muscle"),'Chest');assert g.locator('.mm-more').count()==1
    eq(g.evaluate("JSON.stringify(localStorage)"),before,'nothing saved');eq(g.evaluate("[...document.querySelectorAll('#progressSwitch button')].map(b=>b.textContent+(b.getAttribute('aria-pressed')==='true'?'*':''))").count('Muscles*'),1);eq(g.evaluate(NAMELESS),[]);eq(g.evaluate("document.documentElement.scrollWidth<=innerWidth"),True)
    for w in(320,360,390):
        g.set_viewport_size({'width':w,'height':740});p.wait(300);assert g.evaluate("(s=>s.scrollWidth<=s.clientWidth)(document.querySelector('#progressSwitch'))"),('no tab cut off',w);eq(g.evaluate("new Set([...document.querySelectorAll('#progressSwitch button')].map(b=>Math.round(b.getBoundingClientRect().top))).size"),1,('tabs on one line',w));eq(g.evaluate("[...document.querySelectorAll('button.mm-row,.mm-top button,#progressSwitch button')].filter(b=>b.getBoundingClientRect().height<44).length"),0,'finger size')
    eq(p.err,[],'page errors')
@test('MM-02 muscle map follows the switch, the Workouts module, Essential mode and sign-out','fail','pass')
def _(b):
    f,p,g=daily(b,flags={**STILL,'glassUI':True},w=390,h=844);has=lambda:g.evaluate("[...document.querySelectorAll('#progressSwitch button')].some(b=>b.dataset.go==='muscles')");view=lambda:g.evaluate("document.documentElement.dataset.view")
    go(p,'muscles',1000);eq((has(),view()),(True,'muscles'));wan_flag(f,g,False,'muscleMap');p.wait(900);assert view()!='muscles' or not g.locator('.muscles').count(),'leaves the screen';go(p,'cut',700);eq(has(),False);eq(p.js("JSON.stringify(muscleWeek('2020-01-01','2030-01-01'))"),'null')
    wan_flag(f,g,True,'muscleMap');p.wait(500);wan_flag(f,g,False,'workouts');p.wait(900);go(p,'cut',700);eq(has(),False,'no Workouts');wan_flag(f,g,True,'workouts');p.wait(600);wan_flag(f,g,True,'essentialMode');p.wait(700);go(p,'cut',600);eq(has(),False,'Essential');eq(p.err,[],'page errors')
@test('PL-01 plates: the button is only on lifts that take plates, starts from the next set, never changes an entry, and remembers the gym','fail','pass')
def _(b):
    f,p,g=daily(b,flags={**STILL,'glassUI':True,'finishing':True},w=390,h=844);lift(p,7,185);go(p,'workout',900);x=fit(g)
    eq(p.js("JSON.stringify(dayExercises().map((e,i)=>!!document.querySelector('[data-plates=\"'+i+'\"]')))"),p.js("JSON.stringify(dayExercises().map(e=>!e.bw&&!!FitPlates.kind(e.name)))"))
    i=p.js("dayExercises().findIndex(e=>FitPlates.kind(e.name)==='barbell')");assert i>=0;w=x.locator('article').nth(i).locator('input[data-f=w]');w.nth(0).fill('185');x.locator('article').nth(i).locator('input[data-f=r]').nth(0).fill('8');w.nth(1).fill('225');p.wait(300);draft=p.js("JSON.stringify(dd())")
    x.locator(f'[data-plates="{i}"]').click();p.wait(300);eq(x.input_value('#pl-w'),'225','the next set that is not done');assert '45 × 2' in x.inner_text('#pl-out');x.fill('#pl-w','187');t=x.inner_text('#pl-out');assert '185 lb' in t and '190 lb' in t,t;x.fill('#pl-w','abc');assert 'Enter a weight' in x.inner_text('#pl-out');x.fill('#pl-w','20');assert 'Lighter than the bar' in x.inner_text('#pl-out');x.click('[data-pl="5"]')
    x.fill('#pl-w','115');x.locator('.pl-gear summary').click();x.locator('[data-pl-have="35"]').uncheck(force=True);assert '35' not in x.locator('.pl-say b').first.inner_text();x.select_option('#pl-bar','35');p.wait(150);assert 'with a 35 lb bar' in x.inner_text('#pl-out');x.locator('#m-act [data-act=cancel]').click();p.wait(400)
    eq(p.js("JSON.stringify(dd())"),draft,'entries untouched');x.locator(f'[data-plates="{i}"]').click();p.wait(300);eq((x.input_value('#pl-bar'),x.is_checked('[data-pl-have="35"]')),('35',False),'remembered');x.locator('#m-act [data-act=cancel]').click();p.wait(300)
    wan_flag(f,g,False,'plateLoader');go(p,'today',400);go(p,'workout',700);eq(x.locator('[data-plates]:visible').count(),0,'off');wan_flag(f,g,True,'plateLoader');p.wait(300);assert x.locator('[data-plates]:visible').count()>0;eq(p.js("JSON.stringify(dd())"),draft);eq(p.err,[],'page errors')
@test('SC-R2 retired and redrawn choices retain saved preferences, gear and orbit distinct','fail','pass')
def _(b):
    f,p,g=daily(b,flags={**STILL,'sceneMotion':True,'modularScenes':True},w=390,h=844,at='14:00')
    def pick(id):
        g.evaluate("([v,id])=>{localStorage[v+'scene']=id;localStorage[v+'motion']='off';localStorage['fitco-theme']='dark';dispatchEvent(new StorageEvent('storage',{key:'fitco-theme'}))}",[VIEW,id])
        p.wait(350)
    scene=lambda:g.evaluate("document.documentElement.dataset.scene")
    saved=lambda:g.evaluate("v=>localStorage[v+'scene']",VIEW)
    still=lambda:g.evaluate("document.querySelector('#scenery .scene-still')?.getAttribute('src')")
    for retired in ['midnight','glacier']:
        pick(retired);eq(scene(),'pacific');eq(saved(),retired);assert still().startswith('still-pacific-3d.webp?')
    for id in ['pacific','aurora','rain','orbit','nebula','volcano','chalk','gearOrbit']:
        pick(id);eq(scene(),id);eq(saved(),id);assert still().startswith('still-'+id+'-3d'+('-v2' if id=='chalk' else '')+'.webp?')
    pick('volcano')
    f.flags['modularScenes']=False
    g.evaluate("()=>{const f=JSON.parse(localStorage['fitco-flags']);f.modularScenes=false;localStorage['fitco-flags']=JSON.stringify(f);dispatchEvent(new Event('fitco-flags'))}");p.wait(500)
    eq(scene(),'pacific');eq(saved(),'volcano')
    f.flags['modularScenes']=True
    g.evaluate("()=>{const f=JSON.parse(localStorage['fitco-flags']);f.modularScenes=true;localStorage['fitco-flags']=JSON.stringify(f);dispatchEvent(new Event('fitco-flags'))}");p.wait(500)
    eq(scene(),'volcano');eq(saved(),'volcano');eq(p.err,[])

def nudge(p,x,name,text='',days=None,time=None,date=None):
    x.locator('[data-act=nudgeNew]').click();p.wait(250);x.fill('#nd-name',name);x.fill('#nd-text',text)
    if days is not None:x.click('[data-kind=week]');[x.click(f'[data-day="{d}"]') for d in days]
    if date:x.fill('#nd-date',date)
    if time:h,m=time;x.select_option('[data-ndtime][data-part=h]',str(h));x.select_option('[data-ndtime][data-part=m]',str(m));x.select_option('[data-ndtime][data-part=ap]','pm')
    x.click('#nd-save');p.wait(500)
@test('NDG-01 Coaches Nudge: each one is its own, also at the same minute','fail','pass')
def _(b):
    f=Fake(flags={**STILL,'coachNudge':True});f.can=['payload','nudges','drift'];p=Eater(b,f,w=390,h=844,at='14:00',push=True);p.setup('ul');p.fsetup();g=p.pg;g.evaluate("FitcoShell.go('today')");p.wait(500);g.evaluate("FitcoShell.go('notifications')");p.wait(900);x=food(g);tomorrow=p.fj("addDays(todayStr(),1)")
    nudge(p,x,'Weigh In Tomorrow','Get the scale out tonight.',time=(9,0));nudge(p,x,'Stretch','Ten minutes.',time=(9,0));nudge(p,x,'Meal prep','Cook chicken.',days=[0,3],time=(5,30));nudge(p,x,'Steps',days=[1],time=(9,0),text='');names=lambda:x.locator('.nudge b').all_inner_texts();eq(sorted(names()),['Meal prep','Steps','Stretch','Weigh In Tomorrow'])
    p.wait(1500);sent=lambda:{n['name']:n for n in f.subs[-1]['settings'].get('nudges',[])};n=sent();eq((n['Weigh In Tomorrow']['time'],n['Stretch']['time'],n['Meal prep']['days'],n['Steps']['days'],len({v['id'] for v in n.values()})),('21:00','21:00',[0,3],[1],4));today=p.fj('todayStr()');eq(n['Stretch'],{'id':n['Stretch']['id'],'name':'Stretch','text':'Ten minutes.','time':'21:00','date':today})
    row=lambda name:x.locator('.nudge',has_text=name);row('Stretch').locator('.nudge-open').click();p.wait(300);x.fill('#nd-name','Stretch more');x.locator('.sheet-head [data-act=closeSheet]').click();p.wait(300)
    if x.locator('#nd-name').count():p.wait(600)
    assert 'Stretch more' not in names(),'closing without Save changes nothing';row('Stretch').locator('.nudge-open').click();p.wait(300);x.fill('#nd-text','Hips.');x.fill('#nd-date',tomorrow);x.click('#nd-save');p.wait(1500);m=sent();eq((m['Stretch']['text'],m['Stretch']['date'],m['Weigh In Tomorrow']==n['Weigh In Tomorrow'],m['Meal prep']==n['Meal prep']),('Hips.',tomorrow,True,True),'only the changed one')
    row('Meal prep').locator('.check').click();p.wait(1500);eq('Meal prep' in sent(),False,'paused');row('Steps').locator('.nudge-open').click();p.wait(300);x.click('#nd-delete');p.wait(300);x.locator('.sheet .btn.danger').last.click();p.wait(1500);eq(sorted(names()),['Meal prep','Stretch','Weigh In Tomorrow']);g.reload();p.wait(4500);g.evaluate("FitcoShell.go('notifications')");p.wait(900);x=food(g);eq(sorted(names()),['Meal prep','Stretch','Weigh In Tomorrow'],'kept');eq(row('Meal prep').locator('.check').get_attribute('aria-checked'),'false');row('Meal prep').locator('.check').click();p.wait(1500);eq('Meal prep' in sent(),True,'back on')
    x.locator('[data-act=nudgeNew]').click();p.wait(300);save=lambda:(x.click('#nd-save'),p.wait(150),x.inner_text('#nd-msg'))[-1];eq(save(),'Give it a name.');x.fill('#nd-name','<img src=x onerror=parent.__hit=1>');x.select_option('[data-part=h][data-ndtime]','1');x.select_option('[data-part=ap][data-ndtime]','pm');assert 'already passed' in save();x.click('[data-kind=week]');eq(save(),'Choose at least one day.');x.click('[data-day="6"]');x.click('#nd-save');p.wait(700);eq(x.locator('#nudge-form').count(),0,'saved');eq((g.evaluate('window.__hit||0'),len(names())),(0,4),'words are only words')
    eq(g.evaluate("[document.documentElement.scrollWidth<=innerWidth]"),[True]);rows=[r for r in f.tabs['CT_Settings'] if str(r[0]).startswith('nudge_')];eq(len(rows),5,'one line for each, the deleted one empty');eq(p.err,[],'page errors')
@test('NDG-02 Coaches Nudge: an older server, no notifications, quiet hours, workouts only, and off','fail','pass')
def _(b):
    f=Fake(flags={**STILL,'coachNudge':True});p=Eater(b,f,at='14:00',push=True);p.setup('ul');p.fsetup();g=p.pg;g.evaluate("FitcoShell.go('today')");p.wait(500);go=lambda:(g.evaluate("FitcoShell.go('notifications')"),p.wait(900),food(g))[-1];x=go();nudge(p,x,'Late one',time=(11,0));p.wait(1200);assert 'server still needs its update' in x.inner_text('#nudges'),x.inner_text('#nudges')
    p.fj("(localStorage.setItem('ct_quiet',JSON.stringify({quiet:{on:true,start:'22:00',end:'06:00'}})),render(),1)");p.wait(300);assert 'Inside your quiet hours' in x.inner_text('#nudges');g.evaluate("localStorage.setItem('ct_push','off')");p.fj('(render(),1)');assert 'notifications are off here' in x.inner_text('#nudges')
    p.fj("(CoachAlerts.heard(['nudges']),1)");f.flags['coachNudge']=False;g.evaluate("localStorage.setItem('ct_push','on')");g.reload();p.wait(4500);x=go();eq(x.locator('#nudges').count(),0,'off: gone');p.wait(800);eq('nudges' in f.subs[-1]['settings'],False,'and nothing about it is sent');assert any(str(r[0]).startswith('nudge_') and r[1] for r in f.tabs['CT_Settings']),'the saved ones stay for later'
    h=Fake(flags={'combined':True,'nutrition':False,'weight':False,'photos':False,'workouts':True,'coachNudge':True});h.can=['nudges'];q=Phone(b,h,at='14:00',push=True);q.setup('ul');q.pg.evaluate("FitcoShell.go('workoutAlerts')");q.wait(1800);y=q.pg.frame_locator('#workout-alerts');y.locator('[data-act=nudgeNew]').click();q.wait(300);y.locator('#nd-name').fill('Gym bag');y.locator('#nd-save').click();q.wait(1800);eq([n['name'] for n in h.subs[-1]['settings']['nudges']],['Gym bag'],'works for somebody with workouts only');eq((p.err,q.err),([],[]),'page errors')
@test('NDG-03 paused edits stay paused and uncommitted saves keep their draft; midnight intent survives','fail','pass')
def _(b):
    f=Fake(flags={**STILL,'coachNudge':True});f.can=['payload','nudges','drift'];p=Eater(b,f,w=390,h=844,at='00:01',push=True);p.setup('ul');p.fsetup();g=p.pg;g.evaluate("FitcoShell.go('notifications')");p.wait(900);x=food(g)
    # A fresh upgraded phone can show the one-time Nudge release information over this screen.
    if x.locator('#fx[role=dialog]').is_visible():
        eq(x.locator('#fx h2').inner_text(),"What's new in 3.2.51.270102",'unexpected information dialog')
        eq(x.locator('#fx li').all_inner_texts(),["Nineteen normally-on tools are grouped under Standard tools in People & features.", "Saved choices, permissions and personal preferences remain unchanged."],'current release notes')
        x.locator('#fx-ok').click();x.locator('#fx').wait_for(state='hidden')
    nudge(p,x,'Paused','Old text',days=[1],time=(9,0));nudge(p,x,'Other','Unchanged',days=[1],time=(9,0))
    row=lambda name:x.locator('.nudge',has_text=name);row('Paused').locator('.check').click();eq(row('Paused').locator('.check').get_attribute('aria-checked'),'false')
    row('Paused').locator('.nudge-open').click();x.fill('#nd-text','New text');x.click('#nd-save');eq(x.locator('#nudge-form').count(),0);eq(row('Paused').locator('.check').get_attribute('aria-checked'),'false','editing paused does not resume')
    row('Paused').locator('.nudge-open').click();x.fill('#nd-text','Draft after quota')
    p.fj("(()=>{const original=Storage.prototype.setItem;window.__restoreNudge=()=>Storage.prototype.setItem=original;Storage.prototype.setItem=function(k,v){if(k===LS_DB)throw new DOMException('Synthetic quota','QuotaExceededError');return original.call(this,k,v)}})()")
    try:
        x.click('#nd-save');assert 'Could not save' in x.inner_text('#nd-msg');eq(x.locator('#nd-text').input_value(),'Draft after quota');eq(x.locator('#nudge-form').count(),1)
        assert 'Nudge saved' not in x.locator('#toast').inner_text()
        eq(p.fj("FitNudges.list(readNudgeMap()).find(n=>n.name==='Paused').text"),'New text')
    finally:p.fj("window.__restoreNudge()")
    x.click('#nd-save');eq(x.locator('#nudge-form').count(),0);eq(row('Paused').locator('.check').get_attribute('aria-checked'),'false')
    p.fj("(()=>{const n={id:'late1',name:'Late reminder',text:'Synthetic only',time:'23:50',on:true,date:addDays(todayStr(),-1)};TrackerStore.batch(()=>CT.updatesettings(FitNudges.row(n)),{verifyWrites:true});render();refreshReminders();})()")
    eq(p.fj("CoachAlerts.forServer().nudges.some(n=>n.id==='late1')"),True,'prior civil day still expresses intent')
    assert 'Passed' not in row('Late reminder').inner_text();eq(row('Late reminder').locator('.check').get_attribute('aria-checked'),'true')
    eq(x.locator('.nudge',has_text='Other').locator('.nudge-open').inner_text().endswith('Unchanged'),True)
    eq(p.err,[],'page errors')
def drifter(b,at,push=True,said='',extra='',**k):
    f=Fake(flags={**STILL,'smartDrift':True});f.can=['payload','nudges','drift'];f.said=said;p=Eater(b,f,at=at,push=push,**k);p.setup('ul');p.fsetup();g=p.pg;p.fj("CT.updatesettings({drift_on:'1',training_days:'0,1,2,3,4,5,6'%s})"%extra);fresh(p);g.evaluate("FitcoShell.go('today')");p.wait(800);return f,p,g
def ate(p,kcal,protein,meal='lunch'):p.fj("(CT.addentry({day:todayStr(),meal:'%s',grams:100,food:{id:'d%d',name:'Secret stew',p100:%s,c100:0,f100:%s,kcal100:%s}}),1)"%(meal,kcal,min(protein,100),0,min(kcal,900)))
note=lambda g:(g.evaluate("FitcoShell.go('today')"),g.wait_for_timeout(700),g.inner_text('#drift-note') if g.locator('#drift-note').count() else '')[-1]
@test('DRF-01 Smart Drift sends plain numbers, only after a confirmed sync, and nothing private','fail','pass')
def _(b):
    f,p,g=drifter(b,'15:00');leave(p);d=f.drifts[-1];t=p.fj('CT.getday(todayStr()).targets');eq(set(d)-{'token'},{'on','day','time','tz','rules','endpoint','at'});eq(set(d['day']),{'date','phase','maint','kcal','kcalGoal','protein','proteinGoal','foods','supper','train','session'});eq((d['time'],d['tz'],d['day']['foods'],d['day']['train'],d['day']['session'],d['day']['proteinGoal'],d['day']['kcalGoal']),('18:00','America/Chicago',0,True,'none',round(t['proteinMin']),round(max(t['kcal'],t.get('kcalHigh') or 0))))
    n=len(f.drifts);f.fail=lambda q,u,path:500 if 'sheets' in u.netloc and q.method!='GET' else None;ate(p,600,40);p.fj('syncNow("action")');p.wait(1500);leave(p);eq(len(f.drifts),n,'food that is not in the Sheet yet is not sent');f.fail=None;p.fj('syncNow("retry")');p.wait(3500);leave(p);d=f.drifts[-1];eq((len(f.drifts)>n,d['day']['kcal'],d['day']['foods']),(True,600,1));assert 'stew' not in json.dumps(f.drifts).lower() and 'example.com' not in json.dumps(f.drifts) and SID not in json.dumps(f.drifts)
    p.fj("(CT.updatetargets('cut',{kcal:2100,kcalHigh:'',proteinMin:150,proteinMax:160,carbs:240}),CT.switchphase('maintenance',addDays(todayStr(),5)),1)");p.fj('syncNow("action")');p.wait(2500);leave(p);eq((f.drifts[-1]['day']['kcalGoal'],f.drifts[-1]['day']['proteinGoal'],f.drifts[-1]['day']['phase']),(2100,150,'cut'),'changed targets count from the next look');g.evaluate("FitcoShell.setSchedule([(new Date().getDay()+1)%7])");p.wait(2500);p.fj('syncNow("action")');p.wait(1500);leave(p);eq(f.drifts[-1]['day']['train'],False,'and so does the schedule');g.evaluate("FitcoShell.setSchedule([0,1,2,3,4,5,6])");p.wait(2500)
    enter(p,2);p.wait(10500);leave(p);eq(f.drifts[-1]['day']['session'],'started','a workout under way');n=len(f.drifts);fresh(p);leave(p);eq(len(f.drifts),n,'the same numbers are not sent again')
    g.evaluate("FitcoShell.go('notifications')");p.wait(900);x=food(g);x.click('[data-act=driftToggle]');p.wait(1500);leave(p);d=f.drifts[-1];eq(set(d)-{'token'},{'on','cancelId','cancelThrough'});eq(d['on'],False,'turned off: the server is told to forget');assert d['cancelThrough']>=max(x.get('at',0) for x in f.drifts) and re.fullmatch(r'[A-Za-z0-9_-]{1,80}',d['cancelId']);eq(p.err,[],'page errors')
@test('DRF-02 Smart Drift on Today: once, only when no phone could say it, and quiet when all is well','fail','pass')
def _(b):
    f,p,g=drifter(b,'18:40',push=False);t=note(g);assert 'Nothing logged today' in t and 'workout is still open' in t,t;eq(g.locator('#drift-note').count(),1);ate(p,1400,60);ate(p,400,90,'snack');fresh(p);t=note(g);assert 'workout is still open' in t and 'Nothing' not in t,('the food is logged now',t)
    g.click('#drift-note [data-go=workout]');p.wait(700);eq(route(g),'workout');note(g);g.click('#drift-note [data-go=driftSeen]');p.wait(700);eq(note(g),'');g.reload();p.wait(4500);eq(note(g),'','not again today')
    f,p,g=drifter(b,'17:40',push=False);eq(note(g),'','before the chosen time');f,p,g=drifter(b,'18:40',push=True,said='sent');eq(note(g),'','a phone alert already said it');f,p,g=drifter(b,'18:40',push=True);eq(note(g),'','the alert may still come')
    f,p,g=drifter(b,'18:40',push=True,said='quiet');fresh(p);leave(p);assert 'Nothing logged' in note(g),'the phone could not say it';f,p,g=drifter(b,'18:40',push=False,said='fine');leave(p);p.wait(400);eq(note(g),'','the check found nothing wrong')
    f,p,g=drifter(b,'18:40',push=False,extra=",drift_no:'session'");ate(p,1500,140);ate(p,300,1,'supper');p.fj("(localStorage.removeItem('ct_drift'),1)");fresh(p);eq(note(g),'','on track');p.fj("(Object.values(T('FoodEntries')).forEach(e=>CT.deleteentry(e.id)),1)");fresh(p);eq(note(g),'','one look a day: later changes add nothing');eq(p.err,[],'page errors')
@test('DRF-03 Smart Drift: skip a workout, pause a day, choose the rules, and off','fail','pass')
def _(b):
    f,p,g=drifter(b,'18:40',push=False,extra=",drift_no:'log,kcal,protein'",w=320,h=700);assert 'workout is still open' in note(g);plan=lambda:g.inner_text('#day-plan');g.click('.plan-skip');p.wait(900);assert 'skipped' in plan() and 'Undo' in plan(),plan();eq(note(g),'','nothing is open any more');fresh(p);leave(p);eq(f.drifts[-1]['day']['session'],'skipped');g.click('.plan-skip');p.wait(900);assert 'skipped' not in plan();assert 'workout is still open' in note(g)
    eq(g.evaluate("document.documentElement.scrollWidth<=innerWidth"),True);go=lambda:(g.evaluate("FitcoShell.go('notifications')"),p.wait(900),food(g))[-1];x=go();x.click('[data-act=driftSkip]');p.wait(700);eq(note(g),'','paused today');x=go();x.click('[data-act=driftSkip]');p.wait(600);x.evaluate("d=>{const e=document.querySelector('#dr-from');e.closest('details').open=true;for(const [id,v] of [['#dr-from',d[0]],['#dr-to',d[1]]]){const i=document.querySelector(id);i.value=v;i.dispatchEvent(new Event('change',{bubbles:true}))}}",p.fj("[addDays(todayStr(),-1),addDays(todayStr(),3)]"));p.wait(900);eq(note(g),'','away for a few days');fresh(p);leave(p);d=f.drifts[-1];eq((d['offFrom'],d['offTo']),tuple(p.fj("[addDays(todayStr(),-1),addDays(todayStr(),3)]")))
    x=go();x.click('[data-act=driftClear]');p.wait(700);assert 'workout is still open' in note(g);x=go();eq(x.locator('[data-act=driftRule]').count(),4);x.click('[data-act=driftRule][data-k=session]');p.wait(700);eq(note(g),'','that rule is off');eq(g.locator('.plan-skip').count(),0);f.flags['smartDrift']=False;g.reload();p.wait(4500);n=len(f.drifts);x=go();eq((x.locator('#drift').count(),note(g)),(0,''),'off: gone');fresh(p);leave(p);eq(len(f.drifts),n,'and silent');eq(p.err,[],'page errors')
@test('DRF-04 an alert opens Food or Workout','fail','pass')
def _(b):
    f,p,g=daily(b)
    for h,to in (('food','food'),('workout','workout')):g.goto('about:blank');g.goto(B+'#remind='+h);p.wait(5000);eq(route(g),to)
    eq(p.err,[],'page errors')

@test('321-01 default availability respects opt-in and the logo is static with website in Help','fail','pass')
def _(b):
    f,p,g=daily(b,flags={**STILL},w=340,h=760)
    eq(g.evaluate("[...['trainingWelcomeV2','gymFloorScene','coachNudge','smartDrift','askCoach','coachQuestions','coachWording'].map(k=>FitcoFlags.on(k))]"),[True,False,True,True,False,False,False])
    eq(g.evaluate("document.querySelector('#home').tagName"),'DIV');eq(g.locator('#home button,#home .ar').count(),0);g.locator('#home').click();eq(g.locator('#dialog[open]').count(),0)
    g.click('nav [data-go=more]');p.wait(500);link=g.locator('[data-row=website]');eq(link.get_attribute('href'),'https://fitco.jsho27.workers.dev');eq(link.get_attribute('rel'),'noopener noreferrer');assert link.is_visible()
    eq(g.evaluate("document.documentElement.scrollWidth<=innerWidth"),True);eq(getattr(f,'drifts',[]),[],'no Drift opt-in');assert not any(s.get('settings',{}).get('nudges') for s in getattr(f,'subs',[])),'no unsolicited nudges'
    eq(p.err,[],'page errors')

class Coach321(Coach):
    def handle(s,route):
        q=route.request;u=U.urlsplit(q.url)
        if u.netloc.startswith('fitco-push.') and q.method=='POST' and u.path=='/admin/flag':
            v=json.loads(q.post_data);s.calls=getattr(s,'calls',[]);s.calls.append((u.path,{k:a for k,a in v.items() if k!='token'}));s.rev=v['revision']+1
            if getattr(s,'reject_save',False):return route.fulfill(status=409,headers={'Access-Control-Allow-Origin':'*','content-type':'application/json'},body=json.dumps({'ok':False,'error':'Synthetic conflict'}))
            if v['on'] is None:s.flags.pop(v['key'],None)
            else:s.flags[v['key']]=v['on']
            return route.fulfill(status=200,headers={'Access-Control-Allow-Origin':'*','content-type':'application/json'},body=json.dumps({'ok':True,'flags':s.flags,'revision':s.rev}))
        return super().handle(route)

@test('321-02 self feature changes stay on the same person and retain controls on success and failure','fail','pass')
def _(b):
    f,p,g=daily(b,flags={**STILL},admin=True,cls=Coach321,w=390,h=844)
    g.click('nav [data-go=more]');p.wait(400);g.click('[data-row=people]');g.wait_for_selector('.pp-list [data-open="0"]');g.click('.pp-list [data-open="0"]')
    person=g.locator('.pp-person:not([hidden])');person.locator('[role=tab]',has_text='Look & tools').click()
    switch=lambda k:person.locator(f'[role=switch][data-fc-key="{k}"]')
    eq(switch('gymFloorScene').count(),0,'retired switch absent');a=switch('sceneMotion');eq(a.get_attribute('aria-checked'),'true');a.click();p.wait(700);assert person.is_visible();eq(a.get_attribute('aria-checked'),'false');eq(route(g),'more')
    a.click();p.wait(700);eq(a.get_attribute('aria-checked'),'true');assert person.is_visible()
    f.reject_save=True;a.click();p.wait(700);eq(a.get_attribute('aria-checked'),'true');assert 'Could not save' in person.locator('.fc-msg').inner_text();assert person.is_visible()
    eq(len([c for c in f.calls if c[0]=='/admin/flag']),3,'one write per tap');g.keyboard.press('Escape');p.wait(400);assert g.locator('.pp-list').is_visible();eq(p.err,[],'page errors')

class CoachStandard(Coach321):
    def handle(s,route):
        q=route.request;u=U.urlsplit(q.url)
        if u.netloc.startswith('fitco-push.') and q.method=='POST' and u.path=='/admin/users':
            now=int(time.time()*1000);mod={k:True for k in ('combined','nutrition','weight','photos','workouts')}
            who=lambda e,n,a,flags,rev:{'email':e,'name':n,'admin':a,'last':now,'apps':{},'flags':{**mod,**flags},'revision':rev,'versions':{},'sheet':''}
            return route.fulfill(status=200,headers={'Access-Control-Allow-Origin':'*','content-type':'application/json'},body=json.dumps({'ok':True,'users':[who(s.email,'Coach',True,s.flags,getattr(s,'rev',1)),who('sam@example.com','Sam',False,{'mealMacros':False},1)]}))
        return super().handle(route)

@test('FLAGS-19 standard tools are collapsed, searchable, and preserve per-person choices','fail','pass')
def _(b):
    keys='restTimer setChecks setCounter specialization focusMode daySwap recordTypes plateauGuide prCheers finishing workoutBar trainingWelcomeV2 freshGreetings mealMacros foodIdeas milestones muscleMap plateLoader signalAdvice'.split()
    f,p,g=daily(b,flags={**STILL,'mealMacros':False},admin=True,cls=CoachStandard,w=320,h=760)
    g.evaluate("FitcoShell.go('people')");g.wait_for_selector('.pp-list [data-open="0"]');g.click('.pp-list [data-open="0"]')
    person=g.locator('.pp-person:not([hidden])');switch=lambda k:person.locator(f'[role=switch][data-fc-key="{k}"]');find=person.locator('[data-pp-setting]')
    eq(sorted(person.locator('[data-standard-tools] [role=switch]').evaluate_all('a=>a.map(e=>e.dataset.fcKey)')),sorted(keys))
    eq(person.locator('details[data-standard-tools][open]').count(),0)
    for tab in ['Access','Food','Workout','Progress','Look & tools','Admin & safety']:
        person.locator('[role=tab]',has_text=tab).click();eq(person.locator('[data-standard-tools] [role=switch]:visible').count(),0,tab)
    assert switch('workerControls').is_visible();person.locator('[role=tab]',has_text='Access').click();assert switch('pauseEnhancements').is_visible();assert switch('nutrition').is_visible()
    find.fill('Meal totals');assert switch('mealMacros').is_visible();eq(switch('mealMacros').get_attribute('aria-checked'),'false');eq(person.locator('[data-standard-tools][open]').count(),1)
    eq(g.evaluate("FitcoFlags.on('mealMacros')"),False);eq([c for c in getattr(f,'calls',[]) if c[0]=='/admin/flag'],[],'opening and searching do not write')
    find.fill('');eq(person.locator('details[data-standard-tools][open]').count(),0)
    person.locator('[role=tab]',has_text='Food').click();person.locator('[data-panel]:visible [data-standard-tools] summary').click();assert switch('mealMacros').is_visible();eq(switch('mealMacros').get_attribute('aria-checked'),'false')
    find.fill('mealMacros');assert switch('mealMacros').is_visible();find.fill('');assert switch('mealMacros').is_visible(),'preserve manual expansion before search'
    person.locator('[data-fc-reset="mealMacros"]').click();p.wait(700);eq(switch('mealMacros').get_attribute('aria-checked'),'true');eq(g.evaluate("FitcoFlags.on('mealMacros')"),True);eq([c[1]['key'] for c in f.calls if c[0]=='/admin/flag'],['mealMacros']);eq([c[1]['on'] for c in f.calls if c[0]=='/admin/flag'],[None])
    person.locator('[data-back]').click();g.click('.pp-list [data-open="1"]');find.fill('Meal totals');eq(switch('mealMacros').get_attribute('aria-checked'),'false','other person retained explicit off')
    eq(len([c for c in f.calls if c[0]=='/admin/flag']),1);eq(g.evaluate('document.documentElement.scrollWidth<=innerWidth'),True);eq(p.err,[],'page errors')

@test('GREET-01 default-on fresh greeting fits all approved wording at 320px and is stable across tabs','fail','pass')
def _(b):
    f,p,g=daily(b,flags={**STILL},w=320,h=700)
    title=g.locator('#page h1.fresh-welcome');assert title.is_visible(),title.count()
    shown=title.inner_text()
    g.evaluate("FitcoShell.go('food')");p.wait(600);g.evaluate("FitcoShell.go('today')");p.wait(600);eq(title.inner_text(),shown,'stable while switching tabs')
    for w in (320,390,412):
        g.set_viewport_size({'width':w,'height':700});p.wait(200)
        widths=g.evaluate("""()=>{const el=document.querySelector('#page h1.fresh-welcome'),miss=[];for(const m of FitGreetingData.messages){const msg=FitGreetings.message(m,'ABCDEFGHIJK');FitGreetings.paint(el,msg);FitGreetings.fit(el);const size=getComputedStyle(el).fontSize;if(el.scrollWidth>el.clientWidth+1||!['12px','14px','16px','18px'].includes(size))miss.push([m.id,el.scrollWidth,el.clientWidth,size])}return miss}""")
        eq(widths,[],f'no clipped or off-scale greeting at {w}px')
    eq(p.err,[],'page errors')

@test('GREET-02 birthday is optional/private and holiday preference, emergency switch and custom messages survive','fail','pass')
def _(b):
    f,p,g=daily(b,flags={**STILL},w=320,h=700)
    g.evaluate("FitcoShell.go('prefs')");p.wait(500)
    prefs=g.locator('#content details',has_text='Welcome messages');prefs.locator('summary').click()
    eq(g.locator('#birthdayMonth').input_value(),'');eq(g.locator('#birthdayDay').input_value(),'')
    g.select_option('#birthdayMonth','2');g.select_option('#birthdayDay','29')
    eq(g.evaluate("JSON.parse(localStorage['"+VIEW+"greeting-birthday'])"),{'month':2,'day':29})
    g.click('#greetingHoliday');eq(g.evaluate("JSON.parse(localStorage['"+VIEW+"greeting-holiday'])"),False)
    g.click('#clearBirthday');eq(g.evaluate("localStorage.getItem('"+VIEW+"greeting-birthday')"),None)
    g.fill('[data-welcome="0"]','Custom greeting stays');g.keyboard.press('Tab')
    eq(g.locator('#greetingMode').input_value(),'own')
    g.click('#close');g.evaluate("FitcoShell.go('today')");p.wait(500)
    eq(g.locator('#page h1.fresh-welcome').count(),0)
    g.evaluate("(()=>{const f=JSON.parse(localStorage['fitco-flags']);f.freshGreetings=false;localStorage['fitco-flags']=JSON.stringify(f);dispatchEvent(new Event('fitco-flags'))})()");p.wait(500)
    eq(g.evaluate("JSON.parse(localStorage['fitco-greet'])[0]"),'Custom greeting stays')
    eq(g.locator('#page h1.fresh-welcome').count(),0);eq(p.err,[],'page errors')

@test('GREET-03 actual Today greeting clears a record after saved local history is corrected or undone','fail','pass')
def _(b):
    f,p,g=daily(b,flags={**STILL})
    # No real accounts or records: the app harness intercepts all network and uses an invented Sheet.
    # Seed a prior baseline, then the current saved log. The Today header consumes the same Reports rule.
    g.evaluate("""()=>{const day=Date.now(),set=w=>({ex:'greet-test',name:'Synthetic press',w,r:8,k:'m'});localStorage['cpb-sessions']=JSON.stringify([{id:'today',ts:day,sets:[set(110)]},{id:'baseline',ts:day-86400000,sets:[set(100)]}]);dispatchEvent(new Event('fit-workout-changed'))}""")
    p.wait(100)
    last=lambda:g.evaluate("JSON.parse(localStorage['"+VIEW+"greeting-history']).last")
    # Expanded and original messages use different ID prefixes; resolve the actual corpus category.
    category=lambda:g.evaluate("id=>window.FitGreetingData.messages.find(m=>m.id===id)?.category??null",last())
    eq(category(),'new_pr','confirmed PR greeting category')
    g.evaluate("""()=>{const log=JSON.parse(localStorage['cpb-sessions']);log[0].sets[0].w=90;localStorage['cpb-sessions']=JSON.stringify(log);dispatchEvent(new Event('fit-workout-changed'))}""")
    p.wait(100);eq(category(),'workout_completed','corrected record is a completed-workout greeting')
    g.evaluate("""()=>{localStorage['cpb-sessions']=JSON.stringify(JSON.parse(localStorage['cpb-sessions']).slice(1));dispatchEvent(new Event('fit-workout-changed'))}""")
    p.wait(100);assert category() is not None and category() not in ('new_pr','workout_completed'),last()
    eq(p.err,[],'page errors')

@test('GREET-MIX-01 opt-in local messages require confirmation, preserve edits and flag rollback','fail','pass')
def _(b):
    f,p,g=daily(b,flags={**STILL,'greetingMix':True},w=320,h=700)
    # Seed synthetic existing regular messages, not any real greeting.
    g.evaluate("""()=>{localStorage['fitco-greet']=JSON.stringify(Array(5).fill('Blue notebook time'));}""")
    g.evaluate("FitcoShell.go('prefs')");p.wait(500)
    prefs=g.locator('#content details',has_text='Welcome messages');prefs.locator('summary').click()
    g.select_option('#greetingMode','mix')
    assert g.locator('#mixVerify').is_visible()
    g.click('#close');g.evaluate("FitcoShell.go('today')");p.wait(500)
    title=g.locator('#page h1.fresh-welcome')
    assert title.is_visible();assert title.inner_text()!='Blue notebook time'
    g.evaluate("FitcoShell.go('prefs')");p.wait(300);g.locator('#content details',has_text='Welcome messages').locator('summary').click()
    g.click('#mixVerify');assert 'may now rotate' in g.locator('#mixNote').inner_text()
    slot=g.evaluate("(()=>{const h=new Date().getHours();return h>=3&&h<7?0:h>=7&&h<12?1:h>=12&&h<17?2:h>=17&&h<22?3:4})()")
    g.fill('[data-welcome="'+str(slot)+'"]','Hello, sample person');g.keyboard.press('Tab')
    eq(g.locator('#greetingMode').input_value(),'mix')
    eq(g.evaluate("localStorage.getItem('"+VIEW+"greeting-mode')"),'mix')
    eq(g.evaluate("JSON.parse(localStorage['fitco-greet'])["+str(slot)+"]"),'Hello, sample person')
    g.click('#close');g.evaluate("FitcoShell.go('today')");p.wait(500)
    shown=title.inner_text();g.evaluate("FitcoShell.go('food')");p.wait(400);g.evaluate("FitcoShell.go('today')");p.wait(400);eq(title.inner_text(),shown)
    assert 'Hello, sample person' not in g.evaluate("localStorage.getItem('"+VIEW+"greeting-history')")
    g.evaluate("(()=>{const f=JSON.parse(localStorage['fitco-flags']);f.greetingMix=false;localStorage['fitco-flags']=JSON.stringify(f);dispatchEvent(new Event('fitco-flags'))})()");p.wait(500)
    eq(g.evaluate("localStorage.getItem('"+VIEW+"greeting-mode')"),'mix')
    g.evaluate("FitcoShell.go('prefs')");p.wait(350);g.locator('#content details',has_text='Welcome messages').locator('summary').click()
    eq(g.locator('#greetingMode option[value=mix]').count(),0);eq(g.locator('#greetingMode').input_value(),'own')
    eq(p.err,[],'page errors');p.c.close()

def r1_target_fixture(b):
    f,p,g=daily(b,flags={'combined':True,'nutrition':True,'weight':True,'photos':True,'workouts':True,'smartTargets':True},w=390,h=844)
    p.openfood()
    p.c.set_offline(True)
    p.fj("""TrackerStore.batch(()=>{CT.updatetargets('cut',{kcal:1980,kcalHigh:null,proteinMin:140,proteinMax:null,carbs:220,fat:60});CT.updatesettings({fiber_g:'30'});
        const r=currentPhase();putRec('Phases',{...r,kcal:2400,kcalHigh:'',proteinMin:170,proteinMax:'',carbs:250,fat:80});})""")
    p.fj("UI.tab='diet';UI.tgPhase='cut';render()")
    return p,food(g)
@test('R1-M4 active form Save no-op, changed Save and no history rewrite','fail','pass')
def _(b):
    p,frame=r1_target_fixture(b)
    eq(frame.locator('#tg_kcal').input_value(),'2400')
    before=p.fj("JSON.stringify([T('Settings'),T('Phases'),QUEUE])")
    frame.locator('[data-act=saveTargets]').click()
    eq(p.fj("JSON.stringify([T('Settings'),T('Phases'),QUEUE])"),before,'unchanged Save has no write')
    frame.locator('#tg_fat').fill('65')
    frame.locator('[data-act=saveTargets]').click()
    eq(p.fj("[targetsFor(todayStr()).kcal,settingsTargets('cut').kcal,targetsFor(todayStr()).proteinMin]"),[2265,2265,170])
    eq(p.err,[],'page errors')
@test('R1-M6 malformed target and a stale Save preserve inputs and rows','fail','pass')
def _(b):
    p,frame=r1_target_fixture(b)
    before=p.fj("JSON.stringify([T('Settings'),T('Phases'),QUEUE])")
    for bad in ['6O','62,5','abc','-10','1e9']:
        frame.locator('#tg_fat').fill(bad);frame.locator('[data-act=saveTargets]').click()
        eq(frame.locator('#tg_fat').input_value(),bad)
        eq(frame.locator('#tg_fat').get_attribute('aria-invalid'),'true')
        eq(p.fj("JSON.stringify([T('Settings'),T('Phases'),QUEUE])"),before)
    frame.locator('#tg_fat').fill('65')
    p.fj("TrackerStore.batch(()=>putRec('Phases',{...currentPhase(),kcal:2440,carbs:260}))")
    changed=p.fj("JSON.stringify([T('Settings'),T('Phases'),QUEUE])")
    frame.locator('[data-act=saveTargets]').click()
    eq(frame.locator('#tg_fat').input_value(),'65')
    eq(p.fj("JSON.stringify([T('Settings'),T('Phases'),QUEUE])"),changed)
    eq(p.err,[],'page errors')
@test('R1-DS7 typing the exact 1200 floor raises carbs to 189','fail','pass')
def _(b):
    p,frame=r1_target_fixture(b)
    frame.locator('#tg_proteinMin').fill('60')
    frame.locator('#tg_fat').fill('23')
    frame.locator('#tg_kcal').fill('1200')
    eq(frame.locator('#tg_carbs').input_value(),'189')
    frame.locator('[data-act=saveTargets]').click()
    p.wait(400)
    eq(p.fj("[targetsFor(todayStr()).kcal,targetsFor(todayStr()).carbs]"),[1203,189])
    eq(p.err,[],'page errors')


@test('R1-AT lost DB commit preserves fiber, phase and queued uploads','fail','pass')
def _(b):
    p,frame=r1_target_fixture(b)
    before=p.fj("JSON.stringify([T('Settings'),T('Phases'),QUEUE])")
    frame.locator('#tg_carbs').fill('260')
    frame.locator('#fiberT').fill('40')
    p.fj("(()=>{const original=Storage.prototype.setItem;window.__r1Restore=()=>Storage.prototype.setItem=original;let drop=true;Storage.prototype.setItem=function(k,v){if(k===LS_DB&&drop){drop=false;return;}return original.call(this,k,v)}})()")
    try:
        frame.locator('[data-act=saveTargets]').click()
        assert 'Could not save' in frame.locator('#banner').inner_text()
        eq(p.fj("JSON.stringify([T('Settings'),T('Phases'),QUEUE])"),before)
    finally:
        p.fj("window.__r1Restore()")
    p.fj("(()=>{TrackerStore.restore();DB=TrackerStore.open();QUEUE=loadJSON(LS_Q)||[];META=loadJSON(LS_META)||{};})()")
    eq(p.fj("JSON.stringify([T('Settings'),T('Phases'),QUEUE])"),before,'reopened journal')
    eq(p.err,[],'page errors')


@test('R1-M3 actual range shifts both ends and the card shows the rounded change','fail','pass')
def _(b):
    p,frame=r1_target_fixture(b)
    p.fj("""TrackerStore.batch(()=>{const t=todayStr();CT.updatesettings({photo_anchor_date:t,smart_done:'',stall_slow_lb_wk:0.5,stall_fast_lb_wk:1.5,maintenance_days:''});CT.updatetargets('cut',{kcal:2000,kcalHigh:2100,proteinMin:160,proteinMax:null,carbs:205,fat:60});putRec('Phases',{...currentPhase(),startDate:addDays(t,-40)});
      for(let i=0;i<30;i++){const d=addDays(t,-i);CT.upsertdaily(d,{weight:150});if(!entriesFor(d).length)for(const meal of ['breakfast','lunch'])CT.addentry({day:d,meal,grams:100,food:{id:'r1-fixture',name:'Synthetic meal',p100:50,c100:80,f100:20}})}
    })""")
    p.fj("UI.tab='cut';render()")
    card=frame.locator('[data-card=smart]')
    assert '1,860–1,960' in card.inner_text() and '-140 kcal' in card.inner_text(),card.inner_text()
    card.locator('[data-act=smartApply]').click()
    eq(p.fj("[targetsFor(todayStr()).kcal,targetsFor(todayStr()).kcalHigh,settingsTargets('cut').kcalHigh]"),[1860,1960,1960])
    eq(p.err,[],'page errors')


@test('R1-C1 Save repairs historical calorie mismatch and matching Save has no writes','fail','pass')
def _(b):
    p,frame=r1_target_fixture(b)
    p.fj("""TrackerStore.batch(()=>{const t=todayStr();CT.updatesettings({photo_anchor_date:t,smart_done:'',stall_slow_lb_wk:0.5,stall_fast_lb_wk:1.5,maintenance_days:''});CT.updatetargets('cut',{kcal:2000,kcalHigh:null,proteinMin:160,proteinMax:null,carbs:205,fat:60});putRec('Phases',{...currentPhase(),startDate:addDays(t,-40)});
      for(let i=0;i<30;i++){const d=addDays(t,-i);CT.upsertdaily(d,{weight:150});if(!entriesFor(d).length)for(const meal of ['breakfast','lunch'])CT.addentry({day:d,meal,grams:100,food:{id:'r1-c1-fixture',name:'Synthetic meal',p100:50,c100:80,f100:20}})}
      putRec('Settings',{key:'cut_kcal',value:'2003'});putRec('Phases',{...currentPhase(),kcal:2003});
    })""")
    p.fj("UI.tab='diet';UI.tgPhase='cut';render()")
    eq(frame.locator('#tg_kcal').input_value(),'2003')
    assert 'tap Save to use 2,000' in frame.locator('#tg_break').inner_text()
    eq(p.fj("smartSuggestion().change"),0)
    assert 'Review your calorie and macro targets' in p.fj("smartSuggestion().why")
    foodQueue=lambda:p.fj("JSON.stringify(QUEUE.filter(o=>o.tab==='FoodEntries'))")
    pending=foodQueue();assert len(json.loads(pending))>0,'synthetic food uploads are pending'
    save=lambda:(frame.locator('[data-act=saveTargets]').click(),p.wait(500))
    save()
    eq(p.fj("[targetsFor(todayStr()).kcal,settingsTargets('cut').kcal]"),[2000,2000],'repair effective phase and defaults')
    eq(foodQueue(),pending,'unrelated food queue kept')
    eq(p.fj("(()=>{const s=smartSuggestion();return [s.kcal,s.newKcal,s.change]})()"),[2000,1860,-140],'Smart Targets uses repaired effective target')
    version=lambda:p.fj("JSON.stringify([T('Settings'),T('Phases'),QUEUE,localStorage.getItem(LS_DB),localStorage.getItem(LS_Q)])")
    before=version();save();eq(version(),before,'matching Save has no writes')
    eq(p.err,[],'page errors')



# ---- ARCH-01: read paths and explicit booking materialization ----
ARCH_BOOKING="""(()=>{const t=todayStr();T('Bookings')['arch-one']={id:'arch-one',name:'Synthetic oats',meal:'breakfast',grams:100,startDate:t,endDate:t,days:'all',kcal100:300,p100:10,c100:50,f100:5};return 'bk_arch-one_'+t})()"""
ARCH_STATE="""()=>JSON.stringify([DB,QUEUE,localStorage.getItem(LS_DB),localStorage.getItem(LS_Q)])"""
@test('ARCH-01 Today and Coach reads leave scheduled food and pending uploads alone','fail','pass')
def _(b):
    f,p,g=daily(b,flags={**STILL,'coachQuestions':True,'plannedMeals':False},w=390,h=844)
    p.c.set_offline(True)
    result=p.fj("""(()=>{const id=%s, snap=%s, before=snap(), day=todayStr();
      const c1=coachData(),c2=coachData(),v1=TrackerBridge.snapshot(),v2=TrackerBridge.snapshot();
      const unchanged=snap()===before, prior=QUEUE.length;
      CT.getday(day);const saved=JSON.stringify([DB,QUEUE]);CT.getday(day);
      return {answers:[c1.food.days.find(d=>d.day===day)?.kcal,c2.food.days.find(d=>d.day===day)?.kcal,v1.day.totals.kcal,v2.day.totals.kcal],unchanged,food:!!T('FoodEntries')[id],uploads:QUEUE.filter(o=>o.key===id).length,added:QUEUE.length-prior,once:saved===JSON.stringify([DB,QUEUE])}
    })()"""%(ARCH_BOOKING,ARCH_STATE))
    eq(result,{'answers':[300,300,300,300],'unchanged':True,'food':True,'uploads':1,'added':1,'once':True})
    eq(g.evaluate('innerWidth'),390,'mobile viewport');eq(p.err,[],'page errors')
@test('ARCH-01 Smart Drift waits until scheduled food is saved and synced','fail','pass')
def _(b):
    f,p,g=drifter(b,'15:00',w=390,h=844)
    # A real hidden page has BOTH hidden=true and visibilityState='hidden'.
    # The shared leave() helper only fakes hidden, inadvertently firing the
    # legitimate foreground sync/materializeAll command in this assertion.
    def drift_leave():
        p.fj("(()=>{Object.defineProperty(document,'hidden',{value:true,configurable:true});Object.defineProperty(document,'visibilityState',{value:'hidden',configurable:true});try{document.dispatchEvent(new Event('visibilitychange'))}finally{delete document.hidden;delete document.visibilityState}return 1})()")
        p.wait(900)
    food(g).wait_for_function("()=>__t('QUEUE.length===0&&!SYNC.pending')",timeout=30000)
    p.fj('CoachAlerts.tellSoon()');drift_leave();n=len(f.drifts)
    id=p.fj(ARCH_BOOKING)
    eq(p.fj("QUEUE.length"),0,'settled queue before a virtual booking')
    before=p.fj("("+ARCH_STATE+")()")
    p.fj('CoachAlerts.tellSoon()');drift_leave()
    eq(len(f.drifts),n,'no synthetic push about an unmaterialized food')
    eq(p.fj("("+ARCH_STATE+")()"),before,'the Drift read did not save')
    p.fj('CT.getday(todayStr())');p.fj('syncNow("action")')
    food(g).wait_for_function("()=>__t('QUEUE.length===0&&!SYNC.pending')",timeout=30000)
    p.fj('CoachAlerts.tellSoon()');drift_leave()
    assert len(f.drifts)>n,'confirmed food did not reach the pretend Worker'
    eq((f.drifts[-1]['day']['foods'],f.drifts[-1]['day']['kcal']),(1,300))
    eq(len([r for r in f.tabs['CT_FoodEntries'][1:] if r and r[0]==id]),1,'one exact Sheet row')
    eq(p.err,[],'page errors')

# ---- ARCH-02 / SYNC-02: real save, journal, queue, fake Sheet ----
RENAME_PROBE="""(()=>{openModal('Rename','<input id="m-pgname">',[{id:'cancel',label:'Cancel'},{id:'dorename',label:'Save',cls:'pri'}],{id:PROGS.active,type:'rename'});$('#m-pgname').value=%s;$('#m-act [data-act=dorename]').click()})()"""
IMPORT_PROBE="""(()=>{importData={program:{days:clone(PG)},state:clone(state),settings:clone(settings),notes:{},sessions:[{id:'arch-import',ts:Date.now()-90*864e5,program:PROGS.active,block:1,cycle:1,week:1,easy:false,day:PG[0].key,dayName:'Synthetic',sets:[{ex:PG[0].ex[0].id,name:PG[0].ex[0].name,m:'Chest',k:'m',i:0,w:111,r:5,bw:0}]}]};doImport()})()"""
def wait_workout_sync(p):
    fit(p.pg).wait_for_function("()=>__t('queue.length===0&&!flushing&&!loading&&!settingUp')",timeout=30000)
@test('ARCH-02 atomic rename, unchanged save and later Sheet readback','fail','pass')
def _(b):
    f=Fake(flags=dict(FLAGS));p=Phone(b,f,w=390,h=844);p.setup('ul');wait_workout_sync(p)
    name=p.js('meta().name');before=p.js("localStorage.getItem('tfc-revision')")
    p.js(RENAME_PROBE%json.dumps(name));eq(p.js("localStorage.getItem('tfc-revision')"),before,'unchanged Save')
    p.c.set_offline(True)
    out=p.js("""(()=>{const real=Storage.prototype.setItem;try{Storage.prototype.setItem=function(k,v){if(k==='tfc-pending-write')throw new DOMException('full','QuotaExceededError');return real.call(this,k,v)};%s;return [meta().name,JSON.parse(localStorage['tfc-programs']).list[PROGS.active].name,queue.length,!$('#ovl').hidden,$('#m-pgname').value]}finally{Storage.prototype.setItem=real}})()"""%(RENAME_PROBE%json.dumps('Synthetic rename')))
    eq(out,[name,name,0,True,'Synthetic rename'],'failed rename retains typed dialog and no change')
    p.js("$('#m-act [data-act=dorename]').click()");eq(p.js('meta().name'),'Synthetic rename');eq(p.js("JSON.parse(localStorage['tfc-programs']).list[PROGS.active].name"),'Synthetic rename')
    eq(p.js('queue.length'),1,'one pending write');p.c.set_offline(False);p.js('flush()');wait_workout_sync(p)
    assert any(r[1]=='Synthetic rename' for r in f.tabs['TFC Programs'][1:] if len(r)>1)
    p.reload();wait_workout_sync(p);eq(p.js('meta().name'),'Synthetic rename');eq(p.err,[],'page errors')
@test('SYNC-02 import during active upload refuses, idle import and subsequent Undo reach Sheet','fail','pass')
def _(b):
    f=Fake(flags=dict(FLAGS));p=Phone(b,f,w=390,h=844);p.setup('climb4');wait_workout_sync(p)
    eq(p.js('modelOf()'),'climb','Phone.train requires an active progression model')
    p.train();wait_workout_sync(p)
    p.js("""(()=>{const o=window.fetch;let go;window.__hold=new Promise(r=>go=r);window.__go=go;let once=true;window.fetch=async(u,x)=>{if(once&&x&&x.method&&x.method!=='GET'&&String(u).includes('sheets')){once=false;window.__held=1;await window.__hold}return o(u,x)}})()""")
    p.train();fit(p.pg).wait_for_function("()=>__t('!!window.__held&&flushing&&queue.length>0')",timeout=30000)
    snap="JSON.stringify([sessions,queue,localStorage['cpb-sessions'],localStorage['tfc-queue']])";before=p.js(snap)
    p.js(IMPORT_PROBE);eq(p.js(snap),before,'active upload preserved')
    p.js('window.__go()');wait_workout_sync(p)
    ids=lambda:sorted({r[0] for r in f.tabs['TFC Log'][1:] if r and r[0]})
    eq(len(ids()),2,'both pre-existing workouts preserved')
    p.c.set_offline(True);p.js("localStorage.setItem('tfc-rescue','null')");p.js(IMPORT_PROBE)
    eq(p.js("localStorage.getItem('tfc-rescue')"),None,'resolved marker truly absent');eq(p.js('queue.length'),1,'idle offline import queued')
    p.c.set_offline(False);p.js('flush()');wait_workout_sync(p);eq(ids(),['arch-import'],'only explicitly imported log')
    p.reload();wait_workout_sync(p);eq(p.js('sessions.map(s=>s.id)'),['arch-import'])
    p.train();wait_workout_sync(p);eq(len(ids()),2,'later workout saved')
    assert p.js("sessions[0].id!=='arch-import'&&!!sessions[0].prev"),'Undo must target the later saved workout'
    p.js('undo()');wait_workout_sync(p);eq(ids(),['arch-import'],'later Undo succeeds');eq(p.err,[],'page errors')

@test('NEW-03 Coach reads actual managed progression model and leaves manual or assisted advice alone','fail','pass')
def _(b):
    f,p,g=daily(b,flags={**STILL,'coachQuestions':True,'progressionModels':True,'adaptiveTraining':True,'autonomousTraining':True})
    # Exercise the actual bridge with each model, without persisting temporary fixture settings.
    models=p.js("""(()=>{const old=settings;try{return [['climb',false,false],['power',false,false],['',true,true],['',true,false],['',false,false]].map(([model,adaptive,auto])=>{settings={...old,vp:{...old.vp,model,adaptive,auto}};const d=FitnessBridge.coachData();return [d.model,d.modelName]})}finally{settings=old}})()""")
    eq(models,[[True,'Volume Climb'],[True,'Power + Size'],[True,'Adaptive Automatic'],[False,''],[False,'']])
    f,p,g=daily(b,flags={**STILL,'coachQuestions':True,'progressionModels':True})
    # Real bridge and real answer generator; synthetic low/high muscle totals instead of editing program.
    data=p.js('FitnessBridge.coachData()')
    for name in ('Volume Climb','Power + Size','Adaptive Automatic'):
        data['model']=True;data['modelName']=name;data['sets']['d'].update(Chest=1,Back=28);data['sets']['top']['Back']={'n':10,'day':'Pull A'}
        out=g.evaluate("""t=>{const D={training:t,can:{training:true},today:'2026-12-28'};return ['Chest','Back'].map(muscle=>CoachAnswers.answer({topic:'volume',muscle},D))}""",data)
        txt=json.dumps(out);assert not re.search(r'add sets|take sets off|Move \d+ to another day',txt,re.I),txt
        expect={'Volume Climb':'Your plan adds sets by itself while you recover well.','Power + Size':'Power + Size sets this number for you. Follow the plan.','Adaptive Automatic':'The app adjusts your sets from your check-ins.'}[name]
        assert expect in txt,txt
    eq(p.err,[],'page errors')
@test('NEW-04 Coach answer UI identifies incomplete food days without saving or sending','fail','pass')
def _(b):
    f,p,g=daily(b,flags={**STILL,'coachQuestions':True},w=390,h=844)
    fed(p,7,100);fresh(p)
    g.evaluate("FitcoShell.go('more')");p.wait(600);g.click('[data-row=ask]');p.wait(500);ask=asked(p,g);was,calls=keep(g),len(f.log)
    t=ask('average calories last 7 days');assert 'No finished days to average' in t and '7 days look unfinished' in t,t
    t=ask('average fiber last 7 days');assert 'No finished days to average' in t,t
    t=ask('did I hit my protein last 7 days');assert 'No finished days to count' in t and '7 days look unfinished' in t,t
    t=ask('calories yesterday');assert 'looks unfinished' in t,t
    eq((keep(g)==was,len(f.log)),(True,calls),'nothing sent or saved');eq(getattr(f,'asks',[]),[]);eq(p.err,[],'page errors')

# ---- the animated welcome and screen changes (switch: welcomeMotion) ----
WAN={**STILL,'stillBackground':False,'trainingWelcomeV2':True,'freshGreetings':False}
WATCHED="""(()=>{if(top!==self)return;const log=window.__wan={at:{},classes:[],text:'',set:[],nav:0,workers:0,slides:0};
  const W=window.Worker;if(W)window.Worker=function(u,...a){log.workers++;return new W(u,...a)};
  const save=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){log.set.push(k);return save.call(this,k,v)};
  const look=()=>{const h=document.querySelector('#hello');if(!h)return;const c=(h.hidden?'hidden ':'')+h.className,t=Math.round(performance.now());if(c===log.classes.at(-1))return;log.classes.push(c);
    if(/short|slow/.test(c)&&!log.at.start){log.at.start=t;log.text=h.querySelector('b').textContent}if(/gone|wa-out/.test(c)&&!log.at.leave)log.at.leave=t;if(h.hidden&&log.at.start&&!log.at.end)log.at.end=t};
  new MutationObserver(look).observe(document,{subtree:true,childList:true,attributes:true,attributeFilter:['class','hidden']})})()"""
def wan_open(p,g,ms=20000):
    n=len(p.f0.log);g.goto(B);g.wait_for_function("window.__wan?.at.end&&document.querySelector('nav').hidden===false",timeout=ms);g.wait_for_timeout(500);w=g.evaluate('__wan');w['sent']=sorted((m,u.split('?')[0]) for m,u,_ in p.f0.log[n:] if m!='GET');return w
def wan(b,flags=None,words=True,**k):
    f,p,g=daily(b,flags={**WAN,**(flags or {})},**k);p.f0=f;g.evaluate("w=>localStorage['fitco-greet-splash']=String(w)",words);p.c.add_init_script(WATCHED);return f,p,g
def wan_flag(f,g,v,key='welcomeMotion'):f.flags[key]=v;g.evaluate("([k,v])=>{const f=JSON.parse(localStorage['fitco-flags']);f[k]=v;localStorage['fitco-flags']=JSON.stringify(f);dispatchEvent(new Event('fitco-flags'))}",[key,v])
CLEAN="()=>({left:document.querySelectorAll('.wa-back,.wa-canvas,.wa-w').length,cls:document.querySelector('#hello').className,logo:document.querySelector('#home img').style.opacity,busy:window.FitWelcome?.busy(),running:document.getAnimations().filter(a=>/^wa/.test(a.id||a.animationName||'')).length})"
@test('WAN-01 the animated welcome holds 3.5 seconds, keeps the same words, and clears itself away','fail','pass')
def _(b):
    f,p,g=wan(b);w=wan_open(p,g);assert any(' wa' in c for c in w['classes']),('the animated welcome shows',w['classes']);assert ', Beta' in w['text'],w['text']
    hold=w['at']['leave']-w['at']['start'];assert 3400<=hold<=5200,('hold',hold);assert w['at']['end']-w['at']['leave']<=1400,('opens at once',w['at']);print('         WAN-01 hold',hold,'ms, opening',w['at']['end']-w['at']['leave'],'ms',flush=True)
    eq(w['workers'],1,'one drawing');eq(g.evaluate(CLEAN),{'left':0,'cls':'single','logo':'','busy':False,'running':0},'nothing left behind');eq(g.inner_text('#page h1'),w['text'],'Today says the same words')
    n=len(g.evaluate('__wan.classes'));g.evaluate("FitcoShell.go('food')");p.wait(500);g.evaluate("FitcoShell.go('today')");p.wait(500);eq((len(g.evaluate('__wan.classes')),g.evaluate('__wan.workers')),(n,1),'not again while moving around')
    g.goto(B);g.wait_for_selector('#hello.wa');p.wait(300);g.click('#hello',position={'x':200,'y':700});g.wait_for_function("__wan.at.end",timeout=6000);t=g.evaluate('__wan.at');assert t['leave']-t['start']<3000,('a tap skips it',t);eq(p.err,[],'page errors')
@test('WAN-02 less motion on the phone, or Motion off: a still welcome and no sliding','fail','pass')
def _(b):
    f,p,g=wan(b,reduced_motion='reduce');w=wan_open(p,g);assert any('wa-still' in c and 'calm' in c for c in w['classes']),w['classes'];eq(w['workers'],0,'no moving picture');hold=w['at']['leave']-w['at']['start'];assert 2900<=hold<=4700,('the longer still hold stays',hold)
    go="k=>{FitcoShell.go(k);return new Promise(r=>requestAnimationFrame(()=>r(document.getAnimations().filter(a=>/^wa-/.test(a.id)).length)))}"
    for k in ('food','workout','today'):eq(g.evaluate(go,k),0,'nothing slides on '+k);p.wait(300)
    eq(p.err,[]);f,p,g=wan(b);g.evaluate("v=>localStorage[v+'motion']='off'",VIEW);w=wan_open(p,g);assert any('wa-still' in c for c in w['classes']),w['classes'];eq(w['workers'],0,'Motion set to Off is respected');assert 2400<=w['at']['leave']-w['at']['start']<=4200,w['at'];eq(g.evaluate(go,'food'),0);eq(p.err,[],'page errors')
@test('WAN-03 switched off, or paused in an emergency: the opening and screen fade of 3.2.13','fail','pass')
def _(b):
    f,p,g=wan(b)
    for key,v in (('welcomeMotion',False),('pauseEnhancements',True)):
        got=[];g.on('request',lambda r:got.append(r.url) if 'welcome-gl' in r.url else None);wan_flag(f,g,v,key);w=wan_open(p,g);eq(any('wa' in c.split() for c in w['classes']),False,key+': no animated welcome');eq((w['workers'],got),(0,[]),key+': nothing extra is loaded');hold=w['at'].get('leave',0)-w['at']['start'];assert key!='welcomeMotion' or 2400<=hold<=3400,(key+': the 2.5 second hold is back',hold)
        g.evaluate("FitcoShell.go('food')");eq(g.evaluate("document.getAnimations().filter(a=>/^wa-/.test(a.id)).length"),0);p.wait(500);wan_flag(f,g,not v,key)
    w=wan_open(p,g);assert any(' wa' in c for c in w['classes']),'back on without a reinstall';eq(p.err,[],'page errors')
@test('WAN-04 no extra writes, uploads or events: the same with the animation on and off','fail','pass')
def _(b):
    f,p,g=wan(b);wan_open(p,g);seen={}
    for v in (True,False):
        wan_flag(f,g,v);wan_open(p,g);before=keep(g);w=wan_open(p,g)
        for k in ('food','workout','cut','more','today'):g.evaluate("k=>FitcoShell.go(k)",k);p.wait(350)
        seen[v]=(sorted(set(g.evaluate('__wan.set'))),w['sent'],{k for k in json.loads(keep(g)) if json.loads(keep(g))[k]!=json.loads(before).get(k)})
    names=lambda x:[k for k in x if not re.search('status|flag|recent|at$',k,re.I)];eq(names(seen[True][0]),names(seen[False][0]),'what is saved');eq(seen[True][1],seen[False][1],'what is sent');eq([k for k in seen[True][0] if 'wa' in k.lower() and 'welcomeMotion' in k],[]);eq(p.err,[],'page errors')
@test('WAN-05 quick tab changes and Back: the last tap wins, nothing queues, a workout under way is untouched','fail','pass')
def _(b):
    f,p,g=wan(b);wan_open(p,g);p.show();enter(p,3);draft=p.js("JSON.stringify(dd())");g.evaluate("FitcoShell.go('today')");p.wait(700)
    order=['food','workout','cut','more','today']*6+['food'];most=g.evaluate("""async ks=>{let most=0;for(const k of ks){document.querySelector('nav [data-go='+k+']').click();await new Promise(r=>setTimeout(r,25));const by={};for(const a of document.getAnimations())if(a.id==='wa-go'){const id=a.effect.target.id||a.effect.target.tagName;by[id]=(by[id]||0)+1;most=Math.max(most,by[id])}}return most}""",order)
    assert most==1,('one move at a time on each part',most);p.wait(900);eq((route(g),g.evaluate("document.querySelector('nav [aria-current]').dataset.go")),('food','food'),'the last tap wins');eq(g.evaluate("getComputedStyle(document.querySelector('#panes')).transform"),'none','settled');eq(p.js("JSON.stringify(dd())"),draft,'the workout under way')
    g.locator('nav [data-go=food]').click();p.wait(500);back(p);eq(route(g),'today','Back goes to Today');back(p);assert 'Close The Fit Company?' in g.inner_text('#dialog'),'Back on Today still asks';g.click('#stay-open')
    hit=g.evaluate("""async()=>{document.querySelector('nav [data-go=more]').click();await new Promise(r=>requestAnimationFrame(r));const e=document.elementFromPoint(200,420);return !!e?.closest('#page')&&getComputedStyle(document.querySelector('#page')).pointerEvents!=='none'}""");eq(hit,True,'a new screen takes taps from its first frame');eq(p.err,[],'page errors')
@test('WAN-06 the drawing fails, is too slow, or the file is missing: the app opens the same','fail','pass')
def _(b):
    f,p,g=wan(b);bad={'welcome-gl.js missing':('**/welcome-gl.js',404,''),'welcome-gl.js breaks':('**/welcome-gl.js',200,'throw Error("synthetic")'),'the phone is too slow':('**/welcome-gl.js',200,"onmessage=()=>{postMessage('ready');setTimeout(()=>postMessage('slow'),200)}"),'it never answers':('**/welcome-gl.js',200,''),'welcome.js missing':('**/welcome.js',404,''),'welcome.js breaks inside':('**/welcome.js',200,"window.FitWelcome={start(){return null},end(){},screen(){return false},lit(){}}")}
    for name,(url,code,body) in bad.items():
        p.c.route(url,(lambda c,t:lambda r:r.fulfill(status=c,content_type='text/javascript',body=t))(code,body));w=wan_open(p,g);hold=w['at']['leave']-w['at']['start'];assert (2400 if 'welcome.js' in name else 3400)<=hold<=5200,(name,hold);eq((g.evaluate("document.querySelector('#hello').hidden"),g.evaluate("document.querySelectorAll('.wa-back,.wa-canvas').length"),g.inner_text('#page h1')),(True,0,w['text']),name)
        g.evaluate("FitcoShell.go('food')");p.wait(500);eq(route(g),'food',name);p.c.unroute(url)
    eq(p.err,[],'page errors')
@test('WAN-07 birthday, holiday and own messages appear word for word','fail','pass')
def _(b):
    f,p,g=wan(b,{'freshGreetings':True});today="new Date()"
    g.evaluate("v=>{const d=new Date();localStorage[v+'greeting-mode']='fresh';localStorage[v+'greeting-birthday']=JSON.stringify({month:d.getMonth()+1,day:d.getDate()})}",VIEW);w=wan_open(p,g);kind=g.evaluate("t=>FitGreetingData.messages.find(m=>m.category==='birthday'&&(m.text.replace('{name}','Beta')===t||m.textWithoutName===t))?.category",w['text']);eq(kind,'birthday',w['text']);assert any(' wa' in c for c in w['classes'])
    g.evaluate("v=>{localStorage.removeItem(v+'greeting-birthday');localStorage.removeItem(v+'greeting-history')}",VIEW);hol="(()=>{if(top===self||1){const R=Date,at=new R(2026,11,25,9).getTime()-R.now();window.Date=class extends R{constructor(...a){a.length?super(...a):super(R.now()+at)}static now(){return R.now()+at}}}})()"
    c2=g.evaluate("""()=>FitGreetings.choose({now:new Date(2026,11,25,9),name:'Beta',holiday:true},{},()=>.3).message.text""");got=g.evaluate("""async t=>{const h=document.querySelector('#hello'),b=h.querySelector('b');h.hidden=false;h.className='single short';b.textContent=t;const s=FitWelcome.start(h,b);const during=b.textContent;FitWelcome.end();h.hidden=true;h.className='single';return [!!s,during,b.textContent]}""",c2);eq(got,[True,c2,c2],'a holiday message keeps its words while it animates')
    own="Let’s go, McKenna & co 💪🏽";g.evaluate("([v,o])=>{localStorage[v+'greeting-mode']='own';localStorage[v+'welcome']=o;localStorage[v+'trainLines']=JSON.stringify([o,o]);localStorage[v+'trainLinesV2']=JSON.stringify({lines:[o,o]})}",[VIEW,own]);w=wan_open(p,g);assert w['text'].startswith(own),w['text'];assert any(' wa' in c for c in w['classes'])
    g.evaluate("localStorage['fitco-greet-splash']='false'");w=wan_open(p,g);eq((w['text'],w['workers']),('',0),'the welcome turned off: no words, no picture, no wait');assert w['at']['leave']-w['at']['start']<2300,w['at'];eq(p.err,[],'page errors')
@test('WAN-08 with no connection the animated welcome still plays, from the files kept on the phone','fail','pass')
def _(b):
    f,p,g=wan(b);phone=p.c.storage_state();H.real=os.path.abspath(A.app)
    try:
        c=context(b,f,service_workers='allow',storage_state=phone);q=new_test_page(c);err=[];q.on('pageerror',lambda e:err.append(str(e)[:200]));q.goto(B);q.evaluate("navigator.serviceWorker.register('sw.js').then(()=>navigator.serviceWorker.ready)");q.wait_for_function("caches.keys().then(async k=>{const n=k.find(x=>x.startsWith('cut-tracker-verified-'));return !!n&&!!(await (await caches.open(n)).match('welcome-gl.js'))})",timeout=60000);q.reload();q.wait_for_function("!!navigator.serviceWorker.controller",timeout=20000)
        c.set_offline(True);c.add_init_script(WATCHED);q.goto(B);q.wait_for_selector('#hello.wa',timeout=15000);eq(q.evaluate("Promise.all(['welcome.js','welcome-gl.js','welcome.css'].map(f=>fetch(f).then(r=>r.ok)))"),[True]*3,'kept on the phone');q.wait_for_function("__wan.at.end",timeout=20000);w=q.evaluate('__wan');eq(w['workers'],1);assert 3400<=w['at']['leave']-w['at']['start']<=5200,w['at'];eq(q.evaluate("document.querySelector('#page h1').innerText"),w['text']);eq(err,[],'page errors')
    finally:H.real=None
# PR moment: actual workout save and visible shell; lifecycle tests use a synthetic
# worker acknowledgement to separate UI behavior from CI GPU availability.
PR_FLAGS={**STILL,'prMoment':True,'prCheers':True,'welcomeMotion':False}
def pr_seed(b,flags=PR_FLAGS):
    f,p,g=daily(b,flags=flags)
    for d in (9,7,5,4):lift(p,d,100)
    g.evaluate("FitcoShell.go('workout')");p.wait(600)
    return f,p,g
def pr_worker(p,body="onmessage=()=>postMessage('ready')"):
    p.c.route('**/lift-gl.js',lambda r:r.fulfill(status=200,content_type='text/javascript',body=body))
def pr_fill(p,w=120):
    p.js("""(()=>{fitDates.open();view=state.dayIdx;dayExercises().forEach(e=>{const x=dd()[e.id]={};for(let i=0;i<setsFor(e);i++)x['m'+i]={w:'%s',r:String(e.hi)}});return save()})()"""%w)
def pr_show(g):g.wait_for_selector('.pr-moment',timeout=2000)
@test('PR-01/03/16 switch off, no record, first record, paused or dependency off','fail','pass')
def _(b):
    for flags in ({**PR_FLAGS,'prMoment':False},{**PR_FLAGS,'prCheers':False},{**PR_FLAGS,'pauseEnhancements':True},PR_FLAGS):
        f,p,g=pr_seed(b,flags);pr_worker(p);pr_fill(p,100 if flags==PR_FLAGS else 120);p.wait(1100);eq(g.locator('.pr-moment').count(),0);eq(p.err,[])
        p.c.close()
@test('PR-02/05/06/08/15 real save only once, multiple records, tap swallowed and Undo intact','fail','pass')
def _(b):
    f,p,g=pr_seed(b);pr_worker(p);before=p.js("sessions.length");pr_fill(p);pr_show(g)
    eq(p.js("sessions.length"),before+1);assert 'more record' in g.inner_text('.pr-moment')
    undo=fit(g).locator('#post-session button');box=undo.bounding_box();assert box
    undo.evaluate("e=>{window.__prUndoTaps=[];for(const type of ['pointerdown','pointerup','click'])e.addEventListener(type,()=>__prUndoTaps.push(type),true)}")
    eq(g.evaluate("([x,y])=>!!document.elementFromPoint(x,y)?.closest('.pr-moment')",[box['x']+box['width']/2,box['y']+box['height']/2]),True,'overlay owns the hit target above Undo')
    g.touchscreen.tap(box['x']+box['width']/2,box['y']+box['height']/2);g.wait_for_selector('.pr-moment',state='detached');eq(fit(g).locator('#ovl').is_visible(),False)
    eq(p.js('__prUndoTaps'),[],'no underlying pointer or click event')
    sid=p.js('sessions[0].id')
    g.evaluate("id=>FitcoShell.prMoment(document.querySelector('iframe[src*=fitness]').contentWindow,id,[{score:140,was:100,w:120,r:4,name:'Bench Press'}])",sid)
    p.wait(1000);eq(g.evaluate('FitPR.busy()'),False,'same saved session ID cannot replay');eq(g.locator('.pr-moment').count(),0)
    undo.click();eq(fit(g).locator('#ovl').is_visible(),True);eq(p.js("sessions.length"),before+1)
    p.js("closeModal()");p.reload();eq(g.locator('.pr-moment').count(),0);eq(p.err,[])
@test('PR-07/12/14 Back same screen, reduced motion and visibility cleanup','fail','pass')
def _(b):
    f,p,g=pr_seed(b);pr_worker(p);g.emulate_media(reduced_motion='reduce');g.locator('nav [data-go=workout]').click();g.wait_for_function('history.state?.fcBack===2');eq(route(g),'workout','real shell tap establishes normal phone Back history');pr_fill(p);pr_show(g);assert g.locator('.pr-moment.pr-still').count()==1
    back(p);eq(g.locator('.pr-moment').count(),0);eq(route(g),'workout');eq(p.err,[])
    # Pure presentation path, no record or workout written by this probe.
    g.evaluate("""()=>FitPR.start('probe',[{score:110,was:100,w:100,r:3,name:'<b>Not HTML</b>'}],()=>true)""");pr_show(g);assert '<b>Not HTML</b>' in g.inner_text('.pr-copy');eq(g.locator('.pr-copy b').count(),0)
    g.evaluate("window.dispatchEvent(new PageTransitionEvent('pagehide'))");eq(g.locator('.pr-moment').count(),0);eq(g.evaluate("FitPR.busy()"),False)
@test('PR-04/13 failed save, failed worker and late first frame retain existing Undo','fail','pass')
def _(b):
    f,p,g=pr_seed(b);pr_worker(p)
    g.evaluate("()=>{const start=FitPR.start;window.__prStarts=0;FitPR.start=(...args)=>{__prStarts++;return start(...args)}}")
    before=p.js('sessions.length');p.js("""(()=>{const orig=Storage.prototype.setItem;window.__prRestore=()=>Storage.prototype.setItem=orig;Storage.prototype.setItem=function(k,v){if(k==='tfc-pending-write')throw new DOMException('synthetic','QuotaExceededError');return orig.call(this,k,v)}})()""")
    try:
        pr_fill(p);p.wait(1000)
        eq(p.js('sessions.length'),before);eq(g.evaluate('__prStarts'),0,'failed save must not call celebration at all');eq(g.locator('.pr-moment').count(),0)
    finally:p.js('__prRestore()')
    pr_worker(p,"onmessage=()=>setTimeout(()=>postMessage('ready'),1100)")
    pr_fill(p);p.wait(1400);eq(g.evaluate('__prStarts'),1,'successful save did reach celebration');eq(p.js('sessions.length'),before+1);eq(g.locator('.pr-moment').count(),0);eq(fit(g).locator('#post-session button').is_visible(),True);eq(p.err,[])
@test('PR-02/03 first lift quiet and identical workout content with celebration on or off','fail','pass')
def _(b):
    saved=[]
    for enabled in (False,True):
        f,p,g=daily(b,flags={**PR_FLAGS,'prMoment':enabled});g.evaluate("FitcoShell.go('workout')");p.wait(600);pr_worker(p)
        pr_fill(p,100);p.wait(1100);eq(p.js('sessions.length'),1);eq(g.locator('.pr-moment').count(),0,'first-ever exercise has no prior record')
        for ago in (7,5,4):lift(p,ago,100)
        pr_fill(p,120)
        if enabled:pr_show(g);g.locator('.pr-moment').click()
        else:p.wait(1100);eq(g.locator('.pr-moment').count(),0)
        work_drained(p);eq(p.js('sessions.length'),5)
        # Compare every workout field except generated per-run identity and clock values;
        # verify the matching exact rows also reached the Fake Sheet in each run.
        sid=p.js('sessions[0].id');expected=normalized_rows(p.js('sessionRows(sessions[0])'));actual=workout_rows(f,{sid});eq(actual,expected,'same exact persisted workout rows')
        pid=p.js('PROGS.active');assert all(r[9].startswith(pid+'_') for r in expected),'exercise IDs must belong to this fixture program'
        saved.append(sorted(r[3:9]+(r[9][len(pid)+1:],)+r[10:18]+r[19:] for r in expected));eq(p.err,[]);p.c.close()
    eq(saved[0],saved[1],'no changed workout content on enabling the celebration')
@test('PR-05 no celebration from past correction, Undo, import or later readback','fail','pass')
def _(b):
    f,p,g=pr_seed(b);pr_worker(p);work_drained(p)
    p.js("(s=>fitPast.changePast(s,{...s,id:FitcoMerge.version(s.id,Date.now()),sets:s.sets.map(x=>({...x,w:222}))}))(sessions[0])");work_drained(p);p.wait(1000);eq(g.locator('.pr-moment').count(),0,'past edit never plays')
    pr_fill(p,250);pr_show(g);g.locator('.pr-moment').click();work_drained(p);p.js('undo()');work_drained(p);p.wait(1000);eq(g.locator('.pr-moment').count(),0,'Undo never plays')
    p.js(IMPORT_PROBE);work_drained(p);eq(p.js('sessions.map(s=>s.id)'),['arch-import']);eq(g.locator('.pr-moment').count(),0,'import never plays')
    q=Phone(b,f);q.show();eq(q.js('sessions.map(s=>s.id)'),['arch-import']);q.wait(1000);eq(q.pg.locator('.pr-moment').count(),0,'Sheet readback is not a local save');eq(p.err+q.err,[]);q.c.close()
@test('PR-12/13/14 unavailable worker, failed WebGL, Motion Off and hidden cleanup','fail','pass')
def _(b):
    f,p,g=pr_seed(b);rec="[{score:110,was:100,w:100,r:3,name:'Barbell Bench Press'}]"
    g.evaluate("()=>{window.__realWorker=Worker;window.Worker=undefined}");g.evaluate(f"FitPR.start('no-worker',{rec},()=>true)");eq(g.evaluate('FitPR.busy()'),False);g.evaluate('()=>{window.Worker=window.__realWorker}')
    pr_worker(p,"onmessage=()=>postMessage('failed')");g.evaluate(f"FitPR.start('no-gl',{rec},()=>true)");p.wait(1100);eq(g.evaluate('FitPR.busy()'),False);eq(g.locator('.pr-moment').count(),0)
    pr_worker(p);g.evaluate("document.documentElement.dataset.motion='off'");g.evaluate(f"FitPR.start('motion-off',{rec},()=>true)");pr_show(g);eq(g.locator('.pr-moment.pr-still').count(),1)
    g.evaluate("Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});document.dispatchEvent(new Event('visibilitychange'))");eq(g.locator('.pr-moment').count(),0);eq(g.evaluate('FitPR.busy()'),False);eq(p.err,[])
# New PR gear, drawn for real: no stand-in worker, every check reads the pixels on the screen.
PRL_LIFTS=[('barbell','Barbell Bench Press',275),('curlbar','EZ-Bar Curl',95),('dumbbell','Incline DB Press',100),('cable','Rope Pressdown',70),('stack','Leg Extension',180),('plates','45 Leg Press',540),('logo','Pull-Up',25)]
def HELD(js):   # the same drawing with its clock stopped at one moment
    a='const t=now()-S.at;draw(t);if(t<1300&&!S.still)';assert js.count(a)==1;return js.replace(a,'draw(S.hold);if(0)')
class Gear:
    def __init__(s,b,g):s.g=g;s.c=b.new_context();s.q=s.c.new_page();s.q.goto('about:blank');s.n=0;s.live=False
    def show(s,name,w,wait=0):
        s.n+=1;s.g.evaluate("FitPR.stop()");s.g.evaluate("([id,name,w,live])=>{if(live)document.documentElement.dataset.motion='immersive';FitPR.start(id,[{score:w+20,was:w,w,r:3,name}],()=>true)}",['gear-%d'%s.n,name,w,s.live]);s.g.wait_for_selector('.pr-moment',timeout=3000);s.g.wait_for_timeout(wait or 250)
    def shot(s):return base64.b64encode(s.g.locator('.pr-art').screenshot(animations='allow')).decode()
    def moving(s):s.live=True   # the shared fixture has motion off
    def bare(s):s.g.evaluate("document.querySelector('.pr-art canvas').style.visibility='hidden'");x=s.shot();s.g.evaluate("document.querySelector('.pr-art canvas').style.visibility=''");return x
    def read(s,a,b,least=14):
        """What differs between two pictures: how much, how close to the edge, its box, and the share of each color in the first."""
        return s.q.evaluate("""async([a,b,least])=>{const px=async t=>{const i=new Image();i.src='data:image/png;base64,'+t;await i.decode();const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(i,0,0);return x.getImageData(0,0,c.width,c.height)};
        const A=await px(a),B=await px(b),W=A.width,H=A.height;let n=0,x0=W,x1=-1,y0=H,y1=-1,black=0;const share={lime:0,cream:0,orange:0},tone=[];
        for(let y=0;y<H;y++)for(let x=0;x<W;x++){const i=4*(y*W+x),[r,g,u]=[A.data[i],A.data[i+1],A.data[i+2]];if(!(r|g|u))black++;if(Math.max(Math.abs(r-B.data[i]),Math.abs(g-B.data[i+1]),Math.abs(u-B.data[i+2]))<=least)continue;
         n++;x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);const l=.2*r+.7*g+.1*u;
         if(g>90&&g>=r&&g>u*1.35){share.lime++;tone.push(l)}else if(r>170&&g>165&&u>140&&r>=u&&r-u<60)share.cream++;else if(r>150&&r>g*1.25&&g>u*1.15)share.orange++}
        tone.sort((p,q)=>p-q);for(const k in share)share[k]=100*share[k]/(W*H);
        return {share:100*n/(W*H),edge:n?Math.min(x0,y0,W-1-x1,H-1-y1):999,w:x1-x0+1,h:y1-y0+1,...share,depth:tone.length?tone[Math.floor(tone.length*.95)]/tone[Math.floor(tone.length*.05)]:0,black:100*black/(W*H)}}""",[a,b,least])
@test('PRL-01/02 all seven objects are whole, large and shaded on every phone size','fail','pass')
def _(b):
    f,p,g=daily(b,flags=PR_FLAGS);g.emulate_media(reduced_motion='reduce');G=Gear(b,g)
    want={'barbell':('lime',5),'curlbar':('cream',.8),'dumbbell':('lime',8),'cable':('cream',1.2),'stack':('orange',.15),'plates':('lime',15),'logo':('lime',1)}
    for w,h in((320,568),(390,844),(430,932)):
        g.set_viewport_size({'width':w,'height':h});p.wait(200)
        for kind,name,load in PRL_LIFTS:
            G.show(name,load);r=G.read(G.shot(),G.bare());print('          ',w,kind,{k:round(v,1) for k,v in r.items()},flush=True)
            assert r['edge']>=8,(w,kind,'touches the edge',r);color,least=want[kind];assert r[color]>=least,(w,kind,color,r)
            if kind!='logo':assert r['share']>=20,(w,kind,'too small',r)
            if color=='lime' and kind!='logo':assert r['depth']>=1.3,(w,kind,'looks flat',r)
    eq(p.err,[],'page errors')
@test('PRL-01b nothing is cut off while it moves, from an empty bar to eight plates a side','fail','pass')
def _(b):
    f,p,g=daily(b,flags=PR_FLAGS);G=Gear(b,g);G.moving()
    p.c.route('**/lift-gl.js',lambda q:q.fulfill(status=200,content_type='text/javascript',body=HELD(open(A.app+'/lift-gl.js').read())));g.add_style_tag(content='.pr-ring{visibility:hidden!important}')
    g.evaluate("()=>{const W=Worker;window.Worker=function(u){const w=new W(u),post=w.postMessage.bind(w);w.postMessage=(m,t)=>post({...m,hold:window.__hold},t);return w}}")
    for kind,name,load in PRL_LIFTS[:-1]+[('barbell','Barbell Bench Press',45),('barbell','Barbell Bench Press',900),('plates','45 Leg Press',900)]:
        low=999
        for at in range(100,1200,100):   # hold its clock at each moment
            g.evaluate('t=>{window.__hold=t}',at);G.show(name,load,120);eq(g.locator('.pr-still').count(),0);low=min(low,G.read(G.shot(),G.bare(),8)['edge'])
        print('          ',kind,load,'closest to the edge',low,flush=True);assert low>=4,(kind,load,low)
    eq(p.err,[],'page errors')
@test('PRL-03 the logged weight is on the dumbbell and on the pinned slab, large enough to read','fail','pass')
def _(b):
    f,p,g=daily(b,flags=PR_FLAGS);g.emulate_media(reduced_motion='reduce');G=Gear(b,g)
    for name,one,two,least in(('Incline DB Press',100,188,30),('Leg Extension',180,988,12),('Rope Pressdown',70,98,10),('Rope Pressdown',72.5,48.5,10)):
        G.show(name,one);a=G.shot();G.show(name,two);r=G.read(a,G.shot(),40);print('          ',name,one,two,'differs on',round(r['share'],2),'%, height',r['h'],flush=True);assert .02<r['share']<6,(name,r);assert r['h']>=least,(name,'too small to read',r)
    eq(p.err,[],'page errors')
@test('PRL-04/05 in time on a slow phone; plays once and rests; still means still; AMOLED stays pure black','fail','pass')
def _(b):
    f,p,g=daily(b,flags=PR_FLAGS);G=Gear(b,g);cdp=p.c.new_cdp_session(g);cdp.send('Emulation.setCPUThrottlingRate',{'rate':4})
    for kind,name,load in PRL_LIFTS:G.show(name,load);g.evaluate("FitPR.stop()")
    cdp.send('Emulation.setCPUThrottlingRate',{'rate':1})
    g.add_style_tag(content='.pr-ring,.pr-copy{visibility:hidden!important}');g.evaluate("()=>{const W=Worker;window.Worker=function(u){const w=new W(u),post=w.postMessage.bind(w);w.postMessage=(m,t)=>post({...m,at:m.at+(window.__late||0)},t);return w}}")
    G.moving();g.evaluate('window.__late=1e6');G.show('Leg Extension',180);a=G.shot();g.evaluate('window.__late=0')   # its clock has not started yet: the very first moment
    G.show('Leg Extension',180);p.wait(1500);c=G.shot();p.wait(400);d=G.shot();moved=G.read(a,c)['share'];assert moved>3,('it moves',moved);eq(G.read(c,d,3)['share'],0,'then it rests')
    g.emulate_media(reduced_motion='reduce');G.show('Leg Extension',180,60);a=G.shot();p.wait(900);eq(G.read(a,G.shot(),3)['share'],0,'reduced motion: one still picture');eq(G.read(a,c,12)['share']<.5,True,'and it is the finished one')
    g.evaluate("localStorage.setItem('fitco-theme','amoled');dispatchEvent(new StorageEvent('storage',{key:'fitco-theme'}))");g.wait_for_function("document.documentElement.hasAttribute('data-amoled')&&localStorage.getItem('fitco-theme')==='amoled'")
    G.show('Leg Extension',180);eq(g.evaluate("document.documentElement.hasAttribute('data-amoled')"),True,'real AMOLED before capture');r=G.read(G.shot(),G.bare());assert r['black']>50,r;eq(G.read(G.bare(),G.bare())['black'],100,'nothing but black behind the gear');eq(g.evaluate("document.documentElement.hasAttribute('data-amoled')"),True,'real AMOLED during capture');eq(p.err,[],'page errors')
# Release B: same live entry point, synthetic nutrition snapshots and a worker stub.
def mr_snapshot(p,targets,totals):
    p.fj("""(()=>{window.__mrReal ||= TrackerBridge.snapshot;const actual=window.__mrReal();
      const t=%s,v=%s;TrackerBridge.snapshot=()=>({...actual,day:{...actual.day,targets:t,totals:v,remaining:{kcal:t.kcal==null?null:t.kcal-v.kcal}}});})()"""%(json.dumps(targets),json.dumps(totals)))
def mr_choice(p,g,value=None):
    g.evaluate("FitcoShell.go('prefs')");p.wait(400)
    meter=g.locator('[data-look=meter]')
    eq(meter.count(),1)
    choices=meter.locator('option').evaluate_all("xs=>xs.map(x=>x.value)")
    if value is not None:meter.select_option(value)
    selected=meter.input_value();g.click('#close');g.evaluate("FitcoShell.go('today')");p.wait(600)
    return choices,selected
@test('MR-01/02/03/09/14 live preference, retained canvas and fallback','fail','pass')
def _(b):
    f,p,g=daily(b,flags={**STILL,'macroRings':False},w=390,h=844)
    eq(mr_choice(p,g)[0],['bar','water','ring','graph'])   # the menu lists them A to Z by name
    wan_flag(f,g,True,'macroRings')
    eq(mr_choice(p,g)[0],['bar','water','macros','ring','graph'])
    eq(mr_choice(p,g)[1],'water')
    pr_worker(p)
    mr_snapshot(p,{'kcal':2000,'proteinMin':150,'carbs':200,'fat':50},{'kcal':1400,'protein':300,'carbs':200.4,'fat':51})
    mr_choice(p,g,'macros');g.wait_for_selector('.macro-ring-slot canvas')
    eq(g.locator('.targets .over').count(),1);assert 'Fat' in g.locator('.targets .over').inner_text()
    g.evaluate("window.__mrCanvas=document.querySelector('.macro-ring-slot canvas')")
    for _ in range(30):g.evaluate("FitcoShell.go('today')")
    p.wait(700);eq(g.evaluate("document.querySelector('.macro-ring-slot canvas')===window.__mrCanvas"),True)
    wan_flag(f,g,False,'macroRings');eq(mr_choice(p,g)[1],'water')
    wan_flag(f,g,True,'macroRings');eq(mr_choice(p,g)[1],'macros')
    g.evaluate("FitcoShell.go('food')");p.wait(400)
    pr_worker(p,"onmessage=()=>postMessage('failed')")
    g.evaluate("FitcoShell.go('today')");p.wait(1200)
    eq(g.locator('.macro-ring-slot canvas').count(),0);assert g.locator('.macro-fallback').is_visible()
    eq(p.err,[])
@test('MR-04/05/05b/07/11/12/13 accurate list, missing targets and narrow card','fail','pass')
def _(b):
    f,p,g=daily(b,flags={**STILL,'macroRings':True},w=320,h=844)
    pr_worker(p)
    t={'kcal':2000,'proteinMin':120,'proteinMax':130,'carbs':200,'fat':50}
    for protein,carbs,fat,count in [(119,199,49,0),(120,200,50,0),(130.4,200.4,50.4,0),(131,201,51,3)]:
        mr_snapshot(p,t,{'kcal':1700,'protein':protein,'carbs':carbs,'fat':fat})
        mr_choice(p,g,'macros');eq(g.locator('.targets .over').count(),count)
    t.pop('proteinMax');mr_snapshot(p,t,{'kcal':1700,'protein':300,'carbs':200,'fat':50});g.evaluate("FitcoShell.go('today')");p.wait(500);eq(g.locator('.targets .over').count(),0)
    eq(g.locator('.macro-ring-slot').evaluate("x=>Math.round(x.getBoundingClientRect().width)"),164)
    assert g.evaluate("document.documentElement.scrollWidth<=innerWidth")
    for t in ({'kcal':2000,'fat':50},{'kcal':2000},{}):
        mr_snapshot(p,t,{'kcal':1000,'protein':120,'carbs':100,'fat':20});g.evaluate("FitcoShell.go('today')");p.wait(500)
        eq(g.locator('.macro-ring-slot').count(),int('fat' in t))
    eq(p.err,[])

# Daily burn, release A (switch: dailyBurn). Every number is made up. burn.js and burn-view.js have their own unit tests.
BURN={**STILL,'dailyBurn':True,'smartTargets':True}
BURN_LOG="""((o)=>TrackerStore.batch(()=>{const t=todayStr(),n=o.days,food={id:'syn',name:'Synthetic meal',p100:25,c100:50,f100:10};
 for(let i=n;i>=1;i--)for(const [m,s] of o.one?.includes(i)?[['lunch',.45]]:[['breakfast',.3],['lunch',.35],['supper',.35]])CT.addentry({day:addDays(t,-i),meal:m,grams:Math.round((o.kcal+((i*37)%9-4)*45)*s/3.9),food});
 for(let i=n;i>=0;i--)CT.upsertdaily(addDays(t,-i),{weight:Math.round((o.lb-(n-i)*o.loss/7+(((i*53)%7)-3)*.18)*10)/10});
 return {status:'ok'}}))"""
def burn(b,flags=BURN,open=False,**o):
    k={x:o.pop(x) for x in ('w','h') if x in o};f,p,g=daily(b,flags=flags,**{'w':390,'h':844,**k})
    p.fj(BURN_LOG+'('+json.dumps({'days':40,'kcal':2050,'lb':190,'loss':.9,**o})+')');p.fj("(()=>{for(const r of Object.values(T('Phases')))delete T('Phases')[r.id];putRec('Phases',{id:'p0',startDate:addDays(todayStr(),-60),phase:'cut'})})()")
    p.wait(1500);g.evaluate("FitcoShell.go('cut')");p.wait(900);x=food(g)
    if open:x.click('[data-act=burnOpen]');p.wait(400)
    return f,p,g,x
burn_cards=lambda x:[c for c in ('burn','smart','pace') if x.locator(f'[data-card={c}]').count()]
burn_big=lambda x:x.locator('.burn-big').first.inner_text()
BURN_STATE="JSON.stringify([DB.tables,QUEUE.length,UI.day,targetsFor(todayStr())])"
@test('DB-01 Daily burn off: the old check-in is there, and nothing of the new one','fail','pass')
def _(b):
    for flags in ({**BURN,'dailyBurn':False},{k:v for k,v in BURN.items() if k!='dailyBurn'}):
        f,p,g,x=burn(b,flags);eq(burn_cards(x),['smart']);eq(x.locator('[data-act=burnOpen]').count(),0);p.fj("ACT.burnOpen()");p.wait(300);eq(x.locator('.sheet').count(),0,'cannot be opened either')
        eq([r[0] for r in f.tabs.get('CT_Settings',[]) if r and str(r[0]).startswith('burn_')],[]);eq(p.err,[],'page errors');p.c.close()
@test('DB-01b both admins start OFF, and one person can be turned on alone','fail','pass')
def _(b):
    for email in ('first.admin@example.test','second.admin@example.test'):
        f=Fake(email,flags={k:v for k,v in STILL.items() if k!='dailyBurn'});f.admin=True;p=Eater(b,f,w=390,h=844);g=p.pg;eq((g.evaluate("FitcoFlags.isAdmin()"),g.evaluate("FitcoFlags.on('dailyBurn')")),(True,False),email)
        wan_flag(f,g,True,'dailyBurn');eq(g.evaluate("FitcoFlags.on('dailyBurn')"),True,'their own switch');eq(p.err,[],'page errors');p.c.close()
@test('DB-02 on: one calorie answer, and looking changes nothing','fail','pass')
def _(b):
    f,p,g,x=burn(b);cards=burn_cards(x);assert cards[0]=='burn' and 'smart' not in cards,cards;assert 'consider' not in x.locator('#view').inner_text()
    g.locator('nav [data-go=food]').click();p.wait(500);g.locator('nav button',has_text='Progress').click();p.wait(700)   # real taps, which is what gives the phone's Back something to use
    was=p.fj(BURN_STATE);calls=len(f.log);x.click('[data-act=burnOpen]');p.wait(300);x.click('[data-weeks="26"]');p.wait(300);x.fill('#burnDay',p.fj("addDays(todayStr(),-3)"));p.wait(300);assert 'This day counts' in x.locator('#burnDayBox').inner_text()
    x.locator('.sheet').evaluate("e=>e.scrollTop=e.scrollHeight");p.wait(300);eq(p.fj(BURN_STATE),was,'food, weigh-ins, settings, queue and targets');eq([l for l in f.log[calls:] if 'POST' in str(l) and 'sheets' in str(l)],[],'nothing written to the Sheet')
    back(p);eq(x.locator('.sheet').count(),0,'Back closes it');eq(route(g),'cut');eq(p.err,[],'page errors')
@test('DB-16 emergency pause, or losing Food or Weight, closes it and brings the old check-in back','fail','pass')
def _(b):
    for key,val,left in (('pauseEnhancements',True,['smart']),('dailyBurn',False,['smart'])):
        f,p,g,x=burn(b,open=True);wan_flag(f,g,val,key);p.wait(700);eq(x.locator('.sheet').count(),0,key);eq(burn_cards(x),left,key);wan_flag(f,g,not val,key);p.wait(700);eq(burn_cards(x)[0],'burn','and back');eq(p.err,[],'page errors');p.c.close()
    for key in ('nutrition','weight'):
        f,p,g,x=burn(b,open=True);wan_flag(f,g,False,key);p.wait(900);x=food(g);eq((x.locator('.burn-sheet').count(),x.locator('[data-card=burn]').count()),(0,0),key);eq(p.err,[],'page errors');p.c.close()
@test('DB-04/05/06/11 today never moves it, a half-logged day is left out, and a mark can be undone','fail','pass')
def _(b):
    f,p,g,x=burn(b,one=[6]);n=burn_big(x)
    p.fj("(CT.addentry({day:todayStr(),meal:'lunch',grams:700,food:{id:'syn',name:'Synthetic meal',p100:25,c100:50,f100:10}}),render())");p.wait(400);eq(burn_big(x),n,'today does not count yet')
    x.click('[data-act=burnOpen]');p.wait(300);day=p.fj("addDays(todayStr(),-6)");row=x.locator(f'.burn-left [data-day="{day}"]');assert 'Only one meal' in row.inner_text();row.click();p.wait(300)
    x.click('[data-mark=full]');p.wait(600);eq(x.locator('.burn-left').count(),0,'counts');assert burn_big(x)<=n,(burn_big(x),n);eq(p.fj("S('burn_marks')"),day+':full')
    x.click('[data-act=burnMark]');p.wait(600);eq((p.fj("S('burn_marks')"),x.locator('.burn-left li').count()),('',1),'undone')
    said=lambda:x.locator('.burn-sheet').inner_text();was=said();p.fj("(()=>{const d=addDays(todayStr(),-21);CT.addentry({day:d,meal:'snack',grams:200,food:{id:'syn',name:'Synthetic meal',p100:25,c100:50,f100:10}});render()})()");p.wait(500);assert said()!=was,'an old day corrected changes the answer';eq(p.err,[],'page errors')
@test('DB-07 booked food is read, never booked or confirmed by looking','fail','pass')
def _(b):
    f,p,g,x=burn(b,{**BURN,'plannedMeals':True});day=p.fj("addDays(todayStr(),-5)");p.fj("putRec('FoodEntries',{id:'synthetic-booked',day:'%s',meal:'snack',name:'Booked',grams:100,kcal:200,p:10,c:20,f:5,bookingId:'k1'})"%day);p.fj('render()');p.wait(400)
    was=p.fj("JSON.stringify([T('FoodEntries'),localStorage.getItem('ct_food_plan_"+day+"_'+SHEET_ID())])");x.click('[data-act=burnOpen]');p.wait(400);assert 'Booked food not confirmed' in x.locator('.burn-left').inner_text()
    eq(p.fj("JSON.stringify([T('FoodEntries'),localStorage.getItem('ct_food_plan_"+day+"_'+SHEET_ID())])"),was);eq(p.err,[],'page errors')
@test('DB-07b with Confirm planned meals off, booked food still never counts, marked or not','fail','pass')
def _(b):
    f,p,g,x=burn(b,{**BURN,'plannedMeals':False});day=p.fj("addDays(todayStr(),-5)");p.fj("(putRec('FoodEntries',{id:'synthetic-booked',day:'%s',meal:'snack',name:'Booked',grams:100,kcal:777,p:10,c:20,f:5,bookingId:'k1'}),render())"%day);p.wait(400);total=p.fj("Math.round(entriesFor('%s').filter(e=>!e.bookingId).reduce((n,e)=>n+num(e.kcal),0))"%day)
    x.click('[data-act=burnOpen]');p.wait(300);x.click(f'.burn-left [data-day="{day}"]');p.wait(300);said=lambda:x.locator('#burnDayBox').inner_text();assert f'{total:,} calories, 3 meals' in said() and 'left out' in said(),said()
    x.click('[data-mark=full]');p.wait(600);assert f'{total:,} calories, 3 meals' in said() and 'isn’t included' in said(),said();eq(p.err,[],'page errors')
@test('DB-21 a one-meal day 50 days ago is outside today’s estimate, not counted by it','fail','pass')
def _(b):
    f,p,g,x=burn(b,days=80,one=[50],open=True);x.fill('#burnDay',p.fj("addDays(todayStr(),-50)"));p.wait(500);t=x.locator('#burnDayBox').inner_text();assert 'doesn’t use this day' in t and 'left it out: only one meal' in t and 'This day counts' not in t,t
    eq([x.locator(f'[data-burn=food] .burn-{k}').count() for k in ('in','out')],[35,0]);eq(x.locator('[data-burn=food] .burn-old').count(),45);assert 'Not in today’s estimate' in x.locator('.burn-sheet').inner_text();eq(p.err,[],'page errors')
@test('DB-22 a late yes, or a Retry, never saves on another Sheet or a reopened screen','fail','pass')
def _(b):
    f,p,g,x=burn(b,open=True);keep=p.fj("JSON.stringify(T('Settings'))");ago=p.fj("addDays(todayStr(),-10)");same=lambda why:eq(p.fj("JSON.stringify(T('Settings'))"),keep,why)
    p.fj("(window.__ask=confirmBox,window.__sheet=SHEET_ID,confirmBox=()=>new Promise(r=>window.__yes=r))")
    ask=lambda:(x.fill('#burnStart',ago),x.click('[data-act=burnFresh]'),p.wait(200))
    for swap,why in (("closeAllSheets();ACT.burnOpen()",'closed and opened again'),("SHEET_ID=()=>'OTHER-SYNTHETIC-SHEET';render();ACT.burnOpen()",'another Sheet')):
        ask();p.fj("(()=>{%s})()"%swap);p.wait(300);p.fj("__yes(true)");p.wait(500);assert x.locator('.burn-sheet').count()==1,why;same(why);assert 'Nothing was changed' in x.locator('#banner').inner_text(),why;p.fj("(SHEET_ID=__sheet,hideBanner(),closeAllSheets(),render(),ACT.burnOpen())");p.wait(300)
    # The app's own Retry, after a save that failed.
    p.fj("(confirmBox=async()=>true,window.__batch=TrackerStore.batch,window.__fail=()=>{TrackerStore.batch=()=>{TrackerStore.batch=__batch;throw Error('Synthetic: this phone is out of space.')}})")
    p.fj('__fail()');ask();p.wait(300);same('the save failed');p.fj("(closeAllSheets(),ACT.burnOpen())");p.wait(200);p.fj("$('[data-act=bannerRetry]').click()");p.wait(500);same('Retry after reopening')
    p.fj('__fail()');ask();p.wait(300);p.fj("$('[data-act=bannerRetry]').click()");p.wait(600);eq(p.fj("S('burn_start')"),ago,'Retry on the same screen saves');now=json.loads(p.fj("JSON.stringify(T('Settings'))"));was=json.loads(keep);now.pop('burn_start');was.pop('burn_start',None);eq(now,was,'every other setting is as it was');eq(p.err,[],'page errors')
@test('DB-10 Start fresh asks first, works from that day, and can be taken back','fail','pass')
def _(b):
    f,p,g,x=burn(b,open=True);n=burn_big(x);ago=lambda d:p.fj("addDays(todayStr(),%d)"%-d);go=lambda d:(x.fill('#burnStart',d),p.wait(200),x.click('[data-act=burnFresh]'),p.wait(400))
    go(ago(10));assert 'Nothing is deleted' in x.locator('.sheet').last.inner_text();x.click('[data-x=no]');p.wait(300);eq((p.fj("S('burn_start')"),x.locator('.sheet').count()),('',1),'Cancel keeps the screen')
    rows=p.fj("Object.keys(T('FoodEntries')).length");x.click('[data-act=burnFresh]');p.wait(300);x.click('[data-x=yes]');p.wait(700);eq(p.fj("S('burn_start')"),ago(10));t=x.locator('.burn-sheet').inner_text();assert '10 of 21 days so far' in t and 'Counting from' in t,t[:300];eq(p.fj("Object.keys(T('FoodEntries')).length"),rows,'nothing deleted')
    x.click('[data-act=burnClear]');p.wait(700);eq((burn_big(x),p.fj("S('burn_start')")),(n,''));eq(p.err,[],'page errors')
@test('DB-13 offline: the answer shows, a mark is kept through a reload, and uploads once back online','fail','pass')
def _(b):
    f,p,g,x=burn(b,one=[6]);p.wait(2500);n=burn_big(x);p.fj("Object.defineProperty(navigator,'onLine',{configurable:true,get:()=>false})");day=p.fj("addDays(todayStr(),-6)")
    down=lambda q,u,path:'abort' if 'sheets.googleapis' in q.url else None;f.fail=down;x.click('[data-act=burnOpen]');p.wait(300);eq(burn_big(x),n);x.click(f'.burn-left [data-day="{day}"]');p.wait(200);x.click('[data-mark=full]');p.wait(600);left=p.fj("QUEUE.filter(o=>o.tab==='Settings').length");eq(left,1,'waiting')
    p.reload();g.evaluate("FitcoShell.go('cut')");p.wait(900);x=food(g);eq((p.fj("S('burn_marks')"),p.fj("QUEUE.filter(o=>o.tab==='Settings').length")),(day+':full',1),'kept');f.fail=None;p.fj("syncNow('x')");p.wait(4000)
    eq(p.fj('QUEUE.length'),0,'uploaded');eq([r[1] for r in next(v for k,v in f.tabs.items() if 'Settings' in k and k.startswith('CT'))[1:] if r and r[0]=='burn_marks'],[day+':full'],'once');eq(p.err,[],'page errors')
@test('DB-15 every size, theme and the largest text: readable, 44 px targets, and words for each chart','fail','pass')
def _(b):
    f,p,g,x=burn(b,one=[6],open=True)
    for w in (320,360,390,430):
        g.set_viewport_size({'width':w,'height':844})
        for theme in ('light','dark','amoled'):
            p.fj("(localStorage.setItem('fitco-theme','%s'),applyTheme())"%theme)
            for size in (100,130):
                x.evaluate("s=>document.documentElement.style.fontSize=s+'%'",size);p.wait(120);at=(w,theme,size)
                eq(x.evaluate("[document.documentElement.scrollWidth<=innerWidth,(e=>e.scrollWidth<=e.clientWidth)(document.querySelector('.sheet'))]"),[True,True],at)
                eq(x.evaluate("[...document.querySelectorAll('.burn-sheet button,.burn-sheet input,.burn-sheet summary')].filter(e=>e.getBoundingClientRect().height<43.5).map(e=>e.textContent)"),[],at)
    eq(x.locator('.burn-sheet svg[role=img][aria-label]').count(),3);x.click('.burn-words summary');p.wait(200);assert x.locator('.burn-words tbody tr').count()>=5;p.fj('render()');p.wait(200);eq(x.locator('.burn-words[open]').count(),1,'stays open');eq(p.err,[],'page errors')
@test('DB-18 a year of food and weigh-ins stays quick','fail','pass')
def _(b):
    f,p,g,x=burn(b,days=365,loss=.2);ms=p.fj("(()=>{const t=[];for(let i=0;i<9;i++){const a=performance.now();FitBurnView.card();t.push(performance.now()-a)}return t.sort((a,b)=>a-b)[4]})()");x.click('[data-act=burnOpen]');p.wait(300);full=p.fj("(()=>{const a=performance.now();ACT.burnWeeks({dataset:{weeks:'26'}});return performance.now()-a})()")
    print('         DB-18 card',round(ms,1),'ms, 26-week screen',round(full,1),'ms',flush=True);assert ms<60 and full<400,(ms,full);eq(p.err,[],'page errors')
@test('DB-20 with no connection and the files kept on the phone, Daily burn still opens and keeps a mark','fail','pass')
def _(b):
    f,p,g,x=burn(b,one=[6]);p.wait(3000);phone=p.c.storage_state();p.c.close();H.real=os.path.abspath(A.app)
    try:
        c=context(b,f,service_workers='allow',storage_state=phone,w=390,h=844);q=new_test_page(c);err=[];q.on('pageerror',lambda e:err.append(str(e)[:200]));q.goto(B);q.evaluate("navigator.serviceWorker.register('sw.js').then(()=>navigator.serviceWorker.ready)")
        q.wait_for_function("caches.keys().then(async k=>{const n=k.find(x=>x.startsWith('cut-tracker-verified-'));if(!n)return false;const c=await caches.open(n);return (await Promise.all(['burn.js','burn-view.js','burn.css'].map(f=>c.match(f)))).every(Boolean)})",timeout=60000);q.reload();q.wait_for_function("!!navigator.serviceWorker.controller",timeout=20000)
        c.set_offline(True);q.goto(B);q.wait_for_timeout(6000);q.evaluate("FitcoShell.go('cut')");q.wait_for_timeout(1500);x=food(q);assert re.search(r'\d,\d{3}',burn_big(x)),burn_big(x);x.click('[data-act=burnOpen]');q.wait_for_timeout(400);x.locator('.burn-left button').click();q.wait_for_timeout(300);x.click('[data-mark=full]');q.wait_for_timeout(700)
        eq(x.locator('.burn-left').count(),0,'the mark counts at once');q.goto(B);q.wait_for_timeout(6000);q.evaluate("FitcoShell.go('cut')");q.wait_for_timeout(1500);eq(food(q).evaluate("S('burn_marks').endsWith(':full')"),True,'and is still there after reopening offline');eq(err,[],'page errors')
    finally:H.real=None

@test('MR-15 the rings are really drawn, and they look round: light and shade across each one','fail','pass')
def _(b):
    f,p,g=daily(b,flags={**STILL,'macroRings':True},w=390,h=844);errs=[]
    for theme in('light','dark'):
        g.evaluate("t=>{localStorage.setItem('fitco-theme',t);document.documentElement.dataset.theme=t}",theme);mr_snapshot(p,{'kcal':2000,'proteinMin':150,'carbs':200,'fat':50},{'kcal':1400,'protein':110,'carbs':170,'fat':28});mr_choice(p,g,'macros');g.evaluate("FitcoShell.go('food')");p.wait(300);g.evaluate("FitcoShell.go('today')");g.wait_for_selector('.macro-ring-slot canvas',timeout=5000);p.wait(1500)
        r=g.evaluate("""()=>{const s=document.querySelector('.macro-ring-slot canvas'),c=document.createElement('canvas');c.width=s.width;c.height=s.height;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(s,0,0);const d=x.getImageData(0,0,c.width,c.height).data,o={green:[],orange:[],blue:[]};let edge=0;
          for(let i=0;i<d.length;i+=4){if(d[i+3]<250)continue;const [r,g,b]=[d[i],d[i+1],d[i+2]],l=.2126*r+.7152*g+.0722*b,n=i/4,X=n%c.width,Y=n/c.width|0;if(!X||!Y||X===c.width-1||Y===c.height-1)edge++;if(g>r&&g-b>60)o.green.push(l);else if(r-b>70&&r-g>35)o.orange.push(l);else if(b-r>90)o.blue.push(l)}
          return {edge,...Object.fromEntries(Object.entries(o).map(([k,a])=>{a.sort((x,y)=>x-y);return [k,{n:a.length,shade:a.length?a[a.length*.93|0]-a[a.length*.07|0]:0}]}))}}""")
        eq(r['edge'],0,'nothing cut off '+theme)
        for k in('green','orange','blue'):assert r[k]['n']>800 and r[k]['shade']>28,(theme,k,r)
    eq(p.err,[])
# T2 synthetic Google: exact Sheet ID, typed atomic tab+header, numerical
# append and independent readback evidence. Never accept another Sheet.
TIME_TAB='TFC Workout Times'
TIME_HEAD=['Workout root ID','Program ID','Log timestamp ms','Log version ID','Revision','Operation ID','Parent operation ID','State','Started UTC','Ended UTC','Active elapsed ms']
TIME_OUT='tfc-workout-times-outbox-v1'
TIME_CACHE='tfc-workout-times-cache-v1'
TIME_FIELDS=['root','program','logTs','version','rev','op','parent','state','start','end','elapsed']
T2_FLAGS={**STILL,'finishing':False,'workoutClock':True,'workoutClockAuto':False,'inlineExerciseFeedback':False,'groupCheckin':False,'adaptiveTraining':False,'autonomousTraining':False}
T2_ON={**T2_FLAGS,'workoutTimesSync':True}

class TimingFake(Coach321):
    def __init__(self,*a,**k):
        super().__init__(*a,**k);self.time_writes=0;self.time_creates=0
        self.time_events=[];self.legacy_writes=[];self.foreign=[]
        self.lose_time_reply=False;self.block_sheet=False
        self.hold_after_append=False;self.hold_next_time_read=False;self.held_time_read=None
    def reply(self,route,body=None,code=200):
        return route.fulfill(status=code,headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*','content-type':'application/json'},body=json.dumps(body if body is not None else {}))
    def read_response(self,route,rows):
        self.time_events.append(('read',[r[5] for r in rows[1:] if len(r)>5]))
        return self.reply(route,{'values':rows})
    def release_time_read(self):
        assert self.held_time_read is not None,'no timing read was actually held'
        route,rows=self.held_time_read;self.held_time_read=None
        return self.read_response(route,rows)
    def handle(self,route):
        q=route.request;u=U.urlsplit(q.url);path=U.unquote(u.path)
        if u.netloc!='sheets.googleapis.com' or q.method=='OPTIONS':return super().handle(route)
        m=re.match(r'^/v4/spreadsheets/([\w-]+)(.*)$',path)
        if not m or m[1]!=SID:
            self.foreign.append((q.method,path));return self.reply(route,{'error':{'message':'Foreign synthetic Sheet'}},403)
        rest=m[2]
        if self.block_sheet:return self.reply(route,{'error':{'message':'Synthetic Sheets offline'}},503)
        if q.method=='GET' and rest.startswith('/values/') and rest[len('/values/'):].strip("'")==TIME_TAB:
            eq(U.parse_qs(u.query).get('valueRenderOption'),['FORMULA'],'whole used tab with formula visibility')
            if TIME_TAB not in self.tabs:return self.reply(route,{'error':{'message':'Unable to parse range'}},400)
            rows=copy.deepcopy(self.tabs[TIME_TAB])
            if self.hold_next_time_read:
                self.hold_next_time_read=False
                assert self.held_time_read is None,'unexpected second held read'
                self.held_time_read=(route,rows);self.time_events.append(('held-read',[r[5] for r in rows[1:] if len(r)>5]));return
            return self.read_response(route,rows)
        if q.method=='POST' and rest==':batchUpdate':
            requests=json.loads(q.post_data or '{}').get('requests',[])
            if requests and ('appendCells' in requests[0] or requests[0].get('addSheet',{}).get('properties',{}).get('title')==TIME_TAB):
                def values(r):
                    vals=[]
                    for v in r['values']:
                        raw=v['userEnteredValue']
                        assert len(raw)==1 and set(raw)<={'numberValue','stringValue'},'raw scalars only'
                        vals.append(raw.get('numberValue',raw.get('stringValue','')))
                    return vals
                if 'addSheet' in requests[0]:
                    props=requests[0]['addSheet']['properties'];t=props['title'];sid=props['sheetId']
                    if t in self.tabs or sid in self.ids.values():return self.reply(route,{'error':{'message':'synthetic conflict'}},400)
                    eq(len(requests),2);h=requests[1]['updateCells']
                    eq(h['start'],{'sheetId':sid,'rowIndex':0,'columnIndex':0});eq(h['fields'],'userEnteredValue')
                    eq([values(r) for r in h['rows']],[TIME_HEAD])
                    self.tabs[t]=[list(TIME_HEAD)];self.ids[t]=sid;self.time_creates+=1;self.time_events.append(('create',sid));return self.reply(route,{'replies':[{},{}]})
                a=requests[0]['appendCells'];t=next((k for k,v in self.ids.items() if v==a['sheetId']),None)
                eq(t,TIME_TAB,'numerical tab identity');eq(len(requests),1);eq(a['fields'],'userEnteredValue');eq(len(a['rows']),1)
                r=values(a['rows'][0]);eq(len(r),11);assert r[7] in ('recorded','tombstone')
                if r[7]=='recorded':
                    assert any(z[0]==r[3] for z in self.tabs['TFC Log'][1:]),'log version must exist before timing append'
                    assert isinstance(r[10],int) and r[10]>=0
                else:
                    assert not any(str(z[0]).split('~')[0]==r[0] for z in self.tabs['TFC Log'][1:] if z and z[0]),'no tombstone until log root removed'
                    eq(r[8:11],['','',''])
                self.tabs[t].append(r);self.time_writes+=1;self.time_events.append(('append',r[5]))
                if self.hold_after_append:self.hold_after_append=False;self.hold_next_time_read=True
                if self.lose_time_reply:self.lose_time_reply=False;return route.abort()
                return self.reply(route,{'replies':[{}]})
        if q.method!='GET':self.legacy_writes.append((q.method,rest,copy.deepcopy(json.loads(q.post_data or '{}'))))
        return super().handle(route)

def timing_jobs(p):return p.js("JSON.parse(localStorage.getItem('"+TIME_OUT+"')||'[]')")
def timing_cache(p):return p.js("JSON.parse(localStorage.getItem('"+TIME_CACHE+"')||'{}')[clockScope()]??null")
def timing_rows(f):return f.tabs.get(TIME_TAB,[])[1:]
def timing_wait(p,predicate,why,timeout=30000):
    # Passive wait; never cause a flush or retry to make an assertion pass.
    until=time.monotonic()+timeout/1000
    while not predicate() and time.monotonic()<until:p.wait(100)
    if not predicate():work_status(p);raise AssertionError(why)
def timing_drained(p,f,operation,expected_rows=None,timeout=30000):
    timing_wait(p,lambda:any(r[5]==operation for r in timing_rows(f)),f'expected remote timing operation {operation}',timeout)
    x=fit(p.pg)
    try:
        x.wait_for_function("""op=>typeof window.__t==='function'&&__t('!flushing&&!loading&&!settingUp&&!activeUpload&&queue.length===0')&&
          JSON.parse(localStorage['tfc-queue']||'[]').length===0&&JSON.parse(localStorage['tfc-workout-times-outbox-v1']||'[]').length===0&&
          JSON.parse(localStorage['tfc-workout-times-cache-v1']||'{}')[__t('clockScope()')]?.heads?.some(x=>x.op===op)""",arg=operation,timeout=timeout)
    except Exception:work_status(p);raise
    matching=[r for r in timing_rows(f) if r[5]==operation];eq(len(matching),1,'one physical operation')
    row=matching[0];cache=timing_cache(p)
    eq(next(h for h in cache['heads'] if h['op']==operation),dict(zip(TIME_FIELDS,row)),'cache matches independent readback')
    append_at=next(i for i,e in enumerate(f.time_events) if e==('append',operation))
    assert any(evt[0]=='read' and operation in evt[1] for evt in f.time_events[append_at+1:]),'no complete timing readback'
    if expected_rows is not None:eq(workout_rows(f),expected_rows,'exact ordinary workout rows')
    eq(f.foreign,[],'no foreign Sheet request');return row
def timing_phone(b,flags=T2_ON,admin=False):
    f=TimingFake(flags=dict(flags));f.admin=admin
    p=Phone(b,f,w=390,h=844);p.setup('ul');p.show();work_drained(p)
    eq(f.time_writes,0);eq(f.time_creates,0)
    if flags.get('workoutTimesSync'):
        fit(p.pg).wait_for_function("""()=>typeof window.__t==='function'&&
          !!JSON.parse(localStorage['tfc-workout-times-cache-v1']||'{}')[__t('clockScope()')]""",timeout=30000)
        eq(timing_cache(p)['tabId'],None,'verified absence, no creation')
    return f,p
def timing_start(p):
    p.show();x=fit(p.pg);btn=x.locator('#start-workout-clock')
    if not btn.is_visible():btn=x.locator('#fx-clock')
    btn.click();x.wait_for_function("()=>typeof __t==='function'&&!!__t('clockRead(clockBook(),clockScope()).run')",timeout=10000)
    p.wait(400);return x
def timing_finish(p,redo=False):
    x=fit(p.pg);before=p.js('sessions.map(s=>s.id)');enter(p,99)
    p.js('window.__hands=1');x.locator('#save').click()
    if x.locator('#ovl').is_visible():x.locator('#m-act [data-act=fxfinish]').click()
    if redo:x.locator('dialog.fx-ask[open] [value=REDO]').click()
    x.wait_for_function("old=>typeof __t==='function'&&__t('sessions.map(s=>s.id)').some(x=>!old.includes(x))",arg=before,timeout=20000)
    changed=[s for s in p.js('sessions') if s['id'] not in before];eq(len(changed),1,'one new durable workout');return changed[0]
def timing_undo(p):
    x=fit(p.pg);p.js("showTab('history')")
    first=x.locator('#hist details.hist').first
    if first.get_attribute('open') is None:first.locator('summary').click()
    x.locator('#undo').click();x.locator('#undo').click()
def timing_extra(p,root):
    x=fit(p.pg);p.js("showTab('history')")
    first=x.locator('#hist details.hist').first
    if first.get_attribute('open') is None:first.locator('summary').click()
    b=first.locator('[data-clock-session="'+root+'"]:not([data-clock-cancel])');b.click()
    x.wait_for_function("root=>__t('clockRead(clockBook(),clockScope()).run?.target')==='session:'+root",arg=root,timeout=10000)
    p.wait(400);b=first.locator('[data-clock-session="'+root+'"]:not([data-clock-cancel])')
    assert first.get_attribute('open') is not None,'resuming keeps the same History row expanded'
    assert b.is_visible(),'visible History Save extra time'
    eq(b.inner_text(),'Save extra time');b.click()

@test('CLOCK-T2 real Finish waits for exact readback; Save extra time drains without legacy re-upload','fail','pass')
def _(b):
    f,p=timing_phone(b);f.hold_after_append=True
    timing_start(p);s=timing_finish(p)
    timing_wait(p,lambda:f.held_time_read is not None,'actual append must reach held readback')
    eq(f.time_creates,1);eq(f.time_writes,1)
    jobs=timing_jobs(p);eq(len(jobs),1);e=jobs[0]['event']
    eq(e['root'],s['id']);eq(e['version'],s['id']);eq(e['state'],'recorded')
    assert jobs[0]['dispatchSent'] is True and jobs[0]['attempted'] is not None
    eq(p.js('queue.length'),0,'legacy drained before timing readback')
    eq(timing_cache(p)['heads'],[],'held readback cannot claim synced')
    expected=normalized_rows(p.js('sessions.flatMap(sessionRows)'));eq(workout_rows(f),expected)
    f.release_time_read()
    first=timing_drained(p,f,e['op'],expected)
    eq(first[0],s['id']);eq(first[2],s['ts']);eq(first[4],1);eq(first[7],'recorded')
    assert first[10]>0 and first[8].endswith('Z') and first[9].endswith('Z')
    writes=len(f.legacy_writes);timing_extra(p,s['id'])
    timing_wait(p,lambda:f.time_writes==2,'Save extra time must initiate guarded drain without manual sync')
    second=timing_drained(p,f,timing_rows(f)[1][5],expected)
    eq(second[0],first[0]);eq(second[4],2);eq(second[6],first[5]);eq(second[8],first[8]);assert second[10]>first[10]
    eq(len(f.legacy_writes),writes,'extra time does not re-upload ordinary log');eq(p.err,[])

@test('CLOCK-T2 History resume keeps exact visible row and focus through readback','fail','pass')
def _(b):
    f,p=timing_phone(b)
    timing_start(p);first=timing_finish(p)
    timing_wait(p,lambda:f.time_writes==1,'first timed workout')
    timing_drained(p,f,timing_rows(f)[0][5])
    # Seed a second same-day workout via the real timer and save functions.
    # The Finished Today panel intentionally hides the normal next workout controls.
    p.js("view=state.dayIdx;renderList();workoutClockAction(document.querySelector('#start-workout-clock'))")
    assert p.js('!!clockRead(clockBook(),clockScope()).run')
    p.wait(400);p.log3(115)
    timing_wait(p,lambda:f.time_writes==2,'second timed workout')
    second=p.js('sessions[0]');eq(len(p.js('sessions')),2)
    assert first['id']!=second['id'];eq(p.js('ymd(sessions[0].ts)'),p.js('ymd(sessions[1].ts)'),'same day')
    expected=normalized_rows(p.js('sessions.flatMap(sessionRows)'));orig=timing_drained(p,f,timing_rows(f)[1][5],expected)
    eq(orig[0],second['id']);writes=len(f.legacy_writes)
    p.js("showTab('history')");x=fit(p.pg);root=second['id']
    btn='[data-clock-session="'+root+'"]:not([data-clock-cancel])'
    sibling=x.locator('#finished-today '+btn)
    eq(sibling.count(),1,'legitimate finished-today sibling');assert not sibling.is_visible()
    row=x.locator('#hist details.hist').filter(has=x.locator(btn));other=x.locator('#hist details.hist').filter(has=x.locator('[data-clock-session="'+first['id']+'"]:not([data-clock-cancel])'))
    eq(row.count(),1);eq(other.count(),1)
    row.locator('summary').click();row.locator(btn).click()
    x.wait_for_function("root=>__t('clockRead(clockBook(),clockScope()).run?.target')==='session:'+root",arg=root)
    assert row.get_attribute('open') is not None and row.locator(btn).is_visible()
    eq(row.locator(btn).inner_text(),'Save extra time');eq(other.get_attribute('open'),None)
    eq(x.evaluate("document.activeElement.dataset.clockSession"),root,'focus exact visible root')
    eq(x.evaluate("document.activeElement.tagName"),'BUTTON','no editable keyboard target')
    p.js('renderSessions()');assert row.get_attribute('open') is not None
    eq(x.evaluate("document.activeElement.dataset.clockSession"),root,'focus survives same-route rerender')
    # Actual delayed ledger readback, with focus moved outside the row.
    f.hold_next_time_read=True;p.js('void loadAll(true)')
    timing_wait(p,lambda:f.held_time_read is not None,'held timing readback')
    x.locator('#past-add').focus();eq(x.evaluate('document.activeElement.id'),'past-add')
    f.release_time_read();work_drained(p)
    assert row.get_attribute('open') is not None and row.locator(btn).is_visible()
    eq(x.evaluate('document.activeElement.id'),'past-add','no focus theft after readback')
    row.locator('summary').click();p.js('renderSessions()');eq(row.get_attribute('open'),None,'intentional collapse stays closed')
    row.locator('summary').click();row.locator(btn).click()
    timing_wait(p,lambda:f.time_writes==3,'same root extra time saved')
    updated=timing_drained(p,f,timing_rows(f)[2][5],expected)
    eq(updated[0],root);eq(updated[4],2);eq(updated[6],orig[5]);eq(updated[8],orig[8]);assert updated[10]>orig[10]
    eq(len(f.legacy_writes),writes,'no extra ordinary row writes');eq(p.err,[])

@test('CLOCK-T2 default OFF for ordinary and admin; explicit feature enable captures only new timing','fail','pass')
def _(b):
    f,p=timing_phone(b,T2_FLAGS,False);eq(p.js("FitcoFlags.on('workoutTimesSync')"),False)
    timing_start(p);s=timing_finish(p);work_drained(p)
    eq(workout_rows(f),normalized_rows(p.js('sessions.flatMap(sessionRows)')));eq(timing_jobs(p),[]);eq(f.time_writes,0);eq(f.time_creates,0)
    assert p.js("Number.isSafeInteger(clockRead(clockBook(),clockScope()).saved["+json.dumps(s['id'])+"])")
    eq(p.err,[]);p.c.close()
    f,p=timing_phone(b,T2_FLAGS,True);g=p.pg
    eq(p.js("FitcoFlags.on('workoutTimesSync')"),False,'admin default OFF')
    g.click('nav [data-go=more]');g.click('[data-row=people]');g.wait_for_selector('.pp-list [data-open="0"]');g.click('.pp-list [data-open="0"]')
    person=g.locator('.pp-person:not([hidden])');person.locator('[role=tab]',has_text='Workout').click()
    switch=person.locator('[role=switch][data-fc-key="workoutTimesSync"]');eq(switch.get_attribute('aria-checked'),'false')
    switch.click();g.wait_for_function("FitcoFlags.on('workoutTimesSync')===true",timeout=10000);eq(switch.get_attribute('aria-checked'),'true')
    calls=[c for c in f.calls if c[0]=='/admin/flag' and c[1].get('key')=='workoutTimesSync'];eq(len(calls),1)
    eq(f.time_writes,0);eq(f.time_creates,0)
    timing_start(p);s=timing_finish(p);timing_wait(p,lambda:f.time_writes==1,'new timed workout actually reaches ledger')
    timing_drained(p,f,timing_rows(f)[0][5],normalized_rows(p.js('sessions.flatMap(sessionRows)')));eq(timing_rows(f)[0][0],s['id']);eq(p.err,[])

@test('CLOCK-T2 offline Finish persists exact outbox across reload; lost reply recovered once by exact readback','fail','pass')
def _(b):
    f,p=timing_phone(b);timing_start(p);p.c.set_offline(True)
    s=timing_finish(p);jobs=timing_jobs(p);eq(len(jobs),1);eq(jobs[0]['event']['root'],s['id'])
    eq(jobs[0]['attempted'],None);eq(f.time_writes,0);eq(f.time_creates,0)
    saved=copy.deepcopy(jobs[0]);legacy=p.js("JSON.parse(localStorage['tfc-queue'])");assert legacy and any(op['t']=='append' for op in legacy)
    # Close before reconnect to prevent old page draining first. Block only
    # synthetic remote Sheets so local app can reload without service worker.
    p.pg.goto('about:blank');f.block_sheet=True;p.c.set_offline(False);p.pg.goto(B)
    p.pg.wait_for_selector('iframe[src*=fitness]',state='attached',timeout=30000)
    fit(p.pg).wait_for_function("()=>typeof __t==='function'&&__t('signedIn()&&!flushing&&!loading')",timeout=30000)
    eq(timing_jobs(p),[saved],'unchanged timing intent on reopen')
    eq(p.js("JSON.parse(localStorage['tfc-queue'])")[0]['rows'],legacy[0]['rows'],'exact ordinary pending sets survive')
    assert any(z['id']==s['id'] for z in p.js('sessions'));eq(f.time_writes,0)
    f.block_sheet=False;f.lose_time_reply=True;p.js('(flush(),1)') # intentional reconnect recovery
    timing_wait(p,lambda:f.time_writes==1,'remote append actually commits before lost reply')
    fit(p.pg).wait_for_function("()=>__t('!flushing')",timeout=10000)
    eq(timing_jobs(p)[0]['event'],saved['event']);assert timing_jobs(p)[0]['dispatchSent']
    p.c.set_offline(True);p.pg.goto('about:blank');f.block_sheet=True;p.c.set_offline(False);p.pg.goto(B)
    p.pg.wait_for_selector('iframe[src*=fitness]',state='attached',timeout=30000)
    fit(p.pg).wait_for_function("()=>typeof __t==='function'&&__t('signedIn()&&!flushing&&!loading')",timeout=30000)
    assert timing_jobs(p)[0]['dispatchSent'];eq(timing_jobs(p)[0]['event'],saved['event']);eq(f.time_writes,1)
    f.block_sheet=False;p.js('(flush(),1)') # explicit retry of known lost reply
    timing_drained(p,f,saved['event']['op'],normalized_rows(p.js('sessions.flatMap(sessionRows)')))
    eq(f.time_writes,1);eq(f.time_creates,1);eq(p.err,[])

@test('CLOCK-T2 initial timing deletion proof, actual Undo tombstone and explicit redo preserve original root','fail','pass')
def _(b):
    f,p=timing_phone(b);timing_start(p);s=timing_finish(p)
    timing_wait(p,lambda:f.time_writes==1,'initial timing reached Sheet')
    first=timing_drained(p,f,timing_rows(f)[0][5],normalized_rows(p.js('sessions.flatMap(sessionRows)')))
    original_rows=workout_rows(f)
    p.js("localStorage.removeItem('"+TIME_CACHE+"')");timing_undo(p) # simulate fresh cache-missing device
    x=fit(p.pg);assert 'Check Sync first' in x.locator('#warn-t').inner_text()
    eq(p.js('sessions[0].id'),s['id']);eq(workout_rows(f),original_rows);eq(timing_jobs(p),[]);eq(f.time_writes,1)
    p.js('(loadAll(true),1)') # user verifies timing before a previously refused Undo
    x.wait_for_function("""op=>JSON.parse(localStorage['tfc-workout-times-cache-v1']||'{}')[__t('clockScope()')]?.heads?.some(h=>h.op===op)&&__t('!loading')""",arg=first[5],timeout=30000)
    timing_undo(p);timing_wait(p,lambda:f.time_writes==2,'Undo creates private tombstone')
    tomb=timing_drained(p,f,timing_rows(f)[1][5],[])
    eq(tomb[0],first[0]);eq(tomb[2],first[2]);eq(tomb[4],2);eq(tomb[6],first[5]);eq(tomb[7],'tombstone');eq(tomb[8:11],['','',''])
    eq(p.js('sessions.length'),0)
    timing_start(p);redo=timing_finish(p,True)
    timing_wait(p,lambda:f.time_writes==3,'explicit redo actually reaches ledger')
    third=timing_drained(p,f,timing_rows(f)[2][5],normalized_rows(p.js('sessions.flatMap(sessionRows)')))
    assert redo['id'].startswith(first[0]+'~')
    eq(third[0],first[0]);eq(third[2],first[2]);eq(third[3],redo['id']);eq(third[4],3);eq(third[6],tomb[5]);eq(third[8],first[8]);assert third[10]>=first[10]
    eq({r[0] for r in f.tabs['TFC Log'][1:] if r and r[0]},{redo['id']});eq(p.err,[])

@test('CLOCK-T2 stale same-email Sheet or account during read keeps exact pending job on its original scope','fail','pass')
def _(b):
    f,p=timing_phone(b);timing_start(p);s=timing_finish(p)
    timing_wait(p,lambda:f.time_writes==1,'initial timed workout synced');timing_drained(p,f,timing_rows(f)[0][5])
    for i,change in enumerate(('sheet','account'),start=2):
        f.hold_next_time_read=True;timing_extra(p,s['id'])
        timing_wait(p,lambda:f.held_time_read is not None,'timing read actually in flight')
        before=timing_jobs(p);eq(len(before),1)
        original=p.js('clone(syncCfg)');p.js('window.__originalTimingOwner=FitcoGuard.owner')
        if change=='sheet':
            p.js("""(()=>{FitcoGuard.owner=()=>({...window.__originalTimingOwner(),id:'FOREIGN-SYNTHETIC-SHEET-NEVER-USE'});syncCfg={...syncCfg,url:'https://docs.google.com/spreadsheets/d/FOREIGN-SYNTHETIC-SHEET-NEVER-USE/edit'}})()""")
        else:p.js("""FitcoGuard.owner=()=>({...window.__originalTimingOwner(),email:'other.synthetic@example.invalid'})""")
        f.release_time_read();fit(p.pg).wait_for_function("()=>__t('!flushing')",timeout=15000)
        eq(timing_jobs(p),before,'original scoped job stays exact');eq(f.time_writes,i-1);eq(f.foreign,[])
        p.js("FitcoGuard.owner=window.__originalTimingOwner;syncCfg="+json.dumps(original))
        p.js('(flush(),1)') # explicit restore of verified owner/sheet
        timing_drained(p,f,before[0]['event']['op'],normalized_rows(p.js('sessions.flatMap(sessionRows)')))
        eq(f.time_writes,i);eq(f.foreign,[])
    eq(p.err,[])

@test('CLOCK-T2 enabled actual import uses new proof; cache-missing collision and stale modal cannot mutate log','fail','pass')
def _(b):
    f,p=timing_phone(b);timing_start(p);s=timing_finish(p)
    timing_wait(p,lambda:f.time_writes==1,'initial timed workout synced');first=timing_drained(p,f,timing_rows(f)[0][5])
    before=workout_rows(f);x=fit(p.pg);p.js("showTab('admin')")
    data=p.js("({program:{days:clone(PG)},state:clone(state),settings:clone(settings),notes:clone(notes),sessions:clone(sessions)})")
    def choose(d):
        x.locator('#g-file').set_input_files({'name':'synthetic-timing-export.json','mimeType':'application/json','buffer':json.dumps(d).encode()})
        x.locator('#m-act [data-act=doimport]').wait_for()
    bad=copy.deepcopy(data);bad['sessions'][0]['sets'][0]['w']+=1
    p.js("localStorage.removeItem('"+TIME_CACHE+"')");choose(bad);x.locator('#m-act [data-act=doimport]').click()
    timing_wait(p,lambda:x.locator('#warnbar').is_visible() and 'collides' in x.locator('#warn-t').inner_text(),'fresh ledger must reject import collision')
    eq(workout_rows(f),before);eq(timing_jobs(p),[]);eq(f.time_writes,1);p.js('closeModal()')
    removed=copy.deepcopy(data);removed['sessions']=[]
    choose(removed);f.hold_next_time_read=True;x.locator('#m-act [data-act=doimport]').click()
    timing_wait(p,lambda:f.held_time_read is not None,'actual import reads ledger')
    p.js('closeModal()');f.release_time_read();x.wait_for_function("()=>__t('!timingImportFlight')",timeout=15000)
    eq(workout_rows(f),before);eq(timing_jobs(p),[]);eq(f.time_writes,1)
    choose(removed);x.locator('#m-act [data-act=doimport]').click()
    timing_wait(p,lambda:f.time_writes==2,'fresh confirmed import creates only timing tombstone of removed root')
    tomb=timing_drained(p,f,timing_rows(f)[1][5],[])
    eq(tomb[0],first[0]);eq(tomb[7],'tombstone');eq(tomb[6],first[5]);eq(p.err,[])


@test('LG-01 Liquid Glass toggles in place with a typed workout and pending food','fail','pass')
def _(b):
    # Real application routes/flags, fake account and Sheet only. Same state probe as the handoff.
    f=TimingFake(flags={**T2_FLAGS,'restTimer':True,'glassUI':True,'workoutTimesSync':True,'plannedMeals':True});f.admin=False
    p=Eater(b,f,w=390,h=844);p.setup('ul');p.fsetup();g=p.pg
    lg=lambda:[x.evaluate("document.documentElement.hasAttribute('data-lg')") for x in g.frames]
    assert all(lg()),('ON by default',lg());p.show();p.wait(500);timing_start(p);p.wait(1500)
    x=fit(g);x.locator('.rows input').nth(0).fill('100');x.locator('.rows input').nth(1).fill('6');p.wait(500)
    p.c.set_offline(True);p.fj("CT.addentry({day:todayStr(),meal:'snack',grams:50,food:{id:'zz',name:'Offline rice',p100:3,c100:28,f100:1,fib100:0}})");p.wait(800)
    x.evaluate("for(const e of [document.scrollingElement,document.querySelector('main')])if(e)e.scrollTop=420");p.wait(300)
    look=lambda:{'food waiting':len(json.loads(g.evaluate("localStorage['ct_queue_v1']||'[]'"))),'typed':[x.locator('.rows input').nth(i).input_value() for i in (0,1)],'scroll':x.evaluate("Math.max(document.scrollingElement.scrollTop,document.querySelector('main')?.scrollTop||0)"),'timer runs':p.js("!!JSON.parse(localStorage['tfc-workout-clock-v1']||'{}')[clockScope()]")}
    a=look();assert a['food waiting']>0 and a['timer runs'],a;g.evaluate("window.__same=1");x.evaluate("window.__same=1")
    for v in (False,True,False,True,False,True):
        wan_flag(f,g,v,'liquidGlass');p.wait(700);assert all(q==v for q in lg()),(v,lg());eq(look(),a,'glass '+str(v))
    eq([g.evaluate("window.__same"),x.evaluate("window.__same")],[1,1],'no reload');eq(g.evaluate("FitcoFlags.on('futureFoodPlan')"),False,'food retirement remains off')
    # OS accessibility should disable new full-screen frost as well as card frost.
    cdp=p.c.new_cdp_session(g);cdp.send('Emulation.setEmulatedMedia',{'features':[{'name':'prefers-reduced-transparency','value':'reduce'}]})
    eq(g.evaluate("getComputedStyle(document.querySelector('#scenery'),':after').backdropFilter"),'none','reduced transparency')
    wan_flag(f,g,False,'glassUI');p.wait(700);eq(any(lg()),False,'master off');wan_flag(f,g,True,'glassUI');p.wait(500);assert all(lg())
    p.c.set_offline(False);p.fj("syncNow('x')");p.wait(3000);eq(len(json.loads(g.evaluate("localStorage['ct_queue_v1']||'[]'"))),0,'offline food synced');eq(len([r for r in f.tabs['CT_FoodEntries'] if any('Offline rice' in str(c) for c in r)]),1,'once');eq(p.err,[])


@test('LG-02 deeper glass covers actual settings and pop-ups with original geometry and OFF parity','fail','pass')
def _(b):
    f,p,g=daily(b,flags={**STILL,'glassUI':True,'liquidGlass':False,'clearGlass':False},admin=True,w=390,h=844)
    sample="""q=>{const e=[...document.querySelectorAll(q)].filter(x=>x.checkVisibility()).pop();if(!e)throw Error(q+' missing');const s=getComputedStyle(e),r=e.getBoundingClientRect();return {paint:[s.backgroundColor,s.backgroundImage,s.boxShadow],box:[r.width,r.height].map(Math.round),blur:s.backdropFilter}}"""
    def check(fr,q,label):
        p.wait(400);off=fr.evaluate(sample,q)
        wan_flag(f,g,True,'liquidGlass');p.wait(500);on=fr.evaluate(sample,q)
        assert on['paint']!=off['paint'],label+' should get the new surface'
        eq(on['box'],off['box'],label+' geometry')
        if q!='#dialog':eq(on['blur'],off['blur'],label+' no new nested blur')
        wan_flag(f,g,False,'liquidGlass');p.wait(500);eq(fr.evaluate(sample,q),off,label+' OFF parity')
    for theme in ('dark','light','amoled'):
        g.evaluate("FitcoShell.go('prefs')");p.wait(400);g.select_option('#theme',theme);p.wait(400)
        check(g,'#dialog',theme+' settings dialog');check(g,'.settings-hub section>div',theme+' settings group')
        g.click('#close');g.evaluate("FitcoShell.go('report')");p.wait(400);check(g,'.fx-card',theme+' tool card');g.locator('.fx-x').click()
        g.evaluate("FitcoShell.go('food')");p.wait(700);p.fj("openAdd('lunch')");p.wait(400);check(food(g),'.sheet',theme+' food sheet');p.fj('closeAllSheets()')
        g.evaluate("FitcoShell.go('workout')");p.wait(700);x=fit(g);p.js("openModal('Synthetic review','<p>Check the details</p>',[{id:'cancel',label:'Cancel'}])");p.wait(400);check(x,'#ovl .modal',theme+' workout dialog');p.js('closeModal()')
    g.evaluate("FitcoShell.go('prefs')");p.wait(400);wan_flag(f,g,True,'liquidGlass');p.wait(400)
    cdp=p.c.new_cdp_session(g);cdp.send('Emulation.setEmulatedMedia',{'features':[{'name':'prefers-reduced-transparency','value':'reduce'}]})
    eq(g.evaluate("getComputedStyle(document.querySelector('#dialog')).backdropFilter"),'none','reduced transparency');eq(g.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--lg-dialog-body').trim()"),'1','solid form');eq(p.err,[],'page errors')


# ---- FITCO-LAYOUT-01 (tidyLayout) and the smarter Coach (coachInsight). Both are off for everyone until they are turned on for one person. ----
TIDY={**STILL,'tidyLayout':True,'askCoach':True,'coachQuestions':True}
SMART={**TIDY,'coachInsight':True}
rows_of=lambda g:g.evaluate("[...document.querySelectorAll('#page .st-name')].filter(e=>e.getClientRects().length).map(e=>e.innerText.trim())")
heads=lambda fr:fr.evaluate("[...document.querySelectorAll('h2,summary h3')].filter(e=>e.getClientRects().length).map(e=>e.innerText.replace(/\\s+/g,' ').trim())")
def go(p,k,ms=900):p.pg.evaluate("k=>FitcoShell.go(k)",k);p.wait(ms)
def ci_log(p,days=36):
    """Made-up food and weigh-ins: 2,000 calories, protein far under the target, losing about 1 lb a week."""
    p.fj("(n=>TrackerStore.batch(()=>{for(const r of Object.values(T('Phases')))delete T('Phases')[r.id];putRec('Phases',{id:'p0',startDate:addDays(todayStr(),-60),phase:'cut',kcal:2100,proteinMin:180});for(let d=1;d<=n;d++)for(const m of ['breakfast','lunch'])CT.addentry({day:addDays(todayStr(),-d),meal:m,grams:1000,food:{id:'syn',name:'Made-up meal',p100:5,c100:12,f100:3.5}});for(let d=0;d<=n;d++)CT.upsertdaily(addDays(todayStr(),-d),{weight:Math.round((200+d/7)*10)/10});return {status:'ok'}}))(%d)"%days);p.wait(600)
@test('TL-01 the switch off: no Ask bar, no new tabs, and More is the page it was','fail','pass')
def _(b):
    f,p,g=daily(b,admin=True);eq(g.locator('.ask-bar').count(),0);go(p,'more');a=rows_of(g);assert 'Food settings' in a and 'Workout settings' in a and 'Coach tools' not in a,a
    go(p,'cut');eq(g.locator('#progressSwitch.tidy').count(),0);assert 'Anchor lifts' in ' '.join(heads(food(g))),heads(food(g))
    for k in('programHub','coachHub','fitExercises'):go(p,k);eq(route(g),'more',k)
    # Turned on and off again: the same rows as before.
    wan_flag(f,g,True,'tidyLayout');go(p,'more');t=rows_of(g);assert len(t)<=17 and 'Coach tools' in t,t;wan_flag(f,g,False,'tidyLayout');go(p,'more');eq(rows_of(g),a);eq(p.err,[],'page errors')
@test('TL-02 Ask the Coach is first on Today, opens in one tap, and is not there for someone without it','fail','pass')
def _(b):
    f,p,g=daily(b,flags=TIDY);x=g.locator('.ask-bar');eq(x.count(),1);assert x.bounding_box()['height']>=56
    eq(g.evaluate("(e=>e.previousElementSibling.matches('h1,.eyebrow,.head,header,div')&&!e.previousElementSibling.matches('.box,section'))(document.querySelector('.ask-bar'))"),True,'nothing but the greeting above it')
    x.click();p.wait(700);eq(g.locator('#ask').count(),1);back(p);eq((g.locator('#dialog[open]').count(),route(g)),(0,'today'))
    for k in('askCoach','coachQuestions'):wan_flag(f,g,False,k)
    go(p,'today');eq(g.locator('.ask-bar').count(),0);eq(p.err,[],'page errors')
@test('TL-03 Progress: Body, Training, Muscles, Insights, Share. Each thing once, and Back works','fail','pass')
def _(b):
    f,p,g=daily(b,flags=TIDY);ci_log(p);g.locator('nav [data-go=cut]').click();p.wait(900);T=lambda:g.evaluate("[...document.querySelectorAll('#progressSwitch button')].map(b=>b.textContent+(b.getAttribute('aria-pressed')==='true'?'*':''))")
    wan_flag(f,g,False,'muscleMap');p.wait(700);go(p,'cut',700);eq(T(),['Body*','Training','Insights','Share'],'map off');wan_flag(f,g,True,'muscleMap');p.wait(700);go(p,'cut',700);eq(T(),['Body*','Training','Muscles','Insights','Share']);h=' | '.join(heads(food(g)))
    for gone in('Anchor lifts','Sessions','Recent workouts'):assert gone not in h,h
    assert 'Weigh-ins' in h,h
    x=food(g);x.locator('#weighMore > summary').click();p.wait(300);assert x.locator('#weighMore input').first.is_visible(),'a past weigh-in can still be added'
    g.locator('#progressSwitch button',has_text='Training').click();p.wait(900);eq((route(g),T()[1]),('history','Training*'));eq(g.locator('nav [aria-current]').inner_text().strip(),'Progress');eq(g.locator('#screen').inner_text(),'Progress')
    g.locator('#progressSwitch button',has_text='Insights').click();p.wait(900);assert g.locator('#insight-signals').count()==1 and 'Example' not in g.locator('#insight-signals').inner_text()
    back(p);eq(route(g),'today','tabs are one place, so Back leaves Progress');go(p,'insights');eq(route(g),'trends','the old Insights address opens the joined page');eq(p.err,[],'page errors')
@test('TL-04 days marked in the Sheet sit in Workout history, once, and nothing is written','fail','pass')
def _(b):
    f,p,g=daily(b,flags=TIDY);p.fj("(()=>{for(const [i,s] of [[2,'Upper A'],[4,'Lower A']])CT.upsertworkout(addDays(todayStr(),-i),{session:s,completed:true,mainSetsDone:true})})()");p.wait(1500);n=len(f.log);go(p,'history');x=p.fit() if hasattr(p,'fit') else g.frames[[('fitness.html' in q.url) for q in g.frames].index(True)]
    assert 'Workout history' in heads(x),heads(x);x.locator('#sheet-days > summary').click();p.wait(200);t=x.locator('#sheet-days').inner_text();assert 'Upper A' in t and 'Lower A' in t and 'Main sets done' in t,t
    enter(p,3);p.js("save()");p.wait(900);go(p,'history');eq(x.locator('#sheet-days li').count(),2,'today was logged in the app, so it is not listed twice');eq([l for l in f.log[n:] if l[0] in('POST','PUT') and 'values' in l[1] and 'Workouts' in str(l) and 'tracker' in str(l)],[]);eq(p.err,[],'page errors')
@test('TL-05 every row on every new page opens the right thing, and Back returns to it','fail','pass')
def _(b):
    f,p,g=daily(b,flags=TIDY,admin=True);seen=0;one=('fitPrograms','fitExercises','fitBlock','fitTargets','fitSpecial','fitSheet','ctPlan','ctBookings','ctFoods','ctBackup','ctCards','ctPhotoTest','ctSheet');more=lambda:g.locator('nav [data-go=more]').click()
    for hub in('programHub','foodHub','syncHub','helpHub','coachHub'):
        more();p.wait(500);g.locator(f'#page [data-go={hub}]').click();p.wait(500);eq(route(g),hub);keys=g.evaluate("[...document.querySelectorAll('#page [data-go]')].filter(e=>e.getClientRects().length).map(e=>e.dataset.go)");eq(len(keys)+g.locator('#page a[href]:visible').count(),len(rows_of(g)),hub)
        for k in keys:
            if k in('website','refresh','updates','support','logs','people','ctTour','fitTour','ctChecks','fitChecks'):continue   # leave the app, or have their own tests
            g.locator(f'#page [data-go={k}]').click();p.wait(1100);seen+=1
            if k in one:
                fr=[q for q in g.frames[1:] if q.frame_element().is_visible()];eq(len(fr),1,k);h=fr[0].evaluate("[...document.querySelectorAll('.panel,.card')].filter(e=>e.getClientRects().length&&e.offsetHeight>40&&!e.parentElement.closest('.panel,.card')).length");eq(h,1,'one panel for '+k)
            back(p);p.wait(300)
            if g.locator('#dialog[open]').count():back(p)
            p.wait(300)
            eq(route(g),hub,'Back from '+k)
    assert seen>=20,seen;go(p,'food');eq(food(g).locator('#fx').count(),0,'no help note is left behind');eq(p.err,[],'page errors')
@test('TL-06 search still finds what moved, by its own name','fail','pass')
def _(b):
    f,p,g=daily(b,flags=TIDY);go(p,'more');box=g.locator('#page input[type=search]')
    for q,want in(('swap','Exercises'),('booking','Bookings'),('tour','Workout tour'),('history','Workout history'),('leave','Leave')):
        box.fill(q);p.wait(250);assert any(want.lower() in n.lower() for n in rows_of(g)),(q,rows_of(g))
    box.fill('');p.wait(200);assert len(rows_of(g))<=16,rows_of(g);assert 'Coach tools' not in rows_of(g);eq(p.err,[],'page errors')
@test('TL-07 people only get their own parts: tester, food only, workouts only, Essential','fail','pass')
def _(b):
    f,p,g=daily(b,flags=TIDY)
    for k in('coachHub','ctPhotoTest','ctSheet','fitSheet'):go(p,k,700);assert route(g) in('more','today'),(k,route(g))
    wan_flag(f,g,True,'essentialMode');go(p,'today');eq(g.locator('.ask-bar').count(),0);go(p,'more');assert 'Coach tools' not in rows_of(g) and 'Program' not in rows_of(g),rows_of(g);go(p,'programHub');eq(route(g),'more')
    for off,gone in(({'nutrition':False,'weight':False,'photos':False},('Food settings',)),({'workouts':False},('Program','Workout preferences'))):
        q=Eater(b,Fake(flags={**TIDY,'combined':True,'workouts':True,'nutrition':True,'weight':True,**off}));q.fsetup() if 'workouts' in off else q.setup('ul');q.wait(500);h=q.pg;h.evaluate("FitcoShell.go('more')");q.wait(700);r=rows_of(h);assert not set(gone)&set(r),(off,r);h.evaluate("FitcoShell.go('today')");q.wait(400);assert h.locator('.ask-bar').count()<=1;eq(q.err,[],str(off))
    eq(p.err,[],'page errors')
@test('TL-08 small phones, the largest text and every theme: nothing runs off the side','fail','pass')
def _(b):
    f,p,g=daily(b,flags=SMART,admin=True);ci_log(p)
    for w,h in((320,568),(360,640),(430,932)):
        g.set_viewport_size({'width':w,'height':h})
        for theme in('light','dark','amoled'):
            g.evaluate("t=>{document.documentElement.dataset.theme=t}",theme)
            for k in('today','more','programHub','coachHub','history','trends'):
                go(p,k,250);eq(g.evaluate("(()=>{const b=document.querySelector('#page');return [document.documentElement.scrollWidth<=innerWidth,b.scrollWidth<=b.clientWidth+1]})()"),[True,True],f'{w} {theme} {k}')
            go(p,'cut',300);eq(g.evaluate("[...document.querySelectorAll('#progressSwitch button')].every(b=>b.scrollWidth<=b.clientWidth+1&&b.getBoundingClientRect().height>=44)"),True,f'tabs {w}')
    eq(p.err,[],'page errors')
@test('CI-01 the line in the Ask bar is true, one tap answers it, and a dead switch hides it','fail','pass')
def _(b):
    f,p,g=daily(b,flags=SMART);ci_log(p);go(p,'food',400);go(p,'today',1500);x=g.locator('.ask-bar');assert 'Protein was short on 7 of 7 logged days' in x.inner_text(),x.inner_text()
    x.click();p.wait(1200);assert g.input_value('#ask-q')=='Did I hit my protein over the last 7 days?' and '0 of 7' in g.locator('#ask-a strong').inner_text();back(p)
    go(p,'more');go(p,'today',300);assert 'Protein was short' in g.locator('.ask-bar').inner_text(),'still there right away'
    # A plain way in never carries an old question.
    go(p,'ask',700);eq(g.input_value('#ask-q'),'');back(p)
    wan_flag(f,g,False,'coachInsight');go(p,'today',900);assert 'Protein was short' not in g.locator('.ask-bar').inner_text();eq(g.locator('.ask-bar[data-ask]').count(),0)
    wan_flag(f,g,True,'coachInsight');go(p,'today',900);wan_flag(f,g,True,'pauseEnhancements');go(p,'today',900);eq(g.locator('.ask-bar').count(),0,'the emergency pause removes it');eq(p.err,[],'page errors')
@test('CI-02 reasons, what-ifs, the review and follow-ups: nothing sent, nothing saved','fail','pass')
def _(b):
    f,p,g=daily(b,flags={**SMART,'dailyBurn':True});ci_log(p);p.fj('(META.lastSync=META.lastSync||Date.now(),1)');p.wait(2500);go(p,'today',900);go(p,'ask',700);n=len(f.log);net=[];g.on('request',lambda r:net.append(r.url));snap=lambda:p.fj("JSON.stringify([DB.tabs||DB,typeof PENDING==='object'?PENDING:0]).length");s=snap();keep=g.evaluate("Object.keys(localStorage).length")
    def ask(q):g.fill('#ask-q',q);g.keyboard.press('Enter');p.wait(450);return g.locator('#ask-a').inner_text()
    t=ask('How was my week?');assert 'Finished food days' in t and '7 of 7' in t and 'Hit your protein more often' in t,t
    t=ask('What if I ate 200 more calories a day?');assert 'lb a week' in t and 'Nothing changed in your plan' in t,t
    t=ask('What was my average weight over the last 60 days?');t=ask('why?');assert 'Why your weight moved' in t,t
    ask('average calories last 7 days');t=ask('what about last month?');assert 'last 30 days' in t,t
    t=ask('what if I ate 900 calories');assert 'can’t help with' in t and 'doctor' in t and 'You would eat' not in t,t
    t=ask('my knee hurts, what if I add 2 sets for legs');assert 'Ask a doctor' in t,t
    t=ask('what is my daily burn');assert 'calories a day' in t and 'your targets have not changed' in t,t
    eq([u for u in net if not u.startswith(('data:','blob:'))],[],'no requests');eq(len(f.log),n);eq(snap(),s,'the log');eq(g.evaluate("Object.keys(localStorage).length"),keep);eq(p.err,[],'page errors')
@test('CI-03 off: the Coach answers exactly as before','fail','pass')
def _(b):
    f,p,g=daily(b,flags=TIDY);ci_log(p);go(p,'today',900);eq(g.locator('.ask-bar[data-ask]').count(),0);go(p,'ask',700);assert 'Reasons and what-ifs' not in g.locator('#coach-more').inner_text()
    g.fill('#ask-q','How was my week?');g.keyboard.press('Enter');p.wait(400);assert 'not sure' in g.locator('#ask-a').inner_text();eq(p.err,[],'page errors')
@test('CI-04 with Daily burn on: the Coach gives the number on the card, and what-ifs use it','fail','pass')
def _(b):
    f,p,g=daily(b,flags={**SMART,'dailyBurn':True});ci_log(p);p.fj("(META.lastSync=META.lastSync||Date.now(),render())");go(p,'cut',1200);n=p.fj("FitBurn.latest(FitBurn.read({entries:Object.values(T('FoodEntries')),daily:Object.values(T('Daily')),confirmed:FoodKit.confirmed,phases:phaseRows().map(x=>({startDate:x.startDate,kcal:x.kcal}))}),todayStr()).now")
    assert n['ready'],n;want=f"{n['burn']:,}";assert want in food(g).locator('#view').inner_text(),'the card';go(p,'today',900);go(p,'ask',700)
    def ask(q):g.fill('#ask-q',q);g.keyboard.press('Enter');p.wait(500);return g.locator('#ask-a').inner_text()
    t=ask('What is my daily burn?');assert want in t and 'your targets have not changed' in t,(want,t);t=ask('what if I ate 2,200 calories');assert 'Your daily burn' in t and want in t and 'Daily burn estimate' in t,t
    wan_flag(f,g,False,'dailyBurn');back(p);go(p,'ask',700);t=ask('What is my daily burn?');assert 'off for you' in t and want not in t,t;eq(p.err,[],'page errors')
# ---- FITCO-NAV-COACH-01 on 3.2.37: what may not change, leak, or be written ----
LOOSE="[...document.querySelectorAll('.panel,section.card')].filter(e=>e.getClientRects().length&&e.offsetHeight>30&&!e.parentElement.closest('.panel,.card')).map(e=>(e.querySelector('h2,summary')?.innerText||'').trim().replace(/\\s+/g,' ').replace(/ \\(\\d+\\)$/,''))"
def panels(g):
    """Titles of the settings panels on the screen right now."""
    return set(t for q in g.frames[1:] if q.parent_frame==g.main_frame and q.frame_element().is_visible() for t in q.evaluate(LOOSE) if t)
@test('TL-09 no settings panel is lost: everything the old lists hold opens from a row in the new ones','fail','pass')
def _(b):
    all_={**STILL,'askCoach':True,'coachQuestions':True,'foodCleanup':True,'plannedMeals':True,'specialization':True,'adaptiveTraining':True,'reminders':True,'smartDrift':True,'coachNudge':True}
    for who,admin,off in(('admin',True,{}),('person',False,{}),('food only',False,{'workouts':False}),('weight only',False,{'workouts':False,'nutrition':False,'photos':False}),('workouts only',False,{'nutrition':False,'weight':False,'photos':False})):
        f,p,g=daily(b,flags=all_,admin=admin);[wan_flag(f,g,v,k) for k,v in off.items()];p.wait(700);old=set()
        for k in('ctAdmin','fitAdmin'):
            go(p,k,1100)
            if route(g)==k:old|=panels(g)
        wan_flag(f,g,True,'tidyLayout');p.wait(600);go(p,'more',500);new=set();keys=lambda:g.evaluate("[...document.querySelectorAll('#page [data-go]')].filter(e=>e.getClientRects().length).map(e=>e.dataset.go)");top=keys()
        for k in [x for x in top if re.match('fit[A-Z]|ct[A-Z]|notifications',x)]+[y for h in top if h.endswith('Hub') for y in (go(p,h,350),keys())[1] if re.match('fit(?!New|Tour|Help|Checks|Setup)[A-Z]|ct(?!New|Tour|Help|Checks|Setup)[A-Z]|progression',y)]:
            go(p,k,900);new|=panels(g)
        names=lambda s:{'Google Sheet' if x=='Your data' else x for x in s};lost=names(old)-names(new);eq(lost,set(),who+' lost');print('         '+who+':',len(old),'panels, none lost',flush=True);eq(p.err,[],'page errors')
@test('TL-10 somebody without Food or Workouts sees on Progress what they saw before','fail','pass')
def _(b):
    f,p,g=daily(b,flags={**STILL,'askCoach':True});p.fj("(()=>{CT.upsertworkout(addDays(todayStr(),-2),{session:'Upper A',completed:true});return 1})()");p.wait(600);cards=lambda:{re.sub('Weigh-ins','Weigh-in',x) for x in heads(food(g))}
    for off in(('workouts',),('workouts','nutrition')):
        for k in('workouts','nutrition'):wan_flag(f,g,k not in off,k)
        wan_flag(f,g,False,'tidyLayout');p.wait(600);go(p,'today');go(p,'cut',1200);old=cards();wan_flag(f,g,True,'tidyLayout');p.wait(600);go(p,'today');go(p,'cut',1200);new=cards()
        eq(old-new,set() if 'nutrition' in off else {'Plan'},str(off));assert 'Training' not in (g.inner_text('#progressSwitch') if g.locator('#progressSwitch').is_visible() else ''),'no tab to a place they may not open'
    assert p.fj("Object.keys(T('Workouts')).length")>=1,'nothing was deleted';eq(p.err,[],'page errors')
HISTORY_FOCUS=[fn for name,_,_,fn in T if name.startswith('CLOCK-T2 History resume keeps')][0]   # the same test, unchanged, kept by name so a split run has it too
@test('TL-11 the 3.2.37 timer focus in History holds with the tidier layout on','fail','pass')
def _(b):
    global T2_ON
    was=T2_ON;T2_ON={**was,**{k:True for k in('tidyLayout','askCoach','coachQuestions','coachInsight')}}
    try:HISTORY_FOCUS(b)
    finally:T2_ON=was
@test('TL-12 both switches: off for everyone, in all four combinations, with the pause and a saved choice','fail','pass')
def _(b):
    for admin in(False,True):
        f,p,g=daily(b,flags={**STILL,'askCoach':True,'coachQuestions':True},admin=admin);eq(g.evaluate("[FitcoFlags.on('tidyLayout'),FitcoFlags.on('coachInsight')]"),[False,False],'off by default, admin '+str(admin));eq(g.evaluate("['tidyLayout','coachInsight'].map(k=>{const x=FITCO_FEATURES.find(f=>f.key===k);return [!!x.def,'adminDefault' in x]})"),[[False,False]]*2,'no admin default')
        for lay in(False,True):
            for coach in(False,True):
                wan_flag(f,g,lay,'tidyLayout');wan_flag(f,g,coach,'coachInsight');go(p,'today',900);why=f'admin {admin} layout {lay} coach {coach}'
                eq(g.locator('.ask-bar').count(),int(lay),why);go(p,'cut',700);eq(g.locator('#progressSwitch.tidy').count(),int(lay),why);go(p,'more',500);eq('Program' in rows_of(g),lay,why);eq('Ask the Coach' in rows_of(g),not lay,why)
                go(p,'ask',700);eq('Reasons and what-ifs' in g.locator('#coach-more').inner_text(),coach,why);g.keyboard.press('Escape');p.wait(300)
        # While a pop-up and Progress are open, the emergency pause leaves no new control behind, and the saved choice comes back after it.
        go(p,'cut',600);go(p,'ask',600);wan_flag(f,g,True,'pauseEnhancements');p.wait(700);eq((g.locator('#dialog[open] #ask').count(),g.locator('#progressSwitch.tidy').count(),g.locator('.ask-bar').count()),(0,0,0),'paused');go(p,'programHub',500);eq(route(g),'more')
        wan_flag(f,g,False,'pauseEnhancements');p.wait(500);go(p,'today',900);eq(g.locator('.ask-bar').count(),1,'the choice was kept');eq(p.err,[],'page errors')
@test('TL-14 with both off, another switch changing does not move the person, as before','fail','pass')
def _(b):
    f,p,g=daily(b,flags={**STILL,'coachQuestions':True});go(p,'cut',700);wan_flag(f,g,True,'dailyBurn');p.wait(900);eq(route(g),'cut');assert 'Your daily burn' in heads(food(g));eq(p.err,[],'page errors')
@test('TL-13 keyboard, landscape and the widths in between','fail','pass')
def _(b):
    f,p,g=daily(b,flags=SMART);g.locator('.ask-bar').focus();g.keyboard.press('Tab');g.keyboard.press('Shift+Tab');eq(g.evaluate("(e=>[e.matches('.ask-bar'),getComputedStyle(e).outlineStyle!=='none'&&parseFloat(getComputedStyle(e).outlineWidth)>=2])(document.activeElement)"),[True,True],'the focus ring')
    g.keyboard.press('Enter');p.wait(700);eq(g.locator('#ask').count(),1);g.keyboard.press('Escape');p.wait(500);eq(g.locator('#dialog[open]').count(),0)
    for w,h in((390,844),(412,915),(844,390)):
        g.set_viewport_size({'width':w,'height':h})
        for k in('today','more','programHub','foodHub','syncHub','helpHub','cut','history','trends','reports'):
            go(p,k,350);eq(g.evaluate("document.documentElement.scrollWidth<=innerWidth&&document.querySelector('#page').scrollWidth<=document.querySelector('#page').clientWidth+1"),True,f'{w} {k}')
            small=g.evaluate("[...document.querySelectorAll('.ask-bar,#progressSwitch button,#page .st-row')].filter(e=>e.getClientRects().length&&e.getBoundingClientRect().height<43.5).map(e=>e.textContent)");eq(small,[],f'44 px {w} {k}')
    eq(p.err,[],'page errors')
@test('CI-05 a late answer never shows for another account, Sheet, permission, screen or question','fail','pass')
def _(b):
    f,p,g=daily(b,flags=SMART);ci_log(p);g.evaluate("localStorage['fitco-start']='\"more\"'");keep=g.evaluate("JSON.stringify(localStorage)");held=[]   # opens on More, which needs neither page
    p.c.route('**/fitness.html*',lambda r:held.append(r))
    OTHER="(()=>{const o=JSON.parse(localStorage['fitco-owner-v2']);o.id='OTHER-SYNTHETIC-SHEET-00000000';const u='https://docs.google.com/spreadsheets/d/'+o.id+'/edit';localStorage['fitco-owner-v2']=JSON.stringify(o);localStorage['fitco-sheet-url']=u;localStorage['ct_sheet_url_v1']=JSON.stringify(u)})()"
    flip=lambda k,v:"(()=>{const f=JSON.parse(localStorage['fitco-flags']);f.%s=%s;localStorage['fitco-flags']=JSON.stringify(f);dispatchEvent(new Event('fitco-flags'))})()"%(k,v)
    def start():
        held.clear();g.goto('about:blank');g.goto(B,wait_until='commit');g.wait_for_function("document.querySelector('nav')&&!document.querySelector('nav').hidden",timeout=15000);p.wait(500);go(p,'ask',500);g.fill('#ask-q','How was my week?');g.keyboard.press('Enter');p.wait(400);assert held,'the workout page is really held back';eq(g.inner_text('#ask-a').strip(),'','no answer yet')
    def release():[r.continue_() for r in held];held.clear();p.wait(2600)
    said=lambda:g.evaluate("document.querySelector('#ask-a')?.innerText||''")
    start();release();assert 'Finished food days' in said(),('with nothing changed it answers',said())
    for why,change in(('another Sheet',OTHER),('another account',"(()=>{const o=JSON.parse(localStorage['fitco-owner-v2']);o.email='other.synthetic@example.invalid';localStorage['fitco-owner-v2']=JSON.stringify(o)})()"),('food turned off',flip('nutrition','false')),('food turned off and on again',flip('nutrition','false')+';'+flip('nutrition','true')),('the pop-up closed',"document.querySelector('#dialog').close()"),('another screen',"FitcoShell.go('more')")):
        start();g.evaluate(change);release();t=said()+g.inner_text('#page');assert 'Finished food days' not in t and 'Protein a day' not in t,(why,t[:200]);g.evaluate("s=>{localStorage.clear();for(const [k,v] of Object.entries(JSON.parse(s)))localStorage[k]=v}",keep)
    start();g.fill('#ask-q','What was my average weight over the last 7 days?');g.keyboard.press('Enter');p.wait(200);release();t=said();assert 'Average weight' in t and 'Finished food days' not in t,('the newest question wins',t)
    p.c.unroute('**/fitness.html*');eq(p.err,[],'page errors')
@test('CI-10 the fence by itself: checked before and after each read, and only the newest question answers','fail','pass')
def _(b):
    f,p,g=daily(b,flags=SMART);ci_log(p);go(p,'food',400);go(p,'today',900)
    # The app hands its fence to the pop-up. Keep hold of it, then move the access under it.
    g.evaluate("(()=>{const open=FitCoach.open;FitCoach.open=o=>{window.__fence=o.fence;return open(o)}})()");go(p,'ask',600);g.keyboard.press('Escape');flip="([k,v])=>{const f=JSON.parse(localStorage['fitco-flags']);f[k]=v;localStorage['fitco-flags']=JSON.stringify(f);dispatchEvent(new Event('fitco-flags'));return __fence()}"
    at=[g.evaluate('__fence()'),g.evaluate('__fence()'),g.evaluate(flip,['nutrition',False]),g.evaluate(flip,['nutrition',True]),g.evaluate(flip,['coachInsight',False])];assert at[0] and at[0]==at[1] and len({at[0],at[2],at[3]})==3 and at[4]=='',('each change is a new scope, also back to the same access',at)
    r=g.evaluate("""async()=>{const tick=()=>new Promise(r=>setTimeout(r,20)),out={},D=w=>({today:'2026-12-24',can:{weight:true},weighIns:Array.from({length:30},(_,i)=>({date:new Date(Date.UTC(2026,11,24-i)).toISOString().slice(0,10),weight:w})),training:undefined,food:undefined,burn:null});
      let at='A',calls=[];const put=h=>{document.querySelector('#content').innerHTML=h;const d=document.querySelector('#dialog');if(!d.open)d.showModal()},ask=q=>{document.querySelector('#ask-q').value=q;document.querySelector('#ask').requestSubmit()},said=()=>document.querySelector('#ask-a').innerText;
      const open=(x={})=>{calls=[];FitCoach.open({modal:put,esc:s=>String(s).replace(/</g,'&lt;'),today:()=>'2026-12-24',say:d=>d,can:()=>({weight:true}),insight:CoachInsight,fence:()=>at,load:()=>new Promise((yes,no)=>calls.push({yes,no})),...x})},Q='What was my average weight over the last 7 days?';
      open();ask(Q);await tick();calls[0].yes(D(181));await tick();out.same=said();
      open();ask(Q);await tick();at='B';calls[0].yes(D(182));await tick();out.moved=said();
      at='A';open();ask(Q);ask('What was my average weight over the last 30 days?');await tick();calls[1].yes(D(183));await tick();calls[0].yes(D(184));await tick();out.newest=said();
      open();ask(Q);ask(Q);await tick();calls[1].yes(D(185));await tick();calls[0].no(Error('an old error'));await tick();out.oldError=said();
      at='';open();ask(Q);await tick();out.unsure=[calls.length,said()];
      at='A';open();ask(Q);await tick();calls[0].yes(D(186));await tick();at='C';FitCoach.recheck();out.gone=[said(),document.querySelector('#ask-q').value];ask('why?');await tick();out.why=calls.length>1?(calls[1].yes(D(186)),await tick(),said()):said();
      at='A';open();ask(Q);await tick();calls[0].yes(D(181));await tick();ask(Q);await tick();at='B';FitCoach.recheck();out.pending=[said(),document.querySelector('#ask-q').value];ask('why?');await tick();calls[2].yes(D(199));await tick();calls[1].yes(D(182));await tick();out.pendingFollow=said();
      at='A';open();ask(Q);await tick();calls[0].yes(D(181));await tick();ask(Q);await tick();at='B';ask('why?');await tick();out.pendingNoWatch=[calls.length,said(),document.querySelector('#ask-q').value];calls[1].no(Error('stale private error'));await tick();out.pendingError=said();
      at='A';open();ask(Q);await tick();at='B';calls[0].no(Error('stale private error'));await tick();out.changedError=[said(),document.querySelector('#ask-q').value];
      open();ask(Q);await tick();document.querySelector('#dialog').close();calls[0].yes(D(187));await tick();out.closed=document.querySelector('#content').innerText;return out}""")
    assert '181' in r['same'],r;assert '182' not in r['moved'] and 'Ask again' in r['moved'],r['moved'];assert '183' in r['newest'] and '184' not in r['newest'] and '30 days' in r['newest'],r['newest'];assert '185' in r['oldError'] and 'old error' not in r['oldError'],r['oldError']
    eq(r['unsure'][0],0,'nothing is read when it is not certain whose log it is');assert 'Ask again' in r['gone'][0] and '186' not in r['gone'][0],r['gone'];eq(r['gone'][1],'');assert 'Why your weight moved' not in r['why'],('a follow-up does not lean on an answer that is gone',r['why']);assert '187' not in r['closed'],r['closed'];assert 'Ask again' in r['pending'][0] and not r['pending'][1],r['pending'];assert 'Why your weight moved' not in r['pendingFollow'] and '199 lb' not in r['pendingFollow'] and '182 lb' not in r['pendingFollow'],r['pendingFollow'];assert r['pendingNoWatch'][0]==2 and 'Ask again' in r['pendingNoWatch'][1] and not r['pendingNoWatch'][2],r['pendingNoWatch'];assert 'stale private error' not in r['pendingError'],r['pendingError'];assert 'Ask again' in r['changedError'][0] and not r['changedError'][1] and 'stale private error' not in r['changedError'][0],r['changedError'];eq(p.err,[],'page errors')
@test('CI-06 an answer already on the screen goes when the account, Sheet or access changes','fail','pass')
def _(b):
    f,p,g=daily(b,flags=SMART);ci_log(p);go(p,'food',400);go(p,'today',1600);assert g.locator('.ask-bar[data-ask]').count()==1
    def ask(q):g.fill('#ask-q',q);g.keyboard.press('Enter');p.wait(600);return g.inner_text('#ask-a')
    # Establish a durable fixture before the deliberate scope switch/reopen.
    p.fj("syncNow('action')");food(g).wait_for_function("()=>__t('!SYNC.pending&&QUEUE.length===0&&!!META.lastSync')",timeout=30000)
    go(p,'ask',600);assert 'Finished food days' in ask('How was my week?');own=g.evaluate("localStorage['fitco-owner-v2']")
    g.evaluate("(()=>{const old=localStorage['fitco-owner-v2'],o=JSON.parse(old);o.id='OTHER-SYNTHETIC-SHEET-00000000';const next=JSON.stringify(o);localStorage['fitco-owner-v2']=next;dispatchEvent(new StorageEvent('storage',{key:'fitco-owner-v2',oldValue:old,newValue:next}))})()");p.wait(200);t=g.inner_text('#ask-a');assert 'Ask again' in t and 'Finished' not in t,t;eq(g.input_value('#ask-q'),'')
    eq(g.locator('.ask-bar[data-ask]').count(),0,'the line on Today goes too');t=ask('why?');assert 'weight moved' not in t and 'Finished' not in t,t
    g.evaluate("o=>{const old=localStorage['fitco-owner-v2'];localStorage['fitco-owner-v2']=o;dispatchEvent(new StorageEvent('storage',{key:'fitco-owner-v2',oldValue:old,newValue:o}))}",own)
    # ARCH03 invalidates an engine which was exposed to a different owner/Sheet.
    # A restored preference alone must not resurrect its old bridge or private answer.
    t=ask('How was my week?');assert 'Finished food days' not in t and ('could not open' in t or 'not available' in t),t
    assert g.evaluate("Array.from(document.querySelectorAll('#panes iframe')).every(e=>e.engineInvalid)"),'both old engines remain fenced'
    g.reload(wait_until='domcontentloaded')
    g.wait_for_function("()=>!document.querySelector('nav').hidden&&['tracker','fitness'].every(m=>document.querySelector('iframe[src^='+JSON.stringify(m+'.html')+']')?.engineState==='ready')",timeout=30000)
    go(p,'ask',600);assert 'Finished food days' in ask('How was my week?'),'the right Sheet again, asked again after safe reopen'
    # The engine was opened for one Sheet. If the phone is pointed at another without reopening it, its rows are not read.
    p.fj("(window.__s=SHEET_ID,SHEET_ID=()=>'OTHER-SYNTHETIC-SHEET-00000000',1)");t=ask('How was my week?');assert 'not available' in t and 'Finished' not in t,t;p.fj("(SHEET_ID=__s,1)")
    assert 'Finished food days' in ask('How was my week?');wan_flag(f,g,False,'nutrition');p.wait(900);assert 'Finished food days' not in g.evaluate("document.querySelector('#dialog[open]')?.innerText||''");eq(p.err,[],'page errors')
@test('CI-07 Daily burn: the Coach says what the card says, in every state, and nothing when the card has no number','fail','pass')
def _(b):
    def both(x,p,g,why):
        p.fj('render()');p.wait(200);card=x.inner_text('.burn-card');big=x.locator('.burn-big').count();go(p,'ask',600);g.fill('#ask-q','What is my daily burn?');g.keyboard.press('Enter');p.wait(500);t=g.inner_text('#ask-a');g.fill('#ask-q','what if I ate 2,200 calories');g.keyboard.press('Enter');p.wait(500);w=g.inner_text('#ask-a');g.keyboard.press('Escape');p.wait(300);go(p,'cut',500)
        if big:
            n=int(re.sub(r'\D','',burn_big(x)));r=re.search(r'between ([\d,]+) and ([\d,]+)',card);assert f'About {n:,} calories a day' in t and r[0] in t,(why,card,t);assert f'about {n:,}' in w and 'not a forecast' in w,(why,w);eq('Early' in card,'Early' in t,why);return n
        line=[l for l in card.split('\n') if l.strip()][1];assert line in t,(why,line,t);assert 'No Daily burn estimate yet' in w and 'On paper' not in w,(why,w);return None
    for days in(20,21,28,40):
        f,p,g,x=burn(b,{**BURN,**SMART,'dailyBurn':True},days=days);n=both(x,p,g,days);eq(n is not None,days>=21,days)
    n0=n;day=p.fj("addDays(todayStr(),-5)")
    for planned in(True,False):   # booked food nobody confirmed is not food, whatever the switch says
        wan_flag(f,g,planned,'plannedMeals');p.wait(500);go(p,'cut',900);x=food(g);p.fj("(putRec('FoodEntries',{id:'synthetic-booked',day:'%s',meal:'snack',name:'Booked',grams:100,kcal:777,p:10,c:20,f:5,bookingId:'k1'}),1)"%day);both(x,p,g,f'booked, confirm planned {planned}')
    p.fj("(deleteRec?.('FoodEntries','synthetic-booked'),1)") if p.fj("typeof deleteRec==='function'") else None
    for why,do in(('a day marked unfinished',"putSetting?.('burn_marks',addDays(todayStr(),-3)+':short')"),('a fresh start',"putSetting?.('burn_start',addDays(todayStr(),-30))"),('a fresh start too recent',"putSetting?.('burn_start',addDays(todayStr(),-10))"),('nothing eaten today, one meal yesterday',"putSetting?.('burn_start','')"),('tomorrow planned by hand',"CT.addentry({day:addDays(todayStr(),1),meal:'lunch',grams:500,food:{id:'syn',name:'Synthetic meal',p100:25,c100:50,f100:10}})")):
        if p.fj("typeof putSetting")=='undefined' and 'putSetting' in do:p.fj("(window.putSetting=(k,v)=>{putRec('Settings',{key:k,value:v})},1)")
        p.fj("(()=>{%s;return 1})()"%do);p.wait(300);both(x,p,g,why)
    eq(p.err,[],'page errors')
@test('CI-08 asking writes nothing and sends nothing: storage, queues, tomorrow’s meal and bookings stay as they were','fail','pass')
def _(b):
    f,p,g,x=burn(b,{**BURN,**SMART,'dailyBurn':True,'plannedMeals':True},days=35);p.fj("(()=>{const food={id:'syn',name:'Synthetic meal',p100:25,c100:50,f100:10};CT.addentry({day:addDays(todayStr(),1),meal:'lunch',grams:321,food});putRec('Bookings',{id:'k9',name:'Booked oats',meal:'breakfast',grams:80,days:'all',startDate:addDays(todayStr(),-2),endDate:addDays(todayStr(),9),foodId:'syn',p100:5,c100:10,f100:1});return 1})()")
    for i,ago in enumerate(range(34,0,-3)):lift(p,ago,100)
    go(p,'food',700);go(p,'today',900);p.fj('syncNow("x")');p.wait(3500);go(p,'ask',700);p.wait(1500)
    # Checking for changes in the background is not the Coach. Wait until nothing moves, then hold that still.
    snap=lambda:(g.evaluate("JSON.stringify(Object.entries(localStorage).sort())"),p.fj("JSON.stringify([DB,QUEUE.map(o=>o.opId)])"),p.js("JSON.stringify([sessions.length,queue.length,state])"));was=snap();p.wait(1500);eq(snap(),was,'quiet before asking');n=len(f.log);net=[];g.on('request',lambda r:net.append(r.url) if not r.url.startswith(('data:','blob:')) else None)
    qs=g.evaluate("[...document.querySelectorAll('#coach-more [data-coach]')].map(x=>x.dataset.coach)");assert len(qs)>20,qs
    for q in qs+['What if I ate 1,900 calories?','what if I ate 900 calories','why is the scale stuck','how much should I eat to lose 0.5 lb a week','something I made up']:g.fill('#ask-q',q);g.keyboard.press('Enter');p.wait(160);t=g.inner_text('#ask-a');assert t.strip() and not re.search(r'NaN|Infinity|undefined|\[object|e_[a-z0-9]{6}',t),(q,t)
    p.wait(1200);eq(net,[],'no requests');eq(len(f.log),n,'nothing sent');now=snap()
    for a,c,why in zip(was,now,('phone storage','food log and its queue','workouts and their queue')):assert a==c,(why,[y for x_,y in zip(json.loads(a),json.loads(c)) if x_!=y][:2] if a[0]=='[' else '')
    eq(p.err,[],'page errors')
@test('CI-09 names and questions are text, never code','fail','pass')
def _(b):
    f,p,g=daily(b,flags=SMART);bad='<img src=x onerror="window.__bad=1">Press';p.js("(PG.forEach(d=>d.ex.forEach(e=>{if(e===PG[0].ex[0])e.name=%s})),1)"%json.dumps(bad))
    for ago in range(40,0,-2):lift(p,ago,100)
    p.js("(sessions.forEach(s=>s.sets.forEach(x=>{if(x.ex===PG[0].ex[0].id)x.name=%s})),1)"%json.dumps(bad));go(p,'food',400);go(p,'today',1600);go(p,'ask',600)
    for q in('why is my lift stuck','Which lifts are stalled?','how was my week','<b id=evil>why</b> did my weight change'):g.fill('#ask-q',q);g.keyboard.press('Enter');p.wait(400)
    g.fill('#ask-q','why are my lifts stalled');g.keyboard.press('Enter');p.wait(500);t=g.inner_text('#ask-a');g.fill('#ask-q','Which lifts are stalled?');g.keyboard.press('Enter');p.wait(500);assert '<img src=x' in g.inner_text('#ask-a'),'the name is shown as it is';eq((g.locator('#dialog img, #evil, .ask-bar img').count(),g.evaluate('window.__bad||0')),(0,0));print('         ',t.split('\n')[0][:90],flush=True);eq(p.err,[],'page errors')
@test('OFF-01 with no connection, Ask the Coach still answers','fail','pass')
def _(b):
    f,p,g=daily(b,flags={**STILL,'askCoach':True,'coachQuestions':True});p.wait(3000);phone=p.c.storage_state();p.c.close();H.real=os.path.abspath(A.app)
    try:
        c=context(b,f,service_workers='allow',storage_state=phone,w=390,h=844);q=new_test_page(c);q.goto(B);q.evaluate("navigator.serviceWorker.register('sw.js').then(()=>navigator.serviceWorker.ready)")
        q.wait_for_function("caches.keys().then(async k=>{const n=k.find(x=>x.startsWith('cut-tracker-verified-'));if(!n)return false;return !!await (await caches.open(n)).match('ask-coach.js')})",timeout=60000);q.reload();q.wait_for_function("!!navigator.serviceWorker.controller",timeout=20000)
        c.set_offline(True);q.goto(B);q.wait_for_timeout(6000);q.evaluate("FitcoShell.go('ask')");q.wait_for_timeout(900);eq(q.locator('#ask').count(),1,'it opens');q.fill('#ask-q','What is MEV and MRV for chest?');q.keyboard.press('Enter');q.wait_for_timeout(900);assert re.search(r'\d',q.locator('#ask-a strong').inner_text()),q.locator('#ask-a').inner_text()
    finally:H.real=None


@test('PER-01 synthetic program profile survives Sheet reload, renders effort ranges and drives actual rest inputs','fail','pass')
def _(b):
    f=Fake(flags={**FLAGS,'restTimer':True,'effortTargets':True,'finishing':True,'setChecks':False})
    p=Phone(b,f);p.setup('ul');work_drained(p);p.show()
    ids=p.js('dayExercises().slice(0,2).map(e=>e.id)');assert len(ids)==2
    pid=p.js('PROGS.active');prof={'compoundSeconds':120,'isolationSeconds':90,'compoundIds':[ids[0]],'isolationIds':[ids[1]]}
    row=next(r for r in f.tabs['TFC Programs'][1:] if r and r[0]==pid)
    orig=json.loads(row[12]);orig['vp']={**orig.get('vp',{}),'model':'','effortProfile':'rir2to1','restProfile':prof}
    row[12]=json.dumps(orig);row[7]=1;row[8]=1;row[10]=5;row[11]=6
    for r in f.tabs['TFC Settings'][1:]:
        if r and r[0]=='week':r[1]=1
    p.reload();work_loaded(p);p.show();eq(p.js('settings.vp.restProfile'),prof,'profile from fake Sheet')
    p.js("restCfg={...restCfg,on:1,comp:150,iso:75};setTools={...setTools,checks:0};renderAll()")
    eq(p.js('weekStop()'),3,'early RIR number')
    assert '2–3 reps short' in fit(p.pg).locator('#h-push').inner_text()
    for ex,secs in zip(ids,(120,90)):
        sel='[data-ex='+json.dumps(ex)+'][data-k=m][data-i="0"][data-f=r]'
        fit(p.pg).locator(sel).fill('10')
        left=p.js('rest ? (rest.end-Date.now())/1000 : -1')
        assert secs-5<left<=secs,('actual rest',ex,secs,left)
    # A different unprofiled program gets the original curve and defaults;
    # this is a synthetic explicit switch, not an activation of owner data.
    p.js("switchProgram(createProgram('fb4','Synthetic legacy'))");work_drained(p)
    eq(p.js('planEffort()'),False);eq(p.js('planRestProfile()'),None)
    p.js('switchProgram('+json.dumps(pid)+')');work_drained(p)
    eq(p.js('settings.vp.restProfile'),prof,'profile survives switching back')
    p.reload();work_loaded(p);eq(p.js('settings.vp.restProfile'),prof,'roundtrip after real synthetic write/read')
    assert len(workout_rows(f))==0,'no training history was fabricated'
    eq(p.err,[],'page errors')


@test('BOOT-DRAIN timing-only pending correction drains then normal initial read, both flags','fail','pass')
def _(b):
    for enabled in (True,False):
        f,p=timing_phone(b,flags={**T2_ON,'workoutReadRetry':enabled})
        timing_start(p);s=timing_finish(p);timing_wait(p,lambda:f.time_writes==1,'first timing event')
        expected=normalized_rows(p.js('sessions.flatMap(sessionRows)'))
        first=timing_drained(p,f,timing_rows(f)[0][5],expected)
        writes=len(f.legacy_writes)
        p.c.set_offline(True);timing_extra(p,s['id'])
        jobs=timing_jobs(p);eq(len(jobs),1,'timing-only durable correction')
        pending=jobs[0]['event'];eq(p.js('queue.length'),0,'no ordinary upload');eq(f.time_writes,1)
        p.pg.goto('about:blank');f.hold_after_append=True;p.c.set_offline(False)
        p.pg.goto(B,wait_until='domcontentloaded',timeout=30000)
        p.pg.wait_for_selector('iframe[src*=fitness]',state='attached',timeout=30000)
        timing_wait(p,lambda:f.held_time_read is not None,'boot automatic timing append readback held')
        eq(p.js('readRetryEnabled()'),enabled);eq(p.js('lastPull'),0,'no full read before exact drain')
        eq(timing_jobs(p)[0]['event'],pending);eq(p.js('queue.length'),0)
        eq(f.time_writes,2);eq(len(f.legacy_writes),writes)
        f.release_time_read();second=timing_drained(p,f,pending['op'],expected)
        work_loaded(p);eq(second[0],first[0]);eq(second[4],2);eq(second[6],first[5])
        eq(len(f.legacy_writes),writes,'no ordinary reupload');eq(f.time_writes,2,'no duplicate timing')
        exact_workouts(p,f,expected,'full initial read after timing-only drain')
        eq(p.js('initialRead'),None);eq(p.err,[],'page errors');p.c.close()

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
        except Exception as e:
            got,why='fail',str(e).split("\n")[0][:900]
            if want=='pass':
                import traceback
                diagnostic=traceback.format_exc()
        ok=got==want;bad+=not ok
        print(('ok    ' if ok else 'WRONG ')+f'{got:4} (expected {want}) {name}'+(f'\n         {why}' if why else ''),flush=True)
        if not ok and got=='fail':print(diagnostic,file=sys.stderr,flush=True)
        for c in b.contexts:c.close()
    b.close()
print(f'{ran} tests, {bad} unexpected');sys.exit(bool(bad) or not ran)

"""Targeted rejected-read retry controls. Real Chromium, fake Sheets only.
Run independently of rel02_reload.py, no runtime hooks other than read-only
diagnostic eval and controlled synthetic interleavings documented below.
"""
import argparse, copy, json, os, sys, traceback
from pathlib import Path
a=argparse.ArgumentParser()
a.add_argument('--app',required=True)
a.add_argument('--only',default='')
args=a.parse_args()
# Reuse the prior reproduction (including its transparent HTTP trace) without
# executing its four cases. Do not modify original run.py.
sys.argv=['rel02_reload.py','--app',args.app,'--expect-retry']
exec(Path(__file__).with_name('rel02_reload.py').read_text().split('\nfail=0\n')[0])

class Controls(HeldRead):
    def __init__(self):
        super().__init__()
        self.hold_programs=False
        self.program_reads=0
        self.held_programs=None
    def handle(self,route):
        req=route.request;u=urlsplit(req.url);path=unquote(u.path)
        if req.method=='GET' and u.netloc=='sheets.googleapis.com' and SID in path and path.endswith("/values/'TFC Programs'!A:Z"):
            self.program_reads+=1
            if self.hold_programs:
                self.hold_programs=False
                self.held_programs=(route,copy.deepcopy(self.get("'TFC Programs'!A:Z")))
                self.log.append((req.method,u.netloc+path,time.time()))
                return
        return super().handle(route)
    def release_programs(self):
        r,rows=self.held_programs;self.held_programs=None
        r.fulfill(status=200,headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Content-Type':'application/json'},body=json.dumps({'values':rows or []}))

def frame_ready(p):
    p.pg.wait_for_function("()=>[...document.querySelectorAll('iframe')].some(f=>{try{return !!f.contentWindow.__t&&f.contentWindow.location.pathname.endsWith('fitness.html')}catch(e){return false}})",timeout=45000)
def open_editor(p):
    p.js("openModal('Synthetic editing','<input id=rel02-note>',[{id:'cancel',label:'Cancel'}],{type:'rel02-test'});document.querySelector('#rel02-note').focus()")
    assert p.js('editingWorkout()')
def close_editor(p):
    p.js('closeModal();document.activeElement?.blur()')
    eq(p.js('editingWorkout()'),False)
def flag(p,f,key,value):
    f.flags[key]=value
    p.pg.evaluate("([k,v])=>{const f=JSON.parse(localStorage['fitco-flags']||'{}');f[k]=v;localStorage['fitco-flags']=JSON.stringify(f);FitcoFlags.apply()}",[key,value])
    if key=='workouts' and not value:
        # The shell properly removes an unauthorized workout iframe. Assert
        # the parent grant, and inspect durable bytes instead of a dead frame.
        p.pg.wait_for_function("!FitcoFlags.on('workouts')")
    else:wait_for(p,lambda:p.js("FitcoFlags.on("+json.dumps(key)+")") is value,'flag change')
def intent(p):
    v=p.js('freshRead')
    print('INTENT',json.dumps(v),flush=True)
    return v
def idle(p):
    wait_for(p,lambda:not p.js('loading||flushing||settingUp||!!activeUpload'),'idle')
def hold(p,f):
    f.arm=True
    wait_for(p,lambda:f.held_read is not None,'held full GET',timeout=20)
def reject(p,f):
    open_editor(p);f.release()
    idle(p)
    eq(p.js('lastPull'),0)
    assert intent(p) and not p.js('freshRead.exhausted')
def clean(p,f,nwrites):
    eq(f.foreign,[],'no foreign Sheet requests')
    eq(p.err,[],'no page errors')
    eq(len(writes(f)),nwrites,'no unintended Sheet writes')
def exact(p,f):
    work_loaded(p,timeout=20000)
    exact_workouts(p,f,workout_rows(f),'exact fresh Sheet rows')
    eq(p.js('queue'),[])
    eq(p.js("ls.get('tfc-queue')||[]"),[])
    eq(p.js('freshRead'),None)

def fixture(b):
    f=Controls();p=Phone(b,f);frame_ready(p);work_drained(p);p.setup('ul');frame_ready(p)
    p.log3(100);work_drained(p)
    seed=p.c.storage_state()
    p.log3(110);work_drained(p)
    p.c.close()
    return f,seed,copy.deepcopy(f.tabs)
def phone(b,f,seed,tabs,off=False,second=False):
    f.tabs=copy.deepcopy(tabs);f.log.clear();f.foreign.clear()
    f.full_reads=0;f.program_reads=0;f.arm=not second;f.hold_programs=second;f.fail=None
    f.flags.update(workoutReadRetry=not off,workouts=True)
    q=Phone(b,f,storage_state=seed);frame_ready(q)
    wait_for(q,lambda:(f.held_programs if second else f.held_read) is not None,'held initial response')
    eq(q.js('lastPull'),0)
    assert q.js('loading')
    eq(q.js('sessions.length'),1,'stale phone')
    return q

def deferred(q,f):
    f.release();idle(q)
    eq(q.js('lastPull'),0)

def normal_drain(q,f,label):
    # Inject the existing merge-produced needPull signal, not a retry.
    # Actual queued note, Sheet write, and real flush/drain/readback follow.
    q.js("needPull=true;notes[PG[0].ex[0].id]="+json.dumps(label)+";queueNotes()")
    work_drained(q);exact(q,f)
    eq(q.js("notes[PG[0].ex[0].id]"),label)
    eq(q.js('needPull'),False)
    assert any(label in str(r) for r in f.tabs['TFC Notes'])

def run(b,f,seed,tabs,kind):
    q=phone(b,f,seed,tabs,off=kind in ('flag-off','preflight-edit-off'),second=kind=='sheet-aba-second')
    n=f.full_reads;w=len(writes(f));nprogram=f.program_reads
    if kind in ('account-aba','sheet-aba','sheet-aba-second','auth-aba','permission'):
        epoch=q.js('readEpoch')
        if kind=='permission':
            saved=q.pg.evaluate("localStorage.getItem('cpb-sessions')")
            flag(q,f,'workouts',False)
            try:f.release()
            except Exception as e:print('Held route ended on permission-driven frame removal:',str(e).splitlines()[0])
            q.wait(1800)
            eq(q.pg.evaluate("localStorage.getItem('cpb-sessions')"),saved,'cached history preserved when access removed')
            eq(f.full_reads,n);eq(f.program_reads,nprogram);clean(q,f,w)
            return
        else:
            key=('fitco_auth_epoch' if kind=='auth-aba' else 'fitco-owner-v2')
            alternate=q.pg.evaluate("""([k,kind])=>{const raw=localStorage.getItem(k);
                const v=k==='fitco_auth_epoch'?'synthetic-other-epoch':JSON.stringify({...JSON.parse(raw),...(kind==='account-aba'?{email:'other@example.com'}:{id:'FAKE-SHEET-ID-FOR-TESTS-ONLY-B'})});
                localStorage.setItem(k,v); if(raw===null)localStorage.removeItem(k);else localStorage.setItem(k,raw);return [raw,v]}""",[key,kind])
            print('ABA',kind,alternate,flush=True)
            wait_for(q,lambda:q.js('readEpoch')>epoch,'scope epoch not advanced')
        if kind=='sheet-aba-second':f.release_programs()
        else:f.release()
        idle(q);q.wait(1800)
        eq(q.js('lastPull'),0,'stale read not applied')
        eq(q.js('freshRead'),None)
        eq(q.js('sessions.length'),1)
        eq(f.full_reads,n)
        eq(f.program_reads,nprogram)
        clean(q,f,w)
        return
    if kind in ('preflight-edit','preflight-edit-off'):
        # Initial data loaded normally. Now a quiet pull is requested while
        # editing is already active, before the first GET can begin.
        f.release();exact(q,f)
        after=q.js('lastPull');n=f.full_reads
        # Remote data advances while this phone is busy.
        f.tabs['TFC Log'][-1][14]=157
        open_editor(q)
        q.js('void loadAll(false);void loadAll(false)')
        q.wait(1800);eq(f.full_reads,n,'no GET while editing')
        eq(q.js('lastPull'),after,'no stale apply')
        if kind=='preflight-edit-off':
            eq(q.js('freshRead'),None,'OFF does not create an intent')
            close_editor(q);q.wait(1800);eq(f.full_reads,n,'OFF stays off')
            q.js('void loadAll(true)')
        else:
            eq(q.js('freshRead.attempt'),1,'coalesced initial deferred request')
            close_editor(q)
        work_loaded(q,after=after);exact(q,f);eq(f.full_reads,n+1,'one fresh GET')
        clean(q,f,w)
        return
    if kind=='flag-off':
        open_editor(q);f.release();idle(q);close_editor(q)
        q.wait(2000);eq(q.js('freshRead'),None);eq(f.full_reads,n)
        eq(q.js('lastPull'),0);clean(q,f,w)
        # OFF must not swallow the independent normal queue-drain pull.
        normal_drain(q,f,'OFF existing drain');eq(f.full_reads,n+1)
        return
    reject(q,f)
    if kind=='fresh-hidden-offline':
        # Editing remains active longer than the retry delay.
        for _ in range(4):q.js('serviceFreshRead()');q.wait(300)
        eq(f.full_reads,n)
        q.js("Object.defineProperty(document,'hidden',{configurable:true,get:()=>true})")
        q.c.set_offline(True);close_editor(q)
        q.wait(1800);eq(f.full_reads,n);eq(q.js('freshRead.attempt'),1)
        q.c.set_offline(False);q.wait(1100);eq(f.full_reads,n)
        # A new Sheet row change sits behind the discarded response. It must
        # be seen by the fresh GET, not by replaying the earlier payload.
        f.tabs['TFC Log'][-1][14]=157
        q.js("Object.defineProperty(document,'hidden',{configurable:true,get:()=>false});document.dispatchEvent(new Event('visibilitychange'))")
        exact(q,f);eq(f.full_reads,n+1);clean(q,f,w)
    elif kind in ('rev-conflict','journal','legacy-conflict','malformed-queue'):
        if kind=='rev-conflict':key='tfc-revision';value='synthetic-other-tab'
        elif kind=='journal':key='tfc-pending-write';value='{"cpb-state":"synthetic recovery bytes"}'
        elif kind=='malformed-queue':key='tfc-queue';value='{"not":"an array"}'
        else:key=None;value=None;q.js('conflict=true')
        if key:q.pg.evaluate("([k,v])=>localStorage.setItem(k,v)",[key,value])
        close_editor(q);q.wait(2000)
        eq(f.full_reads,n);eq(q.js('freshRead'),None);eq(q.js('lastPull'),0)
        if key:eq(q.pg.evaluate("k=>localStorage.getItem(k)",key),value,'durable fault unchanged');assert q.js('storageFault')
        else:assert q.js('conflict')
        clean(q,f,w)
    elif kind in ('off-pending','off-edge'):
        if kind=='off-edge':
            # Both flag edges arrive in the same parent task, before the next
            # timer or debounced fitco-flags event can observe the OFF value.
            q.pg.evaluate("()=>{const r=JSON.parse(localStorage['fitco-flags']);localStorage['fitco-flags']=JSON.stringify({...r,workoutReadRetry:false});localStorage['fitco-flags']=JSON.stringify({...r,workoutReadRetry:true})}")
            wait_for(q,lambda:q.js('freshRead===null'),'OFF edge cancellation')
        else:flag(q,f,'workoutReadRetry',False)
        close_editor(q);q.wait(1800)
        eq(q.js('freshRead'),None);eq(f.full_reads,n);clean(q,f,w)
        normal_drain(q,f,'cancelled retry existing drain');eq(f.full_reads,n+1)
    elif kind=='pending-aba':
        ep=q.js('readEpoch')
        q.pg.evaluate("()=>{const r=localStorage['fitco-owner-v2'];localStorage['fitco-owner-v2']=JSON.stringify({...JSON.parse(r),id:'FAKE-SHEET-ID-FOR-TESTS-ONLY-B'});localStorage['fitco-owner-v2']=r}")
        wait_for(q,lambda:q.js('readEpoch')>ep and q.js('freshRead===null'),'pending scope cancelled')
        close_editor(q);q.wait(1800)
        eq(f.full_reads,n);clean(q,f,w)
        q.js('void loadAll(true)');exact(q,f);eq(f.full_reads,n+1)
    elif kind=='off-inflight':
        f.arm=True;close_editor(q);wait_for(q,lambda:f.held_read is not None,'first retry GET')
        flag(q,f,'workoutReadRetry',False)
        pcount=f.program_reads;f.release();idle(q);q.wait(1600)
        eq(q.js('lastPull'),0);eq(q.js('freshRead'),None);eq(f.full_reads,n+1);eq(f.program_reads,pcount)
        clean(q,f,w);normal_drain(q,f,'OFF during retry existing drain');eq(f.full_reads,n+2)
    elif kind=='exhaustion':
        for attempt in range(1,4):
            f.arm=True;close_editor(q)
            wait_for(q,lambda:f.held_read is not None,'automatic attempt '+str(attempt),timeout=15)
            eq(q.js('freshRead.attempt'),attempt);open_editor(q);f.release();idle(q)
            eq(q.js('lastPull'),0);eq(f.full_reads,n+attempt)
        assert intent(q)['exhausted'];close_editor(q)
        for _ in range(5):q.js('serviceFreshRead()');q.wait(800)
        eq(f.full_reads,n+3);clean(q,f,w)
        # Exhaustion must not hold back the independent legacy pull.
        normal_drain(q,f,'exhaustion existing drain');eq(f.full_reads,n+4)
    elif kind=='http403':
        # Fail the actual automatic GET, not the initial rejected read.
        # Exact range matching independent of URL escaping.
        f.fail=lambda req,u,path:403 if req.method=='GET' and path.endswith('/values:batchGet') and [rng(r)[0] for r in parse_qs(u.query).get('ranges',[])]==['TFC Program','TFC Log','TFC Targets','TFC Notes','TFC Settings'] else None
        close_editor(q);wait_for(q,lambda:f.full_reads>n,'retry dispatch')
        idle(q);q.wait(2000);eq(f.full_reads,n+1);eq(q.js('lastPull'),0);eq(q.js('freshRead'),None)
        assert q.js('lastFailure');clean(q,f,w)
        f.fail=None;q.js('void loadAll(true)');exact(q,f);eq(f.full_reads,n+2)
    elif kind=='quota':
        # Only synthetic local journal writes fail, not Sheet requests.
        q.js("""(()=>{const set=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k==='tfc-pending-write')throw new DOMException('Synthetic full storage','QuotaExceededError');return set.call(this,k,v)}})()""")
        close_editor(q);wait_for(q,lambda:f.full_reads>n,'retry dispatch');idle(q);q.wait(1800)
        eq(q.js('lastPull'),0);eq(q.js('freshRead'),None);eq(f.full_reads,n+1);eq(q.js('sessions.length'),1)
        clean(q,f,w)
    else:raise AssertionError(kind)
    eq(f.foreign,[]);eq(q.err,[])

cases=['preflight-edit','preflight-edit-off','fresh-hidden-offline','account-aba','sheet-aba','sheet-aba-second','auth-aba','permission','rev-conflict','journal','legacy-conflict','malformed-queue','flag-off','off-pending','off-edge','pending-aba','off-inflight','exhaustion','http403','quota']
bad=0;ran=0
with sync_playwright() as pw:
    b=launch(pw);f,seed,tabs=fixture(b)
    for k in cases:
        if args.only and args.only not in k:continue
        ran+=1;print('CASE',k,flush=True)
        try:run(b,f,seed,tabs,k);print('PASS',k,flush=True)
        except Exception:
            bad+=1;traceback.print_exc();print('FAIL',k,flush=True)
        finally:
            for c in b.contexts:c.close()
            # Never carry a held route belonging to a closed prior context.
            f.held_read=None;f.held_programs=None;f.arm=False;f.hold_programs=False
    b.close()
print('RETRY CONTROLS',ran-bad,'passed',bad,'failed',flush=True)
sys.exit(bool(bad))

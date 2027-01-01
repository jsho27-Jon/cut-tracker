"""REL-02 rejected reload read. Test-only instrumentation of the served HTML.
Run with the real browser and existing synthetic network boundary, e.g.
CHROME=/path/to/chromium python tests/browser/rel02_reload.py --app .
On the reported base the three race cases must reject; after manual fresh read
the same full row/target assertions must pass. Never repairs the first read.
"""
import argparse,copy,json,os,sys,traceback
from pathlib import Path
from urllib.parse import urlsplit,parse_qs,unquote
P=argparse.ArgumentParser()
P.add_argument('--app',required=True)
P.add_argument('--case',choices=['all','control','revision','editing','queue'],default='all')
P.add_argument('--expect-retry',action='store_true',help='Require automatic convergence on an approved candidate (no manual refresh)')
X=P.parse_args()
sys.argv=['run.py','--app',X.app,'--only','(none)']
# Reuse the repository's real browser, Phone, setup, training, exact assertions.
exec(Path(__file__).with_name('run.py').read_text().split('\nbad=ran=0\n')[0])

# Trace only. Same guard and original return remain in the served copy.
old_get=H.do_GET
def traced_get(s):
    if s.path.split('?')[0]!='/fitness.html':return old_get(s)
    d=Path(s.directory,'fitness.html').read_text()
    def replace(a,b):
        nonlocal d
        assert d.count(a)==1,a
        d=d.replace(a,b)
    signature='async function loadAll(loud){' if 'async function loadAll(loud){' in d else 'async function loadAll(loud,retry=null){'
    replace(signature,signature+'''
  const trace=(event,extra={})=>console.debug('REL02TRACE '+JSON.stringify({event,loud,lastPull,loading,settingUp,access:workoutAccess(),signedIn:signedIn(),scope:clockScope(),epoch:clockEpoch,revision,diskRevision:localStorage.getItem(REV),queue:queue.length,timing:timingPending(),editing:editingWorkout(),storageFault,...extra}));
  trace('enter');''')
    replace('loading=true;const rev=revision, before=workoutSnapshot();','loading=true;const rev=revision, before=workoutSnapshot();trace("start",{rev});')
    guard='if(rev!==revision||queue.length||editingWorkout())return;'
    if guard not in d:
        guard='if(rev!==revision||queue.length||editingWorkout()||timingPending()||flushing||activeUpload){deferFreshRead(origin,attempt);return}'
        assert guard in d,'unknown runtime guard; do not guess'
        reject='deferFreshRead(origin,attempt);return;'
        condition=guard.split('{',1)[0]
    else:
        reject='return;'
        condition='if(rev!==revision||queue.length||editingWorkout())'
    replace(guard,'trace("decision",{rev,revisionChanged:rev!==revision,pending:!!queue.length,editingNow:editingWorkout(),rows:body(v.log).length});\n    '+condition+'{trace("reject",{rev,reason:rev!==revision?"revision":queue.length?"queue":editingWorkout()?"editing":"other"});'+reject+'}')
    replace("lastFailure='';lastPull=Date.now();","lastFailure='';lastPull=Date.now();trace('applied',{rev});")
    if '}catch(e){ if(revision===rev)restoreWorkout(before);' in d:
        replace('}catch(e){ if(revision===rev)restoreWorkout(before);','}catch(e){ trace("error",{rev,code:e?.code,message:e?.message});if(revision===rev)restoreWorkout(before);')
        replace('}finally{loading=false;pill();if(queue.length||(typeof timingPending===\'function\'&&timingPending()))flush()}',
                '}finally{loading=false;trace("finish",{rev});pill();if(queue.length||(typeof timingPending===\'function\'&&timingPending()))flush()}')
    else:
        replace('}catch(e){\n    if(!sameRead(origin)){','}catch(e){trace("error",{rev,code:e?.code,message:e?.message});\n    if(!sameRead(origin)){')
        replace('}finally{\n    loading=false;pill();','}finally{\n    loading=false;trace("finish",{rev});pill();')
    replace("addEventListener('pagehide',persistEdits);","window.__t=c=>eval(c);\naddEventListener('pagehide',persistEdits);")
    b=d.encode();s.send_response(200);s.send_header('Content-Type','text/html; charset=utf-8');s.send_header('Content-Length',str(len(b)));s.end_headers();s.wfile.write(b)
H.do_GET=traced_get

class HeldRead(Fake):
    def __init__(self):
        super().__init__(flags={**FLAGS,'workoutClock':True,'workoutClockAuto':False,'quietWorkout':False,'workoutTimesSync':False})
        self.arm=False;self.held_read=None;self.full_reads=0;self.foreign=[]
    def handle(self,route):
        q=route.request;u=urlsplit(q.url);path=unquote(u.path)
        if u.netloc=='sheets.googleapis.com':
            if SID not in path:
                self.foreign.append(path)
                return route.abort()
            ranges=parse_qs(u.query).get('ranges',[])
            is_read=(q.method=='GET' and path.endswith('/values:batchGet') and
                     [rng(r)[0] for r in ranges]==['TFC Program','TFC Log','TFC Targets','TFC Notes','TFC Settings'])
            if is_read:
                self.full_reads+=1
                if self.arm:
                    self.arm=False
                    snapshot=[{'range':r,'values':copy.deepcopy(self.get(r))} for r in ranges]
                    assert all(x['values'] is not None for x in snapshot)
                    self.held_read=(route,snapshot)
                    self.log.append((q.method,u.netloc+path,time.time()))
                    print('HELD full workout GET',self.full_reads,'log rows',len(snapshot[1]['values'])-1,flush=True)
                    return
        return super().handle(route)
    def release(self):
        route,rows=self.held_read;self.held_read=None
        route.fulfill(status=200,headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Content-Type':'application/json'},body=json.dumps({'valueRanges':rows}))
        print('RELEASED captured HTTP 200 workout rows',len(rows[1]['values'])-1,flush=True)

def writes(f):
    return [(m,p) for m,p,_ in f.log if p.startswith('sheets.googleapis.com') and m not in ('GET','OPTIONS')]
def status(p):
    return p.js("""({lastPull,loading,flushing,settingUp,access:workoutAccess(),signedIn:signedIn(),scope:clockScope(),epoch:clockEpoch,revision,disk:localStorage.getItem(REV),queue:clone(queue),durable:ls.get('tfc-queue')||[],editing:editingWorkout(),lastFailure,storageFault,sessions:sessions.length})""")
def wait_for(p,fn,msg,timeout=15):
    end=time.monotonic()+timeout
    while time.monotonic()<end:
        if fn():return
        p.wait(50)
    raise AssertionError(msg+': '+str(status(p)))

def run_case(b,kind):
    f=HeldRead();p=Phone(b,f);work_drained(p);p.setup('ul');p.log3(100);work_drained(p)
    q=Phone(b,f);work_loaded(q);eq(q.js('sessions.length'),1)
    p.log3(110);work_drained(p)
    expected=workout_rows(f);targets=normalized_rows(f.tabs['TFC Targets'][1:]);before=copy.deepcopy(f.tabs)
    eq(q.js('sessions.length'),1,'stale phone before reload')
    events=[]
    def console(msg):
        if msg.text.startswith('REL02TRACE '):
            entry=json.loads(msg.text[len('REL02TRACE '):]);events.append(entry)
            print(json.dumps(entry,sort_keys=True),flush=True)
    q.pg.on('console',console)
    # Always hold the *actual* first full GET of the newly loaded engine;
    # the fake HTTP response is a deep copy captured before the local edit.
    f.arm=True
    q.pg.reload(wait_until='domcontentloaded')
    wait_for(q,lambda:f.held_read is not None,'startup never actually dispatched full GET')
    start=status(q);print('IN-FLIGHT',json.dumps(start),flush=True)
    assert start['loading'] and start['access'] and start['signedIn'] and start['scope'] and not start['storageFault']
    eq(start['revision'],start['disk'],'same-tab storage revision at dispatch')
    eq(start['lastPull'],0);eq(start['queue'],[]);eq(start['editing'],False)
    nreads=f.full_reads;nwrites=len(writes(f))
    if kind=='revision':
        # Actual timer action writes only the on-phone ledger via storeGroup.
        # Click the production action, without spoofing revision or the guard.
        q.js("document.querySelector('#start-workout-clock').click()")
        assert q.js("clockRead(clockBook(),clockScope()).run"),'timer did not start'
    elif kind=='editing':
        q.js("openModal('Synthetic editing','<input id=rel02-note>',[{id:'cancel',label:'Cancel'}],{type:'rel02-test'})")
        q.js("document.querySelector('#rel02-note').focus()")
    elif kind=='queue':
        # Exercise note travels through the existing durable commit/queue.
        q.js("(notes[PG[0].ex[0].id]='REL02 synthetic note',queueNotes())")
    changed=status(q);print('BEFORE RELEASE',json.dumps(changed),flush=True)
    if kind=='revision':
        assert changed['revision']!=start['revision'];eq(changed['queue'],[]);eq(changed['editing'],False)
    if kind=='editing':
        eq(changed['revision'],start['revision']);eq(changed['queue'],[]);assert changed['editing']
    if kind=='queue':
        assert changed['queue'] and changed['queue']==changed['durable'] and changed['revision']!=start['revision']
    f.release()
    wait_for(q,lambda:any(e['event']=='finish' for e in events),'read did not finish')
    rejected=[e for e in events if e['event']=='reject']
    if kind=='control':
        eq(rejected,[]);work_loaded(q);exact_workouts(q,f,expected,'no-interleaving control')
        eq(f.full_reads,nreads);eq(len(writes(f)),nwrites)
    else:
        assert rejected,'no rejected read was observed'
        first=rejected[0];eq(first['reason'],'editing' if kind=='editing' else 'revision')
        decision=next(e for e in events if e['event']=='decision')
        eq(decision['rows'],len(expected),'valid returned Sheet log')
        eq(first['lastPull'],0);eq(first['access'],True);eq(first['signedIn'],True);eq(first['storageFault'],False)
        if kind=='queue':assert decision['pending'] and decision['revisionChanged']
        if kind=='editing':q.js("closeModal();document.activeElement?.blur()")
        if kind=='queue':work_drained(q)
        saved_clock=q.js('clone(clockBook())')
        if X.expect_retry:
            work_loaded(q,timeout=12000)
            assert f.full_reads>nreads
        else:
            # The existing 30-second readiness assertion is the actual REL02
            # contract. Short deterministic idle observation proves missing
            # scheduling, then explicitly reproduce its timeout.
            q.wait(1500);print('IDLE',json.dumps(status(q)),flush=True)
            eq(q.js('lastPull'),0,'no automatic fresh read after guard cleared')
            eq(f.full_reads,nreads,'no fresh full GET')
            try:work_loaded(q)
            except Exception as e:
                assert 'Timeout 30000ms exceeded' in str(e),str(e)
                print('EXPECTED READINESS FAILURE',str(e).splitlines()[0],flush=True)
            else:raise AssertionError('readiness should have failed')
            eq(f.full_reads,nreads,'no GET across full 30-second readiness wait')
            # Passing control: the ordinary explicit refresh takes a new GET,
            # never re-applies the captured response.
            q.js("(loadAll(true),1)");work_loaded(q)
            eq(f.full_reads,nreads+1,'one fresh full GET')
        exact_workouts(q,f,expected,'fresh read after race')
        eq(q.js('clockBook()'),saved_clock,'timer ledger unchanged by read')
    eq(normalized_rows(f.tabs['TFC Targets'][1:]),targets,'every target row unchanged')
    eq(q.js('state.targets'),p.js('state.targets'),'both phones agree on targets')
    eq(q.js('queue'),[]);eq(q.js("ls.get('tfc-queue')||[]"),[])
    if kind!='queue':
        eq(f.tabs,before,'no Sheet writes or changes from reload/read retry')
        eq(len(writes(f)),nwrites,'no writes by reader')
    else:
        eq(q.js("notes[PG[0].ex[0].id]"),'REL02 synthetic note')
        eq(f.tabs['TFC Log'],before['TFC Log'],'ordinary workout rows unchanged')
    eq(f.foreign,[]);eq(p.err+q.err,[],'page errors')

fail=0
with sync_playwright() as pw:
    b=launch(pw)
    for kind in ('control','revision','editing','queue'):
        if X.case not in ('all',kind):continue
        print('CASE',kind,flush=True)
        try:run_case(b,kind);print('PASS',kind,flush=True)
        except Exception:
            fail+=1;traceback.print_exc();print('FAIL',kind,flush=True)
        finally:
            for c in b.contexts:c.close()
    b.close()
sys.exit(bool(fail))

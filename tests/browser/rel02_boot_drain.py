"""Synthetic boot-drain regression. No manual read, retry or reload after boot.
Run with --app exact checked out source. Test instrumentation is served only.
"""
import argparse, copy, json, os, sys, time, traceback
from pathlib import Path
from urllib.parse import urlsplit,unquote,parse_qs
p=argparse.ArgumentParser();p.add_argument('--app',required=True);p.add_argument('--mode',choices=['baseline','proposal'],required=True);p.add_argument('--only',default='');p.add_argument('--patch',default='');X=p.parse_args()
sys.argv=['run.py','--app',X.app,'--only','(none)']
exec(Path(__file__).with_name('run.py').read_text().split('\nbad=ran=0\n')[0])
# Keep original test intact; diagnostic-only log hooks, with optional review-only
# patch materialized in a separate static copy by the caller.
orig=H.do_GET
def traced(h):
    if h.path.split('?')[0]!='/fitness.html':return orig(h)
    d=Path(h.directory,'fitness.html').read_text()
    def add(x,y):
        nonlocal d
        assert d.count(x)==1,x
        d=d.replace(x,y)
    add('async function loadAll(loud,retry=null){','async function loadAll(loud,retry=null){(window.__bootTrace??=[]).push("load enter");')
    add('async function flush(prefix,reviewedOp=null){','async function flush(prefix,reviewedOp=null){(window.__bootTrace??=[]).push("flush enter");')
    add('await flagsRefresh(true);if(!workoutAccess())return;','await flagsRefresh(true);(window.__bootTrace??=[]).push("flags ready queue="+queue.length);if(!workoutAccess())return;')
    add("addEventListener('pagehide',persistEdits);","window.__t=c=>eval(c);\naddEventListener('pagehide',persistEdits);")
    data=d.encode();h.send_response(200);h.send_header('Content-Type','text/html; charset=utf-8');h.send_header('Content-Length',str(len(data)));h.end_headers();h.wfile.write(data)
H.do_GET=traced
# Only navigation wait is changed for this fixture; no readiness/row assertions
# are shortened. Held fetches must not tie startup to the page load event.
class TestPhone(Phone):
    def __init__(s,b,f,**k):
        s.c=context(b,f,**k);s.c.set_default_timeout(6000);s.pg=new_test_page(s.c);s.err=[];s.pg.on('pageerror',lambda e:s.err.append(str(e)[:200]));s.no=False;s.asked=[];s.pg.on('dialog',lambda d:(s.asked.append(d.message),d.dismiss() if s.no else d.accept()));answers(s)
        s.pg.goto(B,wait_until='domcontentloaded',timeout=30000)
        s.pg.wait_for_function("()=>[...document.querySelectorAll('iframe')].some(f=>{try{return !!f.contentWindow.__t&&f.contentWindow.location.pathname.endsWith('fitness.html')}catch(e){return false}})",timeout=30000)
        s.wait(1000)
    def reload(s):
        s.pg.reload(wait_until='domcontentloaded',timeout=30000)
        s.pg.wait_for_function("()=>[...document.querySelectorAll('iframe')].some(f=>{try{return !!f.contentWindow.__t&&f.contentWindow.location.pathname.endsWith('fitness.html')}catch(e){return false}})",timeout=30000)
        s.wait(1000)
class DrainFake(Fake):
    def __init__(self):
        super().__init__(flags={**FLAGS,'workoutReadRetry':True,'workoutTimesSync':False,'workoutClockAuto':False})
        self.reset()
    def reset(self):
        self.full=0;self.foreign=[];self.held_meta=None;self.held_ack=None;self.hold=False;self.hold_ack=False;self.lose=False;self.note_mutations=0;self.losses=0;self.log.clear();self.events=[]
    def handle(self,r):
        req=r.request;u=urlsplit(req.url);path=unquote(u.path);ranges=parse_qs(u.query).get('ranges',[])
        if u.netloc=='sheets.googleapis.com':
            if SID not in path:self.foreign.append(path);return r.abort()
            note_read=req.method=='GET' and path.endswith('/values:batchGet') and [rng(x)[0] for x in ranges]==['TFC Notes']
            full=req.method=='GET' and path.endswith('/values:batchGet') and [rng(x)[0] for x in ranges]==['TFC Program','TFC Log','TFC Targets','TFC Notes','TFC Settings']
            if full:self.full+=1;self.events.append('full GET')
            if self.hold and req.method=='GET' and path.endswith('/spreadsheets/'+SID):
                self.hold=False;self.held_meta=r;self.events.append('held metadata before drain');return
            if self.hold_ack and self.note_mutations and note_read:
                self.hold_ack=False;self.held_ack=(r,ranges);self.events.append('held exact notes readback');return
            if req.method in ('PUT','POST') and ('TFC Notes' in path or 'TFC Notes' in (req.post_data or '')):
                self.note_mutations+=1;self.events.append('note mutation')
                if self.lose and not self.losses:
                    assert path.endswith('/values:batchUpdate'),path
                    for d in json.loads(req.post_data)['data']:self.put(d['range'],d['values'])
                    self.losses+=1;self.events.append('note committed, HTTP reply lost');return r.abort()
        return super().handle(r)
    def reply(self,r,body):r.fulfill(status=200,headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Content-Type':'application/json'},body=json.dumps(body))
    def release_meta(self):
        r=self.held_meta;self.held_meta=None;self.reply(r,{'spreadsheetId':SID,'sheets':[{'properties':{'title':t,'sheetId':self.ids[t]}} for t in self.tabs]})
    def release_ack(self):
        r,ranges=self.held_ack;self.held_ack=None;self.reply(r,{'valueRanges':[{'range':x,'values':self.get(x)} for x in ranges]})

def status(q):return q.js("({lastPull,loading,flushing,settingUp,active:!!activeUpload,queue:clone(queue),durable:ls.get('tfc-queue')||[],fresh:freshRead,needPull,editing:editingWorkout(),hidden:document.hidden,scope:clockScope(),epoch:readEpoch,storageFault,conflict,lastFailure,sessions:sessions.length,revisionMatch:revision===localStorage.getItem(REV),retryOn:readRetryEnabled(),trace:window.__bootTrace,initial:typeof initialRead==='undefined'?null:initialRead})")
def wait(q,predicate,label,timeout=18):
    end=time.monotonic()+timeout
    while time.monotonic()<end:
        if predicate():return
        q.wait(50)
    raise AssertionError(label+': '+json.dumps(status(q)))
def out(q,label,f):print(label,json.dumps(status(q),sort_keys=True),'network',f.events,flush=True)
def editing(q,on):
    if on:q.js("openModal('Synthetic editing','<input id=boot-note>',[{id:'cancel',label:'Cancel'}],{type:'boot-test'});document.querySelector('#boot-note').focus()")
    else:q.js('closeModal();document.activeElement?.blur()')
    eq(q.js('editingWorkout()'),on)
def hidden(q,on):q.js("Object.defineProperty(document,'hidden',{configurable:true,get:()=>"+str(on).lower()+"})")
def fixture(b):
    f=DrainFake();q=TestPhone(b,f);q.setup('ul');q.log3(100);work_drained(q);work_loaded(q)
    # Create a pre-existing note so a later queued edit is a single exact update.
    q.js("notes[PG[0].ex[0].id]='OLD synthetic note';queueNotes()")
    work_drained(q);seed=q.c.storage_state();peer=TestPhone(b,f);work_loaded(peer)
    q.c.set_offline(True);q.js("notes[PG[0].ex[0].id]='NEW synthetic note';queueNotes()")
    wait(q,lambda:len(q.js('queue'))==1,'offline queue');eq(q.js('queue'),q.js("ls.get('tfc-queue')"));eq(q.js('queue[0].tabs'),['notes']);queued=q.c.storage_state();q.c.close()
    peer.log3(115);work_drained(peer);eq(peer.js('sessions.length'),2)
    tabs=copy.deepcopy(f.tabs);peer.c.close();return f,seed,queued,tabs

def run(b,f,seed,queued,tabs,kind):
    f.tabs=copy.deepcopy(tabs);f.reset();f.flags['workoutReadRetry']=not kind.endswith('-off');f.hold=kind!='empty';f.hold_ack=kind not in ('empty','lost','lost-off');f.lose=kind.startswith('lost');
    q=TestPhone(b,f,storage_state=seed if kind=='empty' else queued)
    if kind=='empty':
        work_loaded(q);eq(f.full,1);exact_workouts(q,f,workout_rows(f),'empty queue boot');return
    wait(q,lambda:f.held_meta is not None,'boot actually entered flush')
    eq(q.js('readRetryEnabled()'),not kind.endswith('-off'),'actual flag');s=status(q);out(q,'BOOT HELD',f);eq(s['lastPull'],0);eq(len(s['queue']),1);eq(s['queue'],s['durable']);eq(f.full,0);eq(s['fresh'],None);assert s['flushing'] and s['scope'] and s['revisionMatch']
    if kind.startswith('editing') or kind.startswith('scope'):editing(q,True)
    if kind.startswith('hidden'):hidden(q,True)
    f.release_meta()
    if f.lose:
        wait(q,lambda:f.losses==1 and not q.js('flushing'),'lost reply retained')
        out(q,'LOST REPLY',f);eq(len(q.js('queue')),1);eq(q.js('queue'),q.js("ls.get('tfc-queue')"));assert q.js('queue[0].unknownOutcome');eq(f.full,0);eq(f.note_mutations,1)
    else:
        wait(q,lambda:f.held_ack is not None,'exact update awaiting readback');out(q,'ACK HELD',f);eq(len(q.js('queue')),1);eq(q.js('queue'),q.js("ls.get('tfc-queue')"));eq(f.full,0);f.release_ack()
    work_drained(q,timeout=30000);out(q,'EXACT DRAIN',f)
    eq(f.note_mutations,1,'no duplicate write after lost reply');eq(f.tabs['TFC Log'],tabs['TFC Log']);eq(f.tabs['TFC Targets'],tabs['TFC Targets']);assert 'NEW synthetic note' in str(f.tabs['TFC Notes']);eq(q.js('queue'),[]);eq(q.js("ls.get('tfc-queue')||[]"),[])
    if kind.startswith(('editing','hidden','scope')):
        q.wait(1000);eq(f.full,0,'no read while blocked');eq(q.js('lastPull'),0)
        if kind.startswith('scope'):
            ep=q.js('readEpoch');key={'scope-account':'fitco-owner-v2','scope-sheet':'fitco-owner-v2','scope-auth':'fitco_auth_epoch'}[kind]
            q.pg.evaluate("""([key,kind])=>{const old=localStorage.getItem(key);const next=key==='fitco_auth_epoch'?'synthetic epoch':JSON.stringify({...JSON.parse(old),...(kind==='scope-account'?{email:'other@example.com'}:{id:'FAKE-SHEET-ID-FOR-TESTS-ONLY-B'})});localStorage.setItem(key,next);if(old===null)localStorage.removeItem(key);else localStorage.setItem(key,old)}""",[key,kind]);wait(q,lambda:q.js('readEpoch')>ep,'epoch change');editing(q,False);q.wait(1800);eq(f.full,0,'no abandoned intent after ABA');eq(q.js('lastPull'),0);eq(f.foreign,[]);eq(q.err,[]);return
        if kind.startswith('editing'):editing(q,False)
        else:hidden(q,False) # No visibility event to accidentally trigger legacy pull.
    if X.mode=='baseline' and not f.lose:
        q.wait(1500);eq(f.full,0,'no initial GET after exact drain');eq(q.js('lastPull'),0);eq(q.js('freshRead'),None);eq(q.js('needPull'),False);eq(q.js('sessions.length'),1)
        # Two-phone control with the unchanged readiness and exact-row contract.
        if kind=='normal':
            try:work_loaded(q)
            except Exception as e:
                assert 'Timeout 30000ms exceeded' in str(e),str(e)
                print('EXPECTED 30s readiness timeout',flush=True)
            else:raise AssertionError('baseline unexpectedly loaded')
            eq(f.full,0);eq(q.js('lastPull'),0)
            peer=TestPhone(b,f,storage_state=seed);work_loaded(peer);exact_workouts(peer,f,workout_rows(f),'second phone reads normally');eq(f.full,1);peer.c.close()
        out(q,'CONFIRMED MISSING READ',f)
    else:
        work_loaded(q,timeout=12000);work_drained(q);exact_workouts(q,f,workout_rows(f),'boot phone exact history');eq(f.full,1);eq(q.js('freshRead'),None);eq(q.js('queue'),[]);eq(q.js('needPull'),False)
        eq(q.js('notes[PG[0].ex[0].id]'),'NEW synthetic note');q.wait(1200);eq(f.full,1,'no redundant pull');out(q,'CONVERGED',f)
    eq(f.foreign,[]);eq(q.err,[])

cases=['empty','normal','normal-off','lost','lost-off','editing','editing-off','hidden','hidden-off','scope-account','scope-sheet','scope-auth']
with sync_playwright() as pw:
    b=launch(pw);f,seed,queued,tabs=fixture(b);passed=bad=0
    for kind in cases:
        if X.only and X.only not in kind:continue
        print('CASE',kind,flush=True)
        try:run(b,f,seed,queued,tabs,kind);passed+=1;print('PASS',kind,flush=True)
        except Exception:bad+=1;traceback.print_exc();print('FAIL',kind,flush=True)
        finally:
            for c in b.contexts:c.close()
    b.close()
print('BOOT DRAIN',X.mode,passed,'passed',bad,'failed',flush=True);sys.exit(bool(bad))

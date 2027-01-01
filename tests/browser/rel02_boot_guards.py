"""Additional safety fences for the review-only initial-read scheduler."""
from pathlib import Path
exec(Path(__file__).with_name('rel02_boot_drain.py').read_text().split('\ncases=')[0])

def case(b,f,queued,tabs,kind):
    f.reset();f.tabs=copy.deepcopy(tabs);f.flags.update(workoutReadRetry=True,workouts=True);f.hold=True;f.hold_ack=True
    q=TestPhone(b,f,storage_state=queued);wait(q,lambda:f.held_meta is not None,'boot flush');editing(q,True);f.release_meta();wait(q,lambda:f.held_ack is not None,'readback held');eq(q.js('queue'),q.js("ls.get('tfc-queue')"))
    if kind=='scope-inflight':
        ep=q.js('readEpoch');q.pg.evaluate("()=>{const raw=localStorage.getItem('fitco-owner-v2');localStorage.setItem('fitco-owner-v2',JSON.stringify({...JSON.parse(raw),id:'FAKE-SHEET-ID-FOR-TESTS-ONLY-B'}));localStorage.setItem('fitco-owner-v2',raw)}")
        wait(q,lambda:q.js('readEpoch')>ep and q.js('initialRead===null'),'abandoned boot intent before ACK')
    f.release_ack();work_drained(q);out(q,'DRAIN',f);eq(f.full,0);eq(q.js('lastPull'),0);eq(f.note_mutations,1);eq(f.tabs['TFC Log'],tabs['TFC Log']);eq(f.tabs['TFC Targets'],tabs['TFC Targets'])
    key=raw=None
    if kind=='revision':key='tfc-revision';raw='synthetic other tab'
    elif kind=='journal':key='tfc-pending-write';raw='{"cpb-state":"synthetic retained recovery"}'
    elif kind=='malformed-queue':key='tfc-queue';raw='{"bad":"not an array"}'
    if key:q.pg.evaluate('([k,v])=>localStorage.setItem(k,v)',[key,raw])
    if kind=='conflict':q.js('conflict=true')
    if kind=='permission':
        prior=q.pg.evaluate("localStorage.getItem('cpb-sessions')");f.flags['workouts']=False
        q.pg.evaluate("()=>{const f=JSON.parse(localStorage['fitco-flags']);f.workouts=false;localStorage['fitco-flags']=JSON.stringify(f);FitcoFlags.apply()}")
        q.pg.wait_for_function("!FitcoFlags.on('workouts')");q.wait(1800);eq(f.full,0);eq(q.pg.evaluate("localStorage.getItem('cpb-sessions')"),prior);eq(f.foreign,[]);eq(q.err,[]);return
    if kind=='offline':q.c.set_offline(True)
    editing(q,False);q.wait(1800);eq(f.full,0);eq(q.js('lastPull'),0)
    if kind=='offline':
        assert q.js('initialRead');q.c.set_offline(False);work_loaded(q);exact_workouts(q,f,workout_rows(f),'after real reconnect');eq(f.full,1);eq(q.js('initialRead'),None)
    else:
        eq(q.js('initialRead'),None);eq(q.js('freshRead'),None)
        if key:assert q.js('storageFault');eq(q.pg.evaluate('k=>localStorage.getItem(k)',key),raw,'fault bytes untouched')
        elif kind=='conflict':assert q.js('conflict')
    eq(f.note_mutations,1);eq(f.foreign,[]);eq(q.err,[]);out(q,'FINAL',f)
with sync_playwright() as pw:
    b=launch(pw);f,seed,queued,tabs=fixture(b);bad=passed=0
    for kind in ['revision','journal','malformed-queue','conflict','permission','offline','scope-inflight']:
        if X.only and X.only not in kind:continue
        print('CASE',kind,flush=True)
        try:case(b,f,queued,tabs,kind);print('PASS',kind,flush=True);passed+=1
        except Exception:traceback.print_exc();print('FAIL',kind,flush=True);bad+=1
        finally:
            for c in b.contexts:c.close()
    b.close()
print('BOOT GUARDS',passed,'passed',bad,'failed',flush=True);sys.exit(bool(bad))

"""Rollback and late-request regressions in the real app (Chrome). Pretend Google, made-up data, every other address blocked.
   python3 tests/browser/late_requests.py --app . [--old FOLDER]
   --old is an app from before 3.2.6 (Batch 1). Without it the rollback case is skipped and said so. CI uses --require-all."""
import argparse,sys,os,re,traceback
a=argparse.ArgumentParser();a.add_argument('--app',required=True);a.add_argument('--old',default='');a.add_argument('--require-all',action='store_true');X=a.parse_args()
if X.require_all and not X.old:a.error('--require-all needs --old (verified pre-3.2.6 build)')
def version(folder):
    text=open(os.path.join(folder,'version.js'),encoding='utf-8').read()
    return re.search(r"VERSION='([^']+)'",text)[1]
if X.require_all and version(X.old)!='3.2.5.261227':
    a.error('immutable historical version must be 3.2.5.261227')
sys.argv=['run.py','--app',X.app,'--only','(none)']
here=os.environ.get('RUN_FROM') or os.path.dirname(os.path.abspath(__file__));sys.path.insert(0,here)
exec(open(os.path.join(here,'run.py'),encoding='utf-8').read().split('\nbad=ran=0\n')[0].replace('serve(A.app)','S=[serve(A.app)]'))
def use(folder):S[0].shutdown();S[0].server_close();S[0]=serve(folder)
log=lambda f:[r for r in f.tabs['TFC Log'][1:] if r and r[0]!='']
ids=lambda f:list(dict.fromkeys(r[0] for r in log(f)))
removal=lambda q,path:q.method=='POST' and path.endswith(':batchUpdate') and '/values' not in path and 'deleteDimension' in (q.post_data or '')
adding=lambda q,path:q.method=='POST' and ':append' in path and 'TFC Log' in path
def cut(f,body):
    for r in json.loads(body)['requests']:
        d=r['deleteDimension']['range'];t=[k for k,v in f.ids.items() if v==d['sheetId']][0];del f.tabs[t][d['startIndex']:d['endIndex']]
def later(p,minutes):p.pg.add_init_script('if(!window.__late){window.__late=1;const n=Date.now;Date.now=()=>n()+%d}'%(minutes*60000));p.reload()
def upload(p,ms=2500):p.js('void flush()');p.wait(ms)
def deleted_workout(b):
    """Delete a past workout, close the app before Google answers, reopen. Google finishes the first removal a moment later."""
    f=Fake(flags=dict(FLAGS));p=Phone(b,f);p.setup('ul');[p.log3(w) for w in (100,105,110)];p.wait(1500);w=ids(f);assert len(w)==3,w;before_rows=copy.deepcopy(log(f))
    held=[];sent=[0]
    def fail(q,u,path):
        if not removal(q,path):return None
        sent[0]+=1
        if sent[0]==1:held.append(q.post_data);return 'abort'
        if held:cut(f,held.pop())                      # the first one lands just before the second
    f.fail=fail;p.js("enqueue({t:'unlog',id:'%s'})"%w[0]);p.wait(1500);assert held or sent[0]==1,'the removal was not sent'
    p.reload();upload(p);eq(sent[0],1,'no second removal while original outcome is unresolved before settle')
    if held:cut(f,held.pop())                          # or it lands while the app is still waiting
    if p.js('queue.length'):later(p,5);upload(p)
    p.js('loadAll(true)');p.wait(2500);eq(p.js('queue.length'),0,'uploads left');eq(ids(f),w[1:],'workouts in the Sheet')
    eq(sorted(p.js('sessions.map(s=>s.id)')),sorted(w[1:]),'workouts on the phone');eq(p.err,[],'page errors');work_drained(p);exact_workouts(p,f,normalized_rows([r for r in before_rows if r[0] in w[1:]]),'LATE-01 exact surviving rows');eq(p.err,[],'page errors after final readback')
def rolled_back(b):
    """A workout waits offline, the release is rolled back, the older version sends it but loses the reply, then the fix goes live."""
    f=Fake(flags=dict(FLAGS));p=Phone(b,f);p.setup('ul');eq(p.pg.evaluate('APP_VERSION'),version(X.app),'candidate version');p.log3(100);p.wait(1500);first=copy.deepcopy(log(f));eq(len(ids(f)),1);p.c.set_offline(True);p.log3(105)
    eq(p.js("queue.find(x=>x.t==='append').appendAttempted"),False,'saved offline');pending=p.js("queue.find(x=>x.t==='append').rows");assert pending,'exact offline sets missing';eq(len({r[0] for r in first+pending}),2,'two intended workout IDs');p.pg.goto('about:blank');use(X.old);held=[]
    def fail(q,u,path):
        if adding(q,path) and not held:held.append(json.loads(q.post_data)['values']);return 'abort'
    f.fail=fail;p.c.set_offline(False);p.pg.goto(B);p.wait(5000);eq(p.pg.evaluate('APP_VERSION'),version(X.old),'historical rollback version');
    if not held:upload(p)
    assert held,'the older version did not send it';eq(normalized_rows(held[0]),normalized_rows(pending),'historical request equals saved offline rows');p.pg.goto('about:blank');use(X.app);sent=[0]
    def count(q,u,path):sent[0]+=adding(q,path)
    f.fail=count;p.pg.goto(B);p.wait(5000);eq(p.pg.evaluate('APP_VERSION'),version(X.app),'forward recovery version');upload(p);n=sent[0];eq(n,0,'sent again without asking before original rows became visible');f.tabs['TFC Log']+=held[0]
    if p.js('queue.length'):upload(p)
    keys=[(r[0],r[9],r[12],r[13]) for r in log(f)];eq(n,0,'sent again without asking');eq(len(keys),len(set(keys)),'every set once');eq([len(ids(f)),p.js('queue.length')],[2,0]);eq(p.err,[],'page errors')
    work_drained(p);eq(sent[0],0,'sent again after original rows became visible');exact_workouts(p,f,normalized_rows(first+pending),'LATE-02 exact rows after synthetic forward recovery');eq(p.err,[],'page errors after final readback')
def undone_upload(b):
    """The upload of a workout is uncertain and never arrived. The person undoes it. Later workouts must still upload."""
    f=Fake(flags=dict(FLAGS));p=Phone(b,f);p.setup('ul');p.log3(100);p.wait(1500);one=ids(f);first=p.js('sessionRows(sessions[0])');eq(len(one),1);eq(normalized_rows(first),workout_rows(f),'first confirmed workout')
    f.fail=lambda q,u,path:'abort' if adding(q,path) else None;p.log3(105);p.wait(1500);undone=p.js('sessions[0].id');assert undone not in one;p.js('undo()');p.wait(500);p.js('undoArm&&undo()');p.wait(800);f.fail=None
    eq(p.js('sessions.length'),1,'undone on the phone');p.log3(110);last=p.js('sessionRows(sessions[0])');assert last and last[0][0] not in one+[undone];p.wait(500);later(p,5);upload(p,4000)
    eq([p.js('queue.length'),len(ids(f)),sorted(ids(f))==sorted(p.js('sessions.map(s=>s.id)'))],[0,2,True],'waiting, workouts, same as the phone');assert one[0] in ids(f);eq(p.err,[],'page errors');work_drained(p);assert undone not in ids(f),'undone workout appeared';keys=[(r[0],r[9],r[12],r[13]) for r in log(f)];eq(len(keys),len(set(keys)),'every surviving set once');exact_workouts(p,f,normalized_rows(first+last),'LATE-03 exact original and later rows');eq(p.err,[],'page errors after final readback')
cases=[('LATE-01 a removal that Google finishes late never takes another workout',deleted_workout),('LATE-02 rolled back and forward again: a workout is never sent twice unasked',rolled_back),('LATE-03 undoing an uncertain upload does not block later workouts',undone_upload)]
bad=ran=skipped=0
with sync_playwright() as pw:
    b=launch(pw)
    for name,fn in cases:
        if fn is rolled_back and not X.old:skipped+=1;print('skip  '+name+' (needs --old)');continue
        use(X.app)
        ran+=1
        try:fn(b);print('ok    '+name,flush=True)
        except Exception as e:
            bad+=1;print('FAIL  '+name+'\n         '+str(e).split('\n')[0][:300],flush=True);traceback.print_exc()
        for c in b.contexts:c.close()
    b.close()
print(f'LATE summary: ran={ran} passed={ran-bad} skipped={skipped} failed={bad}',flush=True)
sys.exit(bool(bad) or (X.require_all and (ran!=3 or skipped!=0)))

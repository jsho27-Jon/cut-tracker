"""Rollback and late-request regressions in the real app (Chrome). Pretend Google, made-up data, every other address blocked.
   python3 tests/browser/late_requests.py --app . [--old FOLDER]
   --old is an app from before 3.2.6 (Batch 1). Without it the rollback case is skipped and said so."""
import argparse,sys,os
a=argparse.ArgumentParser();a.add_argument('--app',required=True);a.add_argument('--old',default='');X=a.parse_args()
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
    f=Fake(flags=dict(FLAGS));p=Phone(b,f);p.setup('ul');[p.log3(w) for w in (100,105,110)];p.wait(1500);w=ids(f);assert len(w)==3,w
    held=[];sent=[0]
    def fail(q,u,path):
        if not removal(q,path):return None
        sent[0]+=1
        if sent[0]==1:held.append(q.post_data);return 'abort'
        if held:cut(f,held.pop())                      # the first one lands just before the second
    f.fail=fail;p.js("enqueue({t:'unlog',id:'%s'})"%w[0]);p.wait(1500);assert held or sent[0]==1,'the removal was not sent'
    p.reload();upload(p)
    if held:cut(f,held.pop())                          # or it lands while the app is still waiting
    if p.js('queue.length'):later(p,5);upload(p)
    p.js('loadAll(true)');p.wait(2500);eq(p.js('queue.length'),0,'uploads left');eq(ids(f),w[1:],'workouts in the Sheet')
    eq(sorted(p.js('sessions.map(s=>s.id)')),sorted(w[1:]),'workouts on the phone');eq(p.err,[],'page errors')
def rolled_back(b):
    """A workout waits offline, the release is rolled back, the older version sends it but loses the reply, then the fix goes live."""
    f=Fake(flags=dict(FLAGS));p=Phone(b,f);p.setup('ul');p.log3(100);p.wait(1500);p.c.set_offline(True);p.log3(105)
    eq(p.js("queue.find(x=>x.t==='append').appendAttempted"),False,'saved offline');p.pg.goto('about:blank');use(X.old);held=[]
    def fail(q,u,path):
        if adding(q,path) and not held:held.append(json.loads(q.post_data)['values']);return 'abort'
    f.fail=fail;p.c.set_offline(False);p.pg.goto(B);p.wait(5000);
    if not held:upload(p)
    assert held,'the older version did not send it';p.pg.goto('about:blank');use(X.app);sent=[0]
    def count(q,u,path):sent[0]+=adding(q,path)
    f.fail=count;p.pg.goto(B);p.wait(5000);upload(p);f.tabs['TFC Log']+=held[0];n=sent[0]
    if p.js('queue.length'):upload(p)
    keys=[(r[0],r[9],r[12],r[13]) for r in log(f)];eq(n,0,'sent again without asking');eq(len(keys),len(set(keys)),'every set once');eq([len(ids(f)),p.js('queue.length')],[2,0]);eq(p.err,[],'page errors')
def undone_upload(b):
    """The upload of a workout is uncertain and never arrived. The person undoes it. Later workouts must still upload."""
    f=Fake(flags=dict(FLAGS));p=Phone(b,f);p.setup('ul');p.log3(100);p.wait(1500);one=ids(f)
    f.fail=lambda q,u,path:'abort' if adding(q,path) else None;p.log3(105);p.wait(1500);p.js('undo()');p.wait(500);p.js('undoArm&&undo()');p.wait(800);f.fail=None
    eq(p.js('sessions.length'),1,'undone on the phone');p.log3(110);p.wait(500);later(p,5);upload(p,4000)
    eq([p.js('queue.length'),len(ids(f)),sorted(ids(f))==sorted(p.js('sessions.map(s=>s.id)'))],[0,2,True],'waiting, workouts, same as the phone');assert one[0] in ids(f);eq(p.err,[],'page errors')
cases=[('LATE-01 a removal that Google finishes late never takes another workout',deleted_workout),('LATE-02 rolled back and forward again: a workout is never sent twice unasked',rolled_back),('LATE-03 undoing an uncertain upload does not block later workouts',undone_upload)]
bad=0
with sync_playwright() as pw:
    b=launch(pw)
    for name,fn in cases:
        if fn is rolled_back and not X.old:print('skip  '+name+' (needs --old)');continue
        use(X.app)
        try:fn(b);print('ok    '+name,flush=True)
        except Exception as e:bad+=1;print('FAIL  '+name+'\n         '+str(e).split('\n')[0][:300],flush=True)
        for c in b.contexts:c.close()
    b.close()
sys.exit(bool(bad))

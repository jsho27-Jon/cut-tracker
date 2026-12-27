"""Updates a phone from the live version to the new one and back, with waiting uploads, and checks that nothing is lost.
   python3 upgrade.py --old FOLDER --new FOLDER"""
import argparse,sys,os
a=argparse.ArgumentParser();a.add_argument('--old',required=True);a.add_argument('--new',required=True);U_=a.parse_args()
sys.argv=['run.py','--app',U_.old,'--expect','base','--only','(none)']
src=open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'run.py'),encoding='utf-8').read().split('\nbad=ran=0\n')[0].replace('serve(A.app)','S=[serve(A.app)]')
exec(src)
def use(folder):S[0].shutdown();S[0].server_close();S[0]=serve(folder)
FOOD="CT.addentry({day:todayStr(),meal:'%s',grams:100,food:{id:'%s',name:'%s',p100:10,c100:10,f100:1}}).entry.id"
names=lambda f:sorted(r[f.tabs['CT_FoodEntries'][0].index('name')] for r in f.tabs['CT_FoodEntries'][1:] if r and r[0])
with sync_playwright() as pw:
    b=launch(pw);f=Fake(flags={k:v for k,v in FLAGS.items() if k!='progressionModels'});p=Eater(b,f);p.setup('ul');p.fsetup();p.log3(100);p.log3(105)
    ids=[p.fj(FOOD%('lunch',n,n)) for n in('Apple','Bread')];p.fj('syncNow("x")');p.wait(2500)
    p.c.set_offline(True);p.log3(110);p.js("(notes[PG[0].ex[0].id]='Seat 4',queueNotes())");p.wait(1500);assert p.js('queue.length')>0
    norm=lambda r:tuple(str(x if x is not None else '') for x in (list(r)+['']*21)[:21])
    rows=lambda:sorted(norm(r) for r in f.tabs['TFC Log'][1:] if r and r[0])
    before=rows();pending=p.js("queue.find(op=>op.t==='append')");assert pending and pending['rows']
    # Close the old page while offline, so coming online cannot flush the old build before the new one opens.
    p.pg.goto('about:blank');use(U_.new);p.c.set_offline(False);p.pg.goto(B);p.wait(5000)
    if pending.get('appendAttempted') is not False:
        eq(p.js('sessions.length'),3,'old offline workout remains on phone after update')
        eq(rows(),before,'old offline workout must not upload without review')
        eq(p.js("queue.find(op=>op.t==='append').rows"),pending['rows'],'exact old queued sets remain')
        review_workout_upload(p,False);eq(rows(),before,'cancel after upgrade does not upload')
        eq(p.js("queue.find(op=>op.t==='append').rows"),pending['rows'],'exact queued sets remain after cancellation')
        review_workout_upload(p,True)
    else:
        # Future old releases already containing the durable false bit can upload automatically.
        eq(p.js('sessions.length'),3,'known unattempted workout remains on phone after update')
    fit(p.pg).wait_for_function("()=>JSON.parse(localStorage['tfc-queue']||'[]').length===0",timeout=30000)
    eq([p.js('sessions.length'),p.js('queue.length'),sheet(f)['workouts']],[3,0,3],'workouts after the update');eq(rows(),sorted(before+[norm(r) for r in pending['rows']]),'exact rows after update and reviewed recovery')
    assert any('Seat 4' in str(r) for r in f.tabs['TFC Notes']);print('ok  update keeps workouts, notes and waiting uploads; ambiguous ones require review')
    was=p.js('[state.week,state.dayIdx]');p.js('undo()');p.wait(2000);eq(sheet(f)['workouts'],2,'Undo of a workout saved by the old version');p.log3(110);p.wait(1500);eq(p.js('[state.week,state.dayIdx]'),was);print('ok  Undo works on a workout saved before the update')
    p.openfood();eq(p.fj('entriesFor(todayStr()).length'),2);p.fj(FOOD%('snack','Cheese','Cheese'));p.fj("(CT.deleteentry('%s'),syncNow('x'))"%ids[0]);p.wait(2500);eq(names(f),['Bread','Cheese']);print('ok  food adds and deletes after the update')
    keep=p.js('[state.week,state.dayIdx,sessions.length]')
    use(U_.old);p.reload();p.wait(3000);eq(p.js('[state.week,state.dayIdx,sessions.length]'),keep,'workouts after going back');p.log3(115);p.wait(1500);eq(sheet(f)['workouts'],4)
    q=Eater(b,f);q.openfood();eq(sorted(q.fj('entriesFor(todayStr()).map(e=>e.name)')),['Bread','Cheese'],'food on the old version, fresh phone');eq(q.js('sessions.length'),4);eq(p.err+q.err,[],'page errors');print('ok  going back to the old version keeps everything');p.c.close();q.c.close()
    if os.path.exists(os.path.join(U_.new,'older.js')):   # packed history: the older version cannot read the pack, so it reads the Sheet
        use(U_.new);f=Fake(flags=dict(NEW));p=Eater(b,f);p.setup('ul');p.fsetup();eq(p.js(FILL%130),'ok');p.fj(FOODS%(120,6));log=f.tabs['TFC Log'];log+=p.js('sessions.flatMap(sessionRows)');h=f.tabs['CT_FoodEntries'][0]
        f.tabs['CT_FoodEntries']+=[[e.get(c,'') for c in h] for e in p.fj("Object.values(T('FoodEntries'))")];count=lambda:[p.js('sessions.length'),p.fj("Object.keys(T('FoodEntries')).length")]
        p.js('loadAll(true)');p.wait(2500);eq(count(),[130,720]);assert p.pg.evaluate("!!localStorage.getItem('cpb-older')&&!!(localStorage.getItem('ct_older_a')||localStorage.getItem('ct_older_b'))"),'nothing was packed'
        use(U_.old);p.reload();p.openfood();p.wait(2500);p.js('loadAll(true)');p.wait(2500);eq(count(),[130,720],'everything is back on the old version');gone=p.fj("(e=>{CT.deleteentry(e.id);return e.id})(Object.values(T('FoodEntries')).find(e=>e.day<addDays(todayStr(),-90)))");p.fj('syncNow("x")');p.wait(3000)
        use(U_.new);p.reload();p.openfood();p.wait(2500);eq(count(),[130,719],'and on the new one again');eq(p.fj("T('FoodEntries')['%s']??null"%gone),None);eq(sum(1 for r in f.tabs['CT_FoodEntries'][1:] if r and r[0]),719,'Sheet');eq(p.err,[],'page errors');print('ok  packed history survives going back and updating again')
    b.close()

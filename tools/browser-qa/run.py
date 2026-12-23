"""Isolated regression proof. Supply a full, immutable commit. No live site/credentials."""
import argparse, collections, contextlib, functools, hashlib, http.server, json, os, pathlib, re, subprocess, tarfile, tempfile, threading, time, traceback
from io import BytesIO
from playwright.sync_api import sync_playwright, expect

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parents[1]
METHODS = ('standard','scheduled','feedback','auto')
# Expected values are written out by hand from the feature's rules. Never read them back from the app.
# The two schedules use different numbers in every field, so a swapped, defaulted or dropped value cannot pass.
Plan = collections.namedtuple('Plan','step every block muscles')
UNTOUCHED = Plan('1','2','1',['Chest','Side delts','Rear delts','Biceps','Triceps'])   # the app's defaults in the fixture
PLANS = {'standard':UNTOUCHED,'auto':UNTOUCHED,'scheduled':Plan('2','2','1',['Chest']),'feedback':Plan('4','3','2',['Chest','Back'])}
LABELS = {
    'standard':'Standard · Build reps at your current load, then increase weight. Base sets stay the same.',
    'scheduled':'Scheduled volume · Add planned sets to selected muscles at set intervals, alongside normal load progression.',
    'feedback':'Adaptive · Assisted · Use exercise feedback; you review and approve individual suggestions at Finish.',
    'auto':'Adaptive · Automatic · Checked feedback-based decisions apply when you finish the workout. Uncheck or skip to hold.'}
VOLUME = {'standard':'Off','auto':'Off',
    'scheduled':'+2 sets every 2 build week(s); +1 per new block. Chest',
    'feedback':'+4 sets every 3 build week(s); +2 per new block. Chest, Back'}
OFF = [['–']*5]*3
PREVIEW = {'standard':OFF,'auto':OFF,   # sets added in weeks 1-5 of blocks 1-3. Week 5 is easy and adds only the block's sets
    'scheduled':[['+0','+0','+2','+2','+0'],['+1','+1','+3','+3','+1'],['+2','+2','+4','+4','+2']],
    'feedback':[['+0','+0','+0','+4','+0'],['+2','+2','+2','+6','+2'],['+4','+4','+4','+8','+4']]}
# Seeded bugs for --prove-all: file, original text, broken text, method that must catch it, check that must fail.
MUTATIONS = {
    'invalid weekly range accepted':('progression-guide.js','lo>=1&&hi>=lo','lo>=1&&hi>=1','standard','invalid range'),
    'block value lost on the way to the form':('fitness.html',"$('#p-block').value=volume.blockStep","$('#p-block').value=volume.step",'scheduled','form after Review'),
    'form interval ignored':('fitness.html',"every:Math.min(4,n('#p-every',1,2))",'every:2','feedback','set preview'),
    'interval lost while saving':('fitness.html','try{await putSettings(x);renderAll()','try{await putSettings({...x,vp:{...x.vp,every:2}});renderAll()','feedback','saved schedule'),
    'every muscle saved':('fitness.html',"muscles:[...document.querySelectorAll('[data-pm]:checked')].map","muscles:[...document.querySelectorAll('[data-pm]')].map",'scheduled','saved schedule'),
    'Review shows the wrong block value':('fitness.html',"; +'+d.blockStep+' per new block","; +'+d.step+' per new block",'scheduled','Review screen'),
    'Review shows the wrong range':('fitness.html',"'+d.min+'–'+d.max+' sets</dd>","'+d.max+'–'+d.max+' sets</dd>",'standard','Review screen'),
    'schedule adds the wrong sets':('fitness.html','(blk-1)*v.blockStep+','(blk-1)*v.step+','scheduled','set preview'),
    'saved schedule never reaches the workout':('fitness.html','e.sets+(isProg(e)?vpAdd(wk,blk):0))','e.sets)','scheduled','planned sets in the workout'),
    'History ignores the saved range':('fitness.html','vs the ${G.min}–${G.max} range','vs the 10–20 range','standard','History'),
    'History strength estimate wrong':('fitness.html','w*(1+r/30)*10','w*(1+r/36)*10','auto','History')}
class CheckFailed(AssertionError): pass
@contextlib.contextmanager
def check(name):
    try: yield
    except Exception as e: raise CheckFailed(f'[{name}] {e}') from e
def same(got,want): assert got==want, f'got {got!r}, wanted {want!r}'
CSP = "default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' data: blob:; font-src 'self' data:; connect-src 'none'; worker-src 'none'; frame-src 'self'; frame-ancestors 'self'; form-action 'none'; object-src 'none'; base-uri 'self'"
class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Content-Security-Policy', CSP)
        self.send_header('Cache-Control','no-store')
        super().end_headers()
    def do_POST(self): self.send_error(405)
    def log_message(self,*args): pass

def git(*args): return subprocess.check_output(['git','-C',str(ROOT),*args])
def snapshot(frame):
    return frame.evaluate("""() => Object.fromEntries(['cpb-sessions','cpb-state','cpb-prog3','tfc-programs','ct_db_v1','cpb-notes'].map(k=>[k,localStorage.getItem(k)]))""")
def layout(page,frame):
    assert page.evaluate('innerWidth') == 390
    assert frame.evaluate('innerWidth') == 390, 'iframe CSS width differs'
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'shell overflow'
    assert frame.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'fitness overflow'

def form(f):
    """The schedule as the Progression form shows it."""
    v=f.evaluate("['p-step','p-every','p-block'].map(id=>document.getElementById(id).value)")
    return Plan(*v,f.evaluate("[...document.querySelectorAll('[data-pm]:checked')].map(x=>x.dataset.pm)"))
def saved(f):
    v=f.evaluate("JSON.parse(localStorage.getItem('cpb-settings')).vp")
    return Plan(str(v['step']),str(v['every']),str(v['blockStep']),v['muscles'])
def preview(f): return f.evaluate("[...document.querySelectorAll('#p-prev tbody tr')].map(r=>[...r.children].slice(1).map(c=>c.textContent))")
def review(f):
    return f.evaluate("(()=>{const b=document.querySelector('#m-body'),t=x=>x.textContent.trim();return {rows:[...b.querySelectorAll('dt')].map(x=>[t(x),t(x.nextElementSibling)]),note:t([...b.querySelectorAll('p')].at(-2))}})()")
def history(page,f,shot=None):
    """Everything History & PRs shows from the 19 synthetic workouts, except the goal range, which follows settings."""
    page.evaluate("window.FitcoShell.go('history')")
    expect(f.locator('#v-history')).to_be_visible(); expect(f.locator('#ex-tab tbody tr')).to_have_count(2)
    if shot: shot('history')
    text=f.locator('#v-history').inner_text()
    for bad in ('undefined','NaN','Infinity','[object','Invalid Date'): assert bad not in text, f'History shows {bad}'
    cells="(id)=>[...document.querySelectorAll('#'+id+' tbody tr')].map(r=>[...r.children].filter(c=>c.offsetParent).map(c=>c.textContent.trim()))"
    return {'title':f.locator('#vtitle').inner_text(),'exercises':sorted(r[:4] for r in f.evaluate(cells,'ex-tab')),'log':[r[1:] for r in f.evaluate(cells,'lg-tab')[:5]],
        'text':text,'counts':[f'{n} {w}' for n,w in ((19,'sessions'),(76,'main sets'),(19,'drop sets')) if re.search(rf'\b{n}\s+{w}',text)],'records':[r for r in ('50 × 10','e1RM 66.7 lb','30 × 10','e1RM 40 lb') if r in text]}
HISTORY = {'exercises':[['QA Cable Fly','19','40','0%'],['QA Press','19','66.7','+25.1%']],
    'log':[['QA Press','1','50','10','66.7'],['QA Cable Fly','1','30','10','40'],['QA Press','2','50','9','65'],['QA Cable Fly','2','30','9','39'],['QA Cable Fly','D1','22.5','12','31.5']],
    'counts':['19 sessions','76 main sets','19 drop sets'],'records':['50 × 10','e1RM 66.7 lb','30 × 10','e1RM 40 lb']}

def open_progression(page, origin, *, first=False, theme='dark'):
    if first: page.goto(origin+'cut-tracker/?role=client&theme='+theme)
    page.wait_for_function("window.FitcoShell && typeof FitcoShell.go === 'function'")
    page.evaluate("window.FitcoShell.go('progression')")
    frame=page.frame_locator('iframe[src*="fitness.html"]').locator('#guide-method')
    frame.wait_for(state='visible',timeout=15000)
    return next(f for f in page.frames if 'fitness.html' in f.url)

def exercise_case(browser, origin, method, evidence):
    theme='light' if method in ('standard','feedback') else 'dark'
    ctx=browser.new_context(viewport={'width':390,'height':844},device_scale_factor=1,service_workers='block')
    blocked=[]; errors=[]; console=[]; response_errors=[]
    ctx.route('**/*',lambda r: r.continue_() if r.request.url.startswith(origin) and r.request.method in ('GET','HEAD') else (blocked.append({'method':r.request.method,'url':r.request.url.split('?')[0]}),r.abort())[1])
    ctx.add_init_script("Object.defineProperty(navigator,'onLine',{get:()=>false})")
    ctx.add_init_script(path=str(HERE/'fixture.js'))
    page=ctx.new_page(); page.set_default_timeout(6000)
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.on('console',lambda msg: console.append({'type':msg.type,'text':msg.text,'url':msg.location.get('url','').split('?')[0]}) if msg.type=='error' else None)
    page.on('response',lambda r: response_errors.append((r.status,r.url)) if r.status>=400 and r.url.startswith(origin) else None)
    try:
        f=open_progression(page,origin,first=True,theme=theme)
        before=f.evaluate("localStorage.getItem('cpb-settings')")
        preserved=snapshot(f)
        layout(page,f)
        with check('fixture'): same(form(f),UNTOUCHED)
        def toggle(v):
            f.evaluate("(v)=>{const x=JSON.parse(localStorage.getItem('fitco-flags'));x.guidedProgressionV2=v;localStorage.setItem('fitco-flags',JSON.stringify(x));FitcoFlags.apply()}",v)
        def shot(name):
            layout(page,f)
            page.screenshot(path=str(evidence/f'{method}-{name}.png'),animations='disabled')
        with check('History before any change'):
            start=history(page,f)
            same(start['title'],'Weekly sets vs the 10–20 range (Hypertrophy)')
            for part,want in HISTORY.items(): same(start[part],want)
        f=open_progression(page,origin)
        toggle(False)
        expect(f.locator('#guide-method')).to_have_text('Help me choose')
        f.locator('#guide-method').click()
        expect(f.locator('[data-wiz]').first).to_be_visible()
        f.locator('[data-act=cancel]').click()
        toggle(True); expect(f.locator('#guide-method')).to_have_text('Guided progression setup')
        f.locator('#guide-method').click()
        expect(f.locator('[data-pg-method]')).to_have_count(4)
        f.locator(f'[data-pg-method="{method}"]').click()
        expect(f.locator(f'[data-pg-method="{method}"]')).to_have_attribute('aria-pressed','true')
        expect(f.locator('[data-pg-method][aria-pressed=true]')).to_have_count(1)
        shot('models')
        f.locator('[data-act=pgNext]').click()
        f.locator('#pg-goal').select_option('Strength')
        f.locator('[data-act=pgNext]').click()
        expect(f.locator('#pg-min')).to_have_value('6')
        f.locator('#pg-min').fill('12'); f.locator('#pg-max').fill('8')
        f.locator('[data-act=pgNext]').click()
        with check('invalid range'): expect(f.locator('#pg-error')).to_contain_text('valid')
        shot('invalid-range')
        f.locator('#pg-min').fill('8'); f.locator('#pg-max').fill('12')
        f.locator('[data-act=pgNext]').click()
        if method=='feedback': f.locator('#pg-on').check()
        plan=PLANS[method]
        if method in ('scheduled','feedback'):
            expect(f.locator('#pg-volume-inputs')).to_be_visible()
            f.locator('#pg-step').fill(plan.step); f.locator('#pg-every').fill('5'); f.locator('#pg-block').fill(plan.block)
            f.locator('[data-act=pgNext]').click()
            expect(f.locator('#pg-error')).to_contain_text('interval')
            f.locator('#pg-every').fill(plan.every); f.locator('[data-act=pgNext]').click()
            while f.locator('[data-pg-muscle]:checked').count(): f.locator('[data-pg-muscle]:checked').first.uncheck()
            f.locator('[data-act=pgNext]').click()
            expect(f.locator('#pg-error')).to_contain_text('muscle')
            for m in plan.muscles: f.locator(f'[data-pg-muscle="{m}"]').check()
        elif method=='auto':
            expect(f.locator('#pg-on')).to_be_visible()
            f.locator('#pg-on').uncheck()
            expect(f.locator('#pg-volume-inputs')).to_be_hidden()
        else: expect(f.locator('#pg-volume-inputs')).to_have_count(0)
        f.locator('[data-act=pgNext]').click()
        expect(f.locator('#m-title')).to_have_text('Review your progression setup')
        want={'rows':[['Method',LABELS[method]],['Goal','Strength'],['Weekly target','8–12 sets'],['Scheduled volume',VOLUME[method]]]
            +([['Eligible feedback lifts','4 possible exercise slots. Specialty lifts and easy weeks retain their rules.']] if method in ('feedback','auto') else []),
            'note':'Review loads these choices into Progression. Nothing is saved until you use the existing Save progression button.'}
        with check('Review screen'): same(review(f),want)
        assert f.evaluate("localStorage.getItem('cpb-settings')")==before
        assert snapshot(f)==preserved
        shot('review')
        f.locator('[data-act=pgBack]').click(); f.locator('[data-act=pgNext]').click()
        with check('Review screen after Back'): same(review(f),want)
        f.locator('[data-act=pgReview]').click()
        expect(f.locator('#p-method')).to_have_value(method)
        expect(f.locator('#p-min')).to_have_value('8')
        expect(f.locator('#p-max')).to_have_value('12')
        with check('form after Review'):
            same(form(f),plan); expect(f.locator('#p-goal')).to_have_value('Strength')
            same(f.locator('#p-on').is_checked(),method in ('scheduled','feedback'))
        with check('set preview'): same(preview(f),PREVIEW[method])
        assert f.evaluate("localStorage.getItem('cpb-settings')")==before
        f.locator('#p-save').click()
        f.wait_for_function("JSON.parse(localStorage.getItem('cpb-settings')).goal?.name==='Strength'")
        after=f.evaluate("JSON.parse(localStorage.getItem('cpb-settings'))")
        assert after['goal']['min']==8 and after['goal']['max']==12
        assert after['vp']['adaptive']==(method in ('feedback','auto'))
        assert after['vp']['auto']==(method=='auto')
        assert after['vp']['on']==(method in ('scheduled','feedback'))
        with check('saved schedule'): same(saved(f),plan)
        with check('save queued for upload'):
            jobs=f.evaluate("JSON.parse(localStorage.getItem('tfc-queue')||'[]')")
            assert any('set' in j.get('tabs',[]) for j in jobs), f'got {jobs!r}'
        assert snapshot(f)==preserved, 'history, state, program, food or notes changed'
        f.locator('#guide-method').click(); f.locator('[data-pg-method=standard]').click(); f.locator('[data-act=cancel]').click()
        expect(f.locator('#p-method')).to_have_value(method)
        assert f.evaluate("JSON.parse(localStorage.getItem('cpb-settings'))")==after
        f.locator('#guide-method').click(); toggle(False)
        expect(f.locator('#ovl')).to_be_hidden()
        expect(f.locator('#guide-method')).to_have_text('Help me choose')
        expect(f.locator('#p-volume-fields')).to_be_visible()
        page.reload()
        f=open_progression(page,origin)
        expect(f.locator('#p-method')).to_have_value(method)
        assert f.evaluate("JSON.parse(localStorage.getItem('cpb-settings'))")==after
        assert snapshot(f)==preserved
        with check('form after reload'):
            same(form(f),plan); expect(f.locator('#p-goal')).to_have_value('Strength'); same(preview(f),PREVIEW[method])
        shot('reload')
        with check('History after saving'):
            end=history(page,f,shot)
            same(end['title'],'Weekly sets vs the 8–12 range (Strength)')
            for part,want in HISTORY.items(): same(end[part],want)
        page.evaluate("window.FitcoShell.go('workout')")
        expect(f.locator('#start-workout-clock')).to_be_visible(timeout=10000)
        if f.locator('#fx-ok').is_visible(): f.locator('#fx-ok').click()
        expect(f.get_by_text('QA Press',exact=True).first).to_be_visible()
        f.locator('#start-workout-clock').click()
        expect(f.locator('#workout-clock-elapsed')).to_be_visible()
        f.locator('#cancel-workout-clock').click()
        expect(f.locator('#start-workout-clock')).to_be_visible()
        expect(f.locator('article.compact-ex').first).to_be_visible()
        f.locator('[data-card-menu-toggle]').first.click()
        expect(f.locator('.compact-ex-menu').first).to_be_visible()
        f.locator('[data-card-menu-toggle]').first.click()
        if method in ('feedback','auto'):
            expect(f.locator('[data-recovery]').first).to_be_visible()
        shot('workout')
        if method=='standard':
            f.locator('input[data-ex=qa_press][data-f=w]').first.fill('45')
            f.locator('input[data-ex=qa_press][data-f=r]').first.fill('8')
            page.evaluate("window.FitcoShell.go('progression')")
            expect(f.locator('#p-method')).to_be_visible()
            draft=f.evaluate("localStorage.getItem('cpb-draft')")
            assert draft and 'qa_press' in draft
            f.locator('#p-method').select_option('scheduled')
            f.locator('#p-save').click()
            expect(f.locator('#p-msg')).to_contain_text('Finish your open workout')
            assert f.evaluate("localStorage.getItem('cpb-draft')")==draft
            assert f.evaluate("JSON.parse(localStorage.getItem('cpb-settings'))")==after
            shot('draft-guard')
        assert snapshot(f)==preserved, 'timer changed existing history or targets'
        if method=='scheduled':
            # Last, because it moves the synthetic program to week 3: 2 base sets + 2 scheduled sets.
            f.evaluate("(()=>{const s=JSON.parse(localStorage.getItem('cpb-state'));s.week=3;localStorage.setItem('cpb-state',JSON.stringify(s))})()")
            page.reload(); f=open_progression(page,origin); page.evaluate("window.FitcoShell.go('workout')")
            with check('planned sets in the workout'):
                expect(f.locator('input[data-ex=qa_press][data-f=r]')).to_have_count(4)
            shot('week-3')
        # Every non-loopback request is blocked, even synthetic POSTs; local GET/HEAD only.
        assert not errors, f'Uncaught JS: {errors}'
        assert not response_errors, f'Local HTTP failures: {response_errors}'
        # CSP reports for deliberately denied external auth/telemetry/etc are recorded.
        unexpected=[c for c in console if not ('violates the following Content Security Policy' in c['text'] and any(host in c['text'] for host in ('https://accounts.google.com/gsi/client','https://fonts.googleapis.com/css2?')))]
        assert not unexpected, f'Unexpected console errors: {unexpected}'
        return {'method':method,'theme':theme,'result':'PASS'}
    except Exception:
        page.screenshot(path=str(evidence/f'{method}-FAIL.png'))
        raise
    finally:
        (evidence/f'{method}-diagnostics.json').write_text(json.dumps({'blocked':blocked,'page_errors':errors,'console':console,'local_http_errors':response_errors},indent=2))
        ctx.close()

def main():
    arg=argparse.ArgumentParser()
    arg.add_argument('--sha',required=True)
    arg.add_argument('--output',required=True,type=pathlib.Path)
    arg.add_argument('--chromium-path')
    proof=arg.add_mutually_exclusive_group()
    proof.add_argument('--prove-regression',action='store_true',help='Run with one seeded bug. Must exit nonzero.')
    proof.add_argument('--prove-all',action='store_true',help='Run every seeded bug. Exits zero only if the right check catches each one.')
    a=arg.parse_args()
    assert re.fullmatch(r'[0-9a-f]{40}',a.sha)
    assert git('rev-parse',a.sha+'^{commit}').decode().strip()==a.sha
    evidence=a.output.resolve(); evidence.mkdir(parents=True,exist_ok=False)
    start=time.monotonic()
    report={'sha':a.sha,'tree':git('rev-parse',a.sha+'^{tree}').decode().strip(),'intentional_regression':a.prove_regression or a.prove_all,'tests':[]}
    def run(browser,methods,where,mutation=None):
        with tempfile.TemporaryDirectory(prefix='fitco-qa-') as tmp:
            root=pathlib.Path(tmp); app=root/'cut-tracker'; app.mkdir()
            with tarfile.open(fileobj=BytesIO(git('archive','--format=tar',a.sha))) as tar:
                assert all(m.isfile() or m.isdir() for m in tar.getmembers()), "Unexpected nonregular archive entry"
                tar.extractall(app,filter='data')
            if mutation:
                # Isolated temporary copy only. Break one specific rule, not app boot.
                name,old,new=mutation[:3]; path=app/name; src=path.read_text(encoding='utf-8')
                assert src.count(old)==1, f'Seeded bug is out of date: {old!r} appears {src.count(old)} times in {name}. Update MUTATIONS.'
                path.write_text(src.replace(old,new),encoding='utf-8')
            server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(root)))
            threading.Thread(target=server.serve_forever,daemon=True).start()
            try:
                for method in methods:
                    t=time.monotonic()
                    try: result=exercise_case(browser,f'http://127.0.0.1:{server.server_port}/',method,where)
                    except Exception as e:
                        if not mutation or a.prove_regression: traceback.print_exc()
                        result={'method':method,'result':'FAIL','error':str(e)}
                    yield {**result,'seconds':round(time.monotonic()-t,2)}
                    if result['result']=='FAIL': return
            finally: server.shutdown(); server.server_close()
    try:
        with sync_playwright() as p:
            launch={'headless':True,'args':['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--no-proxy-server']}
            if a.chromium_path: launch['executable_path']=a.chromium_path
            browser=p.chromium.launch(**launch)
            if a.prove_all:
                # Each seeded bug must be caught, and by the check written for it. Any other failure proves nothing.
                for n,(title,m) in enumerate(MUTATIONS.items(),1):
                    where=evidence/f'bug-{n}'; where.mkdir()
                    result=next(run(browser,[m[3]],where,m)); caught=result['result']=='FAIL' and result.get('error','').startswith('['+m[4])
                    report['tests'].append({'seeded_bug':title,'method':m[3],'expected_check':m[4],'result':'PASS' if caught else 'FAIL','caught_by':result.get('error','not caught')[:240],'seconds':result['seconds']})
                    print('caught ' if caught else 'MISSED ',title,'->',report['tests'][-1]['caught_by'].split('\n')[0],flush=True)
            else:
                mutation=MUTATIONS['invalid weekly range accepted'] if a.prove_regression else None
                for result in run(browser,METHODS,evidence,mutation):
                    report['tests'].append(result); print(result,flush=True)
            browser.close()
        wanted=len(MUTATIONS) if a.prove_all else len(METHODS)
        report['result']='PASS' if len(report['tests'])==wanted and all(t['result']=='PASS' for t in report['tests']) else 'FAIL'
    finally:
        report['seconds']=round(time.monotonic()-start,2)
        report['evidence_sha256']={str(p.relative_to(evidence)):hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(evidence.rglob('*')) if p.is_file()}
        (evidence/'result.json').write_text(json.dumps(report,indent=2))
        print(json.dumps(report,indent=2))
    return 0 if report['result']=='PASS' else 1
if __name__=='__main__': raise SystemExit(main())

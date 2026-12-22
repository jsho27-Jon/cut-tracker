"""Isolated regression proof. Supply a full, immutable commit. No live site/credentials."""
import argparse, contextlib, functools, hashlib, http.server, json, os, pathlib, re, subprocess, tarfile, tempfile, threading, time, traceback
from io import BytesIO
from playwright.sync_api import sync_playwright, expect

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parents[1]
METHODS = ('standard','scheduled','feedback','auto')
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
        def toggle(v):
            f.evaluate("(v)=>{const x=JSON.parse(localStorage.getItem('fitco-flags'));x.guidedProgressionV2=v;localStorage.setItem('fitco-flags',JSON.stringify(x));FitcoFlags.apply()}",v)
        def shot(name):
            layout(page,f)
            page.screenshot(path=str(evidence/f'{method}-{name}.png'),animations='disabled')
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
        expect(f.locator('#pg-error')).to_contain_text('valid')
        shot('invalid-range')
        f.locator('#pg-min').fill('8'); f.locator('#pg-max').fill('12')
        f.locator('[data-act=pgNext]').click()
        if method=='feedback': f.locator('#pg-on').check()
        if method in ('scheduled','feedback'):
            expect(f.locator('#pg-volume-inputs')).to_be_visible()
            f.locator('#pg-step').fill('2'); f.locator('#pg-every').fill('5'); f.locator('#pg-block').fill('1')
            f.locator('[data-act=pgNext]').click()
            expect(f.locator('#pg-error')).to_contain_text('interval')
            f.locator('#pg-every').fill('2'); f.locator('[data-act=pgNext]').click()
            while f.locator('[data-pg-muscle]:checked').count(): f.locator('[data-pg-muscle]:checked').first.uncheck()
            f.locator('[data-act=pgNext]').click()
            expect(f.locator('#pg-error')).to_contain_text('muscle')
            f.locator('[data-pg-muscle=Chest]').check()
        elif method=='auto':
            expect(f.locator('#pg-on')).to_be_visible()
            f.locator('#pg-on').uncheck()
            expect(f.locator('#pg-volume-inputs')).to_be_hidden()
        else: expect(f.locator('#pg-volume-inputs')).to_have_count(0)
        f.locator('[data-act=pgNext]').click()
        expect(f.locator('#m-title')).to_have_text('Review your progression setup')
        assert f.evaluate("localStorage.getItem('cpb-settings')")==before
        assert snapshot(f)==preserved
        shot('review')
        f.locator('[data-act=pgBack]').click(); f.locator('[data-act=pgNext]').click()
        f.locator('[data-act=pgReview]').click()
        expect(f.locator('#p-method')).to_have_value(method)
        expect(f.locator('#p-min')).to_have_value('8')
        expect(f.locator('#p-max')).to_have_value('12')
        assert f.evaluate("localStorage.getItem('cpb-settings')")==before
        f.locator('#p-save').click()
        f.wait_for_function("JSON.parse(localStorage.getItem('cpb-settings')).goal?.name==='Strength'")
        after=f.evaluate("JSON.parse(localStorage.getItem('cpb-settings'))")
        assert after['goal']['min']==8 and after['goal']['max']==12
        assert after['vp']['adaptive']==(method in ('feedback','auto'))
        assert after['vp']['auto']==(method=='auto')
        assert after['vp']['on']==(method in ('scheduled','feedback'))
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
        shot('reload')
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
    arg.add_argument('--prove-regression',action='store_true')
    a=arg.parse_args()
    assert re.fullmatch(r'[0-9a-f]{40}',a.sha)
    assert git('rev-parse',a.sha+'^{commit}').decode().strip()==a.sha
    evidence=a.output.resolve(); evidence.mkdir(parents=True,exist_ok=False)
    start=time.monotonic()
    report={'sha':a.sha,'tree':git('rev-parse',a.sha+'^{tree}').decode().strip(),'intentional_regression':a.prove_regression,'tests':[]}
    try:
        with tempfile.TemporaryDirectory(prefix='fitco-qa-') as tmp:
            root=pathlib.Path(tmp); app=root/'cut-tracker'; app.mkdir()
            with tarfile.open(fileobj=BytesIO(git('archive','--format=tar',a.sha))) as tar:
                assert all(m.isfile() or m.isdir() for m in tar.getmembers()), "Unexpected nonregular archive entry"
                tar.extractall(app,filter='data')
            if a.prove_regression:
                # Isolated temporary copy only. Break the specific range rule, not app boot.
                path=app/'progression-guide.js'
                src=path.read_text(); old='lo>=1&&hi>=lo'
                assert src.count(old)==1
                path.write_text(src.replace(old,'lo>=1&&hi>=1'))
            server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(root)))
            threading.Thread(target=server.serve_forever,daemon=True).start()
            try:
                with sync_playwright() as p:
                    launch={'headless':True,'args':['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--no-proxy-server']}
                    if a.chromium_path: launch['executable_path']=a.chromium_path
                    browser=p.chromium.launch(**launch)
                    for method in METHODS:
                        t=time.monotonic()
                        try:
                            result=exercise_case(browser,f'http://127.0.0.1:{server.server_port}/',method,evidence)
                            result['seconds']=round(time.monotonic()-t,2)
                            report['tests'].append(result); print(result,flush=True)
                        except Exception as e:
                            report['tests'].append({'method':method,'result':'FAIL','error':str(e),'seconds':round(time.monotonic()-t,2)})
                            traceback.print_exc()
                            break
                    browser.close()
            finally: server.shutdown(); server.server_close()
        report['result']='PASS' if len(report['tests'])==4 and all(t['result']=='PASS' for t in report['tests']) else 'FAIL'
    finally:
        report['seconds']=round(time.monotonic()-start,2)
        report['evidence_sha256']={p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(evidence.iterdir()) if p.is_file()}
        (evidence/'result.json').write_text(json.dumps(report,indent=2))
        print(json.dumps(report,indent=2))
    return 0 if report['result']=='PASS' else 1
if __name__=='__main__': raise SystemExit(main())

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
    'History strength estimate wrong':('fitness.html','w*(1+r/30)*10','w*(1+r/36)*10','auto','History'),
    # The pilot's gaps, closed on 3.2.2. The fourth value names one of the GAPS below.
    'Strength fills in the wrong high end':('fitness.html',"Strength:[6,12]","Strength:[6,10]",'untouched strength','untouched range'),
    'extra sets ignore the switch':('fitness.html',"d.on=FitcoProgressionGuide.volumeFor(d.method,$('#pg-on')?.checked)","d.on=d.method!=='standard'",'feedback, extra sets off','switch reaches Review'),
    'switch shows the wrong side':('fitness.html',"$('#pg-volume-inputs').hidden=!e.target.checked","$('#pg-volume-inputs').hidden=e.target.checked",'auto, extra sets on','switch shows its fields'),
    'Still sore is ignored':('fitness.html',"if(recovery===2||work===2||history.fatigue){","if(work===2||history.fatigue){",'recovery, assisted','sore muscle'),
    'recovery answer is not kept':('fitness.html',"x===i?'selected':'')+'>'+label+'</option>').join('')+'</select></label>'","x===9?'selected':'')+'>'+label+'</option>').join('')+'</select></label>'",'recovery, automatic','recovery answer kept'),
    'one set at the top is enough for more weight':('fitness.html','main.every(x=>x.r>=e.hi)','main.some(x=>x.r>=e.hi)','double progression','each lift on its own'),
    'light theme stays dark inside Workouts':('shell.js','r.dataset.theme=root.dataset.theme',"r.dataset.theme='dark'",'standard, light theme','theme'),
    'preview table pushes out of its box':('fitness.html','<div class="scroll" tabindex="0" role="region" aria-label="Sets added each week">','<div tabindex="0" role="region" aria-label="Sets added each week">','preview table','preview stays in its box')}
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

READABLE = """sel=>{const L=c=>{const k=/^color\\(/.test(c)?1:255,[r,g,b]=c.match(/[\\d.]+/g).slice(0,3).map(v=>{v/=k;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4});return .2126*r+.7152*g+.0722*b},A=c=>{const n=c.match(/[\\d.]+/g).map(Number);return n.length>3?n[3]:1};
 return [...document.querySelectorAll(sel)].filter(e=>e.offsetParent&&e.textContent.trim()).map(e=>{let n=e,bg='';while(n&&A(bg=getComputedStyle(n).backgroundColor)<.9)n=n.parentElement;const a=L(getComputedStyle(e).color),b=n?L(bg):document.documentElement.dataset.theme==='light'?1:0;return [e.textContent.trim().slice(0,30),+((Math.max(a,b)+.05)/(Math.min(a,b)+.05)).toFixed(2)]})}"""
def themed(page,f,theme):
    """The theme is on in the app and in Workouts, and the guide's words can be read in it."""
    with check('theme'):
        same([page.evaluate('document.documentElement.dataset.theme'),f.evaluate('document.documentElement.dataset.theme')],[theme,theme])
        words=f.evaluate(READABLE,'#ovl .modal h2,#ovl .modal p,#ovl .modal strong,#ovl .modal small,#ovl .modal label,#ovl .modal .btn')
        assert words,'nothing to read'
        assert all(c>=4.5 for _,c in words),f'hard to read in {theme}: {[w for w in words if w[1]<4.5][:4]}'

def exercise_case(browser, origin, method, evidence, theme=None):
    theme=theme or ('light' if method in ('standard','feedback') else 'dark')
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
        themed(page,f,theme)
        shot('models')
        f.locator('[data-act=pgNext]').click()
        f.locator('#pg-goal').select_option('Strength')
        f.locator('[data-act=pgNext]').click()
        expect(f.locator('#pg-min')).to_have_value('6')
        with check('untouched range'): expect(f.locator('#pg-max')).to_have_value('12')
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
        clock=f.locator('#fx-clock'); expect(clock).to_be_visible(timeout=10000)
        if f.locator('#fx-ok').is_visible(): f.locator('#fx-ok').click()
        expect(f.get_by_text('QA Press',exact=True).first).to_be_visible()
        clock.click(); expect(clock).to_have_attribute('aria-pressed','true')
        clock.click(); f.locator('dialog.fx-ask [value=yes]').click(); expect(clock).to_have_text('Start timer')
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

# ---- What the first pilot opened but never used. One small case each, in fresh phones with the same made-up data. ----
@contextlib.contextmanager
def phone(browser,origin,name,evidence,theme):
    ctx=browser.new_context(viewport={'width':390,'height':844},device_scale_factor=1,service_workers='block'); errors=[]
    ctx.route('**/*',lambda r: r.continue_() if r.request.url.startswith(origin) and r.request.method in ('GET','HEAD') else r.abort())
    ctx.add_init_script("Object.defineProperty(navigator,'onLine',{get:()=>false})"); ctx.add_init_script(path=str(HERE/'fixture.js'))
    page=ctx.new_page(); page.set_default_timeout(6000); page.on('pageerror',lambda e: errors.append(str(e)))
    file=re.sub(r'\W+','-',name)
    try:
        f=open_progression(page,origin,first=True,theme=theme); layout(page,f)
        yield page,f,lambda part:page.screenshot(path=str(evidence/f'{file}-{part}.png'),animations='disabled')
        now=next(x for x in page.frames if 'fitness.html' in x.url)          # a reload makes a new one
        layout(page,now); assert not errors, f'Uncaught JS: {errors}'
    except Exception:
        page.screenshot(path=str(evidence/f'{file}-FAIL.png')); raise
    finally: ctx.close()
settings=lambda f:f.evaluate("JSON.parse(localStorage.getItem('cpb-settings'))")
targets=lambda f:{k:v.get('w') for k,v in f.evaluate("JSON.parse(localStorage.getItem('cpb-state')).targets").items()}
def next_step(f): f.locator('[data-act=pgNext]').click()

def untouched_strength(page,f,shot,theme):
    """Pick Strength and change nothing: 6 to 12 has to arrive everywhere."""
    f.locator('#guide-method').click(); f.locator('[data-pg-method=standard]').click(); themed(page,f,theme); next_step(f)
    f.locator('#pg-goal').select_option('Strength'); next_step(f)
    with check('untouched range'): expect(f.locator('#pg-min')).to_have_value('6'); expect(f.locator('#pg-max')).to_have_value('12')
    next_step(f); next_step(f); rows=dict(review(f)['rows'])
    with check('untouched range on Review'): same([rows['Goal'],rows['Weekly target']],['Strength','6–12 sets'])
    shot('review'); f.locator('[data-act=pgReview]').click()
    with check('untouched range in the form'): same([f.locator('#'+i).input_value() for i in ('p-goal','p-min','p-max')],['Strength','6','12'])
    f.locator('#p-save').click(); f.wait_for_function("JSON.parse(localStorage.getItem('cpb-settings')).goal?.name==='Strength'")
    page.reload(); f=open_progression(page,page.url.split('cut-tracker')[0])
    with check('untouched range after a reload'): same(settings(f)['goal'],{'name':'Strength','min':6,'max':12})

def extra_sets(method,on):
    def case(page,f,shot,theme):
        """Adaptive methods: the switch for extra sets, on both sides, from the guide to the saved plan."""
        f.locator('#guide-method').click(); f.locator(f'[data-pg-method={method}]').click(); next_step(f); next_step(f); next_step(f)
        box,inputs=f.locator('#pg-on'),f.locator('#pg-volume-inputs')
        with check('switch shows its fields'):
            for side in (not on,on,not on,on):
                box.set_checked(side); expect(inputs).to_be_visible() if side else expect(inputs).to_be_hidden()
        themed(page,f,theme); shot('switch')
        if on:
            f.locator('#pg-step').fill('2'); f.locator('#pg-every').fill('3'); f.locator('#pg-block').fill('0'); next_step(f)
            with check('switch asks for muscles'): expect(f.locator('[data-pg-muscle]').first).to_be_visible()
            while f.locator('[data-pg-muscle]:checked').count(): f.locator('[data-pg-muscle]:checked').first.uncheck()
            f.locator('[data-pg-muscle="Back"]').check()
        next_step(f)
        with check('switch reaches Review'): expect(f.locator('#m-title')).to_have_text('Review your progression setup'); same(dict(review(f)['rows'])['Scheduled volume'],'+2 sets every 3 build week(s); +0 per new block. Back' if on else 'Off')
        f.locator('[data-act=pgReview]').click()
        with check('switch reaches the form'): same([f.locator('#p-method').input_value(),f.locator('#p-on').is_checked()],[method,on]); expect(f.locator('#p-volume-fields')).to_be_visible() if on else expect(f.locator('#p-volume-fields')).to_be_hidden()
        f.locator('#p-save').click(); expect(f.locator('#p-msg')).not_to_have_text('Unsaved changes'); vp=settings(f)['vp']
        with check('switch is saved'): same([vp['on'],vp['adaptive'],vp['auto']],[on,True,method=='auto']); same([vp['step'],vp['every'],vp['blockStep'],vp['muscles']] if on else 'off',[2,3,0,['Back']] if on else 'off')
    return case

def train(page,f,sets,recovery=None,method=None):
    """Type a whole workout the way a person does. sets: {lift: (weight, [reps])}."""
    if method: f.locator('#p-method').select_option(method); f.locator('#p-save').click(); expect(f.locator('#p-msg')).not_to_have_text('Unsaved changes')
    page.evaluate("window.FitcoShell.go('workout')"); expect(f.locator('article.compact-ex').first).to_be_visible(timeout=10000)
    if f.locator('#fx-ok').is_visible(): f.locator('#fx-ok').click()
    for n,v in (recovery or {}).items(): f.locator(f'[data-recovery="{n}"]').select_option(label=v)
    for lift,(w,reps) in sets.items():
        ws,rs=f.locator(f'input[data-ex={lift}][data-f=w]'),f.locator(f'input[data-ex={lift}][data-f=r]')
        expect(rs).to_have_count(len(reps))
        for i,n in enumerate(reps): ws.nth(i).fill(str(w)); rs.nth(i).fill(str(n))
def saved_workout(f,before):
    f.wait_for_function("JSON.parse(localStorage.getItem('cpb-sessions')).length===20")
    with check('older workouts unchanged'): same(f.evaluate("JSON.parse(localStorage.getItem('cpb-sessions')).filter(s=>s.id.startsWith('synthetic-')).map(s=>[s.id,s.sets])"),before)
older=lambda f:f.evaluate("JSON.parse(localStorage.getItem('cpb-sessions')).map(s=>[s.id,s.sets])")

def recovery(method):
    def case(page,f,shot,theme):
        """Answer Recovery before two lifts, finish, and see each answer change that lift only.
           QA Press is Still sore: 2 sets become 1. QA Cable Fly is fully recovered with 3 left, low pump and light work: 2 sets become 3."""
        before=older(f); train(page,f,{'qa_press':(45,[10,10]),'qa_fly':(30,[10,10,12])},{0:'Still sore',1:'Fully recovered'},method)
        with check('recovery answer kept'):
            same(f.evaluate("Object.values(JSON.parse(localStorage.getItem('cpb-draft')))[0]._readiness"),{'qa_press':2,'qa_fly':0})
            page.reload(); f=open_progression(page,page.url.split('cut-tracker')[0]); page.evaluate("window.FitcoShell.go('workout')"); expect(f.locator('[data-recovery="0"]')).to_be_visible(timeout=10000)
            same([f.locator(f'[data-recovery="{n}"]').input_value() for n in (0,1)],['2','0'])
        shot('answers'); f.locator('#save').click(); expect(f.locator('#m-title')).to_have_text('Review workout')
        for n,answers in ((0,('2','Good','Right')),(1,('3','Low','Light'))):
            box=f.locator(f'[data-feedback="{n}"]')
            if box.get_attribute('open') is None: box.locator('summary').click()
            for i,v in enumerate(answers): box.locator('label.fld select').nth(i).select_option(label=v)
        with check('sore muscle'): expect(f.locator('[data-feedback="0"] p')).to_contain_text('1 set'); expect(f.locator('[data-feedback="0"] p')).to_contain_text('Still sore')
        with check('rested muscle'): expect(f.locator('[data-feedback="1"] p')).to_contain_text('3 sets'); expect(f.locator('[data-feedback="1"] p')).to_contain_text('full recovery')
        shot('finish')
        for n in (0,1):
            tick=f.locator(f'[data-feedback="{n}"] input[type=checkbox]')
            with check('who decides'): same(tick.is_checked(),method=='auto')     # Assisted waits for a yes, Automatic does not
            tick.check()
        f.get_by_role('button',name='Save workout').click(); saved_workout(f,before)
        with check('next sets'): same(targets(f),{'qa_press':[45],'qa_fly':[30,30,30]})
    return case

def double_progression(page,f,shot,theme):
    """Each lift moves on by itself. QA Press reaches 12 on both sets: 45 becomes 50. QA Cable Fly gets 12 and 11: it stays at 30."""
    before=older(f); train(page,f,{'qa_press':(45,[12,12]),'qa_fly':(30,[12,11,12])},method='standard'); f.locator('#save').click(); saved_workout(f,before); shot('finish'); got=targets(f)
    with check('each lift on its own'): same([got['qa_press'],got['qa_fly']],[[50,50],[30,30]])
    page.reload(); f=open_progression(page,page.url.split('cut-tracker')[0]); page.evaluate("window.FitcoShell.go('workout')"); f.get_by_role('button',name='Next day').click(); expect(f.locator('#v-workout')).to_contain_text('Synthetic QA day 2')
    with check('next workout shows it'):
        words=f.locator('#v-workout').inner_text(); assert re.search(r'QA Press[\s\S]*?\b50\b[\s\S]*?QA Cable Fly[\s\S]*?\b30\b',words),words[:500]
    shot('next')

def preview_table(page,f,shot,theme):
    """The set preview is wider than a phone. It must scroll inside its own box, with every cell whole and reachable."""
    f.locator('#p-method').select_option('scheduled'); expect(f.locator('#p-prev')).to_be_visible()
    for big in ('1','10','99'):
        f.locator('#p-step').fill(big); f.locator('#p-block').fill(big); f.locator('#p-prev').scroll_into_view_if_needed()
        x=f.evaluate("""()=>{const t=document.querySelector('#p-prev'),s=t.parentElement,p=s.closest('.panel'),b=e=>e.getBoundingClientRect(),cells=[...t.querySelectorAll('th,td')];s.scrollLeft=0;const start=b(cells[1]).left>=b(s).left-1;s.scrollLeft=9999;const last=[...t.rows].every(r=>b(r.lastElementChild).right<=b(s).right+1);s.scrollLeft=0;
          return {panel:b(p).right<=innerWidth+1&&b(p).left>=-1,box:b(s).left>=b(p).left-1&&b(s).right<=b(p).right+1,held:['auto','scroll'].includes(getComputedStyle(s).overflowX)||b(t).right<=b(s).right+1,start,last,cut:cells.filter(c=>c.scrollWidth>c.clientWidth+1).length,
            over:[...t.rows].filter(r=>[...r.cells].some((c,i)=>i&&b(c).left<b(r.cells[i-1]).right-1)).length,others:[...p.querySelectorAll('*')].filter(e=>e.offsetParent&&!s.contains(e)&&b(e).right>innerWidth+1).length}}""")
        with check('preview stays in its box'): same(x,{'panel':True,'box':True,'held':True,'start':True,'last':True,'cut':0,'over':0,'others':0})
        layout(page,f)
    shot('table')
# name: (case, theme). Both themes run all four methods too: see OTHER_THEME.
GAPS = {'untouched strength':(untouched_strength,'dark'),'feedback, extra sets on':(extra_sets('feedback',True),'dark'),'feedback, extra sets off':(extra_sets('feedback',False),'light'),
    'auto, extra sets on':(extra_sets('auto',True),'light'),'auto, extra sets off':(extra_sets('auto',False),'dark'),'recovery, assisted':(recovery('feedback'),'dark'),'recovery, automatic':(recovery('auto'),'light'),
    'double progression':(double_progression,'light'),'preview table':(preview_table,'dark'),'preview table, light':(preview_table,'light')}
OTHER_THEME = {'standard, light theme':('standard','light'),'standard, dark theme':('standard','dark'),'scheduled, light theme':('scheduled','light'),'feedback, dark theme':('feedback','dark'),'auto, light theme':('auto','light')}
CASES = (*METHODS,*(n for n in OTHER_THEME if n!='standard, light theme'),*GAPS)      # the first pilot already runs standard in light
def one_case(browser,origin,name,evidence):
    if name in METHODS: return exercise_case(browser,origin,name,evidence)
    if name in OTHER_THEME:
        method,theme=OTHER_THEME[name]; where=evidence/re.sub(r'\W+','-',name); where.mkdir(); return {**exercise_case(browser,origin,method,where,theme),'method':name}
    case,theme=GAPS[name]
    with phone(browser,origin,name,evidence,theme) as (page,f,shot): case(page,f,shot,theme)
    return {'method':name,'theme':theme,'result':'PASS'}

def main():
    arg=argparse.ArgumentParser()
    arg.add_argument('--sha',required=True)
    arg.add_argument('--output',required=True,type=pathlib.Path)
    arg.add_argument('--chromium-path')
    arg.add_argument('--only',default='',help='Run the cases whose name contains this. For working on a test, never for a release.')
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
                    try: result=one_case(browser,f'http://127.0.0.1:{server.server_port}/',method,where)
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
                cases=[n for n in CASES if a.only in n]; report['cases']=cases
                for result in run(browser,METHODS if mutation else cases,evidence,mutation):
                    report['tests'].append(result); print(result,flush=True)
            browser.close()
        wanted=len(MUTATIONS) if a.prove_all else len(METHODS) if a.prove_regression else len(cases)
        report['result']='PASS' if wanted and len(report['tests'])==wanted and all(t['result']=='PASS' for t in report['tests']) else 'FAIL'
    finally:
        report['seconds']=round(time.monotonic()-start,2)
        report['evidence_sha256']={str(p.relative_to(evidence)):hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(evidence.rglob('*')) if p.is_file()}
        (evidence/'result.json').write_text(json.dumps(report,indent=2))
        print(json.dumps(report,indent=2))
    return 0 if report['result']=='PASS' else 1
if __name__=='__main__': raise SystemExit(main())

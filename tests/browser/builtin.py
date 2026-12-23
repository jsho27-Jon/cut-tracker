"""Runs the 130 built-in checks. python3 tests/browser/builtin.py --app ."""
import argparse,sys
from harness import *
a=argparse.ArgumentParser();a.add_argument('--app',required=True);A=a.parse_args();serve(A.app);bad=0
with sync_playwright() as p:
    b=launch(p)
    for m in ('tracker','fitness'):
        c=b.new_context(viewport={'width':412,'height':915},is_mobile=True,has_touch=True,timezone_id='America/Chicago',service_workers='block')
        c.route('**/*',lambda r:r.continue_() if r.request.url.startswith((B,'blob:','data:')) else r.abort());pg=c.new_page();pg.goto(B+m+'.html?checks');pg.wait_for_timeout(1500);pg.evaluate("void FitcoQA.run('ci',APP_VERSION)")
        pg.wait_for_function('window.__fitcoQaResult',timeout=240000);r=pg.evaluate('window.__fitcoQaResult');bad+=r['fail'];print(m,r['pass'],'passed',r['fail'],'failed');[print('  ',t['name'],t.get('error')) for t in r['tests'] if t['result']!='pass'];c.close()
    b.close()
sys.exit(bool(bad))

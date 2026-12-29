"""Proves that the tests notice when saving, syncing, counting or opening breaks (audit finding TST-01).
   python3 tests/browser/prove.py --app .            every planted bug
   python3 tests/browser/prove.py --app . --only upload

Each bug is planted alone, in a throwaway copy. The copy never touches Git, a real Sheet or the internet. A bug counts as caught only when
the test written for it fails, and says what the bug would do. First, the same tests must pass on the unchanged app."""
import argparse,os,re,shutil,subprocess,sys,tempfile,time
a=argparse.ArgumentParser();a.add_argument('--app',required=True);a.add_argument('--only',default='');A=a.parse_args();HERE=os.path.dirname(os.path.abspath(__file__))
SETS='TST-01 every set of a finished workout';FOOD='TST-01 a sync never removes a food';FAT='TST-01 calories count fat at 9'
# name: (file, original text, broken text, test that must fail, words its message must contain). The first three are the audit's own bugs.
BUGS={
 'workout uploads turned off':('fitness.html',"if(op.t==='append')await appendRows(op.rows,reviewedOp===op);","if(op.t==='append'){}",SETS,'sets in the Sheet'),
 'legacy workout blindly replayed without review':('fitness.html','if(current().appendAttempted!==false){','if(false){','RECOVERY-01 no blind replay','must not upload without review'),
 'food not uploaded yet is deleted by a sync':('tracker.html',"if (!srv[k] && !pend.has(k) && isSynced(tab, k))","if (!srv[k])",FOOD,'foods on the phone'),
 'fat counted at 4 calories':('tracker.html','4 * (c - fiber) + 9 * f + 2 * fiber','4 * (c - fiber) + 4 * f + 2 * fiber',FAT,'10x4 + 16x4'),
 'the first set of each workout is not uploaded':('fitness.html',"await addRows('log',todo)","await addRows('log',todo.slice(1))",SETS,'sets in the Sheet'),
 'an upload that failed is thrown away':('fitness.html','}catch(e){\n    // A timed-out write may have reached Google.','}catch(e){queue=[];ls.set("tfc-queue",[]);\n    // A timed-out write may have reached Google.',SETS,'must wait on the phone'),
 'a food deleted elsewhere stays here':('tracker.html',"if (!srv[k] && !pend.has(k) && isSynced(tab, k))","if (false)",FOOD,'deleted on the other phone'),
 'fat counted at 4 calories when fiber is unknown':('tracker.html','return 4 * p + 4 * c + 9 * f;','return 4 * p + 4 * c + 4 * f;',FAT,'10x4 + 20x4'),
 'a second copy of a food is made on every save':('tracker.html','if (rec && !at.has(k)) fresh.push','if (rec) fresh.push','REL-02 the same thing changed','one food'),
 'the app waits for Google before it opens':('shell.js','else if(cached){\n','else if(cached){\n   await connect(A.token());\n','REL-05 with Google and our servers hanging','Timeout'),
 'an open help pop-up counts as unsaved work':('shell.js',"querySelector('#fx:not([data-info]),.fc-edit')","querySelector('#fx,.fc-edit')",'REL-06 a real update','Timeout'),
 'an update ignores a half-written report':('shell.js',"if(busy()||pending().some(Boolean))return warn(",'if(false)return warn(','REL-06 a real update','holds the update'),
 'a day label is put on the screen as code':('fitness.html','const esc=','const esc=x=>String(x??""),esc0=','SEC-02 code in any text','code from these ran'),
 'the animated welcome holds for longer':('welcome.js','HOLD=3500','HOLD=6000','WAN-01','hold'),
 'the animated welcome is left behind':('welcome.js','s.canvas?.remove();s.back?.remove();','','WAN-01','nothing left behind'),
 'less motion is ignored':('welcome.js',"on()&&!calm.matches&&root.dataset.motion!=='off'",'on()','WAN-02','calm'),
 'the switch does nothing':('welcome.js',"!!window.FitcoFlags?.on('welcomeMotion')",'true','WAN-03','no animated welcome'),
 'quick tab changes pile up':('welcome.js',"if(a.id==='wa-go')a.cancel();","if(a.id==='wa-go')void a;",'WAN-05','one move at a time'),
 'the drawing is not kept for offline':('sw.js','"welcome-gl.js": ','"welcome.css": ','WAN-08','')}
def run(app,test):
    x=subprocess.run([sys.executable,os.path.join(HERE,'run.py'),'--app',app,'--only',test],capture_output=True,text=True,timeout=600);return x.returncode,x.stdout
def lines(out,test):
    m=re.search(r'^(ok|WRONG)\s+\w+ \(expected \w+\) ('+re.escape(test)+r'.*)\n?((?:         .*\n?)*)',out,re.M);return m and (m[1],m[3].strip())
bugs={k:v for k,v in BUGS.items() if A.only.lower() in k.lower()};assert bugs,'no planted bug has that name';bad=0;start=time.time()
for test in dict.fromkeys(v[3] for v in bugs.values()):
    code,out=run(A.app,test);good=code==0 and (lines(out,test) or ' ')[0]=='ok';bad+=not good;print(('clean  ' if good else 'BROKEN ')+'on the unchanged app: '+test+('' if good else '\n'+out[-900:]),flush=True)
for name,(file,old,new,test,words) in bugs.items():
    with tempfile.TemporaryDirectory(prefix='fitco-bug-') as tmp:
        app=os.path.join(tmp,'app');shutil.copytree(A.app,app,ignore=shutil.ignore_patterns('.git','__pycache__'));path=os.path.join(app,file);src=open(path,encoding='utf-8').read()
        if src.count(old)!=1:bad+=1;print(f'OUT OF DATE {name}: its original text is in {file} {src.count(old)} times. Update BUGS.',flush=True);continue
        open(path,'w',encoding='utf-8').write(src.replace(old,new));subprocess.run([sys.executable,'tools/offline.py'],cwd=app,check=True,capture_output=True)   # so it is caught by what it does, not by a stale fingerprint
        code,out=run(app,test);got=lines(out,test);caught=code!=0 and got and got[0]=='WRONG' and words in got[1];bad+=not caught
        print(('caught ' if caught else 'MISSED ')+name+' -> '+(re.sub(r'\s+',' ',got[1])[:170] if got else out[-300:]),flush=True)
print(f'{len(bugs)} planted bugs, {bad} problems, {time.time()-start:.0f} s');sys.exit(bool(bad))

"""Exact lost-reply recovery via actual offline workout, no explicit retry/read.
A peer-only program label change (not in the queued write tabs) distinguishes
full initial read from exact append readback. Baseline and proposal both tested.
"""
from pathlib import Path
exec(Path(__file__).with_name('rel02_boot_drain.py').read_text().split('\ncases=')[0])
class LostAppend(DrainFake):
    def reset(self):
        super().reset();self.append_writes=0;self.append_rows=[];self.lost=False;self.arm_loss=False;self.retry_read=None;self.hold_retry=False
    def handle(self,r):
        req=r.request;u=urlsplit(req.url);path=unquote(u.path)
        if u.netloc=='sheets.googleapis.com' and SID in path:
            if req.method=='POST' and path.endswith("/values/'TFC Log'!A1:append"):
                self.append_writes+=1
                if self.arm_loss and not self.lost:
                    self.append_rows=copy.deepcopy(json.loads(req.post_data)['values']);self.tabs['TFC Log'].extend(self.append_rows);self.lost=True;self.events.append('append committed; reply lost');return r.abort()
            if self.lost and self.hold_retry and req.method=='GET' and path.endswith("/values/'TFC Log'!A:Z"):
                self.hold_retry=False;self.retry_read=r;self.events.append('retry exact log readback held');return
        return super().handle(r)
with sync_playwright() as pw:
    b=launch(pw);f=LostAppend();q=TestPhone(b,f);q.setup('ul');q.log3(100);work_drained(q);work_loaded(q);before=workout_rows(f)
    q.c.set_offline(True);q.log3(110);wait(q,lambda:len(q.js('queue'))>=2,'offline workout queue')
    eq(q.js('queue'),q.js("ls.get('tfc-queue')"));eq(q.js('queue[0].t'),'append');expected=normalized_rows(q.js('sessions.flatMap(sessionRows)'));eq(q.js('sessions.length'),2);probe=q.js('PG.at(-1).ex.at(-1).id');queued=q.c.storage_state();q.c.close()
    # Synthetic independent remote program edit, deliberately not a queued tab.
    row=next(r for r in f.tabs['TFC Program'][1:] if r[4]==probe);prior=row[5];row[5]=prior+' synthetic peer edit';remote_name=row[5];tabs=copy.deepcopy(f.tabs)
    bad=0
    for off in (False,True):
        print('CASE lost-append', 'OFF' if off else 'ON',flush=True);f.tabs=copy.deepcopy(tabs);f.reset();f.flags['workoutReadRetry']=not off;f.hold=True;f.arm_loss=True;f.hold_retry=True
        try:
            q=TestPhone(b,f,storage_state=queued);wait(q,lambda:f.held_meta is not None,'boot entered flush');out(q,'BOOT HELD',f);eq(q.js('lastPull'),0);eq(q.js('readRetryEnabled()'),not off);eq(f.full,0);f.release_meta()
            wait(q,lambda:f.lost and not q.js('flushing'),'lost reply durable');out(q,'LOST APPEND',f);assert q.js('queue[0].appendAttempted&&queue[0].unknownOutcome');eq(q.js('queue'),q.js("ls.get('tfc-queue')"));eq(f.full,0);eq(workout_rows(f),expected)
            wait(q,lambda:f.retry_read is not None,'automatic retry readback',timeout=28);out(q,'RETRY READBACK HELD',f);assert q.js('queue[0].appendAttempted');eq(q.js('queue'),q.js("ls.get('tfc-queue')"));eq(f.append_writes,1);eq(f.full,0)
            f.reply(f.retry_read,{'values':f.get("'TFC Log'!A:Z")});f.retry_read=None;work_drained(q);out(q,'EXACT DRAIN',f);eq(f.append_writes,1);eq(workout_rows(f),expected);eq(normalized_rows(q.js('sessions.flatMap(sessionRows)')),expected);eq(q.js('queue'),[]);eq(q.js("ls.get('tfc-queue')||[]"),[])
            # Original target content produced by the actual local workout must
            # survive; compare entire target row serialization after read.
            targets=normalized_rows(f.tabs['TFC Targets'][1:]);eq(normalized_rows(q.js("rowsFor('tg').slice(1)")),targets)
            if X.mode=='baseline':q.wait(1800);eq(f.full,0);eq(q.js('lastPull'),0);eq(q.js('freshRead'),None);eq(q.js('needPull'),False);eq(q.js('PG.at(-1).ex.at(-1).name'),prior)
            else:work_loaded(q);exact_workouts(q,f,expected,'lost append exact history');eq(f.full,1);eq(q.js('PG.at(-1).ex.at(-1).name'),remote_name);eq(q.js('freshRead'),None);eq(q.js('needPull'),False);q.wait(1000);eq(f.full,1)
            eq(normalized_rows(f.tabs['TFC Targets'][1:]),targets);eq(f.foreign,[]);eq(q.err,[]);out(q,'FINAL',f);print('PASS lost-append', 'OFF' if off else 'ON',flush=True)
        except Exception:bad+=1;traceback.print_exc();print('FAIL lost-append',off,flush=True)
        finally:
            for c in b.contexts:c.close()
    b.close()
print('LOST APPEND',X.mode,2-bad,'passed',bad,'failed',flush=True);sys.exit(bool(bad))

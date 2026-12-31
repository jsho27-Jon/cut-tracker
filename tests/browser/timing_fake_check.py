"""Route-level checks of the actual T2 browser Fake, no browser/network."""
import ast,copy,json,re,urllib.parse as U
from pathlib import Path
from types import SimpleNamespace
from harness import Fake,SID
def eq(a,b,why=''):assert a==b,(why,a,b)
src=ast.parse(Path(__file__).with_name('run.py').read_text())
ns=dict(Fake=Fake,Coach321=Fake,SID=SID,copy=copy,json=json,re=re,U=U,eq=eq)
for n in src.body:
    if isinstance(n,ast.Assign) and any(isinstance(t,ast.Name) and t.id in ('TIME_TAB','TIME_HEAD','TIME_OUT','TIME_CACHE','TIME_FIELDS') for t in n.targets):
        exec(compile(ast.Module(body=[n],type_ignores=[]),'run.py','exec'),ns)
    if isinstance(n,ast.ClassDef) and n.name=='TimingFake':
        exec(compile(ast.Module(body=[n],type_ignores=[]),'run.py','exec'),ns)
F=ns['TimingFake'];TAB=ns['TIME_TAB'];HEAD=ns['TIME_HEAD'];f=F(flags={})
class Route:
    def __init__(self,method,path,body=None,sid=SID):
        self.request=SimpleNamespace(method=method,url='https://sheets.googleapis.com/v4/spreadsheets/'+sid+path,post_data=json.dumps(body or {}))
        self.response=None;self.aborted=False
    def fulfill(self,status=200,body=None,**k):self.response=(status,json.loads(body or '{}'))
    def abort(self):self.aborted=True
def call(method,path,body=None,sid=SID):
    r=Route(method,path,body,sid);f.handle(r);return r
def batch(requests):return call('POST',':batchUpdate',{'requests':requests})
def values(row):return [{'userEnteredValue':{'numberValue' if isinstance(v,(int,float)) else 'stringValue':v}} for v in row]
def create(head=HEAD):
    return [{'addSheet':{'properties':{'sheetId':37,'title':TAB}}},{'updateCells':{'start':{'sheetId':37,'rowIndex':0,'columnIndex':0},'rows':[{'values':values(head)}],'fields':'userEnteredValue'}}]
def append(row,sid=37):
    return [{'appendCells':{'sheetId':sid,'rows':[{'values':values(row)}],'fields':'userEnteredValue'}}]
def refused(fn):
    try:fn()
    except AssertionError:return
    raise AssertionError('malformed fake transport action was accepted')
r=call('GET','?fields=sheets',sid='FOREIGN-SYNTHETIC');eq(r.response[0],403);eq(len(f.foreign),1)
refused(lambda:batch(create(['wrong header'])));eq(f.time_creates,0);assert TAB not in f.tabs
eq(batch(create()).response[0],200);eq(f.tabs[TAB],[HEAD]);eq(f.time_creates,1)
eq(batch(create()).response[0],400);eq(f.time_creates,1)
row=['root','cpb',123,'root',1,'op1','','recorded','2026-01-01T01:00:00.000Z','2026-01-01T01:01:00.000Z',60000]
f.tabs['TFC Log']=[['Session ID']];f.ids['TFC Log']=1
refused(lambda:batch(append(row)));eq(f.time_writes,0)
f.tabs['TFC Log'].append(['root'])
refused(lambda:batch(append(row,1)));eq(f.time_writes,0)
f.hold_after_append=True;eq(batch(append(row)).response[0],200)
r=call('GET','/values/'+U.quote("'"+TAB+"'")+'?valueRenderOption=FORMULA')
eq(r.response,None);assert f.held_time_read;f.release_time_read();eq(r.response[1]['values'],[HEAD,row]);eq(f.time_events[-1],('read',['op1']))
tomb=['root','cpb',123,'root',2,'op2','op1','tombstone','','','']
refused(lambda:batch(append(tomb)));eq(f.time_writes,1)
f.tabs['TFC Log']=[['Session ID']];f.lose_time_reply=True;r=batch(append(tomb));assert r.aborted;eq(f.time_writes,2);eq(f.tabs[TAB][-1],tomb)
r=call('GET','/values/'+U.quote("'"+TAB+"'")+'?valueRenderOption=FORMULA');eq(r.response[1]['values'],[HEAD,row,tomb])
eq(f.time_events[-1],('read',['op1','op2']))
print('TIMING FAKE PASS: foreign Sheet refusal, atomic header/id, log-before-time, held exact readback, tombstone after removal, lost append reply')

"""Isolated FitCo harness: static server + in-memory fake Google Sheets/Drive/push worker. Everything else is blocked."""
import http.server,os,threading,functools,json,re,time,datetime,urllib.parse as U,sys
from zoneinfo import ZoneInfo
from playwright.sync_api import sync_playwright
PORT=int(os.environ.get('FITCO_TEST_PORT','8765'));B=f'http://127.0.0.1:{PORT}/';SID='FAKE-SHEET-ID-FOR-TESTS-ONLY-C';ROOT=None
class H(http.server.SimpleHTTPRequestHandler):
    real=None                              # a folder: serve it byte for byte, because the offline worker checks every file's fingerprint
    def log_message(self,*a):pass
    def do_GET(self):                      # adds a test hook to the copy sent to the browser. Files on disk are not changed
        n=self.path.split('?')[0].lstrip('/')
        if H.real:self.directory=H.real;return super().do_GET()
        if n not in('fitness.html','tracker.html'):return super().do_GET()
        import os;d=open(os.path.join(self.directory,n),encoding='utf-8').read();a="\nwindow.TrackerBridge={" if n=='tracker.html' else "\naddEventListener('pagehide',persistEdits);\n"
        assert d.count(a)==1;d=d.replace(a,"\nwindow.__t=c=>eval(c);"+a).encode();self.send_response(200);self.send_header('Content-Type','text/html; charset=utf-8');self.send_header('Content-Length',str(len(d)));self.end_headers();self.wfile.write(d)
class Srv(http.server.ThreadingHTTPServer): allow_reuse_address=True
def serve(root=ROOT,port=PORT):
    s=Srv(('127.0.0.1',port),functools.partial(H,directory=root));threading.Thread(target=s.serve_forever,daemon=True).start();return s
def col(c):
    n=0
    for x in c:n=n*26+ord(x)-64
    return n-1
def rng(r):
    m=re.match(r"^'?(.*?)'?!(.*)$",r)
    if not m:return r.strip("'"),0,None,0,None
    t,a=m[1],m[2];p=a.split(':');f=re.match(r'([A-Z]*)(\d*)',p[0]);e=re.match(r'([A-Z]*)(\d*)',p[1]) if len(p)>1 else f
    return t,int(f[2] or 1)-1,(int(e[2])-1 if e[2] else None),(col(f[1]) if f[1] else 0),(col(e[1]) if e[1] else None)
class Fake:
    def __init__(s,email='beta.tester@example.com',flags=None,linked=True,revision=1):
        s.email=email;s.tabs={};s.ids={};s.log=[];s.blocked=set();s.fail=None;s.delay=0;s.linked=linked;s.held=[]
        s.flags={'combined':True,'nutrition':True,'weight':True,'photos':True,'workouts':True} if flags is None else flags
    def add(s,t):s.tabs.setdefault(t,[]);s.ids.setdefault(t,len(s.ids)+1);return {'addSheet':{'properties':{'title':t,'sheetId':s.ids[t]}}}
    def get(s,r):
        t,r0,r1,c0,c1=rng(r)
        if t not in s.tabs:return None
        rows=s.tabs[t][r0:(r1+1 if r1 is not None else None)]
        out=[row[c0:(c1+1 if c1 is not None else None)] for row in rows]
        while out and not any(v not in('',None) for v in out[-1]):out.pop()
        return out
    def put(s,r,vals):
        t,r0,_,c0,_=rng(r);g=s.tabs[t]
        for i,row in enumerate(vals):
            while len(g)<=r0+i:g.append([])
            while len(g[r0+i])<c0+len(row):g[r0+i].append('')
            for j,v in enumerate(row):
                if v is not None:g[r0+i][c0+j]=v
    def handle(s,route):
        q=route.request;u=q.url
        if u.startswith((B,'blob:','data:')):return route.continue_()
        p=U.urlsplit(u);qs=U.parse_qs(p.query);path=U.unquote(p.path);cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'}
        ok=lambda o,c=200:route.fulfill(status=c,headers={**cors,'content-type':'application/json'},body=json.dumps(o))
        if q.method=='GET' and path.endswith('/permissions'):return ok({'permissions':[]})
        if q.method=='OPTIONS':return route.fulfill(status=204,headers=cors)
        if p.netloc=='accounts.google.com':
            return route.fulfill(content_type='text/javascript',body="window.google={accounts:{oauth2:{initTokenClient:o=>({requestAccessToken(){setTimeout(()=>o.callback({access_token:'synthetic-'+Math.random().toString(36).slice(2),expires_in:3600}),50)}}),revoke:(t,f)=>f&&f()}}};")
        if p.netloc.startswith('fonts.'):return route.abort()
        s.log.append((q.method,p.netloc+path,time.time()))
        if s.delay:time.sleep(s.delay)
        if s.fail:
            f=s.fail(q,p,path)
            if f=='abort':return route.abort()
            if f=='hang':s.held.append(route);return                 # no answer at all, like one bar of signal
            if f:return ok({'error':'This request could not finish. Try again shortly.'} if 'fitco-push' in p.netloc else {'error':{'message':'synthetic failure'}},f)
        if p.netloc=='www.googleapis.com':
            if path.endswith('/about'):return ok({'user':{'emailAddress':s.email,'displayName':'Beta Tester'}})
            if path.endswith('/files') and q.method=='POST':return ok({'id':SID})
            if path.endswith('/files'):return ok({'files':[{'id':SID,'ownedByMe':True}] if getattr(s,'drive',False) and 'fitcoSetup' in U.unquote_plus(p.query) else []})
            return ok({'id':'perm1'})
        if p.netloc.startswith('fitco-auth.'):                       # the sign-in server, with Google already behind it
            if getattr(s,'auth_down',False):return route.fulfill(status=503,headers=cors,body='not set up')
            if path=='/health':return route.fulfill(status=200,headers=cors,body='ok')
            if path=='/login':return route.fulfill(content_type='text/html',body='<title>Google</title><button onclick="location.replace(%s)">Allow</button>'%json.dumps(qs['return'][0]+'#fitco_code='+'c'*43).replace('"','&quot;'))
            s.hours=getattr(s,'hours',0)+(path in('/exchange','/token'));return ok({'session':'s'*43,'access_token':'synthetic-hour-%d'%s.hours,'expires_in':3600})
        if p.netloc.startswith('fitco-push.'):
            if path=='/me':s.version=json.loads(q.post_data or '{}').get('version')
            if path=='/me':return ok({'ok':True,'email':s.email,'name':'Beta Tester','flags':s.flags,'revision':1,'admin':getattr(s,'admin',False),'linked':s.linked,'sheet':getattr(s,'sheet',''),'profile':None})
            if path.startswith('/admin/'):
                b=json.loads(q.post_data or '{}');s.calls=getattr(s,'calls',[]);s.calls.append((path,{k:v for k,v in b.items() if k!='token'}))
                s.rev=getattr(s,'rev',0)+(path in('/admin/invite','/admin/flag'))
                return ok({'ok':True,'revision':s.rev,'grants':{},'code':'00000000-0000-4000-8000-000000000000','users':[],'logs':[],'invites':[]})
            if path=='/leave':s.left=getattr(s,'left',0)+1;return ok({'ok':True,'more':True,'cursor':'leave-v1-'+'a'*32} if s.left==1 else {'ok':True,'more':False})
            b=json.loads(q.post_data or '{}') if q.method=='POST' else {}
            if path=='/subscribe':                                   # s.can: what a 3.1 reminder server says it can do. None is an older server
                s.subs=getattr(s,'subs',[])+[b];return ok({'ok':True,**({'can':s.can} if getattr(s,'can',None) else {})})
            if path=='/ask':                                         # s.asks: what was sent. s.said: what the server answers
                s.asks=getattr(s,'asks',[])+[json.loads(q.post_data)];a=getattr(s,'said',{'topic':'none'})
                return ok(a) if isinstance(a,dict) else route.fulfill(status=a,headers=cors,content_type='application/json',body=json.dumps({'error':'Daily wording help is used up. The questions you can tap still work.'} if a==429 else {'error':'x'}))
            if path=='/drift':
                if not getattr(s,'can',None):return ok({'ok':False,'error':'Not found.'},404)
                s.drifts=getattr(s,'drifts',[])+[b]
                if b.get('on') is False and b.get('cancelId'):return ok({'ok':True,'cancelId':b['cancelId'],'cancelledThrough':max([b.get('cancelThrough',0)]+[d.get('at',0) for d in s.drifts])})
                return ok({'ok':True,'push':bool(b.get('endpoint')),'said':getattr(s,'said','')})
            return ok({'ok':True})
        if p.netloc=='sheets.googleapis.com':
            rest=path.split('/spreadsheets/')[1];m=re.match(r'[\w-]+(.*)$',rest,re.S);a=m[1];b=json.loads(q.post_data or '{}') if q.method!='GET' else {}
            if a=='' :return ok({'spreadsheetId':SID,'sheets':[{'properties':{'title':t,'sheetId':s.ids[t]}} for t in s.tabs]})
            if a==':batchUpdate':
                rep=[]
                for r in b['requests']:
                    if 'addSheet' in r:rep.append(s.add(r['addSheet']['properties']['title']))
                    elif 'deleteDimension' in r:
                        d=r['deleteDimension']['range'];t=[k for k,v in s.ids.items() if v==d['sheetId']][0];del s.tabs[t][d['startIndex']:d['endIndex']];rep.append({})
                    else:rep.append({})
                return ok({'replies':rep})
            if a=='/values:batchGet':
                v=[(r,s.get(r)) for r in qs['ranges']]
                if any(x is None for _,x in v):return ok({'error':{'message':'Unable to parse range'}},400)
                return ok({'valueRanges':[{'range':r,**({'values':x} if x else {})} for r,x in v]})
            if a=='/values:batchUpdate':
                for d in b['data']:s.put(d['range'],d['values'])
                return ok({})
            if a=='/values:batchClear':
                for r in b['ranges']:
                    t,r0,r1,c0,c1=rng(r);del s.tabs[t][r0:]
                return ok({})
            r=a[len('/values/'):]
            if r.endswith(':append'):
                t=rng(r[:-7])[0];g=s.tabs[t];n=next((i for i,x in enumerate(g) if i and not any(c not in('',None) for c in x)),len(g));g[n:n]=b['values'];return ok({})
            if q.method=='PUT':s.put(r,b['values']);return ok({})
            v=s.get(r);return ok({'error':{'message':'Unable to parse range'}},400) if v is None else ok({'values':v} if v else {})
        if 'openfoodfacts' in p.netloc:
            P=getattr(s,'foods',None) or [{'code':'0012345678905','product_name':'Greek Yogurt Plain','brands':'Chobani','serving_size':'170 g (3/4 cup)','serving_quantity':170,'nutriments':{'proteins_100g':10,'carbohydrates_100g':3.5,'fat_100g':0,'fiber_100g':0,'energy-kcal_100g':54}},{'code':'0012345678906','product_name':'Lager Beer','brands':'Example','serving_size':'355 ml','serving_quantity':355,'nutriments':{'proteins_100g':0.5,'carbohydrates_100g':3.6,'fat_100g':0,'energy-kcal_100g':43}},{'code':'0012345678907','product_name':'Protein Bar','brands':'Example','nutriments':{'proteins_100g':20,'energy-kcal_100g':500}}]
            return ok({'products':P,'status':1,'product':P[0]})
        s.blocked.add(p.scheme+'://'+p.netloc);return route.abort()
# FITCO_TEST_DAY=3 runs everything as if it were three days from now. What the app shows can depend on the weekday.
SHIFT=int(os.environ.get('FITCO_TEST_DAY','0'))
CLOCK='{const D=Date,ms=%d;window.Date=class extends D{constructor(...a){a.length?super(...a):super(D.now()+ms)}static now(){return D.now()+ms}}}'
# A phone that allows notifications, without a real one behind it
PUSH="""{const sub={endpoint:'https://fcm.googleapis.com/fcm/send/synthetic',toJSON(){return {endpoint:this.endpoint,keys:{p256dh:'a'.repeat(87),auth:'b'.repeat(22)}}},unsubscribe:async()=>true};
Object.defineProperty(navigator,'serviceWorker',{value:{ready:Promise.resolve({pushManager:{getSubscription:async()=>sub,subscribe:async()=>sub}}),register:async()=>({}),addEventListener(){}}});
Object.defineProperty(window,'Notification',{value:class{static permission='granted';static requestPermission=async()=>'granted'}});if(location.origin==='%s'&&!localStorage.getItem('ct_push'))localStorage.setItem('ct_push','on')}"""%B[:-1]
def seed(email,sheet=True,ms=0):
    o={'fitco_auth_token':{'t':'synthetic-token','exp':(time.time()+ms/1000+3500)*1000},'fitco_auth_consented':1}
    if sheet:o['fitco-owner-v2']={'email':email,'id':SID}
    js=''.join(f"localStorage.getItem({json.dumps(k)})??localStorage.setItem({json.dumps(k)},{json.dumps(json.dumps(v))});" for k,v in o.items())
    if sheet:js+=f"localStorage.getItem('fitco-sheet-url')??localStorage.setItem('fitco-sheet-url','https://docs.google.com/spreadsheets/d/{SID}/edit');"
    return "if(location.origin==='"+B[:-1]+"'&&!location.search.includes('checks')&&!sessionStorage.seeded){sessionStorage.seeded=1;"+js+"}"
def until(at):
    """How far today's local time '18:30' is from now, in milliseconds."""
    now=datetime.datetime.now(ZoneInfo('America/Chicago'));h,m=map(int,at.split(':'));return int((now.replace(hour=h,minute=m,second=0)-now).total_seconds()*1000)
def context(b,fake,w=412,h=915,sheet=True,auth=True,at=None,push=False,**k):
    k.setdefault('service_workers','block')
    c=b.new_context(viewport={'width':w,'height':h},device_scale_factor=2 if w<900 else 1,is_mobile=w<900,has_touch=w<1100,timezone_id='America/Chicago',**k)
    c.route('**/*',fake.handle)
    ms=SHIFT*86400000+(until(at) if at else 0)
    if ms:c.add_init_script(CLOCK%ms)
    if push:c.add_init_script(PUSH)
    if auth:c.add_init_script(seed(fake.email,sheet,ms))
    return c
def launch(p):
    import os
    exe=os.environ.get('CHROME') or next((x for x in ('/usr/bin/google-chrome','/usr/bin/chromium','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome') if os.path.exists(x)),None)
    # A last lock on the door: no other address can be reached, even by a request that slips past the fake server
    return p.chromium.launch(executable_path=exe,args=['--no-sandbox','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'])

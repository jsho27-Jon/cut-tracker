"""Sets the version and the What's new notes in every file that holds them, then refreshes sw.js.
   python3 tools/bump.py 3.1.0.20270104 "First note" "Second note"
   The last part is the release date in Central time. """
import json,pathlib,re,runpy,sys
new,notes=sys.argv[1],sys.argv[2:]
if not re.fullmatch(r'\d+\.\d+\.\d+\.20\d{6}',new) or not notes:sys.exit(__doc__)
old=re.search(r"APP_VERSION=self\.TFC_VERSION='([^']+)'",pathlib.Path('version.js').read_text())[1]
if old==new:sys.exit('That is already the version.')
quote=lambda s:"'"+json.dumps(s,ensure_ascii=False)[1:-1].replace('\\"','"').replace("'","\\'")+"'"
for name in ('version.js','qa-tests.js','tracker.html','fitness.html'):
    p=pathlib.Path(name);s=p.read_text(encoding='utf-8')
    if name.endswith('.html'):
        s,n=re.subn(r"whatsNew:\{'"+re.escape(old)+r"':\[",lambda m:"whatsNew:{'"+new+"':["+','.join(map(quote,notes))+"],'"+old+"':[",s);assert n==1,name
        s=s.replace("eq(self.TFC_VERSION,'"+old+"')","eq(self.TFC_VERSION,'"+new+"')")
    else:s=s.replace("'"+old+"'","'"+new+"'")
    p.write_text(s,encoding='utf-8');print('updated',name)
sys.argv=sys.argv[:1];runpy.run_path('tools/offline.py')
print(old,'to',new)

"""Recalculates the file fingerprints in sw.js. Run from the cut-tracker folder after changing any app file: python3 tools/offline.py"""
import re,json,hashlib,pathlib
p=pathlib.Path('sw.js');w=p.read_text(encoding='utf-8');sha=lambda b:hashlib.sha256(b).hexdigest()
manifest_parts=[]
for part in ('later','sceneMedia','files'):   # pictures fetched only when picked, then everything the app needs offline
    raw=re.search(r'const '+part+r'=(\{[\s\S]*?\});',w)[1];new=raw
    for name,old in json.loads(raw).items():
        now=sha(pathlib.Path(name).read_bytes())
        if now!=old:new=new.replace(f'"{name}": "{old}"',f'"{name}": "{now}"');print('updated',name)
    w=w.replace(raw,new);manifest_parts.append(new)
w,n=re.subn(r"(self\.APP_VERSION\+'-)[0-9a-f]+'",lambda m:m[1]+sha("".join(manifest_parts).encode())[:12]+"'",w);assert n==1
p.write_text(w,encoding='utf-8')

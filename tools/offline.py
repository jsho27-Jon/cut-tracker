"""Recalculates the file fingerprints in sw.js. Run from the cut-tracker folder after changing any app file: python3 tools/offline.py"""
import re,json,hashlib,pathlib,subprocess
p=pathlib.Path('sw.js');w=p.read_text(encoding='utf-8');sha=lambda b:hashlib.sha256(b).hexdigest()
# Existing R1 media remains readable to an older open page; paths come from
# the registry, never inferred from filename conventions.
legacy_pairs=[['still0.webp','bg0.mp4'],['still1.webp','bg1.mp4'],['still2.webp','bg2.mp4'],['still3.webp','bg3.mp4'],['scene-r1-aurora.webp'],['scene-r1-glacier.webp'],['scene-r1-midnight.webp'],['scene-r1-rain.webp'],['scene-r1-sky.webp'],
    ['still-chalk-3d.webp','bg-chalk-3d.mp4'],['still-redwoods-3d.webp','bg-redwoods-3d.mp4'],['still-peaks.webp','bg-peaks.mp4'],['still-storm.webp','bg-storm.mp4']]   # replaced or retired January 2027
registry=json.loads(subprocess.check_output(['node','-e',"const vm=require('vm'),fs=require('fs'),window={};vm.runInNewContext(fs.readFileSync('scene-list.js','utf8'),{window});console.log(JSON.stringify(window.FitSceneList.scenes))"],text=True))
pairs=legacy_pairs[:]
for row in registry.values():
    group=[x for x in (row['still'],row['loop']) if x]
    if group and group not in pairs:pairs.append(group)
groups={f:g[0] for g in pairs for f in g}
assert len(groups)==sum(map(len,pairs))
media={f:sha(pathlib.Path(f).read_bytes()) for f in groups}
w=re.sub(r'const sceneMedia=(\{[\s\S]*?\});','const sceneMedia='+json.dumps(media,indent=2)+';',w,count=1)
w=re.sub(r'const sceneGroups=(\{[\s\S]*?\});','const sceneGroups='+json.dumps(groups,indent=2)+';',w,count=1)
manifest_parts=[]
for part in ('later','sceneMedia','files'):   # pictures fetched only when picked, then everything the app needs offline
    raw=re.search(r'const '+part+r'=(\{[\s\S]*?\});',w)[1];new=raw
    for name,old in json.loads(raw).items():
        now=sha(pathlib.Path(name).read_bytes())
        if now!=old:new=new.replace(f'"{name}": "{old}"',f'"{name}": "{now}"');print('updated',name)
    w=w.replace(raw,new);manifest_parts.append(new)
w,n=re.subn(r"(self\.APP_VERSION\+'-)[0-9a-f]+'",lambda m:m[1]+sha("".join(manifest_parts).encode())[:12]+"'",w);assert n==1
p.write_text(w,encoding='utf-8')

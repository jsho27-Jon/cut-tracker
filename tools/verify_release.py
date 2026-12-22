#!/usr/bin/env python3
"""Read-only FitCo GitHub Pages verification. Never deploys or changes data."""
from __future__ import annotations
import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
from html.parser import HTMLParser
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
import time
from urllib.parse import quote, urlencode
from urllib.request import build_opener, HTTPRedirectHandler, Request

REPOS = {"cut-tracker", "tfc-app"}
ASSET_SUFFIXES = {".html", ".js", ".css", ".png", ".jpg", ".jpeg", ".svg", ".webp", ".mp4", ".webmanifest", ".ico", ".json"}
ROOT = Path.cwd()

def run(*args):
    return subprocess.check_output(args, text=True, cwd=ROOT).strip()

def digest(data):
    return hashlib.sha256(data).hexdigest()

def require(condition, message):
    if not condition:
        raise RuntimeError(message)

def sha(value):
    require(re.fullmatch(r"[0-9a-f]{40}", value), "Missing/invalid 40-digit release commit")
    return value

def tracked_assets():
    paths = [Path(p) for p in run("git", "ls-files", "-z").split("\0") if p]
    # The current Apps publish at the root. Ignore tests/tools, source for other services.
    assets = {p.as_posix() for p in paths if len(p.parts)==1 and p.suffix.lower() in ASSET_SUFFIXES}
    required = {"index.html", "fitness.html", "version.js", "sw.js", "manifest.webmanifest"}
    if ROOT.name=="cut-tracker" or os.environ.get("GITHUB_REPOSITORY","").endswith("/cut-tracker"):
        required.add("tracker.html")
    require(required <= assets, "Missing tracked app files: "+str(sorted(required-assets)))
    return sorted(assets)

class Scripts(HTMLParser):
    def __init__(self):
        super().__init__()
        self.inline = []
        self.references = []
        self.script = None
        self.parts = []
    def handle_starttag(self, tag, pairs):
        attrs = dict(pairs)
        if tag == "script":
            typ = (attrs.get("type") or "").lower()
            if "src" in attrs:
                self.references.append(attrs["src"])
            elif typ in ("", "module", "text/javascript", "application/javascript"):
                self.script = typ
                self.parts = []
        if tag == "link" and attrs.get("href") and attrs.get("rel") in ("stylesheet","icon","manifest","apple-touch-icon","preload"):
            self.references.append(attrs["href"])
    def handle_data(self, data):
        if self.script is not None:
            self.parts.append(data)
    def handle_endtag(self, tag):
        if tag == "script" and self.script is not None:
            self.inline.append((self.script, "".join(self.parts)))
            self.script = None

def local_checks():
    assets = tracked_assets()
    sw = (ROOT/"sw.js").read_text()
    match = re.search(r"\bconst files\s*=\s*(\{[\s\S]*?\})\s*;", sw)
    require(match is not None, "Missing offline service-worker asset manifest")
    manifest = json.loads(match.group(1))
    require(isinstance(manifest,dict) and manifest, "Empty service-worker asset manifest")
    for name, expected in manifest.items():
        path = Path(name)
        require(not path.is_absolute() and ".." not in path.parts and path.is_file(), f"Unsafe/missing manifest asset {name}")
        require(re.fullmatch(r"[0-9a-f]{64}", expected), f"Invalid offline hash {name}")
        require(digest(path.read_bytes()) == expected, f"Stale offline hash: {name}")
    require({"index.html","fitness.html","version.js"} <= manifest.keys(),"Offline manifest lacks core assets")
    # Nested manifest assets, if added later, also need verified production bytes.
    assets = sorted(set(assets) | set(manifest))
    for name in assets:
        if name.endswith(".js"):
            subprocess.run(["node","--check",name], check=True, cwd=ROOT)
        elif name.endswith(".html"):
            parser = Scripts()
            parser.feed((ROOT/name).read_text())
            for ref in parser.references:
                if ref.startswith(("https://","http://","data:","//","#")):
                    continue
                rel = ref.split("?",1)[0].split("#",1)[0]
                if rel and not rel.startswith("/"):
                    require((ROOT/Path(name).parent/rel).is_file(), f"Missing HTML asset: {name}: {rel}")
            for typ, code in parser.inline:
                with tempfile.NamedTemporaryFile(mode="w",suffix=".mjs" if typ=="module" else ".js") as file:
                    file.write(code); file.flush()
                    subprocess.run(["node","--check",file.name], check=True, cwd=ROOT)
    app_manifest = json.loads((ROOT/"manifest.webmanifest").read_text())
    for icon in app_manifest.get("icons", []):
        name=icon["src"].split("?",1)[0]
        require((ROOT/name).is_file(), f"Missing PWA icon {name}")
    tests = sorted({p for p in ROOT.glob("tests/**/*.test.*")} | {p for p in ROOT.glob("test/**/*.test.*")})
    tests = [str(p.relative_to(ROOT)) for p in tests if p.suffix in {".js",".mjs",".cjs"}]
    if tests:
        subprocess.run(["node","--test",*tests], check=True, cwd=ROOT)
    print(f"LOCAL PASS: {len(assets)} published assets, {len(manifest)} offline hashes, JS syntax, HTML asset refs, PWA icons, {len(tests)} standalone node test files.", flush=True)
    return {name:digest((ROOT/name).read_bytes()) for name in assets}

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        raise RuntimeError("Unexpected redirect (fail closed)")

opener = build_opener(NoRedirect())

def get(url, token=None):
    headers={"User-Agent":"FitCo-Release-Verification","Cache-Control":"no-cache","Pragma":"no-cache","Accept-Encoding":"identity"}
    if token:
        require(url.startswith("https://api.github.com/"),"Refusing to disclose token to non-GitHub API")
        headers.update({"Authorization":"Bearer "+token,"Accept":"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28"})
    with opener.open(Request(url, headers=headers), timeout=20) as response:
        require(response.status==200,f"Expected HTTP 200 from {url}, got {response.status}")
        return response.read()

def git_main_ref(repository):
    """Read the authoritative exact GitHub main ref without publishing or credentials."""
    owner, sep, repo = repository.partition("/")
    require(sep and owner.lower()=="jsho27-jon" and repo in REPOS,"Unexpected Git reference repository")
    remote=f"https://github.com/{owner}/{repo}.git"
    git_env={k:v for k,v in os.environ.items() if k not in {"GH_TOKEN","GITHUB_TOKEN"}}
    git_env["GIT_TERMINAL_PROMPT"]="0"
    output=subprocess.check_output(
        ["git","ls-remote","--exit-code","--refs",remote,"refs/heads/main"],
        text=True,timeout=40,cwd=ROOT,env=git_env)
    parts=output.strip().split()
    require(len(parts)==2 and parts[1]=="refs/heads/main","Ambiguous/missing authoritative Git main ref")
    return sha(parts[0])

def reconcile_main_ref(api, git_head, expected):
    """REST may report a stale ref. Never accept a differing/unproven Git ref."""
    rest=sha(api("/git/ref/heads/main")["object"]["sha"])
    actual=sha(git_head())
    require(actual==expected,f"Main moved to {actual}; cannot verify this release as current: {expected}")
    if rest!=actual:
        print(f"REST main ref {rest} disagrees; authoritative Git main {actual} matches intended SHA",flush=True)
    else:
        print(f"GitHub main verified (REST and Git): {actual}",flush=True)
    return actual

def verify_deployment(api, git_head, expected, site, wait_seconds=600, clock=time.monotonic, sleep=time.sleep):
    """Poll the deployments API for exact SHA + successful github-pages status."""
    deadline=clock()+wait_seconds
    query=urlencode({"environment":"github-pages","sha":expected,"per_page":10})
    while True:
        reconcile_main_ref(api,git_head,expected)
        records=api("/deployments?"+query)
        exact=[r for r in records if r.get("sha")==expected and r.get("ref")=="main" and r.get("environment")=="github-pages"]
        if exact:
            deployment=exact[0]
            statuses=api(f"/deployments/{int(deployment['id'])}/statuses?per_page=1")
            if statuses:
                latest=statuses[0]
                state=latest.get("state")
                print(f"PAGES deployment {deployment['id']} status {state}, exact commit {expected}",flush=True)
                if state=="success":
                    require(latest.get("environment_url","").rstrip("/") == site.rstrip("/"),"Successful deployment does not identify expected Pages site")
                    return deployment["id"]
                require(state not in {"error","failure","inactive"},f"Pages deployment terminal status: {state}")
        require(clock()<deadline,"Timed out waiting for successful exact-SHA Pages deployment")
        sleep(min(15,max(0,deadline-clock())))

def require_asset_bytes(data, target):
    actual=digest(data)
    require(actual==target,f"unexpected bytes: expected {target}, got {actual}")

def live_checks(expected, assets, before, wait_seconds=600):
    repo = os.environ["GITHUB_REPOSITORY"].split("/")
    require(len(repo)==2 and repo[0].lower()=="jsho27-jon" and repo[1] in REPOS,"Unexpected repository")
    base=f"https://api.github.com/repos/{repo[0]}/{repo[1]}"
    site=f"https://jsho27-jon.github.io/{repo[1]}/"
    token=os.environ.get("GH_TOKEN")
    api=lambda suffix:json.loads(get(base+suffix,token))
    git_head=lambda:git_main_ref("/".join(repo))
    deployment=verify_deployment(api,git_head,expected,site,wait_seconds)
    version=(ROOT/"version.js").read_text().strip()
    expected_paths=dict(assets)
    expected_paths[""]=assets["index.html"] # actual app URL as well as direct index
    errors={}
    def compare(item):
        name, target=item
        require_asset_bytes(get(site+quote(name,safe="/")+"?release="+expected),target)
        return name
    # A success status can precede cache refresh. Retry only the mismatches.
    pending=list(expected_paths.items())
    for attempt in range(3):
        errors={}
        with ThreadPoolExecutor(max_workers=8) as workers:
            futures={workers.submit(compare,i):i for i in pending}
            for future,item in futures.items():
                try:
                    print(f"ASSET PASS {future.result() or '/'} {item[1]}",flush=True)
                except Exception as exc:
                    errors[item[0]]=str(exc)
        if not errors:break
        pending=[(n,expected_paths[n]) for n in errors]
        if attempt<2:
            print(f"Retrying {len(errors)} assets while Pages/CDN settles",flush=True)
            time.sleep(15)
    require(not errors, "Live byte mismatch or unavailable assets: "+json.dumps(errors,sort_keys=True))
    # Reconfirm exact main and successful deployment after all assets, including an
    # authoritative Git ref read after deployment status to guard against cached REST.
    confirmed=verify_deployment(api,git_head,expected,site,0)
    require(confirmed==deployment,"Deployment changed during verification")
    reconcile_main_ref(api,git_head,expected)
    print(f"LIVE VERIFIED: {repo[1]} {version} commit={expected} Pages deployment={deployment} rollback reference={before} ({len(expected_paths)} URLs matched exact SHA-256)",flush=True)

def main():
    p=argparse.ArgumentParser()
    p.add_argument("mode",choices=("local","live"))
    p.add_argument("--wait-seconds",type=int,default=600)
    a=p.parse_args()
    expected=sha(os.environ.get("GITHUB_SHA") or run("git","rev-parse","HEAD"))
    require(run("git","rev-parse","HEAD")==expected,"Checkout mismatch")
    assets=local_checks()
    if a.mode=="live":
        before=os.environ.get("PREVIOUS_SHA","")
        require(before!="0"*40,"No predecessor to use as rollback reference")
        before=sha(before)
        live_checks(expected,assets,before,a.wait_seconds)
if __name__=="__main__":
    main()

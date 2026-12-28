"""Synthetic loopback proof: no fake route interceptor, real test service worker."""
import http.server, json, os, subprocess, threading
from playwright.sync_api import sync_playwright
from harness import launch

# Do not probe an off-host address if the namespace has not been established.
assert os.environ.get('FITCO_EXPECT_LOOPBACK') == '1', 'no loopback wrapper'
links = subprocess.check_output(['ip', '-o', 'link', 'show'], text=True).splitlines()
assert len(links) == 1 and ': lo:' in links[0], 'unexpected network interface'
for family, addr in [('-4', '192.0.2.1'), ('-6', '2001:db8::1')]:
    p = subprocess.run(['ip', family, 'route', 'get', addr], capture_output=True)
    assert p.returncode != 0, 'off-host route exists; refusing probe'

CHECK = """async () => {
  const yes = (await fetch('/ok', {cache:'no-store'})).ok;
  let blocked = false, reason = '';
  try { await fetch('http://192.0.2.1:8765/never', {mode:'no-cors',cache:'no-store',signal:AbortSignal.timeout(2000)}); }
  catch(e) { reason=e.name; blocked=e.name==='TypeError'; }
  return {yes,blocked,reason};
}"""
WORKER = "self.addEventListener('message',e=>e.waitUntil(("+CHECK+")().then(r=>e.ports[0].postMessage(r))));"

class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self, *_): pass
    def do_GET(self):
        if self.path == '/sw.js': code, typ, body = 200, 'application/javascript', WORKER
        elif self.path in ('/', '/ok'): code, typ, body = 200, 'text/html', 'synthetic loopback'
        else: code, typ, body = 404, 'text/plain', 'missing'
        self.send_response(code); self.send_header('Content-Type', typ)
        self.send_header('Cache-Control', 'no-store'); self.end_headers()
        self.wfile.write(body.encode())

with http.server.ThreadingHTTPServer(('127.0.0.1', 0), Handler) as server:
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as pw:
            b = launch(pw)
            try:
                c = b.new_context(service_workers='allow')
                pg = c.new_page(); pg.goto(f'http://127.0.0.1:{server.server_port}/')
                page = pg.evaluate(CHECK)
                pg.evaluate("navigator.serviceWorker.register('/sw.js').then(()=>true)")
                pg.wait_for_function("navigator.serviceWorker.getRegistration().then(r=>!!r?.active)", timeout=10000)
                worker = pg.evaluate("""async () => {
                  const r=await navigator.serviceWorker.ready;
                  return await new Promise((ok,bad)=>{
                    const ch=new MessageChannel(); const t=setTimeout(()=>bad(Error('worker probe unanswered')),5000);
                    ch.port1.onmessage=e=>{clearTimeout(t);ok(e.data)};
                    r.active.postMessage('probe',[ch.port2]);
                  });
                }""")
                print('NETWORK page='+json.dumps(page)+' worker='+json.dumps(worker), flush=True)
                for name, result in [('page',page),('worker',worker)]:
                    assert result == {'yes':True,'blocked':True,'reason':'TypeError'}, f'{name} loopback proof failed: {result}'
                c.close()
            finally: b.close()
    finally: server.shutdown()
print('ok    NETWORK page and service worker: local success, off-host refused', flush=True)

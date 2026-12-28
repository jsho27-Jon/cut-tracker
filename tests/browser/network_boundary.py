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
                pg = c.new_page()
                native=pg.evaluate('navigator.onLine')
                print('NETWORK native navigator.onLine='+str(native),flush=True)
                c.set_offline(True)
                offline=pg.evaluate('navigator.onLine')
                print('NETWORK simulated offline='+str(offline),flush=True)
                assert offline is False,'browser did not enter simulated offline state'
                c.set_offline(False)
                online=pg.evaluate('navigator.onLine')
                print('NETWORK simulated online='+str(online),flush=True)
                assert online is True,'browser did not enter simulated online state'

                pg.goto(f'http://127.0.0.1:{server.server_port}/')
                assert pg.evaluate('navigator.onLine') is True,'online state lost on navigation'
                assert pg.evaluate("fetch('/ok',{cache:'no-store'}).then(r=>r.ok)") is True,'online loopback positive failed'
                c.set_offline(True)
                lost=pg.evaluate('navigator.onLine')
                blocked=pg.evaluate("fetch('/ok',{cache:'no-store',signal:AbortSignal.timeout(2000)}).then(()=>false,e=>e.name==='TypeError')")
                print('NETWORK deliberate offline='+str(lost)+' local fetch rejected='+str(blocked),flush=True)
                assert lost is False and blocked is True,'offline emulation did not block local fetch'
                c.set_offline(False)
                restored=pg.evaluate('navigator.onLine')
                local=pg.evaluate("fetch('/ok',{cache:'no-store'}).then(r=>r.ok)")
                print('NETWORK restored online='+str(restored)+' local fetch succeeded='+str(local),flush=True)
                assert restored is True and local is True,'online emulation did not restore local fetch'
                # Now repeat the original independent page/service-worker egress checks
                # while the simulated phone is logically online. The kernel remains lo-only.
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

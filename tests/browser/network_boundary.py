"""Synthetic loopback proof: no fake route interceptor, real test service worker."""
import http.server, json, os, subprocess, threading, ipaddress
from playwright.sync_api import sync_playwright
from harness import launch

# Do not probe an off-host address if the namespace has not been established.
assert os.environ.get('FITCO_EXPECT_LOOPBACK') == '1', 'no loopback wrapper'
net=os.readlink("/proc/self/ns/net")
assert net==os.environ.get("FITCO_NETNS") and net!=os.environ.get("FITCO_HOST_NETNS") and os.environ.get("FITCO_HOST_NETNS"),"wrong network namespace"
print("NETWORK independent namespace="+net,flush=True)

def network_json(*args):
    return json.loads(subprocess.check_output(["ip","-j",*args],text=True))

def verify_isolated_topology():
    links=network_json("-d","link","show")
    by={x["ifname"]:x for x in links}
    assert len(links)==2 and set(by)=={"lo","fitco-signal"},"unexpected network interface"
    assert "LOOPBACK" in by["lo"]["flags"] and "UP" in by["lo"]["flags"],"loopback not up"
    dummy=by["fitco-signal"]
    assert dummy.get("linkinfo",{}).get("info_kind")=="dummy","signal link is not a disconnected dummy"
    assert {"UP","LOWER_UP"}<=set(dummy["flags"]),"dummy signal link not up"
    assert not any(k in dummy for k in ("master","master_index","link","link_index","link_netnsid")),"dummy has a peer or master"
    address=network_json("addr","show","dev","fitco-signal")
    assert len(address)==1,"wrong dummy address entry count"
    got=[(a["family"],a["local"],a["prefixlen"]) for a in address[0]["addr_info"]]
    assert got==[("inet","198.51.100.254",32)],"dummy must have only the documentation host address (no IPv6)"
    with open("/proc/sys/net/ipv6/conf/fitco-signal/disable_ipv6",encoding="ascii") as setting:
        assert setting.read().strip()=="1","IPv6 on the dummy is not disabled"
    signal=ipaddress.ip_network("198.51.100.254/32")
    local4=ipaddress.ip_network("127.0.0.0/8")
    local6=ipaddress.ip_network("::1/128")
    multicast6=ipaddress.ip_network("ff00::/8")
    for family,probe in (("-4","192.0.2.1"),("-6","2001:db8::1")):
        # Inspect every routing table, not just the default table. Only host-local
        # delivery on lo or the dummy address is permitted; no connected network.
        routes=network_json(family,"route","show","table","all")
        found_signal=0
        for route in routes:
            assert route.get("table") in ("local",255),"nonlocal routing table contains a route"
            assert not any(k in route for k in ("gateway","via","multipath","nhid")),"route has next hop"
            net=ipaddress.ip_network(route["dst"],strict=False)
            dev=route.get("dev")
            kind=route.get("type")
            if family=="-4":
                if dev=="fitco-signal":
                    assert kind=="local" and net==signal,"dummy has a connected/nonlocal route"
                    found_signal+=1
                else:
                    assert dev=="lo" and kind in ("local","broadcast") and net.subnet_of(local4),"unexpected IPv4 route"
            else:
                assert dev=="lo" and ((kind=="local" and net.subnet_of(local6)) or (kind=="multicast" and net.subnet_of(multicast6))),"unexpected IPv6 route"
        if family=="-4":
            assert found_signal==1,"missing exact local-only dummy host route"
        result=subprocess.run(["ip",family,"route","get",probe],capture_output=True)
        assert result.returncode!=0,"off-host route exists; refusing probe"
    print("ISOLATION: lo + disconnected dummy; exact /32 local only; no IPv6 or off-host route",flush=True)
verify_isolated_topology()

CHECK = """async () => {
  const yes = (await fetch('/ok', {cache:'no-store'})).ok;
  let blocked = false, reason = '';
  try { await fetch('http://192.0.2.1:8765/never', {mode:'no-cors',cache:'no-store',signal:AbortSignal.timeout(2000)}); }
  catch(e) { reason=e.name; blocked=e.name==='TypeError'; }
  let blocked6 = false, reason6 = '';
  try { await fetch('http://[2001:db8::1]:8765/never', {mode:'no-cors',cache:'no-store',signal:AbortSignal.timeout(2000)}); }
  catch(e) { reason6=e.name; blocked6=e.name==='TypeError'; }
  return {yes,blocked,reason,blocked6,reason6};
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
                assert native is True,'disconnected dummy did not establish native browser online state'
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
                # while the simulated phone is logically online. The kernel permits local delivery only, with no external path.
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
                    assert result == {'yes':True,'blocked':True,'reason':'TypeError','blocked6':True,'reason6':'TypeError'}, f'{name} loopback proof failed: {result}'
                c.close()
            finally: b.close()
    finally: server.shutdown()
print('ok    NETWORK page and service worker: local success, off-host refused', flush=True)

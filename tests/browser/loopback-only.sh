#!/usr/bin/env bash
set -euo pipefail
# Fail closed if the existing Linux runner cannot create this boundary.
test "$#" -gt 0
for bin in sudo unshare ip setpriv readlink python3; do
  command -v "$bin" >/dev/null || { echo "Loopback-only setup blocked: missing $bin" >&2; exit 1; }
done
host_net=$(readlink /proc/self/ns/net)
uid=$(id -u); gid=$(id -g)
sudo -n unshare --net -- /bin/bash -euc '
  host_net=$1; uid=$2; gid=$3; home=$4; tmp=$5; shift 5
  net=$(readlink /proc/self/ns/net)
  test "$net" != "$host_net"
  test "$(ip -o link show | cut -d: -f2 | xargs)" = lo
  ip link set lo up
  # Chromium needs a non-loopback link to reproduce a synthetic online phone.
  # This dummy is created ONLY in this disposable namespace. It has no peer,
  # bridge, tunnel, prefix route or external interface; the kernel discards packets.
  ip link add fitco-signal type dummy
  # The per-interface setting belongs to this newly created dummy in this
  # new network namespace only (not the host or any other interface). Linux
  # otherwise creates an IPv6 multicast route even without a link-local address.
  printf "1\n" > /proc/sys/net/ipv6/conf/fitco-signal/disable_ipv6
  test "$(cat /proc/sys/net/ipv6/conf/fitco-signal/disable_ipv6)" = 1
  ip link set dev fitco-signal addrgenmode none
  ip -4 addr add 198.51.100.254/32 dev fitco-signal noprefixroute
  ip link set dev fitco-signal up
  test -z "$(ip -4 route show default)"
  test -z "$(ip -6 route show default)"
  python3 -I - <<PY
import json, subprocess, ipaddress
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
PY
  printf "Local-only: namespace=%s; host=%s; disconnected dummy; no IPv4/IPv6 off-host route\n" "$net" "$host_net"
  exec setpriv --reuid="$uid" --regid="$gid" --init-groups --no-new-privs -- \
    env -i HOME="$home" PATH=/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin TMPDIR="$tmp" \
    PYTHONDONTWRITEBYTECODE=1 FITCO_EXPECT_LOOPBACK=1 FITCO_NETNS="$net" FITCO_HOST_NETNS="$host_net" "$@"
' fitco-net "$host_net" "$uid" "$gid" "$HOME" "${RUNNER_TEMP:-/tmp}" "$@"

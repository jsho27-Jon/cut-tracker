#!/usr/bin/env bash
set -euo pipefail
# Fail closed if the existing Linux runner cannot create this boundary.
test "$#" -gt 0
for bin in sudo unshare ip setpriv readlink; do
  command -v "$bin" >/dev/null || { echo "Loopback-only setup blocked: missing $bin" >&2; exit 1; }
done
host_net=$(readlink /proc/self/ns/net)
uid=$(id -u); gid=$(id -g)
sudo -n unshare --net -- /bin/bash -euc '
  host_net=$1; uid=$2; gid=$3; home=$4; tmp=$5; shift 5
  test "$(readlink /proc/self/ns/net)" != "$host_net"
  ip link set lo up
  test "$(ip -o link show | cut -d: -f2 | xargs)" = lo
  test -z "$(ip -4 route show default)"
  test -z "$(ip -6 route show default)"
  # A documentation-only direct IP must have no route before any probe can attempt it.
  if ip -4 route get 192.0.2.1 >/dev/null 2>&1; then echo "Unexpected off-host route" >&2; exit 1; fi
  if ip -6 route get 2001:db8::1 >/dev/null 2>&1; then echo "Unexpected IPv6 off-host route" >&2; exit 1; fi
  printf "Loopback-only: namespace=%s; interfaces=lo; no IPv4/IPv6 off-host route\n" "$(readlink /proc/self/ns/net)"
  exec setpriv --reuid="$uid" --regid="$gid" --init-groups --no-new-privs -- \
    env -i HOME="$home" PATH=/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin TMPDIR="$tmp" \
    PYTHONDONTWRITEBYTECODE=1 FITCO_EXPECT_LOOPBACK=1 "$@"
' fitco-net "$host_net" "$uid" "$gid" "$HOME" "${RUNNER_TEMP:-/tmp}" "$@"

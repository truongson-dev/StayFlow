#!/usr/bin/env bash
# tunnel.sh — chay tren MAY DEPLOY (service khi runner deploy, may dev khi thu
# tay), KHONG phai may test.
#
# Vi sao can: may test chi bind 127.0.0.1, va chi may dev + service SSH duoc
# sang test; cac may khac trong Tailnet thi khong. May deploy mo cung so cong
# roi hut ve 127.0.0.1 ben test.
#
#   STAYFLOW_TUNNEL_SERVE=1 (mac dinh): tunnel bind 127.0.0.1, `tailscale serve`
#     mo https://<may>.<tailnet>.ts.net:<cong> CHI trong Tailnet (khong Funnel).
#     HTTPS la bat buoc de PWA mo camera quet QR. STAYFLOW_STAGING_PUBLIC_HOST
#     tren may test = ten *.ts.net cua may nay.
#   STAYFLOW_TUNNEL_SERVE=0: tunnel bind thang IP Tailnet, chi HTTP (camera khong chay).
#
#   ./tunnel.sh              # chay lien tuc, dung cho systemd
#   ./tunnel.sh --once       # in ra se mo nhung cong nao roi thoat
#
# Mot ket noi SSH chinh (ControlMaster); cong duoc them/bot tren ket noi do
# bang `-O forward/-O cancel`, nen moi truong moi len hay bi xoa KHONG lam dut
# cac moi truong khac. Key tunnel tren may test bi ep lenh: chi in duoc file
# danh sach cong va chi forward duoc vao 127.0.0.1. Key thuong (may dev) thi
# chay lenh doc file gui kem; key bi ep lenh thi sshd bo qua lenh gui kem.
set -euo pipefail

REMOTE="${STAYFLOW_TUNNEL_REMOTE:-}"
KEY="${STAYFLOW_TUNNEL_KEY:-/root/.ssh/stayflow-staging-tunnel}"
CONTROL="${STAYFLOW_TUNNEL_CONTROL:-${RUNTIME_DIRECTORY:-/run/stayflow-staging-tunnel}/control}"
POLL="${STAYFLOW_TUNNEL_POLL:-30}"
PORTS_PATH="${STAYFLOW_TUNNEL_PORTS_PATH:-staging/stayflow-staging/ports}"
SERVE="${STAYFLOW_TUNNEL_SERVE:-1}"
TAILSCALE="${STAYFLOW_TUNNEL_TAILSCALE:-tailscale}"

# STAGING KHONG BAO GIO DUOC RA INTERNET, chi trong mang Tailscale.
# Service co IP public tren eth0, nen bind 0.0.0.0 la mo staging ra ca the gioi.
# Khong co gia tri mac dinh: bat nguoi chay phai noi ro minh mo o dau.
BIND="${STAYFLOW_TUNNEL_BIND:-}"
[ -n "$BIND" ] || { echo "Thiếu STAYFLOW_TUNNEL_BIND — đặt bằng IP Tailscale của máy này." >&2; exit 1; }
case "$BIND" in
  0.0.0.0|'*'|'::'|'[::]')
    echo "Từ chối bind $BIND: staging chỉ được chạy trong mạng Tailscale." >&2
    exit 1 ;;
esac
[ -n "$REMOTE" ] || { echo "Thiếu STAYFLOW_TUNNEL_REMOTE (vd viet.hq@100.101.206.97)." >&2; exit 1; }
case "$SERVE" in
  1) [ "$BIND" = 127.0.0.1 ] || { echo "STAYFLOW_TUNNEL_SERVE=1 cần STAYFLOW_TUNNEL_BIND=127.0.0.1: tailscale serve giữ cổng trên Tailnet." >&2; exit 1; } ;;
  0) ;;
  *) echo "STAYFLOW_TUNNEL_SERVE phải là 0 hoặc 1" >&2; exit 1 ;;
esac
[[ "$POLL" =~ ^[1-9][0-9]*$ ]] || { echo "STAYFLOW_TUNNEL_POLL phải là số giây" >&2; exit 1; }
[[ "$PORTS_PATH" =~ ^[a-zA-Z0-9/._-]+$ ]] || { echo "STAYFLOW_TUNNEL_PORTS_PATH không hợp lệ" >&2; exit 1; }

# ServerAlive*: relay Tailscale hay dut im lang, khong co cai nay thi ssh treo
# ma khong ai biet.
SSH=(ssh -F /dev/null -i "$KEY" -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes
     -o ConnectTimeout=10 -o ServerAliveInterval=20 -o ServerAliveCountMax=3 -S "$CONTROL")

# Chi nhan dong la so cong (HTTPS) hoac so cong + /tcp (TCP tho, vd media LiveKit).
list_ports() {
  local out
  out=$("${SSH[@]}" "$REMOTE" "cat $PORTS_PATH" < /dev/null 2>/dev/null) || return 1
  grep -E '^[1-9][0-9]{0,4}(/tcp)?$' <<< "$out" | sort -u || true
}

if [ "${1:-}" = --once ]; then
  ports=$(list_ports) || { echo "Không đọc được danh sách cổng từ $REMOTE" >&2; exit 1; }
  echo "Sẽ mở trên máy này:"
  for p in $ports; do echo "  $BIND:${p%/tcp}  ->  $REMOTE:127.0.0.1:$p"; done
  exit 0
fi

# tailscale serve: HTTPS trong Tailnet -> http://127.0.0.1:<cong>; cong /tcp thi chuyen
# TCP tho -> tcp://127.0.0.1:<cong>. `--bg` luu cau hinh trong tailscaled, nen phai tu
# go cong cu khi moi truong bi xoa.
serve_on() {
  [ "$SERVE" = 0 ] && return 0
  case "$1" in
    */tcp) "$TAILSCALE" serve --bg --yes --tcp="${1%/tcp}" "tcp://127.0.0.1:${1%/tcp}" >/dev/null ;;
    *) "$TAILSCALE" serve --bg --yes --https="$1" "http://127.0.0.1:$1" >/dev/null ;;
  esac
}
serve_off() {
  [ "$SERVE" = 0 ] && return 0
  case "$1" in
    */tcp) "$TAILSCALE" serve --yes --tcp="${1%/tcp}" off >/dev/null 2>&1 || true ;;
    *) "$TAILSCALE" serve --yes --https="$1" off >/dev/null 2>&1 || true ;;
  esac
}
# Cong dang serve ma tro vao 127.0.0.1 cung so cong: do chinh script nay mo.
served_ports() {
  [ "$SERVE" = 1 ] || return 0
  "$TAILSCALE" serve status --json 2>/dev/null | python3 -c '
import json, sys
try:
    data = json.load(sys.stdin)
except ValueError:
    sys.exit(0)
for hostport, web in (data.get("Web") or {}).items():
    port = hostport.rsplit(":", 1)[-1]
    target = ((web.get("Handlers") or {}).get("/") or {}).get("Proxy", "")
    if target == "http://127.0.0.1:" + port:
        print(port)
for port, tcp in (data.get("TCP") or {}).items():
    if (tcp or {}).get("TCPForward") == "127.0.0.1:" + port:
        print(port + "/tcp")
' | sort -u || true
}

mkdir -p "$(dirname "$CONTROL")"
master_alive() { "${SSH[@]}" -O check "$REMOTE" 2>/dev/null; }
trap '"${SSH[@]}" -O exit "$REMOTE" 2>/dev/null || true' EXIT INT TERM

declare -A open=()
while true; do
  if ! master_alive; then
    open=()
    rm -f -- "$CONTROL"
    if ! "${SSH[@]}" -M -N -f -o ExitOnForwardFailure=no "$REMOTE" 2>/dev/null; then
      echo "Chưa kết nối được $REMOTE; thử lại sau ${POLL}s."
      sleep "$POLL"
      continue
    fi
    echo "Đã kết nối $REMOTE."
  fi

  # Doc loi thi GIU nguyen cac cong dang mo: mot lan mang chap chon khong
  # duoc dong tunnel cua QA.
  if ports=$(list_ports); then
    for p in $ports; do
      [ -n "${open[$p]:-}" ] && continue
      # Cong ban (hoac IP Tailnet chua san sang) thi bo qua, lan sau thu lai.
      if "${SSH[@]}" -O forward -L "$BIND:${p%/tcp}:127.0.0.1:${p%/tcp}" "$REMOTE" 2>/dev/null && serve_on "$p"; then
        open[$p]=1
        echo "Mở $BIND:$p"
      else
        echo "Không mở được $BIND:$p (cổng bận?); thử lại sau ${POLL}s."
      fi
    done
    for p in "${!open[@]}"; do
      grep -qx "$p" <<< "$ports" && continue
      serve_off "$p"
      "${SSH[@]}" -O cancel -L "$BIND:${p%/tcp}:127.0.0.1:${p%/tcp}" "$REMOTE" 2>/dev/null || true
      unset 'open[$p]'
      echo "Đóng $BIND:$p"
    done
    # Cong serve con sot tu lan chay truoc (script bi kill giua chung).
    for p in $(served_ports); do
      grep -qx "$p" <<< "$ports" && continue
      serve_off "$p"
      echo "Gỡ serve cũ :$p"
    done
  else
    echo "Không đọc được danh sách cổng; giữ ${#open[@]} cổng đang mở."
  fi
  sleep "$POLL"
done

#!/usr/bin/env bash
# Runs the end-to-end check with no network at all: a new network namespace holding only loopback.
# Needs root. Usage: sudo env PATH="$PATH" e2e/airgap.sh --opencode <binary>
set -euo pipefail
exec unshare --net bash -c '
  python3 - <<PY
import fcntl, socket, struct
# Bring loopback up (SIOCSIFFLAGS, IFF_UP | IFF_LOOPBACK | IFF_RUNNING).
fcntl.ioctl(socket.socket(socket.AF_INET, socket.SOCK_DGRAM), 0x8914, struct.pack("16sH14x", b"lo", 0x49))
PY
  if timeout 5 bash -c "exec 3<>/dev/tcp/1.1.1.1/443" 2>/dev/null; then echo "network is not isolated" >&2; exit 1; fi
  echo "no network: only loopback"
  exec bun "$0" "$@"
' "$(dirname "$0")/run.ts" "$@" --install offline

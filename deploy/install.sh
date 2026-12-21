#!/usr/bin/env bash
# Habits installer for Debian/Ubuntu (LXC, VM or bare metal) with systemd.
#
#   sudo ./deploy/install.sh                      # build from this checkout (needs Go) or use ./habits
#   sudo HABITS_BINARY=/path/habits ./deploy/install.sh
#   sudo HABITS_RELEASE=v1.0.0 ./deploy/install.sh  # download a signed-by-checksum release from GitHub
#
# Configurable (environment variables):
#   HABITS_PORT     port to listen on                       (default 8080)
#   HABITS_LISTEN   address to bind                         (default 0.0.0.0)
#   HABITS_ORIGIN   public URL, e.g. https://habits.home.lan (needed for passkeys)
#   HABITS_PROXY    "true" if a reverse proxy sits in front (default: true when ORIGIN is https)
#   HABITS_DATA     data directory                          (default /var/lib/habits)
#   HABITS_REPO     GitHub repo for releases                (default claudioaccolito/habits)
#
# The script only talks to the network when HABITS_RELEASE is set, and then only to GitHub.
# Your data never leaves this machine.
set -euo pipefail

PORT="${HABITS_PORT:-8080}"
LISTEN="${HABITS_LISTEN:-0.0.0.0}"
ORIGIN="${HABITS_ORIGIN:-}"
DATA="${HABITS_DATA:-/var/lib/habits}"
REPO="${HABITS_REPO:-claudioaccolito/habits}"
RELEASE="${HABITS_RELEASE:-}"
BINARY="${HABITS_BINARY:-}"
PROXY="${HABITS_PROXY:-}"
if [[ -z "$PROXY" ]]; then [[ "$ORIGIN" == https://* ]] && PROXY=true || PROXY=false; fi

say()  { printf '\033[1;35m›\033[0m %s\n' "$*"; }
die()  { printf '\033[1;31m✗\033[0m %s\n' "$*" >&2; exit 1; }

[[ $EUID -eq 0 ]] || die "run as root (sudo)"
command -v systemctl >/dev/null || die "systemd is required"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(dirname "$HERE")"

# 1. Get the binary ---------------------------------------------------------
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
if [[ -n "$RELEASE" ]]; then
  case "$(uname -m)" in
    x86_64|amd64) arch=amd64 ;;
    aarch64|arm64) arch=arm64 ;;
    armv7l|armv6l) arch=arm ;;
    *) die "unsupported architecture $(uname -m)" ;;
  esac
  base="https://github.com/$REPO/releases/download/$RELEASE"
  say "Downloading habits $RELEASE ($arch) from GitHub"
  curl -fsSL "$base/habits-linux-$arch" -o "$tmp/habits-linux-$arch"
  curl -fsSL "$base/SHA256SUMS" -o "$tmp/SHA256SUMS"
  (cd "$tmp" && grep " habits-linux-$arch\$" SHA256SUMS | sha256sum -c -) || die "checksum mismatch"
  BINARY="$tmp/habits-linux-$arch"
elif [[ -z "$BINARY" ]]; then
  if [[ -x "$ROOT/habits" ]]; then
    BINARY="$ROOT/habits"
  elif command -v go >/dev/null; then
    say "Building from source"
    (cd "$ROOT" && CGO_ENABLED=0 go build -trimpath -ldflags "-s -w" -o "$tmp/habits" .)
    BINARY="$tmp/habits"
  else
    die "no binary found: install Go, pass HABITS_BINARY=/path/habits, or set HABITS_RELEASE=vX.Y.Z"
  fi
fi
[[ -f "$BINARY" ]] || die "binary not found: $BINARY"
install -m 0755 "$BINARY" /usr/local/bin/habits
say "Installed $(/usr/local/bin/habits -version)"

# 2. User and directories ---------------------------------------------------
if ! id habits >/dev/null 2>&1; then
  useradd --system --home-dir "$DATA" --shell /usr/sbin/nologin habits
  say "Created system user 'habits'"
fi
install -d -m 0700 -o habits -g habits "$DATA"
install -d -m 0750 -o root -g habits /etc/habits

# 3. Configuration (kept if it already exists) ------------------------------
ENVF=/etc/habits/habits.env
if [[ ! -f "$ENVF" ]]; then
  {
    echo "# Habits configuration. Reference: $REPO deploy/habits.env.example"
    echo "HABITS_ADDR=$LISTEN:$PORT"
    echo "HABITS_DATA=$DATA"
    [[ -n "$ORIGIN" ]] && echo "HABITS_ORIGIN=$ORIGIN" || echo "#HABITS_ORIGIN=https://habits.home.lan"
    [[ "$PROXY" == true ]] && echo "HABITS_TRUST_PROXY=true" || echo "#HABITS_TRUST_PROXY=true"
  } > "$ENVF"
  chmod 0640 "$ENVF"; chown root:habits "$ENVF"
  say "Wrote $ENVF"
else
  say "Keeping existing $ENVF"
fi

# 4. systemd ----------------------------------------------------------------
UNIT=/etc/systemd/system/habits.service
if [[ -f "$HERE/habits.service" ]]; then
  sed "s#/var/lib/habits#$DATA#g" "$HERE/habits.service" > "$UNIT"
else
  die "deploy/habits.service not found next to this script"
fi
[[ "$DATA" == /var/lib/habits ]] || sed -i '/^StateDirectory/d' "$UNIT"
systemctl daemon-reload
systemctl enable habits >/dev/null 2>&1
systemctl restart habits
sleep 1.5
systemctl is-active --quiet habits || { journalctl -u habits -n 30 --no-pager; die "service failed to start"; }

# 5. Done -------------------------------------------------------------------
ip="$(hostname -I 2>/dev/null | awk '{print $1}')"
echo
say "Habits is running."
echo "   Open:        ${ORIGIN:-http://${ip:-localhost}:$PORT}"
if [[ -f "$DATA/setup-code.txt" ]]; then
  echo "   Setup code:  $(cat "$DATA/setup-code.txt")   (one time, to create your password)"
fi
echo "   Logs:        journalctl -u habits -f"
echo "   Config:      $ENVF"
echo "   Data:        $DATA  (back it up; see README)"
[[ -z "$ORIGIN" ]] && echo "   Passkeys:    need HTTPS — set HABITS_ORIGIN and a reverse proxy (deploy/Caddyfile.example)"
exit 0

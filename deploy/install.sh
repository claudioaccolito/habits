#!/usr/bin/env bash
# =============================================================================
#  Habits installer — Debian / Ubuntu with systemd (Proxmox LXC, VM, Raspberry Pi)
#
#  Read this file before running it. It is short on purpose, and every step
#  prints what it does. Full guide: docs/INSTALL.md (English), docs/INSTALL.it.md.
#
#  USAGE
#    sudo ./deploy/install.sh                 install or update (asks before acting)
#    sudo ./deploy/install.sh --dry-run       show the plan, change nothing
#    sudo ./deploy/install.sh --yes           don't ask for confirmation
#    sudo ./deploy/install.sh --uninstall     remove service and binary, KEEP data
#    sudo ./deploy/install.sh --uninstall --purge   also delete data and config
#
#  WHERE THE BINARY COMES FROM (first match wins)
#    HABITS_BINARY=/path/habits   a binary you built or downloaded yourself
#    ./habits                     the result of `make build` in this checkout
#    go build                     built here, if Go >= 1.24 is installed
#    HABITS_RELEASE=v1.2.3        downloaded from GitHub releases, checksum verified
#
#  SETTINGS (environment variables, all optional)
#    HABITS_PORT     port to listen on                         default 8080
#    HABITS_LISTEN   address to bind                           default 127.0.0.1
#                    (use 0.0.0.0 only if the reverse proxy runs on another host)
#    HABITS_ORIGIN   public URL, e.g. https://habits.home.lan  needed for passkeys
#    HABITS_PROXY    true if a reverse proxy sits in front     default: true when ORIGIN is https
#    HABITS_DATA     data directory                            default /var/lib/habits
#    HABITS_REPO     GitHub repo for releases                  default claudioaccolito/habits
#
#  WHAT IT TOUCHES — nothing else on the system is modified
#    /usr/local/bin/habits                the program (root:root, 0755)
#    /etc/habits/habits.env               settings (root:habits, 0640), never overwritten
#    /etc/systemd/system/habits.service   the service, sandboxed (see the unit file)
#    /var/lib/habits                      your data (habits:habits, 0700)
#    user "habits"                        system account, no shell, no password
#
#  NETWORK
#    Only with HABITS_RELEASE, and only to github.com. Your data never leaves
#    the machine: Habits makes no outbound connections at runtime.
# =============================================================================
set -euo pipefail
umask 022

# ---- options -----------------------------------------------------------------
YES=false DRY=false UNINSTALL=false PURGE=false
for arg in "$@"; do
  case "$arg" in
    -y|--yes) YES=true ;;
    -n|--dry-run) DRY=true ;;
    --uninstall) UNINSTALL=true ;;
    --purge) PURGE=true ;;
    -h|--help) sed -n '2,42p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "unknown option: $arg (see --help)" >&2; exit 2 ;;
  esac
done

PORT="${HABITS_PORT:-8080}"
LISTEN="${HABITS_LISTEN:-127.0.0.1}"
ORIGIN="${HABITS_ORIGIN:-}"
DATA="${HABITS_DATA:-/var/lib/habits}"
REPO="${HABITS_REPO:-claudioaccolito/habits}"
RELEASE="${HABITS_RELEASE:-}"
BINARY="${HABITS_BINARY:-}"
PROXY="${HABITS_PROXY:-}"
if [[ -z "$PROXY" ]]; then [[ "$ORIGIN" == https://* ]] && PROXY=true || PROXY=false; fi

BIN=/usr/local/bin/habits
ETC=/etc/habits
ENVF=$ETC/habits.env
UNIT=/etc/systemd/system/habits.service
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(dirname "$HERE")"

# ---- output helpers ------------------------------------------------------------
if [[ -t 1 ]]; then B=$'\033[1m' D=$'\033[2m' R=$'\033[31m' G=$'\033[32m' X=$'\033[0m'; else B='' D='' R='' G='' X=''; fi
step() { printf '%s→%s %s\n' "$B" "$X" "$*"; }
ok()   { printf '%s✓%s %s\n' "$G" "$X" "$*"; }
die()  { printf '%s✗ %s%s\n' "$R" "$*" "$X" >&2; exit 1; }
confirm() {
  $YES && return 0
  [[ -t 0 ]] || die "not a terminal: re-run with --yes to confirm"
  read -r -p "$1 [y/N] " a; [[ "$a" =~ ^[yYsS]$ ]]
}

# ---- checks ------------------------------------------------------------------
[[ $EUID -eq 0 ]] || $DRY || die "run as root: sudo $0 $*"
command -v systemctl >/dev/null || die "systemd is required"
if ! [[ "$PORT" =~ ^[0-9]+$ ]] || (( PORT < 1 || PORT > 65535 )); then die "HABITS_PORT must be a number between 1 and 65535"; fi
[[ "$LISTEN" =~ ^[0-9a-fA-F:.]+$ ]] || die "HABITS_LISTEN must be an IP address (e.g. 127.0.0.1 or 0.0.0.0)"
[[ "$DATA" == /* && "$DATA" != "/" && "$DATA" != *..* ]] || die "HABITS_DATA must be an absolute path, not / and without '..'"
[[ "$DATA" =~ ^/[A-Za-z0-9._/-]+$ ]] || die "HABITS_DATA may contain only letters, digits, '.', '_', '-' and '/'"
[[ -z "$ORIGIN" || "$ORIGIN" =~ ^https?://[A-Za-z0-9.-]+(:[0-9]+)?$ ]] || die "HABITS_ORIGIN must look like https://habits.home.lan (no path, no trailing slash)"
[[ -z "$RELEASE" || "$RELEASE" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]] || die "HABITS_RELEASE must look like v1.2.3"
[[ "$REPO" =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]] || die "HABITS_REPO must look like owner/name"

# ---- uninstall ---------------------------------------------------------------
if $UNINSTALL; then
  echo "${B}Habits — uninstall${X}"
  echo "  stop and disable habits.service, remove $UNIT and $BIN"
  if $PURGE; then echo "  ${R}DELETE $DATA (all your habits and backups) and $ETC, remove user 'habits'${X}"
  else echo "  keep $DATA and $ETC (use --purge to delete them)"; fi
  $DRY && exit 0
  confirm "Proceed?" || exit 1
  systemctl disable --now habits 2>/dev/null || true
  rm -f "$UNIT" "$BIN"; systemctl daemon-reload
  if $PURGE; then
    confirm "${R}Really delete all data in $DATA? This cannot be undone.${X}" || exit 1
    rm -rf -- "$DATA" "$ETC"
    id habits >/dev/null 2>&1 && userdel habits
  fi
  ok "Uninstalled."
  exit 0
fi

# ---- plan --------------------------------------------------------------------
if [[ -n "$BINARY" ]]; then SRC="file $BINARY"
elif [[ -x "$ROOT/habits" && -z "$RELEASE" ]]; then SRC="file $ROOT/habits (make build)"
elif [[ -z "$RELEASE" ]] && command -v go >/dev/null; then SRC="build from source in $ROOT"
elif [[ -n "$RELEASE" ]]; then SRC="download $RELEASE from github.com/$REPO (SHA-256 verified)"
else die "no binary: run 'make build', set HABITS_BINARY=/path/habits, or HABITS_RELEASE=vX.Y.Z"; fi

echo "${B}Habits — install plan${X}"
echo "  binary     $SRC → $BIN"
echo "  service    $UNIT (user habits, sandboxed)"
echo "  listen     $LISTEN:$PORT${ORIGIN:+   public: $ORIGIN}   proxy headers trusted: $PROXY"
echo "  data       $DATA"
if [[ -f "$ENVF" ]]; then echo "  settings   $ENVF ${D}(exists: kept as is)${X}"
else echo "  settings   $ENVF ${D}(new)${X}"; fi
$DRY && { echo "${D}dry run: nothing changed${X}"; exit 0; }
confirm "Proceed?" || exit 1

# ---- 1. binary ---------------------------------------------------------------
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
if [[ -z "$BINARY" && -x "$ROOT/habits" && -z "$RELEASE" ]]; then
  BINARY="$ROOT/habits"
elif [[ -z "$BINARY" && -z "$RELEASE" ]]; then
  step "Building from source"
  (cd "$ROOT" && CGO_ENABLED=0 go build -trimpath -ldflags "-s -w" -o "$tmp/habits" .)
  BINARY="$tmp/habits"
elif [[ -z "$BINARY" ]]; then
  case "$(uname -m)" in
    x86_64|amd64) arch=amd64 ;; aarch64|arm64) arch=arm64 ;; armv7l|armv6l) arch=arm ;;
    *) die "unsupported architecture $(uname -m)" ;;
  esac
  command -v curl >/dev/null || die "curl is needed to download a release (apt install curl)"
  base="https://github.com/$REPO/releases/download/$RELEASE"
  step "Downloading habits-linux-$arch and SHA256SUMS from github.com/$REPO"
  curl --proto '=https' --tlsv1.2 -fsSL "$base/habits-linux-$arch" -o "$tmp/habits-linux-$arch"
  curl --proto '=https' --tlsv1.2 -fsSL "$base/SHA256SUMS" -o "$tmp/SHA256SUMS"
  (cd "$tmp" && grep " habits-linux-$arch\$" SHA256SUMS | sha256sum -c --quiet -) || die "checksum mismatch: not installing"
  ok "Checksum verified"
  BINARY="$tmp/habits-linux-$arch"
fi
[[ -f "$BINARY" ]] || die "binary not found: $BINARY"
"$BINARY" -version >/dev/null 2>&1 || die "$BINARY does not run on this machine (wrong architecture?)"
install -o root -g root -m 0755 "$BINARY" "$BIN"
ok "Installed $("$BIN" -version)"

# ---- 2. user and directories -------------------------------------------------
if ! id habits >/dev/null 2>&1; then
  useradd --system --no-create-home --home-dir "$DATA" --shell /usr/sbin/nologin --user-group habits
  ok "Created system user 'habits' (no shell, no password)"
fi
install -d -o habits -g habits -m 0700 "$DATA"
install -d -o root -g habits -m 0750 "$ETC"
chown -R habits:habits "$DATA"
ok "Data directory $DATA (0700, only 'habits' can read it)"

# ---- 3. settings (never overwritten) -----------------------------------------
if [[ ! -f "$ENVF" ]]; then
  {
    echo "# Habits settings. Reference: deploy/habits.env.example"
    echo "# After editing: systemctl restart habits"
    echo "HABITS_ADDR=$LISTEN:$PORT"
    echo "HABITS_DATA=$DATA"
    if [[ -n "$ORIGIN" ]]; then echo "HABITS_ORIGIN=$ORIGIN"; else echo "#HABITS_ORIGIN=https://habits.home.lan"; fi
    if [[ "$PROXY" == true ]]; then echo "HABITS_TRUST_PROXY=true"; else echo "#HABITS_TRUST_PROXY=true"; fi
  } > "$ENVF"
  chown root:habits "$ENVF"; chmod 0640 "$ENVF"
  ok "Wrote $ENVF"
else
  ok "Kept existing $ENVF"
fi

# ---- 4. systemd service --------------------------------------------------------
[[ -f "$HERE/habits.service" ]] || die "deploy/habits.service not found next to this script"
sed "s#/var/lib/habits#$DATA#g" "$HERE/habits.service" > "$UNIT"
[[ "$DATA" == /var/lib/habits ]] || sed -i '/^StateDirectory/d' "$UNIT"
chmod 0644 "$UNIT"
systemctl daemon-reload
systemctl enable habits >/dev/null 2>&1
systemctl restart habits
for _ in 1 2 3 4 5 6; do systemctl is-active --quiet habits && break; sleep 0.5; done
systemctl is-active --quiet habits || { journalctl -u habits -n 30 --no-pager; die "the service did not start (log above)"; }
ok "Service running"

# ---- done --------------------------------------------------------------------
echo
echo "${B}Habits is running.${X}"
if [[ -n "$ORIGIN" ]]; then echo "  Open        $ORIGIN"
else echo "  Open        http://$( [[ "$LISTEN" == 0.0.0.0 ]] && hostname -I 2>/dev/null | awk '{print $1}' || echo "$LISTEN"):$PORT"; fi
for _ in 1 2 3 4; do [[ -f "$DATA/setup-code.txt" ]] && break; sleep 0.5; done
if [[ -f "$DATA/setup-code.txt" ]]; then
  echo "  Setup code  ${B}$(cat "$DATA/setup-code.txt")${X}   one time only, to create your password"
fi
echo "  Logs        journalctl -u habits -f"
echo "  Settings    $ENVF"
echo "  Data        $DATA   (see docs/INSTALL.md → Backups)"
if [[ "$LISTEN" == 127.0.0.1 && -z "$ORIGIN" ]]; then
  echo
  echo "  Listening on localhost only. Next step: put HTTPS in front (docs/INSTALL.md → HTTPS)."
fi

# Installing Habits

A complete, step-by-step guide to installing Habits on your own server: a Proxmox LXC container, a VM, a Raspberry Pi or any Debian/Ubuntu with systemd.

🇮🇹 [Versione italiana](INSTALL.it.md)

> You only need this guide to **sync several devices** through your own server. To use Habits on a single device no server is needed: see [the README](../README.md#without-a-server).

**Contents**

1. [Before you start](#1-before-you-start)
2. [Create the LXC container (Proxmox)](#2-create-the-lxc-container-proxmox)
3. [Get the program](#3-get-the-program)
4. [Run the installer](#4-run-the-installer)
5. [What the installer does, line by line](#5-what-the-installer-does-line-by-line)
6. [HTTPS](#6-https)
7. [First login](#7-first-login)
8. [Updating](#8-updating)
9. [Backup and restore](#9-backup-and-restore)
10. [Uninstalling](#10-uninstalling)
11. [Troubleshooting](#11-troubleshooting)
12. [Security checklist](#12-security-checklist)

---

## 1. Before you start

**You need**

- A Linux machine with **systemd** (Debian 12 or Ubuntu 22.04+ recommended).
- **root** access (or `sudo`).
- Resources: Habits uses about 15 MB of RAM and 10 MB of disk. A container with 256 MB of RAM and 2 GB of disk is plenty.

**You don't need:** a database, Docker, Node.js, any external account, or an internet connection after installation.

**How it works, briefly.** Habits is a single executable that contains both the server and the app. It runs as a system service under a dedicated unprivileged user, and stores your data in a directory only that user can read. Your browser talks only to your server: no data leaves your network.

```
 phone / PC ──HTTPS──▶ reverse proxy (Caddy) ──local HTTP──▶ habits :8080 ──▶ /var/lib/habits
```

---

## 2. Create the LXC container (Proxmox)

Skip this if you already have a machine ready.

From the Proxmox node shell:

```bash
# 1. Refresh the template list and download Debian 12
pveam update
pveam available --section system | grep debian-12
pveam download local debian-12-standard_<version>_amd64.tar.zst   # exact name as listed above

# 2. Create the container (replace 120 with a free ID)
pct create 120 local:vztmpl/debian-12-standard_<version>_amd64.tar.zst \
  --hostname habits --memory 256 --cores 1 \
  --rootfs local-lvm:2 \
  --net0 name=eth0,bridge=vmbr0,ip=dhcp \
  --unprivileged 1 --features nesting=1 --onboot 1

# 3. Start it and open a shell inside
pct start 120
pct enter 120
```

About the options:

- `--unprivileged 1`: root inside the container is not root on the host. Keep it that way, it's safer.
- `--features nesting=1`: the service uses systemd's sandboxing. Without nesting it may fail to start with `status=226/NAMESPACE` (see [Troubleshooting](#11-troubleshooting)).

Inside the container, update the system and install the few tools needed:

```bash
apt update && apt full-upgrade -y
apt install -y git curl ca-certificates
```

> Tip: give the container a **fixed IP**, in Proxmox or with a DHCP reservation on your router. You'll need it for the reverse proxy and the DNS name.

---

## 3. Get the program

Clone the repository. It contains the installer, the service file and the configuration examples.

```bash
cd /opt
git clone https://github.com/claudioaccolito/habits
cd habits
```

Then choose **one** of three ways to get the executable.

### Option A: a prebuilt release (simplest)

There's nothing to do now. In step 4 you set `HABITS_RELEASE=vX.Y.Z`, and the installer downloads the binary for your architecture from GitHub and **verifies its SHA-256 checksum** before installing it. Available versions are on the repository's *Releases* page.

### Option B: build on your computer and copy it over (no downloads on the server)

On your computer, with Go ≥ 1.24:

```bash
git clone https://github.com/claudioaccolito/habits && cd habits
make dist          # creates dist/habits-linux-amd64, -arm64, -arm and SHA256SUMS
```

Then copy the right file into the container. From the Proxmox node:

```bash
pct push 120 dist/habits-linux-amd64 /opt/habits/habits --perms 0755
```

Or over the network: `scp dist/habits-linux-amd64 root@CONTAINER-IP:/opt/habits/habits`.

### Option C: build inside the container

Debian 12 ships a Go that is too old. Install Go 1.24 or newer from the official site; go.dev/dl lists the latest file name and its checksum.

```bash
GO=go1.24.x.linux-amd64.tar.gz               # replace with the exact name from go.dev/dl
curl -fsSLO https://go.dev/dl/$GO
sha256sum $GO                                # compare with the checksum on go.dev/dl
rm -rf /usr/local/go && tar -C /usr/local -xzf $GO
export PATH=$PATH:/usr/local/go/bin
make build                                   # creates ./habits
```

---

## 4. Run the installer

**Read the script before you run it.** It's short and commented: `less deploy/install.sh`. Never run scripts piped from `curl … | bash`, this one or any other.

First look at the plan, **without changing anything**:

```bash
sudo ./deploy/install.sh --dry-run
```

You'll see something like:

```
Habits — install plan
  binary     file /opt/habits/habits (make build) → /usr/local/bin/habits
  service    /etc/systemd/system/habits.service (user habits, sandboxed)
  listen     127.0.0.1:8080   proxy headers trusted: false
  data       /var/lib/habits
  settings   /etc/habits/habits.env (new)
dry run: nothing changed
```

If it looks right, install. The installer shows the plan again and asks for confirmation:

```bash
# Option A (release):
sudo HABITS_RELEASE=v1.0.0 ./deploy/install.sh

# Options B and C (./habits present):
sudo ./deploy/install.sh
```

### Installer settings

Pass them as environment variables in front of the command. All of them are optional.

| Variable | Default | Purpose |
|---|---|---|
| `HABITS_PORT` | `8080` | Port Habits listens on |
| `HABITS_LISTEN` | `127.0.0.1` | Bind address. Keep `127.0.0.1` when the reverse proxy runs **in the same** container: it's safer, because Habits isn't reachable from the network. Use `0.0.0.0` only if the proxy is on **another** machine |
| `HABITS_ORIGIN` | – | The address you'll open the app at, e.g. `https://habits.home.lan`. Required for passkeys |
| `HABITS_PROXY` | `true` if ORIGIN is https | Trust `X-Forwarded-*` headers from your reverse proxy |
| `HABITS_DATA` | `/var/lib/habits` | Data directory |
| `HABITS_BINARY` | – | Path to a ready-made executable |
| `HABITS_RELEASE` | – | Version to download from GitHub, e.g. `v1.0.0` |

And the options:

| Option | Effect |
|---|---|
| `--dry-run` / `-n` | Show what would happen, change nothing |
| `--yes` / `-y` | Don't ask for confirmation (for scripts and automation) |
| `--uninstall` | Remove the service and the executable, **keep your data** |
| `--uninstall --purge` | Also delete data, settings and the user (asks a second time) |
| `--help` | Show help |

A full example, with Caddy in the same container:

```bash
sudo HABITS_ORIGIN=https://habits.home.lan ./deploy/install.sh
```

At the end, the installer prints the address and the one-time **setup code**:

```
Habits is running.
  Open        https://habits.home.lan
  Setup code  QWMB-D8NC-UPAX   one time only, to create your password
```

---

## 5. What the installer does, line by line

Nothing is hidden. These are all the changes it makes to the system:

| Step | What it does | Why |
|---|---|---|
| Checks | Verifies it runs as root, that systemd is present, and that port, address, path, origin and version are sane values | Stop early, before touching anything |
| Plan | Shows what it will do and asks for confirmation | No surprises |
| 1. Executable | Copies the program to `/usr/local/bin/habits` (owner root, mode `0755`). With `HABITS_RELEASE` it downloads it from GitHub over HTTPS and verifies its SHA-256; on a mismatch it stops | The service user cannot modify its own executable |
| 2. User | Creates the `habits` system user: no shell, no password, no home | The service never runs as root |
| 2. Data | Creates `/var/lib/habits` with mode `0700`, so only `habits` can enter | No other user on the machine can read your data |
| 3. Settings | Writes `/etc/habits/habits.env` (root:habits, `0640`) **only if it doesn't exist**. Later updates leave it alone | Your edits are never overwritten |
| 4. Service | Installs `/etc/systemd/system/habits.service`, enables it at boot and (re)starts it. If it doesn't start, it shows the log and stops | Automatic restarts, starts at boot |
| Done | Prints the address, the setup code and where to find logs and data | |

**Network.** The only internet access is the release download, and only when you use `HABITS_RELEASE`. Once running, Habits **opens no outbound connections**.

**The service is sandboxed** (see [`deploy/habits.service`](../deploy/habits.service)). systemd runs it with:

- `ProtectSystem=strict` and `ReadWritePaths`: it can write only to its data directory
- `ProtectHome`: it cannot see users' home directories
- `PrivateTmp` and `PrivateDevices`
- `NoNewPrivileges` and an empty `CapabilityBoundingSet=`: no privileges, and no way to gain any
- `RestrictAddressFamilies`: IPv4, IPv6 and local sockets only
- `MemoryDenyWriteExecute`, `SystemCallArchitectures=native` and other kernel restrictions

You can check the isolation level with `systemd-analyze security habits`.

---

## 6. HTTPS

**Passkeys** and **installing the app on your phone** only work over HTTPS (a browser rule). Without HTTPS you can still use Habits with a password, but only on a network you trust.

Choose one of these three setups.

### Option 1: Caddy with a local certificate (everything at home, no external service)

In the same container:

```bash
apt install -y caddy
cp /opt/habits/deploy/Caddyfile.example /etc/caddy/Caddyfile
nano /etc/caddy/Caddyfile      # put your name, e.g. habits.home.lan
systemctl reload caddy
```

The minimal Caddyfile:

```caddy
habits.home.lan {
	tls internal
	reverse_proxy 127.0.0.1:8080
}
```

Then:

1. **DNS:** point `habits.home.lan` to the container's IP. You can do this on your router, in Pi-hole or in AdGuard Home (a "local DNS" record), or in your devices' `hosts` file.
2. **Trust the certificate:** Caddy created a small private certificate authority (CA). Install its root certificate on your devices, once. The file is `/var/lib/caddy/.local/share/caddy/pki/authorities/local/root.crt`, and you can copy it out with `pct pull 120 <path> root.crt`.
   - **iPhone/iPad:** send it to yourself (AirDrop or email) and install the profile. Then go to *Settings → General → About → Certificate Trust Settings* and enable full trust.
   - **Android:** *Settings → Security → Encryption & credentials → Install a certificate → CA certificate*.
   - **macOS:** open it in *Keychain Access* and choose *Always Trust*.
   - **Windows:** `certmgr.msc` → *Trusted Root Certification Authorities*.
3. **Connect Habits to the proxy:** set these lines in `/etc/habits/habits.env`, then run `systemctl restart habits`:
   ```bash
   HABITS_ORIGIN=https://habits.home.lan
   HABITS_TRUST_PROXY=true
   ```

### Option 2: your own domain with a Let's Encrypt certificate

If you own a domain (e.g. `example.org`), you can get a certificate that is trusted everywhere, with nothing to install on your devices, using the DNS challenge. The service still stays reachable from your network only.

You need Caddy built with your DNS provider's plugin (see *caddyserver.com/download*), or the proxy you already run in your homelab, such as Nginx Proxy Manager or Traefik.

> **Privacy:** every public certificate is recorded in *Certificate Transparency logs*, which are public. Anyone can see that `habits.example.org` exists, though not its content. To avoid revealing even the name, use a wildcard certificate (`*.example.org`).

### Option 3: Tailscale

If you already use Tailscale, run this in the container:

```bash
tailscale serve --bg 8080
```

You get an address like `https://habits.<your-tailnet>.ts.net` with a valid certificate, reachable only from your devices. Traffic is encrypted end to end. Tailscale's coordination servers see device metadata, not your data. Set `HABITS_ORIGIN` to that address.

### Access from outside your home

Use a **VPN**: WireGuard, Tailscale or your router's VPN. **Don't open ports** on your router to Habits: it isn't needed, and a VPN exposes far less.

---

## 7. First login

1. Open the address (e.g. `https://habits.home.lan`).
2. Enter the **setup code**. The installer printed it; otherwise find it with:
   ```bash
   journalctl -u habits | grep -i "setup code"
   cat /var/lib/habits/setup-code.txt
   ```
   Until you enter it, nobody can take over the app, not even someone on your network. The file is deleted as soon as you set your password.
3. Choose a **password**: at least 10 characters, ideally a long phrase.
4. Go to **Settings → Security → Add a passkey**. From then on you sign in with Face ID, your fingerprint or Windows Hello.
5. Install the app on your phone:
   - **iPhone (Safari):** *Share → Add to Home Screen*.
   - **Android (Chrome):** *menu → Install app*.

---

## 8. Updating

```bash
cd /opt/habits
git pull
sudo HABITS_RELEASE=vX.Y.Z ./deploy/install.sh   # or: make build && sudo ./deploy/install.sh
```

An update replaces only the executable and the service file. **Settings and data stay where they are.** A backup before updating never hurts (see below).

---

## 9. Backup and restore

Everything that matters is in `/var/lib/habits`:

| File | Contents |
|---|---|
| `data.json` | habits, check-ins, identities, reviews, pacts, app settings |
| `auth.json` | password hash, passkeys, active sessions |
| `backups/` | one copy of `data.json` per day, the last 30 kept |

Files are written atomically, so a copy taken at any moment is consistent.

### Making a backup

- **Proxmox:** include the container in scheduled *Backups* (Datacenter → Backup). It's the simplest method and covers everything.
- **Copy the directory:**
  ```bash
  tar -C /var/lib -czf habits-$(date +%F).tar.gz habits
  ```
- **From the app:** *Settings → Your data → Export backup* downloads a JSON file with all your data (without password or passkeys).

> Data is not encrypted on disk: anyone with root on the machine, or access to the backups, can read it. Keep backups somewhere safe, ideally encrypted (an encrypted PBS datastore, or an `age`/`gpg` archive).

### Restoring

```bash
systemctl stop habits
tar -C /var/lib -xzf habits-YYYY-MM-DD.tar.gz      # or copy a file from backups/ over data.json
chown -R habits:habits /var/lib/habits
systemctl start habits
```

Alternatively, from the app: *Settings → Your data → Import backup*. Before importing, Habits saves a copy of the current state.

### Forgot your password

```bash
sudo -u habits /usr/local/bin/habits -data /var/lib/habits -reset-password
systemctl restart habits
journalctl -u habits | grep -i "setup code"
```

This removes the password, passkeys and sessions. **Your habits stay untouched.** On restart, a new setup code is printed.

---

## 10. Uninstalling

```bash
sudo ./deploy/install.sh --uninstall           # removes service and executable, KEEPS your data
sudo ./deploy/install.sh --uninstall --purge   # also deletes data and settings (asks twice)
```

---

## 11. Troubleshooting

**Read the logs**

```bash
systemctl status habits
journalctl -u habits -n 50 --no-pager
```

**`status=226/NAMESPACE` at startup (LXC)**

The container doesn't allow systemd's sandbox. There are two fixes:

- Enable *nesting*: `pct set 120 --features nesting=1`, then restart the container.
- Or, in `/etc/systemd/system/habits.service`, comment out the `PrivateDevices`, `ProtectKernel*`, `ProtectClock`, `ProtectHostname` and `RestrictNamespaces` lines. Then run `systemctl daemon-reload && systemctl restart habits`.

**"Passkey not available" or an origin error**

- Passkeys need HTTPS and a `HABITS_ORIGIN` **identical** to the address in the browser bar: same scheme, name and port.
- After changing `HABITS_ORIGIN`, passkeys registered under the old name stop working. Register them again.

**Login says "Too many attempts"**

That's the brute-force protection: wait a few minutes. The wait grows with each wrong attempt.

**The port is already in use**

Change `HABITS_ADDR` in `/etc/habits/habits.env` (e.g. `127.0.0.1:8090`), update the reverse proxy too, and run `systemctl restart habits`.

**The app doesn't update on the phone**

Close it completely and open it again: the service worker fetches the new version on the next start.

---

## 12. Security checklist

- [ ] Habits listens on `127.0.0.1` (proxy in the same container) or only on the local network
- [ ] No ports opened on the router; outside access via VPN only
- [ ] HTTPS enabled and `HABITS_ORIGIN` set
- [ ] A long password and at least one passkey
- [ ] Automatic container backups, stored safely
- [ ] System kept up to date (`apt update && apt upgrade`, or `unattended-upgrades`)
- [ ] If you lose a phone, use *Sign out other devices* in *Settings → Security*

For the full security model and to report a vulnerability, see [SECURITY.md](../SECURITY.md).

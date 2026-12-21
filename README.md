# Habits

**Get 1% better every day, on your own server.**

Habits is a free, open-source habit tracker built around the method in James Clear's *Atomic Habits*: identity, the four laws of behavior change, the two-minute rule, "never miss twice", habit stacking, the scorecard and regular reviews. It isn't a social network and has no cloud: you install it on your own machine and your data never leaves it.

🇮🇹 [Leggi in italiano](README.it.md)

<p align="center">
  <img src="docs/screenshots/today.png" width="200" alt="Today">
  <img src="docs/screenshots/habit.png" width="200" alt="Habit detail">
  <img src="docs/screenshots/insights.png" width="200" alt="Progress">
  <img src="docs/screenshots/identity.png" width="200" alt="Identity">
</p>
<p align="center"><img src="docs/screenshots/desktop-today.png" width="820" alt="Desktop"></p>

## Why Habits

- **Private by design.** You run the only server. There's no telemetry, no analytics, no external fonts or CDNs, no push service and no account with anyone. The browser only ever talks to your server (the Content-Security-Policy is `default-src 'self'`).
- **One file, zero dependencies.** It's a single Go binary of about 7 MB, built only with the standard library. The web app (vanilla JS, no framework, no build step) is embedded inside it. There's nothing to `npm install` and nothing to update besides the binary.
- **Built for the phone.** It's an installable PWA with a bottom tab bar, haptics, gestures and safe-area support. It works offline and syncs when you're back.
- **Italian and English**, with light and dark themes.

## What's inside

| From the book | In the app |
|---|---|
| Identity-based habits | Define who you want to become; every check-in is a **vote** for that identity |
| 1st law: make it obvious | Implementation intention (time + place), **habit stacking** ("after I…"), `.ics` export to your calendar, local reminders |
| 2nd law: make it attractive | Temptation bundling, motivation ritual |
| 3rd law: make it easy | **Two-minute version** that still counts, environment design, "reduce friction" |
| 4th law: make it satisfying | Instant reward, confetti and haptics, streaks, the habit tracker |
| Breaking bad habits | The four laws **inverted**: invisible, unattractive, difficult, unsatisfying; a streak of resisting |
| Never miss twice | Gentle warning after a miss; a second miss in a row is flagged on Today |
| Plateau of latent potential | The "habit line" chart: repetitions toward automaticity |
| 1% better every day | Your compound-growth curve, with your real consistency against ±1% |
| Goldilocks rule | Suggests leveling up when a habit becomes too easy (≥ 90 %) and scaling down when it's too hard |
| Habits scorecard | List your day and mark each action +, =, – ; turn a "–" into a habit to break |
| Habit contract | A signed **pact** with yourself: penalty, witness, handwritten signature, printable |
| Reflection & review | Weekly and yearly reviews with guided questions and your stats |

Plus: a 6-step wizard that walks through all four laws, a library of the book's key principles, JSON export and import, rest days, archiving and reordering.

## Security

- **Login:** a password (PBKDF2-SHA256, 600 000 iterations) and/or **passkeys** (WebAuthn: Face ID, Touch ID, Windows Hello, security keys). The WebAuthn server is implemented in the binary itself.
- **First run:** the app is locked until you enter a one-time **setup code** printed in the server log, so nobody else on your network can claim it first.
- **Sessions:** HttpOnly + Secure + SameSite=Strict cookies, stored hashed, 30-day sliding expiry. You can revoke all other sessions.
- **Protection:** CSRF (custom header + Origin check), exponential-backoff rate limiting on login, strict security headers.
- **Storage:** one JSON file (`0600`), written atomically, plus automatic daily backups (the last 30 are kept).

## Install

You need any Linux machine with systemd: a Proxmox LXC container (Debian 12 is perfect, 128 MB RAM is plenty), a VM, a Raspberry Pi or a VPS.

### 1. Install the service

**Option A: from a release.** This downloads the binary from GitHub and verifies its checksum.

```bash
git clone https://github.com/claudioaccolito/habits && cd habits
sudo HABITS_RELEASE=v1.0.0 ./deploy/install.sh
```

**Option B: build from source.** This needs Go ≥ 1.24 on the build machine.

```bash
git clone https://github.com/claudioaccolito/habits && cd habits
make build                       # or: make dist  → linux amd64/arm64/arm in ./dist
sudo ./deploy/install.sh         # uses ./habits
```

The installer:

- creates a `habits` system user
- installs `/usr/local/bin/habits`
- writes `/etc/habits/habits.env`
- installs a hardened systemd unit
- prints the URL and your **setup code**

You can configure it with environment variables:

| Variable | Default | |
|---|---|---|
| `HABITS_PORT` | `8080` | Port |
| `HABITS_LISTEN` | `0.0.0.0` | Bind address (`127.0.0.1` if the proxy runs on the same host) |
| `HABITS_ORIGIN` | – | Public URL, e.g. `https://habits.home.lan` |
| `HABITS_DATA` | `/var/lib/habits` | Data directory |

Example: `sudo HABITS_ORIGIN=https://habits.home.lan HABITS_LISTEN=127.0.0.1 ./deploy/install.sh`

### 2. Put HTTPS in front (needed for passkeys and app install)

Browsers allow passkeys and service workers only over HTTPS. The simplest setup is [Caddy](https://caddyserver.com) with its internal CA. See [`deploy/Caddyfile.example`](deploy/Caddyfile.example):

```caddy
habits.home.lan {
	tls internal
	reverse_proxy 127.0.0.1:8080
}
```

Then set the following in `/etc/habits/habits.env` and run `systemctl restart habits`:

```bash
HABITS_ORIGIN=https://habits.home.lan
HABITS_TRUST_PROXY=true
```

There's also an [nginx example](deploy/nginx.conf.example). Habits can serve TLS itself too, with `HABITS_TLS_CERT` and `HABITS_TLS_KEY`.

> **Reaching it from outside your home** without exposing anything: use a VPN such as WireGuard or Tailscale. Opening a port isn't needed, and isn't recommended.

### 3. First login

1. Open the URL.
2. Enter the setup code. It's in `journalctl -u habits` and in `/var/lib/habits/setup-code.txt`.
3. Choose a password.
4. In **Settings → Security**, add a passkey.
5. On your phone, use *Add to Home Screen* to install the app.

### Docker (optional)

```bash
docker build -t habits .
docker run -d --name habits -p 8080:8080 -v habits-data:/data \
  -e HABITS_ORIGIN=https://habits.home.lan -e HABITS_TRUST_PROXY=true habits
```

## Configuration

Every option is available as a flag or as an environment variable (`habits -h`):

| Env | Flag | Default | Description |
|---|---|---|---|
| `HABITS_ADDR` | `-addr` | `:8080` | Listen address |
| `HABITS_DATA` | `-data` | `./data` | Data directory |
| `HABITS_ORIGIN` | `-origin` | – | Public origin(s), comma separated. Pins the address used for passkeys and the CSRF check |
| `HABITS_RP_ID` | `-rp-id` | origin host | WebAuthn relying-party ID |
| `HABITS_TRUST_PROXY` | `-trust-proxy` | `false` | Trust `X-Forwarded-*` from your reverse proxy |
| `HABITS_TLS_CERT` / `HABITS_TLS_KEY` | `-tls-cert` / `-tls-key` | – | Serve HTTPS directly |
| `HABITS_SETUP_CODE` | `-setup-code` | random | Preset the one-time setup code |

## Backups

Everything lives in the data directory (`/var/lib/habits`):

```
data.json           your habits, check-ins, reviews…
auth.json           password hash, passkeys, sessions
backups/            one snapshot per day, last 30 kept
```

You can back it up in any of these ways:

- **From the app:** *Settings → Your data → Export backup* downloads a JSON file. *Import* restores one, and a backup of the current state is saved first.
- **From the host:** copy the folder, e.g. `rsync -a /var/lib/habits/ backup:/habits/`. The files are always written atomically, so a copy is never half-written.
- **Proxmox:** a snapshot or backup of the LXC includes it automatically.

## Maintenance

```bash
journalctl -u habits -f                  # logs
systemctl restart habits                 # after editing /etc/habits/habits.env
sudo HABITS_RELEASE=vX.Y.Z ./deploy/install.sh   # update (config and data are kept)
sudo -u habits habits -data /var/lib/habits -reset-password   # forgot your password
```

`-reset-password` removes the password, passkeys and sessions but leaves your habits untouched. Restart the service and a new setup code is printed.

## Development

```bash
make test                     # go vet + go test (includes a software WebAuthn authenticator)
HABITS_DATA=./data go run .   # http://localhost:8080
```

The front end is in `web/` as plain ES modules. Edit, rebuild and reload; there is no bundler. Icons are generated by `go run ./tools/iconsgen`.

```
main.go  api.go  auth.go  webauthn.go  cbor.go  store.go  static.go
web/
  index.html  app.css  sw.js  manifest.webmanifest
  js/  main.js store.js domain.js i18n.js ui.js charts.js …
  js/views/  today.js habit.js wizard.js insights.js pact.js …
deploy/  install.sh  habits.service  Caddyfile.example  nginx.conf.example
```

## License

[MIT](LICENSE). Habits is not affiliated with James Clear or the publishers of *Atomic Habits*. If the method helps you, buy the book.

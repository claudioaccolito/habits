# Habits

**Build better habits, one day at a time. Your data stays with you.**

Habits is a free, open-source habit tracker built around the method in James Clear's *Atomic Habits*: identity, the four laws of behavior change, the two-minute rule, "never miss twice", habit stacking, the scorecard and regular reviews. It isn't a social network and has no accounts: open it in the browser and your data stays on that device, or run your own small server to sync your devices.

🇮🇹 [Leggi in italiano](README.it.md)

<p align="center">
  <img src="docs/screenshots/today.png" width="200" alt="Today">
  <img src="docs/screenshots/habit.png" width="200" alt="Habit detail">
  <img src="docs/screenshots/insights.png" width="200" alt="Progress">
  <img src="docs/screenshots/identity.png" width="200" alt="Identity">
</p>
<p align="center">
  <img src="docs/screenshots/desktop-today.png" width="410" alt="Desktop, light">
  <img src="docs/screenshots/desktop-dark.png" width="410" alt="Desktop, dark">
</p>

## Two ways to use it

| | **In the browser** (default) | **With your own server** (optional) |
|---|---|---|
| To start | Open the page, install it on your phone | Install one binary on a Linux machine |
| Your data | Only in that browser, on that device | On your server, with a copy on each device |
| Several devices | No sync: each has its own data | Synced |
| Backups | You export a file; the app reminds you monthly | Automatic, daily, plus export |
| Login | None: whoever unlocks the device sees the data | Password and passkeys |

It is the same app. To move from one to the other, export a backup on one side and import it on the other.

## Why Habits

- **Private by design.** No accounts, telemetry, analytics or CDN. The browser only talks to the address the app is served from (the Content-Security-Policy is `default-src 'self'`). Details in [SECURITY.md](SECURITY.md).
- **One file, zero dependencies.** It's a single Go binary of about 7 MB, built only with the standard library. The web app (vanilla JS, no framework, no build step) is embedded inside it. There's nothing to `npm install` and nothing to update besides the binary.
- **Built for the phone.** It's an installable PWA with a bottom tab bar, haptics, gestures and safe-area support. It works offline and syncs when you're back.
- **A day you can see.** Today is a set of arches: every habit lights its own, in its own colour, and a perfect day leaves a golden arch in your week. Warm paper, no ads, no nagging.
- **Italian and English**, with light and dark themes.

## What's inside

| From the book | In the app |
|---|---|
| Identity-based habits | Define who you want to become; every check-in is a **vote** for that identity |
| 1st law: make it obvious | Implementation intention (time + place), **habit stacking** ("after I…"), `.ics` export to your calendar, local reminders |
| 2nd law: make it attractive | Temptation bundling, motivation ritual |
| 3rd law: make it easy | **Two-minute version** that still counts, environment design, "reduce friction" |
| 4th law: make it satisfying | Instant feedback (an arch that draws itself, a haptic tick), streaks, the habit tracker |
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

Without a server there is nothing to log in to and nothing to attack remotely; the points below are about the server.

- **Login:** a password (PBKDF2-SHA256, 600 000 iterations) and/or **passkeys** (WebAuthn: Face ID, Touch ID, Windows Hello, security keys), verified by the binary itself.
- **First run:** the app stays locked until you enter a one-time **setup code** that only appears on your server.
- **Sessions:** HttpOnly, Secure, SameSite=Strict cookies, stored hashed. Revoking a session also erases that device's local copy of the data.
- **Service:** runs as an unprivileged user in a systemd sandbox, listening on `127.0.0.1` by default.

The full model, including the limits, is in [SECURITY.md](SECURITY.md).

## Install

### Without a server

The files in `web/` are the whole app: publish them on any static host with HTTPS. On GitHub, fork this repository and choose *Settings → Pages → Source: GitHub Actions*, then run the `pages` workflow; the app appears at `https://<you>.github.io/habits/`.

- **On iPhone and iPad, add the page to the Home Screen before you start.** Safari can erase the data of sites you haven't opened for a week, and the installed app doesn't see what you entered in Safari.
- Export a backup now and then: clearing the browser's data deletes your habits too.
- Pages published under the same domain share the browser's storage. If other people publish there, use a separate domain.

### With your own server

**→ Step-by-step guide: [docs/INSTALL.md](docs/INSTALL.md)** ([italiano](docs/INSTALL.it.md)). It covers creating the Proxmox LXC container, what the installer changes line by line, HTTPS with Caddy, Tailscale or your own domain, backups, updates and troubleshooting.

In short, on a Debian/Ubuntu machine with systemd:

```bash
git clone https://github.com/claudioaccolito/habits && cd habits
less deploy/install.sh                                     # read it first: it's short
sudo ./deploy/install.sh --dry-run                         # see the plan, change nothing
sudo HABITS_RELEASE=v1.0.0 ./deploy/install.sh             # install a release (checksum verified)
# or: make build && sudo ./deploy/install.sh               # build from source (Go ≥ 1.24)
```

The installer shows what it will do and asks before doing it. It creates a `habits` system user, installs `/usr/local/bin/habits`, writes `/etc/habits/habits.env` (never overwritten on updates) and a sandboxed systemd unit, then prints the address and your **setup code**. `--uninstall` removes the service but keeps your data.

Passkeys and installing the app on your phone need **HTTPS**: see [docs/INSTALL.md → HTTPS](docs/INSTALL.md#6-https). To reach Habits away from home, use a VPN; don't open ports.

### Docker (optional)

```bash
docker build -t habits .
docker run -d --name habits -p 127.0.0.1:8080:8080 -v habits-data:/data \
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

Everything lives in `/var/lib/habits`: `data.json` (your habits), `auth.json` (password hash, passkeys, sessions) and `backups/` (one snapshot per day, the last 30 kept). Back up the container, copy the folder, or use *Settings → Your data → Export backup* in the app. Restore and password reset are in [docs/INSTALL.md → Backup and restore](docs/INSTALL.md#9-backup-and-restore).

## Development

```bash
make test                     # go vet + go test (includes a software WebAuthn authenticator)
HABITS_DATA=./data go run .   # http://localhost:8080
```

The front end is in `web/` as plain ES modules. Edit, rebuild and reload; there is no bundler. Icons are generated by `go run ./tools/iconsgen`. The typeface is [Fraunces](https://github.com/undercasetype/Fraunces) (SIL Open Font License), embedded in the binary.

```
main.go  api.go  auth.go  webauthn.go  cbor.go  store.go  static.go
web/
  index.html  app.css  sw.js  manifest.webmanifest
  js/  main.js store.js domain.js i18n.js ui.js charts.js …
  js/views/  today.js habit.js wizard.js insights.js pact.js …
deploy/  install.sh  habits.service  habits.env.example  Caddyfile.example  nginx.conf.example
docs/    INSTALL.md  INSTALL.it.md
```

## License

[MIT](LICENSE). Habits is not affiliated with James Clear or the publishers of *Atomic Habits*. If the method helps you, buy the book.

# Security and privacy

Habits is built for one person. By default it runs entirely in the browser; optionally it uses a server you own. This page explains what it protects, how, and where its limits are.

## Without a server

- **Where the data is:** in the browser's IndexedDB, on that device. No request ever carries it anywhere; the app only downloads its own files.
- **What the host sees:** whoever hosts the page (GitHub, for GitHub Pages) sees the visitor's IP address, as with any site, but never the habits.
- **You trust the host:** it serves the code that reads your data. Publish your own copy if you want to control that.
- **Same domain, same storage:** browsers isolate data by domain, not by path. Other pages on the same domain (for example other projects under the same `github.io` address) could technically read it. Use a separate domain if you don't control them all.
- **No lock:** there is no password and the data is not encrypted by the app. Whoever unlocks the device can see it.
- **Backups are plain JSON files.** Keep them somewhere safe. A backup is checked before it is imported.
- The Content-Security-Policy is in the page itself. Protections that only a server can send, such as `frame-ancestors`, depend on the host.

The rest of this page is about the server.

## Reporting a vulnerability

Please use **GitHub's private vulnerability reporting** (the *Security* tab of this repository → *Report a vulnerability*). Please don't open a public issue for security problems.

## Where your data goes

| Data | Where it lives | Who can read it |
|---|---|---|
| Habits, check-ins, reviews, pacts, settings | `data.json` on your server (`0600`, in a `0700` directory owned by the `habits` user) | The `habits` service user, and root on that machine |
| Password | Only as a PBKDF2-SHA256 hash (600 000 iterations, random salt) in `auth.json` | Nobody: the password itself is never stored |
| Passkeys | Public keys only, in `auth.json`. The private key never leaves your device | – |
| Sessions | SHA-256 hashes of random tokens, in `auth.json` | – |
| Local copy on your devices | Browser storage of the installed app, for offline use | Anyone who can unlock that device |

**Nothing is sent anywhere else.** There are:

- no analytics or telemetry, and no crash reporting
- no third-party fonts, scripts, images or CDNs (the serif typeface is embedded in the binary)
- no push service: reminders are local notifications from the open app
- no update check

The Content-Security-Policy (`default-src 'self'; connect-src 'self'; …`) makes the browser enforce this: the page cannot contact any host but yours, even if someone tried to inject code.

The **only** outbound request in the whole project is optional: the installer downloads a release from GitHub when you set `HABITS_RELEASE`, and verifies its checksum.

## Protections

**Access**
- On first run the app is locked behind a one-time **setup code**, printed only in the server log and in a `0600` file. Nobody on your network can claim the app before you do.
- Password (minimum 10 characters) and/or **passkeys** (WebAuthn, verified by the server itself: origin, challenge, RP ID, user presence, signature, signature counter).
- Login rate limiting per client: after 5 failures, an exponential wait from 1 second up to 15 minutes.

**Sessions**
- Cookie `HttpOnly`, `Secure` (over HTTPS), `SameSite=Strict`, 30-day sliding expiry.
- *Settings → Security → Sign out other devices* revokes every other session. A device whose session is revoked **erases its local copy of the data** the next time it reaches the server. Only edits not yet synced are kept, so they can be sent after the next login.
- *Sign out* and *Forget this device* erase the local copy immediately.

**Requests**
- CSRF: every state-changing API call needs a custom header and a matching `Origin`.
- Request size limits, an allow-list of collections and ID formats, and a maximum document size.

**Browser headers:** strict CSP, `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: no-referrer`, `Cross-Origin-Opener-Policy`/`Resource-Policy: same-origin`, a restrictive `Permissions-Policy`, and HSTS when served over TLS.

**Process:** the systemd unit runs Habits as an unprivileged user with no capabilities, a read-only system, no access to home directories, private `/tmp` and devices, and network families limited to IP and local sockets. Check it with `systemd-analyze security habits`.

**Code:** Go standard library only (no third-party modules) and vanilla JavaScript (no npm packages), so there is no supply chain to compromise beyond Go itself.

## Limits (by design)

- **Data at rest is not encrypted.** Root on the server, or anyone with access to its disks or backups, can read it. Use disk encryption and encrypted backups if that matters to you.
- **An unlocked device with an active session** can read and change your data. Use your phone's screen lock; revoke sessions if you lose a device.
- **Without HTTPS**, traffic on your network is readable. Use HTTPS (see [docs/INSTALL.md](docs/INSTALL.md#6-https)) or keep Habits on `127.0.0.1` behind a TLS proxy.
- **Single user.** There are no accounts or roles: whoever holds the password or a passkey has full access.
- **Exposing the service to the internet is not recommended.** Use a VPN.

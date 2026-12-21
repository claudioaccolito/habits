# Habits

**Migliora dell'1% ogni giorno, sul tuo server.**

Habits è un'app gratuita e open source per costruire abitudini, basata sul metodo di *Atomic Habits* di James Clear: identità, le quattro leggi del cambiamento, la regola dei due minuti, "mai saltare due volte", l'habit stacking, la scorecard e le revisioni periodiche. Niente social, niente cloud: la installi sul tuo computer e i tuoi dati non escono mai da lì.

🇬🇧 [Read in English](README.md)

<p align="center">
  <img src="docs/screenshots/today.png" width="200" alt="Oggi">
  <img src="docs/screenshots/habit.png" width="200" alt="Dettaglio abitudine">
  <img src="docs/screenshots/insights.png" width="200" alt="Progressi">
  <img src="docs/screenshots/identity.png" width="200" alt="Identità">
</p>
<p align="center"><img src="docs/screenshots/desktop-today.png" width="820" alt="Desktop"></p>

## Perché Habits

- **Privacy by design.** L'unico server è il tuo. Niente telemetria, analytics, font esterni o CDN, servizi push o account presso terzi. Il browser parla solo con il tuo server (la Content-Security-Policy è `default-src 'self'`).
- **Un file, zero dipendenze.** Un solo binario Go di circa 7 MB, scritto solo con la libreria standard. La web app (JavaScript puro, nessun framework, nessuna build) è incorporata nel binario. Non c'è niente da installare con npm: per aggiornare basta sostituire il binario.
- **Pensata per lo smartphone.** È una PWA installabile, con tab bar in basso, vibrazioni, gesti e supporto per notch e safe area. Funziona offline e sincronizza quando torni online.
- **Italiano e inglese**, tema chiaro e scuro.

## Cosa c'è dentro

| Dal libro | Nell'app |
|---|---|
| Abitudini basate sull'identità | Scegli chi vuoi diventare: ogni azione è un **voto** per quell'identità |
| 1ª legge: rendila evidente | Intenzione di implementazione (ora + luogo), **habit stacking** ("dopo aver…"), esportazione `.ics` nel calendario, promemoria locali |
| 2ª legge: rendila attraente | Temptation bundling, rituale motivazionale |
| 3ª legge: rendila facile | **Versione da due minuti** che conta comunque, progettazione dell'ambiente, riduzione dell'attrito |
| 4ª legge: rendila soddisfacente | Ricompensa immediata, coriandoli e vibrazione, serie di giorni consecutivi, habit tracker |
| Eliminare le cattive abitudini | Le quattro leggi **invertite**: invisibile, poco attraente, difficile, insoddisfacente; la serie dei giorni in cui hai resistito |
| Mai saltare due volte | Avviso gentile dopo un giorno saltato; il secondo di fila viene evidenziato in Oggi |
| Altopiano del potenziale latente | Il grafico "linea dell'abitudine": le ripetizioni verso l'automatismo |
| 1% meglio ogni giorno | La tua curva dell'interesse composto, con la tua costanza reale confrontata con ±1% |
| Regola di Riccioli d'oro | Ti propone di alzare l'asticella quando un'abitudine diventa troppo facile (≥ 90 %) e di ridurla quando è troppo difficile |
| Scorecard delle abitudini | Elenca la tua giornata e segna ogni azione con +, = o –; trasforma un "–" in un'abitudine da eliminare |
| Contratto con te stesso | Un **patto** firmato: penalità, testimone, firma a mano, stampabile |
| Riflessione e revisione | Revisioni settimanali e annuali con domande guida e le tue statistiche |

E inoltre: una procedura guidata in 6 passi che attraversa le quattro leggi, le schede con i principi chiave del libro, esportazione e importazione in JSON, giorni di riposo, archivio e riordino delle abitudini.

## Sicurezza

- **Accesso:** con password (PBKDF2-SHA256, 600 000 iterazioni) e/o **passkey** (WebAuthn: Face ID, Touch ID, Windows Hello, chiavi di sicurezza). Il server WebAuthn è implementato direttamente nel binario.
- **Primo avvio:** l'app resta bloccata finché non inserisci un **codice di configurazione** monouso stampato nel log del server. Così nessun altro sulla tua rete può impossessarsene prima di te.
- **Sessioni:** cookie HttpOnly + Secure + SameSite=Strict, salvati come hash, con scadenza di 30 giorni rinnovata a ogni uso. Puoi disconnettere tutte le altre sessioni.
- **Protezioni:** CSRF (header dedicato + controllo dell'Origin), tentativi di accesso limitati con attesa crescente, header di sicurezza rigorosi.
- **Dati:** un file JSON (permessi `0600`) scritto in modo atomico, più backup giornalieri automatici (vengono conservati gli ultimi 30).

## Installazione

Serve una qualsiasi macchina Linux con systemd: un container LXC su Proxmox (Debian 12 è perfetta, 128 MB di RAM bastano e avanzano), una VM, un Raspberry Pi o un VPS.

### 1. Installa il servizio

**Opzione A: da una release.** Scarica il binario da GitHub e ne verifica il checksum.

```bash
git clone https://github.com/claudioaccolito/habits && cd habits
sudo HABITS_RELEASE=v1.0.0 ./deploy/install.sh
```

**Opzione B: compilando dai sorgenti.** Serve Go ≥ 1.24 sulla macchina dove compili.

```bash
git clone https://github.com/claudioaccolito/habits && cd habits
make build                       # oppure: make dist  → linux amd64/arm64/arm in ./dist
sudo ./deploy/install.sh         # usa ./habits
```

L'installer:

- crea l'utente di sistema `habits`
- installa `/usr/local/bin/habits`
- scrive `/etc/habits/habits.env`
- installa un'unità systemd con restrizioni di sicurezza
- stampa l'indirizzo e il **codice di configurazione**

Si configura con variabili d'ambiente:

| Variabile | Predefinito | |
|---|---|---|
| `HABITS_PORT` | `8080` | Porta |
| `HABITS_LISTEN` | `0.0.0.0` | Indirizzo di ascolto (`127.0.0.1` se il proxy è sulla stessa macchina) |
| `HABITS_ORIGIN` | – | Indirizzo pubblico, es. `https://habits.home.lan` |
| `HABITS_DATA` | `/var/lib/habits` | Cartella dei dati |

Esempio: `sudo HABITS_ORIGIN=https://habits.home.lan HABITS_LISTEN=127.0.0.1 ./deploy/install.sh`

### 2. Metti HTTPS davanti (serve per le passkey e per installare l'app)

I browser permettono passkey e service worker solo in HTTPS. La soluzione più semplice è [Caddy](https://caddyserver.com) con la sua CA interna. Vedi [`deploy/Caddyfile.example`](deploy/Caddyfile.example):

```caddy
habits.home.lan {
	tls internal
	reverse_proxy 127.0.0.1:8080
}
```

Poi aggiungi queste righe in `/etc/habits/habits.env` e lancia `systemctl restart habits`:

```bash
HABITS_ORIGIN=https://habits.home.lan
HABITS_TRUST_PROXY=true
```

C'è anche un [esempio per nginx](deploy/nginx.conf.example). Habits può anche servire TLS da solo, con `HABITS_TLS_CERT` e `HABITS_TLS_KEY`.

> **Per usarla fuori casa** senza esporre nulla, usa una VPN come WireGuard o Tailscale. Aprire porte sul router non serve e non è consigliato.

### 3. Primo accesso

1. Apri l'indirizzo.
2. Inserisci il codice di configurazione: lo trovi in `journalctl -u habits` e in `/var/lib/habits/setup-code.txt`.
3. Scegli una password.
4. In **Impostazioni → Sicurezza**, aggiungi una passkey.
5. Sul telefono, usa *Aggiungi a schermata Home* per installare l'app.

### Docker (facoltativo)

```bash
docker build -t habits .
docker run -d --name habits -p 8080:8080 -v habits-data:/data \
  -e HABITS_ORIGIN=https://habits.home.lan -e HABITS_TRUST_PROXY=true habits
```

## Configurazione

Ogni opzione è disponibile come flag o come variabile d'ambiente (`habits -h`):

| Env | Flag | Predefinito | Descrizione |
|---|---|---|---|
| `HABITS_ADDR` | `-addr` | `:8080` | Indirizzo di ascolto |
| `HABITS_DATA` | `-data` | `./data` | Cartella dei dati |
| `HABITS_ORIGIN` | `-origin` | – | Origin pubblici, separati da virgola. Fissa l'indirizzo usato per le passkey e per il controllo CSRF |
| `HABITS_RP_ID` | `-rp-id` | host dell'origin | ID del relying party WebAuthn |
| `HABITS_TRUST_PROXY` | `-trust-proxy` | `false` | Fidati degli header `X-Forwarded-*` del tuo reverse proxy |
| `HABITS_TLS_CERT` / `HABITS_TLS_KEY` | `-tls-cert` / `-tls-key` | – | Servi HTTPS direttamente |
| `HABITS_SETUP_CODE` | `-setup-code` | casuale | Imposta in anticipo il codice di configurazione |

## Backup

Tutto si trova nella cartella dei dati (`/var/lib/habits`):

```
data.json           abitudini, check-in, revisioni…
auth.json           hash della password, passkey, sessioni
backups/            un'istantanea al giorno, conservate le ultime 30
```

Puoi fare il backup in tre modi:

- **Dall'app:** *Impostazioni → I tuoi dati → Esporta backup* scarica un file JSON. *Importa* lo ripristina, dopo aver salvato una copia dello stato attuale.
- **Dalla macchina:** copia la cartella, ad esempio `rsync -a /var/lib/habits/ backup:/habits/`. I file sono sempre scritti in modo atomico, quindi una copia non è mai a metà.
- **Proxmox:** lo snapshot o il backup dell'LXC la include automaticamente.

## Manutenzione

```bash
journalctl -u habits -f                  # log
systemctl restart habits                 # dopo aver modificato /etc/habits/habits.env
sudo HABITS_RELEASE=vX.Y.Z ./deploy/install.sh   # aggiornamento (configurazione e dati restano)
sudo -u habits habits -data /var/lib/habits -reset-password   # password dimenticata
```

`-reset-password` rimuove password, passkey e sessioni ma lascia intatte le tue abitudini. Al riavvio del servizio viene stampato un nuovo codice di configurazione.

## Sviluppo

```bash
make test                     # go vet + go test (include un autenticatore WebAuthn software)
HABITS_DATA=./data go run .   # http://localhost:8080
```

Il frontend è in `web/`, scritto come moduli ES semplici. Modifichi, ricompili e ricarichi: non c'è un bundler. Le icone si generano con `go run ./tools/iconsgen`.

## Licenza

[MIT](LICENSE). Habits non è affiliata a James Clear né agli editori di *Atomic Habits*. Se il metodo ti è utile, compra il libro.

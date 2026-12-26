# Habits

**Costruisci abitudini migliori, un giorno alla volta. I dati restano tuoi.**

Habits è un'app gratuita e open source per costruire abitudini, basata sul metodo di *Atomic Habits* di James Clear: identità, le quattro leggi del cambiamento, la regola dei due minuti, "mai saltare due volte", l'habit stacking, la scorecard e le revisioni periodiche. Niente social e niente account: la apri nel browser e i dati restano su quel dispositivo, oppure usi un tuo piccolo server per sincronizzare i dispositivi.

🇬🇧 [Read in English](README.md)

<p align="center">
  <img src="docs/screenshots/today.png" width="200" alt="Oggi">
  <img src="docs/screenshots/habit.png" width="200" alt="Dettaglio abitudine">
  <img src="docs/screenshots/insights.png" width="200" alt="Progressi">
  <img src="docs/screenshots/identity.png" width="200" alt="Identità">
</p>
<p align="center">
  <img src="docs/screenshots/desktop-today.png" width="410" alt="Desktop, light">
  <img src="docs/screenshots/desktop-dark.png" width="410" alt="Desktop, dark">
</p>

## Due modi di usarla

| | **Nel browser** (predefinito) | **Con un tuo server** (facoltativo) |
|---|---|---|
| Per iniziare | Apri la pagina e installala sul telefono | Installi un programma su una macchina Linux |
| I tuoi dati | Solo in quel browser, su quel dispositivo | Sul tuo server, con una copia su ogni dispositivo |
| Più dispositivi | Nessuna sincronizzazione: ognuno ha i suoi dati | Sincronizzati |
| Backup | Esporti un file; l'app te lo ricorda ogni mese | Automatici ogni giorno, più l'esportazione |
| Accesso | Nessuno: chi sblocca il dispositivo vede i dati | Password e passkey |

L'app è la stessa. Per passare da un modo all'altro, esporta un backup da una parte e importalo dall'altra.

## Perché Habits

- **Privacy by design.** Niente account, telemetria, analytics o CDN. Il browser parla solo con l'indirizzo da cui è servita l'app (la Content-Security-Policy è `default-src 'self'`). I dettagli sono in [SECURITY.md](SECURITY.md).
- **Un file, zero dipendenze.** Un solo binario Go di circa 7 MB, scritto solo con la libreria standard. La web app (JavaScript puro, nessun framework, nessuna build) è incorporata nel binario. Non c'è niente da installare con npm: per aggiornare basta sostituire il binario.
- **Pensata per lo smartphone.** È una PWA installabile, con tab bar in basso, vibrazioni, gesti e supporto per notch e safe area. Funziona offline e sincronizza quando torni online.
- **Una giornata che si vede.** Oggi è una serie di archi: ogni abitudine accende il suo, nel suo colore, e una giornata perfetta lascia un arco dorato nella tua settimana. Toni caldi, niente pubblicità, niente assilli.
- **Italiano e inglese**, tema chiaro e scuro.

## Cosa c'è dentro

| Dal libro | Nell'app |
|---|---|
| Abitudini basate sull'identità | Scegli chi vuoi diventare: ogni azione è un **voto** per quell'identità |
| 1ª legge: rendila evidente | Intenzione di implementazione (ora + luogo), **habit stacking** ("dopo aver…"), esportazione `.ics` nel calendario, promemoria locali |
| 2ª legge: rendila attraente | Temptation bundling, rituale motivazionale |
| 3ª legge: rendila facile | **Versione da due minuti** che conta comunque, progettazione dell'ambiente, riduzione dell'attrito |
| 4ª legge: rendila soddisfacente | Riscontro immediato (un arco che si disegna, una vibrazione), serie di giorni consecutivi, habit tracker |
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

Senza server non c'è un accesso da proteggere né un servizio da attaccare da remoto; i punti qui sotto riguardano il server.

- **Accesso:** con password (PBKDF2-SHA256, 600 000 iterazioni) e/o **passkey** (WebAuthn: Face ID, Touch ID, Windows Hello, chiavi di sicurezza), verificate direttamente dal binario.
- **Primo avvio:** l'app resta bloccata finché non inserisci un **codice di configurazione** monouso, che compare solo sul tuo server.
- **Sessioni:** cookie HttpOnly, Secure e SameSite=Strict, salvati come hash. Revocare una sessione cancella anche la copia locale dei dati su quel dispositivo.
- **Servizio:** gira con un utente senza privilegi, isolato da systemd, e per impostazione predefinita ascolta solo su `127.0.0.1`.

Il modello completo, limiti compresi, è in [SECURITY.md](SECURITY.md).

## Installazione

### Senza server

I file in `web/` sono l'app completa: pubblicali su qualsiasi hosting statico con HTTPS. Su GitHub fai un fork del repository, scegli *Settings → Pages → Source: GitHub Actions* ed esegui il workflow `pages`; l'app compare su `https://<tuo-utente>.github.io/habits/`.

- **Su iPhone e iPad aggiungi la pagina alla schermata Home prima di iniziare.** Safari può cancellare i dati dei siti che non apri da una settimana, e l'app installata non vede quelli inseriti in Safari.
- Esporta un backup ogni tanto: cancellare i dati del browser elimina anche le abitudini.
- Le pagine pubblicate sotto lo stesso dominio condividono l'archivio del browser. Se ci pubblicano anche altre persone, usa un dominio separato.

### Con un tuo server

**→ Guida passo per passo: [docs/INSTALL.it.md](docs/INSTALL.it.md)** ([English](docs/INSTALL.md)). Copre la creazione del container LXC su Proxmox, cosa cambia l'installer riga per riga, HTTPS con Caddy, Tailscale o un tuo dominio, backup, aggiornamenti e problemi comuni.

In breve, su una macchina Debian/Ubuntu con systemd:

```bash
git clone https://github.com/claudioaccolito/habits && cd habits
less deploy/install.sh                                     # leggilo prima: è corto
sudo ./deploy/install.sh --dry-run                         # mostra il piano, non cambia nulla
sudo HABITS_RELEASE=v1.0.0 ./deploy/install.sh             # installa una release (checksum verificato)
# oppure: make build && sudo ./deploy/install.sh           # compila dai sorgenti (Go ≥ 1.24)
```

L'installer mostra cosa farà e chiede conferma prima di farlo. Crea l'utente di sistema `habits`, installa `/usr/local/bin/habits`, scrive `/etc/habits/habits.env` (mai sovrascritto negli aggiornamenti) e un'unità systemd isolata, poi stampa l'indirizzo e il **codice di configurazione**. `--uninstall` rimuove il servizio ma conserva i tuoi dati.

Le passkey e l'installazione dell'app sul telefono richiedono **HTTPS**: vedi [docs/INSTALL.it.md → HTTPS](docs/INSTALL.it.md#6-https). Per usarla fuori casa usa una VPN, non aprire porte.

### Docker (facoltativo)

```bash
docker build -t habits .
docker run -d --name habits -p 127.0.0.1:8080:8080 -v habits-data:/data \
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

Tutto si trova in `/var/lib/habits`: `data.json` (le tue abitudini), `auth.json` (hash della password, passkey, sessioni) e `backups/` (un'istantanea al giorno, conservate le ultime 30). Fai il backup del container, copia la cartella, oppure usa *Impostazioni → I tuoi dati → Esporta backup* nell'app. Ripristino e reset della password sono in [docs/INSTALL.it.md → Backup e ripristino](docs/INSTALL.it.md#9-backup-e-ripristino).

## Sviluppo

```bash
make test                     # go vet + go test (include un autenticatore WebAuthn software)
HABITS_DATA=./data go run .   # http://localhost:8080
```

Il frontend è in `web/`, scritto come moduli ES semplici. Modifichi, ricompili e ricarichi: non c'è un bundler. Le icone si generano con `go run ./tools/iconsgen`. Il carattere è [Fraunces](https://github.com/undercasetype/Fraunces) (SIL Open Font License), incorporato nel binario.

## Licenza

[MIT](LICENSE). Habits non è affiliata a James Clear né agli editori di *Atomic Habits*. Se il metodo ti è utile, compra il libro.

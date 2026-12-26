# Installare Habits

Guida completa, passo per passo, per installare Habits sul tuo server: un container LXC su Proxmox, una VM, un Raspberry Pi o qualsiasi Debian/Ubuntu con systemd.

🇬🇧 [English version](INSTALL.md)

> Questa guida serve solo se vuoi **sincronizzare più dispositivi** con un tuo server. Per usare Habits su un solo dispositivo il server non serve: vedi [il README](../README.it.md#senza-server).

**Indice**

1. [Prima di iniziare](#1-prima-di-iniziare)
2. [Creare il container LXC (Proxmox)](#2-creare-il-container-lxc-proxmox)
3. [Procurarsi il programma](#3-procurarsi-il-programma)
4. [Lanciare l'installer](#4-lanciare-linstaller)
5. [Cosa fa l'installer, riga per riga](#5-cosa-fa-linstaller-riga-per-riga)
6. [HTTPS](#6-https)
7. [Primo accesso](#7-primo-accesso)
8. [Aggiornare](#8-aggiornare)
9. [Backup e ripristino](#9-backup-e-ripristino)
10. [Disinstallare](#10-disinstallare)
11. [Problemi comuni](#11-problemi-comuni)
12. [Checklist di sicurezza](#12-checklist-di-sicurezza)

---

## 1. Prima di iniziare

**Cosa ti serve**

- Una macchina Linux con **systemd** (Debian 12 o Ubuntu 22.04+ consigliati).
- Accesso **root** (o `sudo`).
- Risorse: Habits occupa circa 15 MB di RAM e 10 MB di disco. Un container con 256 MB di RAM e 2 GB di disco è più che sufficiente.

**Cosa NON serve:** database, Docker, Node.js, account esterni, connessione a internet dopo l'installazione.

**Come funziona, in breve.** Habits è un unico file eseguibile che contiene server e app. Gira come servizio di sistema, con un utente dedicato senza privilegi, e salva i tuoi dati in una cartella che solo quell'utente può leggere. Il browser parla solo con il tuo server: nessun dato esce dalla tua rete.

```
 telefono / PC ──HTTPS──▶ reverse proxy (Caddy) ──HTTP locale──▶ habits :8080 ──▶ /var/lib/habits
```

---

## 2. Creare il container LXC (Proxmox)

Salta questa sezione se hai già una macchina pronta.

Dalla shell del nodo Proxmox:

```bash
# 1. Aggiorna l'elenco dei template e scarica Debian 12
pveam update
pveam available --section system | grep debian-12
pveam download local debian-12-standard_<versione>_amd64.tar.zst   # il nome esatto è quello mostrato sopra

# 2. Crea il container (cambia 120 con un ID libero)
pct create 120 local:vztmpl/debian-12-standard_<versione>_amd64.tar.zst \
  --hostname habits --memory 256 --cores 1 \
  --rootfs local-lvm:2 \
  --net0 name=eth0,bridge=vmbr0,ip=dhcp \
  --unprivileged 1 --features nesting=1 --onboot 1

# 3. Avvialo ed entra
pct start 120
pct enter 120
```

Due note sulle opzioni:

- `--unprivileged 1`: il root del container non è root sull'host. Tienilo così, è più sicuro.
- `--features nesting=1`: serve perché il servizio usa le protezioni di systemd (sandbox). Senza, l'avvio può fallire con `status=226/NAMESPACE` (vedi [Problemi comuni](#11-problemi-comuni)).

Dentro il container, aggiorna il sistema e installa i pochi strumenti necessari:

```bash
apt update && apt full-upgrade -y
apt install -y git curl ca-certificates
```

> Consiglio: in Proxmox, assegna al container un **IP fisso** (o una prenotazione DHCP sul router). Ti servirà per il reverse proxy e il nome DNS.

---

## 3. Procurarsi il programma

Scarica il repository: contiene l'installer, il file di servizio e gli esempi di configurazione.

```bash
cd /opt
git clone https://github.com/claudioaccolito/habits
cd habits
```

Poi scegli **una** delle tre strade per avere l'eseguibile.

### Strada A: release già compilata (la più semplice)

Non serve fare nulla adesso: al passo 4 imposterai `HABITS_RELEASE=vX.Y.Z` e l'installer scaricherà da GitHub il binario per la tua architettura, **verificandone il checksum SHA-256** prima di installarlo. Le versioni disponibili sono nella pagina *Releases* del repository.

### Strada B: compilare sul tuo computer e copiare (nessun download sul server)

Sul tuo computer, con Go ≥ 1.24:

```bash
git clone https://github.com/claudioaccolito/habits && cd habits
make dist          # crea dist/habits-linux-amd64, -arm64, -arm e SHA256SUMS
```

Copia il file giusto nel container. Da Proxmox:

```bash
pct push 120 dist/habits-linux-amd64 /opt/habits/habits --perms 0755
```

oppure via rete: `scp dist/habits-linux-amd64 root@IP-DEL-CONTAINER:/opt/habits/habits`.

### Strada C: compilare nel container

Debian 12 ha una versione di Go troppo vecchia. Installa Go 1.24 o successivo dal sito ufficiale. Su go.dev/dl trovi il nome dell'ultima versione e il suo checksum:

```bash
GO=go1.24.x.linux-amd64.tar.gz               # sostituisci con il nome esatto da go.dev/dl
curl -fsSLO https://go.dev/dl/$GO
sha256sum $GO                                # confrontalo con quello pubblicato su go.dev/dl
rm -rf /usr/local/go && tar -C /usr/local -xzf $GO
export PATH=$PATH:/usr/local/go/bin
make build                                   # crea ./habits
```

---

## 4. Lanciare l'installer

**Leggi lo script prima di eseguirlo.** È corto e commentato: `less deploy/install.sh`. Non eseguire mai script scaricati con `curl … | bash`, né questo né altri.

Per prima cosa guarda il piano, **senza modificare nulla**:

```bash
sudo ./deploy/install.sh --dry-run
```

L'output è simile a questo:

```
Habits — install plan
  binary     file /opt/habits/habits (make build) → /usr/local/bin/habits
  service    /etc/systemd/system/habits.service (user habits, sandboxed)
  listen     127.0.0.1:8080   proxy headers trusted: false
  data       /var/lib/habits
  settings   /etc/habits/habits.env (new)
dry run: nothing changed
```

Se va bene, installa. L'installer ripete il piano e chiede conferma:

```bash
# Strada A (release):
sudo HABITS_RELEASE=v1.0.0 ./deploy/install.sh

# Strade B e C (./habits presente):
sudo ./deploy/install.sh
```

### Le impostazioni dell'installer

Si passano come variabili d'ambiente davanti al comando. Sono tutte facoltative.

| Variabile | Predefinito | A cosa serve |
|---|---|---|
| `HABITS_PORT` | `8080` | Porta su cui Habits ascolta |
| `HABITS_LISTEN` | `127.0.0.1` | Indirizzo di ascolto. Lascia `127.0.0.1` se il reverse proxy è **nello stesso** container (più sicuro: Habits non è raggiungibile dalla rete). Usa `0.0.0.0` solo se il proxy è su **un'altra** macchina |
| `HABITS_ORIGIN` | – | L'indirizzo con cui aprirai l'app, es. `https://habits.casa.lan`. Necessario per le passkey |
| `HABITS_PROXY` | `true` se ORIGIN è https | Fidati degli header `X-Forwarded-*` inviati dal tuo reverse proxy |
| `HABITS_DATA` | `/var/lib/habits` | Cartella dei dati |
| `HABITS_BINARY` | – | Percorso di un eseguibile già pronto |
| `HABITS_RELEASE` | – | Versione da scaricare da GitHub, es. `v1.0.0` |

E le opzioni:

| Opzione | Effetto |
|---|---|
| `--dry-run` / `-n` | Mostra cosa farebbe, non modifica nulla |
| `--yes` / `-y` | Non chiede conferma (per script e automazioni) |
| `--uninstall` | Rimuove servizio ed eseguibile, **conserva i dati** |
| `--uninstall --purge` | Rimuove anche dati, impostazioni e utente (chiede una seconda conferma) |
| `--help` | Mostra l'aiuto |

Esempio completo, con Caddy nello stesso container:

```bash
sudo HABITS_ORIGIN=https://habits.casa.lan ./deploy/install.sh
```

Alla fine l'installer stampa l'indirizzo e il **codice di configurazione** monouso:

```
Habits is running.
  Open        https://habits.casa.lan
  Setup code  QWMB-D8NC-UPAX   one time only, to create your password
```

---

## 5. Cosa fa l'installer, riga per riga

Niente di nascosto. Ecco ogni modifica al sistema:

| Passo | Cosa fa | Perché |
|---|---|---|
| Controlli | Verifica di essere root, la presenza di systemd e che porta, indirizzo, percorso, origin e versione siano valori sensati | Fermarsi subito, prima di toccare qualcosa |
| Piano | Mostra cosa farà e chiede conferma | Nessuna sorpresa |
| 1. Eseguibile | Copia il programma in `/usr/local/bin/habits` (proprietario root, permessi `0755`). Con `HABITS_RELEASE` lo scarica da GitHub via HTTPS e ne verifica lo SHA-256; se non corrisponde, si ferma | L'utente del servizio non può modificare il proprio eseguibile |
| 2. Utente | Crea l'utente di sistema `habits`: senza shell, senza password, senza home | Il servizio non gira mai come root |
| 2. Dati | Crea `/var/lib/habits` con permessi `0700` (solo `habits` può entrare) | Nessun altro utente della macchina legge i tuoi dati |
| 3. Impostazioni | Scrive `/etc/habits/habits.env` (root:habits, `0640`) **solo se non esiste**. Agli aggiornamenti successivi non lo tocca | Le tue modifiche non vengono mai sovrascritte |
| 4. Servizio | Installa `/etc/systemd/system/habits.service`, lo abilita all'avvio e lo (ri)avvia. Se non parte, mostra il log e si ferma | Riavvio automatico, avvio al boot |
| Fine | Stampa indirizzo, codice di configurazione e dove trovare log e dati | |

**Rete.** L'unico accesso a internet è il download della release, e solo se usi `HABITS_RELEASE`. Habits, una volta in funzione, **non apre nessuna connessione verso l'esterno**.

**Il servizio è isolato** (vedi [`deploy/habits.service`](../deploy/habits.service)). systemd lo esegue con:

- `ProtectSystem=strict` e `ReadWritePaths`: può scrivere solo nella cartella dei dati
- `ProtectHome`: non vede le home degli utenti
- `PrivateTmp` e `PrivateDevices`
- `NoNewPrivileges` e `CapabilityBoundingSet=` vuoto: nessun privilegio, nemmeno ottenibile
- `RestrictAddressFamilies`: solo IPv4, IPv6 e socket locali
- `MemoryDenyWriteExecute`, `SystemCallArchitectures=native` e altre restrizioni del kernel

Puoi controllare il livello di isolamento con `systemd-analyze security habits`.

---

## 6. HTTPS

Le **passkey** e l'**installazione dell'app sul telefono** funzionano solo in HTTPS (è una regola dei browser). Senza HTTPS puoi comunque usare Habits con la password, ma solo in una rete di cui ti fidi.

Scegli una di queste tre soluzioni.

### Opzione 1: Caddy con certificato locale (tutto in casa, nessun servizio esterno)

Nello stesso container:

```bash
apt install -y caddy
cp /opt/habits/deploy/Caddyfile.example /etc/caddy/Caddyfile
nano /etc/caddy/Caddyfile      # metti il tuo nome, es. habits.casa.lan
systemctl reload caddy
```

Il Caddyfile minimo:

```caddy
habits.casa.lan {
	tls internal
	reverse_proxy 127.0.0.1:8080
}
```

Poi:

1. **DNS:** fai puntare `habits.casa.lan` all'IP del container. Puoi farlo dal router, da Pi-hole o da AdGuard Home (record "DNS locale"), oppure nel file `hosts` dei tuoi dispositivi.
2. **Fidati del certificato:** Caddy ha creato una piccola autorità di certificazione (CA) privata. Installa il suo certificato radice sui tuoi dispositivi, una volta sola. Il file è `/var/lib/caddy/.local/share/caddy/pki/authorities/local/root.crt`, e puoi copiarlo con `pct pull 120 <percorso> root.crt`.
   - **iPhone/iPad:** invialo a te stesso (AirDrop o email) e installa il profilo. Poi vai in *Impostazioni → Generali → Info → Impostazioni certificati attendibili* e attiva la fiducia completa.
   - **Android:** *Impostazioni → Sicurezza → Crittografia e credenziali → Installa un certificato → Certificato CA*.
   - **macOS:** apri il file in *Accesso Portachiavi* e scegli *Fidati sempre*.
   - **Windows:** `certmgr.msc` → *Autorità di certificazione radice attendibili*.
3. **Collega Habits al proxy:** in `/etc/habits/habits.env` imposta queste righe, poi lancia `systemctl restart habits`:
   ```bash
   HABITS_ORIGIN=https://habits.casa.lan
   HABITS_TRUST_PROXY=true
   ```

### Opzione 2: un tuo dominio con certificato Let's Encrypt

Se hai un dominio (es. `esempio.it`), puoi ottenere un certificato valido ovunque, senza installare nulla sui dispositivi, con la verifica via DNS: il servizio resta raggiungibile solo dalla tua rete.

Serve Caddy compilato con il plugin del tuo provider DNS (vedi *caddyserver.com/download*), oppure il proxy che già usi nel tuo homelab, come Nginx Proxy Manager o Traefik.

> **Privacy:** ogni certificato pubblico viene registrato nei *Certificate Transparency log*, che sono pubblici. Chiunque può vedere che `habits.esempio.it` esiste, ma non il contenuto. Se preferisci non rivelare nemmeno il nome, usa un certificato wildcard (`*.esempio.it`).

### Opzione 3: Tailscale

Se usi già Tailscale, nel container lancia:

```bash
tailscale serve --bg 8080
```

Ottieni un indirizzo `https://habits.<tuo-tailnet>.ts.net` con un certificato valido, raggiungibile solo dai tuoi dispositivi. Il traffico è cifrato end-to-end. I server di coordinamento di Tailscale vedono solo i metadati dei dispositivi, non i tuoi dati. Imposta `HABITS_ORIGIN` su quell'indirizzo.

### Accesso da fuori casa

Usa una **VPN**: WireGuard, Tailscale o la VPN del tuo router. **Non aprire porte** sul router verso Habits: non serve, e una VPN espone molto meno.

---

## 7. Primo accesso

1. Apri l'indirizzo (es. `https://habits.casa.lan`).
2. Inserisci il **codice di configurazione**. L'installer l'ha stampato; altrimenti lo trovi:
   ```bash
   journalctl -u habits | grep -i "setup code"
   cat /var/lib/habits/setup-code.txt
   ```
   Finché non lo inserisci, nessuno può prendere possesso dell'app, nemmeno chi è nella tua rete. Il file viene cancellato appena imposti la password.
3. Scegli una **password**: almeno 10 caratteri, meglio una frase lunga.
4. Vai in **Impostazioni → Sicurezza → Aggiungi passkey**: da quel momento entri con Face ID, impronta o Windows Hello.
5. Sul telefono, installa l'app:
   - **iPhone (Safari):** *Condividi → Aggiungi a schermata Home*.
   - **Android (Chrome):** *menu → Installa app*.

---

## 8. Aggiornare

```bash
cd /opt/habits
git pull
sudo HABITS_RELEASE=vX.Y.Z ./deploy/install.sh   # oppure: make build && sudo ./deploy/install.sh
```

L'aggiornamento sostituisce solo l'eseguibile e il file di servizio. **Impostazioni e dati restano dove sono.** Prima di aggiornare, un backup non fa mai male (vedi sotto).

---

## 9. Backup e ripristino

Tutto ciò che conta è in `/var/lib/habits`:

| File | Contenuto |
|---|---|
| `data.json` | abitudini, check-in, identità, revisioni, patti, impostazioni dell'app |
| `auth.json` | hash della password, passkey, sessioni attive |
| `backups/` | una copia di `data.json` al giorno, conservate le ultime 30 |

I file sono scritti in modo atomico, quindi una copia fatta in qualsiasi momento è coerente.

### Fare un backup

- **Proxmox:** includi il container nei *Backup* pianificati (Datacenter → Backup). È il metodo più semplice e copre tutto.
- **Copia della cartella:**
  ```bash
  tar -C /var/lib -czf habits-$(date +%F).tar.gz habits
  ```
- **Dall'app:** *Impostazioni → I tuoi dati → Esporta backup* scarica un file JSON con tutti i dati (senza password e passkey).

> I dati non sono cifrati sul disco: chi ha accesso root alla macchina o ai backup può leggerli. Conserva i backup in un posto sicuro, possibilmente cifrato (es. un datastore PBS cifrato o un archivio `age`/`gpg`).

### Ripristinare

```bash
systemctl stop habits
tar -C /var/lib -xzf habits-AAAA-MM-GG.tar.gz      # oppure copia un file da backups/ su data.json
chown -R habits:habits /var/lib/habits
systemctl start habits
```

In alternativa, dall'app: *Impostazioni → I tuoi dati → Importa backup*. Prima di importare, Habits salva una copia dello stato attuale.

### Password dimenticata

```bash
sudo -u habits /usr/local/bin/habits -data /var/lib/habits -reset-password
systemctl restart habits
journalctl -u habits | grep -i "setup code"
```

Il comando rimuove password, passkey e sessioni. **Le abitudini restano intatte.** Al riavvio viene stampato un nuovo codice di configurazione.

---

## 10. Disinstallare

```bash
sudo ./deploy/install.sh --uninstall           # rimuove servizio ed eseguibile, CONSERVA i dati
sudo ./deploy/install.sh --uninstall --purge   # cancella anche dati e impostazioni (doppia conferma)
```

---

## 11. Problemi comuni

**Vedere i log**

```bash
systemctl status habits
journalctl -u habits -n 50 --no-pager
```

**`status=226/NAMESPACE` all'avvio (LXC)**

Il container non permette la sandbox di systemd. Hai due soluzioni:

- Attiva *nesting*: `pct set 120 --features nesting=1`, poi riavvia il container.
- Oppure, in `/etc/systemd/system/habits.service`, commenta le righe `PrivateDevices`, `ProtectKernel*`, `ProtectClock`, `ProtectHostname` e `RestrictNamespaces`. Poi lancia `systemctl daemon-reload && systemctl restart habits`.

**"Passkey non disponibile" o errore di origine**

- Le passkey richiedono HTTPS e un `HABITS_ORIGIN` **identico** all'indirizzo nella barra del browser: stesso schema, nome e porta.
- Dopo aver cambiato `HABITS_ORIGIN`, le passkey già registrate con un altro nome non funzionano più. Registrale di nuovo.

**Il login dice "Troppi tentativi"**

È la protezione contro gli attacchi a forza bruta: aspetta qualche minuto. L'attesa cresce a ogni tentativo sbagliato.

**La porta è occupata**

Cambia `HABITS_ADDR` in `/etc/habits/habits.env` (es. `127.0.0.1:8090`), aggiorna anche il reverse proxy e lancia `systemctl restart habits`.

**L'app non si aggiorna sul telefono**

Chiudila del tutto e riaprila: il service worker scarica la nuova versione al primo avvio.

---

## 12. Checklist di sicurezza

- [ ] Habits ascolta su `127.0.0.1` (proxy nello stesso container) o solo sulla rete locale
- [ ] Nessuna porta aperta sul router; accesso da fuori solo via VPN
- [ ] HTTPS attivo e `HABITS_ORIGIN` impostato
- [ ] Una password lunga e almeno una passkey
- [ ] Backup automatici del container, conservati in modo sicuro
- [ ] Sistema aggiornato (`apt update && apt upgrade`, oppure `unattended-upgrades`)
- [ ] Ogni tanto, in *Impostazioni → Sicurezza*, usa *Disconnetti altri dispositivi* se hai perso un telefono

Per il modello di sicurezza completo e per segnalare una vulnerabilità, vedi [SECURITY.md](../SECURITY.md).

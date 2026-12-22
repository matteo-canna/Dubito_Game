# Liar's Bar — 3D Multiplayer Demo (macOS / Web3D)

Prototipo 3D multiplayer ispirato a **Liar's Bar** (*Liar's Deck* + *Devil's Deck*), costruito con **Three.js + Node.js + Socket.IO + WebRTC Audio Spaziale 3D**.

## Avvio Rapido

```bash
# 1. Compila il client 3D (una sola volta o dopo modifiche)
npm run build

# 2. Avvia il server multiplayer (serve sia gioco che multiplayer sulla porta 3000)
npm start
```

Poi apri nel browser: **http://localhost:3000**

Per testare subito da solo sul tuo Mac, apri **2 o 3 schede** di `http://localhost:3000`, crea una stanza nella prima scheda ed entra con il codice nelle altre!

## Giocare con Amici (anche via QR Code 📱)

Dentro la Lobby trovi la scheda **📱 Invita con QR Code** (e il tasto **📱 QR** anche durante la partita): i tuoi amici inquadrano il QR con la fotocamera del telefono/tablet/PC e accedono subito al tuo tavolo!

### 1. Sulla stessa rete Wi-Fi (LAN — pronto subito)
Avvia `npm start`: la scheda **📱 Invita con QR Code** rileva automaticamente l'indirizzo IP Wi-Fi del tuo Mac (`http://192.168.x.x:3000/?room=ABCD`) e genera il QR Code scansionabile da qualsiasi telefono sullo stesso Wi-Fi.

### 2. Online con amici a distanza (4G/5G / Internet)
Hai due modi semplicissimi:
- **Deploy gratuito da GitHub su Render.com** (il file `render.yaml` è già pronto nella repo): collega questa repo su [render.com](https://render.com) → ottieni un link HTTPS fisso `https://liars-bar-3d-demo.onrender.com` che genera automaticamente il QR Code online per tutti!
- **Oppure Tunnel temporaneo dal tuo Mac** (senza aprire porte sul router):
  ```bash
  # Con Cloudflare Tunnel (gratuito, senza account)
  cloudflared tunnel --url http://localhost:3000
  ```
  Incolla il link `https://xxxx.trycloudflare.com` nella tab **🌐 Online** della scheda QR Code: il QR si aggiorna all'istante!

## App Desktop Nativa per macOS (`.app`)

Puoi avviare o impacchettare il gioco come **vera applicazione macOS** (con server multiplayer + QR Code integrati e icona sul Dock):

```bash
# Avvia la finestra nativa Electron in sviluppo
npm run electron:dev

# Crea il bundle nativo macOS (release/mac/Liar's Bar.app)
npm run build:mac
```

Trascina poi `release/mac/Liar's Bar.app` nella cartella **Applicazioni** o sul **Dock** del tuo Mac!

## Comandi di Gioco
- **Muovi il mouse**: guarda naturalmente intorno al tavolo (gli amici vedono la tua testa girarsi in 3D!)
- **Tasto destro + trascina** (o trascina col dito su telefono): ruota la testa per fissare gli altri giocatori (doppio click resetta)
- **Liar's Deck**: click sinistro sulle carte 3D (o nella barra in basso) → **Invio** per giocare, **Spazio / L** per chiamare `LIAR!`
- **Liar's Dice**: **👀 Sbircia Bicchiere** per guardare i tuoi 5 dadi 3D (`1 ★` = Jolly), scegli quantità × faccia → **Invio** per rilanciare, **CHIAMA LIAR!** o **🎯 SPOT ON!** (2 fiale di veleno = eliminato)
- **Tasti `1` `2` `3` `4`**: Emote 3D al tavolo (✊ Sbatti pugno, 🫵 Sospetta, 😈 Risata beffarda, 😰 Panico)
- **V**: attiva/disattiva microfono (Voice Chat Spaziale 3D con lip-sync) • **M**: Musica Jazz Noir • **F**: Contatore FPS

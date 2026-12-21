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

## Comandi di Gioco
- **Muovi il mouse**: guarda naturalmente intorno al tavolo (gli amici vedono la tua testa girarsi in 3D!)
- **Tasto destro + trascina**: ruota la testa fino a fissare i giocatori alla tua sinistra/destra (doppio click resetta)
- **Click sinistro sulle carte 3D**: seleziona 1–3 carte (o la *Carta del Diavolo* da sola)
- **Invio** / **GIOCA CARTE**: lancia le carte coperte sul tavolo
- **Spazio** o **L** / **CHIAMA LIAR!**: accusa il giocatore precedente
- **V**: attiva/disattiva il microfono (Voice Chat Spaziale 3D con lip-sync della mascella)

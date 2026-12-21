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

## Giocare con Amici

### Sulla stessa rete Wi-Fi (LAN)
Avvia `npm start`: nel terminale e dentro la Lobby comparirà l'indirizzo locale del tuo Mac (es. `http://192.168.1.42:3000/?room=ABCD`). Invialo ai tuoi amici su Mac, Windows o iPad: entrano subito dal browser!

### Online con amici a distanza (senza aprire porte sul router)
Puoi esporre temporaneamente la porta `3000` con un tunnel HTTPS gratuito (necessario anche affinché i browser remoti attivino il microfono WebRTC):
```bash
# Con Cloudflare Tunnel (gratuito, senza account)
brew install cloudflared
cloudflared tunnel --url http://localhost:3000
```
Condividi il link `https://xxxx.trycloudflare.com` generato da Cloudflare con i tuoi amici!

## Comandi di Gioco
- **Muovi il mouse**: guarda naturalmente intorno al tavolo (gli amici vedono la tua testa girarsi in 3D!)
- **Tasto destro + trascina**: ruota la testa fino a fissare i giocatori alla tua sinistra/destra (doppio click resetta)
- **Click sinistro sulle carte 3D**: seleziona 1–3 carte (o la *Carta del Diavolo* da sola)
- **Invio** / **GIOCA CARTE**: lancia le carte coperte sul tavolo
- **Spazio** o **L** / **CHIAMA LIAR!**: accusa il giocatore precedente
- **V**: attiva/disattiva il microfono (Voice Chat Spaziale 3D con lip-sync della mascella)

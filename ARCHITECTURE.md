# Dubito! — Architettura

## Stato e regole

Il server Node.js mantiene in memoria una `GameRoom` per codice e associa ogni socket a un solo tavolo. In [server/gameEngine.js](server/gameEngine.js) il server distribuisce le carte, convalida le mosse e decide gli esiti. [server/botAI.js](server/botAI.js) sceglie le azioni dei bot usando le stesse regole dei giocatori. Tipi di carta, fasi, personaggi e posti sono definiti in [shared/constants.js](shared/constants.js).

| Fase | Transizione |
| --- | --- |
| `LOBBY` | Si entra, si sceglie il personaggio e l’host può cambiare le regole o avviare con 2–4 posti occupati. |
| `DEALING` | Se esce il primo giocatore, il turno passa al prossimo posto attivo e le mani restano invariate. |
| `PLAYING` | Il giocatore di turno gioca 1–3 carte oppure contesta. Il campo `mustChallenge` impone la contestazione all’ultimo giocatore con carte. |
| `REVEALING` | Il server svela l’ultima giocata e compila la coda della roulette. |
| `ROULETTE` | Si risolve un esito alla volta, poi si apre un nuovo round o si conclude la partita. |
| `MATCH_OVER` | L’host può tornare in lobby oppure chiedere la rivincita se restano almeno due giocatori. |

Il posto appartiene alla connessione corrente. Se esce l’host, passa il ruolo a un altro partecipante umano. Quando l’ultimo umano lascia il tavolo, il server annulla timer e attività dei bot. La riconnessione apre una nuova sessione.

## Rete

[server/index.js](server/index.js) serve `dist/` tramite Express. In sviluppo Vite inoltra `/api` e `/socket.io` al server. Per le richieste Socket.IO che includono `Origin`, host e porta devono corrispondere a `Host`. Un reverse proxy deve preservare questo header e supportare WebSocket. L’endpoint `GET /api/server-info` espone gli indirizzi LAN solo per richieste locali dirette fuori produzione.

| Funzione | Eventi Socket.IO |
| --- | --- |
| Ingresso e uscita | `room:create`, `room:createSolo`, `room:join`, `room:leave` |
| Configurazione | `room:addBot`, `room:removeBot`, `room:selectCharacter`, `room:toggleDevilMode` |
| Partita | `room:start`, `room:rematch`, `room:returnLobby`, `room:state` |
| Mosse del client | `game:playCards`, `game:challenge` |
| Eventi del server | `game:roundStart`, `game:cardsPlayed`, `game:challenged`, `game:roulette`, `game:matchOver` |
| Presenza e chat | `player:look`, `chat:send`, `chat:message`, `system:notice` |
| Voce | `rtc:ready`, `rtc:peerReady`, `rtc:peerLeft`, `rtc:offer`, `rtc:answer`, `rtc:ice`, `rtc:mute` |

Ogni umano riceve uno stato individuale tramite `room:state`. Solo `yourHand` contiene le sue carte. Gli avversari espongono il conteggio e il numero di tentativi di roulette. Prima della rivelazione, `lastPlay` contiene solo autore e numero di carte. Il server inoltra i messaggi diretti di segnalazione WebRTC solo fra partecipanti dello stesso tavolo.

## Client e risorse 3D

- [main.js](client/src/main.js) gestisce lobby, inviti, comandi e riconnessione. Carica la scena prima di abilitare l’ingresso e importa la libreria QR all’apertura della scheda. I nomi sono testo. La chat mantiene al massimo 100 messaggi e si svuota all’uscita.
- [pubScene.js](client/src/pubScene.js) gestisce ambiente, visuale in prima persona, carte, luci ed effetti Three.js. [characterBuilder.js](client/src/characterBuilder.js) anima gli avatar e sincronizza gli effetti con il round.
- [cardTextures.js](client/src/cardTextures.js) genera le mappe dei materiali con Canvas. [meshResources.js](client/src/meshResources.js) distingue le risorse condivise dalle geometrie e dai materiali che si possono liberare quando si rimuove un oggetto.
- [soundEngine.js](client/src/soundEngine.js) sintetizza gli effetti. [voiceChat.js](client/src/voiceChat.js) gestisce i peer WebRTC e l’audio spaziale via Web Audio.

## Modelli Blender

Il progetto include quattro personaggi (`scubby`, `foxy`, `bristle`, `toar`) e cinque oggetti (`revolver`, `whiskey_glass`, `whiskey_bottle`, `ashtray`, `cage_lamp`). Il caricatore dei personaggi usa i nodi `TorsoMesh`, `HeadMesh` e `JawMesh`.

Per rigenerare gli asset con Blender 4.5 LTS esegui dalla radice del progetto il comando seguente. Lo script riscrive i sorgenti modificabili in `blender/sources/` e i GLB distribuiti in `client/public/models/`.

```sh
blender --background --factory-startup --python blender/generate_assets.py
```

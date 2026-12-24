# Dubito!

Gioco di bluff in 3D ambientato in un locale clandestino del 1924, o sulla terrazza dello stesso palazzo. Si gioca nel browser o nell'app per macOS, da 2 a 12 persone o da soli contro i bot, in italiano o in inglese.

**Prova subito contro i bot:** https://matteo-canna.github.io/Dubito_Game/

## I tre giochi

- **Carte e revolver.** Il tavolo chiede assi, re o regine. Posi da 1 a 3 carte coperte e giuri che sono quelle giuste. Chi non ti crede grida «Dubito!»: chi perde il confronto preme il grilletto. Con la Carta del Diavolo c'è una trappola nel mazzo.
- **Dadi e veleno.** Ognuno ha 5 dadi sotto il bicchiere. Si punta su quanti dadi uguali ci sono in tutto il tavolo; l'uno vale come jolly. Chi sbaglia beve. Con «Esatto!» fai bere tutti gli altri.
- **Il bicchiere.** Due dadi sotto un bicchiere che gira. Li guardi solo tu e dichiari un numero: chi segue ci crede, tira e deve superarlo, oppure dubita. Il 21 batte tutto.

La voce **Impara giocando** apre una partita guidata per ognuno dei tre; le regole complete sono in **Regole**.

Fra le regole ci sono la **partita lampo**, tre colpi nel tamburo e 15 secondi a mossa, e i **colpi di scena**: ogni tanto un giro cambia legge (doppio rischio, verso contrario, dieci secondi, mano aperta, un rischio cancellato). I bot hanno un carattere, che si vede accanto al nome: bugiardo nato, diffidente, onesto, spericolato, calcolatore.

## Avvio

Serve Node.js 22.12 o più recente.

```bash
npm install
npm run build
npm start
```

Poi apri http://localhost:3000.

Per lavorare sul codice con ricarica automatica usa `npm run dev` (client su http://localhost:5173).

## Giocare con gli amici

Da **Gioca con gli amici** scegli se questo schermo **gioca** o **fa da spettatore**, poi premi **Crea la partita**: compare un codice QR. Chi lo inquadra col telefono sceglie nome e personaggio ed entra, fino a 12 persone. Fino a 4 si gioca a un tavolo; da 5 in su, alla partenza, scegli fra tavolo unico e più tavoli con finale. Chi arriva a partita iniziata guarda e si siede alla prossima.

Se il Mac fa da spettatore, i telefoni mostrano solo carte, giocatori e pulsanti e si aprono subito; il Mac passa da solo al tavolo dove si dubita e tiene un codice QR in un angolo per chi arriva tardi. Se il collegamento da internet cade, il Mac mostra un codice nuovo: chi lo inquadra tocca il proprio nome e ritrova posto e carte.

- **Dall'app per Mac:** il codice funziona da qualsiasi rete, senza account. L'app apre un collegamento temporaneo con [cloudflared](https://github.com/cloudflare/cloudflared) (Cloudflare, licenza Apache 2.0), che scarica al primo uso. Il traffico della partita passa da Cloudflare, l'indirizzo cambia ogni volta che riapri l'app e chiunque abbia il link può entrare. Il Mac deve restare acceso con il gioco aperto. Se il collegamento non riesce, il codice vale per chi è sulla stessa rete Wi‑Fi.
- **Dal server avviato con `npm start`:** il codice vale per la stessa rete Wi‑Fi. I browser però concedono il microfono solo su indirizzi `https://`, quindi lì la chat vocale funziona solo sul computer che ospita. Per giocare a distanza:
  - Render: `render.yaml` è pronto, basta collegare la repository.
  - Tunnel temporaneo: `cloudflared tunnel --url http://localhost:3000`, poi apri il gioco dal link che ti viene dato.

La versione su GitHub Pages gira tutta nel browser: solo bot.

Chi apre il tavolo può scegliere le regole, renderlo pubblico, silenziare o allontanare qualcuno. Con più di 4 posti si può giocare un torneo: tavoli da 4 in contemporanea, tabellone e finale fra i vincitori.

Finché la stanza resta aperta il gioco tiene la **classifica della serata**: 3 punti a chi vince, 1 a chi arriva secondo, il doppio in finale. A fine partita lo schermo che fa da spettatore rivede da solo il **momento decisivo** al rallentatore; dagli altri computer c'è un pulsante.

Chi perde la connessione ha tre minuti per riprendere il suo posto.

## Comandi

| Tasto | Azione |
| --- | --- |
| Clic su una carta, poi `Invio` | Gioca le carte scelte, o fai la puntata |
| `L` o `Spazio` | «Dubito!» |
| Trascina, o tasto destro del mouse | Guardati intorno |
| `C` | Rimetti la visuale al centro |
| `1` `2` `3` `4` | Gesti |
| `V` / `T` / `M` | Microfono / chat / musica |

## App per macOS

Scarica il file `.zip` dalla [pagina delle versioni](https://github.com/matteo-canna/Dubito_Game/releases/latest), aprilo e sposta l'app in Applicazioni. Va bene per i Mac Intel e Apple, da macOS 13. L'app non è firmata con un certificato Apple: la prima volta macOS può bloccarla, e si autorizza da Impostazioni di Sistema, Privacy e sicurezza, «Apri comunque».

Poi si aggiorna da sola: scarica la nuova versione mentre giochi e la usa dalla volta dopo, oppure subito se premi l'avviso nella schermata iniziale. Fino alla 2.3 si chiamava «Liar's Bar»: chi aggiorna trova il nome nuovo dopo aver chiuso il gioco una volta.

Per provarla dal codice:

```bash
npm run electron:dev
```

```bash
npm run build:mac
```

Il secondo comando crea l'app nella cartella `release/`.

## Impostazioni del server

Tutte facoltative, come variabili d'ambiente.

| Variabile | Predefinito | A cosa serve |
| --- | --- | --- |
| `PORT` | `3000` | Porta |
| `MAX_ROOMS` | `500` | Tavoli aperti insieme |
| `RECONNECT_GRACE_MS` | `180000` | Quanto resta riservato il posto di chi perde la connessione |
| `ALLOWED_ORIGINS` | vuoto | Altri siti che possono collegarsi, separati da virgola |
| `TURN_URL`, `TURN_USERNAME`, `TURN_CREDENTIAL` | vuoto | Server TURN per la voce, quando le reti bloccano il collegamento diretto |

## Test

```bash
npm test
```

Come è fatto il progetto: [ARCHITECTURE.md](ARCHITECTURE.md).

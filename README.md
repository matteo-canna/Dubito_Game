# Dubito!

Gioco di carte e bluff in 3D per 2–4 giocatori. Puoi creare un tavolo con gli amici, riempire i posti liberi con bot oppure iniziare subito una partita contro tre bot.

## Avvio locale

Servono Node.js 24 con npm e un browser con WebGL 2 attivo. I modelli 3D sono già inclusi.

```sh
npm ci
npm run build
npm start
```

Apri [localhost sulla porta 3000](http://localhost:3000). Per provare il multiplayer da un solo computer, crea una stanza nella prima scheda e usa il codice di quattro caratteri nelle altre.

## Come si gioca

1. Scegli un personaggio. L’host può aggiungere bot e attivare la **Carta del Diavolo** prima di avviare la partita.
2. Ogni round comincia con cinque carte a testa. Il tavolo indica il valore da dichiarare, a scelta casuale tra assi, re e regine. I jolly valgono sempre.
3. Al tuo turno gioca da una a tre carte coperte oppure premi **Dubito!** per contestare l’ultima giocata. Se sei l’ultimo con carte in mano devi contestare.
4. Chi ha bluffato, o chi ha contestato a torto, affronta la roulette. La Carta del Diavolo si gioca da sola e, se contestata, manda alla roulette tutti gli avversari ancora in gioco. Vince l’ultimo giocatore rimasto.

| Azione | Comando |
| --- | --- |
| Guardarsi intorno | Muovi il mouse o trascina col tasto destro. Fai doppio clic per tornare al centro. |
| Selezionare le carte | Tocca le carte in basso o fai clic su quelle in 3D. |
| Giocare la selezione | **Gioca carte** o **Invio** |
| Contestare | **Dubito!**, **D** o **Spazio** |
| Mostrare o nascondere gli FPS | **F** |
| Attivare o disattivare la voce | **V** |

Con il focus su un pulsante, Invio e Spazio azionano quel pulsante. Puoi scegliere il personaggio con Tab e Invio.

## Invitare gli amici

Il link e il QR sono disponibili in **lobby**. Apri **Invita con QR Code** e condividi il link oppure fai scansionare il codice. Il parametro `?room=ABCD` precompila l’invito.

- **Sulla stessa rete** apri il gioco da localhost sul computer che ospita la partita e scegli l’indirizzo LAN raggiungibile dagli altri dispositivi. Il firewall deve consentire la porta del gioco.
- **Su Internet** usa l’indirizzo HTTPS del servizio. Nella scheda Online puoi impostare anche l’URL pubblico di un tunnel. Per il microfono i browser richiedono un contesto sicuro, come HTTPS o localhost.

Se perdi la connessione, il posto viene liberato e torni all’ingresso con il codice già compilato. Puoi rientrare quando il tavolo è in lobby e ha posti liberi. Se esce l’ultimo giocatore umano, il server chiude la stanza.

## Sviluppo e verifiche

Dopo `npm ci`, esegui `npm run dev` e apri [il client Vite](http://localhost:5173). Vite inoltra le richieste API e Socket.IO al server sulla porta 3000.

| Comando | Verifica |
| --- | --- |
| `npm test` | Tutti i test automatici |
| `npm run test:unit` | Regole, simulazioni deterministiche, caricamento dei GLB, animazioni e risorse della scena |
| `npm run test:network` | Client Socket.IO reali su un server locale con porta assegnata dal sistema |
| `npm run build` | Compilazione del client in `dist/` |

## Pubblicazione su Render

Il file [render.yaml](render.yaml) configura un servizio Node denominato `dubito`. Usa `npm ci --include=dev && npm run build` per installare anche Vite in fase di build, poi `npm start` per servire sia il client sia il multiplayer sulla porta `PORT`. Usa l’URL assegnato da Render per gli inviti.

Le stanze risiedono in memoria su una singola istanza. Un riavvio del servizio interrompe le partite. Pubblica client e server insieme e ricarica le schede già aperte dopo un aggiornamento del protocollo.

Consulta [l’architettura](ARCHITECTURE.md) per gli eventi di rete e la generazione dei modelli Blender.

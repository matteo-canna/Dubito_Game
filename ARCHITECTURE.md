# Dubito! — Architettura

## Stato e regole

Il server Node.js tiene in memoria una `GameRoom` per codice; ogni stanza ha uno o più `TableEngine`. In [server/gameEngine.js](server/gameEngine.js) il server distribuisce le carte, convalida le mosse e decide gli esiti. [server/botAI.js](server/botAI.js) sceglie le azioni dei bot, con tre livelli di bravura, vedendo solo ciò che vedrebbe un giocatore; il `temper` di un bot sposta quanto mente, dubita e parla. [server/evening.js](server/evening.js) tiene la classifica della serata, che dura quanto la stanza. Carte, fasi, personaggi, limiti delle regole e posti sono in [shared/constants.js](shared/constants.js).

| Fase | Transizione |
| --- | --- |
| `LOBBY` | Si entra, si sceglie il personaggio; chi ha aperto il tavolo cambia le regole o avvia con almeno 2 giocatori. |
| `DEALING` | Se esce il primo giocatore, il turno passa al prossimo posto attivo e le mani restano invariate. |
| `PLAYING` | Chi è di turno gioca, punta o dubita. `mustCallLiar` obbliga a dubitare l'ultimo giocatore con carte. Allo scadere del tempo gioca il banco. |
| `REVEALING` | Il server svela carte o dadi e prepara la coda degli esiti. |
| `ROULETTE`, `POISON` | Un esito alla volta, poi nuovo giro o fine partita. |
| `MATCH_OVER` | Riepilogo, rivincita, ritorno in sala o finale del torneo. |

Il risultato di un colpo arriva nello stato solo quando l'animazione è finita: fino a quel momento il giocatore è `dying` e nessun client può anticipare l'esito.

Nel gioco del bicchiere (`CUP`) `cup.stage` dice che cosa si aspetta da chi è di turno: `DECLARE` un numero più alto, `ANSWER` se crederci o dubitare. I dadi arrivano solo a chi li ha tirati, in `yourCup`. `CUP_VALUES` elenca i numeri dal più debole al più forte.

Un colpo di scena (`TWISTS`) si estrae all'inizio di un giro e sta in `twist`. Per aggiungerne uno: la voce in `TWISTS`, l'effetto nel motore, le traduzioni.

Il posto appartiene a un token, non alla connessione. Chi cade ha `RECONNECT_GRACE_MS` per tornare con `room:resume`; se riapre lo stesso posto altrove, vince l'ultima finestra. Quando se ne va l'ultima persona la stanza si chiude. Chi arriva a partita iniziata può guardare, e si siede alla partita successiva.

Se cade il collegamento da internet cambia indirizzo e il token resta sulla pagina vecchia. Chi ospita manda `room:hold`, che ferma i turni degli assenti; chi inquadra il codice nuovo chiede `room:lostSeats` e riprende il proprio posto con `room:reclaim`. Vale solo per i posti scollegati dei tavoli privati: chi ha il codice può scegliere uno di quei nomi.

## Rete

[server/index.js](server/index.js) serve `dist/` e gestisce i posti. I comandi di gioco sono in [server/roomCommands.js](server/roomCommands.js), condivisi con [client/src/localSocket.js](client/src/localSocket.js): è lo stesso motore che gira nel browser per le partite senza server (GitHub Pages, partita guidata, assenza di rete). Tutto ciò che `localSocket.js` importa deve quindi funzionare anche in un browser.

Ogni evento passa da un unico punto che applica i limiti di frequenza, risponde sempre con `{ ok, error }` e non lascia uscire eccezioni. Sono accettate le connessioni dallo stesso host, dalla pagina GitHub Pages e da `ALLOWED_ORIGINS`. Un reverse proxy deve conservare l'intestazione `Host` e supportare WebSocket.

| Funzione | Eventi |
| --- | --- |
| Ingresso e uscita | `room:create`, `room:createSolo`, `room:join`, `room:quickMatch`, `room:resume`, `room:lostSeats`, `room:reclaim`, `room:leave`, `rooms:list` |
| Gestione del tavolo | `room:setRules`, `room:setGameMode`, `room:setMaxPlayers`, `room:setTableLayout`, `room:addBot`, `room:fillBots`, `room:kick`, `room:silence`, `room:hostPlays`, `room:hold`, `room:botTemper`, `room:resetEvening` |
| Partita | `room:start`, `room:rematch`, `room:returnLobby`, `room:startFinal`, `room:fastForward`, `room:spectateTable`, `room:autoTable` |
| Mosse | `game:playCards`, `game:placeBid`, `game:callLiar`, `game:callSpotOn`, `game:declareCup`, `game:believeCup` |
| Dal server | `room:state`, `room:kicked`, `room:replaced`, `game:roundStart`, `game:cardsPlayed`, `game:bidPlaced`, `game:liarCalled`, `game:diceReveal`, `game:cupDeclared`, `game:cupRolled`, `game:cupReveal`, `game:roulette`, `game:poison`, `game:matchOver`, `game:autoPlayed` |
| Presenza e chat | `player:look`, `player:emote`, `chat:send`, `chat:message`, `system:notice` |
| Voce | `rtc:offer`, `rtc:answer`, `rtc:ice`, `rtc:mute`, `rtc:peerLeft` |

`room:state` è individuale: solo `yourHand`, `yourDice` e `yourCup` contengono carte e dadi di chi lo riceve.

## Client

- [main.js](client/src/main.js) tiene lo stato, collega eventi, suoni e animazioni e sceglie la schermata.
- [titleView.js](client/src/titleView.js), [lobbyView.js](client/src/lobbyView.js), [hudView.js](client/src/hudView.js) e [panels.js](client/src/panels.js) disegnano le schermate con il piccolo aiuto di [dom.js](client/src/dom.js). Nomi e messaggi entrano sempre come testo, mai come HTML.
- [eveningView.js](client/src/eveningView.js) disegna classifica e tabellone. [replay.js](client/src/replay.js) annota l'ultimo dubbio di ogni tavolo e il colpo che chiude la partita, poi li fa recitare di nuovo alla scena; lo schermo comune riceve quegli eventi anche dai tavoli che non sta mostrando.
- [net.js](client/src/net.js) nasconde la differenza fra server e motore locale e riprende il posto dopo una caduta.
- [i18n.js](client/src/i18n.js): l'italiano è la chiave, l'inglese sta in [i18nEn.js](client/src/i18nEn.js). Un test fallisce se manca una traduzione. Le scritte disegnate dentro le texture 3D restano in italiano.
- [profile.js](client/src/profile.js): statistiche, obiettivi e premi, salvati solo nel browser.
- [voiceChat.js](client/src/voiceChat.js): WebRTC da persona a persona, con la voce che arriva dal posto a sedere.
- [client/public/sw.js](client/public/sw.js): il gioco si installa e funziona senza rete contro i bot.

## App per macOS e nuove versioni

- [main.cjs](electron/main.cjs) apre la finestra e il server interno; [updater.cjs](electron/updater.cjs) cerca l'ultima release, la scarica, ne controlla l'impronta e la installa alla chiusura o quando si preme l'avviso.
- L'app si chiama Dubito!, ma il programma dentro il pacchetto resta `Liar's Bar` (`executableName`): è il nome che le versioni fino alla 2.3 riavviano dopo l'aggiornamento. Per lo stesso motivo [old-helper.cjs](build/old-helper.cjs) aggiunge una copia del programma di supporto col nome vecchio. Anche `name` e `appId` non si toccano, perché da lì dipendono i dati salvati. La cartella `Liar's Bar.app` diventa `Dubito!.app` alla prima chiusura.
- Per pubblicare una versione cambia il numero in `package.json`, `package-lock.json`, `shared/constants.js` e `client/public/version.json`: un test fallisce se non coincidono. All'unione in `main`, [mac.yml](.github/workflows/mac.yml) crea l'app universale, la prova su un Mac Apple e uno Intel con [mac-update.mjs](test/mac/mac-update.mjs) e pubblica la release. La prova su Intel è obbligatoria; quella su Apple può mancare solo se GitHub non ha Mac liberi ([ready.mjs](test/mac/ready.mjs)).

## Scena 3D

- [lightScene.js](client/src/lightScene.js) ha gli stessi comandi di `pubScene.js` senza grafica 3D. Il gioco parte sempre da qui; `pubScene.js` si carica a parte e sul telefono solo se nessuno schermo comune mostra già il tavolo.
- [turnAlert.js](client/src/turnAlert.js) avvisa chi gioca in rete quando è il suo turno.
- [pubScene.js](client/src/pubScene.js) gestisce visuale, carte, dadi ed effetti; [stage.js](client/src/stage.js) il locale, [terrace.js](client/src/terrace.js) la terrazza (`setVenue` passa dall'uno all'altra) e [regulars.js](client/src/regulars.js) i clienti sullo sfondo.
- [characterBuilder.js](client/src/characterBuilder.js) monta gli avatar dai nodi `TorsoMesh`, `HeadMesh`, `JawMesh`, `LeftArmMesh`, `RightArmMesh` e `LegsMesh` e tiene gli oggetti che passano di mano. Il tuo personaggio è uno di loro: in prima persona vedi le sue braccia.
- [rig.js](client/src/rig.js) dà uno scheletro ai modelli mentre il gioco parte: calcola i pesi, porta le mani dove serve (cinematica inversa) e chiude le dita.
- [avatarMotion.js](client/src/avatarMotion.js) contiene le pose, i gesti e il carattere di ognuno. Per aggiungere un gesto: la durata in `LENGTH`, la posa in `perform()`. `client/dev/motion.html` lo mostra fotogramma per fotogramma.
- [table.js](client/src/table.js) piega il modulo dritto `table_rail` attorno al panno: i tavoli più grandi hanno più moduli. [tableLife.js](client/src/tableLife.js) fa volare le carte e sobbalzare gli oggetti; [placeSetting.js](client/src/placeSetting.js) crea bicchieri, proiettili e veleno, una mesh ciascuno.
- [cardTextures.js](client/src/cardTextures.js) e [decoTextures.js](client/src/decoTextures.js) disegnano le texture con Canvas.
- [meshResources.js](client/src/meshResources.js) distingue le risorse condivise da quelle da liberare quando si toglie un oggetto.

## Modelli Blender

I sorgenti modificabili sono in `blender/sources/`, i GLB distribuiti in `client/public/models/`.

I personaggi e gli animali del locale si scolpiscono in [blender/cast.py](blender/cast.py), [blender/nuovi.py](blender/nuovi.py) e [blender/extras.py](blender/extras.py); tavolo, revolver e bussolotto in [blender/tavolo.py](blender/tavolo.py). Lo script riscrive `.blend` e `.glb`:

```sh
pip install bpy scikit-image scipy
```

```sh
python blender/build_cast.py scubby
```

Senza nomi li rigenera tutti. Dopo ogni modifica ai modelli cambia `assetVersion` in `characterBuilder.js`. Gli altri oggetti di scena si rigenerano con:

```sh
blender --background --factory-startup --python blender/generate_assets.py
```

I ritratti dell'interfaccia (`client/public/portraits/`) sono foto dei modelli: `client/dev/portraits.html`, servita da Vite, mostra ogni personaggio nella posa giusta.

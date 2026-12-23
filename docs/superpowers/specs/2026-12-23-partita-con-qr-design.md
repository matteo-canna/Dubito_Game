# Partita dal Mac con codice QR

## Obiettivo

Creare una partita dall'app per Mac, mostrare un QR e far entrare i telefoni da qualsiasi rete. Il Mac gioca o fa da spettatore. Fino a 4 persone un tavolo; oltre, si chiede se stare a un tavolo unico o dividersi.

## Approcci

- **Collegamento temporaneo dal Mac (scelto).** L'app avvia un Quick Tunnel di Cloudflare verso il server che ha già dentro. Nessun account e indirizzo `https`, quindi sui telefoni si può usare anche il microfono. Limiti: nessuna garanzia di servizio, indirizzo nuovo a ogni avvio, 200 richieste contemporanee, il Mac deve restare acceso.
- **Server fisso su Render.** Indirizzo stabile e indipendente dal Mac, ma serve un account e il piano gratuito si addormenta dopo 15 minuti. Resta possibile con `render.yaml`.
- **Collegamento diretto fra dispositivi.** Scartato: su molte reti mobili non passa senza un server di appoggio.

## Scelte

- `electron/tunnel.cjs` scarica una versione fissata di cloudflared al primo uso e la avvia solo se l'impronta coincide con quella pubblicata nella release. Si chiude con l'app.
- Se il collegamento non riesce o cade, il QR passa all'indirizzo della rete Wi‑Fi e compare «Riprova».
- Il computer spettatore è uno spettatore con `screen: true`: comanda la stanza, non occupa posti, non si siede alla rivincita, non riceve carte.
- La stanza nasce con 12 posti. La disposizione viaggia insieme al comando di partenza o di rivincita, così la scelta e l'avvio sono un'unica operazione.
- Gli indirizzi della rete di casa si comunicano solo a chi apre il gioco da `localhost`.
- I file si inviano compressi: un telefono scarica circa 9 MB invece di 14.

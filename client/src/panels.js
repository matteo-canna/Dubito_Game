import QRCode from 'qrcode';
import { APP_VERSION_LABEL, BOT_TEMPERS, CHARACTERS, GAME_MODES, GAME_PHASES, TABLE_LAYOUTS, TWISTS, splitTables } from '../../shared/constants.js';
import { FELT_STYLES, BACK_STYLES, getBackPreview } from './decoTextures.js';
import { ACHIEVEMENTS, isUnlocked } from './profile.js';
import { h, icon, iconButton, isPhone, portrait, choice, toggle, field } from './dom.js';
import { t, tServer, getLang, LANGUAGES } from './i18n.js';
import { modeFace } from './titleView.js';

export const QUALITIES = { high: 'Alta', balanced: 'Equilibrata', turbo: 'Leggera' };

/** Finestra modale: <dialog> nativo, quindi fuoco e tasto Esc li gestisce il browser. */
export function openModal(title, content, { wide = false, onClose = null, footer = null } = {}) {
  document.querySelectorAll('dialog.modal').forEach((d) => d.close());
  const dialog = h('dialog', { class: `modal ${wide ? 'modal-wide' : ''}`, 'aria-label': title });
  dialog.append(
    h('header', { class: 'modal-head' }, h('h2', {}, title), iconButton('close', t('Chiudi'), () => dialog.close())),
    h('div', { class: 'modal-body' }, content),
    ...(footer ? [h('footer', { class: 'modal-foot' }, footer)] : [])
  );
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => { dialog.remove(); onClose?.(); });
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}

export const isModalOpen = () => Boolean(document.querySelector('dialog[open]'));

export function confirmModal(title, text, action, onConfirm) {
  const dialog = openModal(title, h('p', {}, text), {
    footer: [
      h('button', { type: 'button', class: 'btn', onClick: () => dialog.close() }, t('Annulla')),
      h('button', { type: 'button', class: 'btn btn-red', onClick: () => { dialog.close(); onConfirm(); } }, action)
    ]
  });
}

/* ---------- Impostazioni ---------- */

function slider(label, value, { min = 0, max = 100, step = 1, unit = '%' }, onInput) {
  const out = h('output', {}, `${value}${unit}`);
  const input = h('input', {
    type: 'range', min: String(min), max: String(max), step: String(step), 'aria-label': label,
    onInput: () => { out.textContent = `${input.value}${unit}`; onInput(Number(input.value)); }
  });
  input.value = String(value);
  return h('div', { class: 'slider' }, h('span', { class: 'field-label' }, label), out, input);
}

const SHORTCUTS = [
  ['1 2 3 4', 'Gesti: pugno, sospetto, risata, panico'],
  ['Invio', 'Gioca le carte scelte o fai la puntata'],
  ['L, Spazio', 'Chiama «Dubito!»'],
  ['C', 'Rimetti la visuale al centro'],
  ['V', 'Accendi o spegni il microfono'],
  ['T', 'Apri la chat'],
  ['M', 'Accendi o spegni la musica'],
  ['Esc', 'Chiudi la finestra aperta o apri le impostazioni']
];

export function openSettings(app) {
  const s = app.settings;
  const set = (patch) => app.applySettings({ ...s, ...Object.assign(s, patch) });
  const rebuild = () => openSettings(app);
  openModal(t('Impostazioni'), [
    h('section', {}, h('h3', {}, t('Suono')),
      toggle(t('Musica jazz'), s.musicEnabled, (v) => { app.sound.startAmbience(); set({ musicEnabled: v }); }),
      slider(t('Volume musica'), s.musicVolume, {}, (v) => set({ musicVolume: v })),
      toggle(t('Effetti sonori'), s.sfxEnabled, (v) => set({ sfxEnabled: v })),
      slider(t('Volume effetti'), s.sfxVolume, {}, (v) => set({ sfxVolume: v })),
      slider(t('Volume voci'), s.voiceVolume, {}, (v) => set({ voiceVolume: v }))
    ),
    h('section', {}, h('h3', {}, t('Immagine')),
      isPhone() && toggle(t('Mostra il locale in 3D'), Boolean(app.loading3d), (v) => app.setScene3d(v),
        { hint: t('Senza, il gioco si apre prima e consuma meno batteria.') }),
      app.loading3d && field(t('Qualità'), choice(t('Qualità'), Object.entries(QUALITIES).map(([value, label]) => ({ value, label: t(label) })), s.quality, (v) => { set({ quality: v }); rebuild(); }),
        t('Se il gioco va a scatti, scegli «Leggera».')),
      app.loading3d && toggle(t('Mostra i fotogrammi al secondo'), s.showFps, (v) => set({ showFps: v }))
    ),
    h('section', {}, h('h3', {}, t('Controlli')),
      toggle(t('Avvisami quando tocca a me'), s.turnAlert, (v) => set({ turnAlert: v }), { hint: t('Nelle partite con altre persone: campanello, lampo e vibrazione, se il telefono la permette.') }),
      slider(t('Velocità dello sguardo'), s.sensitivity, { min: 0.4, max: 2, step: 0.1, unit: '×' }, (v) => set({ sensitivity: v })),
      h('p', { class: 'muted' }, t('Per guardarti intorno trascina sullo schermo, o col tasto destro del mouse.')),
      h('dl', { class: 'keys' }, SHORTCUTS.map(([k, d]) => [h('dt', {}, t(k)), h('dd', {}, t(d))]))
    ),
    h('section', {}, h('h3', {}, t('Lingua')),
      choice(t('Lingua'), LANGUAGES, getLang(), (v) => { app.changeLanguage(v); rebuild(); })
    ),
    h('p', { class: 'muted version' }, `Dubito! ${APP_VERSION_LABEL}`)
  ]);
}

/* ---------- Regole ---------- */

export function openRules(app) {
  openModal(t('Come si gioca'), [
    h('section', {}, h('h3', {}, t('Carte e revolver')),
      h('ol', { class: 'rules' },
        h('li', {}, t('A ogni giro il tavolo chiede una carta: assi, re o regine.')),
        h('li', {}, t('Al tuo turno posi da 1 a 3 carte coperte e dichiari che sono tutte quelle giuste. Il jolly vale sempre.')),
        h('li', {}, t('Chi viene dopo ti crede e gioca, oppure grida «Dubito!» e le carte si scoprono.')),
        h('li', {}, t('Se avevi mentito, premi tu il grilletto. Se avevi detto la verità, lo preme chi ha dubitato.')),
        h('li', {}, t('Il tamburo ha un solo proiettile: a ogni colpo a vuoto il rischio cresce. Vince l’ultimo in piedi.'))
      ),
      h('p', {}, h('strong', {}, t('Carta del Diavolo.')), ' ', t('Se è attiva, si gioca da sola. Chi la scopre dubitando fa sparare tutti gli altri, tranne chi l’ha giocata.'))
    ),
    h('section', {}, h('h3', {}, t('Dadi e veleno')),
      h('ol', { class: 'rules' },
        h('li', {}, t('Tutti lanciano 5 dadi sotto il bicchiere e vedono solo i propri.')),
        h('li', {}, t('A turno si punta su quanti dadi di un certo numero ci sono in tutto il tavolo. L’uno vale come jolly.')),
        h('li', {}, t('Ogni puntata deve alzare la quantità, oppure il numero a parità di quantità.')),
        h('li', {}, t('Se gridi «Dubito!» si alzano i bicchieri: chi ha torto beve una fiala di veleno.')),
        h('li', {}, t('Se pensi che la puntata sia precisa, chiama «Esatto!»: se indovini, bevono tutti gli altri.')),
        h('li', {}, t('All’ultima fiala si muore. Vince chi resta.'))
      )
    ),
    h('section', {}, h('h3', {}, t('Il bicchiere')),
      h('ol', { class: 'rules' },
        h('li', {}, t('Un solo bicchiere con due dadi passa di mano in mano: chi lo ha guarda sotto e dichiara un numero, vero o falso.')),
        h('li', {}, t('Il dado più alto fa le decine: 5 e 3 si legge 53. Poi vengono i doppi, da 11 a 66, e in cima a tutto il 21.')),
        h('li', {}, t('Chi lo riceve ci crede, tira e dichiara di più, oppure grida «Dubito!» e lo alza.')),
        h('li', {}, t('Se sotto c’è almeno il numero dichiarato spara chi ha dubitato, altrimenti chi ha mentito.'))
      )
    ),
    h('section', {}, h('h3', {}, t('Colpi di scena')),
      h('p', {}, t('Se li accendi nelle regole, ogni tanto un giro comincia con una sorpresa che vale fino alla fine del giro.')),
      h('ul', { class: 'rules' }, Object.values(TWISTS).map((x) => h('li', {}, h('strong', {}, `${t(x.label)}.`), ' ', t(x.hint))))
    ),
    h('section', {}, h('h3', {}, t('Tre consigli')),
      h('ul', { class: 'rules' },
        h('li', {}, t('Conta: ci sono 6 carte giuste per tipo ogni 4 giocatori, più i jolly.')),
        h('li', {}, t('Chi ha già premuto il grilletto più volte rischia di più: fallo dubitare.')),
        h('li', {}, t('Mentire con una carta sola è più credibile che con tre.'))
      )
    )
  ], {
    wide: true,
    footer: h('button', { type: 'button', class: 'btn btn-brass', onClick: (e) => { e.target.closest('dialog').close(); openTutorial(app); } }, t('Prova con la partita guidata'))
  });
}

/** La partita guidata esiste per tutti i giochi. */
export function openTutorial(app) {
  const pick = (gameMode) => h('button', { type: 'button', class: 'table-option', onClick: (e) => { e.target.closest('dialog').close(); app.startTutorial(gameMode); } },
    modeFace(gameMode));
  openModal(t('Partita guidata'), h('div', { class: 'table-options is-three' }, Object.values(GAME_MODES).map(pick)));
}

/* ---------- Profilo ---------- */

const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '–');

export function openProfile(app) {
  const p = app.profile;
  const pick = (kind, styles, preview) => h('div', { class: 'swatches', role: 'radiogroup', 'aria-label': kind === 'felt' ? t('Panno del tavolo') : t('Dorso delle carte') },
    Object.entries(styles).map(([id, style]) => {
      const open = isUnlocked(p, kind, id);
      const source = ACHIEVEMENTS.find((a) => a.gift?.[kind] === id);
      return h('button', {
        type: 'button', role: 'radio', class: `swatch swatch-${kind}`, 'aria-checked': String(p[kind] === id), disabled: !open,
        onClick: () => { app.setCosmetic(kind, id); openProfile(app); }
      }, preview(id, style), h('span', {}, t(style.label)), !open && h('small', {}, t('Premio: {title}', { title: t(source.title) })));
    }));
  const rivals = Object.entries(p.rivals).sort((a, b) => b[1].wins - a[1].wins || b[1].matches - a[1].matches).slice(0, 10);
  openModal(t('Il tuo profilo'), [
    h('section', { class: 'profile-top' },
      portrait(app.prefs.character),
      h('div', {},
        h('p', { class: 'profile-name' }, app.prefs.name || t('Senza nome')),
        h('p', {}, p.matches ? t('{wins} vittorie su {matches} partite, serie migliore {best}', { wins: p.wins, matches: p.matches, best: p.bestStreak }) : t('Nessuna partita finita: siediti e gioca la prima.'))
      )
    ),
    h('section', {}, h('h3', {}, t('Il tuo stile')),
      h('dl', { class: 'stats' },
        h('div', {}, h('dt', {}, t('Giocate con bluff')), h('dd', {}, pct(p.bluffs, p.plays))),
        h('div', {}, h('dt', {}, t('Bluff scoperti')), h('dd', {}, pct(p.caught, p.bluffs))),
        h('div', {}, h('dt', {}, t('Dubbi azzeccati')), h('dd', {}, pct(p.goodCalls, p.goodCalls + p.badCalls))),
        h('div', {}, h('dt', {}, t('Rischi corsi')), h('dd', {}, String(p.risks)))
      )
    ),
    h('section', {}, h('h3', {}, t('Obiettivi')),
      h('ul', { class: 'goals' }, ACHIEVEMENTS.map((a) => {
        const done = p.unlocked.includes(a.id);
        const [kind, id] = Object.entries(a.gift || {})[0] || [];
        const gift = kind === 'felt' ? t('Panno {name}', { name: t(FELT_STYLES[id].label) }) : kind ? t('Dorso {name}', { name: t(BACK_STYLES[id].label) }) : null;
        return h('li', { class: done ? 'done' : '' },
          h('span', { class: 'goal-seal', 'aria-hidden': 'true' }, done && icon('check')),
          h('span', {}, h('strong', {}, t(a.title)), done && h('span', { class: 'sr-only' }, ` (${t('raggiunto')})`), h('br'), t(a.text), gift && h('small', {}, t('In premio: {gift}', { gift }))));
      }))
    ),
    h('section', {}, h('h3', {}, t('Panno del tavolo')), pick('felt', FELT_STYLES, (id, style) => h('span', { class: 'felt-chip', style: { '--a': style.inner, '--b': style.edge } }))),
    h('section', {}, h('h3', {}, t('Dorso delle carte')), pick('back', BACK_STYLES, (id) => h('img', { src: getBackPreview(id), alt: '', width: '64', height: '90' }))),
    h('section', {}, h('h3', {}, t('Compagni di tavolo')),
      rivals.length
        ? h('table', { class: 'table' },
          h('thead', {}, h('tr', {}, h('th', {}, t('Nome')), h('th', {}, t('Vittorie')), h('th', {}, t('Partite')))),
          h('tbody', {}, rivals.map(([name, r]) => h('tr', {}, h('td', {}, name), h('td', {}, String(r.wins)), h('td', {}, String(r.matches))))))
        : h('p', { class: 'muted' }, t('Qui trovi la classifica delle persone con cui giochi. I bot non contano.'))
    ),
    h('p', { class: 'muted' }, t('Tutto resta salvato in questo browser.'), ' ',
      h('button', { type: 'button', class: 'link', onClick: () => confirmModal(t('Azzerare il profilo?'), t('Perdi statistiche, obiettivi e premi. Non si può annullare.'), t('Azzera profilo'), () => app.resetProfile()) }, t('Azzera profilo')))
  ], { wide: true });
}

/* ---------- Invito ---------- */

const isLocalHost = /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])$/i.test(location.hostname);
let lanBase = null;
// Collegamento da internet, solo nell'app per Mac: '' (mai chiesto), 'opening', 'open' o 'failed'.
const desktop = window.dubitoDesktop;
const tunnel = { status: '', url: '', again: false };

export async function loadServerInfo(app) {
  try {
    const url = new URL('/api/server-info', app.net.remote.io?.uri || location.origin);
    const info = await (await fetch(url)).json();
    if (Array.isArray(info.iceServers)) app.voice.iceServers = info.iceServers;
    if (isLocalHost && info.ips?.[0]) lanBase = `http://${info.ips[0]}:${location.port || info.port}`;
  } catch { /* senza informazioni dal server restano i valori predefiniti */ }
}

export function inviteUrl(code) {
  const url = new URL(tunnel.url || (lanBase ? `${lanBase}/` : location.origin + location.pathname));
  const server = new URLSearchParams(location.search).get('server');
  if (server) url.searchParams.set('server', server);
  url.searchParams.set('room', code);
  return url.toString();
}

async function openTunnel(app) {
  Object.assign(tunnel, { status: 'opening', url: '' });
  const res = await desktop.openTunnel().catch(() => ({ ok: false }));
  Object.assign(tunnel, res.ok ? { status: 'open', url: res.url } : { status: 'failed', url: '' });
  refreshInvites(app);
}

/** Se il collegamento cade, il codice già mostrato non vale più: se ne prepara subito un altro e i posti si tengono. */
export function watchTunnel(app) {
  desktop?.onTunnelDown?.(() => {
    Object.assign(tunnel, { status: '', url: '' });
    if (!app.state || app.net.isLocal) return;
    tunnel.again = true;
    app.net.emit('room:hold');
    openTunnel(app);
    if (app.state.phase === GAME_PHASES.LOBBY) {
      app.lobbyTab = 'invite';
      app.render();
    } else openInvite(app);
    refreshInvites(app);
  });
}

function refreshInvites(app) {
  for (const node of document.querySelectorAll('.invite')) node.replaceWith(inviteContent(app, node.dataset.code));
  for (const node of document.querySelectorAll('.mini-invite')) node.replaceWith(miniInvite(app, node.dataset.code));
}

/** Il codice sempre in vista sullo schermo che fa da spettatore, per chi arriva tardi. */
export function miniInvite(app, code) {
  if (desktop?.openTunnel && !tunnel.status) openTunnel(app);
  const ready = tunnel.status !== 'opening';
  return h('button', { type: 'button', class: 'mini-invite', dataset: { code }, 'aria-label': t('Invita'), onClick: () => openInvite(app) },
    ready && qrCanvas(inviteUrl(code), code, 'mini'), h('span', {}, h('strong', {}, code), h('small', {}, ready ? t('Inquadra per entrare') : t('Preparo il codice…'))));
}

const qrs = {};
function qrCanvas(link, code, place = 'card') {
  if (qrs[place]?.link === link) return qrs[place].canvas;
  const canvas = h('canvas', { class: 'qr', role: 'img', 'aria-label': t('Codice QR del tavolo {code}', { code }) });
  QRCode.toCanvas(canvas, link, { width: 640, margin: 2, color: { dark: '#1b0f0a', light: '#f6e7c4' } })
    .then(() => canvas.removeAttribute('style'), () => canvas.remove());
  qrs[place] = { link, canvas };
  return canvas;
}

export function inviteContent(app, code) {
  if (desktop?.openTunnel && !tunnel.status) openTunnel(app);
  const root = (...children) => h('div', { class: 'invite', dataset: { code } }, children);
  if (tunnel.status === 'opening') {
    return root(
      h('div', { class: 'qr qr-wait', role: 'status' }, h('p', {}, t('Preparo il codice…')), h('small', {}, t('La prima volta può servire un minuto.'))));
  }
  const link = inviteUrl(code);
  const failed = tunnel.status === 'failed';
  return root(
    qrCanvas(link, code),
    h('p', {}, tunnel.again && tunnel.url ? t('Il collegamento era caduto. Inquadrate questo codice nuovo e scegliete il vostro nome: i posti sono ancora vostri.')
      : failed ? t('Il collegamento da internet non è riuscito: con questo codice entra solo chi è sulla tua stessa rete Wi‑Fi.')
      : tunnel.url ? t('Inquadra il codice col telefono: funziona da qualsiasi rete. Il gioco deve restare aperto su questo computer.')
        : lanBase ? t('Inquadra il codice col telefono. Funziona per chi è sulla tua stessa rete Wi‑Fi.')
          : t('Inquadra il codice col telefono, oppure manda il link.')),
    h('div', { class: 'actions' },
      failed && h('button', { type: 'button', class: 'btn btn-red', onClick: () => { openTunnel(app); refreshInvites(app); } }, t('Riprova')),
      h('button', { type: 'button', class: 'btn', onClick: () => app.copy(link) }, t('Copia il link'))));
}

export function openInvite(app) {
  openModal(t('Invita al tavolo {code}', { code: app.state.code }), inviteContent(app, app.state.code), { onClose: () => { tunnel.again = false; } });
}

/* ---------- Un tavolo o più tavoli ---------- */

const tableArt = (people) => h('span', { class: 'table-art' }, Array.from({ length: people }, (_, i) => h('i', { style: { '--turn': `${i / people}turn` } })));

export function openTableChoice(people, onPick) {
  const sizes = splitTables(people);
  const option = (layout, art, title, text) => h('button', { type: 'button', class: 'table-option', onClick: () => { dialog.close(); onPick(layout); } },
    h('span', { class: 'table-arts', 'aria-hidden': 'true' }, art.map(tableArt)), h('strong', {}, title), h('small', {}, text));
  const dialog = openModal(t('Siete in {n}: come vi sedete?', { n: people }), h('div', { class: 'table-options' },
    option(TABLE_LAYOUTS.SINGLE, [people], t('Un tavolo unico'), t('Tutti insieme. La partita dura di più.')),
    option(TABLE_LAYOUTS.MULTI, sizes, t('{n} tavoli', { n: sizes.length }), t('Divisi in {sizes}, in contemporanea. Poi i vincitori giocano la finale.', { sizes: sizes.join(' + ') }))));
}

/* ---------- Scheda giocatore ---------- */

export function openPlayerCard(app, player) {
  const { state } = app;
  const ch = CHARACTERS.find((c) => c.id === player.characterId);
  const isHost = state.hostId === state.yourId;
  const temper = BOT_TEMPERS[player.temper];
  const human = !player.isBot && player.id !== state.yourId;
  const ask = async (event, payload) => {
    const res = await app.net.ask(event, payload);
    if (!res.ok) app.toast(tServer(res.error));
    document.querySelector('dialog.modal')?.close();
  };
  const hushed = app.voice.localMutes.has(player.id);
  openModal(player.name, [
    h('div', { class: 'profile-top' },
      ch && portrait(ch.id),
      h('div', {}, ch && h('p', { class: 'profile-name' }, ch.name), ch && h('p', {}, t(ch.bio)))),
    temper && (isHost && state.phase === GAME_PHASES.LOBBY
      ? field(t('Come gioca'), choice(t('Come gioca'), Object.values(BOT_TEMPERS).map((x) => ({ value: x.id, label: t(x.label), hint: t(x.hint) })), temper.id, (id) => ask('room:botTemper', { botId: player.id, temper: id }), { className: 'choice-wrap' }), t(temper.hint))
      : h('p', {}, h('strong', {}, `${t(temper.label)}.`), ' ', t(temper.hint))),
    (human || (isHost && player.id !== state.yourId)) && h('div', { class: 'actions' },
      human && h('button', { type: 'button', class: 'btn', onClick: () => { app.voice.setLocalMute(player.id, !hushed); document.querySelector('dialog.modal')?.close(); } }, hushed ? t('Riattiva la sua voce per me') : t('Silenzia la sua voce per me')),
      isHost && human && h('button', { type: 'button', class: 'btn', onClick: () => ask('room:silence', { playerId: player.id }) }, player.silenced ? t('Ridagli voce e chat') : t('Togli voce e chat a tutti')),
      isHost && h('button', { type: 'button', class: 'btn btn-red', onClick: () => ask('room:kick', { playerId: player.id }) }, t('Allontana dal tavolo')))
  ]);
}

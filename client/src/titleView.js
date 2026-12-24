import { BOT_LEVELS, CHARACTERS, GAME_MODES, RULE_LIMITS, TABLE_LAYOUTS, VENUES } from '../../shared/constants.js';
import { h, icon, portrait, choice, toggle, field } from './dom.js';
import { t, tServer } from './i18n.js';
import { openProfile, openRules, openSettings, openTutorial } from './panels.js';

const MODES = {
  DECK: { label: 'Carte e revolver', hint: 'Posa carte coperte e menti bene.' },
  DICE: { label: 'Dadi e veleno', hint: 'Punta sui dadi di tutto il tavolo.' },
  CUP: { label: 'Il bicchiere', hint: 'Due dadi che girano: dichiara sempre di più.' }
};
export const modeName = (mode) => t(MODES[mode].label);
/** Il disegno, il nome e una riga di spiegazione: uguali in ogni scelta del gioco. */
export const modeFace = (mode) => [h('span', { class: `mode-art mode-${mode.toLowerCase()}`, 'aria-hidden': 'true' }), h('strong', {}, modeName(mode)), h('small', {}, t(MODES[mode].hint))];
export const venuePicker = (rules, onChange) => field(t('Locale'), choice(t('Locale'), Object.values(VENUES).map((v) => ({ value: v.id, label: t(v.label), hint: t(v.hint) })), rules.venue, (venue) => onChange({ venue })), t(VENUES[rules.venue].hint));

export function characterPicker(selected, onPick, taken = {}) {
  return h('div', { class: 'cast', role: 'radiogroup', 'aria-label': t('Personaggio') }, CHARACTERS.map((c) => h('button', {
    type: 'button', role: 'radio', class: 'cast-card', 'aria-checked': String(c.id === selected),
    disabled: Boolean(taken[c.id]), title: taken[c.id] ? t('Già scelto da {name}', { name: taken[c.id] }) : t(c.species),
    onClick: () => c.id !== selected && onPick(c.id)
  }, portrait(c.id), h('span', { class: 'cast-name' }, c.name))));
}

const mark = () => h('span', { class: 'fan', 'aria-hidden': 'true' });

/** Regole su misura, usate sia per la partita coi bot sia in lobby. */
export function ruleControls(rules, mode, onChange, { solo = false } = {}) {
  const stepper = (key, label, format = String) => {
    const { min, max } = RULE_LIMITS[key];
    const step = key === 'turnSeconds' ? 15 : 1;
    const v = rules[key];
    const go = (d) => onChange({ [key]: Math.max(min, Math.min(max, v + d)) });
    return field(label, h('div', { class: 'stepper' },
      h('button', { type: 'button', disabled: v <= min, 'aria-label': t('Diminuisci: {label}', { label }), onClick: () => go(-step) }, icon('remove')),
      h('output', {}, format(v)),
      h('button', { type: 'button', disabled: v >= max, 'aria-label': t('Aumenta: {label}', { label }), onClick: () => go(step) }, icon('add'))));
  };
  const dice = mode === GAME_MODES.DICE;
  return [
    field(solo ? t('Avversari') : t('Bravura dei bot'),
      choice(t('Bravura dei bot'), Object.values(BOT_LEVELS).map((l) => ({ value: l.id, label: t(l.label), hint: t(l.hint) })), rules.botLevel, (v) => onChange({ botLevel: v })),
      t(BOT_LEVELS[rules.botLevel].hint)),
    toggle(t('Partita lampo'), rules.blitz, (v) => onChange({ blitz: v }), { hint: dice ? t('Una sola fiala e 15 secondi a mossa.') : t('Tre colpi nel tamburo e 15 secondi a mossa.') }),
    toggle(t('Colpi di scena'), rules.twists, (v) => onChange({ twists: v }), { hint: t('Ogni tanto un giro cambia regole: doppio rischio, verso contrario, mano aperta…') }),
    !rules.blitz && stepper('turnSeconds', t('Tempo per giocare'), (v) => (v ? t('{n} secondi', { n: v }) : t('Senza limiti'))),
    !rules.blitz && (dice ? stepper('vials', t('Fiale prima di morire')) : stepper('chambers', t('Colpi nel tamburo'))),
    mode === GAME_MODES.DECK && stepper('jokers', t('Jolly nel mazzo')),
    toggle(t('Due squadre'), rules.teams, (v) => onChange({ teams: v }), { hint: t('Vince la squadra con almeno un superstite. Serve un numero pari di giocatori, almeno 4.') })
  ];
}

export function renderTitle(app) {
  const { prefs, titlePage } = app;
  const pages = { home, solo, friends };
  return h('main', { class: 'sheet title-sheet', dataset: { page: titlePage } }, pages[titlePage](app, prefs));
}

function heading(app, title) {
  return h('header', { class: 'sheet-head' },
    h('button', { type: 'button', class: 'back', onClick: () => app.goTitle('home') }, icon('back'), t('Indietro')),
    h('h1', {}, title));
}

/** Chi rientra da un codice nuovo ritrova il posto scegliendo chi era. Si aggiorna da solo: la linea può cadere mentre si guarda. */
function lostSeats(app) {
  const list = h('ul', { class: 'faces-row' });
  const box = h('section', { class: 'lost-seats', hidden: true }, h('h2', {}, t('Eri già al tavolo?')), h('p', {}, t('Tocca il tuo nome per riprendere il posto.')), list);
  const draw = () => {
    const seats = app.lostSeats || [];
    box.hidden = !seats.length;
    list.replaceChildren(...seats.map((s) => h('li', {}, h('button', { type: 'button', onClick: () => app.reclaim(s) }, portrait(s.characterId || 'scubby'), h('span', {}, s.name)))));
  };
  const refresh = async () => {
    if (app.net.online) {
      const res = await app.net.ask('room:lostSeats', { roomCode: app.invite });
      const seats = res.seats || [];
      if (JSON.stringify(seats) !== JSON.stringify(app.lostSeats || [])) { app.lostSeats = seats; draw(); }
    }
    clearTimeout(app.lostTimer);
    if (box.isConnected) app.lostTimer = setTimeout(refresh, app.net.online ? 4000 : 500);
  };
  draw();
  setTimeout(refresh);
  return box;
}

function home(app, prefs) {
  const chosen = CHARACTERS.find((c) => c.id === prefs.character);
  const name = h('input', {
    id: 'player-name', type: 'text', maxlength: '18', autocomplete: 'nickname', placeholder: t('Come ti chiamano al tavolo?'),
    onInput: () => app.savePrefs({ name: name.value.trim() })
  });
  name.value = prefs.name;
  return [
    h('div', { class: 'logo' }, mark(), h('h1', {}, 'Dubito!'), h('p', {}, t('Bluffa, smaschera, resta in piedi.'))),
    app.invite && app.net.hasServer && lostSeats(app),
    app.update && h('button', { type: 'button', class: 'notice', onClick: () => app.applyUpdate() }, app.update.text),
    h('div', { class: 'field' }, h('label', { class: 'field-label', for: 'player-name' }, t('Il tuo nome')), name),
    h('div', { class: 'field' }, h('span', { class: 'field-label' }, t('Il tuo personaggio')),
      characterPicker(prefs.character, (id) => { app.savePrefs({ character: id }); app.sound.playCardSelect(); app.render(); }),
      h('p', { class: 'bio' }, h('strong', {}, `${chosen.name}, ${t(chosen.species).toLowerCase()}. `), t(chosen.bio))),
    h('nav', { class: 'menu' },
      app.invite && h('button', { type: 'button', class: 'btn btn-red btn-big', onClick: () => app.join(app.invite) }, t('Entra al tavolo {code}', { code: app.invite })),
      h('button', { type: 'button', class: `btn btn-big ${app.invite ? '' : 'btn-red'}`, onClick: () => app.goTitle('solo') }, t('Gioca contro i bot')),
      h('button', { type: 'button', class: 'btn btn-big', onClick: () => app.goTitle('friends') }, t('Gioca con gli amici'))),
    h('nav', { class: 'menu-small' },
      h('button', { type: 'button', class: 'link', onClick: () => openTutorial(app) }, icon('book'), app.profile.tutorialDone ? t('Partita guidata') : t('Impara giocando')),
      h('button', { type: 'button', class: 'link', onClick: () => openRules(app) }, icon('eye'), t('Regole')),
      h('button', { type: 'button', class: 'link', onClick: () => openProfile(app) }, icon('person'), t('Profilo')),
      h('button', { type: 'button', class: 'link', onClick: () => openSettings(app) }, icon('gear'), t('Impostazioni')))
  ];
}

export function modeCards(value, onPick) {
  return choice(t('Gioco'), Object.values(GAME_MODES).map((mode) => ({ value: mode, node: modeFace(mode) })), value, onPick, { className: 'mode-cards' });
}

function solo(app, prefs) {
  const set = (patch) => { app.savePrefs(patch); app.sound.playCardSelect(); app.render(); };
  const parallel = prefs.seats > 4 && prefs.layout === TABLE_LAYOUTS.MULTI;
  return [
    heading(app, t('Contro i bot')),
    modeCards(prefs.mode, (mode) => set({ mode })),
    field(t('Posti al tavolo'), choice(t('Posti al tavolo'), [2, 3, 4, 6, 8, 10, 12].map((n) => ({ value: n, label: String(n) })), prefs.seats, (seats) => set({ seats }), { className: 'choice-tight' }),
      parallel ? t('Tavoli da 4 in contemporanea: i vincitori vanno in finale.') : ''),
    prefs.seats > 4 && toggle(t('Torneo a più tavoli'), parallel, (v) => set({ layout: v ? TABLE_LAYOUTS.MULTI : TABLE_LAYOUTS.SINGLE })),
    venuePicker(prefs.rules, (patch) => set({ rules: { ...prefs.rules, ...patch } })),
    h('details', { class: 'more', open: app.rulesOpen, onToggle: (e) => { app.rulesOpen = e.target.open; } },
      h('summary', {}, t('Regole su misura')),
      prefs.mode === GAME_MODES.DECK && toggle(t('Carta del Diavolo'), prefs.devil, (devil) => set({ devil }), { hint: t('Una trappola nel mazzo: chi la scopre fa sparare tutti gli altri.') }),
      ruleControls(prefs.rules, prefs.mode, (patch) => set({ rules: { ...prefs.rules, ...patch } }), { solo: true })),
    h('div', { class: 'sheet-foot' }, h('button', { type: 'button', class: 'btn btn-red btn-big', onClick: () => app.playSolo() }, t('Siediti al tavolo')))
  ];
}

function friends(app, prefs) {
  if (!app.net.hasServer) {
    return [
      heading(app, t('Con gli amici')),
      h('p', {}, t('Questa pagina gira tutta nel tuo browser: qui giochi contro i bot, ma non può ospitare altre persone.')),
      h('p', {}, t('Per giocare insieme, uno di voi avvia il server del gioco sul proprio computer e manda il link agli altri.')),
      h('pre', { class: 'code' }, 'npm install\nnpm run build\nnpm start'),
      h('p', {}, h('a', { class: 'link', href: 'https://github.com/matteo-canna/Dubito_Game#readme', target: '_blank', rel: 'noopener' }, t('Istruzioni complete')))
    ];
  }
  const code = h('input', { id: 'room-code', class: 'code-input', type: 'text', maxlength: '4', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', placeholder: 'ABCD' });
  const list = h('ul', { class: 'rooms', 'aria-live': 'polite' });
  const refresh = async () => {
    const res = await app.net.ask('rooms:list');
    const rooms = res.rooms || [];
    list.replaceChildren(...(rooms.length ? rooms.map((r) => {
      const full = r.players >= r.maxPlayers;
      const watch = r.inMatch || full;
      return h('li', {},
        h('span', {}, h('strong', {}, r.host), h('small', {}, `${modeName(r.gameMode)}, ${t('{n} su {max}', { n: r.players, max: r.maxPlayers })}`)),
        h('button', { type: 'button', class: 'btn btn-small', onClick: () => app.join(r.code, watch) }, watch ? t('Guarda') : t('Siediti')));
    }) : [h('li', { class: 'muted' }, res.ok ? t('Nessun tavolo aperto adesso. Aprine uno tu.') : tServer(res.error))]));
  };
  refresh();
  return [
    heading(app, t('Con gli amici')),
    h('section', { class: 'host-room' },
      field(t('Questo schermo'), choice(t('Questo schermo'), [{ value: true, label: t('Gioca') }, { value: false, label: t('Fa da spettatore') }], prefs.hostPlays,
        (hostPlays) => { app.savePrefs({ hostPlays }); app.sound.playCardSelect(); app.render(); }),
      prefs.hostPlays ? t('Ti siedi anche tu: le tue carte si vedono qui, quindi occhio a chi guarda.') : t('Mostra il tavolo a tutti senza svelare le carte. Si gioca solo dai telefoni.')),
      venuePicker(prefs.rules, (patch) => { app.savePrefs({ rules: { ...prefs.rules, ...patch } }); app.sound.playCardSelect(); app.render(); }),
      h('button', { type: 'button', class: 'btn btn-red btn-big', onClick: () => app.createRoom() }, t('Crea la partita'))),
    h('form', { class: 'join', onSubmit: (e) => { e.preventDefault(); app.join(code.value.trim().toUpperCase()); } },
      h('label', { class: 'field-label', for: 'room-code' }, t('Hai un codice?')), code, h('button', { type: 'submit', class: 'btn' }, t('Entra'))),
    h('section', { class: 'open-tables' },
      h('div', { class: 'row' }, h('h2', {}, t('Tavoli aperti')), h('button', { type: 'button', class: 'link', onClick: refresh }, t('Aggiorna'))),
      list,
      h('button', { type: 'button', class: 'btn', onClick: () => app.quickMatch() }, t('Trovami un posto')))
  ];
}

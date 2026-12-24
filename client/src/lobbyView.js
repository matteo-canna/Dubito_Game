import { BOT_TEMPERS, CHARACTERS, CHARACTER_VARIANTS, GAME_MODES, TABLE_LAYOUTS, VENUES } from '../../shared/constants.js';
import { h, icon, iconButton, isPhone, portrait, choice, toggle, field } from './dom.js';
import { t, tServer } from './i18n.js';
import { characterPicker, modeCards, modeName, ruleControls, venuePicker } from './titleView.js';
import { askResetEvening, eveningBoard, hasEvening } from './eveningView.js';
import { inviteContent, openPlayerCard, openSettings } from './panels.js';

export function renderLobby(app) {
  const { state } = app;
  const isHost = state.hostId === state.yourId;
  if (app.lobbyTab === 'evening' && !hasEvening(state)) app.lobbyTab = 'table';
  const tab = app.lobbyTab;
  const send = async (event, payload) => {
    const res = await app.net.ask(event, payload);
    if (!res.ok) app.toast(tServer(res.error));
  };
  const tabs = [['table', t('Tavolo')], ['rules', t('Regole')], ...(app.net.isLocal ? [] : [['invite', t('Invita')]]), ...(hasEvening(state) ? [['evening', t('Serata')]] : [])];
  const enough = state.allPlayers.length >= 2;
  const host = [...state.allPlayers, ...state.spectators].find((p) => p.id === state.hostId);
  return h('main', { class: 'sheet lobby-sheet' },
    h('header', { class: 'sheet-head' },
      h('button', { type: 'button', class: 'back', onClick: () => app.leave() }, icon('back'), t('Lascia il tavolo')),
      h('div', { class: 'row' },
        h('h1', {}, app.net.isLocal ? t('Il tuo tavolo') : t('Tavolo {code}', { code: state.code })),
        !app.net.isLocal && iconButton(app.voice.enabled && !app.voice.muted ? 'mic' : 'micOff', app.voice.enabled && !app.voice.muted ? t('Spegni il microfono') : t('Accendi il microfono'), () => app.toggleMic(), { class: `icon-btn ${app.voice.enabled && !app.voice.muted ? 'is-on' : ''}` }),
        iconButton('gear', t('Impostazioni'), () => openSettings(app)))),
    h('div', { class: 'tabs', role: 'tablist' }, tabs.map(([id, label]) => h('button', {
      type: 'button', role: 'tab', id: `tab-${id}`, 'aria-selected': String(id === tab), onClick: () => { app.lobbyTab = id; app.render(); }
    }, label))),
    h('div', { class: 'sheet-scroll', role: 'tabpanel', 'aria-labelledby': `tab-${tab}` },
      tab === 'table' ? tablePane(app, state, isHost, send) : tab === 'rules' ? rulesPane(app, state, isHost, send) : tab === 'evening' ? eveningPane(state, isHost, send) : invitePane(app, state)),
    h('div', { class: 'sheet-foot' }, isHost
      ? h('button', { type: 'button', class: 'btn btn-red btn-big', disabled: !enough, onClick: () => app.deal() },
        enough ? t('Dai le carte a {n} giocatori', { n: state.allPlayers.length }) : state.allPlayers.length ? t('Serve almeno un altro giocatore') : t('Aspetto i giocatori'))
      : h('p', { class: 'waiting' }, t('{name} decide quando iniziare.', { name: host?.name || '…' }))));
}

const eveningPane = (state, isHost, send) => [
  eveningBoard(state),
  isHost && h('button', { type: 'button', class: 'link', onClick: () => askResetEvening(send) }, t('Azzera classifica'))
];

function invitePane(app, state) {
  const n = state.allPlayers.length;
  return [
    inviteContent(app, state.code),
    h('section', { class: 'arrivals' },
      h('h2', {}, n ? t('Al tavolo in {n}', { n }) : t('Non c’è ancora nessuno')),
      h('ul', { class: 'faces-row', 'aria-live': 'polite' }, state.allPlayers.map((p) => h('li', { class: p.connected ? '' : 'is-away' },
        portrait(p.characterId, { variant: CHARACTER_VARIANTS[p.variantIndex % CHARACTER_VARIANTS.length].badgeColor }), h('span', {}, p.name)))),
      state.isScreen && h('p', { class: 'muted' }, t('Questo schermo fa da spettatore: mostra il tavolo a tutti e non vede le carte di nessuno.')))
  ];
}

function playerRow(app, state, p) {
  const ch = CHARACTERS.find((c) => c.id === p.characterId);
  const variant = CHARACTER_VARIANTS[p.variantIndex % CHARACTER_VARIANTS.length];
  const tags = [
    p.id === state.yourId && t('tu'), p.id === state.hostId && t('apre il tavolo'), p.isBot && t('bot'), p.temper && t(BOT_TEMPERS[p.temper].label).toLowerCase(),
    !p.connected && t('sta tornando…'), p.silenced && t('silenziato')
  ].filter(Boolean).join(', ');
  return h('li', { class: p.connected ? '' : 'is-away' },
    h('button', { type: 'button', class: 'player', onClick: () => openPlayerCard(app, p) },
      portrait(p.characterId, { variant: variant.badgeColor }),
      h('span', {}, h('strong', {}, p.name), h('small', {}, tags ? `${ch.name}, ${tags}` : ch.name))));
}

function tablePane(app, state, isHost, send) {
  const me = state.allPlayers.find((p) => p.id === state.yourId);
  const multi = state.tableLayout === TABLE_LAYOUTS.MULTI && state.tablesSummary.length > 1;
  const free = state.maxPlayers - state.allPlayers.length;
  const perCharacter = state.maxPlayers <= 4 ? 1 : CHARACTER_VARIANTS.length;
  const taken = {};
  for (const c of CHARACTERS) {
    const others = state.allPlayers.filter((p) => p.characterId === c.id && !p.isBot && p.id !== state.yourId);
    if (others.length >= perCharacter) taken[c.id] = others[0].name;
  }
  const bots = state.allPlayers.some((p) => p.isBot);
  return [
    multi
      ? state.tablesSummary.map((tb) => h('section', {},
        h('div', { class: 'row' }, h('h2', {}, t('Tavolo {n}', { n: tb.tableIndex + 1 })),
          me && tb.tableIndex !== me.tableIndex && tb.totalCount < 4 && h('button', { type: 'button', class: 'link', onClick: () => send('room:moveTable', { tableIndex: tb.tableIndex }) }, t('Siediti qui'))),
        h('ul', { class: 'players' }, tb.players.map((p) => playerRow(app, state, p)))))
      : h('ul', { class: 'players' }, state.allPlayers.map((p) => playerRow(app, state, p))),
    h('p', { class: 'muted' }, free > 0 ? t('{n} posti liberi su {max}.', { n: free, max: state.maxPlayers }) : t('Tavolo al completo.')),
    isHost && h('div', { class: 'actions' },
      h('button', { type: 'button', class: 'btn btn-small', disabled: free <= 0, onClick: () => send('room:addBot') }, t('Aggiungi un bot')),
      h('button', { type: 'button', class: 'btn btn-small', disabled: free <= 0, onClick: () => send('room:fillBots', { targetCount: state.allPlayers.length < 4 ? 4 : state.maxPlayers }) }, t('Riempi di bot')),
      h('button', { type: 'button', class: 'btn btn-small', disabled: !bots, onClick: () => send('room:removeBot') }, t('Togli un bot'))),
    isHost && !app.net.isLocal && !isPhone() && field(t('Questo schermo'), choice(t('Questo schermo'), [{ value: true, label: t('Gioca') }, { value: false, label: t('Fa da spettatore') }], !state.isScreen,
      (hostPlays) => { app.savePrefs({ hostPlays }); send('room:hostPlays', { hostPlays }); })),
    me && h('div', { class: 'field' }, h('span', { class: 'field-label' }, t('Il tuo personaggio')),
      characterPicker(me.characterId, (id) => { app.savePrefs({ character: id }); send('room:selectCharacter', { characterId: id }); }, taken))
  ];
}

function rulesPane(app, state, isHost, send) {
  if (!isHost) {
    const r = state.rules;
    const dice = state.gameMode === GAME_MODES.DICE;
    const deck = state.gameMode === GAME_MODES.DECK;
    const rows = [
      [t('Gioco'), modeName(state.gameMode)],
      [t('Tempo per giocare'), r.turnSeconds ? t('{n} secondi', { n: r.turnSeconds }) : t('Senza limiti')],
      dice ? [t('Fiale prima di morire'), r.vials] : [t('Colpi nel tamburo'), r.chambers],
      ...(!deck ? [] : [[t('Jolly nel mazzo'), r.jokers], [t('Carta del Diavolo'), state.devilMode ? t('Sì') : t('No')]]),
      [t('Colpi di scena'), r.twists ? t('Sì') : t('No')],
      [t('Due squadre'), r.teams ? t('Sì') : t('No')],
      [t('Locale'), t(VENUES[r.venue].label)]
    ];
    return h('dl', { class: 'stats' }, rows.map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, String(v)))));
  }
  return [
    modeCards(state.gameMode, (gameMode) => send('room:setGameMode', { gameMode })),
    field(t('Posti al tavolo'), choice(t('Posti al tavolo'), [2, 3, 4, 6, 8, 10, 12].map((n) => ({ value: n, label: String(n) })), state.maxPlayers, (maxPlayers) => send('room:setMaxPlayers', { maxPlayers }), { className: 'choice-tight' })),
    state.maxPlayers > 4 && toggle(t('Torneo a più tavoli'), state.tableLayout === TABLE_LAYOUTS.MULTI,
      (v) => send('room:setTableLayout', { tableLayout: v ? TABLE_LAYOUTS.MULTI : TABLE_LAYOUTS.SINGLE }), { hint: t('Tavoli da 4 in contemporanea: i vincitori vanno in finale.') }),
    state.gameMode === GAME_MODES.DECK && toggle(t('Carta del Diavolo'), state.devilMode, (devilMode) => send('room:toggleDevilMode', { devilMode }), { hint: t('Una trappola nel mazzo: chi la scopre fa sparare tutti gli altri.') }),
    venuePicker(state.rules, (patch) => send('room:setRules', patch)),
    ruleControls(state.rules, state.gameMode, (patch) => send('room:setRules', patch)),
    !app.net.isLocal && toggle(t('Tavolo aperto a tutti'), state.isPublic, (isPublic) => send('room:setRules', { isPublic }), { hint: t('Compare nell’elenco dei tavoli: può sedersi chiunque.') })
  ];
}

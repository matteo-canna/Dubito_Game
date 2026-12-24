/**
 * Comandi di stanza condivisi da server Socket.IO e motore nel browser (GitHub Pages).
 * Ogni comando riceve (room, playerId, dati) e restituisce { ok, error?, silent? }.
 * Se ok, chi lo esegue ritrasmette lo stato della stanza (a meno di `silent`).
 */
import { EMOTES } from '../shared/constants.js';

export function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

const NO_ROOM = { ok: false, error: 'Non sei a nessun tavolo.' };
const BAD_DATA = { ok: false, error: 'Dati non validi.' };

// true = il comando ha bisogno di un oggetto dati
const COMMANDS = {
  'room:setMaxPlayers': [true, (r, id, d) => r.setMaxPlayers(id, d.maxPlayers)],
  'room:setTableLayout': [true, (r, id, d) => r.setTableLayout(id, d.tableLayout)],
  'room:moveTable': [true, (r, id, d) => r.movePlayerToTable(id, d.playerId, d.tableIndex)],
  'room:spectateTable': [true, (r, id, d) => r.setSpectateTable(id, d.tableIndex)],
  'room:autoTable': [false, (r, id) => r.setAutoTable(id)],
  'room:hostPlays': [true, (r, id, d) => r.setHostPlays(id, d.hostPlays === true)],
  'room:setGameMode': [true, (r, id, d) => r.setGameMode(id, d.gameMode)],
  'room:toggleDevilMode': [true, (r, id, d) => r.setDevilMode(id, d.devilMode)],
  'room:setRules': [true, (r, id, d) => r.setRules(id, d)],
  'room:selectCharacter': [true, (r, id, d) => r.selectCharacter(id, d.characterId)],
  'room:addBot': [false, (r, id) => r.addBot(id)],
  'room:botTemper': [true, (r, id, d) => r.setBotTemper(id, d.botId, d.temper)],
  'room:resetEvening': [false, (r, id) => r.resetEvening(id)],
  'room:removeBot': [false, (r, id) => r.removeBot(id)],
  'room:fillBots': [false, (r, id, d) => {
    if (r.hostId !== id) return { ok: false, error: 'Solo chi ha aperto il tavolo può aggiungere bot.' };
    r.fillWithBots(d?.targetCount || r.maxPlayers);
    return { ok: true };
  }],
  'room:start': [false, (r, id, d) => r.startMatch(id, { tableLayout: d?.tableLayout }), true],
  'room:rematch': [false, (r, id, d) => r.startMatch(id, { rematch: true, tableLayout: d?.tableLayout }), true],
  'room:returnLobby': [false, (r, id) => r.returnToLobby(id), true],
  'room:startFinal': [false, (r, id) => r.startFinal(id), true],
  'room:silence': [true, (r, id, d) => r.silencePlayer(id, d.playerId)],
  'room:fastForward': [false, (r, id) => r.fastForward(id)],
  'game:playCards': [true, (r, id, d) => r.playCards(id, d.cardIds), true],
  'game:placeBid': [true, (r, id, d) => r.placeBid(id, d.quantity, d.face), true],
  'game:callLiar': [false, (r, id) => r.callLiar(id), true],
  'game:challenge': [false, (r, id) => r.callLiar(id), true],
  'game:callSpotOn': [false, (r, id) => r.callSpotOn(id), true],
  'game:declareCup': [true, (r, id, d) => r.declareCup(id, d.value), true],
  'game:believeCup': [false, (r, id) => r.believeCup(id), true],
  'rtc:mute': [true, (r, id, d) => {
    const p = r.players.find((x) => x.id === id);
    if (!p) return NO_ROOM;
    p.muted = Boolean(d.muted);
    return { ok: true };
  }]
};

export const COMMAND_NAMES = Object.keys(COMMANDS);

export function runCommand(room, playerId, name, data) {
  const cmd = COMMANDS[name];
  if (!cmd) return BAD_DATA;
  const [needsData, fn, silent] = cmd;
  if (needsData && !isPlainObject(data)) return BAD_DATA;
  if (!room) return NO_ROOM;
  const res = fn(room, playerId, data);
  return silent ? { ...res, silent: true } : res;
}

/** Testo semplice: niente caratteri di controllo o invisibili, spazi compattati. */
export function cleanText(value, max) {
  if (typeof value !== 'string' && typeof value !== 'number') return '';
  return [...String(value).normalize('NFC').replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/g, ' ').trim()]
    .slice(0, max).join('').trim();
}

export function buildChat(room, playerId, data) {
  if (!room || !isPlainObject(data)) return null;
  const from = room.players.find((p) => p.id === playerId) || room.spectators.find((p) => p.id === playerId);
  const text = cleanText(data.text, 140);
  if (!from || !text || from.silenced) return null;
  return { playerId: from.id, name: from.name, text, ts: Date.now() };
}

export function buildEmote(room, playerId, data) {
  if (!room || !isPlainObject(data) || typeof data.emote !== 'string' || !Object.hasOwn(EMOTES, data.emote)) return null;
  const p = room.players.find((x) => x.id === playerId);
  if (!p || !p.alive) return null;
  return { playerId: p.id, playerName: p.name, emote: data.emote, tableIndex: p.tableIndex };
}

const clampAngle = (v, max) => Math.max(-max, Math.min(max, Number.isFinite(v) ? v : 0));
export function buildLook(room, playerId, data) {
  if (!room || !isPlainObject(data)) return null;
  const p = room.players.find((x) => x.id === playerId);
  if (!p) return null;
  return { playerId: p.id, yaw: clampAngle(data.yaw, 1.65), pitch: clampAngle(data.pitch, 0.65), tableIndex: p.tableIndex };
}

export const TABLE_SCOPED_EVENTS = new Set([
  'game:roundStart', 'game:cardsPlayed', 'game:liarCalled', 'game:challenged', 'game:roulette',
  'game:bidPlaced', 'game:diceReveal', 'game:poison', 'game:matchOver', 'game:autoPlayed',
  'game:cupDeclared', 'game:cupRolled', 'game:cupReveal', 'player:look', 'player:emote'
]);

// Lo schermo di tutti li annota da ogni tavolo: la partita può decidersi mentre ne mostra un altro, e il replay parte da qui
const DECISIVE_EVENTS = new Set(['game:liarCalled', 'game:diceReveal', 'game:cupReveal', 'game:roulette', 'game:poison']);

/** Un evento di tavolo arriva solo a chi sta guardando quel tavolo. */
export function canSeeEvent(room, viewerId, eventName, payload) {
  if (room.tables.length < 2 || typeof payload?.tableIndex !== 'number') return true;
  const scoped = TABLE_SCOPED_EVENTS.has(eventName) || eventName === 'chat:message' || eventName === 'system:notice';
  return !scoped || room.getViewingTable(viewerId) === payload.tableIndex
    || (DECISIVE_EVENTS.has(eventName) && room.spectators.some((s) => s.id === viewerId && s.screen));
}

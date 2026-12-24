import { FELT_STYLES, BACK_STYLES } from './decoTextures.js';
import { CHARACTERS } from '../../shared/constants.js';

/** Profilo salvato nel browser: statistiche, obiettivi, premi, classifica dei compagni di tavolo. */
const KEY = 'dubito_profile_v1';
const EMPTY = {
  matches: 0, wins: 0, streak: 0, bestStreak: 0, plays: 0, bluffs: 0, caught: 0, goodCalls: 0, badCalls: 0,
  risks: 0, spotOns: 0, deckWins: 0, diceWins: 0, cupWins: 0, bigWins: 0, expertWins: 0, lastChance: 0, finals: 0,
  byCharacter: {}, unlocked: [], rivals: {}, felt: 'verde', back: 'cremisi', tutorialDone: false
};

const isObject = (v) => v && typeof v === 'object' && !Array.isArray(v);

export function sanitizeProfile(raw) {
  const p = structuredClone(EMPTY);
  if (!isObject(raw)) return p;
  for (const [k, def] of Object.entries(EMPTY)) {
    if (typeof def === 'number' && Number.isFinite(raw[k])) p[k] = Math.max(0, Math.floor(raw[k]));
    else if (typeof def === 'boolean') p[k] = raw[k] === true;
  }
  for (const { id } of CHARACTERS) {
    if (Number.isFinite(raw.byCharacter?.[id])) p.byCharacter[id] = Math.max(0, Math.floor(raw.byCharacter[id]));
  }
  if (Array.isArray(raw.unlocked)) p.unlocked = ACHIEVEMENTS.map((a) => a.id).filter((id) => raw.unlocked.includes(id));
  if (isObject(raw.rivals)) {
    for (const [name, r] of Object.entries(raw.rivals).slice(0, 60)) {
      if (!(name in Object.prototype) && isObject(r) && Number.isFinite(r.wins) && Number.isFinite(r.matches)) p.rivals[name.slice(0, 18)] = { wins: r.wins, matches: r.matches };
    }
  }
  if (isUnlocked(p, 'felt', raw.felt)) p.felt = raw.felt;
  if (isUnlocked(p, 'back', raw.back)) p.back = raw.back;
  return p;
}

// `gift` è il panno o il dorso che si riceve in premio.
export const ACHIEVEMENTS = [
  { id: 'first', title: 'Primo giro', text: 'Finisci una partita.', done: (p) => p.matches >= 1 },
  { id: 'win', title: 'Ancora vivo', text: 'Vinci una partita.', done: (p) => p.wins >= 1, gift: { back: 'pavone' } },
  { id: 'liar', title: 'Faccia di bronzo', text: 'Bluffa 25 volte.', done: (p) => p.bluffs >= 25, gift: { felt: 'bordeaux' } },
  { id: 'nose', title: 'Fiuto da segugio', text: 'Smaschera 15 bugie.', done: (p) => p.goodCalls >= 15, gift: { back: 'mezzanotte' } },
  { id: 'poison', title: 'Stomaco di ferro', text: 'Vinci una partita a dadi.', done: (p) => p.diceWins >= 1, gift: { felt: 'notte' } },
  { id: 'spot', title: 'Al millimetro', text: 'Indovina un «Esatto!».', done: (p) => p.spotOns >= 1 },
  { id: 'streak', title: 'Serata fortunata', text: 'Vinci 3 partite di fila.', done: (p) => p.bestStreak >= 3, gift: { felt: 'fumo' } },
  { id: 'expert', title: 'Il banco trema', text: 'Vinci contro bot esperti.', done: (p) => p.expertWins >= 1, gift: { back: 'avorio' } },
  { id: 'chance', title: 'Appeso a un filo', text: 'Vinci con un solo colpo o una sola fiala di margine.', done: (p) => p.lastChance >= 1 },
  { id: 'crowd', title: 'Re della sala', text: 'Vinci a un tavolo da 8 o più giocatori.', done: (p) => p.bigWins >= 1 },
  { id: 'final', title: 'Tavolo finale', text: 'Vinci la finale di un torneo.', done: (p) => p.finals >= 1 },
  { id: 'cast', title: 'Mille volti', text: 'Vinci con ogni personaggio.', done: (p) => CHARACTERS.every((c) => p.byCharacter[c.id] >= 1) },
  { id: 'veteran', title: 'Cliente fisso', text: 'Gioca 10 partite.', done: (p) => p.matches >= 10, gift: { felt: 'petrolio' } },
  { id: 'deck_ace', title: 'Mano pesante', text: 'Vinci 5 partite a carte.', done: (p) => p.deckWins >= 5, gift: { back: 'ossidiana' } },
  { id: 'dice_pro', title: 'Occhio ai dadi', text: 'Vinci 5 partite a dadi.', done: (p) => p.diceWins >= 5, gift: { felt: 'prugna' } },
  { id: 'cup_pro', title: 'Mano ferma', text: 'Vinci 3 partite al bicchiere.', done: (p) => p.cupWins >= 3 },
  { id: 'daredevil', title: 'Sangue freddo', text: 'Affronta 20 rischi tra colpi e veleno.', done: (p) => p.risks >= 20, gift: { back: 'ametista' } },
  { id: 'sharp_eye', title: 'Sguardo d’acciaio', text: 'Smaschera 30 bugie.', done: (p) => p.goodCalls >= 30, gift: { felt: 'ambra' } },
  { id: 'master_bluff', title: 'Attore nato', text: 'Bluffa 60 volte.', done: (p) => p.bluffs >= 60, gift: { back: 'smeraldo' } },
  { id: 'high_roller', title: 'Padrone del tavolo', text: 'Vinci 10 partite.', done: (p) => p.wins >= 10, gift: { felt: 'avorio_sala' } },
  { id: 'regular_hand', title: 'Sempre in gioco', text: 'Fai 50 giocate al tavolo.', done: (p) => p.plays >= 50, gift: { back: 'rame' } }
];

export function isUnlocked(profile, kind, id) {
  const styles = kind === 'felt' ? FELT_STYLES : BACK_STYLES;
  if (typeof id !== 'string' || !Object.hasOwn(styles, id)) return false;
  const source = ACHIEVEMENTS.find((a) => a.gift?.[kind] === id);
  return !source || profile.unlocked.includes(source.id);
}

/** Aggiorna il profilo a fine partita. Restituisce gli obiettivi appena raggiunti. */
export function applyMatch(profile, { recap, yourId, gameMode, rules, spotOns = 0, isFinal = false, won = null }) {
  const me = recap.find((r) => r.id === yourId);
  if (!me) return [];
  const victory = won ?? me.alive;
  profile.matches += 1;
  for (const k of ['plays', 'bluffs', 'caught', 'goodCalls', 'badCalls', 'risks']) profile[k] += me[k] || 0;
  profile.spotOns += spotOns;
  if (victory) {
    const dice = gameMode === 'DICE';
    profile.wins += 1;
    profile.streak += 1;
    profile.bestStreak = Math.max(profile.bestStreak, profile.streak);
    profile[{ DICE: 'diceWins', CUP: 'cupWins' }[gameMode] || 'deckWins'] += 1;
    profile.byCharacter[me.characterId] = (profile.byCharacter[me.characterId] || 0) + 1;
    const lives = dice ? rules.vials : rules.chambers;
    if (me.alive && lives > 1 && me.risks >= lives - 1) profile.lastChance += 1;
    if (recap.length >= 8) profile.bigWins += 1;
    if (isFinal) profile.finals += 1;
    if (rules.botLevel === 'EXPERT' && recap.some((r) => r.isBot)) profile.expertWins += 1;
  } else {
    profile.streak = 0;
  }
  // Classifica locale: solo persone, mai i bot
  for (const r of recap) {
    if (r.isBot || r.id === yourId || r.name in Object.prototype) continue;
    const rival = (profile.rivals[r.name] ??= { wins: 0, matches: 0 });
    rival.matches += 1;
    if (r.alive) rival.wins += 1;
  }
  return refreshAchievements(profile);
}

export function refreshAchievements(profile) {
  const fresh = ACHIEVEMENTS.filter((a) => !profile.unlocked.includes(a.id) && a.done(profile));
  profile.unlocked.push(...fresh.map((a) => a.id));
  return fresh;
}

export function loadProfile() {
  try {
    return sanitizeProfile(JSON.parse(localStorage.getItem(KEY)));
  } catch {
    return sanitizeProfile(null);
  }
}

export function saveProfile(profile) {
  try { localStorage.setItem(KEY, JSON.stringify(profile)); } catch { /* memoria piena o bloccata */ }
}

export function resetProfile() {
  try { localStorage.removeItem(KEY); } catch { /* memoria bloccata */ }
  return sanitizeProfile(null);
}

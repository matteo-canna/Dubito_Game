import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { BOT_LEVELS, BOT_TEMPERS, CARD_LABELS, CHARACTERS, TWISTS, VENUES } from '../shared/constants.js';
import { EN } from '../client/src/i18nEn.js';
import { setLang, t as translate, tServer } from '../client/src/i18n.js';
import { ACHIEVEMENTS, applyMatch, isUnlocked, sanitizeProfile } from '../client/src/profile.js';

const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const shape = (text) => text.replace(/\$?\{[^}]*\}/g, '{}');

test('Ogni testo dell’interfaccia e del server ha la traduzione inglese', () => {
  const texts = new Set();
  const all = (source, re) => { for (const m of source.matchAll(re)) for (const x of m.slice(1)) if (x) texts.add(x); };
  for (const file of fs.readdirSync(new URL('../client/src/', import.meta.url))) {
    if (!file.startsWith('i18n')) all(read(`client/src/${file}`), /\bt\(\s*'((?:[^'\\]|\\.)*)'/g);
  }
  for (const c of CHARACTERS) texts.add(c.species).add(c.bio);
  for (const group of [BOT_LEVELS, BOT_TEMPERS, TWISTS, VENUES]) for (const l of Object.values(group)) texts.add(l.label).add(l.hint);
  for (const file of ['titleView', 'eveningView']) all(read(`client/src/${file}.js`), /\{ label: '([^']*)', (?:hint|text): '([^']*)' \}/g);
  for (const l of Object.values(CARD_LABELS)) texts.add(l.singular);
  all(read('client/src/profile.js'), /(?:title|text): '([^']*)'/g);
  all(read('client/src/decoTextures.js'), /label: '([^']*)'/g);
  all(read('client/src/panels.js'), /^ {2}\['([^']*)', '([^']*)'\],?$/gm);
  for (const m of read('client/src/hudView.js').matchAll(/^(?:export )?const (?:TABLE_NAME|TAUNTS|EMOTE_TEXT|CARD_COUNTS|CARD_PLURALS) = (.*);$/gm)) all(m[1], /'([^']*)'/g);
  for (const file of ['server/gameEngine.js', 'server/index.js', 'server/roomCommands.js', 'client/src/localSocket.js', 'client/src/net.js', 'client/src/voiceChat.js']) {
    all(read(file), /(?:error|text): (?:'([^']+)'|`([^`]+)`)/g);
    all(read(file), /`(\$\{[a-z.]*name\} [^`]*)`/g);
  }
  for (const m of read('server/botAI.js').matchAll(/(?:lines:|const TAUNTS_\w+ =) \[([^\]]*)\]/g)) all(m[1], /'([^']*)'/g);

  const known = new Set(Object.keys(EN).map(shape));
  const missing = [...texts].filter((x) => /[a-zà-ù]/i.test(x) && !known.has(shape(x)));
  assert.ok(texts.size > 350, `trovati solo ${texts.size} testi: il controllo non legge più i sorgenti`);
  assert.deepEqual(missing, []);
});

test('Le traduzioni usano gli stessi segnaposto dell’originale', () => {
  const vars = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
  for (const [it, en] of Object.entries(EN)) assert.deepEqual([...new Set(vars(en))], [...new Set(vars(it))], it);
});

test('I messaggi del server si traducono anche con nomi e numeri', () => {
  setLang('en');
  assert.equal(tServer('Ada (la Volpe) si è seduto al tavolo.'), 'Ada (la Volpe) sat down at the table.');
  assert.equal(tServer('Devi superare la puntata: 4 dadi da 5.'), 'You must beat the bid: 4 × 5.');
  assert.equal(tServer('testo mai visto'), 'testo mai visto');
  assert.equal(translate('Giro {n}', { n: 3 }), 'Round 3');
  setLang('it');
  assert.equal(translate('Giro {n}', { n: 3 }), 'Giro 3');
});

const recap = (over = {}) => [
  { id: 'io', name: 'Ada', characterId: 'foxy', isBot: false, alive: true, plays: 5, bluffs: 2, caught: 1, goodCalls: 1, badCalls: 0, risks: 2, ...over },
  { id: 'b', name: 'Bruno', characterId: 'toar', isBot: false, alive: false, plays: 3, bluffs: 1, caught: 0, goodCalls: 0, badCalls: 1, risks: 3 },
  { id: 'c', name: 'Corvo', characterId: 'corvo', isBot: true, alive: false, plays: 3, bluffs: 1, caught: 0, goodCalls: 0, badCalls: 1, risks: 3 }
];
const rules = { chambers: 6, vials: 2, botLevel: 'EXPERT' };

test('Il profilo somma le partite, premia e non conta i bot in classifica', () => {
  const profile = sanitizeProfile(null);
  const fresh = applyMatch(profile, { recap: recap(), yourId: 'io', gameMode: 'DECK', rules, won: true }).map((a) => a.id ?? a);
  assert.equal(profile.matches, 1);
  assert.equal(profile.wins, 1);
  assert.ok(fresh.length >= 3, 'prima partita, prima vittoria e vittoria contro esperti');
  assert.deepEqual(Object.keys(profile.rivals), ['Bruno']);
  assert.equal(applyMatch(profile, { recap: recap({ alive: false }), yourId: 'io', gameMode: 'DECK', rules, won: false }).length, 0, 'un obiettivo si raggiunge una volta');
  assert.equal(profile.streak, 0);
  assert.equal(profile.bestStreak, 1);
});

test('Un profilo salvato e manomesso non rompe il gioco e non regala premi', () => {
  const p = sanitizeProfile({ wins: 'tanti', matches: -5, felt: 'fumo', back: 'inventato', unlocked: ['non-esiste'], rivals: { __proto__: { wins: 9 }, Eva: { wins: 1, matches: 2 } } });
  assert.equal(p.wins, 0);
  assert.equal(p.matches, 0);
  assert.deepEqual(p.unlocked, []);
  assert.ok(isUnlocked(p, 'felt', p.felt) && isUnlocked(p, 'back', p.back));
  assert.deepEqual(Object.keys(p.rivals), ['Eva']);
  assert.equal(new Set(ACHIEVEMENTS.map((a) => a.id)).size, ACHIEVEMENTS.length);
});

test('Le vittorie al bicchiere contano da sole e sbloccano il loro obiettivo', () => {
  let profile = sanitizeProfile(null);
  const me = { id: 'me', name: 'Io', characterId: 'nilo', alive: true, place: 1, plays: 3, bluffs: 1, caught: 0, goodCalls: 1, badCalls: 0, risks: 0 };
  const other = { ...me, id: 'bot', name: 'Bot', characterId: 'presto', alive: false, place: 2, isBot: true };
  for (let i = 0; i < 3; i += 1) applyMatch(profile, { recap: [me, other], yourId: 'me', gameMode: 'CUP', rules: { vials: 3, chambers: 6, botLevel: 'NORMAL' } });
  assert.deepEqual([profile.cupWins, profile.deckWins, profile.diceWins], [3, 0, 0]);
  assert.ok(profile.unlocked.includes('cup_pro'));
});

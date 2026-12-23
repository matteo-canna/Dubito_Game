import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BACK_STYLES, FELT_STYLES } from '../client/src/decoTextures.js';
import { ACHIEVEMENTS, applyMatch, isUnlocked, refreshAchievements, sanitizeProfile } from '../client/src/profile.js';

const OLD_FELTS = ['verde', 'bordeaux', 'notte', 'fumo'];
const NEW_FELTS = ['petrolio', 'prugna', 'ambra', 'avorio_sala'];
const OLD_BACKS = ['cremisi', 'pavone', 'mezzanotte', 'avorio'];
const NEW_BACKS = ['ossidiana', 'ametista', 'smeraldo', 'rame'];
const OLD_ACHIEVEMENT_IDS = ['first', 'win', 'liar', 'nose', 'poison', 'spot', 'streak', 'expert', 'chance', 'crowd', 'final', 'cast'];

test('I nuovi panni e dorsi mantengono gli id storici e sono distinguibili fra loro', () => {
  for (const id of [...OLD_FELTS, ...NEW_FELTS]) assert.ok(Object.hasOwn(FELT_STYLES, id), `manca panno ${id}`);
  for (const id of [...OLD_BACKS, ...NEW_BACKS]) assert.ok(Object.hasOwn(BACK_STYLES, id), `manca dorso ${id}`);

  assert.equal(Object.keys(FELT_STYLES).length, 8);
  assert.equal(Object.keys(BACK_STYLES).length, 8);

  const feltColors = new Set(Object.values(FELT_STYLES).map((f) => f.inner));
  const backColors = new Set(Object.values(BACK_STYLES).map((b) => b.a));
  assert.equal(feltColors.size, 8);
  assert.equal(backColors.size, 8);
});

test('Ogni nuovo panno e dorso ha un proprio obiettivo che lo sblocca', () => {
  const ids = new Set(ACHIEVEMENTS.map((a) => a.id));
  assert.equal(ids.size, ACHIEVEMENTS.length);
  for (const oldId of OLD_ACHIEVEMENT_IDS) assert.ok(ids.has(oldId), `manca obiettivo storico ${oldId}`);

  const empty = sanitizeProfile(null);
  for (const felt of NEW_FELTS) {
    assert.equal(isUnlocked(empty, 'felt', felt), false, `${felt} parte bloccato`);
    const unlocker = ACHIEVEMENTS.filter((a) => a.gift?.felt === felt);
    assert.equal(unlocker.length, 1, `un solo obiettivo per panno ${felt}`);
  }
  for (const back of NEW_BACKS) {
    assert.equal(isUnlocked(empty, 'back', back), false, `${back} parte bloccato`);
    const unlocker = ACHIEVEMENTS.filter((a) => a.gift?.back === back);
    assert.equal(unlocker.length, 1, `un solo obiettivo per dorso ${back}`);
  }
});

test('Un vecchio profilo salvato conserva tutti i progressi e sblocca i nuovi premi', () => {
  const legacySaved = {
    matches: 9,
    wins: 9,
    streak: 2,
    bestStreak: 3,
    plays: 48,
    bluffs: 58,
    caught: 4,
    goodCalls: 29,
    badCalls: 5,
    risks: 19,
    spotOns: 1,
    deckWins: 4,
    diceWins: 5,
    bigWins: 0,
    expertWins: 1,
    lastChance: 1,
    finals: 0,
    byCharacter: { foxy: 4, scubby: 5 },
    unlocked: ['first', 'win', 'liar', 'nose', 'poison', 'spot', 'streak', 'expert', 'chance'],
    rivals: { Bruno: { wins: 3, matches: 6 } },
    felt: 'bordeaux',
    back: 'pavone',
    tutorialDone: true
  };

  const p = sanitizeProfile(legacySaved);
  assert.equal(p.matches, 9);
  assert.equal(p.wins, 9);
  assert.equal(p.felt, 'bordeaux');
  assert.equal(p.back, 'pavone');
  assert.equal(p.tutorialDone, true);
  assert.deepEqual(p.rivals, { Bruno: { wins: 3, matches: 6 } });

  // Una nuova partita vinta a carte fa scattare tutti i nuovi obiettivi raggiunti
  const newlyUnlocked = applyMatch(p, {
    recap: [
      { id: 'io', name: 'Ada', characterId: 'foxy', isBot: false, alive: true, plays: 4, bluffs: 3, caught: 0, goodCalls: 2, badCalls: 0, risks: 2 },
      { id: 'b', name: 'Bruno', characterId: 'toar', isBot: false, alive: false, plays: 3, bluffs: 1, caught: 1, goodCalls: 0, badCalls: 1, risks: 3 }
    ],
    yourId: 'io',
    gameMode: 'DECK',
    rules: { chambers: 6, vials: 2, botLevel: 'NORMAL' },
    won: true
  });

  const freshIds = new Set(newlyUnlocked.map((a) => a.id));
  for (const id of ['veteran', 'deck_ace', 'dice_pro', 'daredevil', 'sharp_eye', 'master_bluff', 'high_roller', 'regular_hand']) {
    assert.ok(freshIds.has(id), `atteso sblocco ${id}`);
  }
  for (const felt of NEW_FELTS) assert.equal(isUnlocked(p, 'felt', felt), true);
  for (const back of NEW_BACKS) assert.equal(isUnlocked(p, 'back', back), true);

  // Un secondo passaggio non duplica nulla
  assert.deepEqual(refreshAchievements(p), []);
});

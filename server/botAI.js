import { CARD_TYPES, CUP_VALUES, GAME_MODES, cupRank, cupValue } from '../shared/constants.js';

// bluff: quanto mente · nerve: quanto accusa · talk: quanto chiacchiera
const BOT_PERSONALITIES = {
  scubby: { bluff: 0.30, nerve: 0.50, talk: 0.24, names: ['Scubby', 'Rocco', 'Vito'], lines: ['Tutte vere, parola di cane.', 'Fiuto un osso duro…', 'Niente trucchi, solo fegato.', 'Sento odore di guai al tavolo.', 'Non abbaiare, gioca e basta.', 'Ho il naso fino per queste cose.', 'Tieni giù le zampe dal piatto.', 'Qui nessuno mi fa fesso.', 'Guarda bene prima di parlare.', 'Io resto calmo, tu che fai?'] },
  foxy: { bluff: 0.42, nerve: 0.46, talk: 0.34, names: ['Foxy', 'Vera', 'Cleo'], lines: ['Guardami negli occhi, tesoro.', 'Mai detto una bugia. Oggi.', 'Ti fidi di una volpe?', 'Un bel sorriso confonde tutti.', 'Che sguardo nervoso, caro.', 'La notte è giovane, rilancia.', 'Indovina cosa nascondo.', 'Troppo facile leggerti in faccia.', 'Gioca pure, io ti aspetto.', 'Il bello arriva adesso.'] },
  bristle: { bluff: 0.26, nerve: 0.56, talk: 0.20, names: ['Bristle', 'Bruno', 'Gino'], lines: ['Taglio netto, gioco pulito.', 'Carne fresca sul tavolo.', 'Non farmi perdere tempo.', 'Meno chiacchiere, più fatti.', 'Ho le mani ferme, io.', 'Qui si pesa tutto al grammo.', 'Fatti avanti o fatti da parte.', 'Non mi fai né caldo né freddo.', 'Questo giro scotta parecchio.', 'Chi trema qui paga il conto.'] },
  toar: { bluff: 0.35, nerve: 0.60, talk: 0.26, names: ['Toar', 'Dante', 'Nadia'], lines: ['Fatti sotto se hai coraggio.', 'Io carico, tu scappi.', 'Vediamo chi suda per primo…', 'Il tavolo trema quando tocca a me.', 'Alza la posta, non fare il timido.', 'Io non mi tiro mai indietro.', 'Hai finito di pensarci su?', 'Qui vince chi ha la testa dura.', 'Provaci pure, sono pronto.', 'Avanti il prossimo, coraggio.'] },
  corvo: { bluff: 0.31, nerve: 0.52, talk: 0.18, names: ['Corvo', 'Edgar', 'Lenore'], lines: ['La casa vince sempre.', 'Interessante scelta, signori.', 'Ho fatto bene i miei conti.', 'I numeri non sbagliano mai.', 'Ogni mossa lascia una traccia.', 'La fortuna finisce, il calcolo no.', 'Osservo tutto da dietro il vetro.', 'Rischio calcolato al millesimo.', 'Nessun dettaglio mi sfugge.', 'Prego, la prossima mossa è tua.'] },
  velvet: { bluff: 0.39, nerve: 0.48, talk: 0.32, names: ['Velvet', 'Josette', 'Lulù'], lines: ['Ne ho altre sei, di vite.', 'Fai le fusa o fai sul serio?', 'Che noia la verità, no?', 'Un graffio non fa male a nessuno.', 'Cado sempre in piedi, tesoro.', 'La serata si fa interessante.', 'Mi diverto troppo a questo tavolo.', 'Attento agli artigli, caro.', 'Stasera gira proprio bene.', 'Su, sorprendimi un po’.'] },
  nilo: { bluff: 0.33, nerve: 0.58, talk: 0.22, names: ['Nilo', 'Amos', 'Zita'], lines: ['Lacrime? Solo di gioia.', 'Io sto fermo e aspetto.', 'Il fiume porta tutto a me.', 'Hai i denti per questo gioco?', 'Bella puntata. Peccato.', 'Mordo una volta sola.', 'La pazienza è il mio mestiere.', 'Chi si agita affonda.', 'Questo completo non si macchia.', 'Sorrido sempre così.'] },
  presto: { bluff: 0.44, nerve: 0.44, talk: 0.36, names: ['Presto', 'Oreste', 'Mirabella'], lines: ['Niente nella manica. Quasi.', 'Guarda bene la mia mano.', 'Et voilà!', 'Pensa una carta: sbagliata.', 'Il trucco c’è, trovalo.', 'Sparisco sul più bello.', 'Un applauso, prego.', 'Sono in ritardo per vincere!', 'La realtà è un’opinione.', 'Dal cilindro esce di tutto.'] }
};

/**
 * Il carattere si somma al personaggio. bluff: quanto mente in più · call: quanto accusa in più ·
 * bold: quanto alza la posta · calm: quanto si fida dei conti · talk: quanto chiacchiera.
 */
const TEMPERS = {
  LIAR: { bluff: 0.34, call: 0, bold: 0.2, calm: 0, talk: 1.2, lines: ['Giuro sul mio onore. Quale onore?', 'Questa volta è vera. Forse.', 'Io mentire? Ma quando mai.', 'Credetemi, sono sempre sincero.'] },
  SKEPTIC: { bluff: -0.08, call: 0.17, bold: -0.1, calm: 0, talk: 1, lines: ['Non mi convinci per niente.', 'Ti tengo d’occhio.', 'Qui qualcuno racconta storie.', 'Sento puzza di bugia.'] },
  HONEST: { bluff: -0.6, call: -0.05, bold: -0.2, calm: 0, talk: 0.8, lines: ['Io dico solo quello che ho.', 'La verità non ha fretta.', 'Potete controllare, se volete.', 'Niente trucchi da parte mia.'] },
  RECKLESS: { bluff: 0.16, call: 0.08, bold: 0.7, calm: -0.3, talk: 1.5, lines: ['Chi si ferma è perduto!', 'Tutto dentro, come sempre.', 'La prudenza è per gli altri.', 'Più si rischia, più mi diverto.'] },
  COLD: { bluff: 0, call: 0, bold: 0, calm: 1, talk: 0.15, lines: ['I conti tornano.', 'Probabilità a mio favore.', 'Prevedibile.', 'Come calcolato.'] }
};
const NO_TEMPER = { bluff: 0, call: 0, bold: 0, calm: 0, talk: 1, lines: [] };

const DEFAULT_PERSONALITY = { bluff: 0.34, nerve: 0.5, talk: 0.2, names: ['Bot', 'Bot', 'Bot'], lines: ['Tocca a me.'] };

const TAUNTS_LIAR = [
  'Stai mentendo spudoratamente! Dubito!',
  'Non ci crede nessuno. Dubito!',
  'Vediamo un po’. Dubito!',
  'Ti trema la mano… Dubito!'
];
const TAUNTS_DICE_BID = [
  'I miei dadi non mentono.',
  'Rilancio senza paura.',
  'Contali bene sotto quel bicchiere…',
  'Questo tavolo puzza di veleno.'
];
const TAUNTS_SPOT_ON = ['Esatto al millimetro!', 'Ho fatto i conti giusti: bevete tutti!'];

// noise: errore di valutazione · memory: quanto pesa il calcolo rispetto all'istinto.
// bluff/call valgono per le carte (call positivo = accusa solo se è convinto), diceCall per i dadi.
// Valori tarati su migliaia di partite simulate: accusare spesso, nelle carte, fa perdere.
export const LEVELS = {
  EASY: { noise: 0.34, memory: 0.35, bluff: -0.1, call: -0.12, diceCall: 0.1 },
  NORMAL: { noise: 0.16, memory: 0.75, bluff: 0, call: 0, diceCall: 0 },
  EXPERT: { noise: 0.05, memory: 1, bluff: 0.3, call: 0.15, diceCall: -0.02 }
};

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const jitter = (amount) => (Math.random() - 0.5) * 2 * amount;

export function getBotProfile(characterId, variantIndex = 0, temper = null) {
  const base = BOT_PERSONALITIES[characterId] || DEFAULT_PERSONALITY;
  const v = Math.max(0, Number(variantIndex) || 0);
  // Classico equilibrato, Cremisi più spavaldo, Smeraldo più prudente
  const lean = [0, 0.07, -0.07][v % 3];
  const mood = TEMPERS[temper] || NO_TEMPER;
  return {
    name: base.names[v % base.names.length],
    bluffChance: clamp(base.bluff + lean + mood.bluff, temper === 'HONEST' ? 0 : 0.12, 0.8),
    callAggression: clamp(base.nerve - lean * 0.5 + mood.call, 0.25, 0.95),
    bold: mood.bold,
    talk: base.talk * mood.talk,
    // chi ha un carattere si riconosce anche da come parla
    lines: mood.lines.length && Math.random() < 0.6 ? mood.lines : base.lines
  };
}

export function decideBotMove(table, bot) {
  const base = LEVELS[(table.room || table).rules?.botLevel] || LEVELS.NORMAL;
  const calm = (TEMPERS[bot.temper] || NO_TEMPER).calm;
  const level = { ...base, noise: base.noise * (1 - calm * 0.6), memory: clamp(base.memory + calm * 0.25, 0, 1) };
  if (bot.temper === 'HONEST') level.bluff = Math.min(0, base.bluff);
  const profile = getBotProfile(bot.characterId, bot.variantIndex, bot.temper);
  if (table.gameMode === GAME_MODES.CUP) return decideCup(table, bot, profile, level);
  return table.gameMode === GAME_MODES.DICE
    ? decideDice(table, bot, profile, level)
    : decideDeck(table, bot, profile, level);
}

const isTrue = (card, tableCard) => card.type === tableCard || card.type === CARD_TYPES.JOKER;

/** P(almeno k successi pescando n carte da un mazzo di N con M buone). */
export function hyperAtLeast(k, N, M, n) {
  if (k <= 0) return 1;
  if (M <= 0 || n < k || N <= 0) return 0;
  let miss = 0;
  // somma P(X = i) per i < k, costruita per rapporti successivi
  let p = 1;
  for (let j = 0; j < n; j++) p *= Math.max(0, N - M - j) / Math.max(1, N - j);
  for (let i = 0; i < k; i++) {
    if (i > 0) {
      const den = i * (N - M - n + i);
      if (den <= 0) return 1;
      p *= ((M - i + 1) * (n - i + 1)) / den;
    }
    miss += p;
  }
  return clamp(1 - miss, 0, 1);
}

function decideDeck(table, bot, profile, level) {
  if (table.mustCurrentPlayerCallLiar()) return { action: 'CALL_LIAR', taunt: pick(TAUNTS_LIAR) };

  const hand = bot.hand;
  const trueCards = hand.filter((c) => isTrue(c, table.tableCard));
  const falseCards = hand.filter((c) => !isTrue(c, table.tableCard) && c.type !== CARD_TYPES.DEVIL);
  const devil = hand.find((c) => c.type === CARD_TYPES.DEVIL);
  const last = table.lastPlay;

  if (last && last.playerId !== bot.id) {
    const rival = table.players.find((p) => p.id === last.playerId);
    const decks = Math.max(1, Math.ceil(table.getAlivePlayers().length / 4));
    const jokers = (table.room || table).rules?.jokers ?? 2;
    const good = (6 + jokers) * decks - (table.devilMode ? 1 : 0) - trueCards.length;
    const unseen = (18 + jokers) * decks - hand.length;
    const rivalHeld = (rival?.hand.length || 0) + last.count;
    const plausible = hyperAtLeast(last.count, unseen, Math.max(0, good), rivalHeld);
    const lieRate = clamp(0.3 + 0.1 * last.count + (rival?.hand.length === 0 ? 0.12 : 0), 0.2, 0.7);
    const reasoned = lieRate / (lieRate + (1 - lieRate) * plausible);
    const instinct = 0.3 + last.count * 0.08;
    let suspicion = level.memory * reasoned + (1 - level.memory) * instinct + jitter(level.noise);
    if (trueCards.length === 0) suspicion += 0.1; // dovrei mentire io: meglio accusare
    if (table.devilMode && last.count === 1) suspicion -= 0.08;
    const threshold = 0.66 - (profile.callAggression - 0.5) * 0.35 + level.call;
    if (suspicion > threshold) {
      return { action: 'CALL_LIAR', taunt: Math.random() < 0.6 ? pick(TAUNTS_LIAR) : null };
    }
  }

  const play = (cards, chance = profile.talk) => ({
    action: 'PLAY_CARDS',
    cardIds: cards.map((c) => c.id),
    taunt: Math.random() < chance ? pick(profile.lines) : null
  });

  if (devil && (hand.length === 1 || Math.random() < 0.38)) return play([devil], 0.45);

  const bluff = clamp(profile.bluffChance + level.bluff, 0, 0.8);
  const single = clamp(0.55 - profile.bold * 0.45, 0.15, 0.8);
  if (trueCards.length && (!falseCards.length || Math.random() > bluff)) {
    const max = Math.min(3, trueCards.length);
    return play(trueCards.slice(0, Math.random() < single ? 1 : Math.min(2 + (Math.random() < 0.2 + profile.bold * 0.3), max)));
  }
  if (falseCards.length) {
    const count = Math.min(falseCards.length, Math.random() < 0.72 - profile.bold * 0.35 ? 1 : 2);
    return play(falseCards.slice(0, count));
  }
  return play([trueCards[0] || hand[0]]);
}

/* ---------- Il bicchiere ---------- */

const chanceOf = (rank) => (CUP_VALUES[rank] % 11 === 0 ? 1 : 2) / 36;
const chanceAtLeast = (rank) => CUP_VALUES.reduce((sum, _, i) => sum + (i >= rank ? chanceOf(i) : 0), 0);
const TAUNTS_CUP = ['Sotto c’è proprio quello.', 'Alza il bicchiere, se hai coraggio.', 'Non lo guardare troppo, il bicchiere.', 'Questa passa di sicuro.'];

function decideCup(table, bot, profile, level) {
  const { stage, claim, dice } = table.cup;
  const last = claim === null ? -1 : cupRank(claim);
  if (stage === 'ANSWER') {
    if (table.mustCurrentPlayerCallLiar()) return { action: 'CALL_LIAR', taunt: pick(TAUNTS_LIAR) };
    // chi dichiara poco sopra il minimo lo fa spesso perché costretto: più il numero è alto, più è raro averlo davvero
    const floor = table.cup.floor ?? -1;
    const forced = floor < 0 ? 0.12 : 1 - chanceAtLeast(floor + 1);
    const pTrue = chanceAtLeast(last) / (chanceAtLeast(last) + (0.15 + forced) * 0.55);
    const gut = clamp(1 - last / CUP_VALUES.length, 0.1, 0.9);
    const honest = level.memory * pTrue + (1 - level.memory) * gut + jitter(level.noise);
    const believeRisk = (1 - chanceAtLeast(last + 1)) * 0.62;
    if (honest < believeRisk + (profile.callAggression - 0.5) * 0.5) {
      return { action: 'CALL_LIAR', taunt: Math.random() < 0.6 ? pick(TAUNTS_LIAR) : null };
    }
    return { action: 'BELIEVE' };
  }
  const actual = cupRank(cupValue(dice));
  const lowest = last + 1;
  const top = CUP_VALUES.length - 1;
  const taunt = Math.random() < profile.talk ? pick([...TAUNTS_CUP, ...profile.lines]) : null;
  const stretch = 1 + Math.floor(Math.random() * (3 + Math.max(0, profile.bold) * 5));
  let rank = actual;
  if (actual < lowest) rank = Math.min(top, lowest + (Math.random() < 0.45 - profile.bold * 0.3 ? 0 : stretch));
  else if (Math.random() < profile.bluffChance * 0.5) rank = Math.min(top, actual + stretch);
  return { action: 'DECLARE', value: CUP_VALUES[rank], taunt };
}

const matches = (dice, face) => dice.filter((d) => d === face || (face !== 1 && d === 1)).length;

/** P(almeno k successi su n prove con probabilità p). */
export function binomAtLeast(k, n, p) {
  if (k <= 0) return 1;
  if (k > n) return 0;
  let term = (1 - p) ** n;
  let below = 0;
  for (let i = 0; i < k; i++) {
    below += term;
    term *= ((n - i) / (i + 1)) * (p / (1 - p));
  }
  return clamp(1 - below, 0, 1);
}

function decideDice(table, bot, profile, level) {
  const total = table.getAlivePlayers().length * 5;
  const unknown = Math.max(0, total - bot.dice.length);
  const bid = table.currentBid;
  const chance = (qty, face) => binomAtLeast(qty - matches(bot.dice, face), unknown, face === 1 ? 1 / 6 : 1 / 3);
  const read = (qty, face) => {
    const exact = chance(qty, face);
    const gut = clamp(1.15 - qty / Math.max(1, total * 0.42), 0, 1);
    return clamp(level.memory * exact + (1 - level.memory) * gut + jitter(level.noise * 0.7), 0, 1);
  };

  // Rilanci possibili: stessa quantità con faccia più alta, oppure +1 (e +2 se mi sento forte)
  const options = [];
  const add = (qty, face) => { if (qty >= 1 && qty <= total) options.push({ qty, face, p: read(qty, face) }); };
  for (let face = 1; face <= 6; face++) {
    if (!bid) {
      const solid = matches(bot.dice, face) + Math.floor(unknown * (face === 1 ? 0.12 : 0.24));
      add(Math.max(1, solid), face);
      add(Math.max(1, solid - 1), face);
      if (profile.bold > 0.5) add(solid + 1, face);
    } else {
      if (face > bid.face) add(bid.quantity, face);
      add(bid.quantity + 1, face);
    }
  }
  options.sort((a, b) => b.p - a.p);

  if (bid) {
    const pTrue = read(bid.quantity, bid.face);
    const pExact = chance(bid.quantity, bid.face) - chance(bid.quantity + 1, bid.face);
    const raise = options[0]?.p ?? 0;
    if (!options.length) return { action: 'CALL_LIAR', taunt: pick(TAUNTS_LIAR) };
    if (pExact > 0.26 && bid.quantity >= 2 && raise < 0.45 && Math.random() < 0.3) {
      return { action: 'CALL_SPOT_ON', taunt: pick(TAUNTS_SPOT_ON) };
    }
    const doubt = 1 - pTrue + (profile.callAggression - 0.5) * 0.3 - level.diceCall;
    if (doubt > 0.5 && doubt > raise + profile.bluffChance * 0.45) {
      return { action: 'CALL_LIAR', taunt: Math.random() < 0.65 ? pick(TAUNTS_LIAR) : null };
    }
  }

  // Un bluff ogni tanto: sceglie il secondo o terzo rilancio invece del migliore
  const idx = Math.random() < profile.bluffChance * 0.6 ? Math.min(options.length - 1, 1 + Math.floor(Math.random() * 2)) : 0;
  const choice = options[idx];
  return {
    action: 'PLACE_BID',
    quantity: choice.qty,
    face: choice.face,
    taunt: Math.random() < profile.talk ? pick([...TAUNTS_DICE_BID, ...profile.lines]) : null
  };
}

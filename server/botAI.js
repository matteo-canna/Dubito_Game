import { CARD_TYPES } from '../shared/constants.js';

const BOT_PERSONALITIES = {
  scubby: { bluffChance: 0.34, callAggression: 0.45, name: 'Scubby (Bot)' },
  foxy: { bluffChance: 0.45, callAggression: 0.55, name: 'Foxy (Bot)' },
  bristle: { bluffChance: 0.25, callAggression: 0.62, name: 'Bristle (Bot)' },
  toar: { bluffChance: 0.38, callAggression: 0.70, name: 'Toar (Bot)' }
};

const TAUNTS_PLAY = [
  'Tutte vere, giuro sul tavolo.',
  'Guarda altrove, non sto bluffando.',
  'Fatti sotto se hai coraggio.',
  'Mano pulita stavolta.',
  'Vediamo chi suda per primo…'
];

const TAUNTS_CHALLENGE = [
  'Stai mentendo spudoratamente! DUBITO!',
  'Non ci crede nessuno! DUBITO!',
  'Tira fuori quelle carte! DUBITO!',
  'Ti trema la mano… DUBITO!'
];

export function getBotProfile(characterId) {
  return BOT_PERSONALITIES[characterId] || { bluffChance: 0.35, callAggression: 0.5, name: 'Bot' };
}

/**
 * Decides a bot's next action on its turn.
 * Returns { action: 'CHALLENGE' } | { action: 'PLAY_CARDS', cardIds: string[], taunt?: string }
 */
export function decideBotMove(room, botPlayer) {
  const profile = getBotProfile(botPlayer.characterId);

  // 1. Mandatory call if everyone else is out of cards
  if (room.mustCurrentPlayerChallenge()) {
    return {
      action: 'CHALLENGE',
      taunt: pick(TAUNTS_CHALLENGE)
    };
  }

  // 2. Decide whether to challenge on previous play
  if (room.lastPlay && room.lastPlay.playerId !== botPlayer.id) {
    const claimedCount = room.lastPlay.count;
    const myMatchingCount = botPlayer.hand.filter(
      (c) => c.type === room.tableCard || c.type === CARD_TYPES.JOKER
    ).length;

    // Out of 8 total valid cards (6 table + 2 jokers), card-counting raises suspicion
    let suspicion = 0.14;
    if (claimedCount === 2) suspicion += 0.16;
    if (claimedCount === 3) suspicion += 0.38;
    if (myMatchingCount >= 3) suspicion += 0.18;
    if (myMatchingCount + claimedCount >= 6) suspicion += 0.28;
    if (room.tablePileCount >= 6) suspicion += 0.14;

    // If previous player just played their very last cards, higher pressure to challenge
    const prevPlayer = room.players.find((p) => p.id === room.lastPlay.playerId);
    if (prevPlayer && prevPlayer.hand.length === 0) {
      suspicion += 0.22;
    }

    const threshold = 1.05 - profile.callAggression * 0.55;
    if (Math.random() < suspicion * (0.7 + profile.callAggression * 0.65) && suspicion > threshold * 0.45) {
      return {
        action: 'CHALLENGE',
        taunt: Math.random() < 0.6 ? pick(TAUNTS_CHALLENGE) : null
      };
    }
  }

  // 3. Otherwise, choose 1-3 cards to play
  const hand = botPlayer.hand;
  const devilCard = hand.find((c) => c.type === CARD_TYPES.DEVIL);
  const trueCards = hand.filter((c) => c.type === room.tableCard || c.type === CARD_TYPES.JOKER);
  const falseCards = hand.filter(
    (c) => c.type !== room.tableCard && c.type !== CARD_TYPES.JOKER && c.type !== CARD_TYPES.DEVIL
  );

  // Devil card trap: bots occasionally bait opponents with it!
  if (devilCard && (hand.length === 1 || Math.random() < 0.38)) {
    return {
      action: 'PLAY_CARDS',
      cardIds: [devilCard.id],
      taunt: Math.random() < 0.45 ? 'Una sola carta… ti fidi?' : null
    };
  }

  let chosen = [];

  if (trueCards.length > 0 && Math.random() > profile.bluffChance) {
    // Play 1 to min(3, trueCards.length) truthful cards (prefer playing 1-2 to stay flexible)
    const maxPlay = Math.min(3, trueCards.length);
    const count = maxPlay === 1 ? 1 : Math.random() < 0.65 ? Math.min(2, maxPlay) : maxPlay;
    chosen = trueCards.slice(0, count);
  } else if (falseCards.length > 0) {
    // Bluff with 1-2 false cards (occasionally mixed with a true card)
    const count = Math.min(falseCards.length, Math.random() < 0.7 ? 1 : 2);
    chosen = falseCards.slice(0, count);
  } else if (trueCards.length > 0) {
    chosen = [trueCards[0]];
  } else {
    chosen = [hand[0]];
  }

  return {
    action: 'PLAY_CARDS',
    cardIds: chosen.map((c) => c.id),
    taunt: Math.random() < 0.25 ? pick(TAUNTS_PLAY) : null
  };
}

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

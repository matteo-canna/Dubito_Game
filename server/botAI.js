import { CARD_TYPES, GAME_MODES } from '../shared/constants.js';

const BOT_PERSONALITIES = {
  scubby: { bluffChance: 0.34, callAggression: 0.45, name: 'Scubby (Bot)' },
  foxy: { bluffChance: 0.45, callAggression: 0.55, name: 'Foxy (Bot)' },
  bristle: { bluffChance: 0.25, callAggression: 0.62, name: 'Bristle (Bot)' },
  toar: { bluffChance: 0.38, callAggression: 0.70, name: 'Toar (Bot)' }
};

const BOT_VARIANT_NAMES = {
  scubby: ['Scubby (Bot)', 'Rocco (Bot)', 'Vito (Bot)'],
  foxy: ['Foxy (Bot)', 'Vera (Bot)', 'Cleo (Bot)'],
  bristle: ['Bristle (Bot)', 'Bruno (Bot)', 'Gino (Bot)'],
  toar: ['Toar (Bot)', 'Dante (Bot)', 'Nadia (Bot)']
};

const TAUNTS_PLAY = [
  'Tutte vere, giuro sul tavolo.',
  'Guarda altrove, non sto bluffando.',
  'Fatti sotto se hai coraggio.',
  'Mano pulita stavolta.',
  'Vediamo chi suda per primo…'
];

const TAUNTS_LIAR = [
  'Stai mentendo spudoratamente! LIAR!',
  'Non ci crede nessuno! LIAR!',
  'Tira fuori tutto! LIAR!',
  'Ti trema la mano… LIAR!'
];

const TAUNTS_DICE_BID = [
  'I miei dadi non mentono.',
  'Rilancio senza paura.',
  'Contali bene sotto quel bicchiere…',
  'Questo tavolo puzza di veleno.'
];

const TAUNTS_SPOT_ON = [
  'ESATTO AL MILLIMETRO! SPOT ON!',
  'Ho fatto i conti giusti: bevete tutti!'
];

export function getBotProfile(characterId, variantIndex = 0) {
  const base = BOT_PERSONALITIES[characterId] || { bluffChance: 0.35, callAggression: 0.5, name: 'Bot' };
  const names = BOT_VARIANT_NAMES[characterId];
  const vIdx = Math.max(0, Number(variantIndex) || 0);
  const name = names ? names[vIdx % names.length] : base.name;
  // Slightly vary bluff/aggression across variants so 11 bots feel distinct!
  const offset = (vIdx - 1) * 0.05;
  return {
    bluffChance: Math.max(0.15, Math.min(0.65, base.bluffChance + offset)),
    callAggression: Math.max(0.25, Math.min(0.85, base.callAggression - offset * 0.6)),
    name
  };
}

export function decideBotMove(room, botPlayer) {
  if (room.gameMode === GAME_MODES.DICE) {
    return decideBotDiceMove(room, botPlayer);
  }
  return decideBotDeckMove(room, botPlayer);
}

function decideBotDeckMove(room, botPlayer) {
  const profile = getBotProfile(botPlayer.characterId);

  if (room.mustCurrentPlayerCallLiar()) {
    return { action: 'CALL_LIAR', taunt: pick(TAUNTS_LIAR) };
  }

  if (room.lastPlay && room.lastPlay.playerId !== botPlayer.id) {
    const claimedCount = room.lastPlay.count;
    const myMatchingCount = botPlayer.hand.filter(
      (c) => c.type === room.tableCard || c.type === CARD_TYPES.JOKER
    ).length;

    const aliveCount = room.getAlivePlayers().length;
    const deckCount = Math.max(1, Math.ceil(aliveCount / 4));
    const maxMatchingPerDeck = 8 * deckCount; // 6 matching + 2 jokers per deck

    let suspicion = 0.14;
    if (claimedCount === 2) suspicion += 0.16;
    if (claimedCount === 3) suspicion += 0.38;
    if (myMatchingCount >= 3) suspicion += 0.14;
    if (myMatchingCount + claimedCount >= Math.min(6, Math.ceil(maxMatchingPerDeck * 0.72))) suspicion += 0.26;
    if (room.tablePileCount >= 6 * deckCount) suspicion += 0.14;

    const prevPlayer = room.players.find((p) => p.id === room.lastPlay.playerId);
    if (prevPlayer && prevPlayer.hand.length === 0) suspicion += 0.22;

    const threshold = 1.05 - profile.callAggression * 0.55;
    if (Math.random() < suspicion * (0.7 + profile.callAggression * 0.65) && suspicion > threshold * 0.45) {
      return {
        action: 'CALL_LIAR',
        taunt: Math.random() < 0.6 ? pick(TAUNTS_LIAR) : null
      };
    }
  }

  const hand = botPlayer.hand;
  const devilCard = hand.find((c) => c.type === CARD_TYPES.DEVIL);
  const trueCards = hand.filter((c) => c.type === room.tableCard || c.type === CARD_TYPES.JOKER);
  const falseCards = hand.filter(
    (c) => c.type !== room.tableCard && c.type !== CARD_TYPES.JOKER && c.type !== CARD_TYPES.DEVIL
  );

  if (devilCard && (hand.length === 1 || Math.random() < 0.38)) {
    return {
      action: 'PLAY_CARDS',
      cardIds: [devilCard.id],
      taunt: Math.random() < 0.45 ? 'Una sola carta… ti fidi?' : null
    };
  }

  let chosen = [];
  if (trueCards.length > 0 && Math.random() > profile.bluffChance) {
    const maxPlay = Math.min(3, trueCards.length);
    const count = maxPlay === 1 ? 1 : Math.random() < 0.65 ? Math.min(2, maxPlay) : maxPlay;
    chosen = trueCards.slice(0, count);
  } else if (falseCards.length > 0) {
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

function countMyDiceForFace(dice, face) {
  let count = 0;
  for (const d of dice) {
    if (d === face || (face !== 1 && d === 1)) count += 1;
  }
  return count;
}

function decideBotDiceMove(room, botPlayer) {
  const profile = getBotProfile(botPlayer.characterId);
  const alivePlayers = room.getAlivePlayers();
  const totalDice = alivePlayers.length * 5;
  const unknownDice = Math.max(0, totalDice - botPlayer.dice.length);
  const curBid = room.currentBid;

  // Evaluate existing bid
  if (curBid) {
    const myMatches = countMyDiceForFace(botPlayer.dice, curBid.face);
    // Expected matches among unknown dice (1s are wildcards for faces 2..6 -> prob 2/6 = 1/3)
    const prob = curBid.face === 1 ? 1 / 6 : 2 / 6;
    const expectedTotal = myMatches + unknownDice * prob;

    // Very high bid -> definitely call LIAR
    if (curBid.quantity >= totalDice) {
      return { action: 'CALL_LIAR', taunt: pick(TAUNTS_LIAR) };
    }

    // Bold Spot On attempt if expectedTotal is right on the money
    if (Math.abs(curBid.quantity - expectedTotal) < 0.42 && curBid.quantity >= 3 && Math.random() < 0.16) {
      return { action: 'CALL_SPOT_ON', taunt: pick(TAUNTS_SPOT_ON) };
    }

    // Call LIAR when bid exceeds expected + personality tolerance
    const overage = curBid.quantity - expectedTotal;
    const tolerance = 1.65 - profile.callAggression * 0.9;
    if (overage > tolerance || (overage > 0.65 && Math.random() < 0.35 + profile.callAggression * 0.35)) {
      return {
        action: 'CALL_LIAR',
        taunt: Math.random() < 0.65 ? pick(TAUNTS_LIAR) : null
      };
    }
  }

  // Choose a smart valid higher bid based on bot's strongest face
  let bestFace = 2;
  let bestCount = -1;
  for (let f = 2; f <= 6; f++) {
    const c = countMyDiceForFace(botPlayer.dice, f);
    if (c > bestCount || (c === bestCount && Math.random() < 0.4)) {
      bestCount = c;
      bestFace = f;
    }
  }

  if (!curBid) {
    // Opening bid: conservative-to-medium count of bot's strongest face
    const openQty = Math.max(1, Math.min(totalDice - 1, bestCount + Math.floor(unknownDice * 0.22)));
    return {
      action: 'PLACE_BID',
      quantity: openQty,
      face: bestFace,
      taunt: Math.random() < 0.25 ? pick(TAUNTS_DICE_BID) : null
    };
  }

  // Raise minimally (either higher face at same quantity, or quantity + 1)
  if (curBid.face < 6 && bestFace > curBid.face && Math.random() < 0.65) {
    return {
      action: 'PLACE_BID',
      quantity: curBid.quantity,
      face: bestFace,
      taunt: Math.random() < 0.22 ? pick(TAUNTS_DICE_BID) : null
    };
  }

  if (curBid.face < 6 && Math.random() < 0.45) {
    return {
      action: 'PLACE_BID',
      quantity: curBid.quantity,
      face: curBid.face + 1,
      taunt: Math.random() < 0.2 ? pick(TAUNTS_DICE_BID) : null
    };
  }

  return {
    action: 'PLACE_BID',
    quantity: Math.min(totalDice, curBid.quantity + 1),
    face: Math.random() < 0.7 ? bestFace : Math.max(2, curBid.face),
    taunt: Math.random() < 0.22 ? pick(TAUNTS_DICE_BID) : null
  };
}

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

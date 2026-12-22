export const GAME_MODES = {
  DECK: 'DECK',
  DICE: 'DICE'
};

export const CARD_TYPES = {
  ACE: 'ACE',
  KING: 'KING',
  QUEEN: 'QUEEN',
  JOKER: 'JOKER',
  DEVIL: 'DEVIL'
};

export const TABLE_TYPES = [CARD_TYPES.ACE, CARD_TYPES.KING, CARD_TYPES.QUEEN];

export const CARD_LABELS = {
  ACE: { short: 'A', name: 'Assi', singular: 'Asso', color: '#e63946' },
  KING: { short: 'K', name: 'Re', singular: 'Re', color: '#f4a261' },
  QUEEN: { short: 'Q', name: 'Regine', singular: 'Regina', color: '#e76f51' },
  JOKER: { short: '★', name: 'Jolly', singular: 'Jolly', color: '#a855f7' },
  DEVIL: { short: 'Ψ', name: 'Diavolo', singular: 'Carta del Diavolo', color: '#dc2626' }
};

export const GAME_PHASES = {
  LOBBY: 'LOBBY',
  DEALING: 'DEALING',
  PLAYING: 'PLAYING',
  REVEALING: 'REVEALING',
  ROULETTE: 'ROULETTE',
  POISON: 'POISON',
  MATCH_OVER: 'MATCH_OVER'
};

export const EMOTES = {
  SLAM: { id: 'SLAM', label: 'Sbatti Pugno', icon: '✊', key: '1' },
  POINT: { id: 'POINT', label: 'Sospetta', icon: '🫵', key: '2' },
  LAUGH: { id: 'LAUGH', label: 'Beffardo', icon: '😈', key: '3' },
  SWEAT: { id: 'SWEAT', label: 'Panico', icon: '😰', key: '4' }
};

export const CHARACTERS = [
  {
    id: 'scubby',
    name: 'Scubby',
    species: 'Cane da Guardia',
    bio: 'Tatuato, nervoso, non toglie mai gli occhi dal piatto.',
    furColor: 0x9b7653,
    snoutColor: 0xc9a984,
    jacketColor: 0x262930,
    accentColor: 0x991b1b,
    eyeColor: 0xf59e0b
  },
  {
    id: 'foxy',
    name: 'Foxy',
    species: 'Volpe Gotica',
    bio: 'Sguardo glaciale e bluff chirurgico. Mai fidarsi del suo sorriso.',
    furColor: 0xb84a27,
    snoutColor: 0xecd9c6,
    jacketColor: 0x1a1523,
    accentColor: 0x7e22ce,
    eyeColor: 0x38bdf8
  },
  {
    id: 'bristle',
    name: 'Bristle',
    species: 'Maiale Macellaio',
    bio: 'Pesante, brutale, suda freddo solo quando resta un colpo.',
    furColor: 0xd9a09b,
    snoutColor: 0xe6b5b0,
    jacketColor: 0x3b2f2f,
    accentColor: 0x7f1d1d,
    eyeColor: 0xfef08a
  },
  {
    id: 'toar',
    name: 'Toar',
    species: 'Toro Rissoso',
    bio: 'Massiccio e impulsivo. Quando grida «Dubito!» trema il tavolo.',
    furColor: 0x3a322d,
    snoutColor: 0x5c4f47,
    jacketColor: 0x3d1920,
    accentColor: 0xd97706,
    eyeColor: 0xef4444
  }
];

export const SEAT_RADIUS = 1.72;
export const SEAT_POSITIONS = [
  { index: 0, angle: 0, x: 0, z: SEAT_RADIUS, yaw: Math.PI },
  { index: 1, angle: Math.PI / 2, x: SEAT_RADIUS, z: 0, yaw: -Math.PI / 2 },
  { index: 2, angle: Math.PI, x: 0, z: -SEAT_RADIUS, yaw: 0 },
  { index: 3, angle: (3 * Math.PI) / 2, x: -SEAT_RADIUS, z: 0, yaw: Math.PI / 2 }
];

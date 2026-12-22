export const APP_VERSION = '1.0.0';
export const APP_VERSION_LABEL = 'v 1.0';
export const GITHUB_REPO = 'matteo-canna/liars-bar-3d-demo';
export const REMOTE_VERSION_URL = 'https://matteo-canna.github.io/liars-bar-3d-demo/version.json';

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
    bio: 'Rottweiler in canotta nera e catena d’oro: non toglie mai gli occhi dal piatto.',
    furColor: 0x222020,
    snoutColor: 0xa06a3c,
    jacketColor: 0x151518,
    accentColor: 0xd4a02c,
    eyeColor: 0xd98a2b
  },
  {
    id: 'foxy',
    name: 'Foxy',
    species: 'Volpe Gotica',
    bio: 'Volpe gotica con croce d’argento e bluff chirurgico. Mai fidarsi del suo sorriso.',
    furColor: 0xb4431c,
    snoutColor: 0xead8c4,
    jacketColor: 0x121016,
    accentColor: 0xd4d8e2,
    eyeColor: 0x38bdf8
  },
  {
    id: 'bristle',
    name: 'Bristle',
    species: 'Maiale Macellaio',
    bio: 'Pesante, barbuto, in t-shirt bianca stretta: suda freddo solo all’ultimo colpo.',
    furColor: 0xc98c82,
    snoutColor: 0xd89c92,
    jacketColor: 0xd2cec6,
    accentColor: 0x1a1716,
    eyeColor: 0xe6c86e
  },
  {
    id: 'toar',
    name: 'Toar',
    species: 'Bufalo Rissoso',
    bio: 'Colosso in camicia nera con corna ricurve. Quando grida «Dubito!» trema il tavolo.',
    furColor: 0x2a1f1b,
    snoutColor: 0x1e1816,
    jacketColor: 0x161618,
    accentColor: 0xc8922e,
    eyeColor: 0xd94426
  }
];

export const SEAT_RADIUS = 1.72;
export const SEAT_POSITIONS = [
  { index: 0, angle: 0, x: 0, z: SEAT_RADIUS, yaw: Math.PI },
  { index: 1, angle: Math.PI / 2, x: SEAT_RADIUS, z: 0, yaw: -Math.PI / 2 },
  { index: 2, angle: Math.PI, x: 0, z: -SEAT_RADIUS, yaw: 0 },
  { index: 3, angle: (3 * Math.PI) / 2, x: -SEAT_RADIUS, z: 0, yaw: Math.PI / 2 }
];

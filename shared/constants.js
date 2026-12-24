export const APP_VERSION = '2.4.0';
export const APP_VERSION_LABEL = 'v 2.4';

export const GAME_MODES = {
  DECK: 'DECK',
  DICE: 'DICE',
  CUP: 'CUP'
};

/**
 * Il bicchiere: due dadi letti come un numero, dal più debole al più forte.
 * Prima le coppie miste (31…65), poi i doppi, in cima il 21.
 */
export const CUP_VALUES = [31, 32, 41, 42, 43, 51, 52, 53, 54, 61, 62, 63, 64, 65, 11, 22, 33, 44, 55, 66, 21];
export const CUP_TOP = 21;
export const cupValue = ([a, b]) => Math.max(a, b) * 10 + Math.min(a, b);
export const cupRank = (value) => CUP_VALUES.indexOf(value);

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
    bio: 'Coppola, bretelle e catena d’oro: non toglie mai gli occhi dal piatto.',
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
    bio: 'Cappellino, croce d’argento e bluff chirurgico. Mai fidarsi del suo sorriso.',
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
    bio: 'Bombetta, barba nera e grembiule di cuoio: suda freddo solo all’ultimo colpo.',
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
    bio: 'Gilet gessato, cravatta rossa e corna d’oro. Quando grida «Dubito!» trema il tavolo.',
    furColor: 0x2a1f1b,
    snoutColor: 0x1e1816,
    jacketColor: 0x161618,
    accentColor: 0xc8922e,
    eyeColor: 0xd94426
  },
  {
    id: 'corvo',
    name: 'Corvo',
    species: 'Corvo Croupier',
    bio: 'Visiera verde, monocolo e memoria di ferro: conta ogni carta che tocca il tavolo.',
    furColor: 0x23242e,
    snoutColor: 0x4a4440,
    jacketColor: 0x24344a,
    accentColor: 0x2f8f56,
    eyeColor: 0xdcb233
  },
  {
    id: 'velvet',
    name: 'Velvet',
    species: 'Gatta Flapper',
    bio: 'Perle, piuma e abito smeraldo: sorride sempre, soprattutto quando mente.',
    furColor: 0x6c7384,
    snoutColor: 0xdcdce0,
    jacketColor: 0x0d5a40,
    accentColor: 0xeee4d2,
    eyeColor: 0x7ad94f
  },
  {
    id: 'nilo',
    name: 'Nilo',
    species: 'Coccodrillo Gangster',
    bio: 'Completo panna, borsalino e un dente d’oro: piange soltanto quando vince.',
    furColor: 0x35572a,
    snoutColor: 0xccbd80,
    jacketColor: 0xdbcca8,
    accentColor: 0x6b0d10,
    eyeColor: 0xedb81f
  },
  {
    id: 'presto',
    name: 'Presto',
    species: 'Coniglio Illusionista',
    bio: 'Cilindro, guanti bianchi e un asso nel nastro: tu guardi una mano, lui usa l’altra.',
    furColor: 0xdbd4c7,
    snoutColor: 0xdb8a85,
    jacketColor: 0x331f57,
    accentColor: 0x800912,
    eyeColor: 0x9e61db
  }
];

export const BOT_LEVELS = {
  EASY: { id: 'EASY', label: 'Facile', hint: 'Si fidano spesso e bluffano male' },
  NORMAL: { id: 'NORMAL', label: 'Normale', hint: 'Avversari equilibrati' },
  EXPERT: { id: 'EXPERT', label: 'Esperto', hint: 'Contano carte e probabilità' }
};

// Come gioca un bot, qualunque sia il personaggio: si vede in sala e durante la partita.
export const BOT_TEMPERS = {
  LIAR: { id: 'LIAR', label: 'Bugiardo nato', hint: 'Mente anche quando non serve' },
  SKEPTIC: { id: 'SKEPTIC', label: 'Diffidente', hint: 'Dubita quasi di tutto' },
  HONEST: { id: 'HONEST', label: 'Onesto', hint: 'Mente solo se è costretto' },
  RECKLESS: { id: 'RECKLESS', label: 'Spericolato', hint: 'Alza sempre la posta' },
  COLD: { id: 'COLD', label: 'Calcolatore', hint: 'Fa i conti e non parla' }
};

// I colpi di scena: ne può uscire uno all'inizio di un giro e vale fino alla fine del giro.
export const TWISTS = {
  DOUBLE: { id: 'DOUBLE', label: 'Doppio rischio', hint: 'Chi perde il giro rischia due volte.' },
  REVERSE: { id: 'REVERSE', label: 'Al contrario', hint: 'Si gioca nel verso opposto.' },
  HURRY: { id: 'HURRY', label: 'Di fretta', hint: 'Dieci secondi a mossa.' },
  RELIEF: { id: 'RELIEF', label: 'Boccata d’aria', hint: 'Chi ha ragione cancella un rischio già corso.' },
  OPEN: { id: 'OPEN', label: 'Mano aperta', hint: 'Tutti mostrano qualcosa di quello che hanno.' }
};

export const VENUES = {
  PUB: { id: 'PUB', label: 'Speakeasy', hint: 'Mattoni, bancone e pianoforte' },
  ROOF: { id: 'ROOF', label: 'Terrazza', hint: 'In cima al palazzo, sotto la luna' }
};

// La partita lampo fissa queste regole
export const BLITZ = { turnSeconds: 15, chambers: 3, vials: 1 };

// Regole che l'host può cambiare in lobby: min, max e valore predefinito.
export const RULE_LIMITS = {
  turnSeconds: { min: 0, max: 120, def: 45 }, // 0 = nessun limite di tempo
  chambers: { min: 3, max: 6, def: 6 },
  vials: { min: 1, max: 4, def: 2 },
  jokers: { min: 0, max: 4, def: 2 }
};

export const MAX_PLAYERS = 12;
export const DEFAULT_MAX_PLAYERS = 4;
export const MAX_PLAYERS_PER_PARALLEL_TABLE = 4;

export const TABLE_LAYOUTS = {
  SINGLE: 'SINGLE',
  MULTI: 'MULTI'
};

/** Quante persone per tavolo quando si gioca su più tavoli: mai più di 4, mai una da sola. */
export function splitTables(count) {
  const tables = count <= 4 ? 1 : count <= 8 ? 2 : 3;
  return Array.from({ length: tables }, (_, i) => Math.ceil((count - i) / tables));
}

export const CHARACTER_VARIANTS = [
  {
    id: 0,
    label: 'Classico',
    badgeColor: '#d4a02c',
    tintHex: null,
    accentHex: 0xd4a02c
  },
  {
    id: 1,
    label: 'Cremisi',
    badgeColor: '#d94848',
    tintHex: 0x7c1d24,
    accentHex: 0xe65c5c
  },
  {
    id: 2,
    label: 'Smeraldo',
    badgeColor: '#2ea87e',
    tintHex: 0x164e3e,
    accentHex: 0x38c996
  }
];

export const SEAT_RADIUS = 1.72;

export function getTableMetrics(seatCount = 4) {
  const n = Math.max(2, Math.min(MAX_PLAYERS, Number(seatCount) || 4));
  if (n <= 4) {
    return {
      seatCount: n,
      seatRadius: SEAT_RADIUS,
      tableScale: 1.0,
      feltRadius: 1.14,
      avatarScale: 1.0,
      cameraDistFactor: 1.0
    };
  }
  const extra = (n - 4) / (MAX_PLAYERS - 4); // 0..1 for 4..12 seats
  const tableScale = 1 + extra * 0.77; // fino a 1,77 volte il tavolo da quattro
  const avatarScale = n >= 10 ? 0.88 : n >= 7 ? 0.94 : 0.98;
  const feltRadius = 1.14 * tableScale;
  return {
    seatCount: n,
    // la distanza fra chi siede e il panno non cambia: le mani arrivano sempre al tavolo
    seatRadius: Number((feltRadius + (SEAT_RADIUS - 1.14) * avatarScale).toFixed(3)),
    tableScale: Number(tableScale.toFixed(3)),
    feltRadius: Number(feltRadius.toFixed(3)),
    avatarScale,
    cameraDistFactor: Number((1.0 + extra * 0.22).toFixed(3))
  };
}

export function getSeatPositions(seatCount = 4) {
  const count = Math.max(2, Math.min(MAX_PLAYERS, Number(seatCount) || 4));
  const { seatRadius } = getTableMetrics(count);
  const seats = [];
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2;
    const x = Math.abs(Math.sin(angle)) < 1e-12 ? 0 : Math.sin(angle) * seatRadius;
    const z = Math.abs(Math.cos(angle)) < 1e-12 ? 0 : Math.cos(angle) * seatRadius;
    let yaw = Math.atan2(-x, -z);
    if (Math.abs(yaw + Math.PI) < 1e-9) yaw = Math.PI;
    seats.push({ index: i, angle, x, z, yaw });
  }
  return seats;
}

export const SEAT_POSITIONS = getSeatPositions(4);

// Siti da cui il gioco pubblicato può collegarsi a un server (altri: variabile ALLOWED_ORIGINS).
export const APP_ORIGINS = ['https://matteo-canna.github.io'];

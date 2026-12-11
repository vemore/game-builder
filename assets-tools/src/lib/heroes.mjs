// Playable-character index (GB-002): groups the frames / models of the character packs into one
// entry per hero, with readable FR/EN names and the genres / views each hero suits.
// Pure: works on a list of manifest-like entries ({ path, width, height, library, source,
// author }) so it can be tested without any downloaded pack. Output matches HeroEntrySchema.

import { SHEETS, sheetCell } from '../../../packages/shared/src/pack-roles.ts';
import {
  compositeHeroes,
  compositeHeroFacing,
  effectiveDirection,
} from '../../../packages/shared/src/composites.ts';

const COLORS = {
  beige: ['beige', 'beige'],
  blue: ['bleu', 'blue'],
  green: ['vert', 'green'],
  pink: ['rose', 'pink'],
  purple: ['violet', 'purple'],
  yellow: ['jaune', 'yellow'],
  brown: ['marron', 'brown'],
};
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** [fr, en] of the animals of Kenney's Animal Pack. */
const ANIMALS = {
  bear: ['ours', 'bear'],
  buffalo: ['buffle', 'buffalo'],
  chick: ['poussin', 'chick'],
  chicken: ['poule', 'chicken'],
  cow: ['vache', 'cow'],
  crocodile: ['crocodile', 'crocodile'],
  dog: ['chien', 'dog'],
  duck: ['canard', 'duck'],
  elephant: ['éléphant', 'elephant'],
  frog: ['grenouille', 'frog'],
  giraffe: ['girafe', 'giraffe'],
  goat: ['chèvre', 'goat'],
  gorilla: ['gorille', 'gorilla'],
  hippo: ['hippopotame', 'hippo'],
  horse: ['cheval', 'horse'],
  monkey: ['singe', 'monkey'],
  moose: ['élan', 'moose'],
  narwhal: ['narval', 'narwhal'],
  owl: ['hibou', 'owl'],
  panda: ['panda', 'panda'],
  parrot: ['perroquet', 'parrot'],
  penguin: ['pingouin', 'penguin'],
  pig: ['cochon', 'pig'],
  rabbit: ['lapin', 'rabbit'],
  rhino: ['rhinocéros', 'rhino'],
  sloth: ['paresseux', 'sloth'],
  snake: ['serpent', 'snake'],
  walrus: ['morse', 'walrus'],
  whale: ['baleine', 'whale'],
  zebra: ['zèbre', 'zebra'],
};

/** Top-down shooter folders -> [fr, en, tags]. */
const SHOOTER = {
  'Man Blue': ['Homme en bleu', 'Man in blue', ['man', 'human']],
  'Man Brown': ['Homme en marron', 'Man in brown', ['man', 'human']],
  'Man Old': ['Vieil homme', 'Old man', ['man', 'human', 'old']],
  'Woman Green': ['Femme en vert', 'Woman in green', ['woman', 'human']],
  'Hitman 1': ['Agent secret', 'Secret agent', ['agent', 'human']],
  'Robot 1': ['Robot', 'Robot', ['robot']],
  'Soldier 1': ['Soldat', 'Soldier', ['soldier', 'human']],
  'Survivor 1': ['Survivant', 'Survivor', ['survivor', 'human']],
  'Zombie 1': ['Zombie', 'Zombie', ['zombie', 'monster']],
};

/** Pixel Shmup ships by number -> [fr, en, color tag]. */
const SHIPS = [
  ['Grand vaisseau bleu', 'Big blue spaceship', 'blue'],
  ['Grand vaisseau rouge', 'Big red spaceship', 'red'],
  ['Grand vaisseau vert', 'Big green spaceship', 'green'],
  ['Grand vaisseau jaune', 'Big yellow spaceship', 'yellow'],
  ['Petit vaisseau bleu', 'Small blue spaceship', 'blue'],
  ['Petit vaisseau rouge', 'Small red spaceship', 'red'],
  ['Petit vaisseau vert', 'Small green spaceship', 'green'],
  ['Petit vaisseau jaune', 'Small yellow spaceship', 'yellow'],
];

/** Tiny Dungeon tiles that are characters -> [fr, en, tags]. */
const DUNGEON = {
  '0084': ['Sorcier', 'Wizard', ['wizard', 'magic']],
  '0085': ['Aventurier', 'Adventurer', ['human', 'adventurer']],
  '0086': ['Moine', 'Monk', ['human', 'monk']],
  '0087': ['Viking', 'Viking', ['viking', 'human']],
  '0088': ['Barbare', 'Barbarian', ['barbarian', 'human']],
  '0096': ['Chevalier', 'Knight', ['knight', 'human']],
  '0097': ['Chevalier à visière', 'Visor knight', ['knight', 'human']],
  '0098': ['Écuyer', 'Squire', ['human', 'boy']],
  '0099': ['Aventurière', 'Adventuress', ['human', 'girl']],
  '0100': ['Guerrière', 'Warrior', ['human', 'woman', 'warrior']],
};

/** Kenney Blocky Characters (3D) letter -> [fr, en, tags]. */
const BLOCKY = {
  a: ['Explorateur', 'Explorer', ['human']],
  b: ['Garçon en rouge', 'Boy in red', ['human', 'boy']],
  c: ['Garçon en vert', 'Boy in green', ['human', 'boy']],
  d: ['Mannequin jaune', 'Yellow dummy', ['dummy']],
  e: ['Garçon en violet', 'Boy in purple', ['human', 'boy']],
  f: ['Sportif vert', 'Green sporty boy', ['human', 'boy']],
  g: ['Robot rouge', 'Red robot', ['robot']],
  h: ['Robot violet', 'Purple robot', ['robot']],
  i: ['Docteur', 'Doctor', ['human', 'doctor']],
  j: ['Policier', 'Police officer', ['human', 'police']],
  k: ['Garçon en marron', 'Boy in brown', ['human', 'boy']],
  l: ['Zombie vert', 'Green zombie', ['zombie', 'monster']],
  m: ['Randonneur', 'Hiker', ['human']],
  n: ['Fille en vert', 'Girl in green', ['human', 'girl']],
  o: ['Orque', 'Orc', ['orc', 'monster']],
  p: ['Aventurier', 'Adventurer', ['human', 'adventurer']],
  q: ['Homme en costume', 'Man in a suit', ['human', 'man']],
  r: ['Ninja', 'Ninja', ['ninja', 'human']],
};

/** Kenney Mini Characters (3D) -> [fr, en, tags]. */
const MINI = {
  'female-a': ['Rebelle', 'Rebel', ['human', 'girl']],
  'female-b': ['Fille aux couettes', 'Girl with pigtails', ['human', 'girl']],
  'female-c': ['Fille au bandeau rouge', 'Girl with a red headband', ['human', 'girl']],
  'female-d': ['Fille rousse', 'Red-haired girl', ['human', 'girl']],
  'female-e': ['Fille en blanc', 'Girl in white', ['human', 'girl']],
  'female-f': ['Fille aux cheveux longs', 'Girl with long hair', ['human', 'girl']],
  'male-a': ['Garçon à lunettes', 'Boy with glasses', ['human', 'boy']],
  'male-b': ['Homme chauve', 'Bald man', ['human', 'man']],
  'male-c': ['Petit policier', 'Little police officer', ['human', 'police']],
  'male-d': ['Petit homme en costume', 'Little man in a suit', ['human', 'man']],
  'male-e': ['Scientifique', 'Scientist', ['human', 'scientist']],
  'male-f': ['Petit garçon en vert', 'Little boy in green', ['human', 'boy']],
  'male-g': ['Pirate', 'Pirate', ['pirate', 'human']],
  alien: ['Alien violet', 'Purple alien', ['alien', 'monster']],
  knight: ['Chevalier', 'Knight', ['knight', 'human']],
  raider: ['Pillard', 'Raider', ['human', 'adventurer']],
  robot: ['Petit robot violet', 'Little purple robot', ['robot']],
  soldier: ['Soldat', 'Soldier', ['soldier', 'human']],
  worker: ['Ouvrier', 'Worker', ['human', 'worker']],
  zombie: ['Zombie', 'Zombie', ['zombie', 'monster']],
};

/** Kenney Cube Pets (3D): file name animal-<key> -> [fr, en]. */
const PETS = {
  bunny: ['Lapin cube', 'Cube bunny', ['rabbit', 'bunny']],
  cat: ['Chat cube', 'Cube cat', ['cat']],
  caterpillar: ['Chenille cube', 'Cube caterpillar', ['caterpillar']],
  chick: ['Poussin cube', 'Cube chick', ['chick', 'bird']],
  cow: ['Vache cube', 'Cube cow', ['cow']],
  dog: ['Chien cube', 'Cube dog', ['dog']],
  elephant: ['Éléphant cube', 'Cube elephant', ['elephant']],
  fish: ['Poisson cube', 'Cube fish', ['fish']],
  giraffe: ['Girafe cube', 'Cube giraffe', ['giraffe']],
  hog: ['Hérisson cube', 'Cube hedgehog', ['hedgehog']],
  lion: ['Lion cube', 'Cube lion', ['lion']],
  monkey: ['Singe cube', 'Cube monkey', ['monkey']],
  parrot: ['Perroquet cube', 'Cube parrot', ['parrot', 'bird']],
  pig: ['Cochon cube', 'Cube pig', ['pig']],
  tiger: ['Tigre cube', 'Cube tiger', ['tiger']],
};

/** Kenney Desert Shooter (Players sheet, 4 poses per critter, 24 px) -> [fr, en, tags]. */
const DESERT = {
  0: ['Renarde au noeud', 'Fox with a bow', ['fox', 'animal', 'girl']],
  1: ['Ourson brun', 'Brown bear cub', ['bear', 'animal']],
  2: ['Souris bleue', 'Blue mouse', ['mouse', 'animal']],
  3: ['Lapin bleu', 'Blue rabbit', ['rabbit', 'animal']],
};

/**
 * Kenney Pixel Platformer (Tiles/Characters, 24 px): little astronauts, two poses each (the walk).
 * Key = number of the first tile -> [fr, en, tags] (GB-052).
 */
const SPACEKIDS = {
  0: ['Petit astronaute vert', 'Little green astronaut', ['green']],
  2: ['Petit astronaute bleu', 'Little blue astronaut', ['blue']],
  4: ['Petit astronaute rose', 'Little pink astronaut', ['pink', 'cyclops']],
  6: ['Petit astronaute jaune', 'Little yellow astronaut', ['yellow']],
  9: ['Petit astronaute beige', 'Little beige astronaut', ['beige']],
};

/** Tiny Farm tiles that are characters -> [fr, en, tags] (GB-033). */
const FARM = {
  '0108': ['Fermière', 'Farm girl', ['human', 'girl', 'farm']],
  '0109': ['Fermier au chapeau', 'Farmer with a hat', ['human', 'man', 'farm']],
};

/** Tiny Battle soldiers: colour -> [fr, en] and the two poses (stand, step) of each (GB-033). */
const BATTLE = {
  grey: ['Soldat gris', 'Grey soldier', 106],
  green: ['Soldat vert', 'Green soldier', 124],
  blue: ['Soldat bleu', 'Blue soldier', 142],
  orange: ['Soldat orange', 'Orange soldier', 178],
};

/** Monochrome Pirates (Default tiles) that are characters -> [fr, en, tags] (GB-033). */
const PIRATES = {
  '0124': ['Sirène', 'Mermaid', ['mermaid', 'girl']],
  '0125': ['Pirate', 'Pirate', ['pirate', 'human']],
  '0126': ['Capitaine pirate', 'Pirate captain', ['pirate', 'human', 'captain']],
  '0127': ['Matelot pirate', 'Pirate sailor', ['pirate', 'human']],
};

/**
 * RPG Urban Pack: six people in a 4-column block (tile columns 23 to 26: left, front, back, right),
 * three rows each (stand, then two steps). Key = first row of the block (GB-033).
 */
const URBAN_COLUMNS = 27;
const URBAN_FIRST_COLUMN = 23;
const URBAN = {
  0: ['Fille rousse en vert', 'Red-haired girl in green', ['human', 'girl']],
  3: ['Fille en rouge', 'Girl in red', ['human', 'girl']],
  6: ['Vieux monsieur', 'Old man', ['human', 'man', 'old']],
  9: ['Ouvrier de chantier', 'Construction worker', ['human', 'worker']],
  12: ['Homme chauve', 'Bald man', ['human', 'man']],
  15: ['Fille au bandeau', 'Girl with a headband', ['human', 'girl']],
};

/** Scribble Dungeons: coloured pawns seen from above (Characters folder) -> [fr, en] (GB-038). */
const SCRIBBLE_PAWNS = {
  green: ['Pion vert', 'Green pawn'],
  purple: ['Pion violet', 'Purple pawn'],
  red: ['Pion rouge', 'Red pawn'],
  yellow: ['Pion jaune', 'Yellow pawn'],
};
const SCRIBBLE_COLORS = {
  green: ['vert', 'green'],
  purple: ['violet', 'purple'],
  red: ['rouge', 'red'],
  yellow: ['jaune', 'yellow'],
};

/**
 * Heroes read from sheets by rectangles (GB-064). `sheet` is a key of SHEETS (packages/shared,
 * where the grid and the background colour of each sheet live). Each hero gives the rectangle of
 * its idle picture and, optionally, of the frames of walk / jump / hurt, found by looking at the
 * sheet.
 */

/** Platformer Art Pixel Redux: five little helmeted aliens on rows 2, 25, 48, 71 and 94. */
const REDUX_ROWS = { green: 2, blue: 25, pink: 48, yellow: 71, beige: 94 };
/** Rectangle of a pose of the column `col` (x, width, height offset) on the row starting at y. */
const reduxPose = (y, x, w, dy = 0, h = 21 - dy) => ({ x, y: y + dy, w, h });
const reduxHero = (color) => {
  const y = REDUX_ROWS[color];
  const [fr, en] = COLORS[color];
  return {
    key: color,
    name: { fr: `Petit martien ${fr}`, en: `Little ${en} martian` },
    tags: ['alien', 'martian', 'platformer', 'animated', color],
    idle: reduxPose(y, 441, 17),
    // The stand pose and the first step; the curled pose in the air; the frowning one when hurt.
    walk: [reduxPose(y, 441, 17), reduxPose(y, 464, 16)],
    jump: [reduxPose(y, 509, 18, 5)],
    hurt: [reduxPose(y, 533, 17)],
  };
};

/** 1-Bit Pack: front-facing characters of the 16 px sheet, [fr, en, tags, column, row]. */
const ONE_BIT_HEROES = [
  ['fighter', 'Petit guerrier', 'Little fighter', ['human', 'warrior'], 25, 0],
  ['knight', 'Chevalier casqué', 'Helmeted knight', ['knight', 'human'], 28, 0],
  ['hooded', 'Voyageur encapuchonné', 'Hooded traveller', ['human', 'hood'], 24, 0],
  ['ranger', 'Rôdeur au chapeau', 'Hatted ranger', ['human', 'adventurer'], 25, 1],
  ['hood-girl', 'Fille à capuche', 'Girl in a hood', ['human', 'girl'], 24, 4],
  ['king', 'Roi barbu', 'Bearded king', ['human', 'king'], 28, 3],
  ['queen', 'Reine', 'Queen', ['human', 'queen', 'girl'], 29, 3],
  ['witch', 'Sorcière', 'Witch', ['witch', 'wizard', 'magic'], 26, 9],
].map(([key, fr, en, tags, col, row]) => ({
  key,
  name: { fr, en },
  tags: ['human', 'rpg', 'fantasy', 'dungeon', 'topdown', ...tags],
  idle: sheetCell('oneBit', col, row),
}));

const SHEET_HEROES = [
  {
    sheet: 'redux',
    views: ['side'],
    facing: 'front',
    heroTags: ['character', 'pixel-art'],
    heroes: Object.keys(REDUX_ROWS).map(reduxHero),
  },
  {
    sheet: 'oneBit',
    views: ['side', 'topdown'],
    facing: 'front',
    heroTags: ['character', 'pixel-art', 'monochrome'],
    heroes: ONE_BIT_HEROES,
  },
];

const slug = (s) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
const natural = (a, b) => a.localeCompare(b, 'en', { numeric: true });

/**
 * Sources of heroes. `match(path)` returns { key, pose } for a frame of a hero, or null;
 * `describe(key)` returns the readable names and tags of that hero. `poses` maps a frame pose to
 * an animation (idle, walk, jump, hurt); frames of the same animation keep their name order.
 */
const SOURCES = [
  {
    pack: 'kenney-platformer-pack-redux',
    dimension: '2d',
    views: ['side'],
    facing: 'side',
    match: (p) => {
      const m = /^[^/]+\/PNG\/Players\/128x256\/[A-Za-z]+\/alien([A-Za-z]+)_([a-z0-9]+)\.png$/.exec(
        p,
      );
      return m ? { key: m[1].toLowerCase(), pose: m[2] } : null;
    },
    poses: { stand: 'idle', walk1: 'walk', walk2: 'walk', jump: 'jump', hit: 'hurt' },
    describe: (key) => {
      const [fr, en] = COLORS[key] ?? [key, key];
      return {
        name: { fr: `Alien ${fr}`, en: `${cap(en)} alien` },
        tags: ['alien', 'character', 'cartoon', 'platformer', 'animated', key],
      };
    },
  },
  {
    pack: 'kenney-new-platformer-pack',
    dimension: '2d',
    views: ['side'],
    facing: 'side',
    match: (p) => {
      const m = /^[^/]+\/Sprites\/Characters\/Default\/character_([a-z]+)_([a-z_]+)\.png$/.exec(p);
      return m ? { key: m[1], pose: m[2] } : null;
    },
    poses: { idle: 'idle', walk_a: 'walk', walk_b: 'walk', jump: 'jump', hit: 'hurt' },
    describe: (key) => {
      const [fr, en] = COLORS[key] ?? [key, key];
      return {
        name: { fr: `Astronaute ${fr}`, en: `${cap(en)} astronaut` },
        tags: ['astronaut', 'alien', 'character', 'cartoon', 'platformer', 'animated', key],
      };
    },
  },
  {
    pack: 'kenney-jumper-pack',
    dimension: '2d',
    views: ['side'],
    facing: 'side',
    match: (p) => {
      const m = /^[^/]+\/PNG\/Players\/(bunny\d)_([a-z0-9]+)\.png$/.exec(p);
      return m ? { key: m[1], pose: m[2] } : null;
    },
    poses: { stand: 'idle', walk1: 'walk', walk2: 'walk', jump: 'jump', hurt: 'hurt' },
    describe: (key) => {
      const [fr, en] = key === 'bunny1' ? ['brun', 'brown'] : ['violet', 'purple'];
      return {
        name: { fr: `Lapin ${fr}`, en: `${cap(en)} bunny` },
        tags: ['bunny', 'rabbit', 'animal', 'cartoon', 'platformer', 'animated', en],
      };
    },
  },
  {
    pack: 'kenney-platformer-art-deluxe',
    dimension: '2d',
    views: ['side'],
    facing: 'side',
    match: (p) => {
      let m = /^[^/]+\/Player\/(p\d)_(stand|jump|hurt)\.png$/.exec(p);
      if (m) return { key: m[1], pose: m[2] };
      m = /^[^/]+\/Player\/(p\d)_walk\/PNG\/p\d_walk(\d+)\.png$/.exec(p);
      return m ? { key: m[1], pose: 'walk' } : null;
    },
    poses: { stand: 'idle', jump: 'jump', hurt: 'hurt', walk: 'walk' },
    describe: (key) => {
      const color = { p1: 'green', p2: 'blue', p3: 'pink' }[key] ?? 'green';
      const [fr, en] = COLORS[color];
      return {
        name: { fr: `Grand alien ${fr}`, en: `Big ${en} alien` },
        tags: ['alien', 'character', 'cartoon', 'platformer', 'animated', color],
      };
    },
  },
  {
    pack: 'kenney-animal-pack-redux',
    dimension: '2d',
    views: ['side', 'topdown'],
    facing: 'front',
    match: (p) => {
      const m = /^[^/]+\/PNG\/Round\/([a-z]+)\.png$/.exec(p);
      return m && ANIMALS[m[1]] ? { key: m[1], pose: 'stand' } : null;
    },
    poses: { stand: 'idle' },
    describe: (key) => ({
      name: { fr: cap(ANIMALS[key][0]), en: cap(ANIMALS[key][1]) },
      tags: ['animal', 'cartoon', 'cute', ANIMALS[key][1]],
    }),
  },
  {
    pack: 'kenney-topdown-shooter',
    dimension: '2d',
    views: ['topdown'],
    facing: 'rotate',
    match: (p) => {
      const m = /^[^/]+\/PNG\/([A-Za-z]+ [A-Za-z0-9]+)\/[A-Za-z0-9]+_stand\.png$/.exec(p);
      return m && SHOOTER[m[1]] ? { key: m[1], pose: 'stand' } : null;
    },
    poses: { stand: 'idle' },
    describe: (key) => ({
      name: { fr: SHOOTER[key][0], en: SHOOTER[key][1] },
      tags: ['character', 'topdown', ...SHOOTER[key][2]],
    }),
  },
  {
    // Pixel Shmup ships: 32 px, nose pointing up, so facing is `rotate-up` (GB-065).
    pack: 'kenney-pixel-shmup',
    dimension: '2d',
    views: ['topdown'],
    facing: 'rotate-up',
    pixelArt: true,
    match: (p) => {
      const m = /^[^/]+\/Ships\/ship_(\d{4})\.png$/.exec(p);
      return m && SHIPS[Number(m[1])] ? { key: m[1], pose: 'stand' } : null;
    },
    poses: { stand: 'idle' },
    describe: (key) => {
      const [fr, en, color] = SHIPS[Number(key)];
      return {
        name: { fr, en },
        tags: ['spaceship', 'ship', 'vehicle', 'space', 'pixel-art', 'shooter', 'topdown', color],
      };
    },
  },
  {
    // Numbered 24 px tiles: 4 critters (Players/Tiles), 4 poses each (stand, step, cheer, down).
    pack: 'kenney-desert-shooter-pack',
    dimension: '2d',
    views: ['topdown'],
    facing: 'front',
    pixelArt: true,
    match: (p) => {
      const m = /^[^/]+\/PNG\/Players\/Tiles\/tile_(\d{4})\.png$/.exec(p);
      if (!m) return null;
      const n = Number(m[1]);
      return n < 16 ? { key: String(Math.floor(n / 4)), pose: String(n % 4) } : null;
    },
    // The first two poses make the walk; the first one is also the idle picture.
    poses: { 0: ['idle', 'walk'], 1: 'walk', 2: 'jump', 3: 'hurt' },
    describe: (key) => ({
      name: { fr: DESERT[key][0], en: DESERT[key][1] },
      tags: ['character', 'pixel-art', 'desert', 'topdown', 'animated', ...DESERT[key][2]],
    }),
  },
  {
    // 24 px tiles of the characters sheet: five little astronauts, a two-picture walk each (GB-052).
    pack: 'kenney-pixel-platformer',
    dimension: '2d',
    views: ['side'],
    facing: 'side',
    pixelArt: true,
    match: (p) => {
      const m = /^[^/]+\/Tiles\/Characters\/tile_(\d{4})\.png$/.exec(p);
      if (!m) return null;
      const n = Number(m[1]);
      for (const first of Object.keys(SPACEKIDS).map(Number)) {
        if (n === first || n === first + 1) return { key: String(first), pose: String(n - first) };
      }
      return null;
    },
    poses: { 0: ['idle', 'walk'], 1: 'walk' },
    describe: (key) => ({
      name: { fr: SPACEKIDS[key][0], en: SPACEKIDS[key][1] },
      tags: [
        'character',
        'pixel-art',
        'astronaut',
        'alien',
        'platformer',
        'animated',
        ...SPACEKIDS[key][2],
      ],
    }),
  },
  {
    pack: 'kenney-tiny-dungeon',
    dimension: '2d',
    views: ['side', 'topdown'],
    facing: 'front',
    pixelArt: true,
    match: (p) => {
      const m = /^[^/]+\/Tiles\/tile_(\d{4})\.png$/.exec(p);
      return m && DUNGEON[m[1]] ? { key: m[1], pose: 'stand' } : null;
    },
    poses: { stand: 'idle' },
    describe: (key) => ({
      name: { fr: DUNGEON[key][0], en: DUNGEON[key][1] },
      tags: ['character', 'pixel-art', 'rpg', 'fantasy', ...DUNGEON[key][2]],
    }),
  },
  {
    // 16 px tiles: two farmers (single poses), among crops and animals (GB-033).
    pack: 'kenney-tiny-farm',
    dimension: '2d',
    views: ['side', 'topdown'],
    facing: 'front',
    pixelArt: true,
    match: (p) => {
      const m = /^[^/]+\/Tiles\/tile_(\d{4})\.png$/.exec(p);
      return m && FARM[m[1]] ? { key: m[1], pose: 'stand' } : null;
    },
    poses: { stand: 'idle' },
    describe: (key) => ({
      name: { fr: FARM[key][0], en: FARM[key][1] },
      tags: ['character', 'pixel-art', 'farm', 'topdown', ...FARM[key][2]],
    }),
  },
  {
    // Soldiers of four armies, two poses each (the red one is used as an enemy).
    pack: 'kenney-tiny-battle',
    dimension: '2d',
    views: ['side', 'topdown'],
    facing: 'front',
    pixelArt: true,
    match: (p) => {
      const m = /^[^/]+\/Tiles\/tile_(\d{4})\.png$/.exec(p);
      if (!m) return null;
      const n = Number(m[1]);
      for (const [key, [, , first]] of Object.entries(BATTLE)) {
        if (n === first || n === first + 1) return { key, pose: String(n - first) };
      }
      return null;
    },
    poses: { 0: ['idle', 'walk'], 1: 'walk' },
    describe: (key) => ({
      name: { fr: BATTLE[key][0], en: BATTLE[key][1] },
      tags: ['character', 'pixel-art', 'soldier', 'topdown', 'animated', 'human', key],
    }),
  },
  {
    pack: 'kenney-monochrome-pirates',
    dimension: '2d',
    views: ['side', 'topdown'],
    facing: 'front',
    pixelArt: true,
    match: (p) => {
      const m = /^[^/]+\/Default\/Tiles\/tile_(\d{4})\.png$/.exec(p);
      return m && PIRATES[m[1]] ? { key: m[1], pose: 'stand' } : null;
    },
    poses: { stand: 'idle' },
    describe: (key) => ({
      name: { fr: PIRATES[key][0], en: PIRATES[key][1] },
      tags: ['character', 'pixel-art', ...PIRATES[key][2]],
    }),
  },
  {
    // Three rows per person: stand, then two steps (the front-facing column).
    pack: 'kenney-rpg-urban-pack',
    dimension: '2d',
    views: ['topdown'],
    facing: 'front',
    pixelArt: true,
    match: (p) => {
      const m = /^[^/]+\/Tiles\/tile_(\d{4})\.png$/.exec(p);
      if (!m) return null;
      const n = Number(m[1]);
      const row = Math.floor(n / URBAN_COLUMNS);
      const first = row - (row % 3);
      if (n % URBAN_COLUMNS !== URBAN_FIRST_COLUMN + 1 || !URBAN[first]) return null;
      return { key: String(first), pose: String(row - first) };
    },
    poses: { 0: 'idle', 1: 'walk', 2: 'walk' },
    describe: (key) => ({
      name: { fr: URBAN[key][0], en: URBAN[key][1] },
      tags: ['character', 'pixel-art', 'city', 'topdown', 'animated', ...URBAN[key][2]],
    }),
  },
  {
    // Hand-drawn pawns seen from above (the *_hand pictures are their tiny hands: not heroes).
    pack: 'kenney-scribble-dungeons',
    dimension: '2d',
    views: ['topdown'],
    facing: 'front',
    match: (p) => {
      const m = /^[^/]+\/PNG\/Default \(64px\)\/Characters\/([a-z]+)_character\.png$/.exec(p);
      return m && SCRIBBLE_PAWNS[m[1]] ? { key: m[1], pose: 'stand' } : null;
    },
    poses: { stand: 'idle' },
    describe: (key) => ({
      name: { fr: SCRIBBLE_PAWNS[key][0], en: SCRIBBLE_PAWNS[key][1] },
      tags: ['character', 'hand-drawn', 'sketch', 'dungeon', 'topdown', key],
    }),
  },
  {
    // Hand-drawn round and rectangular buddies with a face (GB-038).
    pack: 'kenney-scribble-platformer-expansion',
    dimension: '2d',
    views: ['side', 'topdown'],
    facing: 'front',
    match: (p) => {
      const m = /^[^/]+\/PNG\/Default\/character_(round|rectangle)_([a-z]+)\.png$/.exec(p);
      return m && SCRIBBLE_COLORS[m[2]] ? { key: `${m[1]}-${m[2]}`, pose: 'stand' } : null;
    },
    poses: { stand: 'idle' },
    describe: (key) => {
      const [shape, color] = key.split('-');
      const [fr, en] = SCRIBBLE_COLORS[color];
      return shape === 'round'
        ? {
            name: { fr: `Rondin ${fr}`, en: `${cap(en)} round buddy` },
            tags: ['character', 'hand-drawn', 'sketch', 'platformer', color],
          }
        : {
            name: { fr: `Bloc ${fr}`, en: `${cap(en)} block buddy` },
            tags: ['character', 'hand-drawn', 'sketch', 'platformer', color],
          };
    },
  },
];

/** 3D sources: one glTF model per hero, with the pack's own preview picture. */
const MODEL_SOURCES = [
  {
    pack: 'kenney-blocky-characters',
    match: (p) => /^[^/]+\/Models\/GLB format\/character-([a-r])\.glb$/.exec(p)?.[1],
    preview: (lib, key) => `${lib}/Previews/character-${key}.png`,
    describe: (key) => ({
      name: { fr: BLOCKY[key][0], en: BLOCKY[key][1] },
      tags: ['character', 'blocky', 'animated', ...BLOCKY[key][2]],
    }),
    table: BLOCKY,
  },
  {
    pack: 'kenney-mini-characters',
    match: (p) => /^[^/]+\/Models\/GLB format\/character-([a-z-]+)\.glb$/.exec(p)?.[1],
    preview: (lib, key) => `${lib}/Previews/character-${key}.png`,
    describe: (key) => ({
      name: { fr: MINI[key][0], en: MINI[key][1] },
      tags: ['character', 'cartoon', 'animated', ...MINI[key][2]],
    }),
    table: MINI,
  },
  {
    pack: 'kenney-cube-pets',
    match: (p) => /^[^/]+\/Models\/GLB format\/animal-([a-z]+)\.glb$/.exec(p)?.[1],
    preview: (lib, key) => `${lib}/Previews/animal-${key}.png`,
    describe: (key) => ({
      name: { fr: PETS[key][0], en: PETS[key][1] },
      tags: ['animal', 'cute', 'cartoon', 'cube', ...PETS[key][2]],
    }),
    table: PETS,
  },
];

/**
 * Build the hero index from manifest-like entries.
 * @param {Array<{path:string,library:string,source:string,author?:string,width?:number,height?:number,kind:string}>} entries
 * @param {(relPath: string) => boolean} fileExists whether a file (a pack preview) exists
 * @param {Array<{pack: string, pixelArt: boolean, views?: string[], elements: Array<{element: object, path: string, width: number, height: number, frames?: {walk?: Array<{path: string}>}}>}>} composites
 *   assembled composed elements (GB-100): the ones with the `hero` role looking the right way become
 *   heroes. Their views (GB-139): the `views` of the element, else the play views of the pack
 *   (`views`, `side` and `topdown` only), else `topdown`.
 */
export function buildHeroes(entries, fileExists = () => false, composites = []) {
  const heroes = [];

  for (const src of SOURCES) {
    const groups = new Map();
    for (const e of entries) {
      if (e.library !== src.pack || (e.kind !== 'sprite' && e.kind !== 'tileset')) continue;
      const hit = src.match(e.path);
      if (!hit) continue;
      const anims = [src.poses[hit.pose] ?? []].flat();
      if (!anims.length) continue;
      let g = groups.get(hit.key);
      if (!g) groups.set(hit.key, (g = { frames: {}, any: e }));
      for (const anim of anims) (g.frames[anim] ??= []).push(e);
    }
    for (const [key, g] of [...groups].sort(([a], [b]) => natural(a, b))) {
      const idle = g.frames.idle?.[0] ?? g.frames.walk?.[0];
      if (!idle) continue;
      const frames = {};
      for (const [anim, list] of Object.entries(g.frames)) {
        frames[anim] = list.map((x) => x.path).sort(natural);
      }
      if (!frames.idle) frames.idle = [idle.path];
      const { name, tags } = src.describe(key);
      heroes.push({
        id: `${src.pack}/${slug(key)}`,
        library: src.pack,
        origin: 'library',
        dimension: '2d',
        views: src.views,
        name,
        tags: [...new Set(['2d', ...tags])],
        image: frames.idle[0],
        frames,
        facing: src.facing,
        ...(src.pixelArt ? { pixelArt: true } : {}),
        ...(idle.width ? { width: idle.width, height: idle.height } : {}),
        license: 'CC0',
        source: idle.source,
        ...(idle.author ? { author: idle.author } : {}),
      });
    }
  }

  for (const src of SHEET_HEROES) {
    const sheet = SHEETS[src.sheet];
    const path = `${sheet.pack}/${sheet.path}`;
    const picture = entries.find((e) => e.library === sheet.pack && e.path === path);
    if (!picture) continue;
    for (const h of src.heroes) {
      const frames = { idle: [path] };
      const frameRects = { idle: [h.idle] };
      for (const anim of ['walk', 'jump', 'hurt']) {
        if (!h[anim]) continue;
        frames[anim] = h[anim].map(() => path);
        frameRects[anim] = h[anim];
      }
      heroes.push({
        id: `${sheet.pack}/${slug(h.key)}`,
        library: sheet.pack,
        origin: 'library',
        dimension: '2d',
        views: src.views,
        name: h.name,
        tags: [...new Set(['2d', ...src.heroTags, ...h.tags])],
        image: path,
        imageRect: h.idle,
        frames,
        frameRects,
        ...(sheet.keyColor ? { keyColor: sheet.keyColor } : {}),
        facing: src.facing,
        pixelArt: true,
        width: h.idle.w,
        height: h.idle.h,
        license: 'CC0',
        source: picture.source,
        ...(picture.author ? { author: picture.author } : {}),
      });
    }
  }

  for (const src of MODEL_SOURCES) {
    for (const e of entries) {
      if (e.library !== src.pack || e.kind !== 'model') continue;
      const key = src.match(e.path);
      if (!key || !src.table[key]) continue;
      const preview = src.preview(src.pack, key);
      if (!fileExists(preview)) continue;
      const { name, tags } = src.describe(key);
      heroes.push({
        id: `${src.pack}/${slug(key)}`,
        library: src.pack,
        origin: 'library',
        dimension: '3d',
        views: ['3d'],
        name,
        tags: [...new Set(['3d', ...tags])],
        image: preview,
        model: e.path,
        facing: 'front',
        license: 'CC0',
        source: e.source,
        ...(e.author ? { author: e.author } : {}),
      });
    }
  }

  // Composed elements (GB-100): one hero per group, its best variant; an ordinary still picture.
  for (const { pack, pixelArt, views: packViews, elements } of composites) {
    const playViews = (packViews ?? []).filter((v) => v === 'side' || v === 'topdown');
    const made = new Map(elements.map((m) => [m.element.id, m]));
    for (const element of compositeHeroes(elements.map((m) => m.element))) {
      const m = made.get(element.id);
      const picture = entries.find((e) => e.path === m.path);
      if (!picture) continue;
      heroes.push({
        id: `${pack}/${element.id}`,
        library: pack,
        origin: 'library',
        dimension: '2d',
        views: element.views ?? (playViews.length ? playViews : ['topdown']),
        name: element.name,
        tags: [...new Set(['2d', ...element.tags])],
        image: m.path,
        // A composed character may come with the poses of a walk (GB-164): each step, then the
        // standing picture, so the legs swing from one side to the other through the neutral pose.
        frames: {
          idle: [m.path],
          ...(m.frames?.walk?.length
            ? { walk: m.frames.walk.flatMap((f) => [f.path, m.path]) }
            : {}),
        },
        facing: compositeHeroFacing(effectiveDirection(element)),
        ...(pixelArt ? { pixelArt: true } : {}),
        width: m.width,
        height: m.height,
        composite: `${pack}/${element.id}`,
        license: 'CC0',
        source: picture.source,
        ...(picture.author ? { author: picture.author } : {}),
      });
    }
  }

  heroes.sort((a, b) => a.id.localeCompare(b.id));
  return uniqueNames(heroes);
}

/**
 * Safety net (GB-020): two heroes of the same dimension never share a name. The second one and
 * the following get a number, in id order, so the choice stays unambiguous for the child.
 */
export function uniqueNames(heroes) {
  const seen = { fr: new Map(), en: new Map() };
  return heroes.map((h) => {
    const name = { ...h.name };
    for (const lng of ['fr', 'en']) {
      const key = `${h.dimension}:${name[lng]}`;
      const n = (seen[lng].get(key) ?? 0) + 1;
      seen[lng].set(key, n);
      if (n > 1) name[lng] = `${name[lng]} ${n}`;
    }
    return { ...h, name };
  });
}

export { SOURCES as HERO_SOURCES, MODEL_SOURCES as HERO_MODEL_SOURCES };

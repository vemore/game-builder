// Playable-character index (GB-002): groups the frames / models of the character packs into one
// entry per hero, with readable FR/EN names and the genres / views each hero suits.
// Pure: works on a list of manifest-like entries ({ path, width, height, library, source,
// author }) so it can be tested without any downloaded pack. Output matches HeroEntrySchema.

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
 */
export function buildHeroes(entries, fileExists = () => false) {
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

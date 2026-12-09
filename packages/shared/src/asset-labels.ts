import type { Locale } from './project';

/**
 * French words a child may type in the asset search, with the English tags / file names used by
 * the CC0 libraries. The first French word of a pair is also the label shown for that English word.
 */
const PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['chevalier', 'knight'],
  ['robot', 'robot'],
  ['chat', 'cat'],
  ['chien', 'dog'],
  ['ours', 'bear'],
  ['oiseau', 'bird'],
  ['poisson', 'fish'],
  ['dragon', 'dragon'],
  ['fantôme', 'ghost'],
  ['monstre', 'monster'],
  ['pirate', 'pirate'],
  ['ninja', 'ninja'],
  ['vaisseau', 'ship'],
  ['vaisseau', 'spaceship'],
  ['voiture', 'car'],
  ['véhicule', 'vehicle'],
  ['arbre', 'tree'],
  ['maison', 'house'],
  ['château', 'castle'],
  ['pièce', 'coin'],
  ['étoile', 'star'],
  ['gemme', 'gem'],
  ['épée', 'sword'],
  ['personnage', 'character'],
  ['héros', 'hero'],
  ['héros', 'player'],
  ['ennemi', 'enemy'],
  ['ennemi', 'enemies'],
  ['zombie', 'zombie'],
  ['squelette', 'skeleton'],
  ['sorcier', 'wizard'],
  ['magicien', 'wizard'],
  ['princesse', 'princess'],
  ['roi', 'king'],
  ['reine', 'queen'],
  ['cheval', 'horse'],
  ['lapin', 'rabbit'],
  ['vache', 'cow'],
  ['cochon', 'pig'],
  ['poule', 'chicken'],
  ['poussin', 'chick'],
  ['canard', 'duck'],
  ['grenouille', 'frog'],
  ['singe', 'monkey'],
  ['éléphant', 'elephant'],
  ['girafe', 'giraffe'],
  ['lion', 'lion'],
  ['tigre', 'tiger'],
  ['serpent', 'snake'],
  ['araignée', 'spider'],
  ['abeille', 'bee'],
  ['alien', 'alien'],
  ['extraterrestre', 'alien'],
  ['fusée', 'rocket'],
  ['avion', 'plane'],
  ['bateau', 'boat'],
  ['soldat', 'soldier'],
  ['fille', 'girl'],
  ['garçon', 'boy'],
  ['homme', 'man'],
  ['femme', 'woman'],
  ['clown', 'clown'],
  ['citrouille', 'pumpkin'],
  ['pomme', 'apple'],
  ['fleur', 'flower'],
  ['champignon', 'mushroom'],
  ['mouton', 'sheep'],
  ['panda', 'panda'],
  ['pingouin', 'penguin'],
  ['hibou', 'owl'],
  ['renard', 'fox'],
  ['loup', 'wolf'],
  ['tortue', 'turtle'],
  ['requin', 'shark'],
  ['baleine', 'whale'],
  ['crabe', 'crab'],
  ['escargot', 'snail'],
  ['papillon', 'butterfly'],
  ['guerrier', 'warrior'],
  ['archer', 'archer'],
  ['mage', 'mage'],
  ['elfe', 'elf'],
  ['nain', 'dwarf'],
  ['géant', 'giant'],
  ['gobelin', 'goblin'],
  ['troll', 'troll'],
  ['ogre', 'ogre'],
  ['golem', 'golem'],
  ['ange', 'angel'],
  ['démon', 'demon'],
  ['diable', 'devil'],
  ['sirène', 'mermaid'],
  ['souris', 'mouse'],
  ['rat', 'rat'],
  ['dauphin', 'dolphin'],
  ['pieuvre', 'octopus'],
  ['poulpe', 'octopus'],
  ['coccinelle', 'ladybug'],
  ['fourmi', 'ant'],
  ['scorpion', 'scorpion'],
  ['chauve-souris', 'bat'],
  ['cerf', 'deer'],
  ['chaton', 'kitten'],
  ['chiot', 'puppy'],
  ['tank', 'tank'],
  ['char', 'tank'],
  ['voilier', 'sailboat'],
  ['train', 'train'],
  ['bonhomme', 'stickman'],
  ['animal', 'animal'],
  ['animaux', 'animals'],
  ['espace', 'space'],
  ['arme', 'weapon'],
  ['clé', 'key'],
  ['coeur', 'heart'],
  ['cœur', 'heart'],
  ['bombe', 'bomb'],
  ['pierre', 'rock'],
  ['rocher', 'rock'],
  ['nuage', 'cloud'],
  ['soleil', 'sun'],
  ['lune', 'moon'],
  ['feu', 'fire'],
  ['eau', 'water'],
  ['neige', 'snow'],
  ['forêt', 'forest'],
  ['donjon', 'dungeon'],
  ['ville', 'city'],
  ['ferme', 'farm'],
  ['capitaine', 'captain'],
  ['vieux', 'old'],
  ['tour', 'tower'],
  ['mur', 'wall'],
  ['porte', 'door'],
  ['coffre', 'chest'],
  ['bouclier', 'shield'],
  ['potion', 'potion'],
  ['gâteau', 'cake'],
  ['pizza', 'pizza'],
  ['hamburger', 'burger'],
  ['camion', 'truck'],
  ['moto', 'motorcycle'],
  ['hélicoptère', 'helicopter'],
  ['sous-marin', 'submarine'],
  ['cowboy', 'cowboy'],
  ['viking', 'viking'],
  ['astronaute', 'astronaut'],
  ['pharaon', 'pharaoh'],
  ['momie', 'mummy'],
  ['vampire', 'vampire'],
  ['sorcière', 'witch'],
  ['fée', 'fairy'],
  ['licorne', 'unicorn'],
  ['dinosaure', 'dinosaur'],
  ['crocodile', 'crocodile'],
  ['buffle', 'buffalo'],
  ['chèvre', 'goat'],
  ['gorille', 'gorilla'],
  ['hippopotame', 'hippo'],
  ['élan', 'moose'],
  ['narval', 'narwhal'],
  ['perroquet', 'parrot'],
  ['rhinocéros', 'rhino'],
  ['paresseux', 'sloth'],
  ['morse', 'walrus'],
  ['zèbre', 'zebra'],
  ['chenille', 'caterpillar'],
  ['hérisson', 'hedgehog'],
  ['aigle', 'eagle'],
  ['astronaute', 'spaceman'],
  ['policier', 'police'],
  ['docteur', 'doctor'],
  ['scientifique', 'scientist'],
  ['ouvrier', 'worker'],
  ['agent', 'agent'],
  ['survivant', 'survivor'],
  ['barbare', 'barbarian'],
  ['orque', 'orc'],
  ['humain', 'human'],
  ['vert', 'green'],
  ['bleu', 'blue'],
  ['rouge', 'red'],
  ['jaune', 'yellow'],
  ['rose', 'pink'],
  ['violet', 'purple'],
  ['orange', 'orange'],
  ['noir', 'black'],
  ['blanc', 'white'],
  ['marron', 'brown'],
  ['beige', 'beige'],
  ['gris', 'gray'],
];

/** Lowercase and strip accents / ligatures so "Pièce" and "piece" compare equal. */
export function foldText(text: string): string {
  return text.toLowerCase().replace(/œ/g, 'oe').normalize('NFD').replace(/[̀-ͯ]/g, '');
}

const FR_TO_EN = new Map<string, string[]>();
const EN_TO_FR = new Map<string, string>();
for (const [fr, en] of PAIRS) {
  const key = foldText(fr);
  const list = FR_TO_EN.get(key) ?? [];
  if (!list.includes(en)) list.push(en);
  FR_TO_EN.set(key, list);
  if (!EN_TO_FR.has(en)) EN_TO_FR.set(en, fr);
}

/**
 * Words to try for one search term: the term itself plus its English synonyms. A trailing plural
 * "s" / "x" is tolerated ("chats", "chevaux" is not handled on purpose: keep it simple).
 */
export function expandSearchTerm(term: string): string[] {
  const folded = foldText(term.trim());
  if (!folded) return [];
  const out = new Set<string>([folded]);
  for (const candidate of [folded, folded.replace(/[sx]$/, '')]) {
    for (const en of FR_TO_EN.get(candidate) ?? []) out.add(en);
  }
  return [...out];
}

/** French word of an English tag when the translation table knows it, else the word itself. */
export function translateWord(word: string, locale: Locale): string {
  return locale === 'fr' ? (EN_TO_FR.get(word) ?? word) : word;
}

/**
 * Friendly label of an asset id such as "kenney-x/png/alienBeige_walk1": last path segment, no
 * extension, camelCase and separators turned into spaces, trailing numbers dropped; known animal /
 * character words are translated when the locale is French.
 */
export function humanizeAssetName(id: string, locale: Locale = 'fr'): string {
  const last = id.split('/').pop() ?? id;
  const words = last
    .replace(/\.[a-z0-9]{2,4}$/i, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_\-.]+/g, ' ')
    .replace(/\s*\d+\s*$/g, '')
    .replace(/\s+\d+(?=\s)/g, '')
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => (locale === 'fr' ? (EN_TO_FR.get(w) ?? w) : w));
  const text = words.join(' ') || last;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

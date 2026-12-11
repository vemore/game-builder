// Reads the scenery slots of assets.json (GB-117). Pure: no three.js, so it runs under Node tests.
//   landmark, landmark2 ... landmark4  big things (tree, building, tower)
//   prop, prop2 ... prop4              small things (rocks, barrels, crates)
//   detail, detail2 ... detail4        tiny things scattered in numbers (flowers, grass, pebbles)
//   border                             a fence or a wall segment
// A slot may carry `weight` (how often it is drawn) and `parts` (an assembly of several models:
// [{ url, at, rotY, scale, spin }], see assets.js).
// `tree` is the old name of `landmark` (games made before GB-117 keep working).

/** Target height (world units) of a model of each role when the slot gives none. */
export const DEFAULT_HEIGHT = { landmark: 4, prop: 1.2, detail: 0.5, border: 1.2 };

const MODEL_URL = /\.(glb|gltf)(\?.*)?$/i;

/** Role of a slot key: `landmark2` -> 'landmark', `tree` -> 'landmark', unknown -> null. */
export function slotRole(key) {
  if (key === 'tree') return 'landmark';
  const m = /^(landmark|prop|detail|border)\d*$/.exec(key);
  return m ? m[1] : null;
}

const isPartList = (parts) =>
  Array.isArray(parts) && parts.length > 0 && parts.every((p) => MODEL_URL.test(p?.url ?? ''));

/**
 * @typedef {{url:string, at?:number[], rotY?:number, scale?:number|number[], spin?:{axis:string,speed:number}}} DecorPart
 * @typedef {{url:string, height:number, water:boolean, weight?:number, parts?:DecorPart[]}} DecorItem
 * @param {Record<string, {url?: string, modelHeight?: number, water?: boolean, weight?: number, parts?: DecorPart[]}>|undefined} slots
 * @returns {{ landmark: DecorItem[], prop: DecorItem[], detail: DecorItem[], border: DecorItem|null }}
 */
export function readDecorSlots(slots) {
  const out = { landmark: [], prop: [], detail: [], border: null };
  const entries = Object.entries(slots ?? {}).sort(([a], [b]) => a.localeCompare(b));
  const hasLandmark = entries.some(
    ([k, s]) => /^landmark\d*$/.test(k) && MODEL_URL.test(s?.url ?? ''),
  );
  for (const [key, slot] of entries) {
    const role = slotRole(key);
    if (!role || !slot?.url || !MODEL_URL.test(slot.url)) continue;
    if (key === 'tree' && hasLandmark) continue; // the new slots win over the old name
    const item = {
      url: slot.url,
      height: slot.modelHeight > 0 ? slot.modelHeight : DEFAULT_HEIGHT[role],
      water: slot.water === true,
    };
    if (slot.weight > 0 && slot.weight !== 1) item.weight = slot.weight;
    // An assembly of several models (a windmill: tower, roof, sails); a broken list is ignored.
    if (isPartList(slot.parts)) item.parts = slot.parts;
    if (role === 'border') out.border ??= item;
    else out[role].push(item);
  }
  return out;
}

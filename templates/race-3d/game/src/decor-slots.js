// Reads the scenery slots of assets.json (GB-117). Pure: no three.js, so it runs under Node tests.
//   landmark, landmark2, landmark3  big things (tree, building, tower)
//   prop, prop2, prop3              small things (rocks, barrels, crates)
//   border                          a fence or a wall segment
// `tree` is the old name of `landmark` (games made before GB-117 keep working).

/** Target height (world units) of a model of each role when the slot gives none. */
export const DEFAULT_HEIGHT = { landmark: 4, prop: 1.2, border: 1.2 };

const MODEL_URL = /\.(glb|gltf)(\?.*)?$/i;

/** Role of a slot key: `landmark2` -> 'landmark', `tree` -> 'landmark', unknown -> null. */
export function slotRole(key) {
  if (key === 'tree') return 'landmark';
  const m = /^(landmark|prop|border)\d*$/.exec(key);
  return m ? m[1] : null;
}

/**
 * @param {Record<string, {url?: string, modelHeight?: number, water?: boolean}>|undefined} slots
 * @returns {{ landmark: {url:string,height:number,water:boolean}[], prop: {url:string,height:number,water:boolean}[], border: {url:string,height:number,water:boolean}|null }}
 */
export function readDecorSlots(slots) {
  const out = { landmark: [], prop: [], border: null };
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
    if (role === 'border') out.border ??= item;
    else out[role].push(item);
  }
  return out;
}

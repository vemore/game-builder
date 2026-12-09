// Make the textures of glTF models resolvable (GB-129).
//
// Two Quaternius MegaKits (Fantasy Props, Modular Sci-Fi) ship `.gltf` files whose image URIs are
// bare file names ("T_Trim_Metal_ORM.png") while the pictures live in a shared `Textures/` folder
// of the pack: any consumer that loads the model over HTTP gets a 404 per texture. We rewrite the
// URI to a relative path that exists ("../../Textures/T_Trim_Metal_ORM.png"), once, at download
// and index time. Idempotent: a URI that already resolves, a data URI, an absolute URL or an
// image that cannot be found is left alone.
import fs from 'node:fs';
import path from 'node:path';

const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp']);

/** Walk a pack (no symlinks, no hidden folders): relative posix paths of its files. */
function* walkFiles(packDir) {
  const stack = [''];
  while (stack.length) {
    const rel = stack.pop();
    for (const d of fs.readdirSync(path.join(packDir, rel), { withFileTypes: true })) {
      if (d.isSymbolicLink() || d.name.startsWith('.')) continue;
      const r = rel ? `${rel}/${d.name}` : d.name;
      if (d.isDirectory()) stack.push(r);
      else if (d.isFile()) yield r;
    }
  }
}

/** Every image of the pack by lower-case base name: Map<name, relative path[]>. */
function indexImages(packDir) {
  const byName = new Map();
  for (const r of walkFiles(packDir)) {
    if (!IMAGE_EXT.has(path.extname(r).toLowerCase())) continue;
    const key = path.posix.basename(r).toLowerCase();
    byName.set(key, [...(byName.get(key) ?? []), r]);
  }
  return byName;
}

const encodePath = (p) => p.split('/').map(encodeURIComponent).join('/');

/**
 * Point the unresolvable image URIs of the `.gltf` files of an extracted pack at the picture of the
 * same name found elsewhere in the pack (a `Textures` folder first, else the closest folder).
 * Returns { gltf, rewritten, unresolved }: files scanned, files rewritten, URIs left unresolved.
 */
export function relinkGltfTextures(packDir) {
  const result = { gltf: 0, rewritten: 0, unresolved: 0 };
  let images = null;
  for (const rel of walkFiles(packDir)) {
    if (!rel.toLowerCase().endsWith('.gltf')) continue;
    result.gltf++;
    const abs = path.join(packDir, rel);
    let doc;
    try {
      doc = JSON.parse(fs.readFileSync(abs, 'utf8'));
    } catch {
      continue;
    }
    if (!Array.isArray(doc.images)) continue;
    const dir = path.posix.dirname(rel);
    let changed = false;
    for (const img of doc.images) {
      const uri = img?.uri;
      if (typeof uri !== 'string' || /^(data:|[a-z][a-z0-9+.-]*:|\/)/i.test(uri)) continue;
      let decoded;
      try {
        decoded = decodeURIComponent(uri);
      } catch {
        continue;
      }
      const target = path.posix.normalize(path.posix.join(dir, decoded));
      if (target.startsWith('..')) continue;
      if (fs.existsSync(path.join(packDir, target))) continue;
      images ??= indexImages(packDir);
      const candidates = images.get(path.posix.basename(decoded).toLowerCase()) ?? [];
      // Prefer a Textures folder, then the candidate closest to the model.
      const score = (c) =>
        (/(^|\/)textures\//i.test(c) ? 1000 : 0) -
        path.posix.relative(dir, path.posix.dirname(c)).split('/').length;
      const best = [...candidates].sort((a, b) => score(b) - score(a))[0];
      if (!best) {
        result.unresolved++;
        continue;
      }
      img.uri = encodePath(path.posix.relative(dir, best));
      changed = true;
    }
    if (changed) {
      fs.writeFileSync(abs, JSON.stringify(doc));
      result.rewritten++;
    }
  }
  return result;
}

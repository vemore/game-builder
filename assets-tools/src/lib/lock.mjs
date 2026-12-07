import fs from 'node:fs';
import path from 'node:path';

/**
 * SHA-256 lock of the downloaded archives. The committed lock (assets-tools/checksums.lock.json)
 * is the reference. When the repository is read-only (the container) or GB_ASSETS_LOCK=data, new
 * hashes go to a local lock in the data volume instead. A hash that contradicts the committed
 * lock is refused unless `update` is set.
 */
function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return {};
  }
}

function writable(file) {
  try {
    fs.accessSync(fs.existsSync(file) ? file : path.dirname(file), fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

function writeSorted(file, data) {
  const sorted = Object.fromEntries(Object.entries(data).sort(([a], [b]) => a.localeCompare(b)));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.tmp`, `${JSON.stringify(sorted, null, 2)}\n`);
  fs.renameSync(`${file}.tmp`, file);
}

/**
 * @param {{ committedFile: string, localFile: string, mode?: string }} opts
 *   mode: 'data' forces the local lock; anything else uses the repo lock when it is writable.
 */
export function openLock({ committedFile, localFile, mode = process.env.GB_ASSETS_LOCK }) {
  const committed = readJson(committedFile);
  const local = readJson(localFile);
  const toData = mode === 'data' || !writable(committedFile);
  const added = {};
  return {
    /** 'repo' or 'data': where new hashes are written. */
    target: toData ? 'data' : 'repo',
    /** Known hash of a URL (a local override only exists after --update-lock). */
    get: (url) => local[url] ?? committed[url],
    /** Record a hash. Call only after the check against `get` passed (or with --update-lock). */
    set(url, entry) {
      const known = local[url] ?? committed[url];
      if (known && known.sha256 === entry.sha256 && known.size === entry.size) return;
      added[url] = entry;
    },
    save() {
      if (!Object.keys(added).length) return null;
      if (toData) {
        writeSorted(localFile, { ...local, ...added });
        return localFile;
      }
      writeSorted(committedFile, { ...committed, ...added });
      return committedFile;
    },
  };
}

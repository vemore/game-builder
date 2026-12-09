// Smoothed normals for the cartoon outline (pure helper, no three import, unit-tested in Node).
//
// The outline is an inverted hull: a copy of the mesh drawn with back faces only, pushed outwards
// along its normals. On a hard-edged shape (a box, a faceted rock) the normals are split per
// face, so the pushed faces drift apart and leave holes at the corners. Averaging the normals
// of all the vertices that sit at the same position closes the hull.

/** Quantise a coordinate so vertices that differ only by float noise share a key. */
const q = (v) => Math.round(v * 1e4);

/**
 * @param {ArrayLike<number>} positions xyz triplets
 * @param {ArrayLike<number>} normals   xyz triplets, same length
 * @returns {Float32Array} unit normals, one per vertex; vertices at one position share the value
 */
export function smoothNormals(positions, normals) {
  const count = Math.floor(positions.length / 3);
  const sums = new Map();
  const keyOf = (i) =>
    `${q(positions[i * 3])},${q(positions[i * 3 + 1])},${q(positions[i * 3 + 2])}`;
  for (let i = 0; i < count; i++) {
    const key = keyOf(i);
    let sum = sums.get(key);
    if (!sum) {
      sum = [0, 0, 0];
      sums.set(key, sum);
    }
    sum[0] += normals[i * 3];
    sum[1] += normals[i * 3 + 1];
    sum[2] += normals[i * 3 + 2];
  }
  const out = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const [x, y, z] = sums.get(keyOf(i));
    const len = Math.hypot(x, y, z);
    if (len > 1e-8) {
      out[i * 3] = x / len;
      out[i * 3 + 1] = y / len;
      out[i * 3 + 2] = z / len;
    } else {
      // Opposite normals cancel out (a flat double-sided sheet): keep the vertex's own.
      out[i * 3] = normals[i * 3];
      out[i * 3 + 1] = normals[i * 3 + 1];
      out[i * 3 + 2] = normals[i * 3 + 2];
    }
  }
  return out;
}

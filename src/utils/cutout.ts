/**
 * Cuts a garment out of its background, in place. Plain arithmetic on the pixels: no AI, no
 * network. Runs in the page on the web and in a hidden web view on phones, which gets its
 * own copy of this file (see scripts/cutout.mjs), so it must not import anything.
 *
 *  1. Learn the background from the photo's edges, including light that fades across it.
 *  2. Split a small copy into garment and background where colors change (a graph cut).
 *  3. Redraw the outline at full size, half see-through where a pixel holds both.
 */

export interface CutoutBounds { x: number; y: number; width: number; height: number }

/** How readily something counts as background. */
export type CutoutStrength = 'light' | 'normal' | 'strong';

const SMALL = 220; // longest side of the copy the garment is found in

/** `data` is RGBA. Returns the area the garment fills, or null when none could be told apart. */
export function cutOut(data: Uint8ClampedArray, w: number, h: number, strength: CutoutStrength = 'normal'): CutoutBounds | null {
  const scale = Math.min(1, SMALL / Math.max(w, h));
  const sw = Math.max(8, Math.round(w * scale)), sh = Math.max(8, Math.round(h * scale));
  const lab = smallLab(data, w, h, sw, sh);
  const mask = findGarment(lab, sw, sh, strength);
  if (!mask) return null;
  return drawEdge(data, w, h, mask, sw, sh);
}

/** A smaller copy in Lab, where equal distances look equally different. */
function smallLab(data: Uint8ClampedArray, w: number, h: number, sw: number, sh: number): Float32Array {
  const linear = new Float32Array(256);
  for (let i = 0; i < 256; i++) linear[i] = i <= 10 ? i / 3294.6 : ((i / 255 + 0.055) / 1.055) ** 2.4;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const out = new Float32Array(sw * sh * 3);
  for (let y = 0; y < sh; y++) {
    const y0 = Math.floor((y * h) / sh), y1 = Math.max(y0 + 1, Math.floor(((y + 1) * h) / sh));
    for (let x = 0; x < sw; x++) {
      const x0 = Math.floor((x * w) / sw), x1 = Math.max(x0 + 1, Math.floor(((x + 1) * w) / sw));
      let r = 0, g = 0, b = 0, n = 0;
      for (let v = y0; v < y1; v++) for (let u = x0; u < x1; u++) {
        const i = (v * w + u) * 4, a = data[i + 3] / 255;
        // A photo that already has see-through parts sits on white
        r += linear[Math.round(data[i] * a + 255 * (1 - a))];
        g += linear[Math.round(data[i + 1] * a + 255 * (1 - a))];
        b += linear[Math.round(data[i + 2] * a + 255 * (1 - a))];
        n++;
      }
      r /= n; g /= n; b /= n;
      const X = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505);
      const Y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
      const Z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089);
      const o = (y * sw + x) * 3;
      out[o] = 116 * Y - 16; out[o + 1] = 500 * (X - Y); out[o + 2] = 200 * (Y - Z);
    }
  }
  return out;
}

/** Solves a small set of equations (Gaussian elimination). `a` is n rows of n + 1. */
function solve(a: number[][]): number[] {
  const n = a.length;
  for (let c = 0; c < n; c++) {
    let best = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[best][c])) best = r;
    [a[c], a[best]] = [a[best], a[c]];
    const pivot = a[c][c] || 1e-9;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const by = a[r][c] / pivot;
      if (by) for (let k = c; k <= n; k++) a[r][k] -= by * a[c][k];
    }
  }
  return a.map((row, i) => row[n] / (row[i] || 1e-9));
}

/** The background as a smooth surface through the given pixels, so fading light still fits. */
function fitSurface(lab: Float32Array, w: number, h: number, use: number[]): Float32Array {
  const terms = (p: number) => {
    const x = ((p % w) / w) * 2 - 1, y = (Math.floor(p / w) / h) * 2 - 1;
    return [1, x, y, x * x, y * y, x * y];
  };
  const sums = [0, 1, 2].map(() => Array.from({ length: 6 }, (_, i) => Array.from({ length: 7 }, (_, j) => (i === j ? 0.01 : 0))));
  for (const p of use) {
    const t = terms(p);
    for (let c = 0; c < 3; c++) for (let i = 0; i < 6; i++) {
      for (let j = 0; j < 6; j++) sums[c][i][j] += t[i] * t[j];
      sums[c][i][6] += t[i] * lab[p * 3 + c];
    }
  }
  const k = sums.map(solve), out = new Float32Array(w * h * 3);
  for (let p = 0; p < w * h; p++) {
    const t = terms(p);
    for (let c = 0; c < 3; c++) out[p * 3 + c] = t.reduce((sum, v, i) => sum + v * k[c][i], 0);
  }
  return out;
}

type Colors = { mean: number[]; inverse: number[]; cost: number }[];

/** Groups pixels into a few typical colors. Each says how far a color may stray from it. */
function learnColors(lab: Float32Array, use: number[], count: number): Colors {
  const step = Math.max(1, Math.floor(use.length / 4000)), points: number[] = [];
  for (let i = 0; i < use.length; i += step) points.push(use[i] * 3);
  if (points.length < 10) return [];
  const centers = [points[Math.floor(points.length / 2)]].map((o) => [lab[o], lab[o + 1], lab[o + 2]]);
  const far = (o: number, c: number[]) => (lab[o] - c[0]) ** 2 + (lab[o + 1] - c[1]) ** 2 + (lab[o + 2] - c[2]) ** 2;
  // Start each color where the others fit worst, leaving out the few oddest pixels
  while (centers.length < count) {
    const ranked = points.map((o) => [Math.min(...centers.map((c) => far(o, c))), o]).sort((a, b) => a[0] - b[0]);
    const o = ranked[Math.floor(ranked.length * 0.95)][1];
    centers.push([lab[o], lab[o + 1], lab[o + 2]]);
  }
  const group = new Uint8Array(points.length);
  for (let round = 0; round < 8; round++) {
    const sums = centers.map(() => [0, 0, 0, 0]);
    points.forEach((o, i) => {
      let best = 0, least = Infinity;
      centers.forEach((c, k) => { const d = far(o, c); if (d < least) { least = d; best = k; } });
      group[i] = best;
      const s = sums[best];
      s[0] += lab[o]; s[1] += lab[o + 1]; s[2] += lab[o + 2]; s[3]++;
    });
    sums.forEach((s, k) => { if (s[3]) centers[k] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]]; });
  }
  const colors: Colors = [];
  centers.forEach((mean, k) => {
    let n = 0, a = 0, b = 0, c = 0, d = 0, e = 0, f = 0;
    points.forEach((o, i) => {
      if (group[i] !== k) return;
      const x = lab[o] - mean[0], y = lab[o + 1] - mean[1], z = lab[o + 2] - mean[2];
      n++; a += x * x; b += x * y; c += x * z; d += y * y; e += y * z; f += z * z;
    });
    if (n < 5) return;
    a = a / n + 3; b /= n; c /= n; d = d / n + 1.5; e /= n; f = f / n + 1.5;
    const det = a * (d * f - e * e) - b * (b * f - c * e) + c * (b * e - c * d);
    const inverse = [(d * f - e * e) / det, (c * e - b * f) / det, (b * e - c * d) / det, (a * f - c * c) / det, (b * c - a * e) / det, (a * d - b * b) / det];
    colors.push({ mean, inverse, cost: 0.5 * Math.log(det) - Math.log(n / points.length) });
  });
  return colors;
}

/** How badly a pixel fits a set of colors. */
function misfit(lab: Float32Array, o: number, colors: Colors): number {
  let least = 60;
  for (const { mean, inverse: v, cost } of colors) {
    const x = lab[o] - mean[0], y = lab[o + 1] - mean[1], z = lab[o + 2] - mean[2];
    const d = cost + 0.5 * (x * (v[0] * x + 2 * v[1] * y + 2 * v[2] * z) + y * (v[3] * y + 2 * v[4] * z) + v[5] * z * z);
    if (d < least) least = d;
  }
  return least;
}

/** 1 where the garment is, in the small copy. */
function findGarment(lab: Float32Array, w: number, h: number, strength: CutoutStrength): Uint8Array | null {
  const n = w * h, edge = Math.max(2, Math.round(Math.min(w, h) * 0.03));
  const frame: number[] = [];
  for (let p = 0; p < n; p++) {
    const x = p % w, y = (p / w) | 0;
    if (x < edge || y < edge || x >= w - edge || y >= h - edge) frame.push(p);
  }
  const away = (surface: Float32Array, p: number) =>
    Math.hypot((lab[p * 3] - surface[p * 3]) * 0.7, lab[p * 3 + 1] - surface[p * 3 + 1], lab[p * 3 + 2] - surface[p * 3 + 2]);

  // The garment may touch the edge of the photo: start from the frame's most common color,
  // then keep only what the surface explains.
  const middle = [0, 1, 2].map((c) => frame.map((p) => lab[p * 3 + c]).sort((a, b) => a - b)[frame.length >> 1]);
  let ground = [...frame].sort((a, b) =>
    Math.hypot(...middle.map((m, c) => lab[a * 3 + c] - m)) - Math.hypot(...middle.map((m, c) => lab[b * 3 + c] - m)),
  ).slice(0, Math.ceil(frame.length * 0.7));
  let surface = fitSurface(lab, w, h, ground), noise = 2;
  for (let round = 0; round < 3; round++) {
    const off = ground.map((p) => away(surface, p)).sort((a, b) => a - b);
    noise = Math.max(1.2, off[off.length >> 1] * 1.3);
    ground = frame.filter((p) => away(surface, p) < noise * 3.5);
    if (ground.length < frame.length * 0.2) break;
    surface = fitSurface(lab, w, h, ground);
  }

  // Steps in color between neighbors. Smooth areas cost a lot to cut through, edges little.
  const row = w + 2, size = row * (h + 2); // one empty cell around, so neighbors always exist
  const offsets = [1, -1, row, -row, row + 1, -row - 1, row - 1, 1 - row];
  const cell = (p: number) => ((p / w) | 0) * row + row + (p % w) + 1;
  const stepAt = (p: number, q: number) => (lab[p * 3] - lab[q * 3]) ** 2 + (lab[p * 3 + 1] - lab[q * 3 + 1]) ** 2 + (lab[p * 3 + 2] - lab[q * 3 + 2]) ** 2;
  const ways = [[1, 0, 0, 1], [0, 1, 2, 1], [1, 1, 4, Math.SQRT1_2], [-1, 1, 6, Math.SQRT1_2]];
  let total = 0, links = 0;
  for (let p = 0; p < n; p++) if ((p % w) + 1 < w) { total += stepAt(p, p + 1); links++; }
  const beta = 1 / (2 * Math.max(total / links, 0.5));
  const bridges = new Float32Array(size * 8);
  for (let p = 0; p < n; p++) {
    const x = p % w, y = (p / w) | 0;
    for (const [dx, dy, way, weight] of ways) {
      const u = x + dx, v = y + dy;
      if (u < 0 || u >= w || v >= h) continue;
      const hold = 1 + 32 * weight * Math.exp(-beta * stepAt(p, v * w + u));
      bridges[cell(p) * 8 + way] = bridges[cell(v * w + u) * 8 + way + 1] = hold;
    }
  }

  // Shadows are the background, a little darker, with no edge of their own
  const lean = strength === 'light' ? -2.5 : strength === 'strong' ? 3 : 0;
  const shade = strength === 'light' ? 12 : strength === 'strong' ? 34 : 24;
  const isGround = (p: number) => {
    const far = away(surface, p) / noise;
    let cost = 0.5 * far * far;
    const dark = surface[p * 3] - lab[p * 3];
    if (dark > 0 && dark < shade) {
      // A shadow's color fades with its light
      const keep = Math.max(0.2, lab[p * 3] / Math.max(surface[p * 3], 1));
      const tint = Math.hypot(lab[p * 3 + 1] - surface[p * 3 + 1] * keep, lab[p * 3 + 2] - surface[p * 3 + 2] * keep) / noise;
      cost = Math.min(cost, 1.5 + dark * 0.16 + 0.5 * tint * tint);
    }
    return cost;
  };

  let mask: Uint8Array = new Uint8Array(n);
  let found = 0;
  for (let p = 0; p < n; p++) { mask[p] = isGround(p) > 6 ? 1 : 0; found += mask[p]; }
  if (found < n * 0.01) return null;

  const inFrame = new Uint8Array(n);
  for (const p of frame) inFrame[p] = 1;
  // Learned once, from what is clearly background and reaches the frame. Learning it again each
  // round would let a white shoe on a white sheet teach it that shoes are background.
  const sure = new Uint8Array(n), backdropCells = ground.filter((p) => !mask[p]);
  for (const p of backdropCells) sure[p] = 1;
  for (let i = 0; i < backdropCells.length; i++) {
    const p = backdropCells[i], x = p % w;
    for (const q of [x ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) {
      if (q >= 0 && q < n && !sure[q] && !mask[q] && stepAt(p, q) < 30) { sure[q] = 1; backdropCells.push(q); }
    }
  }
  const backdrop = learnColors(lab, backdropCells, 5);
  for (let round = 0; round < 4; round++) {
    const inside: number[] = [], outside: number[] = [];
    for (let p = 0; p < n; p++) (mask[p] ? inside : outside).push(p);
    if (inside.length < n * 0.01 || outside.length < n * 0.02) return null;
    const garment = learnColors(lab, inside, 5);
    const base = 0.5 * Math.log((noise * noise) ** 3);
    const pull = new Float32Array(size);
    for (let p = 0; p < n; p++) {
      const ground = Math.min(misfit(lab, p * 3, backdrop), isGround(p) + base);
      let d = ground - misfit(lab, p * 3, garment) - lean;
      if (inFrame[p]) d -= 4; // the frame is usually background
      pull[cell(p)] = Math.max(-25, Math.min(25, d));
    }
    const side = split(pull, bridges.slice(), offsets);
    let changed = 0;
    const next = new Uint8Array(n);
    for (let p = 0; p < n; p++) { next[p] = side[cell(p)]; if (next[p] !== mask[p]) changed++; }
    mask = next;
    if (changed < n * 0.002) break;
  }
  return tidy(dropLines(mask, w, h), w, h, (p) => away(surface, p), noise);
}

/**
 * The cheapest line between garment and background (Boykov and Kolmogorov's max-flow).
 * `pull` is above 0 where a cell wants to be garment. Returns 1 for garment.
 */
function split(pull: Float32Array, bridges: Float32Array, offsets: number[]): Uint8Array {
  const NONE = -1, ROOT = 8, ORPHAN = 9;
  const n = pull.length, tree = new Uint8Array(n), parent = new Int8Array(n).fill(NONE);
  const seen = new Int32Array(n), depth = new Int32Array(n), waiting = new Uint8Array(n);
  let queue: number[] = [], head = 0, orphans: number[] = [], clock = 0;
  const wake = (p: number) => { if (!waiting[p]) { waiting[p] = 1; queue.push(p); } };
  for (let p = 0; p < n; p++) if (pull[p]) { tree[p] = pull[p] > 0 ? 1 : 2; parent[p] = ROOT; depth[p] = 1; wake(p); }

  const orphan = (p: number) => { parent[p] = ORPHAN; orphans.push(p); };
  /** Steps to the root, or 0 when the way there is cut. */
  const reach = (p: number) => {
    let steps = 0, at = p;
    for (;;) {
      if (seen[at] === clock) { steps += depth[at]; break; }
      const way = parent[at];
      steps++;
      if (way === ROOT) { seen[at] = clock; depth[at] = 1; break; }
      if (way === ORPHAN || way === NONE) return 0;
      at += offsets[way];
    }
    for (let q = p, d = steps; seen[q] !== clock; q += offsets[parent[q]]) { seen[q] = clock; depth[q] = d--; }
    return steps;
  };

  while (head < queue.length) {
    if (head > 200000) { queue = queue.slice(head); head = 0; }
    const p = queue[head];
    if (!tree[p]) { waiting[p] = 0; head++; continue; }
    let from = -1, by = 0;
    const mine = tree[p];
    for (let d = 0; d < 8; d++) {
      const q = p + offsets[d];
      if (!((mine === 1 ? bridges[p * 8 + d] : bridges[q * 8 + (d ^ 1)]) > 0)) continue;
      if (!tree[q]) {
        tree[q] = mine; parent[q] = d ^ 1; seen[q] = seen[p]; depth[q] = depth[p] + 1; wake(q);
      } else if (tree[q] !== mine) {
        from = mine === 1 ? p : q; by = mine === 1 ? d : d ^ 1;
        break;
      } else if (seen[q] <= seen[p] && depth[q] > depth[p]) {
        parent[q] = d ^ 1; seen[q] = seen[p]; depth[q] = depth[p] + 1;
      }
    }
    if (from < 0) { waiting[p] = 0; head++; continue; }

    // Push as much as fits along the path that was found
    const to = from + offsets[by];
    let room = bridges[from * 8 + by], at = from;
    for (; parent[at] !== ROOT; at += offsets[parent[at]]) room = Math.min(room, bridges[(at + offsets[parent[at]]) * 8 + (parent[at] ^ 1)]);
    room = Math.min(room, pull[at]);
    for (at = to; parent[at] !== ROOT; at += offsets[parent[at]]) room = Math.min(room, bridges[at * 8 + parent[at]]);
    room = Math.min(room, -pull[at]);
    bridges[from * 8 + by] -= room; bridges[to * 8 + (by ^ 1)] += room;
    for (at = from; parent[at] !== ROOT;) {
      const way = parent[at], up = at + offsets[way];
      bridges[at * 8 + way] += room;
      if ((bridges[up * 8 + (way ^ 1)] -= room) <= 1e-6) { bridges[up * 8 + (way ^ 1)] = 0; orphan(at); }
      at = up;
    }
    if ((pull[at] -= room) <= 1e-6) { pull[at] = 0; orphan(at); }
    for (at = to; parent[at] !== ROOT;) {
      const way = parent[at], up = at + offsets[way];
      bridges[up * 8 + (way ^ 1)] += room;
      if ((bridges[at * 8 + way] -= room) <= 1e-6) { bridges[at * 8 + way] = 0; orphan(at); }
      at = up;
    }
    if ((pull[at] += room) >= -1e-6) { pull[at] = 0; orphan(at); }

    // Find new parents for cells the push cut off
    clock++;
    for (let i = 0; i < orphans.length; i++) {
      const o = orphans[i], side = tree[o];
      let best = NONE, least = Infinity;
      for (let d = 0; d < 8; d++) {
        const q = o + offsets[d];
        if (tree[q] !== side || !((side === 1 ? bridges[q * 8 + (d ^ 1)] : bridges[o * 8 + d]) > 0)) continue;
        const steps = reach(q);
        if (steps && steps < least) { least = steps; best = d; }
      }
      if (best !== NONE) { parent[o] = best; seen[o] = clock; depth[o] = least + 1; continue; }
      for (let d = 0; d < 8; d++) {
        const q = o + offsets[d];
        if (tree[q] !== side) continue;
        if ((side === 1 ? bridges[q * 8 + (d ^ 1)] : bridges[o * 8 + d]) > 0) wake(q);
        if (parent[q] === (d ^ 1)) orphan(q);
      }
      tree[o] = 0; parent[o] = NONE;
    }
    orphans = [];
  }
  return tree.map((t) => (t === 1 ? 1 : 0));
}

/** Removes thin lines that run to the photo's edge, such as the gaps between floorboards. Straps and laces stay. */
function dropLines(mask: Uint8Array, w: number, h: number): Uint8Array {
  const wide = (from: Uint8Array, want: number) => {
    const out = new Uint8Array(from.length);
    for (let p = 0; p < from.length; p++) {
      const x = p % w, y = (p / w) | 0;
      let hit = 0;
      for (let v = Math.max(0, y - 1); v <= Math.min(h - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(w - 1, x + 1); u++) if (from[v * w + u] === want) hit = 1;
      out[p] = hit ? want : 1 - want;
    }
    return out;
  };
  const kept = wide(wide(mask, 0), 1), out = mask.slice(), seen = new Uint8Array(mask.length);
  const margin = Math.max(3, Math.round(Math.min(w, h) * 0.06));
  for (let start = 0; start < mask.length; start++) {
    if (seen[start] || !mask[start] || kept[start]) continue;
    const line = [start];
    let toEdge = false;
    seen[start] = 1;
    for (let i = 0; i < line.length; i++) {
      const p = line[i], x = p % w, y = (p / w) | 0;
      if (x < margin || y < margin || x >= w - margin || y >= h - margin) toEdge = true;
      for (let v = Math.max(0, y - 1); v <= Math.min(h - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(w - 1, x + 1); u++) {
        const q = v * w + u;
        if (!seen[q] && mask[q] && !kept[q]) { seen[q] = 1; line.push(q); }
      }
    }
    if (toEdge) for (const p of line) out[p] = 0;
  }
  return out;
}

/** Drops specks and closes holes, but keeps real openings such as the loop of a bag's handle. */
function tidy(mask: Uint8Array, w: number, h: number, away: (p: number) => number, noise: number): Uint8Array | null {
  const n = w * h, label = new Int32Array(n).fill(-1), areas: { on: number; cells: number[]; atEdge: boolean }[] = [];
  for (let start = 0; start < n; start++) {
    if (label[start] >= 0) continue;
    const id = areas.length, area = { on: mask[start], cells: [start], atEdge: false };
    label[start] = id;
    for (let i = 0; i < area.cells.length; i++) {
      const p = area.cells[i], x = p % w, y = (p / w) | 0;
      if (!x || !y || x === w - 1 || y === h - 1) area.atEdge = true;
      for (const q of [x ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) {
        if (q >= 0 && q < n && label[q] < 0 && mask[q] === area.on) { label[q] = id; area.cells.push(q); }
      }
    }
    areas.push(area);
  }
  const biggest = Math.max(0, ...areas.filter((a) => a.on).map((a) => a.cells.length));
  if (biggest < n * 0.01) return null;
  const out = mask.slice();
  for (const { on, cells, atEdge } of areas) {
    // A pair of shoes is two pieces of about the same size
    if (on && cells.length < biggest * 0.12) for (const p of cells) out[p] = 0;
    if (!on && !atEdge) {
      // A white print on a shirt also looks like a white sheet, only never quite the same
      const off = cells.map(away).sort((a, b) => a - b)[cells.length >> 1];
      if (cells.length < biggest * 0.008 || off > noise * 1.6) for (const p of cells) out[p] = 1;
    }
  }
  const kept = out.reduce((sum, v) => sum + v, 0);
  return kept > n * 0.985 ? null : out;
}

/** Blurs by averaging a square around each pixel, `r` to each side. */
function average(from: Float32Array, w: number, h: number, r: number): Float32Array {
  const across = new Float32Array(from.length), out = new Float32Array(from.length), span = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    let sum = 0;
    const o = y * w;
    for (let x = -r; x < w; x++) {
      if (x + r < w) sum += from[o + x + r];
      if (x - r - 1 >= 0) sum -= from[o + x - r - 1];
      if (x >= 0) across[o + x] = sum / span;
    }
  }
  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let y = -r; y < h; y++) {
      if (y + r < h) sum += across[(y + r) * w + x];
      if (y - r - 1 >= 0) sum -= across[(y - r - 1) * w + x];
      if (y >= 0) out[y * w + x] = sum / span;
    }
  }
  return out;
}

/** Puts the small outline on the full photo and takes the background's color out of its edge. */
function drawEdge(data: Uint8ClampedArray, w: number, h: number, mask: Uint8Array, sw: number, sh: number): CutoutBounds | null {
  const n = w * h, cell = Math.max(w / sw, h / sh);
  const soft = new Float32Array(n);
  for (let y = 0; y < h; y++) {
    const v = Math.min(sh - 1, Math.max(0, ((y + 0.5) * sh) / h - 0.5)), v0 = v | 0, v1 = Math.min(sh - 1, v0 + 1), fy = v - v0;
    for (let x = 0; x < w; x++) {
      const u = Math.min(sw - 1, Math.max(0, ((x + 0.5) * sw) / w - 0.5)), u0 = u | 0, u1 = Math.min(sw - 1, u0 + 1), fx = u - u0;
      soft[y * w + x] = (mask[v0 * sw + u0] * (1 - fx) + mask[v0 * sw + u1] * fx) * (1 - fy) + (mask[v1 * sw + u0] * (1 - fx) + mask[v1 * sw + u1] * fx) * fy;
    }
  }
  const near = Math.max(1, Math.round(cell * 0.9)), smooth = average(average(soft, w, h, near), w, h, near);

  // Around the outline, compare each pixel with the clear garment and clear background nearby
  const reach = Math.max(3, Math.round(cell * 3));
  const sureIn = new Float32Array(n), sureOut = new Float32Array(n);
  for (let p = 0; p < n; p++) { if (smooth[p] > 0.97) sureIn[p] = 1; else if (smooth[p] < 0.03) sureOut[p] = 1; }
  const around = (sure: Float32Array) => {
    const weight = average(sure, w, h, reach);
    return [weight, ...[0, 1, 2].map((c) => {
      const part = new Float32Array(n);
      for (let p = 0; p < n; p++) if (sure[p]) part[p] = data[p * 4 + c];
      return average(part, w, h, reach);
    })];
  };
  const inside = around(sureIn), outside = around(sureOut);

  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let p = 0; p < n; p++) {
    const o = p * 4, s = smooth[p];
    let a = s >= 0.97 ? 1 : s <= 0.03 ? 0 : (s - 0.5) * 2.2 + 0.5;
    if (s > 0.03 && s < 0.97 && inside[0][p] > 0.01 && outside[0][p] > 0.01) {
      let dot = 0, length = 0;
      for (let c = 0; c < 3; c++) {
        const f = inside[c + 1][p] / inside[0][p], b = outside[c + 1][p] / outside[0][p];
        dot += (data[o + c] - b) * (f - b); length += (f - b) ** 2;
      }
      // Trust color only as far as the two sides differ, and never far from the outline
      const trust = length / (length + 900);
      const byColor = (dot / Math.max(length, 1) - 0.5) * 1.5 + 0.5;
      const low = Math.max(0, (s - 0.5) * 1.6), high = Math.min(1, s * 1.6 + 0.2);
      a = Math.max(low, Math.min(high, byColor)) * trust + Math.max(0, Math.min(1, a)) * (1 - trust);
    }
    a = a < 0.06 ? 0 : a > 0.94 ? 1 : a;
    if (a > 0 && a < 1 && outside[0][p] > 0.01) {
      for (let c = 0; c < 3; c++) {
        const b = outside[c + 1][p] / outside[0][p];
        data[o + c] = (data[o + c] - (1 - a) * b * 0.9) / (1 - (1 - a) * 0.9);
      }
    }
    data[o + 3] = Math.round(data[o + 3] * a);
    if (data[o + 3] > 8) {
      const x = p % w, y = (p / w) | 0;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  return x1 < 0 ? null : { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}

/**
 * Opens a photo, cuts the garment out and trims the empty space around it. Gives back a PNG.
 * Rejects when the photo can't be opened or nothing stands out from the background.
 */
export async function cutOutPhoto(uri: string, strength: CutoutStrength): Promise<string> {
  const photo = new Image();
  photo.src = uri;
  await photo.decode();
  const scale = Math.min(1, 900 / Math.max(photo.naturalWidth, photo.naturalHeight));
  const canvas = document.createElement('canvas');
  const w = (canvas.width = Math.max(1, Math.round(photo.naturalWidth * scale)));
  const h = (canvas.height = Math.max(1, Math.round(photo.naturalHeight * scale)));
  const draw = canvas.getContext('2d', { willReadFrequently: true });
  if (!draw) throw new Error('No canvas');
  draw.drawImage(photo, 0, 0, w, h);
  const pixels = draw.getImageData(0, 0, w, h);
  const found = cutOut(pixels.data, w, h, strength);
  if (!found) throw new Error('Nothing stands out');
  const room = Math.round(Math.max(found.width, found.height) * 0.04);
  canvas.width = found.width + room * 2;
  canvas.height = found.height + room * 2;
  draw.putImageData(pixels, room - found.x, room - found.y);
  return canvas.toDataURL('image/png');
}

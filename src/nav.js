// Walkable grid baked from the colliders, A* over it and string pulling, for bots on foot.
import { colliders } from './collision.js';
const C = .5, W = 96, H = 64, X0 = -24, Z0 = -16, R = .46;
let free = null, near = null;
export const cellOf = (x, z) => { const i = Math.floor((x - X0) / C), j = Math.floor((z - Z0) / C); return i < 0 || j < 0 || i >= W || j >= H ? -1 : j * W + i; };
const cx = (k) => X0 + (k % W + .5) * C, cz = (k) => Z0 + ((k / W | 0) + .5) * C;
export function bake() {
  free = new Uint8Array(W * H); near = new Uint8Array(W * H); const box = colliders.filter((c) => c.y0 < 1.7 && c.y1 > .3);
  for (let k = 0; k < free.length; k++) { let d = 9; const x = cx(k), z = cz(k); for (const c of box) d = Math.min(d, Math.hypot(x - Math.min(c.x1, Math.max(c.x0, x)), z - Math.min(c.z1, Math.max(c.z0, z)))); free[k] = d > R ? 1 : 0; near[k] = d < .85 ? 1 : 0; }
  // keep only the region connected to the hall centre
  const seen = new Uint8Array(W * H), q = [snap(-22, 0)]; seen[q[0]] = 1; while (q.length) { const k = q.pop(), i = k % W; for (const n of [i ? k - 1 : -1, i < W - 1 ? k + 1 : -1, k - W, k + W]) if (n >= 0 && n < free.length && free[n] && !seen[n]) { seen[n] = 1; q.push(n); } } free = seen;
}
export function snap(x, z) { // nearest walkable cell
  const c = cellOf(Math.min(23.7, Math.max(-23.7, x)), Math.min(15.7, Math.max(-15.7, z))); if (free[c]) return c; let b = c, bd = 1e9;
  const i = c % W, j = c / W | 0; for (let r = 1; r < 9 && bd > 1e8; r++) for (let v = -r; v <= r; v++) for (let u = -r; u <= r; u++) { const a = i + u, e = j + v; if (a < 0 || e < 0 || a >= W || e >= H || !free[e * W + a]) continue; const d = u * u + v * v; if (d < bd) { bd = d; b = e * W + a; } } return b;
}
export const walkable = (x, z) => { const c = cellOf(x, z); return c >= 0 && !!free[c]; };
export function clear(ax, az, bx, bz) { const L = Math.hypot(bx - ax, bz - az), n = Math.ceil(L / .2); for (let i = 1; i < n; i++) if (!walkable(ax + (bx - ax) * i / n, az + (bz - az) * i / n)) return false; return true; }
const g = new Float32Array(W * H), from = new Int32Array(W * H), done = new Uint8Array(W * H);
export function path(ax, az, bx, bz, jitter = 0) { // returns [[x, z], ...]
  const s = snap(ax, az), t = snap(bx, bz); g.fill(1e9); done.fill(0); g[s] = 0; from[s] = -1; const heap = [[0, s]];
  const up = (e) => { let i = heap.push(e) - 1; while (i) { const p = i - 1 >> 1; if (heap[p][0] <= e[0]) break; heap[i] = heap[p]; i = p; } heap[i] = e; };
  const pop = () => { const r = heap[0], e = heap.pop(); if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= e[0]) break; heap[i] = heap[c]; i = c; } heap[i] = e; } return r; };
  const ti = t % W, tj = t / W | 0, salt = Math.random() * 1e3;
  while (heap.length) {
    const k = pop()[1]; if (k === t) break; if (done[k]) continue; done[k] = 1; const i = k % W, j = k / W | 0;
    for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) {
      if (!u && !v) continue; const a = i + u, b = j + v; if (a < 0 || b < 0 || a >= W || b >= H) continue; const n = b * W + a; if (!free[n] || done[n] || (u && v && (!free[j * W + a] || !free[b * W + i]))) continue;
      const c = g[k] + (u && v ? 1.414 : 1) * (1 + near[n] * .8 + (jitter ? (Math.sin((a >> 3) * 12.9 + (b >> 3) * 78.2 + salt) * .5 + .5) * jitter : 0)); if (c < g[n]) { g[n] = c; from[n] = k; up([c + Math.hypot(a - ti, b - tj), n]); }
    }
  }
  if (g[t] > 1e8) return []; const l = []; for (let k = t; k !== -1; k = from[k]) l.push([cx(k), cz(k)]); l.reverse();
  const o = [l[0]]; let i = 0; while (i < l.length - 1) { let j = Math.min(l.length - 1, i + 24); while (j > i + 1 && !clear(l[i][0], l[i][1], l[j][0], l[j][1])) j--; o.push(l[j]); i = j; } return o;
}

import { Vector3 } from 'three';
export const colliders = [];
export const CEIL = 7.5;
export function addBox(cx, cy, cz, w, h, d, kind = 'concrete') {
  const c = { x0: cx - w / 2, x1: cx + w / 2, y0: cy - h / 2, y1: cy + h / 2, z0: cz - d / 2, z1: cz + d / 2, kind };
  colliders.push(c); return c;
}
const STEP = 0.38;
// Moves a vertical cylinder (p = feet) and resolves it against the boxes. Returns true when grounded.
export function moveBody(p, v, height, r, dt) {
  p.x += v.x * dt; p.z += v.z * dt;
  for (let it = 0; it < 3; it++) for (const c of colliders) {
    if (p.y + STEP >= c.y1 || p.y + height <= c.y0) continue;
    const qx = Math.min(c.x1, Math.max(c.x0, p.x)), qz = Math.min(c.z1, Math.max(c.z0, p.z));
    let dx = p.x - qx, dz = p.z - qz; const d2 = dx * dx + dz * dz;
    if (d2 >= r * r) continue;
    if (d2 > 1e-9) { const d = Math.sqrt(d2); dx /= d; dz /= d; p.x = qx + dx * r; p.z = qz + dz * r; }
    else { // centre is inside: leave through the nearest face
      const e = [p.x - c.x0, c.x1 - p.x, p.z - c.z0, c.z1 - p.z], i = e.indexOf(Math.min(...e));
      dx = dz = 0;
      if (i === 0) { p.x = c.x0 - r; dx = -1; } else if (i === 1) { p.x = c.x1 + r; dx = 1; }
      else if (i === 2) { p.z = c.z0 - r; dz = -1; } else { p.z = c.z1 + r; dz = 1; }
    }
    const vn = v.x * dx + v.z * dz; if (vn < 0) { v.x -= vn * dx; v.z -= vn * dz; }
  }
  let ground = 0;
  const rr = r * 0.8;
  for (const c of colliders) {
    if (p.x + rr < c.x0 || p.x - rr > c.x1 || p.z + rr < c.z0 || p.z - rr > c.z1) continue;
    if (c.y1 <= p.y + STEP) ground = Math.max(ground, c.y1);
    else if (v.y > 0 && c.y0 >= p.y + height - 0.1 && p.y + height + v.y * dt > c.y0) v.y = 0;
  }
  p.y += v.y * dt;
  if (p.y <= ground || (v.y <= 0 && p.y - ground < 0.12 && v.y > -2)) { p.y = ground; v.y = 0; return true; }
  return false;
}
// Pushes a sphere out of the level, removing velocity into surfaces. Returns the contact normal or null.
const _n = new Vector3();
export function pushSphere(p, v, r) {
  let hit = null;
  for (const c of colliders) {
    const qx = Math.min(c.x1, Math.max(c.x0, p.x)), qy = Math.min(c.y1, Math.max(c.y0, p.y)), qz = Math.min(c.z1, Math.max(c.z0, p.z));
    const dx = p.x - qx, dy = p.y - qy, dz = p.z - qz, d2 = dx * dx + dy * dy + dz * dz;
    if (d2 >= r * r) continue;
    if (d2 < 1e-8) {
      const e = [p.x - c.x0, c.x1 - p.x, p.z - c.z0, c.z1 - p.z, c.y1 - p.y], i = e.indexOf(Math.min(...e));
      _n.set(i === 0 ? -1 : i === 1 ? 1 : 0, i === 4 ? 1 : 0, i === 2 ? -1 : i === 3 ? 1 : 0);
      p.addScaledVector(_n, e[i] + r);
    } else { const d = Math.sqrt(d2); _n.set(dx / d, dy / d, dz / d); p.addScaledVector(_n, r - d); }
    const vn = v.dot(_n); if (vn < 0) v.addScaledVector(_n, -vn);
    hit = _n;
  }
  if (p.y > CEIL - r) { p.y = CEIL - r; if (v.y > 0) v.y = 0; }
  return hit;
}
export function rayWorld(o, d, max = 100) {
  let t = max, n = null, kind = null, box = null;
  if (d.y < -1e-6) { const k = -o.y / d.y; if (k > 0 && k < t) { t = k; n = [0, 1, 0]; kind = 'floor'; } }
  if (d.y > 1e-6) { const k = (CEIL - o.y) / d.y; if (k > 0 && k < t) { t = k; n = [0, -1, 0]; kind = 'concrete'; } }
  for (const c of colliders) {
    let a = 0, b = t, ax = -1, s = 0, miss = false;
    for (let i = 0; i < 3; i++) {
      const oo = i === 0 ? o.x : i === 1 ? o.y : o.z, dd = i === 0 ? d.x : i === 1 ? d.y : d.z;
      const lo = i === 0 ? c.x0 : i === 1 ? c.y0 : c.z0, hi = i === 0 ? c.x1 : i === 1 ? c.y1 : c.z1;
      if (Math.abs(dd) < 1e-8) { if (oo < lo || oo > hi) { miss = true; break; } continue; }
      let t0 = (lo - oo) / dd, t1 = (hi - oo) / dd, sg = -1;
      if (t0 > t1) { const q = t0; t0 = t1; t1 = q; sg = 1; }
      if (t0 > a) { a = t0; ax = i; s = sg; }
      if (t1 < b) b = t1;
      if (a > b) { miss = true; break; }
    }
    if (miss || ax < 0 || a >= t) continue;
    t = a; n = [0, 0, 0]; n[ax] = s; kind = c.kind; box = c;
  }
  return n ? { t, n: new Vector3(...n), kind, box } : null;
}
const _d = new Vector3();
export function visible(a, b) {
  _d.subVectors(b, a); const L = _d.length(); _d.divideScalar(L);
  const h = rayWorld(a, _d, L); return !h || h.t >= L - 0.05;
}

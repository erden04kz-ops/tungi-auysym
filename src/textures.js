// All surfaces are synthesised at load time: albedo, normal and roughness from one height field.
import * as THREE from 'three';
import { rng, smooth, clamp } from './util.js';
const S = 512;
function field(cells, oct, seed, gain = 0.5, cx = 1, cy = 1) {
  const out = new Float32Array(S * S); let amp = 1, sum = 0;
  for (let o = 0; o < oct; o++) {
    const nx = cells * cx << o, ny = cells * cy << o, r = rng(seed + o * 71), g = new Float32Array(nx * ny).map(r);
    for (let y = 0; y < S; y++) {
      const fy = y / S * ny, iy = fy | 0; let ty = fy - iy; ty = ty * ty * (3 - 2 * ty);
      const a = iy * nx, b = ((iy + 1) % ny) * nx;
      for (let x = 0; x < S; x++) {
        const fx = x / S * nx, ix = fx | 0; let tx = fx - ix; tx = tx * tx * (3 - 2 * tx); const jx = (ix + 1) % nx;
        const p = g[a + ix] + (g[a + jx] - g[a + ix]) * tx, q = g[b + ix] + (g[b + jx] - g[b + ix]) * tx;
        out[y * S + x] += (p + (q - p) * ty) * amp;
      }
    }
    sum += amp; amp *= gain;
  }
  for (let i = 0; i < out.length; i++) out[i] /= sum;
  return out;
}
function tex(data, srgb) {
  const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t;
}
function surface(fn, bump) {
  const h = new Float32Array(S * S), c = new Uint8Array(S * S * 4), r = new Uint8Array(S * S * 4), n = new Uint8Array(S * S * 4);
  const o = { r: 0, g: 0, b: 0, h: 0, rough: 1, metal: 0 };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x, j = i * 4; fn(x / S, y / S, i, o); h[i] = o.h;
    c[j] = clamp(o.r, 0, 255); c[j + 1] = clamp(o.g, 0, 255); c[j + 2] = clamp(o.b, 0, 255); c[j + 3] = 255;
    r[j] = 255; r[j + 1] = clamp(o.rough, 0, 1) * 255; r[j + 2] = o.metal * 255; r[j + 3] = 255;
  }
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = (h[y * S + (x + 1) % S] - h[y * S + (x + S - 1) % S]) * bump, dy = (h[((y + 1) % S) * S + x] - h[((y + S - 1) % S) * S + x]) * bump;
    const l = 1 / Math.hypot(dx, dy, 1), j = (y * S + x) * 4;
    n[j] = (-dx * l * .5 + .5) * 255; n[j + 1] = (-dy * l * .5 + .5) * 255; n[j + 2] = (l * .5 + .5) * 255; n[j + 3] = 255;
  }
  const rm = tex(r); return { map: tex(c, true), normalMap: tex(n), roughnessMap: rm, metalnessMap: rm };
}
export function makeTextures() {
  const big = field(3, 6, 11, .55), fine = field(32, 4, 23, .6), mid = field(8, 5, 37), streak = field(3, 4, 51, .55, 8, 1);
  const wall = surface((u, v, i, o) => { // board-marked concrete: panel joints, tie holes, water streaks
    const pu = (u * 2) % 1, pv = (v * 2) % 1, joint = Math.min(pu, 1 - pu, pv, 1 - pv);
    const j = 1 - smooth(.002, .009, joint);
    let hole = 1; for (const a of [.2, .8]) for (const b of [.2, .8]) hole = Math.min(hole, smooth(.012, .02, Math.hypot(pu - a, pv - b)));
    const pit = smooth(.66, .74, fine[i]), stain = smooth(.5, .75, streak[i]) * .5, l = 118 + (big[i] - .5) * 95 + (fine[i] - .5) * 34;
    const k = (1 - j * .55) * (.45 + hole * .55) * (1 - pit * .35) * (1 - stain * .55);
    o.r = l * k; o.g = l * k * .985; o.b = l * k * .95; o.h = -j * .9 - (1 - hole) * 1.6 - pit * .5 + fine[i] * .5 + mid[i] * .7;
    o.rough = .93 - stain * .35; o.metal = 0;
  }, 2.2);
  const floor = surface((u, v, i, o) => { // worn slab with cracks
    const crack = 1 - smooth(.0, .012, Math.abs(big[i] - .5) + smooth(.45, .6, mid[i]) * .05), scuff = smooth(.55, .7, fine[i]);
    const l = (92 + (mid[i] - .5) * 60 + (fine[i] - .5) * 30) * (1 - crack * .5) * (1 - scuff * .12);
    o.r = l; o.g = l * .98; o.b = l * .95; o.h = -crack * .4 + fine[i] * .55 + mid[i] * .5; o.rough = .78 + (mid[i] - .5) * .4; o.metal = 0;
  }, 1.8);
  const paint = (cr, cg, cb, seed) => { // corrugated painted steel, rust in the low areas
    const own = field(4, 6, seed, .58);
    return surface((u, v, i, o) => {
      const w = (u * 8) % 1, prof = smooth(.08, .2, w) - smooth(.58, .7, w), rust = smooth(.57, .64, own[i] * .75 + streak[i] * .25 + (1 - prof) * .03);
      const chip = smooth(.52, .57, own[i]) * (1 - rust), d = (.74 + mid[i] * .5) * (1 - smooth(.5, .8, streak[i]) * .3), rr = .6 + fine[i] * .8;
      o.r = (cr * d) * (1 - rust) + 88 * rr * rust; o.g = (cg * d) * (1 - rust) + 46 * rr * rust; o.b = (cb * d) * (1 - rust) + 26 * rr * rust;
      o.r += chip * 14; o.g += chip * 13; o.b += chip * 12;
      o.h = prof * 5 + fine[i] * (.12 + rust * .8); o.rough = .48 + rust * .42 + (mid[i] - .5) * .25; o.metal = .25 * (1 - rust);
    }, 1.6);
  };
  const steel = surface((u, v, i, o) => {
    const rust = smooth(.58, .72, big[i]), l = 86 + (mid[i] - .5) * 50 + (fine[i] - .5) * 24;
    o.r = l * (1 - rust) + 74 * rust; o.g = l * (1 - rust) + 43 * rust; o.b = l * 1.02 * (1 - rust) + 28 * rust;
    o.h = fine[i] * .4 + rust * fine[i]; o.rough = .42 + rust * .45 + (mid[i] - .5) * .3; o.metal = .85 * (1 - rust);
  }, 1.2);
  const wood = surface((u, v, i, o) => {
    const pl = (v * 5) % 1, gap = 1 - smooth(.01, .035, Math.min(pl, 1 - pl)), grain = field.g || (field.g = field(3, 5, 91, .6, 1, 14)), g = grain[i];
    const l = (.55 + g * .75) * (1 - gap * .8) * (.8 + mid[i] * .4); o.r = 112 * l; o.g = 84 * l; o.b = 56 * l; o.h = -gap * 3 + g * 1.6; o.rough = .86; o.metal = 0;
  }, 1.5);
  const puddle = new Uint8Array(S * S * 4), pf = field(4, 4, 77, .45);
  for (let i = 0; i < S * S; i++) { puddle[i * 4] = pf[i] * 255; puddle[i * 4 + 1] = fine[i] * 255; puddle[i * 4 + 3] = 255; }
  return { wall, floor, steel, wood, red: paint(118, 38, 28, 5), blue: paint(36, 66, 88, 6), ochre: paint(136, 98, 40, 7), puddle: tex(puddle) };
}
const canvas = (w, h, draw) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
};
export const label = (text, color = '#d8d2c4', w = 512, h = 128, size = 92) => canvas(w, h, (g) => {
  g.fillStyle = color; g.font = `700 ${size}px "Helvetica Neue", Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, h / 2);
  g.globalCompositeOperation = 'destination-out'; // worn stencil
  for (let i = 0; i < 700; i++) { g.globalAlpha = Math.random() * .8; g.fillRect(Math.random() * w, Math.random() * h, Math.random() * 7, Math.random() * 3); }
});
export const softDot = () => canvas(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.4, 'rgba(255,255,255,.45)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); });
export const contact = () => canvas(128, 128, (g) => { g.filter = 'blur(12px)'; g.fillStyle = '#000'; g.fillRect(26, 26, 76, 76); });
export const bulletHole = () => canvas(64, 64, (g) => {
  g.translate(32, 32);
  for (let i = 0; i < 26; i++) { const a = Math.random() * 7, r = 7 + Math.random() * 13; g.fillStyle = `rgba(150,146,138,${.15 + Math.random() * .4})`; g.beginPath(); g.arc(Math.cos(a) * r * .7, Math.sin(a) * r * .7, 1 + Math.random() * 5, 0, 7); g.fill(); }
  const r = g.createRadialGradient(0, 0, 2, 0, 0, 13); r.addColorStop(0, 'rgba(4,4,4,1)'); r.addColorStop(.5, 'rgba(12,11,10,.9)'); r.addColorStop(1, 'rgba(20,18,16,0)'); g.fillStyle = r; g.fillRect(-32, -32, 64, 64);
});
export const flash = () => canvas(256, 256, (g) => {
  g.translate(128, 128); g.globalCompositeOperation = 'lighter';
  const r = g.createRadialGradient(0, 0, 0, 0, 0, 70); r.addColorStop(0, 'rgba(255,250,225,1)'); r.addColorStop(.3, 'rgba(255,190,90,.7)'); r.addColorStop(1, 'rgba(255,90,10,0)'); g.fillStyle = r; g.fillRect(-128, -128, 256, 256);
  for (let i = 0; i < 9; i++) { g.save(); g.rotate(i / 9 * 6.283 + Math.random() * .4); const L = 60 + Math.random() * 66, l = g.createLinearGradient(0, 0, L, 0); l.addColorStop(0, 'rgba(255,220,150,.9)'); l.addColorStop(1, 'rgba(255,100,20,0)'); g.fillStyle = l; g.beginPath(); g.moveTo(0, -9); g.lineTo(L, 0); g.lineTo(0, 9); g.fill(); g.restore(); }
});

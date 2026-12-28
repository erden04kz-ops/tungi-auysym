// The partner's body: a worker in overalls, helmet lamp and the same carbine.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { damp, lerp } from './util.js';
import { volumetric } from './world.js';
export class Mate {
  constructor(scene, T, look = {}) {
    const g = this.g = new THREE.Group(); g.visible = false; scene.add(g);
    const m = (c, r = .85, k = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: k, normalMap: T.wall.normalMap, normalScale: new THREE.Vector2(.4, .4) }), cloth = m(0x20282d), vest = m(look.vest ?? 0x7a3a10, .8), dark = m(0x111315, .6), helm = m(look.helm ?? 0x8a7f5c, .5), refl = new THREE.MeshStandardMaterial({ color: 0x8f928a, roughness: .4, emissive: 0x22241f });
    const jobs = new Map(); // parts are merged per joint and material, so a full match stays cheap to draw
    const add = (p, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const q = geo.index ? geo.toNonIndexed() : geo; q.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1))); if (!jobs.has(p)) jobs.set(p, new Map()); const j = jobs.get(p); j.has(mat) ? j.get(mat).push(q) : j.set(mat, [q]); }, B = (w, h, d, r = .04) => new RoundedBoxGeometry(w, h, d, 3, r), C = (r, l) => new THREE.CapsuleGeometry(r, l, 5, 12);
    this.legs = [-1, 1].map((s) => { const l = new THREE.Group(); l.position.set(s * .11, .92, 0); add(l, C(.085, .3), cloth, 0, -.22, 0); const k = new THREE.Group(); k.position.y = -.44; add(k, C(.07, .28), cloth, 0, -.2, 0); add(k, B(.12, .1, .27), dark, 0, -.42, -.05); l.add(k); l.k = k; g.add(l); return l; });
    const t = this.top = new THREE.Group(); t.position.y = .95; g.add(t);
    add(t, B(.36, .2, .23, .07), cloth, 0, .02, 0); add(t, B(.43, .46, .27, .09), vest, 0, .32, 0); for (const y of [.2, .36]) add(t, B(.44, .035, .28, .01), refl, 0, y, 0); add(t, B(.26, .32, .13, .04), dark, 0, .34, .18);
    const h = this.head = new THREE.Group(); h.position.set(0, .66, 0); t.add(h); add(h, new THREE.SphereGeometry(.105, 20, 16), dark, 0, .06, 0); add(h, new THREE.SphereGeometry(.135, 22, 12, 0, 6.3, 0, 1.6), helm, 0, .08, 0); add(h, new THREE.CylinderGeometry(.155, .16, .015, 24), helm, 0, .085, -.02);
    this.lampM = new THREE.MeshBasicMaterial({ color: 0xffffff }); add(h, new THREE.SphereGeometry(.028, 12, 8), this.lampM, 0, .13, -.135);
    this.beam = volumetric(.05, 1.5, 6, 0xfff2dc, .09); this.beam.rotation.x = Math.PI / 2; this.beam.position.set(0, .13, -.15); h.add(this.beam);
    const a = this.arms = new THREE.Group(); a.position.set(0, .5, 0); t.add(a);
    add(a, C(.055, .22), cloth, .23, -.1, -.08, .75, 0, .1); add(a, C(.05, .2), cloth, .2, -.17, -.26, 1.35, .25, 0); add(a, C(.055, .24), cloth, -.21, -.08, -.14, 1.0, 0, -.2); add(a, C(.05, .22), cloth, -.08, -.15, -.38, 1.45, -.45, 0);
    add(a, B(.05, .1, .42, .015), dark, .1, -.1, -.38); add(a, new THREE.CylinderGeometry(.013, .013, .34), dark, .1, -.08, -.72, Math.PI / 2); add(a, B(.032, .17, .06, .01), dark, .1, -.21, -.4, -.2); add(a, B(.04, .1, .18, .015), dark, .1, -.12, -.1);
    this.muz = new THREE.Object3D(); this.muz.position.set(.1, -.08, -.92); a.add(this.muz);
    for (const [p, j] of jobs) for (const [mat, l] of j) { const o = new THREE.Mesh(mergeGeometries(l), mat); o.castShadow = o.receiveShadow = true; p.add(o); }
    this.eye = new THREE.Vector3(); this.p = new THREE.Vector3(); this.v = new THREE.Vector3(); this.tp = new THREE.Vector3(); this.yaw = 0; this.pitch = 0; this.h = 1.72; this.walk = 0; this.fall = 0; this.hp = 100; this.down = false;
  }
  set(on) { this.g.visible = on; }
  snap() { this.p.copy(this.tp); }
  update(dt) {
    if (!this.g.visible) return; const ox = this.p.x, oz = this.p.z, k = 1 - Math.exp(-14 * dt); this.p.distanceTo(this.tp) > 4 ? this.snap() : this.p.lerp(this.tp, k); this.v.set((this.p.x - ox) / dt, 0, (this.p.z - oz) / dt).clampLength(0, 7);
    this.yaw += Math.atan2(Math.sin(this.tyaw - this.yaw), Math.cos(this.tyaw - this.yaw)) * k; this.pitch = damp(this.pitch, this.tpitch, 14, dt); this.h = damp(this.h, this.th, 12, dt); this.fall = damp(this.fall, this.down ? 1 : 0, 7, dt);
    const c = (1.72 - this.h) / .67, s = this.v.length(); this.walk += s * dt * 2.1; const w = Math.min(1, s / 3) * .62; this.g.position.copy(this.p); this.g.rotation.set(this.fall * 1.45, this.yaw, 0, 'YXZ'); this.g.position.y += this.fall * .16;
    this.legs.forEach((l, i) => { const q = Math.sin(this.walk + i * Math.PI) * w; l.position.y = .92 - c * .42; l.rotation.x = q + c * 1.15; l.k.rotation.x = -Math.max(0, -Math.sin(this.walk + i * Math.PI + .9)) * w * 1.3 - c * 1.95; });
    this.top.position.y = .95 - c * .42 + Math.abs(Math.sin(this.walk)) * .025 * w; this.top.rotation.x = -c * .25; this.head.rotation.x = this.pitch * .8; this.arms.rotation.x = lerp(this.pitch, -.7, this.fall);
    this.eye.set(this.p.x, this.p.y + this.h, this.p.z); this.beam.visible = this.torch && !this.down; this.lampM.color.setScalar(this.torch ? 4 : .1);
  }
}

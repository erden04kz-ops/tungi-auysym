import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { pushSphere, visible, rayWorld } from './collision.js';
import { volumetric } from './world.js';
import { rand, damp, clamp } from './util.js';
const V = () => new THREE.Vector3(), a = V(), b = V(), c = V(), UP = new THREE.Vector3(0, 1, 0), Q = new THREE.Quaternion(), M = new THREE.Matrix4(), Z = new THREE.Vector3(0, 0, 1);
export const EYE = .15, BODY = .43;
const VENTS = [[-22.5, 6, -13], [22.5, 6, -13], [22.5, 6, 13], [-22.5, 6, 13], [3, 7.1, 0], [-6, 6.2, -14.8], [11, 6.2, 14.8]].map((p) => new THREE.Vector3(...p));
function buildGeo() { // +Z is forward
  const L = { shell: [], dark: [], bright: [] }, add = (k, g, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) => { g = g.index ? g.toNonIndexed() : g; g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(...s))); L[k].push(g); };
  const B = (w, h, d, r = .02) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.1, h / 2.1, d / 2.1)), C = (r, l, r2 = r, s = 20) => new THREE.CylinderGeometry(r, r2, l, s);
  add('dark', new THREE.SphereGeometry(.235, 28, 20)); // core
  add('shell', new THREE.SphereGeometry(.265, 30, 12, 0, 6.283, 0, 1.12)); add('shell', new THREE.SphereGeometry(.262, 30, 10, 0, 6.283, 2.15, .8));
  for (const s of [-1, 1]) { add('shell', B(.07, .2, .3), [s * .25, 0, -.03], [0, 0, s * .12]); add('dark', B(.03, .1, .16), [s * .296, 0, -.03]); }
  add('shell', B(.24, .15, .2, .04), [0, .02, -.26]); for (let i = 0; i < 5; i++) add('dark', B(.2, .012, .03, .004), [0, -.03 + i * .026, -.36]);
  add('dark', C(.15, .1, .165, 28), [0, 0, .215], [Math.PI / 2, 0, 0]); add('bright', new THREE.TorusGeometry(.14, .013, 8, 32), [0, 0, .265]);
  for (let i = 0; i < 6; i++) add('bright', C(.008, .012, .008, 8), [Math.cos(i * 1.047) * .153, Math.sin(i * 1.047) * .153, .262], [Math.PI / 2, 0, 0]);
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    const px = x * .43, pz = z * .36 - .02; add('dark', B(.3, .035, .05, .01), [x * .3, .075, pz * .72], [0, -x * z * .72, 0]);
    add('shell', new THREE.TorusGeometry(.165, .02, 8, 30), [px, .09, pz], [Math.PI / 2, 0, 0], [1, 1, 1.9]); add('dark', C(.03, .07), [px, .085, pz]); for (let k = 0; k < 3; k++) add('dark', B(.16, .01, .012, .003), [px + Math.cos(k * 2.094) * .08, .062, pz - Math.sin(k * 2.094) * .08], [0, k * 2.094, 0]);
  }
  add('dark', B(.085, .09, .2), [0, -.27, .05]); add('bright', C(.016, .2), [0, -.275, .22], [Math.PI / 2, 0, 0]); add('dark', C(.026, .05), [0, -.275, .3], [Math.PI / 2, 0, 0]); add('dark', C(.05, .05), [0, -.225, .03]);
  add('dark', C(.004, .24, .004, 6), [.1, .36, -.2], [-.25, 0, -.1]); add('dark', C(.004, .15, .004, 6), [-.09, .32, -.22], [-.3, 0, .15]);
  const o = {}; for (const k in L) o[k] = mergeGeometries(L[k]); return o;
}
export class Drones {
  constructor(scene, fx, sfx, T) {
    this.scene = scene; this.fx = fx; this.sfx = sfx; this.list = []; this.queue = []; this.time = 0; this.dmg = 10; this.remote = false; this.nid = 1; this.log = []; this.seq = 0; this.netAlive = 0;
    this.geo = buildGeo(); this.mats = { shell: new THREE.MeshStandardMaterial({ color: 0x7d8385, metalness: .55, roughness: .8, roughnessMap: T.steel.roughnessMap, normalMap: T.floor.normalMap, normalScale: new THREE.Vector2(.3, .3) }), dark: new THREE.MeshStandardMaterial({ color: 0x17191c, metalness: .7, roughness: .48 }), bright: new THREE.MeshStandardMaterial({ color: 0x8d9296, metalness: 1, roughness: .28 }) };
    this.blade = new THREE.RingGeometry(.03, .15, 28).rotateX(-Math.PI / 2); this.bladeM = new THREE.MeshBasicMaterial({ color: 0x8a94a0, transparent: true, opacity: .09, side: THREE.DoubleSide, depthWrite: false });
    this.eyes = [0, 1, 2].map(() => { const l = new THREE.PointLight(0xff3018, 0, 9, 1.8); scene.add(l); return l; });
    this.N = 40; this.bolts = Array.from({ length: this.N }, () => ({ p: V(), v: V(), on: false, t: 0 })); this.bi = 0; this.bm = new THREE.InstancedMesh(new THREE.CapsuleGeometry(.032, .34, 4, 8).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(11, 2.2, .7) }), this.N); this.bm.frustumCulled = false; scene.add(this.bm);
  }
  spawn(p, id) {
    const g = new THREE.Group(), body = new THREE.Group(); g.add(body); for (const k in this.geo) { const m = new THREE.Mesh(this.geo[k], this.mats[k]); m.castShadow = m.receiveShadow = true; body.add(m); }
    const eyeM = new THREE.MeshBasicMaterial({ color: 0x000000 }), eye = new THREE.Mesh(new THREE.SphereGeometry(.105, 20, 14), eyeM); eye.scale.z = .5; eye.position.z = .25; body.add(eye);
    const cone = volumetric(.07, 1.15, 4.2, 0xff4a28, .1); cone.rotation.x = -Math.PI / 2; cone.position.z = .3; body.add(cone);
    const blades = []; for (const x of [-1, 1]) for (const z of [-1, 1]) { const m = new THREE.Mesh(this.blade, this.bladeM); m.position.set(x * .43, .1, z * .36 - .02); body.add(m); blades.push(m); }
    g.position.copy(p); this.scene.add(g);
    const d = { id: id || this.nid++, g, body, eye, eyeM, cone, blades, p: g.position, v: V(), hp: 100, state: 'live', yaw: 0, pitch: 0, roll: 0, spin: V(), slot: rand(6.28), dir: rand() < .5 ? -1 : 1, dist: rand(6.5, 11), h: rand(1.9, 3.3), los: 0, blind: 0, chk: rand(.15), cd: rand(1.4, 2.6), charge: 0, burst: 0, open: 0, iris: .5, bt: 0, flinch: 0, hum: this.sfx.drone(p), age: 0 };
    this.list.push(d); this.sfx.click(700, .5); return d;
  }
  wave(n, gap) { this.queue = Array.from({ length: n }, (_, i) => .8 + i * gap); }
  pickVent(pl) { const f = VENTS.map((v) => ({ v, s: v.distanceTo(pl) + (visible(v, pl) ? 0 : 14) + rand(9) })).filter((o) => o.v.distanceTo(pl) > 8).sort((x, y) => y.s - x.s); return f[0].v; }
  get alive() { return this.remote ? this.netAlive : this.list.filter((d) => d.state === 'live').length + this.queue.length; }
  clear() { for (const d of this.list) { this.scene.remove(d.g); d.hum?.stop(); } this.list = []; this.queue = []; for (const s of this.bolts) s.on = false; }
  // Nearest drone on a ray; the lens is a separate, smaller target in front of the hull.
  ray(o, dir, max) {
    let best = null; const sph = (p, r) => { a.subVectors(p, o); const t = a.dot(dir); if (t < 0) return -1; const m = a.lengthSq() - t * t; return m > r * r ? -1 : t - Math.sqrt(r * r - m); };
    for (const d of this.list) { if (d.state !== 'live') continue; b.set(0, 0, .25).applyQuaternion(d.body.getWorldQuaternion(Q)).add(d.p); const e = sph(b, EYE), h = sph(d.p, BODY); let t = -1, crit = false; if (e >= 0) { t = e; crit = d.open > 0; } else if (h >= 0) t = h; if (t >= 0 && t < max && (!best || t < best.t)) best = { t, d, crit }; } return best;
  }
  hit(d, dmg, dir, crit) {
    d.hp -= dmg; d.v.addScaledVector(dir, 2.6); d.flinch = 1; d.spin.set(rand(-7, 7), rand(-5, 5), rand(-9, 9));
    if (d.hp > 0) return false; d.state = 'fall'; (this.gone ||= new Set()).add(d.id); d.hum?.stop(); d.hum = null; d.v.addScaledVector(dir, 3.5); d.v.y += 1.6; d.spin.set(rand(-9, 9), rand(-9, 9), rand(-13, 13)); d.cone.visible = false; d.ft = 0; for (const m of d.blades) m.visible = false; if (crit) this.fx.explode(d.p, .55); return true;
  }
  update(dt, men, onPlayerHit) { // men[0] is the local player: { p: eye, v, ok }
    const pl = men[0].p, prey = men.filter((m) => m.ok); if (!prey.length) prey.push(men[0]);
    this.time += dt; for (let i = this.queue.length; i--;) if ((this.queue[i] -= dt) <= 0) { this.queue.splice(i, 1); this.spawn(this.pickVent(prey[rand(prey.length) | 0].p)); }
    let tokens = (this.max || 2) - this.list.filter((d) => d.state === 'live' && (d.charge > 0 || d.burst > 0)).length;
    for (const d of this.list) {
      if (d.state === 'live') {
        d.age += dt; let tg = prey[0]; for (const m of prey) if (m.p.distanceTo(d.p) < tg.p.distanceTo(d.p) - .01) tg = m; if (d.tg && prey.includes(d.tg) && d.tg.p.distanceTo(d.p) < tg.p.distanceTo(d.p) + 3) tg = d.tg; d.tg = tg; const pl = tg.p, vel = tg.v;
        if (this.remote) { a.subVectors(d.np, d.p); d.v.copy(a).multiplyScalar(6).clampLength(0, 8); d.p.addScaledVector(a, 1 - Math.exp(-11 * dt)); d.yaw += Math.atan2(Math.sin(d.nyaw - d.yaw), Math.cos(d.nyaw - d.yaw)) * (1 - Math.exp(-12 * dt)); d.pitch = damp(d.pitch, d.npitch, 12, dt); } else {
        d.chk -= dt; if (d.chk <= 0) { d.chk = .12; d.see = visible(d.p, pl); } d.see ? (d.los += dt, d.blind = 0) : (d.blind += dt, d.los = 0);
        d.slot += d.dir * dt * .32; if (rand() < dt * .15) d.dir *= -1;
        a.set(Math.cos(d.slot), 0, Math.sin(d.slot)); const far = d.blind > .8; a.multiplyScalar(far ? 2.5 : d.dist).add(pl); a.y = far ? 5.6 : d.h + Math.sin(this.time * 1.3 + d.slot) * .25; a.x = clamp(a.x, -22.5, 22.5); a.z = clamp(a.z, -14.8, 14.8);
        b.subVectors(a, d.p); const L = b.length(); b.multiplyScalar(Math.min(1, L / 2.2) * (far ? 6.2 : 4.4) / Math.max(L, .01));
        for (const o of this.list) if (o !== d && o.state === 'live') { c.subVectors(d.p, o.p); const q = c.length(); if (q < 2.2 && q > .01) b.addScaledVector(c, (2.2 - q) * 2.2 / q); }
        if (d.charge > 0 || d.burst > 0) b.multiplyScalar(.25);
        c.subVectors(b, d.v).clampLength(0, 9); d.v.addScaledVector(c, dt * 2.4); d.p.addScaledVector(d.v, dt); const n = pushSphere(d.p, d.v, .55); if (n && Math.abs(n.y) < .5 && !d.see) d.v.y += 7 * dt; if (d.p.y < .9) d.p.y = .9;
        b.subVectors(pl, d.p); const wy = d.see || d.age > 1.5 ? Math.atan2(b.x, b.z) : d.yaw; let dy = wy - d.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); d.yaw += dy * (1 - Math.exp(-6 * dt)); d.pitch = damp(d.pitch, Math.atan2(-b.y, Math.hypot(b.x, b.z)), 7, dt); }
        d.flinch = damp(d.flinch, 0, 6, dt); const sy = Math.sin(d.yaw), cy = Math.cos(d.yaw), side = d.v.x * cy - d.v.z * sy, fw = d.v.x * sy + d.v.z * cy; d.roll = damp(d.roll, -side * .075, 7, dt);
        const w = d.flinch; d.body.rotation.set(d.pitch + fw * .03 + d.spin.x * .06 * w * Math.sin(d.age * 34), d.yaw + d.spin.y * .05 * w, d.roll + d.spin.z * .06 * w * Math.cos(d.age * 29), 'YXZ');
        if (!this.remote) { d.cd -= dt; if (d.cd <= 0 && d.charge <= 0 && d.burst <= 0 && d.los > .35 && tokens > 0 && b.length() < 24) { d.charge = .001; tokens--; this.sfx.charge(d.p); }
        if (d.charge > 0) { d.charge += dt; if (!d.see) { d.charge = 0; d.cd = .5; } else if (d.charge > .68) { d.charge = 0; d.burst = 3; d.bt = 0; } }
        if (d.burst > 0 && (d.bt -= dt) <= 0) { d.bt = .13; if (--d.burst === 0) d.cd = rand(1.2, 2.4); this.shoot(d, pl, vel); } }
        d.open = d.charge > 0 || d.burst > 0 ? .3 : Math.max(0, d.open - dt); d.iris = damp(d.iris, d.open > 0 ? 1.25 : .5, 18, dt); d.eye.scale.set(d.iris, d.iris, .5);
        const ch = d.charge > 0 ? d.charge / .68 : d.burst > 0 ? 1 : 0, on = Math.min(1, d.age * 2.5), fl = d.hp < 60 && Math.sin(d.age * 47) > .5 ? .35 : 1; d.k = on * fl * (1 + ch * 2.2);
        d.eyeM.color.setRGB(5.5 * d.k, (.55 + ch * 4.2) * d.k, (.22 + ch * 2.6) * d.k); d.cone.material.uniforms.k.value = .085 * on * fl * (1 + ch * 1.2); d.hum?.set(d.p, 1 + d.v.length() * .05 + ch * .25 + w * .3, .3);
        if (d.hp < 60 && rand() < dt * 9) { this.fx.puff(d.p, a.set(rand(-.2, .2), .6, rand(-.2, .2)), .1, .6, 1, .25, [.05, .05, .05]); if (rand() < .35) this.fx.spark(d.p, UP, 5, 4); }
      } else if (d.state === 'fall') {
        d.ft += dt; d.v.y -= 11 * dt; d.p.addScaledVector(d.v, dt); d.body.rotation.x += d.spin.x * dt; d.body.rotation.y += d.spin.y * dt; d.body.rotation.z += d.spin.z * dt; const im = d.v.length(), n = pushSphere(d.p, d.v, .27); if (rand() < dt * 45) this.fx.spark(d.p, UP, 2, 4); if (rand() < dt * 30) this.fx.puff(d.p, a.set(0, .3, 0), .12, .8, 1.1, .3, [.045, .045, .045]);
        d.eyeM.color.setRGB(3 * (Math.random() > .5), .2, .05); d.k = .3;
        if (n || d.p.y < .27) { if (d.p.y < .27) d.p.y = .27; if (!d.boomed) { d.boomed = true; this.fx.explode(d.p, .8); d.v.multiplyScalar(.45); d.v.y = Math.abs(d.v.y) + Math.min(2.2, im * .25); } else { d.v.y = Math.abs(d.v.y) * .3; d.v.x *= .55; d.v.z *= .55; } d.spin.multiplyScalar(.45); if (d.ft > .5 && im < 1.5) { d.state = 'wreck'; d.age = 0; d.eyeM.color.setRGB(.02, .01, .01); d.k = 0; } } if (d.ft > 5) d.state = 'wreck';
      } else { d.age += dt; if (d.age < 9 && rand() < dt * 7) this.fx.puff(d.p, a.set(rand(-.1, .1), .7, rand(-.1, .1)), .12, .7, 1.6, .2, [.05, .05, .05]); if (d.age < 5 && rand() < dt * 1.4) this.fx.spark(d.p, UP, 8, 4, [3, 5, 9]); }
    }
    const wr = this.list.filter((d) => d.state === 'wreck'); if (wr.length > 7) { this.scene.remove(wr[0].g); this.list.splice(this.list.indexOf(wr[0]), 1); }
    const near = this.list.filter((d) => d.state !== 'wreck').sort((x, y) => x.p.distanceToSquared(pl) - y.p.distanceToSquared(pl)); this.eyes.forEach((l, i) => { const d = near[i]; if (!d) { l.intensity = 0; return; } l.position.set(0, 0, .6).applyQuaternion(d.body.quaternion).add(d.p); l.intensity = 2.6 * (d.k || 0); });
    for (let i = 0; i < this.N; i++) { // bolts are slow enough to sidestep
      const s = this.bolts[i]; if (!s.on) { this.bm.setMatrixAt(i, M.makeScale(0, 0, 0)); continue; } s.t += dt; const sp = s.v.length(); a.copy(s.v).divideScalar(sp); const w = rayWorld(s.p, a, sp * dt); b.subVectors(pl, s.p); const t = clamp(b.dot(a), 0, sp * dt); c.copy(s.p).addScaledVector(a, t); const dx = c.x - pl.x, dz = c.z - pl.z;
      if (men[0].ok && dx * dx + dz * dz < .33 * .33 && c.y < pl.y + .2 && c.y > pl.y - 1.35 && (!w || w.t > t)) { s.on = false; onPlayerHit(this.dmg, a); }
      else if (w) { s.on = false; c.copy(s.p).addScaledVector(a, w.t); this.fx.impact(c, w.n, w.kind); this.fx.spark(c, w.n, 8, 5, [9, 2.4, .8]); } else { s.p.addScaledVector(s.v, dt); if (s.t > 4) s.on = false; }
      Q.setFromUnitVectors(Z, a.copy(s.v).normalize()); this.bm.setMatrixAt(i, s.on ? M.compose(s.p, Q, b.setScalar(1)) : M.makeScale(0, 0, 0));
    }
    this.bm.instanceMatrix.needsUpdate = true;
  }
  // Guest side: mirror the host's drones, keep our own not-yet-confirmed damage on top.
  apply(S, pending) {
    const ids = new Set(); for (const q of S.d.slice(0, 30)) {
      if (!Array.isArray(q)) continue; const [id, x, y, z, yaw, pitch, hp, ch, bu] = q.map(Number); if (![id, x, y, z, yaw, pitch, hp, ch, bu].every(Number.isFinite)) continue; ids.add(id); let d = this.list.find((e) => e.id === id);
      if (!d) { if (this.gone?.has(id)) continue; d = this.spawn(new THREE.Vector3(clamp(x, -24, 24), clamp(y, 0, 7), clamp(z, -16, 16)), id); d.np = V(); } if (d.state !== 'live') continue;
      d.np.set(clamp(x, -24, 24), clamp(y, 0, 7), clamp(z, -16, 16)); d.nyaw = yaw; d.npitch = pitch; d.hp = hp - pending.reduce((n, h) => n + (h[1] === id ? h[2] : 0), 0); if (ch > 0 && !(d.charge > 0)) this.sfx.charge(d.p); d.charge = ch; d.burst = bu;
    }
    for (const d of this.list) if (d.state === 'live' && !ids.has(d.id) && d.age > .5) this.hit(d, 999, a.set(rand(-1, 1), 0, rand(-1, 1)), Math.random() < .3);
    if (Array.isArray(S.b)) for (const q of S.b.slice(0, 14)) { const [n, ...f] = (Array.isArray(q) ? q : []).map(Number); if (!(n > this.seq) || f.length !== 6 || !f.every(Number.isFinite)) continue; if (this.synced) this.fly(f); this.top = Math.max(this.top || 0, n); }
    this.seq = Math.max(this.seq, this.top || 0); this.synced = true;
  }
  fly(f) { const s = this.bolts[this.bi = (this.bi + 1) % this.N]; s.p.set(f[0], f[1], f[2]); s.v.set(f[3], f[4], f[5]).clampLength(1, 24); s.on = true; s.t = 0; this.fx.spark(s.p, b.copy(s.v).normalize(), 5, 6, [9, 2, .6], .3); this.sfx.bolt(s.p); }
  shoot(d, pl, vel) { const s = this.bolts[this.bi = (this.bi + 1) % this.N]; s.p.set(0, -.275, .34).applyQuaternion(d.body.quaternion).add(d.p); a.copy(pl).addScaledVector(vel, .22 * rand()); a.y -= .3; s.v.subVectors(a, s.p).normalize(); s.v.x += rand(-.035, .035); s.v.y += rand(-.025, .025); s.v.z += rand(-.035, .035); s.v.normalize().multiplyScalar(24); s.on = true; s.t = 0; this.log.push([++this.seq, ...s.p.toArray(), ...s.v.toArray()].map((n) => Math.round(n * 100) / 100)); if (this.log.length > 12) this.log.shift(); d.v.addScaledVector(s.v, -.045); this.fx.spark(s.p, b.copy(s.v).normalize(), 5, 6, [9, 2, .6], .3); this.sfx.bolt(s.p); }
}

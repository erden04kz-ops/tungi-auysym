import * as THREE from 'three';
import { rand } from './util.js';
import { softDot, bulletHole } from './textures.js';
import { colliders } from './collision.js';
const V = () => new THREE.Vector3(), v1 = V(), v2 = V(), v3 = V(), Q = new THREE.Quaternion(), M = new THREE.Matrix4(), Z = new THREE.Vector3(0, 0, 1);
export class Fx {
  constructor(scene, sfx) {
    this.scene = scene; this.sfx = sfx;
    // sparks: velocity-stretched lines
    this.S = 500; this.sp = Array.from({ length: this.S }, () => ({ p: V(), v: V(), life: 0, max: 1, c: [1, 1, 1] })); this.si = 0;
    const g = this.sg = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.S * 6), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.S * 6), 3));
    const sm = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })); sm.frustumCulled = false; scene.add(sm);
    // smoke / dust sprites
    this.N = 260; this.pp = Array.from({ length: this.N }, () => ({ p: V(), v: V(), life: 0, max: 1, s: 1, g: 1, a: 1, c: [1, 1, 1] })); this.pi = 0;
    const h = this.pg = new THREE.BufferGeometry(); h.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.N * 3), 3)); h.setAttribute('col', new THREE.BufferAttribute(new Float32Array(this.N * 4), 4)); h.setAttribute('size', new THREE.BufferAttribute(new Float32Array(this.N), 1));
    this.pm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { map: { value: softDot() }, H: { value: 800 } },
      vertexShader: `attribute vec4 col; attribute float size; varying vec4 c; uniform float H; void main(){ vec4 q=modelViewMatrix*vec4(position,1.); c=col; c.a*=smoothstep(.15,1.2,-q.z); gl_PointSize=min(size*H/max(-q.z,.1),420.); gl_Position=projectionMatrix*q; }`,
      fragmentShader: `uniform sampler2D map; varying vec4 c; void main(){ float a=texture2D(map,gl_PointCoord).a*c.a; if(a<.003) discard; gl_FragColor=vec4(c.rgb,a); }` });
    const pm = new THREE.Points(h, this.pm); pm.frustumCulled = false; pm.renderOrder = 6; scene.add(pm);
    // bullet holes
    this.D = 90; this.di = 0; this.dec = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ map: bulletHole(), transparent: true, depthWrite: false, roughness: .9, polygonOffset: true, polygonOffsetFactor: -4 }), this.D); M.makeScale(0, 0, 0); for (let i = 0; i < this.D; i++) this.dec.setMatrixAt(i, M); this.dec.frustumCulled = false; this.dec.renderOrder = 2; scene.add(this.dec);
    // brass
    this.B = 36; this.bi = 0; this.br = Array.from({ length: this.B }, () => ({ p: V(), v: V(), r: new THREE.Euler(), w: V(), on: false, n: 0 })); this.brass = new THREE.InstancedMesh(new THREE.CylinderGeometry(.0055, .006, .034, 8), new THREE.MeshStandardMaterial({ color: 0xc8963c, metalness: 1, roughness: .28 }), this.B); M.makeScale(0, 0, 0); for (let i = 0; i < this.B; i++) this.brass.setMatrixAt(i, M); this.brass.frustumCulled = false; scene.add(this.brass);
    // tracers and enemy bolts
    this.tr = Array.from({ length: 10 }, () => { const m = new THREE.Mesh(new THREE.CylinderGeometry(.006, .006, 1, 5).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 5.5, 2), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); m.visible = false; m.frustumCulled = false; scene.add(m); return { m, o: V(), d: V(), L: 0, t: 0 }; }); this.ti = 0;
    this.boom = new THREE.PointLight(0xffa050, 0, 16, 1.8); scene.add(this.boom); this.bk = 0;
  }
  spark(p, n, count, speed, c = [9, 5, 1.8], spread = .9) { for (let i = 0; i < count; i++) { const s = this.sp[this.si = (this.si + 1) % this.S]; s.p.copy(p); s.v.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(spread).add(n).normalize().multiplyScalar(speed * rand(.25, 1)); s.life = s.max = rand(.12, .55); s.c = c; } }
  puff(p, v, size, grow, life, a, c) { const s = this.pp[this.pi = (this.pi + 1) % this.N]; s.p.copy(p); s.v.copy(v); s.s = size; s.g = grow; s.life = s.max = life; s.a = a; s.c = c; }
  impact(p, n, kind) {
    if (kind === 'metal') { this.spark(p, n, 13, 8); this.puff(p, v1.copy(n).multiplyScalar(.5), .05, .5, .5, .16, [.3, .3, .32]); }
    else if (kind === 'wood') { this.spark(p, n, 7, 4, [.5, .34, .18]); this.puff(p, v1.copy(n).multiplyScalar(.7), .06, .7, .6, .25, [.2, .15, .1]); }
    else { this.spark(p, n, 5, 5, [3, 2, 1.1]); this.spark(p, n, 8, 4, [.3, .29, .27]); for (let i = 0; i < 3; i++) this.puff(p, v1.copy(n).multiplyScalar(rand(.5, 1.9)).add(v2.set(rand(-.3, .3), rand(-.1, .4), rand(-.3, .3))), .06, .9, rand(.6, 1.2), .22, [.22, .215, .2]); }
    Q.setFromUnitVectors(Z, n); Q.multiply(new THREE.Quaternion().setFromAxisAngle(Z, rand(6.28))); const s = rand(.09, .14); this.dec.setMatrixAt(this.di = (this.di + 1) % this.D, M.compose(v1.copy(p).addScaledVector(n, .004), Q, v2.setScalar(s))); this.dec.instanceMatrix.needsUpdate = true; this.sfx.impact(p, kind);
  }
  tracer(a, b) { const t = this.tr[this.ti = (this.ti + 1) % this.tr.length]; t.o.copy(a); t.d.subVectors(b, a); t.L = t.d.length(); t.d.normalize(); t.t = 0; t.m.visible = t.L > 3; t.m.quaternion.setFromUnitVectors(Z, t.d); }
  eject(p, v) { const b = this.br[this.bi = (this.bi + 1) % this.B]; b.p.copy(p); b.v.copy(v); b.r.set(rand(6), rand(6), rand(6)); b.w.set(rand(-25, 25), rand(-25, 25), rand(-25, 25)); b.on = true; b.n = 0; }
  explode(p, v = 1) { this.spark(p, v1.set(0, .5, 0), 70 * v | 0, 12, [9, 4.5, 1.4], 1.4); this.spark(p, v1.set(0, .3, 0), 25, 7, [1.2, 2.2, 5], 1.5); for (let i = 0; i < 12 * v; i++) this.puff(p, v3.set(rand(-1.6, 1.6), rand(-.2, 1.9), rand(-1.6, 1.6)), .25, 1.4, rand(.8, 2.2), .34, [.055, .05, .05]); for (let i = 0; i < 4; i++) this.puff(p, v3.set(rand(-1, 1), rand(1), rand(-1, 1)), .5, 2.2, .16, .8, [7, 3, .8]); this.boom.position.copy(p); this.bk = 130 * v; this.sfx.explode(p, v); }
  update(dt, H) {
    this.pm.uniforms.H.value = H; let P = this.sg.attributes.position.array, C = this.sg.attributes.color.array;
    for (let i = 0; i < this.S; i++) { const s = this.sp[i], j = i * 6; if (s.life > 0) { s.life -= dt; s.v.y -= 9.8 * dt; s.v.multiplyScalar(1 - 1.4 * dt); s.p.addScaledVector(s.v, dt); if (s.p.y < .01) { s.p.y = .01; s.v.y *= -.4; s.v.x *= .6; s.v.z *= .6; } const k = Math.max(0, s.life / s.max); P[j] = s.p.x; P[j + 1] = s.p.y; P[j + 2] = s.p.z; P[j + 3] = s.p.x - s.v.x * .018; P[j + 4] = s.p.y - s.v.y * .018; P[j + 5] = s.p.z - s.v.z * .018; for (let q = 0; q < 3; q++) { C[j + q] = s.c[q] * k; C[j + 3 + q] = 0; } } else C.fill(0, j, j + 6); }
    this.sg.attributes.position.needsUpdate = this.sg.attributes.color.needsUpdate = true;
    P = this.pg.attributes.position.array; C = this.pg.attributes.col.array; const Sz = this.pg.attributes.size.array;
    for (let i = 0; i < this.N; i++) { const s = this.pp[i]; if (s.life > 0) { s.life -= dt; s.v.multiplyScalar(1 - 2.2 * dt); s.v.y += .18 * dt; s.p.addScaledVector(s.v, dt); s.s += s.g * dt * (s.life / s.max); const k = Math.max(0, s.life / s.max); s.p.toArray(P, i * 3); C[i * 4] = s.c[0]; C[i * 4 + 1] = s.c[1]; C[i * 4 + 2] = s.c[2]; C[i * 4 + 3] = s.a * k * Math.min(1, (1 - k) * 12 + .3); Sz[i] = s.s; } else { C[i * 4 + 3] = 0; Sz[i] = 0; } }
    this.pg.attributes.position.needsUpdate = this.pg.attributes.col.needsUpdate = this.pg.attributes.size.needsUpdate = true;
    for (const t of this.tr) if (t.m.visible) { t.t += dt * 190; const a = Math.min(t.t, t.L), b = Math.max(0, t.t - 7); if (b >= t.L) { t.m.visible = false; continue; } t.m.position.copy(t.o).addScaledVector(t.d, (a + b) / 2); t.m.scale.z = Math.max(.01, a - b); }
    let up = false;
    for (let i = 0; i < this.B; i++) { const b = this.br[i]; if (!b.on) continue; up = true; b.v.y -= 9.8 * dt; b.p.addScaledVector(b.v, dt); b.r.x += b.w.x * dt; b.r.y += b.w.y * dt; b.r.z += b.w.z * dt; let fl = .007; for (const c of colliders) if (b.p.x > c.x0 && b.p.x < c.x1 && b.p.z > c.z0 && b.p.z < c.z1 && b.p.y > c.y1 - .15 && b.p.y < c.y1 + .01) fl = c.y1 + .007; if (b.p.y < fl) { b.p.y = fl; if (b.n++ < 3) this.sfx.shell(b.p); b.v.y *= -.38; b.v.x *= .6; b.v.z *= .6; b.w.multiplyScalar(.5); if (Math.abs(b.v.y) < .3) { b.on = false; b.r.set(Math.PI / 2, 0, b.r.z); } } this.brass.setMatrixAt(i, M.compose(b.p, Q.setFromEuler(b.r), v1.setScalar(1))); }
    if (up) this.brass.instanceMatrix.needsUpdate = true;
    this.bk *= Math.exp(-dt * 11); this.boom.intensity = this.bk;
  }
}

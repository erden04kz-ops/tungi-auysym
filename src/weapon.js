import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Spring, damp, lerp, rand, smooth, clamp } from './util.js';
import { flash } from './textures.js';
const SC = .5; // modelled at real size, shown at half size half as far: identical on screen, never clips walls
// sy: sight height, az: distance to the eye when aiming, lz/ly: left hand, mz: magazine, mu: muzzle, sp/sa: hip and aimed spread, rec: recoil, mv: movement speed, zoom: aimed field of view
export const ARMS = {
  pistol: { name: 'Тапанша', mag: 12, res: 48, rate: .17, dmg: 27, head: 3.2, sy: .036, az: -.36, lz: .035, ly: -.052, mz: .07, mu: -.16, sp: .7, sa: 2.2, rec: 1.15, mv: 1.06, zoom: .82 },
  smg: { name: 'Қысқа автомат', cost: 1250, mag: 30, res: 90, rate: .075, dmg: 20, head: 2.6, sy: .084, az: -.2, lz: -.2, ly: 0, mz: -.05, mu: -.46, sp: .85, sa: 2.6, rec: .7, mv: 1.04, zoom: .74 },
  carbine: { name: 'Карабин', cost: 2700, mag: 30, res: 90, rate: .092, dmg: 32, head: 3.5, sy: .084, az: -.2, lz: -.255, ly: 0, mz: -.05, mu: -.67, sp: 1, sa: 1, rec: 1, mv: 1, zoom: .676 },
  sniper: { name: 'Мерген мылтығы', cost: 4500, mag: 5, res: 20, rate: 1.25, dmg: 105, head: 3, sy: .1, az: -.2, lz: -.255, ly: 0, mz: -.05, mu: -.92, sp: 3.4, sa: .12, rec: 3.2, mv: .88, zoom: .24, scope: true },
};
export const ARM = Object.keys(ARMS);
export class Weapon {
  constructor(camera, T, env) {
    this.mag = 30; this.reserve = 120; this.cool = 0; this.reload = 0; this.ads = 0; this.bloom = 0; this.shots = 0; this.bob = 0; this.sprint = 0; this.wall = 0;
    this.kz = new Spring(420, 26); this.kr = new Spring(330, 20); this.ky = new Spring(260, 18); this.sx = new Spring(120, 15); this.sy = new Spring(120, 15); this.boltS = new Spring(2600, 70); this.drop = new Spring(170, 19);
    const root = this.root = new THREE.Group(); root.scale.setScalar(SC); camera.add(root); const gun = this.gun = new THREE.Group(); root.add(gun);
    const nm = T.wall.normalMap.clone(); nm.repeat.set(3, 3); nm.needsUpdate = true;
    const m = { metal: new THREE.MeshStandardMaterial({ color: 0x23262a, metalness: .85, roughness: .42, roughnessMap: T.steel.roughnessMap }), poly: new THREE.MeshStandardMaterial({ color: 0x1b1c1c, metalness: 0, roughness: .72 }), tan: new THREE.MeshStandardMaterial({ color: 0x4b4335, metalness: .1, roughness: .68 }), glove: new THREE.MeshStandardMaterial({ color: 0x1d1e1f, roughness: .88, normalMap: nm }), sleeve: new THREE.MeshStandardMaterial({ color: 0x2b3329, roughness: .95, normalMap: nm }), bright: new THREE.MeshStandardMaterial({ color: 0x9a9c9e, metalness: 1, roughness: .3 }) };
    for (const k in m) { m[k].envMap = env; m[k].envMapIntensity = .3; }
    const make = (parent, list) => { const by = {}; for (const [k, g, p = [0, 0, 0], r = [0, 0, 0]] of list) { let q = g.index ? g.toNonIndexed() : g; q.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(1, 1, 1))); (by[k] ||= []).push(q); } for (const k in by) parent.add(new THREE.Mesh(mergeGeometries(by[k]), m[k])); };
    const B = (w, h, d, r = .004) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.1, h / 2.1, d / 2.1)), C = (r, l, r2 = r, s = 20) => new THREE.CylinderGeometry(r, r2, l, s).rotateX(Math.PI / 2), cap = (r, l) => new THREE.CapsuleGeometry(r, l, 5, 12);
    const L = [ // -Z is forward, y=0 is the bore axis
      ['metal', B(.044, .05, .22, .008), [0, .008, -.02]], ['metal', B(.04, .045, .19, .008), [0, -.034, 0]], ['metal', B(.024, .012, .43), [0, .043, -.13]],
      ['tan', B(.052, .058, .24, .012), [0, .002, -.25]], ['metal', C(.0095, .3), [0, 0, -.46]], ['metal', C(.0155, .065), [0, 0, -.62]], ['metal', C(.012, .03, .017), [0, 0, -.575]], ['metal', B(.026, .03, .026), [0, .008, -.42]],
      ['poly', B(.034, .1, .046, .012), [0, -.095, .068], [.34, 0, 0]], ['poly', B(.03, .012, .07), [0, -.076, .012]], ['poly', B(.03, .034, .012), [0, -.066, -.022]], ['metal', B(.006, .026, .008), [0, -.06, .022], [.25, 0, 0]],
      ['metal', C(.0165, .13), [0, -.002, .15]], ['poly', B(.038, .066, .13, .012), [0, -.014, .205]], ['poly', B(.036, .13, .024, .01), [0, -.036, .275]], ['poly', B(.022, .02, .12, .008), [0, -.066, .21], [-.35, 0, 0]],
      ['metal', B(.036, .056, .062, .006), [0, -.066, -.052], [-.05, 0, 0]], ['metal', B(.003, .02, .07), [.0225, .008, -.03]], ['metal', B(.012, .012, .012), [-.027, -.02, -.01]], ['metal', C(.004, .01), [.024, -.04, .045], [0, Math.PI / 2, 0]],
      // sight housing
      ['metal', B(.034, .016, .075), [0, .055, -.02]], ['metal', B(.006, .046, .05), [-.021, .083, -.02]], ['metal', B(.006, .046, .05), [.021, .083, -.02]], ['metal', B(.048, .006, .05), [0, .107, -.02]], ['metal', B(.04, .012, .03), [0, .064, .012]],
      // front light under the guard
      ['metal', C(.013, .07), [.036, .004, -.34]], ['metal', C(.0165, .02), [.036, .004, -.38]]];
    const housing = () => [['metal', B(.034, .016, .075), [0, .055, -.02]], ['metal', B(.006, .046, .05), [-.021, .083, -.02]], ['metal', B(.006, .046, .05), [.021, .083, -.02]], ['metal', B(.048, .006, .05), [0, .107, -.02]], ['metal', B(.04, .012, .03), [0, .064, .012]]], grip = () => [['poly', B(.034, .1, .046, .012), [0, -.095, .068], [.34, 0, 0]], ['poly', B(.03, .012, .07), [0, -.076, .012]], ['poly', B(.03, .034, .012), [0, -.066, -.022]], ['metal', B(.006, .026, .008), [0, -.06, .022], [.25, 0, 0]]];
    for (let i = 0; i < 13; i++) L.push(['metal', B(.022, .005, .011, .001), [0, .05, -.335 + i * .021]]);
    for (let i = 0; i < 6; i++) for (const s of [-1, 1]) L.push(['poly', B(.004, .012, .024, .002), [s * .026, .002, -.345 + i * .036]]);
    for (let i = 0; i < 3; i++) L.push(['poly', C(.0162, .005), [0, 0, -.605 - i * .013]]);
    const S = [...housing(), ...grip(), ['poly', B(.046, .07, .24, .012), [0, -.008, -.03]], ['metal', B(.026, .012, .26), [0, .043, -.05]], ['poly', B(.05, .056, .13, .014), [0, -.004, -.2]], ['metal', C(.019, .16), [0, 0, -.35]], ['metal', C(.0215, .02), [0, 0, -.27]], ['metal', B(.034, .06, .058, .006), [0, -.066, -.052]], ['metal', B(.008, .012, .2), [.014, .012, .17]], ['metal', B(.008, .012, .2), [-.014, .012, .17]], ['poly', B(.034, .11, .02, .008), [0, -.02, .272]]];
    for (let i = 0; i < 6; i++) S.push(['metal', C(.0197, .004), [0, 0, -.3 - i * .022]]);
    const N = [...grip(), ['tan', B(.05, .06, .3, .014), [0, -.012, -.02]], ['tan', B(.048, .05, .26, .014), [0, -.012, -.28]], ['metal', C(.0135, .46), [0, .004, -.62]], ['metal', C(.0205, .08), [0, .004, -.87]], ['metal', B(.034, .05, .07, .006), [0, -.06, -.052]], ['tan', B(.04, .075, .2, .014), [0, -.02, .19]], ['poly', B(.038, .12, .024, .01), [0, -.034, .295]], ['tan', B(.034, .03, .11, .01), [0, .034, .2]],
      ['metal', C(.0175, .2), [0, .1, -.03]], ['metal', C(.027, .07, .019), [0, .1, -.16]], ['metal', C(.0225, .05), [0, .1, .085]], ['metal', C(.012, .06), [0, .125, -.03], [Math.PI / 2, 0, 0]], ['metal', B(.026, .045, .018), [0, .062, -.09]], ['metal', B(.026, .045, .018), [0, .062, .035]], ['bright', C(.006, .05), [.045, .012, .04], [0, Math.PI / 2, 0]], ['bright', new THREE.SphereGeometry(.011, 12, 10), [.075, .012, .04]]];
    const H = [['metal', B(.029, .034, .205, .005), [0, .008, -.05]], ['poly', B(.027, .026, .17, .005), [0, -.022, -.045]], ['metal', C(.0075, .02), [0, .008, -.155]], ['poly', B(.03, .098, .05, .012), [0, -.082, .052], [.3, 0, 0]], ['poly', B(.022, .008, .05), [0, -.066, -.008]], ['poly', B(.022, .034, .008), [0, -.052, -.034]], ['metal', B(.006, .022, .008), [0, -.044, .006], [.25, 0, 0]], ['metal', B(.005, .009, .006), [0, .0295, -.145]], ['metal', B(.006, .01, .007), [-.0075, .03, .045]], ['metal', B(.006, .01, .007), [.0075, .03, .045]]];
    for (let i = 0; i < 5; i++) H.push(['poly', B(.0305, .024, .004, .001), [0, .008, .018 + i * .008]]);
    this.models = {}; for (const [k, l] of [['carbine', L], ['smg', S], ['sniper', N], ['pistol', H]]) { const g = this.models[k] = new THREE.Group(); make(g, l); gun.add(g); }
    const bolt = this.bolt = new THREE.Group(); make(bolt, [['bright', B(.004, .017, .062, .001), [.0225, .009, -.032]], ['metal', B(.02, .007, .012, .002), [-.03, .02, -.055]]]); gun.add(bolt);
    const mg = this.magG = new THREE.Group(); make(mg, [['poly', B(.027, .06, .055, .005), [0, -.03, 0], [-.06, 0, 0]], ['poly', B(.027, .06, .055, .005), [0, -.08, -.006], [-.16, 0, 0]], ['poly', B(.027, .05, .055, .005), [0, -.125, -.016], [-.27, 0, 0]], ['poly', B(.031, .012, .061, .004), [0, -.152, -.023], [-.3, 0, 0]]]); mg.position.set(0, -.08, -.05); gun.add(mg);
    // hands
    const rh = [['glove', B(.05, .075, .07, .022), [.008, -.092, .082], [.34, 0, 0]], ['sleeve', cap(.036, .2), [.05, -.17, .24], [-1.05, 0, .28]], ['glove', cap(.03, .05), [.022, -.125, .135], [-1.0, 0, .3]], ['glove', cap(.0095, .045), [.027, -.052, .012], [1.5, 0, 0]], ['glove', cap(.0105, .04), [-.024, -.055, .06], [1.25, .2, 0]]];
    for (let i = 0; i < 3; i++) rh.push(['glove', cap(.0105, .028), [-.004, -.083 - i * .021, .042 + i * .008], [0, 0, Math.PI / 2]], ['glove', cap(.0095, .02), [-.023, -.084 - i * .021, .056 + i * .008], [Math.PI / 2 - .3, 0, 0]]);
    make(gun, rh);
    const lh = this.left = new THREE.Group(), ll = [['glove', B(.062, .034, .085, .016), [0, -.047, 0]], ['glove', cap(.029, .05), [-.012, -.068, .055], [-1.1, 0, -.15]], ['sleeve', cap(.036, .3), [-.07, -.225, .2], [-.72, 0, -.28]], ['glove', cap(.0105, .04), [-.034, -.018, .012], [.5, 0, 0]]];
    for (let i = 0; i < 4; i++) ll.push(['glove', cap(.0098, .032), [.034, -.022, -.034 + i * .021], [0, 0, .06]], ['glove', cap(.009, .014), [.029, .006, -.034 + i * .021], [0, 0, .55]]);
    make(lh, ll); lh.position.set(0, 0, -.255); gun.add(lh);
    // collimated reticle: the dot stays on the bore line whatever the eye position
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(.036, .036), this.gm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { k: { value: 1 } },
      vertexShader: `varying vec3 v,f; varying vec2 u; void main(){ vec4 q=modelViewMatrix*vec4(position,1.); v=q.xyz; f=(modelViewMatrix*vec4(0.,0.,-1.,0.)).xyz; u=uv; gl_Position=projectionMatrix*q; }`,
      fragmentShader: `varying vec3 v,f; varying vec2 u; uniform float k; void main(){ vec2 d=v.xy/-v.z-f.xy/-f.z; float l=length(d); float w=.0011; float a=smoothstep(.0021,.0010,l)*1.6+smoothstep(w,0.,abs(l-.018))*.8; float tk=step(.018,l)*step(l,.024)*smoothstep(.0012,.0004,min(abs(d.x),abs(d.y))); gl_FragColor=vec4(vec3(5.,.42,.2)*(a+tk*.7)*k+vec3(.012,.02,.03)*(.4+u.y),1.); }` }));
    glass.position.set(0, .084, -.03); gun.add(glass); this.glass = glass;
    this.fl = new THREE.Mesh(new THREE.PlaneGeometry(.3, .3), this.fm = new THREE.MeshBasicMaterial({ map: flash(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); this.fl.position.set(0, 0, -.68); gun.add(this.fl);
    this.fl2 = new THREE.Mesh(new THREE.PlaneGeometry(.34, .13).rotateY(Math.PI / 2), this.fm); this.fl2.position.set(0, 0, -.78); gun.add(this.fl2); this.fk = 0;
    this.light = new THREE.PointLight(0xffb469, 0, 13, 1.7); this.light.position.set(.1, -.04, -.75); camera.add(this.light);
    this.muzzle = new THREE.Object3D(); this.muzzle.position.set(0, 0, -.67); gun.add(this.muzzle); this.port = new THREE.Object3D(); this.port.position.set(.035, .012, -.03); gun.add(this.port);
    this.equip('carbine', 30, 120); root.traverse((o) => { o.layers.set(1); o.castShadow = false; o.receiveShadow = false; }); this.light.layers.set(0);
  }
  equip(id, mag, res) {
    const k = this.k = ARMS[id]; this.id = id; this.mag = mag; this.reserve = res; this.reload = 0; this.cool = Math.max(this.cool, .3); this.bloom = 0;
    for (const m in this.models) this.models[m].visible = m === id; this.glass.visible = id === 'carbine' || id === 'smg'; this.bolt.visible = id === 'carbine'; this.magG.visible = id !== 'pistol'; this.magG.scale.y = id === 'sniper' ? .45 : 1;
    this.fl.position.z = k.mu - .01; this.fl2.position.z = k.mu - .11; this.muzzle.position.z = k.mu; this.drop.kick(-1.6);
  }
  fire() { // purely the feel; ballistics live in main.js
    this.mag--; this.cool = this.k.rate; this.shots++; const a = lerp(1, .62, this.ads) * Math.min(2, this.k.rec);
    this.kz.kick(2.1 * a); this.kr.kick(2.5 * a); this.ky.kick(rand(-1.5, 1.5) * a); this.boltS.kick(4.2); this.fk = 1; this.fl.rotation.z = rand(6.28); this.fl.scale.setScalar(rand(.75, 1.25)); this.fl2.scale.setScalar(rand(.7, 1.2)); this.light.intensity = 8; this.bloom = Math.min(1, this.bloom + .17);
  }
  startReload(sfx) { if (this.reload > 0 || this.mag >= this.k.mag || this.reserve <= 0) return false; this.empty = this.mag === 0; this.rl = this.reload = this.empty ? 2.15 : 1.65; this.cue = 0; this.sfx = sfx; return true; }
  update(dt, s) {
    this.cool -= dt; this.bloom = damp(this.bloom, 0, 5.5, dt); this.ads = damp(this.ads, s.ads && !this.reload ? 1 : 0, 15, dt); this.sprint = damp(this.sprint, s.sprint && !this.reload ? 1 : 0, 9, dt); this.wall = damp(this.wall, s.wall, 12, dt);
    const A = this.ads, h = 1 - A * .88; this.bob += dt * s.speed * 1.75; const amp = Math.min(1, s.speed / 5) * (s.ground ? 1 : .15) * (1 + this.sprint * .9);
    const sx = this.sx.update(dt, clamp(-s.mx * .0016, -.05, .05)), sy = this.sy.update(dt, clamp(s.my * .0016, -.04, .04)), kz = this.kz.update(dt), kr = this.kr.update(dt), ky = this.ky.update(dt), dr = this.drop.update(dt, s.air);
    let rx = 0, rz = 0, py = 0, pz = 0, mg = 0, lx = 0, ly = 0, lz = 0;
    if (this.reload > 0) {
      const t = this.rl - this.reload, u = t / 1.65, cues = [[.16, () => this.sfx.click(1500, .5)], [.5, () => this.sfx.click(900, .35)], [.92, () => this.sfx.click(1250, .75)], [1.55, () => this.empty && (this.sfx.click(2300, .6), this.sfx.click(1500, .7, .09), this.boltS.kick(6))]];
      while (this.cue < cues.length && t > cues[this.cue][0]) cues[this.cue++][1]();
      const k = smooth(0, .16, u) * (1 - smooth(.78, 1, u)); rx = .3 * k; rz = -.42 * k; py = -.012 * k; pz = .02 * k;
      mg = smooth(.1, .26, u) - smooth(.42, .56, u); const g = smooth(.0, .1, u) - smooth(.62, .8, u); lx = -.012 * g; ly = (-.12 - mg * .2) * g; lz = .195 * g; if (t > .9 && t < 1) this.kr.v -= 6 * dt * 10;
      if (this.empty) { const b = smooth(1.35, 1.5, t) - smooth(1.65, 1.85, t); lx -= .04 * b; ly += .03 * b; lz += .16 * b; }
      this.reload -= dt; if (this.reload <= 0) { this.reload = 0; const n = Math.min(this.reserve, this.k.mag - this.mag); this.mag += n; this.reserve -= n; }
    }
    this.magG.position.set(-.03 * mg, -.08 - .26 * mg, this.k.mz + .02 * mg); this.magG.rotation.x = -.5 * mg; this.left.position.set(lx, this.k.ly + ly, this.k.lz + lz * (this.k.lz + .06) / -.195);
    const b = this.boltS.update(dt); this.bolt.position.z = this.mag === 0 && !this.reload ? .05 : clamp(b, 0, .055);
    const bx = Math.cos(this.bob * .5) * .011 * amp * h, by = -Math.abs(Math.sin(this.bob * .5)) * .013 * amp * h, idle = Math.sin(s.time * 1.5) * .0018 * h, S = this.sprint;
    this.gun.position.set(lerp(.125, 0, A) + bx + sx * .35 * h - .03 * S, lerp(-.165, -this.k.sy, A) + by + idle + sy * .3 * h + py - dr * .05 - S * .035 - this.wall * .05, lerp(-.4, this.k.az, A) + kz * .045 + pz + this.wall * .15);
    this.gun.rotation.set(kr * .028 * lerp(1, .35, A) + rx + sy * 1.2 * h - S * .32 + dr * .08 + this.wall * .5, ky * .012 * lerp(1, .3, A) + sx * 1.6 * h + S * .75 + .012 * h, rz + sx * 1.1 * h + bx * 1.4 + S * .22 + ky * .02 * h, 'YXZ');
    this.fk = Math.max(0, this.fk - dt * 22); this.fl.visible = this.fl2.visible = this.fk > 0; this.fm.color.setScalar(2.6 * this.fk); this.light.intensity *= Math.exp(-dt * 30);
  }
}

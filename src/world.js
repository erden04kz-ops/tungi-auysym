import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { addBox, CEIL } from './collision.js';
import { makeTextures, label, contact } from './textures.js';
import { rng, damp, smooth } from './util.js';

// Hall: x -24..24, z -16..16. West = entry, east = blast door. Moon shaft falls through the roof at x 1..5, z -3..3.
export const BREAKERS = [new THREE.Vector3(-10, 1.4, -15.7), new THREE.Vector3(2, 1.4, 15.7), new THREE.Vector3(16, 1.4, -15.7)];
export const AMMO = [new THREE.Vector3(-7.2, 0, -15.3), new THREE.Vector3(-1, 0, 15.3), new THREE.Vector3(18.8, 0, -15.3), new THREE.Vector3(22.9, 0, -5)];
import { TOUCH as LITE } from './touch.js';
export const DOOR = new THREE.Vector3(24, 1.6, 0);

export function volumetric(rTop, rBot, len, color, strength) { // additive light shaft, soft at the silhouette
  const g = new THREE.CylinderGeometry(rTop, rBot, len, 40, 1, true); g.translate(0, -len / 2, 0);
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { c: { value: new THREE.Color(color) }, k: { value: strength }, L: { value: len }, t: { value: 0 }, top: { value: .001 } },
    vertexShader: `varying float d; varying vec3 n, v, w; uniform float L; void main(){ d=-position.y/L; vec4 q=modelViewMatrix*vec4(position,1.); v=-q.xyz; n=normalMatrix*normal; w=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*q; }`,
    fragmentShader: `varying float d; varying vec3 n, v, w; uniform vec3 c; uniform float k,t,top;
      void main(){ float f=abs(dot(normalize(n),normalize(v))); float near=smoothstep(.1,1.6,length(v));
      float dust=.8+.2*sin(w.x*2.1+t*.3+sin(w.y*1.7-t*.4)*1.5)*sin(w.z*1.9-t*.23);
      gl_FragColor=vec4(c*k*pow(f,2.2)*(1.-d)*(1.-d*.35)*near*dust*smoothstep(0.,top,d),1.); }`
  });
  const mesh = new THREE.Mesh(g, m); mesh.renderOrder = 5; return mesh;
}

export function buildWorld(scene, renderer) {
  const T = makeTextures(), R = rng(9);
  const std = (t, o = {}) => new THREE.MeshStandardMaterial({ ...t, ...o });
  const mats = {
    wall: std(T.wall, { metalness: 0 }), steel: std(T.steel, { metalness: 1 }), red: std(T.red, { metalness: 1 }), blue: std(T.blue, { metalness: 1 }),
    ochre: std(T.ochre, { metalness: 1 }), wood: std(T.wood, { metalness: 0 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: .55, metalness: .6 }),
    hazard: new THREE.MeshStandardMaterial({ map: hazardTex(), roughness: .7, metalness: .1 }),
  };
  const parts = {};
  const put = (mat, g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    if (g.index) g = g.toNonIndexed();
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));
    (parts[mat] ||= []).push(g);
  };
  // Box whose UVs follow world size, so texel density is uniform everywhere.
  const box = (w, h, d, s = .25, ox = R(), oy = 0) => {
    const g = new THREE.BoxGeometry(w, h, d), u = g.attributes.uv, dim = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (let i = 0; i < 24; i++) { const [a, b] = dim[i >> 2]; u.setXY(i, u.getX(i) * a * s + ox, u.getY(i) * b * s + oy); }
    return g;
  };
  const solid = (mat, x, y, z, w, h, d, kind, s) => { put(mat, box(w, h, d, s), x, y, z); return addBox(x, y, z, w, h, d, kind); };
  const cyl = (mat, r, len, x, y, z, axis = 'y', seg = 14) => { const g = new THREE.CylinderGeometry(r, r, len, seg); const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * 2, u.getY(i) * len * .5); put(mat, g, x, y, z, axis === 'z' ? Math.PI / 2 : 0, 0, axis === 'x' ? Math.PI / 2 : 0); };

  // --- shell
  solid('wall', 0, 4, -16.5, 50, 8, 1); solid('wall', 0, 4, 16.5, 50, 8, 1); solid('wall', -24.5, 4, 0, 1, 8, 34);
  solid('wall', 24.5, 4, -9.75, 1, 8, 14.5); solid('wall', 24.5, 4, 9.75, 1, 8, 14.5); solid('wall', 24.5, 6.1, 0, 1, 3.8, 5);
  solid('wall', 28, 2.1, -3, 6, 4.2, 1); solid('wall', 28, 2.1, 3, 6, 4.2, 1); solid('wall', 28, 4.7, 0, 6, 1, 7); solid('wall', 31.5, 2, 0, 1, 5, 7);
  for (const [x, z, w, d] of [[-12, 0, 26, 34], [15, 0, 20, 34], [3, -10, 4, 14], [3, 10, 4, 14]]) put('wall', box(w, .4, d), x, CEIL + .2, z);
  for (let x = -20; x <= 20; x += 8) { put('steel', box(.34, .06, 33), x, 6.75, 0); put('steel', box(.34, .06, 33), x, 7.4, 0); put('steel', box(.07, .6, 33), x, 7.07, 0); }
  for (const x of [1, 5]) put('steel', box(.2, .5, 6.2), x, 7.4, 0);
  for (const z of [-3, 3]) put('steel', box(4.2, .5, .2), 3, 7.4, z);
  for (let i = 1; i < 4; i++) put('steel', box(.06, .08, 6), 1 + i, 7.62, 0);
  for (let x = -20; x <= 20; x += 8) for (const z of [-15.85, 15.85]) { if (Math.abs(x - 16) < 1) continue; put('wall', box(.7, 7.5, .35), x, 3.75, z); }
  // --- columns
  for (const x of [-16, -8, 0, 8, 16]) for (const z of [-6, 6]) {
    solid('wall', x, 3.75, z, .9, 7.5, .9, 'concrete'); put('hazard', hzBox(.94, 1.1, .94), x, .75, z);
    put('steel', box(1.3, .12, 1.3), x, 7.0, z);
  }
  // --- containers
  const contacts = [];
  const container = (x, y, z, alongX, color, text) => {
    const L = 6.06, W = 2.44, H = 2.59, w = alongX ? L : W, d = alongX ? W : L;
    addBox(x, y + H / 2, z, w, H, d, 'metal'); put(color, box(w - .12, H - .16, d - .12, .42, 0), x, y + H / 2, z);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      put('dark', box(.16, H, .16), x + sx * (w / 2 - .08), y + H / 2, z + sz * (d / 2 - .08));
      for (const yy of [.09, H - .09]) put('steel', box(.2, .18, .2), x + sx * (w / 2 - .09), y + yy, z + sz * (d / 2 - .09));
    }
    for (const yy of [.07, H - .07]) for (const s of [-1, 1]) { put('dark', box(w, .13, .1), x, y + yy, z + s * (d / 2 - .05)); put('dark', box(.1, .13, d), x + s * (w / 2 - .05), y + yy, z); }
    for (const s of [-1, 1]) { // locking bars on one end
      if (alongX) for (const q of [.3, .85]) cyl('steel', .025, H - .3, x + w / 2 + .01, y + H / 2, z + s * q); else for (const q of [.3, .85]) cyl('steel', .025, H - .3, x + s * q, y + H / 2, z + d / 2 + .01);
    }
    const m = new THREE.MeshStandardMaterial({ map: label(text), transparent: true, roughness: .8, polygonOffset: true, polygonOffsetFactor: -2 });
    for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(1.9, .48), m); p.position.set(x + (alongX ? 1.6 * s : s * (w / 2 + .004)), y + 1.95, z + (alongX ? s * (d / 2 + .004) : -1.6 * s)); p.rotation.y = alongX ? (s > 0 ? 0 : Math.PI) : s * Math.PI / 2; scene.add(p); }
    if (!y) contacts.push([x, z, w, d]);
  };
  container(-13, 0, -10.5, true, 'blue', 'ҚТЖ 4417'); container(-12, 0, 2.5, false, 'red', 'KZ 2026-08'); container(-4, 0, -3, true, 'ochre', 'ҚОЙМА 3');
  container(-4.4, 2.6, -3.1, true, 'blue', 'ҚТЖ 0932'); container(-3, 0, 11, true, 'red', 'KZ 1180-2'); container(6, 0, 10.5, false, 'blue', 'ҚТЖ 7710');
  container(5, 0, -10.5, false, 'ochre', 'ҚОЙМА 7'); container(12, 0, -10, true, 'red', 'KZ 3306-1'); container(13, 0, 2, false, 'blue', 'ҚТЖ 5528'); container(18.5, 0, 10, true, 'ochre', 'ҚОЙМА 9');
  // --- cover: crates, barriers, barrels
  const crate = (x, z, s, y = 0) => {
    solid('wood', x, y + s / 2, z, s, s, s, 'wood', .9); if (!y) contacts.push([x, z, s, s]);
    for (const a of [-1, 1]) for (const b of [-1, 1]) { put('wood', box(.1, s + .03, .1, .9), x + a * (s / 2 - .03), y + s / 2, z + b * (s / 2 - .03)); put('wood', box(s + .03, .1, .1, .9), x, y + s / 2 + a * (s / 2 - .04), z + b * (s / 2 - .02)); put('wood', box(.1, .1, s + .03, .9), x + b * (s / 2 - .02), y + s / 2 + a * (s / 2 - .04), z); }
  };
  crate(-17.4, -3, 1.2); crate(-17.2, -1.7, 1); crate(-17.4, -2.6, .7, 1.2); crate(.8, 4.4, 1.15); crate(9.2, -1.2, 1.1); crate(9.4, -2.4, .9); crate(19.4, -3.6, 1.2); crate(-9.2, 10.6, 1.2); crate(-9, 12, 1.2); crate(-9.1, 11.3, .8, 1.2); crate(12, 7.6, 1.1); crate(-20.6, 9, 1.2); crate(20.5, 5, 1.1);
  const barrier = (x, z, alongX) => {
    const L = 2.4, s = new THREE.Shape([[-.3, 0], [.3, 0], [.3, .12], [.13, .36], [.09, .92], [-.09, .92], [-.13, .36], [-.3, .12]].map((p) => new THREE.Vector2(...p)));
    const g = new THREE.ExtrudeGeometry(s, { depth: L, bevelEnabled: false }); g.translate(0, 0, -L / 2); const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * .4, u.getY(i) * .4);
    put('wall', g, x, 0, z, 0, alongX ? Math.PI / 2 : 0); const w = alongX ? L : .5, d = alongX ? .5 : L; addBox(x, .46, z, w, .92, d, 'concrete'); contacts.push([x, z, w, d]);
  };
  barrier(6.6, -4.2, false); barrier(-19, 4.6, true); barrier(18.4, 1.2, false); barrier(2.4, 7.8, true); barrier(10.6, -5.2, true); barrier(-10, -5.6, true);
  const barrel = (x, z, m) => { cyl(m, .3, .88, x, .45, z, 'y', 20); for (const y of [.03, .3, .6, .88]) cyl('dark', .312, .035, x, y, z, 'y', 20); addBox(x, .45, z, .54, .9, .54, 'metal'); contacts.push([x, z, .6, .6]); };
  barrel(-20.8, -10.5, 'red'); barrel(-20.2, -10.9, 'blue'); barrel(-21, -11.2, 'steel'); barrel(9.9, 14.8, 'red'); barrel(10.6, 14.9, 'steel'); barrel(21.8, -12, 'blue'); barrel(-.8, -8.4, 'red'); barrel(-15.2, 14.8, 'ochre');
  // --- services: pipes, tray, ducts
  for (const [z, y, r] of [[-15.6, 5.1, .16], [-15.62, 4.65, .1], [15.6, 5.4, .2], [15.65, 4.9, .08], [15.65, 4.7, .08]]) { cyl('steel', r, 48, 0, y, z, 'x'); for (let x = -22; x < 24; x += 5.5) cyl('dark', r + .035, .12, x, y, z, 'x'); }
  for (const x of [-22.6, 7.6]) cyl('steel', .12, 7.5, x, 3.75, 15.6);
  for (const z of [-10.6, 10.6]) { put('dark', box(46, .5, .7), 0, 6.35, z); for (let x = -21; x < 23; x += 4) put('steel', box(.06, .56, .76), x, 6.35, z); }
  put('dark', box(46, .05, .4), 0, 6.55, 3.6);
  for (let k = 0; k < 4; k++) cyl('dark', .028, 46, 0, 6.61, 3.47 + k * .085, 'x', 6);
  // hanging cables
  for (let k = 0; k < 9; k++) { const x = -20 + R() * 40, z = -13 + R() * 26, d = .6 + R() * 1.1, w = 1.5 + R() * 2.5; const c = new THREE.QuadraticBezierCurve3(new THREE.Vector3(x - w, 6.8, z), new THREE.Vector3(x, 6.8 - d * 2, z + .3), new THREE.Vector3(x + w, 6.8, z + R())); put('dark', new THREE.TubeGeometry(c, 18, .02, 5)); }
  // --- breaker cabinets and ammo lockers
  const stations = BREAKERS.map((p, i) => {
    put('dark', box(1.3, 1.9, .3), p.x, 1.35, p.z); addBox(p.x, 1.35, p.z, 1.3, 1.9, .3, 'metal'); put('steel', box(1.1, 1.6, .05), p.x, 1.35, p.z + (p.z < 0 ? .16 : -.16));
    const s = p.z < 0 ? 1 : -1, g = new THREE.Group(); g.position.set(p.x, 1.4, p.z + s * .2);
    const led = new THREE.Mesh(new THREE.BoxGeometry(.7, .05, .03), new THREE.MeshBasicMaterial({ color: 0xff2211 })); led.position.y = .62;
    const lever = new THREE.Group(); const arm = new THREE.Mesh(new THREE.BoxGeometry(.06, .42, .06), mats.dark), knob = new THREE.Mesh(new THREE.CylinderGeometry(.045, .045, .26, 12).rotateZ(Math.PI / 2), mats.red); arm.position.y = .2; knob.position.y = .42; lever.add(arm, knob); lever.position.z = s * .05; lever.rotation.x = s * .5;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(1, .25), new THREE.MeshStandardMaterial({ map: label('ҚАЛҚАН ' + (i + 1)), transparent: true, roughness: .8 })); sign.position.set(0, 1.12, -s * .06 + s * .02); if (s < 0) sign.rotation.y = Math.PI;
    g.add(led, lever, sign); scene.add(g); return { p, led, lever, s, on: false, a: .5 };
  });
  const lockers = AMMO.map((p) => {
    put('dark', box(.9, .5, .5), p.x, .25, p.z); put('steel', box(.94, .06, .54), p.x, .52, p.z); addBox(p.x, .28, p.z, .94, .56, .54, 'metal'); contacts.push([p.x, p.z, .94, .54]);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(.96, .03, .56), new THREE.MeshBasicMaterial({ color: 0x35ff9a })); strip.position.set(p.x, .4, p.z); scene.add(strip); return { p, strip, cd: 0 };
  });
  // --- blast door
  const door = new THREE.Group(); { const g = [box(.3, 4.2, 5, .3)]; for (let i = 0; i < 5; i++) g.push(box(.12, .12, 5).translate(-.2, -1.7 + i * .85, 0)); door.add(new THREE.Mesh(mergeGeometries(g), mats.steel)); const h = new THREE.Mesh(hzBox(.34, .4, 5), mats.hazard); h.position.y = -1.9; door.add(h); door.children.forEach((m) => { m.castShadow = m.receiveShadow = true; }); }
  door.position.set(24.3, 2.1, 0); scene.add(door); const doorBox = addBox(24.3, 2.1, 0, .3, 4.2, 5, 'metal');
  const exitGlow = new THREE.Mesh(new THREE.PlaneGeometry(5, 4.2), new THREE.MeshBasicMaterial({ color: 0x000000 })); exitGlow.position.set(30.9, 2.1, 0); exitGlow.rotation.y = -Math.PI / 2; scene.add(exitGlow);
  for (const s of [-1, 1]) put('hazard', hzBox(.12, 4.2, .35), 23.96, 2.1, s * 2.68);
  put('hazard', hzBox(.12, .35, 5.7), 23.96, 4.37, 0);

  for (const k in parts) { const m = new THREE.Mesh(mergeGeometries(parts[k]), mats[k]); m.castShadow = m.receiveShadow = true; scene.add(m); }

  // --- wet floor with a real planar reflection
  const rt = new THREE.WebGLRenderTarget(LITE ? 448 : 768, LITE ? 224 : 432, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const mu = { tMirror: { value: rt.texture }, mMirror: { value: new THREE.Matrix4() }, tPuddle: { value: T.puddle }, uT: { value: 0 } };
  const fm = std(T.floor, { metalness: 0 });
  fm.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, mu);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec4 vMir; uniform mat4 mMirror;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvWP=(modelMatrix*vec4(transformed,1.)).xyz; vMir=mMirror*vec4(vWP,1.);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vWP; varying vec4 vMir; uniform sampler2D tMirror,tPuddle; uniform float uT; float wet;
      vec2 ring(vec2 p,float seed){ vec2 c=floor(p); vec2 h=fract(sin(vec2(dot(c,vec2(127.1,311.7)),dot(c,vec2(269.5,183.3)))+seed)*43758.5); vec2 d=fract(p)-.3-.4*h; float t=fract(uT*1.3+h.x*7.+h.y*3.); float l=length(d); return d/max(l,.001)*sin((l-t*.45)*70.)*smoothstep(.07,.0,abs(l-t*.45))*(1.-t); }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      { float n=texture2D(tPuddle,vWP.xz*.055).r*.8+texture2D(tPuddle,vWP.xz*.21).r*.2; float rain=1.-smoothstep(1.2,4.6,length((vWP.xz-vec2(3.,0.))*vec2(1.,.8)));
        wet=smoothstep(.53,.60,n+rain*.22); float damp_=smoothstep(.40,.56,n+rain*.3); diffuseColor.rgb*=mix(1.,.42,max(damp_*.75,wet)); roughnessFactor=mix(mix(roughnessFactor,.42,damp_*.7),.06,wet); }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec3 flatN=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz); normal=normalize(mix(normal,flatN,wet*.96)); float inR=step(1.,vWP.x)*step(vWP.x,5.)*step(abs(vWP.z),3.);
        if(inR>0.){ vec2 r=ring(vWP.xz*2.6,1.)+ring(vWP.xz*3.7+4.,5.); normal=normalize(normal+(viewMatrix*vec4(r.x,0.,r.y,0.)).xyz*.16*wet); } }`)
      .replace('#include <opaque_fragment>', `{ vec3 fl=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz); vec2 o=(normal-fl).xy; float F=.03+.97*pow(1.-saturate(dot(normal,normalize(vViewPosition))),5.);
        float gloss=1.-roughnessFactor; vec3 m=texture2D(tMirror,vMir.xy/vMir.w+o*.09,roughnessFactor*5.5).rgb; outgoingLight+=min(m,vec3(12.))*F*gloss*gloss*mix(.7,1.,wet); }
      #include <opaque_fragment>`);
  };
  const fg = new THREE.PlaneGeometry(56, 34); fg.rotateX(-Math.PI / 2); { const u = fg.attributes.uv; for (let i = 0; i < 4; i++) u.setXY(i, u.getX(i) * 14, u.getY(i) * 8.5); }
  const floor = new THREE.Mesh(fg, fm); floor.position.x = 3; floor.receiveShadow = true; scene.add(floor);
  const ct = contact(), cm = new THREE.MeshBasicMaterial({ map: ct, transparent: true, depthWrite: false, opacity: .8, polygonOffset: true, polygonOffsetFactor: -1 });
  for (const x of [-16, -8, 0, 8, 16]) for (const z of [-6, 6]) contacts.push([x, z, .9, .9]);
  { const gs = contacts.map(([x, z, w, d]) => new THREE.PlaneGeometry(w * 1.12 + .7, d * 1.12 + .7).rotateX(-Math.PI / 2).translate(x, .006, z)); const m = new THREE.Mesh(mergeGeometries(gs), cm); m.renderOrder = 1; scene.add(m); }

  // --- light
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; scene.environmentIntensity = .07;
  scene.fog = new THREE.FogExp2(0x070a0f, .026); scene.background = new THREE.Color(0x05070a);
  const hemi = new THREE.HemisphereLight(0x6f8fc0, 0x2a2420, .34); scene.add(hemi);
  const spot = (color, x, y, z, tx, tz, ang, pen, shadow, dist = 30) => {
    const l = new THREE.SpotLight(color, 0, dist, ang, pen, 1.7); l.position.set(x, y, z); l.target.position.set(tx, 0, tz); scene.add(l, l.target);
    if (shadow) { l.castShadow = true; l.shadow.mapSize.set(LITE ? 512 : 1024, LITE ? 512 : 1024); l.shadow.bias = -.0006; l.shadow.normalBias = .03; l.shadow.camera.near = .3; l.shadow.radius = 2.5; l.shadow.needsUpdate = true; } return l;
  };
  const moon = spot(0xb4c8ee, 1.2, 19, -3.4, 3.4, .6, .3, .35, true, 40); moon.intensity = 1500;
  const shaft = volumetric(1.9, 3.1, 8.4, 0x9db4dc, .13); shaft.position.set(2.8, 7.9, -.3); shaft.material.uniforms.top.value = .3; shaft.rotation.set(-.05, .78, .04); scene.add(shaft);
  const zones = [[-16, -9], [-1, 8], [15, -7]].map(([x, z], i) => {
    const fixtures = [[x - 4, z], [x + 4, z], [x - 3, -z], [x + 5, -z]].map(([a, b]) => {
      const g = new THREE.Group(); const shade = new THREE.Mesh(new THREE.CylinderGeometry(.12, .42, .34, 24, 1, true), new THREE.MeshStandardMaterial({ color: 0x1c2022, metalness: .7, roughness: .5, side: THREE.DoubleSide }));
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(.15, 16, 12), new THREE.MeshBasicMaterial({ color: 0x080604 })); bulb.position.y = -.08; const rod = new THREE.Mesh(new THREE.CylinderGeometry(.015, .015, 1), mats.dark); rod.position.y = .6;
      const v = volumetric(.3, 2.6, 5, 0xffa860, 0); v.position.y = -.15; g.add(shade, bulb, rod, v); g.position.set(a, 6.2, b); scene.add(g); return { bulb, v, on: 0, at: 0 };
    });
    const ls = [spot(0xffa65a, x, 6.4, z, x, z * .8, 1.22, .9, !LITE, 24), spot(0xffa65a, x + 1, 6.4, -z, x + 1, -z * .8, 1.22, .9, false, 24)];
    return { fixtures, ls, on: false, t: 0, k: 0 };
  });
  const beacon = new THREE.PointLight(0xff2a12, 0, 14, 1.8); scene.add(beacon);
  const exitLight = spot(0xe6f0ff, 30.5, 2.6, 0, 17, 0, .75, .7, false, 26);
  const exitShaft = volumetric(2.2, 4.6, 11, 0xdfeaff, 0); exitShaft.position.set(25.5, 2, 0); exitShaft.rotation.z = -Math.PI / 2 + .02; scene.add(exitShaft);

  // --- rain inside the shaft
  const N = 260, rg = new THREE.BufferGeometry(), rp = new Float32Array(N * 6), rs = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) { const x = 1.1 + R() * 3.8, z = -2.9 + R() * 5.8, s = R(); rp.set([x, 0, z, x, 1, z], i * 6); rs[i * 2] = rs[i * 2 + 1] = s; }
  rg.setAttribute('position', new THREE.BufferAttribute(rp, 3)); rg.setAttribute('s', new THREE.BufferAttribute(rs, 1));
  const rainM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: { value: 0 } },
    vertexShader: `attribute float s; uniform float t; varying float a; void main(){ float y=8.-mod(t*(8.+s*3.)+s*91.,8.); vec3 p=vec3(position.x,y+position.y*.32,position.z); vec4 q=modelViewMatrix*vec4(p,1.); a=(.10+.12*s)*(1.-position.y)*smoothstep(26.,4.,-q.z); gl_Position=projectionMatrix*q; }`,
    fragmentShader: `varying float a; void main(){ gl_FragColor=vec4(vec3(.62,.75,1.)*a,1.); }` });
  const rain = new THREE.LineSegments(rg, rainM); rain.frustumCulled = false; scene.add(rain);

  // --- mirror pass
  const vc = new THREE.PerspectiveCamera(), q = new THREE.Vector3(), look = new THREE.Vector3(), rot = new THREE.Matrix4(), bias = new THREE.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1);
  const world = {
    zones, stations, lockers, hemi, door, doorBox, doorOpen: 0, mats, beaconOn: false, T,
    power(i, instant) { const z = zones[i]; z.on = true; z.t = instant ? 9 : 0; stations[i].on = true; },
    renderMirror(cam) {
      cam.updateMatrixWorld(); rot.extractRotation(cam.matrixWorld); q.setFromMatrixPosition(cam.matrixWorld); look.set(0, 0, -1).applyMatrix4(rot).add(q); look.y *= -1; q.y *= -1;
      vc.position.copy(q); vc.up.set(0, 1, 0).applyMatrix4(rot); vc.up.y *= -1; vc.lookAt(look); vc.updateMatrixWorld(); vc.projectionMatrix.copy(cam.projectionMatrix); vc.projectionMatrixInverse.copy(cam.projectionMatrixInverse);
      mu.mMirror.value.copy(bias).multiply(vc.projectionMatrix).multiply(vc.matrixWorldInverse);
      floor.visible = false; const o = renderer.getRenderTarget(); renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, vc); renderer.setRenderTarget(o); floor.visible = true;
    },
    update(dt, time, target) {
      mu.uT.value = rainM.uniforms.t.value = shaft.material.uniforms.t.value = time;
      zones.forEach((z) => {
        let sum = 0; z.t += z.on ? dt : 0;
        z.fixtures.forEach((f, i) => { // lamps strike one after another with a sodium-style flicker
          const a = z.t - i * .45; let v = !z.on || a < 0 ? 0 : a < .7 ? (Math.sin(a * 60 + i) > .1 ? .55 : .05) : 1; if (z.on && i === 2 && a > 2) v *= Math.sin(time * 2.3 + i) > .97 ? .35 : 1;
          f.on = v; sum += v; f.bulb.material.color.setRGB(.03 + 9 * v, .02 + 5.2 * v, .01 + 2.2 * v); f.v.material.uniforms.k.value = v * .085; f.v.material.uniforms.t.value = time;
        });
        z.ls[0].intensity = 75 * (z.fixtures[0].on + z.fixtures[1].on) / 2; z.ls[1].intensity = 75 * (z.fixtures[2].on + z.fixtures[3].on) / 2; z.ls[0].castShadow && (z.ls[0].shadow.autoUpdate = sum > 0);

      });
      stations.forEach((s, i) => { s.a = damp(s.a, s.on ? -2.4 : .5, 9, dt); s.lever.rotation.x = s.s * s.a; const p = i === target ? .6 + .4 * Math.sin(time * 5) : .25; s.on ? s.led.material.color.setRGB(.1, 2.4, .9) : s.led.material.color.setRGB(4 * p, .3 * p, .12 * p); });
      lockers.forEach((l) => { l.cd = Math.max(0, l.cd - dt); l.cd > 0 ? l.strip.material.color.setRGB(.05, .08, .07) : l.strip.material.color.setRGB(.15, 1.5, .8); });
      if (target >= 0 && target < 3) { const b = BREAKERS[target]; beacon.position.set(b.x, 2.6, b.z + stations[target].s * .8); beacon.intensity = 5 + 3 * Math.sin(time * 5); }
      else { beacon.position.set(23, 5, 0); beacon.intensity = target === 3 ? 26 * Math.max(0, Math.sin(time * 4)) : 0; }
      const o = world.doorOpen; door.position.y = 2.1 + o * 4.1; doorBox.y0 = o * 4.1; doorBox.y1 = doorBox.y0 + 4.2;
      const e = smooth(0, .25, o); exitGlow.material.color.setRGB(1.7 * e, 1.95 * e, 2.3 * e); exitLight.intensity = 85 * o; exitShaft.material.uniforms.k.value = .1 * o; exitShaft.material.uniforms.t.value = time;
    },
  };
  return world;
}
function hazardTex() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.fillStyle = '#17150f'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#9a7418';
  for (let i = -1; i < 3; i++) { g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64 + 32, 0); g.lineTo(i * 64 + 160, 128); g.lineTo(i * 64 + 128, 128); g.fill(); }
  for (let i = -3; i < 0; i++) { g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64 + 32, 0); g.lineTo(i * 64 + 160, 128); g.lineTo(i * 64 + 128, 128); g.fill(); }
  for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(30,27,22,${Math.random() * .7})`; g.fillRect(Math.random() * 128, Math.random() * 128, Math.random() * 6, Math.random() * 4); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function hzBox(w, h, d) { const g = new THREE.BoxGeometry(w, h, d), u = g.attributes.uv, dim = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]; for (let i = 0; i < 24; i++) { const [a, b] = dim[i >> 2]; u.setXY(i, u.getX(i) * a * 1.6, u.getY(i) * b * 1.6); } return g; }

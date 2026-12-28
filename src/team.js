// Team mode: 3v3 rounds, a charge to plant or defuse, money and weapons. One device (the host) owns the rules and the bots;
// everybody else sends their own position, shots and hits. Without a network the only player is the host.
import * as THREE from 'three';
import { clamp, damp, rand } from './util.js';
import { moveBody, rayWorld, visible } from './collision.js';
import { ARMS, ARM } from './weapon.js';
import { Mate } from './mate.js';
import { bake, path, snap, clear, walkable } from './nav.js';
import { label } from './textures.js';
import { num, r2 } from './net.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), o = V(), d = V(), a = V(), b = V(), c = V();
export const SITES = [{ n: 'A', p: V(16, 0, -13.1) }, { n: 'B', p: V(11.4, 0, 11.4) }], SR = 2.7;
const SPAWN = [[[-22.4, -1.4], [-22.4, 1], [-21, 2.8]], [[22.3, -2], [22.6, 0], [22.3, 2.4]]];
export const RULES = { buy: 10, live: 95, fuse: 35, plant: 3, defuse: 5, over: 5, end: 12, wins: 5, half: 4 };
const NAMES = ['Арман', 'Дана', 'Ержан', 'Тимур', 'Сәуле', 'Нұрлан'], TEAM = ['Көк', 'Сары'], COL = ['#8cc8ff', '#ffc861'], ARMOR = 650, SHOP = [['smg', 1250], ['carbine', 2700], ['sniper', 4500], ['armor', ARMOR]];
// react: seconds before a bot answers, e0/e1: first and settled aim error in radians, turn: how fast it swings, head: chance to go for the head
const SKILL = { easy: { react: .85, e0: .16, e1: .052, turn: 5, head: 0 }, normal: { react: .5, e0: .11, e1: .032, turn: 8, head: .12 }, hard: { react: .28, e0: .07, e1: .019, turn: 12, head: .3 } };
const wrap = (v) => Math.atan2(Math.sin(v), Math.cos(v)), pick = (l) => l[Math.random() * l.length | 0];
const slot = (i) => ({ i, team: i < 3 ? 0 : 1, pid: 0, hp: 100, ar: 0, money: 800, prim: 0, w: 0, k: 0, d: 0, p: V(), yaw: 0, pitch: 0, cr: 0, sh: 0, lb: -1, ah: 0, ab: 0, u: 0, v: V(), b: null });
export class Team {
  constructor(ctx) {
    this.c = ctx; this.on = false; this.S = null; this.bodies = null; this.dead = false; this.el = ctx.$('#team'); this.el.innerHTML = `<div id="tscore"><b></b><i></i><b></b></div><div id="tfeed"></div><div id="tbig"><b></b><span></span></div><div id="tbar"><span></span><div><i></i></div></div><div id="tinfo"></div><table id="tboard"></table>` + '<div class="ttag"></div>'.repeat(5) + '<div class="tsite">A</div><div class="tsite">B</div>';
    this.q = (s) => this.el.querySelector(s); this.tags = [...this.el.querySelectorAll('.ttag')]; this.marks = [...this.el.querySelectorAll('.tsite')];
    this.shop = ctx.$('#tshop'); this.shop.innerHTML = '<p></p>' + SHOP.map(([id, m], i) => `<button data-i="${i}"><kbd>${i + 1}</kbd><span>${ARMS[id]?.name || 'Сауыт'}</span><b>${m}</b></button>`).join(''); this.shop.addEventListener('pointerdown', (e) => { const q = e.target.closest('[data-i]'); if (q) { e.preventDefault(); this.buy(+q.dataset.i); } });
  }
  // ---- setup
  build() {
    const { scene, world } = this.c; bake(); this.bodies = Array.from({ length: 6 }, (_, i) => new Mate(scene, world.T, i < 3 ? { vest: 0x1c4c86, helm: 0x2a6db8 } : { vest: 0x8a5a0c, helm: 0xb98a1c }));
    const g = this.props = new THREE.Group(); scene.add(g); SITES.forEach(({ n, p }) => { const m = (map, s, geo) => { const q = new THREE.Mesh(geo || new THREE.PlaneGeometry(s, s), new THREE.MeshStandardMaterial({ map, color: map ? 0xffffff : 0xb03018, transparent: true, roughness: .8, polygonOffset: true, polygonOffsetFactor: -3 })); q.rotation.x = -Math.PI / 2; q.rotation.z = -Math.PI / 2; q.position.set(p.x, .012, p.z); q.renderOrder = 2; g.add(q); }; m(label(n, '#c23a20', 256, 256, 210), 2.2); m(null, 0, new THREE.RingGeometry(SR - .1, SR, 48)); });
    const h = this.charge = new THREE.Group(), box = (w, y, e, x, yy, z, m) => { const q = new THREE.Mesh(new THREE.BoxGeometry(w, y, e), m); q.position.set(x, yy, z); q.castShadow = true; h.add(q); }, dk = new THREE.MeshStandardMaterial({ color: 0x1b1d1c, roughness: .6 }), tn = new THREE.MeshStandardMaterial({ color: 0x6b5a34, roughness: .7 });
    box(.36, .12, .24, 0, .06, 0, dk); for (const x of [-.11, 0, .11]) box(.09, .1, .2, x, .16, 0, tn); this.led = new THREE.MeshBasicMaterial({ color: 0x300000 }); box(.05, .03, .05, .13, .23, .06, this.led); this.glow = new THREE.PointLight(0xff2a14, 0, 7, 1.8); this.glow.position.y = .5; h.add(this.glow); scene.add(h);
  }
  start(pref) {
    if (!this.bodies) this.build(); const { world, G, renderer, scene } = this.c; this.on = true; this.pref = pref; this.props.visible = true; for (let i = 0; i < 3; i++) world.power(i, true); world.hemi.intensity = 1.15; scene.environmentIntensity = .2; scene.fog.density = .012; world.lockers.forEach((l) => { l.cd = 1e9; }); renderer.toneMappingExposure = 1.7;
    this.hits = []; this.buys = []; this.hn = 0; this.bn = 0; this.rn = -1; this.mn = -1; this.my = -1; this.next = 0; this.ev = -1; this.hold = 1; this.ammo = {}; this.seen = new Map(); this.term = 0; this.hostId = null; this.dead = false; this.S = null; this.views = []; this.beepT = 0; this.kid = 0; this.q('#tfeed').textContent = ''; this.c.P.torch = false; G.down = false; this.el.classList.add('on'); document.documentElement.classList.add('team');
    this.wait = this.c.net.tr ? .5 : 0; if (!this.wait) this.host();
  }
  stop() { const { world, renderer, scene, gun } = this.c; this.on = false; this.S = null; this.c.net.tr?.presence({ tm: null }); this.el.classList.remove('on'); this.shop.classList.remove('on'); document.documentElement.classList.remove('team'); this.bodies.forEach((m) => m.set(false)); this.props.visible = this.charge.visible = false; world.hemi.intensity = .34; scene.environmentIntensity = .07; scene.fog.density = .026; renderer.toneMappingExposure = 1.55; gun.equip('carbine', 30, 120); this.c.G.down = false; }
  get me() { return this.c.net.tr?.peers().find((p) => p.sameTab)?.peer || 'me'; }
  get mine() { return this.S?.sl[this.my]; }
  get isHost() { return this.term > 0; }
  get others() { return this.c.net.tr ? this.c.net.tr.peers().filter((p) => !p.sameTab && p.presence?.tm && typeof p.presence.tm === 'object') : []; }
  get humans() { return this.S ? this.S.sl.filter((s) => s.pid).length : 1; }
  side(t) { return this.S.rn > RULES.half ? 1 - t : t; } // 0 attacks, 1 defends
  host() { this.term = Math.max(1, (this.lastTerm || 0) + 1); this.hostId = null; if (!this.S) this.fresh(); else { this.S.sl.forEach((s) => { s.b = null; s.v.set(0, 0, 0); }); } }
  fresh() { this.S = { mn: (this.S?.mn || 0) + 1, ph: 0, t: 0, rn: 0, sc: [0, 0], win: -1, why: 0, ch: { s: 0, c: 0, p: V(), site: 0, k: 0, u: -1 }, ev: [], en: this.S?.en || 0, sl: Array.from({ length: 6 }, (_, i) => Object.assign(slot(i), this.S ? { pid: this.S.sl[i].pid, ah: this.S.sl[i].ah, ab: this.S.sl[i].ab } : {})) }; this.round(); }
  round() {
    const S = this.S; S.rn++; S.ph = 0; S.t = S.rn === 1 ? 12 : RULES.buy; S.win = -1; if (S.rn === RULES.half + 1) S.sl.forEach((s) => { s.money = 800; s.prim = s.ar = 0; s.hp = 0; });
    S.sl.forEach((s) => { if (s.hp <= 0) { s.prim = 0; s.ar = 0; } s.hp = 100; s.w = s.prim; s.lb = -1; s.u = 0; s.cr = 0; const q = this.side(s.team), [x, z] = SPAWN[q][s.i % 3]; s.p.set(x, 0, z); s.v.set(0, 0, 0); s.yaw = q ? Math.PI / 2 : -Math.PI / 2; s.pitch = 0; s.b = null; }); this.shopped = false;
    const at = S.sl.filter((s) => this.side(s.team) === 0); S.ch = { s: 0, c: pick(at).i, p: V(), site: 0, k: 0, u: -1 }; this.plan = Math.random() * 2 | 0; this.alert = [null, null]; const sp = [0, 1, this.plan]; at.length && S.sl.filter((s) => this.side(s.team) === 1).forEach((s, i) => { s.post = sp[i]; });
  }
  botBuy(s) { if (!s.prim) { if (s.money >= 5200 && Math.random() < .22) this.sell(s, 2); else if (s.money >= 2700) this.sell(s, 1); else if (s.money >= 1250 && (s.money > 1900 || Math.random() < .5)) this.sell(s, 0); } if (!s.ar && s.money >= ARMOR && Math.random() < .8) this.sell(s, 3); }
  sell(s, i) { const it = SHOP[i]; if (!it || s.money < it[1]) return; if (it[0] === 'armor') { if (s.ar >= 100) return; s.ar = 100; } else { const w = ARM.indexOf(it[0]); if (s.prim === w) return; s.prim = s.w = w; } s.money -= it[1]; }
  // ---- rules, host only
  event(k, v, w, h = 0) { const S = this.S; S.ev.push([++S.en, k, v, w, h]); if (S.ev.length > 6) S.ev.shift(); }
  damage(v, by, n, w, head) {
    const S = this.S; if (v.hp <= 0 || S.ph !== 1 && S.ph !== 2) return; if (v.ar > 0) { const e = Math.min(v.ar, n * .5); v.ar -= e; n *= .68; } v.hp = Math.max(0, v.hp - n); v.lb = by ? by.i : -1; if (v.b && by && v.b.tg < 0) { v.b.lost = by.p.clone(); v.b.lostT = 2.5; }
    if (v.hp > 0) return; v.d++; if (by && by !== v) { by.k++; by.money = Math.min(12000, by.money + 300); } this.event(by ? by.i : -1, v.i, w, head ? 1 : 0); if (this.alert) this.alert[v.team] = { p: v.p.clone(), t: 7 };
    if (S.ch.s === 0 && S.ch.c === v.i) { S.ch.s = 1; S.ch.p.copy(v.p).setY(0); S.ch.c = -1; }
  }
  finish(t, why) { const S = this.S; if (S.ph !== 1) return; S.ph = 2; S.t = RULES.over; S.win = t; S.why = why; S.sc[t]++; S.sl.forEach((s) => { s.money = Math.min(12000, s.money + (s.team === t ? 3000 : 1900)); }); }
  rules(dt) {
    const S = this.S, C = S.ch, live = [0, 1].map((t) => S.sl.filter((s) => s.team === t && s.hp > 0)), atk = this.side(0) === 0 ? 0 : 1, def = 1 - atk; S.t -= dt; for (const q of this.alert || []) if (q) q.t -= dt;
    if (S.ph === 0 && !this.shopped && S.t < 5) { this.shopped = true; S.sl.forEach((s) => { if (!s.pid) this.botBuy(s); }); }
    if (S.ph === 0 && S.t <= 0) { S.ph = 1; S.t = RULES.live; }
    if (S.ph === 2 && S.t <= 0) { if (Math.max(...S.sc) >= RULES.wins) { S.ph = 3; S.t = RULES.end; S.win = S.sc[0] > S.sc[1] ? 0 : 1; } else this.round(); return; }
    if (S.ph === 3) { if (S.t <= 0) this.fresh(); return; }
    if (S.ph === 0) return;
    if (C.s === 0) { const q = S.sl[C.c]; if (q) C.p.copy(q.p); }
    if (C.s === 1) for (const s of live[atk]) if (s.p.distanceTo(C.p) < 1.1) { C.s = 0; C.c = s.i; break; }
    let who = null, need = 1; if (S.ph === 1) { if (C.s === 0) { const s = S.sl[C.c]; if (s && s.u && s.hp > 0 && this.siteAt(s.p) >= 0) { who = s; need = RULES.plant; } } else if (C.s === 2) { who = live[def].find((s) => s.u && s.i === C.u && s.p.distanceTo(C.p) < 1.9) || live[def].find((s) => s.u && s.p.distanceTo(C.p) < 1.9); need = RULES.defuse; } }
    if (!who || who.i !== C.u) C.k = 0; C.u = who ? who.i : -1; if (who) C.k += dt / need;
    if (who && C.k >= 1) { C.k = 0; C.u = -1; if (C.s === 0) { C.s = 2; C.site = this.siteAt(who.p); C.p.copy(who.p).setY(0); C.c = -1; S.t = RULES.fuse; who.money += 300; this.event(who.i, -1, 90); } else { C.s = 3; this.event(who.i, -1, 91); this.finish(def, 3); } }
    if (S.ph !== 1) return;
    if (C.s === 2) { if (S.t <= 0) { C.s = 4; this.finish(atk, 4); for (const s of S.sl) { const L = s.p.distanceTo(C.p); if (L < 13) this.damage(s, null, 190 * (1 - L / 13), 92, 0); } } else if (!live[def].length) this.finish(atk, 1); }
    else if (!live[atk].length) this.finish(def, 1); else if (!live[def].length) this.finish(atk, 1); else if (S.t <= 0) this.finish(def, 2);
  }
  siteAt(p) { return SITES.findIndex((s) => Math.hypot(p.x - s.p.x, p.z - s.p.z) < SR); }
  seat(dt) { // give every connected person a slot, hand empty ones back to bots
    const S = this.S, live = new Map([[this.me, { me: true, pref: this.pref }]]); for (const p of this.others) { const s = p.presence.tm.s; if (!s) continue; const q = this.seen.get(p.peer) || { t: 0 }; q.t = s.t === q.s ? q.t + dt : 0; q.s = s.t; this.seen.set(p.peer, q); if (q.t < 5) live.set(p.peer, { s, pref: p.presence.tm.pref === 1 ? 1 : 0 }); }
    for (const s of S.sl) if (s.pid && !live.has(s.pid)) { s.pid = 0; s.b = null; s.u = 0; }
    for (const [id, q] of live) if (!S.sl.some((s) => s.pid === id)) { const f = [q.pref, 1 - q.pref].map((t) => S.sl.filter((s) => s.team === t && !s.pid)).find((l) => l.length); if (f) { const s = f.find((x) => x.hp > 0) || f[0]; s.pid = id; s.u = 0; s.ah = s.ab = 0; s.b = null; } }
    for (const s of S.sl) if (s.pid) this.input(s, live.get(s.pid).me ? this.pack() : live.get(s.pid).s);
  }
  input(s, m) {
    const S = this.S; if (!Array.isArray(m.p) || num(m.si, -1, 9) !== s.i) return; const fin = (l, n) => Array.isArray(l) && l.length === n && l.every((x) => Number.isFinite(x));
    if (m.rn === S.rn && m.mn === S.mn && s.hp > 0 && fin(m.p, 5)) { s.p.set(clamp(m.p[0], -24, 24), clamp(m.p[1], 0, 7), clamp(m.p[2], -16, 16)); s.yaw = m.p[3]; s.pitch = clamp(m.p[4], -1.5, 1.5); s.cr = m.cr ? 1 : 0; s.w = m.w && s.prim ? s.prim : 0; s.u = m.u ? 1 : 0; const n = num(m.sh, 0, 1e9) | 0; if (n !== s.sh) this.noise(s); s.sh = n; }
    for (const h of (Array.isArray(m.hi) ? m.hi : []).slice(0, 24)) { if (!fin(h, 4) || h[0] <= s.ah) continue; s.ah = h[0]; const v = S.sl[h[1]], k = ARMS[ARM[h[2]]]; if (v && k && v.team !== s.team && s.hp > 0 && (h[2] === 0 || h[2] === s.prim)) this.damage(v, s, k.dmg * (h[3] ? k.head : 1), h[2], h[3]); }
    for (const q of (Array.isArray(m.by) ? m.by : []).slice(0, 8)) { if (!fin(q, 2) || q[0] <= s.ab) continue; s.ab = q[0]; if (S.ph === 0 && s.hp > 0) this.sell(s, q[1] | 0); }
  }
  noise(s) { for (const q of this.S.sl) if (q.b && q.team !== s.team && q.hp > 0 && q.b.tg < 0 && q.b.lostT <= 0 && q.p.distanceTo(s.p) < 17) { q.b.lost = s.p.clone(); q.b.lostT = 1.6; } }
  // ---- bots, host only
  eye(s, out) { return out.set(s.p.x, s.p.y + (s.cr ? 1.05 : 1.72), s.p.z); }
  sees(s, v) { this.eye(s, o); this.eye(v, a); if (visible(o, a)) return true; a.y -= .5; return visible(o, a); }
  bot(s, dt) {
    const S = this.S, C = S.ch, L = SKILL[this.c.level()] || SKILL.normal, k = ARMS[ARM[s.w]], B = s.b ||= { tg: -1, look: rand(.15), react: 0, ex: 0, ey: 0, nx: 0, ny: 0, nt: 0, cool: 0, burst: 4, mag: k.mag, rl: 0, path: null, pi: 0, goal: null, gt: 0, st: 0, sp: V(), side: 1, sdT: 0, lost: null, lostT: 0, yaw: s.yaw, hy: s.yaw, hyT: 0, w: s.w };
    if (B.w !== s.w) { B.w = s.w; B.mag = k.mag; } B.cool -= dt; B.lostT -= dt; if (B.rl > 0 && (B.rl -= dt) <= 0) B.mag = k.mag; s.u = 0; const atk = this.side(s.team) === 0;
    // perception, a few times a second
    if ((B.look -= dt) <= 0) {
      B.look = rand(.1, .17); let best = -1, bd = 1e9; for (const v of S.sl) { if (v.team === s.team || v.hp <= 0) continue; const x = v.p.x - s.p.x, z = v.p.z - s.p.z, D = Math.hypot(x, z); if (v.i !== B.tg && D > 2.5 && Math.abs(wrap(Math.atan2(-x, -z) - s.yaw)) > 1.05) continue; if (D - (v.i === B.tg ? 4 : 0) < bd && this.sees(s, v)) { bd = D; best = v.i; } }
      if (best !== B.tg) { if (best >= 0) { const q = Math.random() * 6.28; if (B.tg < 0) B.react = L.react * rand(.75, 1.35) * (B.lostT > 0 ? .7 : 1); B.ex = Math.cos(q) * L.e0; B.ey = Math.sin(q) * L.e0 * .45; B.hd = Math.random() < L.head; B.burst = 4; this.alert[s.team] = { p: S.sl[best].p.clone(), t: 6 }; } else if (S.sl[B.tg].hp > 0) { B.lost = S.sl[B.tg].p.clone(); B.lostT = rand(1.5, 3); } B.tg = best; }
    }
    const T = B.tg >= 0 ? S.sl[B.tg] : null; let wx = 0, wz = 0, face = null, pit = 0;
    if (T && T.hp > 0) {
      B.react -= dt; if ((B.nt -= dt) <= 0) { B.nt = rand(.2, .5); B.nx = rand(-1, 1) + rand(-1, 1); B.ny = (rand(-1, 1) + rand(-1, 1)) * .6; } const mv = Math.hypot(T.v.x, T.v.z); B.ex = damp(B.ex, B.nx * L.e1 * (1 + mv * .12), 3, dt); B.ey = damp(B.ey, B.ny * L.e1, 3, dt);
      this.eye(s, o); this.eye(T, a); a.y -= B.hd ? .02 : .42; const x = a.x - o.x, y = a.y - o.y, z = a.z - o.z, D = Math.hypot(x, z); face = Math.atan2(-x, -z) + B.ex; pit = Math.atan2(y, D) + B.ey;
      if (B.react <= 0 && B.cool <= 0 && B.rl <= 0 && Math.abs(wrap(face - s.yaw)) < .07 && S.ph === 1) {
        s.sh++; B.mag--; B.cool = k.rate * (s.w === 0 ? 1.7 : 1); if (--B.burst <= 0) { B.burst = D < 7 ? 9 : 3 + Math.random() * 3 | 0; B.cool += D < 7 ? .1 : rand(.22, .5); } if (B.mag <= 0) B.rl = 2.1; this.noise(s);
        d.set(-Math.sin(face) * Math.cos(pit), Math.sin(pit), -Math.cos(face) * Math.cos(pit)); s.yaw = face; s.pitch = pit; const w = rayWorld(o, d, 70), h = this.ray(o, d, w ? w.t : 70, s.team, true); if (h) this.damage(S.sl[h.i], s, k.dmg * (h.head ? k.head : 1), s.w, h.head);
      }
      if ((B.sdT -= dt) <= 0) { B.sdT = rand(.5, 1.2); B.side = pick([-1, 1, 0]); } const q = s.w === 3 ? .5 : 1.9; wx = Math.cos(s.yaw) * B.side * q; wz = -Math.sin(s.yaw) * B.side * q; if (C.s === 2 && S.t < 9 && !atk) { wx = wz = 0; }
    }
    // where to be
    if ((B.gt -= dt) <= 0 || !B.goal) { this.goal(s, B, atk); }
    const busy = this.work(s, B, atk, T); if (busy) { wx = wz = 0; B.path = null; }
    else if (!T || (atk && C.s === 2 && S.t < 6) || (!atk && C.s === 2 && S.t < 12)) {
      const g = B.goal; if (!B.path && Math.hypot(g[0] - s.p.x, g[1] - s.p.z) > .5) { B.path = path(s.p.x, s.p.z, g[0], g[1], B.first ? .6 : 2.2); B.first = true; B.pi = 1; B.st = 0; }
      if (B.path) { const n = B.path[B.pi]; if (!n) B.path = null; else { const x = n[0] - s.p.x, z = n[1] - s.p.z, D = Math.hypot(x, z); if (D < .35) B.pi++; else { const sp = 4.1 * k.mv; wx = x / D * sp; wz = z / D * sp; if (face === null) { face = B.lostT > 0 && B.lost ? Math.atan2(s.p.x - B.lost.x, s.p.z - B.lost.z) : Math.atan2(-x, -z); } } } }
      if ((B.st += dt) > .9) { if (B.path && B.sp.distanceTo(s.p) < .5) { const q = Math.random() * 6.28; B.path = null; s.v.x = Math.cos(q) * 3; s.v.z = Math.sin(q) * 3; } B.sp.copy(s.p); B.st = 0; }
    }
    if (face === null) { if (B.lostT > 0 && B.lost) face = Math.atan2(s.p.x - B.lost.x, s.p.z - B.lost.z); else { if ((B.hyT -= dt) <= 0) { B.hyT = rand(1.2, 2.8); B.hy = this.watch(s, atk); } face = B.hy; } }
    s.yaw += clamp(wrap(face - s.yaw) * (1 - Math.exp(-L.turn * dt)), -L.turn * dt, L.turn * dt); s.pitch = damp(s.pitch, pit, L.turn, dt);
    for (const v of S.sl) if (v !== s && v.hp > 0) { const x = s.p.x - v.p.x, z = s.p.z - v.p.z, D = Math.hypot(x, z); if (D < .8 && D > .01) { wx += x / D * 1.6; wz += z / D * 1.6; } }
    s.v.x = damp(s.v.x, wx, 10, dt); s.v.z = damp(s.v.z, wz, 10, dt); s.v.y -= 13.5 * dt; moveBody(s.p, s.v, 1.8, .34, dt);
  }
  goal(s, B, atk) { // refresh the destination
    const S = this.S, C = S.ch, al = this.alert[s.team], old = B.goal; B.gt = rand(1.2, 2.2); let g = null;
    if (atk) {
      const mates = S.sl.filter((q) => q.team === s.team && q.hp > 0), site = S.sl[C.c]?.pid ? null : SITES[this.plan].p;
      if (C.s === 1) { const n = mates.filter((q) => !q.pid).sort((x, y) => x.p.distanceTo(C.p) - y.p.distanceTo(C.p))[0]; g = n === s ? [C.p.x, C.p.z] : this.spot(B, C.p, 3, 7, 'd'); }
      else if (C.s === 2) g = this.spot(B, C.p, 3.5, 9, 'p'); else if (C.c === s.i) { const q = SITES[this.plan].p; g = this.siteAt(s.p) >= 0 && Math.hypot(s.p.x - q.x, s.p.z - q.z) < SR - .6 ? [s.p.x, s.p.z] : [q.x, q.z]; }
      else if (site) g = this.spot(B, site, 1.5, 5.5, 's' + this.plan); else { const h = S.sl[C.c]; g = this.spot(B, h ? h.p : C.p, 2, 5, 'h' + Math.round((S.t || 0) / 4)); }
    } else if (C.s === 2) { const n = S.sl.filter((q) => q.team === s.team && q.hp > 0 && !q.pid).sort((x, y) => x.p.distanceTo(C.p) - y.p.distanceTo(C.p))[0]; g = n === s ? [C.p.x, C.p.z] : this.spot(B, C.p, 2, 5, 'c'); }
    else if (al && al.t > 0 && (s.i % 3 === 2 || al.p.distanceTo(s.p) < 14) && S.t < 85) g = this.spot(B, al.p, 0, 3, 'a' + Math.round(al.p.x) + Math.round(al.p.z)); else g = this.spot(B, SITES[s.post ?? s.i % 2].p, .5, 7, 'g' + (S.t / 16 | 0));
    B.goal = g; if (!old || Math.hypot(g[0] - old[0], g[1] - old[1]) > 1.2) { B.path = null; }
  }
  spot(B, p, r0, r1, key) { if (B.key === key && B.sg) return B.sg; B.key = key; let f = null; for (let i = 0; i < 40; i++) { const q = Math.random() * 6.28, r = rand(r0, r1), x = p.x + Math.cos(q) * r, z = p.z + Math.sin(q) * r; if (!walkable(x, z)) continue; f = [x, z]; if (visible(a.set(x, 1.5, z), b.set(p.x, 1, p.z))) break; } if (!f) { const k = snap(p.x, p.z); f = [-24 + (k % 96 + .5) * .5, -16 + ((k / 96 | 0) + .5) * .5]; } return B.sg = f; }
  work(s, B, atk, T) { // planting and defusing
    const S = this.S, C = S.ch; if (S.ph !== 1) return false; if (atk && C.s === 0 && C.c === s.i && this.siteAt(s.p) >= 0 && Math.hypot(s.p.x - B.goal[0], s.p.z - B.goal[1]) < .7 && (!T || S.t < 6)) { s.u = 1; return true; }
    if (!atk && C.s === 2 && s.p.distanceTo(C.p) < 1.5 && (!T || S.t < 6.5) && (C.u < 0 || C.u === s.i)) { s.u = 1; return true; } return false;
  }
  watch(s, atk) { // look down the longest open line towards where the enemy comes from
    this.eye(s, o); const C = this.S.ch, t = C.s === 2 ? null : atk ? 1 : -1; let best = s.yaw, bs = -1; for (let i = 0; i < 9; i++) { const y = Math.random() * 6.28, h = rayWorld(o, d.set(-Math.sin(y), 0, -Math.cos(y)), 30), v = Math.min(14, h ? h.t : 30) * (t ? 1.3 + d.x * t : 1) * rand(.6, 1.2); if (v > bs) { bs = v; best = y; } } return best;
  }
  // ---- shooting; own hits are judged against what this screen shows
  ray(O, D, max, team, exact) {
    let r = null; for (const s of this.S.sl) {
      if (s.team === team || s.hp <= 0) continue; const m = this.bodies[s.i], p = exact ? s.p : m.p, h = exact ? (s.cr ? 1.05 : 1.72) : m.h; const lim = r ? r.t : max, ox = O.x - p.x, oz = O.z - p.z;
      const yy = O.y - (p.y + h + .02), hb = ox * D.x + yy * D.y + oz * D.z, hc = ox * ox + yy * yy + oz * oz - .026, q = hb * hb - hc; if (q > 0) { const t = -hb - Math.sqrt(q); if (t > 0 && t < lim) { r = { t, i: s.i, head: 1 }; continue; } }
      const A = D.x * D.x + D.z * D.z, bb = ox * D.x + oz * D.z, cc = ox * ox + oz * oz - .078, e = bb * bb - A * cc; if (e <= 0 || A < 1e-6) continue; const t = (-bb - Math.sqrt(e)) / A, y = O.y + D.y * t - p.y; if (t > 0 && t < lim && y > .05 && y < h - .13) r = { t, i: s.i, head: 0 };
    } return r;
  }
  hit(h) { this.hits.push([++this.hn, h.i, this.mine.w = this.held(), h.head]); }
  held() { return this.hold && this.mine?.prim ? this.mine.prim : 0; }
  targets() { return this.S && this.mine ? this.S.sl.filter((s) => s.team !== this.mine.team && s.hp > 0).map((s) => { const m = this.bodies[s.i]; return { p: b.clone().set(m.p.x, m.p.y + m.h - .35, m.p.z), state: 'live' }; }) : []; }
  get frozen() { return !this.S || !this.mine || this.S.ph === 0 || this.S.ph === 3 || this.dead; }
  get armed() { return this.S && (this.S.ph === 1 || this.S.ph === 2) && !this.busy; }
  buy(i) { if (this.S?.ph === 0 && !this.dead) { const it = SHOP[i]; if (this.mine.money < it[1] || (it[0] === 'armor' ? this.mine.ar >= 100 : ARM[this.mine.prim] === it[0])) return this.c.sfx.dry(); this.buys.push([++this.bn, i]); this.hold = 1; this.c.sfx.click(1300, .6); this.c.sfx.click(900, .5, .1); } }
  swap() { if (this.mine?.prim && !this.dead) { this.hold = this.hold ? 0 : 1; this.c.sfx.click(1700, .4); } }
  keydown(e) { if (e === 'KeyQ') this.swap(); if (/^Digit[1-4]$/.test(e)) { if (this.S?.ph === 0) this.buy(+e[5] - 1); else if (e === 'Digit1') { if (!this.hold) this.swap(); } else if (e === 'Digit2' && this.hold) this.swap(); } }
  // ---- wire
  pack() { const { P, key, G } = this.c, s = this.mine; return { t: Math.round(performance.now()), si: this.my, rn: this.rn, mn: this.mn, p: [P.p.x, P.p.y, P.p.z, wrap(P.yaw + P.ry), P.pitch + P.rp].map(r2), cr: P.crouch ? 1 : 0, sh: P.sh || 0, w: this.held() ? 1 : 0, u: key.KeyE && !G.over && s && this.can() ? 1 : 0, hi: this.hits.slice(0, 24), by: this.buys.slice(0, 8) }; }
  can() { const S = this.S, s = this.mine; if (!s || S.ph !== 1 || this.dead) return 0; const C = S.ch, at = this.side(s.team) === 0; if (at && C.s === 0 && C.c === s.i && this.siteAt(this.c.P.p) >= 0) return 1; return !at && C.s === 2 && this.c.P.p.distanceTo(C.p) < 1.8 ? 2 : 0; }
  wire() { const S = this.S; return { mn: S.mn, ph: S.ph, tl: r2(S.t), rn: S.rn, sc: S.sc, win: S.win, why: S.why, ch: [S.ch.s, S.ch.c, r2(S.ch.p.x), r2(S.ch.p.z), S.ch.site, r2(S.ch.k), S.ch.u, r2(S.ch.p.y)], ev: S.ev, en: S.en, pl: this.plan, sl: S.sl.map((s) => [s.pid, Math.ceil(s.hp), Math.round(s.ar), s.money, s.prim, s.w, s.k, s.d, r2(s.p.x), r2(s.p.y), r2(s.p.z), r2(wrap(s.yaw)), r2(s.pitch), s.cr, s.sh, s.lb, s.ah, s.ab, s.u]) }; }
  apply(m) {
    if (!Array.isArray(m.sl) || m.sl.length !== 6 || !Array.isArray(m.ch) || !m.sl.every((q) => Array.isArray(q) && q.length === 19 && q.slice(1).every(Number.isFinite)) || !m.ch.every(Number.isFinite)) return;
    const S = this.S ||= { ch: { p: V() }, sl: Array.from({ length: 6 }, (_, i) => slot(i)), ev: [] }; S.mn = num(m.mn, 0, 1e6); S.ph = num(m.ph, 0, 3) | 0; S.t = num(m.tl, -5, 999); S.rn = num(m.rn, 0, 99) | 0; S.sc = [num(m.sc?.[0], 0, 99) | 0, num(m.sc?.[1], 0, 99) | 0]; S.win = num(m.win, -1, 1); S.why = num(m.why, 0, 9); S.en = num(m.en, 0, 1e9); this.plan = m.pl === 1 ? 1 : 0; this.alert ||= [null, null];
    S.ev = Array.isArray(m.ev) ? m.ev.filter((e) => Array.isArray(e) && e.length === 5 && e.every(Number.isFinite)).slice(-6) : []; const c = m.ch; S.ch.s = c[0]; S.ch.c = c[1]; S.ch.p.set(c[2], c[7], c[3]); S.ch.site = c[4] === 1 ? 1 : 0; S.ch.k = c[5]; S.ch.u = c[6];
    m.sl.forEach((q, i) => { const s = S.sl[i]; [s.pid, s.hp, s.ar, s.money] = q; s.pid = typeof q[0] === 'string' ? q[0].slice(0, 32) : 0; s.prim = num(q[4], 0, 3) | 0; s.w = num(q[5], 0, 3) | 0; s.k = q[6]; s.d = q[7]; s.p.set(q[8], q[9], q[10]); s.yaw = q[11]; s.pitch = q[12]; s.cr = q[13]; s.sh = q[14]; s.lb = q[15]; s.ah = q[16]; s.ab = q[17]; s.u = q[18]; });
  }
  link(dt) { // who is host; guests adopt the state, and take over if the host disappears
    const { net } = this.c; if (!net.tr) return; const me = this.me, now = performance.now() / 1000; let top = null; for (const p of this.others) { const h = num(p.presence.tm.h, 0, 1e6); if (h < 1) continue; const q = (this.hs ||= new Map()).get(p.peer) || { at: now }; if (q.s !== p.presence.tm.s?.t) { q.s = p.presence.tm.s?.t; q.at = now; } this.hs.set(p.peer, q); if (now - q.at > 3.5) continue; if (!top || h > top.h || (h === top.h && p.peer < top.id)) top = { h, id: p.peer, s: p.presence.tm.s }; }
    if (this.isHost) { if (top && (top.h > this.term || (top.h === this.term && top.id < me))) { this.term = 0; this.hostId = top.id; } }
    if (!this.isHost) {
      if (top) { this.wait = 0; this.lastTerm = top.h; if (this.hostId !== top.id) { this.hostId = top.id; this.stamp = null; } if (top.s && top.s.t !== this.stamp && top.s.S) { this.stamp = top.s.t; this.apply(top.s.S); } else if (this.S) this.S.t -= dt; }
      else if (!this.S) { if ((this.wait -= dt) <= 0) this.host(); }
      else { const ids = [me, ...this.others.filter((p) => { const q = this.hs?.get(p.peer); return !(num(p.presence.tm.h, 0, 1e6) > 0 && q && now - q.at > 3.5); }).map((p) => p.peer)].sort(); if (ids[0] === me || (this.orphan = (this.orphan || 0) + dt) > 3) { this.orphan = 0; this.host(); } }
      if (top) this.orphan = 0;
    }
    if (now >= this.next) { this.next = now + .05; const s = this.pack(); if (this.isHost) s.S = this.wire(); net.tr.presence({ tm: { h: this.term, pref: this.pref, s } }); }
  }
  // ---- every frame
  update(dt) {
    this.link(dt); const S = this.S, { P, G, gun, sfx, mouse } = this.c; if (!S) return;
    if (this.isHost) { this.seat(dt); this.rules(dt); if (S.ph === 1 || S.ph === 2) for (const s of S.sl) if (!s.pid && s.hp > 0) this.bot(s, dt); }
    const my = S.sl.findIndex((s) => s.pid === this.me), s = S.sl[my]; if (!s) { this.my = -1; this.hud(dt); return; }
    if (my !== this.my || S.rn !== this.rn || S.mn !== this.mn) { // a new round or a new seat
      const round = S.rn !== this.rn || S.mn !== this.mn; this.my = my; this.rn = S.rn; this.mn = S.mn; const q = this.side(s.team), [x, z] = SPAWN[q][my % 3]; if (S.ph === 0) { P.p.set(x, 0, z); P.yaw = q ? Math.PI / 2 : -Math.PI / 2; } else { P.p.copy(s.p); P.yaw = s.yaw; } P.pitch = P.rp = P.ry = 0; P.v.set(0, 0, 0); P.crouch = false; P.sh = s.sh; P.hp = s.hp; this.ammo = {}; this.hold = 1; this.hits.length = 0; this.buys.length = 0; this.hn = Math.max(this.hn, s.ah); this.bn = Math.max(this.bn, s.ab); this.wk = null; this.dead = G.down = s.hp <= 0; this.deadT = 0; if (round && S.ph === 0) G.fade = 1; this.ph = -1; if (this.isHost) { s.p.copy(P.p); }
    }
    while (this.hits.length && this.hits[0][0] <= s.ah) this.hits.shift(); while (this.buys.length && this.buys[0][0] <= s.ab) this.buys.shift();
    if (s.hp < P.hp - .5 && s.hp >= 0) { const by = S.sl[s.lb]; c.copy(by ? by.p : S.ch.p).sub(P.p).negate(); P.hp = s.hp; this.c.pain(c); } P.hp = s.hp;
    if (s.hp <= 0 && !this.dead) { this.dead = G.down = true; this.deadT = 0; mouse.l = mouse.r = false; this.c.tui.ads(false); gun.reload = 0; } if (this.dead) this.deadT += dt;
    const w = this.held(); if (this.wk !== w + ':' + s.prim) { if (this.wk) this.ammo[gun.id] = [gun.mag, gun.reserve]; this.wk = w + ':' + s.prim; const id = ARM[w], q = this.ammo[id] || [ARMS[id].mag, ARMS[id].res]; gun.equip(id, ...q); }
    this.busy = !!(this.c.key.KeyE && this.can()); this.view(dt); this.hud(dt);
    if (this.ph !== S.ph) { if (S.ph === 1 && this.ph === 0) sfx.click(700, .8); if (S.ph === 2) sfx.round(S.win === s.team); if (S.ph === 2 && S.why === 4) this.c.fx.explode(a.copy(S.ch.p).setY(.4), 2.6); this.ph = S.ph; }
  }
  view(dt) {
    const S = this.S, { fx, sfx, P } = this.c;
    S.sl.forEach((s, i) => {
      const m = this.bodies[i], self = i === this.my; m.torch = false; if (self) { m.set(false); m.p.copy(P.p); this.views[i] = s.sh; return; } const was = m.g.visible; if (!was || S.ph === 0) { m.down = false; m.fall = 0; } m.set(true); m.tp.copy(s.p); m.tyaw = s.yaw; m.tpitch = s.pitch; m.th = s.cr ? 1.05 : 1.72; m.down = s.hp <= 0; if (!was) { m.snap(); m.yaw = s.yaw; } m.update(dt); if (m.v.length() > 3 && s.hp > 0) { m.stp = (m.stp || 0) + m.v.length() * dt; if (m.stp > 2) { m.stp = 0; if (m.p.distanceTo(P.p) < 16) this.steps(m.p); } } if (!this.isHost) s.v.copy(m.v);
      let n = Math.min(3, s.sh - (this.views[i] ?? s.sh)); this.views[i] = s.sh; if (n <= 0) return; m.g.updateMatrixWorld(); m.muz.getWorldPosition(a); d.set(-Math.sin(s.yaw) * Math.cos(s.pitch), Math.sin(s.pitch), -Math.cos(s.yaw) * Math.cos(s.pitch)); const w = rayWorld(m.eye, d, 60), h = this.ray(m.eye, d, w ? w.t : 60, s.team); b.copy(m.eye).addScaledVector(d, h ? h.t : w ? w.t : 60); fx.tracer(a, b); fx.spark(a, d, 6, 9, [9, 6, 2.5], .35); if (w && !h) fx.impact(b, w.n, w.kind); while (n--) sfx.shot(20, a, ARM[s.w]);
    });
    const C = S.ch, g = this.charge; g.visible = C.s > 0 && C.s < 4; if (g.visible) { g.position.set(C.p.x, C.s === 1 ? C.p.y : 0, C.p.z); let on = 0; if (C.s === 2 && S.ph === 1) { if ((this.beepT -= dt) <= 0) { this.beepT = clamp(S.t / 32, .11, 1); sfx.beep(C.p, S.t < 6 ? 1900 : 1450); this.bl = .09; } this.bl = (this.bl || 0) - dt; on = this.bl > 0 ? 1 : 0; } this.led.color.setRGB(.2 + on * 9, C.s === 3 ? 1.6 : .1 * on, .02); this.glow.intensity = on * 9; }
    if (this.ev < 0) this.ev = S.en; for (const e of S.ev) if (e[0] > this.ev) { this.ev = e[0]; this.feed(e); }
  }
  steps(p) { const { sfx } = this.c; if (sfx.ctx) sfx.burst(sfx.out(.2, p), { type: 'lowpass', f: 420, d: .08, v: .8 }); }
  name(i) { const s = this.S.sl[i]; return !s ? '' : i === this.my ? 'Сен' : s.pid ? 'Ойыншы ' + (i + 1) : NAMES[i]; }
  feed([, k, v, w, h]) {
    const q = document.createElement('div'), n = (i) => { const e = document.createElement('b'); e.textContent = this.name(i); e.style.color = COL[i < 3 ? 0 : 1]; return e; };
    if (w === 90) q.append(n(k), ' заряд орнатты'); else if (w === 91) q.append(n(k), ' зарядты залалсыздандырды'); else if (k < 0) q.append(n(v), ' жарылыста қаза болды'); else q.append(n(k), ` ${ARMS[ARM[w]].name}${h ? ', бас' : ''} `, n(v)); if (k === this.my && v >= 0) { q.className = 'me'; this.c.killed(); }
    const f = this.q('#tfeed'); f.append(q); while (f.children.length > 4) f.firstChild.remove(); setTimeout(() => q.remove(), 6000); if (k === this.my || v === this.my || w >= 90) this.flash = 1;
  }
  tag(el, p, y, text, color) { a.copy(p); a.y += y; a.project(this.c.camera); let x = a.x, yy = a.y; if (a.z > 1) { x = -Math.sign(x || 1) * 2; yy = 0; } x = clamp(x, -.93, .93); yy = clamp(yy, -.8, .72); el.style.display = ''; el.style.transform = `translate(${(x * .5 + .5) * innerWidth}px,${(-yy * .5 + .5) * innerHeight}px) translate(-50%,-50%)`; if (el.textContent !== text) el.textContent = text; if (color !== undefined) el.style.color = color; }
  hud(dt) {
    const S = this.S, s = this.mine, { P } = this.c, set = (e, t) => { if (e.textContent !== t) e.textContent = t; }, sc = this.q('#tscore').children, tt = Math.max(0, Math.ceil(S.t)); set(sc[0], `Көк ${S.sc[0]}`); set(sc[2], `${S.sc[1]} Сары`); set(sc[1], `${tt / 60 | 0}:${String(tt % 60).padStart(2, '0')}`); sc[1].className = S.ch.s === 2 && S.ph === 1 ? 'hot' : '';
    let main = '', sub = '', big = '', bs = ''; const C = S.ch, at = s && this.side(s.team) === 0;
    if (!s) { main = 'Орын жоқ'; sub = 'Алты орын да толы, біреу шыққанша күт'; }
    else if (this.dead && S.ph === 1) { main = 'Сен шықтың'; sub = 'Келесі раундта қайта қосыласың'; }
    else if (S.ph === 0) { main = `${S.rn}-раунд. ${at ? 'Шабуыл' : 'Қорғаныс'}`; sub = at ? 'Зарядты A немесе B алаңына орнатыңдар' : 'A мен B алаңын қорғаңдар'; }
    else if (at) { main = C.s === 2 ? 'Зарядты қорға' : C.s === 1 ? 'Түскен зарядты көтер' : C.c === s.i ? 'Заряд сенде' : 'Заряд тасушыны қорға'; sub = C.s === 0 && C.c === s.i ? 'A немесе B алаңына барып орнат' : ''; }
    else { main = C.s === 2 ? 'Зарядты залалсыздандыр' : 'Алаңдарды қорға'; sub = C.s === 2 ? SITES[C.site].n + ' алаңы' : ''; }
    set(this.c.$('#obj span'), main); set(this.c.$('#obj small'), sub);
    if (s && S.ph === 2) { big = S.win === s.team ? 'Раунд біздікі' : 'Раунд жоғалды'; bs = ['', 'Қарсы топ түгел шықты', 'Уақыт бітті', 'Заряд залалсыздандырылды', 'Заряд жарылды'][S.why] || ''; if (S.why === 1 && S.win !== s.team) bs = 'Біздің топ түгел шықты'; } if (s && S.ph === 3) { big = S.win === s.team ? 'Жеңіс' : 'Жеңіліс'; bs = `${S.sc[0]}:${S.sc[1]}. Жаңа ойын ${tt} секундтан кейін`; } if (s && S.ph === 0 && S.rn === RULES.half + 1) { big = 'Жақтар ауысты'; bs = at ? 'Енді сендер шабуылдайсыңдар' : 'Енді сендер қорғайсыңдар'; }
    const B = this.q('#tbig'); B.classList.toggle('on', !!big); if (big) { set(B.children[0], big); set(B.children[1], bs); }
    const buy = !!s && S.ph === 0 && !this.c.G.over; this.shop.classList.toggle('on', buy); if (buy) { set(this.shop.firstChild, `Ақша: ${s.money}`); [...this.shop.querySelectorAll('[data-i]')].forEach((e, i) => { const it = SHOP[i], own = it[0] === 'armor' ? s.ar >= 100 : ARM[s.prim] === it[0]; e.classList.toggle('own', own); e.classList.toggle('no', !own && s.money < it[1]); }); }
    const can = this.can(), bar = this.q('#tbar'), doing = s && C.u === s.i && C.k > 0; bar.classList.toggle('on', !!can); if (can) { set(bar.firstChild, doing ? (can === 1 ? 'Орнатылып жатыр' : 'Залалсыздандырылып жатыр') : (can === 1 ? 'Орнату үшін ұстап тұр' : 'Залалсыздандыру үшін ұстап тұр')); bar.lastChild.firstChild.style.transform = `scaleX(${doing ? C.k : 0})`; } this.c.tui.use(can === 1 ? 'Орнат' : can === 2 ? 'Залалсыздандыр' : '');
    set(this.q('#tinfo'), s && !this.dead ? `${Math.ceil(P.hp)}${s.ar > 0 ? ' + ' + Math.ceil(s.ar) : ''}` : ''); this.tags.forEach((e) => { e.style.display = 'none'; }); if (s) S.sl.filter((q) => q.team === s.team && q !== s && q.hp > 0).forEach((q, i) => this.tag(this.tags[i], this.bodies[q.i].p, 2.15, this.name(q.i) + (C.s === 0 && C.c === q.i && at ? ' (заряд)' : ''), COL[s.team]));
    this.marks.forEach((e, i) => { const show = s && S.ph < 2 && (C.s !== 2 || C.site === i); if (!show || Math.hypot(P.p.x - SITES[i].p.x, P.p.z - SITES[i].p.z) < 3) e.style.display = 'none'; else this.tag(e, C.s === 2 ? C.p : SITES[i].p, 1.6, SITES[i].n, C.s === 2 ? '#ff7a5c' : ''); }); if (s && at && C.s === 1) this.tag(this.tags[4], C.p, .7, 'Заряд', '#ffd9a0');
    const board = S.ph === 3 || this.c.key.Tab || (this.dead && S.ph === 1) || S.ph === 2, t = this.q('#tboard'); t.classList.toggle('on', !!board); if (board && (this.bt = (this.bt || 0) - dt) <= 0) { this.bt = .3; t.textContent = ''; const row = (l, cls, col) => { const r = t.insertRow(); r.className = cls; l.forEach((x) => { r.insertCell().textContent = x; }); if (col) r.cells[0].style.color = col; }; row(['', 'Жою', 'Өлім', 'Ақша'], 'h'); for (const q of [...S.sl].sort((x, y) => x.team - y.team || y.k - x.k)) row([this.name(q.i), q.k, q.d, s && q.team === s.team ? q.money : ''], q.hp > 0 ? '' : 'x', COL[q.team]); }
  }
  spectate(cam) { // follow a living teammate after a moment on the ground
    if (!this.dead || this.deadT < 1.4 || !this.mine) return false; const l = this.S.sl.filter((s) => s.team === this.mine.team && s.hp > 0); if (!l.length) return false; const m = this.bodies[(l.find((s) => s.i === this.follow) || l[0]).i]; this.follow = m === undefined ? -1 : this.bodies.indexOf(m);
    const { P } = this.c, y = P.yaw; o.copy(m.eye); o.y += .25; d.set(Math.sin(y), .22, Math.cos(y)).normalize(); const w = rayWorld(o, d, 2.6); cam.position.copy(o).addScaledVector(d, (w ? w.t : 2.6) - .2); cam.rotation.set(-.12, y, 0); return true;
  }
}

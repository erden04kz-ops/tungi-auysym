import * as THREE from 'three';
import { clamp, damp, lerp, rand, smooth, Spring } from './util.js';
import { moveBody, rayWorld, colliders, visible } from './collision.js';
import { buildWorld, BREAKERS, AMMO, DOOR } from './world.js';
import { Sfx } from './audio.js';
import { Fx } from './fx.js';
import { Weapon } from './weapon.js';
import { Drones } from './drones.js';
import { makePost } from './post.js';
import { TOUCH, touchUI } from './touch.js';
import { Net, openTransport, num, r2 } from './net.js';
import { Mate } from './mate.js';
import { Team } from './team.js';
import qrcode from 'qrcode-generator';
if (TOUCH) window.__lite = true;
const $ = (s) => document.querySelector(s), V = () => new THREE.Vector3();
const renderer = new THREE.WebGLRenderer({ canvas: $('#c'), antialias: false, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.55;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(74, 1, .03, 90); camera.rotation.order = 'YXZ'; camera.layers.enable(1); scene.add(camera);
const sfx = new Sfx(), world = buildWorld(scene, renderer), fx = new Fx(scene, sfx), gun = new Weapon(camera, world.T, scene.environment), drones = new Drones(scene, fx, sfx, world.T), post = makePost(renderer, scene, camera, TOUCH), mate = new Mate(scene, world.T), net = new Net(null); sfx.lite = TOUCH;
const torch = new THREE.SpotLight(0xfff6e8, 0, 38, .52, .9, 1.4); torch.castShadow = true; torch.shadow.mapSize.set(TOUCH ? 512 : 1024, TOUCH ? 512 : 1024); torch.shadow.bias = -.0008; torch.shadow.normalBias = .02; torch.shadow.camera.near = .25; scene.add(torch, torch.target);
// dust, only visible where the torch or the moon shaft catches it
const dust = (() => { const N = 900, g = new THREE.BufferGeometry(), p = new Float32Array(N * 3).map(() => Math.random()); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: { value: 0 }, e: { value: V() }, f: { value: V() }, on: { value: 1 }, H: { value: 800 } },
  vertexShader: `uniform float t,on,H; uniform vec3 e,f; varying float a; void main(){ vec3 S=vec3(12.,7.,12.); vec3 q=position*S+vec3(t*.12,-t*.05,t*.07)+sin(position.zxy*40.+t*.35)*.3; q=mod(q-e+S*.5,S)+e-S*.5; vec3 d=q-e; float l=length(d); float c=smoothstep(.915,.985,dot(d/l,f))*on; float m=(1.-smoothstep(1.2,2.4,length(q.xz-vec2(3.,0.))))*.5; a=(c*.55/(1.+l*.35)+m)*smoothstep(.3,1.1,l)*smoothstep(6.,3.5,l)*step(0.,q.y); vec4 v=viewMatrix*vec4(q,1.); gl_PointSize=clamp((.004+.007*position.x)*H/-v.z,1.,6.); gl_Position=projectionMatrix*v; }`,
  fragmentShader: `varying float a; void main(){ float r=length(gl_PointCoord-.5); gl_FragColor=vec4(vec3(.8,.87,1.)*a*smoothstep(.5,.1,r),1.); }` }); const o = new THREE.Points(g, m); o.frustumCulled = false; scene.add(o); return m.uniforms; })();

const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('ta_' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('ta_' + k, JSON.stringify(v)); } catch { /* private mode */ } } };
const P = { p: new THREE.Vector3(-21.8, 0, .8), v: V(), yaw: -Math.PI / 2, pitch: 0, h: 1.72, hp: 100, last: 9, ground: true, step: 0, torch: true, rp: 0, ry: 0, crouch: false, air: 0 };
const G = { mode: 'mission', state: 'menu', stage: 0, fight: false, t: 0, time: 0, hold: 0, doorT: 0, deaths: 0, shots: 0, hits: 0, eyes: 0, kills: 0, spawnT: 0, slow: 0, fade: 1, locked: false, intro: false, endT: 0 };
const key = {}, mouse = { l: false, r: false, dx: 0, dy: 0 }; let sens = store.get('sens', 1);
const shake = new Spring(300, 17), punchF = new Spring(260, 22), eyeS = new Spring(190, 20);
$('#sens').value = sens; $('#vol').value = sfx.vol = store.get('vol', .8);
$('#sens').oninput = (e) => store.set('sens', sens = +e.target.value); $('#vol').oninput = (e) => { sfx.setVolume(+e.target.value); store.set('vol', sfx.vol); };

const TASKS = [['Бірінші қалқанды қос', 'Солтүстік қабырға, көк контейнердің арты'], ['Екінші қалқанды қос', 'Оңтүстік қабырға'], ['Үшінші қалқанды қос', 'Солтүстік-шығыс бұрыш'], ['Қақпа ашылып жатыр. Шыда!', 'Шығыс қабырға'], ['Шық!', 'Жарыққа қарай']];
// Difficulty changes only how many drones come and how hard a bolt hits.
const LEVELS = { easy: { dmg: 5, n: [3, 4, 6], door: 3 }, normal: { dmg: 10, n: [4, 6, 8], door: 5 }, hard: { dmg: 14, n: [6, 8, 11], door: 7 } }, GAP = [1.8, 1.5, 1.2];
let level; const wave = (i) => drones.wave(Math.round(LEVELS[level].n[i] * (net.on ? 1.5 : 1)), GAP[i] * (net.on ? .75 : 1));
function setLevel(k) { level = LEVELS[k] ? k : 'normal'; drones.dmg = LEVELS[level].dmg; store.set('level', level); document.querySelector(`input[name=lvl][value=${level}]`).checked = true; }
setLevel(store.get('level', 'normal')); document.querySelectorAll('input[name=lvl]').forEach((e) => { e.onchange = () => setLevel(e.value); });
function objective() { const f = G.fight && G.stage < 3, T = G.stage < 3 ? TASKS[G.stage] : world.doorOpen > .5 ? TASKS[4] : TASKS[3]; if (G.down) { $('#obj span').textContent = 'Сен құладың'; $('#obj small').textContent = 'Серіктесің жаныңа келіп тұрғыза алады'; return; } if (net.on && G.stage === 3 && P.p.x > 25.5) { $('#obj span').textContent = 'Серіктесті күт'; $('#obj small').textContent = 'Екеуің бірге шығасыңдар'; return; } $('#obj span').textContent = f ? 'Дрондарды жой' : T[0]; $('#obj small').textContent = f ? 'Қалғаны: ' + drones.alive : T[1]; }
function menu(title, text, btn) { tui.show(false); $('#quit').style.display = G.state === 'menu' ? 'none' : ''; $('#menu').classList.toggle('pre', G.state === 'menu'); mode(G.mode); $('#net').style.display = net.on || G.state === 'pause' ? 'none' : ''; $('#menu').classList.toggle('end', G.state === 'won'); $('#ttl').innerHTML = title; $('#txt').textContent = text; $('#go').textContent = btn; $('#menu').classList.remove('off'); $('#hud').classList.remove('on'); }
function lock() { if (TOUCH) return; try { const r = $('#c').requestPointerLock(); r?.catch?.(() => {}); } catch { /* drag-look fallback stays available */ } }
function full() { if (!TOUCH) return; try { document.documentElement.requestFullscreen?.().then(() => screen.orientation?.lock?.('landscape').catch(() => {})).catch(() => {}); } catch { /* iPhone has no page fullscreen */ } }
function mode(m) { G.mode = m; document.querySelector(`input[name=mode][value=${m}]`).checked = true; const t = m === 'team', pre = G.state === 'menu'; $('#side').style.display = t && pre ? '' : 'none'; $('#co').style.display = !t && net.tr && !net.on ? '' : 'none'; if (pre && net.state !== 'wait') $('#txt').textContent = t ? TEAMTXT : INTRO; }
function quit() { // back to the title screen from a pause
  if (G.mode === 'team') team.stop(); if (net.state !== 'idle') net.leave(); drones.remote = false; mate.set(false); sfx.ctx?.resume(); sfx.doorHum(false); reset(); clearKeys(); G.over = false; G.state = 'menu'; menu('Түнгі <br>ауысым', G.mode === 'team' ? TEAMTXT : INTRO, 'Ойынды бастау');
}
function enter() { G.over = false; $('#menu').classList.add('off'); $('#hud').classList.add('on'); tui.show(true); lock(); }
function reset() { // a fresh run without reloading, so the two-player link survives
  if (net.host) G.ep = (G.ep || 0) + 1; drones.clear(); drones.gone = null; drones.netAlive = 0; Object.assign(G, { stage: 0, fight: false, t: 0, hold: 0, doorT: 0, deaths: 0, shots: 0, hits: 0, eyes: 0, kills: 0, spawnT: 0, intro: false, endT: 0, shown: false, down: false, rs: 0, rev: 0, wipeT: 0 });
  world.doorOpen = 0; world.zones.forEach((z) => { z.on = false; z.t = 0; }); world.stations.forEach((q) => { q.on = false; }); post.u.white.value = 0; P.torch = true; P.pitch = 0; respawn();
}
function play() {
  sfx.start(); full(); if (G.mode === 'team') { if (G.state === 'menu') { if (net.state === 'wait') net.leave(); reset(); G.state = 'play'; team.start(+document.querySelector('input[name=side]:checked').value); } G.state = 'play'; return enter(); }
  if (G.state === 'won' && net.on && !net.host) { $('#txt').textContent = 'Ойынды серіктесің қайта бастайды. Күте тұр.'; return; } if (net.state === 'wait') { net.leave(); $('#co').textContent = 'Екі адам'; $('#txt').textContent = INTRO; } if (G.over && G.state === 'play') return enter();
  if (G.state === 'dead') respawn(); else if (G.state === 'won' || G.state === 'menu') reset(); G.state = 'play'; enter();
}
$('#go').onclick = play;
$('#co').onclick = () => { sfx.start(); full(); if (net.state === 'wait') { net.leave(); $('#co').textContent = 'Екі адам'; $('#txt').textContent = INTRO; return; } if (G.state !== 'menu') G.state = 'menu'; net.seek(); $('#co').textContent = 'Күтуді тоқтату'; $('#txt').textContent = 'Серіктесті күтіп тұрмын. Екінші адам осы бетті өз телефонында ашып, «Екі адам» түймесін бассын.'; };
function clearKeys() { for (const k in key) key[k] = false; mouse.l = mouse.r = false; P.jx = P.jy = 0; P.jr = false; tui.ads(false); }
function pause() {
  if (G.state !== 'play' || G.over) return; clearKeys();
  if (G.mode === 'team' && team.humans > 1) { G.over = true; menu('Мәзір', 'Басқа ойыншылар бар, ойын тоқтамайды.', 'Оралу'); return; }
  if (net.on) { G.over = true; menu('Мәзір', 'Серіктесің ойынды жалғастырып жатыр, дрондар тоқтамайды.', 'Оралу'); return; } // a shared game cannot stop for one player
  G.state = 'pause'; sfx.ctx?.suspend(); menu('Үзіліс', 'Ойын сен оралғанша тоқтап тұр.', 'Жалғастыру');
}
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
document.addEventListener('pointerlockchange', () => { const was = G.locked; G.locked = document.pointerLockElement === $('#c'); if (was && !G.locked) pause(); });
addEventListener('blur', () => { if (!window.__test && !TOUCH) pause(); });
addEventListener('keydown', (e) => { if (G.state !== 'play' || G.over) return; if (['Space', 'Tab', 'KeyF', 'KeyC', 'KeyR'].includes(e.code)) e.preventDefault(); if (e.code === 'Escape') return pause(); if (!e.repeat) { if (e.code === 'KeyF') { P.torch = !P.torch; sfx.click(3000, .3); } if (e.code === 'KeyC') P.crouch = !P.crouch; if (G.mode === 'team') team.keydown(e.code); if (e.code === 'KeyR') gun.startReload(sfx); if (e.code === 'Space') P.jump = .12; } key[e.code] = true; });
addEventListener('keyup', (e) => { key[e.code] = false; });
$('#c').addEventListener('mousedown', (e) => { if (G.state !== 'play' || G.over || TOUCH) return; if (!G.locked) lock(); if (e.button === 0) { mouse.l = true; mouse.click = true; } if (e.button === 2) mouse.r = true; });
addEventListener('mouseup', (e) => { if (e.button === 0) mouse.l = false; if (e.button === 2) mouse.r = false; }); addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('mousemove', (e) => { if (G.state === 'play' && !G.over && !TOUCH && (G.locked || e.buttons)) { mouse.dx += clamp(e.movementX, -250, 250); mouse.dy += clamp(e.movementY, -250, 250); } });

const TEAMTXT = 'Үшке үш. Шабуыл зарядты A немесе B алаңына орнатады, қорғаныс оны тоқтатады. Бес раунд жеңген топ ұтады. Бос орындарда боттар ойнайды.';
const INTRO = $('#txt').textContent;
$('#quit').onclick = quit; document.querySelectorAll('input[name=mode]').forEach((e) => { e.onchange = () => { if (net.state === 'wait') { net.leave(); $('#co').textContent = 'Екі адам'; } mode(e.value); }; });
const tui = touchUI({
  move(x, y, run) { P.jx = x; P.jy = y; P.jr = run; }, look(x, y) { mouse.dx += x * 2.5; mouse.dy += y * 2.2; },
  press(b, on) {
    if (b === 'fire') { mouse.l = on; if (on) mouse.click = true; } else if (b === 'use') key.KeyE = on; else if (!on) return;
    else if (b === 'ads') { mouse.r = !mouse.r; tui.ads(mouse.r); } else if (b === 'reload') gun.startReload(sfx); else if (b === 'jump') P.jump = .12; else if (b === 'crouch') P.crouch = !P.crouch; else if (b === 'torch') { P.torch = !P.torch; sfx.click(3000, .3); } else if (b === 'swap') team.swap(); else if (b === 'pause') pause();
  } });
function pain(dir) {
  if (TOUCH) navigator.userActivation?.hasBeenActive && navigator.vibrate?.(35); P.last = 0; post.u.hurt.value = 1; shake.kick(rand() < .5 ? -5 : 5); eyeS.kick(-.35); sfx.hurt();
  const el = document.createElement('i'), a = Math.atan2(-dir.x, -dir.z) - P.yaw; el.style.transform = `rotate(${-a + Math.PI}rad)`; $('#dmg').append(el); el.animate([{ opacity: .95 }, { opacity: 0 }], { duration: 1100, easing: 'ease-in' }).onfinish = () => el.remove();
}
function marker(dead, crit) { const m = $('#hit'); m.style.color = dead ? '#ff5a3a' : crit ? '#ffd27a' : '#fff'; m.getAnimations().forEach((q) => q.cancel()); m.animate([{ opacity: 1, transform: `scale(${dead ? 1.7 : 1.3})` }, { opacity: 1, transform: 'scale(1)', offset: .35 }, { opacity: 0, transform: 'scale(1)' }], { duration: dead ? 380 : 210 }); }
function hurt(n, dir) {
  if (G.state !== 'play' || G.down) return; P.hp -= n; pain(dir);
  if (P.hp <= 0 && net.on) { P.hp = 0; G.down = true; G.deaths++; gun.reload = 0; sfx.explode(P.p, .4); return; }
  if (P.hp <= 0) { P.hp = 0; G.state = 'dying'; G.endT = 0; G.deaths++; mouse.l = mouse.r = false; sfx.explode(P.p, .5); }
}
function respawn() {
  drones.clear(); P.hp = 100; P.last = 9; P.v.set(0, 0, 0); P.crouch = false; if (gun.id !== 'carbine') gun.equip('carbine', 30, 120); gun.mag = 30; gun.reserve = 120; gun.reload = 0; post.u.hurt.value = 0; G.fade = 1; world.lockers.forEach((l) => l.cd = 0);
  const near = G.fight || G.stage === 3 ? Math.min(G.stage, 2) : G.stage - 1; if (near < 0) { P.p.set(-21.8, 0, .8); P.yaw = -Math.PI / 2; G.intro = false; } else { const b = BREAKERS[near], s = b.z < 0 ? 1 : -1; P.p.set(b.x, 0, b.z + s * 1.3); P.yaw = b.x > 10 ? Math.PI / 2 : -Math.PI / 2; }
  P.pitch = 0; G.down = false; G.rev = 0; G.wipeT = 0; if (net.on && !net.host) P.p.x += P.p.x > 10 ? -1.3 : 1.3; if (drones.remote) return; if (G.stage === 3) { G.doorT = 0; G.spawnT = 2; } else if (G.fight) wave(G.stage); 
}
const o = V(), d = V(), e1 = V(), e2 = V(), mz = V(), n0 = V(), fwd = V(), right = V(), wish = V();
function shoot() {
  gun.fire(); G.shots++; const tm = G.mode === 'team', A = gun.ads, mvs = Math.hypot(P.v.x, P.v.z), sp = lerp((.012 + gun.bloom * .03 + mvs * .0035 + (P.ground ? 0 : .03) - (P.crouch ? .004 : 0)) * gun.k.sp, (.0012 + gun.bloom * .004) * gun.k.sa + (tm ? mvs * .003 + (P.ground ? 0 : .03) : 0), A);
  camera.updateMatrixWorld(); o.setFromMatrixPosition(camera.matrixWorld); const an = rand(6.28), r = Math.sqrt(Math.random()) * sp; d.set(Math.cos(an) * r, Math.sin(an) * r, -1).transformDirection(camera.matrixWorld);
  const w = rayWorld(o, d, 90), h = tm ? team.ray(o, d, w ? w.t : 90, team.mine.team) : drones.ray(o, d, w ? w.t : 90); P.sh = (P.sh || 0) + 1; gun.muzzle.getWorldPosition(mz); e1.copy(o).addScaledVector(d, h ? h.t : w ? w.t : 90); if (gun.shots % 2 || A < .5) fx.tracer(mz, e1);
  if (h && tm) { team.hit(h); fx.spark(e1, n0.copy(d).negate(), 5, 4, [.5, .45, .4]); fx.puff(e1, n0.multiplyScalar(.5), .05, .7, .4, .3, [.24, .22, .2]); sfx.hit(h.head); marker(false, h.head); }
  else if (h) {
    G.hits++; if (h.crit) G.eyes++; if (net.on && !net.host) { hits.push([++hitN, h.d.id, h.crit ? 100 : 26, r2(d.x), r2(d.y), r2(d.z), h.crit ? 1 : 0]); } const dead = drones.hit(h.d, h.crit ? 100 : 26, d, h.crit); fx.spark(e1, n0.copy(d).negate(), h.crit ? 34 : 15, 9); fx.puff(e1, n0.multiplyScalar(.6), .06, .6, .4, .2, [.2, .2, .2]); sfx.hit(h.crit); sfx.impact(e1, 'metal'); if (dead) { G.kills++; G.slow = .07; sfx.kill(); }
    marker(dead, h.crit);
  } else if (w) fx.impact(e1, w.n, w.kind);
  // recoil: a learnable climb with a slow drift; most of it settles back once the trigger is released
  const k = lerp(1, .72, A) * (P.crouch ? .8 : 1) * gun.k.rec, i = Math.min(12, gun.bloom * 12); P.rp += (.0135 - i * .0004) * k; P.ry += (Math.sin(gun.shots * .55) * .0036 + rand(-.0028, .0028)) * k; P.pitch += .0021 * k; shake.kick(rand(-1.1, 1.1) * k); punchF.kick(-9 * k);
  right.set(1, 0, 0).applyQuaternion(camera.quaternion); gun.port.getWorldPosition(e2); fx.eject(e2, wish.copy(right).multiplyScalar(rand(1.5, 2.4)).add(n0.set(0, rand(1.1, 1.9), 0)).add(P.v)); sfx.shot(gun.mag, null, gun.id); fx.puff(mz, n0.copy(d).multiplyScalar(1.4), .03, .55, .5, .1, [.35, .33, .3]); if (gun.bloom > .8) fx.puff(mz, n0.set(0, .35, 0), .03, .35, 1.1, .12, [.35, .34, .33]);
}
function player(dt) {
  if (G.down || G.over) { mouse.l = mouse.r = false; mouse.dx *= G.down && !G.over ? 1 : 0; mouse.dy *= G.down && !G.over ? 1 : 0; }
  if (TOUCH) assist(dt);
  const ads = mouse.r, s = sens * .0021 * lerp(1, gun.k.scope ? .28 : .6, gun.ads); P.yaw -= mouse.dx * s; P.pitch = clamp(P.pitch - mouse.dy * s, -1.5, 1.5);
  const tm = G.mode === 'team', mv = G.down || G.over || (tm && (team.frozen || team.busy)) ? 0 : 1, f = ((key.KeyW ? 1 : 0) - (key.KeyS ? 1 : 0) + (P.jy || 0)) * mv, r = ((key.KeyD ? 1 : 0) - (key.KeyA ? 1 : 0) + (P.jx || 0)) * mv, run = (key.ShiftLeft || key.ShiftRight || P.jr) && f > 0 && !ads && !mouse.l && !gun.reload; if (run) P.crouch = false;
  fwd.set(-Math.sin(P.yaw), 0, -Math.cos(P.yaw)); right.set(-fwd.z, 0, fwd.x); wish.set(0, 0, 0).addScaledVector(fwd, f).addScaledVector(right, r); if (wish.lengthSq() > 1) wish.normalize(); wish.multiplyScalar((run ? (tm ? 5.4 : 6.4) : P.crouch ? 2.1 : ads ? 2.7 : 4.1) * (tm ? gun.k.mv : 1)); if (!mv) P.jump = 0;
  const k = P.ground ? (wish.lengthSq() ? 11 : 13) : 1.8; P.v.x = damp(P.v.x, wish.x, k, dt); P.v.z = damp(P.v.z, wish.z, k, dt); P.jump = Math.max(0, (P.jump || 0) - dt); if (P.jump > 0 && P.ground) { P.v.y = 4.5; P.jump = 0; P.ground = false; P.crouch = false; sfx.stepSnd(false, true); }
  P.v.y -= 13.5 * dt; const vy = P.v.y, g = moveBody(P.p, P.v, P.crouch ? 1.2 : 1.8, .34, dt); if (g && !P.ground && vy < -2) { eyeS.kick(vy * .28); sfx.land(-vy); gun.drop.kick(-vy * .8); } P.ground = g;
  const spd = Math.hypot(P.v.x, P.v.z); if (g && spd > .8) { P.step += spd * dt; if (P.step > (run ? 2.35 : 1.75)) { P.step = 0; const wet = Math.hypot(P.p.x - 3, P.p.z) < 5; sfx.stepSnd(wet, run); eyeS.kick(run ? -.16 : -.07); if (wet) fx.puff(e1.copy(P.p).setY(.05), n0.set(0, .8, 0), .08, .8, .3, .12, [.3, .36, .45]); } }
  P.last += dt; if (!tm && P.last > 4.5 && !G.down) P.hp = Math.min(100, P.hp + 14 * dt); P.h = damp(P.h, G.down ? .42 : P.crouch ? 1.05 : 1.72, G.down ? 6 : 12, dt);
  // fire
  if (gun.mag === 0 && gun.reserve > 0 && gun.cool < -.12) gun.startReload(sfx); if (mouse.l && (!tm || team.armed) && gun.sprint < .35 && gun.cool <= 0 && !gun.reload) { if (gun.mag > 0) shoot(); else if (mouse.click) sfx.dry(); } mouse.click = false;
  if (!mouse.l || gun.reload || gun.mag === 0) { P.rp = damp(P.rp, 0, 7.5, dt); P.ry = damp(P.ry, 0, 7.5, dt); } else { P.rp = damp(P.rp, 0, 1.3, dt); P.ry = damp(P.ry, 0, 2, dt); }
  camera.updateMatrixWorld(); const wr = rayWorld(camera.position, d.set(0, 0, -1).transformDirection(camera.matrixWorld), 2); gun.update(dt, { ads, sprint: run && spd > 4.5, speed: g ? spd : 0, ground: g, mx: mouse.dx, my: mouse.dy, time: G.time, air: g ? 0 : clamp(-P.v.y * .12, -.4, .6), wall: wr ? smooth(.75, .42, wr.t) : 0 }); mouse.dx = mouse.dy = 0;
}
const nearB = (p) => G.stage < 3 && !G.fight && Math.hypot(p.x - BREAKERS[G.stage].x, p.z - BREAKERS[G.stage].z) < 2;
function powerFx(i) { const b = BREAKERS[i]; sfx.power(b); shake.kick(4); fx.spark(e1.copy(b).setY(2.1), n0.set(0, .4, b.z < 0 ? 1 : -1), 40, 6, [4, 6, 9]); }
function doorStart() { G.doorT = 0; G.spawnT = 2.5; sfx.alarm(DOOR); sfx.doorHum(true, DOOR); }
function director(dt) { // runs on the host (or when playing alone)
  drones.max = (G.stage > 1 ? 3 : 2) + (net.on ? 1 : 0); const m = net.on ? net.mate : null;
  if (!G.intro && G.stage === 0 && !G.fight && P.p.x > -17.5) { G.intro = true; drones.spawn(new THREE.Vector3(-6, 5.6, 3)); }
  if (G.stage < 3 && !G.fight) { const using = (nearB(P.p) && key.KeyE && !G.down) || (m && m.u && !m.dn && nearB(mate.p)); G.hold = using ? G.hold + dt / .9 : 0; if (G.hold >= 1) { G.hold = 0; G.fight = true; world.power(G.stage); powerFx(G.stage); wave(G.stage); } }
  else if (G.stage < 3 && drones.alive === 0) { G.fight = false; G.stage++; if (G.stage === 3) doorStart(); }
  if (G.stage === 3) { G.doorT += dt; if ((G.spawnT -= dt) <= 0) { G.spawnT = net.on ? 3.4 : 4.6; if (drones.alive < LEVELS[level].door + (net.on ? 2 : 0)) drones.wave(1, 0); } const out = P.p.x > 27.5, mo = !m || m.dn || mate.p.x > 25.5; if ((out && mo) || (m && G.down && mate.p.x > 27.5)) { G.won = (G.won || 0) + 1; win(); } }
  if (net.on && G.down && m?.dn) { G.wipeT += dt; if (G.wipeT > 1.6) { G.rs++; respawn(); } } else G.wipeT = 0;
}
function follow() { // guest: take the shared state from the host
  const S = net.mate; if (!S || !net.fresh) return; net.fresh = false; if (!Array.isArray(S.d)) return;
  if (S.ep !== G.ep) { const again = G.ep !== null; G.ep = S.ep; if (again) { hits.length = 0; reset(); G.state = 'play'; enter(); } }
  const st = num(S.st, 0, 3) | 0, pw = num(S.pw, 0, 3) | 0; for (let i = 0; i < pw; i++) if (!world.stations[i].on) { world.power(i); powerFx(i); }
  if (st === 3 && G.stage !== 3) doorStart(); G.stage = st; G.fight = !!S.f; G.doorT = num(S.dt, 0, 1e4); G.hold = num(S.ho, 0, 1); drones.netAlive = num(S.al, 0, 99) | 0; drones.dmg = num(S.dm, 0, 40);
  const ack = num(S.ak, 0, 1e9); while (hits.length && hits[0][0] <= ack) hits.shift(); drones.apply(S, hits);
  if (S.rs > G.rs) { G.rs = S.rs; respawn(); } if (S.w && G.state === 'play') win();
}
const hits = []; let hitN = 0, hitAck = 0, mateShots = null;
function pack() {
  const s = { t: Math.round(performance.now()), p: [P.p.x, P.p.y, P.p.z, P.yaw + P.ry, P.pitch + P.rp].map(r2), h: P.crouch ? 1.05 : 1.72, hp: Math.round(P.hp), dn: G.down ? 1 : 0, to: P.torch ? 1 : 0, sh: P.sh || 0, u: key.KeyE && nearB(P.p) ? 1 : 0, rv: G.rvN || 0 };
  if (!net.host) return { ...s, hi: hits.slice(0, 24) };
  return { ...s, st: G.stage, f: G.fight ? 1 : 0, pw: world.stations.filter((q) => q.on).length, dt: r2(G.doorT), ho: r2(G.hold), al: drones.alive, dm: drones.dmg, rs: G.rs, ep: G.ep, w: G.state === 'won' ? 1 : 0, ak: hitAck, b: drones.log, d: drones.list.filter((q) => q.state === 'live').map((q) => [q.id, ...[q.p.x, q.p.y, q.p.z, q.yaw, q.pitch, q.hp, q.charge].map(r2), q.burst]) };
}
function partner(dt) {
  const ev = net.update(performance.now() / 1000, pack);
  if (ev === 'paired') { $('#co').textContent = 'Екі адам'; drones.remote = !net.host; drones.synced = false; drones.seq = 0; drones.top = 0; drones.log = []; hits.length = 0; hitN = hitAck = 0; mateShots = null; G.rvN = 0; G.mrv = null; if (!net.host) G.ep = null; reset(); G.state = 'play'; enter(); toast('Серіктес қосылды'); }
  if (ev === 'lost') { mate.set(false); drones.remote = false; $('#txt').textContent = INTRO; if (G.state === 'play') { toast('Серіктес шығып кетті, ойын жалғасады'); if (!drones.list.some((q) => q.state === 'live') && G.fight) wave(G.stage); if (G.down) { G.down = false; P.hp = 60; } } }
  const m = net.on ? net.mate : null; if (!m || !Array.isArray(m.p)) { if (!net.on) mate.set(false); return; }
  const first = !mate.g.visible; mate.set(true); mate.tp.set(num(m.p[0], -24, 31), num(m.p[1], 0, 7), num(m.p[2], -16, 16)); mate.tyaw = Number.isFinite(+m.p[3]) ? +m.p[3] : 0; mate.tpitch = clamp(+m.p[4] || 0, -1.5, 1.5); mate.th = m.h < 1.4 ? 1.05 : 1.72; mate.hp = num(m.hp, 0, 100); mate.down = !!m.dn; mate.torch = !!m.to; if (first) mate.snap(); mate.update(dt);
  const sh = num(m.sh, 0, 1e9); if (mateShots === null) mateShots = sh; let n = Math.min(3, sh - mateShots); mateShots = sh; mate.g.updateMatrixWorld();
  while (n-- > 0) { mate.muz.getWorldPosition(mz); d.set(-Math.sin(mate.tyaw) * Math.cos(mate.tpitch), Math.sin(mate.tpitch), -Math.cos(mate.tyaw) * Math.cos(mate.tpitch)); const w = rayWorld(mate.eye, d, 60); e1.copy(mate.eye).addScaledVector(d, w ? w.t : 60); fx.tracer(mz, e1); fx.spark(mz, d, 6, 9, [9, 6, 2.5], .35); if (w) fx.impact(e1, w.n, w.kind); sfx.shot(20, mz); }
  if (net.host && Array.isArray(m.hi)) for (const q of m.hi.slice(0, 24)) { const a = (Array.isArray(q) ? q : []).map(Number); if (a.length !== 7 || !a.every(Number.isFinite) || a[0] <= hitAck) continue; hitAck = a[0]; const t = drones.list.find((x) => x.id === a[1] && x.state === 'live'); if (t) drones.hit(t, clamp(a[2], 0, 100), d.set(a[3], a[4], a[5]).clampLength(0, 1), !!a[6]); }
  if (!net.host) follow();
  const rv = num(m.rv, 0, 1e6); if (G.mrv === null) G.mrv = rv; if (rv > G.mrv) { G.mrv = rv; if (G.down) { G.down = false; P.hp = 60; P.last = 0; toast('Серіктес тұрғызды'); } }
}
let toastT; function toast(t) { const q = $('#toast'); q.textContent = t; q.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => q.classList.remove('on'), 2600); }
function flow(dt) {
  G.t += dt; if (!drones.remote) director(dt); if (G.state !== 'play') return; let use = null, bar = G.hold;
  if (G.stage === 3) { world.doorOpen = smooth(3, 38, G.doorT); if (G.doorT > 39) sfx.doorHum(false); }
  if (net.on && mate.down && !G.down && Math.hypot(P.p.x - mate.p.x, P.p.z - mate.p.z) < 1.9) { use = 'Серіктесті тұрғыз'; G.rev = key.KeyE ? G.rev + dt / 2 : 0; bar = G.rev; if (G.rev >= 1) { G.rev = 0; G.rvN = (G.rvN || 0) + 1; sfx.click(900, .6); mate.down = false; } }
  else { G.rev = 0; if (nearB(P.p) && !G.down) use = 'Тұтқаны ұстап тұр'; }
  for (const l of world.lockers) if (l.cd === 0 && gun.reserve < 120 && Math.hypot(P.p.x - l.p.x, P.p.z - l.p.z) < 1.6) { gun.reserve = 120; l.cd = 22; sfx.click(1100, .7); sfx.click(1600, .6, .12); }
  const u = $('#use'); u.style.opacity = use ? 1 : 0; tui.use(use ? (use[0] === 'С' ? 'Тұрғыз' : 'Қос') : ''); if (use) { u.children[1].textContent = use; u.children[2].style.transform = `scaleX(${bar})`; } objective();
}
function assist(dt) { // touch only: slower look over a target and a gentle pull while aiming or firing
  if (G.down || G.over) return; let best = null, ba = .11; for (const q of G.mode === 'team' ? team.targets() : drones.list) { if (q.state !== 'live') continue; const x = q.p.x - P.p.x, y = q.p.y - P.p.y - P.h, z = q.p.z - P.p.z; let a = Math.atan2(-x, -z) - P.yaw - P.ry; a = Math.atan2(Math.sin(a), Math.cos(a)); const b = Math.atan2(y, Math.hypot(x, z)) - P.pitch - P.rp, l = Math.hypot(a, b); if (l < ba) { ba = l; best = [a, b, q]; } }
  if (!best || !visible(camera.position, best[2].p)) return; const k = 1 - ba / .11; mouse.dx *= 1 - k * .5; mouse.dy *= 1 - k * .5; if (mouse.l || mouse.r) { const g = 1 - Math.exp(-dt * 3.2 * (.4 + k)); P.yaw += best[0] * g; P.pitch += best[1] * g; }
}
function win() { G.state = 'won'; G.endT = 0; sfx.doorHum(false); drones.clear(); }
function hud() {
  const c = $('#cross'), g = 5 + gun.bloom * 14 + Math.hypot(P.v.x, P.v.z) * 1.5; c.style.opacity = gun.ads > .4 || gun.sprint > .4 || gun.reload ? 0 : 1; [[-1, 0], [1, 0], [0, -1], [0, 1]].forEach(([x, y], i) => { const q = c.children[i].style, L = 8; q.width = x ? L + 'px' : '2px'; q.height = y ? L + 'px' : '2px'; q.left = (x ? (x > 0 ? g : -g - L) : -1) + 'px'; q.top = (y ? (y > 0 ? g : -g - L) : -1) + 'px'; });
  $('#ammo b').textContent = gun.mag; $('#ammo span').textContent = gun.reserve; $('#ammo').classList.toggle('low', gun.mag < 8); $('#hp i').style.transform = `scaleX(${P.hp / 100})`; $('#hp').style.opacity = P.hp > 99 ? 0 : 1;
  if (G.mode === 'team') { $('#mark').style.display = $('#mate').style.display = 'none'; $('#hp').style.opacity = team.dead ? 0 : 1; const z = !!gun.k.scope && gun.ads > .86 && !G.down; $('#scope').classList.toggle('on', z); if (gun.k.scope || team.dead) c.style.opacity = 0; $('#ammo').style.opacity = team.dead ? 0 : 1; return; }
  $('#ammo').style.opacity = 1; $('#scope').classList.remove('on');
  { const q = $('#mate'); if (!net.on || !mate.g.visible) q.style.display = 'none'; else { e1.copy(mate.p).setY(mate.p.y + (mate.down ? .9 : 2.15)).project(camera); let x = e1.x, y = e1.y; if (e1.z > 1) { x = -Math.sign(x || 1) * 2; y = 0; } x = clamp(x, -.92, .92); y = clamp(y, -.8, .8); q.style.display = ''; q.style.transform = `translate(${(x * .5 + .5) * innerWidth}px,${(-y * .5 + .5) * innerHeight}px) translate(-50%,-50%)`; q.classList.toggle('dn', mate.down); q.firstChild.textContent = mate.down ? 'Көмек керек' : 'Серіктес'; q.lastChild.firstChild.style.transform = `scaleX(${mate.hp / 100})`; } }
  const m = $('#mark'), T = G.fight && G.stage < 3 ? null : G.stage < 3 ? BREAKERS[G.stage] : DOOR; if (!T) { m.style.display = 'none'; return; } e1.copy(T).setY(T.y + .9).project(camera); const D = Math.hypot(T.x - P.p.x, T.z - P.p.z); let x = e1.x, y = e1.y; if (e1.z > 1) { x = -Math.sign(x || 1) * 2; y = 0; } x = clamp(x, -.9, .9); y = clamp(y, -.75, .75); m.style.display = D < 2.5 ? 'none' : ''; m.style.transform = `translate(${(x * .5 + .5) * innerWidth}px,${(-y * .5 + .5) * innerHeight}px) translate(-50%,-50%)`; m.children[1].textContent = Math.round(D) + ' м';
}
function matedist() { if (!net.on || !mate.g.visible) return 10; n0.subVectors(mate.eye, camera.position); const l = n0.length(); return n0.dot(d) / l > .85 ? l : 10; }
function cam(dt, raw) {
  const u = post.u; if (G.state === 'menu') { const t = G.time * .05; camera.position.set(-4.6 + Math.sin(t) * .9, 1.25, 7.6 - Math.cos(t * .7) * .4); camera.rotation.set(.1, -.56 + Math.sin(t * .8) * .05, 0); gun.root.visible = false; camera.fov = 52; }
  else {
    gun.root.visible = G.state !== 'dying' && G.state !== 'dead'; const sh = shake.update(raw), ey = eyeS.update(raw); let h = P.h, roll = sh * .012 - (P.v.x * Math.cos(P.yaw) - P.v.z * Math.sin(P.yaw)) * .0028; if (G.state === 'dying' || G.state === 'dead') { const k = smooth(0, .9, G.endT); h = lerp(P.h, .28, k); roll += k * .9; }
    camera.position.set(P.p.x, P.p.y + h + ey * .3, P.p.z); camera.rotation.set(clamp(P.pitch + P.rp, -1.55, 1.55), P.yaw + P.ry, roll); if (G.down) camera.rotation.z += .5; const base = TOUCH ? Math.min(74, 114.6 * Math.atan(1.25 / camera.aspect)) : 74; camera.fov = lerp(base + gun.sprint * 5, base * gun.k.zoom, gun.ads) + punchF.update(raw) * .12; if (G.mode === 'team' && team.spectate(camera)) camera.fov = base;
  }
  camera.updateProjectionMatrix(); camera.updateMatrixWorld(); d.set(0, 0, -1).transformDirection(camera.matrixWorld); sfx.listener(camera.position, d);
  gun.root.visible &&= !G.down && !(gun.k.scope && gun.ads > .86); const on = P.torch && G.state !== 'menu'; torch.intensity = damp(torch.intensity, on ? 95 * lerp(.22, 1, smooth(.6, 9, Math.min(rayWorld(camera.position, d, 10)?.t ?? 10, matedist()))) * (matedist() < 5 ? .45 : 1) : 0, 14, raw); torch.shadow.autoUpdate = torch.intensity > .5; { const w = rayWorld(camera.position, d, 1); torch.position.set(.1, -.09, -clamp((w ? w.t : 1) - .15, .03, .5)).applyMatrix4(camera.matrixWorld); }; torch.target.position.lerp(e1.copy(camera.position).addScaledVector(d, 10), 1 - Math.exp(-22 * raw)); dust.e.value.copy(camera.position); dust.f.value.copy(torch.target.position).sub(camera.position).normalize(); dust.on.value = torch.intensity / 95; dust.t.value = G.time;
  u.t.value = G.time; u.hurt.value = damp(u.hurt.value, 0, 3, raw); u.low.value = damp(u.low.value, G.state === 'menu' ? 0 : smooth(45, 5, P.hp), 5, raw); u.ca.value = u.hurt.value + Math.abs(punchF.x) * .15; G.fade = damp(G.fade, 0, 1.6, raw); u.black.value = G.fade;
}
const PMAX = Math.min(devicePixelRatio, TOUCH ? 1.35 : 1.5), PMIN = TOUCH ? .6 : .7; let W = 0, H = 0, pr = TOUCH ? Math.min(1, PMAX) : PMAX, slow = 0, fast = 0;
function resize() { W = innerWidth; H = innerHeight; camera.aspect = W / H; renderer.setPixelRatio(pr); renderer.setSize(W, H, false); post.size(W, H, pr); dust.H.value = H * pr; }
addEventListener('resize', resize); resize();
const me = { p: V(), v: null, ok: true }, him = { p: null, v: null, ok: true };
function tick(raw) {
  const dt = G.slow > 0 && !net.on ? raw * .25 : raw; G.slow -= raw; if (G.state === 'pause') return; G.time += raw; const tm = G.mode === 'team' && team.on; if (net.tr && !tm) partner(raw);
  if (G.state === 'play') { player(raw); if (tm) team.update(raw); else flow(raw); }
  if (G.state === 'dying') { G.endT += raw; G.fade = smooth(.8, 2, G.endT); if (G.endT > 2) { G.state = 'dead'; document.exitPointerLock?.(); menu('Жарық <br>сөнді', 'Дрон атар алдында линзасын ашады. Сол сәтте линзаға тиген бір оқ жеткілікті, ал броньға төрт оқ кетеді.', 'Қайта көру'); } }
  if (G.state === 'dead') G.fade = 1;
  if (G.state === 'won') { G.endT += raw; post.u.white.value = smooth(0, 1.6, G.endT); if (G.endT > 2 && !G.shown) { G.shown = true; document.exitPointerLock?.(); const t = Math.round(G.t); menu('Таң атты', `Уақыт ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}. Дәлдік ${G.shots ? Math.round(G.hits / G.shots * 100) : 0}%. Жойылған дрон: ${G.kills}, соның ішінде линзаға тигені: ${G.eyes}. Өлім: ${G.deaths}.`, 'Қайта ойнау'); } }
  e2.copy(P.p); e2.y += P.h; if (G.state !== 'menu') { me.p.copy(e2); me.v = P.v; me.ok = !G.down; const men = [me]; if (net.on && mate.g.visible) { him.p = mate.eye; him.v = mate.v; him.ok = !mate.down; men.push(him); } if (!tm) drones.update(dt, men, hurt); } fx.update(dt, H * pr); world.update(raw, G.time, G.state === 'menu' || tm ? -1 : G.stage === 3 ? 3 : G.fight ? -1 : G.stage); cam(dt, raw); if (G.state === 'play') hud();
  sfx.update(G.state === 'play' ? clamp((G.fight || G.stage === 3 ? .55 : 0) + drones.alive * .09, 0, 1) : 0, G.state === 'play' ? P.hp : 100);
}
function draw() { renderer.shadowMap.needsUpdate = true; world.renderMirror(camera); post.render(); }
const team = new Team({ G, P, gun, scene, camera, renderer, world, fx, sfx, key, mouse, net, $, tui, pain, level: () => level, killed: () => { marker(true); sfx.kill(); } });
mode('mission');
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame); const ms = now - last; last = now; if (G.state === 'pause') return; tick(clamp(ms / 1000, .001, .034)); draw();
  // adaptive resolution keeps the frame rate instead of the pixel count
  if (ms < 120 && !document.hidden && !window.__noadapt && G.time > 3) { if (ms > 19.5) { slow++; fast = 0; } else { fast++; slow = Math.max(0, slow - .5); } if (slow > 40 && pr > PMIN) { pr = Math.max(PMIN, pr - .15); slow = 0; resize(); } else if (fast > 420 && pr < PMAX) { pr = Math.min(PMAX, pr + .1); fast = 0; resize(); } }
}
if (location.hash.startsWith('#test')) window.__test = { team, setLevel, quit, hud, pack, net, mate, hits, reset, G, P, gun, drones, world, key, mouse, tick, draw, fx, colliders, camera, renderer, scene, play, BREAKERS, get pr() { return pr; }, set pr(v) { pr = v; resize(); } };
requestAnimationFrame(frame);
openTransport().then(async (tr) => {
  if (!tr) return; net.tr = tr; if (G.state === 'menu') mode(G.mode);
  try { const { url } = await (await fetch('/info')).json(); if (!url || TOUCH) return; const q = qrcode(0, 'M'); q.addData(url); q.make(); $('#net').innerHTML = q.createSvgTag({ cellSize: 4, margin: 8, scalable: true }); const t = document.createElement('p'); t.textContent = 'Телефонмен сканерле. Телефон мен компьютер бір Wi-Fi-да болсын.'; const a = document.createElement('b'); a.textContent = url.replace(/^http:\/\/|\/$/g, ''); t.append(document.createElement('br'), a); $('#net').append(t); } catch { /* address stays in the server log */ }
});

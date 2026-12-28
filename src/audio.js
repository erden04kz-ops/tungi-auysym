// Everything is synthesised with WebAudio: no samples, no loading.
import { clamp, rand } from './util.js';
export class Sfx {
  constructor() { this.ctx = null; this.vol = .8; this.intensity = 0; this.next = 0; this.step = 0; }
  start() {
    if (this.ctx) { this.ctx.resume(); return; } try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* old iOS */ }
    const c = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.master = c.createGain(); this.master.gain.value = this.vol; this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 20000;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = .002; comp.release.value = .16;
    this.master.connect(this.lp).connect(comp).connect(c.destination);
    const n = this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const ir = c.createBuffer(2, c.sampleRate * 2.6, c.sampleRate); // concrete hall: early slaps + dark tail
    for (let ch = 0; ch < 2; ch++) { const b = ir.getChannelData(ch); let lp = 0; for (let i = 0; i < b.length; i++) { const t = i / c.sampleRate; lp += (Math.random() * 2 - 1 - lp) * clamp(.7 * Math.exp(-t * 2.2), .06, 1); b[i] = lp * Math.exp(-t * 2.6) * (t < .012 ? 0 : 1); } for (const t of [.019, .031, .047, .068]) b[(t + ch * .004) * c.sampleRate | 0] += .8; }
    this.rev = c.createConvolver(); this.rev.buffer = ir; const rg = c.createGain(); rg.gain.value = .8; this.rev.connect(rg).connect(this.master);
    const k = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; k[i] = Math.tanh(x * 3.2); } this.curve = k;
    this.ambience();
  }
  setVolume(v) { this.vol = v; if (this.master) this.master.gain.value = v; }
  out(send = .2, pos) {
    const c = this.ctx, g = c.createGain(); let o = g;
    if (pos) { const p = this.pan(pos); g.connect(p); o = p; }
    o.connect(this.master); if (send) { const s = c.createGain(); s.gain.value = send; o.connect(s).connect(this.rev); } return g;
  }
  pan(p) { const n = this.ctx.createPanner(); n.panningModel = this.lite ? 'equalpower' : 'HRTF'; n.distanceModel = 'inverse'; n.refDistance = 3; n.rolloffFactor = 1.1; n.positionX.value = p.x; n.positionY.value = p.y; n.positionZ.value = p.z; return n; }
  env(g, t, a, peak, dec) { g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + dec); }
  burst(dst, { type = 'bandpass', f = 1000, f2, q = .8, a = .001, d = .1, v = 1, at = 0 }) {
    const c = this.ctx, t = c.currentTime + at, s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; s.loop = true;
    b.type = type; b.frequency.setValueAtTime(f, t); if (f2) b.frequency.exponentialRampToValueAtTime(f2, t + d); b.Q.value = q; this.env(g, t, a, v, d); s.connect(b).connect(g).connect(dst); s.start(t, Math.random() * 1.5); s.stop(t + a + d + .02);
  }
  tone(dst, { type = 'sine', f = 200, f2, a = .001, d = .1, v = 1, at = 0 }) {
    const c = this.ctx, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + a + d); this.env(g, t, a, v, d); o.connect(g).connect(dst); o.start(t); o.stop(t + a + d + .02);
  }
  listener(p, f) {
    if (!this.ctx) return; const l = this.ctx.listener;
    if (l.positionX) { l.positionX.value = p.x; l.positionY.value = p.y; l.positionZ.value = p.z; l.forwardX.value = f.x; l.forwardY.value = f.y; l.forwardZ.value = f.z; l.upY.value = 1; l.upX.value = l.upZ.value = 0; }
    else { l.setPosition(p.x, p.y, p.z); l.setOrientation(f.x, f.y, f.z, 0, 1, 0); }
  }
  shot(left, pos, id) {
    if (!this.ctx) return; const o = this.out(id === 'sniper' ? .8 : .42, pos), w = this.ctx.createWaveShaper(); w.curve = this.curve; w.connect(o); o.gain.value = { pistol: .5, smg: .46, sniper: .95 }[id] || .62; const p = rand(.95, 1.05) * ({ pistol: 1.3, smg: 1.18, sniper: .7 }[id] || 1);
    this.burst(w, { type: 'highpass', f: 2600 * p, d: .035, v: 1.1 }); this.burst(w, { f: 1150 * p, f2: 320, q: .5, d: .13, v: 1.3 }); this.burst(w, { type: 'lowpass', f: 520, f2: 90, d: .2, v: 1 });
    this.tone(w, { f: 165 * p, f2: 42, d: .13, v: 1.25 }); this.burst(o, { f: 3900, q: 5, d: .02, v: .25, at: .045 }); this.burst(o, { f: 2500, q: 6, d: .025, v: .2, at: .07 });
    if (left < 6) this.tone(o, { type: 'triangle', f: 1500 + (6 - left) * 190, d: .05, v: .16, at: .03 }); // magazine running dry is audible
  }
  beep(p, f = 1450) { if (this.ctx) this.tone(this.out(.3, p), { type: 'square', f, d: .07, v: .35 }); }
  round(good) { if (!this.ctx) return; const o = this.out(.4); (good ? [392, 523, 659] : [392, 330, 262]).forEach((f, i) => this.tone(o, { type: 'triangle', f, a: .01, d: .3, v: .22, at: i * .14 })); }
  dry() { if (this.ctx) this.burst(this.out(.1), { f: 3000, q: 7, d: .03, v: .5 }); }
  click(f = 2200, v = .4, at = 0) { if (!this.ctx) return; const o = this.out(.12); this.burst(o, { f, q: 4, d: .035, v, at }); this.burst(o, { f: f * .35, q: 3, d: .06, v: v * .8, at }); }
  shell(p) { if (!this.ctx) return; const o = this.out(.25, p); for (const f of [4100, 6300, 7900]) this.tone(o, { f: f * rand(.94, 1.06), d: .07, v: .05 }); }
  impact(p, kind) {
    if (!this.ctx) return; const o = this.out(.25, p);
    if (kind === 'metal') { this.burst(o, { f: 2800, q: 2, d: .05, v: .7 }); const b = rand(380, 620); for (const m of [1, 2.76, 5.4]) this.tone(o, { f: b * m, d: .22 / m + .05, v: .22 / m }); }
    else if (kind === 'wood') this.burst(o, { f: 700, q: 1.6, d: .07, v: .9 });
    else this.burst(o, { f: 1700, f2: 500, d: .08, v: .6 });
  }
  hit(crit) { if (!this.ctx) return; const o = this.out(0); if (crit) { this.tone(o, { type: 'triangle', f: 2100, f2: 1500, d: .09, v: .3 }); this.burst(o, { f: 5200, q: 3, d: .05, v: .4 }); } else this.burst(o, { f: 3300, q: 6, d: .035, v: .5 }); }
  kill() { if (this.ctx) this.tone(this.out(.1), { type: 'triangle', f: 900, f2: 420, d: .16, v: .28, at: .03 }); }
  explode(p, v = 1) { if (!this.ctx) return; const o = this.out(.6, p); o.gain.value = 1.6 * v; this.burst(o, { type: 'lowpass', f: 1500, f2: 60, d: .7, v: 1.5 }); this.tone(o, { f: 95, f2: 28, d: .55, v: 1.5 }); this.burst(o, { f: 3000, d: .1, v: .8 }); for (let i = 0; i < 5; i++) this.tone(o, { type: 'triangle', f: rand(500, 2600), d: .12, v: .1, at: rand(.05, .5) }); }
  charge(p) { if (this.ctx) this.tone(this.out(.25, p), { type: 'sawtooth', f: 240, f2: 1900, a: .55, d: .12, v: .22 }); }
  bolt(p) { if (!this.ctx) return; const o = this.out(.35, p); this.tone(o, { type: 'square', f: 900, f2: 130, d: .13, v: .45 }); this.burst(o, { f: 2000, f2: 400, d: .1, v: .7 }); }
  hurt() { if (!this.ctx) return; const o = this.out(.05); this.burst(o, { type: 'lowpass', f: 420, d: .16, v: 1.5 }); this.tone(o, { f: 120, f2: 48, d: .18, v: .9 }); }
  stepSnd(wet, run) { if (!this.ctx) return; const o = this.out(.14), v = run ? .34 : .2; this.burst(o, { type: 'lowpass', f: rand(260, 420), d: .075, v: v * 1.6 }); this.burst(o, { f: rand(1300, 2300), q: 1, d: .04, v: v * .35, at: .018 }); if (wet) this.burst(o, { f: rand(2600, 4200), f2: 900, d: .15, v: v * .6 }); }
  land(v) { if (this.ctx) this.burst(this.out(.15), { type: 'lowpass', f: 300, d: .13, v: clamp(v * .12, .2, 1) }); }
  power(p) { if (!this.ctx) return; const o = this.out(.7, p); o.gain.value = 1.6; this.burst(o, { type: 'lowpass', f: 900, f2: 90, d: .3, v: 1.4 }); this.tone(o, { f: 70, f2: 38, d: .4, v: 1.3 }); for (let i = 1; i < 4; i++) { this.burst(o, { f: 900, q: 3, d: .06, v: .7, at: i * .45 }); this.tone(o, { type: 'sawtooth', f: 100, a: .05, d: .5, v: .07, at: i * .45 }); } }
  alarm(p) { if (!this.ctx) return; const o = this.out(.6, p); o.gain.value = 1.3; for (let i = 0; i < 4; i++) { this.tone(o, { type: 'square', f: 392, a: .02, d: .42, v: .13, at: i }); this.tone(o, { type: 'square', f: 311, a: .02, d: .42, v: .13, at: i + .5 }); } }
  doorHum(on, p) {
    if (!this.ctx) return; if (on && !this.dh) { const c = this.ctx, o = this.out(.5, p), a = c.createOscillator(), b = c.createBiquadFilter(), s = c.createBufferSource(); a.type = 'sawtooth'; a.frequency.value = 44; b.type = 'lowpass'; b.frequency.value = 260; s.buffer = this.noise; s.loop = true; a.connect(b); s.connect(b); b.connect(o); o.gain.value = .5; a.start(); s.start(); this.dh = [a, s, o]; }
    else if (!on && this.dh) { this.dh[0].stop(); this.dh[1].stop(); this.dh = null; }
  }
  drone(p) { // four slightly detuned rotors
    if (!this.ctx) return null; const c = this.ctx, g = this.out(.12, p), pn = this.pan(p); g.disconnect(); g.connect(pn); pn.connect(this.master); g.gain.value = 0; const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 520; f.Q.value = .6; f.connect(g);
    const os = [92, 95.5, 186, 281].map((h) => { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = h; o.connect(f); o.start(); return [o, h]; });
    return { set: (q, rate, vol) => { const t = c.currentTime; pn.positionX.setTargetAtTime(q.x, t, .03); pn.positionY.setTargetAtTime(q.y, t, .03); pn.positionZ.setTargetAtTime(q.z, t, .03); for (const [o, h] of os) o.frequency.setTargetAtTime(h * rate, t, .06); g.gain.setTargetAtTime(vol, t, .08); }, stop: () => { g.gain.setTargetAtTime(0, c.currentTime, .05); for (const [o] of os) o.stop(c.currentTime + .4); setTimeout(() => pn.disconnect(), 700); } };
  }
  ambience() {
    const c = this.ctx, g = c.createGain(); g.gain.value = .11; g.connect(this.master); g.connect(this.rev);
    for (const f of [41, 41.6, 61.7]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; const l = c.createBiquadFilter(); l.type = 'lowpass'; l.frequency.value = 120; o.connect(l).connect(g); o.start(); }
    const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true; const b = c.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = 3400; b.Q.value = .3; const p = this.pan({ x: 3, y: .5, z: 0 }), rg = c.createGain(); rg.gain.value = .16; s.connect(b).connect(rg).connect(p); p.connect(this.master); s.start();
  }
  update(tension, health) { // sparse pulse that thickens with the fight
    if (!this.ctx || this.ctx.state !== 'running') return; const c = this.ctx; this.intensity += (tension - this.intensity) * .02;
    this.lp.frequency.setTargetAtTime(health < 30 ? 900 + health * 90 : 20000, c.currentTime, .2);
    if (this.next < c.currentTime) this.next = c.currentTime + .05;
    while (this.next < c.currentTime + .15) {
      const i = this.intensity, at = this.next - c.currentTime, s = this.step % 16, o = i > .06 ? this.out(.15) : null;
      if (o) { const n = [41.2, 41.2, 41.2, 49][(this.step >> 4) % 4]; if ([0, 3, 6, 8, 11, 14].includes(s)) { this.tone(o, { type: 'sawtooth', f: n, d: .17, v: .13 * i, at }); this.tone(o, { f: n * 2, d: .15, v: .3 * i, at }); } if (s % 8 === 0) this.tone(o, { f: 110, f2: 38, d: .2, v: .55 * i, at }); if (i > .5 && s % 4 === 2) this.burst(o, { type: 'highpass', f: 7000, d: .04, v: .09 * i, at }); if (i > .6 && s === 12) this.burst(o, { f: 1400, d: .13, v: .2 * i, at }); }
      if (!o && s === 0 && Math.random() < .3) this.tone(this.out(.9), { f: rand(700, 1100), f2: 500, d: .05, v: .035, at }); // distant drip
      this.next += 60 / 112 / 4; this.step++;
    }
  }
}

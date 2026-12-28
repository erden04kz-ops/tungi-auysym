// Two-player link. Everything travels as presence: absolute state, latest wins, so a lost packet heals itself.
export async function openTransport() { // null when opened as a plain file or from a site without the relay (GitHub Pages)
  if (!location.protocol.startsWith('http')) return null;
  const me = 'p' + Array.from(crypto.getRandomValues(new Uint32Array(2)), (n) => n.toString(36)).join(''), P = new Map([[me, { peer: me, sameTab: true, presence: {} }]]); let ws = null, first, linked = false;
  const send = () => { if (ws?.readyState === 1 && ws.bufferedAmount < 32768) { const s = JSON.stringify({ peer: me, presence: P.get(me).presence }); window.__bytes = s.length; ws.send(s); } };
  const ready = new Promise((r) => { first = r; });
  const open = () => {
    ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    ws.onopen = () => { linked = true; first(true); send(); };
    ws.onmessage = ({ data }) => { try { const m = JSON.parse(data); if (m.peer === me) return; if (m.gone) P.delete(m.peer); else P.set(m.peer, { peer: m.peer, sameTab: false, presence: m.presence || {} }); } catch { /* ignore */ } };
    ws.onclose = () => { first(false); for (const k of [...P.keys()]) if (k !== me) P.delete(k); if (linked) setTimeout(open, 1000); };
  };
  open(); if (!await ready) return null;
  return { presence(p) { const o = { ...P.get(me).presence, ...p }; for (const k in o) if (o[k] === null) delete o[k]; P.get(me).presence = o; send(); }, peers: () => [...P.values()] };
}
export class Net {
  constructor(tr) { this.tr = tr; this.state = 'idle'; this.mate = null; this.host = true; this.next = 0; }
  get on() { return this.state === 'on'; }
  seek() { this.state = 'wait'; this.w = null; this.tr.presence({ co: 1, w: null, s: null }); }
  leave() { this.state = 'idle'; this.mate = null; this.host = true; this.tr?.presence({ co: null, w: null, s: null }); }
  update(now, pack) { // returns 'paired' | 'lost' | undefined
    if (this.state === 'idle') return; const all = this.tr.peers(), me = all.find((p) => p.sameTab)?.peer; if (!me) return;
    const others = all.filter((p) => !p.sameTab && p.kind !== 'agent' && p.presence?.co === 1);
    if (this.state === 'wait') {
      let t = others.find((p) => p.presence.w === me);
      if (!t) { const free = [me, ...others.filter((p) => !p.presence.w).map((p) => p.peer)].sort(), i = free.indexOf(me) ^ 1; t = others.find((p) => p.peer === free[i]); }
      const w = t?.peer ?? null; if (w !== this.w) { this.w = w; this.tr.presence({ w }); }
      if (t && t.presence.w === me) { this.state = 'on'; this.id = t.peer; this.host = me < t.peer; this.seen = now; this.stamp = null; this.mate = null; return 'paired'; }
      return;
    }
    const m = others.find((p) => p.peer === this.id && p.presence.w === me), s = m?.presence.s;
    if (s && typeof s === 'object' && s.t !== this.stamp) { this.stamp = s.t; this.seen = now; this.mate = s; this.fresh = true; }
    if (now - this.seen > (m ? 9 : 4)) { this.leave(); return 'lost'; }
    if (now >= this.next) { this.next = now + .05; this.tr.presence({ s: pack() }); }
  }
}
export const num = (v, a = -100, b = 100) => { v = +v; return v >= a && v <= b ? v : v > b ? b : a > 0 ? a : v < a ? a : 0; };
export const r2 = (v) => Math.round(v * 100) / 100;

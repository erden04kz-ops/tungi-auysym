// Serves the game to the local network and relays player state between phones. No files other than the game are exposed.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { WebSocketServer } from 'ws';
const PORT = 5180, page = new URL('./dist/index.html', import.meta.url);
const lan = () => { const a = Object.entries(networkInterfaces()).flatMap(([n, l]) => l.filter((i) => i.family === 'IPv4' && !i.internal).map((i) => [n, i.address])); return (a.find(([n, i]) => /^en\d/.test(n) && /^(192\.168|10\.|172\.(1[6-9]|2\d|3[01]))/.test(i)) || a.find(([, i]) => /^(192\.168|10\.|172\.)/.test(i)))?.[1]; };
const http = createServer((q, r) => {
  const p = q.url.split('?')[0];
  if (p === '/') { r.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); r.end(readFileSync(page)); }
  else if (p === '/info') { const ip = lan(); r.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }); r.end(JSON.stringify({ url: ip ? `http://${ip}:${PORT}/` : null })); }
  else { r.writeHead(404); r.end(); }
});
const wss = new WebSocketServer({ noServer: true, maxPayload: 8192 }), peers = new Map();
http.on('upgrade', (q, s, h) => { // only pages served from here may connect
  let ok = false; try { ok = new URL(q.headers.origin).host === q.headers.host; } catch { /* no origin */ }
  if (q.url !== '/ws' || !ok || wss.clients.size >= 12) return s.destroy(); wss.handleUpgrade(q, s, h, (w) => wss.emit('connection', w));
});
const cast = (from, m) => { for (const w of wss.clients) if (w !== from && w.readyState === 1 && w.bufferedAmount < 65536) w.send(m); };
wss.on('connection', (w) => {
  w.alive = true; w.on('pong', () => { w.alive = true; }); w.on('error', () => {}); for (const m of peers.values()) w.send(m);
  w.on('message', (d) => { try { const m = JSON.parse(d); if (typeof m.peer !== 'string' || m.peer.length > 32 || typeof m.presence !== 'object') return; w.id ??= m.peer; if (m.peer !== w.id) return; const s = JSON.stringify({ peer: w.id, presence: m.presence }); peers.set(w.id, s); cast(w, s); } catch { /* ignore malformed input */ } });
  w.on('close', () => { if (w.id && ![...wss.clients].some((o) => o !== w && o.id === w.id)) { peers.delete(w.id); cast(w, JSON.stringify({ peer: w.id, gone: 1 })); } });
});
setInterval(() => { for (const w of wss.clients) { if (!w.alive) { w.terminate(); continue; } w.alive = false; w.ping(); } }, 4000);
http.listen(PORT, '0.0.0.0', () => console.log(`Mac: http://localhost:${PORT}/\nTelefon: http://${lan()}:${PORT}/`));

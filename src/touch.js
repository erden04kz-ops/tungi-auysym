// On-screen controls: floating stick on the left half, drag-to-look on the right half; the fire button also aims while held.
import { clamp } from './util.js';
export const TOUCH = matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints > 1 && !matchMedia('(any-pointer: fine)').matches) || location.hash.includes('touch');
const I = { fire: '<circle cx="12" cy="12" r="3.2" fill="currentColor"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>', ads: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/>', reload: '<path d="M19 12a7 7 0 1 1-2.2-5.1M19 3v5h-5"/>', jump: '<path d="M5 13l7-7 7 7M12 6v13"/>', crouch: '<path d="M5 11l7 7 7-7M12 18V5"/>', torch: '<path d="M7 4h10l-2 6v10H9V10zM9 10h6"/>', swap: '<path d="M4 8h13M13 4l4 4-4 4M20 16H7M11 12l-4 4 4 4"/>', pause: '<path d="M8 5v14M16 5v14"/>' };
export function touchUI(cb) {
  if (!TOUCH) return { show() {}, use() {}, ads() {} };
  document.documentElement.classList.add('touch');
  const el = document.createElement('div'); el.id = 'tc';
  el.innerHTML = '<div id="stick"><i></i></div>' + Object.keys(I).map((k) => `<button data-b="${k}" aria-label="${k}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${I[k]}</svg></button>`).join('') + '<button data-b="use" aria-label="use"></button>';
  document.body.insertBefore(el, document.getElementById('menu'));
  const stick = el.querySelector('#stick'), knob = stick.firstChild, use = el.querySelector('[data-b=use]'), fing = new Map(), R = 52; let move = null;
  const endMove = () => { move = null; cb.move(0, 0, false); knob.style.transform = ''; stick.style.cssText = ''; stick.classList.remove('run'); };
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault(); const b = e.target.closest('[data-b]')?.dataset.b; try { el.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
    if (b) { cb.press(b, true); e.target.closest('[data-b]').classList.add('on'); fing.set(e.pointerId, { b, look: b === 'fire', x: e.clientX, y: e.clientY }); return; }
    if (e.clientX < innerWidth * .45 && !move) { move = { id: e.pointerId, x: e.clientX, y: e.clientY }; stick.style.left = e.clientX + 'px'; stick.style.top = e.clientY + 'px'; stick.style.bottom = 'auto'; fing.set(e.pointerId, { stick: true }); }
    else fing.set(e.pointerId, { look: true, x: e.clientX, y: e.clientY });
  });
  el.addEventListener('pointermove', (e) => {
    const f = fing.get(e.pointerId); if (!f) return;
    if (f.stick) { const dx = e.clientX - move.x, dy = e.clientY - move.y, l = Math.hypot(dx, dy), k = l > R ? R / l : 1, run = l > R * 1.35 && dy < -Math.abs(dx) * .7; knob.style.transform = `translate(${dx * k}px,${dy * k}px)`; stick.classList.toggle('run', run); const m = clamp((l - 7) / (R - 7), 0, 1) / (l || 1); cb.move(dx * m, -dy * m, run); }
    else if (f.look) { cb.look(e.clientX - f.x, e.clientY - f.y); f.x = e.clientX; f.y = e.clientY; }
  });
  const up = (e) => { const f = fing.get(e.pointerId); if (!f) return; fing.delete(e.pointerId); if (f.stick) endMove(); if (f.b) { cb.press(f.b, false); el.querySelector(`[data-b=${f.b}]`).classList.remove('on'); } };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('contextmenu', (e) => e.preventDefault());
  return {
    show(v) { el.classList.toggle('show', v); if (!v) { for (const f of fing.values()) if (f.b) { cb.press(f.b, false); el.querySelector(`[data-b=${f.b}]`).classList.remove('on'); } fing.clear(); endMove(); } },
    use(t) { if (use.textContent !== t) use.textContent = t; use.classList.toggle('vis', !!t); }, ads(v) { el.querySelector('[data-b=ads]').classList.toggle('lit', v); },
  };
}

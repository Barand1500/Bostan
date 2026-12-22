import { useEffect } from 'react';

/*
 * Fareyle gezinirken çerçeve ışığı: imlecin olduğu yerde çerçeve maviye parlar,
 * ışık komşu kartların yakın kenarlarına da hafifçe vurur.
 * Tek dinleyici; yalnızca imlecin altındaki kart ve iki komşusu güncellenir (kart sayısından bağımsız).
 * Dokunmatik ekranlarda çalışmaz; orada odak ve sepetteki ürün sabit çerçeveyle gösterilir.
 */
const glowOf = (el) => (el ? (el.hasAttribute('data-glow') ? el : el.querySelector('[data-glow]')) : null);

export default function useSpotlight(ref) {
  useEffect(() => {
    const root = ref.current;
    if (!root || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return undefined;
    let lit = new Set();
    let raf = 0;
    let px = 0;
    let py = 0;
    let target = null;

    const paint = () => {
      raf = 0;
      const next = new Set();
      if (target) {
        next.add(target);
        const cell = target.closest('[data-pid]') || target;
        [cell.previousElementSibling, cell.nextElementSibling].forEach(n => { const g = glowOf(n); if (g) next.add(g); });
      } else {
        lit.forEach(el => { if (el.isConnected) next.add(el); });
      }
      next.forEach(el => {
        const r = el.getBoundingClientRect();
        el.style.setProperty('--gx', `${Math.round(px - r.left)}px`);
        el.style.setProperty('--gy', `${Math.round(py - r.top)}px`);
        el.style.setProperty('--go', '1');
      });
      lit.forEach(el => { if (!next.has(el)) el.style.setProperty('--go', '0'); });
      lit = next;
    };
    const onMove = (e) => {
      px = e.clientX;
      py = e.clientY;
      target = e.target.closest?.('[data-glow]') || null;
      if (target && !root.contains(target)) target = null;
      if (!raf) raf = requestAnimationFrame(paint);
    };
    const onLeave = () => {
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      lit.forEach(el => el.style.setProperty('--go', '0'));
      lit = new Set();
      target = null;
    };
    root.addEventListener('pointermove', onMove, { passive: true });
    root.addEventListener('pointerleave', onLeave);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      root.removeEventListener('pointermove', onMove);
      root.removeEventListener('pointerleave', onLeave);
    };
  }, [ref]);
}

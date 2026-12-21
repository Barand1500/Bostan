import { useEffect } from 'react';

/*
 * 2.5D karo: fare karonun üstündeyken karo, elde tutulan bir nesne gibi imlecin altına doğru eğilir;
 * fotoğraf karonun üstünde süzülür, ışık imleci izler. Bırakınca yaylanarak yerine döner.
 *
 * - Tek dinleyici kök öğede durur; React durumu yok (kartlar yeniden çizilmez).
 * - Yalnızca üstündeki karoya (ve yerine dönmekte olanlara) CSS değişkeni yazılır: --tx, --ty (−1…1), --tz (0…1).
 *   Duran karoda dönüşüm yoktur; yüzlerce karo için ayrı katman açılmaz.
 * - Sepet düğmesinin durduğu alt şeritte ve herhangi bir düğmenin üstünde karo düzdür (tıklanacak şey kıpırdamaz);
 *   miktar yazılırken hiç oynamaz.
 * - Dokunmatik ekranda ve "hareketi azalt" tercihinde hiç bağlanmaz.
 */
const FOLLOW = 70;          // ms — imleci izleme gecikmesi (ağırlık hissi)
const K = 170, C = 16.5;    // bırakınca yay: küçük bir taşma ile ~yarım saniyede durur
const BAND = 64;            // px — karonun altındaki sepet düğmesi şeridi: burada eğim tam sıfır
const RAMP = 72;            // px — şeridin üstünde eğimin yeniden tam güce çıktığı mesafe
const clamp = (n) => Math.max(-1, Math.min(1, n));

export default function useTilt(rootRef) {
  useEffect(() => {
    const root = rootRef.current;
    if (!root || typeof window === 'undefined' || !window.matchMedia) return undefined;
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    const live = new Map(); // karo → { x, y, z, vx, vy, vz, tx, ty, held }
    let active = null;
    let box = null;
    let raf = 0;
    let last = 0;

    const write = (el, s) => {
      el.style.setProperty('--tx', s.x.toFixed(3));
      el.style.setProperty('--ty', s.y.toFixed(3));
      el.style.setProperty('--tz', s.z.toFixed(3));
    };
    const rest = (el) => {
      el.removeAttribute('data-tilt');
      el.style.removeProperty('--tx');
      el.style.removeProperty('--ty');
      el.style.removeProperty('--tz');
      live.delete(el);
    };

    const frame = (now) => {
      raf = 0;
      const dt = Math.min(32, Math.max(1, now - last));
      last = now;
      let busy = false;
      live.forEach((s, el) => {
        if (!el.isConnected) { live.delete(el); return; }
        if (s.held) {
          const a = 1 - Math.exp(-dt / FOLLOW);
          const nx = s.x + (s.tx - s.x) * a;
          const ny = s.y + (s.ty - s.y) * a;
          const nz = s.z + (s.tz - s.z) * a;
          s.vx = (nx - s.x) / dt * 1000; s.vy = (ny - s.y) / dt * 1000; s.vz = (nz - s.z) / dt * 1000;
          s.x = nx; s.y = ny; s.z = nz;
          if (Math.abs(s.tx - s.x) > .002 || Math.abs(s.ty - s.y) > .002 || Math.abs(s.tz - s.z) > .002) busy = true;
        } else {
          const h = dt / 1000;
          s.vx += (-K * s.x - C * s.vx) * h; s.x += s.vx * h;
          s.vy += (-K * s.y - C * s.vy) * h; s.y += s.vy * h;
          s.vz += (-K * s.z - C * s.vz) * h; s.z = Math.max(0, s.z + s.vz * h);
          const still = Math.abs(s.x) + Math.abs(s.y) + s.z < .004 && Math.abs(s.vx) + Math.abs(s.vy) + Math.abs(s.vz) < .05;
          if (still) { rest(el); return; }
          busy = true;
        }
        write(el, s);
      });
      if (busy) raf = requestAnimationFrame(frame);
    };
    const kick = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } };

    // Eğilmiş karoyu ölçmek titretir: dönüşümsüz kartın kutusu + karonun yerleşim yüksekliği okunur
    const measure = (tile) => {
      const r = tile.parentElement.getBoundingClientRect();
      return { l: r.left, t: r.top, w: r.width || 1, h: tile.offsetHeight || 1 };
    };
    const release = () => {
      if (!active) return;
      const s = live.get(active);
      if (s) s.held = false;
      active = null;
      box = null;
      kick();
    };

    const onMove = (e) => {
      if (e.pointerType === 'touch') return;
      const tile = e.target.closest ? e.target.closest('.cp-tile') : null;
      if (!tile || !root.contains(tile)) { release(); return; }
      if (tile !== active) {
        release();
        active = tile;
        box = measure(tile);
        let s = live.get(tile);
        if (!s) { s = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, tx: 0, ty: 0, held: true }; live.set(tile, s); }
        s.held = true;
        write(tile, s);
        tile.setAttribute('data-tilt', '');
      }
      const s = live.get(tile);
      // Tıklanacak şeyin üstünde (sepet şeridi, düğmeler) ve miktar yazılırken karo düz durur
      const fromBottom = box.t + box.h - e.clientY;
      const typing = tile.contains(document.activeElement) && document.activeElement.tagName === 'INPUT';
      const onControl = !!e.target.closest('button, input, a');
      const calm = typing || onControl ? 0 : Math.max(0, Math.min(1, (fromBottom - BAND) / RAMP));
      s.tz = calm;
      s.tx = clamp(((e.clientX - box.l) / box.w - .5) * 2) * calm;
      s.ty = clamp(((e.clientY - box.t) / box.h - .5) * 2) * calm;
      kick();
    };

    root.setAttribute('data-tiltable', '');
    root.addEventListener('pointermove', onMove, { passive: true });
    root.addEventListener('pointerleave', release, { passive: true });
    window.addEventListener('scroll', release, { passive: true });
    window.addEventListener('blur', release);
    return () => {
      root.removeAttribute('data-tiltable');
      root.removeEventListener('pointermove', onMove);
      root.removeEventListener('pointerleave', release);
      window.removeEventListener('scroll', release);
      window.removeEventListener('blur', release);
      if (raf) cancelAnimationFrame(raf);
      [...live.keys()].forEach(rest);
    };
  }, [rootRef]);
}

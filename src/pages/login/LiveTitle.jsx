import { useEffect, useRef } from 'react';
import { hasFinePointer, reducedMotion } from './helpers';

/*
 * "Yaşayan" başlık: harfler fareye yaklaştıkça kalınlaşır (değişken font, wght ekseni).
 * Fare yokken (telefon ya da fare uzun süre durunca) harflerin üstünden yavaş bir dalga geçer.
 * Düzen kaymasın diye ağırlık aralığı dar tutulur (560 → 800).
 */
const W_MIN = 560;
const W_MAX = 800;
const REACH = 240; // px: farenin etki yarıçapı
const IDLE_MS = 2600; // fare bu kadar durursa dalgaya dönülür

const Letters = ({ text, from }) =>
  [...text].map((ch, i) => (
    <span className="lx-ch" style={{ '--i': from + i }} key={i}>{ch === ' ' ? '\u00A0' : ch}</span>
  ));

export default function LiveTitle({ paused = false }) {
  const root = useRef(null);
  const pausedRef = useRef(paused);
  useEffect(() => { pausedRef.current = paused; }, [paused]);

  useEffect(() => {
    const el = root.current;
    if (!el || reducedMotion()) return undefined;
    const chars = [...el.querySelectorAll('.lx-ch')];
    const cur = chars.map(() => 700);
    const fine = hasFinePointer();
    const pointer = { x: -9999, y: -9999, t: 0 };
    let raf = 0;
    let last = 0;

    const onMove = (e) => { pointer.x = e.clientX; pointer.y = e.clientY; pointer.t = performance.now(); };
    const onLeave = () => { pointer.t = 0; };
    if (fine) {
      window.addEventListener('pointermove', onMove, { passive: true });
      document.addEventListener('pointerleave', onLeave);
    }

    const frame = (now) => {
      raf = requestAnimationFrame(frame);
      if (pausedRef.current || document.hidden) return;
      const following = fine && pointer.t && now - pointer.t < IDLE_MS;
      if (!following && now - last < 33) return; // dalga modunda ~30 fps yeter
      last = now;

      const rects = chars.map((c) => c.getBoundingClientRect()); // önce hepsini oku, sonra yaz
      chars.forEach((c, i) => {
        let target;
        if (following) {
          const dx = rects[i].left + rects[i].width / 2 - pointer.x;
          const dy = rects[i].top + rects[i].height / 2 - pointer.y;
          const near = Math.exp(-((dx * dx + dy * dy) / (REACH * REACH)));
          target = W_MIN + (W_MAX - W_MIN) * near;
        } else {
          const wave = 0.5 + 0.5 * Math.sin(now / 900 - i * 0.55);
          target = W_MIN + (W_MAX - W_MIN) * (0.35 + 0.65 * wave * wave);
        }
        cur[i] += (target - cur[i]) * (following ? 0.22 : 0.1);
        c.style.setProperty('--w', cur[i].toFixed(1));
      });
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerleave', onLeave);
    };
  }, []);

  return (
    <h2 className="lx-title" ref={root} aria-label="Size özel fiyatlar hazır.">
      <span className="lx-line" aria-hidden="true"><Letters text="Size özel" from={0} /></span>
      <span className="lx-line" aria-hidden="true"><Letters text="fiyatlar" from={9} /></span>
      <span className="lx-line lx-line-serif" aria-hidden="true">
        <span className="lx-hl"><i className="lx-hl-bar" /><em>hazır.</em></span>
      </span>
    </h2>
  );
}

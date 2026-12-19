import { useEffect, useRef } from 'react';
import { hasFinePointer, priceText, reducedMotion } from './helpers';

/*
 * Alt şerit: gerçek ürün ve fiyatlar dev, içi boş (kontur) yazıyla akar.
 * Üstünde gezen bir "mercek" altında yazılar vurgu rengiyle dolar.
 * Fare şeride yakınsa mercek fareyi izler; değilse kendi kendine gezinir.
 */

const Item = ({ p }) => (
  <span className="lx-ti">
    {p.image && <img className="lx-ti-img" src={p.image} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.display = 'none'; }} />}
    <span className="lx-ti-name">{p.name}</span>
    <span className="lx-ti-price">{priceText(p)}{p.unit && <small>/{p.unit}</small>}</span>
    <i className="lx-ti-sep" aria-hidden="true" />
  </span>
);

// Kayan şerit: içerik iki kez yazılır, -%50 kaydırılınca kesintisiz döner
function Track({ items, seconds }) {
  return (
    <div className="lx-track" style={{ '--dur': `${seconds}s` }}>
      {[0, 1].map((copy) => (
        <div className="lx-track-half" key={copy} aria-hidden={copy ? 'true' : undefined}>
          {items.map((p, i) => <Item key={`${p.id}-${i}`} p={p} />)}
        </div>
      ))}
    </div>
  );
}

export default function Ticker({ items }) {
  const root = useRef(null);

  // Mercek: fare şeride yakınken fareyi, değilken yavaşça sağa sola gezinen bir noktayı izler
  useEffect(() => {
    const el = root.current;
    if (!el || reducedMotion()) return undefined;
    const fine = hasFinePointer();
    const pointer = { x: 0, y: 0, t: 0 };
    let sx = -400;
    let raf = 0;

    const onMove = (e) => { pointer.x = e.clientX; pointer.y = e.clientY; pointer.t = performance.now(); };
    if (fine) window.addEventListener('pointermove', onMove, { passive: true });

    const frame = (now) => {
      raf = requestAnimationFrame(frame);
      if (document.hidden) return;
      const r = el.getBoundingClientRect();
      const near = fine && pointer.t && now - pointer.t < 2600 && pointer.y > r.top - 140 && pointer.y < r.bottom + 140;
      const target = near ? pointer.x - r.left : r.width * (0.5 + 0.38 * Math.sin(now / 2600));
      sx += (target - sx) * (near ? 0.2 : 0.04);
      el.style.setProperty('--sx', `${sx.toFixed(1)}px`);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('pointermove', onMove); };
  }, []);

  const seconds = Math.max(40, items.length * 7);

  return (
    <section className="lx-ticker" ref={root} aria-label="Güncel ürün fiyatları">
      <div className="lx-row">
        <div className="lx-layer lx-layer-base"><Track items={items} seconds={seconds} /></div>
        <div className="lx-layer lx-layer-fill" aria-hidden="true"><Track items={items} seconds={seconds} /></div>
      </div>
    </section>
  );
}

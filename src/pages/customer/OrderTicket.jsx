import { useEffect, useRef } from 'react';
import { Ico } from './icons';
import { Money } from './Items';
import Barcode from './Barcode';

/*
 * Sipariş gönderilince: fiş bir yazıcının ağzından iner, mavi-beyaz konfeti bir kez yağar.
 * Fişin altındaki barkod sipariş numarasıdır (yönetici sipariş ekranında okutunca bulur).
 */
function rain(canvas) {
  if (!canvas || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {};
  const g = canvas.getContext('2d');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = (canvas.width = Math.round(window.innerWidth * dpr));
  const H = (canvas.height = Math.round(window.innerHeight * dpr));
  const colors = ['#4f63e0', '#2f3fb8', '#8ea0f5', '#c9d3fb', '#ffffff', '#6f82ee'];
  let seed = 7;
  const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const parts = Array.from({ length: 160 }, (_, i) => ({
    x: r() * W,
    y: -r() * H * 0.6 - 20 * dpr,
    w: (6 + r() * 7) * dpr,
    h: (3 + r() * 4) * dpr,
    vx: (r() - 0.5) * 1.6 * dpr,
    vy: (2.2 + r() * 3.2) * dpr,
    a: r() * Math.PI,
    va: (r() - 0.5) * 0.24,
    sway: r() * Math.PI * 2,
    c: colors[i % colors.length],
  }));
  const t0 = performance.now();
  const LIFE = 2600;
  const FADE = 700;
  let raf = 0;
  const frame = (now) => {
    const t = now - t0;
    g.clearRect(0, 0, W, H);
    g.globalAlpha = t > LIFE ? Math.max(0, 1 - (t - LIFE) / FADE) : 1;
    for (const p of parts) {
      p.sway += 0.07;
      p.x += p.vx + Math.sin(p.sway) * 0.7 * dpr;
      p.y += p.vy;
      p.a += p.va;
      g.save();
      g.translate(p.x, p.y);
      g.rotate(p.a);
      g.scale(1, Math.cos(p.sway * 1.3));
      g.fillStyle = p.c;
      g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      if (p.c === '#ffffff') { g.strokeStyle = '#c9d3fb'; g.lineWidth = dpr; g.strokeRect(-p.w / 2, -p.h / 2, p.w, p.h); }
      g.restore();
    }
    if (t < LIFE + FADE) raf = requestAnimationFrame(frame);
    else g.clearRect(0, 0, W, H);
  };
  raf = requestAnimationFrame(frame);
  return () => cancelAnimationFrame(raf);
}

const when = (iso) => {
  const d = new Date(iso);
  return `${d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', year: 'numeric' })} · ${d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}`;
};

export default function OrderTicket({ order, siteName, onClose }) {
  const canvasRef = useRef(null);
  const btnRef = useRef(null);

  useEffect(() => {
    const stop = rain(canvasRef.current);
    const t = setTimeout(() => btnRef.current?.focus({ preventScroll: true }), 900);
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => { stop(); clearTimeout(t); document.removeEventListener('keydown', onKey); };
  }, [onClose]);

  const wa = order.kanal === 'whatsapp';
  return (
    <div className="cp-layer cp-layer-ticket" role="dialog" aria-modal="true" aria-label="Sipariş gönderildi">
      <div className="cp-scrim is-light" onClick={onClose} />
      <canvas className="cp-confetti" ref={canvasRef} aria-hidden="true" />
      <div className="cp-printer">
        <div className="cp-slot" aria-hidden="true" />
        <div className="cp-ticket-clip">
          <article className="cp-ticket">
            <div className="cp-ticket-top">
              <span className="cp-ok" aria-hidden="true">
                <svg viewBox="0 0 48 48" width="48" height="48"><circle cx="24" cy="24" r="21" /><path d="M14.5 24.5l6.5 6.5 13-13" /></svg>
              </span>
              <h2>{wa ? 'Siparişiniz hazır' : 'Siparişiniz gönderildi'}</h2>
              <p>{wa ? "WhatsApp'ta Gönder'e basmanız yeterli" : siteName}</p>
            </div>
            <dl className="cp-ticket-rows">
              <div><dt>Sipariş no</dt><dd className="is-mono">#{order.no}</dd></div>
              <div className="is-end"><dt>Tutar</dt><dd><Money n={order.total} /></dd></div>
              <div><dt>Tarih</dt><dd>{when(order.at)}</dd></div>
              <div className="is-end"><dt>Kalem</dt><dd>{order.count}</dd></div>
              <div><dt>Kanal</dt><dd>{wa ? 'WhatsApp' : 'E-posta'}</dd></div>
              {order.saving > 0.004 && <div className="is-end is-save"><dt>İndirim</dt><dd><Money n={order.saving} /></dd></div>}
            </dl>
            <div className="cp-ticket-code">
              <Barcode code={String(order.no)} unit={2} height={104} label={`Sipariş numarası ${order.no}`} />
              <span>{String(order.no).split('').join(' ')}</span>
            </div>
          </article>
        </div>
      </div>
      <div className="cp-ticket-actions">
        {order.waUrl && <a className="cp-cta is-soft" href={order.waUrl} target="_blank" rel="noreferrer"><Ico.whatsapp size={18} /> WhatsApp'ı aç</a>}
        <button type="button" className="cp-cta" ref={btnRef} onClick={onClose}>Alışverişe dön</button>
      </div>
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import { Ico } from './icons';

export function VitrinBanner({ products, deals, onDeals, onNewest }) {
  const offers = !!deals?.size;
  const photos = [];
  for (const p of products) {
    if (p.image && (!offers || deals.has(p.id)) && !photos.includes(p.image)) photos.push(p.image);
    if (photos.length === 3) break;
  }
  return (
    <section className="cp-showcase">
      <div>
        <small>{offers ? 'Size özel fiyatlar' : 'Ürün kataloğu'}</small>
        <h2>{offers ? `${deals.size} üründe avantajlı fiyat` : 'Mağazaya yeni gelenler'}</h2>
        <button type="button" onClick={offers ? onDeals : onNewest}>
          {offers ? 'Fırsatları gör' : 'En yenileri göster'} <Ico.chev size={16} />
        </button>
      </div>
      <div className="cp-display" aria-hidden="true">
        <Ico.basket size={86} />
        {photos.map(src => <img key={src} src={src} alt="" onError={e => { e.currentTarget.hidden = true; }} />)}
      </div>
    </section>
  );
}

function Shelf({ children, label }) {
  const ref = useRef(null);
  const [edges, setEdges] = useState({ start: true, end: true });
  const move = dir => {
    const el = ref.current;
    const step = el.firstElementChild.offsetWidth + parseFloat(getComputedStyle(el).gap);
    el.scrollBy({ left: dir * step });
  };
  useEffect(() => {
    const el = ref.current;
    const update = () => {
      const start = el.scrollLeft < 1;
      const end = el.scrollWidth - el.clientWidth - el.scrollLeft < 1;
      setEdges(prev => prev.start === start && prev.end === end ? prev : { start, end });
    };
    const wheel = e => {
      if (!e.cancelable || e.ctrlKey || e.shiftKey || e.deltaX || !e.deltaY || e.target.closest('.cp-kunye')) return;
      const remaining = el.scrollWidth - el.clientWidth - el.scrollLeft;
      if (e.deltaY > 0 ? remaining < 1 : el.scrollLeft < 1) return;
      e.preventDefault();
      move(Math.sign(e.deltaY));
    };
    const observer = new ResizeObserver(update);
    observer.observe(el);
    el.addEventListener('scroll', update);
    el.addEventListener('wheel', wheel, { passive: false });
    return () => {
      observer.disconnect();
      el.removeEventListener('scroll', update);
      el.removeEventListener('wheel', wheel);
    };
  }, [children.length]);

  return (
    <div className="cp-shelf" role="group" aria-label={label}>
      <div ref={ref} className="cp-shelf-track">{children}</div>
      {!(edges.start && edges.end) && (
        <div className="cp-shelf-nav">
          <button type="button" disabled={edges.start} aria-label="Önceki ürün" onClick={() => move(-1)}><Ico.chev size={17} /></button>
          <button type="button" disabled={edges.end} aria-label="Sonraki ürün" onClick={() => move(1)}><Ico.chev size={17} /></button>
        </div>
      )}
    </div>
  );
}

export function CatalogGrid({ shelf, children, resetKey, label }) {
  if (!shelf) return <div className="cp-grid">{children}</div>;
  // Uzun reyonları bölerek dikey sayfalama ve yatay gezinmeyi birlikte koru.
  const rows = [];
  for (let i = 0; i < children.length; i += 12) {
    rows.push(<Shelf key={`${resetKey}:${i}`} label={label}>{children.slice(i, i + 12)}</Shelf>);
  }
  return rows;
}

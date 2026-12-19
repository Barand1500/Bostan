import { useState } from 'react';

/*
 * Alt şerit: gerçek ürünler ve fiyatları, cam görünümlü beyaz kartlar halinde yavaşça akar.
 * Solda sabit "Bugünün fiyatları" etiketi, kenarlarda yumuşak solma. Üzerine gelince durur.
 * Masaüstünde ekranın altında, mobilde (alttan açılan giriş sayfası yer kapladığı için) en üstte durur.
 */

const fmt = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const priceText = (p) => (p.pbSembol && p.pbSembol !== '₺' ? `${p.pbSembol}${fmt.format(p.price)}` : `${fmt.format(p.price)} ₺`);

function Thumb({ p }) {
  const [broken, setBroken] = useState(false);
  if (p.image && !broken) {
    return <img className="lx-st-img" src={p.image} alt="" loading="lazy" onError={() => setBroken(true)} />;
  }
  return <span className="lx-st-img lx-st-ph" aria-hidden="true">{(p.name || '?').charAt(0).toLocaleUpperCase('tr-TR')}</span>;
}

function Item({ p }) {
  return (
    <span className="lx-st-item">
      <Thumb p={p} />
      <span className="lx-st-name">{p.name}</span>
      <span className="lx-st-price">{priceText(p)}{p.unit && <small>/{p.unit}</small>}</span>
    </span>
  );
}

export default function Strip({ items }) {
  if (!items.length) return null;
  const seconds = Math.max(36, items.length * 5);
  return (
    <section className="lx-strip" aria-label="Güncel ürün fiyatları">
      <div className="lx-st-tag"><i aria-hidden="true" /> <span className="lx-st-long">Bugünün fiyatları</span><span className="lx-st-short">Fiyatlar</span></div>
      <div className="lx-st-view">
        <div className="lx-st-track" style={{ '--dur': `${seconds}s` }}>
          {[0, 1].map((copy) => (
            <div className="lx-st-half" key={copy} aria-hidden={copy ? 'true' : undefined}>
              {items.map((p, i) => <Item key={`${p.id}-${i}`} p={p} />)}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

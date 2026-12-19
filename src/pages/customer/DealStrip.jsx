import { memo, useState } from 'react';
import { fmtNum, swatch } from './pricing';
import { Ico } from './icons';

/*
 * Üst bandın altında yavaşça akan "Size özel" şeridi.
 * Yalnızca indirimli ürün varsa çizilir; bir ürüne dokunulunca ürün kartına gidilir.
 * Kesintisiz döngü için liste iki kez yazılır (ikincisi ekran okuyuculardan gizli).
 */
function Thumb({ item }) {
  const [broken, setBroken] = useState(false);
  if (item.image && !broken) return <img src={item.image} alt="" loading="lazy" onError={() => setBroken(true)} />;
  return <span className="cp-ph" style={{ '--sw': swatch(item.name) }}>{item.name.charAt(0).toLocaleUpperCase('tr-TR')}</span>;
}

function Row({ items, onPick, hidden }) {
  return (
    <ul className="cp-strip-set" aria-hidden={hidden || undefined}>
      {items.map(it => (
        <li key={it.id}>
          <button type="button" className="cp-strip-item" onClick={() => onPick(it.id)} tabIndex={hidden ? -1 : 0}>
            <span className="cp-strip-img"><Thumb item={it} /></span>
            <span className="cp-strip-name">{it.name}</span>
            {it.crossed > it.final && <s>{fmtNum(it.crossed)}</s>}
            <b>{fmtNum(it.final)} {it.sym}</b>
            {it.badge && <em>{it.badge}</em>}
          </button>
        </li>
      ))}
    </ul>
  );
}

function DealStrip({ items, onPick }) {
  if (!items.length) return null;
  // Az ürün varsa şerit boş görünmesin: akışın yarısı ekranı dolduracak kadar tekrar edilir
  const reps = Math.max(1, Math.ceil(10 / items.length));
  const set = Array.from({ length: reps }, () => items).flat().map((it, i) => ({ ...it, id: `${it.id}-${i}`, pid: it.id }));
  const pick = (key) => onPick(set.find(s => s.id === key)?.pid);
  const dur = Math.max(30, set.length * 4.5);
  return (
    <section className="cp-strip" aria-label="Size özel indirimler">
      <span className="cp-strip-tag"><Ico.tag size={15} /> Size özel</span>
      <div className="cp-strip-track" style={{ '--dur': `${dur}s` }}>
        <div className="cp-strip-run">
          <Row items={set} onPick={pick} />
          <Row items={set} onPick={pick} hidden />
        </div>
      </div>
    </section>
  );
}

export default memo(DealStrip);

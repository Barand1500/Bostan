import { useEffect, useMemo, useRef, useState } from 'react';
import { lastDays, nf, short, shortDay } from './helpers';
import { I } from './icons';

// Sayı yeni değere doğru sayarak akar (hareket azaltma açıksa anında)
function useCountUp(value, ms = 650) {
  const reduce = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    if (reduce || start === value) { from.current = value; return undefined; }
    let raf = 0;
    const t0 = performance.now();
    const step = (t) => {
      const k = Math.min(1, (t - t0) / ms);
      const e = 1 - Math.pow(1 - k, 3);
      const v = start + (value - start) * e;
      from.current = v;
      setShown(v);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, ms, reduce]);
  return reduce ? value : shown;
}

const WD = ['P', 'P', 'S', 'Ç', 'P', 'C', 'C']; // Pazar → Cumartesi

/** Üstteki "nabız": seçili dönemin özeti + son 14 günün çubukları (çubuğa tıkla → o güne süz) */
export default function Pulse({ orders, rangeOrders, rangeLabel, day, onDay }) {
  const days = useMemo(() => lastDays(orders, 14), [orders]);
  const max = Math.max(1, ...days.map((d) => d.count));
  const customers = useMemo(() => new Set(rangeOrders.map((o) => o.musteriId)).size, [rangeOrders]);
  const sum = useMemo(() => rangeOrders.reduce((s, o) => s + o.toplam, 0), [rangeOrders]);

  const cOrders = useCountUp(rangeOrders.length);
  const cSum = useCountUp(sum);
  const cCust = useCountUp(customers);

  return (
    <section className="or-pulse" aria-label="Özet">
      <div className="or-stats">
        <div className="or-stat">
          <span className="or-stat-ico"><I.bag size={18} /></span>
          <b>{nf(Math.round(cOrders), 0)}</b>
          <span>Sipariş</span>
        </div>
        <div className="or-stat">
          <span className="or-stat-ico"><I.receipt size={18} /></span>
          <b>{short(Math.round(cSum))}<em>₺</em></b>
          <span>Toplam Tutar</span>
        </div>
        <div className="or-stat">
          <span className="or-stat-ico"><I.users size={18} /></span>
          <b>{nf(Math.round(cCust), 0)}</b>
          <span>Müşteri</span>
        </div>
        <p className="or-stats-cap">{rangeLabel}</p>
      </div>

      <div className="or-bars" role="group" aria-label="Son 14 gün">
        <div className="or-bars-head">
          <span>Son 14 Gün</span>
          {day && <button type="button" className="or-clearday" onClick={() => onDay(null)}>{shortDay(day)} · Temizle <I.x size={12} /></button>}
        </div>
        <div className="or-bars-row">
          {days.map((d, i) => (
            <button
              key={d.key}
              type="button"
              className={`or-bar${d.today ? ' is-today' : ''}${day === d.key ? ' is-on' : ''}${d.count === 0 ? ' is-zero' : ''}`}
              style={{ '--r': d.count ? Math.max(0.16, d.count / max) : 0.05, '--i': i }}
              onClick={() => onDay(day === d.key ? null : d.key)}
              aria-pressed={day === d.key}
              aria-label={`${shortDay(d.date)}: ${d.count} sipariş`}
            >
              <i className="or-bar-fill" />
              <span className="or-bar-wd">{WD[d.date.getDay()]}</span>
              <span className="or-bar-tip"><b>{shortDay(d.date)}</b>{d.count} sipariş{d.count > 0 && <> · {short(d.total)} ₺</>}</span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

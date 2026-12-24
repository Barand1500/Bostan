import { memo } from 'react';
import { avatarTone, initials, itemCount, money, nf, timeOf } from './helpers';
import { I } from './icons';

/** Ürün görsellerinden üst üste binen küçük daireler (görsel yoksa baş harf) */
export function Thumbs({ items, imgOf, max = 4 }) {
  const shown = items.slice(0, max);
  const more = items.length - shown.length;
  return (
    <span className="or-thumbs" aria-hidden="true">
      {shown.map((k, i) => {
        const src = imgOf(k.urunId);
        return (
          <span key={`${k.urunId}-${i}`} className="or-th" style={{ '--z': shown.length - i }}>
            {src ? <img src={src} alt="" loading="lazy" /> : <b>{String(k.ad || '?').charAt(0).toLocaleUpperCase('tr-TR')}</b>}
          </span>
        );
      })}
      {more > 0 && <span className="or-th is-more" style={{ '--z': 0 }}>+{more}</span>}
    </span>
  );
}

function OrderRow({ o, on, isNew, flash, imgOf, onPick, index }) {
  const name = o.musteri?.ad || 'Silinmiş müşteri';
  const n = itemCount(o);
  return (
    <button
      type="button"
      className={`or-row${on ? ' is-on' : ''}${flash ? ' is-fresh' : ''}`}
      style={{ '--i': Math.min(index, 14) }}
      onClick={() => onPick(o.id)}
      aria-pressed={on}
      data-oid={o.id}
    >
      <span className="or-av" style={avatarTone(o.musteriId ?? name)}>{initials(name)}{isNew && <i className="or-dot" title="Yeni sipariş" />}</span>
      <span className="or-main">
        <span className="or-name"><span className="or-name-t">{name}</span>{isNew && <em className="or-newtag">yeni</em>}</span>
        <span className="or-meta">
          <span>#{o.no}</span><i>·</i><span>{timeOf(o.tarih)}</span><i>·</i><span>{n} kalem</span>
        </span>
      </span>
      <Thumbs items={o.kalemler} imgOf={imgOf} />
      <span className="or-amt">
        <b>{money(o.toplam)}</b>
        <span className="or-amt-sub">
          {o.kazanc > 0.004 && <em className="or-save" title="Müşterinin kazancı (iskonto)">−{nf(o.kazanc)} ₺</em>}
          <span className="or-chan" title={o.kanal === 'whatsapp' ? 'WhatsApp ile geldi' : 'E-posta ile geldi'}>{o.kanal === 'whatsapp' ? <I.wa size={14} /> : <I.mail size={14} />}</span>
        </span>
      </span>
    </button>
  );
}

export default memo(OrderRow);

import { useState } from 'react';
import { Ico } from './icons';
import { fmtQty, parseQty } from './cart';

/*
 * Sepete ekleme → eklenince "− 3 koli +" ayarlayıcısı. Miktar elle de yazılabilir (2,5 gibi).
 *   variant="dot":  rafın kenarındaki yuvarlak + düğmesi
 *   variant="pill": liste satırındaki çerçeveli "Ekle" düğmesi (fiyatın yanında)
 *   variant="line": sepet satırı ve kartın künyesi (hep ayarlayıcı; 1'de eksi çöp kutusu olur)
 *   variant="big":  ürün sayfası (hep ayarlayıcı, 1'in altına inmez)
 */
export default function QtyControl({ qty, unit, onChange, variant = 'dot', min = 0, max = Infinity }) {
  const [draft, setDraft] = useState(null);
  const u = String(unit || 'adet').toLocaleLowerCase('tr-TR');
  const always = variant === 'line' || variant === 'big';
  const hasMax = Number.isFinite(max);
  const atMax = hasMax && qty >= max - 1e-9;

  if (!qty && !always) {
    const noRoom = hasMax && max <= 0;
    const stepAdd = hasMax && max > 0 && max < 1 ? max : 1;
    return (
      <button type="button" className={`cp-add is-${variant}`} data-act="inc" disabled={noRoom} onClick={(e) => onChange(stepAdd, e.currentTarget)} aria-label={noRoom ? 'Stok yetersiz' : `Sepete ekle (${fmtQty(stepAdd)} ${u})`}>
        <Ico.plus size={variant === 'dot' ? 18 : 16} stroke={2.4} />
        {variant === 'pill' && <span>{noRoom ? 'Stok Sınırı' : 'Ekle'}</span>}
      </button>
    );
  }

  const shown = draft ?? fmtQty(qty);
  const commit = () => {
    if (draft == null) return;
    const n = parseQty(draft);
    setDraft(null);
    if (Number.isFinite(n)) onChange(Math.max(min, n));
  };
  const trash = variant !== 'big' && qty <= 1;
  const incNext = () => {
    const target = qty + 1;
    return hasMax ? Math.min(max, target) : target;
  };

  return (
    <div className={`cp-step is-${variant}`}>
      <button type="button" data-act="dec" disabled={qty <= min} onClick={(e) => onChange(Math.max(min, qty - 1), e.currentTarget)} aria-label={trash ? 'Sepetten çıkar' : 'Azalt'}>
        {trash ? <Ico.trash size={15} /> : <Ico.minus size={15} stroke={2.4} />}
      </button>
      <label>
        <input
          value={shown}
          style={{ width: `${Math.max(1, shown.length) + 0.4}ch` }}
          inputMode="decimal"
          onFocus={(e) => { setDraft(fmtQty(qty)); e.currentTarget.select(); }}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
            if (e.key === 'Escape') { setDraft(null); e.currentTarget.blur(); }
          }}
          aria-label={`Miktar (${u})`}
        />
        <span>{u}</span>
      </label>
      <button type="button" data-act="inc" disabled={atMax} onClick={(e) => onChange(incNext(), e.currentTarget)} aria-label={atMax ? 'Stok sınırına ulaşıldı' : 'Arttır'} title={atMax ? `En fazla ${fmtQty(max)} ${u}` : undefined}>
        <Ico.plus size={15} stroke={2.4} />
      </button>
    </div>
  );
}

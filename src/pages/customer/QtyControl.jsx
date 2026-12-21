import { useState } from 'react';
import { Ico } from './icons';
import { fmtQty, parseQty } from './cart';

/*
 * Sepete ekle düğmesi → eklenince "− 2 kg +" ayarlayıcıya dönüşür.
 * Miktar elle de yazılabilir (2,5 kg gibi). compact: liste satırı için küçük hali.
 */
export default function QtyControl({ qty, unit, onChange, compact, separateRemove = false }) {
  const [draft, setDraft] = useState(null);
  const u = (unit || 'Kg').toLocaleLowerCase('tr-TR');

  if (!qty && !separateRemove) {
    return (
      <button type="button" className={`cp-addbtn${compact ? ' is-compact' : ''}`} onClick={(e) => onChange(1, e.currentTarget)} aria-label="Sepete ekle">
        <Ico.plus size={compact ? 18 : 17} stroke={2.4} />
        {!compact && <span>Sepete ekle</span>}
      </button>
    );
  }

  const shown = draft ?? fmtQty(qty);
  const commit = () => {
    if (draft == null) return;
    const n = parseQty(draft);
    setDraft(null);
    if (Number.isFinite(n)) onChange(Math.max(0, n));
  };

  return (
    <div className={`cp-stepper${compact ? ' is-compact' : ''}`}>
      <button type="button" disabled={!qty} onClick={() => onChange(Math.max(0, qty - 1))} aria-label={!separateRemove && qty <= 1 ? 'Sepetten çıkar' : 'Azalt'}>
        {!separateRemove && qty <= 1 ? <Ico.trash size={16} /> : <Ico.minus size={16} stroke={2.4} />}
      </button>
      <label>
        <input
          value={shown}
          style={{ width: `${Math.max(1, shown.length) + 0.6}ch` }}
          inputMode="decimal"
          onFocus={(e) => { setDraft(fmtQty(qty)); e.currentTarget.select(); }}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setDraft(null); e.currentTarget.blur(); } }}
          aria-label="Miktar"
        />
        <span>{u}</span>
      </label>
      <button type="button" onClick={(e) => onChange(qty + 1, e.currentTarget)} aria-label="Arttır">
        <Ico.plus size={16} stroke={2.4} />
      </button>
    </div>
  );
}

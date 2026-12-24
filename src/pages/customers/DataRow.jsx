import { useEffect, useRef, useState } from 'react';
import Avatar from './Avatar';
import CuSelect from './CuSelect';
import { I } from './icons';
import { checkField, discountInfo, formatDate, formatPhone, formatPhoneDynamic, formatTaxId, trUpper } from './helpers';

/** Mevcut müşteri satırı: her hücre doğrudan düzenlenir (Enter/odak çıkışı kaydeder, Esc geri alır). */
export default function DataRow({ c, r, fiyatTanimlari, customers, onUpdate, onDelete, highlighted, copied, onCopy }) {
  const [err, setErr] = useState(null);      // { field, msg }
  const [open, setOpen] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const [saved, setSaved] = useState(null);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  const priceOk = c.fiyatTanimlariId && fiyatTanimlari.some(ft => ft.id === c.fiyatTanimlariId);
  const { rate, chain } = discountInfo(c.discount);
  const priceOptions = [{ value: '', label: 'Liste Fiyatı' }, ...fiyatTanimlari.map(ft => ({ value: String(ft.id), label: ft.ad }))];

  const commit = async (field, raw) => {
    const isPriceField = field === 'fiyatTanimlariId';
    let v = isPriceField ? (raw ? parseInt(raw, 10) : null) : String(raw ?? '');
    if (!isPriceField) {
      if (field === 'phone') v = formatPhone(v);
      else if (field === 'taxId') v = formatTaxId(v);
      else if (field === 'name') v = trUpper(v.trim());
      else if (field === 'discount') v = v.trim() || '0';
      else if (field !== 'password') v = v.trim();
    }
    const cur = field === 'discount' ? String(c.discount || '0') : String(c[field] ?? '');
    if (String(v ?? '') === cur) { setErr(null); return; }
    const msg = checkField(field, v, customers, c.id);
    if (msg) { setErr({ field, msg }); return; }
    setErr(null);
    const res = await onUpdate(c.id, { [field]: v });
    if (res && res.ok === false) { setErr({ field, msg: res.error || 'Kaydedilemedi.' }); return; }
    setSaved(field);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setSaved(null), 1300);
  };

  const keyNav = (field, original) => (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const next = e.target.closest('.cu-table')?.querySelector(`[data-r="${r + 1}"][data-c="${field}"]`);
      if (next) next.focus(); else e.target.blur();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.target.value = original;
      setErr(null);
      e.target.blur();
    }
  };

  const cls = (f, extra = '') => `cu-in${err?.field === f ? ' is-bad' : ''}${saved === f ? ' is-saved' : ''}${extra ? ' ' + extra : ''}`;
  const txt = (field, { fmt, mode, type = 'text', extra = '' } = {}) => {
    const raw = field === 'discount' ? String(c.discount || '0') : String(c[field] ?? '');
    return (
      <input
        key={`${field}:${raw}`}
        data-r={r} data-c={field} type={type} inputMode={mode}
        className={cls(field, extra)}
        defaultValue={field === 'phone' ? formatPhone(raw) : raw}
        autoComplete="off"
        aria-label={field}
        onInput={fmt ? (e) => {
          const el = e.target;
          const prev = el.value;
          const pos = el.selectionStart ?? prev.length;
          const formatted = fmt(prev);
          if (formatted === prev) return;
          el.value = formatted;
          let nextPos;
          if (field === 'phone') {
            const digitsBefore = prev.slice(0, pos).replace(/\D/g, '').length;
            let seen = 0;
            nextPos = formatted.length;
            for (let i = 0; i < formatted.length; i++) {
              if (seen === digitsBefore) { nextPos = i; break; }
              if (/\d/.test(formatted[i])) seen++;
            }
          } else {
            nextPos = Math.min(pos, formatted.length);
          }
          try { el.setSelectionRange(nextPos, nextPos); } catch { /* sayı alanı */ }
        } : undefined}
        onBlur={(e) => commit(field, e.target.value)}
        onKeyDown={keyNav(field, field === 'phone' ? formatPhone(raw) : raw)}
      />
    );
  };

  return (
    <div className={`cu-rowwrap${open ? ' is-open' : ''}${highlighted ? ' is-new' : ''}${err ? ' has-err' : ''}`} data-cu-email={(c.email || '').toLowerCase()}>
      <div className="cu-tr cu-data-row">
        <div className="cu-td cu-td-name">
          <Avatar c={c} size="sm" />
          {txt('name', { fmt: trUpper, extra: 'cu-in-name' })}
        </div>
        <div className="cu-td">{txt('email', { type: 'email', extra: 'cu-in-mail' })}</div>
        <div className="cu-td">{txt('phone', { fmt: formatPhoneDynamic, mode: 'tel' })}</div>
        <div className="cu-td">{txt('taxId', { fmt: (x) => x.replace(/\D/g, '').slice(0, 11), mode: 'numeric' })}</div>
        <div className="cu-td cu-td-pw">
          <input
            key={`pw:${c.password}`}
            data-r={r} data-c="password" type={showPw ? 'text' : 'password'}
            className={cls('password')} defaultValue={c.password || ''} autoComplete="new-password" aria-label="Şifre"
            onBlur={(e) => commit('password', e.target.value)}
            onKeyDown={keyNav('password', c.password || '')}
          />
          <button type="button" className="cu-cellbtn" tabIndex={-1} onClick={() => setShowPw(s => !s)} title={showPw ? 'Gizle' : 'Göster'} aria-label={showPw ? 'Şifreyi gizle' : 'Şifreyi göster'}>
            {showPw ? <I.eyeOff size={16} /> : <I.eye size={16} />}
          </button>
        </div>
        <div className="cu-td cu-td-disc" title={priceOk ? 'Fiyat tipi seçili olduğu için iskonto uygulanmaz' : chain ? `${chain} zincirleme iskonto` : undefined}>
          {txt('discount', { mode: 'decimal', extra: priceOk ? 'is-void' : '' })}
          {chain && !priceOk && <em className="cu-sfx">%{rate}</em>}
        </div>
        <div className="cu-td">
          <CuSelect
            data-r={r} data-c="fiyatTanimlariId"
            className={cls('fiyatTanimlariId', priceOk ? 'is-price' : '')}
            value={priceOk ? String(c.fiyatTanimlariId) : ''}
            options={priceOptions}
            onChange={(v) => commit('fiyatTanimlariId', v ? parseInt(v) : null)}
            onKeyDown={keyNav('fiyatTanimlariId', '')}
            ariaLabel="Fiyat tipi"
          />
        </div>
        <div className="cu-td cu-td-act">
          <button type="button" className={`cu-iconbtn is-sm${open ? ' is-on' : ''}`} onClick={() => setOpen(o => !o)} title="Ayrıntılar" aria-label="Ayrıntıları aç" aria-expanded={open}><I.down size={17} /></button>
          <button type="button" className="cu-iconbtn is-sm is-bad" onClick={() => onDelete(c)} title="Sil" aria-label={`${c.name} müşterisini sil`}><I.trash size={16} /></button>
        </div>
      </div>

      {err && (
        <div className="cu-row-err" role="alert">
          <I.alert size={15} /><span>{err.msg}</span>
          <button type="button" onClick={() => setErr(null)} aria-label="Uyarıyı kapat"><I.x size={14} /></button>
        </div>
      )}

      {open && (
        <div className="cu-more-panel">
          <label className="cu-mp-field">
            <small>Adres</small>
            <input key={`ad:${c.address}`} className="cu-in" data-c="address" defaultValue={c.address || ''} placeholder="Teslimat adresi" autoComplete="off"
              onBlur={(e) => commit('address', e.target.value)}
              onKeyDown={keyNav('address', c.address || '')} />
          </label>
          <div className="cu-mp-meta">
            <small>Kayıt tarihi</small>
            <b>{formatDate(c.createdAt) || 'Bilinmiyor'}</b>
          </div>
          <div className="cu-mp-btns">
            <button type="button" className="cu-pill" onClick={() => onCopy(`m${c.id}`, c.email)} disabled={!c.email}>
              {copied === `m${c.id}` ? <I.check size={15} /> : <I.copy size={15} />}E-postayı kopyala
            </button>
            <button type="button" className="cu-pill" onClick={() => onCopy(`p${c.id}`, c.password)} disabled={!c.password}>
              {copied === `p${c.id}` ? <I.check size={15} /> : <I.key size={15} />}Şifreyi kopyala
            </button>
            {c.phone && <a className="cu-pill" href={`tel:${String(c.phone).replace(/\s/g, '')}`}><I.phone size={15} />Ara</a>}
          </div>
        </div>
      )}
    </div>
  );
}

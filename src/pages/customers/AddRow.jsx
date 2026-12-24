import { useMemo, useRef, useState } from 'react';
import { I } from './icons';
import CuSelect from './CuSelect';
import { dupField, discountInfo, formatPhone, formatPhoneDynamic, formatTaxId, randomPassword, trUpper } from './helpers';

const EMPTY = { name: '', email: '', phone: '', taxId: '', password: '', discount: '', fiyatTanimlariId: '', address: '' };

/** Tablonun en üstünde sabit duran "yeni müşteri" satırı: Excel gibi, Enter ile ekler. */
export default function AddRow({ customers, fiyatTanimlari, onAdd, nameRef }) {
  const [v, setV] = useState(EMPTY);
  const [more, setMore] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const [submitErr, setSubmitErr] = useState(null); // { msg, fields }
  const [busy, setBusy] = useState(false);
  const rowRef = useRef(null);

  const set = (k, val) => { setV(p => ({ ...p, [k]: val })); if (submitErr) setSubmitErr(null); };

  const dups = useMemo(() => {
    const out = {};
    for (const f of ['email', 'phone', 'taxId']) {
      const m = dupField(f, v[f], customers);
      if (m) out[f] = m;
    }
    return out;
  }, [v, customers]);

  const priceOptions = [{ value: '', label: 'Liste Fiyatı' }, ...fiyatTanimlari.map(ft => ({ value: String(ft.id), label: ft.ad }))];

  const bad = new Set([...Object.keys(dups), ...(submitErr?.fields || [])]);
  const messages = [...new Set([...Object.values(dups), ...(submitErr ? [submitErr.msg] : [])])];

  const focusField = (f) => rowRef.current?.querySelector(`[data-c="${f}"]`)?.focus();
  const reset = () => { setV(EMPTY); setSubmitErr(null); setShowPw(false); };

  const submit = async () => {
    if (busy) return;
    const missing = ['name', 'email', 'password'].filter(f => !v[f].trim());
    if (missing.length) {
      setSubmitErr({ msg: 'Müşteri adı, e-posta ve şifre zorunludur.', fields: missing });
      focusField(missing[0]);
      return;
    }
    if (!/^\S+@\S+$/.test(v.email.trim())) {
      setSubmitErr({ msg: 'Geçerli bir e-posta adresi girin.', fields: ['email'] });
      focusField('email');
      return;
    }
    const d = Object.keys(dups);
    if (d.length) { focusField(d[0]); return; }
    setBusy(true);
    const res = await onAdd({
      name: v.name.trim(),
      email: v.email.trim(),
      phone: formatPhone(v.phone),
      taxId: formatTaxId(v.taxId),
      password: v.password,
      discount: v.discount.trim() || '0',
      fiyatTanimlariId: v.fiyatTanimlariId ? parseInt(v.fiyatTanimlariId, 10) : null,
      address: v.address.trim() || undefined,
    });
    setBusy(false);
    if (res?.ok === false) {
      setSubmitErr({ msg: res.error || 'Müşteri eklenemedi.', fields: [] });
      return;
    }
    reset();
    setMore(false);
    focusField('name');
  };

  const onKey = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && e.target.tagName !== 'BUTTON') { e.preventDefault(); submit(); }
    else if (e.key === 'Escape') { e.preventDefault(); reset(); e.target.blur?.(); }
  };

  const onName = (e) => {
    const el = e.target, s = el.selectionStart, n = el.selectionEnd;
    set('name', trUpper(el.value));
    requestAnimationFrame(() => { if (document.activeElement === el) el.setSelectionRange(s, n); });
  };
  const { rate } = discountInfo(v.discount);
  const cls = (f) => `cu-in${bad.has(f) ? ' is-bad' : ''}`;

  return (
    <div className="cu-add" ref={rowRef} onKeyDown={onKey}>
      <div className="cu-tr cu-add-row">
        <div className="cu-td cu-td-name">
          <span className="cu-add-plus" aria-hidden="true"><I.plus size={17} /></span>
          <input ref={nameRef} data-c="name" className={cls('name')} value={v.name} onChange={onName} placeholder="Yeni Müşteri Adı" autoComplete="off" aria-label="Yeni Müşteri Adı" />
        </div>
        <div className="cu-td"><input data-c="email" className={cls('email')} type="email" value={v.email} onChange={e => set('email', e.target.value)} placeholder="E-posta" autoComplete="off" aria-label="E-posta" /></div>
        <div className="cu-td"><input data-c="phone" className={cls('phone')} inputMode="tel" value={v.phone} onChange={e => set('phone', formatPhoneDynamic(e.target.value))} placeholder="Telefon" autoComplete="off" aria-label="Telefon" /></div>
        <div className="cu-td"><input data-c="taxId" className={cls('taxId')} inputMode="numeric" value={v.taxId} onChange={e => set('taxId', e.target.value.replace(/\D/g, '').slice(0, 11))} placeholder="TC / VKN" autoComplete="off" aria-label="TC / VKN" /></div>
        <div className="cu-td cu-td-pw">
          <input data-c="password" className={cls('password')} type={showPw ? 'text' : 'password'} value={v.password} onChange={e => set('password', e.target.value)} placeholder="Şifre" autoComplete="new-password" aria-label="Şifre" />
          <button type="button" className="cu-cellbtn" tabIndex={-1} onClick={() => { set('password', randomPassword()); setShowPw(true); }} title="Güvenli şifre oluştur" aria-label="Güvenli şifre oluştur"><I.dice size={16} /></button>
        </div>
        <div className="cu-td cu-td-disc">
          <input data-c="discount" className={cls('discount')} value={v.discount} onChange={e => set('discount', e.target.value)} placeholder="İskonto %" inputMode="decimal" autoComplete="off" aria-label="İskonto" />
          {v.discount.trim() !== '' && rate > 0 && <em className="cu-sfx">%{rate}</em>}
        </div>
        <div className="cu-td">
          <CuSelect
            data-c="fiyatTanimlariId"
            className="cu-in"
            value={v.fiyatTanimlariId}
            options={priceOptions}
            onChange={(val) => set('fiyatTanimlariId', val)}
            placeholder="Fiyat Tipi"
            emptyAsPlaceholder
            ariaLabel="Fiyat Tipi"
          />
        </div>
        <div className="cu-td cu-td-act">
          <button type="button" className={`cu-iconbtn is-sm${more ? ' is-on' : ''}`} onClick={() => setMore(m => !m)} title="Adres ekle" aria-label="Adres alanını aç" aria-expanded={more}><I.pin size={16} /></button>
          <button type="button" className="cu-addbtn" onClick={submit} disabled={busy} title="Ekle (Enter)">Ekle<kbd>↵</kbd></button>
        </div>
      </div>
      {more && (
        <div className="cu-add-more">
          <label className="cu-mp-field">
            <span>Adres (İsteğe Bağlı)</span>
            <input data-c="address" className="cu-in" value={v.address} onChange={e => set('address', e.target.value)} placeholder="Teslimat adresi" autoComplete="off" aria-label="Adres" />
          </label>
        </div>
      )}
      {messages.length > 0 && (
        <div className="cu-add-msg" role="alert"><I.alert size={16} /><span>{messages.join(' · ')}</span></div>
      )}
    </div>
  );
}

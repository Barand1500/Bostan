import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { I } from './icons';
import useCopy from './useCopy';
import Avatar from './Avatar';
import CuSelect from './CuSelect';
import {
  discountInfo, formatPhone, displayDiscount, formatPhoneDynamic,
  formatDate, randomPassword, trUpper,
} from './helpers';

const EMPTY = { name: '', email: '', password: '', phone: '', taxId: '', discount: '', fiyatTanimlariId: null, address: '' };

/* ---------- Görüntüleme ---------- */
function InfoRow({ ico, label, value, copyKey, copied, onCopy }) {
  const Icon = I[ico];
  return (
    <div className="cu-info">
      <span className="cu-info-ico"><Icon size={17} /></span>
      <div className="cu-info-txt">
        <small>{label}</small>
        <b className={value ? '' : 'is-empty'}>{value || 'Girilmedi'}</b>
      </div>
      {value && copyKey && (
        <button type="button" className="cu-iconbtn is-sm" onClick={() => onCopy(copyKey, value)} title="Kopyala" aria-label={`${label} kopyala`}>
          {copied === copyKey ? <I.check size={16} /> : <I.copy size={16} />}
        </button>
      )}
    </div>
  );
}

function ViewPane({ c, priceName, onEdit, onDelete }) {
  const [copied, copy] = useCopy();
  const [showPw, setShowPw] = useState(false);
  const { rate, chain } = discountInfo(c.discount);
  const hasPrice = !!priceName;

  return (
    <>
      <div className="cu-dr-body">
        <div className="cu-hero">
          <Avatar c={c} size="xl" />
          <h3>{c.name}</h3>
          <div className="cu-hero-badges">
            {hasPrice
              ? <span className="cu-badge is-price"><I.tag size={13} />{priceName}</span>
              : rate > 0 ? <span className="cu-badge is-disc"><I.percent size={13} />{displayDiscount(c.discount)} indirim</span>
              : <span className="cu-badge is-quiet">İskonto yok</span>}
          </div>
        </div>

        <div className={`cu-pricecard${hasPrice ? ' is-price' : ''}`}>
          <div>
            <small>{hasPrice ? 'Fiyat Tipi' : 'Özel İskonto'}</small>
            <strong>{hasPrice ? priceName : `%${rate}`}</strong>
          </div>
          <p>
            {hasPrice
              ? <>Bu müşteri <b>{priceName}</b> fiyatlarını görür.{rate > 0 && <> Tanımlı %{rate} iskonto şu an uygulanmaz.</>}</>
              : chain ? <>{chain} zincirleme indirimi tüm fiyatlara uygulanır.</>
              : rate > 0 ? <>Tüm fiyatlarda %{rate} indirim görür.</>
              : <>Bu müşteri liste fiyatlarını görür.</>}
          </p>
        </div>

        <div className="cu-infos">
          <InfoRow ico="mail" label="E-posta" value={c.email} copyKey="mail" copied={copied} onCopy={copy} />
          <InfoRow ico="phone" label="Telefon" value={formatPhone(c.phone)} copyKey="phone" copied={copied} onCopy={copy} />
          <InfoRow ico="id" label="TC / VKN" value={c.taxId} copyKey="tax" copied={copied} onCopy={copy} />
          <div className="cu-info">
            <span className="cu-info-ico"><I.key size={17} /></span>
            <div className="cu-info-txt">
              <small>Şifre</small>
              <b className={c.password ? 'cu-pw' : 'is-empty'}>{c.password ? (showPw ? c.password : '••••••••') : 'Girilmedi'}</b>
            </div>
            {c.password && (
              <>
                <button type="button" className="cu-iconbtn is-sm" onClick={() => setShowPw(v => !v)} title={showPw ? 'Gizle' : 'Göster'} aria-label={showPw ? 'Şifreyi gizle' : 'Şifreyi göster'}>
                  {showPw ? <I.eyeOff size={16} /> : <I.eye size={16} />}
                </button>
                <button type="button" className="cu-iconbtn is-sm" onClick={() => copy('pw', c.password)} title="Kopyala" aria-label="Şifreyi kopyala">
                  {copied === 'pw' ? <I.check size={16} /> : <I.copy size={16} />}
                </button>
              </>
            )}
          </div>
          <InfoRow ico="pin" label="Adres" value={c.address} />
          <InfoRow ico="calendar" label="Kayıt Tarihi" value={formatDate(c.createdAt)} />
        </div>
      </div>
      <div className="cu-dr-foot">
        <button type="button" className="adm-btn is-ghost cu-btn-del" onClick={onDelete}><I.trash size={17} />Sil</button>
        <button type="button" className="adm-btn cu-grow" onClick={onEdit}><I.edit size={17} />Düzenle</button>
      </div>
    </>
  );
}

/* ---------- Form (yeni / düzenle) ---------- */
function FormPane({ mode, c, customers, fiyatTanimlari, onSave, onCancel }) {
  const isNew = mode === 'new';
  const [v, setV] = useState(() => isNew ? EMPTY : {
    name: c.name || '', email: c.email || '', password: c.password || '', phone: formatPhone(c.phone),
    taxId: c.taxId || '', discount: c.discount && c.discount !== '0' ? String(c.discount) : '',
    fiyatTanimlariId: c.fiyatTanimlariId || null, address: c.address || '',
  });
  const [showPw, setShowPw] = useState(isNew);
  const [more, setMore] = useState(!isNew);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const firstRef = useRef(null);
  const noteRef = useRef(null);
  const set = (k, val) => { setV(p => ({ ...p, [k]: val })); if (err) setErr(''); };

  useEffect(() => { const t = setTimeout(() => firstRef.current?.focus(), 320); return () => clearTimeout(t); }, []);

  useEffect(() => { if (err) noteRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [err]);

  const onName = (e) => {
    const el = e.target, s = el.selectionStart, n = el.selectionEnd;
    set('name', trUpper(el.value));
    requestAnimationFrame(() => { if (document.activeElement === el) el.setSelectionRange(s, n); });
  };

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    const msg = await onSave({ ...v, passwordChanged: isNew || v.password !== (c?.password || '') });
    setBusy(false);
    if (msg) setErr(msg);
  };

  const { rate, chain } = discountInfo(v.discount);
  const emailKey = v.email.trim().toLowerCase();
  const emailTaken = emailKey.includes('@') && customers.some(o => o.id !== c?.id && (o.email || '').toLowerCase() === emailKey);
  const emailOk = emailKey.includes('@') && emailKey.includes('.') && !emailTaken;

  return (
    <form className="cu-form" onSubmit={submit} noValidate>
      <div className="cu-dr-body">
        {!isNew && <div className="cu-edit-who"><Avatar c={c} size="md" /><span>{c.name}</span></div>}
        <label className="adm-field">
          <span>Müşteri Adı / Ünvan</span>
          <input ref={firstRef} value={v.name} onChange={onName} placeholder="Örn. YILDIZ MARKET" autoComplete="off" />
        </label>
        <label className="adm-field">
          <span>E-posta</span>
          <input type="email" value={v.email} onChange={e => set('email', e.target.value)} placeholder="ornek@firma.com" autoComplete="off" />
          {emailTaken && <em className="cu-hint is-bad">Bu e-posta başka bir müşteride kayıtlı.</em>}
          {emailOk && <em className="cu-hint is-ok"><I.check size={13} />Müşteri bu e-posta ile giriş yapabilir.</em>}
        </label>
        <div className="adm-field">
          <span>Şifre</span>
          <div className="adm-field-pw">
            <input type={showPw ? 'text' : 'password'} value={v.password} onChange={e => set('password', e.target.value)} placeholder="Şifre belirleyin" autoComplete="new-password" />
            <button type="button" onClick={() => setShowPw(s => !s)} aria-label={showPw ? 'Şifreyi gizle' : 'Şifreyi göster'}>
              {showPw ? <I.eyeOff size={18} /> : <I.eye size={18} />}
            </button>
          </div>
          <button type="button" className="cu-link" onClick={() => { set('password', randomPassword()); setShowPw(true); }}>
            <I.dice size={15} />Güvenli şifre oluştur
          </button>
        </div>

        <button type="button" className={`cu-more${more ? ' is-open' : ''}`} onClick={() => setMore(m => !m)} aria-expanded={more}>
          <span>{more ? 'Daha az alan' : 'Daha fazla alan'}</span>
          <small>{more ? '' : 'Telefon, iskonto, fiyat tipi, adres'}</small>
          <I.down size={18} />
        </button>

        {more && (
          <div className="cu-more-body">
            <div className="adm-row cu-pair">
              <label className="adm-field">
                <span>Telefon</span>
                <input inputMode="tel" value={v.phone} onChange={e => set('phone', formatPhoneDynamic(e.target.value))} placeholder="05xx xxx xx xx" />
              </label>
              <label className="adm-field">
                <span>TC / VKN</span>
                <input inputMode="numeric" value={v.taxId} onChange={e => set('taxId', e.target.value.replace(/\D/g, '').slice(0, 11))} placeholder="11 haneye kadar" />
              </label>
            </div>
            <label className="adm-field">
              <span>İskonto <i>0, 10 ya da 20+20</i></span>
              <input value={v.discount} onChange={e => set('discount', e.target.value)} placeholder="0" inputMode="decimal" />
              {v.discount.trim() !== '' && (
                <em className="cu-hint">{rate > 0 ? <>Tüm fiyatlarda <b>%{rate}</b> indirim görür{chain ? ` (${chain})` : ''}.</> : 'İndirim uygulanmaz.'}</em>
              )}
            </label>
            <div className="adm-field">
              <span>Fiyat Tipi <i>iskontonun yerine geçer</i></span>
              <CuSelect
                className="cu-dr-sel"
                value={v.fiyatTanimlariId || ''}
                onChange={(val) => set('fiyatTanimlariId', val ? parseInt(val, 10) : null)}
                options={[{ value: '', label: 'Liste Fiyatı' }, ...fiyatTanimlari.map((ft) => ({ value: String(ft.id), label: ft.ad }))]}
                placeholder="Liste Fiyatı"
                ariaLabel="Fiyat Tipi"
              />
            </div>
            <label className="adm-field">
              <span>Adres</span>
              <textarea className="cu-textarea" rows={3} value={v.address} onChange={e => set('address', e.target.value)} placeholder="Teslimat adresi" />
            </label>
          </div>
        )}

        {err && <div ref={noteRef} className="adm-note is-err" role="alert"><I.alert size={18} /><span>{err}</span></div>}
      </div>
      <div className="cu-dr-foot">
        <button type="button" className="adm-btn is-ghost" onClick={onCancel}>Vazgeç</button>
        <button type="submit" className="adm-btn cu-grow" disabled={busy}>{isNew ? 'Müşteriyi Ekle' : 'Kaydet'}</button>
      </div>
    </form>
  );
}

/* ---------- Çekmece kabuğu ---------- */
export default function CustomerDrawer({ mode, customer, customers, priceName, fiyatTanimlari, onMode, onClose, onSave, onDelete, blocked }) {
  const [closing, setClosing] = useState(false);
  const closeTimer = useRef(null);
  const close = () => {
    if (closing) return;
    setClosing(true);
    closeTimer.current = setTimeout(onClose, 220);
  };
  useEffect(() => () => clearTimeout(closeTimer.current), []);

  const closeRef = useRef(close);
  useEffect(() => { closeRef.current = close; });

  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape' || blocked) return;
      if (mode === 'edit') onMode('view'); else closeRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [blocked, mode, onMode]);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);

  const isNew = mode === 'new';
  const title = isNew ? 'Yeni Müşteri' : mode === 'edit' ? 'Müşteriyi Düzenle' : 'Müşteri Bilgileri';
  const sub = isNew ? 'Üç bilgi yeterli, gerisi sonra' : mode === 'edit' ? 'Değişiklikleri kaydetmeyi unutmayın' : 'Detaylar ve giriş bilgileri';

  return createPortal(
    <div className={`adm-layer cu-layer${closing ? ' is-closing' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
      <div className="adm-scrim cu-scrim" onClick={close} />
      <aside className="cu-drawer">
        <span className="adm-grip" />
        <header className="cu-dr-head">
          <div><h2>{title}</h2><p>{sub}</p></div>
          <button type="button" className="adm-x" onClick={close} aria-label="Kapat"><I.x size={18} /></button>
        </header>
        {mode === 'view' && customer && (
          <ViewPane key={customer.id} c={customer} priceName={priceName} onEdit={() => onMode('edit')} onDelete={() => onDelete(customer)} />
        )}
        {(mode === 'edit' || isNew) && (
          <FormPane
            key={mode + (customer?.id ?? '')}
            mode={mode}
            c={customer}
            customers={customers}
            fiyatTanimlari={fiyatTanimlari}
            onSave={(vals) => onSave(mode, customer, vals)}
            onCancel={() => (isNew ? close() : onMode('view'))}
          />
        )}
      </aside>
    </div>,
    document.body
  );
}

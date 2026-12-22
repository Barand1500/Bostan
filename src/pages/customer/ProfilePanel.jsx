import { useEffect, useRef, useState } from 'react';
import { formatPhone, formatPhoneDynamic } from './pricing';
import { Ico } from './icons';

const API_URL = '/api';
const post = (url, body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

/*
 * Hesap kartı: bilgileri düzenleme + şifre değiştirme + mevcut şifreyi unuttum (e-postaya kod).
 * Davranış eski profil modalıyla aynı: updateCustomer + onSessionUpdate, /verify-password, /send-reset-code ...
 */
export default function ProfilePanel({ customer, accountDeal, updateCustomer, onSessionUpdate, onClose, notify, onLogout }) {
  const [form, setForm] = useState(() => ({
    title: customer.name || '',
    taxId: customer.taxId || '',
    email: customer.email || '',
    phone: customer.phone || '',
    address: customer.address || customer.adres || '',
  }));
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [pwOpen, setPwOpen] = useState(false);
  const [pw, setPw] = useState({ current: '', next: '', again: '' });
  const [pwBusy, setPwBusy] = useState(false);
  const [pwErr, setPwErr] = useState('');
  const [showPw, setShowPw] = useState(false);
  // Mevcut şifreyi unuttum: idle → code → done
  const [reset, setReset] = useState('idle');
  const [code, setCode] = useState('');
  const [closing, setClosing] = useState(false);
  const panelRef = useRef(null);

  const close = () => { setClosing(true); setTimeout(onClose, 260); };

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') { setClosing(true); setTimeout(onClose, 260); } };
    document.addEventListener('keydown', onKey);
    panelRef.current?.focus();
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const set = (k) => (e) => setForm(f => ({ ...f, [k]: k === 'phone' ? formatPhoneDynamic(e.target.value) : e.target.value }));

  const save = async () => {
    setErr('');
    if (form.taxId && form.taxId.replace(/\s/g, '').length > 11) { setErr('TC / VKN en fazla 11 karakter olabilir.'); return; }
    if (form.phone && form.phone.replace(/\s/g, '').length < 10) { setErr('Geçerli bir telefon numarası yazın (örn. 0532 123 45 67).'); return; }
    if (form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) { setErr('Geçerli bir e-posta adresi yazın.'); return; }
    setSaving(true);
    const result = await updateCustomer(customer.id, {
      name: form.title, taxId: form.taxId, email: form.email, phone: formatPhone(form.phone), address: form.address,
    });
    setSaving(false);
    if (!result || result.ok === false) { setErr(result?.error || 'Kaydedilemedi. Lütfen tekrar deneyin.'); return; }
    onSessionUpdate?.(prev => ({ ...prev, name: form.title, taxId: form.taxId, email: form.email, phone: form.phone, address: form.address }));
    notify('ok', 'Bilgileriniz kaydedildi.');
    close();
  };

  const changePassword = async () => {
    setPwErr('');
    if (pw.next.length < 6) { setPwErr('Yeni şifre en az 6 karakter olmalı.'); return; }
    if (pw.next !== pw.again) { setPwErr('Yeni şifreler birbiriyle aynı değil.'); return; }
    setPwBusy(true);
    try {
      if (reset !== 'code') {
        const res = await post(`${API_URL}/verify-password`, { userId: customer.id, password: pw.current, role: 'customer' });
        const data = await res.json();
        if (!data.valid) { setPwErr('Mevcut şifreniz hatalı.'); return; }
        const r = await updateCustomer(customer.id, { password: pw.next });
        if (r && r.ok === false) { setPwErr(r.error || 'Şifre güncellenemedi.'); return; }
      } else {
        // Kodla sıfırlama
        const email = customer.eposta || customer.email;
        const res = await post(`${API_URL}/reset-password`, { email, code: code.trim(), newPassword: pw.next });
        if (!res.ok) { setPwErr('Kod hatalı ya da süresi dolmuş.'); return; }
      }
      notify('ok', 'Şifreniz güncellendi.');
      setPw({ current: '', next: '', again: '' });
      setCode('');
      setReset('idle');
      setPwOpen(false);
    } catch {
      setPwErr('Sunucuya ulaşılamadı. Lütfen tekrar deneyin.');
    } finally {
      setPwBusy(false);
    }
  };

  const sendCode = async () => {
    setPwErr('');
    const email = customer.eposta || customer.email;
    if (!email) { setPwErr('Hesabınızda kayıtlı e-posta yok. Önce e-posta adresinizi kaydedin.'); return; }
    setPwBusy(true);
    try {
      const res = await post(`${API_URL}/send-reset-code`, { email });
      if (res.ok) { setReset('code'); notify('ok', `Kod ${email} adresine gönderildi.`); return; }
      setPwErr({
        429: 'Bugünlük e-posta gönderim sınırına ulaşıldı. Yarın tekrar deneyin.',
        503: 'E-posta servisi şu an çalışmıyor. Lütfen yöneticinizle iletişime geçin.',
        404: 'Bu e-posta ile kayıtlı hesap bulunamadı.',
      }[res.status] || 'Kod gönderilemedi. Biraz sonra tekrar deneyin.');
    } catch {
      setPwErr('Sunucuya ulaşılamadı.');
    } finally {
      setPwBusy(false);
    }
  };

  const initials = (form.title || customer.name || '?').trim().split(/\s+/).slice(0, 2).map(w => w.charAt(0)).join('').toLocaleUpperCase('tr-TR');
  const pwType = showPw ? 'text' : 'password';
  const dirty = form.title !== (customer.name || '') || form.taxId !== (customer.taxId || '') || form.email !== (customer.email || '')
    || form.phone !== (customer.phone || '') || form.address !== (customer.address || customer.adres || '');

  return (
    <div className={`cp-layer cp-layer-drawer${closing ? ' is-closing' : ''}`} role="dialog" aria-modal="true" aria-label="Hesabım">
      <div className="cp-scrim" onClick={close} />
      <aside className="cp-drawer" ref={panelRef} tabIndex={-1}>
        <span className="cp-handle" aria-hidden="true" />
        <div className="cp-acc-top">
          <h2>Hesabım</h2>
          <button type="button" className="cp-icon" onClick={close} aria-label="Kapat"><Ico.x /></button>
        </div>

        <div className="cp-drawer-body">
          {/* Müşteri kartı */}
          <div className="cp-acc-card">
            <div className="cp-acc-av">{initials}</div>
            <div className="cp-acc-who">
              <b>{form.title || customer.name}</b>
              {form.email && <span><Ico.mail size={14} /> {form.email}</span>}
              {form.phone && <span><Ico.phone size={14} /> {form.phone}</span>}
            </div>
            {/* Hesaba özel indirim / fiyat listesi: kartın içinde, büyük ve net */}
            {accountDeal && (
              <div className="cp-acc-deal">
                <b>{accountDeal.big}</b>
                <span><strong>{accountDeal.title}</strong><small>{accountDeal.text}</small></span>
              </div>
            )}
            <div className="cp-acc-foot">
              <span className="cp-acc-no">MÜŞTERİ NO · {String(customer.id ?? '').padStart(5, '0')}</span>
            </div>
          </div>

          <section className="cp-acc-sec">
            <h3><Ico.building size={16} /> Firma bilgileri</h3>
            <label className="cp-in">
              <span>Ünvan / Ad soyad</span>
              <input value={form.title} onChange={set('title')} />
            </label>
            <label className="cp-in">
              <span>TC / VKN</span>
              <input value={form.taxId} onChange={set('taxId')} maxLength={11} inputMode="numeric" placeholder="11 haneye kadar" />
            </label>
          </section>

          <section className="cp-acc-sec">
            <h3><Ico.mail size={16} /> İletişim</h3>
            <div className="cp-in-row">
              <label className="cp-in">
                <span>Telefon</span>
                <input value={form.phone} onChange={set('phone')} inputMode="tel" placeholder="0532 123 45 67" />
              </label>
              <label className="cp-in">
                <span>E-posta</span>
                <input type="email" value={form.email} onChange={set('email')} autoCapitalize="none" />
              </label>
            </div>
            <label className="cp-in">
              <span>Fatura adresi</span>
              <textarea rows={2} value={form.address} onChange={set('address')} placeholder="Açık adresinizi yazın" />
            </label>
          </section>
          {err && <p className="cp-err"><Ico.alert /> {err}</p>}

          <div className={`cp-pw${pwOpen ? ' is-open' : ''}`}>
            <button type="button" className="cp-pw-toggle" onClick={() => { setPwOpen(v => !v); setPwErr(''); }}>
              <span className="cp-pw-ico"><Ico.lock /></span>
              <span className="cp-pw-txt"><b>Şifre ve güvenlik</b><small>Giriş şifrenizi değiştirin</small></span>
              <Ico.chev className="cp-chev" />
            </button>
            {pwOpen && (
              <div className="cp-pw-body">
                {reset === 'code' ? (
                  <label className="cp-in">
                    <span>E-postanıza gelen 6 haneli kod</span>
                    <input value={code} onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" className="cp-code-in" />
                  </label>
                ) : (
                  <label className="cp-in">
                    <span>Mevcut şifre</span>
                    <input type={pwType} value={pw.current} onChange={e => setPw(s => ({ ...s, current: e.target.value }))} autoComplete="current-password" />
                  </label>
                )}
                <div className="cp-in-row">
                  <label className="cp-in">
                    <span>Yeni şifre</span>
                    <input type={pwType} value={pw.next} onChange={e => setPw(s => ({ ...s, next: e.target.value }))} autoComplete="new-password" />
                  </label>
                  <label className="cp-in">
                    <span>Yeni şifre (tekrar)</span>
                    <input type={pwType} value={pw.again} onChange={e => setPw(s => ({ ...s, again: e.target.value }))} autoComplete="new-password" />
                  </label>
                </div>
                <div className="cp-pw-rules">
                  <span className={pw.next.length >= 6 ? 'is-ok' : ''}><Ico.check /> En az 6 karakter</span>
                  <span className={pw.next && pw.next === pw.again ? 'is-ok' : ''}><Ico.check /> İki şifre aynı</span>
                  <button type="button" className="cp-link" onClick={() => setShowPw(v => !v)}>{showPw ? 'gizle' : 'göster'}</button>
                </div>
                {pwErr && <p className="cp-err"><Ico.alert /> {pwErr}</p>}
                <button type="button" className="cp-cta" disabled={pwBusy || (reset === 'code' ? code.length !== 6 : !pw.current) || !pw.next} onClick={changePassword}>
                  {pwBusy ? 'Bir saniye…' : 'Şifreyi güncelle'}
                </button>
                {reset === 'code'
                  ? <button type="button" className="cp-link cp-center" onClick={() => { setReset('idle'); setCode(''); }}>Mevcut şifremle değiştireyim</button>
                  : <button type="button" className="cp-link cp-center" disabled={pwBusy} onClick={sendCode}>Mevcut şifremi hatırlamıyorum, e-postama kod gönder</button>}
              </div>
            )}
          </div>
        </div>

        <footer className="cp-drawer-foot">
          <button type="button" className="cp-acc-out" onClick={onLogout}><Ico.logout size={18} /> Çıkış yap</button>
          <button type="button" className="cp-cta" disabled={saving || !dirty} onClick={save}>
            {saving ? 'Kaydediliyor…' : dirty ? 'Değişiklikleri kaydet' : 'Kaydet'}
          </button>
        </footer>
      </aside>
    </div>
  );
}

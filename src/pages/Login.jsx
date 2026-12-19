import { useEffect, useMemo, useRef, useState } from 'react';
import { useData } from '../context/DataContext';
import '../styles/Login.css';

/*
 * GİRİŞ EKRANI — "Kese Kağıdı"
 * Kraft kâğıt zemin, ipe asılı fiyat etiketi (form), iki yanda gerçek ürünlerden fiyat kartları,
 * altta son eklenen ürünlerin kayan şeridi. Şifremi unuttum: etiket döner, arka yüzünde 3 adımlı sıfırlama.
 * Renk: %60 kraft, %30 krem etiket + mürekkep, %10 domates kırmızısı (mühür, buton, vurgu).
 */

const API_URL = '/api';

/* ---------------- Yardımcılar ---------------- */

const Svg = ({ size = 18, children, stroke = 2 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
const IcoAlert = (p) => <Svg {...p}><circle cx="12" cy="12" r="9" /><path d="M12 8v5M12 16.5v.01" /></Svg>;
const IcoBack = (p) => <Svg {...p}><path d="M19 12H5M11 6l-6 6 6 6" /></Svg>;
const IcoCheck = (p) => <Svg {...p}><path d="M5 12.5l4.5 4.5L19 7.5" /></Svg>;
const IcoMail = (p) => <Svg {...p}><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 7l9 6 9-6" /></Svg>;

function detectIdentity(value) {
  const v = value.trim();
  if (!v) return null;
  if (v.includes('@')) return 'E-posta';
  const digits = v.replace(/[\s()+-]/g, '');
  if (/^\d+$/.test(digits)) {
    if (digits.length === 10 && digits.startsWith('5')) return 'Telefon';
    if (digits.length === 11 && digits.startsWith('05')) return 'Telefon';
    if (digits.length === 10) return 'Vergi no';
    if (digits.length === 11) return 'TC kimlik';
    return 'Numara';
  }
  return 'Kullanıcı adı';
}

const fmtPrice = (n) => n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const priceText = (p) => (p.pbSembol && p.pbSembol !== '₺' ? `${p.pbSembol}${fmtPrice(p.price)}` : `${fmtPrice(p.price)} ₺`);
const NEW_MS = 3 * 24 * 60 * 60 * 1000; // son 3 günde eklenenler "yeni"
const isNew = (p) => p.createdAt && Date.now() - new Date(p.createdAt).getTime() < NEW_MS;
const isDesktop = () => typeof window !== 'undefined' && window.matchMedia('(min-width: 861px)').matches;
const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Ürün adına göre sabit bir meyve-sebze rengi (görseli olmayan ürünler için)
const SWATCHES = ['#e0482f', '#5b9a45', '#e8a51c', '#8a4fbf', '#ef7d2c', '#2f8f7a', '#c23a5b'];
const swatch = (name) => SWATCHES[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % SWATCHES.length];

/* ---------------- Yan kartlar: gerçek ürünlerden fiyat kartları ---------------- */

const SLOTS = 4;
const CARD_MS = 3800;

function ProductCard({ p, slot }) {
  return (
    <div className={`kr-pcard kr-slot-${slot}`} aria-hidden="true">
      <span className="kr-pcard-tape" />
      <div className="kr-pcard-body" key={p.id}>
        <div className="kr-pcard-img" style={{ '--sw': swatch(p.name) }}>
          <span>{p.name.charAt(0).toLocaleUpperCase('tr-TR')}</span>
          {p.image && <img src={p.image} alt="" loading="lazy" onError={e => { e.currentTarget.style.display = 'none'; }} />}
        </div>
        <div className="kr-pcard-name">{p.name}</div>
        <div className="kr-pcard-price">{priceText(p)}{p.unit && <small> / {p.unit}</small>}</div>
        {isNew(p) && <span className="kr-pcard-new">YENİ</span>}
      </div>
    </div>
  );
}

function SideCards({ pool }) {
  const n = pool.length;
  const [slots, setSlots] = useState(() => Array.from({ length: Math.min(SLOTS, n) }, (_, i) => i));
  const cursor = useRef(SLOTS);

  // Her seferinde tek bir kart dönüp sıradaki ürüne geçer
  useEffect(() => {
    if (n <= SLOTS || reducedMotion()) return;
    let k = 0;
    const t = setInterval(() => {
      const s = k % SLOTS;
      k += 1;
      const next = cursor.current % n;
      cursor.current += 1;
      setSlots(prev => prev.map((v, i) => (i === s ? next : v)));
    }, CARD_MS);
    return () => clearInterval(t);
  }, [n]);

  return slots.map((idx, s) => (pool[idx] ? <ProductCard key={s} slot={s} p={pool[idx]} /> : null));
}

/* ---------------- Alt şerit: son eklenen ürünler ---------------- */

function NewArrivals({ items }) {
  // Kısa listeyi şerit dolsun diye çoğalt
  const base = [];
  while (base.length < 10) base.push(...items);
  const row = (copy) => (
    <div className="kr-strip-row" aria-hidden={copy ? 'true' : undefined}>
      {base.map((p, i) => (
        <span className="kr-strip-item" key={`${p.id}-${i}`}>
          {isNew(p) && <em>yeni</em>}
          <b>{p.name}</b>
          <span className="kr-strip-price">{priceText(p)}</span>
          {p.unit && <small>/ {p.unit}</small>}
          <i aria-hidden="true">✿</i>
        </span>
      ))}
    </div>
  );
  return (
    <section className="kr-strip" aria-label="Son eklenen ürünler">
      <div className="kr-strip-label"><i className="kr-strip-dot" /> Tezgâha yeni gelenler</div>
      <div className="kr-strip-viewport">
        <div className="kr-strip-track" style={{ '--dur': `${Math.max(30, base.length * 4)}s` }}>
          {row(false)}{row(true)}
        </div>
      </div>
    </section>
  );
}

/* ---------------- Şifremi unuttum (etiketin arka yüzü) ---------------- */

const CODE_LEN = 6;
const CODE_TTL = 5 * 60; // sn — arka uç kodu 5 dk geçerli tutuyor
const RESEND_WAIT = 60;

function useCountdown() {
  const [end, setEnd] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!end) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [end]);
  const left = end ? Math.max(0, Math.ceil((end - now) / 1000)) : 0;
  return [left, (sec) => { setNow(Date.now()); setEnd(Date.now() + sec * 1000); }];
}
const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

const sendErrorText = (status) => ({
  404: 'Bu e-posta adresiyle kayıtlı bir hesap bulamadık.',
  429: 'Bugünlük e-posta gönderim sınırına ulaşıldı. Lütfen yarın tekrar deneyin.',
  503: 'E-posta servisi şu an çalışmıyor. Lütfen yöneticinizle iletişime geçin.',
}[status] || 'Kod gönderilemedi. Biraz sonra tekrar deneyin.');

function CodeBoxes({ value, onChange, disabled }) {
  const refs = useRef([]);
  const chars = Array.from({ length: CODE_LEN }, (_, i) => value[i] || '');
  const setAt = (i, ch) => {
    const arr = chars.slice();
    arr[i] = ch;
    onChange(arr.join('').slice(0, CODE_LEN));
  };
  const onInput = (i, e) => {
    const digits = e.target.value.replace(/\D/g, '');
    if (!digits) { setAt(i, ''); return; }
    if (digits.length > 1) { // yapıştırma / otomatik doldurma
      const merged = (chars.slice(0, i).join('') + digits).slice(0, CODE_LEN);
      onChange(merged);
      refs.current[Math.min(merged.length, CODE_LEN - 1)]?.focus();
      return;
    }
    setAt(i, digits);
    if (i < CODE_LEN - 1) refs.current[i + 1]?.focus();
  };
  const onKey = (i, e) => {
    if (e.key === 'Backspace' && !chars[i] && i > 0) { refs.current[i - 1]?.focus(); setAt(i - 1, ''); e.preventDefault(); }
    if (e.key === 'ArrowLeft' && i > 0) refs.current[i - 1]?.focus();
    if (e.key === 'ArrowRight' && i < CODE_LEN - 1) refs.current[i + 1]?.focus();
  };
  return (
    <div className="kr-code" role="group" aria-label="6 haneli doğrulama kodu">
      {chars.map((c, i) => (
        <input
          key={i}
          ref={el => { refs.current[i] = el; }}
          value={c}
          onChange={e => onInput(i, e)}
          onKeyDown={e => onKey(i, e)}
          onFocus={e => e.target.select()}
          inputMode="numeric"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          maxLength={CODE_LEN}
          disabled={disabled}
          aria-label={`${i + 1}. hane`}
          autoFocus={i === 0}
        />
      ))}
    </div>
  );
}

function ForgotFace({ initialEmail, onBack, onDone }) {
  const [step, setStep] = useState('email'); // email → code → pass → done
  const [email, setEmail] = useState(initialEmail);
  const [kind, setKind] = useState('customer'); // müşteri mi personel mi
  const [code, setCode] = useState('');
  const [pass, setPass] = useState('');
  const [pass2, setPass2] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [ttl, startTtl] = useCountdown();
  const [wait, startWait] = useCountdown();

  const post = (url, body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

  const sendCode = async () => {
    setError('');
    const mail = email.trim();
    if (!/^\S+@\S+\.\S+$/.test(mail)) { setError('Geçerli bir e-posta adresi yazın.'); return; }
    setBusy(true);
    try {
      // Önce müşteri hesabı, bulunamazsa personel hesabı
      let res = await post(`${API_URL}/send-reset-code`, { email: mail });
      let k = 'customer';
      if (res.status === 404) { res = await post(`${API_URL}/personeller-reset/send-code`, { email: mail }); k = 'staff'; }
      if (!res.ok) { setError(sendErrorText(res.status)); return; }
      setKind(k);
      setCode('');
      setStep('code');
      startTtl(CODE_TTL);
      startWait(RESEND_WAIT);
    } catch {
      setError('Sunucuya ulaşılamadı. Bağlantınızı kontrol edin.');
    } finally {
      setBusy(false);
    }
  };

  const verify = async () => {
    setError('');
    if (code.length !== CODE_LEN) { setError('Kodun 6 hanesini de girin.'); return; }
    if (ttl === 0) { setError('Kodun süresi doldu. Yeni kod isteyin.'); return; }
    if (kind === 'staff') { setStep('pass'); return; } // personel kodu son adımda doğrulanır
    setBusy(true);
    try {
      const res = await post(`${API_URL}/verify-reset-code`, { email: email.trim(), code });
      if (res.ok) setStep('pass');
      else setError('Kod hatalı ya da süresi dolmuş.');
    } catch {
      setError('Sunucuya ulaşılamadı. Bağlantınızı kontrol edin.');
    } finally {
      setBusy(false);
    }
  };

  const savePass = async () => {
    setError('');
    if (pass.length < 6) { setError('Yeni şifre en az 6 karakter olmalı.'); return; }
    if (pass !== pass2) { setError('İki şifre birbiriyle aynı değil.'); return; }
    setBusy(true);
    try {
      const url = kind === 'staff' ? `${API_URL}/personeller-reset/reset-password` : `${API_URL}/reset-password`;
      const res = await post(url, { email: email.trim(), code, newPassword: pass });
      if (res.ok) { setStep('done'); return; }
      if (res.status === 400) { setStep('code'); setError('Kod hatalı ya da süresi dolmuş. Kontrol edip tekrar deneyin.'); return; }
      setError('Şifre güncellenemedi. Biraz sonra tekrar deneyin.');
    } catch {
      setError('Sunucuya ulaşılamadı. Bağlantınızı kontrol edin.');
    } finally {
      setBusy(false);
    }
  };

  const submit = (e) => {
    e.preventDefault();
    if (busy) return;
    if (step === 'email') sendCode();
    else if (step === 'code') verify();
    else if (step === 'pass') savePass();
    else onDone(email.trim());
  };

  const stepNo = { email: 1, code: 2, pass: 3, done: 3 }[step];

  return (
    <form className="kr-face kr-forgot" onSubmit={submit} noValidate>
      <div className="kr-tag-top">
        <button type="button" className="kr-back" onClick={onBack}><IcoBack size={15} /> Girişe dön</button>
        <span className="kr-steps" aria-label={`Adım ${stepNo} / 3`}>
          {[1, 2, 3].map(i => <i key={i} className={i < stepNo || step === 'done' ? 'is-done' : i === stepNo ? 'is-on' : ''} />)}
        </span>
      </div>

      {step === 'email' && (
        <div className="kr-step" key="email">
          <div className="kr-hello">Olur böyle şeyler!</div>
          <h1 className="kr-title">Şifrenizi mi unuttunuz?</h1>
          <p className="kr-sub">Hesabınızdaki e-posta adresini yazın, size 6 haneli bir kod gönderelim.</p>
          <label className="kr-field">
            <span>E-posta adresiniz</span>
            <input type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" autoCapitalize="none" spellCheck={false} autoFocus />
          </label>
        </div>
      )}

      {step === 'code' && (
        <div className="kr-step" key="code">
          <div className="kr-hello">Postanızı kontrol edin</div>
          <h1 className="kr-title">Kodu yazın</h1>
          <p className="kr-sub kr-sent"><IcoMail size={15} /> <span><b>{email.trim()}</b> adresine gönderdik.</span></p>
          <CodeBoxes value={code} onChange={setCode} disabled={busy} />
          <div className="kr-code-meta">
            <span className={ttl < 60 ? 'is-low' : ''}>{ttl > 0 ? `Kod ${mmss(ttl)} geçerli` : 'Kodun süresi doldu'}</span>
            <button type="button" className="kr-inline" disabled={wait > 0 || busy} onClick={sendCode}>
              {wait > 0 ? `Tekrar gönder (${mmss(wait)})` : 'Kodu tekrar gönder'}
            </button>
          </div>
          <button type="button" className="kr-inline kr-change" onClick={() => { setStep('email'); setError(''); }}>E-postayı değiştir</button>
        </div>
      )}

      {step === 'pass' && (
        <div className="kr-step" key="pass">
          <div className="kr-hello">Son adım</div>
          <h1 className="kr-title">Yeni şifrenizi belirleyin</h1>
          <label className="kr-field">
            <span>Yeni şifre <button type="button" onClick={() => setShow(v => !v)}>{show ? 'gizle' : 'göster'}</button></span>
            <input type={show ? 'text' : 'password'} value={pass} onChange={e => setPass(e.target.value)} autoComplete="new-password" autoFocus />
          </label>
          <label className="kr-field">
            <span>Yeni şifre (tekrar)</span>
            <input type={show ? 'text' : 'password'} value={pass2} onChange={e => setPass2(e.target.value)} autoComplete="new-password" />
          </label>
          <ul className="kr-rules">
            <li className={pass.length >= 6 ? 'is-ok' : ''}><IcoCheck size={14} stroke={3} /> En az 6 karakter</li>
            <li className={pass && pass === pass2 ? 'is-ok' : ''}><IcoCheck size={14} stroke={3} /> İki şifre aynı</li>
          </ul>
        </div>
      )}

      {step === 'done' && (
        <div className="kr-step kr-done" key="done">
          <div className="kr-hello">Tamamdır!</div>
          <h1 className="kr-title">Şifreniz yenilendi</h1>
          <p className="kr-sub">Artık yeni şifrenizle giriş yapabilirsiniz.</p>
          <div className="kr-stamp kr-stamp-static">YENİLENDİ</div>
        </div>
      )}

      {error && <p className="kr-error" role="alert"><IcoAlert size={17} /> {error}</p>}

      <button className="kr-stamp-btn" type="submit" disabled={busy}>
        {busy ? 'Bir saniye…' : { email: 'Kod gönder', code: 'Doğrula', pass: 'Şifremi yenile', done: 'Giriş yap' }[step]}
      </button>
    </form>
  );
}

/* ---------------- Giriş ekranı ---------------- */

export default function Login({ onLogin }) {
  const { siteSettings, products } = useData();
  const siteName = siteSettings?.site_adi || 'Bostan Manav';
  const logo = siteSettings?.logo || '';

  const [face, setFace] = useState('login'); // login | forgot
  const [turned, setTurned] = useState(false); // ilk açılışta dönme animasyonu oynamasın
  const [user, setUser] = useState('');
  const [pass, setPass] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [capsOn, setCapsOn] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [shake, setShake] = useState(false);
  const [stamped, setStamped] = useState(false);
  const [notice, setNotice] = useState('');
  const [autoFocus] = useState(isDesktop); // mobilde klavye açılıp ekranı kapatmasın
  const rootRef = useRef(null);

  const identity = detectIdentity(user);
  const today = new Date().toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' });

  // Gerçek ürünler: fiyatı olanlar, en son eklenen en başta
  const { recent, pool } = useMemo(() => {
    const list = (Array.isArray(products) ? products : []).filter(p => p?.name && Number.isFinite(p.price) && p.price > 0);
    const time = (p) => (p.createdAt ? new Date(p.createdAt).getTime() : 0);
    const sorted = list.slice().sort((a, b) => (time(b) - time(a)) || ((b.id || 0) - (a.id || 0)));
    return { recent: sorted.slice(0, 16), pool: sorted.slice(0, 24) };
  }, [products]);

  // Etiket fareye doğru hafifçe döner
  const onMove = (e) => {
    const el = rootRef.current;
    if (!el || e.pointerType !== 'mouse') return;
    const dx = e.clientX / window.innerWidth - 0.5;
    el.style.setProperty('--kr-sway', `${(dx * 6).toFixed(2)}deg`);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting || stamped) return;
    setError('');
    setNotice('');
    if (!user.trim() || !pass) {
      setError('Kullanıcı bilginizi ve şifrenizi yazın.');
      setShake(true);
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`${API_URL}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identity: user.trim(), password: pass }),
      });
      if (!res.ok) throw new Error('Bilgileriniz hatalı. Lütfen kontrol edip tekrar deneyin.');
      const data = await res.json();

      // Arka uçtan gelen veriyi ön yüz biçimine çevir
      const mappedUser = {
        id: data.user.id,
        username: data.user.kullanici_adi || data.user.ad_soyad,
        contact: data.user.ad_soyad,
        role: data.role,
        allowedPages: data.role === 'staff' ? (data.user.yetkiler || []) : [],
        ...data.user,
        name: data.user.ad_soyad,
        taxId: data.user.vkn_tc,
        phone: data.user.telefon,
        email: data.user.eposta,
        address: data.user.adres || '',
        discount: data.user.iskonto_orani || '0',
        fiyatTanimlariId: data.user.fiyat_tanimlari_id ? parseInt(data.user.fiyat_tanimlari_id) : null,
      };
      delete mappedUser.sifre; // şifre oturumda tutulmaz

      setSubmitting(false);
      setStamped(true); // önce "ONAYLANDI" mührü basılır
      setTimeout(() => onLogin(mappedUser), reducedMotion() ? 0 : 750);
    } catch (err) {
      setError(err.message === 'Failed to fetch' ? 'Sunucuya ulaşılamadı. İnternet bağlantınızı kontrol edin.' : err.message);
      setShake(true);
      setSubmitting(false);
    }
  };

  const trackCaps = (e) => { if (e.getModifierState) setCapsOn(e.getModifierState('CapsLock')); };
  const openForgot = () => { setError(''); setNotice(''); setTurned(true); setFace('forgot'); };
  const backFromForgot = (mail) => {
    setFace('login');
    if (typeof mail === 'string' && mail) {
      setUser(mail);
      setPass('');
      setNotice('Şifreniz yenilendi. Yeni şifrenizle giriş yapabilirsiniz.');
    }
  };

  return (
    <div
      className="kr-root"
      ref={rootRef}
      onPointerMove={onMove}
      onPointerLeave={() => rootRef.current?.style.setProperty('--kr-sway', '0deg')}
    >
      <div className="kr-stage">
        {pool.length > 0 && <SideCards pool={pool} />}

        <div className="kr-nail" aria-hidden="true" />
        <div className={`kr-hang${shake ? ' kr-wobble' : ''}`} onAnimationEnd={e => { if (e.animationName === 'kr-wobble') setShake(false); }}>
          <div className="kr-swing">
            <div className="kr-string" aria-hidden="true" />
            <div className={`kr-tag${turned ? ' kr-turn' : ''}`} key={face}>
              <span className="kr-hole" aria-hidden="true" />

              {face === 'login' ? (
                <form className="kr-face" onSubmit={handleSubmit} noValidate>
                  <div className="kr-tag-top">
                    <span>{today.toLocaleUpperCase('tr-TR')}</span>
                    <span>GÜNLÜK FİYAT</span>
                  </div>
                  <div className="kr-hello">Hoş geldiniz!</div>
                  <h1 className="kr-brand">
                    {logo && <img src={logo} alt="" />}
                    <span>{siteName}</span>
                  </h1>
                  <p className="kr-sub">Hesabınıza giriş yapın, fiyatlarınız sizi bekliyor.</p>

                  {notice && <p className="kr-notice" role="status"><IcoCheck size={16} stroke={3} /> {notice}</p>}

                  <label className="kr-field">
                    <span>Kim geldi? <em>{identity || 'e-posta · telefon · ad'}</em></span>
                    <input
                      value={user}
                      onChange={e => setUser(e.target.value)}
                      autoComplete="username"
                      autoCapitalize="none"
                      spellCheck={false}
                      autoFocus={autoFocus}
                    />
                  </label>
                  <label className="kr-field">
                    <span>Şifre <button type="button" onClick={() => setShowPass(v => !v)}>{showPass ? 'gizle' : 'göster'}</button></span>
                    <input
                      type={showPass ? 'text' : 'password'}
                      value={pass}
                      onChange={e => setPass(e.target.value)}
                      onKeyUp={trackCaps}
                      onKeyDown={trackCaps}
                      autoComplete="current-password"
                    />
                  </label>
                  {capsOn && <p className="kr-caps">Büyük harf kilidi (Caps Lock) açık</p>}

                  {error && <p className="kr-error" role="alert"><IcoAlert size={17} /> {error}</p>}

                  <button className="kr-stamp-btn" type="submit" disabled={submitting || stamped}>
                    {submitting ? 'Bakılıyor…' : 'Giriş Yap'}
                  </button>
                  <button type="button" className="kr-link" onClick={openForgot}>Şifremi unuttum</button>

                  {stamped && <div className="kr-stamp" aria-live="polite">ONAYLANDI</div>}
                </form>
              ) : (
                <ForgotFace initialEmail={user.includes('@') ? user.trim() : ''} onBack={() => backFromForgot()} onDone={backFromForgot} />
              )}
            </div>
          </div>
        </div>
      </div>

      {recent.length > 0 && <NewArrivals items={recent} />}
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import { useData } from '../../context/DataContext';
import ForgotForm from './ForgotForm';
import LiveTitle from './LiveTitle';
import Ticker from './Ticker';
import { Clock } from './widgets';
import { playCurtain } from './curtain';
import { IcoAlert, IcoArrow, IcoCheck } from './icons';
import { API_URL, detectIdentity, firstName, isDesktop, reducedMotion, sleep } from './helpers';
import './login.css';

/*
 * GİRİŞ EKRANI — "Gazete Baskısı"
 * Tek parça kâğıt zemin: dev, harfleri fareyle kalınlaşan başlık; ortada logodan bir mühür; mürekkep siyahı giriş kartı;
 * altta gerçek ürün ve fiyatların aktığı iki sıra. Vurgu rengi logodan gelir (bkz. utils/brandTheme.js).
 * Mobilde ayrı düzen: üstte başlık, ortada şerit, altta başparmağa uygun alttan açılan giriş sayfası.
 */

// Şerit kısa bir ürün listesinde de dolu görünsün diye listeyi çoğaltır
const fillTo = (list, min) => {
  if (!list.length) return list;
  const out = [];
  while (out.length < min) out.push(...list);
  return out;
};

export default function Login({ onLogin }) {
  const { siteSettings, products } = useData();
  const siteName = siteSettings?.site_adi || 'Bostan Manav';
  const logo = siteSettings?.logo || '';

  const [face, setFace] = useState('login'); // login | forgot
  const [user, setUser] = useState('');
  const [pass, setPass] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [capsOn, setCapsOn] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [typing, setTyping] = useState(false);
  const [autoFocus] = useState(isDesktop); // mobilde klavye açılıp ekranı kapatmasın
  const btnRef = useRef(null);
  const cardRef = useRef(null);
  const typingTimer = useRef(0);

  const identity = detectIdentity(user);
  const today = new Date();

  // Gerçek ürünler: fiyatı olanlar, en son eklenen en başta
  const { pool, tickerItems } = useMemo(() => {
    const list = (Array.isArray(products) ? products : []).filter((p) => p?.name && Number.isFinite(p.price) && p.price > 0);
    const time = (p) => (p.createdAt ? new Date(p.createdAt).getTime() : 0);
    const sorted = list.slice().sort((a, b) => (time(b) - time(a)) || ((b.id || 0) - (a.id || 0)));
    return { pool: sorted, tickerItems: fillTo(sorted.slice(0, 20), 8) };
  }, [products]);

  // Klavye açıkken (mobil) başlık küçülür, form görünür kalır
  const onFocus = () => { clearTimeout(typingTimer.current); setTyping(true); };
  const onBlur = () => { clearTimeout(typingTimer.current); typingTimer.current = setTimeout(() => setTyping(false), 140); };
  useEffect(() => () => clearTimeout(typingTimer.current), []);

  // Hatalı girişte kart iki yana sallanır (Web Animations: kartın giriş animasyonunu yeniden başlatmaz)
  const shakeCard = () => {
    cardRef.current?.animate(
      [{ transform: 'none' }, { transform: 'translateX(-9px)', offset: .15 }, { transform: 'translateX(9px)', offset: .35 }, { transform: 'translateX(-9px)', offset: .55 }, { transform: 'translateX(9px)', offset: .75 }, { transform: 'none' }],
      { duration: 480, easing: 'cubic-bezier(.22, 1, .36, 1)' },
    );
  };

  // Düğme imlecin üstünde hafifçe ona doğru çekilir
  const magnet = (e) => {
    const b = btnRef.current;
    if (!b || e.pointerType !== 'mouse') return;
    const r = b.getBoundingClientRect();
    b.style.setProperty('--tx', `${(((e.clientX - r.left) / r.width - 0.5) * 10).toFixed(1)}px`);
    b.style.setProperty('--ty', `${(((e.clientY - r.top) / r.height - 0.5) * 6).toFixed(1)}px`);
  };
  const unmagnet = () => { btnRef.current?.style.setProperty('--tx', '0px'); btnRef.current?.style.setProperty('--ty', '0px'); };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting || done) return;
    setError('');
    setNotice('');
    if (!user.trim() || !pass) {
      setError('Kullanıcı bilginizi ve şifrenizi yazın.');
      shakeCard();
      return;
    }
    setSubmitting(true);
    let mappedUser;
    try {
      const res = await fetch(`${API_URL}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identity: user.trim(), password: pass }),
      });
      if (!res.ok) throw new Error('Bilgileriniz hatalı. Lütfen kontrol edip tekrar deneyin.');
      const data = await res.json();

      // Arka uçtan gelen veriyi ön yüz biçimine çevir
      mappedUser = {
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
    } catch (err) {
      setError(err.message === 'Failed to fetch' ? 'Sunucuya ulaşılamadı. İnternet bağlantınızı kontrol edin.' : err.message);
      shakeCard();
      setSubmitting(false);
      return;
    }

    setSubmitting(false);
    setDone(true);
    if (reducedMotion()) { onLogin(mappedUser); return; }

    // Düğmeden büyüyen perde ekranı kaplar; uygulama arkada açılır, perde solarak kalkar
    const r = btnRef.current?.getBoundingClientRect();
    const curtain = playCurtain({
      x: r ? r.left + r.width / 2 : window.innerWidth / 2,
      y: r ? r.top + r.height / 2 : window.innerHeight / 2,
      name: firstName(mappedUser.name),
    });
    await curtain.covered;
    await sleep(520);
    onLogin(mappedUser);
    curtain.leave();
  };

  const trackCaps = (e) => { if (e.getModifierState) setCapsOn(e.getModifierState('CapsLock')); };
  const openForgot = () => { setError(''); setNotice(''); setFace('forgot'); };
  const backFromForgot = (mail) => {
    setFace('login');
    if (typeof mail === 'string' && mail) {
      setUser(mail);
      setPass('');
      setNotice('Şifreniz yenilendi. Yeni şifrenizle giriş yapabilirsiniz.');
    }
  };

  return (
    <div className={`lx${typing ? ' is-typing' : ''}${done ? ' is-done' : ''}`}>
      <header className="lx-mast">
        <div className="lx-brand">
          <span className="lx-brand-mark">{logo ? <img src={logo} alt="" /> : siteName.charAt(0).toLocaleUpperCase('tr-TR')}</span>
          <b>{siteName}</b>
        </div>
        <div className="lx-issue">{today.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', weekday: 'long' })}</div>
        <div className="lx-live"><i className="lx-live-dot" /><span>Fiyatlar güncel</span><Clock /></div>
      </header>

      <main className="lx-main">
        <section className="lx-hero">
          <LiveTitle paused={typing && !isDesktop()} />
          <p className="lx-lead">Güncel liste, size özel fiyatlar, tek giriş. Hesabınızla devam edin.</p>
        </section>

        <section className="lx-stage">
          <div
            className="lx-card"
            ref={cardRef}
            onFocus={onFocus}
            onBlur={onBlur}
          >
            {face === 'login' ? (
              <form className="lx-form lx-swap" onSubmit={handleSubmit} noValidate>
                <div className="lx-card-top lx-card-top-login">
                  <span className="lx-kicker">Giriş</span>
                  
                </div>
                <h1 className="lx-h">Hoş geldiniz<span className="lx-dot">.</span></h1>
                <p className="lx-p">E-posta, telefon, vergi numarası ya da kullanıcı adınızla girin.</p>

                {notice && <p className="lx-notice" role="status"><IcoCheck size={16} stroke={3} /> {notice}</p>}

                <label className="lx-field">
                  <span className="lx-label">
                    <b>Kullanıcı</b>
                    {identity && <em className="lx-chip" key={identity}>{identity}</em>}
                  </span>
                  <input
                    value={user}
                    onChange={(e) => setUser(e.target.value)}
                    placeholder="e-posta, telefon veya ad"
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    autoFocus={autoFocus}
                  />
                  <i className="lx-underline" />
                </label>

                <label className="lx-field">
                  <span className="lx-label">
                    <b>Şifre</b>
                    <button type="button" className="lx-toggle" onClick={() => setShowPass((v) => !v)} tabIndex={-1}>{showPass ? 'gizle' : 'göster'}</button>
                  </span>
                  <input
                    type={showPass ? 'text' : 'password'}
                    value={pass}
                    onChange={(e) => setPass(e.target.value)}
                    onKeyUp={trackCaps}
                    onKeyDown={trackCaps}
                    placeholder="••••••••"
                    autoComplete="current-password"
                  />
                  <i className="lx-underline" />
                </label>
                {capsOn && <p className="lx-caps">Büyük harf kilidi (Caps Lock) açık</p>}

                {error && <p className="lx-error" role="alert"><IcoAlert size={17} /> {error}</p>}

                <button
                  ref={btnRef}
                  className={`lx-btn${submitting ? ' is-busy' : ''}`}
                  type="submit"
                  disabled={submitting || done}
                  onPointerMove={magnet}
                  onPointerLeave={unmagnet}
                >
                  <span>{submitting ? 'Bakılıyor' : 'Giriş yap'}</span>
                  <i className="lx-btn-arrow">
                    {submitting ? <b className="lx-dots"><u /><u /><u /></b> : <IcoArrow size={20} stroke={2.4} />}
                  </i>
                </button>
                <button type="button" className="lx-link" onClick={openForgot}>Şifremi unuttum</button>
              </form>
            ) : (
              <ForgotForm initialEmail={user.includes('@') ? user.trim() : ''} onBack={() => backFromForgot()} onDone={backFromForgot} />
            )}
          </div>
        </section>
      </main>

      {pool.length > 0 && <Ticker items={tickerItems} />}
    </div>
  );
}

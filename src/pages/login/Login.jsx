import { useEffect, useMemo, useRef, useState } from 'react';
import { useData } from '../../context/DataContext';
import Backdrop from './Backdrop';
import ForgotForm from './ForgotForm';
import Morph from './Morph';
import Orbit from './Orbit';
import Preview from './Preview';
import Strip from './Strip';
import { playCurtain } from './curtain';
import { IcoAlert, IcoArrow, IcoCheck, IcoEye, IcoEyeOff, IcoLock, IcoUser } from './icons';
import { API_URL, detectIdentity, firstName, hasFinePointer, isDesktop, reducedMotion, sleep } from './helpers';
import './login.css';

/*
 * GİRİŞ EKRANI — "Temiz ve Ferah"
 * Açık zemin, yumuşak vurgu renginde ışık lekeleri, cam görünümlü giriş kartı.
 * Masaüstü: solda karşılama ve süzülen önizleme kartları, sağda giriş kartı.
 * Mobil: üstte logo ve karşılama, altta başparmağa uygun alttan açılan giriş sayfası.
 * Renkler styles/tokens.css'ten gelir (sabit yumuşak indigo vurgu).
 */

export default function Login({ onLogin }) {
  const { siteSettings, products } = useData();
  const siteName = siteSettings?.site_adi || 'Bostan Manav';
  const logo = siteSettings?.logo || '';
  const initial = siteName.charAt(0).toLocaleUpperCase('tr-TR');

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
  const rootRef = useRef(null);
  const btnRef = useRef(null);
  const cardRef = useRef(null);
  const typingTimer = useRef(0);

  const identity = detectIdentity(user);

  // Alt şerit: fiyatı olan gerçek ürünler, en yeni en başta (az ürün varsa liste tekrarlanıp doldurulur)
  const stripItems = useMemo(() => {
    const list = (Array.isArray(products) ? products : []).filter((p) => p?.name && Number.isFinite(p.price) && p.price > 0);
    const time = (p) => (p.createdAt ? new Date(p.createdAt).getTime() : 0);
    const top = list.slice().sort((a, b) => (time(b) - time(a)) || ((b.id || 0) - (a.id || 0))).slice(0, 20);
    const out = [];
    while (top.length && out.length < 8) out.push(...top);
    return out.length ? out : top;
  }, [products]);

  // Klavye açıkken (mobil) üst alan küçülür, form görünür kalır
  const onFocus = () => { clearTimeout(typingTimer.current); setTyping(true); };
  const onBlur = () => { clearTimeout(typingTimer.current); typingTimer.current = setTimeout(() => setTyping(false), 140); };
  useEffect(() => () => clearTimeout(typingTimer.current), []);

  // Fare hareketi arka plandaki ışıkları ve önizleme kartlarını çok hafif kaydırır (yalnızca masaüstü, ucuz)
  useEffect(() => {
    const el = rootRef.current;
    if (!el || reducedMotion() || !hasFinePointer()) return undefined;
    let raf = 0;
    let nx = 0;
    let ny = 0;
    const apply = () => {
      raf = 0;
      el.style.setProperty('--px', nx.toFixed(3));
      el.style.setProperty('--py', ny.toFixed(3));
    };
    const onMove = (e) => {
      nx = (e.clientX / window.innerWidth) * 2 - 1;
      ny = (e.clientY / window.innerHeight) * 2 - 1;
      if (!raf) raf = requestAnimationFrame(apply);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => { window.removeEventListener('pointermove', onMove); cancelAnimationFrame(raf); };
  }, []);

  // Hatalı girişte kart iki yana sallanır (Web Animations: kartın giriş animasyonunu yeniden başlatmaz)
  const shakeCard = () => {
    if (reducedMotion()) return;
    cardRef.current?.animate(
      [{ transform: 'none' }, { transform: 'translateX(-9px)', offset: .15 }, { transform: 'translateX(9px)', offset: .35 }, { transform: 'translateX(-6px)', offset: .55 }, { transform: 'translateX(5px)', offset: .75 }, { transform: 'none' }],
      { duration: 480, easing: 'cubic-bezier(.22, 1, .36, 1)' },
    );
  };

  // Düğme imlecin üstünde hafifçe ona doğru çekilir
  const magnet = (e) => {
    const b = btnRef.current;
    if (!b || e.pointerType !== 'mouse') return;
    const r = b.getBoundingClientRect();
    b.style.setProperty('--tx', `${(((e.clientX - r.left) / r.width - 0.5) * 8).toFixed(1)}px`);
    b.style.setProperty('--ty', `${(((e.clientY - r.top) / r.height - 0.5) * 5).toFixed(1)}px`);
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

    // Düğmeden büyüyen açık renkli perde ekranı kaplar; uygulama arkada açılır, perde solarak kalkar
    const r = btnRef.current?.getBoundingClientRect();
    const curtain = playCurtain({
      x: r ? r.left + r.width / 2 : window.innerWidth / 2,
      y: r ? r.top + r.height / 2 : window.innerHeight / 2,
      name: firstName(mappedUser.name),
    });
    await curtain.covered;
    await sleep(820);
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
    <div className={`lx${typing ? ' is-typing' : ''}${done ? ' is-done' : ''}${stripItems.length ? ' has-strip' : ''}`} ref={rootRef}>
      <Backdrop />

      <div className="lx-shell">
        <section className="lx-intro">
          <div className="lx-brand">
            <span className="lx-brand-mark">{logo ? <img src={logo} alt="" /> : initial}</span>
            <b>{siteName}</b>
          </div>

          <div className="lx-copy">
            <h2 className="lx-title">
              <span className="lx-line">
                <span className="lx-w" style={{ '--i': 0 }}>Size</span>{' '}
                <span className="lx-w" style={{ '--i': 1 }}>özel</span>{' '}
                <span className="lx-w" style={{ '--i': 2 }}>fiyatlar,</span>
              </span>
              <span className="lx-line">
                <span className="lx-w" style={{ '--i': 3 }}>tek</span>{' '}
                <span className="lx-w" style={{ '--i': 4 }}>girişte</span>{' '}
                <span className="lx-w" style={{ '--i': 5 }}>
                  <span className="lx-hl">
                    hazır
                    <svg className="lx-hl-svg" viewBox="0 0 120 12" preserveAspectRatio="none" aria-hidden="true"><path pathLength="1" d="M3 8.5C25 3 55 3 80 6.5S108 9 117 4" /></svg>
                  </span>.
                </span>
              </span>
            </h2>
            <p className="lx-lead">Güncel liste, size özel fiyatlar ve hızlı sipariş. Hesabınızla devam edin.</p>
            <Preview logo={logo} siteName={siteName} />
          </div>

        </section>

        <Orbit logo={logo} initial={initial} />

        <section className="lx-stage">
          <Morph className="lx-card" outerRef={cardRef} onFocus={onFocus} onBlur={onBlur}>
            <div>
              {face === 'login' ? (
                <form className={`lx-form lx-swap${error ? ' has-error' : ''}`} onSubmit={handleSubmit} noValidate>
                  <div className="lx-s" style={{ '--k': 0 }}>
                    <h1 className="lx-h">Hoş geldiniz</h1>
                    <p className="lx-p">E-posta, telefon, vergi numarası ya da kullanıcı adınızla giriş yapın.</p>
                  </div>

                  {notice && <p className="lx-notice" role="status"><IcoCheck size={16} stroke={3} /> {notice}</p>}

                  <label className="lx-field lx-s" style={{ '--k': 1 }}>
                    <span className="lx-label">
                      <b>Kullanıcı</b>
                      {identity && <em className="lx-chip" key={identity}>{identity}</em>}
                    </span>
                    <span className="lx-input">
                      <IcoUser size={19} />
                      <input
                        value={user}
                        onChange={(e) => setUser(e.target.value)}
                        placeholder="e-posta, telefon veya ad"
                        autoComplete="username"
                        autoCapitalize="none"
                        spellCheck={false}
                        autoFocus={autoFocus}
                      />
                    </span>
                  </label>

                  <label className="lx-field lx-s" style={{ '--k': 2 }}>
                    <span className="lx-label"><b>Şifre</b></span>
                    <span className="lx-input">
                      <IcoLock size={19} />
                      <input
                        type={showPass ? 'text' : 'password'}
                        value={pass}
                        onChange={(e) => setPass(e.target.value)}
                        onKeyUp={trackCaps}
                        onKeyDown={trackCaps}
                        placeholder="Şifrenizi yazın"
                        autoComplete="current-password"
                      />
                      <button
                        type="button"
                        className="lx-toggle"
                        onClick={() => setShowPass((v) => !v)}
                        tabIndex={-1}
                        aria-label={showPass ? 'Şifreyi gizle' : 'Şifreyi göster'}
                        aria-pressed={showPass}
                      >
                        {showPass ? <IcoEyeOff size={19} /> : <IcoEye size={19} />}
                      </button>
                    </span>
                  </label>
                  {capsOn && <p className="lx-caps">Büyük harf kilidi (Caps Lock) açık</p>}

                  {error && <p className="lx-error" role="alert"><IcoAlert size={18} /> <span>{error}</span></p>}

                  <div className="lx-s lx-actions" style={{ '--k': 3 }}>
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
                  </div>
                </form>
              ) : (
                <ForgotForm initialEmail={user.includes('@') ? user.trim() : ''} onBack={() => backFromForgot()} onDone={backFromForgot} />
              )}
            </div>
          </Morph>
        </section>
      </div>

      <Strip items={stripItems} />
    </div>
  );
}

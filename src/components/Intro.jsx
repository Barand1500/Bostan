import { useEffect, useLayoutEffect, useState } from 'react';
import { useData } from '../context/DataContext';
import { markIntroEnd } from '../utils/introClock';
import './Intro.css';

/**
 * Siteye ilk girişte kısa açılış animasyonu ("Temiz ve Ferah" dili).
 * Açık zeminde logo yaylanarak belirir, işletme adı harf harf yükselir, ince bir ilerleme çizgisi dolar;
 * sonra perde yumuşakça solup giriş ekranını açar.
 * - Toplam ~2,5 sn; tıklayınca, dokununca veya herhangi bir tuşa basınca hemen geçilir.
 * - Her tarayıcı oturumunda (sekme) bir kez gösterilir; sayfa yenilenince tekrar çıkmaz.
 * - "Hareketi azalt" ayarı açık olanlara hiç gösterilmez.
 * Gösterilirken <html data-intro> işaretlenir; giriş ekranı kendi animasyonlarını bu bitince oynatır.
 */
const SEEN_KEY = 'bx-intro-seen';
const HOLD_MS = 1900; // her şey yerine oturduktan sonra bekleme
const OUT_MS = 750;   // normal çıkış
const SKIP_MS = 340;  // tıklayınca hızlı çıkış

// Sayfa yüklenirken bir kez karar verilir (React StrictMode çift çağrısından etkilenmesin diye modül düzeyinde)
const SHOULD_SHOW = (() => {
  if (typeof window === 'undefined') return false;
  if (window.location.pathname === '/erisim-yok') return false;
  if (window.location.pathname.replace(/\/+$/, '') === '/kart') return false; // QR ile gelen kişi beklemesin
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  try {
    if (sessionStorage.getItem(SEEN_KEY)) return false;
    sessionStorage.setItem(SEEN_KEY, '1');
  } catch { /* gizli sekme vb.: yine de göster */ }
  return true;
})();
if (SHOULD_SHOW) markIntroEnd(HOLD_MS + OUT_MS);

// Yazı boyutu: en uzun kelime ekrana sığacak kadar; telefonda kelimeler alt alta dizilir
const nameSize = (words) => {
  const longest = Math.max(...words.map((w) => w.length), 4);
  return `min(calc((100vw - 56px) / ${(longest * 0.62).toFixed(2)}), 84px, 13vh)`;
};

export default function Intro() {
  const { siteSettings } = useData();
  const [phase, setPhase] = useState(SHOULD_SHOW ? 'in' : 'done'); // in → out → done
  const [skipped, setSkipped] = useState(false);

  const siteName = siteSettings?.site_adi || 'Bostan';
  const logo = siteSettings?.logo || '';
  const [hint] = useState(() => (window.matchMedia('(pointer: fine)').matches ? 'Geçmek için tıklayın' : 'Geçmek için dokunun'));

  // Giriş ekranının animasyonlarını açılış bitene kadar beklet
  useLayoutEffect(() => {
    const root = document.documentElement;
    if (phase === 'in') root.setAttribute('data-intro', 'on');
    else root.removeAttribute('data-intro');
    return () => root.removeAttribute('data-intro');
  }, [phase]);

  useEffect(() => {
    if (phase === 'done') return undefined;
    const t = setTimeout(
      () => setPhase(phase === 'in' ? 'out' : 'done'),
      phase === 'in' ? HOLD_MS : (skipped ? SKIP_MS : OUT_MS),
    );
    return () => clearTimeout(t);
  }, [phase, skipped]);

  const skip = () => {
    if (phase !== 'in') return;
    markIntroEnd(SKIP_MS);
    setSkipped(true);
    setPhase('out');
  };

  // Klavyeden de geçilebilsin
  useEffect(() => {
    if (phase !== 'in') return undefined;
    const onKey = () => { markIntroEnd(SKIP_MS); setSkipped(true); setPhase('out'); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase]);

  if (phase === 'done') return null;

  const words = siteName.split(/\s+/);
  let n = 0; // harfin genel sırası (gecikme için)
  return (
    <div
      className={`bx-intro is-${phase}${skipped ? ' is-skip' : ''}`}
      onPointerDown={skip}
      role="presentation"
    >
      <div className="bx-intro-stage">
        <span className="bx-intro-mark">
          {logo ? <img src={logo} alt="" /> : siteName.charAt(0).toLocaleUpperCase('tr-TR')}
        </span>
        <div className="bx-intro-name" style={{ fontSize: nameSize(words) }} aria-label={siteName}>
          {words.map((word, w) => (
            <span className="bx-intro-word" key={w} aria-hidden="true">
              {[...word].map((ch) => <span className="bx-intro-ch" style={{ '--i': n++ }} key={n}>{ch}</span>)}
            </span>
          ))}
        </div>
        <span className="bx-intro-bar" aria-hidden="true"><i /></span>
        <span className="bx-intro-tag">Günlük fiyat listesi</span>
      </div>
      <span className="bx-intro-hint">{hint}</span>
    </div>
  );
}

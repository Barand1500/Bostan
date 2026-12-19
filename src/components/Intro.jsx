import { useEffect, useLayoutEffect, useState } from 'react';
import { useData } from '../context/DataContext';
import { markIntroEnd } from '../utils/introClock';
import './Intro.css';

/**
 * Siteye ilk girişte kısa açılış animasyonu (Tasarım 2.0, "Kese Kağıdı" dili).
 * Kraft kâğıt üzerine yuvarlak bir mühür basılır, çevresindeki yazı döner; sonra kâğıt perde gibi yukarı kalkar.
 * - Toplam ~2,5 sn; tıklayınca, dokununca veya herhangi bir tuşa basınca hemen geçilir.
 * - Her tarayıcı oturumunda (sekme) bir kez gösterilir; sayfa yenilenince tekrar çıkmaz.
 * - "Hareketi azalt" ayarı açık olanlara hiç gösterilmez.
 * Gösterilirken <html data-intro> işaretlenir; giriş ekranı kendi animasyonlarını bu bitince oynatır.
 */
const SEEN_KEY = 'bx-intro-seen';
const HOLD_MS = 1900; // halkalar çizilip logo göründükten sonra bekleme
const OUT_MS = 650;   // normal çıkış
const SKIP_MS = 320;  // tıklayınca hızlı çıkış

// Sayfa yüklenirken bir kez karar verilir (React StrictMode çift çağrısından etkilenmesin diye modül düzeyinde)
const SHOULD_SHOW = (() => {
  if (typeof window === 'undefined') return false;
  if (window.location.pathname === '/erisim-yok' || window.location.pathname === '/tasarim') return false;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  try {
    if (sessionStorage.getItem(SEEN_KEY)) return false;
    sessionStorage.setItem(SEEN_KEY, '1');
  } catch { /* gizli sekme vb.: yine de göster */ }
  return true;
})();
if (SHOULD_SHOW) markIntroEnd(HOLD_MS + OUT_MS);

const initials = (name) => (name || 'B').trim().split(/\s+/).slice(0, 2).map(w => w.charAt(0)).join('').toLocaleUpperCase('tr-TR');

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
    if (phase === 'done') return;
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
    if (phase !== 'in') return;
    const onKey = () => { markIntroEnd(SKIP_MS); setSkipped(true); setPhase('out'); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase]);

  if (phase === 'done') return null;

  return (
    <div
      className={`bx-intro is-${phase}${skipped ? ' is-skip' : ''}`}
      onPointerDown={skip}
      role="presentation"
    >
      <div className="bx-intro-stage">
        <div className="bx-intro-seal">
          <svg className="bx-intro-ring" viewBox="0 0 200 200" aria-hidden="true">
            <defs><path id="bx-intro-circle" d="M100,100 m-78,0 a78,78 0 1,1 156,0 a78,78 0 1,1 -156,0" /></defs>
            <text textLength="486" lengthAdjust="spacing"><textPath href="#bx-intro-circle" textLength="486" lengthAdjust="spacing">TAZE · GÜNLÜK · FİYAT · TAZE · GÜNLÜK · FİYAT ·</textPath></text>
          </svg>
          <div className="bx-intro-core">
            {logo
              ? <img className="bx-intro-logo" src={logo} alt="" />
              : <span className="bx-intro-mono">{initials(siteName)}</span>}
          </div>
        </div>
        <div className="bx-intro-name">{siteName}</div>
        <div className="bx-intro-tag">Taze fiyatlar, tek dokunuşta.</div>
      </div>
      <span className="bx-intro-hint">{hint}</span>
    </div>
  );
}

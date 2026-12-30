import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useData } from '../context/DataContext';
import ProfileModal from './admin/ProfileModal';
import { A } from './admin/icons';
import { useOrderBadge } from '../pages/orders/useOrders';
import './admin/shell.css';

/*
 * YÖNETİM PANELİ — "Yüzen Ada"
 * Masaüstü: ekranın üstünde yüzen hap şeklinde menü. Aşağı kaydırınca küçülür (yalnızca aktif sayfa adı kalır),
 *   üzerine gelince açılır. Aktif sayfanın arkasındaki vurgu balonu sayfalar arasında kayar.
 * Mobil: aynı menü alta yüzen bir çubuğa dönüşür (müşteri ekranındaki alt menüyle aynı dil).
 * Kısayol: Alt + 1…5 ile sayfalar arasında geç.
 */
const PAGES = [
  { id: 'products', label: 'Ürünler', Icon: A.box },
  { id: 'orders', label: 'Siparişler', Icon: A.receipt },
  { id: 'customers', label: 'Müşteriler', Icon: A.users },
  { id: 'users', label: 'Kullanıcılar', Icon: A.shield },
  { id: 'settings', label: 'Ayarlar', Icon: A.sliders },
];

const initialsOf = (s = '') => s.trim().split(/\s+/).slice(0, 2).map(w => w.charAt(0)).join('').toLocaleUpperCase('tr-TR') || '?';

export default function Navbar({ active, onNav, onLogout, session, onSessionUpdate }) {
  const { siteSettings } = useData();
  const isSysAdmin = session?.role === 'admin';
  const allowed = session?.allowedPages || [];
  const canDashboard = isSysAdmin || allowed.includes('dashboard');
  const pages = PAGES.filter(p => isSysAdmin || allowed.includes(p.id));
  const orderBadge = useOrderBadge(pages.some(p => p.id === 'orders'), active);

  const [compact, setCompact] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [profile, setProfile] = useState(null); // null | 'info' | 'pass'
  const [confirmOut, setConfirmOut] = useState(false);
  const [hasPageHelp, setHasPageHelp] = useState(false);
  const linksRef = useRef(null);

  // Sayfa kendi rehberi olduğunu bildirir (PageHeader) → ada üzerinde yardım düğmesi çıkar
  useEffect(() => {
    const handler = (e) => setHasPageHelp(e.detail);
    window.addEventListener('pageHelpAvailable', handler);
    return () => window.removeEventListener('pageHelpAvailable', handler);
  }, []);

  // Kaydırınca ada küçülür
  useEffect(() => {
    const onScroll = () => setCompact(window.scrollY > 70);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Vurgu balonu: aktif düğmenin konum ve genişliğini CSS değişkeni olarak yazar (animasyonu CSS yapar)
  useLayoutEffect(() => {
    const wrap = linksRef.current;
    if (!wrap) return undefined;
    const measure = () => {
      const el = wrap.querySelector('.adm-link.is-on');
      const visible = el && el.offsetWidth > 0;
      wrap.style.setProperty('--bw', visible ? `${el.offsetWidth}px` : '0px');
      wrap.style.setProperty('--bx', visible ? `${el.offsetLeft}px` : '0px');
      wrap.style.setProperty('--bo', visible ? '1' : '0');
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(wrap);
    wrap.querySelectorAll('.adm-link').forEach(b => ro.observe(b));
    return () => ro.disconnect();
  }, [active, pages.length]);

  // Klavye: Alt+1..5 sayfa, Esc menüleri kapatır
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') { setMenuOpen(false); setConfirmOut(false); return; }
      if (e.altKey && !e.ctrlKey && !e.metaKey && e.key === '0' && canDashboard) {
        e.preventDefault();
        onNav('dashboard');
        return;
      }
      if (e.altKey && !e.ctrlKey && !e.metaKey && /^[1-5]$/.test(e.key)) {
        const target = pages[Number(e.key) - 1];
        if (target) { e.preventDefault(); onNav(target.id); }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [pages, onNav, canDashboard]);

  const go = (id) => { setMenuOpen(false); onNav(id); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  const siteName = siteSettings?.site_adi ?? '';
  const logo = siteSettings?.logo;
  const name = session?.contact || session?.username || '';

  return (
    <>
      <header className="adm-top">
        <nav className={`adm-island${compact ? ' is-compact' : ''}`} aria-label="Ana menü">
          <button
            type="button"
            className={`adm-brand${active === 'dashboard' ? ' is-on' : ''}`}
            onClick={() => (canDashboard ? go('dashboard') : (pages[0] && go(pages[0].id)))}
            aria-current={active === 'dashboard' ? 'page' : undefined}
            title={canDashboard ? 'Özet (Ana Ekran · Alt+0)' : 'Başa Dön'}
          >
            <span className="adm-logo">{logo ? <img src={logo} alt="" /> : (siteName.charAt(0) || 'B')}</span>
            <span className="adm-brand-name">{siteName}</span>
          </button>

          <i className="adm-sep" />

          <div className="adm-links" ref={linksRef} style={{ '--n': pages.length, '--nm': pages.length + (canDashboard ? 1 : 0) }}>
            <i className="adm-bubble" />
            {canDashboard && (
              <button
                type="button"
                className={`adm-link adm-link-home${active === 'dashboard' ? ' is-on' : ''}`}
                onClick={() => go('dashboard')}
                aria-current={active === 'dashboard' ? 'page' : undefined}
                aria-label="Özet"
                title="Özet (Ana Ekran)"
              >
                <A.dashboard size={20} />
                <span>Özet</span>
              </button>
            )}
            {pages.map(({ id, label, Icon }, i) => (
              <button key={id} type="button" className={`adm-link${active === id ? ' is-on' : ''}`} onClick={() => go(id)}
                aria-current={active === id ? 'page' : undefined} aria-label={label} title={`${label} (Alt+${i + 1})`}>
                <Icon size={20} />
                <span>{label}</span>
                {id === 'orders' && orderBadge > 0 && <i className="adm-badge" aria-label={`${orderBadge} yeni sipariş`}>{orderBadge > 9 ? '9+' : orderBadge}</i>}
              </button>
            ))}
          </div>

          <i className="adm-sep" />

          {hasPageHelp && (
            <button type="button" className="adm-ico adm-help" onClick={() => window.dispatchEvent(new CustomEvent('openPageHelp'))} title="Nasıl Kullanılır? (F1)" aria-label="Yardım">
              <A.help size={20} />
            </button>
          )}

          <div className="adm-me">
            <button type="button" className={`adm-avatar${menuOpen ? ' is-open' : ''}`} onClick={() => setMenuOpen(v => !v)} aria-haspopup="menu" aria-expanded={menuOpen} title={name}>
              <span>{initialsOf(name)}</span>
              <small>Hesap</small>
            </button>
            {menuOpen && (
              <>
                <div className="adm-pop-scrim" onClick={() => setMenuOpen(false)} />
                <div className="adm-pop" role="menu">
                  <div className="adm-pop-who">
                    <span className="adm-av">{initialsOf(name)}</span>
                    <div><b>{name}</b><small>{isSysAdmin ? 'Yönetici' : 'Personel'}</small></div>
                  </div>
                  <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); setProfile('info'); }}><A.user size={18} /> Profilim <A.chev size={16} className="adm-go" /></button>
                  <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); setProfile('pass'); }}><A.key size={18} /> Şifre Değiştir <A.chev size={16} className="adm-go" /></button>
                  <button type="button" role="menuitem" className="is-danger" onClick={() => { setMenuOpen(false); setConfirmOut(true); }}><A.out size={18} /> Çıkış Yap</button>
                </div>
              </>
            )}
          </div>
        </nav>
      </header>

      {profile && <ProfileModal session={session} initialTab={profile} onClose={() => setProfile(null)} onSessionUpdate={onSessionUpdate} />}

      {confirmOut && (
        <div className="adm-layer is-center" role="alertdialog" aria-modal="true" aria-label="Çıkış">
          <div className="adm-scrim" onClick={() => setConfirmOut(false)} />
          <div className="adm-dialog">
            <span className="adm-dialog-ico"><A.out size={26} /></span>
            <h3>Çıkış yapılsın mı?</h3>
            <p>Tekrar girmek için kullanıcı adı ve şifre gerekecek.</p>
            <div className="adm-row">
              <button type="button" className="adm-btn is-ghost" onClick={() => setConfirmOut(false)}>Vazgeç</button>
              <button type="button" className="adm-btn is-danger" onClick={onLogout}>Çıkış Yap</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { getSections } from './utils/helpRegistry';
import Login from './pages/login/Login';
import Dashboard from './pages/Dashboard';
import Products from './pages/Products';
import Orders from './pages/Orders';
import Customers from './pages/Customers';
import Users from './pages/Users';
import Settings from './pages/Settings';
import ErisimYok from './pages/ErisimYok';
import CardPage from './pages/CardPage';
import './styles/global.css';

import CustomerPortal from './pages/CustomerPortal';
import './styles/cp-notched.css';

import Navbar from './components/Navbar';
import LicenseGate from './components/LicenseGate';
import { useData } from './context/DataContext';

// Session storage key
const SESSION_KEY = 'bostan_session';

// localStorage'dan session oku
const getStoredSession = () => {
  try {
    const stored = localStorage.getItem(SESSION_KEY);
    return stored ? JSON.parse(stored) : null;
  } catch {
    return null;
  }
};

// localStorage'a session kaydet
const setStoredSession = (session) => {
  try {
    if (session) {
      localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    } else {
      localStorage.removeItem(SESSION_KEY);
    }
  } catch {
    // localStorage full olabilir, görmezden gel
  }
};

export default function App() {
  const { loading, apiError, clearApiError, siteSettings, fetchData } = useData();
  const [session, setSessionState] = useState(getStoredSession);
  const [page, setPage] = useState('dashboard');
  const [navState, setNavState] = useState(null);
  const [showF1Help, setShowF1Help] = useState(false);

  const navigate = (nextPage, payload = null) => {
    setNavState(payload);
    setPage(nextPage);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const [f1Sections, setF1Sections] = useState([]);

  // F1 → tüm bölümlerin yardımını toplu göster
  useEffect(() => {
    const handler = (e) => {
      if (e.key === 'F1') {
        e.preventDefault();
        const secs = getSections();
        if (secs.length > 0) { setF1Sections(secs); setShowF1Help(true); }
      }
      if (e.key === 'Escape') setShowF1Help(false);
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  // Session değiştiğinde localStorage'a kaydet
  const setSession = (newSession) => {
    setSessionState(prev => {
      const resolved = typeof newSession === 'function' ? newSession(prev) : newSession;
      setStoredSession(resolved);
      return resolved;
    });
  };

  const handleLogout = () => {
    fetch('/api/logout', { method: 'POST', credentials: 'include' }).catch(() => {});
    setSession(null);
  };

  // siteSettings geldiğinde favicon ve sayfa başlığını uygula
  useEffect(() => {
    if (siteSettings?.site_adi) document.title = siteSettings.site_adi;
    if (siteSettings?.favicon) {
      let link = document.querySelector("link[rel~='icon']");
      if (!link) { link = document.createElement('link'); link.rel = 'icon'; document.head.appendChild(link); }
      link.href = siteSettings.favicon;
    }
  }, [siteSettings]);

  // Basit routing: /erisim-yok path'i için özel sayfa göster
  const currentPath = window.location.pathname;
  if (currentPath === '/erisim-yok') {
    return <ErisimYok />;
  }
  if (loading) {
    // Veri gelene kadar, önbellekteki logo ve işletme adıyla sakin bir bekleme ekranı
    const cached = siteSettings?.site_adi ? siteSettings : null;
    return (
      <div className="bx-boot">
        {cached?.logo && <img src={cached.logo} alt="" />}
        {cached && <b>{cached.site_adi}</b>}
        <div className="bx-boot-dots" aria-label="Yükleniyor"><i /><i /><i /></div>
      </div>
    );
  }

  // Herkese açık firma kartı (QR'ın açtığı sayfa): giriş ve lisans ekranı olmadan
  if (currentPath.replace(/\/+$/, '') === '/kart') {
    return <CardPage />;
  }

  const errorToast = apiError ? (
    <div className="bx-toast" role="alert">
      <div>
        <strong>Bağlantı hatası</strong>
        <span>{apiError}</span>
      </div>
      <button onClick={clearApiError} aria-label="Kapat">×</button>
    </div>
  ) : null;

  if (!session) {
    return (
      <LicenseGate session={null} onLogout={handleLogout} onUnlocked={fetchData}>
        {errorToast}
        <Login onLogin={setSession} />
      </LicenseGate>
    );
  }

  // CUSTOMER VIEW
  if (session.role === 'customer') {
    return (
      <LicenseGate session={session} onLogout={handleLogout} onUnlocked={fetchData}>
        {errorToast}
        <CustomerPortal customer={session} onLogout={handleLogout} onSessionUpdate={setSession} />
      </LicenseGate>
    );
  }

  // STAFF VIEW
  const isSysAdmin = session.role === 'admin';
  const allowed = session.allowedPages || [];
  const defaultPage = (isSysAdmin || allowed.includes('dashboard')) ? 'dashboard' : (allowed[0] || 'products');
  const activePage = (!isSysAdmin && allowed.length > 0 && !allowed.includes(page)) ? defaultPage : page;

  const renderPage = () => {
    if (!isSysAdmin && allowed.length === 0) {
      return <div style={{ padding: '40px', textAlign: 'center' }}><h2>Yetkiniz Bulunmuyor</h2><p>Hiçbir sayfaya erişim yetkiniz yok. Lütfen yönetici ile iletişime geçin.</p></div>;
    }

    switch (activePage) {
      case 'dashboard': return <Dashboard session={session} onNavigate={navigate} />;
      case 'products': return <Products initialFilter={navState?.page === 'products' ? navState : null} />;
      case 'orders': return <Orders initialOrderId={navState?.page === 'orders' ? navState.orderId : null} />;
      case 'customers': return <Customers />;
      case 'users': return <Users />;
      case 'settings': return (isSysAdmin || allowed.includes('settings')) ? <Settings session={session} /> : <div style={{ padding: '40px', textAlign: 'center' }}><h2>Yetkiniz Bulunmuyor</h2></div>;
      default: return <Products />;
    }
  };

  // F1 toplu yardım modalı (Tasarım 3.0)
  const f1Modal = showF1Help ? createPortal(
    <div className="adm-layer is-center" style={{ zIndex: 10000 }} role="dialog" aria-modal="true" aria-label="Sayfa Rehberi">
      <div className="adm-scrim" onClick={() => setShowF1Help(false)} />
      <div className="adm-sheet" style={{ width: 'min(100%, 620px)', maxHeight: 'min(88dvh, 760px)' }} onClick={(e) => e.stopPropagation()}>
        <span className="adm-grip" />
        <div className="adm-sheet-head">
          <div>
            <h2>Sayfa Rehberi</h2>
            <p>Tüm bölümlerin kısa açıklamaları</p>
          </div>
          <button type="button" className="adm-x" onClick={() => setShowF1Help(false)} aria-label="Kapat">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </div>
        <div className="adm-sheet-body" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {f1Sections.map((sec, i) => (
            <div key={sec.id}>
              <div style={{ fontWeight: 800, fontSize: 15, color: 'var(--bx-ink)', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ width: 4, height: 18, background: 'var(--bx-accent)', borderRadius: 2, flexShrink: 0, display: 'inline-block' }} />
                {sec.title}
              </div>
              {sec.content}
              {i < f1Sections.length - 1 && <div style={{ height: 1, background: 'var(--bx-line)', marginTop: 20 }} />}
            </div>
          ))}
        </div>
        <div className="adm-help-foot">
          <span className="adm-help-key"><kbd>F1</kbd> veya <kbd>ESC</kbd> ile kapat</span>
          <button type="button" className="adm-btn adm-help-ok" onClick={() => setShowF1Help(false)}>Anladım</button>
        </div>
      </div>
    </div>,
    document.body
  ) : null;

  return (
    <LicenseGate session={session} onLogout={handleLogout} onUnlocked={fetchData}>
      {errorToast}
      {f1Modal}
      <div className="app-container adm-root">
        <Navbar
          active={activePage}
          onNav={(next) => navigate(next, null)}
          onLogout={handleLogout}
          session={session}
          onSessionUpdate={setSession}
        />
        <main className="main-content" style={{ marginLeft: 0 }}>
          {renderPage()}
        </main>
      </div>
    </LicenseGate>
  );
}


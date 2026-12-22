import { useState } from 'react';
import { useLicense } from '../context/LicenseContext';
import './LicenseGate.css';

function IconPauseCircle({ size = 32 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10" />
      <line x1="10" y1="15" x2="10" y2="9" />
      <line x1="14" y1="15" x2="14" y2="9" />
    </svg>
  );
}

function IconClock({ size = 32 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10" />
      <polyline points="12 6 12 12 16 14" />
    </svg>
  );
}

function IconCalendarClock({ size = 32 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 7.5V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h3.5" />
      <line x1="16" y1="2" x2="16" y2="6" />
      <line x1="8" y1="2" x2="8" y2="6" />
      <line x1="3" y1="10" x2="21" y2="10" />
      <circle cx="16" cy="16" r="5" />
      <path d="M16 14v2l1.5 1" />
    </svg>
  );
}

function IconShieldAlert({ size = 32 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      <line x1="12" y1="8" x2="12" y2="12" />
      <line x1="12" y1="16" x2="12.01" y2="16" />
    </svg>
  );
}

function IconWifiOff({ size = 32 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <line x1="2" y1="2" x2="22" y2="22" />
      <path d="M8.5 16.5a5 5 0 0 1 7 0" />
      <path d="M2 8.82a15 15 0 0 1 4.17-2.65" />
      <path d="M10.66 5c4.01-.36 8.14.9 11.34 3.76" />
      <path d="M16.85 11.25a10 10 0 0 1 2.22 1.68" />
      <path d="M5 12.86a10 10 0 0 1 5.17-2.69" />
      <line x1="12" y1="20" x2="12.01" y2="20" />
    </svg>
  );
}

function IconKeyRound({ size = 32 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 18v3c0 .6.4 1 1 1h4v-3h3v-3h2l1.4-1.4a6.5 6.5 0 1 0-4-4Z" />
      <circle cx="16.5" cy="7.5" r="0.5" fill="currentColor" />
    </svg>
  );
}

function IconRefresh({ size = 16, spin = false }) {
  return (
    <svg className={spin ? 'lg-spin' : ''} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
      <path d="M3 3v5h5" />
      <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
      <path d="M16 16h5v5" />
    </svg>
  );
}

function formatDateTr(val) {
  if (!val) return null;
  const d = new Date(val);
  if (isNaN(d.getTime())) return String(val);
  return d.toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul' });
}

function getReasonConfig(reason) {
  switch (reason) {
    case 'PAUSED':
      return {
        tone: 'amber',
        title: 'Lisans Durduruldu',
        icon: <IconPauseCircle />,
        mode: 'info-with-toggle',
      };
    case 'SUSPENDED':
      return {
        tone: 'orange',
        title: 'Lisans Askıya Alındı',
        icon: <IconClock />,
        mode: 'info-with-toggle',
      };
    case 'NOT_STARTED':
      return {
        tone: 'blue',
        title: 'Lisans Henüz Başlamadı',
        icon: <IconCalendarClock />,
        mode: 'info-with-toggle',
      };
    case 'IP_NOT_ALLOWED':
    case 'SERVICE_DISABLED':
    case 'API_KEY_INVALID':
      return {
        tone: 'red',
        title: reason === 'IP_NOT_ALLOWED' ? 'Erişim Engellendi' : 'Lisans Servis Hatası',
        icon: <IconShieldAlert />,
        mode: 'check-only',
      };
    case 'SERVER_UNREACHABLE':
      return {
        tone: 'slate',
        title: 'Sunucuya Ulaşılamıyor',
        icon: <IconWifiOff />,
        mode: 'check-only',
      };
    case 'EXPIRED':
      return {
        tone: 'red',
        title: 'Lisans Süresi Doldu',
        icon: <IconClock />,
        mode: 'key-open',
      };
    case 'CANCELLED':
      return {
        tone: 'red',
        title: 'Lisans İptal Edildi',
        icon: <IconShieldAlert />,
        mode: 'key-open',
      };
    default:
      // KEY_MISMATCH, NOT_CONFIGURED, NO_ACTIVE_LICENSE
      return {
        tone: 'amber',
        title: 'Lisans Doğrulaması Gerekli',
        icon: <IconKeyRound />,
        mode: 'key-open',
      };
  }
}

export default function LicenseGate({ session, onLogout, onUnlocked, children }) {
  const { licenseStatus, licenseLoading, refreshLicense, activateLicense } = useLicense();
  const [keyInput, setKeyInput] = useState('');
  const [showKeyOverride, setShowKeyOverride] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [demoDismissed, setDemoDismissed] = useState(false);

  // İlk yüklemede gereksiz kilit flaşı gösterme
  if (licenseLoading || !licenseStatus) {
    return children;
  }

  // Lisans kapalı veya geçerli ise normal uygulama + opsiyonel demo bandı
  if (!licenseStatus.enabled || licenseStatus.valid) {
    const demo = licenseStatus.enabled && licenseStatus.features?.demo;
    const showDemoBanner = Boolean(demo?.active && !demoDismissed);
    return (
      <>
        {showDemoBanner && (
          <div className="lg-demo-banner" role="status">
            <span>
              {demo.remainingDays != null
                ? (demo.remainingDays <= 0
                  ? 'Demo Lisans — Son gün'
                  : `Demo Lisans — ${demo.remainingDays} gün kaldı`)
                : 'Demo Lisans'}
            </span>
            <button
              type="button"
              className="lg-demo-banner-close"
              onClick={() => setDemoDismissed(true)}
              aria-label="Kapat"
            >
              ✕
            </button>
          </div>
        )}
        {children}
      </>
    );
  }

  const handleRefresh = async () => {
    setBusy(true);
    setErrorMsg('');
    const updated = await refreshLicense();
    setBusy(false);
    if (updated?.valid) {
      onUnlocked?.();
    }
  };

  const handleActivate = async (e) => {
    e.preventDefault();
    const trimmed = keyInput.trim();
    if (!trimmed) {
      setErrorMsg('Lütfen lisans anahtarını girin.');
      return;
    }
    setBusy(true);
    setErrorMsg('');
    const result = await activateLicense(trimmed);
    setBusy(false);
    if (result.ok) {
      setKeyInput('');
      setShowKeyOverride(false);
      onUnlocked?.();
    } else {
      setErrorMsg(result.message || 'Lisans anahtarı doğrulanamadı.');
    }
  };

  // Müşteri oturumu: anahtar kutusu veya lisans detayı yok, sadece sade mesaj
  if (session?.role === 'customer') {
    return (
      <div className="lg-backdrop">
        <div className="lg-card lg-tone-slate">
          <div className="lg-icon-wrap">
            <IconClock />
          </div>
          <h1 className="lg-title">Hizmet geçici olarak kullanılamıyor</h1>
          <p className="lg-message">
            Şu anda sistem bakım veya güncelleme nedeniyle geçici olarak hizmet dışıdır. Lütfen daha sonra tekrar deneyin.
          </p>
          <div className="lg-actions">
            <button type="button" className="lg-btn-secondary" onClick={handleRefresh} disabled={busy}>
              <IconRefresh spin={busy} />
              <span>{busy ? 'Kontrol ediliyor...' : 'Tekrar Dene'}</span>
            </button>
            {onLogout && (
              <button type="button" className="lg-link-btn" onClick={onLogout}>
                Çıkış Yap
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Giriş ekranı veya Admin / Personel oturumu: duruma özel kilit ekranı
  const cfg = getReasonConfig(licenseStatus.reason);
  const showKeyForm = cfg.mode === 'key-open' || (cfg.mode === 'info-with-toggle' && showKeyOverride);

  const metaItems = [
    { label: 'Firma', value: licenseStatus.companyName },
    { label: 'Ürün / Paket', value: [licenseStatus.productName, licenseStatus.packageName].filter(Boolean).join(' / ') || null },
    { label: 'Alan Adı', value: licenseStatus.domain },
    { label: 'Başlangıç', value: formatDateTr(licenseStatus.startsAt) },
    { label: 'Bitiş', value: licenseStatus.unlimited ? 'Süresiz' : formatDateTr(licenseStatus.expiresAt) },
  ].filter((m) => Boolean(m.value));

  return (
    <div className="lg-backdrop">
      <div className={`lg-card lg-tone-${cfg.tone}`}>
        <div className="lg-icon-wrap">{cfg.icon}</div>
        <h1 className="lg-title">{cfg.title}</h1>
        <p className="lg-message">{licenseStatus.message}</p>

        {metaItems.length > 0 && (
          <div className="lg-meta-grid">
            {metaItems.map((m) => (
              <div className="lg-meta-item" key={m.label}>
                <span className="lg-meta-label">{m.label}</span>
                <span className="lg-meta-value" title={m.value}>{m.value}</span>
              </div>
            ))}
          </div>
        )}

        {errorMsg && <div className="lg-error-box">{errorMsg}</div>}

        {showKeyForm ? (
          <form className="lg-form" onSubmit={handleActivate}>
            <div className="lg-field">
              <label className="lg-label" htmlFor="lg-key-input">Lisans Anahtarı *</label>
              <input
                id="lg-key-input"
                type="text"
                className="lg-input"
                placeholder="XXXX-XXXX-XXXX-XXXX"
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
                autoComplete="off"
                disabled={busy}
              />
            </div>
            <button type="submit" className="lg-btn-primary" disabled={busy}>
              {busy ? 'Doğrulanıyor...' : 'Doğrula ve Aktif Et'}
            </button>
            {cfg.mode === 'info-with-toggle' && (
              <button type="button" className="lg-link-btn" onClick={() => { setShowKeyOverride(false); setErrorMsg(''); }}>
                Geri Dön
              </button>
            )}
          </form>
        ) : (
          <div className="lg-actions">
            <button type="button" className="lg-btn-primary" onClick={handleRefresh} disabled={busy}>
              <IconRefresh spin={busy} />
              <span>{busy ? 'Kontrol ediliyor...' : 'Durumu Kontrol Et'}</span>
            </button>
            {cfg.mode === 'info-with-toggle' && (
              <button type="button" className="lg-link-btn" onClick={() => { setShowKeyOverride(true); setErrorMsg(''); }}>
                Farklı bir lisans anahtarı gir
              </button>
            )}
          </div>
        )}

        {session && onLogout && (
          <div style={{ marginTop: '14px' }}>
            <button type="button" className="lg-link-btn" style={{ color: 'var(--lg-muted)', marginTop: 0 }} onClick={onLogout}>
              Çıkış Yap
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

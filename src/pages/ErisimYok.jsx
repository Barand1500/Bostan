import '../styles/ErisimYok.css';

const Svg = ({ children, size = 20, stroke = 1.9 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);

const STEPS = [
  { t: 'Paketinizi seçin', d: 'Güzel Teknoloji panelinden size uygun paketi satın alın.' },
  { t: 'Sayfayı yenileyin', d: 'Paket tanımlandığında giriş ekranı kendiliğinden açılır.' },
  { t: 'Takıldıysanız yazın', d: 'WhatsApp üzerinden destek ekibine hemen ulaşın.' },
];

export default function ErisimYok() {
  const handleWhatsApp = () => {
    // Güzel Teknoloji WhatsApp destek hattı (örnek)
    const phone = '905XXXXXXXXX'; // Gerçek numara girilecek
    const message = encodeURIComponent('Merhaba, Bostan için paket almak istiyorum.');
    window.open(`https://wa.me/${phone}?text=${message}`, '_blank');
  };

  return (
    <main className="ey-page">
      <div className="ey-glow" aria-hidden="true" />
      <section className="ey-card">
        <div className="ey-art" aria-hidden="true">
          <i className="ey-ring r1" /><i className="ey-ring r2" /><i className="ey-ring r3" />
          <span className="ey-dot d1" /><span className="ey-dot d2" />
          <span className="ey-tile">
            <Svg size={34} stroke={1.8}><rect x="5" y="10.5" width="14" height="10" rx="2.5" /><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" /><path d="M12 14.5v2.2" /></Svg>
          </span>
        </div>

        <span className="ey-pill">Erişim kapalı</span>
        <h1>Bu hesapta aktif bir paket yok</h1>
        <p className="ey-lead">
          <strong>Bostan</strong>&apos;a giriş yapabilmek için alan adınıza tanımlı aktif bir paket gerekir.
        </p>

        <div className="ey-domain">
          <Svg size={18}><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.6 2.7 3.9 5.7 3.9 9s-1.3 6.3-3.9 9c-2.6-2.7-3.9-5.7-3.9-9S9.4 5.7 12 3Z" /></Svg>
          <b>{window.location.host || 'bostan.guzelteknoloji.com'}</b>
          <em>Paket bulunamadı</em>
        </div>

        <ol className="ey-steps">
          {STEPS.map((s, i) => (
            <li key={s.t}>
              <span className="ey-num">{i + 1}</span>
              <div><b>{s.t}</b><small>{s.d}</small></div>
            </li>
          ))}
        </ol>

        <div className="ey-actions">
          <button type="button" className="ey-btn" onClick={() => { window.location.href = 'https://panel.guzelteknoloji.com'; }}>
            Paket satın al
            <Svg size={18} stroke={2.2}><path d="M5 12h14M13 6l6 6-6 6" /></Svg>
          </button>
          <button type="button" className="ey-btn is-ghost" onClick={handleWhatsApp}>
            <Svg size={19}><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H11l-4.5 4v-4A2.5 2.5 0 0 1 4 13.5v-8Z" /></Svg>
            WhatsApp ile yazın
          </button>
        </div>

        <button type="button" className="ey-back" onClick={() => { window.location.href = '/'; }}>
          <Svg size={16} stroke={2.2}><path d="M19 12H5M11 6l-6 6 6 6" /></Svg>
          Giriş sayfasına dön
        </button>

        <p className="ey-foot">
          Sorun olduğunu düşünüyorsanız lütfen <strong>Güzel Teknoloji</strong> destek ekibiyle iletişime geçin.
        </p>
      </section>
    </main>
  );
}

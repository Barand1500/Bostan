import { I } from './icons';

export default function Empty({ none, inline, onNew, onClear }) {
  return (
    <div className="cu-empty">
      <svg width="132" height="104" viewBox="0 0 132 104" fill="none" aria-hidden="true">
        <rect x="14" y="22" width="104" height="66" rx="18" fill="var(--bx-accent-tint)" />
        <rect x="26" y="34" width="80" height="14" rx="7" fill="#fff" />
        <circle cx="35" cy="41" r="4" fill="var(--bx-accent)" opacity=".85" />
        <rect x="45" y="38.5" width="36" height="5" rx="2.5" fill="var(--bx-line-2)" />
        <rect x="26" y="54" width="80" height="14" rx="7" fill="#fff" opacity=".8" />
        <circle cx="35" cy="61" r="4" fill="var(--bx-line-2)" />
        <rect x="45" y="58.5" width="26" height="5" rx="2.5" fill="var(--bx-line)" />
        <circle cx="98" cy="30" r="15" fill="#fff" stroke="var(--bx-line)" strokeWidth="1.5" />
        <path d="M98 24v12M92 30h12" stroke="var(--bx-accent)" strokeWidth="2.4" strokeLinecap="round" />
      </svg>
      {none ? (
        <>
          <h3>Henüz müşteri yok</h3>
          <p>{inline ? 'Yukarıdaki satıra ad, e-posta ve şifre yazıp Enter\'a basın; ilk müşteriniz hazır.' : 'İlk müşterinizi ekleyin; fiyat listesine kendi şifresiyle girip sipariş verebilsin.'}</p>
          <button type="button" className="adm-btn" onClick={onNew}><I.plus size={18} />İlk müşteriyi ekle</button>
        </>
      ) : (
        <>
          <h3>Eşleşen müşteri bulunamadı</h3>
          <p>Aramayı ya da filtreyi değiştirmeyi deneyin.</p>
          <button type="button" className="adm-btn is-ghost" onClick={onClear}>Aramayı temizle</button>
        </>
      )}
    </div>
  );
}
